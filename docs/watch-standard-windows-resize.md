# Standard Windows resize in Movies & TV

Home and Discover no longer opt into a screenshot cover or request Restore
previews. Both use the same Maximize and Restore commands as Anime, Music and
Reader. This does not change catalogue rendering, navigation, or playback.

The cover was introduced on Home in `c3fbace3` and enabled on Discover in
`b5d50f9b`. An earlier Windows replay recorded Discover Restore changing native
geometry at about 100 ms while the temporary cover remained until about 470 ms.
This is evidence about the resize handoff, not about steady-state scrolling.

Acceptance: from Home and Discover, check rapid Restore and Maximize with a
mouse and keyboard at wide and compact sizes. Compare click-to-live paint with
the unguarded hubs on the same display. A brief edge flash is acceptable;
clipped or unreachable captions and delayed interaction are not. Report
Windows output separately from browser geometry. Do not treat this change as
a fix for scrolling while the window size is unchanged.

## Repeatable resize regression benchmark

Use the **already-built standard-resize portable ZIP** on an isolated
interactive Windows Actions runner. Do not patch an installed copy or enable
developer tools on someone's daily profile. Retain the original archive.
The first acceptable baseline is commit
`5d46e3835164d17afdb87e0769cfedf02e68a31e`, which was confirmed by the user
on Windows. That confirmation establishes how this build felt, not a timing
number; no native benchmark timings are implied by it.

From the repo root, after extracting a fresh portable ZIP on the runner
(the folder containing the `.portable` marker is `$portable`):

```powershell
# Inputs from the verified artifact: $portable, $revision (40-char source SHA).
# Confirm source SHA / executable hash against the artifact provenance first.
$exe = Join-Path $portable 'current/Tsugi.exe'
$html = Join-Path $portable 'current/web/index.html'
$out = Join-Path $env:RUNNER_TEMP 'standard-resize-wide'
$tools = Join-Path $env:RUNNER_TEMP 'standard-resize-tools'
New-Item -ItemType Directory -Path $out -ErrorAction Stop | Out-Null
npm install --prefix $tools --no-save --no-audit --no-fund playwright@1.58.2
if ($LASTEXITCODE -ne 0) { throw 'Fixture driver install failed.' }
$env:TSUGI_STANDARD_RESIZE_BENCHMARK = '1'
Remove-Item Env:TSUGI_WINDOW_ENABLE_FRAME_GUARD,Env:TSUGI_REPLAY_DIRECT_ONLY -ErrorAction SilentlyContinue
$env:TSUGI_MOTION_PLAYWRIGHT = Join-Path $tools 'node_modules/playwright/index.mjs'
$env:TSUGI_WINDOW_CAPTURE = $out
Add-Type -AssemblyName System.Windows.Forms
$work = [System.Windows.Forms.Screen]::PrimaryScreen.WorkingArea
# Use a real wide/compact window, not emulated browser geometry. This example
# expects 100% Windows scaling: window.json dimensions equal native pixels.
$w = [int][Math]::Min(1090,[Math]::Floor($work.Width * 0.68))
$h = [int][Math]::Min(738,[Math]::Floor($work.Height * 0.78))
if ($w -lt 480 -or $h -lt 320) { throw "Runner display too small: $work" }
$data = Join-Path $portable 'data'
New-Item -ItemType Directory -Path $data -Force | Out-Null
@{width=$w;height=$h;position=$null;maximized=$false;pip=$null} |
  ConvertTo-Json -Compress | Set-Content (Join-Path $data 'window.json') -NoNewline
$exercise = (Resolve-Path 'packages/web/tests/watch-home-window-frame-guard.mjs').Path
node $exercise --prepare $html
if ($LASTEXITCODE -ne 0) { throw 'Fixture preparation failed.' }
& ./packages/desktop/app/examples/check-watch-home-window-frame-guard.ps1 `
  -Probe $exe -Destination $out -Exercise $exercise -BenchmarkRevision $revision `
  -RestoredWidth $w -RestoredHeight $h -MaximizedWidth $work.Width -MaximizedHeight $work.Height
node ./packages/web/tests/watch-standard-resize-benchmark.mjs $out |
  Tee-Object -FilePath (Join-Path $out 'benchmark-report.json')
if ($LASTEXITCODE -ne 0) { throw 'Benchmark evidence incomplete or a latency review signal fired.' }
```

Record wide and compact as **separate runs** with actual desktop work area and
exact restored/maximized client dimensions. Use a fresh extraction and output
folder each time. If Windows does not offer a mode that exercises the wide
breakpoint, record “wide unavailable” rather than interpreting a narrower
test as wide. Keep display/DPI, hardware, WebView2 version, animation
settings, and fixture workload matched for build comparisons. Capture a
new baseline with the same harness; don't mix the historical guarded replay.

- **Native response:** home, discover, music and reader each get three physical
  caption-click laps. Report input → IPC, input → native client size, and
  input → first sampled live WebView paint at the target size separately for
  maximize and restore. Both physical right-edge witnesses must be painted;
  fast HWND geometry or a browser callback alone does not count. Neither
  Watch page may request Restore preparation or show an owned cover. The
  report flags a median paint delay more than 75 ms above the slower matching
  Music/Reader control, or median input-to-IPC above 100 ms. These are review
  thresholds, not a promise of an absolute latency on every PC.
- **Caption controls:** hit-tested inside the viewport in settled states.
  Physical Maximize/Restore must cause the right native transition; Minimise
  has its own click-to-iconic metric and 150 ms review threshold. Close is
  hit-tested but not clicked. Inspect the native full-resolution
  `*-caption.png` contacts and phase sheets at 100% for clipping and hit
  clearance throughout the transition. A brief edge flash alone is acceptable;
  hidden/clipped controls and a lingering dead surface aren't. Check Tab,
  Enter and Space on the two panes in both window sizes separately before
  signing off; this is not part of the mouse timing.
- **Sustained scroll:** three matched wheel bursts per pane once the window is
  steady, with down/up motion and a minimum amount of real content movement.
  Report 95th-percentile frame interval, maximum interval, and counts above
  20/33.4 ms only while the scroll moves, not during idle or resize. These are
  **renderer frame intervals** on fixture catalogues, not actual DWM presents,
  live network/addon performance, or a five-minute soak. A hidden or stationary
  page produces an invalid run, not a fast result. Don't infer a scroll fix
  from native resize pass/fail.

The report needs complete evidence and rejects missing physical inputs, paint
witnesses, caption hits, and non-scrolling workloads. Exit 2 means review a
flagged latency, not a definite regression on the user's PC. A green report
still needs the full-resolution caption review. Standalone Chromium checks
and report unit tests are different evidence and must not be reported as
native Windows timing.

Report logic smoke test:

```sh
node --test packages/web/tests/watch-standard-resize-benchmark.test.mjs
```

## Movies Home artwork and row defaults

One continuous cover crop spans the hero and first shelves. A non-interactive,
bounded blur uses the very same source coordinates and eases in across the
hero’s lower edge; it is not a second crop. Both fade at the Streaming Services
card lane (or Discover when services are hidden). The span changes on layout
changes, not scrolling, and does not participate in window resizing.
Forced colors and reduced transparency suppress the extension.

For a new profile or after restoring Home layout defaults, Continue watching
is the first shelf when history exists and Next episodes is off until enabled
in Appearance → Home layout. Existing saved layouts keep their order and
visibility. The Pinned buttons align to the trailing edge of the card lanes.
