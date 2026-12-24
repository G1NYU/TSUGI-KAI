package org.tsugi.reader.redo;

import java.nio.charset.StandardCharsets;
import java.util.HashSet;
import java.util.List;
import java.util.Set;
import org.json.JSONArray;
import org.json.JSONObject;
import org.koitharu.kotatsu.parsers.ParsersBundle;
import org.koitharu.kotatsu.parsers.core.ParsersBundleImpl;
import org.koitharu.kotatsu.parsers.model.ParserMangaSource;

/** Read-only desktop JVM inventory probe; no source network access. */
public final class SourceInventory {
    private static final String ENGINE = "kotatsu-redo";
    private static final int MAX_SOURCES = 10_000;
    private static final int MAX_BYTES = 8 * 1024 * 1024;

    private SourceInventory() {}

    public static void main(String[] args) {
        if (args.length != 1 || !args[0].equals("inventory")) {
            System.err.println("Unsupported Redo inventory command.");
            System.exit(2);
        }
        // Parser constructors may log. Keep diagnostics off the JSON pipe.
        var protocolOutput = System.out;
        System.setOut(System.err);
        try {
            byte[] output = inventory(ParsersBundleImpl.INSTANCE).toString().getBytes(StandardCharsets.UTF_8);
            if (output.length > MAX_BYTES) throw new IllegalStateException("Inventory exceeds byte limit");
            protocolOutput.write(output, 0, output.length);
            protocolOutput.write('\n');
            protocolOutput.flush();
            if (protocolOutput.checkError()) System.exit(1);
        } catch (RuntimeException | LinkageError error) {
            System.err.println("Could not enumerate the pinned Redo JVM sources.");
            System.exit(1);
        }
    }

    private static JSONObject inventory(ParsersBundle bundle) {
        List<ParserMangaSource> sources = bundle.getSources();
        if (sources.isEmpty() || sources.size() > MAX_SOURCES) throw new IllegalStateException("Invalid inventory size");
        Set<String> ids = new HashSet<>();
        for (ParserMangaSource source : sources) {
            String id = checkedText(source.getName(), 256, false);
            if (!ids.add(id) || !source.equals(bundle.findSource(id))) throw new IllegalStateException("Invalid source identity");
            checkedText(source.getTitle(), 500, false);
            checkedText(source.getLocale(), 64, true);
        }
        JSONArray nodes = new JSONArray(SourceDescriptors.describe(bundle));
        return new JSONObject().put("engine", ENGINE)
            .put("apiVersion", bundle.getApiVersion())
            .put("revision", checkedText(bundle.getRevision(), 64, false))
            .put("totalCount", sources.size()).put("complete", true).put("nodes", nodes);
    }

    private static String checkedText(String text, int limit, boolean allowEmpty) {
        if (text == null || (!allowEmpty && text.isBlank()) || text.codePointCount(0, text.length()) > limit
            || text.codePoints().anyMatch(Character::isISOControl)) {
            throw new IllegalStateException("Invalid source metadata");
        }
        return text;
    }
}
