package org.tsugi.reader.redo.host

/** Test-only unresponsive child for native timeout and cancellation tests. */
internal object RedoBlockedSessionMain {
    @JvmStatic
    fun main(args: Array<String>) {
        if (args.isNotEmpty() || System.`in`.read() != 1) kotlin.system.exitProcess(2)
        Thread.sleep(120_000L)
    }
}
