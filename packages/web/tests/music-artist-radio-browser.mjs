import assert from 'node:assert/strict';

function installArtistRadioFixture() {
  const host = window.aiostreamsApp;
  host.youtubeMusicArtistRadio = true;
  host.youtubeMusicAlbumRadio = true;
  const artistRequests = new Map(), radioRequests = [], listeners = new Set();
  const originalSend = host.send.bind(host);
  const originalSubscribe = host.subscribe.bind(host);
  host.subscribe = listener => {
    listeners.add(listener);
    const close = originalSubscribe(message => {
      if (!artistRequests.has(message.request) || message.type !== 'youtube-music-result' || !message.data)
        return listener(message);
      const data = structuredClone(message.data);
      if (artistRequests.get(message.request) === 'UCfixtureNav') {
        const header = data.header.musicImmersiveHeaderRenderer;
        header.startRadioButton = { buttonRenderer: { navigationEndpoint: { watchPlaylistEndpoint: { playlistId: 'RDEMfixture' } } } };
      } else {
        const header = data.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents[0].musicResponsiveHeaderRenderer;
        header.buttons = [
          { musicPlayButtonRenderer: { playNavigationEndpoint: { watchPlaylistEndpoint: { playlistId: 'OLAK5uy_fixture' } } } },
          { menuRenderer: { items: [{ menuNavigationItemRenderer: { icon: { iconType: 'MIX' },
            navigationEndpoint: { watchPlaylistEndpoint: { playlistId: 'RDAMPLOLAK5uy_fixture' } } } }] } },
        ];
      }
      return listener({ ...message, data });
    });
    return () => { listeners.delete(listener); close(); };
  };
  host.send = message => {
    if (message.type === 'youtube-music-request' && message.operation === 'browse' && ['UCfixtureNav', 'MPREfixtureNav'].includes(message.value))
      artistRequests.set(message.request, message.value);
    if (message.type === 'youtube-music-request' && ['artist-rd', 'album-rd'].includes(message.operation)) {
      radioRequests.push(message);
      return;
    }
    return originalSend(message);
  };
  window.__artistRadioFixture = {
    requests: radioRequests,
    reply(request) {
      const row = { playlistPanelVideoRenderer: {
        videoId: 'abcdefghijn', title: { runs: [{ text: 'Artist radio song' }] },
        longBylineText: { runs: [{ text: 'Fixture artist' }] },
        navigationEndpoint: { watchEndpoint: { videoId: 'abcdefghijn' } },
      } };
      const content = { musicQueueRenderer: { content: { playlistPanelRenderer: { contents: [row] } } } };
      const data = { contents: { singleColumnMusicWatchNextResultsRenderer: { tabbedRenderer: {
        watchNextTabbedResultsRenderer: { tabs: [{ tabRenderer: { content } }] },
      } } } };
      for (const listener of listeners) listener({ type: 'youtube-music-result', request, data, error: null });
    },
  };
}

export async function verifyMusicArtistRadioBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installArtistRadioFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const station = detail.getByRole('button', { name: 'Start artist radio', exact: true });
    const open = async () => {
      await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Go to artist: Navigation fixture artist', exact: true }).click();
      await station.waitFor();
    };
    const calls = () => page.evaluate(() => window.__artistRadioFixture.requests);
    const loads = () => page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load'));
    const reply = id => page.evaluate(id => window.__artistRadioFixture.reply(id), id);
    await open();
    assert.deepEqual(await calls(), [], 'opening the artist alone must not start radio');
    await station.click();
    const [old] = await calls();
    assert.equal(old.value, 'UCfixtureNav', 'send only the verified artist, not a radio ID or a URL');
    await detail.getByRole('button', { name: 'Back to music', exact: true }).click();
    await reply(old.request);
    assert.equal((await loads()).length, 1, 'a stale station cannot take over playback');
    await open();
    await station.click();
    const [, fresh] = await calls();
    assert.notEqual(fresh.request, old.request);
    await reply(fresh.request);
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length === 2);
    assert.equal((await loads()).at(-1).url, 'https://www.youtube.com/watch?v=abcdefghijn');
    await detail.getByRole('button', { name: 'Back to music', exact: true }).click();
    await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to album: Navigation fixture album', exact: true }).click();
    assert.equal((await calls()).length, 2, 'opening the album does not start radio');
    await detail.getByRole('button', { name: 'Start album radio', exact: true }).click();
    const album = (await calls()).at(-1);
    assert.deepEqual({ operation: album.operation, value: album.value }, { operation: 'album-rd', value: 'MPREfixtureNav' });
    await reply(album.request);
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length === 3);
    console.log('PASS: artist and edition-owned album radio require explicit start and ignore stale results.');
  } finally { await page.close(); }
}
