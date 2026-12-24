# December 23 visual refresh (review candidate)

Base: published v1.0.5. Nothing in this review is a new stable installer.

## Checklist

- Anime Overview: retain the original 16:9 airing-today thumbnails and row layout; add only a monochrome same-title artwork strip, faded from the right. Full schedule remains unchanged.
- Taste: search scope aligned to start, vertically centered and keyboard-operable; seven days display activity through tonal surfaces, with distinct zero/unavailable/recorded states, no selected-date underline or line separators.
- Typography: locally bundled variable **Outfit** (editorial/display) and **Onest** (UI, controls, metadata); keep CJK platform fallbacks, Cyrillic Onest, specialty music/instrument fonts and user-specified reader/subtitle fonts. No shared brush heading. Private static native Setup counterparts carry OFL licenses.
- Sidebar: smooth shared 280 ms expansion/contraction; the rail and content follow one interpolated width, labels reveal without jumps. Keep reduced-motion, collapsed preference, focus and compact states.
- Rich Presence: five separate Midnight Objects animated WebPs, with the safe cover remaining primary where applicable and the activity artwork secondary. Dedicated Manga, Light Novel and Book art preserved; browsing/private semantics unchanged. Public review asset commit `575578e684e5ee2c67031db799650865dcc4fc21` pinned by the native mapper. Actual Discord-client animation is a separate acceptance gate.
- Installer: native titleless rounded-window preference, visible real stage and installation progress, typography loaded privately from app assets with OS fallback, existing checksum/locks/relaunch behavior preserved. Windows hosted review tests against existing public payloads, and inert wizard UI fixture only; no release or candidate installer distributed.
- Home: Motrix reference-led mouse-follow enhancement around the existing hub dock, subject to reduced-motion and pointer checks.

## Type suite

| Role | Face | Size (px) | Weight | Line height |
| --- | --- | --- | --- | --- |
| Hero | Outfit | 44–94 | 700 | 1.10 |
| Title 1 | Outfit | 38–68 | 700 | 1.10 |
| Title 2 | Outfit | 30–44 | 650 | 1.14 |
| Header | Onest | 20–24 | 650 | 1.30 |
| Subheader | Onest | 16 | 600 | 1.35 |
| Main | Onest | 15 | 400 | 1.50 |
| Main compact | Onest | 14 | 500 | 20px |
| Control | Onest | 14 | 600 | 1.40 |
| Sub 1 | Onest | 13 | 500 | 1.45 |
| Sub 2 | Onest | 12 | 400 | 1.45 |
| Micro | Onest | 11 | 500 | 1.40 |

Shared values live in `packages/web/src/tsugi-type-scale.css`. Display tracking is −0.02em and word spacing +0.045em, avoiding fused characters after the move from a static semibold to true variable weights. Context-specific hero sizes are retained when needed; numeric data uses tabular figures and the existing intentional instrument face. User-selected book and subtitle typography is unaffected.

## Verification method

Use actual bundled Chromium renderer with isolated, explicitly labelled native bridge fixtures. Compare 2560×1440 and 440×850 (plus compact 390 where applicable). Check keyboard navigation, reduced motion, channel and media switching, true rendered font names via CDP, localized controls and actual title artwork. Run release web unit suite, lint, typecheck and the relevant browser verifiers. Separate native Discord IPC fixture tests from an actual Discord client's external image rendering. Separate native Windows setup appearance and timing from real installation of a future full combined build.

## Review evidence

- The combined renderer was built and checked at 2560×1440, 2048, 1440, 440, 390 and 320 px as appropriate to each workflow. Browser fixtures use isolated profiles and fixed metadata; they are not claims about live-provider playback or installed Windows WebView2 performance.
- Typography pass one measured actual loaded variable faces in Home, Watch hub picker, Music, Reader, Vault and Settings at 2560 and 440 px. Pass two inspected film/series and anime titles, Asian Drama, Taste and Hype, Music album/artist, themed playback, lyrics, Reader and Books/Light Novels and dense settings. Fixed excessive inherited tracking and weights, the lead Streaming Hub icon's painted left alignment (within 1 px across five widths), and the narrow Asian Drama country control. Final browser checks cover both motion modes, real click/keyboard states, all seven translated UI languages, and correctly painted Cyrillic/Japanese/Korean letters.
- Home illumination uses bounded spring transforms on one non-interactive layer, without copying Motrix's WebGL scene or adding dependencies. Verified stationary dock geometry, pointer travel/exit, existing dock magnification, forced colors and reduced/still motion. Recorded actual browser motion.
- Web unit suite: 119 files / 1,171 tests, lint and typecheck passed. Focused native Discord mapper: 12 tests passed; the five immutable protected-by-allowlist first-party artwork URLs returned byte-identical animated WebP files. Live Discord animation is not independently verified.
- Native Windows handoff review [run 51292277579](https://github.com/G1NYU/TSUGI/actions/runs/51292277579): public v1.0.4→v1.0.5 payload plus new isolated helper and fonts; visible frameless window during upgrade, preserved fixture profile and automatic reopen 10.2846 seconds from installation permit (download excluded). The native manual wizard is compiled with inert test payload, not a distributed installer. Its folder and tasks screens are titleless; the tasks label was remeasured after private font registration to avoid clipping. Native wizard navigation/Cancel checked on hosted Windows; no actual new candidate installer has been published.
- Installer window controls follow-up: compact, named native Minimize and × Close buttons in the frameless Setup header, aligned to the footer gutter. Minimize uses Windows' native window command; Close delegates to Inno's existing safe cancellation and confirmation. Folder and task-list focus remain on the ordinary installer controls. The hosted inert wizard review checks control containment, initial focus, minimize/restore to the same page, Next/Back and confirmed Close without installing anything. The automatic updater handoff remains unchanged.
