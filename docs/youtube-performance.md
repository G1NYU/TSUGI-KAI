# YouTube playback and download transport

YouTube playback and individual M4A exports share TSUGI's bundled yt-dlp and
JavaScript runtime. The public watch identity stays in TSUGI; signed media URLs
and browser cookies are not saved in the queue or exposed to the web interface.
See `PROGRESS.md` for the published revision and actual validation results.
The [YouTube session guide](youtube-playback.md) covers Firefox recovery,
progressive decoding, temporary data handling and the live-access limitation.

## The delays this change addresses

The previous Windows player collected the entire track in memory before opening
the native decoder. Its first-track startup therefore included the complete
audio download. The new player feeds arriving audio into the existing mpv stream
callback after validating its initial media header. Playback, seeks, failure and
cancellation still use the native player and the bounded transport.

The previous YouTube export first ran metadata extraction, then tried Aria2
through the strict range gateway. A CDN without a strong ETag could not use that
route, so the export launched yt-dlp again and collected a second full transfer
in memory before writing the file. Exports now start one yt-dlp M4A transfer and
write its stdout directly into the job's temporary file. The native worker owns
the output handle, byte limit, cancellation, configured bandwidth limit, format
validation and final publication. A refusal fails that transfer rather than
silently trying another session. Failed or cancelled output is not published.

Downloads through ordinary direct-file URLs continue to use the existing Aria2
backend and its native fallback. This change does not weaken their validator,
resume, destination or completed-file checks. A YouTube export remains a single
M4A audio file; it does not add transcoding, playlist exports or new dependencies.

## Why retain the bundled downloader

The development history includes a physical Windows test in which a direct CDN
URL served its first range but rejected a later range with HTTP 403. The user
subsequently verified yt-dlp stdout playback on multiple tracks. Progressive
buffering removes the full-file wait while retaining that proven transport. A
fresh rewrite of the direct-range resolver would repeat the earlier failed path.

An optional Firefox session uses the existing native session handling only after
explicit selection. Vault can follow an existing Music authorization, stay
anonymous, or use a separately authorized [Vault-only session](youtube-playback.md#downloads-without-switching-music-sources), without changing Music playback.
It does not authorize new access or guarantee YouTube accepts a particular
account, track or network. Live verification is separate from controlled
transport tests.

## Reference implementation review

The following projects were inspected at the revisions below. These are source
comparisons, not measured claims that one application is faster on every network.
No implementation code was copied into TSUGI.

| Project | Observed implementation | Relevant lesson |
| --- | --- | --- |
| [Rayburst](https://github.com/AnInsomniacy/rayburst/blob/0ae47d1a664e8dc8fd70edec52b59fc7cae43909/docs/DOWNLOADS.md) | Aria2 Next owns transfers, conflicts and recovery; native submission applies site-specific connection limits. Its media probe uses the engine's media API. | Reuse one extraction and transfer lifecycle; an engine name alone does not ensure a fast path. |
| [Pear Desktop](https://github.com/pear-devs/pear-desktop/blob/dbddad1e7fb1c6e307838d3378debbbbab8c504d/src/index.ts) | An Electron browser session hosts YouTube Music. Its [download plugin](https://github.com/pear-devs/pear-desktop/blob/dbddad1e7fb1c6e307838d3378debbbbab8c504d/src/plugins/downloader/main/index.ts) uses the window's session cookies and a separate Innertube client. | Its playback/session architecture differs from TSUGI's native audio transport; downloader performance is a separate comparison. |
| [limusic](https://github.com/SimoHypers/limusic/blob/d9f7dcf89510a2f6cb105bd8d9b2a5eed34eb2af/src-tauri/src/audioproxy.rs) | Streams bounded upstream ranges through a local proxy, retains discovered length/type, and documents the effect of open-ended request pacing in its own measurements. | Request shape, repeated probes and full-buffer waits can dominate latency. |
| [Meiro](https://github.com/elianiva/meiro/blob/47290c83d6bfb21adc53a078f8cb3fce6991c23c/stream.go) | Starts the player on a resolved source; caches asynchronously and preloads the next track near the current track's end. | Caching should improve playback without blocking the first audio. |
| [ytm-rs](https://github.com/grapedjuice/ytm-rs/blob/ab1df3155f664e9cb24641ad964714725a6f60c1/src/stream.rs) | Uses a smaller initial block, seek-aware parallel buffering and limited next-track prefetch. | Make initial audio available before completing a track; bound memory and cancel obsolete work. |

## Acceptance

Controlled tests must prove that audio becomes readable before transfer EOF,
forward seeks wait for bytes safely, a failed or cancelled transfer wakes readers,
and replacing a track cannot retain an obsolete session. Export checks cover one
transfer, streamed file writes, output bounds, bandwidth arguments, cancellation,
existing-file preservation, M4A validation and cleanup.

Windows validation must still exercise the packaged yt-dlp/Deno tools and real
mpv callback. Physical acceptance compares first audio, replay, next-track and
export behavior on the user's actual connection. Record extraction, first-byte,
first-audio and transfer-completion times separately; do not present a successful
metadata lookup or a synthetic fixture as an end-to-end speed measurement.

## Startup reliability follow-up

Windows YouTube startup allows at most 60 seconds for initial audio, with one restart of the same public target in the same explicitly selected session for a classified transient connection/server failure before decoding. Refusals, rate limits, sign-in/verification, unknown failures, partial decoded streams and session changes are not retried automatically. The web watchdog allows the native initial-byte and decoder-open deadlines to return their safe diagnostic. Replay is admitted only after verified transfer completion; a cancelled or incomplete progressive buffer cannot be reused. These changes retain the native streaming transport and existing export/session policy. This is a source-level reliability correction, not proof that live provider failures or startup latency have been resolved.

## Foreground-prioritized startup preparation (N1)

The Music UI requests a deterministic next track up to 60 seconds before the
decoded duration ends, after two seconds of playback. The native worker keeps
at most one deferred intent and starts the speculative transfer only once the
matching foreground source has verified its complete transfer and the decoder
has reported playback. Pausing, seeking outside the window, shuffle/repeat-one
or a changed next track cancels or replaces the intent before deduplication.
Existing session revocation, target matching, expiry and replay verification
remain mandatory. No extra provider request is made while the foreground audio
is still downloading. The yt-dlp transport, format, cookie and export policy
are unchanged.

Native logs distinguish first observed media bytes, first playable buffer,
decoder initialization, first advancing playback position since native Load and
transfer completion. These are local timing diagnostics, not physical speaker
measurements; a prefetched transfer may already have bytes when Load occurs.
No track IDs, signed URLs or account data are added to these logs. Live Windows
cold-start and next-track measurements are still required before claiming a
speedup. Unit tests cover the verified-foreground predicate and timing/target
selection; the full normal Windows and web gates are required.

## YTubic reference review (2026-11-30)

Maintainer supplied [NUber-dev/YTubic](https://github.com/NUber-dev/YTubic); inspected main at [2d9ed2c](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/README.md), GPL-3.0. TSUGI is AGPL-3.0. No third-party implementation, artwork, credentials, dependencies or binaries copied. Recheck license/notices and provider terms before any incorporation. This is a source review only, not a local live-audio benchmark or permission to change account access.

| Reference and actual implementation | TSUGI comparison and decision |
| --- | --- |
| [Rust stream handler](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src-tauri/src/lib.rs#L3722-L3862), [downloader](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src-tauri/src/lib.rs#L3540-L3703), [deduplicated prefetch](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src-tauri/src/lib.rs#L3904-L3950): waits for the complete file even though other documentation describes progressive streaming; atomic part-to-final rename, format sniffing, range serving, same-key in-flight deduplication. Separate ephemeral/persistent modes. | Keep current 64 KiB validated native mpv progressive spool, exact-length checks, cancellation, bounded memory, replay and foreground-prioritized one-slot prefetch. Compare actual cold start, repeat and next-track timings before changing transport. Do not copy loopback server or introduce persistent audio storage without explicit storage/privacy scope and lawful provider access. |
| [Query cache](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/query-client.ts), [search route](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/routes/search.tsx#L89-L100): five-minute metadata freshness, IndexedDB hydration with an allowlist and 500 KiB per-query budget, 30-second search cache and filtered result enrichment. | TSUGI's provider factory creates new instances; collection and Discover effects currently fetch anew, and search is explicit/cancellable. Candidate: session-memory bounded cache for decoded anonymous YouTube metadata only; separate key by operation/source/ID/filter, TTL and total size/count budget, no raw replies, URLs with access grants, account data, search-history persistence, or unbounded fan-out. Reuse an existing in-flight request only with correct independent cancellation and generation isolation. Explicit refresh bypasses cache; failed/aborted responses do not replace verified entries. |
| [Search groups and top result](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/search.ts#L17-L278), [fixtures](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/search.test.ts), [filtered enrichment](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/routes/search.tsx#L271-L392). | TSUGI already parses source-specific tracks/albums/artists/playlists and recordingType; current native request accepts only unfiltered search. Candidate: typed server-backed filter allowlist, actual top result and distinct songs/videos; quick initial response, optional user-requested enrichment, exact IDs, accessible existing shared selectors. No arbitrary request body, endpoint or user token. |
| [Playlist paging](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/playlist.ts), [continuation fixtures](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/continuations.test.ts), [radio](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/radio.ts), [queue lifecycle](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/store/playback.test.ts#L158-L192). | TSUGI currently bounds one initial browse response and one 30-track radio page; native broker only returns contents/header. Candidate: strictly validated, session/source/seed-bound continuation capability for explicit Load more; accept known continuation shapes only, deduplicate exact IDs, cap pages/bytes/items, stop repeated tokens, revoke on source/seed/queue replacement. Preserve manual queue order/priority, existing opt-in Automix and no automatic source switching. No eager full-library walk. |
| [Lyrics source orchestration](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/lyrics/sources.ts), [identity/duration scorer](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/lyrics/score.ts), [matching tests](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/lyrics/score.test.ts): YTM/LRCLIB/Genius selection with explicit errors, scoring by recording and body, timed over plain when credible. | TSUGI already prefers actual decoded duration, disallows unverified video sync, handles ambiguous matches and manual session offsets. Improve metadata normalization and fallback to explicitly permitted lyric providers with provenance; plain fallback if timing cannot be proven. Cache only as allowed; no scraping restrictions bypass or provider terms violations. Preserve strict TSUGI identity and timing safeguards rather than blindly weakening them. |
| [Dual audio elements](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/audio-engine.ts#L35-L106), [crossfade driver](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/audio-engine.ts#L202-L300): standby decoder and bounded transition. | Native mpv/session ownership differs. Evaluate separately, opt-in and default off; test pause/seek/skip, repeat/shuffle, stale source changes, DSP and media session updates, no foreground starvation or duplicate scrobbles. Existing native dock and full-screen layouts remain unchanged. Separate floating OS window is optional, not part of F14. |
| [Managed downloader updater](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src-tauri/src/ytdlp.rs) and [cache cleanup](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/cache-cleanup.ts): upstream-update lifecycle, protect playing track, skip cleanup on incomplete library. | TSUGI uses pinned packaged yt-dlp/Deno and reviewed tool verification. Investigate verified staged update/rollback only as separate release-engineering work; retain current supply-chain checks and explicit Firefox session consent. No change to signed URL/cookie handling or download authorization. |

### Next YouTube iteration (after F14 candidate verification)

1. Measure the baseline with the existing diagnostics on a physical Windows machine using authorized media; separate first bytes, first advancing audio, warm replay and next-track latency. Count actual metadata calls on first/repeated Discover and collection open. No unmeasured speed claims.
2. Implement bounded decoded-public-metadata session caching and independent cancellation; fixture checks for repeat hits, explicit refresh, stale-response rejection, errors, source change, total size/count bounds, and no new persistent/private state. Compare native request counts and timing in actual browser fixtures.
3. Typed search filters and continuation-safe playlists/radio, then improved lyric coverage. Keep the existing Harbor-inspired UI, shared controls and multi-source queue semantics. Test exact identity, paging termination, manual precedence and existing saved queue regression.
4. Evaluate crossfade, dedicated floating player and opt-in cache/storage only after baseline improvements and separate acceptance. Native transport rewrite is not recommended on this evidence.

F14 is currently building exact de0f540; this documentation-only checkpoint must not cancel, rebuild or publish it. No feature or binary changes in this review.

## YT0 — Click-to-audio latency takes priority

The maintainer reports other desktop clients begin tracks much sooner. This is a performance defect, not merely a catalogue-navigation issue. On source de0f540, cold playback launches the bundled yt-dlp subprocess and its explicit Deno runtime with `--no-cache-dir`, selects `bestaudio[protocol=https]`, opens mpv only after the validated 64 KiB threshold, and initializes a new decoder per track. Compare [YTubic's WebM-first selector and tool-cache defaults](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src-tauri/src/lib.rs#L3562-L3594) with TSUGI, without assuming the difference is the measured cause or copying retries/access behavior.

Run a bounded cold/warm A/B test using the same authorized track, machine, connection and session; report p50/p95 only with enough samples, otherwise report individual timings. Compare (1) native-load-to-first-byte; (2) first validated buffer; (3) decoder readiness; (4) first advancing position; (5) physical first audible sound; (6) replay and next-track. Record current exact tool versions, format/container, foreground/next prefetch status and failures. Existing native log messages already expose safe timing values, not track IDs or URLs. To report only timing lines, open the log folder using the app's Open logs action and filter for `native music: first observed media bytes`, `first audio buffer ready`, `decoder ready`, `first advancing audio position` and `resolver and transfer completed`; never share complete logs or provider data. First audible sound is independent of decoder position. Investigate WebM startup/MP4 tail reads, process/JS startup and warm decoder/cache independently, with regression cases for rapid skip, pause/seek, queue and source isolation, restricted or refused access, no private persistence. Metadata caching YT1 follows the actual startup work; no unmeasured improvement claimed.

### YT0 first benchmark slice

Compare official pinned [onefile and unpackaged Windows assets](https://github.com/yt-dlp/yt-dlp/releases/tag/2026.11.23) before replacing the packaged executable. [Upstream PyInstaller build](https://github.com/yt-dlp/yt-dlp/blob/2026.11.23/bundle/pyinstaller.py) selects separate packaging modes. New `packages/desktop/scripts/benchmark-music-startup.ps1` verifies both artifact digests, exact version, and extractor inventory; records the initial trial and six alternating repeated trials for each offline command. The existing actual native decoder fixture reports initialization and first advancing position from partial WebM/Opus and M4A/AAC. Run the existing Windows check with the explicit `[verify music startup]` marker. Results will be process/decoder measurements, not live YouTube extraction or first audible audio. No format/cache/default/bundle changes made yet.

### YT0 measured executable-overhead reduction

[Windows job 142257853716](https://github.com/G1NYU/TSUGI/actions/runs/46534819742/job/142257853716) at cfb6c6c passed 332 native tests and both offline startup distributions. Initial version trial onefile 2118.3 ms vs unpackaged 468.3 ms; six paired repeated version samples median 1378.8 vs 416.4 ms (962.4 ms, 69.8% reduction). Extractor inventory median 1513.0 vs 482.6 ms (1030.4 ms, 68.1% reduction). Actual pinned mpv fixture WebM/Opus initialization 12 ms / first advancing position 65 ms, M4A/AAC 8 ms / 124 ms from loadfile with 64 KiB supplied, both decoded before transfer completion. Fixture audio output is null; neither result measures live network or audible sound. Adopt the exact official unpackaged Windows x64 archive at the same yt-dlp version, preserving `music-tools/yt-dlp.exe`, Deno pin, format/session/cancellation and progressive native mpv. Prepare fresh stage from verified upstream archive, retain all companion files and licenses, generate complete SHA-256 manifest, check every staged/assembled/installed file and actual offline version/extractor inventory. Refuse merging an incomplete or old bundle. Package/installer/live acceptance still required. No claim of one-second live improvement until measured on physical Windows.

### YT1 decoded metadata cache (2026-12-01)

[YT0 package 46535930708](https://github.com/G1NYU/TSUGI/actions/runs/46535930708) all gates passed; exact installer independently verified. YT1 follows YTubic's query-level cache freshness, not its disk persistence: shared canonical anonymous provider cache stores only decoded nonempty display rows, 30s search / 5min browse/home, LRU 32 entries / 2MiB / 256KiB per entry, independent reader cancellation and refresh-generation protection. Up to eight active flights; no raw data, signed URL, account, audio or radio caching. Explicit Discover/collection/search refresh bypasses and replaces only on successful eligible response. Unit fixtures and integrated browser request counters measure reuse, refresh, scope and cancellation; CI results pending.

### YT2 typed search

Reference [YTubic typed filters/top-result behavior](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/search.ts#L17-L278). Independently implemented fixed native filter parameters, no arbitrary client request body, provider-filtered categories, exact direct sole promoted card, duplicate-free rendering and unchanged queue actions. Existing mixed search stays on original operation; filtered search uses separate cache key and same 30s TTL. Native and integrated browser acceptance pending.


## Eclipse compatibility follow-up (2026-12-01)

Reviewed [Eclipse's public addon guide](https://www.eclipsemusic.app/docs) and its [community YouTube Music setup](https://ytm.eclipsemusic.app/) after maintainer reported a repaired integration. Public docs confirm source-owned search/stream and identity resolution, but do not disclose the repaired native extractor or comparable startup timings. Registry could not be fetched in this environment. Do not copy private account tokens, impersonate the Eclipse client, unblock hidden store entries without a desktop compatibility test, or replace TSUGI's verified native transport on this evidence.

The next source candidate isolates playlist-owned first-page rows before pagination; see HANDOFF.md for pinned source, regression evidence and outstanding acceptance. No runtime change or new release in this documentation checkpoint.


### YT6 — Eclipse HLS compatibility (2026-12-01)

Fetched the actual public [Eclipse registry](https://eclipsemusic.app/addonstore/registry.json): official community YouTube Music v2.0.0 explicitly iOS-only; [Ricky YouTube Music v2.9.8 setup](https://youtube.cyrusna29.workers.dev/) explicitly advertises account-free HLS streaming. TSUGI's existing parser refused HLS, and ordinary WebView2 audio src is not a suitable HLS path. Prioritize YT6 compatibility before native continuation work. Independently added explicit HLS recognition (manifest field, .m3u8 path or known MIME/format), still refuse DASH/unknown and insecure URL. Use existing HLS.js v1.7.4 dependency dynamically via MSE; reviewed [upstream FetchLoader](https://github.com/video-dev/hls.js/blob/v1.7.4/src/utils/fetch-loader.ts) and [streaming-mode config](https://github.com/video-dev/hls.js/blob/v1.7.4/src/config.ts#L842-L859). HLS fetch only same issued manifest HTTPS origin, CORS, no cookies/referrer/redirect, allow only range header, no native network privilege or alternate credential path, no configured retries, bounded buffering/startup, no DRM, cleanup on replacement/close and one graph-only fallback to fresh HLS element. Ordinary direct/CORS, native YTM/SC and queue behavior intentionally preserved. Keep excluded store recommendations unchanged pending actual authorized desktop provider acceptance. No account tokens generated, no real provider audio downloaded. No package or public release.

Exact new helper blob cb8b03346fe8b3237cdc0a090e37b2313990aec7 compiled isolated strict TS against inspected HLS API contract and passed 16 request-policy assertions. Integrated Vitest parser/security and real browser original FFmpeg AAC HLS fixture added; browser fixture explicitly reports codec-unavailable skip rather than claiming decode pass. Full app CI, physical Windows WebView2 and authorized Ricky manifest playback (including actual segment origins/CORS and timings) still pending. YT3.2 next after the cumulative gate; native per-open scoped cursors, then radio and YT4 lyrics.


### YT5 elevated priority (2026-12-01)

- [ ] **YT5 — elevated priority (maintainer 2026-12-01), before YT4; advance independently alongside YT3.2 when gates permit.** Preserve native progressive mpv and existing TSUGI UI, queue, DSP, session and source isolation. Do not replace it with YTubic's completed-file HTTP path.
  - [ ] YT5a recent audio: opt-in process-only verified replay history, at most three displaced YouTube Music tracks / 64 MiB retained allocated buffer capacity / two-minute expiry; existing immediate replay and next-track prefetch unchanged. No speculative extra requests, disk persistence or credential retention. Test bounds, exact target and session identity, disable/stop/source removal and stale events; measure warm replay on Windows before claiming acceleration.
  - [ ] YT5b native crossfade: default off, compare standby decoder and bounded transitions, no extra network before verified foreground, preserve manual queue/Play next, pause/seek/skip, repeat/shuffle, DSP, presence and one history/scrobble event per track. Require real audio output and cancellation evidence.
  - [ ] YT5c separate floating player: reuse TSUGI controls and single playback state, OS-level window independent of the existing video PiP which shrinks the main window. Close restores main control without interrupting playback; keyboard/DPI/always-on-top and real Windows acceptance.
  - [ ] YT5d downloader update and rollback: independently verify pinned staged artifacts, checksums and atomic activation/rollback; no weakening of existing package trust, current-process tool paths or explicit session consent.
- [ ] YT4 (after promoted YT5 work): recording-aware multiple authorized lyric sources and safe plain fallback; preserve measured-duration/timing rules.

YT6 source gate 46574547964 had two browser harness failures, not demonstrated live provider failure: a null transition predicate and an absent FFmpeg executable. Use original checksum-verified AAC fixture and keep all playback assertions. See HANDOFF.md for exact log and fixture provenance. No YT5 implementation or binary claimed at this checkpoint.


### 2026-12-01 — YT5a native recent-audio candidate

Reference [YTubic cache cleanup](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/cache-cleanup.ts) protects the currently playing track and skips cleanup on incomplete library; TSUGI intentionally retains only short-lived in-memory replay buffers, not YTubic's persisted cache. Reviewed [YTubic crossfade driver](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/audio-engine.ts#L202-L300) for the next slice: exact standby identity, verified readiness, bounded equal-power overlap and one adopted playback state. TSUGI's native mpv worker owns its decoder; do not transplant browser-element or account/access logic.

YT5a candidate: process-only native `cache` operation (status/enable/disable/clear, default off). Retain only displaced, verified, actually played canonical YTM buffers under the current session revision; max three entries, 64 MiB total allocated capacity, existing two-minute expiry. No signed URL, disk file, raw cookie, extra network request or saved preference. Existing immediate replay remains separate; exact recent replay wins over resolver, and prefetch skips retained target. Clear on stop, authorization revision, cache revision, error, source change/removal. Explicit source-settings checkbox reuses existing TSUGI label/layout; boolean-only reply and close/reopen browser fixture. Native tests cover policy, exact IDs, bounds, capacity, failed/unverified transfer, expiry and clear. Local environment lacks Rust compiler/full checkout; source inspection and isolated web protocol test only until cumulative CI. No claim of live first-audio acceleration, crossfade, floating window or installer.



### 2026-12-01 — YT6 cumulative source gate passed; YT5a submission

[46576148194](https://github.com/G1NYU/TSUGI/actions/runs/46576148194) at 710c854 passed Windows (333 native tests, 20 ignored), web typecheck/lint/build and 528 units in 47 suites; the full browser suite passed. [Web job](https://github.com/G1NYU/TSUGI/actions/runs/46576148194/job/142399030058) explicitly reports actual original AAC addon HLS playback, pause/resume, replacement, same-origin segments and no credential/refusal retry, plus direct Eclipse waveform and Read continuity. This validates the cumulative YT3.1/YT6 code with controlled fixtures, not a real provider or physical Windows audio device.

YT5a exact protocol source blob 99e39e60784315b2da14d66ea27df6502c4fea8a passes isolated strict TypeScript and 14 assertions (default status, enable/disable/clear, signal forwarding, exact request choices, invalid reply rejection). Native candidate additionally drops a prepared buffer if authorization changes while the worker waits on a command; stale per-request stops do not clear a different active session's extra history. Full Rust build, application tests, browser settings controls, physical Windows timing and live permitted provider acceptance remain outstanding. No new package, dependency, persistent media cache or public release.


## 2026-12-02 — YT3.2 native collection and radio paging

- Candidate 3e6328a and 2d15fbf plus follow-up review implement a per-open native capability with an exact public collection/radio seed, anonymous fixed metadata endpoints, at most eight scopes / ten pages / five-minute idle expiry, server-owned next tokens, single in-flight request per scope, and generation-checked revocation. No account data, arbitrary provider body, persistent cursor or raw caller-supplied continuation. Only unique playlist-owned initial shelf and the corresponding direct continuation envelope/primary radio rows are followed. Collection rows append lazily through the existing track toggle; radio supports explicit extension and opt-in natural-end refill only when all loaded suggestions are exhausted, with manual queue precedence. Old desktop bridges retain the original cached detail and single radio page.
- Scoped playlist opens use a fresh first page (cursor and rows must be from the same response); other collection types keep the existing cache path. Loaded snapshots are clearly indicated; collection cap 1000 tracks, radio cap 120, no eager full collection walk, no automatic source switching. Shared Harbor-derived Music controls and Unslop by Damir Sokolovsky (@heydamir), CC BY 4.0, retained. [Reference playlist](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/playlist.ts) and [radio](https://github.com/NUber-dev/YTubic/blob/2d9ed2c2d20b5baa447724532e962853f9172041/src/lib/innertube/radio.ts) inspected; independent implementation with stricter scoped native capabilities.
- Native cursor unit fixtures, provider unit fixtures and existing real UI browser suite expanded; full integrated checks and real provider acceptance outstanding. Direct GitHub clone/DNS still unavailable locally; connector-created commits are subject to the existing Windows/browser gate. Next: finish YT3.2 validation, YT4 authorized lyric fallback and YT5c independent floating player, then versioned test packaging. No public release mutation.

## 2026-12-02 — S27 YouTube startup latency (release acceptance)

- Maintainer reports cold track starts still substantially slower than LiMusic and Pear. Reopened actual implementations: [LiMusic state/resolve and play_song](https://github.com/SimoHypers/limusic/blob/27e13609218c292eaa5d1307498a75ec88a00733/src-tauri/src/state.rs#L1418-L1582), [one-track libmpv lookahead](https://github.com/SimoHypers/limusic/blob/27e13609218c292eaa5d1307498a75ec88a00733/crates/player/src/lib.rs#L595-L626), [Pear browser window](https://github.com/pear-devs/pear-desktop/blob/e41fbd346d90e6331e26dff1e5c6c3740a97fab6/src/index.ts#L361-L383) and [browser navigation](https://github.com/pear-devs/pear-desktop/blob/e41fbd346d90e6331e26dff1e5c6c3740a97fab6/src/index.ts#L510-L528). LiMusic's resident Rust resolver, HTTP transport and libmpv lookahead differ from our per-track yt-dlp child and decoder initialization. Pear hosts the already-running YouTube Music web application, rather than extracting each song for a separate engine. No third-party implementation copied (LiMusic GPL-3.0, Pear MIT); no claims of measured parity.
- S27 first slice: overlap idle libmpv initialization with the existing Windows YouTube child transfer; register the original source callback only after the validated media buffer is ready. Preserve source/decoder lifetime, cancellation, prefetch/replay verification, authorization, DSP, repeat, seek, native SoundCloud and Vault export behavior. Keep the existing decoder path if preparing an idle handle fails. Emit sanitized transport-start and overlapping decoder-init durations in addition to the existing first-byte/buffer/advancing-position timings.
- Skip HLS manifest discovery and translated subtitles only for native playback using the exact existing direct HTTPS format selector. [Pinned yt-dlp 2026.11.23 extractor](https://github.com/yt-dlp/yt-dlp/blob/2026.11.23/yt_dlp/extractor/youtube/_video.py#L3635-L3778) and [MPD parser](https://github.com/yt-dlp/yt-dlp/blob/2026.11.23/yt_dlp/extractor/common.py#L3173-L3197) inspected: keep DASH discovery because a manifest can supply an unfragmented direct HTTPS URL. No client impersonation changes, session changes, access-refusal retries or alternate CDN request path; no cache-directory, dependency or media-quality changes. Metadata/export commands unchanged.
- Prepare one deterministic next YouTube track from two seconds into ordinary songs (at most nine minutes before decoded end, within the existing ten-minute native prefetch TTL). Native worker still waits for verified foreground transfer and decoder readiness. Pause, shuffle, repeat-one, queue changes, source/session changes revoke as before; no speculative searches or entire-list downloads. Browser fixture asserts early intent; unit tests cover window bounds and native command separation; real generated WebM/Opus and M4A/AAC decoder fixture now prepares the idle decoder before any media bytes. Unslop by @heydamir, CC BY 4.0: no presentation restyle; Eclipse Automix remains at Queue > Automix, plus Search/Discover suggestions (S26 only appears in a build containing de5ffa5).
- **Cold-start performance is not accepted yet.** Per-track yt-dlp process startup and network extraction remain. Do not equate synthetic decoder tests or a warm next-track transition with cold playback speed. Measure five uncached distinct tracks plus five prepared next/replay transitions on Windows, with the same network and permitted tracks in LiMusic/Pear/TSUGI. Record click-to-advancing-audio proxy and physical audible onset separately, native process start/first byte/buffer/decoder timing, median and slowest values. Proposed acceptance targets (not verified): cold median <= 1.5s and warm median <= 0.5s; no playback, cancellation or authorization regression. If extraction dominates, next S27 slice is a long-lived authorized resolver/transport evaluation with a resident decoder; do not reintroduce the previously rejected CDN range path or change session/refusal behavior without actual live evidence. S25/S26 combined build 46918689100 is separate; no claim that its CI or physical acceptance passed. Local full native/browser checkout unavailable; cumulative CI is required for this source change.

## Physical Windows architecture comparison — December 3, 2026

The S27 native playback experiment did not meet the responsiveness objective. Two resident requests advanced the native playback clock after 7.688 s and 7.437 s; one legacy request after 9.171 s. Initial media arrived after 7.486 s, 7.235 s and 8.968 s. Decoder advancement followed after approximately 0.2 s. These are native-load timings, not physical speaker measurements.

The maintainer subsequently ran the isolated [provider-hosted Windows evaluation](https://github.com/G1NYU/TSUGI/actions/runs/47085542768/artifacts/15708828287), source 4a1d5ec3df13e5251dbdf042bc2954178bdbc07d, and reported near-instant playback after an ad. This establishes qualitative responsiveness after content availability, not a numeric total startup result or a controlled same-track benchmark. It does not establish a working direct native source.

The visible provider-managed route is architecturally distinct from TSUGI's native playback engine. The [official IFrame API](https://developers.google.com/youtube/iframe_api_reference) supports basic player controls and state events, subject to content availability and [provider policies](https://developers.google.com/youtube/terms/developer-policies-guide). An embedded player has not yet been validated in TSUGI. Retain normal ads and restrictions. An optional provider-managed mode would not preserve all native audio capabilities (including background playback, DSP and visualizers), so it must not replace the existing player implicitly.

## S27.7 — native source-first playback (2026-12-03, maintainer approved)

Supersedes further resident-worker tuning and the browser-hosted-only direction. The existing native UI, audio clock, progressive spool, controls, crossfade, replay and history stay intact. Provider-managed playback is comparison evidence, not the chosen replacement.

| Milestone | Scope | Status |
| --- | --- | --- |
| S27.7a | Exact-track native source cache; memory only, actual expiry with 15-minute cap, session reset and refusal invalidation | Source implemented; tests pending |
| S27.7b | Direct-source adapter with 1200 ms resolver budget, existing anonymous context, no new device identities or credentials | Experimental source implemented; permitted live delivery unverified |
| S27.7c | Single sequential HTTP response into existing bounded ProgressiveAudio using existing ureq | Source implemented; tests pending |
| S27.7d | Bounded cancellation, session ownership, same-session legacy fallback only on a compatible pre-media miss | Source implemented; tests pending |
| S27.7e | Prioritized next-track source preparation without competing with foreground media | Pending real direct-source acceptance |
| S27.7f | Windows real unprepared playback, full-track/seek, rapid selection, cancellation, session isolation, regression and packaging gate | Pending |
| S27.8 | Proper optional account/library integration informed by Meiro and ytmusicapi | Separate future milestone; anonymous default |

Acceptance targets, not verified claims: most previously unplayed tracks start under 2 s, cached authorized source under 1 s, prepared audio under 300 ms, current decoder near 200 ms. Record cold/warm p50 and p95, full delivery, and provider availability separately. The 1200 ms budget currently applies to resolution, not all subsequent media reads; bound the complete pre-media failure path before shipping. Never infer authorization from a direct URL alone, change an access identity to evade refusal, suppress provider obligations or automatically retry explicit 401/403/429/managed-playback requirements. Do not copy Firefox credentials into the direct producer or renderer. Keep release and normal builds unchanged until acceptance.

## S27.7a–d implementation checkpoint — 2026-12-03

Research branch source adds `music_direct.rs`, the opt-in `direct-music-experiment` feature, the existing anonymous-context adapter, and native PlaybackTransport integration. The bounded 16-entry source cache is native-only, session/revision-scoped, uses expiry margins, and caches only after complete verified transfer. The producer uses a single continuous HTTPS response with exact media length and container validation, no remote range loop, and the same ProgressiveAudio instance type consumed by mpv. Cancellation and the two-worker limit keep the audio actor nonblocking. Compatible pre-media failures can start the existing legacy process only with its captured session revision. Explicit provider refusals and known managed/protected playback obligations terminate the attempt. Firefox mode stays on the existing isolated legacy path. No new dependency, UI, stable branch, release or installer changes.

The direct interface is undocumented. Its availability, authorization for separate native audio delivery, actual cold-start improvement and whole-transfer compatibility are not established. The feature is off by default; do not promote based on controlled fixtures. The 1.2-second budget covers source resolution, not the complete pre-media path. Windows CI compilation and native regression evidence are pending. Next: verify the exact experimental build and source tests; audit the full pre-media failure deadline, and require a permitted real direct-source delivery scenario before extending prefetch or packaging. No extra user diagnostics or new browser comparison requested.

### Implementation references

- [Zuno TypeScript controller](https://github.com/noFAYZ/zuno/blob/bb9dc26db522c3eac47c2f1da2273737b1fdf4bc/src/player/PlayerController.ts): provider/player separation.
- [YouTube.js](https://github.com/LuanRT/YouTube.js/tree/77703faa19e0214735be8db905e262c9e4a43a63) (MIT): client/source abstraction; not a documented delivery authorization.
- [ytmusicapi browsing](https://github.com/sigma67/ytmusicapi/blob/28e00ddc0fffb69d65656d18af35845d656b3096/ytmusicapi/mixins/browsing.py) and [watch queues](https://github.com/sigma67/ytmusicapi/blob/28e00ddc0fffb69d65656d18af35845d656b3096/ytmusicapi/mixins/watch.py) (MIT): exact metadata, persistent sessions, pagination, lyrics and future account/library behavior.
- [Meiro](https://github.com/elianiva/meiro/tree/47290c83d6bfb21adc53a078f8cb3fce6991c23c), [LiMusic](https://github.com/SimoHypers/limusic/tree/27e13609218c292eaa5d1307498a75ec88a00733), [TubeFast](https://github.com/yigitbozyaka/tubefast/tree/82d4b7967b5d708aa750eedadaa655f6d625c27a): direct-source boundaries, bounded preparation and persistent native playback.
- Reuse the architecture, not third-party credential handling or private access workarounds. Earlier provider-hosted comparison met subjective post-ad responsiveness, not native playback acceptance. Unslop by @heydamir, CC BY 4.0: approved product visuals unchanged.

