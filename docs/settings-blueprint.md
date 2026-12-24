# Settings design blueprint

The user-approved Music Player Settings drawer is the reference for appearance, not a requirement to make every settings surface a narrow drawer. The reported screenshots identify four different families: app-wide settings, Watch settings, Watch Appearance, and Reader language preferences. The annotated Music screenshot makes one exception to the reference: the Player Settings title is smaller, shares the search and card gutter, and has room above it as well as below it.

## Design contract

- One dark or theme-adapted working surface. Cards have a quiet upper highlight, a fine rim, and rounded outer corners; controls within use a smaller radius and slightly stronger inset material.
- One icon-led heading per task, with helper text where it actually changes a decision. Show the control's value; don't repeat the item title in every surrounding frame. Keep irreversible actions clearly separated.
- Full settings pages keep their navigation, search, categories, and width. Group list rows under a common surface rather than boxing each row. Drawers and modals retain their focus, dismiss and scroll behavior. Keep the approved App Settings illustration at widths where there is room.
- Use the existing app accent and type, dot dropdown affordances, and slim controls. Native single and multiple choices keep their semantics. Keep keyboard focus distinct, and honor forced colors and reduced motion.
- Use the shared `settings-blueprint.css` materials. Hub styles set layout and handle genuine local constraints. No effect dependency, gratuitous blur stack, or demo UI in the product.

## Interaction checks

| Interaction | Product target and guard |
| --- | --- |
| Toggle squash | Binary setting thumb responds while focus and track geometry stay fixed. Multi-select options stay checkboxes. |
| Hold to confirm | Final confirmation for destructive choices. Moving away, loss of focus or releasing early cancels; keyboard and assistive activation remain possible. |
| Magnetic button | Selective primary actions; only inner paint follows a precise mouse. The actual click target does not move. |
| Tap pill glide | One marker follows selection immediately while the visual glides. Keyboard changes selection; reduced motion uses the same final state. |
| Skeleton handoff | Real Music registry loading, then real results. Static controls and the pinned recommendation stay put. Errors and empty results remain distinct. |
| Button to progress | Real transfer or export work. The same action slot reports actual progress; no fabricated percentage. |
| Origin-aware menu | Menus align to the trigger and animate from the placement supplied by the existing menu primitive, including flipped placement. |
| Search expand | Settings search retains its final layout and a readable keyboard-focused state. No artificial delay before typing. |
| Velocity tilt | Only the seek-time label tilts; the seek input and its hit target do not move. |
| Liquid heart | Confirmation for a newly saved favorite, not a decorative animation on an already-saved initial render. |

The [Ken Is Building design resources](https://kenisbuilding.com/resources) informed grouping by proximity, progressive disclosure, visual stability on load, predictable feedback and input behavior. Scoped code was reviewed against the locally bundled Vercel Web Interface Guidelines and the approved TSUGI reference. Browser fixtures prove UI and behavior, not native WebView2 or service availability. The screenshots are captured from the running app with deterministic test data.

See also [app-wide context menus and the next motion ideas](design/2026-12-17-context-menus-and-motion.md).

## Coverage

- App Settings: Preferences, Connections, Data and storage, Updates and support, searchable sections, and nested Watch addon manager. The four unframed index shortcuts and search results expose the same active location. Only the current shortcut gets a pill; the shortcuts do not sit inside a second box.
- Music: Player Settings, layout picker, transport and seek controls, visualizer and dropdowns, plus Music Sources, Eclipse store, session and recent audio panels.
- Watch: standalone settings categories and the installed-addons action table, connected AIOStreams settings categories, Watch Appearance, Home layout, and subtitle source, style and timing overlays.
- Reader: settings index and default reading tabs, repositories, tracking and transfer; package/global language filters, native source settings, live manga chapter settings, Books defaults and EPUB/PDF inspectors, and Light Novel defaults/live inspector.
- Vault: the inline Transfer settings and its real selection control. Intake and job detail are workflows rather than preferences; they retain their installed layouts.
- Keep sign-in, ordinary browse/filter dialogs, poster/detail views and playback transport layouts outside this settings style pass. Where a feature already had an interaction, reuse or harden it rather than duplicating it.

Set `TSUGI_SETTINGS_BLUEPRINT_ONLY=1` for the targeted standalone browser suites. Set `TSUGI_DESIGN_SCREENSHOTS` to an output folder to capture the real screens. Prepare the pinned ebook engine before building (the Books checks open actual fixture EPUB and PDF files). Preserve the full suite in normal release CI.
