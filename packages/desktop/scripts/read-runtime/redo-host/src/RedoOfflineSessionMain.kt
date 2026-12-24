package org.tsugi.reader.redo.host

/** Test-only entry point: all upstream HTTP requests are intercepted locally. */
internal object RedoOfflineSessionMain {
    @JvmStatic
    fun main(args: Array<String>) {
        // Read the native gate before constructing a parser or HTTP client.
        if (args.isNotEmpty() || System.`in`.read() != 1) {
            kotlin.system.exitProcess(2)
        }
        val fixture = RedoHostTest()
        RedoSessionProtocol(fixture.offlineSession()).serve(System.`in`, System.out)
    }
}
