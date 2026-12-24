// Run with the same TSUGI_READER_PLAYWRIGHT and TSUGI_READER_CHROMIUM as reader-browser-smoke.
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { pathToFileURL } from 'node:url';
import { verifyMoviesRestoreBridgeBrowser } from './stremio-addons-browser.mjs';

const { chromium } = await import(pathToFileURL(process.env.TSUGI_READER_PLAYWRIGHT).href);
const browser = await chromium.launch({ executablePath: process.env.TSUGI_READER_CHROMIUM || undefined });
try {
  await verifyMoviesRestoreBridgeBrowser({ browser });
  const page = await browser.newPage();
  const source = await readFile(new URL('../../desktop/app/src/bridge.js', import.meta.url), 'utf8');
  const constants = { PLATFORM: '"windows"', PROTOCOL: '1', VERSION: '"fixture"', DEVICE: '"fixture"' };
  await page.setContent('<main data-window-restore-intent="true"></main>');
  await page.evaluate(() => {
    document.hasFocus = () => true;
    window.messages = [];
    window.ipc = { postMessage: value => window.messages.push(JSON.parse(value)) };
  });
  await page.addScriptTag({ content: source.replace(/__([A-Z0-9_]+)__/g, (_, key) => constants[key] ?? 'false') });
  const result = await page.evaluate(async () => {
    const main = document.querySelector('main');
    const send = window.aiostreamsApp.send;
    send({ type: 'watch-home-window-frames', active: true, overlapReplacement: true });
    window.__aiostreamsAppReceive({ type: 'window-state', maximized: true });
    // The pointer requests a snapshot before idle preparation has ever run.
    window.messages.length = 0;
    send({ type: 'prepare-window-restore' });
    main.dispatchEvent(new Event('scroll'));
    send({ type: 'window-maximize' });
    const hover = window.messages.splice(0);
    const original = document.querySelector;
    let probes = 0;
    document.querySelector = function (selector) {
      if (selector === '[data-window-restore-intent="true"]') probes++;
      return original.call(this, selector);
    };
    try {
      for (let i = 0; i < 120; i++) {
        main.dispatchEvent(new Event('scroll'));
        main.setAttribute('data-fixture-burst', String(i));
        await Promise.resolve();
      }
    } finally { delete document.querySelector; }
    return { hover, probes };
  });
  assert.equal(result.hover[0]?.type, 'prepare-window-restore');
  assert.equal(result.hover[1]?.invalidate, true, 'scroll discards a hover preview before Restore');
  assert.equal(result.hover[1]?.reason, 'scroll');
  assert.equal(result.hover[2]?.type, 'window-maximize');
  assert.equal(result.probes, 0, 'defer Home eligibility scans until the burst settles');
  await page.waitForFunction(() => window.messages.some(m => m.opportunistic), null, { timeout: 3500 });
  console.log('PASS Movies Restore: hover invalidation, zero burst queries and idle preparation.');
} finally {
  await browser.close();
}
