import assert from 'node:assert/strict';

function installAlbumDiscsFixture() {
  const host = window.aiostreamsApp;
  const sends = new Set(), send = host.send.bind(host), subscribe = host.subscribe.bind(host);
  host.send = message => {
    if (message.type === 'youtube-music-request' && message.operation === 'browse' && message.value === 'MPREfixtureNav')
      sends.add(message.request);
    return send(message);
  };
  host.subscribe = listener => subscribe(message => {
    if (message.type !== 'youtube-music-result' || !sends.has(message.request) || !message.data)
      return listener(message);
    const data = structuredClone(message.data);
    const contents = data.contents.twoColumnBrowseResultsRenderer.secondaryContents.sectionListRenderer.contents;
    const row = (title, id) => ({ musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } }],
    } });
    const disc = (label, tracks) => ({ musicShelfRenderer: { title: { runs: [{ text: label }] }, contents: tracks } });
    contents.splice(0, 1,
      disc('Disc 2', [row('Repeated recording', 'abcdefghijk'), row('Disc two finish', 'abcdefghijm')]),
      disc('Disc 1', [row('Repeated recording', 'abcdefghijk'), row('Disc one finish', 'abcdefghijl')]));
    return listener({ ...message, data });
  });
}

export async function verifyMusicAlbumDiscsBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installAlbumDiscsFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to album: Navigation fixture album', exact: true }).click();
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const discs = detail.getByRole('group', { name: 'Album discs', exact: true });
    const rows = detail.locator('.tsugi-track-play-target');
    const titles = () => rows.evaluateAll(items => items.map(button => button.getAttribute('aria-label')));
    await discs.waitFor();
    assert.deepEqual(await titles(), ['Repeated recording', 'Disc one finish', 'Repeated recording', 'Disc two finish']);
    await discs.getByRole('button', { name: 'Disc 1', exact: true }).click();
    assert.deepEqual(await titles(), ['Repeated recording', 'Disc one finish']);
    await detail.getByRole('button', { name: 'Disc one finish', exact: true }).click();
    const loads = () => page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').map(message => message.url));
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    await music.getByRole('region', { name: 'Music player', exact: true }).getByRole('button', { name: 'Next track', exact: true }).click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length === 2);
    await discs.getByRole('button', { name: 'All discs', exact: true }).click();
    assert.deepEqual((await loads()).map(url => new URL(url).searchParams.get('v')), ['abcdefghijl', 'abcdefghijk']);
    const repeats = detail.getByRole('button', { name: 'Repeated recording', exact: true });
    assert.equal(await repeats.nth(0).getAttribute('aria-current'), null);
    assert.equal(await repeats.nth(1).getAttribute('aria-current'), 'true');
    console.log('PASS: explicit album discs sort by number; playing a filtered track follows the complete album and highlights its exact duplicate occurrence.');
  } finally { await page.close(); }
}
