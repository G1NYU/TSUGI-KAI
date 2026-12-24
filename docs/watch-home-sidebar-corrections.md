# December 17 Movies Home and sidebar corrections

This checklist follows the eight Windows feedback screenshots from test build #203 and the follow-up about pins. Keep the four media hubs cohesive, preserve existing media and settings, and do not package the corrections before visual review.

| Screenshot | Correction | Acceptance check |
| --- | --- | --- |
| Proxies / carousel controls | Keep the current hero backdrop while the next file loads; crossfade only once the replacement decodes. | Under a delayed image response the old frame stays opaque, the new frame fades in with the old one underneath, and reduced motion swaps without a fade. |
| Netflix opened / soft logos | Replace composited service tiles with authentic standalone marks over TSUGI-rendered backgrounds. | Inspect all twelve at desktop size and the selected state. Vector marks remain sharp and centered; the raster exception is not enlarged beyond source resolution at 2×. |
| Full Bad Day screen | Preserve the hero, catalogue order, and navigation while applying the annotated changes. | Discover, Streaming Services, and Genres still open their catalogues, including at a compact width. |
| Proxies / divider and compact footer | Remove the divider above Discover and align the sidebar toggle with App settings when collapsed. | No border under Home controls; toggle and settings glyphs have the same horizontal center. |
| Bad Day / two settings icons | Make hub Settings visually different from App settings. | Hub Settings uses sliders; App settings uses a gear. Both retain independent labels and actions. |
| Dune / Motion overlay | Remove the demo and both production entry points; retain real motion. | Neither the hero nor Appearance has a Motion button. The real Appearance segmented selector and rail glide still work; reduced motion is honored. |
| Spider-Man / Home, Music and Discover | Replace the Home glyph and waveform dock glyph; use actual text on the Discover gradients. | Welcome mat and music-note icons are recognizable in both rail states; no house silhouette. Six Discover card names are live text, with no flattened text image or duplicate label. |
| Bad Day / header and shared rail | Remove the extra branding and breadcrumb from the hero. Center the sidebar signature and show its bottom toggle across Movies, Music, Reader, and Vault. | Verify centered marks, expanded labels, clean default compact state, and matching bottom controls. Screen readers retain a Home heading. |
| Pin follow-up | Make the row's Pin/Pinned control directly actionable; keep the Customize controls too. | The row toggle works with keyboard and mouse, persists after reload, and agrees with Customize. Pinning does not reorder or hide a row. |

Verify the running app with Playwright, using 2048×1124 and representative compact widths. Fixture images and catalogue responses are not proof of live TMDB or installed Windows behavior.

## Follow-up markup

- **Featured title:** Waiting for title metadata or logo decode must not paint the display-font title underneath a real logo. Render one treatment per slide: a decoded logo or a text fallback. Keep a screen-reader title while loading, and keep the fallback if a logo arrives too late. Playwright holds both metadata and the logo response to verify the handoff, then checks the late fallback case.
- **Anime Hub and Home:** The final Anime Hub mark is an outline torii gate, replacing the animation-frame draft. Home uses a perspective welcome mat, not a house. Both use the shared 20px size and stroke; preserve their accessible labels and verify the shared chooser glyph and both sidebar states.

- **AIOStreams sidebar:** The signed-in server view uses the same bottom expand/collapse control and one device-wide preference across AIOStreams, standalone Movies & TV, Music, Reader, and Vault. Conflicting old per-hub settings resolve to collapsed; an unopposed expanded choice is kept. Verify both directions between the AIOStreams view and each other hub, keyboard activation, restored width after reload, and the footer and page gutter at 2048×1124 and 1100×620. Preserve the existing bottom navigation below the server sidebar breakpoint.

## December 18 — result rows keep their navigation inside Home

The poster results under Discover, Streaming Services, and Genres use the same contained `MediaRow` as AIO. An unconstrained grid column made the result row believe its whole poster track fit the screen. A dense expanded-sidebar fixture measured an 8,000px row inside a 1,731px Home column, putting the filter and Close off-screen and preventing the shared arrows from appearing. The result grid now keeps its real viewport. No separate carousel, provider request, artwork change, or new button appears when all posters already fit.

Run `TSUGI_WATCH_RESULT_ARROWS_ONLY=1` in the browser fixture for the reported 2048px expanded sidebar and 390px compact sidebar. HBO Max, Trending Movies and Drama verify working 44px shared buttons, mouse Next, keyboard Previous, wheel start/end, resize fit/overflow, and focus returned to the launcher. These renderer checks use synthetic catalogues; native touch swipe behavior is unchanged and physical touch was not tested.
