import assert from 'node:assert/strict';

export async function verifyReaderGlobalSearchBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})(); (${function configure() {
      if (window.top !== window) return;
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
      Object.assign(window.__readerFixture, { installed: true, searchLayout: true, deferSearchSource: '12345' });
    }.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const read = page.locator('[data-page="read"]');
    await read.getByRole('button', { name: 'Global search', exact: true }).click();
    const results = read.locator('.tsugi-global-search-workspace');
    const query = results.getByRole('textbox', { name: 'Global manga search', exact: true });
    await query.fill('Stalled search');
    await results.getByRole('button', { name: 'Search', exact: true }).click();
    await results.getByRole('heading', { name: 'Additional source', exact: true }).waitFor();
    await results.getByText('Fixture source unavailable', { exact: true }).waitFor();
    await results.locator('progress[value="3"]').waitFor();
    assert.equal(await results.getByRole('heading', { name: 'Original source', exact: true }).count(), 0);
    assert.equal(await results.getByRole('button', { name: 'Stop search', exact: true }).count(), 1);

    await query.fill('Current search'); await query.press('Enter');
    await results.getByRole('button', { name: 'More results', exact: true }).waitFor();
    await page.evaluate(() => {
      const state = window.__readerFixture;
      delete state.deferSearchSource;
      state.completeSearchSource();
      delete state.completeSearchSource;
    });
    await results.locator('progress[value="4"]').waitFor();
    assert.deepEqual(await results.locator('.tsugi-search-source h3').allTextContents(),
      ['Original source', 'Additional source', 'Empty source', 'Unavailable source']);
    assert.equal(await results.getByText('Stale-only fixture', { exact: true }).count(), 0);
    await results.getByRole('button', { name: 'More results', exact: true }).click();
    await read.getByRole('button', { name: 'Next', exact: true }).click();
    await page.waitForFunction(() => window.__readerFixture.requests.some(action =>
      action.kind === 'catalogue' && action.source === '23456' && action.mode === 'search' && action.query === 'Current search' && action.page === 2));
    assert.deepEqual(errors, [], 'partial results never break the Reader page');
    console.log('PASS: Reader global search shows healthy sources during a stall, ignores stale replies and preserves source order and pagination.');
  } finally { await page.close(); }
}
