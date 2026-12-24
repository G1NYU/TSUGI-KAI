# December 14 screenshots: Appearance, Manga, Light Novels

This source follow-up extends the combined December 13 candidate and the two Music Discover alignment changes. It is not in the delivered Windows test installer and does not change the release or installer gate.

| Reported detail | Correction and acceptance |
| --- | --- |
| Replace Dune with Custard cream | Warm cream canvas and surfaces with dark, readable text and focus; the saved `dune` ID still selects the same slot. Verified selection, palette labels, compact fit and reload. |
| Replace Apricot with White | True white swatch and solid accent, with dark text on that white surface and readable labels on cream. The saved `apricot` ID is unchanged. |
| Manga hero eyebrow and action hierarchy | Removed “Manga / In your library”. Reading is first in keyboard and visual order, Tracking is the secondary action, and artwork/library actions remain available in the quieter utility row. Existing title art, cover editing, refresh and collection behavior remain intact. |
| Manga chapter area and synopsis | Circular count follows the current filter, search uses the shared outlined Reader field, window-size checks enforce a separate synopsis gutter. “About this story” has 15 px, higher-contrast body text and a clearer title and facts footer. |
| Light Novel current chapter highlight ends before the controls | The list item owns the background and leading line; the chapter button no longer paints an inner rectangle. Checked that checkbox and action controls fit inside the highlight and non-current rows keep their alternating bands. |

Validation: Windows-shell bridge fixture in the production Chromium renderer, read-only media data. Manga edition at 2048, 1440, 1024, 768 and 390 CSS px; appearance at 2048, 1440 and 390 CSS px; Light Novel current row at 2048 and 390 CSS px. Checked actual chapter open/return/keyboard focus, filter counts, download and provider-bound resume, as well as appearance reload and contrast. Native Windows installer behavior and live source artwork are not part of this verification. Attached captures use illustrative fixture titles and actual rendered components.

## Final Manga markup

- **“add accent” on the chapter count:** keep the circular shape and use the selected app accent for the tinted fill, rim and legible numeral.
- **“add accent” on “About this story”:** tint the heading only, preserving the unboxed panel and readable synopsis.
- **“refine tick boxes”:** consistent 20 px squares on the existing column, larger clickable labels, a crisp accent check and a mixed state for partial selection. Native focus and high-contrast behavior remain available. No change to other Reader surfaces or the chapter stripe.
