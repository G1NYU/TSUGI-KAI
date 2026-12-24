# Reader source and layout compatibility

This development batch starts from the Windows-verified TSUGI v0.1.21 code. It does not replace the published installer or change the Reader sidebar, shelf, or existing edition links.

## LNReader repositories and source requests

In **Read → Light Novels → Extensions**, paste a published LNReader `.dist/plugins.min.json` URL. The last successful repositories remain available from **Extension repository → Saved repositories**. Loading the list does not install or run any script. An explicit branch or tag is resolved with GitHub, and a commit permalink already has an immutable identity. Bundle paths are read only at that exact commit in the same repository. A different repository can offer other releases or sources; the same installed bundle cannot overwrite an existing approval.

The guest's `fetch()` now supports the same bounded anonymous GET requests as the existing `@libs/fetch` shim. It does not use a browser connection, forward credentials, relax site or redirect rules, or make arbitrary writes. The legacy native approval for the exact audited Madara chapter list is unchanged. For example, [Rainofsnow’s LNReader implementation](https://github.com/LNReader/lnreader-plugins/blob/e592ea45e1a919bf2bded40460fec4b4257d53a9/plugins/english/rainofsnow.ts#L152) uses global `fetch` for search and chapter text.

An offline comparison of the same official catalogue snapshot, `8b9f745b35eaac6c5592c87a0097bd197a3a7544`, exercises the production QuickJS build: 383 eligible descriptors, 380 described successfully, 347 reached a first search request (346 before), and 73/73 Madara fixtures returned chapter lists and readable chapter text. It does not measure live availability or imply all 383 install or read successfully. Sites that require login, intercept anonymous access, or have changed parsers still need source-side fixes.

## Tsundoku repositories are a separate format

[Tsundoku’s source API](https://github.com/tsundoku-otaku/tsundoku/blob/3d4ad134bcbc144b86619ca6b566810678acc77a/source-api/src/main/kotlin/eu/kanade/tachiyomi/source/Source.kt) requires a text-aware source (`isNovelSource`, `fetchPageText`). NovelSourcery’s [repository revision](https://github.com/NovelSourcery/extensions/tree/c8d7905017f53178399d9299879af05012ee314a) has a gzip-compressed Protobuf index referencing APKs and JVM JARs, not LNReader JavaScript. The verified index has 191 packages and 200 sources; an identical numeric source ID can appear under two packages. A binary loader must retain repository and package identity, not merge by ID alone.

TSUGI’s pinned [Suwayomi Source API](https://github.com/Suwayomi/Suwayomi-Server/blob/9f8cc818b5df6d0e7e10e0de415903635d2c04de/server/src/main/kotlin/eu/kanade/tachiyomi/source/Source.kt) lacks the novel text contract. Its current manga JVM runs with local account permissions. TSUGI therefore identifies this URL format and says it cannot run these extensions. Neither unpacking APKs nor reusing the manga JVM is a sufficient implementation. Before enabling this format, a separate, sandboxed adapter needs an end-to-end synthetic JAR test: exact package approval, search, edition, chapter list, inert text, cancellation, and rejection of file/credential access.

For the known NovelSourcery repository only, **Find matching LNReader extensions** is a separate, explicit action. It reads the same publisher’s [JSON companion](https://raw.githubusercontent.com/NovelSourcery/extensions/c8d7905017f53178399d9299879af05012ee314a/index.json), pinned to the current branch commit, and compares safe novel source origins with the official LNReader catalogue. The [publisher builds both index formats from the same object](https://github.com/NovelSourcery/extensions-source/blob/0247c89b84b301d13f90127a711bb7d186d7ed5b/.github/scripts/publish-repo.py#L202-L220). Only exact, one-to-one HTTPS origins are offered; mirrors, ambiguous cases, APK/JAR URLs, and signing claims are ignored. The inspected snapshots identified 107 matches of 155 eligible origins (4 ambiguous and 44 unmatched). A match means the same website, not identical language, paths, catalogue IDs, or known working chapters. Each resulting JavaScript extension still requires the normal approval. No content or progress is moved between formats.

## EPUB reading layout

Use the existing Books reader settings to choose a custom reading width without losing the standard presets. The control is for reflowable EPUB, not fixed-layout PDF pages. It takes its cue from Readest's [maximum column width](https://github.com/readest/readest/blob/b23ddaf635e5a398324665647553a8625def7c06/apps/readest-app/src/app/reader/components/FoliateViewer.tsx). The feature uses the existing TSUGI isolated EPUB engine; no new third-party viewer or data service is added.

## Reading a downloaded novel chapter

Use the download action on a chapter row, or select several chapters from the edition's chapter list and choose **Download selected**. The batch works through the selected exact chapters one at a time; it does not fetch the whole book. Locked and already saved chapters are not selectable. Stopping a batch keeps completed chapters and leaves unfinished selections available to retry. **Light Novels → Downloads** reads the local text with the existing novel reading controls, even if the extension has since been removed or updated. The last visible paragraph is remembered separately for that exact download. Removing a local copy also removes its offline position. Titles sharing a display name are not merged. Online reads reuse a download only when the exact extension digest, edition and chapter all match. Local chapter copies and bookmarks do not sync to a service or move between different reading sources.

## Moving a Light Novel shelf

The shelf’s backup menu exports an unencrypted versioned JSON file with title metadata, exact MangaBaka catalogue IDs, and manually recorded chapter and volume counts. On import, review the additions before confirming. The review appends new rows and skips conflicts without overwriting existing titles, ebook links, or progress. Source paths and links, downloaded text, paragraph position, ebooks, credentials, and installed extensions are not in the file. This is separate from the app-wide Portable Backup format.

## Discovering titles

**Light Novels → Catalogue** can show popular entries from MangaBaka before the first search. The initial request contains no account data or search term and happens only when opening Catalogue. The same safe metadata and cover rules apply. Catalogue entries can be saved without installing a source or owning a file; they do not include chapters or grant reading access.

A separate **Free previews** group links to four samples supplied by [J-Novel Club](https://j-novel.club/faq), even when the catalogue lookup is unavailable. These links open the publisher’s reader in the default browser. TSUGI does not prefetch, embed, store, or grant access to paid chapters, and it does not associate these links with a lookalike manga edition.
