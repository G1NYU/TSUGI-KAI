package org.tsugi.reader.redo.host

import org.koitharu.kotatsu.parsers.DirectParsersAccess
import org.koitharu.kotatsu.parsers.core.ParsersBundleImpl

/** Loaded only by the native-owned Java gate after process containment. */
@OptIn(DirectParsersAccess::class)
internal object RedoSessionMain {
    @JvmStatic
    fun run(source: String) {
        val protocolOutput = System.out
        // Unexpected library logging must not corrupt the framed stdout pipe.
        System.setOut(System.err)
        val legacy = source == "MANGADEX"
        val context = DesktopLoaderContext(ParsersBundleImpl,
            if (legacy) MangaDexTransport.client() else RedoPublicTransport.client())
        val session = RedoSourceSession.open(context, source)
        RedoSessionProtocol(session).serve(System.`in`, protocolOutput)
    }
}
