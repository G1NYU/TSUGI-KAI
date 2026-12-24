# TSUGI Music desktop feature batch

One combined source batch on the post-1.0.4 patch branch. Do not start packaging or change the public release while the release hold is active. Checks below distinguish browser fixtures, automated Windows runs, and physical device/provider verification.

Reference: [BitChord-PC at 36bc8d4](https://github.com/TeamBitChord/BitChord-PC/tree/36bc8d4d158772dfaee53840d02e828d2913e8a2). Its [settings index](https://github.com/TeamBitChord/BitChord-PC/blob/36bc8d4d158772dfaee53840d02e828d2913e8a2/app/src/pages/SettingsPage.tsx) separates Playback, Desktop, Apps and integration controls, and its [queue design](https://github.com/TeamBitChord/BitChord-PC/blob/36bc8d4d158772dfaee53840d02e828d2913e8a2/docs/queue-and-player.md) distinguishes manual, context and automatic tracks. Reuse those boundaries, not BitChord's protocol implementation or visual skin. Keep TSUGI's quick player drawer for adjustments while playing; durable device and desktop controls belong in indexed settings.

| Area | Requested behavior | Baseline / acceptance |
| --- | --- | --- |
| Output | WASAPI shared/exclusive, selectable endpoints, pause on disconnect | Dedicated native playback path currently differs from the browser engine. Never expose a mode that silently selects another endpoint. Verify the actual Windows format/device before claiming exclusive output. |
| Output | Optional ASIO / DirectSound | Assess against supported Windows backends. Do not add a driver dependency for an unverified mode. |
| Output | ReplayGain track/album | Distinguish tagged native playback from untagged media and browser playback. No scan or normalization claim without evidence. |
| Output | Log-scale volume and manual fade | One slider mapping applies to browser and native calls. Mute is zero, full remains full. Manual fades must never delay privacy/source revocation or create overlapping tracks. |
| Output | Gapless and prefetch | Native prefetch and crossfade already exist. Gapless means sample-continuous handoff without overlapping audio; do not relabel crossfade as gapless. No eager fetch of unrelated tracks. |
| Windows | SMTC and thumbnail transport | Existing native SMTC and previous/play/pause/next thumbnail commands. Check enabled/disabled commands and add progress states separately. |
| Windows | Configurable global keys | Explicit opt-in; detect conflicts without capturing unrelated system keys. Verify foreground/background routing. |
| Windows | Minimize and close to tray; quick volume | Tray already exists; preserve shutdown, explicit Quit, and existing playback commands. |
| Windows | Optional prevent sleep | Scoped to active playback, released on pause, exit, or a switch away from Music ownership; do not keep the display on. |
| Files | Portable mode and single instance | Existing `.portable` marker and per-data-directory mutex. Add documented long-path and explicit Explorer launch behavior without changing file associations or exposing paths to the renderer. |
| Files | Drag into queue / drag actual files out | Handle authorised audio files without replacing the active queue. Folder support must use safe limits/permissions; don't advertise remote tracks as local files. |
| Network | DLNA/UPnP cast and receiver | Distinct outbound and opt-in inbound modes; no network discovery until explicitly invoked; never advertise compatibility without a known-device test. |
| Network | NAS/SMB, WebDAV, Subsonic | Mounted NAS can already use the local folder path. Native network sources need scoped credentials and validated, same-server playback. Test against a fixture separately from real hardware/NAS. |
| Library | Quiet rescans, sidecars, multi-artist, safe handles | Use existing folder permission; do not prompt or reopen missing files in background. Access covers/LRC next to the file. Preserve artist names containing a slash. |
| Library | M3U/M3U8 and position memory | Relatively match known local tracks and preserve order; keep long-track progress keyed by source/ID, not a local path or signed URL. |
| Queue | Undo clear or accidental replacement; stop after current | Restore exact occurrences and play-next ordering without interrupting playback. AutoMix/repeat/crossfade do not override the end-of-track instruction, but explicit Next remains available. |
| Player | Always-on-top compact mode | Existing floating Music player. Preserve existing layout, controls and preference. |
| Platform | GPU acceleration and DPI | Hardware acceleration preference must report restart requirements. Desktop renderer and mixed-DPI native window placement are different checks. |

## Candidate status

- Existing, retained: native media keys/SMTC, taskbar thumbnail commands, portable mode,
  per-profile single instance, floating always-on-top player, native prefetch and crossfade.
- Implemented: full Music settings page for desktop and playback preferences; Windows
  tray/shortcuts/progress/sleep and acceleration options; browser output selection;
  native tag-based ReplayGain and pause fade; one perceptual volume taper.
- Implemented: Explorer Open With for one supported local track without taking over
  file associations; Windows long-path manifest; file/folder drop into Up Next;
  read-only folder indexing, silent rescans, sidecar art and LRC, and multi-artist
  tags. Relative M3U/M3U8 and position memory for tracks 20 minutes or longer.
- Implemented: Undo for Clear upcoming and search/collection queue replacement; Stop
  after this track keeps Up Next. None of these changes replace the recommendation engine.
- Implemented: mounted SMB/NAS folders and Windows OpenSubsonic playback via a
  session-only API key. Real endpoint testing still requires a Windows machine,
  a mounted share or a supported OpenSubsonic server.
- Open: verified native WASAPI device selection/exclusive, native unplug handling,
  ASIO/DirectSound, true gapless, manual stop fade, network-aware two-track prefetch,
  native Explorer drag-out, direct WebDAV, and DLNA outbound/renderer.
- Native Windows integrations remain subject to Windows QA (real device,
  mixed-DPI displays, tray/shortcuts, Explorer and audio). A browser fixture is
  evidence of the rendered UI and its bridge contract, not evidence of OS behavior.

## Verification

- Standalone renderer build, TypeScript, ESLint, and all 1,154 web unit tests.
  A separate broad repository runner did not go green: 14 server-core suites
  could not initialize with the standalone checkout setup; no server-core source
  changes are included here.
- Browser app with a disposable profile: native Explorer cold/warm bridge events;
  Play and Next on session-scoped Subsonic fixture results; Undo with duplicate
  occurrences and queue priority; Stop after current; relative playlist roundtrip;
  real synthesized WAV decode, resume after a track switch, integer taskbar progress,
  and drop into Up Next
  without interrupting playback. Output loss uses simulated device events, and
  the test confirms audio remains paused until an explicit output choice and Play.
- Isolated native core: 356 tests passed, including authenticated network-stream
  behavior. Two opt-in tests passed against real libmpv 0.40, with independently
  measured ReplayGain of −6.021 dB Track and −12.041 dB Album and unchanged untagged
  output. Linux-only test accommodations do not change production code.
- Windows cross-type checks verified the narrow shell modules for taskbar, tray
  and desktop preferences and the Explorer path handling. These are not a full
  desktop build or a physical Windows audio, shell or mixed-DPI test.
- Measured the rendered settings at 2560×1440 and 440×850: one row of tabs,
  centered 44px Close control, no dropdown label/value overlap, no horizontal
  overflow while the active pill moves, and Escape returns keyboard focus.

## Follow-up batch (source only)

| Item | Implementation and acceptance boundary |
|---|---|
| WASAPI routing | **Music settings → Playback & desktop → Native audio playback** lists exact native render endpoints. Choosing one is session-only and pauses the old route. Shared/exclusive require the chosen device; native loss preserves position and never implicitly switches to system speakers. Browser-output routing remains separate. Only sources already using the native engine can use WASAPI here. |
| Stop now | The queue's **Stop playback** keeps Up Next. The native engine fades for up to 150 ms and reports stopped at zero; browser sources stop immediately. Internal teardown/revocation remains immediate. |
| Gapless | Opt in under **Native audio playback**, with system output and crossfade off. The Windows native YouTube Music path appends an already verified, fully buffered, decoded-format-compatible next track to the same mpv handle. Cancel/invalidation must not let a stale worker own the queue. Other sources, unverified data and format changes use ordinary Next. |
| Prefetch | The existing single-track native YouTube warmup revokes on explicit offline, Data Saver, or 3G and slower. Unknown hints preserve behavior. This is not a two-track or Wi-Fi-only global cache; manual Next remains independent. |
| Explorer drag-out | **Local Music** can copy-drag an original opened by Explorer, or reveal it with Enter/click. The native process rechecks the exact original file; picked browser files, disc replacements and remote entries do not receive a drag grant. |
| WebDAV | **Playback & desktop → WebDAV music folder** uses read-only HTTPS browsing and native byte-range playback. Supports anonymous or Basic authentication and nested folders. Credentials are native and session-local. No redirects, writes, library sync, unrelated URL fetches or public-link sharing. |
| DLNA | **Playback & desktop → DLNA speakers** scans on request and casts only the selected public INK station. Does not export files, provider URLs or secrets. Real speaker codec/HTTPS support varies; no general-purpose cast or receiver is enabled. |
| Still open | ASIO and DirectSound are not available through the bundled mpv backend; physical WASAPI/DAC output, unplug behavior, real Windows Explorer drag and live NAS/speaker testing are not replaced by fixtures. Universal gapless, other-provider/two-track buffering, arbitrary-file casting and a DLNA renderer remain outside this implementation. |

### Follow-up proof

- The full desktop-core test binary captured real decoded PCM through virtual PulseAudio with Linux libmpv 0.40: compatible same-format tracks opened the output twice and had 646 intervening silent samples without gapless, versus one output open and zero intervening samples with gapless in that run. Format mismatch, duplicate arm and canceled handoffs were exercised; no candidate PCM was emitted after either cancellation scenario. This is not physical WASAPI proof.
- Native playback fixture checks include explicit unavailable output returning without starting a decoder and the 150 ms Stop ramp ending silently without a natural-EOF event. Endpoint parsing and Explorer shell types cross-type-checked for Windows; the native OS still must demonstrate actual device loss and dropping to Explorer.
- WebDAV loopback exercised successful authenticated PROPFIND, nested listing and real fixture M4A byte ranges, plus redirects, traversal and invalid listings. DLNA loopback exercised restricted discovery/parser rules and actual wire Cast/Stop requests; the production renderer fixture verifies control and discovery intent, not actual speakers.

### Follow-up references

- [Pinned mpv WASAPI output](https://github.com/mpv-player/mpv/blob/aeb726b441fd36b1ad4c2d34699e9e2ac0bb8a5f/audio/out/ao_wasapi.c) and [gapless options](https://github.com/mpv-player/mpv/blob/aeb726b441fd36b1ad4c2d34699e9e2ac0bb8a5f/DOCS/man/options.rst): exact device identity and compatible weak output retention; no separate ASIO driver or bit-perfect claim.
- [BitChord playback store](https://github.com/TeamBitChord/BitChord-PC/blob/36bc8d4d158772dfaee53840d02e828d2913e8a2/app/src/state/player.ts): independent output settings and next-item checks. TSUGI uses its own one-owner, fail-closed transport.
- [Windows Shell drag-and-drop](https://learn.microsoft.com/en-us/windows/win32/shell/datascenarios) and [drag-rs Windows implementation](https://github.com/crabnebula-dev/drag-rs/blob/e87be7c32a57fbe35d174d2e05d22d4f077cc3a9/crates/drag/src/platform_impl/windows/mod.rs): copy-only Shell file data rather than serializing native paths to JavaScript.
- [RFC 4918](https://www.rfc-editor.org/rfc/rfc4918.html) and the [DLNA flow notes](music-dlna.md): direct children, listing status, same-device control and explicitly scoped URL sharing.
- Combined production renderer passed the browser checks for exact Windows output
  selection, simulated output loss and explicit resume at 34 seconds, Stop without
  auto-advance, queue-only gapless handoff, WebDAV folder/credentials/Next, DLNA
  discovery/Cast/Stop, Explorer original-only trusted keyboard and drag gestures,
  and existing queue and local playback. The wider YouTube fixture also confirmed
  Data Saver cancels warmup without disabling manual Next.
- Web lint, typecheck and all 1,160 web tests were green. Screenshots use the actual
  renderer at 2560×1440 and 440px widths with synthetic Windows bridge devices.
