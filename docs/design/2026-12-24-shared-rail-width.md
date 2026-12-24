# December 24 — Shared navigation width and optical icon refinement

The maintainer's Watch and Music screenshots show the expanded sidebar edges at different positions on the same display. Watch defined its own 221px expanded rail while the other desktop workspaces used 270px. This made hub switches move the content boundary even with an unchanged sidebar preference.

- All four hubs and the connected AIO sidebar inherit one responsive width contract: 270px expanded above 1300px, 232px at 761–1300px, min(221px, 52vw) at 760px and below; collapsed 72px or 58px at the compact breakpoint. Preserve the existing 300ms slide only when explicitly expanding/collapsing, not when switching hubs.
- Preserve the original TSUGI wordmark, media switcher recess, selection glide, theme colors, icon silhouettes, and click targets. Approved icon-only refinement: 23px glyphs and 2.05 stroke-width for outline nav icons. Neither white nor engraved logo experiments nor the rejected flattened switcher is shipped.
- Regression covers same-width arrival after every expanded hub switch; existing Soft Touch, actual hit-testing, keyboard focus, reduced-motion and synchronized titlebar/workspace motion gates remain. No animation or frame is added to content or player controls.

Source-only verification: standalone build, lint, typecheck and 1,190 unit tests passed. Desktop and compact renderer fixture checks at 2048×1124, 2560×1440, 440×844 and 390×844 exercise expansion, collapse and consecutive hub switches. Windows installer and actual native WebView2 acceptance remain separate.

Final selected Chromium verifiers passed: shared sidebar (six viewport/motion combinations, including expanded arrival at every destination), connected AIO (2048px and 1100px), Watch hero handoff and flat controls, and media control glide (including narrow Watch and shared focus). Actual proof captures: expanded four-rail comparison at 2048px, plus actual Watch and AIO renderer screenshots. No live playback or native Windows run was performed for this CSS-only repair.

### Maintainer's follow-up alignment markup

The red guides identify the Search / Add links control, first navigation row (Home / Discover / Light Novels / All downloads) and second row (Discover / Anime Music / Books / Active). These now share the same expanded rail grid, including a 48px primary control, 44px main navigation rows, 6px row gap, 12px inset and aligned 23px icons with 12px label gap. Preserve different semantic sections, nested Music collections, account controls, and centered Vault action; do not invent empty rows to force unrelated groups to line up.

Actual DOM measurements across all four expanded rails at 2048 and 2560: primary x=12, y=119, width=246, height=48; heading y=173; row centers y=229 and y=279; icon x=24, label x=59. At 440 and 390: primary y=103, heading y=157; first two row centers y=213 and y=263; same horizontal inset and icon/text columns. Width respects the shared responsive token. Regression compares every measured field across the four actual routes in all six viewport/motion combinations. Screenshot comparison includes guides only in proof art, not in the app.

Final aligned renderer: build, 1,190 unit tests, lint, typecheck, six sidebar grid/transition combinations, AIO sidebar and shared search verifier passed. Media glide verifier initially missed the intermediate Music collection frame during concurrent Chromium work; rerun in isolation on the same renderer observed intermediate positions and passed all five tab/filter and rail checks. No production animation changes were needed. Windows native gate is still pending.

### Restored-window preflight

An additional 1100×620 CSS-px check found a real short-height inconsistency: all expanded rails were 232px, but Music's native scrollbar gutter left a 198px search/control width while Watch had 208px. The single-column scrolling state now uses the same hidden-scrollbar geometry in all desktop rails below 640px height. The original scroll interaction, content and dock remain intact. Added a permanent restored-window regression: expanded Music → Watch → Reader → Vault → Music, matching 232px edge, 208px primary width, primary y=119, headings y=173, row centers y=229/279, icon x=24 and label x=59. Wheel scrolling, keyboard-focused Reader Browse, and dock hit-testing all passed. AIO 2048/1100 slide and cross-hub checks reran successfully on the rebuilt renderer; 1,190 unit tests, lint and typecheck passed again. No additional installer or release.
