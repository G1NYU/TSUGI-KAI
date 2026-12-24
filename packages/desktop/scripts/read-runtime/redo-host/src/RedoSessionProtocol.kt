package org.tsugi.reader.redo.host

import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.runBlocking
import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener
import java.io.DataInputStream
import java.io.DataOutputStream
import java.io.InputStream
import java.io.OutputStream
import java.nio.ByteBuffer
import java.nio.charset.CodingErrorAction

/**
 * Versioned, private stdio protocol for one native-owned source session.
 * Frames are big-endian length + UTF-8 JSON, then exactly bodyBytes image
 * bytes for page responses. The caller owns process lifetime and deadlines.
 * No URL, file path, header, arbitrary parser name or script is an operation.
 */
internal class RedoSessionProtocol(private val session: RedoSourceSession) {
    companion object {
        const val VERSION = 1
        const val MAX_REQUEST = 4096
        const val MAX_METADATA = 8 * 1024 * 1024
        const val MAX_IMAGE = 16 * 1024 * 1024
    }

    private data class Result(val data: JSONObject, val image: ByteArray = byteArrayOf())

    fun serve(input: InputStream, output: OutputStream) = runBlocking {
        val reader = DataInputStream(input)
        val writer = DataOutputStream(output)
        var sequence = 1L
        while (true) {
            val first = reader.read()
            if (first < 0) break // clean EOF from the owning native process
            val length = (first shl 24) or (reader.readUnsignedByte() shl 16) or
                (reader.readUnsignedByte() shl 8) or reader.readUnsignedByte()
            require(length in 1..MAX_REQUEST) { "Invalid request frame size" }
            val raw = ByteArray(length)
            reader.readFully(raw)
            val text = Charsets.UTF_8.newDecoder()
                .onMalformedInput(CodingErrorAction.REPORT)
                .onUnmappableCharacter(CodingErrorAction.REPORT)
                .decode(ByteBuffer.wrap(raw)).toString()
            val tokener = JSONTokener(text)
            val request = tokener.nextValue() as? JSONObject ?: error("Invalid request envelope")
            require(tokener.nextClean() == '\u0000') { "Trailing request data" }
            require(integer(request, "version") == VERSION.toLong()
                && integer(request, "seq") == sequence && sequence <= Int.MAX_VALUE) { "Invalid protocol sequence" }
            val kind = request.get("kind") as? String ?: error("Invalid command")
            var shutdown = false
            val result = try {
                if (kind == "shutdown") {
                    fields(request)
                    shutdown = true
                    Result(JSONObject().put("kind", "closed"))
                } else {
                    dispatch(request, kind)
                }
            } catch (_: TimeoutCancellationException) {
                replyError(writer, sequence, "timeout")
                sequence++
                continue
            } catch (_: UnsupportedOperationException) {
                replyError(writer, sequence, "unsupported")
                sequence++
                continue
            } catch (_: IllegalArgumentException) {
                replyError(writer, sequence, "rejected")
                sequence++
                continue
            } catch (_: Exception) {
                // Never return parser URLs, headers, stack traces or raw errors.
                replyError(writer, sequence, "source-failed")
                sequence++
                continue
            }
            val metadata = envelope(sequence)
                .put("data", result.data).put("error", JSONObject.NULL)
                .put("bodyBytes", result.image.size)
            val bytes = metadata.toString().toByteArray(Charsets.UTF_8)
            if (bytes.size > MAX_METADATA || result.image.size > MAX_IMAGE) {
                replyError(writer, sequence, "rejected")
            } else {
                writer.writeInt(bytes.size)
                writer.write(bytes)
                writer.write(result.image)
                writer.flush()
            }
            if (shutdown) break
            sequence++
        }
    }

    private fun envelope(seq: Long) = JSONObject().put("version", VERSION).put("seq", seq)

    private fun replyError(writer: DataOutputStream, seq: Long, error: String) {
        val bytes = envelope(seq).put("data", JSONObject.NULL).put("error", error)
            .put("bodyBytes", 0).toString().toByteArray(Charsets.UTF_8)
        writer.writeInt(bytes.size)
        writer.write(bytes)
        writer.flush()
    }

    private fun fields(request: JSONObject, vararg names: String) {
        require(request.keySet() == setOf("version", "seq", "kind", *names)) { "Unexpected command fields" }
    }

    private fun integer(request: JSONObject, key: String): Long = when (val value = request.get(key)) {
        is Int -> value.toLong()
        is Long -> value
        else -> throw IllegalArgumentException("Expected integer")
    }

    private fun string(request: JSONObject, key: String, limit: Int): String {
        val value = request.get(key) as? String ?: throw IllegalArgumentException("Expected string")
        require(value.isNotBlank() && value.length <= limit && value.none { it.isISOControl() })
        return value
    }

    private fun title(value: TitleSummary): JSONObject = JSONObject()
        .put("id", value.id).put("title", value.title).put("authors", JSONArray(value.authors))
        .put("contentRating", value.contentRating ?: JSONObject.NULL)
        .put("state", value.state ?: JSONObject.NULL)

    private fun catalogue(value: CatalogueBatch) = Result(JSONObject().put("kind", "catalogue")
        .put("items", JSONArray(value.items.map(::title)))
        .put("nextOffset", value.nextOffset ?: JSONObject.NULL))

    private fun chapter(value: ChapterSummary): JSONObject = JSONObject()
        .put("id", value.id).put("title", value.title ?: JSONObject.NULL)
        .put("number", value.number ?: JSONObject.NULL).put("volume", value.volume ?: JSONObject.NULL)
        .put("branch", value.branch ?: JSONObject.NULL).put("scanlator", value.scanlator ?: JSONObject.NULL)

    private fun details(value: TitleDetails) = Result(JSONObject().put("kind", "details")
        .put("title", title(value.title)).put("description", value.description ?: JSONObject.NULL)
        .put("chapters", JSONArray(value.chapters.map(::chapter))))

    private fun savedTitle(value: JSONObject): SavedTitle {
        val required = setOf("id", "title", "locator")
        require(value.keySet() == required || value.keySet() == required + "coverLocator")
        return SavedTitle(string(value, "id", 300), string(value, "title", 500),
            string(value, "locator", 4096),
            if (value.has("coverLocator")) string(value, "coverLocator", 4096) else null)
    }

    private suspend fun dispatch(request: JSONObject, kind: String): Result = when (kind) {
        "ready" -> {
            fields(request)
            Result(JSONObject().put("kind", "ready").put("source", session.sourceId))
        }
        "first" -> {
            fields(request, "mode", "query")
            val mode = when (string(request, "mode", 10)) {
                "popular" -> CatalogueMode.POPULAR
                "latest" -> CatalogueMode.LATEST
                "search" -> CatalogueMode.SEARCH
                else -> throw IllegalArgumentException("Invalid catalogue mode")
            }
            val query = if (request.isNull("query")) null else string(request, "query", 300)
            catalogue(session.first(mode, query))
        }
        "next" -> {
            fields(request)
            catalogue(session.next())
        }
        "details" -> {
            fields(request, "id")
            details(session.details(string(request, "id", 300)))
        }
        "snapshot" -> {
            fields(request, "id")
            val value = session.snapshot(string(request, "id", 300))
            Result(JSONObject().put("kind", "snapshot").put("saved", JSONObject()
                .put("id", value.id).put("title", value.title).put("locator", value.locator)
                .apply { value.coverLocator?.let { put("coverLocator", it) } }))
        }
        "restore" -> {
            fields(request, "saved")
            val value = request.getJSONObject("saved")
            details(session.restore(savedTitle(value)))
        }
        "cover" -> {
            fields(request, "id", "saved")
            val id = string(request, "id", 300)
            val saved = if (request.isNull("saved")) null else {
                val value = request.getJSONObject("saved")
                savedTitle(value)
            }
            val value = session.cover(id, saved)
            Result(JSONObject().put("kind", "cover-image").put("mangaId", id)
                .put("mime", value.mime), value.bytes)
        }
        "chapter" -> {
            fields(request, "mangaId", "id")
            val value = session.openChapter(string(request, "mangaId", 300), string(request, "id", 320))
            Result(JSONObject().put("kind", "chapter").put("chapterId", value.chapterId).put("count", value.count))
        }
        "page" -> {
            fields(request, "chapterId", "index")
            val id = string(request, "chapterId", 320)
            val index = integer(request, "index")
            require(index in 0..1999)
            val value = session.page(id, index.toInt())
            Result(JSONObject().put("kind", "image").put("chapterId", id)
                .put("index", index).put("mime", value.mime), value.bytes)
        }
        "close-chapter" -> {
            fields(request, "id")
            session.closeChapter(string(request, "id", 320))
            Result(JSONObject().put("kind", "closed"))
        }
        else -> throw IllegalArgumentException("Unknown command")
    }
}
