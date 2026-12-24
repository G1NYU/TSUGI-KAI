# R3a — Genuine provider and integration identity

Requested by maintainer on 2026-12-02. Scope: application-wide, preserving TSUGI's existing visual identity and approved layouts. No source/asset changes or selector redesign are included in this documentation checkpoint.

## Source audit at 5e934928

- `packages/web/src/components/brand-icons.tsx` contains existing attributed TMDB, MAL, IMDb, Trakt and other rating/source marks. Reuse verified marks instead of duplicating paths.
- `packages/web/src/components/shell/watch-setup-gate.tsx`: TMDB setup currently uses generic FiDatabase; Stremio/Nuvio/AIOStreams import choices are text-only native select options. Preserve native keyboard operation and provider state; consider displaying the selected provider mark beside the select rather than injecting markup into option elements.
- `packages/web/src/components/shell/simkl-settings.tsx`, `refract-settings.tsx`, `mdblist-settings.tsx` and `discord-presence-settings.tsx`: text-only service headings. Add verified provider marks within existing heading geometry; do not change auth or account state.
- `packages/web/src/components/shell/watch-title-context.tsx`: existing availability provider images are derived from supplied provider metadata; preserve this behavior and JustWatch/TMDB attribution.
- `packages/web/src/components/brand-logo.tsx` is server-configurable branding, not a provider registry. Do not repurpose it or replace the TSUGI native launcher/wordmark.
- `packages/desktop/THIRD-PARTY.md` records the existing runtime manifest-logo safety policy. Retain the restricted public HTTPS origins, credential separation and neutral addon fallback.

## Asset provenance leads (not blanket permission to redistribute)

- [Official Stremio branding repository](https://github.com/Stremio/stremio-brand).
- [Official Nuvio Desktop app-store manifest](https://github.com/NuvioMedia/NuvioDesktop/blob/Dev/store.json), which identifies a tagged NuvioMobile app icon. Check rights and pin the selected revision.
- [Upstream AIOStreams preset](https://github.com/Viren070/AIOStreams/blob/main/packages/core/src/presets/aiostreams.ts) identifies its own logo; the TSUGI tree already has `packages/frontend/public/assets/logo.png`. Verify exact upstream match, reuse rights and standalone bundling before using it.
- [Discord brand guidelines](https://discord.com/branding) describe approved variants and restrictions.
- [TMDB attribution requirements](https://developer.themoviedb.org/docs/faq); use the existing attributed component and keep required notice.
- SIMKL, Refract, MDBList and remaining Music/Reader/Vault providers: source/rights inspection outstanding. Do not fabricate marks or assume that public visibility grants redistribution rights.

## Acceptance

1. Inventory actual supported providers and all user-facing identity surfaces, including onboarding, settings, provider-specific context menu entries, Music, Reader and Vault; check for existing valid marks before adding assets.
2. Use a single shared provider identity component/registry where appropriate with stable IDs, accessible adjacent names, correctly scaled unmodified marks and no broken-image layout shift. Distinguish provider identity from ordinary action glyphs and TSUGI's logo. Use a text-only fallback if no verified usable mark exists. Preserve custom addon-logo handling.
3. Record source URLs, pinned revision, license/trademark constraints and required attribution in third-party documentation. Bundle approved static assets locally; no dependencies, arbitrary URL fetching or asset-only credential disclosure.
4. Verify desktop and narrow states, light/dark palettes, keyboard/focus, disconnected/connected/error states, missing-logo fallback, no extra clipping or reflow, standalone build asset resolution and native Windows packaging. Capture matched rendered previews. Keep R4's Stremio formatter contract and explicit design approval gate.
5. Current status: audit initiated, implementation and integrated validation pending. No claim that all providers have official marks available or that any new logo has shipped. Continue R2b, R3 shared context menus and R3a before R5. Keep in-flight installer and public release independent.

Unslop: Damir Sokolovsky (@heydamir), CC BY 4.0; use the existing TSUGI visual system and keep brand marks distinct from interface glyphs.

## Implemented source slice

Reuse the sanitized manifest logo in both pre-playback and in-player stream group headings. Do not change provider strings, whitespace, order, filters or native review indices. Missing/failed artwork retains the neutral addon glyph. Existing `react-icons` Simple Icons YouTube Music and SoundCloud marks and Font Awesome Discord mark are used for identification in Music, Vault and presence settings; these are brand representations, not endorsements. TMDB and MAL already reuse attributed marks. Other provider marks and complete UI verification remain outstanding.

## Source-backed provider marks (R3a continuation)

[Simple Icons pinned source](https://github.com/simple-icons/simple-icons/tree/b272c440b09ea0d2518bc5f3f27bfd028382dcde) provides CC0 path geometry; its metadata identifies owner sources for Stremio, SIMKL, MDBList, AniList and Kitsu. Verified paths are rendered locally, with original brand colors and a white backing for SIMKL's black knockout mark. The existing attributed MAL/TMDB components are reused. The shared Watch settings navigation and connection/import headings retain readable adjacent names, decorative aria-hidden marks, and normal native controls. No runtime asset fetch or new dependency. Nuvio, Refract, AIOStreams and TorBox have no new bundled artwork until redistribution provenance is established; retain text/ordinary actions rather than inventing provider logos. Rendering and theme verification remain pending.

Reader account and tracking records now reuse the same verified marks by exact provider name. Native select controls stay native, and unknown/unlicensed provider artwork remains text-only. Browser coverage checks the SIMKL mark is visible without adding to the accessible service name. Remaining R3a gate: rendered theme/contrast and geometry validation across affected states. No claim that every provider has licensed official artwork or that any unknown brand is supported by this registry.

## Provider identity and daily broadcast polish — 2026-12-05

The interrupted work had not reached branch HEAD `2182e4090a09d27efa5b1acfeceb8da520123494`. Reuse existing attributed MAL, TMDB, IMDb, Trakt, TVDB, Letterboxd and Metacritic marks and the existing verified integration registry (SIMKL, MDBList, Refract, Nuvio, Stremio, YouTube Music, SoundCloud, Spotify, AniList, Kitsu). Compact score identity inherits existing badge geometry, uses original aspect ratio, keeps numeric text unchanged, and exposes the provider name to assistive technology. Unknown marks retain readable text. TVmaze's official guidelines permit its marks (https://www.tvmaze.com/faq/18/brand-guidelines), but verified image bytes were inaccessible here; keep TVmaze text rather than fabricate a logo or introduce a remote logo request. No new dependencies, no TSUGI typography/wordmark or transport changes. Impeccable and Unslop review covered the supplied Anime screenshot, archived Watch/Anime/Reader/Music/Vault/settings fixture previews, current design docs, and affected shared score and service components; new rendered and Windows acceptance remains required, not a completed full-device visual audit.

Anime schedule now uses the documented Tenrai weekday-filtered `/schedules` feed (https://api.tenrai.org/changelog; cross-checked against OpenianDevelopment/jikan-api.js schedules endpoint and tests), with explicit Japan broadcast day, day rollover, paginated bounded retrieval, confirmed-airing/time/day validation, deduplication and time ordering. Overview keeps three compact rows; full schedule shows the complete selected day and allows changing day. Scheduled status is not a guarantee of stream availability. Seasonal discovery and hero feeds are unchanged. Add deterministic Japan-midnight, duplicate, wrong-day, completed-title and paginated browser coverage. The prior 2182e409 Windows evaluation passed; browser run 47485595965 reached Reader line 2105, whose old assertion assumed returning from Music remounts Library. Assert retained view then explicitly navigate to Library for the existing native-audio continuity test. Suwayomi and native request handling are unchanged. Public v0.1.8 unchanged. Fresh CI and rendered review required.


## Stream hierarchy and TVmaze mark — 2026-12-05

Use the existing bundled Inter Display ExtraBold face for the programme title only; secondary stream heading 18–22px, semibold. Shared pre-playback and in-player selector; no layout or formatter changes. Bundle the maintainer-supplied TVmaze image unchanged (Git blob e70e89761545f4b57d23957a154d24f4699d8df4), using the existing provider artwork component and accessible name. Fix the weekday locale lint diagnostic; fresh CI and visual acceptance pending. Public v0.1.8 unchanged; Suwayomi untouched.
