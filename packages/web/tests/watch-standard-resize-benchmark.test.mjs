import assert from 'node:assert/strict';
import test from 'node:test';
import { report } from './watch-standard-resize-benchmark.mjs';

function example() {
  const cases = ['movies-home','movies-discover','music-discover','reader-library']
    .flatMap(pane => ['', '-repeat-1', '-repeat-2'].map(lap => pane + lap));
  const resize = cases.flatMap(pane => ['maximize','restore'].map(direction => ({
    phase:pane + (direction === 'maximize' ? '-01-maximize' : '-04-restore-windowed'),
    intendedInput:direction === 'maximize' ? 'maximize' : 'quick-restore',
    prepareLeadMs:null, guardObserved:false, inputToIpcMs:4, inputToNativeGeometryMs:32,
    inputToLivePaintMs:65, paintSampleSpanMs:9,
  })));
  const captions = cases.flatMap(pane => [false,true].map(maximized => ({
    pane,maximized,controls:[true,true,true],size:maximized?[1920,1040,1920,1040]:[1090,738,1920,1040],
  })));
  const minimize = cases.map(pane => ({
    phase:pane+'-05-minimize-windowed',inputToIpcMs:4,inputToIconicMs:54,
  }));
  const seq = (count, change) => Array.from({length:count},(_,i) => i*change);
  const scroll = ['movies-home','movies-discover'].flatMap(pane => [0,1,2].map(lap => ({
    pane,lap,visibility:'visible',viewport:[1090,738],
    frames:seq(300,16),wheel:seq(42,40).map(at => at+1000),
    moved:seq(42,40).map((at,i) => ({at:at+1010,top:Math.min(i,41-i)*28})),
  })));
  const manifest = {schema:1,evidence:'windows-webview2-fixture',platform:'Microsoft Windows NT 10.0.26100.0',
    captures:'CopyFromScreen',sourceRevision:'a'.repeat(40),exeSha256:'F'.repeat(64),windowDpi:96,
    restored:[1090,738],maximized:[1920,1040],workArea:[0,0,1920,1040]};
  return {manifest,resize,captions,scroll,minimize};
}

test('reports separate native and renderer measurements, excluding idle frames', () => {
  const data = example();
  data.scroll[0].frames = [0, 900, ...data.scroll[0].frames.filter(at => at >= 1000 && at <= 2700), 5000];
  const result = report(data);
  assert.equal(result.nativeResize.results['movies-home'].restore.sampledLivePaintMedianMs,65);
  assert.equal(result.nativeResize.results['movies-discover'].minimize.inputToIconicMedianMs,54);
  assert.equal(result.rendererScroll.results[0].maxFrameIntervalMs,16);
  assert.equal(result.nativeResize.requiresCaptionCropReview,true);
  assert.equal(result.liveDevice,'Not measured by this harness.');
  assert.deepEqual(result.nativeResize.signals,[]);
});

test('missing paint, covered paint and prepare calls cannot produce a green result', () => {
  for (const [field, value, message] of [
    ['inputToLivePaintMs',null,/paint witness/],['guardObserved',true,/frame|screenshot cover/],
    ['prepareLeadMs',54,/preparation/],
  ]) {
    const data = example();
    data.resize[0][field] = value;
    assert.throws(() => report(data),message);
  }
  const data = example();
  data.resize[0].phase = data.resize[1].phase;
  assert.throws(() => report(data),/missing or duplicate/);
});

test('clipped captions, invalid platform and stationary scroll fail closed', () => {
  const clipped = example();
  clipped.captions[0].controls[2] = false;
  assert.throws(() => report(clipped),/clipped or unreachable/);
  const browser = example();
  browser.manifest.evidence = 'chromium-fixture';
  assert.throws(() => report(browser),/Do not mix/);
  const still = example();
  still.scroll[0].moved.forEach(event => { event.top = 0; });
  assert.throws(() => report(still),/no sustained content movement/);
});

test('a late native handoff and a slow Minimise are recorded independently', () => {
  const data = example();
  for (const row of data.resize) {
    if (row.phase.startsWith('movies-home') && row.phase.endsWith('-04-restore-windowed')) row.inputToLivePaintMs = 390;
  }
  for (const row of data.minimize) {
    if (row.phase.startsWith('movies-discover')) row.inputToIconicMs = 200;
  }
  const result = report(data);
  assert.deepEqual(result.nativeResize.signals.map(signal => signal.split(':')[0]), ['movies-home restore','movies-discover']);
});
