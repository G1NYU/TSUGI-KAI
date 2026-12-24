import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyMusicReleaseFeedbackBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const sourceId = 'c41b1bb5-fb2c-4c28-9c2d-7fb87029d8f6';
  const source = { id: sourceId, kind: 'eclipse', url: 'https://music-release.test/manifest.json',
    manifest: { id: 'release.fixture', name: 'Release fixture', version: '1', resources: ['search', 'stream', 'album'] } };
  const albums = Array.from({ length: 5 }, (_, i) => ({
    id: 'album-' + i, title: 'Fixture album ' + (i + 1), type: 'album', artist: 'Fixture artist',
    artworkURL: 'https://music-release.test/cover-' + i + '.svg',
  }));
  const lists = [albums[0], ...albums.slice(2)].map(album => ({
    id: 'saved-' + album.id, name: album.title,
    collection: { sourceId, id: album.id, type: 'album' },
    tracks: [{ id: 'track-' + album.id, title: 'Track from ' + album.title, artist: album.artist, artworkURL: album.artworkURL, sourceId }],
  }));
  lists.splice(1, 0, { id: 'user-playlist', name: 'Fixture personal playlist', tracks: [] });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify(${JSON.stringify([source])}));localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify(lists)}));` });
    await page.route('**/*', route => {
      const request = new URL(route.request().url());
      if (request.origin === origin) return route.continue();
      if (request.hostname !== 'music-release.test') return route.abort();
      if (request.pathname === '/search') {
        return route.fulfill({ json: { albums }, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      if (/^\/cover-\d\.svg$/.test(request.pathname)) {
        const colors = ['#867260', '#655a89', '#a86061', '#708086', '#a88453'];
        const color = colors[Number(request.pathname.at(-5))];
        return route.fulfill({ contentType: 'image/svg+xml', body:
          `<svg xmlns="http://www.w3.org/2000/svg" width="384" height="384"><rect width="384" height="384" fill="${color}"/><circle cx="192" cy="192" r="128" fill="#222"/><circle cx="192" cy="192" r="64" fill="${color}"/></svg>` });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sidebar = music.getByRole('navigation', { name: 'Music sections' });
    const savedTracks = sidebar.getByRole('button', { name: 'Saved tracks', exact: true });
    const playlist = sidebar.getByRole('button', { name: 'Open saved collection: Fixture personal playlist', exact: true });
    const albumToggle = sidebar.getByRole('button', { name: 'Saved albums', exact: true });
    const albumButtons = sidebar.getByRole('button', { name: /^Open saved collection: Fixture album / });
    await albumToggle.waitFor();
    assert.equal(await albumToggle.getAttribute('aria-expanded'), 'true');
    assert.equal(await albumButtons.count(), 3);
    await sidebar.getByRole('button', { name: 'Show all saved albums', exact: true }).press('Enter');
    const lastAlbum = sidebar.getByRole('button', { name: 'Open saved collection: Fixture album 5', exact: true });
    await lastAlbum.waitFor();
    assert.equal(await albumButtons.count(), 4);
    await lastAlbum.click();
    await music.getByRole('heading', { name: 'Fixture album 5', exact: true }).waitFor();
    await sidebar.getByRole('button', { name: 'Show fewer saved albums', exact: true }).press('Enter');
    await lastAlbum.waitFor({ state: 'detached' });
    assert.equal(await albumButtons.count(), 3);
    await albumToggle.press('Space');
    assert.equal(await albumToggle.getAttribute('aria-expanded'), 'false');
    assert.equal(await albumButtons.count(), 0);
    assert.ok(await playlist.isVisible());
    assert.ok(await savedTracks.isVisible());
    await albumToggle.press('Enter');
    assert.equal(await albumButtons.count(), 3);

    await sidebar.getByRole('button', { name: 'Search', exact: true }).click();
    const input = music.getByRole('textbox', { name: 'Search music', exact: true });
    await input.fill('release fixture');
    await input.press('Enter');
    const collections = music.locator('.tsugi-search-collections');
    const saved = collections.getByRole('button', { name: /Fixture album 1/ });
    const unsaved = collections.getByRole('button', { name: /Fixture album 2/ });
    await saved.getByText('Saved', { exact: true }).waitFor();
    assert.equal(await unsaved.getByText('Saved', { exact: true }).count(), 0);
    await page.waitForFunction(() => Array.from(document.querySelectorAll('.tsugi-search-collections button img')).slice(0, 2)
      .filter(image => image.complete && image.naturalWidth > 0).length === 2);
    assert.ok(await saved.locator('img').evaluate(node=>{
      const css=getComputedStyle(node);
      return css.outlineWidth==='1px'&&css.outlineOffset==='-1px'&&css.outlineColor==='rgba(255, 255, 255, 0.1)';
    }),'the neutral artwork edge is inset, leaving the search tile geometry unchanged');
    for (const [width, height] of [[2048, 1124], [1440, 900], [700, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      const header = music.locator('.tsugi-music-section-header');
      const transfer = header.getByRole('button', { name: 'My Library', exact: true });
      const form = music.locator('.oto-catalog-search');
      const submit = form.getByRole('button', { name: 'Search', exact: true });
      const boxes = await Promise.all([header.boundingBox(), transfer.boundingBox(), form.boundingBox(),
        input.boundingBox(), submit.boundingBox(), saved.locator('img').boundingBox(), unsaved.locator('img').boundingBox()]);
      const [heading, libraryAction, formBox, query, action, savedArt, unsavedArt] = boxes;
      assert.ok(boxes.every(Boolean), `all search controls and artwork have boxes at ${width}px`);
      assert.ok(formBox.y - (heading.y + heading.height) >= 19, 'heading and query have deliberate separation');
      assert.ok(libraryAction.y + libraryAction.height <= heading.y + heading.height, 'My Library belongs to the heading, not the input');
      assert.ok(action.x >= query.x + query.width + 7, 'Search remains clear of the field');
      assert.ok(Math.abs(action.y - query.y) <= 1 && Math.abs(action.height - query.height) <= 1,
        `Search and field share a baseline at ${width}px (${action.y}/${action.height} vs ${query.y}/${query.height})`);
      assert.ok(action.x + action.width <= width + 1, 'Search action fits the current window');
      assert.ok(Math.abs(savedArt.y - unsavedArt.y) <= 1, 'saved state does not move the artwork above its neighbors');
      if (width <= 760) {
        const railArt = await albumButtons.first().locator('.oto-rail-cover').boundingBox();
        assert.ok(railArt && Math.abs(railArt.width - railArt.height) <= 1, 'compact album artwork remains square');
      }
      if (screenshotDir && (width === 2048 || width === 700)) {
        await page.screenshot({ path: join(screenshotDir, `music-search-release-feedback-${width}.png`), animations: 'disabled' });
      }
    }
    console.log('PASS: Music’s rail previews three albums, expands and collapses with the keyboard while preserving playlists; saved and unsaved results stay aligned across desktop and compact Search.');
  } finally { await page.close(); }
}
