import assert from 'node:assert/strict';

export async function verifyMusicSavedOwnerBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const unavailable = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
  const sameTitle = { title: 'Identical recording label', artist: 'Identical artist label' };
  const id = 'abcdefghijk';
  const playlists = [
    { id: 'unavailable-ownership', name: 'Unavailable source', tracks: [{ id, sourceId: unavailable, ...sameTitle }] },
    { id: 'verified-ownership', name: 'Connected source', tracks: [{ id, sourceId: yt, ...sameTitle }] },
  ];
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify(playlists)}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    await music.getByRole('button', { name: 'Open saved collection: Unavailable source', exact: true }).click();
    const row = music.locator('[data-ui="tsugi-library"]').getByRole('button', { name: sameTitle.title, exact: true });
    const state = () => page.evaluate(() => ({
      loads: window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load'),
      searches: window.__readerFixture.musicMetadataRequests.filter(message => /^search/.test(message.operation)),
    }));
    const before = await state();
    await row.click();
    await music.getByRole('alert').filter({ hasText: 'Connect the original music source to play this track.' }).waitFor();
    assert.deepEqual(await state(), before, 'a missing owner does not search, restart or retarget audio');
    await music.getByRole('button', { name: 'Open saved collection: Connected source', exact: true }).click();
    await row.click();
    await page.waitForFunction(count => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length === count + 1, before.loads.length);
    assert.equal((await state()).loads.at(-1).url, 'https://www.youtube.com/watch?v=' + id);
    console.log('PASS: saved provider identities are never retargeted to the selected source or restarted after a missing-owner click.');
  } finally { await page.close(); }
}
