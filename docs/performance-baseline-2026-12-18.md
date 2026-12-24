# TSUGI app-wide performance baseline (2026-12-18)

This is the PERF-1 measurement record for the [overnight roadmap](../ROADMAP.md).
It does not change application behavior or waive the Windows install gate.
Candidate #209 uses source tree `f506ab5f`; the audit runs the standalone
renderer from local source commit `ea07aef`, not the packaged executable.

## Scope and method

- Use two fresh contexts in pinned Chromium 145 / Playwright 1.58.2 at
  **2048×1124** and **1100×620**, normal motion, no remote server or account.
  Exercise the real shared media rail on AIO Home, Music Discover, Reader
  library and Vault. Use synthetic AIO item data, Music shelves, 60 extra
  manga entries and 32 Vault transfer models.
- Measure one first visit and three warm route changes per edge with real
  browser pointer clicks. Time starts in the click capture handler and
  ends at the second animation-frame callback once the destination is
  visible. It excludes input prior to event dispatch, network/data-ready
  time, monitor scan-out and Windows compositor latency.
- After fixture content becomes visible, sample browser wheel input and
  animation frame gaps on a genuinely scrollable root. Retain the actual
  scroll distance, count frame gaps over 32 ms and long tasks over 50 ms.
  Missing or stationary regions are reported, not treated as passing.
- After each return to AIO, collect garbage and record documents, DOM nodes,
  listeners and retained JS heap for a like-for-like diagnostic. This
  is not an end-to-end memory leak detector. [CDP counters](https://chromedevtools.github.io/devtools-protocol/tot/Memory/#method-getDOMCounters)
  are renderer counters, not the native desktop process footprint.
- Take timings when the host is quiet. Do not mix in other browser, Jest,
  Vitest or compilation sessions. The comparison records environment,
  viewport, revision and sample counts; no fixed CI timing assertion.

## Reproduce the renderer audit

From a disposable checkout of the exact source, install pinned dependencies,
build the standalone web renderer, and serve it on a loopback port. Use the
worktree's built output, not the installed template or another build's dist.

```bash
pnpm -F @aiostreams/web build:standalone
# Keep this process running in a separate terminal.
pnpm -F @aiostreams/web preview --env-mode standalone --host 127.0.0.1 --port 4179
```

With Playwright 1.58.2 installed and its Chromium downloaded:

```bash
export TSUGI_READER_PLAYWRIGHT=/absolute/path/to/playwright/index.mjs
export TSUGI_READER_ORIGIN=http://127.0.0.1:4179
export TSUGI_APP_PERF_REVISION="$(git rev-parse HEAD)"
export TSUGI_APP_PERF_RENDERER=production-standalone
TSUGI_APP_PERF_ONLY=1 node packages/web/tests/reader-browser-smoke.mjs > app-performance.log 2>&1
```

Repeat with `TSUGI_APP_PERF_ORDER=narrow-first` in a fresh process to check
whether the second viewport only looked faster because the host was warm.

New log rows: `APP_PERF_ENV`, `APP_PERF_NAV`, `APP_PERF_SCROLL`,
`APP_PERF_RETAINED`, and the two summary formats. The opt-in audit does
not replace or modify normal browser acceptance coverage.

## Verified renderer results

Two quiet, fresh Chromium 145.0.7632.6 processes passed with viewport order
reversed. Linux x64 reported 9 logical CPUs and 9,967 MiB. Both used the same
synthetic workload with motion enabled: **64 trusted route changes and 48 valid
scroll samples**. Startup to confirmed local AIO fixture was **1.29–1.54 s**.
This is not Windows launch time.

| Route | 2048px warm median range | 1100px warm median range |
| --- | ---: | ---: |
| AIO → Music | 242–343 ms | 255–265 ms |
| Music → Reader | 557–586 ms | 575–687 ms |
| Reader → Vault | 363–398 ms | 397–430 ms |
| Vault → AIO | 280–285 ms | 292–300 ms |

Each range is the two fresh-process medians, with three warm repeats in each.
The worst Music → Reader sample was **800 ms**; 12 of its 16 switches had a
~50 ms or longer main-thread task, and the sampled CDP script-time median was
about 455 ms. The shared rail invokes the destination directly; its 220 ms
marker glides after arrival without awaiting animation completion. The
desktop workspace takes the non-animated route-switch branch.
These probes distinguish the configured transition from sampled execution
work; they do not attribute long tasks to a specific component. Profile
Reader activation/library cover work and retained Music updates separately
before changing either.

| Scroll area | Width | Per-pass frame gap p95 | Gap >32 ms | Worst gap |
| --- | ---: | ---: | ---: | ---: |
| Music | 2048 | 33.3–50.0 ms | 59/287 frames | 166.7 ms |
| Reader | 2048 | 16.7–16.8 ms | 5/349 | 100.1 ms |
| Vault | 2048 | 16.7–16.8 ms | 2/358 | 33.4 ms |
| AIO | 2048 | 33.2–33.4 ms | 23/338 | 50.1 ms |
| Music | 1100 | 16.7–33.4 ms | 5/347 | 116.7 ms |
| Reader | 1100 | 16.7–33.3 ms | 8/346 | 133.3 ms |
| Vault | 1100 | 16.7–16.8 ms | 5/355 | 33.4 ms |
| AIO | 1100 | 16.7–49.9 ms | 6/348 | 100.1 ms |

The 2048px Music result repeated at the same achieved 430px scroll distance.
AIO covered 610px at 2048; all other listed samples covered 660px. Treat
cross-hub scroll comparisons as leads, not equal-workload results. No main
thread long-task entries appeared in the six wide Music scroll intervals, so
inspect compositor/raster and idle work before blaming JavaScript.

After round trips 1 and 4, post-GC DOM counts held around 5.8k (+2 at 2048,
−28 at 1100); listener differences were +1 and +3. Retained JS heap grew about
**1.4 MB** from ~20.4 MB in each sample set. A short sequence does not rule
out a slower leak; a longer profile with dominator inspection is still open.
Full run log SHA-256: wide-first `0bd2bfba5d4aee359200fc792a5cac96e3307779cc146fefefe175c7595a13ec`;
narrow-first `03b04478801d3ee0b41e00608e281d9e1a6c2c49e7ed8022d7431378322f54f0`.

## Remaining Windows measurement

GitHub's Windows installer/upgrade checks do not measure interactive delay.
Repeat on a dedicated Windows lab account or disposable VM using #209 and
a source-matched profile, then a later candidate with the same data:

1. Record OS/WebView2/GPU versions, display refresh rate and scale, window
   size, power mode, build commit, and fixture profile. Use identical taskbar
   placement, poster settings and rating badges. Disable no production feature
   apart from the one variable under test.
2. Run two cold launches plus at least 10 warm repeats per hub and size.
   Measure the same scroll distance, and native maximize→restore by the same
   input. Record both click-to-first-visible geometry and click-to-stable
   content, comparing Movies Home with AIO/Music/Reader/Vault controls.
3. For unexpectedly slow worst samples, pair a timestamped screen recording
   with [Windows Performance Recorder/Analyzer](https://learn.microsoft.com/en-us/windows-hardware/test/wpt/)
   CPU, GPU and UI-thread traces. Check both WebView2 renderer and native shell
   before attributing a delay. Keep raw traces private and exclude real tokens,
   media URLs and profile data from shared evidence.
4. Evaluate the expanded-hero-on/off comparison separately; this audit's AIO
   fixture is not the API-driven Movies Home and cannot prove that fix.
