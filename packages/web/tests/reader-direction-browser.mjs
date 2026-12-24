import assert from 'node:assert/strict';

export async function verifyReaderDirectionBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 850 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-reader-preferences',JSON.stringify({mode:'single',rtl:true,resume:false}));` });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/__tsugi_read/page/')) return route.fulfill({ contentType: 'image/png', body: png });
      return url.startsWith(origin + '/') ? route.continue() : route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    await music.locator('[data-ui="tsugi-desktop-rail"]').locator('button[data-name="read"]').click();
    const read = page.locator('[data-page="read"]');
    await read.getByRole('button', { name: /Tsugi Original Fixture/ }).first().click();
    await read.getByRole('button', { name: 'Start or resume reading', exact: true }).click();
    const reader = page.locator('.tsugi-chapter-reader[data-mode="single"]');
    const onPage = async n => reader.locator(`[data-reader-page="${n}"]`).waitFor().catch(async error => {
      const current = await page.evaluate(() => ({
        pages: [...document.querySelectorAll('[data-reader-page]')].map(node => node.dataset.readerPage),
        active: document.activeElement?.outerHTML.slice(0, 250),
        keyboard: window.__tsugiDirectionKeys,
        at: window.__readerFixture.progress.at(-1),
      }));
      throw new Error('Expected Reader page ' + n + ': ' + JSON.stringify(current), { cause: error });
    });
    await page.evaluate(() => {
      window.__tsugiDirectionKeys = [];
      window.addEventListener('keydown', event => window.__tsugiDirectionKeys.push([event.key, event.defaultPrevented, event.target?.getAttribute?.('aria-label')]));
    });
    await onPage(0);
    await reader.getByRole('button', { name: 'Next page', exact: true }).focus();
    await page.keyboard.press('ArrowLeft');
    await onPage(1);
    await page.keyboard.press('ArrowRight');
    await onPage(0);
    const anyReader = page.locator('.tsugi-chapter-reader');
    const settings = anyReader.getByRole('button', { name: 'Reader settings', exact: true });
    const closeSettings = anyReader.getByRole('button', { name: 'Close settings', exact: true });
    await settings.click();
    await anyReader.getByRole('button', { name: /Spread Two pages/ }).click();
    await anyReader.getByRole('button', { name: 'Left to right', exact: true }).click();
    await closeSettings.click();
    const spread = page.locator('.tsugi-chapter-reader[data-mode="spread"]');
    await spread.locator('[data-reader-page="0"]').waitFor();
    await spread.locator('[data-reader-page="1"]').waitFor();
    await spread.getByRole('button', { name: 'Next page', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    await spread.locator('[data-reader-page="2"]').waitFor();
    await spread.locator('[data-reader-page="3"]').waitFor();
    await page.keyboard.press('ArrowLeft');
    await spread.locator('[data-reader-page="0"]').waitFor();
    await settings.click();
    await anyReader.getByRole('button', { name: /Single One page/ }).click();
    await closeSettings.click();
    await onPage(0);
    await page.keyboard.press('f');
    await reader.locator('xpath=self::*[@data-focus-enabled="true"]').waitFor();
    await page.keyboard.press('c');
    const picker = reader.getByRole('complementary', { name: 'Chapter list', exact: true });
    const textbox = picker.getByRole('textbox', { name: 'Find a chapter', exact: true });
    for (const width of [1100, 480]) {
      await page.setViewportSize({ width, height: 850 });
      await textbox.waitFor({ state: 'visible' });
      const field = await textbox.evaluate(input => {
        const label = input.closest('[data-tsugi-search]');
        const icon = label?.querySelector('svg');
        const rect = input.getBoundingClientRect();
        const iconRect = icon?.getBoundingClientRect();
        return {
          direction: label && getComputedStyle(label).flexDirection,
          width: rect.width,
          sameRow: !!iconRect && Math.abs((rect.top + rect.height / 2) - (iconRect.top + iconRect.height / 2)) <= 1,
        };
      });
      assert.ok(field.direction === 'row' && field.width >= 80 && field.sameRow,
        'the chapter picker keeps the search icon and usable text field in one row: ' + JSON.stringify(field));
    }
    await page.setViewportSize({ width: 1100, height: 850 });
    await textbox.focus();
    await page.keyboard.press('Shift+ArrowRight');
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.id), 11, 'chapter search owns the shortcut');
    await page.keyboard.press('Escape');
    await picker.waitFor({ state: 'hidden' });
    await page.keyboard.press('f');
    await reader.locator('xpath=self::*[@data-focus-enabled="false"]').waitFor();
    await page.keyboard.press('Shift+ArrowRight');
    await page.waitForFunction(() => window.__readerFixture.activeChapter?.id === 12);
    await reader.locator('.tsugi-chapter-toolbar p').filter({ hasText: 'Chapter 2' }).waitFor();
    await reader.getByRole('button', { name: 'Previous chapter', exact: true }).focus();
    await page.keyboard.press('Shift+ArrowLeft');
    await page.waitForFunction(() => window.__readerFixture.requests.filter(action => action.kind === 'chapter' && action.id === 11).length === 2);
    assert.deepEqual(await page.evaluate(() => window.__readerFixture.requests.filter(action => action.kind === 'chapter').map(action => action.id)), [11, 12, 11]);
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 1);
    assert.equal(await page.evaluate(() => window.__readerFixture.progress.some(action => action.finished)), false);
    console.log('PASS: RTL single-page and LTR spread turns preserve chronological chapters, keyboard focus and active Music.');
  } finally { await page.close(); }
}
