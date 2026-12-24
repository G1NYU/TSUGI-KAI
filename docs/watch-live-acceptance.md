# Watch recovery — live Windows acceptance

Expand the Movies Home comparison to controlled hero on/off runs and keep browser timing distinct from native window response. See the [post-installer roadmap](tsugi-post-installer-roadmap.md).

## December 17 — Check motion with the showcase closed

Use a test profile and a disposable Reader category. Never delete the active profile. Repeat with reduced motion enabled and check that all controls remain usable.

| Action | Expected result |
| --- | --- |
| Toggle an appearance switch or a shared settings switch | The thumb stretches and settles on the saved state. |
| Confirm category removal or type the inactive profile name | A short pointer hold drains without removing anything. Escape or dragging outside cancels. Release inside after 1.25 seconds to confirm. Keyboard Enter activates the final confirmation. |
| Move the mouse across Watch Play, Reader Start or resume reading and Vault Add links | The button follows slightly and the label moves farther. Both return on exit. |
| Switch a horizontal segment, then reverse direction | The selected edge moves ahead. The marker settles on the active choice. |
| Load an animated media row | Shimmer gives way to live cards in the same slots. Verify scrolling still works with a slow network. |
| Start a video download with a known size | The control widens to show the measured percentage and returns to an icon on completion. Unknown totals retain the spinner. |
| Open a shared dropdown and a context menu near the window edge | The entrance follows the trigger or pointer even when placement flips. |
| Open Watch quick search, then Music search | Watch expands from its icon. Music reveals the search field. Check focus, typing and Escape. |
| Drag the video timeline slowly and quickly in both directions | The time label leans with velocity and settles when stopped. The seek target stays under the pointer. |
| Save from Watch, Music search and the playing track | The heart fills on save. Reopening the item agrees with the library. |

The production coverage pass also uses the same magnetic feedback on connected Watch Play/Resume, Reader spotlights and local Book/Light Novel detail actions; the saved-state fill on connected and standalone title details and the Studio player; the selection glide on Watch title sections and Stories navigation/layout; and timestamp tilt on the labelled Music and Anime Screening sliders. Shared menu entrances follow their actual placement, including the manually positioned Light Novel passage menu. Keep the existing reduced-motion and forced-color fallbacks, and preserve the original playback, save, focus and hold actions. Volume, frequent History menus, checkbox lists, and decorative or action-only controls do not acquire unrelated motion.

## December 17 — Movies Home discovery acceptance

Use the same installed build, profile, addons, display scale and window sizes for both settings. Record whether the cache was cold or warm. Keep AIO Home as a separate control.

| Scenario | Expected result |
| --- | --- |
| Default Movies Home | No automatic addon catalogue calls, including fallback, scroll prefetch, refresh and return. API discovery and personal shelves remain usable. |
| Controls beneath the hero | One row at desktop widths with browse filters left and utilities right. A compact no-addon action replaces the separate setup message on Home. At compact widths, two short rows fit without clipping or losing the collapse action. |
| Toggle on, then off during a request | Existing Stremio rows appear in their saved order when enabled. Late replies cannot restore hidden rows. The preference survives restart and stays separate across profiles. |
| Collection cards | With TMDB connected and Stremio catalogue rows off, browse the three illustrated rows (Discover, Streaming Services, Genres). Open New Movies, Trending TV, HBO Max and a genre. Switch the regional catalogue or movie/series filter and reopen. Repeat with the keyboard, compact width and reduced motion. | No provider/genre requests before selection. Each 16:9 card opens just its matching catalogue with a close action and return focus. Selected regional services use TMDB/JustWatch without a country label in the catalogue header; region selection stays in Customize. Normal title and playback routing stays separate. Pinned groups can move up or down past any other section in Home Customize, without unpinning. Genre and service covers that already have lettering must not get a second overlay. |
| Search and playback | Explicit search still works. Open an API movie and a specific series episode. Confirm the right addon streams, selector, subtitles, stream switching, progress and resume. Verify unavailable matches show a recoverable state. |
| API failure | Delay one feed and fail another. Other shelves stay interactive. Check cached content, retry, and access to the catalogue toggle without changing it automatically. |
| AIO Home | Verify the same installed catalogues, order and playback before and after toggling Movies Home. |
| TV card style | The landscape artwork does not render a duplicate title, year, or logo. Keep the one caption below the image and preserve the separate rating badge preference. |
| Navigation and image loading | Hold poster responses during a fast scroll. Release them and verify visible artwork fills without another input. Revisit Home and check for a lead-card flash, duplicate requests and missing rows. |

Measure the same scroll distance and speed with comparable card counts in both modes. Report first and repeat frame gaps over 32 ms, longest gap, time to visible posters and actual distance. Measure the square button from maximized to windowed separately from windowed to maximized. Time from click to live content and inspect the controls and edges. A smaller catalogue alone does not establish a rendering improvement.

### Approved visual comparison

Open the [approved interactive preview](https://tsugi-watch-motion-w17.ginyu-0791.chatgpt.site) beside the candidate at the same viewport and scale. Compare the collapsed and expanded rail (72 and 221 CSS px), 20 px icons, frameless bottom toggle, active color, label position, hero heading, three actions, row widths and drawer. Check narrow windows and 125% scaling. Record intentional differences for native window controls, real metadata, profile actions and additional destinations.

In **Motion → Play showcase**, verify toggle squash, hold and drain, magnetic button, sliding segment, skeleton reveal, progress, anchored menu, search expansion, velocity tilt and liquid heart in sequence. Stop during the hold and download, switch tabs, close with Escape and replay. No sample action should change real data. Repeat with reduced motion. On the actual hero, verify Favorites and Queue persist through navigation and only affect the active profile.

### Sidebar and card acceptance

- No pictorial mark in labelled or icon-only sidebars. Keep the existing wordmark for the All media action at the top, aligned with the other compact hubs. The Watch collapse toggle sits at the bottom in both states, with a 15 px glyph and a 32 px target. Inside each nav group the icons follow a 48 px center-to-center rhythm, and the short divider sits between groups. Reader’s unread status dot never takes layout space or shifts the bell.

- Use the reference's accent-filled selected tile in all shared hub rails (standalone Watch, connected/AIO Watch, Music, Reader variants and Vault), including labelled layouts. The compact tile is 48 × 44 px with a 10 px radius. Unselected routes remain flat until hovered. The active tile slides between workspace destinations in expanded and compact sidebars, reversing in flight when the user changes direction. Press feedback compresses only the icon. With reduced motion or forced colors, selection is static; keyboard focus and the route itself update immediately. Search and the bottom media-switch glide remain separate controls. The media dock keeps 6 CSS px of space at the top and bottom in both rail states.
- In compact Vault, the 44 × 44 px Add links shortcut is centered over the active download tile, with equal side gutters and a centered plus. Enter focuses the link field. The labelled Vault action keeps its existing width.
- On a fresh profile verify icon-only navigation and a visible expand button at the bottom. At 900 and 2048 px, collapse and expand the Movies & TV sidebar while scrolled down. Verify the grid reclaims the space and the same title stays in view. Check the first and last icons, active state, hover and focus labels, screen reader names, keyboard navigation, Ctrl+K, profile and hub switching. Restart and verify the preference.
- Switch between Poster and TV on both API and addon shelves. Check all three logo positions, missing art, long titles, minimum and maximum size and radius, and agreement between preview, Home and search. Verify title sizing leaves unrelated interface text unchanged.
- Compare cold and warm visits with each loading effect and quality setting. Change quality at high DPI. Hold poster responses during a fast scroll, then release them. Check for stale crops, focus jumps, flashed artwork and duplicate catalogue calls.
- Exercise focused cards, keyboard or remote expansion and pointer magnification individually and together. Check reduced motion, unavailable wide art, rating badges, context menus and Continue Watching progress. Compare frame gaps and memory with each effect off and on.

## December 16 — Movies Home interaction checks

- Latest owner retest: the new build feels best so far and is comfortable enough to use. Scrolling still lags and resize is still delayed. The prior control-visibility improvement has no reported regression. Black edges were not assessed in this update. Retain [98bee2b](https://github.com/G1NYU/TSUGI/actions/runs/49853947332) as the comparison baseline. All five CI jobs passed, including the Windows Reader relay check.
- Prioritize scrolling next. Keep resize timing fixed during comparison. The synthetic 432-card test runs three 2.5-second scroll passes with local artwork and reduced motion. In [the latest web job](https://github.com/G1NYU/TSUGI/actions/runs/49853947332/job/153620502823), 2048×1124 had 32 frame gaps over 32 ms and 4.288 s of script time. At 900×700 there were zero and 0.070 s. [The previous web job](https://github.com/G1NYU/TSUGI/actions/runs/49779300319/job/153361677411) recorded 29 vs zero and 4.175 vs 0.086 s.
- Both tests ran wide first, with different scroll distances. Reverse the order, match speed and distance, isolate cold vs warmed runs and collect JS call stacks before changing rendering. The harness sets scrollTop directly. Compare with real wheel input on Windows. These figures are not measurements from the owner's computer.
- Launch normally with the same profile. Allow network-dependent artwork to settle. Compare continuous wheel scrolling and fast reversals in Movies and AIO Home, with Music as a window-control comparison.
- Repeat immediate clicks and hovered Maximize/Restore cycles at 2560×1405 and 1280×760. Include hover, then scroll, then Restore. Record input-to-live-frame delay, black edges, missing controls and pointer alignment. Check outward and inward edge dragging separately. Confirm captions remain usable and no stale preview survives. Log actual clicks independently of sampled state changes.
- The owner reported severe lag, black borders and missing controls in Movies, a slight black border alone in AIO and smooth behavior in Music. The process audit cannot measure presentation latency. Keep the native frame guard until a Windows comparison verifies the handoff.

### AIO Home — empty Live TV row on startup

The owner reported a Live TV shelf of placeholders briefly appearing on AIO Home after dismissing a watched channel from Continue Watching. The cold-start test asks the server for Live TV favourites, holds the response open, then returns no channels. The earlier build rendered an empty shelf in this interval; desktop Home now renders the optional shelf only when it has a visible channel. The standalone Live TV workspace and server history are unchanged.

Playwright reproduced the unwanted shelf before the patch and verified it stays absent during and after a delayed empty response at 2048×1124 and 720×800. The test removes an episode and a channel through Continue Watching, checks both persist on reload without remote mutations, and confirms a real Live TV favourite still appears. The dedicated Live TV workspace check also passed. Installed Windows acceptance remains pending for the next combined installer; no clean install or history reset is needed.

**Mandatory visual standard (2026-11-28):** [TSUGI's non-negotiable visual standard](tsugi-visual-standard.md) governs every user-facing surface and equivalent control, including Harbor-style Watch presentation and cohesive cross-section settings, fonts, colors, sidebars and UI. Read it before implementation, review or packaging. Latest explicit maintainer direction supersedes conflicting historical design notes; passing CI is not visual acceptance.

This checklist supplements [mandatory P0–P5](tsugi-recovery-roadmap.md), not the historical backup recovery checklist. Use a runnable **matching source revision** on Windows x64; never substitute an older stable release for the revision being accepted. Follow [local Watch acceptance before packaging](windows-development.md#local-watch-acceptance-before-packaging) and the roadmap's packaging gate. A debug or remote-web session cannot exercise the trusted native addon bridge. This is a procedure, not a report of completed live tests.

Record the source SHA, Windows version, portable/fresh/upgrade state, viewport and scaling, provider type, addon count, and whether the run is cold or warm. Keep private TMDB keys, account passwords, tokens, full configured manifest URLs, provider stream URLs, personal library data and raw sensitive logs on the device. Use only authorized content and provider accounts. Back up the working installation; test with a disposable profile or separate writable development copy. Never reset existing user data just to make an acceptance test pass.

## P0–P4 Windows journey

| Gate | Exercise | Required evidence |
| --- | --- | --- |
| P0.1 | Fresh start and previously unconfigured profile. Attempt to enter by Escape, skip, direct media navigation or a saved startup preference. Validate your personal TMDB v3 key and authenticate/import Stremio **or** Nuvio. Check an upgraded configured profile separately. | No required-setup bypass; valid connection and import allow entry; failures can retry; existing data is intact. |
| P0.2 | Open standalone Watch, then an existing AIOStreams/Jellyfin server route. Play an authorized movie, a series episode and an anime episode. | Correct title/episode, picture and audible audio; Back returns to the correct view; no regression to the proven player. |
| P1.2 | Use an authorized account with at least 35 configured addons, including a naturally slow or failing provider if available. Run import, then repeat with unchanged endpoints in the test profile. | Account order and enablement retained; successes and failures shown separately; retry works; unchanged sources reused; no catalogue/stream preload during import. Record stage durations below. If no slow/failing provider is observed, note that limitation, do not claim the live failure case passed. |
| P2.1–P2.2 | Search Family Guy as typed, then an anime title, using actual configured metadata. | Exact/relevant top match, Series before Movies, distinct sections with real posters/descriptions, no stale response overwriting the latest query or unrelated duplicate. |
| P3.1–P3.2 | Open a movie, then a multi-season series; favorite and queue it, select a particular episode. | Title-specific hero, actual metadata and episode still/synopsis/title, correct season/episode, persisted profile-scoped actions. |
| P1.1/P1.3/P1.4 | Open the exact episode's dedicated stream selector. Use the two timing passes below. Exercise available provider/quality filters and a failed provider retry. | Fast result playable before a slow response; title-bar remains clean and usable; source order preserved; correct video and selection; partial failure does not block other sources. |
| P0.2/P3.3 | Play, seek, switch to another valid stream, leave playback, restart and reopen Continue Watching. | Retained position and selected episode, working audio, real title/episode artwork and Resume; no stale grant or cross-profile state. |
| P4.1–P4.4 | Review first launch, personalization, returning Home, profile picker, Movies & TV, search, title details, episode list, selector, Anime Hub, Reader/Music/Vault rail and settings. At the actual desktop size and a narrow window, compare to supplied mockups and screenshot annotations. | Distinct welcome art, shared flat rail, consistent fonts, minimalist returning-home art, no overlap/clipping or duplicate brand; real poster coverage. Synthetic images cannot establish real provider coverage. |
| P4.5 | Search for authorized public SoundCloud media and select a complete public track. Listen for at least 30 seconds, pause/resume, seek and change tracks. Also exercise a naturally unavailable result if available. | Audible correct track, correct playback/time controls, graceful failure, no regression to other music sources. Record actual results and sanitized error text only. |

## Timing record

Use a stopwatch or a local screen recording with private information hidden. Record seconds to the nearest practical precision. Measure without disabling existing validation or extending timeouts. Do not fabricate a slow provider; if the naturally slow condition cannot be reproduced, leave that live criterion open.

| Measurement | Start | Stop | Cold (s) | Warm (s) |
| --- | --- | --- | --- | --- |
| Authentication/account list | Submit credentials | Account addon list appears | | |
| Import review | Start review/import of selected addons | Review/outcome available | | |
| Import persistence | Apply reviewed results | Installed stack is visible and usable | | |
| First playable stream | Open selector for a specified episode/movie | First enabled Play control visible | | |
| All providers complete | Same selector open, do not select yet | Pending provider count clears | | |
| Early playback | In separate pass, open same selector and select first available stream while others pending | First correct picture and audible audio | | |
| SoundCloud search | Submit authorized public query | First actual result appears | | |
| SoundCloud audio | Select public track | First audible audio | | |

For each import pass record total configured, already installed, newly imported, failed and retried counts. For each stream pass record compatible provider count, first result's provider (a public label or anonymous identifier), pending count when it first becomes playable, total supported results, and failed provider count. If selecting a stream cancels the remaining work, report that separately; the non-selecting pass provides total completion. Report a test as passed only after the expected observation occurs. Include the exact source SHA and the first failing user action for each failure.

## P5

Attach the exact source build's CI run, standalone production-build outcome, native test results, synthetic screenshot artifact, and sanitized live evidence. Keep fixture results separate from actual services. The roadmap's packaging condition is not relaxed by this checklist; a packaged artifact is not itself proof of live acceptance. Do not add a stable publication marker without an explicit release decision.
