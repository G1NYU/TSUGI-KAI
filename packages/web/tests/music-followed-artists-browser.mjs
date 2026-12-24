import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
import assert from 'node:assert/strict';

export async function verifyMusicFollowingBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const title = 'Navigation fixture artist';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' }).getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to artist: ' + title, exact: true }).click();
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const follow = detail.getByRole('button', { name: 'Follow artist', exact: true });
    const hero = detail.locator('header[data-kind="artist"]');
    const play = hero.getByRole('button', { name: /^Play (all|loaded tracks)$/ });
    const topSongs = detail.getByRole('heading', { name: 'Top songs', exact: true });
    await play.waitFor();
    assert.equal(await hero.getByRole('button', { name: 'Follow artist', exact: true }).count(), 1);
    for (const width of [1440, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      const [playBox, followBox, headingBox, heroBox] = await Promise.all(
        [play, follow, topSongs, hero].map(locator => locator.boundingBox()));
      assert.ok(playBox && followBox && headingBox && heroBox, 'Artist header actions and section must stay visible');
      assert.ok(followBox.x >= heroBox.x - 1 && followBox.x + followBox.width <= heroBox.x + heroBox.width + 1,
        'Follow must stay inside the artist header at width ' + width);
      assert.ok(headingBox.y - heroBox.y - heroBox.height >= 16, 'Top songs must breathe below the artist header');
      if (width === 1440) {
        assert.ok(Math.abs((followBox.y + followBox.height / 2) - (playBox.y + playBox.height / 2)) <= 2,
          'Follow and Play should share a row on desktop');
      }
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await follow.click();
    await detail.getByRole('button', { name: 'Unfollow artist', exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-followed-music-artists-v1'))),
      [{ sourceId: yt, artistId: 'UCfixtureNav', title }]);
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    await page.reload({ waitUntil: 'domcontentloaded' });
    await sections.getByRole('button', { name: 'Artists', exact: true }).click();
    const releases = music.getByRole('region', { name: 'Releases from followed artists', exact: true });
    assert.equal(await page.evaluate(() => window.__readerFixture.musicMetadataRequests.filter(message => message.operation === 'browse' && message.value === 'UCfixtureNav').length), 0);
    await releases.getByRole('button', { name: 'Check releases', exact: true }).click();
    await releases.getByRole('button', { name: /Navigation fixture album.*2022/ }).waitFor();
    const following = music.getByRole('region', { name: 'Followed artists', exact: true });
    await following.getByRole('button', { name: title + ' YouTube Music', exact: true }).click();
    await detail.getByRole('heading', { name: title, exact: true }).waitFor();
    await detail.getByRole('button', { name: 'Unfollow artist', exact: true }).waitFor();
    await assertFlatDetailBack(detail.getByRole('button', { name: 'Back to music', exact: true }),'Music collection');
    await detail.getByRole('button', { name: 'Back to music', exact: true }).click();
    await following.getByRole('button', { name: 'Unfollow ' + title, exact: true }).click();
    await following.waitFor({ state: 'detached' });
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-followed-music-artists-v1'))), []);
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 0);
    console.log('PASS: artist follow survives reload, opens the exact source-owned artist and can be removed without starting audio.');
  } finally { await page.close(); }
}
