import assert from 'node:assert/strict';

export async function verifySmartPlaylistsBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1180, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const unplugged = 'f0117890-581e-4e31-b8ce-16600f27e71c';
  const queueKey = 'tsugi-music-queue-v1';
  const libraryKey = 'tsugi-independent-playlists-v1';
  const playlists = [{ id: 'tsugi-saved-tracks', name: 'Liked tracks', tracks: [
    { id: 'abcdefghijk', sourceId: yt, title: 'Connected favourite', artist: 'Demo artist' },
    { id: 'abcdefghijk', sourceId: unplugged, title: 'Disconnected favourite', artist: 'Demo artist' },
  ] }];
  const queue = { version: 1, queue: [{ id: 'bcdefghijkl', queueSourceId: yt, title: 'Existing queue', artist: 'Demo artist' }], index: 0, position: 0, shuffle: false, repeat: 'off' };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));
      if(!localStorage.getItem('${libraryKey}')) localStorage.setItem('${libraryKey}',JSON.stringify(${JSON.stringify(playlists)}));
      if(!localStorage.getItem('${queueKey}')) localStorage.setItem('${queueKey}',JSON.stringify(${JSON.stringify(queue)}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const open = async () => {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      const music = page.locator('[data-page="music"]');
      await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Library', exact: true }).click();
      const library = music.locator('[data-ui="tsugi-library"]');
      await library.getByRole('button', { name: 'Smart playlists', exact: true }).click();
      return library.getByRole('region', { name: 'Smart playlists', exact: true });
    };
    const smart = await open();
    const preview = smart.getByRole('region', { name: 'Smart playlist preview', exact: true });
    await smart.getByRole('textbox', { name: 'Playlist name', exact: true }).fill('Favourite discoveries');
    await smart.getByRole('checkbox', { name: 'Liked', exact: true }).check();
    await preview.getByText('Connected favourite', { exact: true }).waitFor();
    const unavailable = preview.getByRole('listitem').filter({ hasText: 'Disconnected favourite' });
    await unavailable.getByText('Unavailable', { exact: true }).waitFor();
    await smart.getByRole('button', { name: 'Save rules', exact: true }).click();
    await smart.getByText('Smart playlist saved.', { exact: true }).waitFor();
    const queueInStorage = () => page.evaluate(key => JSON.parse(localStorage.getItem(key)), queueKey);
    assert.deepEqual((await queueInStorage()).queue, queue.queue);
    assert.deepEqual(await page.evaluate(key => JSON.parse(localStorage.getItem(key)), libraryKey), playlists);

    const reloaded = await open();
    await reloaded.getByRole('combobox', { name: 'Saved smart playlists' }).selectOption({ label: 'Favourite discoveries' });
    await reloaded.getByRole('button', { name: 'Add available to queue', exact: true }).click();
    await page.waitForFunction(key => JSON.parse(localStorage.getItem(key))?.queue.length === 2, queueKey);
    assert.deepEqual((await queueInStorage()).queue.map(track => track.queueSourceId), [yt, yt]);
    await reloaded.getByRole('checkbox', { name: 'Local files', exact: true }).check();
    await reloaded.getByText('No tracks match these rules.', { exact: true }).waitFor();
    await reloaded.getByRole('button', { name: 'Save rules', exact: true }).click();
    await reloaded.getByText('Smart playlist saved.', { exact: true }).waitFor();
    assert.equal((await queueInStorage()).queue.length, 2);
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    await page.setViewportSize({ width: 760, height: 900 });
    const save = reloaded.getByRole('button', { name: 'Save rules', exact: true });
    await save.focus();
    assert.equal(await save.evaluate(el => el === document.activeElement), true);
    assert.equal(await reloaded.evaluate(el => el.scrollWidth <= el.clientWidth + 1), true);
    assert.deepEqual(errors, []);
    console.log('PASS: Smart Playlist preview, saved rules after reload, original disconnected owner, explicit queue action, unchanged manual list and active queue on edit; compact layout and keyboard focus.');
  } finally { await page.close(); }
}
