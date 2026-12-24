import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyWorkspaceSettingsSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const [width, height] of [[2048, 1124], [440, 800]]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-GB', reducedMotion: 'reduce' });
    page.setDefaultTimeout(15_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const area = name => page.locator(`[data-page="${name}"]`);
    const music = area('music');
    const reader = area('read');
    const settings = page.getByRole('dialog', { name: 'App settings', exact: true });
    const search = settings.getByRole('searchbox', { name: 'Search app settings', exact: true });
    const readerResult = settings.getByRole('button', { name: 'Extension repositories Reader', exact: true });
    const musicResult = settings.getByRole('button', { name: 'Connect a music source Music', exact: true });
    const musicSettings = music.getByRole('dialog', { name: 'Music sources', exact: true });
    const assetFallback = route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort();
    const openSettings = async workspace => {
      await workspace.getByRole('button', { name: 'App settings', exact: true }).press('Enter');
      await settings.waitFor();
    };
    const focus = async locator => locator.evaluate(node => document.activeElement === node);
    const focusedAfter = locator => page.waitForFunction(id => document.activeElement?.textContent?.trim() === id, locator);
    const frames = () => page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
    const take = async (label, frame) => {
      if (screenshotDir) await frame.screenshot({ path: join(screenshotDir, `workspace-settings-${label}-${width}.png`), animations: 'disabled' });
    };
    try {
      await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{ id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/' }]));` });
      await page.route('**/*', assetFallback);
      await page.goto(origin, { waitUntil: 'domcontentloaded' });

      const play = music.getByRole('button', { name: 'Play', exact: true }).first();
      await play.click();
      await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load'));
      const playbackChanges = () => page.evaluate(() => window.__readerFixture.nativeMessages.filter(m => m.type === 'music-audio-load' ||
        m.type === 'music-audio-control' && (m.action === 'pause' || m.action === 'stop' || m.action === 'seek')).length);
      const played = await playbackChanges();
      await openSettings(music);
      await search.fill('Portable backup');
      await settings.getByRole('button', { name: 'Portable backup', exact: true }).press('Enter');
      assert.ok(await focus(settings.getByRole('heading', { name: 'Portable backup', exact: true })), 'existing local settings jump retains focus');
      await page.keyboard.press('Escape');
      await settings.waitFor({ state: 'hidden' });
      await openSettings(music);
      const readerRequests = () => page.evaluate(() => window.__readerFixture.requests.length);
      const before = await readerRequests();
      await search.fill('Mihon repo');
      await readerResult.waitFor();
      assert.equal(await readerRequests(), before, 'typing does not wake the Reader');
      assert.ok(await music.isVisible(), 'typing does not leave Music');
      const boxes = await Promise.all([settings, settings.locator('[data-ui="app-settings-search"] [data-tsugi-search="compact"]'), readerResult, settings.getByRole('button', { name: 'Close', exact: true })].map(node => node.boundingBox()));
      const [dialogBox, searchBox, resultBox, closeBox] = boxes;
      const titleBox = await settings.getByRole('heading', { name: 'App settings', exact: true }).boundingBox();
      assert.ok(Math.abs(titleBox.x-searchBox.x) <= 1 && searchBox.y-titleBox.y-titleBox.height >= 8, JSON.stringify({ titleBox, searchBox }));
      assert.ok(resultBox.height >= 44 && Math.abs(resultBox.x-searchBox.x) <= 1 && Math.abs(resultBox.width-searchBox.width) <= 1, JSON.stringify(boxes));
      assert.ok(dialogBox.x+dialogBox.width-closeBox.x-closeBox.width >= 12 && searchBox.x>dialogBox.x && searchBox.x+searchBox.width<dialogBox.x+dialogBox.width, JSON.stringify(boxes));
      await take('reader-result', settings);
      await search.focus();
      await page.keyboard.press('Tab');
      assert.ok(await focus(readerResult));
      await page.keyboard.press('Enter');
      await settings.waitFor({ state: 'hidden' });
      await reader.getByRole('heading', { name: 'Extension repositories', exact: true }).waitFor();
      await focusedAfter('Extension repositories');
      assert.ok(await reader.locator('[data-ui="reader-repositories"]').isVisible());
      assert.equal(await playbackChanges(), played, 'cross-hub result does not reload, stop or seek the active music');
      await take('reader-destination', reader);
      await reader.getByRole('button', { name: 'Return to previous view', exact: true }).press('Enter');
      await reader.getByRole('heading', { name: 'Library', exact: true }).waitFor();

      await openSettings(reader);
      await search.fill('eclipse manifest');
      await musicResult.waitFor();
      await take('music-result', settings);
      await search.focus();
      await page.keyboard.press('Tab');
      assert.ok(await focus(musicResult));
      await page.keyboard.press('Space');
      await musicSettings.waitFor();
      await focusedAfter('Connect a music source');
      assert.ok(await musicSettings.getByLabel('Eclipse addon manifest URL', { exact: true }).isVisible());
      await take('music-destination', musicSettings);
      await page.keyboard.press('Escape');
      await musicSettings.waitFor({ state: 'hidden' });
      assert.ok(await focus(music.getByRole('button', { name: 'Music sources', exact: true })), 'closing the real Music surface restores its rail trigger');
      assert.equal(await playbackChanges(), played, 'Music source focus does not change current audio');
      assert.deepEqual(errors, []);
      await page.goto(origin + '/?readerSetup', { waitUntil: 'domcontentloaded' });
      await openSettings(music);
      await search.fill('Mihon repo');
      await settings.getByText('No matching app settings', { exact: true }).waitFor();
      assert.equal(await readerResult.count(), 0, 'unprepared Reader is not offered as a verified destination');
      await settings.getByRole('button', { name: 'Close', exact: true }).press('Enter');
      await settings.waitFor({ state: 'hidden' });
      await frames();
      assert.equal(await reader.locator('[data-ui="reader-repositories"]').count(), 0, 'closed dialog has no stale settings request');
      console.log(`Workspace Settings search passed at ${width} × ${height}`);
    } finally { await page.close(); }
  }
}
