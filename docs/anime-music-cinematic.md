# Anime Music: Cinematic Discovery

Approved on December 11, 2026. Design reference: **TSUGI Anime Music — Cinematic Discovery.html**.
The app preserves the native titlebar, Music rail, active palette, connected music sources and
existing bookmarks. The page composition follows the approved reference; the prototype's local
demo data and clips are not distributed.

| View | Implementation |
| --- | --- |
| Music landing | Full-width selected-series banner, three carousel dots, Browse themes and Watch opening. The four Discover tiles are followed by series art, then the search and catalogue. |
| Music catalogue | Real AnimeThemes/Tenrai credits, song/artist/series search, OP/ED and Saved filters, paged browsing, separate Japanese iTunes chart, and an inline listening desk. Exact editions are not inferred from colliding numeric IDs. |
| Videos | Dedicated player and running order, with independent search and filters; no second decorative hero. Three-dot picker for Auto, AnimeThemes, Openings.moe, verified publisher upload, and regular YouTube. Seek, ±5s, volume/mute, theater/fullscreen. |
| Menus and fallback | Three-dot dropdowns and right-click context menus reuse the app's keyboard and dismissal behavior. Auto can try other exact clip providers; a manual source never silently changes to another. Open the verified publisher link, search regular YouTube with the exact title and series, or search a connected Music source for the full recording. Search does not start playback or reassign a playing source. |
| Artwork | The three featured entries use their exact AniList banners. If a banner fails, the existing native TMDB connection is eligible only for a unique exact title and release-year match; otherwise use the exact AniList cover. Artwork is never a playback prerequisite. |

Theme bookmarks keep their existing storage and backups. New video saves are device-local and independent of theme and music-library bookmarks. No public release, Windows package or source-key setup is part of this change.

## Acceptance

- Compare top-level landing, Music catalogue, and populated/missing Videos against the HTML under the real shared Music shell. Check 390/768/1024/1440/2048 px. Verify the fixed native-strip clearance and enough space for transport controls.
- Search for One Piece by track and artist; find Attack on Titan through its series/track aliases. Force Openings.moe for One Piece to confirm the visible miss and publisher link; no audio or automatic alternate selection.
- Exercise audio and video playback with the provider fixtures, keyboard menu navigation, edition mismatches, saved-state reload, source cancellation and missing artwork. Full native Windows acceptance is separate. Verify Theater does not change window bounds, native Fullscreen hides the chrome but retains transport, and Escape restores bounds and focus.
