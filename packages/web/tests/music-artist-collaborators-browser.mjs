import assert from 'node:assert/strict';

function installArtistCreditFixture() {
  const host = window.aiostreamsApp;
  const artistRequests = new Set();
  const send = host.send.bind(host);
  const subscribe = host.subscribe.bind(host);
  host.send = message => {
    if (message.type === 'youtube-music-request' && message.operation === 'browse' && message.value === 'UCfixtureNav')
      artistRequests.add(message.request);
    return send(message);
  };
  host.subscribe = listener => subscribe(message => {
    if (message.type !== 'youtube-music-result' || !artistRequests.has(message.request) || !message.data)
      return listener(message);
    const data = structuredClone(message.data);
    const shelves = data.contents.singleColumnBrowseResultsRenderer.tabs[0].tabRenderer.content.sectionListRenderer.contents;
    const row = shelves[0].musicShelfRenderer.contents[0].musicResponsiveListItemRenderer;
    row.flexColumns[1].musicResponsiveListItemFlexColumnRenderer.text.runs.splice(1, 0,
      { text: ' & ' }, { text: 'Credited artist fixture', navigationEndpoint: { browseEndpoint: { browseId: 'UCfixtureCollaborator' } } });
    return listener({ ...message, data });
  });
}

export async function verifyMusicArtistCollaboratorsBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installArtistCreditFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to artist: Navigation fixture artist', exact: true }).click();
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const collaborators = detail.getByRole('region', { name: 'Credited collaborators', exact: true });
    const entry = collaborators.getByRole('button', { name: 'Credited artist fixture', exact: true });
    await entry.waitFor();
    assert.equal(await collaborators.getByRole('button').count(), 1, 'recommendations and the current artist are not co-credits');
    await detail.getByRole('region', { name: 'Similar artists', exact: true }).getByRole('button', { name: 'Navigation related artist', exact: true }).waitFor();
    await entry.click();
    await page.waitForFunction(() => window.__readerFixture.musicMetadataRequests.some(message =>
      message.operation === 'browse' && message.value === 'UCfixtureCollaborator'));
    await detail.getByRole('button', { name: 'Back to artist', exact: true }).click();
    await entry.waitFor();
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    console.log('PASS: artist collaborations show explicit co-credits separately from recommendations and navigate to the verified original artist.');
  } finally { await page.close(); }
}
