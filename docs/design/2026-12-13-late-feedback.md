# December 13 follow-up after the installer cutoff

The [already-queued Windows installer](https://github.com/G1NYU/TSUGI/actions/runs/49155790505) is unchanged. This checklist covers the screenshot and the approved Discord commit sent after that candidate was queued.

| Report | Implementation and acceptance check |
| --- | --- |
| The large first **Popular movies** card on Movies & TV Home shows its artwork after the surrounding cards. The example is *Recep Ivedik 8 - Part 1: On Tab*. | Start the lead image from exact catalogue artwork as soon as its card is mounted; apply the same lead policy to the equivalent **Popular series** card. Other cards keep lazy loading. At desktop and compact sizes, check that the lead starts before delayed optional artwork, and that card dimensions, correct title mapping, and navigation do not change. Actual provider/network timing is not guaranteed. |
| Remove the **Media sections** caption above the four sidebar icons. | Remove the visible duplicate in the shared rail. Keep all four buttons, their accessible names and tooltips, the navigation landmark's accessible name, and the selection glide. Verify the dock and footer at desktop and compact widths, including keyboard switching and reduced motion. |
| Use the approved illustration instead of the red book for active Light Novel reading in Discord. | Integrate [the approved presence change](https://github.com/G1NYU/TSUGI/commit/3e4a9b44462030615920f2d04110d8f547c4ab52) and [the approved artwork](https://github.com/G1NYU/TSUGI/commit/d2923cbfb62679e91fd8073fac636f898a0940ab). The selected image is fixed, only for active Light Novel sessions allowed by Books visibility. Keep private mode, generic reading text, EPUB/PDF and Manga artwork, and the other media modes unchanged. Verify the renderer/native boundary independently of appearance in the live Discord client. |

## Verification

- Production Playwright replay at 2048 × 1124 and 900 × 700 used the same synthetic catalogue before and after. The old leads made no image request while their geometry callback was held for 600 ms after the sibling art painted. The new leads painted without releasing that callback; only those two images received high request priority. The landscape crop, card sizing, and row alignment stayed the same.
- Shared layout, rail motion, keyboard navigation and window-control browser checks passed, including the compact rail. Screen readers still get the dock name and each destination.
- The standalone build, TypeScript, ESLint, 1,032 web unit tests and five worker tests passed. The Light Novel UI sent only a generic title and the fixed artwork selector; 11 isolated native tests exercised that selector, opt-out, and old message compatibility. The immutable asset returned the expected 512 × 512 WebP. This did not test a live Discord session or a new Windows installer.
