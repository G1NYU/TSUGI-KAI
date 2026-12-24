# Watch saved titles: gallery and screening room

The approved reference is the offline screening-room prototype (SHA-256 `2ac799515495d19a37b3ba79a0f843b7faf8507abf2150afe21027b041c069ef`). It governs Favorites and Queue, not the shared sidebar, Windows frame, Home, or playback UI.

- Favorites uses an editorial title feature and an aligned, bounded 2:3 collection. Preview selection and filtering do not write to the collection or start playback. The Favorites hero reserves its height at each viewport; long titles and late metadata cannot move the poster grid. Title and synopsis are bounded in the preview; full text is available in title details.
- Queue uses a fixed-height projection beside the flat, ordered watch list. Compact windows stack the list. Only actual queue positions are numbered, and filtering and Undo preserve each title’s position in the full queue. The list and the poster gallery use the same search and type filters. No decorative position marks or duplicate instruction copy.
- Use the existing artwork renderer, public artwork validators, native title flow and action menus. Prefer saved backdrops; request supplementary metadata for the active title only. Use its real title and omit unavailable details. Sample artwork from the prototype is not shipped.
- The Open title arrow slides on fine-pointer hover. Reduced motion keeps the button and focus cue without translation. Menus are off the artwork, have 44 px hit targets and retain keyboard access.
- Undo inserts the acknowledged item at its previous position through the same profile-scoped, bounded native mutation. No persisted format change. A duplicate restore does not move an existing entry.
- Watch History uses one caption action menu with its original exact-entry confirmation and cached-only artwork. No on-poster remove X remains there.

Verify on the real Watch renderer at 2048 × 1124 and 440 × 900. Check selected and filtered states, artwork edges, opening/returning, hover/reduced motion, menu dismissal, remove/undo, and history playback/cached-art invariants. The hosted Windows package must pass clean install and in-place upgrade from the exact published v0.9.1 installer before release.
