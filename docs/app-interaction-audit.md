# TSUGI interaction and motion follow-through

**Mode: full across the desktop app’s principal workspaces.** The current reference is Music’s cinematic interaction pass: interruptible 220ms selections, restrained hover and press feedback, explicit focus, static Reduced Motion cues. This review follows existing TSUGI CSS and native controls; it doesn’t change approved layouts, switch playback sources, or replace app artwork.

## Coverage

| Category | What was inspected | Result |
| --- | --- | --- |
| Typography | Home typography, changing subtitle counts and episode times, Vault metrics, compact accent labels | Kept display type and added tabular digits where values change |
| Surfaces | Home, Streaming chooser, Watch catalogues and player overlays, Read shelves and desks, Vault, settings, shared context menus | Kept resting geometry and artwork; checked visual separation, target sizes, and quiet selected states |
| Animations | Existing media/workspace markers, Anime catalogue and schedule controls, Series layout/genres, Drama library, subtitle tabs, shared menus, Reader tools, Vault controls | Use the same interruptible selection indicator and brief feedback; reading, seek, and queue rows stay stable |
| Icons and focus | Selected subtitle/episode, menus, Reader desk, Vault controls, palette/accents and rail | Keep the current glyphs and meaningful static selection; rings do not move the layout |
| Performance | Target-specific transitions, interrupted drawer/selection paths and compact Reduced Motion | No whole-page animation, providers or playback changes, extra artwork fetches, or blanket layer hints |

## Findings addressed

| Severity | Location | Before | After | Why |
| --- | --- | --- | --- | --- |
| Medium | `components/shell/selection-glide.tsx` · Watch, Reader and Vault | Several indicators worked only with pointer selection; global spatial navigation could capture their arrow keys | Opted-in groups own Left/Right and Home/End locally, skip disabled buttons, and keep normal focus/action semantics | The active choice and visible indicator stay synchronized for keyboard users |
| Medium | `components/shell/{anime-public-discovery,series-discovery,watch-asian-drama}.tsx` and `features/player/addon-subtitle-selector.tsx` | Selection on these neighbours jumped instead of gliding | Consume the shared marker, with compact hover and a persistent aria selection; input controls remain native | A consistent active state across separate sections without moving the whole view |
| Medium | `tsugi-surface-finish.css` · Reader desk, Watch pickers, Drama, Vault, settings | Some controls changed abruptly or had ambiguous inactive/focused states | Brief specific color/border/press feedback and independent focus cues. Dense chapter, episode, download, and version lists do not scale or move | Keep fast repeat interactions precise, including with reduced motion |
| Low | `components/media/card-context-menu.css` | Shared context menus used an abrupt close outside the latest Music pass | Use the same small desktop menu entrance/exit; existing actions, dismissal and focus ownership stay in place | Consistency without adding a delay to navigation or a global motion dependency |
| Medium | `components/shell/global-settings.tsx`, `styles.css`, `lib/music/player-theme.ts`, `lib/backup/preferences.ts` | Accent chips wrapped to a third desktop row; Silver occupied one slot; long names took room | Fourteen labeled accents in seven columns/two rows where room allows. Narrow containers reflow. Soft red replaces Silver; Lime, Crimson, and Graphite use shorter display names. Legacy files fall back to Coral rather than silently selecting red | Fits the marked screenshot without tiny touch targets or invalidating an existing backup |

## Intentional limits

- No animated selection marker on Home’s Up Next thumbnails: the approved selected icon stays.
- No scaling on entire rows, menus in forced-colors mode, full workspaces, playback scrubbers, or reading pages.
- No replacement for native select controls. The app preserves established platform interaction and the existing Anime Hub blur slider.
- Silver’s removal changes neither deep Crimson nor near-black Graphite. The rest of a legacy preference backup is still validated and restored.
- Only the readable screenshot instructions are included. Text below the line ending in “soft pastel red” is clipped in the uploaded image.

## Verification boundary

Unit and browser tests cover synthetic fixture data in the TSUGI desktop-shaped web shell. Real Windows WebView timing, native installer, and physical fullscreen were not tested in this source-only pass.

- The live shell confirmed mid-flight reversals in Watch, Manga, Light Novels, and Vault at 10% animation speed, and a static Vault marker in Reduced Motion.
- Watch’s subtitle tabs honor local Arrow, Home, and End inside the modal. Closing returns focus without requesting another stream; Episodes, Versions and direct-next tests also pass.
- Home’s toolbar and Up Next, Movies/Watch navigation, Anime’s My Airing, Drama’s library and AMV archive, Reader settings and passage tools were exercised. EPUB/PDF opened in the isolated, pinned ebook engine; Reader Desk settings, bookmarks and compact layout also passed. Tests cover both populated and empty states, keyboard and pointer input, and compact/forced-colors layouts.
- Accent rendering and reload persistence were checked at 2048px, 1440px and 390px. Each desktop setting fits two rows; the compact pointer targets retain 44px height. Focus styling and contrast remain available without motion. The existing theme sweep and backup units passed (102 focused tests total).
