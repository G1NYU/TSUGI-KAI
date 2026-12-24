import assert from 'node:assert/strict';

// Keep the fixture aspect ratio and one URL per poster. Never resize the hero.
export async function resizeFixture(page, art, height) {
  const data = await page.evaluate(async ({ src, height }) => {
    const img = new Image();
    img.src = src;
    await img.decode();
    const canvas = document.createElement('canvas');
    canvas.height = height;
    canvas.width = Math.round(img.naturalWidth * height / img.naturalHeight);
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img, 0, 0, canvas.width, height);
    return canvas.toDataURL('image/webp', .94);
  }, { src: 'data:image/webp;base64,' + art.toString('base64'), height });
  assert.ok(data.startsWith('data:image/webp;base64,'));
  return Buffer.from(data.split(',')[1], 'base64');
}

function hotStacks({ nodes, samples }) {
  const parents = new Map();
  const frames = new Map();
  for (const { id, callFrame, children } of nodes) {
    for (const child of children ?? []) parents.set(child, id);
    const { functionName, url, lineNumber, columnNumber } = callFrame;
    // Only print local module paths, never query strings or inline script URLs.
    const path = url.startsWith('http://127.0.0.1:4179/') ? new URL(url).pathname : '';
    frames.set(id, [functionName, path, lineNumber + 1, columnNumber + 1]);
  }
  const counts = new Map();
  for (const id of samples) counts.set(id, (counts.get(id) ?? 0) + 1);
  return [...counts].filter(([id]) => frames.get(id)[0] !== '(idle)')
    .sort((a, b) => b[1] - a[1]).slice(0, 8).map(([id, hits]) => {
      const stack = [];
      while (id && stack.length < 10) {
        stack.push(frames.get(id));
        id = parents.get(id);
      }
      return { hits, stack };
    });
}

export async function profileScroll(page, cdp, shelf, order, phase) {
  const distance = 6000;
  const duration = 2500;
  const wheel = phase.startsWith('wheel');
  const paced = phase.endsWith('-paced');
  const dispatch = [], sent = [], trace = {};
  const collect = ({ value }) => {
    for (const { name, ph, dur } of value) {
      if (ph !== 'X' || !['Paint', 'RasterTask', 'Layout', 'UpdateLayoutTree',
        'CompositeLayers', 'DrawFrame', 'Commit', 'EventDispatch',
        'LayerTreeHostImpl::PrepareToDraw', 'Display::DrawAndSwap', 'TileManager::PrepareTiles',
        'LayerTreeHostImpl::DrawLayers', 'RasterBufferProvider::PlaybackToMemory',
        'ProxyMain::BeginMainFrame', 'SubmitCompositorFrame', 'GPUTask'].includes(name)) continue;
      const bucket = trace[name] ??= { count: 0, totalUs: 0, maxUs: 0 };
      bucket.count++;
      bucket.totalUs += dur;
      bucket.maxUs = Math.max(bucket.maxUs, dur);
    }
  };
  const root = await shelf.evaluateHandle(node => {
    node.scrollIntoView({ block: 'start', behavior: 'instant' });
    let parent = node.parentElement;
    while (parent && !(parent.scrollHeight > parent.clientHeight + 1 &&
      /^(auto|scroll)$/.test(getComputedStyle(parent).overflowY))) parent = parent.parentElement;
    return parent ?? document.scrollingElement;
  });
  const box = await root.boundingBox();
  assert.ok(box);
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.waitForTimeout(600);
  await cdp.send('Profiler.enable');
  try {
    if (wheel) {
      cdp.on('Tracing.dataCollected', collect);
      await cdp.send('Tracing.start', { categories: 'devtools.timeline,disabled-by-default-devtools.timeline,disabled-by-default-devtools.timeline.frame,cc,viz,benchmark,gpu',
        transferMode: 'ReportEvents' });
    }
    await cdp.send('Profiler.start');
    await root.evaluate((el, { distance, duration, wheel }) => {
      const start = el.scrollTop;
      if (el.scrollHeight - el.clientHeight - start < distance) throw Error('Short Home range');
      const gaps = [], events = [], movement = [];
      let position = start, delta = 0;
      const draws = { count: 0, totalMs: 0, maxMs: 0, duringScroll: 0 };
      const originalDraw = CanvasRenderingContext2D.prototype.drawImage;
      if (!wheel) CanvasRenderingContext2D.prototype.drawImage = function (...args) {
        if (!this.canvas.hasAttribute('data-catalogue-preview')) return originalDraw.apply(this, args);
        const at = performance.now();
        const result = originalDraw.apply(this, args);
        const cost = performance.now() - at;
        draws.count++;
        draws.totalMs += cost;
        draws.maxMs = Math.max(draws.maxMs, cost);
        if (last !== undefined && !window.__homePassDone) draws.duringScroll++;
        return result;
      };
      const record = event => {
        events.push(performance.now());
        delta += event.deltaY;
      };
      if (wheel) window.addEventListener('wheel', record, { capture: true, passive: true });
      let last, frame;
      const began = performance.now();
      function tick(now) {
        if (last !== undefined) gaps.push(now - last);
        last = now;
        if (wheel && el.scrollTop !== position) {
          position = el.scrollTop;
          movement.push(now);
        }
        const progress = Math.max(0, Math.min(1, (now - began) / duration));
        if (!wheel) el.scrollTop = start + distance * progress;
        if (wheel || progress < 1) frame = requestAnimationFrame(tick);
        else window.__homePassDone = true;
      }
      window.__homePassDone = false;
      window.__homeWheelDone = () => Math.abs(delta - distance) <= 4 &&
        Math.abs(position - start - distance) <= 4;
      window.__finishHomePass = () => {
        cancelAnimationFrame(frame);
        window.removeEventListener('wheel', record, true);
        if (!wheel) CanvasRenderingContext2D.prototype.drawImage = originalDraw;
        return { draws, events, movement, delta, moved: el.scrollTop - start, elapsed: last - began, frames: gaps.length,
          over32ms: gaps.filter(ms => ms > 32).length, maxGap: Math.max(0, ...gaps) };
      };
      frame = requestAnimationFrame(tick);
    }, { distance, duration, wheel });
    if (wheel) {
      const began = performance.now();
      const pending = [];
      for (let i = 0; i < 75; i++) {
        const delay = began + i * duration / 75 - performance.now();
        if (delay > 0) await page.waitForTimeout(delay);
        const at = performance.now();
        sent.push(at);
        const command = page.mouse.wheel(0, distance / 75).then(() => dispatch.push(performance.now() - at));
        if (paced) pending.push(command);
        else await command;
      }
      await Promise.all(pending);
      // Driver acknowledgments can precede both wheel delivery and presentation.
      // Keep late movement in the measured interval and reject incomplete passes.
      await page.waitForTimeout(250);
      await page.waitForFunction(() => window.__homeWheelDone(), null, { timeout: 6000 });
    } else {
      await page.waitForFunction(() => window.__homePassDone);
    }
    const { events, movement, delta, ...result } = await page.evaluate(() => window.__finishHomePass());
    const { profile } = await cdp.send('Profiler.stop');
    if (wheel) {
      const completed = new Promise(resolve => cdp.once('Tracing.tracingComplete', resolve));
      await cdp.send('Tracing.end');
      await completed;
      const stats = values => {
        const sorted = [...values].sort((a, b) => a - b);
        return { p50: sorted[Math.floor(sorted.length / 2)], p95: sorted[Math.floor(sorted.length * .95)],
          max: sorted.at(-1) };
      };
      const spacing = times => ({ count: times.length, span: times.at(-1) - times[0],
        ...stats(times.slice(1).map((time, i) => time - times[i])) });
      console.log('HOME_WHEEL', JSON.stringify({ order, phase, width: page.viewportSize().width,
        sent: spacing(sent), dispatchMs: stats(dispatch), received: spacing(events), delta,
        movement: spacing(movement), trace }));
      assert.ok(events.length && movement.length, 'No browser wheel or movement samples');
    }
    console.log('HOME_PROFILE', JSON.stringify({ order, phase, width: page.viewportSize().width,
      ...result, samples: profile.samples.length, hot: hotStacks(profile) }));
    assert.ok(result.frames > 0 && Math.abs(result.moved - distance) <= 4, 'Incomplete Home pass');
  } finally {
    if (wheel) cdp.off('Tracing.dataCollected', collect);
    await cdp.send('Profiler.disable');
    await root.dispose();
  }
  if (phase === 'wheel') {
    await profileScroll(page, cdp, shelf, order, 'wheel-paced');
    if (page.viewportSize().width === 2048) {
      // Remove only artwork paint in this page. Keep decoded images and card layout.
      const selector = '[data-ui="watch-catalogue-shelf"] [data-ui="poster-card"] [data-ui="artwork"]';
      const measurement = () => page.evaluate(selector => {
        const images = [...document.querySelectorAll(selector)];
        const card = document.querySelector('[data-ui="watch-catalogue-shelf"] [data-ui="poster-card"]');
        return { count: images.length, visible: images.filter(img => getComputedStyle(img).display !== 'none' && getComputedStyle(img).visibility !== 'hidden').length,
          size: [card.offsetWidth, card.offsetHeight] };
      }, selector);
      const before = await measurement();
      assert.ok(before.visible > 0);
      const dimensions = await page.evaluate(selector => {
        const sizes = new Set();
        for (const img of document.querySelectorAll(selector)) {
          if (img.naturalWidth && (getComputedStyle(img).visibility !== 'hidden' || (img.nextElementSibling?.matches('canvas[data-catalogue-preview]') && getComputedStyle(img.nextElementSibling).display !== 'none'))) {
            sizes.add([img.naturalWidth, img.naturalHeight, img.offsetWidth, img.offsetHeight].join('x'));
          }
        }
        return [...sizes];
      }, selector);
      console.log('HOME_DIMENSIONS', JSON.stringify({ order, before, dimensions }));
      assert.ok(dimensions.length);
      const target = order.match(/-(270|540)h$/);
      if (target) assert.ok(dimensions.every(size => size.split('x')[1] === target[1]));
      const card = '[data-ui="watch-catalogue-shelf"] [data-ui="poster-card"]';
      const plain = await page.addStyleTag({ content: [card, card+' *', card+' *::before', card+' *::after'].join(',') +
        ' { filter:none!important; backdrop-filter:none!important; box-shadow:none!important; text-shadow:none!important; mask-image:none!important; mix-blend-mode:normal!important; transition:none!important; animation:none!important; }' });
      try {
        const simplified = await measurement();
        assert.deepEqual(simplified.size, before.size);
        assert.equal(simplified.visible, before.visible);
        await profileScroll(page, cdp, shelf, order, 'wheel-no-effects-paced');
      } finally {
        await plain.evaluate(node => node.remove());
      }
      await profileScroll(page, cdp, shelf, order, 'wheel-effects-restored-paced');
      if (target) return;
      const style = await page.addStyleTag({ content: selector + ' { visibility: hidden !important; }' });
      try {
        const hidden = await measurement();
        assert.equal(hidden.visible, 0);
        assert.ok(hidden.count > 0);
        assert.deepEqual(hidden.size, before.size);
        console.log('HOME_ART_CONTROL', JSON.stringify({ order, before, hidden }));
        await profileScroll(page, cdp, shelf, order, 'wheel-hidden-art-paced');
      } finally {
        await style.evaluate(node => node.remove());
      }
      assert.ok((await measurement()).visible > 0);
      await profileScroll(page, cdp, shelf, order, 'wheel-restored-art-paced');
    }
    const control = await page.context().browser().newPage({ viewport: page.viewportSize(), reducedMotion: "reduce" });
    try {
      await control.setContent('<style>body{margin:0}main{overflow:auto;height:100vh}section{height:10000px;background:repeating-linear-gradient(#eee,#fff 80px)}</style><main><section></section></main>');
      const session = await control.context().newCDPSession(control);
      for (const mode of ['wheel-control', 'wheel-control-paced']) {
        await profileScroll(control, session, control.locator('section'), order, mode);
      }
    } finally {
      await control.close();
      await page.bringToFront();
    }
  }
}

// Start before the existing shelf checks have advanced pagination.
export async function profileFirstVisit(page, shelf, order, mode) {
  const cdp = await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metrics = async () => Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(m => [m.name, m.value]));
  try {
    for (const phase of ['first', 'repeat']) {
      if (phase === 'repeat') {
        await shelf.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
        await page.waitForTimeout(1200);
      }
      const before = await metrics();
      const result = await shelf.evaluate(async el => {
        let root = el.parentElement;
        while (root && !(root.scrollHeight > root.clientHeight + 1 &&
          /^(auto|scroll)$/.test(getComputedStyle(root).overflowY))) root = root.parentElement;
        root ??= document.scrollingElement;
        const inventory = () => {
          const shelves = [...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')]
            .filter(row => row.textContent.includes('Fixture shelf '));
          const images = shelves.flatMap(row => [...row.querySelectorAll('img[data-ui="artwork"]')]);
          return { rows: shelves.length, images: images.length, decoded: images.filter(img => img.naturalWidth).length };
        };
        const initial = inventory();
        const writes = {};
        const observer = new MutationObserver(records => {
          for (const {target,attributeName} of records) {
            const scope = target.closest('[data-ui="watch-catalogue-shelf"]') ? 'shelf' : target.tagName;
            const key = scope + '/' + attributeName;
            writes[key] = (writes[key] ?? 0) + 1;
          }
        });
        observer.observe(document.documentElement,{subtree:true,attributes:true,attributeFilter:['class','style']});
        const start = root.scrollTop;
        const gaps = [];
        let loads = 0, clamped = 0;
        const loaded = event => {
          if (event.target.matches?.('[data-ui="watch-catalogue-shelf"] img[data-ui="artwork"]')) loads++;
        };
        document.addEventListener('load', loaded, true);
        // The viewport can reach the last loaded row before pagination finishes.
        // Include that wait and retry the same target, never compare partial paths.
        const began = performance.now();
        await new Promise(resolve => {
          let last;
          function tick(now) {
            if (last !== undefined) gaps.push(now - last);
            last = now;
            const elapsed = now - began;
            const progress = Math.max(0, Math.min(1, elapsed / 2500));
            const target = start + progress * 6000;
            root.scrollTop = target;
            const blocked = root.scrollTop < target - 4;
            if (blocked) clamped++;
            if ((progress === 1 && !blocked) || elapsed > 10000) resolve();
            else requestAnimationFrame(tick);
          }
          requestAnimationFrame(tick);
        });
        const elapsedMs = Math.round(performance.now() - began);
        document.removeEventListener('load', loaded, true);
        observer.disconnect();
        const pitch = el.nextElementSibling?.getBoundingClientRect().top - el.getBoundingClientRect().top;
        return { elapsedMs, writes, pitch, initial, final: inventory(), loads, clamped, moved: root.scrollTop - start,
          frames: gaps.length, slow: gaps.filter(ms => ms > 32).length, max: Math.round(Math.max(...gaps)) };
      });
      const after = await metrics();
      const ms = Object.fromEntries(['LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration']
        .map(key => [key, Math.round((after[key] - before[key]) * 1000)]));
      ms.recalculations = after.RecalcStyleCount - before.RecalcStyleCount;
      console.log('HOME_VISIT', JSON.stringify({ order, mode, phase, ...result, ms }));
      assert.ok(result.frames > 0 && Math.abs(result.moved - 6000) <= 4, 'Incomplete first-visit path');
      assert.ok(result.final.rows > result.initial.rows || phase === 'repeat', 'Expected catalogue pagination');
      if (mode === 'pending') assert.equal(result.final.decoded, 0, 'No fixture posters may load during the delayed pass');
      if (mode === 'normal' && phase === 'first') {
        // Fast traversal can legitimately skip every intermediate shelf.
        // Require decoded artwork in the landing viewport once movement stops.
        await page.waitForFunction(() => [...document.querySelectorAll('[data-ui="watch-catalogue-shelf"]')].some(row => {
          const box = row.getBoundingClientRect();
          return box.top >= 0 && box.bottom <= innerHeight && row.querySelector('img[data-ui="artwork"]')?.naturalWidth > 0;
        }), null, { timeout: 8000 });
      }
    }
  } finally {
    await cdp.detach();
  }
}

// Exercise only a disposable probe inside a populated shelf after the timed passes.
// A layout read after each change includes the cost of resolving pending styles.
export async function measurePosterMutations(page, first, order, mode) {
  await first.evaluate(el => el.scrollIntoView({ block: 'start', behavior: 'instant' }));
  await page.waitForTimeout(2000);
  const timings = await first.evaluate(row => {
    const parent = row.querySelector('[data-ui="poster-card-image"]');
    const probe = document.createElement('canvas');
    probe.width = probe.height = 1;
    parent.append(probe);
    const child = document.createElement('img');
    const results = {};
    const tests = {
      display: on => { probe.style.display = on ? 'none' : 'block'; },
      style: on => { probe.style.visibility = on ? 'hidden' : ''; },
      hidden: on => { probe.hidden = on; },
      role: on => on ? probe.setAttribute('role','img') : probe.removeAttribute('role'),
      aria: on => on ? probe.setAttribute('aria-hidden','true') : probe.removeAttribute('aria-hidden'),
      label: on => on ? probe.setAttribute('aria-label','fixture') : probe.removeAttribute('aria-label'),
      ui: on => on ? probe.setAttribute('data-ui','artwork') : probe.removeAttribute('data-ui'),
      className: on => { probe.className = on ? 'opacity-100' : 'opacity-0'; },
      pixels: on => { probe.width = on ? 2 : 1; },
      child: on => on ? parent.append(child) : child.remove(),
    };
    try {
      for (const [name, change] of Object.entries(tests)) {
        const times = [];
        for (let i = 0; i < 8; i++) {
          const start = performance.now();
          change(i % 2 === 0);
          void parent.offsetHeight;
          times.push(performance.now() - start);
        }
        results[name] = times.slice(2).sort((a,b) => a-b).map(t => Math.round(t*10)/10);
      }
    } finally {
      child.remove();
      probe.remove();
    }
    return results;
  });
  console.log('HOME_MUTATIONS', JSON.stringify({ order, mode, timings }));
}
