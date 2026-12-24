import assert from 'node:assert/strict';

export async function verifyMusicLibraryHistoryBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const now = Date.now();
  const playlists = [{ id: 'history-fixture', name: 'History fixture songs', addedAt: now - 100, tracks: [
    { id: 'abcdefghijk', sourceId: yt, title: 'Shared title Z', artist: 'Recorded artist' },
    { id: 'abcdefghijl', sourceId: yt, title: 'Shared title A', artist: 'Recorded artist' },
    { id: 'abcdefghijm', sourceId: yt, title: 'Other song', artist: 'Recorded artist' },
  ] }, {
    id: 'newly-saved', name: 'Most recently added', tracks: [], addedAt: now - 10,
  }, { id: 'earlier-unknown', name: 'Undated legacy playlist', tracks: [] }];
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify(playlists)}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    const location = music.getByRole('navigation', { name: 'Music location' });
    const library = music.locator('[data-ui="tsugi-library"]');
    await sections.getByRole('button', { name: 'Library', exact: true }).click();
    const added = library.getByRole('region', { name: 'Recently added collections', exact: true });
    await added.waitFor();
    assert.deepEqual(await added.locator('.tsugi-library-card strong').allTextContents(), ['Most recently added', 'History fixture songs']);

    await music.getByRole('button', { name: 'Open saved collection: History fixture songs', exact: true }).click();
    await library.getByRole('heading', { name: 'History fixture songs', exact: true }).waitFor();
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await location.getByRole('button', { name: 'Previous music view', exact: true }).click();
    const filter = library.getByRole('textbox', { name: 'Find tracks', exact: true });
    const sort = library.getByRole('combobox', { name: 'Sort tracks', exact: true });
    await filter.fill('Shared title');
    const sourceFilter = library.getByRole('combobox', { name: 'Filter music source', exact: true });
    await sourceFilter.click();
    await page.getByRole('listbox').getByRole('option', { name: 'YouTube Music', exact: true }).click();
    await sort.selectOption('title');
    await sort.focus();
    await music.dispatchEvent('mouseup', { button: 4, bubbles: true });
    await music.getByRole('heading', { name: 'Search music', exact: true }).waitFor();
    await library.waitFor({ state: 'detached' });
    await location.getByRole('button', { name: 'Previous music view', exact: true }).click();
    await library.getByRole('heading', { name: 'History fixture songs', exact: true }).waitFor();
    assert.equal(await filter.inputValue(), 'Shared title');
    assert.equal(await sort.inputValue(), 'title');
    assert.equal(await sourceFilter.textContent(), 'YouTube Music');
    assert.deepEqual(await library.locator('.tsugi-collection-row .tsugi-track-play-target').evaluateAll(rows => rows.map(row => row.getAttribute('aria-label'))), ['Shared title A', 'Shared title Z']);
    await page.waitForFunction(() => document.activeElement?.dataset.musicNavKey === 'library-sort');
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: Back restores the unmounted Library selection, filter, source, ordering and keyboard focus without starting playback.');
  } finally { await page.close(); }
}
