package org.tsugi.reader.redo.host

import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Response
import org.koitharu.kotatsu.parsers.MangaLoaderContext
import org.koitharu.kotatsu.parsers.ParsersBundle
import org.koitharu.kotatsu.parsers.bitmap.Bitmap
import org.koitharu.kotatsu.parsers.config.ConfigKey
import org.koitharu.kotatsu.parsers.config.MangaSourceConfig
import org.koitharu.kotatsu.parsers.model.MangaSource
import java.util.Locale
import java.util.concurrent.TimeUnit

/**
 * Reader JVM host services. The trusted caller supplies the HTTP
 * transport and its destination/response policy. QA supplies an original
 * offline interceptor. Only the transport may manage ephemeral server cookies.
 * Parsers cannot insert cookies, run scripts or operate a browser from this context.
 */
internal class DesktopLoaderContext(
    override val parsers: ParsersBundle,
    transport: OkHttpClient,
    private val preferredLocales: List<Locale> = listOf(Locale.ENGLISH),
) : MangaLoaderContext() {
    override val httpClient: OkHttpClient = transport.newBuilder()
        .followRedirects(false)
        .followSslRedirects(false)
        .callTimeout(20, TimeUnit.SECONDS)
        .build()
    override val cookieJar: CookieJar = CookieJar.NO_COOKIES
    override fun getPreferredLocales(): List<Locale> = preferredLocales.toList()
    override fun getDefaultUserAgent(): String = "TSUGI Reader desktop"

    override fun getConfig(source: MangaSource): MangaSourceConfig = object : MangaSourceConfig {
        override fun <T> get(key: ConfigKey<T>): T {
            // Never silently activate challenge interception.
            if (key is ConfigKey.InterceptCloudflare) {
                @Suppress("UNCHECKED_CAST")
                return false as T
            }
            return key.defaultValue
        }
    }

    @Deprecated("Provide a base url")
    override suspend fun evaluateJs(script: String): String? =
        throw UnsupportedOperationException("JavaScript is not supported by this Reader host")

    override suspend fun evaluateJs(baseUrl: String, script: String, timeout: Long): String? =
        throw UnsupportedOperationException("JavaScript is not supported by this Reader host")

    override fun redrawImageResponse(response: Response, redraw: (Bitmap) -> Bitmap): Response {
        response.close()
        throw UnsupportedOperationException("Image transformation is not supported by this Reader host")
    }

    override fun createBitmap(width: Int, height: Int): Bitmap =
        throw UnsupportedOperationException("Bitmap creation is not supported by this Reader host")
}
