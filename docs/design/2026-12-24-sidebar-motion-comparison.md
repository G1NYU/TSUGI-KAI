# Sidebar motion comparison — 2026-12-24

Base: published v1.0.7 (`d160e625e80760e869eb36c2c2e9e56dcd4c936b`). Motion reference: [Expandable/Collapsible Sidebar by Azri Kahar](https://codepen.io/azrikahar/pen/YzWeqJE). The reference uses direct width and 300 ms ease-in-out; adopt its motion mechanism, not its markup or design.

The shipped rail animates a registered inherited custom width property on the workspace. Its descendants must recalculate styles on every frame. The candidate uses the same discrete width tokens and native property-specific transitions on the rail, its workspace reservation, title strip, and dependent edges. The existing rail designs, selection, labels, widths, preference, routes, and keyboard behaviors stay unchanged. Resize observers avoid redundant state and attribute writes.

## A/B measurement

Same production-built v1.0.7 renderer and deterministic native-bridge fixtures, interleaved baseline/direct CSS trials on the same page. Six toggles per mode per hub/viewport/CPU setting, equally split between opening and closing; confirmed each width changed. The measure is median CDP RecalcStyleDuration delta during each interaction and settle window, not total animation elapsed time or physical display FPS. The benchmark includes artificial CPU throttling, synthetic data and intermittent cloud CPU contention. Frame counts were noisy; not every scenario delivered smooth real-time frames. No physical Windows/WebView2 result claimed.

| Hub | Viewport | CPU throttle | Baseline style ms (median) | Direct style ms (median) |
|---|---:|---:|---:|---:|
| Movies & TV | 390 | 1× | 256.5 | 86.5 |
| Movies & TV | 390 | 4× | 1136.0 | 342.5 |
| Movies & TV | 2560 | 1× | 317.0 | 211.5 |
| Movies & TV | 2560 | 4× | 510.5 | 291.5 |
| Music | 390 | 1× | 332.0 | 269.0 |
| Music | 390 | 4× | 374.0 | 201.0 |
| Music | 2560 | 1× | 230.0 | 35.5 |
| Music | 2560 | 4× | 299.0 | 109.0 |
| Reader | 390 | 1× | 374.0 | 268.5 |
| Reader | 390 | 4× | 1948.5 | 1199.5 |
| Reader | 2560 | 1× | 459.0 | 257.0 |
| Reader | 2560 | 4× | 561.0 | 277.0 |
| Vault | 390 | 1× | 341.0 | 282.5 |
| Vault | 390 | 4× | 468.0 | 369.0 |
| Vault | 2560 | 1× | 308.0 | 108.0 |
| Vault | 2560 | 4× | 1428.5 | 823.0 |

## Acceptance

- Actual rebuilt candidate at 2048, 2560, 440 and 390 CSS pixels; four shared rail surfaces. Sampled 11 points through each opening/closing at full motion; reduced-motion end states at 440/390. All icon separation, containment, selected plate, titlebar paint and focus invariants preserved.
- Additional reference-width and compact samples measure workspace reservation against rail at every sample (within one pixel).
- Connected AIO tested at 2048 and 1100, including five intermediate samples of backing width, hero and shelf alignment. Active Music Discover rapid reversal preserved audio ownership and player seam, with no audio reload.
- Local production build, lint, typecheck, and 1,178 web unit tests passed; the four-hub, Music Discover, and Movies Home lifecycle browser verifiers exited successfully.

The direct transition reduces style calculation in all sampled median comparisons. Recommendation: keep as a review candidate, not a released update; confirm physical Windows smoothness before declaring the reported lag fixed.

## Artwork and shelf follow-up

Retained the direct-transition implementation and rejected the CodeFronts label overlay and alternative layer promotion/fixed-size wrapper experiments because they did not demonstrate a consistent gain with the approved appearance. No artwork was replaced.

Two further changes:
- For desktop viewports 1800px and wider only, four existing bundled Reader/Vault decorative illustrations have lossless pre-softened local variants. Their original sources and blur remain at compact widths, for external artwork, and if a variant fails. The optimization adds about 4MB of packaged artwork, without network requests for the local art.
- Movies/Watch media rows defer their Embla resize reinitialization only during an active desktop sidebar width transition; the final width is measured when the transition settles. Other resize operations, reduced motion, item selection, and shelf scroll behavior follow the existing code.

Interleaved tests compared separately built renderers, six toggles per mode for each viewport. Median maximum requestAnimationFrame callback gap during the slide (milliseconds; lower is better):

| Hub | CSS viewport | Before follow-up | After follow-up |
|---|---:|---:|---:|
| Reader | 2560 | 161.5 | 117 |
| Vault | 2560 | 169.5 | 92 |
| Movies | 2560 | 122 | 86.5 |
| Reader | 2048 | 200.5 | 146.5 |
| Vault | 2048 | 140.5 | 64.5 |
| Movies | 2048 | 85 | 85.5 |
| Reader | 390 | 39 | 30.5 |
| Vault | 390 | 85 | 83.5 |
| Movies | 390 | 51 | 58.5 |

The 2560 Movies style-calculation median also declined from 115.5 to 49 ms; layout time from 120 to 82 ms. The callback gap is not end-to-end duration or physical Windows FPS. Compact results vary, and no gain is claimed there. The Reader/Vault artwork comparison crops show mean absolute RGB error 0.12–0.33 units per channel at 2560 and 0.87–1.28 at 2048 (out of 255); compact crops exactly match. Both before/after compact Reader screenshots show pre-existing overlap of the artwork credit and hero action with the rail open; no new design change in this candidate. All decorative art and layouts retain their approved styling.

The exact test data, screenshots and browser/lint/typecheck/unit logs are retained with the review patch. Windows WebView2/native live-provider performance is still unverified. No installer or public release was requested or queued.
