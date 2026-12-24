package org.tsugi.reader.redo;

import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;

/** Original offline fixture, compiled only in native transport QA. */
public final class SourceInventory {
    public static void main(String[] args) throws Exception {
        if (args.length != 1 || !args[0].equals("inventory")) System.exit(2);
        String mode = Files.readString(Path.of("fixture-mode")).trim();
        switch (mode) {
            case "ok" -> System.out.write(("{\"engine\":\"kotatsu-redo\",\"apiVersion\":2,"
                + "\"revision\":\"d036a84e90\",\"totalCount\":1,\"complete\":true,\"nodes\":["
                + "{\"identity\":{\"kind\":\"source\",\"engine\":\"kotatsu-redo\",\"id\":\"FIXTURE_SOURCE\"},"
                + "\"name\":\"Original fixture\",\"lang\":\"pt-BR\",\"contentType\":\"COMICS\",\"upstreamBroken\":false,\"domains\":[\"reader.example.org\"]}]}\n")
                .getBytes(StandardCharsets.UTF_8));
            case "malformed" -> System.out.print("not-json");
            case "exit" -> System.exit(17);
            case "oversize" -> {
                byte[] chunk = new byte[8192];
                for (int i = 0; i < 1026; i++) System.out.write(chunk);
                System.out.flush();
            }
            case "sleep" -> {
                Files.writeString(Path.of("fixture-started"), "started");
                Thread.sleep(60_000);
                Files.writeString(Path.of("fixture-orphaned"), "orphaned");
            }
            default -> System.exit(3);
        }
    }
}
