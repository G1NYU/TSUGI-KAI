package org.tsugi.reader.redo.host

import okhttp3.Cookie
import okhttp3.CookieJar
import okhttp3.Dns
import okhttp3.HttpUrl
import okhttp3.Interceptor
import okhttp3.MediaType
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.Response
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
 * One client per worker, restricted to ordinary public HTTPS. The pinned
 * parser, not a downloaded directory record or renderer message, creates
 * requests. Its HTML/API may supply CDN URLs, so addresses and every
 * redirect are checked even when the initial host came from trusted code.
 */
internal object RedoPublicTransport {
    private const val MAX_HOPS = 4
    private const val MAX_URL = 8192
    private const val MAX_POST = 256L * 1024
    private const val DOCUMENT_LIMIT = 8L * 1024 * 1024
    private const val IMAGE_LIMIT = 16L * 1024 * 1024
    private const val USER_AGENT = "TSUGI Reader (https://github.com/G1NYU/TSUGI)"
    private val domain = Regex("[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+")
    private val specialSuffixes = setOf("arpa", "example", "internal", "invalid", "local", "localhost", "onion", "test")
    private val redirectCodes = setOf(301, 302, 303, 307, 308)
    private val forbiddenHeaders = setOf("Authorization", "Proxy-Authorization", "Cookie", "Cookie2",
        "Proxy-Connection", "Connection", "Transfer-Encoding", "Content-Length", "Upgrade", "Via")
    private val crossOriginHeaders = setOf("Accept", "Accept-Language")
    private val postTypes = setOf("application/json", "application/x-www-form-urlencoded")

    private fun isDomain(host: String): Boolean = host.length <= 253 && domain.matches(host) &&
        host.substringAfterLast('.') !in specialSuffixes && host.substringAfterLast('.').any { it in 'a'..'z' }

    fun isAllowedUrl(url: HttpUrl): Boolean = url.isHttps && url.port == 443 &&
        url.username.isEmpty() && url.password.isEmpty() && url.fragment == null &&
        url.toString().length <= MAX_URL && isDomain(url.host)

    internal fun publicAddress(address: InetAddress): Boolean {
        if (address.isAnyLocalAddress || address.isLoopbackAddress || address.isLinkLocalAddress ||
            address.isSiteLocalAddress || address.isMulticastAddress) return false
        val b = address.address.map { it.toInt() and 255 }
        return when (b.size) {
            4 -> MangaDexTransport.publicAddress(address)
            // Globally routed IPv6 unicast only. Reject the old transition
            // prefix, IETF special-purpose assignments and documentation.
            16 -> b[0] in 0x20..0x3f &&
                !(b[0] == 0x20 && b[1] == 0x02) &&
                !(b[0] == 0x20 && b[1] == 0x01 && b[2] < 2) &&
                !(b[0] == 0x20 && b[1] == 0x01 && b[2] == 0x0d && b[3] == 0xb8) &&
                !(b[0] == 0x3f && b[1] == 0xff)
            else -> false
        }
    }

    internal fun checkedDns(delegate: Dns = Dns.SYSTEM): Dns = Dns { host ->
        if (!isDomain(host)) throw UnknownHostException("Unsupported Reader destination")
        // OkHttp connects directly to these exact addresses. No second
        // lookup, no proxy resolution, and no private fallback candidates.
        delegate.lookup(host).filter(::publicAddress).ifEmpty {
            throw UnknownHostException("No public Reader address")
        }
    }

    private fun Request.checkRequest() {
        if (!isAllowedUrl(url) || forbiddenHeaders.any { header(it) != null } ||
            header("Host")?.let { !it.equals(url.host, ignoreCase = true) } == true ||
            headers.byteCount() > 16L * 1024) throw IOException("Unsupported Reader request")
        val payload = body
        val accepted = when (method) {
            "GET", "HEAD" -> payload == null
            "POST" -> payload != null && !payload.isDuplex() && !payload.isOneShot() &&
                payload.contentLength() in 0..MAX_POST &&
                payload.contentType()?.let { "${it.type}/${it.subtype}" } in postTypes
            else -> false
        }
        if (!accepted) throw IOException("Unsupported Reader request method or body")
    }

    private fun nextRequest(request: Request, location: String, code: Int): Request {
        val url = request.url.resolve(location)?.takeIf(::isAllowedUrl)
            ?: throw IOException("Unsupported Reader redirect")
        val sameOrigin = url.host == request.url.host // HTTPS:443 is mandatory for both
        val stripPayload = request.method == "POST" && code in setOf(301, 302, 303)
        if (!sameOrigin && request.method == "POST" && !stripPayload) {
            throw IOException("Reader redirect would forward a request body")
        }
        val builder = request.newBuilder().url(url).removeHeader("Host")
        if (stripPayload) {
            builder.get().removeHeader("Content-Type").removeHeader("Content-Encoding")
        }
        if (!sameOrigin) {
            // Do not forward application headers or referrers to external
            // redirect targets. Cookies are scoped independently by the jar.
            request.headers.names().filterNot { name ->
                crossOriginHeaders.any { it.equals(name, ignoreCase = true) }
            }.forEach { builder.removeHeader(it) }
        }
        return builder.build()
    }

    internal fun requestPolicy(): Interceptor = Interceptor { chain ->
        var request = chain.request()
        var hops = 0
        while (true) {
            request.checkRequest()
            val sent = request.newBuilder().header("User-Agent", USER_AGENT).build()
            val reply = chain.proceed(sent)
            if (reply.header("cf-mitigated").equals("challenge", ignoreCase = true)) {
                reply.close()
                throw IOException("This source requires browser verification")
            }
            val location = reply.header("Location")
            if (reply.code !in redirectCodes || location == null) {
                val limit = if (reply.body.contentType()?.type == "image") IMAGE_LIMIT else DOCUMENT_LIMIT
                return@Interceptor reply.newBuilder().body(limitBody(reply.body, limit)).build()
            }
            reply.close()
            if (++hops > MAX_HOPS) throw IOException("Too many Reader redirects")
            request = nextRequest(request, location, reply.code)
        }
        @Suppress("UNREACHABLE_CODE")
        error("Unreachable Reader request state")
    }

    private fun limitBody(body: ResponseBody, limit: Long): ResponseBody {
        if (body.contentLength() > limit) {
            body.close()
            throw IOException("Reader response exceeds size limit")
        }
        val bounded = object : ForwardingSource(body.source()) {
            private var remaining = limit
            override fun read(sink: Buffer, byteCount: Long): Long {
                val count = super.read(sink, minOf(byteCount, remaining + 1))
                if (count > remaining) {
                    body.close()
                    throw IOException("Reader response exceeds size limit")
                }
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

    fun client(): OkHttpClient = OkHttpClient.Builder()
        .proxy(Proxy.NO_PROXY)
        .dns(checkedDns())
        .cookieJar(RedoSessionCookies())
        .followRedirects(false)
        .followSslRedirects(false)
        .retryOnConnectionFailure(false)
        .connectTimeout(6, TimeUnit.SECONDS)
        .readTimeout(12, TimeUnit.SECONDS)
        .callTimeout(20, TimeUnit.SECONDS)
        .addInterceptor(requestPolicy())
        .addNetworkInterceptor { chain ->
            val route = chain.connection()?.route()
            val peer = route?.socketAddress?.address
            if (route?.proxy?.type() != Proxy.Type.DIRECT || peer == null || !publicAddress(peer) ||
                !isAllowedUrl(chain.request().url)) throw IOException("Unsupported Reader connection")
            chain.proceed(chain.request())
        }
        .build()

    /** Ephemeral server cookies, confined to their response host and worker. */
    internal class RedoSessionCookies : CookieJar {
        private data class Key(val host: String, val path: String, val name: String)
        private val jar = LinkedHashMap<Key, Cookie>()
        private val verificationCookies = setOf("cf_clearance", "__cf_bm", "_cfuvid")

        @Synchronized
        override fun saveFromResponse(url: HttpUrl, cookies: List<Cookie>) {
            if (!RedoPublicTransport.isAllowedUrl(url)) return
            val now = System.currentTimeMillis()
            jar.entries.removeIf { it.value.expiresAt <= now }
            cookies.forEach { cookie ->
                if (cookie.name.lowercase(java.util.Locale.ROOT) in verificationCookies ||
                    cookie.name.length + cookie.value.length > 1024 || cookie.path.length > 1024 ||
                    (cookie.domain != url.host && !url.host.endsWith(".${cookie.domain}"))) return@forEach
                val key = Key(url.host, cookie.path, cookie.name)
                jar.remove(key)
                if (cookie.expiresAt > now) jar[key] = cookie
            }
            while (jar.size > 64) jar.remove(jar.keys.first())
        }

        @Synchronized
        override fun loadForRequest(url: HttpUrl): List<Cookie> {
            if (!RedoPublicTransport.isAllowedUrl(url)) return emptyList()
            val now = System.currentTimeMillis()
            jar.entries.removeIf { it.value.expiresAt <= now }
            var remaining = 4096
            return jar.entries.asSequence().filter { (key, cookie) ->
                key.host == url.host && cookie.matches(url)
            }.map { it.value }.sortedByDescending { it.path.length }.filter { cookie ->
                val size = cookie.name.length + cookie.value.length + 3
                if (size > remaining) false else {
                    remaining -= size
                    true
                }
            }.toList()
        }
    }
}
