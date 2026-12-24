# Music Discover: Cinematic entry

Approved December 11, 2026. Design reference: **TSUGI Music Discover — Cinematic Entry.html**.
The app uses the same sliding Discover/Library pill, album-led hero and bottom fade as the approved
reference. Four entry tiles lead to existing Search, catalogue, Anime Music and Library routes.
The reference's sample albums, placeholder catalogue and playback demo are not shipped.

- **Hero source:** connected Music source's existing catalogue loader (`providerFor` and
  `loadDiscoveryShelves`). It prefers supplied artwork for actual albums; established playlist
  or track covers work too. For a search-only Eclipse addon, the existing YouTube Music metadata
  fallback is available where the host supports it. That fallback never grants stream ownership:
  playback still resolves through the connected provider's existing actions.
- **Artwork:** title, credit and banner all belong to the same catalogue item. The artwork resolver
  negotiates existing same-image size variants and retains the best successfully decoded asset. For a known public Apple Music cover, Discover tries its 1200px rendition before the original; signed URLs and Now Playing are untouched.
  If the item has no decodable artwork, keep its title and actions on a neutral hero. No added
  credential, artwork lookup, hard-coded sample or external telemetry.
- **Preservation:** the original in-flow Now Playing hero and its cover, the full-window playback
  artwork projection, history, refresh, menus, source-owned playback/queue actions, recommendations
  and lower shelves remain. The Library pill opens the real Library and Saved opens Saved tracks.
- **Acceptance:** compare the in-app top with the approved HTML at desktop and compact widths;
  exercise provider-fed art, unavailable covers, navigation, keyboard menus and active-player
  preservation. Windows/WebView physical acceptance and packaging remain separate.
