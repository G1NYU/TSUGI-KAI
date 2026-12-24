package org.tsugi.reader.redo.host

import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.OkHttpClient
import okhttp3.ResponseBody
import okio.BufferedSource
import okio.Buffer
import okio.ForwardingSource
import okio.buffer
import java.io.IOException
import java.net.InetAddress
import java.net.Proxy
import java.net.UnknownHostException
import java.util.concurrent.TimeUnit

/**
 * Initial production transport for the pinned MangaDex parser only.
 * All destinations originate in the parser or its official API response,
 * never in renderer input. Only documented HTTPS GET operations are
 * supported. No login, challenge automation, redirects or proxy access.
 */
internal object MangaDexTransport {
    private const val API = "api.mangadex.org"
    private const val COVERS = "uploads.mangadex.org"
    private const val COVER_LIMIT = 4L * 1024 * 1024
    private const val USER_AGENT = "TSUGI Reader (https://github.com/G1NYU/TSUGI)"
    private const val JSON_LIMIT = 8L * 1024 * 1024
    private const val IMAGE_LIMIT = 16L * 1024 * 1024
    private val UUID = "[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}"
    private val apiPath = Regex("/(?:manga(?:/$UUID(?:/feed)?)?|at-home/server/$UUID)")
    private val imageSegment = Regex("[A-Za-z0-9_.-]{1,256}")
    private val imageTypes = setOf("image/png", "image/jpeg", "image/gif", "image/webp")

    private fun imageHost(host: String): Boolean =
        host.endsWith(".mangadex.network") && host != "api.mangadex.network"

    internal fun allowedCover(url: HttpUrl): Boolean =
        url.isHttps && url.port == 443 && url.host == COVERS &&
            url.username.isEmpty() && url.password.isEmpty() && url.fragment == null &&
            url.query == null && url.encodedPath.matches(Regex("/covers/$UUID/[A-Za-z0-9][A-Za-z0-9_.-]{0,255}"))

    internal fun allowed(url: HttpUrl): Boolean {
        if (!url.isHttps || url.port != 443 || url.username.isNotEmpty() ||
            url.password.isNotEmpty() || url.fragment != null || url.toString().length > 8192) return false
        if (url.host == API) return apiPath.matches(url.encodedPath)
        if (url.host == COVERS) return allowedCover(url)
        if (!imageHost(url.host) || url.query != null) return false
        // The API may supply a base URL with a path token. The last three
        // components always identify a mode, chapter hash and image filename.
        val segments = url.encodedPathSegments
        if (segments.size !in 3..4) return false
        val mode = segments[segments.size - 3]
        val hash = segments[segments.size - 2]
        val file = segments.last()
        return mode in setOf("data", "data-saver") &&
            hash.matches(Regex("[0-9a-f]{32,64}")) && imageSegment.matches(file) &&
            file !in setOf(".", "..") &&
            (segments.size == 3 || (segments.first().isNotBlank() && segments.first().length <= 4096))
    }

    // Conservative first desktop policy: public IPv4 destinations only.
    // DNS results are supplied directly to OkHttp, avoiding a second lookup.
    // Reserved, loopback, private, link-local, CGNAT and special-use ranges
    // are excluded. IPv6-only deployments are not yet supported.
    internal fun publicAddress(address: InetAddress): Boolean {
        val raw = address.address
        if (raw.size != 4) return false
        val a = raw[0].toInt() and 255
        val b = raw[1].toInt() and 255
        val c = raw[2].toInt() and 255
        return a !in setOf(0, 10, 127) && a < 224 &&
            !(a == 100 && b in 64..127) && !(a == 169 && b == 254) &&
            !(a == 172 && b in 16..31) && !(a == 192 && b == 168) &&
            !(a == 192 && b == 0 && c in setOf(0, 2)) &&
            !(a == 192 && b == 88 && c == 99) &&
            !(a == 198 && b in 18..19) && !(a == 198 && b == 51 && c == 100) &&
            !(a == 203 && b == 0 && c == 113)
    }

    private fun limited(body: ResponseBody, limit: Long): ResponseBody {
        if (body.contentLength() > limit) {
            body.close()
            throw IOException("Reader response exceeds size limit")
        }
        val bounded = object : ForwardingSource(body.source()) {
            private var remaining = limit
            override fun read(sink: Buffer, byteCount: Long): Long {
                val count = super.read(sink, minOf(byteCount, remaining + 1))
                if (count > remaining) throw IOException("Reader response exceeds size limit")
                if (count > 0) remaining -= count
                return count
            }
        }.buffer()
        return object : ResponseBody() {
            override fun contentType(): MediaType? = body.contentType()
            override fun contentLength(): Long = body.contentLength()
            override fun source(): BufferedSource = bounded
        }
    }

    fun client(): OkHttpClient {
        // Per-session request pacing, shared by the parser's parallel feed
        // requests. Do not retry rate-limit or other failed responses.
        val pace = Any()
        var lastApiStart = 0L
        return OkHttpClient.Builder()
            .proxy(Proxy.NO_PROXY)
            .dns(Dns { host ->
                if (host != API && host != COVERS && !imageHost(host)) throw UnknownHostException("Unreviewed Reader destination")
                Dns.SYSTEM.lookup(host).filter(::publicAddress).ifEmpty {
                    throw UnknownHostException("No reviewed public Reader address")
                }
            })
            .followRedirects(false)
            .followSslRedirects(false)
            .retryOnConnectionFailure(false)
            .addInterceptor(Interceptor { chain ->
                val request = chain.request()
                if (request.method != "GET" || request.body != null || !allowed(request.url) ||
                    listOf("Authorization", "Proxy-Authorization", "Cookie", "Via").any { request.header(it) != null } ||
                    request.header("Host")?.let { it != request.url.host } == true) {
                    throw IOException("Unreviewed Reader request")
                }
                val isApi = request.url.host == API
                val builder = request.newBuilder().header("User-Agent", USER_AGENT)
                if (isApi) {
                    synchronized(pace) {
                        val now = System.nanoTime()
                        val interval = TimeUnit.MILLISECONDS.toNanos(250)
                        if (lastApiStart != 0L) {
                            val remaining = interval - (now - lastApiStart)
                            if (remaining > 0) TimeUnit.NANOSECONDS.sleep(remaining)
                        }
                        lastApiStart = System.nanoTime()
                    }
                    // Use the documented API option to select the standard
                    // TLS port; never follow an arbitrary service port.
                    if (request.url.encodedPath.startsWith("/at-home/server/")) {
                        builder.url(request.url.newBuilder().setQueryParameter("forcePort443", "true").build())
                    }
                }
                val reply = chain.proceed(builder.build())
                val body = reply.body
                val type = body.contentType()?.let { it.type + "/" + it.subtype }
                if (!reply.isSuccessful || (if (isApi) type != "application/json" else type !in imageTypes)) {
                    reply.close()
                    throw IOException("Reader source rejected the request")
                }
                reply.newBuilder().body(limited(body, if (isApi) JSON_LIMIT else if (request.url.host == COVERS) COVER_LIMIT else IMAGE_LIMIT)).build()
            })
            .build()
    }
}
