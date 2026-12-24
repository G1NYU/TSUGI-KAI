# Beta 2 follow-up: Reader source controls and Movies Home Restore

Baseline: delivered Windows test candidate `70e6f33039a6895e1bfa5ae35a66e232ca71d9f0` (Actions `49289814535`). The extension download recovery and this follow-up are separate. No published release or installer changes here.

## Reader Settings search

Reuse the same compact right-arrow disc and pill as the approved Reader Browse and Music search. Settings still filters its own sections, ignores blank queries and routes import/export to the existing settings destination. Actual browser screenshots and keyboard checks at the reported 2048 × 1124 and compact 440 × 850 passed, alongside TypeScript, lint, production build and the web tests on the Settings slice. This is not a native Windows visual result.

## Manual source WebView (trial only)

**Open in WebView** is a visible primary action in the individual source heading, not a dot-menu item or a normal browser link. It sends a source ID, not arbitrary renderer-authored URLs, to the native Reader worker. The worker resolves the extension's declared HTTPS home and hands a temporary loopback view to a separate window without the main app bridge or browser profile. Beta 2's Suwayomi 2.4.2373 requires credentials on the official viewer document and socket. WebView2 did not forward the attempted scoped native request header in its physical Windows test, so this trial uses a native relay with one opaque path per window. It serves only the pinned viewer HTML and relays the matching WebSocket upgrade to the owned Reader listener; no GraphQL proxy, browser credential, user-supplied backend destination, third-party site impersonation or automated verification. The relay closes with the source window.

Ordinary Reader startup remains headless. In a trial-enabled Windows x64 build, the first explicit source WebView action prepares the checksum-pinned browser engine using the bundled setup script in an owner-only staging directory. It only restarts the sidecar when no chapter session or downloads are active. Setup failure must not change library data or the ordinary headless reading flow. A source maintaining access restrictions or requiring sign-in is not guaranteed to work; a generic external browser cannot replace this test.

- Renderer fixture: wide/compact actual browser layout, keyboard activation, scope, clear failure and retry passed. Windows-target cross-compile passed.
- Real upstream Windows engine: [Windows frame proof](https://github.com/G1NYU/TSUGI/actions/runs/49310820747). A session-required fixture chapter initially refused the request and loaded after the ordinary manual source session in the [same-chapter proof](https://github.com/G1NYU/TSUGI/actions/runs/49312598505).
- Relay: local tests verified unrelated routes and origins are denied; headless Chromium connected to the scoped relay without a credential in the browser document request. [Windows relay QA](https://github.com/G1NYU/TSUGI/actions/runs/49313717024) covers the native relay separately.
- [Optional source WebView setup and retry](https://github.com/G1NYU/TSUGI/actions/runs/49314733126): the actual bundled setup script verified and staged the exact browser files on Windows, then the pinned Reader established an ordinary source session and retried the same chapter.
- **Release gate:** the components above have separate native/renderer evidence. The combined installed Windows app still needs the actual source button, detached window, same-chapter retry, native close/focus and fallback across an existing profile. Keep the trial disabled in ordinary production packages until that gate passes.

## Movies & TV Home Restore only

In the previous native A/B the retained picture stayed up a median of 100.5 ms (wide) and 94.5 ms (compact) after WebView2 had an accepted replacement. The trial reduces the minimum wait for an already-verified Movies Home **Restore** frame from 360 to 280 ms. All coverage/epoch checks, failed-probe timeout, fail-open behavior, Maximize, Minimize and Discover are unchanged. Five portable policy tests and the Windows-target compile passed. [Run 49309377557](https://github.com/G1NYU/TSUGI/actions/runs/49309377557) is a native no-installer replay against the shipped portable payload; inspect both physical sizes' timings, black edge strips and controls before treating it as fixed.

The first shorter-hold replay measured 430→384 ms wide and 418→355 ms compact to live handoff, five Movies Home restores per arm. Physical frames reviewed showed no new black strip or missing top-right controls, but that is still too slow for the requested parity. [Second Windows replay](https://github.com/G1NYU/TSUGI/actions/runs/49314035346) measures Movies Home against Music Discover and Reader Library on the same display and raw-paint clock. Keep hovered and quick Restore separate. Only accept a material improvement without extending the quick/fallback tail or compromising the original visual fix.
