import assert from 'node:assert/strict';

function installContinuousFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-reader-preferences', JSON.stringify({ mode: 'scroll', autoNext: true, resume: false, width: 65 }));
  const host = window.aiostreamsApp;
  const send = host.send.bind(host);
  host.send = message => {
    if (message.type === 'read-request' && message.action?.kind === 'progress' && message.action.finished) {
      window.__readerFixture.finishPending = message.action;
      window.__readerFixture.finishReply = () => send(message);
      return;
    }
    return send(message);
  };
}

export async function verifyReaderContinuousBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installContinuousFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.route('**/__tsugi_read/page/*', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const read = page.locator('[data-page="read"]');
    await read.getByRole('button', { name: /Tsugi Original Fixture/ }).first().click();
    await read.getByRole('button', { name: 'Start or resume reading', exact: true }).click();
    const reader = page.locator('.tsugi-chapter-reader');
    const shown = async ordinal => page.waitForFunction(index => {
      const img = document.querySelector('[data-reader-page="' + index + '"] img');
      const root = document.querySelector('.tsugi-chapter-viewport');
      if (!img?.complete || !img.naturalWidth || !root) return false;
      const image = img.getBoundingClientRect(), viewport = root.getBoundingClientRect();
      return image.bottom > viewport.top && image.top < viewport.bottom;
    }, ordinal);
    await shown(0);
    const session = await page.evaluate(() => window.__readerFixture.activeChapter.session);
    await reader.getByRole('button', { name: 'Next page', exact: true }).focus();
    await page.evaluate(() => window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowRight', shiftKey: true, repeat: true })));
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.id), 11);
    await page.keyboard.press('End');
    await shown(3);
    await page.waitForFunction(() => window.__readerFixture.progress.some(action => action.chapterId === 11 && action.index === 3));
    assert.equal(await page.evaluate(() => !!window.__readerFixture.finishPending), false, 'jumping past unobserved pages does not finish');
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.id), 11);
    const settledAt = index => page.waitForFunction(index => {
      const row = window.__readerFixture.progress.at(-1);
      return row?.chapterId === 11 && row.index === index && !row.finished;
    }, index);
    await page.keyboard.press('Home');
    await shown(0);
    await settledAt(0);
    const scroll = reader.locator('.tsugi-chapter-viewport');
    for (const index of [1, 2, 3]) {
      await scroll.evaluate((root, at) => {
        const node = root.querySelector('[data-reader-page="' + at + '"]');
        root.scrollTop += node.getBoundingClientRect().top - root.getBoundingClientRect().top;
      }, index);
      await shown(index);
      // A decoded image and one intersecting frame are not enough to prove
      // the Reader observed this page before the test scrolls away.
      if (index !== 3) await settledAt(index);
    }
    await scroll.evaluate(root => { root.scrollTop = root.scrollHeight; });
    await page.waitForFunction(() => !!window.__readerFixture.finishPending).catch(async error => {
      const observation = await scroll.evaluate(root => ({
        top: root.scrollTop, total: root.scrollHeight, height: root.clientHeight,
        progress: window.__readerFixture.progress.map(({ index, finished }) => [index, finished]),
      }));
      throw new Error('Reader did not complete after observed scrolling: ' + JSON.stringify(observation), { cause: error });
    });
    assert.deepEqual(await page.evaluate(() => window.__readerFixture.finishPending),
      { kind: 'progress', chapterId: 11, session, index: 3, finished: true });
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.session), session, 'pending save cannot release or advance');
    await page.evaluate(() => window.__readerFixture.finishReply());
    await page.waitForFunction(() => window.__readerFixture.activeChapter?.id === 12);
    const requests = await page.evaluate(() => window.__readerFixture.requests);
    const acknowledged = requests.findIndex(action => action.kind === 'progress' && action.finished && action.session === session);
    const released = requests.findIndex(action => action.kind === 'close-chapter' && action.session === session);
    const next = requests.findIndex(action => action.kind === 'chapter' && action.id === 12);
    assert.ok(acknowledged >= 0 && released > acknowledged && next > released);
    assert.equal(requests.filter(action => action.kind === 'chapter' && action.id === 12).length, 1);
    console.log('PASS: Continuous reading skips no unseen pages, ignores held chapter keys, and advances once only after the completion save is confirmed.');
  } finally { await page.close(); }
}
