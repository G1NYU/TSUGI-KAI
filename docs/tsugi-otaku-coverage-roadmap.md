# TSUGI: anime music, Asian drama, AMVs and light novels

Maintainer scope, 2026-12-08. This is the next release roadmap, not a feature announcement. TSUGI remains four workspaces: Watch, Listen, Read and Vault. Give the new collections a home within those workspaces instead of adding four more global destinations.

## What EverythingMoe covers and where TSUGI fits

The [EverythingMoe directory](https://everythingmoe.com/) groups media, apps, discovery and community services. Our primary fit is **Apps**; it is not necessary to imitate the entire directory or claim a listing.

| Directory areas | TSUGI scope |
| --- | --- |
| Anime, Manga, Manhwa | Keep existing Watch and Reader flows. Recheck search, linked sources, lists and continuity. No replacement providers. |
| Donghua, Schedule, Database | Check current discovery/catalogue and schedule coverage using exact title IDs. Keep differences visible; do not claim a standalone donghua catalogue until verified. |
| Music | Add the **Anime Music** area in Listen, led by theme songs, not a general popularity chart. |
| Drama | Add **Asian Drama** within Watch, with source-aware episode discovery and tracking. |
| AMV | Add a dedicated collection in Watch, connected to Anime Music by anime title where verified. |
| Novel | Add a **Light Novels** shelf in Read for saving, tracking and attaching local editions. |
| Download, Western, Tools | Keep Vault, local media and existing Reader tools. Do not reopen paused downloader expansion or widen content access with this release. |
| Games, Gacha, Quiz, Trends, Guides, Imageboards, VTuber, Cosplay, Forums, adult listings | Not new TSUGI product areas. Write only the setup guides users actually need. |

## Ordered delivery

| ID | User-facing outcome | Acceptance gate |
| --- | --- | --- |
| OT0 | Carry forward Artist header spacing, the Vault folder picker, and the current Reader exact-ID work. Remove the bottom ListenBrainz chart and its Discover-triggered fetch; keep provider shelves, recommendations, Now Playing and intentional metadata searches. | Exact source and CI recorded. Vault folder clearly described as shared by new local Vault and Watch downloads, never TorBox or old jobs. Test folder with spaces, cancel, queue, Open in Explorer, and persistence after relaunch. No invisible network call to the removed weekly chart. |
| OT1 / P2.4/B5/G2 | Reader auto-tracking: one app-owned provider sign-in, choose a default, update completed whole chapters on existing account entries. Continue independent work while registration or live test approval is pending. | [Existing tracker safety and acceptance contract](reader-tracker-delivery.md#sign-in-once--current-acceptance-plan); no past-progress upload, no title-only guess, no silent remote additions. Re-read same verified account, exact title and progress. Source switch does not retarget an old queued update; require a new verified local completion on the new source. |
| OT2 | **Anime Music:** replace the chart's discovery role with a discoverable area for anime opening, ending and insert themes, with series → season → theme → track/artist. Filter by season or theme type and save themes to a local list. | Inspect [AnimeThemes docs/source](https://github.com/AnimeThemes/animethemes-api-docs) as a metadata candidate; validate the fields and rights separately from media playback. Match the exact recording through a configured music source, preserve source/queue and mark unverified versions as search-only. Test duplicate titles, OP/ED versions, unavailable tracks, compact window, reload and existing playback. No automatic theme fetch outside the area. |
| OT3 | **Asian Drama:** add a Watch collection for dramas from South Korea, China, Japan, Thailand and India, with Taiwan and Hong Kong retained in Explore; distinction between production region, original language and translated titles matters. Search, watchlist, episode progress and the existing stream selector work as elsewhere. | Verify [TMDB Discover TV](https://developer.themoviedb.org/reference/discover-tv) region/language filters and existing sourced IDs before selecting a backend. Cover localized aliases, title collisions, animated/live-action separation, individual seasons, unavailable stream fallback and correct progress. No bundle of streams or subscription promises. |
| OT4 | **AMVs:** browse curated or user-saved videos by anime; preserve creator, source, title and original link. Use provider-approved embed when allowed, otherwise open the original video. Start with a small reviewed catalogue; keep AMVs distinct from official openings/endings. | Verify [YouTube embed and developer policies](https://developers.google.com/youtube/iframe_api_reference). Preserve credit, player controls and unavailable/age/embedding decisions; no scraping around access restrictions, unofficial downloads or forced autoplay. Test safe URL admission, duplicate saves, deletion and unavailable embeds. |
| OT5 | **Light Novels:** dedicated shelf with status, series, editions, volume or chapter progress, history, search and optional local EPUB/PDF linking. Catalogue saving works without an ebook file; continue reading works with a linked local edition. | Evaluate the [MangaBaka API](https://mangabaka.org/developers) and [AniList MediaFormat](https://docs.anilist.co/reference/enum/mediaformat) for discovery; availability, permitted use, rate limits and coverage are not yet acceptance. Current manga import explicitly excludes novels; keep that behavior unless the user chooses the novel import path. Separate manga adaptation from novel and translations, preserve local bookmarks and user progress, and no new remote progress sync until edition mapping and consent are verified. No hosted ebook content. |
| OT6 | Integrated Windows release candidate and reviewer handoff. | Reconcile [MN1–MN11/RN1–RN6](../ROADMAP.md) and [recent acceptance evidence](tsugi-navigation-next-checks.md); preserve already-shipped art, player settings, covers and duplicate-card fixes. Run unit, typecheck, lint, browser, native and packaging checks on the exact candidate. Verify installed Windows (upgrade, local state, focus, layout; use permitted live providers); check installer checksum. Prepare accurate release notes and a short EverythingMoe reviewer walkthrough with disclosure. Public GitHub release, Discord announcement and EverythingMoe submission are separate actions; do not post without authorization. |

OT0, OT2 and OT5 can progress independently of MAL registration; OT3 and OT4 must not invent playable coverage when a provider or rights gate is still open. Prefer real, small end-to-end slices over placeholder launch cards. Preview the new collection layouts in the existing TSUGI visual system before replacing any approved composition.

## Current evidence

- The Windows Vault queue and integrated browser checks passed on the folder-picker change. The installed picker check is still open. The follow-row Artist fix was verified in browser CI.
- Local Chromium covers chart removal and absence of ListenBrainz requests while Discover recommendations, artist/discography routes and active audio still work. It also covers the Vault chooser path, cancellation, narrow layout and audio imports. The native queue behavior is unchanged by the clarification copy.
- AnimeThemes API documentation is public; the small direct development-environment request returned HTTP 403. Use documented metadata fixtures while checking supported access from the intended client. Do not retry by disguising the client. No live song availability or coverage is claimed.

## First working section slices

- **OT2 • Listen → Anime Music:** explicit title search, season/year labels for distinct productions, OP/ED filters, saved themes and an intentional search handoff to the current music source. The documented metadata API covers openings and endings; insert themes and exact playable recording proof remain separate. Catalogue lookup does not run until a user searches and never plays video or audio directly. A blocked request preserves the saved list.
- **OT3 • Watch → Explore → Asian Drama:** the direct Watch hub uses the existing profile’s TMDB connection for South Korea, China, Japan, Thailand, India, Taiwan and Hong Kong. Original language and original title are shown independently of chosen production region. Cards feed exact series identity into the normal detail and episode/stream flow. Server-backed hubs and live TMDB/addon acceptance are separate.
- **OT4 • Watch → Explore → AMVs:** the direct Watch hub has local per-profile saves with honest title, creator and optional anime labels; search/filter, duplicate protection and deletion are in place. The first slice opens the original YouTube page without contacting YouTube during browsing. Curated discovery and provider-approved embeds are still open.
- **OT5 • Read → Books → Light Novels:** device-local shelf, status and separate volume/chapter progress, distinct editions, search/filter, and optional explicit links to existing EPUB/PDF files. No regular Book is silently reclassified. Online catalogue discovery, separate novel imports and remote progress sync are outside this first implementation.

Keep **OT1** open: the exact-ID Reader groundwork is not the sign-in-once workflow. Keep **OT6** open: native and full CI, live provider access, installed checks and an approved release remain separate from fixture success.


## Collection design refinement — 2026-12-08

The supplied one-page Anime Music and AMV HTML files govern the in-workspace content. Keep the existing Music transport and Watch sidebar; do not reproduce the prototype's sample browser chrome or simulated playback. In-app content should use live, attributed metadata or real saves, never prototype charts, artwork, engagement counts or videos.

| Area | Design contract and validation |
| --- | --- |
| Anime Music | Openings, Endings, Popular and series search are visible entry points before browsing detail. Show the real Japan iTunes Anime chart in provider order, labelled with its market. Track actions search the configured Music source or open the iTunes listing; they do not choose a recording or interrupt playback. AnimeThemes live request acceptance remains separate from browser fixtures. |
| AMVs | One continuous Watch page with a featured reel, rotation, filterable browse, anime/editor/soundtrack groupings, and the saved collection. Use the user's actual saved links; decorative frames are not video thumbnails. Open the original YouTube page without contacting YouTube while browsing the archive. |
| Light Novels | Keep the local shelf and separate volumes/chapters. Find titles through explicit [MangaBaka catalogue search](https://mangabaka.org/developers/guides/first-request), save exact novel records without a file, and optionally attach a local EPUB/PDF later. No account or progress writes. Match only by the provider ID; do not silently merge manual editions. MangaBaka is credited under its [non-commercial data terms](https://mangabaka.org/about/data-license). |
| Watch navigation | Match the supplied ramen bowl as a shared outline glyph in the Watch rail and Streaming Hubs. Keep focus, selection, spacing, and hit targets unchanged. |

Reference SHA-256: Anime Music HTML `0b895d3c19a4345af2fc9704e3d5ed76900da8474ed6d0b0b2b0a48b897b770a`; AMV HTML `869495fb7950752b08a436b42e0c420a67bbe5cd9e2cc741dae57832297d8971`; ramen image `906a73ee979d4e31866167cccbfa6c22abc5edf3504862d3501200241f04d6e6`. The client design check uses corresponding states at 390, 768, 1024 and 1440 pixels; fixture and live evidence stay distinct.

## Asian Drama design refinement — 2026-12-08

The supplied one-page Asian Drama HTML (SHA-256 `182fd70201ddeb553d63a3948576bdd0a00494f94d3186647866b5966e6b71c2`) governs the content inside Watch. Port the feature/program split, the Continue Watching strip, five alternating country chapters, the genre tiles and Explore filters, and My Drama List. Keep the existing Watch rail, settings, title details, source selector, and keyboard/focus restoration.

- **Real catalogue:** featured titles and art come from [TMDB Discover TV](https://developer.themoviedb.org/reference/discover-tv); the comp's illustrations and sample titles are not shipped. The bounded country feeds check production country, live-action drama and exact TMDB identity. India is not restricted to Hindi. Taiwan and Hong Kong remain in Explore. Filters apply to loaded titles and next pages can be requested; there is no invented synopsis, episode count, cross-market ranking or stream.
- **Real history and saves:** bookmark toggles the existing profile's Watch queue. The page shows queue entries and episode history that exactly match its loaded catalogue, with links to the full Watch queue and history. Completed means an episode, not a series. Opening a title or resuming uses the standard Watch flow; the comp's time simulation, local fake saves and demo dialog are not shipped.
- **Validation:** compare the in-app composition against the supplied HTML at 390, 768, 1024 and 1440 px, using sample metadata and artwork for controlled coverage. The browser test exercises the app's Watch entry, independent country/language, India, genre/year/original-title filters, paging deduplication, delayed replies, real queue/history controls, exact episode identity and source-selector handoff. Live TMDB/addons and an installed Windows review remain separate.

## Persistence and review before release

- **Portable Backup scope:** Saved anime themes, AMV bookmarks, and Light Novel shelf entries (including volume, chapter, status, and ebook links) stay on this device and are not included in portable backups. Regular Books backup covers reading position for matching local ebooks, not the novel shelf. Verify that the new collections survive relaunch and an in-place Windows upgrade; a clean backup restore is a separate check. Carry this limitation into the release notes.
- Start any EverythingMoe reviewer walkthrough with an offline Light Novels example: add a title, record volume and chapter, then open a linked local ebook. Use a live Anime Music example only after that search works in the installed app. Label the handoff as source search, not exact playback. Describe AMVs as bookmarks that open the original, not a curated streaming catalogue.

## Collection layout redline pass — 2026-12-08

**Product:** TSUGI's Watch, Music and Read collections help people find, save and return to what they care about. **Character:** editorial, precise, warm. **World:** a screening programme, record sleeves and a reading shelf. **Moments:** the real drama backdrop and the record sleeve when chart data is present. **Signature:** numbered screening rooms and sleeve/film indices; controls retain the established TSUGI appearance.

- **Spacing, colour and icons:** contain toolbars and local headings within the content rail instead of letting them overrun it; do not make narrow windows hunt through an offscreen jump strip. Keep the content artwork dominant, use the normal focus ring, and mirror directional controls in right-to-left layouts. No new palette or chrome.
- **Copy, type and layout:** keep full titles available in accessible labels and native title tooltips while bounding display-only hero and results headings. Set Light Novel actions into a consistent results column, then below titles at compact content widths. Lay out novel form fields by actual content width rather than window width, and keep the progress fields together. AMV browsing becomes a single column when a second column would squeeze metadata. Drama's shortcuts fit two complete rows at tablet/compact widths and focus destinations clear the measured sticky navigation.
- **Details, visuals and motion:** avoid height reserved for empty artwork or absent controls; prefer the drama's own verified poster when its backdrop fails, and only retain the Anime Music record stage in the compact layout when it has a chart entry. Preserve TSUGI's shared artwork and focus interactions; no novelty motion or sample data in production.

Reviewed using Impeccable Design (Operate / Experience), the Taste design workflow, and [Unslop](https://heydamir.design/unslop) by Damir Sokolovsky (CC BY 4.0). Compare the actual application at 390, 768, 1024 and 1440 px, stress long titles, missing providers, empty lists and keyboard jumps, and check adjacent shared controls. Fixture evidence does not establish installed WebView2 or live provider acceptance.

## LNReader source directory

**Read → Light Novels → Sources** can load the exact [LNReader v3 repository index](https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json). Browse by source name/domain and language, then explicitly open a valid public HTTPS website. The request starts only on Load directory or Refresh. The directory is separate from MangaBaka title search, local shelf progress and linked ebooks.

The published manifest describes plugins, not titles or chapters. The [upstream plugin contract](https://github.com/LNReader/lnreader-plugins/blob/master/docs/docs.md#repository-manifest--install-metadata) points at executable JavaScript and optional extra assets. TSUGI reads only its label and website fields as bounded data, with no automatic site requests, bundle execution, cookies, icons or styles. This is source-directory support, not runtime compatibility. Direct search and chapter reading need a separate restricted plugin engine (the [upstream desktop CLI](https://github.com/LNReader/cli) is a reference for compatibility, not yet a TSUGI dependency). Local EPUB/PDF linking remains available.

## First-visit discovery

- **Anime Music:** sourced, editorial OP/ED selections appear immediately and remain if the live catalogue is unavailable. The live catalogue replaces them when the existing [AnimeThemes REST integration](https://github.com/AnimeThemes/animethemes-api-docs) returns titles. The [GraphQL intro](https://github.com/AnimeThemes/animethemes-api-docs/blob/main/docs/graphql/intro/index.md) describes another interface to the same catalogue, not an independent fallback tested in the installed app. The separate iTunes Japan Anime chart still uses provider order. No theme media is copied or played by the catalogue.
- **AMVs:** a small unranked starter selection links to the original YouTube uploads. Three public originals and uploader credits were verified via oEmbed; thumbnails are loaded from YouTube, not bundled. The official embed is mounted only after an explicit selection. Original YouTube links remain available if a player refuses the video, and no YouTube ads or controls are removed.
- **Live AMV search:** one [YouTube Data API search](https://developers.google.com/youtube/data/reference/rest/v3/search/list) on submit for an anime title plus `AMV` or `edit`. Results are videos only, embeddable and syndicated, relevance-ordered, with strict SafeSearch. The optional key is entered inside TSUGI, stays in the current AMV view, and is sent only to Google in a request header. Never package or post it. No user key or shared hosted key is bundled; users can see starter edits without a key. Live API results stay in memory and aren't copied into the saved archive. Native Windows WebView playback, authenticated quota and geographic restrictions remain separate checks.

### Keyless AMV search (supersedes the optional Data API key above)

The in-app key field and YouTube Data API request were removed. The installed Windows app reuses the bounded, anonymous **metadata-only** lookup used by AI Stories. It builds one literal anime-title query ending in AMV or edit, requests at most 12 candidates, and keeps independent AMV/Story cancellation. It does not import cookies, download video, use an account or work around a blocked request. The official YouTube embed and original-video links are unchanged; search metadata does not establish that a video can play inside the embed. If the Windows lookup is unavailable, the curated starter picks remain and the same query can open on YouTube. Other platforms use that external search directly. Verify both bundled-tool discovery and in-app playback on the installed Windows candidate.

## Anime actions and AMV relevance — 2026-12-08

- **AMVs:** the same anonymous, metadata-only Stories lookup is used, but its results now require both AMV/anime-edit evidence and a matching series title or credit. The AMV-only matcher excludes unlabelled results, mismatched series, commentary, tutorials, raw episodes, and generic compilations. This is a conservative metadata filter, not video analysis; some valid edits will be omitted. Query limits, official embed behavior, user-initiated external fallback and the independent AI Stories classifier are unchanged.
- **Anime actions:** right-click or the `…` control uses the standard TSUGI card menu. Known series can open the existing Anime Hub title search or an explicit MyAnimeList search. Anime Music can browse that series in AnimeThemes, search the configured music source, or look up a recording and soundtrack releases on MusicBrainz. AMVs can prefill another edit search or scope the local archive to a known series. If the source provides no series (e.g. the iTunes chart or an unlabelled bookmark), no series action is invented. Menu opening alone makes no metadata request, and none of these actions selects a stream.
- **Provider boundaries:** AnimeThemes remains the OP/ED catalogue. MyAnimeList and MusicBrainz links open lookups, not new scraped feeds or automatically matched IDs. MusicBrainz public reads need no key, but its [API is rate-limited](https://musicbrainz.org/doc/MusicBrainz_API/Rate_Limiting); do not add per-row requests. Preserve the existing Inter Display hierarchy in the four new sections, not a new theme or accent.

### Light Novel reading

The optional local edition can be imported and attached directly from its Light Novel entry; it remains a normal Library ebook and the reader returns to the novel shelf. Drawing on LNReader v2.1.5’s [chapter drawer](https://github.com/lnreader/lnreader/tree/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/reader/components/ChapterDrawer), [reading settings](https://github.com/lnreader/lnreader/tree/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/reader/components/ReaderBottomSheet) and [progress restoration](https://github.com/lnreader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/assets/reader/js/core.js), TSUGI adds searchable chapter contents, the current chapter, on-demand formatting, and keyboard page turns. EPUB layout settings remain local and are applied without a reader reload. PDFs keep page controls and resume without promising reflow. Chromium uses real, generated EPUB/PDF fixtures to verify import, page turns, chapter and paragraph restore after reload, narrow layout, and ebook script isolation. LNReader Sources is still a link-out directory and does not execute plugins. Installed Windows acceptance remains separate.

## Impeccable pre-package pass — 2026-12-08

Use **Experience** for Anime Music, Drama discovery and AMV programmes, **Operate** for scoped filtering, source actions, Light Novel catalogue and shelf management, and **Read** for the EPUB/PDF viewer. Keep the approved compositions, Inter Display headings, quiet application chrome, and actual art/credits. Do not copy fixture imagery into production. Tests exercise four widths (390/768/1024/1440), keyboard and menu focus, first-open and no-provider states, long metadata, linked-edition review, real EPUB/PDF resume, Vault handoff and Watch return. Adjacent settings/sidebar and Vault folder checks are independent of live provider and installed Windows acceptance.

- AMV provider errors identify the submitted anime and keep the external search link pointed at that exact term; previous results are explicitly named. Empty results offer the original YouTube search, and the focused heading stays in view. No new provider calls or playback behavior.
- At compact width the Drama search spans a two-column grid; all four filters share its columns. Country, original language and active Watch title paths are unchanged.
- Reproduced the ebook settings panel extending below a 390×420 viewport. The panel now budgets for the toolbar and native window strip; settings scroll inside the panel, keep Close in view, and leave the last control reachable. The reading column and progress format are unchanged.

**Candidate only:** after full browser/build checks on the final source and the unchanged native baseline pass, a non-publishing `[package collections candidate]` marker can reuse the exact same tree to build v0.1.21. The workflow rechecks unchanged input, runs the native/full-web suites again, and verifies both install modes and downloadable checksums. Neither the published v0.1.20 files nor release/Discord workflows are changed. Treat a preview-only or skipped job as no installer.

## Installed v0.1.21 feedback • 2026-12-08

The v0.1.21 test installer remains unchanged. This source follow-up addresses the marked screenshots before a separate runtime implementation:

- **Anime Music:** remove the extra rule above Popular anime songs; use real store artwork for its chart, actual AnimeThemes still art for catalogue rows when supplied, and release art on publisher-credited starters. Keep the sleeve as an image-error fallback. A player heart still saves the original provider's recording. When a saved track's title and artist identify one verified theme credit in the current catalogue or credited starters, also show it in the appropriate Saved themes group without rewriting the music library. The marked case is [“To All Tha Dreamers,” ED2 for Yakitate!! Japan](https://www.sunrise-world.net/titles/pickup_260.php). Ordinary track saves and explicit theme bookmarks remain independently removable.
- **Asian Drama:** the country lead uses the full-quality backdrop with its own title's poster fallback, aligned to the adjacent poster artwork edge. Every country card uses the same inset bookmark footprint, independent of title length.
- **AMVs:** opt in through **App Settings → AMVs**. The hub, media loading and playback are removed when off. Existing saved videos stay on the device.
- **Light Novels cover repair:** show the linked ebook's own cover or an exact MangaBaka catalogue cover. Reuse art when saving a result and retrieve it by provider ID for old shelf rows as they become visible; never guess across editions. No shelf data migration is needed. A publisher cover is not evidence that any extension carries the novel.

### Follow-up: installable LNReader sources, not web links

The required journey is the same as manga: add or load a repository, see available/installed extensions, explicitly install a source, search across installed sources or browse one, choose the exact novel edition, view its cover and chapter list, and read/resume without leaving TSUGI. Shelf titles without a source must open an in-app source chooser, preserve existing progress and local EPUB/PDF links, and never silently merge a novel, manga adaptation, or translation.

Trace [LNReader v2.1.5's plugin loader](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/plugins/pluginManager.ts), the [plugin API](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/plugins/types/index.ts), [the v3 repository](https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json), and [Mihon's extension installer](https://github.com/mihonapp/mihon/blob/0ea2a8a7f971fa198f2cc0d36213de57dedb4430/app/src/main/java/eu/kanade/tachiyomi/extension/util/ExtensionInstaller.kt). LNReader's installation and compatibility model are useful, but neither a React Native `Function` call nor the CLI's Node VM is a sufficient privilege boundary for TSUGI's desktop. The plugin script must run outside the privileged app renderer, in a restricted worker with a bounded broker and source-specific consent, no profile/filesystem/credentials access, and no executable chapter HTML. Preserve the existing directory and ebook path until the install-to-read and sandbox gates pass. Do not call a repository entry, a staged bundle, or an external link an installed, readable source. Verify the whole sequence first with a controlled extension and then with compatible real public content in an installed Windows build.

## LNReader extensions in TSUGI

The Windows TSUGI Reader now has a proper repository, installer and source
workflow backed by the isolated novel worker. In **Read → Light Novels →
Sources → Extensions**, load the official repository or another compatible
public GitHub LNReader v3 repository. The app resolves the manifest to an
immutable revision before loading it. Install a source individually and review
its exact site permissions in the native confirmation. Use **Browse sources**
to browse or search installed sources. Opening a shelf cover searches for that
title or opens its linked edition. Choose the exact result, link it to the
existing shelf card or add it as a new edition, open a chapter in the novel
reader, and resume the same chapter and paragraph. Source links do not replace
existing EPUB/PDF links, ebook position, novel status, or user-entered progress.

Catalogue covers and plugin-provided book covers are separate from extension
icons and source availability. Source cover downloads accept only raster
images at the reviewed origin (or separately reviewed official cover origin).
The native broker strips credentials and refuses off-origin URLs, nonpublic
addresses, and challenge requests. Ordinary page redirects are allowed only
within the same reviewed HTTPS origin and share the four-request budget. Guest code runs in a bounded
QuickJS worker with a narrow LNReader API; text-only chapter blocks cannot run
scripts or remote markup. This initial subset does not support sign-in, source
custom styles, embedded chapter media, anti-bot challenges, or every optional
LNReader module. An extension that needs those capabilities can be unavailable
without affecting installed sources or saved books.

Chromium acceptance uses the real worker and a controlled extension plus a
mock native bridge. It distinguishes same-title editions, checks the cover,
opens chapter 2, resumes after reload, and preserves the attached EPUB and
separate reading data. The official manifest and one current upstream bundle
are tested separately with synthetic source HTML, not against a live site.
The Windows-native workflow also checks the actual app build, approval store,
and public origin broker. Live source availability and installed Windows
acceptance remain separate from the source push.

### Taste pre-package review

Scope: Anime Music, Asian Drama, AMV archive and opt-in setting, Light Novel
catalogue and shelf, and the repository-to-chapter LNReader journey. Reviewed
the real app composition with deterministic content at 390, 768, 1024 and
1440 px, keeping the approved typography, artwork and shell. Checked narrow
navigation and overflow, keyboard access, edition identity, and reduced-motion
renders. The novel edition's Back action was drawing more visual weight than
its source and chapters. Keep navigation content-width, distinguish Link or
Add to shelf as the primary action, and demote refresh after a repository is
loaded. No playback, source permission, or saved-state change. Production
fixture tests and Windows-native CI do not substitute for installed live-source
acceptance.

### Installed-source compatibility follow-up

The Windows test screenshot showed Beast Novels returning the exact search
result but failing at the edition. With its real catalogue HTML the worker
exhausted its cumulative 460 ms CPU limit; its 2,056,853-byte PNG also exceeded
the old cover cap. The worker now has a still-bounded 1.8 s CPU allowance and
fails promptly if it runs out. Covers have a distinct 2 MiB limit, while text
remains capped at 1 MiB. Browse gets the plugin's default filters, and plugins
can resolve relative text URLs without getting any new site permission.

The selected source's ordinary canonical page redirects now work with at most
two hops, within the same reviewed origin, and within the previous four
network attempts. Real challenge responses and challenge destinations stay
blocked. Scripts referenced by an otherwise public page are never loaded or
executed. Search distinguishes a moved site, denial, rate limiting, and
temporary service failure when one source fails.

The pinned current Beast Novels bundle successfully parsed the reported title
and its first chapter from public responses. Royal Road reached a chapter,
BornToBeNovel returned a catalogue, and Free Web Novel returned search results
but its edition still requested an unsupported operation. BoonNovel moved to
a different origin whose approval is not inherited. Empire Novel and Novel
Fire returned 403 and Ranobes returned 503 from the cloud test. These are
point-in-time observations, not promises about source coverage. Live cloud
checks used the real WASM parser and ordinary public HTTP; Windows bridge and
install verification are separate gates.

## Reader settings and controls • 2026-12-08

The UI has two entry points for the same defaults: **Read → Books → Reading
settings** and the **Reading settings** action in an open book; **Read →
Light Novels → Reading settings** and the corresponding action in an open
source chapter. Labels and controls use TSUGI's existing settings styling.
Default font/paper/flow and saved EPUB CFI, PDF page, and Light Novel chapter
positions are not migrated as a side effect of opening settings.

The references were reviewed in code, not adopted as dependencies:

- [Readest settings dialog](https://github.com/readest/readest/blob/b23ddaf635e5a398324665647553a8625def7c06/apps/readest-app/src/components/settings/SettingsDialog.tsx),
  [effective settings](https://github.com/readest/readest/blob/b23ddaf635e5a398324665647553a8625def7c06/apps/readest-app/src/helpers/settings.ts#L56-L107),
  and [fixed-layout controls](https://github.com/readest/readest/blob/b23ddaf635e5a398324665647553a8625def7c06/apps/readest-app/src/app/reader/components/ViewMenu.tsx#L419-L547)
  inform the distinction between text/paper and page controls, and between
  defaults and an opt-in book override. EPUB has separate typeface, text size,
  line/paragraph spacing, alignment, margins, paper and paged/scroll controls.
  PDF is a fixed page: fit width, fit page, actual size, manual zoom, rotation
  and surrounding background. PDFs do not expose EPUB font settings.
- [LNReader's settings screen](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/settings/SettingsReaderScreen/SettingsReaderScreen.tsx),
  [in-chapter settings](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/reader/components/ReaderBottomSheet/ReaderBottomSheet.tsx),
  [chapter drawer](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/reader/components/ChapterDrawer/index.tsx)
  and [in-chapter search](https://github.com/LNReader/lnreader/blob/90e0bd99e628101db66379ad1c3c757473926b05/src/screens/reader/components/ReaderSearchbar.tsx)
  inform a shared preview and in-reader preferences, visible chapter navigation,
  **Find a chapter**, **Jump to current**, and **Find in chapter**. TSUGI keeps
  inert text, optional chapter arrow keys, and paragraph-anchored resume.

No Android volume/gesture emulation, executable custom CSS or JavaScript,
cloud settings sync, text-to-speech or annotation database was added. A true
PDF text layer, document recoloring with images preserved, and pages or
continuous chapter loading for Light Novel sources are separate features, not
settings that can safely be relabeled into existence. Keep device-local
overrides separate from progress and document their backup scope explicitly if
adding them to Portable Backup later.

### Additional LNReader compatibility

[Alexandria's v0.13.2 reader](https://github.com/btpf/Alexandria/tree/81cf783fb46caadbc80ec26b4cc9301dcae2d790)
is a useful EPUB navigation reference but is not a replacement engine; it
uses Epub.js and does not provide PDF rendering or LNReader extension
transport. Keep the existing Foliate/PDF.js split and its saved positions.

For source chapters, the pinned BornToBeNovel extension loaded a real
catalogue and 219 chapter entries for *Diamond Dust*, but the free first
chapter needed the standard Base64 text primitive absent in QuickJS. Adding
that bounded method let the same extension return inert text from the same
public page. Day.js is included inside the guest, so the pinned Scribble Hub
extension can now load its date parser and read public search and edition
results. Its sampled chapter request returned 403 from the test network and
was not retried around the restriction. The official extension may request
covers from its separately shown and approved CDN.

Page responses now keep the approved canonical URL and status instead of
fabricating a 200; an ordinary 404 can mean no search results. The broker still
allows only bounded public GET, no cookies, credentials, POST, challenges or
automatic cross-origin moves. Opening a chapter takes priority over queued
cover loads, while retaining one active native lease. **Next chapter** loads
the next index page on demand within that source and keeps the original
edition and resume state.

### OT5 compatibility matrix: one coordinated Reader candidate

The [official pinned v3 catalog](https://github.com/LNReader/lnreader-plugins/tree/8b9f745b35eaac6c5592c87a0097bd197a3a7544)
has 385 catalog entries. In the baseline, 382 were eligible and 377 passed
metadata/startup; the revised worker accepts 383 and starts 380. The remaining
manifest exceptions are an HTTP-only entry and a user-configured host, which
are not appropriate for this public source runtime. Two extensions require a
module that is not provided, and one fails on initialization. Starting a
request is not a reading pass: 366 can start Browse and 346 can start Search
in the offline probe. Some others return local or empty results. Keep that
boundary visible in compatibility reports.

All 73 official Madara bundles in the pinned catalog passed chapter-index
and first-chapter fixtures using the production QuickJS worker. Both
[upstream chapter-list forms](https://github.com/LNReader/lnreader-plugins/blob/e592ea45e1a919bf2bded40460fec4b4257d53a9/plugins/multisrc/madara/template.ts)
read via narrow native requests; only exact reviewed bundle digests/origins
may use them. The broker supplies fixed read-only request data, disallows
redirects for those two forms, and does not add arbitrary POST, authentication,
challenge handling, or relaxed origin rules. Long lists that require an
unreviewed paginated AJAX variant remain bounded, and are not represented as a
complete live catalog. The older GET-only candidate remains historical.

Representative public tests: Etude Translations returned a browse list, 148
chapter entries and a readable first chapter. Foxaholic refused the request;
GuavaRead and Light Novel Updates requested a different origin, which was
not followed. These are source availability/approval issues, not proof that
all Madara sites work. The exact Free Web Novel 2.4.0 package now reads the
site's public chapter-list pages and hands the chapter path back to the
original isolated reader. Live replay of the report's title covered search,
View chapters, page 2 and Chapter 1. The real Windows app and installer still
have their own native, browser, and packaging gates.

CI publishes an offline source-compatibility matrix on Reader runtime changes.
It is reproducible with the pinned archive and
`packages/web/tests/audit-lnreader-catalog.mjs`; the audit never contacts a
novel site or runs its code outside the restricted production worker.

### OT5 Reader flow: match Manga from source to chapter

Use the existing Manga workspace in `read/page.tsx` as the interaction and
layout reference. Light Novels now has one destination bar, explicit Sources
and Extensions destinations, and source rows that open a cover grid. An
installed extension exposes Browse immediately; keyboard focus moves to it
after a successful install. The global search lives on the source landing and
a source's own search stays in its catalog. Result paths do not appear in UI;
same-title results retain separate exact identities and get a quiet listing
label where otherwise indistinguishable.

Edition pages follow the Manga hierarchy: cover and title, Start or Resume
first, shelf action second, then searchable chapter rows and synopsis.
Returning from a title preserves the query, focuses the exact result, and
returns to its position. Returning from a chapter saves the current paragraph
and focuses the active chapter. The text reader keeps its independent paper,
type, keyboard and search controls; explicitly locked rows are labeled and
never opened. The shelf can resume the saved edition directly, and also
recognizes exact saved editions opened again from a source. The local
EPUB/PDF file, catalogue tracking counts and online chapter progress remain
separate. No source runtime or permission rules changed in this UI batch.

Chromium exercises trusted repository loading, install and focus transfer,
source browsing and cover loading, identical title isolation, correct Back
focus, chapter search and locking, launch and paging, current chapter jump,
reader appearance and text search, direct paragraph resume after reload, and
preserved local EPUB and shelf values. The test captures the rendered edition
at 1440, 1024, 768 and 390 pixels plus compact source/extension and short
reader settings states. Installed Windows visuals and live source reading
remain a separate test. Package this UI and the catalog-wide runtime fix as a
single test installer after their applicable source gates are green.

**Pre-package Taste and Impeccable pass.** Reviewed the chapter workflow
(Operate) and active text column (Read), using the existing Manga result grid,
detail hierarchy and shared palette as references. One setup action now leads
from empty Sources; publisher identity is the actual repository owner/name,
without inactive filters after installation; first-page source errors and
empty results do not leave behind dead paging buttons. Compact catalogue
search and reading tools keep the action and current context in view, with
keyboard labels retained for the icon controls. Checked rendered states at
390, 768, 1024 and 1440 CSS pixels, plus 512 for constrained reader reflow.
Checked reduced motion, actual keyboard focus, a shortened settings viewport,
the default palette and Deep Tide with Mint, and both cream and dark reading
paper. This browser pass does not substitute for the installed Windows
window chrome, OS scaling, or a live source check. Keep one package for the
UI and runtime changes.
