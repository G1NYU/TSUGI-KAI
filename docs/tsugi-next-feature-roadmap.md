# TSUGI: next feature roadmap

**December 9, 2026 · Maintainer-approved priority · Baseline: public v0.1.21**

TSUGI has enough places to find media. The next step is to make it easier to **pick up where you left off**, **keep what you save**, and **move from an anime to its manga, novel, or music**. Keep the four existing workspaces and approved designs.

## What the audit found

| Area | Already in TSUGI | Gap worth filling |
|---|---|---|
| Home & navigation | [Up Next](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/app/desktop-landing/up-next.tsx#L29-L107) shows books, manga and music, plus a separate Watch entry. Ctrl+K already opens the active workspace’s search. | Up Next leaves out light novels, and its Watch action takes you to the shelf rather than the exact episode. Make those two actions direct. Make it possible to find saved items in other hubs without replacing the existing search. |
| Read | Manga, dedicated Light Novels, local EPUB/PDF, source installation and chapter reading are in the [public release](https://github.com/G1NYU/TSUGI/releases/tag/v0.1.21). The [Reader branch](https://github.com/G1NYU/TSUGI/blob/9eea0207a2d9109102932c9275d14ad59c61b2d1/docs/tsugi-reader-compatibility.md) adds saved repos, offline novel chapters with paragraph resume, shelf transfer and custom EPUB width. | Validate that existing batch on installed Windows. Then plug its novel resume and shelf data into the rest of the app. A successful extension install should not look like proof that a chapter works. |
| Data & storage | [Portable Backup](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/components/shell/portable-archive-settings.tsx#L189-L211) already supports reviewed restore, preferences, parts of Music, book positions and manga data. | Its own copy lists missing Light Novel data, Anime Music saves and AMV bookmarks. The branch’s separate novel export moves shelf metadata and manual progress, not source progress, file links, or offline chapters. |
| Watch & Listen | Anime has a [public schedule](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/components/shell/anime-public-discovery.tsx#L163-L178). Asian Drama and opt-in AMVs have their own sections. Anime Music has OP/ED/Popular, series search and saves, plus a [music-source search](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/app/music/anime-music.tsx#L183-L204). | Build links between editions and media types from verified relationships. Let users filter the existing schedule to shows they follow instead of adding another discovery feed. |
| Sources & Vault | [Diagnostics](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/components/shell/support-summary-settings.tsx#L40-L52) exports a version summary. Source controls live in their own hubs. The [Vault queue](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/app/vault/native-queue.tsx#L309-L388) already has HTTPS, folder choice, pause/resume, retry, concurrency and a speed limit where supported. | Show which source failed and what to do next. For Vault, prioritize reviewed batch retry and transfer priority over new protocols. |
| Updates | [Updates](https://github.com/G1NYU/TSUGI/blob/v0.1.21/packages/web/src/components/shell/tsugi-release-settings.tsx#L43-L70) checks stable releases and links to the official download; it doesn’t install updates. | Keep that path. Make clean installs, upgrades and restores dependable before adding an updater. |

This was a read-only audit of the tagged Windows release, its source, Reader branch and CI evidence, existing roadmap notes, issue history, and the reported user flows. GitHub returned no open issues in the audit query; past issue closures aren’t proof those workflows are regression-free. No fresh installed Windows or live provider session was run. Existing Music navigation and Reader controls have [separate acceptance checks](https://github.com/G1NYU/TSUGI/blob/v0.1.21/docs/tsugi-navigation-next-checks.md); don’t count them as new builds.

## Existing work and release dependencies

- **G0 · Reader candidate (first).** Reconcile the green [Reader branch CI](https://github.com/G1NYU/TSUGI/actions/runs/48174558492) with v0.1.21. On a clean install and a v0.1.21 upgrade, walk LNReader repo → install → search → cover → chapters → read → offline resume; test a known good source and a clearly unavailable one. Open an existing EPUB/PDF and confirm position/settings survive. Then recheck Watch next-episode modes and Music floating-player navigation during playback. A source outage unrelated to TSUGI is reported, not patched around or allowed to hold all other work.
- **R0 · Sign-in-once Reader tracking (in progress, separate dependency).** Keep the [existing exact-ID and queue groundwork](https://github.com/G1NYU/TSUGI/blob/v0.1.21/docs/reader-tracker-delivery.md#sign-in-once--current-acceptance-plan). Finish one sign-in and a default tracker when the TSUGI-owned MAL public Client ID and registered redirect are available. After opt-in, send completed chapters only to exact, existing entries on the verified account. Prompt once on ambiguity, never silently add a title, never send a past-progress dump, and verify a completion plus restart/retry on an authorized test account. Do not hold the keyless features for this.

## 1. First: Source Health, then cross-hub discovery

| Order | Feature | Done when |
|---|---|---|
| **F3 · Source Health** | One read-only Settings overview for Watch addons, Music sources, and Reader extensions, with links back to their existing controls. Show a labelled status dot next to every installed manga source, and the same treatment in Light Novels, Watch, and Music. Show last-known outcomes per operation; run a bounded check only on request. | Users can distinguish “catalogue loads but chapter/stream unavailable,” login needed, source disconnected and simply unchecked. A redacted report contains no URLs with tokens, saved titles, credentials or private paths. No background crawl and no automatic source switching. |
| **F4 · Series Links** | Start at Anime title details and the existing Anime Music/AMV menus. Show related anime entries, verified manga/light-novel adaptations, and season-specific OP/ED links. Keep AMVs behind the current opt-in. | A title with multiple seasons and same-name adaptations routes to the exact entry; missing/ambiguous relationships yield labelled searches rather than guessed links. A click changes neither the current queue nor the active provider. Test a sequel, a same-name remake and a title without an adaptation. |
| **F5 · Search My Library** | Add an explicit **My Library** scope to the existing search: saved Watch items, manga, novels, books, playlists and downloaded items. Start with local metadata only; leave each hub’s provider search alone. | A title can be found from another hub without contacting providers, mixing Watch profiles or merging same-name editions. Keyboard open/back returns focus to the result. A disconnected item shows its original source instead of silently substituting another. |
| **F6 · My Airing** | Add a following-only view to the existing Anime Schedule. Use exact saved IDs and clearly label times in the user’s timezone. Run reminders as a later opt-in only after schedule data proves reliable. | Follow/unfollow updates the view; unknown times are labelled and delays don’t mark anything watched. Timezone/day changes and duplicate seasons pass. Browsing the standard schedule stays unchanged. |

**First showcase:** Series Links. Use a single title journey in a test build: **Watch anime → see its opening → open the right song in Listen → find the matching manga or light novel in Read.** This makes the existing hubs feel related without introducing another tab or API key just to browse.

## 2. Next: save it and resume it

| Order | Feature | Done when |
|---|---|---|
| **F1 · Portable Library** | Extend the existing reviewed backup with Light Novel shelves/manual progress, saved Anime Music themes and AMV bookmarks. Reuse section previews and restore checkpoints. | A clean profile can import all three sections independently, repeat the import without duplicates, and keep newer records. v1 archives still open. Explicitly list file links, credentials, downloaded bytes and provider-owned history as excluded. Treat any future portable source position as a separate exact-edition feature. |
| **F2 · Up Next, one click** | Add exact Light Novel resume and a direct Watch resume button to the existing Up Next. Expose a short Home preview only where there is saved activity; no sidebar or hero redesign. | A novel returns to the right source, edition, chapter and paragraph, including an offline copy. A show returns to the correct profile and episode through the user’s existing stream-selector preference. Missing sources offer a clear reconnect or offline option. Opening the panel never plays anything or stops audio. |

**Release cut:** Keep the same release gates. G0 can proceed independently on Windows, and R0 joins only when it meets its own gate.


## 3. After that: useful depth, not more hubs

| Order | Feature | Done when |
|---|---|---|
| **F7 · Reading notes** | Add selection highlights and notes to reflowable EPUB and Light Novels, with a small notebook view and export. Leave PDF annotation for a separate pass. | Notes re-anchor after font, width and theme changes, including offline novels. An edited or missing passage is shown as unresolved, not attached to the wrong text. |
| **F8 · Smart playlists** | Save rules over the existing Music library: liked, recently added, unplayed and local files. Preview results before saving or playing. | Rules update without moving tracks or modifying manual playlists. Disconnected tracks keep their owner and are marked unavailable. An active queue doesn’t change while a rule refreshes. |
| **F9 · Vault queue control** | Add reviewed retry for selected failed HTTPS jobs and a way to prioritize queued transfers. Reuse the current recovery logic and file handoffs. | Interrupted jobs resume only with their verified checkpoints; a changed file or missing destination prompts safely. Reordering doesn’t interrupt playback, silently restart a failed transfer or affect TorBox. |

**Out of scope:** Native Tsundoku/NovelSourcery binary support is dropped. New Vault protocols, cloud sync and unattended updates can wait. Don’t replace the working LNReader or manga engines, add a mandatory API key for catalogue browsing, or put extra controls in the hero.

## Acceptance and release discipline

- Keep existing context menus, artwork fallback, theme accents, and layout. Check normal and compact Windows sizes, keyboard focus, reload, and the original workflow as well as the new one.
- Record source/fixture evidence, installed Windows evidence and permitted live-provider evidence separately. For local data features, test clean restore, upgrade, duplicate imports, and interruption with real profile copies containing synthetic media data.
- Group changes into a test installer once the batch is green. Verify the exact candidate and its checksum before public release; describe only what ships. A green build by itself is not a request to publish or post to Discord.
