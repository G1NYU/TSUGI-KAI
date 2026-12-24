# Music seek-bar themes

In **Player settings → Seek bar → Seek bar theme**, the existing five themes are joined by Ferric, Glass, and Splice. Kinetic Soundwave is the default for unconfigured profiles; saved choices are not reset.

| Theme | Approved design |
| --- | --- |
| Ferric | Copper tape slats, amber fill, and a narrow metal playhead |
| Glass | Mint-lit tube with a frosted lens |
| Splice | Raised coral fill and elapsed time on the moving handle |

The approved Study 03 mockup defines the seek-bar treatments only. The app keeps its existing player layouts, playback, native range and keyboard controls. Where a timeline already labels both ends, Splice shows start and total duration, with elapsed time on the handle. Reduced motion and the reactive seek-bar toggle suppress the new audio-driven glow without changing seeking.

## 2026-12-07 development checkpoint

Compared the browser-rendered OFFCUT and compact bars with Study 03. An original local audio fixture verified settings selection, pointer and keyboard seeking, a live Splice timestamp, compact rendering and persistence after reload. Switching themes retained the same playback request. TypeScript, targeted lint and the 356-test Music workflow unit set passed locally. Integrated GitHub CI and physical Windows acceptance are separate. No installer or public release was requested.

## Regular theme: December 13 follow-up

The [approved correction for Regular](design/2026-12-13-installed-feedback.md) uses a 12 px theme-colored playhead and a 3 px line. Custom seek colors still apply. Keep it separate from Wave, Wave Line, Pixel and the other presets, and preserve native range controls.

The follow-up to the expanded-player screenshot keeps the Regular rail and dot on the same CSS centerline. The separate SVG stroke could paint a fraction of a pixel higher than the dot at fractional zoom. Color, dimensions, the noninteractive settings preview, and the native seek range are unchanged. This source follow-up is separate from the already-queued 13-fix installer.

The reported screenshot was about 0.75 device pixels low. Rendered checks compare the dot center with both rail segments at the reported desktop size, at 80% and 125% zoom, and at compact width. The sampled browser captures differed by less than 0.2 device pixels, including antialiasing. Physical Windows display acceptance was not repeated for this follow-up.
