// Real App settings UX with a loopback-only browser fixture. No Discord account or token.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installAccountFixture(unavailable = false) {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('welcome'));
  const host = window.aiostreamsApp;
  const send = host.send.bind(host);
  const subscribe = host.subscribe.bind(host);
  const listeners = new Set();
  const fixture = window.__accountFixture = { actions: [], presence: [], state: unavailable ? 'unavailable' : 'unlinked', account: null, error: null };
  function emit() { queueMicrotask(() => { for (const listener of listeners) listener({ type: 'discord-account', state: fixture.state, account: fixture.account, error: fixture.error }); }); }
  fixture.transition = (state, account = null, error = null) => { Object.assign(fixture, { state, account, error }); emit(); };
  host.subscribe = listener => { listeners.add(listener); const stop = subscribe(listener); return () => { listeners.delete(listener); stop(); }; };
  host.send = message => {
    if (['discord-configure', 'discord-check', 'presence', 'now-playing'].includes(message.type)) fixture.presence.push(message);
    if (message.type !== 'discord-account') return send(message);
    fixture.actions.push(message);
    if (message.action === 'connect') fixture.transition('pending');
    else if (message.action === 'cancel') fixture.transition('unlinked');
    else if (message.action === 'disconnect') fixture.transition('working', fixture.account);
    else emit();
  };
}

export async function verifyDiscordAccountBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const account = page.getByRole('region', { name: 'Discord account', exact: true });
  const presence = page.locator('[data-ui="discord-presence-settings"]');
  const dialog = page.getByRole('dialog', { name: 'App settings', exact: true });
  const startup = page.locator('[data-page="desktop-landing"] .tsugi-world-toolbar').getByRole('button', { name: 'App settings', exact: true });
  const summary = page.getByRole('checkbox', { name: 'Enable Rich Presence', exact: true });
  const button = name => account.getByRole('button', { name, exact: true });
  const status = expected => account.getByRole('status').getByText(expected, { exact: true }).waitFor();
  const emit = (state, data = null, error = null) => page.evaluate(([state, data, error]) => window.__accountFixture.transition(state, data, error), [state, data, error]);
  const actions = () => page.evaluate(() => window.__accountFixture.actions);
  async function capture(filename) {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await account.screenshot({ path: join(screenshotDir, filename + '.png'), animations: 'disabled' });
  }
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installAccountFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await startup.click();
    await account.waitFor();
    await status('No Discord account connected.');
    assert.deepEqual(await actions(), [{ type: 'discord-account', action: 'status' }]);
    const sharing = await summary.isChecked();
    const before = await page.evaluate(() => window.__accountFixture.presence.filter(m => m.type === 'discord-configure'));
    await button('Connect Discord').focus();
    await page.keyboard.press('Enter');
    await status('Finish signing in in your browser.');
    assert.equal(await button('Cancel connection').evaluate(node => node === document.activeElement), true);
    await page.keyboard.press('Enter');
    await status('No Discord account connected.');
    await button('Connect Discord').press('Enter');
    await status('Finish signing in in your browser.');
    await emit('error', null, 'denied');
    await account.getByRole('alert').getByText('No account was connected.', { exact: false }).waitFor();
    await button('Connect Discord').press('Enter');
    await status('Finish signing in in your browser.');
    const profile = { username: 'test-fixture', displayName: 'Discord Account Fixture' };
    await emit('linked', profile);
    await account.getByText(profile.displayName, { exact: true }).waitFor();
    await capture('beta2-discord-account-desktop');
    await page.setViewportSize({ width: 440, height: 900 });
    const nested = account.locator('[role=status]');
    assert.equal(await nested.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true);
    await capture('beta2-discord-account-compact');
    await button('Disconnect').press('Enter');
    await status('Checking your Discord connection…');
    assert.equal(await button('Please wait').getAttribute('aria-disabled'), 'true');
    await button('Please wait').press('Enter');
    await emit('unlinked', null, 'revoke');
    await account.getByRole('alert').getByText('Authorized Apps', { exact: false }).waitFor();
    assert.equal(await account.getByText(profile.displayName, { exact: true }).count(), 0);
    await status('No Discord account connected.');
    assert.equal(await summary.isChecked(), sharing);
    assert.deepEqual(await page.evaluate(() => window.__accountFixture.presence.filter(m => m.type === 'discord-configure')), before);
    assert.deepEqual((await actions()).map(m => m.action), ['status','connect','cancel','connect','connect','disconnect']);
    assert.ok((await actions()).every(m => Object.keys(m).sort().join(',') === 'action,type'));
    await emit('unavailable');
    await account.waitFor({ state: 'hidden' });
    await presence.waitFor({ state: 'visible' });
    assert.ok(await dialog.isVisible());
    assert.deepEqual(errors, []);
    console.log('PASS: Discord account connection, cancellation, denial, linked identity, revocation notice, compact layout and unchanged Rich Presence preferences.');
  } finally { await page.close(); }
}
