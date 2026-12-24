import assert from 'node:assert/strict';

function installMoodFixture() {
  const bridge = window.aiostreamsApp;
  const listeners = new Set();
  const token = 'ggMPOg1uXzVuc0dnZlhpV3Ba';
  window.__tsugiMoodRequests = [];
  window.aiostreamsApp = {
    ...bridge, youtubeMusicMoods: true,
    subscribe(listener) {
      listeners.add(listener);
      const dispose = bridge.subscribe(listener);
      return () => { listeners.delete(listener); dispose(); };
    },
    send(message) {
      if (message.type !== 'youtube-music-request' || !['mood-list', 'mood-page'].includes(message.operation)) return bridge.send(message);
      window.__tsugiMoodRequests.push({ operation: message.operation, value: message.value });
      const tile = { musicTwoRowItemRenderer: {
        title: { runs: [{ text: 'Mood fixture playlist', navigationEndpoint: { browseEndpoint: { browseId: 'VLfixtureplaylist' } } }] },
      } };
      const content = { sectionListRenderer: { contents: [{ musicCarouselShelfRenderer: {
        header: { musicCarouselShelfBasicHeaderRenderer: { title: { runs: [{ text: 'Featured for this mood' }] } } },
        contents: [tile],
      } }] } };
      const data = message.operation === 'mood-list'
        ? { groups: [{ title: 'Mood categories', items: [{ title: 'Chill fixture', token }] }] }
        : { contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } };
      setTimeout(() => {
        for (const listener of listeners) listener({ type: 'youtube-music-result', request: message.request, data, error: null });
      }, 20);
    },
  };
}

export async function verifyMusicMoodBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 1100, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installMoodFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    await music.getByRole('button', { name: 'Chill fixture', exact: true }).waitFor();
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('Native fixture track');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    await sections.getByRole('button', { name: 'Discover', exact: true }).click();
    const mood = music.getByRole('region', { name: 'Moods & genres', exact: true });
    const requests = () => page.evaluate(() => window.__tsugiMoodRequests);
    const topic = mood.getByRole('button', { name: 'Chill fixture', exact: true });
    await topic.waitFor();
    assert.deepEqual(await requests(),Array.from({length:2},()=>({operation:'mood-list',value:''})),'each Discover visit loads the category directory once');
    await topic.click();
    const result = mood.getByRole('button', { name: 'Open Mood fixture playlist', exact: true });
    await result.waitFor();
    assert.deepEqual(await requests(), [
      { operation: 'mood-list', value: '' },
      { operation: 'mood-list', value: '' },
      { operation: 'mood-page', value: 'ggMPOg1uXzVuc0dnZlhpV3Ba' },
    ]);
    await result.click();
    const catalogue = music.locator('[data-ui="music-collection-workspace"]');
    await catalogue.getByRole('heading', { name: 'Mood fixture playlist', exact: true }).waitFor();
    await catalogue.getByRole('button', { name: 'Back to music', exact: true }).click();
    await result.waitFor();
    await page.waitForFunction(() => document.activeElement?.dataset.musicNavKey?.startsWith('mood-result:'));
    assert.equal((await requests()).length, 3, 'collection Back restores the chosen mood without reloading it');
    await mood.getByRole('button', { name: 'Back to moods & genres', exact: true }).click();
    await topic.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent === 'Chill fixture');
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length), 1);
    console.log('PASS: moods and genres request only the chosen category, restore keyboard focus, and keep existing audio loaded.');
  } finally { await page.close(); }
}
