// Report one checked native capture. The fixture data lane is intentionally
// not interchangeable with a user's signed-in, device-specific experience.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const targets = ['movies-home', 'movies-discover'];
const controls = ['music-discover', 'reader-library'];
const panes = [...targets, ...controls];
const directions = ['maximize', 'restore'];
const suffix = { maximize: '01-maximize', restore: '04-restore-windowed' };
const laps = ['', '-repeat-1', '-repeat-2'];
const numeric = value => typeof value === 'number' && Number.isFinite(value);
const ms = value => Math.round(value * 10) / 10;
const median = values => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return ms(sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2);
};
const p95 = values => ms([...values].sort((a,b) => a-b)[Math.ceil(values.length * .95)-1]);
const monotonic = values => Array.isArray(values) && values.every((value,i) =>
  numeric(value) && value >= 0 && (i === 0 || value >= values[i - 1]));

export function report({ manifest, resize, captions, scroll, minimize }) {
  assert.equal(manifest?.schema, 1, 'Expected a benchmark manifest');
  assert.equal(manifest.evidence, 'windows-webview2-fixture', 'Do not mix browser-only, authenticated or synthetic capture lanes');
  assert.match(manifest.platform, /Windows/i);
  assert.equal(manifest.captures, 'CopyFromScreen');
  assert.match(manifest.sourceRevision, /^[a-f\d]{40}$/i);
  assert.match(manifest.exeSha256, /^[a-f\d]{64}$/i);
  assert.ok(numeric(manifest.windowDpi) && manifest.windowDpi > 0, 'Missing window DPI');
  assert.ok(Array.isArray(manifest.workArea) && manifest.workArea.length === 4 &&
    manifest.workArea.every(Number.isInteger) && manifest.workArea[2] > 0 && manifest.workArea[3] > 0);
  assert.ok(['restored','maximized'].every(key => Array.isArray(manifest[key]) &&
    manifest[key].length === 2 && manifest[key].every(n => Number.isInteger(n) && n > 0)));
  assert.ok(manifest.restored.every((n,i) => n < manifest.maximized[i]));
  assert.ok(Array.isArray(resize) && resize.length === 24, 'Expected all 24 native resize samples');
  assert.ok(Array.isArray(captions), 'Missing live caption evidence');
  assert.ok(Array.isArray(minimize) && minimize.length === 12, 'Expected 12 native minimize input samples');
  const results = {};
  const signals = [];

  for (const pane of panes) {
    results[pane] = {};
    for (const direction of directions) {
      const samples = laps.map(lap => {
        const name = pane + lap;
        const phase = name + '-' + suffix[direction];
        const found = resize.filter(row => row.phase === phase);
        assert.equal(found.length, 1, phase + ': missing or duplicate resize sample');
        const row = found[0];
        assert.equal(row.guardObserved, false, phase + ': unexpected screenshot cover');
        assert.equal(row.prepareLeadMs, null, phase + ': unexpected Restore preparation');
        assert.equal(row.intendedInput, direction === 'restore' ? 'quick-restore' : 'maximize');
        assert.ok(monotonic([row.inputToIpcMs, row.inputToNativeGeometryMs, row.inputToLivePaintMs]),
          phase + ': missing or inconsistent physical click, geometry or displayed paint witness');
        assert.ok(numeric(row.paintSampleSpanMs) && row.paintSampleSpanMs >= 0, phase + ': missing screen-grab bracket');
        const matches = captions.filter(record => record.pane === name && record.maximized === (direction === 'maximize'));
        assert.ok(matches.length > 0, phase + ': no settled caption hit-test');
        for (const caption of matches) {
          assert.deepEqual(caption.controls, [true, true, true], phase + ': clipped or unreachable caption controls');
          assert.ok(Array.isArray(caption.size) && caption.size.length === 4 && caption.size.every(n => numeric(n) && n > 0));
        }
        return row;
      });
      const paint = samples.map(row => row.inputToLivePaintMs);
      const input = samples.map(row => row.inputToIpcMs);
      results[pane][direction] = {
        observations: samples.length,
        // Measured completion of the first matching desktop screen grab. The
        // actual paint can have occurred earlier, between samples.
        sampledLivePaintMedianMs: median(paint), sampledLivePaintMaxMs: Math.max(...paint),
        inputToNativeGeometryMedianMs: median(samples.map(row => row.inputToNativeGeometryMs)),
        inputToIpcMedianMs: median(input), inputToIpcMaxMs: Math.max(...input),
        largestScreenGrabMs: Math.max(...samples.map(row => row.paintSampleSpanMs)),
      };
    }
    const minimized = laps.map(lap => {
      const phase = pane + lap + '-05-minimize-windowed';
      const found = minimize.filter(row => row.phase === phase);
      assert.equal(found.length, 1, phase + ': missing or duplicate physical Minimise sample');
      assert.ok(monotonic([found[0].inputToIpcMs,found[0].inputToIconicMs]), phase + ': missing or inconsistent Minimise timing');
      return found[0].inputToIconicMs;
    });
    results[pane].minimize = { inputToIconicMedianMs: median(minimized), inputToIconicMaxMs: Math.max(...minimized) };
  }

  for (const pane of targets) {
    for (const direction of directions) {
      const mine = results[pane][direction];
      const baseline = Math.max(...controls.map(control => results[control][direction].sampledLivePaintMedianMs));
      mine.medianAboveSlowerControlMs = ms(mine.sampledLivePaintMedianMs - baseline);
      if (mine.medianAboveSlowerControlMs > 75 || mine.inputToIpcMedianMs > 100)
        signals.push(pane + ' ' + direction + ': check a repeatable live-paint or input lag against Music/Reader');
    }
    if (results[pane].minimize.inputToIconicMedianMs > 150) signals.push(pane + ': slow physical Minimise response');
  }

  assert.ok(Array.isArray(scroll) && scroll.length === 6, 'Expected 3 windowed scroll runs per Watch page');
  const scrollResults = targets.flatMap(pane => [0,1,2].map(lap => {
    const found = scroll.filter(run => run.pane === pane && run.lap === lap);
    const label = pane + ' scroll lap ' + (lap + 1);
    assert.equal(found.length,1,label + ': missing or duplicate run');
    const { wheel, frames, moved, visibility, viewport } = found[0];
    assert.equal(visibility, 'visible', label + ': renderer was not visible');
    assert.ok(Array.isArray(viewport) && viewport.length === 2 && viewport.every(n => numeric(n) && n > 0), label + ': missing viewport');
    assert.ok(monotonic(wheel) && wheel.length >= 30 && wheel.at(-1) - wheel[0] >= 1000,
      label + ': missing sustained wheel input');
    assert.ok(monotonic(frames) && Array.isArray(moved) && monotonic(moved.map(row => row.at)) &&
      moved.every(row => numeric(row.top)), label + ': invalid frame or scroll positions');
    const activeMovement = moved.filter(row => row.at >= wheel[0] && row.at <= wheel.at(-1));
    const [first, last] = [activeMovement[0]?.at, activeMovement.at(-1)?.at];
    const distance = Math.max(...activeMovement.map(row => row.top)) - Math.min(...activeMovement.map(row => row.top));
    assert.ok(activeMovement.length >= 15 && last - first >= 850 && distance >= 240,
      label + ': no sustained content movement; a static or blocked page must not pass');
    const activeFrames = frames.filter(at => at >= first && at <= last);
    assert.ok(activeFrames.length >= 2, label + ': no frame cadence evidence');
    const frameMs = activeFrames.slice(1).map((at,i) => at - activeFrames[i]);
    return { pane, lap:lap+1, activeMs:ms(last-first), wheelEvents:wheel.length, distancePx:ms(distance),
      intervals:frameMs.length, p95FrameIntervalMs:p95(frameMs), maxFrameIntervalMs:ms(Math.max(...frameMs)),
      over20Ms:frameMs.filter(interval => interval > 20).length, over33Ms:frameMs.filter(interval => interval > 33.4).length };
  }));

  return {
    manifest,
    nativeResize: { results, signals, captionHitChecks:captions.length,
      requiresCaptionCropReview:true,
      note:'Paint numbers are screen-grab upper bounds; settled hit tests do not rule out transient clips. Inspect full-size caption contacts.' },
    rendererScroll: {results:scrollResults, note:'Windows WebView2 requestAnimationFrame intervals during fixture scrolling, not compositor presents or a live-account/long-session result.'},
    liveDevice: 'Not measured by this harness.',
  };
}

async function main(directory) {
  assert.ok(directory, 'Usage: node watch-standard-resize-benchmark.mjs <Windows replay directory>');
  const read = async name => JSON.parse((await readFile(join(directory,name),'utf8')).replace(/^\uFEFF/,''));
  await readFile(join(directory,'done.txt'),'utf8').then(done => assert.equal(done.trim(),'pass','Native exercise did not finish'));
  const [manifest,resize,captions,scroll,minimize] = await Promise.all([
    read('benchmark-manifest.json'),read('resize-transition-timing.json'),
    read('caption-checks.json'),read('renderer-scroll-timing.json'),read('minimize-timing.json'),
  ]);
  const result = report({manifest,resize,captions,scroll,minimize});
  console.log(JSON.stringify(result,null,2));
  if (result.nativeResize.signals.length) process.exitCode = 2;
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  await main(process.argv[2]);
}
