import assert from 'node:assert/strict';
import { join } from 'node:path';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

export async function verifyWindowsMusicSettingsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, locale: 'en-GB' });
  page.setDefaultTimeout(13_000);
  try {
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + (() => {
      localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      const bridge = window.aiostreamsApp;
      bridge.musicDesktopPreferences = true;
      const listeners = new Set();
      const subscribe = bridge.subscribe.bind(bridge);
      const send = bridge.send.bind(bridge);
      bridge.subscribe = listener => {
        listeners.add(listener);
        const unsub = subscribe(listener);
        return () => { listeners.delete(listener); unsub(); };
      };
      const defaults = { closeToTray: false, minimizeToTray: false, preventSleep: false, hardwareAcceleration: true,
        previousKey: null, playPauseKey: null, nextKey: null };
      let preferences = defaults;
      bridge.send = message => {
        if (message.type !== 'get-music-desktop-preferences' && message.type !== 'set-music-desktop-preferences') return send(message);
        let error = null;
        if (message.type === 'set-music-desktop-preferences') {
          if (Object.values(message.preferences).includes('X')) error = 'shortcut-conflict';
          else preferences = message.preferences;
        }
        queueMicrotask(() => listeners.forEach(listener => listener({
          type: 'music-desktop-preferences', preferences, hardwareAccelerationActive: true, error,
        })));
      };
    }).toString() + ')();' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const entry=music.getByRole('button',{name:'Music settings',exact:true});
    await entry.focus();
    await page.keyboard.press('Enter');
    const settings = music.getByRole('dialog', { name: 'Music settings', exact: true });
    const controls = settings.getByRole('region', { name: 'Windows controls', exact: true });
    const checkbox = name => controls.getByRole('checkbox', { name, exact: true });
    const close = checkbox('Close to notification area');
    const keepAwake = checkbox('Prevent idle sleep while music plays');
    const gpu = checkbox('Hardware acceleration');
    assert.equal(await close.isChecked(), false);
    assert.equal(await checkbox('Minimize to notification area').isChecked(), false);
    assert.equal(await keepAwake.isChecked(), false);
    assert.equal(await gpu.isChecked(), true);
    for (const name of ['Global previous track', 'Global play or pause', 'Global next track']) {
      assert.equal(await controls.getByRole('combobox', { name, exact: true }).getAttribute('data-value'), 'off');
    }
    await close.check();
    await keepAwake.check();
    await gpu.uncheck();
    await controls.getByText('Restart TSUGI to apply the hardware acceleration change.', { exact: true }).waitFor();
    const next = controls.getByRole('combobox', { name: 'Global next track', exact: true });
    await choosePlayerSetting(next, 'N');
    await page.waitForFunction(() => document.querySelector('[aria-label="Global next track"]')?.dataset.value === 'N');
    const previous = controls.getByRole('combobox', { name: 'Global previous track', exact: true });
    await previous.click();
    await page.getByRole('option', {name:'Ctrl+Alt+X', exact:true}).click();
    await controls.getByRole('alert').getByText(/already using that shortcut/).waitFor();
    assert.equal(await previous.getAttribute('data-value'), 'off', 'OS conflicts do not overwrite the old shortcut');
    for (const [width, height] of [[2560,1440],[440,850]]) {
      await page.setViewportSize({ width, height });
      await controls.scrollIntoViewIfNeeded();
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'windows-music-settings-'+width+'.png'),animations:'disabled'});
      const gutter=await settings.evaluate(dialog=>{
        const top=dialog.getBoundingClientRect().top;
        const header=dialog.querySelector('.tsugi-source-title').getBoundingClientRect().top;
        return header-top;
      });
      assert.ok(gutter>=0&&gutter<=2,'The pinned header covers the top edge at '+width+': '+gutter);
      const fit=await controls.evaluate(section => {
        const rect=section.getBoundingClientRect();
        const dialog=section.closest('[role="dialog"]');
        const [client,scroll]=[dialog.clientWidth,dialog.scrollWidth];
        const overflow=[...dialog.querySelectorAll('*')].filter(node=>node.getBoundingClientRect().right>innerWidth+1&&node.getClientRects().length)
          .slice(0,8).map(node=>[node.className.baseVal??node.className,node.getBoundingClientRect().right]);
        return {left:rect.left,right:rect.right,client,scroll,viewport:innerWidth,overflow};
      });
      assert.ok(fit.left>=0 && fit.right<=fit.viewport+1 && fit.scroll<=fit.client+1, 'Windows controls fit at '+width+': '+JSON.stringify(fit));
      assert.ok(await settings.evaluate(dialog => {
        const tabs=[...dialog.querySelectorAll('.tsugi-source-tabs > button')];
        const positions=tabs.map(button=>button.getBoundingClientRect().top);
        const title=dialog.querySelector('.tsugi-source-title');
        const close=title.querySelector('button').getBoundingClientRect();
        const header=title.getBoundingClientRect();
        const fields=[...dialog.querySelectorAll('.tsugi-player-choice-labeled')];
        const choicesFit=fields.every(field=>{
          const label=field.querySelector('label');
          const selected=field.querySelector('.tsugi-player-choice-trigger > span:first-child');
          if (!label||!selected||!selected.textContent?.trim()) return false;
          const range=document.createRange();range.selectNodeContents(label);
          return range.getBoundingClientRect().right+6<=selected.getBoundingClientRect().left;
        });
        const rows=[...new Set(positions.map(y=>Math.round(y)))];
        return positions.length===4&&rows.length===(innerWidth<=540?2:1)&&
          Math.abs(close.top+close.height/2-header.top-header.height/2)<2&&choicesFit;
      }), 'tabs, close button and choice labels align at '+width);
    }
    await page.keyboard.press('Escape');
    await settings.waitFor({state:'detached'});
    assert.ok(await entry.evaluate(button=>document.activeElement===button),'Keyboard return focus is preserved');
    console.log('PASS: Windows controls default off, offer native opt-ins, acknowledge restart, handle a shortcut conflict, and fit both sizes.');
  } finally { await page.close(); }
}
