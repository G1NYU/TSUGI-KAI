# Manga chapter bands

The Manga title's chapter rows should alternate between two full-width tones. The shared row styling counted the inner Open chapter button as a second row and painted it as an even child, leaving different blocks behind the checkbox and Bookmark/Download columns.

The Manga title's chapter row now owns the background from the checkbox through the action column. Exclude only the nested chapter opener from the standalone row paint; retain the shared palette, geometry, hover and keyboard-focus behavior, resume state, and all chapter actions. No changes to the Reader canvas, Light Novels, Books, or the install workflow.

Playwright reproduced the split paint on the previous production app. On the adjusted app, the two full-width bands were verified at 2048 × 1124 and 480 × 780. The test also exercises hover, keyboard focus, expanded chapter versions, and unchanged action states for bookmarked and downloaded entries. These captures use the actual TSUGI interface with a synthetic collection, not screenshots of a physical Windows installation.
