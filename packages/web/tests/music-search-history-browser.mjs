import assert from 'node:assert/strict';
import { join } from 'node:path';

function installSearchHistoryFixture() {
  const host = window.aiostreamsApp;
  const queries = new Map();
  const send = host.send.bind(host);
  const subscribe = host.subscribe.bind(host);
  host.send = message => {
    if (message.type === 'youtube-music-request' && message.operation === 'search') queries.set(message.request, message.value);
    return send(message);
  };
  host.subscribe = listener => subscribe(message => {
    if (message.type === 'music-audio-state' && message.status === 'playing' && message.position === 0)
      return listener({ ...message, position: 42 });
    const term = message.type === 'youtube-music-result' ? queries.get(message.request) : undefined;
    if (!term || !message.data) return listener(message);
    const data = JSON.parse(JSON.stringify(message.data).replaceAll('Native fixture track', term + ' fixture song'));
    if (term === 'Alpha' && Array.isArray(data)) {
      const row = data.find(item => item.musicResponsiveListItemRenderer);
      if (row) data.splice(data.indexOf(row) + 1, 0,
        ...[2, 3].map(i => JSON.parse(JSON.stringify(row).replaceAll('abcdefghijk', 'bcdefghijk' + i).replaceAll('Alpha fixture song', 'Alpha band fixture ' + i))));
    }
    return listener({ ...message, data });
  });
}

export async function verifyMusicSearchHistoryBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const source = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installSearchHistoryFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${source}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-global-accent-v1',JSON.stringify('mint'));localStorage.setItem('tsugi-player-visuals-v1',JSON.stringify({seekTheme:'glass',seekMotion:false}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const shortcut = music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Search', exact: true });
    await shortcut.waitFor();
    await shortcut.click();
    const input = music.getByRole('textbox', { name: 'Search music', exact: true });
    const assertSingleSearch = async () => {
      assert.equal(await music.locator('.oto-topbar').getByRole('button', { name: /search/i }).count(), 0, 'Search results do not restore a second search action');
      assert.equal(await music.locator('.oto-topbar').getByText('Search music', { exact: true }).count(), 0);
      assert.equal(await input.count(), 1);
    };
    await input.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('[data-music-nav-key="search-field"]'));
    await assertSingleSearch();
    const filters = music.getByRole('group', { name: 'YouTube Music search filters', exact: true });
    assert.deepEqual(await filters.getByRole('button').allTextContents(), ['All', 'Songs', 'Videos', 'Albums', 'Artists', 'Playlists']);
    const selection = () => filters.evaluate(group => {
      const current = group.querySelector('button[aria-pressed="true"]');
      const marker = group.querySelector('.tsugi-selection-glide');
      const button = current.getBoundingClientRect(), rim = marker.getBoundingClientRect();
      const style=getComputedStyle(marker),active=getComputedStyle(current);
      const probe=document.createElement('span');
      probe.style.color='var(--tsugi-accent)';
      group.append(probe);
      const accent=getComputedStyle(probe).color;
      probe.remove();
      return { label:current.textContent, background:active.backgroundColor,
        buttonBorder:active.borderBottomColor, markerColour:style.borderColor, accent,
        rim:style.borderWidth, radius:style.borderRadius, plate:style.backgroundImage, aligned:Math.abs(rim.left-button.left-1)<=1 &&
          Math.abs(button.bottom-rim.bottom-1)<=1 && Math.abs(button.width-rim.width-2)<=1 &&
          Math.abs(rim.top-button.top-1)<=1,
        animated:marker.getAnimations().length>0 };
    });
    const assertSelection = async label => {
      const state=await selection();
      assert.deepEqual([state.label,state.background,state.buttonBorder,state.rim,state.aligned],
        [label,'rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)','1px',true],'one shared raised plate without a second selection tile');
      assert.equal(state.radius,'12px');
      assert.match(state.plate,/^linear-gradient\(/, 'selection uses the Silk Segment raised material');
    };
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await assertSelection('All');
    await filters.getByRole('button', { name: 'All', exact: true }).press('End');
    await assertSelection('Playlists');
    assert.equal((await selection()).animated, false);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await filters.getByRole('button', { name: 'Playlists', exact: true }).press('Home');
    await filters.locator('.tsugi-selection-glide').evaluate(node => Promise.all(node.getAnimations().map(anim => anim.finished.catch(() => {}))));
    await assertSelection('All');
    await input.focus();
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'music-search-filter-border.png'),animations:'disabled'});
    const result = title => music.locator('.tsugi-search-track-line').filter({ hasText: title + ' fixture song' });
    const search = async term => { await input.fill(term); await input.press('Enter'); await result(term).first().waitFor(); };
    await page.keyboard.type('Alpha');
    assert.equal(await input.inputValue(),'Alpha','typing after the shortcut goes to the actual query');
    await page.keyboard.press('Enter');
    await result('Alpha').first().waitFor();
    const assertToolbarSpacing = async () => {
      const toolbar=music.locator('.oto-catalog-search');
      assert.equal(await toolbar.evaluate(node=>getComputedStyle(node).borderBlockEndWidth),'0px',
        'space, not a second border, separates the search toolbar from the filters');
      const [form,filterGroup]=await Promise.all([toolbar.boundingBox(),filters.boundingBox()]);
      assert.ok(form&&filterGroup&&filterGroup.y-form.y-form.height>=8,'the toolbar still has a visible gutter before the filters');
    };
    await page.setViewportSize({width:2048,height:1124});
    await assertToolbarSpacing();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    const bands=music.locator('.tsugi-search-track-list > .tsugi-search-track-line');
    const count=music.locator('.tsugi-search-track-count');
    const verifyBands = async () => {
      const paint=await bands.evaluateAll(rows=>rows.map(row=>{
        const bg=node=>getComputedStyle(node).backgroundColor;
        return {row:bg(row),open:bg(row.querySelector('[data-ui="music-track-row"]')),
          actions:[...row.querySelectorAll(':scope > .tsugi-icon-action')].map(bg),
          divider:getComputedStyle(row,'::after').content,right:row.getBoundingClientRect().right};
      }));
      assert.equal(paint.length,3,'all three provider track rows render');
      assert.ok(paint.every(r=>r.open==='rgba(0, 0, 0, 0)'&&r.actions.every(c=>c==='rgba(0, 0, 0, 0)')&&r.divider==='none'&&r.right<=page.viewportSize().width),
        'the row alone paints the stripe through the action cells: '+JSON.stringify(paint));
      return paint;
    };
    await page.mouse.move(1,1);
    const stripes=await verifyBands();
    assert.notEqual(stripes[0].row,stripes[1].row,'adjacent search rows use alternating tones');
    assert.equal(stripes[0].row,stripes[2].row);
    const countPaint=await count.evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,
      radius:getComputedStyle(el).borderRadius,background:getComputedStyle(el).backgroundColor}));
    assert.equal(await count.textContent(),'3');
    assert.equal(countPaint.radius,'50%','the track count is a circle');
    assert.ok(countPaint.width>=34&&Math.abs(countPaint.width-countPaint.height)<1&&countPaint.background!=='rgba(0, 0, 0, 0)');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'music-search-chapter-bands-2048.png'),animations:'disabled'});
    await bands.nth(1).locator('[data-ui="music-track-row"]').hover();
    assert.notEqual((await verifyBands())[1].row,stripes[1].row,'hover colors the entire alternate band');
    await bands.nth(1).locator('[data-ui="music-track-row"]').focus();
    await page.keyboard.press('Tab');
    assert.ok(await bands.nth(1).getByRole('button',{name:'Queue actions'}).evaluate(el=>el===document.activeElement),'keyboard reaches the independent row action');
    await page.mouse.move(1,1);
    assert.notEqual((await verifyBands())[1].row,stripes[1].row,'keyboard focus colors the entire alternate band');
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Alpha fixture song'}).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    await bands.first().locator('[aria-current=true]').waitFor();
    assert.notEqual((await verifyBands())[0].row,stripes[0].row,'active playback colors the whole track band');
    await page.setViewportSize({width:440,height:900});
    await assertToolbarSpacing();
    await verifyBands();
    assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),'Music Search fits the compact viewport');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'music-search-chapter-bands-440.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await assertSingleSearch();
    const mini = music.locator('.oto-mini-player');
    const glass = mini.locator('.tsugi-theme-seeker[data-seek-style="glass"]');
    const range = glass.getByRole('slider', { name: 'Seek position' }).and(glass.locator('input[aria-valuetext]:not(:disabled)'));
    await range.waitFor();
    const glassPaint = await glass.evaluate(node => ['rail','fill','head'].map(part=>{
      const style=getComputedStyle(node.querySelector('.tsugi-seek-material-'+part));
      const rgba=[...style.backgroundImage.matchAll(/rgba\(([^)]+)\)/g)]
        .map(row=>row[1].split(',').map(Number));
      return {part,rgba,blur:style.backdropFilter};
    }));
    assert.equal(await glass.getAttribute('data-seek-color'), null, 'the default material is being checked, not a custom tint');
    for (const {part,rgba} of glassPaint) {
      assert.ok(rgba.length >= 3 && rgba.every(([r,g,b,a]) => r === g && g === b && a > 0 && a < 1),
        part + ' has neutral translucent stops, including with a Mint workspace accent');
    }
    assert.equal(glassPaint.find(({part})=>part==='head').blur,'blur(2px)');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'music-search-and-neutral-glass.png'),animations:'disabled'});
    const rangeBox = await range.boundingBox();
    assert.ok(rangeBox && rangeBox.width > 100, 'the Glass rail still has a useful hit area');
    await range.click({position:{x:rangeBox.width*.55,y:rangeBox.height/2}});
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-control'&&m.action==='seek'&&m.value>60&&m.value<140));
    await range.press('End');
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-control'&&m.action==='seek'&&m.value===180));
    await range.evaluate(node=>node.blur());
    await search('Beta');
    await assertSingleSearch();
    const before = await page.evaluate(() => ({
      loads: window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length,
      queries: window.__readerFixture.musicMetadataRequests.filter(message => message.operation === 'search').length,
    }));
    const navigation = music.getByRole('navigation', { name: 'Music location' });
    await navigation.getByRole('button', { name: 'Previous music view', exact: true }).click();
    await result('Alpha').first().waitFor();
    assert.equal(await input.inputValue(), 'Alpha');
    assert.equal(await result('Beta').count(), 0);
    await assertSingleSearch();
    await navigation.getByRole('button', { name: 'Next music view', exact: true }).click();
    await result('Beta').first().waitFor();
    assert.equal(await input.inputValue(), 'Beta');
    assert.equal(await result('Alpha').count(), 0);
    await assertSingleSearch();
    const after = await page.evaluate(() => ({
      loads: window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length,
      queries: window.__readerFixture.musicMetadataRequests.filter(message => message.operation === 'search').length,
    }));
    assert.deepEqual(after, before, 'restoring actual search results makes no provider request or audio restart');
    await page.setViewportSize({width:390,height:820});
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Discover', exact: true }).click();
    await shortcut.focus();
    await shortcut.press('Enter');
    await input.waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('[data-music-nav-key="search-field"]'));
    await assertSingleSearch();
    console.log('PASS: one real Music search input through results, history and compact navigation; neutral translucent dock Glass with pointer/keyboard seek and no restart.');
  } finally { await page.close(); }
}
