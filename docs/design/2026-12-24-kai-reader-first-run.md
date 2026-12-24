# Kai: Reader first-run visual repair

Reference: maintainer screenshot (2048×1124) shows the former horizontal media navigation, 1100px-capped rounded art and boxed setup explanation. Normal Manga and Books now use the shared full-height TsugiRail and edge-to-edge LandscapeSpotlight. The first-run surface should belong to that same workspace, without exposing not-yet-installed manga operations.

- Reuse the shared Reader rail, window shortcuts, theme, fonts, artwork preference and full-bleed hero. Only available reading destinations appear before the engine is ready.
- Single primary setup/retry action in the hero; accessible status and error adjacent to the action. Remove the legacy card, preserve the engine-install and extension guidance and the local-books, Light Novels and All media routes.
- Shared setup variant has no separate theme or dependency. Existing prepareReading contract and navigation callbacks unchanged; local alternatives disabled during preparation as previously. No source/provider, data, native installer or release changes.
- Browser regression exercises actual fresh Reader setup route at 2048×1124 and 440×850, with native bridge fixture. Assert artwork edges, shared gutter, window-control clearance, 44px action, no horizontal overflow; click Books/Light Novels and return; keyboard initiation, busy state, failure, retry and successful handoff to Manga. Neighbor Books/Manga hero verifier covers loading/failed artwork and bright theme. Real engine installation is separate Windows acceptance.
