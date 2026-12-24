package org.tsugi.reader.redo;

import java.io.IOException;

/** The native owner releases this gate only after assigning the child to its Job Object. */
public final class SessionGate {
    private SessionGate() {}

    public static void main(String[] args) {
        try {
            // The pinned host resolves the canonical source after containment.
            // Unlike InventoryGate, keep stdin open for the framed session.
            if (args.length != 1 || !args[0].matches("[A-Z_][A-Z0-9_]{3,255}") || System.in.read() != 1) {
                System.exit(2);
                return;
            }
            Class.forName("org.tsugi.reader.redo.host.RedoSessionMain")
                .getMethod("run", String.class).invoke(null, args[0]);
        } catch (IOException | ReflectiveOperationException | LinkageError rejected) {
            System.err.println("Redo session bootstrap failed.");
            System.exit(1);
        }
    }
}
