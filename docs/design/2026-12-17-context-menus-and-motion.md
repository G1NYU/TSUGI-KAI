# Context-menu parity and motion ideas

Use one action-menu surface for app-owned context menus, not a reskin on one hub. The root supplies the menu material for every Radix context menu: Watch title cards, AIO/Jellyfin items (Home, Continue Watching, Live TV channels/guide, episodes and collections), Music track and queue actions, Reader cards and stories, Vault completed media, plus the older server and search-history entries. The standalone Light Novel passage menu uses the same material without replacing its keyboard and text-selection behavior. The associated server overflow button uses the same surface. Do not restyle OS menus or add actions where none existed.

Menus retain useful hierarchy, a high-contrast focus state, no extra outline frame, and the same actions. When the usual width cannot fit either side of the cursor, respect the positioning engine's available space and wrap rather than clip. An optional short directional entrance follows the actual side. Reduced motion and repeatable Watch history actions stay immediate; dialog focus handoff skips the exit. Use compact and wide Playwright captures, then keep Windows verification as its own gate.

## Implemented transition pass

- **Movies Home → Customize:** reorder with the grab handle, a raised source, and an insertion line that parts the nearby contents. Dragging only previews; dropping updates the saved layout. Escape cancels. Move up/down remains the compact and keyboard alternative.
- **Music → Up Next:** an upcoming item can be removed with an inline Undo. Removing via pointer lets the following rows settle into the gap, without making playback or persistence wait. Undo targets the exact occurrence without disturbing the current track or subsequent queue changes. Keyboard and reduced motion skip the visual collapse.
- **Vault:** completion appears only when the transfer reports completion. A genuine transition draws a short checkmark; restored and reopened completed rows show a static mark, as does reduced-motion mode.

## Other ideas remain candidates

- **Toast stack:** Music already shows a compressed stack. Keep that existing behavior and verify that expansion keeps errors, Undo, and live-region announcements available before changing it.
- **Number odometer:** reserve for meaningful low-frequency changes such as a completion count. Fixed tabular width, changed digits only, no rolling elapsed time, progress updates, or screen-reader repeated announcements.
- **Carousel depth:** preview in a static discovery carousel first. Use scale and opacity as the cheap cue; benchmark before experimenting with blur and keep it off the Movies Home hot path until demonstrated smooth.
- **Text decode:** a one-time display flourish, never headings on every route, inputs, labels, or the only accessible text.
- **Avatar fan-out and swipe actions:** use only when there is a real group of people or a touch-first row action to reveal. Provide equivalent focus and button access and keep native scrolling intact.
