import { assertDropdownDesign } from './dropdown-design-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyMusicSearchSourceBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const youtube = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const ownerA = 'c41b1bb5-fb2c-4c28-9c2d-7fb87029d8f6', ownerB = '43a4f5c2-9ecc-4c1d-9f31-ec9db25bba34';
  const nameA = 'Fixture Music';
  const nameB = 'Fixture Mix with a long connected source name';
  const addon = (id, host, name) => ({ id, kind: 'eclipse', url: `https://${host}/manifest.json`,
    manifest: { id: `fixture.${id}`, name, version: '1', resources: ['search', 'stream'] } });
  const requests = [];
  let releaseLate;
  const late = new Promise(resolve => { releaseLate = resolve; });
  let markLateSettled;
  const lateSettled = new Promise(resolve => { markLateSettled = resolve; });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify(${JSON.stringify([
        { id: youtube, kind: 'youtube-music', url: 'https://music.youtube.com/' },
        addon(ownerA, 'fixture-a.test', nameA), addon(ownerB, 'fixture-b.test', nameB),
        ...Array.from({length:12},(_,i)=>addon('00000000-0000-4000-8000-'+String(i+1).padStart(12,'0'),'fixture-extra-'+i+'.test','Fixture source '+(i+1))),
      ])}));` });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.pathname === '/search' && ['fixture-a.test', 'fixture-b.test'].includes(url.hostname)) {
        requests.push({ host: url.hostname, query: url.searchParams.get('q') });
        if (url.hostname === 'fixture-b.test') await late;
        const title = url.hostname === 'fixture-a.test' ? 'Track from source A' : 'Late track from source B';
        await route.fulfill({ json: { tracks: [{ id: 'same-id', title, artist: 'Fixture artist' }] },
          headers: { 'access-control-allow-origin': '*' } }).catch(() => {});
        if (url.hostname === 'fixture-b.test') markLateSettled();
        return;
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button', { name: 'Search', exact: true }).click();
    const search = music.getByRole('textbox', { name: 'Search music', exact: true });
    const source = music.getByRole('combobox', { name: 'Search source', exact: true });
    const list = page.getByRole('listbox');
    const choose = async name => {
      await source.click();
      await list.getByRole('option', { name, exact: true }).click();
      await list.waitFor({ state: 'hidden' });
      await page.waitForFunction(label => document.querySelector('[data-music-nav-key="search-source"]')?.title === label, name);
    };
    const capture = async name => {
      if (screenshotDir) await page.screenshot({path:join(screenshotDir, name + '.png'),animations:'disabled'});
    };
    await source.waitFor();
    assert.equal(await source.getAttribute('title'), 'YouTube Music', 'the source is visible even before the first search');
    assert.equal(await music.locator('[data-search-source-dots] circle').count(), 3);
    assert.equal(await source.locator('[data-ui-dropdown-indicator]').isVisible(), false);
    const term = 'Native fixture track';
    const nativeSearches = () => page.evaluate(q => window.__readerFixture.musicMetadataRequests.filter(
      r => ['search','search-by'].includes(r.operation) && r.value?.endsWith(q)).length,term);
    await search.fill(term);
    await page.keyboard.press('Tab');
    await page.keyboard.press('Tab');
    const sourceFocus=await source.evaluate(el=>{
      const paint=getComputedStyle(el), probe=document.createElement('span');
      probe.style.color='var(--tsugi-field-focus)';el.after(probe);
      const token=getComputedStyle(probe).color;probe.remove();
      return {focused:document.activeElement===el,ring:paint.outlineWidth,offset:paint.outlineOffset,
        color:paint.outlineColor,token,shadow:paint.boxShadow};
    });
    assert.ok(sourceFocus.focused&&sourceFocus.ring==='2px'&&sourceFocus.offset==='-2px'&&
      sourceFocus.color===sourceFocus.token&&sourceFocus.shadow==='none','source dropdown has one quiet keyboard ring: '+JSON.stringify(sourceFocus));
    await capture('music-search-source-keyboard-focus');
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await list.waitFor();
    await assertDropdownDesign(list,'.UI-Select__item');
    const viewport=list.locator('.UI-Select__viewport');
    assert.ok(await viewport.evaluate(el=>el.scrollHeight>el.clientHeight),'the long Music source picker scrolls');
    await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('[role=listbox] .UI-Select__viewport')).getPropertyValue('--tsugi-fade-end'))>30);
    await capture('music-search-source-popup-2048');
    assert.equal(await nativeSearches(), 0, 'first Search opens the source chooser without submitting');
    await page.keyboard.press('Escape');
    await list.waitFor({state:'hidden'});
    assert.equal(await search.inputValue(),term);
    assert.equal(await nativeSearches(),0,'closing the source chooser does not send anything');
    await search.press('Enter');
    await list.getByRole('option', {name:'YouTube Music',exact:true}).click();
    await list.waitFor({state:'hidden'});
    await music.locator('[data-ui="music-track-row"]').filter({hasText:term}).first().waitFor();
    assert.equal(await nativeSearches(),1,'choosing the displayed default runs the queued query once');
    await search.fill('Private unsubmitted draft');
    await source.press('Enter');
    await list.getByRole('option', { name: 'YouTube Music', exact: true, selected: true }).waitFor();
    await page.waitForFunction(name => document.activeElement?.getAttribute('role') === 'option' &&
      document.activeElement.textContent?.trim() === name,'YouTube Music');
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(name => document.activeElement?.getAttribute('role') === 'option' &&
      document.activeElement.textContent?.trim() === name,nameA);
    await page.keyboard.press('Enter');
    await list.waitFor({ state: 'hidden' });
    await page.waitForFunction(name => document.querySelector('[data-music-nav-key="search-source"]')?.title === name,nameA);
    assert.equal(await search.inputValue(), 'Private unsubmitted draft');
    assert.equal(await source.getAttribute('title'), nameA, 'keyboard selection swaps the catalogue');
    assert.deepEqual(requests, [], 'changing a source never sends an unsubmitted draft');
    await choose('YouTube Music');
    await search.fill(term);
    await search.press('Enter');
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: term }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const playback = () => page.evaluate(() => ({
      request: window.__readerFixture.nativeRequest,
      queue: JSON.parse(localStorage.getItem('tsugi-music-queue-v1') ?? '{}').queue,
      commands: window.__readerFixture.nativeMessages.filter(m => m.type === 'music-audio-load' ||
        m.type === 'music-audio-control' && (m.action === 'pause' || m.action === 'stop')),
    }));
    const original = await playback();
    await Promise.all([
      page.waitForRequest(request => new URL(request.url()).hostname === 'fixture-b.test' && new URL(request.url()).pathname === '/search'),
      choose(nameB),
    ]);
    await choose(nameA);
    const ownRow = music.locator('.tsugi-search-track-line').filter({ hasText: 'Track from source A' });
    await ownRow.waitFor();
    releaseLate();
    await lateSettled;
    assert.deepEqual(requests.map(r => r.host), ['fixture-b.test', 'fixture-a.test']);
    assert.equal(await search.inputValue(), term, 'switching keeps the submitted query');
    assert.equal(await music.getByText('Late track from source B', { exact: true }).count(), 0, 'retired replies never become the new catalogue');
    assert.deepEqual(await playback(), original, 'source switching preserves the playing request and queue');
    await ownRow.getByRole('button', { name: 'Save track to library', exact: true }).click();
    await page.waitForFunction(expected => JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1') ?? '[]')
      .some(list => list.tracks?.some(track => track.id === 'same-id' && track.sourceId === expected)), ownerA);
    await capture('music-search-source-after-2048');

    await page.setViewportSize({ width: 440, height: 900 });
    await source.focus();
    await page.keyboard.press('Enter');
    const longest = list.getByRole('option', { name: nameB, exact: true });
    await longest.waitFor();
    await assertDropdownDesign(list,'.UI-Select__item');
    assert.ok(await list.evaluate((popup, label) => {
      const rect=popup.getBoundingClientRect(), longest=[...popup.querySelectorAll('[role=option] > span')]
        .find(node=>node.textContent===label);
      return rect.left >= 0 && rect.right <= innerWidth + 1 && longest.scrollWidth <= longest.clientWidth + 1;
    },nameB),'the compact popup stays in view and shows the full source name');
    await capture('music-search-source-popup-440');
    await page.keyboard.press('Escape');
    await list.waitFor({ state: 'hidden' });
    assert.ok(await source.evaluate(node => document.activeElement === node), 'Escape returns focus to the source selector');
    assert.ok(await music.locator('.oto-catalog-search').evaluate(form => form.scrollWidth <= form.clientWidth + 1));
    await page.setViewportSize({ width: 2048, height: 1124 });
    const location = music.getByRole('navigation', { name: 'Music location' });
    await location.getByRole('button', { name: 'Previous music view', exact: true }).click();
    assert.equal(await source.getAttribute('title'), nameB, 'Back restores the previous search source');
    await location.getByRole('button', { name: 'Previous music view', exact: true }).click();
    assert.equal(await source.getAttribute('title'), 'YouTube Music', 'Back restores the owner of the previous result set');
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: term }).first().waitFor();
    assert.deepEqual(await playback(), original);
    console.log('PASS: Music Search source attribution, keyboard switching and compact popup, draft privacy, retired results, original save owner, Back, and uninterrupted playback.');
  } finally { releaseLate(); await page.close(); }
}
