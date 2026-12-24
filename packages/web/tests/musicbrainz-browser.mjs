import assert from 'node:assert/strict';
import { join } from 'node:path';

function installMusicBrainzFixture(cover = false) {
  if (window.top !== window) return;
  const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
  put('tsugi-startup-area-v1', 'music');
  put('tsugi-onboarding-complete-v1', true);
  put('aiostreams-desktop-music-remember-v1', true);
  put('aiostreams-desktop-music-sources-v1', [{
    id: 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9', kind: 'youtube-music', url: 'https://music.youtube.com/',
  }]);
  const bridge = window.aiostreamsApp;
  const replies = new Set();
  const albumRequests = new Set();
  const events = [];
  window.__musicBrainzFixture = {
    events,
    reply(message) { for (const listener of replies) listener(message); },
  };
  window.aiostreamsApp = {
    ...bridge,
    musicBrainzAlbum: true,
    musicBrainzCatalogue: true,
    musicBrainzCredits: true,
    musicBrainzEditions: true,
    musicBrainzAppearances: true,
    subscribe(listener) {
      replies.add(listener);
      const dispose = bridge.subscribe(message => {
        if (!cover || message.type !== 'youtube-music-result' || !albumRequests.has(message.request) || !message.data)
          return listener(message);
        const data = structuredClone(message.data);
        const header = data.contents.twoColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents[0].musicResponsiveHeaderRenderer;
        header.thumbnail = { musicThumbnailRenderer: { thumbnail: { thumbnails: [
          { url: 'https://music-artwork.test/original.png', width: 512, height: 512 },
        ] } } };
        return listener({ ...message, data });
      });
      return () => { replies.delete(listener); dispose(); };
    },
    send(message) {
      if (message.type === 'youtube-music-request' && message.operation === 'browse' && message.value === 'MPREfixtureNav')
        albumRequests.add(message.request);
      if (message.type.startsWith('music-brainz-')) events.push(message);
      else bridge.send(message);
    },
  };
}

export async function verifyMusicBrainzBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const album = 'Navigation fixture album';
  const artist = 'Navigation fixture artist';
  const catalogueId = 'aa997ea0-2936-40bd-884d-3af8a0e064dc';
  const errors = [];
  const externalRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('request', request => { if (/musicbrainz\.org|coverartarchive\.org/.test(request.url())) externalRequests.push(request.url()); });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installMusicBrainzFixture.toString()})();` });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/')) return route.continue();
      if (url.startsWith('https://lh3.googleusercontent.com/tsugi-fixture=')) return route.fulfill({
        contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024"><rect width="1024" height="1024" fill="#37495b"/></svg>',
      });
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const activateSearch = music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true });
    await activateSearch.click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const openAlbum = async () => {
      await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Go to album: ' + album, exact: true }).click();
      await detail.getByRole('heading', { name: album, exact: true }).waitFor();
      const info = detail.locator('details.oto-reference-collection-info');
      if (await info.getAttribute('open') === null) await info.locator('summary').click();
    };
    const events = () => page.evaluate(() => window.__musicBrainzFixture.events);
    const lookup = detail.getByRole('button', { name: 'Look up album on MusicBrainz', exact: true });
    const openResult = detail.getByRole('link', { name: 'Open album group on MusicBrainz', exact: true });
    await openAlbum();
    await lookup.waitFor();
    assert.deepEqual(await events(), [], 'opening an album never sends a lookup');
    await lookup.click();
    const [first] = await events();
    assert.deepEqual(first, { type: 'music-brainz-album-lookup', request: first.request, title: album, artist });
    assert.match(first.request, /^musicbrainz-[0-9a-f]{32}$/);
    await detail.getByRole('button', { name: 'Back to music', exact: true }).click();
    assert.deepEqual((await events())[1], { type: 'music-brainz-cancel', request: first.request });
    await openAlbum();
    await lookup.click();
    const [, , second] = await events();
    assert.notEqual(first.request, second.request);
    const single = [{ id: catalogueId, title: album, 'artist-credit': [{
      artist: { id: '056e4f3e-d505-4dad-8ec1-d04f521cbb56', name: artist },
    }] }];
    const reply = (request, rows) => page.evaluate(({ request, rows }) => window.__musicBrainzFixture.reply({
      type: 'music-brainz-album-result', request, error: null, data: { count: rows.length, offset: 0, 'release-groups': rows },
    }), { request, rows });
    await reply(first.request, single);
    assert.equal(await openResult.count(), 0, 'a stale page cannot attach its result');
    await reply(second.request, [...single, { ...single[0], id: '056e4f3e-d505-4dad-8ec1-d04f521cbb56' }]);
    await detail.getByText('No unambiguous album match found.', { exact: true }).waitFor();
    assert.equal(await openResult.count(), 0);
    await lookup.click();
    const third = (await events()).at(-1);
    await reply(third.request, single);
    await openResult.waitFor();
    assert.equal(await openResult.getAttribute('href'), 'https://musicbrainz.org/release-group/' + catalogueId);
    assert.deepEqual(externalRequests, [], 'no renderer-side MusicBrainz or Cover Art Archive requests');
    assert.deepEqual(errors, []);
    if (screenshotDir) await page.screenshot({path: join(screenshotDir, 'musicbrainz-album-metadata.png'), animations: 'disabled'});
    await page.setViewportSize({ width: 440, height: 900 });
    await openResult.scrollIntoViewIfNeeded();
    assert.ok(await openResult.evaluate(link => {
      const bounds = link.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth && bounds.width > 0;
    }), 'MusicBrainz link fits the compact library without clipping');
    console.log('PASS: MusicBrainz lookup is explicit, metadata-only, cancellable on navigation, stale-safe and refuses ambiguous matches.');
  } finally { await page.close(); }
}

export async function verifyMusicBrainzArtworkBrowser({ browser, origin, installDesktopFixture }) {
  const title = 'Navigation fixture album', artist = 'Navigation fixture artist';
  const id = 'aa997ea0-2936-40bd-884d-3af8a0e064dc';
  const canonical = 'https://coverartarchive.org/release-group/' + id + '/front-500';
  const redirected = 'https://archive.org/download/tsugi-fixture/album-group.png';
  const provider = 'https://music-artwork.test/original.png';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  for (const mode of ['preserve', 'redirect', 'unavailable']) {
    const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
    page.setDefaultTimeout(20_000);
    const external = [];
    try {
      await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installMusicBrainzFixture.toString()})(${mode !== 'redirect'})` });
      // Chromium's request-stage interception can fulfill both legs; a
      // Playwright route callback is only guaranteed for the initial URL.
      const network = await page.context().newCDPSession(page);
      network.on('Fetch.requestPaused', async ({ requestId, request }) => {
        const url = request.url;
        const fulfill = (responseCode, responseHeaders = [], body = '') =>
          network.send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders, body });
        const image = () => fulfill(200, [{ name: 'Content-Type', value: 'image/png' }], png.toString('base64'));
        try {
          if (url === provider) await (mode === 'preserve' ? image() : fulfill(404));
          else if (url === canonical) {
            external.push(url);
            await fulfill(302, [{ name: 'Location', value: redirected }]);
          } else if (url === redirected) {
            external.push(url);
            await (mode === 'redirect' ? image() : fulfill(404));
          } else if (url.startsWith(origin + '/')) await network.send('Fetch.continueRequest', { requestId });
          else await network.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
        } catch (error) {
          if (!page.isClosed()) console.error('Cover fixture interception:', error);
        }
      });
      await network.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      const music = page.locator('[data-page="music"]');
      await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
      await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
      await music.getByRole('button', { name: 'Search', exact: true }).last().click();
      await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
      await page.getByRole('menuitem', { name: 'Go to album: ' + title, exact: true }).click();
      const detail = music.locator('[data-ui="music-collection-workspace"]');
      await detail.locator('details.oto-reference-collection-info summary').click();
      await detail.getByRole('button', { name: 'Look up album on MusicBrainz', exact: true }).click();
      await page.evaluate(({ id, title, artist }) => {
        const state = window.__musicBrainzFixture;
        state.reply({ type: 'music-brainz-album-result', request: state.events[0].request, error: null,
          data: { offset: 0, count: 1, 'release-groups': [{ id, title, 'artist-credit': [
            { artist: { name: artist, id: '056e4f3e-d505-4dad-8ec1-d04f521cbb56' } },
          ] }] } });
      }, { id, title, artist });
      await detail.getByRole('link', { name: 'Open album group on MusicBrainz', exact: true }).waitFor();
      const show = detail.getByRole('button', { name: 'Show group cover', exact: true });
      const portrait = detail.locator('.tsugi-collection-portrait');
      assert.deepEqual(external, [], 'metadata lookup does not fetch external artwork');
      if (mode === 'preserve') {
        await page.waitForFunction(provider => {
          const image = document.querySelector('.tsugi-collection-portrait img');
          return image?.currentSrc === provider && image.complete && image.naturalWidth;
        }, provider);
        assert.equal(await show.count(), 0, 'a successful provider cover suppresses the fallback');
        assert.equal(await portrait.locator('img').getAttribute('src'), provider);
      } else {
        await show.click();
        const group = detail.locator('[data-ui="musicbrainz-group-cover"]');
        if (mode === 'redirect') {
          await group.getByText('Cover Art Archive · Album group, not a specific edition', { exact: true }).waitFor();
          await page.waitForFunction(() => {
            const image = document.querySelector('[data-ui="musicbrainz-group-cover"] img');
            return image?.complete && image.naturalWidth > 0;
          });
        } else {
          await group.getByText('No group cover is available.', { exact: true }).waitFor();
          assert.equal(await group.locator('img').count(), 0);
        }
        assert.deepEqual(external, [canonical, redirected]);
        assert.equal(await portrait.locator('img').count(), 0, 'group artwork never replaces the edition portrait');
      }
    } finally { await page.close(); }
  }
  console.log('PASS: working provider covers win; absent or exhausted covers allow an explicit attributed group preview, including redirects and final 404.');
}

export async function verifyMusicBrainzCatalogueBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const title = 'Native fixture track', artist = 'Navigation fixture artist';
  const id = '056e4f3e-d505-4dad-8ec1-d04f521cbb56';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installMusicBrainzFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill(title);
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    const actions = music.locator('.tsugi-search-track-line').filter({ hasText: title }).getByRole('button', { name: 'Queue actions', exact: true });
    const events = () => page.evaluate(() => window.__musicBrainzFixture.events);
    const reply = (request, data) => page.evaluate(({ request, data }) => window.__musicBrainzFixture.reply({
      type: 'music-brainz-catalogue-result', request, data, error: null,
    }), { request, data });
    await actions.click();
    await page.getByRole('menuitem', { name: 'Track details', exact: true }).click();
    const details = page.getByRole('dialog', { name: 'Track details', exact: true });
    assert.deepEqual(await events(), [], 'opening track details sends no personal metadata');
    await details.getByRole('button', { name: 'Look up recording on MusicBrainz', exact: true }).click();
    const recording = (await events()).at(-1);
    assert.deepEqual(recording.lookup, { kind: 'recording', title, artist });
    await reply(recording.request, { count: 1, offset: 0, recordings: [
      { id, title, 'artist-credit': [{ artist: { name: artist, id: 'aa997ea0-2936-40bd-884d-3af8a0e064dc' } }] },
    ] });
    assert.equal(await details.getByRole('link', { name: 'Open recording on MusicBrainz', exact: true }).getAttribute('href'),
      'https://musicbrainz.org/recording/' + id);
    assert.equal((await events()).length, 1, 'recording match never fetches contributor metadata automatically');
    const credits = details.getByRole('region', { name: 'MusicBrainz credits', exact: true });
    const show = credits.getByRole('button', { name: 'Show MusicBrainz credits', exact: true });
    await show.click();
    const creditRequest = (await events()).at(-1);
    assert.deepEqual(creditRequest.lookup, { kind: 'recording-credits', id });
    const producerId = '647326c9-e6b8-4ed0-9c2e-2b12a35c77b2';
    const firstCreditId = '98e3e7e3-7de8-4f90-b614-8216399c313c';
    const rows = [
      { role: 'production', artistId: producerId, name: 'Named producer' },
      { role: 'featured', artistId: firstCreditId, name: 'Explicit featured artist' },
      { role: 'lyricist', artistId: 'aa997ea0-2936-40bd-884d-3af8a0e064dc', name: 'Named lyricist',
        work: { id: '26f43f59-e34c-457a-b309-657613aa4c7e', title: 'Linked composition' } },
    ];
    await credits.getByRole('button', { name: 'Cancel credits lookup', exact: true }).click();
    assert.deepEqual((await events()).at(-1), { type: 'music-brainz-cancel', request: creditRequest.request });
    await reply(creditRequest.request, { id, credits: rows });
    assert.equal(await credits.getByRole('link').count(), 0, 'a late cancelled result is never displayed');
    await show.click();
    const secondCredits = (await events()).at(-1);
    await reply(secondCredits.request, { id: producerId, credits: rows });
    await credits.getByText('MusicBrainz credits could not be loaded.', { exact: true }).waitFor();
    await show.click();
    const finalCredits = (await events()).at(-1);
    await reply(finalCredits.request, { id, credits: rows });
    assert.equal(await credits.getByRole('link', { name: 'Named producer', exact: true }).getAttribute('href'),
      'https://musicbrainz.org/artist/' + producerId);
    await credits.getByText(/Lyricist/).waitFor();
    await credits.getByRole('link', { name: 'Explicit featured artist', exact: true }).waitFor();
    await credits.getByRole('link', { name: 'Linked composition', exact: true }).waitFor();
    await details.getByRole('button', { name: artist, exact: true }).click();
    const catalogue = music.locator('[data-ui="music-collection-workspace"]');
    await catalogue.locator('details.oto-reference-collection-info summary').click();
    await catalogue.getByRole('button', { name: 'Look up artist on MusicBrainz', exact: true }).click();
    const artistLookup = (await events()).at(-1);
    assert.deepEqual(artistLookup.lookup, { kind: 'artist', name: artist });
    await reply(artistLookup.request, { count: 2, offset: 0, artists: [
      { id, name: artist }, { id: 'aa997ea0-2936-40bd-884d-3af8a0e064dc', name: artist },
    ] });
    await catalogue.getByText('No unambiguous artist match found.', { exact: true }).waitFor();
    assert.equal(await catalogue.getByRole('link', { name: 'Open artist on MusicBrainz', exact: true }).count(), 0);
    await catalogue.getByRole('button', { name: 'Look up artist on MusicBrainz', exact: true }).click();
    const retry = (await events()).at(-1);
    await reply(retry.request, { count: 1, offset: 0, artists: [{ id, name: artist }] });
    assert.equal(await catalogue.getByRole('link', { name: 'Open artist on MusicBrainz', exact: true }).getAttribute('href'),
      'https://musicbrainz.org/artist/' + id);
    const appearances = catalogue.getByRole('region', { name: 'MusicBrainz appearances', exact: true });
    const firstAppearance = { id: 'aa997ea0-2936-40bd-884d-3af8a0e064dc', title: 'Credited on this release', country: 'BE' };
    const secondAppearance = { id: '26f43f59-e34c-457a-b309-657613aa4c7e', title: 'Another appearance', country: 'XW' };
    assert.equal((await events()).some(event => event.lookup?.kind === 'artist-appearances'), false);
    await appearances.getByRole('button', { name: 'Browse MusicBrainz appearances', exact: true }).click();
    const firstPage = (await events()).at(-1);
    assert.deepEqual(firstPage.lookup, { kind: 'artist-appearances', id, offset: 0 });
    await reply(firstPage.request, { artistId: id, offset: 0, releases: [firstAppearance], next: 12, limited: false });
    await appearances.getByRole('link', { name: firstAppearance.title, exact: true }).waitFor();
    assert.equal((await events()).filter(event => event.lookup?.kind === 'artist-appearances').length, 1, 'pagination is manual');
    const more = appearances.getByRole('button', { name: 'Load more appearances', exact: true });
    await more.click();
    const nextPage = (await events()).at(-1);
    assert.deepEqual(nextPage.lookup, { kind: 'artist-appearances', id, offset: 12 });
    await reply(nextPage.request, { artistId: id, offset: 12, releases: [firstAppearance, secondAppearance], next: null, limited: true });
    await appearances.getByRole('link', { name: secondAppearance.title, exact: true }).waitFor();
    assert.equal(await appearances.getByRole('link').count(), 2);
    assert.equal(await more.count(), 0);
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    console.log('PASS: artist, recording and contributor lookups are explicit, reject ambiguity, stale replies and wrong recording IDs, and do not touch playback.');
  } finally { await page.close(); }
}

export async function verifyMusicBrainzEditionsBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const title = 'Navigation fixture album', artist = 'Navigation fixture artist';
  const groupId = '056e4f3e-d505-4dad-8ec1-d04f521cbb56';
  const first = 'aa997ea0-2936-40bd-884d-3af8a0e064dc', second = '26f43f59-e34c-457a-b309-657613aa4c7e';
  const canonical = 'https://coverartarchive.org/release/' + second + '/front-500';
  const redirected = 'https://archive.org/download/tsugi-fixture/selected-edition.png';
  const provider = 'https://music-artwork.test/original.png';
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  const images = [];
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installMusicBrainzFixture.toString()})(true);` });
    const network = await page.context().newCDPSession(page);
    network.on('Fetch.requestPaused', async ({ requestId, request }) => {
      const url = request.url;
      const fulfill = (responseCode, responseHeaders = [], body = '') =>
        network.send('Fetch.fulfillRequest', { requestId, responseCode, responseHeaders, body });
      const image = () => fulfill(200, [{ name: 'Content-Type', value: 'image/png' }], png.toString('base64'));
      try {
        if (url === canonical) {
          images.push(url);
          await fulfill(302, [{ name: 'Location', value: redirected }]);
        } else if (url === redirected) {
          images.push(url);
          await image();
        } else if (url === provider || url.startsWith('https://lh3.googleusercontent.com/tsugi-fixture=')) await image();
        else if (url.startsWith(origin + '/')) await network.send('Fetch.continueRequest', { requestId });
        else await network.send('Fetch.failRequest', { requestId, errorReason: 'BlockedByClient' });
      } catch (error) {
        if (!page.isClosed()) console.error('Edition cover fixture interception:', error);
      }
    });
    await network.send('Fetch.enable', { patterns: [{ urlPattern: '*', requestStage: 'Request' }] });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to album: ' + title, exact: true }).click();
    const catalogue = music.locator('[data-ui="music-collection-workspace"]');
    await catalogue.getByRole('heading', { name: title, exact: true }).waitFor();
    await catalogue.locator('details.oto-reference-collection-info summary').click();
    const events = () => page.evaluate(() => window.__musicBrainzFixture.events);
    const reply = (type, request, data) => page.evaluate(({ type, request, data }) => window.__musicBrainzFixture.reply({ type, request, data, error: null }), { type, request, data });
    const portrait = catalogue.locator('.tsugi-collection-portrait img');
    await page.waitForFunction(provider => {
      const img = document.querySelector('.tsugi-collection-portrait img');
      return img?.currentSrc === provider && img.complete && img.naturalWidth > 0;
    }, provider);
    const original = await portrait.getAttribute('src');
    await catalogue.getByRole('button', { name: 'Look up album on MusicBrainz', exact: true }).click();
    const groupRequest = (await events()).at(-1);
    await reply('music-brainz-album-result', groupRequest.request, { count: 1, offset: 0, 'release-groups': [
      { id: groupId, title, 'artist-credit': [{ artist: { name: artist, id: first } }] },
    ] });
    const editions = catalogue.getByRole('region', { name: 'MusicBrainz editions', exact: true });
    const browse = editions.getByRole('button', { name: 'Browse MusicBrainz editions', exact: true });
    await browse.waitFor();
    assert.equal((await events()).length, 1, 'release group match does not request editions automatically');
    await browse.click();
    const editionRequest = (await events()).at(-1);
    assert.deepEqual(editionRequest.lookup, { kind: 'group-editions', id: groupId });
    const rows = [
      { id: first, title, date: '1997', country: 'GB' },
      { id: second, title, date: '2002-05', country: 'BE', description: 'Second pressing' },
    ];
    await reply('music-brainz-catalogue-result', editionRequest.request, { groupId, limited: true, editions: rows });
    await editions.getByText('2002-05 · BE · Second pressing', { exact: true }).waitFor();
    assert.equal(images.length, 0, 'opening edition list does not download any artwork');
    await editions.getByRole('button', { name: 'Preview artwork for edition 2', exact: true }).click();
    const preview = editions.locator('[data-ui="musicbrainz-edition-cover"]');
    await preview.scrollIntoViewIfNeeded();
    await page.waitForFunction(() => {
      const img = document.querySelector('[data-ui="musicbrainz-edition-cover"] img');
      return img?.complete && img.naturalWidth > 0;
    });
    assert.deepEqual([...new Set(images)], [canonical, redirected]);
    assert.equal(await portrait.getAttribute('src'), original, 'an explicit MusicBrainz edition preview never replaces the provider album art');
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    console.log('PASS: MusicBrainz lists exact group editions only on request, and the selected cover preview never overrides provider art.');
  } finally { await page.close(); }
}
