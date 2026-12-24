import assert from 'node:assert/strict';
import { join } from 'node:path';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

export async function verifyDlnaMusicSettingsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, locale: 'en-GB' });
  page.setDefaultTimeout(13_000);
  try {
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + (() => {
      localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      const bridge = window.aiostreamsApp;
      bridge.musicDlna = true;
      const listeners = new Set();
      const subscribe = bridge.subscribe.bind(bridge);
      const send = bridge.send.bind(bridge);
      bridge.subscribe = listener => {
        listeners.add(listener);
        const unsubscribe = subscribe(listener);
        return () => { listeners.delete(listener); unsubscribe(); };
      };
      window.__dlnaMessages = [];
      const speaker = { id: 'opaque-id', name: 'Living room speaker', address: '192.168.10.8' };
      let active = null;
      let scans = 0;
      bridge.send = message => {
        if (message.type !== 'music-dlna') return send(message);
        const { action, request } = message;
        window.__dlnaMessages.push(action);
        let error = null;
        switch (action.kind) {
          case 'scan': scans++; break;
          case 'cast':
            if (action.station === 'dinamo-deep') error = 'renderer-refused';
            else active = { device: speaker, station: action.station };
            break;
          case 'stop': active = null; break;
        }
        queueMicrotask(() => listeners.forEach(listener => listener({
          type: 'music-dlna-result', request, error,
          data: error ? null : { devices: scans <= 1 ? [] : [speaker], active },
        })));
      };
    }).toString() + ')();' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const entry = music.getByRole('button', { name: 'Music settings', exact: true });
    const dialog = music.getByRole('dialog', { name: 'Music settings', exact: true });
    const speakers = dialog.getByRole('region', { name: 'DLNA speakers', exact: true });
    await entry.focus();
    await page.keyboard.press('Enter');
    const find = speakers.getByRole('button', { name: 'Find speakers', exact: true });
    await find.waitFor();
    assert.deepEqual(await page.evaluate(() => window.__dlnaMessages), [{ kind: 'status' }]);
    await find.focus();
    await page.keyboard.press('Enter');
    await speakers.getByRole('status').getByText(/No DLNA speakers found/).waitFor();
    await find.click();
    const picker = speakers.getByRole('combobox', { name: 'Speaker', exact: true });
    await choosePlayerSetting(picker, 'opaque-id');
    await speakers.getByRole('button', { name: /Cast Dinamo FM Deep to Living room speaker/ }).click();
    await speakers.getByRole('alert').getByText(/speaker would not play/).waitFor();
    await choosePlayerSetting(speakers.getByRole('combobox', { name: 'Public station', exact: true }), 'kexp');
    await speakers.getByRole('alert').waitFor({ state: 'hidden' });
    const cast = speakers.getByRole('button', { name: /Cast KEXP to Living room speaker/ });
    for (const [width, height] of [[2560, 1440], [440, 850]]) {
      await page.setViewportSize({ width, height });
      await speakers.scrollIntoViewIfNeeded();
      await cast.focus();
      await cast.hover();
      await page.waitForFunction(() => {
        const panel = document.querySelector('[data-ui="dlna-music-settings"]');
        const dialog = panel.closest('[role="dialog"]');
        const rect = panel.getBoundingClientRect();
        const header = dialog.querySelector('.tsugi-source-title');
        const close = header.querySelector('button').getBoundingClientRect();
        const headerRect = header.getBoundingClientRect();
        return rect.left >= 0 && rect.right <= innerWidth + 1 && dialog.scrollWidth <= dialog.clientWidth + 1
          && close.right <= headerRect.right && close.top >= headerRect.top && close.bottom <= headerRect.bottom
          && [...panel.querySelectorAll('button')].every(button => button.getBoundingClientRect().right <= rect.right + 1);
      });
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'dlna-music-settings-' + width + '.png'), animations: 'disabled' });
    }
    await page.keyboard.press('Enter');
    await speakers.getByRole('status').getByText(/Cast started: KEXP on/).waitFor();
    await speakers.getByRole('button', { name: 'Stop casting', exact: true }).click();
    await find.waitFor();
    assert.deepEqual(await page.evaluate(() => window.__dlnaMessages), [
      { kind: 'status' }, { kind: 'scan' }, { kind: 'scan' },
      { kind: 'cast', device: 'opaque-id', station: 'dinamo-deep' },
      { kind: 'cast', device: 'opaque-id', station: 'kexp' }, { kind: 'stop' },
    ]);
    console.log('PASS: DLNA opt-in discovery, no-device and refused states, named station cast and stop, and keyboard/wide/compact layout (Windows bridge fixture).');
  } finally { await page.close(); }
}
