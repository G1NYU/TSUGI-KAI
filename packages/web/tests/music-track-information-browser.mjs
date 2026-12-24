import assert from 'node:assert/strict';

export async function verifyMusicTrackInformationBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const entry = { id: 'abcdefghijk', title: 'Native fixture track', artist: 'Fixture artist', sourceId: yt, artworkURL: 'https://art.example/fixture.jpg' };
  const playlists = [
    { id: 'exact-containment', name: 'Two exact occurrences', tracks: [entry, entry] },
    { id: 'different-source', name: 'Same title, different source', tracks: [{ ...entry, sourceId: 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2' }] },
  ];
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));if(!localStorage.getItem('tsugi-independent-playlists-v1'))localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify(playlists)}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const queueActions = music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Track details', exact: true });
    const open = async () => {
      await queueActions.click();
      await page.getByRole('menuitem', { name: 'Track details', exact: true }).click();
      await dialog.waitFor();
    };
    await open();
    await dialog.getByText('Native fixture track', { exact: true }).waitFor();
    await dialog.getByText('Credited artists', { exact: true }).waitFor();
    await dialog.getByText('YouTube Music', { exact: true }).waitFor();
    await dialog.getByRole('button', { name: 'Navigation fixture album', exact: true }).waitFor();
    assert.equal(await dialog.getByText('Producer', { exact: true }).count(), 0, 'unprovided roles are not invented');
    assert.equal(await dialog.getByText('Album', { exact: true }).locator('..')
      .evaluate(row => getComputedStyle(row).backgroundColor), 'rgba(0, 0, 0, 0)', 'track metadata does not inherit alternating list stripes');
    const bounds = await dialog.boundingBox();
    assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= 440);
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Queue actions');
    const originalRow = music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).first();
    await originalRow.click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Track details', exact: true }).click();
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.dataset.ui === 'music-track-row');
    await open();
    const membership = dialog.getByRole('region', { name: 'In your playlists', exact: true });
    assert.equal(await membership.getByRole('button', { name: /Same title, different source/ }).count(), 0);
    await membership.getByRole('button', { name: /Two exact occurrences.*2 occurrences/ }).click();
    await dialog.waitFor({ state: 'detached' });
    await music.getByRole('heading', { name: 'Two exact occurrences', exact: true }).waitFor();
    await music.getByRole('button', { name: 'Edit playlist details', exact: true }).click();
    const editor = page.getByRole('dialog', { name: 'Edit playlist details', exact: true });
    await editor.getByRole('textbox', { name: 'Playlist name', exact: true }).fill('After hours');
    await editor.getByRole('textbox', { name: 'Description', exact: true }).fill('First set\nSecond set');
    await editor.getByRole('textbox', { name: 'Folder', exact: true }).fill('Listening');
    await editor.getByRole('combobox', { name: 'Cover artwork', exact: true }).selectOption('0');
    await editor.getByRole('button', { name: 'Save playlist details', exact: true }).click();
    await editor.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Edit playlist details');
    await music.getByRole('heading', { name: 'After hours', exact: true }).waitFor();
    await music.getByText('First set Second set', { exact: true }).waitFor();
    const persisted = await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1')).find(list => list.id === 'exact-containment'));
    assert.equal(persisted.description, 'First set\nSecond set');
    assert.equal(persisted.folder, 'Listening');
    assert.deepEqual(persisted.coverTrack, { id: entry.id, sourceId: yt });
    assert.equal(persisted.tracks.length, 2);
    const selectTracks = music.getByRole('button', { name: 'Select tracks', exact: true });
    const selection = page.getByRole('dialog', { name: 'Select playlist tracks', exact: true });
    await selectTracks.click();
    await selection.getByRole('checkbox', { name: /Native fixture track.*Playlist position 2/ }).check();
    await selection.getByRole('button', { name: 'Play selected next', exact: true }).click();
    await selection.waitFor({ state: 'detached' });
    await page.waitForFunction(() => document.activeElement?.textContent?.trim() === 'Select tracks');
    await page.waitForFunction(() => {
      const queued = JSON.parse(localStorage.getItem('tsugi-music-queue-v1') || '{}');
      return queued.queue?.length === 2 && queued.queue[1].playNext;
    });
    await selectTracks.click();
    await selection.getByRole('checkbox', { name: /Native fixture track.*Playlist position 2/ }).check();
    await selection.getByRole('button', { name: 'Review removal', exact: true }).click();
    const confirm = selection.getByRole('region', { name: 'Confirm playlist track removal', exact: true });
    await confirm.waitFor();
    assert.equal(await confirm.locator('li').count(), 1);
    await page.keyboard.press('Escape');
    await confirm.waitFor({ state: 'detached' });
    assert.equal(await selection.getByRole('checkbox', { name: /Native fixture track.*Playlist position 2/ }).isChecked(), true);
    await selection.getByRole('button', { name: 'Review removal', exact: true }).click();
    await confirm.getByRole('button', { name: 'Remove selected from playlist', exact: true }).click();
    await selection.waitFor({ state: 'detached' });
    const afterRemoval = await page.evaluate(() => ({
      tracks: JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1')).find(list => list.id === 'exact-containment').tracks,
      queue: JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue,
    }));
    assert.equal(afterRemoval.tracks.length, 1, 'removes only the selected duplicate occurrence');
    assert.equal(afterRemoval.queue.length, 2, 'playlist removal does not mutate live queue');


    await music.getByRole('navigation', { name: 'Music location' }).getByRole('button', { name: 'Previous music view', exact: true }).click();
    await open();
    await dialog.getByRole('button', { name: 'Navigation fixture artist', exact: true }).click();
    await dialog.waitFor({ state: 'detached' });
    await music.locator('[data-ui="music-collection-workspace"]').getByRole('heading', { name: 'Navigation fixture artist', exact: true }).waitFor();
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 1);
    console.log('PASS: compact Track details, exact playlist membership and multi-selection, and navigation without restarting audio.');
  } finally { await page.close(); }
}
