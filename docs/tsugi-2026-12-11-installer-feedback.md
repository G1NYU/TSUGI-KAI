# December 11 test-installer feedback

Baseline: [TSUGI v0.1.24 Windows test installer](https://github.com/G1NYU/TSUGI/actions/runs/48733750481/artifacts/16497272909). This page records source changes for the next candidate, not a released installer.

| Area | Acceptance |
| --- | --- |
| Home / Up Next | No purple edge strip. Preserve the selected checkmark, accessible row state, four media rail baselines, and glide in unrelated tab/filter groups. |
| Up Next artwork | Full-bleed Page Turn, fantasy, manga, and Last Train scenes when there is no title cover. Keep actual covers, posters, or album art when available. Scope the redesign to Home and Up Next; Reader shelf and Music library empty-state illustrations are unchanged. Vault uses File Room in its genuinely empty downloads panel, not in filtered or populated states. |
| Reader narration | Follow spoken text is on by default for Light Novels and reflowable EPUBs. Follow an actual Pocket clip; page in paginated EPUB, scroll in scrolling layouts. Wheel, paging, and selection pause following without stopping the voice. Resume following from the footer. The Audio setting persists the opt-out. PDF and fixed-layout EPUB retain their current capabilities. |
| Dropdowns | A 6 px filled marker with a 13 px end inset on native single selects, corresponding dot on custom choices, and reserved space for text. RTL mirrors the indicator; Windows forced colors can retain the native indicator. Keep disclosure/navigation arrows. |
| Appearance | Crimson Red and Graphite Charcoal follow the app accent setting and retain legible foregrounds and focus. |
| Music | Add Rocker only. Preserve the wide play key beside the paired skip switch, accent, saved theme, seeker, track source, and detached player. No other transport study is enabled. |
| Button motion | Add short, reversible hover/press states to shared high-value actions across the four workspaces, Home, and settings. Avoid shifting clickable areas or adding page transitions; respect reduced motion. |

Build gate: run exact source typecheck, lint, focused/full browser checks, and the normal Windows candidate gates before delivering an installer. Browser fixtures are not a physical Windows installation or a test of live providers. No publication or Discord announcement was started.

## Local verification

- The standalone web build includes the four byte-identical optimized scene assets. Home, modal Up Next, exact offline novel resume, and existing decor fixtures were exercised in Chromium. Real artwork takes precedence; reading progress and provider ownership are preserved.
- Rocker was exercised in the live test player, preview, compact mini-player, and detached player, with accent changes preserving the audio request and existing seek theme.
- Reader narration follow was exercised in Chromium with deterministic Pocket audio and the actual reader UI for paged EPUB, scrolled EPUB, and an offline Light Novel. Tests include reduced motion, manual override, resuming follow, and the persisted opt-out.
- Shared dropdown and accent settings were verified at desktop and compact widths, including RTL, keyboard operations, forced colors, and all 168 built-in palette/accent pairs. Representative motion checks exercised Home and all four workspaces; they do not imply a visual audit of every button or a physical Windows test.

## Approved Music and Vault artwork

Last Train is used for missing Music art in Home and Up Next; the empty Music playlist keeps the original cassette. File Room keeps the approved shelf composition and adds subdued green shadows to balance the warm lamp. It is used only when Vault has no downloads. Focused Chromium checks verified Home, Up Next, Vault at desktop/compact sizes, and the original Music library decor. The standalone bundle contains the exact images. Windows archive assertions check the active fallback assets and exclude retired runtime and probe files regardless of the next test label. The actual Windows archive has not been built.

The selected Books fallback is Page Turn, with the original red book and window light, a man’s hand, a burgundy cuff, and blue jeans. Only the missing-cover thumbnail changes.

## Additional transport themes

Clutch and Float are included as requested. Prism implements the three luminous glass lenses from the supplied image. Sidecar and Facet remain unimplemented; Rocker and all six earlier options stay. With the three new themes, the ten-theme set passed web typecheck, focused lint, the 19 Music reactivity tests, chromium playback-bar clearance at four widths, expanded and compact transport geometry, and the detached player fixture. Native Windows and packaging have not run. The fourth requested theme and Windows build wait for the other reference image.

## Locked v0.1.25 test candidate

The fourth reference is implemented as Inkline: unboxed, matched outline playback glyphs. The four newly approved styles are Clutch, Float, Prism, and Inkline, alongside Rocker and all six earlier options. Increased the bottom-player block padding and the transport/seek gap without changing playback or the shared workspace boundary. All eleven options passed the four-width clearance test (1,638×899, 1,024×640, 390×590, 320×520), with at least 15 CSS pixels vertically from the bar edges, 10 pixels horizontally, and 5 pixels between transport and seek controls. Typecheck, focused lint, 109 targeted tests, the production web build, and the expanded and detached Chromium playback suites passed. Windows packaging remains the separate installer gate.

Inkline is the fallback for an unset transport preference. Saved choices, including an explicit Classic choice, remain selectable and are carried to the floating player. No cue, artwork, provider, or seek-bar preference is changed.

## Combined v0.1.26 Windows evaluation

Follow-up to the verified v0.1.25 installer. Keep the approved Inkline default,
all eleven transport styles and their clearance, Pocket follow-scroll for
Light Novels and reflowable EPUBs, and real-art precedence in Up Next.

- **Anime Hub:** restore the small Background blur button and its original
  slider popover, including Auto, keyboard focus and the existing saved blur
  setting. Do not swap it for a permanent slider strip.
- **Appearance:** deep crimson red (#AE1627) and near-black Graphite (#28292E)
  for swatches and solid action fills. Keep separately contrast-adjusted
  text and controls, current palettes, and saved accents.
- **Eclipse:** try connected sources in order on an exact song miss, honor
  the Music sources toggle, and keep the original browsing source and queue
  ownership. Do not apply fallback to free-text searches or blocked requests.
- **Anime Music:** **Videos** sits beside **Openings** and **Endings**, with its
  section below the spotlight and above both shelves. Video Auto tries
  Openings.moe first and does not substitute audio-only media. **Play TV
  version** on theme cards is separate from **Find full song**. See the
  [TV source guide](anime-music-tv-versions.md).
- **Discord Rich Presence:** when Music has no approved public cover, use
  Last Train headphones. Books, Manga and Light Novels use Page Turn;
  keep all privacy toggles and never send local or extension cover URLs.

The numeric v0.1.26 tag inside the installer is an evaluation identifier,
not a public GitHub release. The v0.9.0-beta.1 release remains separate
and follows testing. AnimeThemes' live response is not a packaging gate:
use fixture tests for both providers and do not claim the provider has recovered
when only Openings.moe is reachable.

## Verified v0.1.27 and compact Discover follow-up

[The original v0.1.27 Windows test installer](https://github.com/G1NYU/TSUGI/actions/runs/48865650237)
passed the web, native, portable, and installer gates. Public release and
hands-on visual acceptance in the installed app remain separate.

The follow-up addresses one narrower browser layout: with six catalogue
slides plus the Now Playing slide, the row can exceed available width
below the desktop window minimum. Let the controls wrap and keep the
album sleeve in its own column in those views. The Windows window minimum,
desktop geometry, playback state, selected source, and album fade are
unchanged. The regression test exercises mouse and touch, missing art,
and playback continuity when switching between catalogue and Now Playing.
The YouTube Music startup experiment is separate and is not included.

### Marked Music screens, 22:00 Brussels

- Discover: the size of the square sleeve no longer depends on a long
  track title to clear the overlaid Search and Saved controls. Reserve
  space for the 286 px sleeve at wide sizes in both catalogue and Now
  Playing states, and add 12 px before the shortcut shelf. Keep the hero
  width, both artwork blurs, and the compact carousel wrapping.
- Regular Discover: use Home’s actual `glass-pill` button treatment
  for the four shortcuts, Search, Saved, and Open library. This is the
  rounded button material from Home’s Open Up next, not its panel glass.
  Keep the approved primary action, accessibly solid fallback, and the
  app-wide Home and Streaming surfaces.
- Anime Music: restore the original violet, coral, gold, and teal
  treatments for Openings, Endings, Featured picks, and Music videos,
  respectively. Those specific shortcuts keep their color when the rest
  of the hub follows the user’s selected palette. No catalogue, playback,
  context-menu, motion, or search behavior was changed.
- Browser verification covers short-title playback and pause, the
  seven-button carousel, and the two different shortcut treatments.
  Windows installer verification is separate.
- Anime Music Videos: give the wide screening stage the whole player
  width and more usable height. Center the original undistorted video
  over a quiet artwork backing where it needs side margins. Keep the
  running order separate and preserve compact controls, theater mode,
  fullscreen, and playback behavior.
- The compact-only run stopped before packaging because its browser test
  checked Subtitle Selector focus before the modal’s deferred close
  callback. The test still requires Escape to restore focus to the exact
  Subtitles button; it now waits for that event. Playback and modal
  behavior are unchanged.

### INK radio and preflight checklist, 22:15 Brussels

- Replace Groove Salad and Drone Zone with [Dinamo FM Deep](https://dinamo.fm/channels)
  and [Ibiza Global Radio](https://www.ibizaglobalradio.com/), in that order.
  Their exact public HTTPS feeds returned CORS-enabled stereo MP3 and
  decoded successfully. The stations come first, KEXP remains available,
  and the recorded session and DJ-set shelves are unchanged. Playback
  still uses one browser audio engine with no addon requirement.
- Before queuing the next installer, make a checklist of the maintainer’s
  marked issues and write the observed fix and verification next to each.
  For design fidelity, compare the rendered source control and the
  rendered new control side by side. Do not equate sharing some CSS or a
  passing build with visual parity.
- Reproduce state-specific problems with those states: playing, paused
  and resuming; short title and long title; artwork, missing artwork and
  full carousel. Check actual controls for clipping and overlap at compact
  desktop, regular and wide sizes, including 1920 and 2560 CSS pixels.
  Use the original-aspect video stage, its transport and running order as
  a separate check. For third-party stations, decode the public response
  and verify the corresponding rendered control reaches the exact feed.
- Keep screenshots and the checklist tied to the exact candidate tree.
  Mark anything unverified instead of treating it as fixed. Keep all
  Windows gates, never call a browser fixture a Windows playback test,
  and do not deliver an artifact from a superseded run.

### Anime Music switch and Running order, 22:26 Brussels

- The Music / Videos pill belongs in the shared top bar, centered in both
  views. At narrow widths it gets a dedicated row in that same header so
  it does not cover the breadcrumb, Search or Saved. The destination
  title still sits above Videos search. Keyboard arrows keep focus on
  the selected view.
- Running order (and the equivalent Theme catalogue filters) uses the
  same 2 px accent selection rail and interruptible glide as the Light
  Novels shelf. A hovered option gives visible feedback without moving
  the selected rail; reduced motion switches selection without a glide.
  Existing source menus, saved items, video sizing and transport stay intact.
- Installer gate: for every TSUGI UI fix, use the relevant design skill
  and check the rendered result before queuing. Match each annotation
  to observed evidence; click through affected states and review both
  normal and tight spacing, hover, keyboard focus and reduced motion.
  Passing compile/CI is not a substitute for that visual review.

### Windows candidate preflight: independent radio and idle queue checks

The candidate's active-radio browser check finished before the Eclipse
idle-queue check, on the same page. Stopping radio correctly removes
the audio element without dropping the selected station; Music can
retune that station from the player. That state is not the empty player
the idle-queue assertion needs. Run the new radio switching check in
its own browser context. Verify the last station is still selected with
no audio element after Stop, and retain the original native, Eclipse
idle queue, and Windows installer checks. No application or UI behavior
is changed by the test separation.
