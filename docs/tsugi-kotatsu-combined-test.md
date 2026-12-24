# Kotatsu Redo / Beta 2 combined Windows test candidate

**December 16 — Combined installer checks.** The latest owner test found a small scrolling improvement and stable controls. Verify the remaining Movies Home maximize/Restore delay and check for black edges on the next Windows build. The AIO Live TV shelf after channel removal is a separate deferred report. See [Watch acceptance](watch-live-acceptance.md).

This is a test-only integration branch. It combines the `d6666333` Movies Restore and Beta 2 visual baseline with the Kotatsu handoff `35ac3af0`, including Suwayomi/Mihon refresh, upgrade, source WebView and cache recovery. Neither the public Beta 1 nor stable releases are changed. Harbor and Kaisoku remain out of scope.

| Milestone | What this change implements | Acceptance evidence required |
| --- | --- | --- |
| RE2g | The pinned JVM generates canonical source metadata and default/alternate domains offline. TSUGI joins the pasted Kotatsu directory by source name, domain, language and content type; ambiguous, broken and unsupported entries cannot activate a parser. A valid bundled source starts its own session. An explicit source switch drops the old worker and pagination, and delayed page/progress/close calls cannot open a worker. | Verified runtime manifest, pasted public directory counts, registry/redirect/isolation fixtures, Windows compile. |
| RE2h | Ordinary public HTTPS with validated DNS and address handling, bounded requests/images, restricted redirects and isolated session cookies. Known unsupported services fail explicitly. A private, source-owned portable locator preserves reading across JVM restarts; legacy MangaDex UUID records are accepted unchanged. Kotatsu reuses Reader search, language, chapter-count and alternating-row styles. | Original pinned MangaDex API and non-MangaDex HTML fixtures; real compatible-source smoke where available; desktop and compact browser captures and retained Suwayomi state. |
| RE2i | Dedicated Windows test packaging gate stages a byte-verified Kotlin/JVM runtime plus accompanying source and notices. No Android DEX or downloaded code is executed from a pasted repository. | Exact source checks and Windows test installer artifact, both installation scopes, upgrade behavior, packaged Reader JVM startup, verified SHA-256. |

The initial host does not run parser JavaScript or WebViews, execute access challenges, authenticate to catalogue sites, or transform bitmap pages. Individual sites can be down or need unsupported capabilities; an eligible parser match is not a live check. Generic persisted locators exclude credentials, query strings and fragments. Kotatsu Reader storage is separate from Suwayomi; no database or installed extensions are migrated.

The combined candidate also fixes native tray menu placement: mouse activation uses the real click location when a third-party taskbar forwards the event, and keyboard activation uses the standard notification icon. The native menu stays in the corresponding monitor work area. Verify the reported top bar separately from the standard Explorer tray.

## Open in the test app

In **Reader → Settings → Extension repositories → Kotatsu repositories**, paste `https://kotatsu-83g.pages.dev/kotatsu/kotatsu-parsers-redo.json`. Add it, then use **Browse → Sources → Kotatsu sources** to select an entry with a bundled parser and browse the catalogue. Save a title, open a chapter, turn a page, then reopen it from History. On a fresh profile, the shared Reader Java runtime must be prepared first. Existing Suwayomi Sources and Extensions remain on their original path.

## Installed feedback follow-up (Dec 15)

Repository setup belongs in **Reader → Settings → Extension repositories**. The Mihon/Komikku and Kotatsu forms manage separate stores. The native Kotatsu parser inventory still ships with the test app, but it does not add a directory or repopulate one after removal. In **Browse → Sources → Kotatsu sources**, the user opens a configured directory. Removing a directory does not remove saved titles or reading progress; the older Reader runtime is unchanged.

The maintainer confirmed Kotatsu chapter images work generally; BatCave and a small set of sources are exceptions. The pinned upstream BatCave chapter parser can require WebView/JavaScript recovery when normal requests do not return the chapter data. The TSUGI Kotatsu JVM does not implement that host capability. The exact cause of the reported live image failure is not established by that source inspection alone; the Suwayomi WebView is not shared with Kotatsu.

Extension cards show the current repository’s name and address before installation; identical repository names remain distinguishable in the filter. Kotatsu directories retain their address above source results and on catalogue pages. A Playwright test exercised two Mihon-compatible repositories alongside a Kotatsu directory, keyboard addition, a failed refresh, removal, replacement, and history preservation at 2048×1124 and 440×844. These are app renders with deterministic test data, not a live BatCave replay.

Watch Home, Discover and Anime use the same search palette and keep All Titles, Series, Movies and Anime available. Discover defaults to TVmaze Series; Anime defaults to Anime. The compact visual treatment preserves keyboard navigation, My Library and contextual actions. Music defaults to Kinetic Soundwave only when no valid selection was saved. These source changes do not replace the previously delivered installer.

The Watch search panel uses the current palette’s glass surface and becomes opaque when reduced transparency is requested. Only the result list scrolls. A 42-result fixture verified the track stays inside the panel, away from its rounded corners, at 2048px and 440px in Sumi and Deep Tide. Search shortcuts and filters remain visible while scrolling.
