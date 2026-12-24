import assert from 'node:assert/strict';

function installPagedPlaylistHistoryFixture() {
  const bridge = window.aiostreamsApp;
  bridge.youtubeMusicPaging = true;
  const send = bridge.send.bind(bridge);
  const subscribe = bridge.subscribe.bind(bridge);
  const listeners = new Set(), pages = new Map();
  const state = window.__pagedPlaylistHistory = { opens: 0, next: 0, changed: false };
  bridge.subscribe = listener => {
    listeners.add(listener);
    const remove = subscribe(listener);
    return () => { listeners.delete(listener); remove(); };
  };
  const tracks = (...numbers) => numbers.map(n => ({ musicResponsiveListItemRenderer: {
    playlistItemData: { videoId: 'abcdefghij' + n.toString(36) },
    flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Paged song ' + n }] } } }],
  } }));
  bridge.send = message => {
    if (message.type !== 'youtube-music-request' || !['page-open', 'page-next', 'page-stop'].includes(message.operation)) return send(message);
    const reply = (data, error = null) => queueMicrotask(() => {
      for (const listener of listeners) listener({ type: 'youtube-music-result', request: message.request, data, error });
    });
    const [scope, type, seed] = message.value.split('\n');
    if (message.operation === 'page-open') {
      if (type !== 'collection' || seed !== 'VLfixtureplaylist') return reply(null, 'Unexpected fixture route');
      state.opens++;
      pages.set(scope, 0);
      return reply({ more: true, contents: [{ musicPlaylistShelfRenderer: { contents: tracks(1, 2) } }] });
    }
    if (message.operation === 'page-stop') { pages.delete(scope); return reply({ closed: true }); }
    const at = pages.get(scope);
    if (at === undefined) return reply(null, 'Expired fixture scope');
    state.next++;
    pages.set(scope, at + 1);
    return at === 0 ? reply({ more: true, rows: state.changed ? tracks(9, 4) : tracks(3, 4) })
      : reply({ more: false, rows: tracks(5) });
  };
}

export async function verifyMusicPagedPlaylistHistoryBrowser({ browser, origin, installDesktopFixture }) {
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  for (const changed of [false, true]) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
    page.setDefaultTimeout(20_000);
    try {
      await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installPagedPlaylistHistoryFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      const music = page.locator('[data-page="music"]');
      const sections = music.getByRole('navigation', { name: 'Music sections' });
      await sections.getByRole('button', { name: 'Search', exact: true }).click();
      await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('fixture');
      await music.getByRole('button', { name: 'Search', exact: true }).last().click();
      await music.getByRole('button', { name: /Fixture playlist/ }).click();
      const collection = music.getByRole('region', { name: 'Music collection', exact: true });
      const more = collection.getByRole('button', { name: 'Load more tracks', exact: true });
      await more.click();
      await collection.getByText('Paged song 4', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.__pagedPlaylistHistory.next), 1);
      await sections.getByRole('button', { name: 'Library', exact: true }).click();
      await collection.waitFor({ state: 'detached' });
      await music.getByRole('navigation', { name: 'Music location' }).getByRole('button', { name: 'Previous music view', exact: true }).click();
      await collection.getByText('Paged song 4', { exact: true }).waitFor();
      assert.equal(await page.evaluate(() => window.__pagedPlaylistHistory.next), 1, 'no replay on return');
      await page.evaluate(changed => { window.__pagedPlaylistHistory.changed = changed; }, changed);
      await more.click();
      if (changed) {
        await collection.getByRole('status').filter({ hasText: 'This playlist changed.' }).waitFor();
        await collection.getByText('Paged song 9', { exact: true }).waitFor();
        assert.equal(await collection.getByText('Paged song 3', { exact: true }).count(), 0, 'stale entries cannot be appended to different playlist');
        assert.equal(await page.evaluate(() => window.__pagedPlaylistHistory.next), 2);
      } else {
        await collection.getByText('Paged song 5', { exact: true }).waitFor();
        assert.equal(await collection.locator('.tsugi-remote-track-play').count(), 5);
        assert.equal(await page.evaluate(() => window.__pagedPlaylistHistory.next), 3, 'one replay plus one new page');
      }
    } finally { await page.close(); }
  }
  console.log('PASS: playlist Back restores loaded pages, replays only for Load more, and rejects a different provider order before appending.');
}
