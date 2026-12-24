package org.tsugi.reader.redo.host

import kotlinx.coroutines.runBlocking
import okhttp3.Interceptor
import okhttp3.HttpUrl.Companion.toHttpUrl
import java.net.InetAddress
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.OkHttpClient
import okhttp3.Protocol
import okhttp3.Response
import okhttp3.ResponseBody
import okhttp3.ResponseBody.Companion.toResponseBody
import org.json.JSONArray
import org.json.JSONObject
import org.junit.jupiter.api.Assertions.*
import org.junit.jupiter.api.Test
import org.koitharu.kotatsu.parsers.DirectParsersAccess
import org.koitharu.kotatsu.parsers.core.ParsersBundleImpl
import java.io.IOException
import java.util.Base64
import java.util.concurrent.CopyOnWriteArrayList

/** All HTTP is intercepted with original synthetic data. No live site is called. */
@OptIn(DirectParsersAccess::class)
internal class RedoHostTest {
    private val mangaA = "10000000-0000-4000-8000-000000000001"
    private val mangaB = "10000000-0000-4000-8000-000000000002"
    private val mangaC = "10000000-0000-4000-8000-000000000003"
    private val chapterA = "20000000-0000-4000-8000-000000000001"
    private val png = Base64.getDecoder().decode("iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=")
    private val requests = CopyOnWriteArrayList<String>()
    @Volatile private var badPage = false
    @Volatile private var failDetails = false

    private fun manga(id: String, title: String): JSONObject = JSONObject()
        .put("id", id).put("type", "manga")
        .put("attributes", JSONObject().put("title", JSONObject().put("en", title))
            .put("altTitles", JSONArray()).put("description", JSONObject().put("en", "<p>Original fixture description.</p>"))
            .put("tags", JSONArray()).put("status", "completed").put("contentRating", "safe"))
        .put("relationships", JSONArray().put(JSONObject().put("type", "cover_art")
            .put("id", "30000000-0000-4000-8000-000000000001")
            .put("attributes", JSONObject().put("fileName", "original-cover.jpg"))))

    private fun feed(): JSONObject = JSONObject().put("result", "ok").put("total", 1)
        .put("data", JSONArray().put(JSONObject().put("id", chapterA)
            .put("attributes", JSONObject().put("title", "Original chapter").put("chapter", "1")
                .put("volume", "1").put("translatedLanguage", "en")
                .put("externalUrl", JSONObject.NULL).put("publishAt", "2026-01-01T00:00:00+00:00"))
            .put("relationships", JSONArray())))

    private fun json(body: JSONObject): ResponseBody = body.toString().toResponseBody("application/json".toMediaType())

    private val fixture = Interceptor { chain ->
        val request = chain.request()
        val url = request.url
        requests.add(url.encodedPath + "?" + (url.query ?: ""))
        if (!url.isHttps || request.method != "GET") throw IOException("Unexpected fixture request")
        val body = when {
            url.host == "api.mangadex.org" && url.encodedPath == "/manga" -> {
                val rows = when (url.queryParameter("offset")) {
                    "0" -> JSONArray().put(manga(mangaA, "Original A")).put(manga(mangaB, "Original B"))
                    "2" -> JSONArray().put(manga(mangaB, "Original B")).put(manga(mangaC, "Original C"))
                    "4" -> JSONArray()
                    else -> throw IOException("Unexpected catalogue offset")
                }
                json(JSONObject().put("data", rows))
            }
            url.host == "api.mangadex.org" && url.encodedPath == "/manga/$mangaA" -> {
                if (failDetails) throw IOException("Original detail failure")
                json(JSONObject().put("data", manga(mangaA, "Original A")))
            }
            url.host == "api.mangadex.org" && url.encodedPath == "/manga/$mangaA/feed" -> json(feed())
            url.host == "api.mangadex.org" && url.encodedPath == "/at-home/server/$chapterA" ->
                json(JSONObject().put("baseUrl", "https://fixture.invalid")
                    .put("chapter", JSONObject().put("hash", "original-fixture")
                        .put("data", JSONArray().put("page.png")).put("dataSaver", JSONArray().put("page.png"))))
            url.host == "uploads.mangadex.org" &&
                url.encodedPath.matches(Regex("/covers/[0-9a-f-]{36}/original-cover\\.jpg\\.256\\.jpg")) ->
                png.toResponseBody("image/png".toMediaType())
            url.host == "fixture.invalid" && url.encodedPath == "/data/original-fixture/page.png" ->
                (if (badPage) "not an image".toByteArray() else png).toResponseBody("image/png".toMediaType())
            else -> throw IOException("Unexpected fixture URL; live transport prohibited")
        }
        Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
            .code(200).message("Original fixture").body(body).build()
    }

    private fun context() = DesktopLoaderContext(ParsersBundleImpl,
        OkHttpClient.Builder().addInterceptor(fixture).build())

    // Shared offline fixture for the actual native IPC integration test.
    internal fun offlineSession(): RedoSourceSession =
        RedoSourceSession.open(context(), "MANGADEX", setOf("MANGADEX"))

    @Test
    fun pinnedHtmlParserSavesAndRestoresGenericTitleAndCover(): Unit = runBlocking {
        val htmlHost = "mangapill.com"
        val imageHost = "original-images.example.org"
        val original = "/manga/123/original"
        val firstChapter = "/chapters/123-10001000/original-chapter-1"
        val htmlFixture = Interceptor { chain ->
            val request = chain.request()
            val url = request.url
            val body = when (url.host to url.encodedPath) {
                htmlHost to "/search" -> """<div>
                    <a class="relative block" href="$original"><img data-src="https://$imageHost/cover.png"></a>
                    <div class="mt-3 font-black leading-tight line-clamp-2">Original HTML title</div>
                    </div>""".toResponseBody("text/html".toMediaType())
                htmlHost to original -> """<p class="text-sm text--secondary">Original detail</p>
                    <div id="chapters"><a href="$firstChapter">Chapter 1</a></div>""".toResponseBody("text/html".toMediaType())
                htmlHost to firstChapter -> """<img class="js-page" data-src="https://$imageHost/page.png">"""
                    .toResponseBody("text/html".toMediaType())
                imageHost to "/cover.png", imageHost to "/page.png" -> png.toResponseBody("image/png".toMediaType())
                else -> throw IOException("Unexpected fixture request; no live access")
            }
            Response.Builder().request(request).protocol(Protocol.HTTP_1_1)
                .code(200).message("Original fixture").body(body).build()
        }
        fun session() = RedoSourceSession.open(DesktopLoaderContext(ParsersBundleImpl,
            OkHttpClient.Builder().addInterceptor(RedoPublicTransport.requestPolicy()).addInterceptor(htmlFixture).build()), "MANGAPILL")
        val first = session()
        val title = first.first(CatalogueMode.POPULAR).items.single()
        assertTrue(title.id.startsWith("MANGAPILL:"))
        assertEquals(title, first.first(CatalogueMode.SEARCH, "Original").items.single())
        assertArrayEquals(png, first.cover(title.id, null).bytes)
        val saved = first.snapshot(title.id)
        assertEquals(original, saved.locator)
        assertEquals("https://$imageHost/cover.png", saved.coverLocator)
        val reopened = session()
        val chapter = reopened.restore(saved).chapters.single()
        assertEquals(1, reopened.openChapter(title.id, chapter.id).count)
        assertArrayEquals(png, reopened.page(chapter.id, 0).bytes)
        assertArrayEquals(png, reopened.cover(title.id, saved).bytes)
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session().restore(saved.copy(id = "MANGADEX:1")) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session().restore(saved.copy(locator = "https://foreign.example.org/title")) }
        }
        Unit
    }

    @Test
    fun actualPinnedParserCatalogueDetailsChapterAndPage(): Unit = runBlocking {
        val session = RedoSourceSession.open(context(), "MANGADEX", setOf("MANGADEX"))
        val first = session.first(CatalogueMode.POPULAR)
        assertEquals(listOf("Original A", "Original B"), first.items.map { it.title })
        assertEquals(2, first.nextOffset)
        val second = session.next()
        assertEquals(listOf("Original C"), second.items.map { it.title })
        assertEquals(4, second.nextOffset, "raw count, not deduplicated count")
        assertNull(session.next().nextOffset)
        val search = session.first(CatalogueMode.SEARCH, "Original")
        assertEquals(first.items, search.items)
        assertTrue(requests.any { it.startsWith("/manga?") && it.contains("title=Original") })
        val latest = session.first(CatalogueMode.LATEST)
        assertEquals(first.items, latest.items)
        val selected = first.items.first().id
        assertTrue(selected.startsWith("MANGADEX:"))
        val detail = session.details(selected)
        assertEquals("Original fixture description.", detail.description)
        assertEquals("Original chapter", detail.chapters.single().title)
        val chapter = detail.chapters.single()
        assertTrue(chapter.id.startsWith("$selected:"))
        val pages = session.openChapter(selected, chapter.id)
        assertEquals(1, pages.count)
        val image = session.page(chapter.id, 0)
        assertEquals("image/png", image.mime)
        assertArrayEquals(png, image.bytes)
        // Starting another catalogue must not change the active chapter.
        session.first(CatalogueMode.SEARCH, "Original")
        assertArrayEquals(png, session.page(chapter.id, 0).bytes)
        session.closeChapter(chapter.id)
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.page(chapter.id, 0) }
        }
        Unit
    }

    @Test
    fun invalidOwnershipFailedRefreshAndCorruptPageRecover(): Unit = runBlocking {
        assertThrows(IllegalArgumentException::class.java) {
            RedoSourceSession.open(context(), "MANGADEX", emptySet())
        }
        val session = RedoSourceSession.open(context(), "MANGADEX", setOf("MANGADEX"))
        val selected = session.first(CatalogueMode.POPULAR).items.first().id
        val detail = session.details(selected)
        val chapter = detail.chapters.single().id
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.details("OTHER_SOURCE:1") }
        }
        failDetails = true
        assertThrows(IOException::class.java) {
            runBlocking { session.details(selected) }
        }
        // Previously accepted detail remains usable after the failed refresh.
        failDetails = false
        assertEquals(1, session.openChapter(selected, chapter).count)
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.openChapter("OTHER_SOURCE:1", chapter) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.page(chapter, 1) }
        }
        badPage = true
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.page(chapter, 0) }
        }
        badPage = false
        assertArrayEquals(png, session.page(chapter, 0).bytes)
    }

    @Test
    fun savedIdentityRestoresWithoutPriorCatalogue(): Unit = runBlocking {
        val firstSession = offlineSession()
        val title = firstSession.first(CatalogueMode.POPULAR).items.first()
        val saved = firstSession.snapshot(title.id)
        assertEquals(mangaA, saved.locator)
        val resumed = offlineSession()
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { resumed.details(title.id) }
        }
        val detail = resumed.restore(saved)
        assertEquals(title.id, detail.title.id)
        val chapter = detail.chapters.single()
        assertEquals(1, resumed.openChapter(title.id, chapter.id).count)
        assertArrayEquals(png, resumed.page(chapter.id, 0).bytes)
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { resumed.restore(saved.copy(locator = "https://fixture.invalid/private")) }
        }
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { resumed.restore(saved.copy(id = "MANGADEX:1")) }
        }
        assertArrayEquals(png, resumed.page(chapter.id, 0).bytes)
    }

    @Test
    fun coversUseOwnedTitleAndDoNotResetActiveChapter(): Unit = runBlocking {
        val session = offlineSession()
        val rows = session.first(CatalogueMode.POPULAR).items
        val title = rows.first()
        val saved = session.snapshot(title.id)
        assertArrayEquals(png, session.cover(title.id, null).bytes)
        val detail = session.details(title.id)
        val chapter = detail.chapters.single()
        session.openChapter(title.id, chapter.id)
        assertArrayEquals(png, session.cover(rows.last().id, null).bytes)
        assertArrayEquals(png, session.page(chapter.id, 0).bytes)
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { session.cover("MANGADEX:0", saved) }
        }
        val fresh = offlineSession()
        assertArrayEquals(png, fresh.cover(title.id, saved).bytes)
        // Restoring just a cover cannot publish chapter details or open a page.
        assertThrows(IllegalArgumentException::class.java) {
            runBlocking { fresh.openChapter(title.id, chapter.id) }
        }
    }

    @Test
    fun productionTransportRejectsUnreviewedDestinations() {
        val id = "10000000-0000-4000-8000-000000000001"
        val image = "https://fixture.mangadex.network/token/data/0123456789abcdef0123456789abcdef/page.png"
        val cover = "https://uploads.mangadex.org/covers/$id/original-cover.jpg.256.jpg"
        assertTrue(MangaDexTransport.allowedCover(cover.toHttpUrl()))
        assertTrue(MangaDexTransport.allowed(cover.toHttpUrl()))
        assertFalse(MangaDexTransport.allowed(cover.replace("/covers/", "/other/").toHttpUrl()))
        assertFalse(MangaDexTransport.allowed((cover + "?unexpected=1").toHttpUrl()))
        for (url in listOf("https://api.mangadex.org/manga", "https://api.mangadex.org/manga/$id/feed",
            "https://api.mangadex.org/at-home/server/$id?forcePort443=false", image)) {
            assertTrue(MangaDexTransport.allowed(url.toHttpUrl()), url)
        }
        for (url in listOf("http://api.mangadex.org/manga", "https://api.mangadex.org:444/manga",
            "https://user@api.mangadex.org/manga", "https://api.mangadex.org/account",
            "https://api.mangadex.org.example.invalid/manga", "https://127.0.0.1/manga",
            image.replace("fixture.mangadex.network", "fixture.invalid"),
            image.replace("/data/", "/admin/"), image + "?unexpected=1")) {
            assertFalse(MangaDexTransport.allowed(url.toHttpUrl()), url)
        }
        for (ip in listOf("127.0.0.1", "10.1.2.3", "100.64.0.1", "169.254.169.254",
            "172.16.0.1", "192.168.1.1", "198.18.0.1", "203.0.113.1", "224.0.0.1", "::1")) {
            // Numeric literals only; this test never resolves a public hostname.
            assertFalse(MangaDexTransport.publicAddress(InetAddress.getByName(ip)), ip)
        }
        assertTrue(MangaDexTransport.publicAddress(InetAddress.getByAddress(byteArrayOf(8, 8, 8, 8))))
    }

    @Test
    fun unsupportedDesktopServicesRemainUnavailable() {
        val host = context()
        assertThrows(UnsupportedOperationException::class.java) {
            runBlocking { host.evaluateJs("https://fixture.invalid", "original fixture", 1000) }
        }
        assertThrows(UnsupportedOperationException::class.java) { host.createBitmap(1, 1) }
        assertTrue(requests.isEmpty())
    }
}
