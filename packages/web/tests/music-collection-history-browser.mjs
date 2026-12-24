import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyMusicCollectionHistoryBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const artist = 'Navigation fixture artist';
  const album = 'Navigation fixture album';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    const searchTrack = music.locator('.tsugi-search-track-line').filter({ hasText: 'Native fixture track' });
    await searchTrack.waitFor();
    await music.getByRole('button', { name: 'Music sources', exact: true }).click();
    const healthSheet = music.getByRole('dialog',{name:'Music sources'});
    await healthSheet.locator('[data-health="online"]').filter({hasText:'Online'}).waitFor();
    await healthSheet.getByRole('button',{name:'Close',exact:true}).click();
    await music.getByRole('button', { name: 'Refresh results', exact: true }).waitFor();
    const searchCount = () => page.evaluate(() => window.__readerFixture.musicMetadataRequests.filter(message => message.operation.startsWith('search')).length);
    const originalSearches = await searchCount();
    assert.ok(originalSearches > 0);
    const searchInput = music.getByRole('textbox', { name: 'Search music', exact: true });
    await searchInput.fill('fixture tr');
    const matching = music.getByRole('region', { name: 'Matching recent searches' });
    const suggestion = matching.getByRole('button', { name: 'Native fixture track', exact: true });
    await suggestion.waitFor();
    assert.equal(await searchCount(), originalSearches, 'typing a partial query must not contact the provider');
    await suggestion.click();
    assert.equal(await searchInput.inputValue(), 'Native fixture track');
    await searchTrack.waitFor();
    await searchInput.fill('');
    const recent = music.getByRole('region', { name: 'Recent searches', exact: true });
    await recent.getByRole('button', { name: 'Clear recent searches', exact: true }).click();
    await recent.waitFor({ state: 'detached' });
    assert.equal(await searchInput.evaluate(input => input === document.activeElement), true);
    await searchInput.fill('fixture tr');
    assert.equal(await matching.count(), 0, 'clearing recent searches also clears their local matches');
    await searchInput.fill('Native fixture track');
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const mini = music.getByRole('region',{name:'Music player',exact:true});
    const miniArtist = mini.getByRole('button',{name:'Go to artist: '+artist,exact:true});
    const miniAlbum = mini.getByRole('button',{name:'Go to album: '+album,exact:true});
    for (const width of [1440,768,440]) {
      await page.setViewportSize({width,height:900});
      for (const link of [miniArtist,miniAlbum]) {
        await link.waitFor();
        const target = await link.evaluate(button=>{
          const box=button.getBoundingClientRect();
          const byline=button.closest('.tsugi-mini-artist').getBoundingClientRect();
          const hit=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
          return {width:box.width,inside:box.left>=byline.left-.5&&box.right<=byline.right+.5,reachable:button.contains(hit)};
        });
        assert.ok(target.width>=20&&target.inside&&target.reachable,
          `both music byline buttons remain visible and clickable at ${width}px: ${JSON.stringify(target)}`);
      }
      const spacing = await mini.locator('.tsugi-mini-byline-divider').evaluate(dot=>{
        const box=dot.getBoundingClientRect(),artist=dot.previousElementSibling.getBoundingClientRect();
        const album=dot.nextElementSibling.getBoundingClientRect();
        return [box.left-artist.right,album.left-box.right];
      });
      assert.ok(spacing.every(gap=>Math.abs(gap-4)<=1),'byline pieces stay together rather than stretching the separator');
      if(screenshotDir) await mini.screenshot({path:join(screenshotDir,`player-byline-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    await miniAlbum.click();
    const miniDetail = music.locator('[data-ui="music-collection-workspace"]');
    await miniDetail.getByRole('heading',{name:album,exact:true}).waitFor();
    await miniDetail.getByRole('button',{name:'Back to music',exact:true}).click();
    await miniDetail.waitFor({state:'detached'});
    await searchTrack.waitFor();
    await searchTrack.getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Go to artist: ' + artist, exact: true }).click();
    const detail = music.locator('[data-ui="music-collection-workspace"]');
    const filter = detail.getByRole('combobox', { name: 'Filter releases', exact: true });
    const discography = detail.getByRole('region', { name: 'Albums', exact: true });
    await filter.selectOption('album');
    await discography.getByRole('button', { name: 'Load more releases', exact: true }).click();
    await discography.getByRole('button', { name: /Additional fixture album/ }).waitFor();
    await discography.getByRole('button', { name: new RegExp(album) }).click();
    const trackFilter = detail.getByRole('textbox', { name: 'Find collection tracks', exact: true });
    await trackFilter.fill('Navigation track 1');
    await sections.getByRole('button', { name: 'Library', exact: true }).click();
    await detail.waitFor({ state: 'detached' });
    await music.getByRole('navigation', { name: 'Music location' }).getByRole('button', { name: 'Previous music view', exact: true }).click();
    await detail.getByRole('heading', { name: album, exact: true }).waitFor();
    assert.equal(await trackFilter.inputValue(), 'Navigation track 1');
    await detail.getByRole('button', { name: 'Back to artist', exact: true }).click();
    await discography.getByRole('button', { name: /Additional fixture album/ }).waitFor();
    assert.equal(await filter.inputValue(), 'album');
    await detail.getByRole('button', { name: 'Forward', exact: true }).click();
    await detail.getByRole('heading', { name: album, exact: true }).waitFor();
    await trackFilter.waitFor();
    assert.equal(await trackFilter.inputValue(), 'Navigation track 1');
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 1);
    console.log('PASS: outer navigation restores the nested artist and album stack, loaded releases and filters without restarting audio.');
  } finally { await page.close(); }
}
