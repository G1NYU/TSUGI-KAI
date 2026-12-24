package org.tsugi.reader.redo.host

import okhttp3.Cookie
import okhttp3.Dns
import okhttp3.HttpUrl.Companion.toHttpUrl
import okhttp3.MediaType
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Request
import okhttp3.RequestBody.Companion.toRequestBody
import okhttp3.Response
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import okio.BufferedSource
import okio.Source
import okio.Timeout
import okio.buffer
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import java.io.IOException
import java.net.InetAddress
import java.net.UnknownHostException

/** These tests never contact a host or use the system DNS resolver. */
internal class RedoPublicTransportTest {
    private val sourceUrl = "https://manga.example.com/library"
    private val apiUrl = "https://api.example.net/catalogue"

    private fun fixture(respond: (Request) -> Response): OkHttpClient = OkHttpClient.Builder()
        .addInterceptor(RedoPublicTransport.requestPolicy())
        .addInterceptor { respond(it.request()) }
        .build()

    private fun response(request: Request, code: Int = 200, location: String? = null,
                         body: ResponseBody = "original fixture".toResponseBody("text/html".toMediaType())): Response =
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1).code(code)
            .message("Original fixture").body(body).apply {
                location?.let { header("Location", it) }
            }.build()

    @Test
    fun `public named HTTPS only before any network call`() {
        assertTrue(RedoPublicTransport.isAllowedUrl(sourceUrl.toHttpUrl()))
        val rejected = listOf("http://manga.example.com/", "https://localhost/",
            "https://host.local/", "https://127.0.0.1/", "https://[::1]/",
            "https://user:pass@manga.example.com/", "https://manga.example.com:9000/",
            "https://manga.example.com/#fragment", "https://manga.example.com./")
        val client = fixture { fail("Unexpected network request") }
        for (url in rejected) {
            assertFalse(RedoPublicTransport.isAllowedUrl(url.toHttpUrl()), url)
            assertThrows(IOException::class.java) {
                client.newCall(Request.Builder().url(url).build()).execute().close()
            }
        }
        for (header in listOf("Host", "Authorization", "Proxy-Authorization", "Cookie", "Content-Length")) {
            assertThrows(IOException::class.java) {
                client.newCall(Request.Builder().url(sourceUrl).header(header, "not allowed").build()).execute().close()
            }
        }
    }

    @Test
    fun `socket DNS receives public routes only`() {
        val privateAddresses = listOf("0.0.0.0", "10.1.1.1", "127.0.0.1", "100.64.5.1",
            "169.254.169.254", "172.16.0.1", "192.168.0.254", "192.0.2.1",
            "198.18.0.1", "224.1.2.3", "::1", "fc00::1", "fe80::1",
            "::ffff:127.0.0.1", "64:ff9b::a00:1", "2002:7f00:1::1", "2001:db8::1")
            .map(InetAddress::getByName)
        assertTrue(privateAddresses.none(RedoPublicTransport::publicAddress))
        val public = listOf("1.1.1.1", "2606:4700:4700::1111").map(InetAddress::getByName)
        val mixed = RedoPublicTransport.checkedDns(Dns { privateAddresses + public })
        assertEquals(public, mixed.lookup("manga.example.com"))
        assertThrows(UnknownHostException::class.java) {
            RedoPublicTransport.checkedDns(Dns { privateAddresses }).lookup("manga.example.com")
        }
        assertThrows(UnknownHostException::class.java) {
            RedoPublicTransport.checkedDns(Dns { fail("Unqualified hostname reached resolver") }).lookup("internal")
        }
    }

    @Test
    fun `follows ordinary redirects without forwarding parser headers across hosts`() {
        val seen = ArrayList<Request>()
        val client = fixture { request ->
            seen += request
            if (request.url.toString() == sourceUrl) response(request, 302, apiUrl) else response(request)
        }
        val request = Request.Builder().url(sourceUrl).header("Referer", sourceUrl)
            .header("X-Source-Secret", "fixture-only").header("Accept", "text/html").build()
        client.newCall(request).execute().use {
            assertEquals("original fixture", it.body.string())
        }
        assertEquals(2, seen.size)
        assertEquals("fixture-only", seen[0].header("X-Source-Secret"))
        assertNull(seen[1].header("X-Source-Secret"))
        assertNull(seen[1].header("Referer"))
        assertEquals("text/html", seen[1].header("Accept"))
    }

    @Test
    fun `rejects unsafe redirects redirect loops and challenge responses`() {
        for (location in listOf("https://127.0.0.1/", "http://manga.example.com/", sourceUrl)) {
            var hops = 0
            val client = fixture { ++hops; response(it, 302, location) }
            assertThrows(IOException::class.java) {
                client.newCall(Request.Builder().url(sourceUrl).build()).execute().close()
            }
            assertEquals(if (location == sourceUrl) 5 else 1, hops)
        }
        val challenged = fixture { response(it, 403).newBuilder().header("cf-mitigated", "challenge").build() }
        val error = assertThrows(IOException::class.java) {
            challenged.newCall(Request.Builder().url(sourceUrl).build()).execute().close()
        }
        assertTrue(error.message!!.contains("requires browser verification"))
    }

    @Test
    fun `bounded parser form or JSON POST but never implicit cross origin body replay`() {
        val seen = ArrayList<Request>()
        var code = 303
        val client = fixture {
            seen += it
            if (it.url.toString() == sourceUrl) response(it, code, apiUrl) else response(it)
        }
        val json = "application/json".toMediaType()
        val post = Request.Builder().url(sourceUrl).post("{}".toRequestBody(json)).build()
        client.newCall(post).execute().use { assertTrue(it.isSuccessful) }
        assertEquals(listOf("POST", "GET"), seen.map { it.method })
        assertNull(seen.last().body)
        code = 307
        seen.clear()
        assertThrows(IOException::class.java) { client.newCall(post).execute().close() }
        assertEquals(listOf("POST"), seen.map { it.method })

        seen.clear()
        val over = post.newBuilder().post(ByteArray(256 * 1024 + 1).toRequestBody(json)).build()
        val nonWeb = post.newBuilder().post("upload".toRequestBody("application/octet-stream".toMediaType())).build()
        for (bad in listOf(over, nonWeb)) {
            assertThrows(IOException::class.java) { client.newCall(bad).execute().close() }
        }
        assertEquals(0, seen.size)
    }

    @Test
    fun `caps both declared and streaming document sizes`() {
        val limit = 8L * 1024 * 1024
        fun body(declared: Long): ResponseBody {
            val chunk = ByteArray(8192)
            val source = object : Source {
                private var remaining = limit + 1
                override fun read(sink: okio.Buffer, byteCount: Long): Long {
                    if (remaining == 0L) return -1
                    val count = minOf(remaining, byteCount, chunk.size.toLong()).toInt()
                    sink.write(chunk, 0, count)
                    remaining -= count
                    return count.toLong()
                }
                override fun timeout(): Timeout = Timeout.NONE
                override fun close() = Unit
            }.buffer()
            return object : ResponseBody() {
                override fun contentType(): MediaType = "text/html".toMediaType()
                override fun contentLength(): Long = declared
                override fun source(): BufferedSource = source
            }
        }
        val request = Request.Builder().url(sourceUrl).build()
        val declared = fixture { response(it, body = body(limit + 1)) }
        assertThrows(IOException::class.java) { declared.newCall(request).execute().close() }
        val streamed = fixture { response(it, body = body(-1)) }
        assertThrows(IOException::class.java) {
            streamed.newCall(request).execute().use { it.body.source().skip(limit + 1) }
        }
    }

    @Test
    fun `server cookies are host and path scoped and never shared by workers`() {
        val origin = "https://manga.example.com/library/start".toHttpUrl()
        val jar = RedoPublicTransport.client().cookieJar
        val cookies = listOf(
            Cookie.parse(origin, "ordinary_session=one; Domain=example.com; Path=/library; Secure")!!,
            Cookie.parse(origin, "cf_clearance=not-reused; Path=/library; Secure")!!,
            Cookie.parse(origin, "expired=old; Max-Age=0; Path=/library; Secure")!!,
        )
        jar.saveFromResponse(origin, cookies)
        assertEquals(listOf("ordinary_session"), jar.loadForRequest(origin).map { it.name })
        for (url in listOf("https://cdn.example.com/library/start", "https://manga.example.com/elsewhere",
            "http://manga.example.com/library/start", apiUrl)) {
            assertTrue(jar.loadForRequest(url.toHttpUrl()).isEmpty(), url)
        }
        assertTrue(RedoPublicTransport.client().cookieJar.loadForRequest(origin).isEmpty())
    }
}
