package org.tsugi.reader.redo;

/** Native-owned one-shot bootstrap. Never load parser code before job assignment. */
public final class InventoryGate {
    private InventoryGate() {}

    public static void main(String[] args) {
        try {
            // Exactly one byte, followed by EOF, from the native owner.
            if (args.length != 0 || System.in.read() != 1 || System.in.read() != -1) {
                System.exit(2);
                return;
            }
            Class.forName("org.tsugi.reader.redo.SourceInventory")
                .getMethod("main", String[].class)
                .invoke(null, (Object) new String[] {"inventory"});
        } catch (java.io.IOException | ReflectiveOperationException | LinkageError rejected) {
            System.err.println("Redo inventory bootstrap failed.");
            System.exit(1);
        }
    }
}
