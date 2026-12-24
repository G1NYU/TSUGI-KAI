package org.tsugi.reader.redo.qa;

/** Test-only JVM linkage probe; no source is opened and no network call is made. */
public final class PackageLinkage {
    private static final String PREFIX = "org.tsugi.reader.redo.host.";
    private PackageLinkage() {}

    public static void main(String[] args) throws ReflectiveOperationException {
        if (args.length != 0) throw new IllegalArgumentException("Unexpected linkage probe arguments");
        ClassLoader loader = PackageLinkage.class.getClassLoader();
        for (String name : new String[] {
            "CatalogueMode", "TitleSummary", "SavedTitle", "CatalogueBatch",
            "ChapterSummary", "TitleDetails", "PageSet", "PageBytes",
            "DesktopLoaderContext", "RedoSourceSession", "RedoSessionProtocol",
            "RedoSessionMain", "MangaDexTransport", "RedoPublicTransport"
        }) {
            Class<?> type = Class.forName(PREFIX + name, false, loader);
            type.getDeclaredConstructors();
            type.getDeclaredFields();
            type.getDeclaredMethods();
        }
        System.out.println("Production Redo host types linked without the test classpath.");
    }
}
