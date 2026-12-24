import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchDoubleFeatureBrowser({browser, origin, installDesktopFixture, screenshotDir}) {
  const page = await browser.newPage({viewport: {width: 1440, height: 900}, locale: 'en-GB', reducedMotion: 'reduce'});
  const art = await readFile(new URL('../public/design/watch/watch-movies.webp', import.meta.url));
  try {
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/')) return route.continue();
      if (url.startsWith('https://image.tmdb.org/t/p/w500/two-film-')) {
        return route.fulfill({contentType: 'image/webp', headers: {'access-control-allow-origin': '*'}, body: art});
      }
      return route.abort();
    });
    await page.addInitScript({content: `(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${function() {
      const host = window.aiostreamsApp, fixture = window.__stremioFixture, send = host.send.bind(host);
      const film = (tmdbId, name, runtime, productionCountries = ['KR']) => ({
        id: 'tmdb:movie:' + tmdbId, mediaType: 'movie', tmdbId, imdbId: 'tt' + tmdbId,
        name, runtime, productionCountries, genres: ['Thriller'], releaseInfo: '2022',
        poster: 'https://image.tmdb.org/t/p/w500/two-film-' + tmdbId + '.webp',
      });
      const titles = [
        film(9901, 'Night Shift', 104), film(9902, 'Paper Moon Road', 112), film(9903, 'Watched film', 90),
        film(9904, 'Wrong country', 98, ['US']), film(9905, 'Blank runtime', null), film(9906, 'Too long', 220),
      ];
      const queued = {id: 'tt9900', mediaType: 'movie', name: 'Existing first film'};
      fixture.profiles[0].collections = {favorites: [queued], queue: [queued]};
      const progress = {mediaType: 'movie', itemId: 'tt9903', videoId: 'tt9903', title: 'Watched film',
        episodeTitle: null, positionMs: 1200, durationMs: 120000, completed: false};
      fixture.profiles[0].history = [{updatedAt: 1, progress}];
      fixture.filmCalls = [];
      host.send = message => {
        const profileId = message.action?.profileId, action = message.action?.action;
        if (message.type !== 'stremio-request' || profileId !== 1) return send(message);
        const respond = data => queueMicrotask(() => fixture.emitPlayer({
          type: 'stremio-result', request: message.request, data: {profileId, ...data}, error: null,
        }));
        if (action?.kind === 'tmdb-film-catalog') {
          fixture.filmCalls.push({genre: action.genre, country: action.originCountry});
          return respond({mediaType: 'movie', items: titles});
        }
        if (action?.kind === 'tmdb-title') {
          const item = titles.find(title => [title.id, title.imdbId].includes(action.itemId));
          if (item) return respond({item});
        }
        return send(message);
      };
    }.toString()})();`});
    await page.goto(origin);
    await page.getByRole('button', {name: 'Movies & TV', exact: true}).first().click();
    const watch = page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] [data-profile-id="1"]').click();
    const hub = watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button', {name: 'Continue', exact: true}).click();
    await watch.getByRole('navigation', {name: 'Watch navigation'}).getByRole('button', {name: 'Your Taste', exact: false}).click();
    await watch.getByRole('group',{name:'Library views'}).getByRole('button',{name:'Taste Builder',exact:true}).press('Enter');
    const panel = watch.locator('[data-ui="watch-double-feature"]');
    await panel.locator(':scope > summary').press('Enter');
    const prompt = panel.getByRole('textbox', {name: 'What are you in the mood for?'});
    await prompt.fill('Korean thrillers under four hours, nothing I’ve seen');
    await panel.getByRole('button', {name: 'Find two films'}).click();
    await panel.getByRole('heading', {name: 'Tonight’s pairing'}).waitFor();
    assert.deepEqual(await panel.locator('ol strong').allTextContents(), ['Night Shift', 'Paper Moon Road']);
    assert.equal(await panel.getByText('216 min total').count(), 1);
    await page.waitForFunction(() => {
      const images = [...document.querySelectorAll('[data-ui="watch-double-feature"] .tsugi-double-poster img')];
      return images.length === 2 && images.every(image => image.complete && image.naturalWidth > 0 &&
        image.getBoundingClientRect().width <= 52 && image.getBoundingClientRect().height <= 77);
    });
    const snapshot = () => page.evaluate(() => ({
      calls: window.__stremioFixture.filmCalls,
      collections: window.__stremioFixture.profiles[0].collections,
      history: window.__stremioFixture.profiles[0].history,
    }));
    const before = await snapshot();
    assert.deepEqual(before.calls, [{genre: 53, country: 'KR'}]);
    assert.deepEqual(before.collections.queue.map(film => film.id), ['tt9900']);
    for (const width of [1440, 440]) {
      await page.setViewportSize({width, height: 900});
      const add = panel.getByRole('button', {name: 'Add both to Queue'});
      await add.scrollIntoViewIfNeeded();
      const bounds = await add.boundingBox();
      assert.ok(bounds && bounds.height >= 44 && bounds.x >= 0 && bounds.x + bounds.width <= width + 1);
      assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1));
      if (screenshotDir) await page.screenshot({path: join(screenshotDir, `watch-double-feature-${width}.png`), animations: 'disabled'});
    }
    await panel.getByRole('button', {name: 'Add both to Queue'}).press('Enter');
    await panel.getByRole('status').getByText('Both films are in your Queue.').waitFor();
    const after = await snapshot();
    assert.deepEqual(after.collections.queue.map(film => film.id), ['tt9900', 'tmdb:movie:9901', 'tmdb:movie:9902']);
    assert.deepEqual(after.collections.favorites, before.collections.favorites);
    assert.deepEqual(after.history, before.history);
  } finally { await page.close(); }
}
