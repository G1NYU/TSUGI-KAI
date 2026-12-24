# Vault downloader roadmap

The next Watch offline-save lane starts with source-authorized files and a restart-offline playback fixture. Existing Vault downloads are not proof that a stream can be saved. See the [post-installer roadmap](tsugi-post-installer-roadmap.md).

Vault should be one queue, not one universal network process. Preserve its current job identity, pause, recovery, cancellation and import handoffs. Detect the link type at intake and show a small review for options that actually matter; never switch a job to another provider without making that visible.

## Where Vault starts

- Desktop Vault accepts direct HTTPS files in a narrow book, comic and audio allowlist, and exact YouTube video and playlist links for the existing M4A path. It is not a general multi-site, clip or video downloader.
- Windows already has a verified Aria2 Next sidecar for eligible direct files. The Rust gateway validates ranges against one strong ETag and lets the sidecar write to one staged output. It currently uses at most two streams. Native range sizing now adapts to observed goodput for direct HTTPS; changing the number of streams dynamically is not implemented. The native fallback is single-stream with a validator-backed checkpoint. The browser save picker is a separate, nonpersistent fallback.
- TorBox is a separate integration, not evidence that local BitTorrent, FTP or eD2k is available. Production media/Reader jobs have separate contracts; don't widen them as a shortcut.

### Paste-to-download contract

The local Vault intake should detect a supported link and queue it on the first **Download** click. Do not show session controls before the request. A single YouTube video and the existing direct HTTPS file types use this flow; access or verification failures stay on the affected row. Wider yt-dlp site coverage is separate: validate public link targets, safe redirects, output/container limits, and exact single-item downloads before offering a site's links in the same composer. Do not silently run an unrecognized link through a generic extractor or expand it into a playlist. Dedicated YouTube playlist links open a metadata-only track preview, with selected entries submitted as independent single-video queue jobs. A video link retains single-download behavior; Open playlist is separate.

## Delivery order

| Stage | User-facing outcome | Acceptance gate |
| --- | --- | --- |
| V1a — HTTPS recovery | Transient disconnects can recover inside the current job instead of requiring a manual retry. Reuse only a validated partial. | Interrupted local fixture, correct Range and If-Range, byte-identical result, no residual staging after success, bounded retries, pause/cancel and no mixing representations. |
| V1b — Weak-link scheduler | Start conservatively, adapt stream count to sustained goodput and interruptions, then fall back to one stream when extra connections make things worse. Write validated ranges directly into one staged file; no chunk merge. | Compare to one stream under reproducible throttling, latency and outages. Record completion, elapsed time, repeat bytes, peak request count and time to pause. Include validator changes, servers without ranges and isolation between jobs. |
| V2 — FTP/FTPS and stream manifests | Add dedicated adapters for file transfers and authorized, unencrypted HLS and DASH downloads. Inspect tracks before saving; mux only where selected media tracks require it. | Local FTP and FTPS servers, certificate validation, explicit warning for cleartext FTP, safe resume only with a suitable identity check. HLS/DASH fixtures for multi-track selection, subtitles, cancellation, path/size bounds, independent redirect validation and no DRM processing. |
| V3 — Magnet/BitTorrent and eD2k | Opt-in peer transfers with file selection and visible upload/peer exposure settings. | Closed test swarm, no surprising auto-seeding, independent peer/discovery settings, malicious path rejection, byte/hash verification, resume across restart, and explicit Windows packaging and dependency review. |
| V4 — YouTube and Bilibili | Review available quality, subtitles, clip range and selected playlist entries or episode parts before adding jobs. | Use provider-supported or otherwise authorized downloads; report unavailable formats instead of promising all quality levels. Bound playlist expansion, never pass raw input to a shell, preserve selection on pause/retry, and keep a distinct result for each requested item. No bypass of access controls. |

## V1b checkpoint: adaptive range size

The direct HTTPS gateway starts at 256 KiB and estimates a roughly two-second chunk from recent observed delivery time, bounded between 64 KiB and 4 MiB. On a timeout or interrupted read it can retry a smaller range at the uncommitted offset. HTTP refusals and validator, length or MIME mismatches are terminal for that range. The existing managed engine still writes one file, and no provider-specific media path is opted into adaptive range sizing.

The native loopback fixture compares fixed and adaptive ranges on the same origin at about 160 KiB/s, with a shortened three-second request deadline to keep CI quick. It checks full-byte equality, contiguous accepted ranges, and how much is sent again after a simulated disconnect. This is a recovery comparison, not a speed claim for installed Windows or live sites. Adaptive connection count, rate-limited per-job testing and installed performance confirmation remain open.

## References and integration choices

- Reuse the current [Aria2 Next](https://github.com/AnInsomniacy/aria2-next) integration where its constrained gateway and test results support it. Evaluate [libtorrent](https://github.com/arvidn/libtorrent) for a dedicated local BitTorrent adapter and [Kelpie](https://github.com/XiaoYouChR/Kelpie) separately for eD2k. A dependency's advertised protocol support does not enable that protocol in Vault.
- [aioftp](https://github.com/aio-libs/aioftp) is a protocol reference, not a reason to add Python to the installer. [N_m3u8DL-RE](https://github.com/nilaoda/N_m3u8DL-RE) is a manifest handling reference; use [FFmpeg](https://ffmpeg.org/legal.html) for local conversion/muxing if the exact build and obligations are approved. [yt-dlp](https://github.com/yt-dlp/yt-dlp) is a reference for format, subtitle and playlist selection, not permission to download unavailable content.
- [cat-catch](https://github.com/xifangczy/cat-catch) can inform an explicit manifest handoff. Do not monitor browser traffic, import browser cookies or add anti-bot fingerprint emulation. Use standard TLS and show a clear refusal when a service denies a request.
- Keep the Rust desktop / existing web UI. For notifications and logging use the existing desktop stack first, with redacted information. Do not bring in Qt, a Python compiler/event loop or an extra JavaScript engine just to recreate another downloader's stack. Before bundling any new sidecar, review its license, exact binary provenance and hashes, isolate its privileges and determine how security updates will ship.
