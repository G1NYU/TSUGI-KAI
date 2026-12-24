# TSUGI Beta 2: release detail pass

**Baseline:** installed-feedback candidate `68b793c860e5e386eb1f3174d32596f2077c3d62`. This is a polish pass, not a new theme or a release. The approved TSUGI layouts, palette behavior, search controls, motion, and content density take precedence over generic guidelines. The test data is deterministic and does not use a personal account or a live server.

## What to look for

| Design layer | TSUGI acceptance rule |
| --- | --- |
| Optical alignment | Equivalent titles, row actions, cards and shelf headers use common leading or trailing lines. Measure true peer offsets to within half a CSS pixel; ignore stable fractional grid rounding, intentional optical corrections and native DPI interpolation. |
| Nested geometry | Measure the visibly concentric pair, not arbitrary ancestors. Where two curved contours share a center, the outer radius equals the inner radius plus the inset. Fully rounded capsules use their actual half-height; a declared radius of 9999px is not the measured radius. |
| Density and hierarchy | Settings are utility-first: restrained action chrome, readable labels, compact buttons, subordinate links, and a consistent aisle between groups. Art-led landing pages may intentionally break the content grid. |
| Type and icons | Measure baselines and compare optically, keep labels readable at long lengths, align asymmetric glyphs by eye, respect the approved icon family and outline weight. Use tabular figures for changing times/counts; never infer a visual defect solely from mixed font sizes. |
| Surfaces and color | Retain palette-aware glass, low-noise contrast and a restrained accent. Give menus and dialogs enough contrast over art and use a solid fallback for reduced transparency and forced colors. Preserve established neutral surface exceptions. |
| Containment | Menus stay inside the work area, controls reserve space for their dots and icons, focused items are not hidden by a footer, and long text wraps or explicitly discloses its full value. Do not condemn intentional artwork clipping, carousel edges, or a redundant preview label with a full accessible equivalent. |
| Interaction | Test mouse hover, press, keyboard focus, Escape and focus return, compact touch, loading/empty states, and reduced motion. Keep frequent feedback interruptible and preserve the existing sliding indicator. |

Reference checks: [Microsoft Windows spacing](https://learn.microsoft.com/en-us/windows/apps/design/basics/content-basics), [Windows geometry](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/geometry), [Apple layout](https://developer.apple.com/design/human-interface-guidelines/layout), [Apple materials](https://developer.apple.com/design/human-interface-guidelines/materials), [optical alignment and concentric corners](https://github.com/jakubkrehel/make-interfaces-feel-better/blob/main/skills/make-interfaces-feel-better/surfaces.md), [WCAG reflow](https://www.w3.org/WAI/WCAG22/Understanding/reflow), [text-spacing overrides](https://www.w3.org/WAI/WCAG22/Understanding/text-spacing), and [unobscured focus](https://www.w3.org/WAI/WCAG22/Understanding/focus-not-obscured-minimum.html). Those are inputs to the TSUGI checks, not a new set of visual tokens.

## Coverage and calibration

The first replays cover shared rails, settings, search, nav pills, menus, accent handling, hover/focus/reduced motion, Library repository rows, the player drawer, and Watch's overflowing search in two palettes. Include desktop and compact, with separate forced-color and touch cases. A deliberate 1px shift is measured against the actual Watch setting footer. An injected clipping canary checks a narrow text box; it does not prove that native Windows select popups have the same behavior.

Only changes that can be demonstrated in a rendered before/after count as fixes. CSS/Playwright checks do not replace the final packaged WebView2, real Windows scaling, system tray and native titlebar check.

## Confirmed findings

- **AIOStreams settings / Donate**: the button started at x=374.5 while peer actions started at x=310 at 2048px. At 700px it started at x=302.5 and peers at x=16. After correction it matches x=310 and x=16 respectively. The payment action is unchanged; the audit never clicked it.
- **Watch settings / title and Donate**: the unboxed header still inherited an extra inset and the secondary action floated in the middle. At 2048 and 440 the search, heading, title, action and content now share x=334 and x=88 respectively. No change to other Watch banners.
- **AIOStreams settings / Versions**: a React fragment wrapped the preload toggle, Quick filters and Badges into one visual row. Rendering those as peer rows restores the same spacing and separators as the autoplay toggle, with no change to function.
- **Other guards**: the initial Playwright selection passed shared workspace craft, mobile dock/rail, motion and focus, search controls, 42-result themed Watch palette, Reader repository geometry, and the player settings drawer. The test looked beyond the examples rather than imposing a new style.

No installer or release was queued. Real Windows scale and native shell checks remain separate.

## Three complementary reviews

1. **Uizze, Impeccable and UI/UX Pro Max: static composition.** Compare actual shots with TSUGI's approved controls and neighboring views. Pair the Microsoft spacing and Apple button roles with TSUGI's inherited rails, insets, radii, surfaces and type roles, not Microsoft's or Apple's numeric defaults.
2. **Interaction and edge cases.** Re-opened 19 AIO selects in Interface, Browsing and Audio across 2048px and 700px to inspect clipping, containment and Escape/focus return. The checked opens had no clipped labels in the English fixture. Used the shared workspace, media glide, disclosure and search verifiers, which exercise motion, compact layouts, forced colors and palettes. [W3C combobox interaction](https://www.w3.org/WAI/ARIA/apg/patterns/combobox/) anchors keyboard behavior; [Windows materials guidance](https://learn.microsoft.com/en-us/windows/apps/design/signature-experiences/materials) anchors differentiated transient layers and their accessibility fallback.
3. **EGM-style fresh Goldfish review.** An independent reviewer examined the captures without the builder's discussion. Found a half-visible group count after End → Home in compact Watch search, and source names that required a desktop tooltip in the 390px Music drawer. The new group-heading assertion failed on the previous build. The fixes retain the existing keyboard flow and source action lanes rather than hiding useful context. Static Reader, Vault and App Settings anomalies were not assumed merely from atypical composition.

Native Windows scale, non-English provider data, tray and titlebar remain separate checks. No generic redesign, installer, playback change, or BatCave work is included.

## AIOStreams Settings: page-level critique and correction

A settings surface is a utility workspace. The old header visually separated the far-right search from the content it filters, the category index lacked readable group hierarchy, and an unnecessarily wide label-to-control gap made the reader scan across a near-empty field. The versions block further hid visual hierarchy by stacking unlike actions at different rhythms.

The desktop connected settings now use one left-anchored grid: Settings title over the existing index, existing search over the section it filters, and a bounded detail column without a centered island. Group names are sentence-case and readable; their selected category gets the product accent without a grey tile. Descriptions, field roles, filters, routes, keyboard order, and the compact layout remain. This is intentionally a refinement of the approved unboxed page, not another navigation or settings system.

## Whole-page composition review

Use the [Carbon grid guidance](https://www.carbondesignsystem.com/building-blocks/foundations/2x-grid/guidelines) to distinguish a broad media catalogue from a left-anchored utility workspace and [Carbon typography guidance](https://www.carbondesignsystem.com/building-blocks/foundations/typography/style-strategies) to distinguish editorial hero typography from the typography of a control surface. Use [Adobe Spectrum's spacing guidance](https://spectrum.adobe.com/foundations/layout-and-structure/spacing/overview) to judge grouping between regions separately from spacing inside controls, and [NN/g's hierarchy check](https://www.nngroup.com/articles/visual-hierarchy-ux-definition/) to inspect which regions dominate when the page is seen at a glance. These are review lenses; TSUGI remains the source of its actual type, geometry and surface values.

Applied across the page families:
- Cinematic browsing (Watch, Asian Drama, AMV, Music Discover, Reader Library, Stories): artwork and the next meaningful action should lead. Do not box everything, center a catalogue in a narrow strip, or reduce expressive hero typography just to make all pages look the same.
- Utility pages (Settings, Sources, Vault management, downloads): relate labels and controls through a shared grid. Over a long run of choices, a row of unrelated bright actions falsely suggests all are equally important.
- Libraries, queues and chapter lists: let names and meaningful state occupy the layout first. A quiet persistent shortcut should not compete with the same primary action in the body.
- Overlays and player controls: interaction surfaces should look like they belong to the parent screen, keep soft but visible focus and scrolling boundaries, and not use the same material for controls and background art.

At 2048px the connected settings title/index share x=302; search/detail share x=566. The detail measure is 864px, and the Versions controls share a trailing edge at x=1430. Confirmed via Playwright at the real route with a fixture session. Compact navigation stays single-column; it does not inherit the desktop measure. The 19 rendered menu checks still passed after this change.

Vault at desktop showed two equally bright “Add links” actions on first view. Retained the purposeful persistent rail shortcut while making it use TSUGI's quiet glass button role, leaving the hero as the visually dominant “Add links” action and the queue's contextual action unchanged.

Reader Downloads keeps the illustrative banner but reduces its desktop height from about 249px to 158px at 1440×1000, moving both repeatable queue rows about 100px earlier. At 440×1000 the banner measured 144px. The existing text, artwork choices, queue, controls and operation order are unchanged.

The composition replays covered connected and standalone Watch, Music Discover lower shelves and playback states, Anime Music, AMV, Asian Drama, Stories, Reader library/chapter bands/books/light novels/downloads, Vault, the player drawer and app settings. Separate 1440px and 440px connected sessions captured Live TV, Calendar, Favourites, Activity, Downloads and catalogue; none horizontally scrolled in that fixture. Activity's unsupported server state and the empty Calendar and Downloads states were reviewed as such, not as evidence for populated live accounts.

The source/test run uses synthetic sessions and content in the standalone Chromium frontend. Actual native Windows DPI/tray chrome, live data/provider variation, and the complete matrix of populated, error and long-localized states are not certified. No installer was queued.
