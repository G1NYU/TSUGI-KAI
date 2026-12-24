# TSUGI v0.1.22 candidate: acceptance feedback

This update applies the six annotated Music, App settings and Watch screenshots received after the initial combined Windows test installer. It keeps that candidate's earlier roadmap, playback and reader changes in the build. The original screenshots are not included in the repository.

| Surface | Acceptance criteria |
| --- | --- |
| Music sidebar | Three saved albums by default; show all, return to three or collapse the album list completely without hiding Saved tracks or personal playlists. Keyboard navigation and compact rail remain usable. |
| Music Search | Space between the heading, My Library and the search form. Search input and submit stay aligned at desktop and compact widths. A Saved label does not shift artwork in the results shelf. |
| App settings → Connections | Source Health starts closed each time App settings opens. The full report and workspace shortcuts remain available with a keyboard-accessible disclosure. Opening or closing it does not probe sources. |
| Watch → Favorites / My queue / Watch history | One heading per page using the active accent, a shared larger poster grid and labeled X buttons over the posters. Watch history opens with local progress automatically, retains removal confirmation and existing episode / tracking actions, and only uses already cached images (no new provider lookup by history). |

Browser coverage: `music-release-feedback-browser.mjs`, `watch-collections-browser.mjs`, `source-health-browser.mjs`, plus the existing Watch addons and support-summary flows in `reader-browser-smoke.mjs`. Fixtures exercise UI and navigation; they do not substitute for installed Windows acceptance of this revised candidate. Packaging alone does not publish to GitHub or Discord.

## Whole-app spacing and accent pass

Visual direction: TSUGI is a desktop media library and player. Keep it cinematic, calm, and precise. The approved rails, artwork, palette and Inter/brush type roles remain; real covers and playback get the visual emphasis. The user's accent marks navigation, a primary decision or the destination of an action, not decoration on every control.

| Review area | Rendered scenarios | Correction |
| --- | --- | --- |
| App settings | Search, Preferences, Connections, Data and storage, Updates and support | The illustrated pane yields to the form at medium widths; the section index uses even columns, section headings follow the selected accent, and the Discord activity choices read as an even two-column checklist. |
| Watch | Home, Discover, Anime Hub, Asian Drama, calendar, Continue watching, Favorites, queue, history, Watch settings, AMV archive and action menu | The wide settings groups remain visible. In tight windows a native grouped section picker replaces the overflowing tab strip. All existing sections and Back remain reachable. |
| Music | Discover, Listen, Library, Anime Music, INK, Search, Player settings and Music sources | The source address fills the drawer width instead of sharing an undersized row with Connect. The accent marks the connect section. |
| Read | Manga library, Browse, settings overview and settings pages, Books library, Light Novel catalogue and extension directory | The outer settings navigation switches to a native picker on compact windows; the inner reader tabs use a simple two-column layout when narrow. The accent marks the active settings subsection, not the reading column. |
| Vault | Link capture, transfer dashboard, queued and failed examples, transfer settings | The intake destination glyph follows the selected accent. Queued and failed states still use their own labels and unchanged controls. |

Test at 390, 768, 1024 and 1440 CSS pixels with controlled fixture data. `workspace-polish-browser.mjs` checks the changed controls, including keyboard access, section parity, and a non-default accent. The broader fixtures exercise menus, live Reader settings, catalogue and queue behavior. Browser passes cannot certify every extension, track, or native WebView2/DPI state. Verify the revised installed candidate before calling it ready to publish.

## Watch History: long titles and missing covers

- A long title could set a history card's implicit column width even when the outer grid kept its allocated width. In the 48-entry reproduction, a 194.5 CSS-pixel slot contained a 643-pixel poster. Each history card now sizes its poster and overlays to its assigned track, with no change to Queue or Favorites.
- Watch History still reads artwork locally. It skips damaged cached images, can use previously cached art for the exact series, and uses a quiet film icon when no local cover exists. Opening the page does not look up the user's viewing history with a provider.
- The standalone Chromium regression covers 2048, 1600, 1440, 1024, 768 and 390 CSS pixels, multiple rows, long and unbroken names, artwork below the fold, keyboard action menus, exact saved position and local completion, cancellation, exact removal, and refresh. Review the rendered top, scrolled rows, and open menu; the sample library is not a native Windows or live provider test.

## Desktop interaction craft

See the [app-wide motion, focus and layout pass](tsugi-desktop-interaction-craft.md) for the separate workspace bleed-through correction, the interaction changes, their test coverage and remaining Windows acceptance.
