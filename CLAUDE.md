# CLAUDE.md

**Current checkpoint (2026-12-18).** The [post-installer roadmap](docs/tsugi-post-installer-roadmap.md) is the source of truth for controller support, eligible offline saves, Komikku sync, Nuvio-inspired improvements, and performance work. The verified build #209 is frozen; its installer is not a public release. Earlier dated checkpoints below are historical.

**December 17 — Watch priority.** The [approved roadmap](ROADMAP.md) makes Movies Home API-driven by default, with optional Stremio catalogue rows. AIO Home keeps addon browsing. Preserve Stremio playback in both hubs. Implementation and [Windows comparison](docs/watch-live-acceptance.md) are pending. Keep Restore, caption controls and black edges in scope. Defer the AIO Live TV row issue.

**Current TSUGI checkpoint (2026-12-14).** Beta 1 is published; stable remains v0.1.22. Follow the [Beta 2 scope and acceptance](docs/tsugi-0.9-beta-2.md) before packaging. The tray must keep normal window controls intact, and Discord OAuth2 must stay separate from local Rich Presence and release announcements. Never embed a Discord client secret, token, or webhook URL in the application, repository, or test evidence.

**Beta 1 Discord artwork checkpoint (2026-12-14).** Keep the [small TSUGI mark](docs/discord-rich-presence.md#the-small-tsugi-mark) distinct from large cover artwork, window icons and release webhooks. The maintainer authorized a combined test installer, not a public release; distinguish native IPC tests from actual Discord rendering.

**Historical TSUGI checkpoint (2026-12-13).** The Windows v0.1.27 combined test installer [passed exact-source QA and installer validation](https://github.com/G1NYU/TSUGI/actions/runs/49143114619). It is not a public release. The [installed-build feedback and acceptance checklist](docs/design/2026-12-13-installed-feedback.md) applies to the next source pass. Do not queue another setup until the maintainer reviews the fixes.

**Historical TSUGI checkpoint (2026-12-06).** Stable [v0.1.13](https://github.com/G1NYU/TSUGI/releases/tag/v0.1.13) was published at `ce9f2b4` with verified Windows setup and checksum. Music seam fix `f150c46` passed [Windows evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47618394043) and [integrated browser evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47618393954); it is not included in v0.1.13. Discord release-announcement infrastructure `2e54537` passed ten isolated and CI tests ([run 47621454858](https://github.com/G1NYU/TSUGI/actions/runs/47621454858)); actual channel delivery and personal app webhooks are not yet enabled. Development branch at that time: `research/app-wide-polish`. See [PROGRESS.md](PROGRESS.md), [ROADMAP.md](ROADMAP.md) and [Discord webhook documentation](docs/discord-webhooks.md). This entry is historical, not the current release status.

Keep the official channel webhook in the GitHub Actions secret `TSUGI_DISCORD_RELEASE_WEBHOOK` only; rotate any URL shared outside its intended secret store. Never put webhook URLs or tokens into source, Markdown, screenshots, support summaries, backups or installed defaults. Personal media sharing is a separate, opt-in per-profile integration; the official endpoint must never enter the application. Do not bypass the release, native, browser or visual-acceptance gates; do not change a published tag or assets.

## Mandatory TSUGI desktop visual acceptance

**Mandatory visual standard (2026-11-28):** [TSUGI's non-negotiable visual standard](docs/tsugi-visual-standard.md) governs every user-facing surface and equivalent control, including Harbor-style Watch presentation and cohesive cross-section settings, fonts, colors, sidebars and UI. Read it before implementation, review or packaging. Latest explicit maintainer direction supersedes conflicting historical design notes; passing CI is not visual acceptance.

**Mandatory professional design gate.** Follow the [professional design requirements](docs/tsugi-visual-standard.md#professional-design-is-a-release-gate-not-optional-polish) on every UI change, including approved references and one-line edits. Preserve the intended design, but proactively correct obvious spacing, alignment, hierarchy, redundant framing, legibility, interaction and accessibility defects. Verify the actual rendered result at the reported and compact widths before sign-off or packaging.

See also [AGENTS.md](AGENTS.md). The upstream architecture guidance below remains applicable where relevant.

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

AIOStreams is a Stremio "super-addon" that aggregates results from many upstream Stremio addons + debrid/usenet services, then deduplicates, filters, sorts, formats and (optionally) proxies the streams before returning them to Stremio. It is a single-process Node service that also serves a React SPA configuration UI.

Requires Node `>=24` and pnpm `>=11` (enforced in root `package.json` engines).

## Commands

All commands run from the repo root. The repo is a pnpm workspace with packages under `packages/*`.

- `pnpm install` — install everything (pnpm workspaces).
- `pnpm build` — build `core` → `server` → `frontend` → `web` in that order (the order matters; later packages depend on `@aiostreams/core`).
- `pnpm dev` — run `core`, `server`, `frontend` and `web` in parallel watch mode.
- `pnpm start:dev` — `tsx watch` of `packages/server/src/server.ts` with `NODE_ENV=development` (use this when you only need the backend to reload).
- `pnpm start` — run the built server (`node packages/server/dist/server`). Requires `pnpm build` first.
- `pnpm start:frontend:dev` — only the rsbuild dev server for the SPA.
- `pnpm test` — run vitest in every workspace (`vitest run --passWithNoTests`).
- Per-package: `pnpm -F core test`, `pnpm -F frontend typecheck`, `pnpm -F frontend lint`, etc.
- Single test file: `pnpm -F <pkg> exec vitest run path/to/file.test.ts` (or add `-t "<name>"` for a single test).
- `pnpm format` — Prettier across all `*.ts`/`*.tsx`.
- `pnpm gen:env-docs` — regenerate env-var documentation from the config schema (run after changing `packages/core/src/config/schema`).
- `pnpm metadata` — regenerate addon metadata (`scripts/generateMetadata.cjs`).
- Docs site: `pnpm docs:dev` / `pnpm docs:build`.

The frontend uses rsbuild (not Vite/webpack directly) — `pnpm -F frontend dev` / `build` / `preview`.

## Architecture

### Workspace layout

- `packages/core` — the engine. Everything addon-related, all I/O, DB, cache, config, presets, builtins, stream pipeline. Other packages depend on it as `@aiostreams/core`.
- `packages/server` — thin Express 5 app that wires `core` to HTTP. Owns routing, middleware, rate limiting, static asset serving, and the server lifecycle.
- `packages/frontend` — React 19 SPA (rsbuild + TanStack Router + TanStack Query + Tailwind + Radix). Built output is served by the server from `packages/frontend/dist` at runtime.
- `packages/ui` — `@aiostreams/ui`, the shared component kit (Tailwind preset, `theme.css`, components, hooks, format helpers). Source-only: no build step, consumed as `@aiostreams/ui/<component>` by `frontend` and `web`, whose Tailwind `content` must include `../ui/src`.
- `packages/web` — the web app served at every Jellyfin mount's `/web` (rsbuild, own `dist`). The server sends its `index.html` from each mount and serves its hashed assets at `/jellyfin-web/static`. Built for AIOStreams-like Jellyfin servers (direct play only, optional `aiostreams` extension fields), not as a general Jellyfin client. `build:standalone` (`--env-mode standalone`, the `__STANDALONE__` constant) builds a copy that no server hosts and that picks its own server, into `dist-standalone`; the desktop app serves that one, and `packages/smart-tv` packages it. Pages live in `src/app/<page>/page.tsx` with their own parts in `_components/`, feature UI in `src/features/<name>/`, shared UI in `src/components/` and logic in `src/lib/`; imports across folders use the `@/` alias (bundler resolution, no `.js` extensions).
- `packages/desktop` — the desktop app (Windows, Linux and macOS): a Cargo workspace, outside the pnpm build, that serves `web`'s standalone build in a transparent web view (WebView2 via tao/wry on Windows, WebKitGTK 6 via GTK 4 on Linux, WKWebView via tao/wry on macOS) over libmpv and exposes a checked JSON bridge to mpv as `window.aiostreamsApp`. See its README.
- `packages/android` — the Android app: a Gradle project, outside the pnpm build, that serves `web`'s standalone build from its APK in a WebView over libmpv and speaks the desktop app's bridge as `window.aiostreamsApp`. See its README.
- `packages/smart-tv` — packages `web`'s standalone build (relative asset paths) as an LG webOS `.ipk` and a Samsung Tizen `.wgt`; manifests and icons only, outside the root `pnpm build`. The web app detects the TVs at runtime (`src/lib/hosts/webos/`, `tizen/`). See its README.
- `packages/docs` — the docs site (separate build).

### Request flow

1. `packages/server/src/server.ts` boots: initialises DB → templates → Redis (if configured) → AnimeDatabase / SeaDex / Prowlarr preconfigured indexers → registers scheduled `TaskManager` jobs (user pruning, cache eviction) → starts analytics → `app.listen`.
2. `packages/server/src/app.ts` mounts routers:
   - `/api/v{API_VERSION}/*` — JSON API consumed by the SPA (`user`, `health`, `status`, `format`, `catalogs`, `posters`, `oauth/exchange/gdrive`, `debrid`, `search`, `anime`, `proxy`, `templates`, `sync`, `auth`, `dashboard`). 404 handler is scoped to the API router.
   - `/stremio/...` — Stremio protocol endpoints. Public manifest/stream/configure routes are mounted directly; authenticated routes live under `/stremio/:uuid/:encryptedPassword` and go through `userDataMiddleware`, which resolves the `UserData` for the rest of the pipeline.
   - `/chilllink/:uuid/:encryptedPassword/*`, `/seanime/*`, `/builtins/*` (the last gated by `internalMiddleware`).
   - Legacy `/:config/stream/...` returns a single "reconfigure" stream pointing at the new configure URL. Legacy `/configure` redirects to `/stremio/configure`.
   - Static: `/assets/*` is content-hashed and served with `immutable` cache headers and bypasses the static rate limiter; `/logo.png`, favicons, manifest icons go through `staticRateLimiter`; SPA fallback serves `index.html`.
3. Stream requests construct an `AIOStreams` instance (`packages/core/src/main/index.ts`) from the resolved `UserData`. The constructor wires a pipeline of singletons: `Proxifier`, `StreamLimiter`, `StreamFilterer`, `StreamPrecomputer`, `StreamFetcher`, `StreamDeduplicator`, `StreamSorter`. The `setup.ts` helpers (`applyPresets`, `assignPublicIps`, `fetchManifests`, `buildResources`) turn the user's preset selections into concrete `Addon` instances and resolved manifests; `resources.ts` / `catalog.ts` implement the actual `getStreams` / `getCatalog` / `getMeta` / `getSubtitles` / `getAddonCatalog` calls.

### Presets vs builtins

- **Presets** (`packages/core/src/presets/*.ts`, ~80 files, registered in `presetManager.ts`) describe how to configure and call an external Stremio addon (Torrentio, Comet, MediaFusion, Easynews, etc.). Each preset extends a common `Preset` base in `preset.ts` and exposes configuration metadata consumed by the SPA. When adding a new community addon, add a preset file and register it in `presetManager.ts`.
- **Builtins** (`packages/core/src/builtins/*`) are addon implementations hosted in-process (gdrive, knaben, prowlarr, torznab/newznab, eztv, torrent-galaxy, seadex, easynews-search, library, …). They are exposed under `/builtins/<name>` via routes in `packages/server/src/routes/builtins`, and the `internalMiddleware` enforces that they are only called by the engine itself.

### Configuration

- `packages/core/src/config` owns all runtime configuration. `bootstrap.ts` reads env vars via `envalid`; `schema/` defines the user-data shape with zod; `describe.ts` produces metadata for the SPA and for `pnpm gen:env-docs`. After changing any env var or user-data schema, run `pnpm gen:env-docs` and rebuild.
- Per-user configuration is persisted via `packages/core/src/db` (repositories + migrations). The DB layer abstracts SQLite (`better-sqlite3`) and Postgres (`pg`) behind a shared driver — pick by setting the `DATABASE_URI` env var.
- Caching has three backends behind one `Cache` API: in-memory, SQL (rows in the configured DB), and Redis (if `REDIS_URI` is set). The cache clearing tasks in `server.ts` reflect this.

### Frontend

- Routing: TanStack Router with file-based routes in `packages/frontend/src/routes`. The `router.tsx` wires it up.
- Data: TanStack Query against `/api/v{N}/...`. The SPA never talks to `/stremio/*` directly.
- UI: components come from `@aiostreams/ui` (Tailwind 3 + Radix primitives + `class-variance-authority` for variants); `framer-motion`/`motion` for animation.

### Release flow

- `release-please-config.json` drives release-please (conventional commits → version bumps → changelog). `pnpm release` (commit-and-tag-version) is the local equivalent. The CI workflow `.github/workflows/deploy-docker.yml` builds and publishes the Docker image.

## Conventions

- ES modules everywhere (`"type": "module"`). Relative imports inside a package must include the `.js` extension (TypeScript NodeNext resolution) — e.g. `from '../db/index.js'` even though the source is `.ts`.
- Cross-package imports use the workspace name: `from '@aiostreams/core'`.
- Logger: `createLogger('<scope>')` from `@aiostreams/core` (Pino under the hood); do not `console.log`.
- Errors that prevent startup should be thrown as `ConfigStartupError` — `server.ts` prints those without a stack trace.
