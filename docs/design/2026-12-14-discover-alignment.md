# Music Discover alignment

The installed-build markup asked for the Featured Music block, shortcuts, collections and Browsing row to follow the existing “More from this artist” gutter and to remove the rule underneath Browsing. The shelf did not need to move.

The cinematic hero now cancels its full-bleed margin for content with the shared Music gutter. The header, shortcut grid, collection grid, source status and both recommendation layouts use the workspace edges without a second inset. The hero image remains full bleed and its fade and blur are unchanged. Only the rule under Browsing was removed; the shortcut and track-row rules remain.

In the standalone TSUGI app with fixture metadata, the upper block's left edge moved from 330 px to 302 px at 2048 × 1124; the artist heading stayed at 302 px. Both sides match the workspace to within 1 CSS pixel at 2048, 768 and 480 px. The markup-free build also passed the Discover browser checks for keyboard focus, carousel navigation, and playback/paused states. The annotated 2048 × 1124 production preview uses fixture content and an 80% screenshot scale to match the reported layout. This is a source change, not a released installer.

## Sidebar spacing follow-up

The aligned 32px frame felt tight beside the full desktop sidebar. The wide Discover view uses one additional 8px step (40px from 1600px up), after comparing 32, 40 and 48px in the same populated view. This applies to the whole Discover content frame, not just the feature, so the lower shelves and upper sections still share one edge. The hero remains full bleed. Sidebar, player, other Music tabs and narrower window gutters stay unchanged.
