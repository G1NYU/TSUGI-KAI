# S27.6B - Provider-hosted playback comparison

This independent Windows evaluation opens the ordinary YouTube Music website in the OS-provided Microsoft Edge WebView2 Runtime. It compares a Pear-style browser-hosted delivery path with TSUGI's existing native path. It is not a TSUGI release, installer, native audio-only transport, or replacement Music workspace.

Extract the artifact and open **Tsugi-Provider-Playback-Evaluation.exe**. Use the provider's visible search and playback controls; no Firefox, Python preparation, or copied TSUGI profile is required. Close any other active player before comparing. If the provider requests consent or refuses access, use its normal controls or stop. No automatic alternative route or refusal workaround. Account connection, external navigation and pop-ups are not part of this anonymous evaluation.

The separate browser profile is stored under `%LOCALAPPDATA%/Tsugi-Provider-Evaluation/WebView2`. It is not imported from the user's browser or TSUGI, and the evaluation never reads or exports its credentials. The ordinary website may store its own consent and browsing state. No native IPC, script injection, media interception, download helper, or hidden background mode. Close the window to end playback; minimizing is disabled.

For developers, `--track VIDEO_ID` opens an exact public watch selection on the provider's site; `--check-policy` is an offline executable check. Do not treat either the offline tests or the browser's page load as a playback-speed measurement.

This experiment changes no existing TSUGI behavior or stable data. Its purpose is to compare real provider-managed delivery; it does not yet support TSUGI's native queue, lyrics, visualizers, DSP, account library, or transport controls. Live playback and compatibility on the user's Windows machine remain unverified. It is not a substitute for the desired reliable, authorized direct native source.

Reference: [Pear desktop host](https://github.com/pear-devs/pear-desktop/blob/dbddad1e7fb1c6e307838d3378debbbbab8c504d/src/index.ts). Independent implementation using existing Tao and Wry dependencies. No reference code copied.
