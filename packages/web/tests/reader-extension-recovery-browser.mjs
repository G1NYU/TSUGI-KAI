import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyReaderExtensionRecoveryBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const width of [2048, 480]) {
    const page = await browser.newPage({ viewport: { width, height: width === 2048 ? 1124 : 900 },
      locale: 'en-GB', reducedMotion: 'reduce' });
    page.setDefaultTimeout(20_000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + function () {
        if (window.top !== window) return;
        localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
        localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
        window.__readerFixture.stores = [{ name: 'Fixture repository', indexUrl: 'https://example.test/index.pb' }];
        window.__readerFixture.installed = true;
        window.__readerFixture.recoverExtensionFixture = { refreshed: false, installed: false };
      }.toString() + ')();' });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await page.getByText('Tsugi Original Fixture', { exact: true }).last().waitFor();
      const rail = page.getByRole('navigation', { name: 'Reading sections' });
      await rail.getByRole('button', { name: 'Extensions', exact: true }).click();
      const list = page.locator('[data-ui="extension-browser"]');
      const existing = list.locator('[data-extension-package="org.tsugi.alreadyinstalled"]');
      const candidate = list.locator('[data-extension-package="org.tsugi.freshfixture"]');
      await existing.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
      const install = candidate.getByRole('button', { name: 'Install', exact: true });
      await install.focus();
      await page.keyboard.press('Enter');
      const alert = candidate.getByRole('alert');
      await alert.waitFor();
      assert.match(await alert.textContent(), /download link was not found.+Check extension updates.+try Install again/);
      assert.ok(await install.isEnabled());
      assert.ok(await alert.evaluate(node => {
        const a = node.getBoundingClientRect(), r = node.closest('[data-extension-package]').getBoundingClientRect();
        return a.left >= r.left && a.right <= r.right && a.bottom <= r.bottom && a.width >= 180;
      }), 'The recovery copy wraps inside its package row without clipping');
      assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
      if (screenshotDir) {
        await alert.scrollIntoViewIfNeeded();
        await page.screenshot({path:join(screenshotDir, `reader-extension-recovery-${width}.png`), animations:'disabled'});
      }
      const refresh = list.getByRole('button', { name: 'Check extension updates', exact: true });
      await refresh.focus();
      await page.keyboard.press('Enter');
      const status = list.locator('[data-ui="extension-check-status"]');
      await status.getByText('Checking extension repositories…', { exact: true }).waitFor();
      await candidate.getByText(/1\.6\.1/).waitFor();
      assert.ok(await existing.isVisible(), 'The current listing remains on screen while the check is pending');
      await page.evaluate(() => window.__readerFixture.finishExtensionRefresh());
      await candidate.getByText(/1\.6\.2/).waitFor();
      await alert.waitFor({state:'detached'});
      await status.getByText('Check complete. No updates on this page.', { exact: true }).waitFor();
      if (screenshotDir) {
        await status.scrollIntoViewIfNeeded();
        await page.screenshot({path:join(screenshotDir, `reader-extension-check-complete-${width}.png`), animations:'disabled'});
      }
      const relevant = () => page.evaluate(() => window.__readerFixture.requests
        .filter(a => ['install-extension','refresh-extensions','remove-store','uninstall-extension','delete-category'].includes(a.kind))
        .map(a => a.kind));
      assert.deepEqual(await relevant(), ['install-extension','refresh-extensions'], 'Refresh does not silently install or remove anything');
      await existing.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
      await install.focus();
      await page.keyboard.press('Enter');
      await candidate.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
      await existing.getByRole('button', { name: 'Uninstall', exact: true }).waitFor();
      assert.deepEqual(await relevant(), ['install-extension','refresh-extensions','install-extension']);
      await rail.getByRole('button', { name: 'Library', exact: true }).click();
      await page.getByText('Tsugi Original Fixture', { exact: true }).last().waitFor();
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }
  console.log('PASS: Reader extension download error at desktop and compact widths, keyboard refresh and retry, existing extension and library preserved.');
}
