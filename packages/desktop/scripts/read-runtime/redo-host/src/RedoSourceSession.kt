package org.tsugi.reader.redo.host

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.coroutines.withTimeout
import okhttp3.HttpUrl.Companion.toHttpUrlOrNull
import okhttp3.HttpUrl
import okhttp3.Request
import java.net.URI
import org.jsoup.Jsoup
import org.koitharu.kotatsu.parsers.MangaParser
import org.koitharu.kotatsu.parsers.model.ContentType
import org.koitharu.kotatsu.parsers.model.Manga
import org.koitharu.kotatsu.parsers.model.MangaChapter
import org.koitharu.kotatsu.parsers.model.MangaListFilter
import org.koitharu.kotatsu.parsers.model.MangaPage
import org.koitharu.kotatsu.parsers.model.MangaSource
import org.koitharu.kotatsu.parsers.model.ParserMangaSource
import org.koitharu.kotatsu.parsers.model.SortOrder
import org.koitharu.kotatsu.parsers.model.RATING_UNKNOWN

internal enum class CatalogueMode { POPULAR, LATEST, SEARCH }

internal data class TitleSummary(
    val id: String,
    val title: String,
    val authors: List<String>,
    val contentRating: String?,
    val state: String?,
)
// Private native persistence record, never a renderer response. Each
// reviewed source has a credential-free, source-specific locator codec.
internal data class SavedTitle(val id: String, val title: String, val locator: String, val coverLocator: String? = null)
internal data class CatalogueBatch(val items: List<TitleSummary>, val nextOffset: Int?)
internal data class ChapterSummary(
    val id: String,
    val title: String?,
    val number: Float?,
    val volume: Int?,
    val branch: String?,
    val scanlator: String?,
)
internal data class TitleDetails(
    val title: TitleSummary,
    val description: String?,
    val chapters: List<ChapterSummary>,
)
internal data class PageSet(val chapterId: String, val count: Int)
internal data class PageBytes(val mime: String, val bytes: ByteArray)

/**
 * One reviewed source per session. Identities include their owning source
 * and, for chapters, the owning manga. Parser URLs stay private in the JVM.
 * The caller serializes only normalized DTOs, not raw parser models.
 * Persistence, native IPC, live-network policy and UI integration are later
 * acceptance slices; this class does not start a server or expose a route.
 */
internal class RedoSourceSession private constructor(
    private val context: DesktopLoaderContext,
    private val source: ParserMangaSource,
) {
    companion object {
        private const val MAX_TITLES = 10_000
        private const val MAX_BATCH = 500
        private const val MAX_CHAPTERS = 10_000
        private const val MAX_PAGES = 2_000
        private const val MAX_IMAGE = 16 * 1024 * 1024
        private const val MAX_COVER = 4 * 1024 * 1024
        private const val TIMEOUT_MS = 30_000L
        private val SOURCE_NAME = Regex("[A-Z_][A-Z0-9_]{3,255}")
        private val IMAGE_TYPES = setOf(ContentType.MANGA, ContentType.MANHWA, ContentType.MANHUA,
            ContentType.COMICS, ContentType.ONE_SHOT, ContentType.HENTAI, ContentType.DOUJINSHI,
            ContentType.IMAGE_SET, ContentType.ARTIST_CG, ContentType.GAME_CG, ContentType.OTHER)

        fun open(context: DesktopLoaderContext, sourceId: String, fixtureSources: Set<String>? = null): RedoSourceSession {
            require(SOURCE_NAME.matches(sourceId) && (fixtureSources == null || sourceId in fixtureSources)) { "Invalid source identity" }
            val source = requireNotNull(context.parsers.findSource(sourceId)) { "Unknown Reader source" }
            require(source.name == sourceId && !source.isBroken && source.contentType in IMAGE_TYPES) {
                "Source unavailable for this image Reader host"
            }
            return RedoSourceSession(context, source)
        }
    }

    val sourceId: String get() = source.name

    private val mutex = Mutex()
    private var catalogueParser: MangaParser? = null
    private var detailParser: MangaParser? = null
    private var filter = MangaListFilter.EMPTY
    private var order: SortOrder? = null
    private var nextOffset: Int? = null
    private val seen = LinkedHashSet<String>()
    private val titles = LinkedHashMap<String, Manga>()
    private var detailsManga: String? = null
    private var chapters = emptyMap<String, MangaChapter>()
    private var openedChapter: String? = null
    private var pages = emptyList<MangaPage>()

    private fun titleId(raw: Long) = source.name + ":" + raw
    private fun chapterId(manga: Long, raw: Long) = titleId(manga) + ":" + raw

    private fun text(value: String, limit: Int, allowEmpty: Boolean = false): String {
        require(value.length <= limit && (allowEmpty || value.isNotBlank())
            && value.none { it.isISOControl() }) { "Invalid Reader metadata" }
        return value
    }

    private fun owned(modelSource: MangaSource) {
        require(modelSource.name == source.name) { "Foreign Reader source identity" }
    }

    private fun summary(manga: Manga): TitleSummary {
        owned(manga.source)
        text(manga.url, 4096)
        require(manga.authors.size <= 100) { "Too many authors" }
        return TitleSummary(titleId(manga.id), text(manga.title, 500),
            manga.authors.map { text(it, 500) }.sorted(), manga.contentRating?.name, manga.state?.name)
    }

    private fun chooseOrder(parser: MangaParser, mode: CatalogueMode): SortOrder {
        val supported = parser.availableSortOrders
        val order = when (mode) {
            CatalogueMode.POPULAR -> if (SortOrder.POPULARITY in supported) SortOrder.POPULARITY
                else requireNotNull(SortOrder.entries.firstOrNull { it in supported }) { "Source has no sort order" }
            CatalogueMode.LATEST -> SortOrder.UPDATED
            CatalogueMode.SEARCH -> {
                if (!parser.filterCapabilities.isSearchSupported) throw UnsupportedOperationException("Source does not support search")
                if (SortOrder.RELEVANCE in supported) SortOrder.RELEVANCE
                else requireNotNull(SortOrder.entries.firstOrNull { it in supported }) { "Source has no sort order" }
            }
        }
        if (order !in supported) throw UnsupportedOperationException("Requested catalogue mode is unsupported")
        return order
    }

    suspend fun first(mode: CatalogueMode, query: String? = null): CatalogueBatch = mutex.withLock {
        val checkedQuery = when (mode) {
            CatalogueMode.SEARCH -> text(requireNotNull(query).trim(), 300)
            else -> { require(query == null) { "Query is only valid for search" }; null }
        }
        // Some parsers maintain internal paginator state. Reset the catalogue
        // parser per query, independently of the current reading session.
        val nextParser = context.newParserInstance(source)
        owned(nextParser.source)
        val nextOrder = chooseOrder(nextParser, mode)
        val nextFilter = MangaListFilter(query = checkedQuery)
        val raw = withTimeout(TIMEOUT_MS) { nextParser.getList(0, nextOrder, nextFilter) }
        val staged = stageCatalogue(raw, 0, emptySet())
        catalogueParser = nextParser
        order = nextOrder
        filter = nextFilter
        seen.clear()
        accept(staged)
    }

    suspend fun next(): CatalogueBatch = mutex.withLock {
        val current = requireNotNull(catalogueParser) { "Open a catalogue first" }
        val offset = nextOffset ?: return@withLock CatalogueBatch(emptyList(), null)
        val raw = withTimeout(TIMEOUT_MS) { current.getList(offset, requireNotNull(order), filter) }
        accept(stageCatalogue(raw, offset, seen))
    }

    private data class StagedCatalogue(
        val models: Map<String, Manga>,
        val items: List<TitleSummary>,
        val next: Int?,
    )

    private fun stageCatalogue(raw: List<Manga>, offset: Int, seen: Set<String>): StagedCatalogue {
        require(raw.size <= MAX_BATCH && offset + raw.size <= MAX_TITLES) { "Catalogue exceeds host limit" }
        val staged = LinkedHashMap<String, Manga>()
        val rows = ArrayList<TitleSummary>()
        for (manga in raw) {
            val row = summary(manga)
            val previous = staged[row.id] ?: titles[row.id]
            require(previous == null || previous.url == manga.url) { "Conflicting Reader identity" }
            if (staged.put(row.id, manga) == null && row.id !in seen) rows.add(row)
        }
        require(titles.size + staged.keys.count { it !in titles } <= MAX_TITLES) { "Session title limit reached" }
        // Upstream offset is the raw result count, not the deduplicated
        // visible count. A short nonempty batch is not evidence of EOF.
        val next = (offset + raw.size).takeIf { raw.isNotEmpty() && it < MAX_TITLES }
        return StagedCatalogue(staged, rows, next)
    }

    private fun accept(staged: StagedCatalogue): CatalogueBatch {
        titles.putAll(staged.models)
        seen.addAll(staged.models.keys)
        nextOffset = staged.next
        return CatalogueBatch(staged.items, nextOffset)
    }

    private fun savedLocation(locator: String): Pair<String, String> {
        text(locator, 4096)
        if (source.name == "MANGADEX") {
            require(Regex("[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}").matches(locator)) {
                "Invalid MangaDex locator"
            }
            return locator to "https://mangadex.org/title/$locator"
        }

        // The private locator is the parser-owned Manga.url, not a URL a
        // renderer can choose. Keep its exact spelling for getDetails,
        // but derive a credential-free publicUrl against a declared domain.
        val parser = context.newParserInstance(source)
        owned(parser.source)
        val base = requireNotNull("https://${parser.domain}/".toHttpUrlOrNull())
        val raw = URI(locator)
        require(raw.rawUserInfo == null && raw.rawQuery == null && raw.rawFragment == null &&
            !locator.startsWith("//") && '\\' !in locator) { "Unsupported title locator" }
        val url: HttpUrl = requireNotNull(base.resolve(locator)) { "Unsupported title locator" }
        val declared = parser.configKeyDomain.presetValues
        require(RedoPublicTransport.isAllowedUrl(url) && url.host in declared.mapNotNull {
            "https://$it/".toHttpUrlOrNull()?.host
        }) { "Title locator does not belong to this source" }
        return locator to url.toString()
    }

    private fun persistableCover(value: String?): String? = value?.toHttpUrlOrNull()
        ?.takeIf { source.name != "MANGADEX" && it.toString().length <= 4096 &&
            RedoPublicTransport.isAllowedUrl(it) && it.query == null && it.fragment == null }
        ?.toString()

    suspend fun snapshot(id: String): SavedTitle = mutex.withLock {
        val model = requireNotNull(titles[id]) { "Unknown source-local title" }
        val summary = summary(model)
        require(summary.id == id)
        SavedTitle(id, summary.title, savedLocation(model.url).first, persistableCover(model.coverUrl))
    }

    private fun savedSeed(saved: SavedTitle): Manga {
        val prefix = source.name + ":"
        require(saved.id.startsWith(prefix))
        val rawId = saved.id.removePrefix(prefix).toLong()
        require(saved.id == titleId(rawId))
        val (locator, publicUrl) = savedLocation(saved.locator)
        val title = text(saved.title, 500)
        val previous = titles[saved.id]
        require(previous == null || previous.url == locator) { "Saved identity conflicts with session" }
        // The seed follows the pinned MangaParser getDetails contract.
        // On success the real parser must return the same ID and locator.
        return Manga(id = rawId, title = title, altTitles = emptySet(), url = locator,
            publicUrl = publicUrl, rating = RATING_UNKNOWN,
            contentRating = null, coverUrl = persistableCover(saved.coverLocator), tags = emptySet(), state = null,
            authors = emptySet(), source = source)
    }

    suspend fun restore(saved: SavedTitle): TitleDetails = mutex.withLock {
        loadDetails(savedSeed(saved))
    }

    suspend fun cover(id: String, saved: SavedTitle?): PageBytes = mutex.withLock {
        require(saved == null || saved.id == id)
        // A saved title may be absent from a restarted worker. Restore only
        // its metadata through a separate parser instance; never publish
        // that detail response or reset another title's active chapter.
        val known = titles[id]
        val model = if (known != null) known else {
            val seed = savedSeed(requireNotNull(saved) { "Unknown source-local title" })
            val parser = context.newParserInstance(source)
            owned(parser.source)
            withTimeout(TIMEOUT_MS) { parser.getDetails(seed) }.also {
                owned(it.source)
                require(it.id == seed.id && it.url == seed.url) { "Cover identity changed" }
            }
        }
        owned(model.source)
        require(titleId(model.id) == id)
        val url = requireNotNull(model.coverUrl?.toHttpUrlOrNull()) { "Cover unavailable" }
        val request = Request.Builder().url(url).get().tag(MangaSource::class.java, source)
        if (source.name == "MANGADEX") {
            require(MangaDexTransport.allowedCover(url) &&
                url.encodedPathSegments[1] == savedLocation(model.url).first) { "Unreviewed cover location" }
        } else {
            require(RedoPublicTransport.isAllowedUrl(url)) { "Unsupported cover URL" }
            val parser = context.newParserInstance(source)
            owned(parser.source)
            request.headers(parser.getRequestHeaders())
        }
        fetchImage(request.build(), MAX_COVER)
    }

    suspend fun details(id: String): TitleDetails = mutex.withLock {
        val old = requireNotNull(titles[id]) { "Unknown source-local title" }
        loadDetails(old)
    }

    private suspend fun loadDetails(old: Manga): TitleDetails {
        val id = titleId(old.id)
        val current = context.newParserInstance(source)
        owned(current.source)
        val fresh = withTimeout(TIMEOUT_MS) { current.getDetails(old) }
        owned(fresh.source)
        require(fresh.id == old.id && fresh.url == old.url && titleId(fresh.id) == id) { "Title identity changed" }
        val raw = fresh.chapters.orEmpty()
        require(raw.size <= MAX_CHAPTERS) { "Chapter list exceeds host limit" }
        val indexed = LinkedHashMap<String, MangaChapter>()
        val rows = raw.map { chapter ->
            owned(chapter.source)
            text(chapter.url, 4096)
            val chapterId = chapterId(fresh.id, chapter.id)
            require(indexed.put(chapterId, chapter) == null) { "Duplicate chapter identity" }
            ChapterSummary(chapterId, chapter.title?.let { text(it, 500, true) },
                chapter.number.takeIf { it.isFinite() && it > 0f },
                chapter.volume.takeIf { it > 0 }, chapter.branch?.let { text(it, 500, true) },
                chapter.scanlator?.let { text(it, 500, true) })
        }
        val title = summary(fresh)
        val description = fresh.description?.let {
            require(it.length <= 64 * 1024) { "Description exceeds host limit" }
            Jsoup.parse(it).text().take(20_000)
        }
        // Publish only the validated result. A failed detail refresh leaves
        // the previously accepted parser and chapters available.
        require(id in titles || titles.size < MAX_TITLES) { "Session title limit reached" }
        titles[id] = fresh
        detailParser = current
        detailsManga = id
        chapters = indexed
        openedChapter = null
        pages = emptyList()
        return TitleDetails(title, description, rows)
    }

    suspend fun openChapter(mangaId: String, id: String): PageSet = mutex.withLock {
        require(mangaId == detailsManga) { "Chapter is not owned by the selected title" }
        val chapter = requireNotNull(chapters[id]) { "Unknown source-local chapter" }
        val current = requireNotNull(detailParser)
        val raw = withTimeout(TIMEOUT_MS) { current.getPages(chapter) }
        require(raw.isNotEmpty() && raw.size <= MAX_PAGES) { "Invalid chapter page count" }
        val ids = HashSet<Long>()
        raw.forEach {
            owned(it.source)
            text(it.url, 4096)
            require(ids.add(it.id)) { "Duplicate page identity" }
        }
        pages = raw.toList()
        openedChapter = id
        PageSet(id, pages.size)
    }

    suspend fun page(chapterId: String, index: Int): PageBytes = mutex.withLock {
        require(chapterId == openedChapter && index in pages.indices) { "Page is not part of the active chapter" }
        val current = requireNotNull(detailParser)
        val resolved = withTimeout(TIMEOUT_MS) { current.getPageUrl(pages[index]) }
        val url = requireNotNull(resolved.toHttpUrlOrNull()) { "Unsupported page URL" }
        require(url.isHttps && url.username.isEmpty() && url.password.isEmpty()) { "Unsupported page URL" }
        // The private HTTP client is provided by the trusted host. No raw
        // URL, headers or cookies are accepted from the renderer.
        val request = Request.Builder().url(url).get()
            .tag(MangaSource::class.java, source).headers(current.getRequestHeaders()).build()
        fetchImage(request, MAX_IMAGE)
    }

    private suspend fun fetchImage(request: Request, limit: Int): PageBytes = withContext(Dispatchers.IO) {
        context.httpClient.newCall(request).execute().use { reply ->
            require(reply.isSuccessful) { "Image request failed" }
            val body = requireNotNull(reply.body)
            val type = body.contentType()
            val mime = type?.let { it.type + "/" + it.subtype } ?: ""
            require(mime in setOf("image/png", "image/jpeg", "image/gif", "image/webp")) { "Unsupported image" }
            require(body.contentLength() <= limit) { "Image exceeds host limit" }
            val bytes = body.byteStream().use { it.readNBytes(limit + 1) }
            require(bytes.isNotEmpty() && bytes.size <= limit && imageHeader(mime, bytes)) { "Invalid image" }
            PageBytes(mime, bytes)
        }
    }

    suspend fun closeChapter(id: String): Unit = mutex.withLock {
        require(id == openedChapter) { "Chapter is not active" }
        openedChapter = null
        pages = emptyList()
    }

    private fun imageHeader(mime: String, bytes: ByteArray): Boolean = when (mime) {
        "image/png" -> bytes.size >= 8 && bytes.copyOfRange(0, 8).contentEquals(
            byteArrayOf(0x89.toByte(), 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))
        "image/jpeg" -> bytes.size >= 3 && bytes[0] == 0xff.toByte() && bytes[1] == 0xd8.toByte() && bytes[2] == 0xff.toByte()
        "image/gif" -> bytes.size >= 6 && (String(bytes, 0, 6, Charsets.US_ASCII) in setOf("GIF87a", "GIF89a"))
        "image/webp" -> bytes.size >= 12 && String(bytes, 0, 4, Charsets.US_ASCII) == "RIFF"
            && String(bytes, 8, 4, Charsets.US_ASCII) == "WEBP"
        else -> false
    }
}
