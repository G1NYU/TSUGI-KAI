package org.tsugi.reader.redo

import okhttp3.CookieJar
import okhttp3.OkHttpClient
import okhttp3.Response
import org.json.JSONArray
import org.json.JSONObject
import org.koitharu.kotatsu.parsers.MangaLoaderContext
import org.koitharu.kotatsu.parsers.ParsersBundle
import org.koitharu.kotatsu.parsers.bitmap.Bitmap
import org.koitharu.kotatsu.parsers.config.ConfigKey
import org.koitharu.kotatsu.parsers.config.MangaSourceConfig
import org.koitharu.kotatsu.parsers.model.MangaSource
import org.koitharu.kotatsu.parsers.model.SortOrder
import java.io.IOException
import java.net.URI
import java.util.Locale

/** Probe only metadata from the bundled factory. No source requests or browser side effects. */
public object SourceDescriptors {
    @JvmStatic
    public fun describe(bundle: ParsersBundle): List<JSONObject> {
        val context = InventoryContext(bundle)
        return bundle.sources.map { source ->
            val row = JSONObject()
                .put("identity", JSONObject().put("kind", "source").put("engine", "kotatsu-redo").put("id", source.name))
                .put("name", source.title)
                .put("lang", source.locale)
                .put("contentType", source.contentType.name)
                .put("upstreamBroken", source.isBroken)
            val parser = runCatching { bundle.newParser(source, context) }
                .getOrElse { error ->
                    // A broken parser constructor must not hide the rest of the bundle.
                    if (error !is Exception && error !is LinkageError) throw error
                    null
                }
            val domains = parser?.let {
                runCatching { it.configKeyDomain.presetValues.mapNotNull(::httpsHost).distinct().take(32) }.getOrNull()
            }.orEmpty()
            row.put("domains", JSONArray(domains))
            parser?.let {
                runCatching { SortOrder.UPDATED in it.availableSortOrders }
                    .onSuccess { value -> row.put("supportsLatest", value) }
                runCatching { it.filterCapabilities.isSearchSupported }
                    .onSuccess { value -> row.put("supportsSearch", value) }
            }
            row
        }
    }

    private fun httpsHost(domain: String): String? {
        val uri = runCatching { URI("https://" + domain) }.getOrNull() ?: return null
        if (uri.rawUserInfo != null || uri.port !in setOf(-1, 443) ||
            uri.rawQuery != null || uri.rawFragment != null) return null
        val host = uri.host?.lowercase(Locale.ROOT) ?: return null
        return host.takeIf {
            it.length <= 253 && '.' in it && ':' !in it && !it.endsWith('.') &&
                it.any { c -> c in 'a'..'z' }
        }
    }

    private class InventoryContext(override val parsers: ParsersBundle) : MangaLoaderContext() {
        override val httpClient: OkHttpClient = OkHttpClient.Builder()
            .dns { throw IOException("DNS is unavailable in the inventory probe") }
            .addInterceptor { throw IOException("Network is unavailable in the inventory probe") }
            .build()
        override val cookieJar: CookieJar = CookieJar.NO_COOKIES
        override fun getPreferredLocales(): List<Locale> = listOf(Locale.ENGLISH)
        override fun getDefaultUserAgent(): String = "TSUGI Reader desktop"

        override fun getConfig(source: MangaSource): MangaSourceConfig = object : MangaSourceConfig {
            override fun <T> get(key: ConfigKey<T>): T {
                @Suppress("UNCHECKED_CAST")
                if (key is ConfigKey.InterceptCloudflare) return false as T
                return key.defaultValue
            }
        }

        @Deprecated("Provide a base url")
        override suspend fun evaluateJs(script: String): String? = unsupported()
        override suspend fun evaluateJs(baseUrl: String, script: String, timeout: Long): String? = unsupported()
        override fun redrawImageResponse(response: Response, redraw: (Bitmap) -> Bitmap): Response {
            response.close()
            unsupported()
        }
        override fun createBitmap(width: Int, height: Int): Bitmap = unsupported()
        private fun unsupported(): Nothing = throw UnsupportedOperationException("Only parser metadata is available")
    }
}
