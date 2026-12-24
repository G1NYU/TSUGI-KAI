import assert from 'node:assert/strict';
import { arch, cpus, platform, release, totalmem } from 'node:os';

const areas = {
  video: '[data-page="home"]:not([inert]) [data-ui="home-rows"]',
  music: '[data-page="music"]',
  read: '[data-page="read"]',
  vault: '[data-page="vault"]',
};
const readyContent = {
  video: '[data-slide="0"][data-details] [data-ui="hero-title"]',
  music: '[data-page="music"] .tsugi-catalog-lane',
  read: '[data-page="read"] .tsugi-manga-card',
  vault: '[data-page="vault"] [data-vault-job-id^="vault-performance-download-"]',
};
const round = value => Math.round(value * 100) / 100;
const total = values => values.reduce((sum, value) => sum + value, 0);
function stats(values) {
  if (!values.length) return null;
  const ordered = [...values].sort((a, b) => a - b);
  const at = p => round(ordered[Math.max(0, Math.ceil(ordered.length * p) - 1)]);
  return { n: ordered.length, p50: at(.5), p95: at(.95), max: at(1) };
}
const counters = [
  'Nodes', 'Documents', 'JSEventListeners', 'JSHeapUsedSize', 'LayoutCount',
  'RecalcStyleCount', 'LayoutDuration', 'RecalcStyleDuration', 'ScriptDuration', 'TaskDuration',
];

async function browserMetrics(cdp) {
  const { metrics } = await cdp.send('Performance.getMetrics');
  return Object.fromEntries(metrics.filter(metric => counters.includes(metric.name))
    .map(({ name, value }) => [name, value]));
}
function delta(before, after) {
  return Object.fromEntries(Object.entries(after).filter(([key]) => key in before)
    .map(([key, value]) => key.endsWith('Duration')
      ? [key + 'Ms', round((value - before[key]) * 1000)]
      : [key, round(value - before[key])]));
}
const line = (kind, data) => console.log(kind, JSON.stringify(data));

async function setupObserver(page) {
  return page.evaluate(() => {
    const tasks = [];
    const observer = PerformanceObserver.supportedEntryTypes.includes('longtask')
      ? new PerformanceObserver(entries => tasks.push(...entries.getEntries().map(({ startTime, duration }) => ({ startTime, duration }))))
      : null;
    observer?.observe({ type: 'longtask', buffered: true });
    window.__tsugiPerfAudit = { tasks, observer };
    return Boolean(observer);
  });
}

async function sampleScroll(page, cdp, area) {
  const selector = areas[area];
  const target = await page.evaluateHandle(selector => {
    const main = document.querySelector(selector);
    if (!main) return null;
    const roots = new Set([document.scrollingElement, main, ...main.querySelectorAll('*')]);
    for (let parent = main.parentElement; parent; parent = parent.parentElement) roots.add(parent);
    const candidates = [...roots].filter(el => {
      if (!el || el.clientWidth < 220 || el.clientHeight < 150 || el.scrollHeight - el.clientHeight < 60) return false;
      const r = el.getBoundingClientRect();
      return r.right > 0 && r.bottom > 0 && r.left < innerWidth && r.top < innerHeight &&
        (el === document.scrollingElement || /^(auto|scroll)$/.test(getComputedStyle(el).overflowY));
    });
    candidates.sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight);
    return candidates[0] ?? null;
  }, selector);
  try {
    const location = await target.evaluate(el => {
      if (!el) return null;
      el.scrollTo({ top: 0, behavior: 'instant' });
      const { left, top, right, bottom } = el.getBoundingClientRect();
      return {
        x: (Math.max(0, left) + Math.min(innerWidth, right)) / 2,
        y: (Math.max(0, top) + Math.min(innerHeight, bottom)) / 2,
        distance: Math.min(660, el.scrollHeight - el.clientHeight),
      };
    });
    if (!location) return { available: false, reason: 'fixture has no meaningful scroll range' };
    await page.mouse.move(location.x, location.y);
    const before = await browserMetrics(cdp);
    await target.evaluate(el => {
      const probe = window.__tsugiPerfAudit;
      const start = performance.now(), gaps = [], positions = [];
      probe.lastWheel = null;
      let frame, last;
      const firstOffset = el.scrollTop;
      function tick(now) {
        if (last !== undefined) gaps.push(now - last);
        last = now;
        positions.push(el.scrollTop);
        if (now - start < 1000 || (now - start < 2200 && (probe.lastWheel === null || now - probe.lastWheel < 200))) frame = requestAnimationFrame(tick);
        else probe.scroll = { from: start, to: now, gaps, moved: Math.max(...positions) - firstOffset };
      }
      probe.scroll = null;
      frame = requestAnimationFrame(tick);
      probe.stopScroll = () => cancelAnimationFrame(frame);
    });
    for (let i = 0; i < 10; i++) {
      await page.mouse.wheel(0, Math.max(6, Math.floor(location.distance / 10)));
      await page.waitForTimeout(35);
    }
    await page.evaluate(() => { window.__tsugiPerfAudit.lastWheel = performance.now(); });
    await page.waitForFunction(() => window.__tsugiPerfAudit.scroll !== null);
    const raw = await page.evaluate(() => {
      const audit = window.__tsugiPerfAudit;
      const { from, to } = audit.scroll;
      return { ...audit.scroll, tasks: audit.tasks.filter(task => task.startTime >= from && task.startTime <= to).map(task => task.duration) };
    });
    const after = await browserMetrics(cdp);
    return {
      available: true, wheelEvents: 10, sampledMs: round(raw.to - raw.from), movedCssPx: round(raw.moved), valid: raw.moved >= Math.min(40, location.distance - 5),
      framesMs: stats(raw.gaps), over32ms: raw.gaps.filter(gap => gap > 32).length,
      longTasksMs: { count: raw.tasks.length, sum: round(total(raw.tasks)), max: round(Math.max(0, ...raw.tasks)) },
      cdp: delta(before, after),
    };
  } finally { await target.dispose(); }
}

async function measureSwitch(page, cdp, from, to) {
  const next = page.locator(`[data-ui="tsugi-desktop-rail"][data-area="${from}"]:visible`).last()
    .locator(`.tsugi-rail-media > button[data-name="${to}"]`);
  await next.scrollIntoViewIfNeeded();
  const before = await browserMetrics(cdp);
  await next.evaluate((button, selector) => {
    const probe = window.__tsugiPerfAudit;
    probe.nav = null;
    button.addEventListener('click', event => {
      const start = performance.now();
      const entered = () => {
        const node = document.querySelector(selector);
        return node && node.getClientRects().length && getComputedStyle(node).visibility === 'visible';
      };
      // The second rAF is a rendering opportunity estimate, not pixel or native HWND latency.
      const inspect = () => {
        if (entered()) requestAnimationFrame(() => { probe.nav = { start, ready: performance.now(), trusted: event.isTrusted }; });
        else if (performance.now() - start < 12_000) requestAnimationFrame(inspect);
      };
      requestAnimationFrame(inspect);
    }, { capture: true, once: true });
  }, areas[to]);
  await next.click();
  await page.waitForFunction(() => window.__tsugiPerfAudit.nav !== null, null, { timeout: 12_000 });
  await page.locator(areas[to]).first().waitFor({ state: 'visible' });
  const result = await page.evaluate(() => {
    const audit = window.__tsugiPerfAudit;
    const { start, ready, trusted } = audit.nav;
    const tasks = audit.tasks.filter(task => task.startTime >= start && task.startTime <= ready).map(task => task.duration);
    return { ms: ready - start, trusted, tasks };
  });
  assert.equal(result.trusted, true, 'uses actual browser pointer input');
  return { ms: round(result.ms), longTasksMs: { count: result.tasks.length, sum: round(total(result.tasks)) }, cdp: delta(before, await browserMetrics(cdp)) };
}

async function retainedMetrics(cdp) {
  await cdp.send('HeapProfiler.collectGarbage');
  const [dom, heap] = await Promise.all([cdp.send('Memory.getDOMCounters'), cdp.send('Runtime.getHeapUsage')]);
  return { ...dom, usedHeapBytes: heap.usedSize };
}

export async function collectAppPerformance({ page, width, height, browserVersion }) {
  assert.equal(new URL(page.url()).hostname, '127.0.0.1', 'audit uses synthetic local renderer only');
  const cdp = await page.context().newCDPSession(page);
  try {
    await cdp.send('Performance.enable');
    const longTaskSupported = await setupObserver(page);
    const startupMs = await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve(performance.now())))));
    line('APP_PERF_ENV', { width, height, browserVersion, narrowFirst: process.env.TSUGI_APP_PERF_ORDER === 'narrow-first', mode: process.env.TSUGI_APP_PERF_RENDERER || 'unspecified',
      platform: platform(), arch: arch(), osRelease: release(), cpus: cpus().length, memoryMiB: Math.round(totalmem() / 1024 ** 2),
      longTaskSupported, reducedMotion: await page.evaluate(() => matchMedia('(prefers-reduced-motion: reduce)').matches),
      loadToVerifiedAioReadyMs: round(startupMs), revision: process.env.TSUGI_APP_PERF_REVISION ?? null });

    const loops = [1, 2, 3, 4], transitions = [], memory = [];
    const routes = ['video', 'music', 'read', 'vault', 'video'];
    for (const loop of loops) {
      for (let i = 1; i < routes.length; i++) {
        const from = routes[i - 1], to = routes[i];
        const move = await measureSwitch(page, cdp, from, to);
        const row = { width, loop, firstRoundTrip: loop === 1, from, to, ...move };
        transitions.push(row);
        line('APP_PERF_NAV', row);
        // Await fixture content before loading the scroll path. Navigation
        // samples above are deliberately view-visible, not all-data-ready.
        await page.locator(readyContent[to]).first().waitFor({ state: 'visible', timeout: 15_000 });
        await page.waitForTimeout(180);
        if (loop <= 3) line('APP_PERF_SCROLL', { width, loop, area: to, ...await sampleScroll(page, cdp, to) });
      }
      await page.waitForTimeout(220);
      const retained = await retainedMetrics(cdp);
      memory.push({ loop, ...retained });
      line('APP_PERF_RETAINED', { width, loop, ...retained });
    }
    for (let i = 1; i < routes.length; i++) {
      const from = routes[i - 1], to = routes[i];
      line('APP_PERF_NAV_SUMMARY', { width, from, to,
        firstMs: transitions.find(row => row.from === from && row.to === to).ms,
        warmMs: stats(transitions.filter(row => row.from === from && row.to === to && !row.firstRoundTrip).map(row => row.ms)),
      });
    }
    line('APP_PERF_RETAINED_SUMMARY', { width, afterFirstRoundTrip: memory[0], afterLastRoundTrip: memory.at(-1), note: 'post-GC diagnostic, not a proof of leak or absence of one' });
  } finally {
    await page.evaluate(() => {
      const audit = window.__tsugiPerfAudit;
      audit?.stopScroll?.();
      audit?.observer?.disconnect();
      delete window.__tsugiPerfAudit;
    }).catch(() => {});
    await cdp.detach();
  }
}

export function installAppPerformanceFixture() {
  if (window.top !== window) return;
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  localStorage.setItem('aiostreams-desktop-music-remember-v1', 'true');
  localStorage.setItem('aiostreams-desktop-music-sources-v1', JSON.stringify([{ id: yt, kind: 'youtube-music', url: 'https://music.youtube.com/' }]));
  localStorage.setItem('tsugi.vault.intro', 'seen');
  const native = window.__readerFixture;
  native.performanceRows = Array.from({ length: 60 }, (_, i) => ({
    id: String(100 + i), sourceId: '12345', title: 'Performance manga ' + String(i + 1).padStart(2, '0'),
    author: 'Fixture artist', thumbnailUrl: '/api/v1/manga/' + (100 + i) + '/thumbnail', inLibrary: true,
    unreadCount: 2, categories: { nodes: [] },
  }));
  native.vaultFolder = 'Fixture downloads';
  native.vaultJobs = Array.from({ length: 32 }, (_, i) => ({
    id: 'vault-performance-download-' + i, vault_title: 'Performance download ' + (i + 1) + '.m4a',
    vault_direct: true, state: i < 7 ? 'queued' : i < 10 ? 'downloading' : 'done',
    bytes: i < 7 ? 0 : i < 10 ? 2048 : 16384, total: 16384, error: null,
  }));
}
