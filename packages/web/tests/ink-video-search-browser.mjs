import assert from 'node:assert/strict';
import { join } from 'node:path';

function installInkRecordingsFixture() {
  if (window.top !== window) return;
  const host = window.aiostreamsApp;
  const listeners = new Set();
  const subscribe = host.subscribe.bind(host), send = host.send.bind(host);
  host.subscribe = listener => {
    listeners.add(listener);
    const stop = subscribe(listener);
    return () => { listeners.delete(listener); stop(); };
  };
  const programmes = new Map([
    ['videos\nTiny Desk concert', 'Tiny Desk concert'],
    ['videos\nKEXP live performance', 'KEXP live'],
    ['videos\nBoiler Room DJ set', 'Boiler Room DJ set'],
  ]);
  host.send = message => {
    const label = message.type === 'youtube-music-request' && message.operation === 'search-by' && programmes.get(message.value);
    if (!label) return send(message);
    const column = text => ({ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text }] } } });
    const data = Array.from({ length: 10 }, (_, index) => ({ musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: 'InkClip' + (label.startsWith('Tiny') ? 'T' : label.startsWith('KEXP') ? 'K' : 'B') + String(index + 1).padStart(3, '0') },
      flexColumns: [column(label + ' ' + (index + 1)), column('Fixture artist')],
      fixedColumns: [{ musicResponsiveListItemFixedColumnRenderer: { text: { runs: [{ text: '1:26:00' }] } } }],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{
        url: 'https://lh3.googleusercontent.com/ink-fixture-' + (index * 2 + (label.startsWith('Tiny') ? 0 : label.startsWith('KEXP') ? 1 : 3)) + '=w640-h360', width: 640, height: 360,
      }] } } },
    } }));
    queueMicrotask(() => { for (const listener of listeners) listener({ type: 'youtube-music-result', request: message.request, data, error: null }); });
  };
}

export async function verifyInkVideoSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir, baseline = false }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installInkRecordingsFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      const cover = url.hostname === 'lh3.googleusercontent.com' && /^\/ink-fixture-(\d+)(?:=|$)/.exec(url.pathname);
      if (cover) {
        const assets = ['music-resume', 'world-music', 'world-music-redesign', 'welcome-city', 'welcome-rain', 'personalization-room'];
        return route.fulfill({ response: await route.fetch({ url: origin + '/design/launch/' + assets[Number(cover[1]) % assets.length] + '.webp' }) });
      }
      if (url.origin === 'https://www.youtube.com' && url.pathname === '/embed/abcdefghijl') {
        const artwork = await route.fetch({ url: origin + '/design/launch/world-music-redesign.webp' });
        const data = (await artwork.body()).toString('base64');
        return route.fulfill({ contentType: 'text/html', body: `<html><body style="display:grid;place-items:center;margin:0;color:white;background:#17171a url('data:image/webp;base64,${data}') center/cover;font:600 16px system-ui"><span style="background:#181818d9;padding:12px 18px;border-radius:20px">Fixture video player</span></body></html>` });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const rail = music.getByRole('navigation', { name: 'Music sections', exact: true });

    const readSearchTreatment = form => form.evaluate(node => {
      const field = node.querySelector('input');
      const outline = getComputedStyle(field.parentElement);
      const shell = getComputedStyle(node);
      const controls = [...node.querySelectorAll('input,button')];
      const rect = node.getBoundingClientRect();
      const bounds = controls.map(control => control.getBoundingClientRect());
      const submit = node.querySelector('[type=submit]');
      return {
        theme: [shell.backgroundColor, shell.borderColor, shell.borderRadius, shell.padding,
          outline.borderRadius, outline.outlineWidth, outline.outlineOffset, getComputedStyle(field).fontSize,
          getComputedStyle(field).fontFamily, getComputedStyle(submit).borderRadius, getComputedStyle(submit).backgroundColor],
        outline: getComputedStyle(field).outlineStyle,
        height: rect.height, width: rect.width,
        submitWidth: submit.getBoundingClientRect().width, submitHeight: submit.getBoundingClientRect().height,
        inBounds: bounds.every(box => box.left>=rect.left-.75 && box.right<=rect.right+.75 &&
          box.top>=rect.top-.75 && box.bottom<=rect.bottom+.75),
        fitsViewport: rect.left>=0 && rect.right<=innerWidth+.75,
      };
    });
    const themeSearchAt = async (width, height) => {
      await page.setViewportSize({width,height});
      await rail.getByRole('button',{name:'Anime Music',exact:true}).click();
      const anime = music.getByRole('region',{name:'Anime Music',exact:true});
      await anime.getByRole('tab',{name:'Videos',exact:true}).click();
      await anime.getByRole('button',{name:'Find anime themes',exact:true}).click();
      const field = anime.getByRole('searchbox',{name:'Search Videos',exact:true});
      await field.waitFor();
      await field.focus();
      const treatment = await readSearchTreatment(anime.locator('.screening-search:visible'));
      await page.keyboard.press('Escape');
      return treatment;
    };
    const themeWide = await themeSearchAt(2048,1124);
    const themeCompact = await themeSearchAt(440,900);
    await page.setViewportSize({width:2048,height:1124});
    await rail.getByRole('button', { name: 'Search', exact: true }).click();
    const musicSearch = music.getByRole('textbox', { name: 'Search music', exact: true });
    await musicSearch.fill('Fixture'); await musicSearch.press('Enter');
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: 'Native fixture track' }).first().click();
    const nativeChanges = () => page.evaluate(() => window.__readerFixture.nativeMessages
      .filter(message => message.type === 'music-audio-load' ||
        message.type === 'music-audio-control' && (message.action === 'pause' || message.action === 'stop'))
      .map(message => [message.type, message.action, message.value, message.url]));
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const before = await nativeChanges();
    const floating = music.getByRole('region', { name: 'Music player', exact: true });
    const checkGlass = async () => {
      await floating.waitFor();
      const surface = await floating.evaluate(node => ({
        material: node.dataset.playerMaterial,
        blur: getComputedStyle(node, '::before').backdropFilter,
        sky: getComputedStyle(node, '::before').backgroundColor,
      }));
      assert.equal(surface.material, 'glass');
      return surface;
    };
    const supportsGlass = await page.evaluate(() => CSS.supports('backdrop-filter','blur(20px)') &&
      matchMedia('(prefers-reduced-transparency:no-preference)').matches);
    const glass = await checkGlass();
    if (supportsGlass) assert.match(glass.blur, /^blur\(22px\)\s+saturate\(1\.5\)(?:\s|$)/, 'Radio & Sets uses the shared Music dock frost recipe');
    for (const name of ['Library', 'Listen', 'Discover', 'Radio & Sets']) {
      await rail.getByRole('button', { name, exact: true }).click();
      assert.deepEqual(await checkGlass(), glass, `floating-player material remains consistent in ${name}`);
      if (screenshotDir && name === 'Listen') await page.screenshot({path:join(screenshotDir,'Music-Listen-frosted-player.png'),animations:'disabled'});
    }
    const webMaterial = await floating.evaluate(node => {
      const root = document.documentElement;
      const host = root.getAttribute('data-host');
      try {
        root.removeAttribute('data-host');
        return getComputedStyle(node, '::before').backdropFilter;
      } finally {
        if (host !== null) root.setAttribute('data-host', host);
      }
    });
    assert.equal(webMaterial, glass.blur, 'material does not depend on the desktop host selector');
    await page.emulateMedia({forcedColors:'active'});
    assert.equal((await checkGlass()).blur, 'none', 'forced colors get a solid player');
    await page.emulateMedia({forcedColors:'none'});

    const ink = music.locator('[data-ui="music-ink"]');
    const search = music.getByRole('region',{name:'Radio & Sets',exact:true});
    const bar = search.getByRole('search', { name: 'Search videos', exact: true });
    const field = bar.getByRole('searchbox', { name: 'Video title or artist' });
    await field.focus();
    assert.ok(await field.evaluate(node => document.activeElement === node), 'the persistent search is focusable');
    assert.equal(await page.getByRole('dialog',{name:'Search videos'}).count(),0,'INK search is inline, not a command dialog');
    assert.ok(await ink.getByRole('heading', { name: 'On the air' }).isVisible(), 'the guide is not obscured');
    const inkWide = await readSearchTreatment(bar);
    assert.deepEqual(inkWide.theme,themeWide.theme,'INK renders the actual Theme Videos field, tokens and circular arrow');
    assert.ok(Math.abs(inkWide.height-themeWide.height) <= .75 && inkWide.submitWidth === 44 && inkWide.submitHeight === 44,JSON.stringify({inkWide,themeWide}));
    assert.equal(inkWide.outline,'none','only the enclosing field draws a focus ring');
    assert.ok(inkWide.inBounds && inkWide.fitsViewport && inkWide.width <= 545,JSON.stringify(inkWide));
    const searchFrame = await search.boundingBox();
    const searchBar = await bar.boundingBox();
    const title = await search.getByRole('heading', { name: 'Radio & Sets', exact: true }).boundingBox();
    assert.ok(Math.abs((searchBar.x + searchBar.width / 2) - (searchFrame.x + searchFrame.width / 2)) < 1,
      'INK search is centered in the content canvas, excluding the sidebar');
    assert.ok(searchBar.y >= title.y - 5 && searchBar.y < title.y + title.height,
      'desktop search is in the top header row');
    assert.equal(await ink.getByRole('link', { name: /station website/i }).count(),0);
    assert.equal(await ink.getByRole('button', { name: /Listen to/ }).count(),4,'station playback remains exposed');
    if (!baseline) {
      const onAir = ink.locator('.oto-ink-on-air');
      await onAir.evaluate(async node => {
        const loaded = await document.fonts.load('400 24px "Tsugi Radio Doto"', 'ON THE AIR');
        const family = getComputedStyle(node).fontFamily;
        if (!loaded.length || !family.toLowerCase().includes('tsugi radio led')) throw new Error('Station display font: ' + JSON.stringify({family, fonts: loaded.map(face => [face.family, face.status])}));
      });
      const strip = ink.getByRole('region', { name: 'On the air', exact: true });
      const measureStations = () => strip.locator('.oto-ink-stations').evaluate(grid => {
        const items = [...grid.querySelectorAll('.oto-ink-station')];
        return {
          noSeparators: [grid, ...items].every(node => {
            const css = getComputedStyle(node);
            return [css.borderBlockStartWidth, css.borderBlockEndWidth, css.borderInlineStartWidth, css.borderInlineEndWidth]
              .every(value => parseFloat(value) === 0);
          }),
          controls: items.map(item => {
            const button = item.querySelector('button').getBoundingClientRect();
            const control = item.querySelector('.oto-ink-station-control').getBoundingClientRect();
            const copy = item.querySelector('.oto-ink-station-copy').getBoundingClientRect();
            return { x: control.x, y: control.y, inset: button.right - control.right,
              centerDelta: button.y + button.height / 2 - control.y - control.height / 2,
              gap: control.left - copy.right, right: control.right, target: button.height, width: button.width };
          }),
        };
      });
      for (const [width, height] of [[2048, 1124], [850, 900], [600, 900], [440, 900]]) {
        await page.setViewportSize({ width, height });
        const { noSeparators, controls } = await measureStations();
        assert.ok(noSeparators, 'station groups are separated by space, not rules');
        assert.ok(controls.every(({ inset, centerDelta, gap, right, target }) =>
          Math.abs(inset - controls[0].inset) < 1 && inset >= 9 && Math.abs(centerDelta) < 1 &&
          gap >= 7 && right <= width && target >= 44), JSON.stringify({ width, controls }));
        if (width === 2048) {
          const [a, b] = controls;
          assert.ok(controls.length === 4 && controls.every((item, index) => Math.abs(item.x - a.x - index * (b.x - a.x)) < 1 && Math.abs(item.y - a.y) < 1), JSON.stringify(controls));
          assert.ok(controls.every(({ width }) => width <= 326.75), 'play buttons stay with their station, not at the far edges of wide columns');
        }
        if (width === 440) assert.ok(controls.every(({ x }) => Math.abs(x - controls[0].x) < 1), JSON.stringify(controls));
      }
      await field.focus();
      await page.keyboard.press('Escape');
      const firstStation = strip.getByRole('button', { name: /Listen to Dinamo/ });
      await firstStation.focus();
      assert.equal(await firstStation.evaluate(node => getComputedStyle(node).outlineStyle), 'solid');
      await page.mouse.move(110, 125);
      await firstStation.blur();
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'Radio-and-Sets-stations-440.png'),animations:'disabled'});
      await page.setViewportSize({ width: 2048, height: 1124 });
      await field.focus();
    }
    const query = 'Specific artist • late DJ set';
    const airTop=(await ink.getByRole('heading',{name:'On the air',exact:true}).boundingBox()).y;
    await field.fill(query); await field.press('Enter');
    const videoRow = search.getByRole('button', { name: 'Native fixture video', exact: true });
    await videoRow.waitFor();
    const [barBounds,resultBounds] = await Promise.all([bar.boundingBox(),videoRow.boundingBox()]);
    assert.ok(barBounds && resultBounds &&
      Math.abs((barBounds.x + barBounds.width/2) - (resultBounds.x + resultBounds.width/2)) < 1 && resultBounds.width < barBounds.width,
      'results align with the inline field rather than stretching across the entire workspace');
    assert.equal((await ink.getByRole('heading',{name:'On the air',exact:true}).boundingBox()).y,airTop,'opening results never pushes the station strip down');
    assert.equal(await search.locator('iframe').count(), 0, 'search does not launch a player');
    assert.deepEqual(await nativeChanges(), before, 'search does not interrupt or replace current music');
    const sent = await page.evaluate(term => window.__readerFixture.musicMetadataRequests
      .filter(r => r.value === 'videos\n' + term).map(r => r.operation), query);
    assert.deepEqual(sent, ['search-by'], 'the exact query uses the video-only provider operation');
    const fallback = new URL(await search.getByRole('link',{name:'Search on YouTube'}).getAttribute('href'));
    assert.equal(fallback.origin,'https://www.youtube.com');
    assert.equal(fallback.searchParams.get('search_query'),query);
    await page.setViewportSize({ width: 2048, height: 1124 });
    await videoRow.hover();
    const resultArrow = videoRow.locator(':scope > svg');
    await resultArrow.evaluate(node => Promise.all(node.getAnimations().map(anim => anim.finished.catch(() => {}))));
    assert.equal(await resultArrow.evaluate(node => getComputedStyle(node).translate), '2px', 'only the result arrow gives restrained hover feedback');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'ink-video-search-wide-hover.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await resultArrow.evaluate(node => getComputedStyle(node).translate), 'none', 'reduced motion drops result movement while keeping the hover state');
    assert.notEqual(await videoRow.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.setViewportSize({ width: 440, height: 900 });
    await field.focus();
    const inkCompact = await readSearchTreatment(bar);
    assert.deepEqual(inkCompact.theme,themeCompact.theme,'compact INK still matches Theme Videos styling');
    assert.ok(inkCompact.inBounds && inkCompact.fitsViewport && Math.abs(inkCompact.height-themeCompact.height) <= .75,JSON.stringify(inkCompact));
    assert.ok(await search.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'search and results fit at compact width');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'ink-video-search-compact.png'),animations:'disabled'});
    await videoRow.click();
    const frame = search.locator('iframe');
    assert.equal(await frame.getAttribute('src'), 'https://www.youtube.com/embed/abcdefghijl?autoplay=1&playsinline=1');
    assert.equal(await search.getByRole('link',{name:'Watch on YouTube'}).getAttribute('href'), 'https://www.youtube.com/watch?v=abcdefghijl');
    await search.frameLocator('iframe').getByText('Fixture video player').waitFor();
    const measurePlayer = () => search.evaluate(hub => {
      const bounds = node => node.getBoundingClientRect();
      const stage = bounds(hub.querySelector('[data-ui="ink-video-content"]'));
      const root = bounds(hub);
      const children = [...hub.querySelectorAll('.oto-ink-video-player, .oto-ink-video-results')].map(bounds);
      return {
        leftInset: stage.left - root.left, rightInset: root.right - stage.right, width: stage.width, hubWidth: root.width,
        childrenAligned: children.every(child => Math.abs(stage.left - child.left) < 1 && Math.abs(child.right - stage.right) < 1),
      };
    });
    for (const [width, height] of [[2048, 1124], [440, 900]]) {
      await page.setViewportSize({ width, height });
      await search.locator('h1').evaluate(node => node.scrollIntoView({ block: 'center' }));
      const stage = await measurePlayer();
      assert.ok(stage.childrenAligned && stage.width <= stage.hubWidth && stage.leftInset >= -.75 && stage.rightInset >= -.75);
      if (baseline && width === 2048) assert.ok(stage.leftInset - stage.rightInset > 200, JSON.stringify(stage));
      else assert.ok(Math.abs(stage.leftInset - stage.rightInset) < 1, 'open player and results are centered in the hub: ' + JSON.stringify(stage));
      console.log(`INK stage ${baseline ? 'baseline' : 'centered'} ${width}px: ${stage.leftInset.toFixed(1)}px / ${stage.rightInset.toFixed(1)}px side insets.`);
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,`ink-open-video-${width}.png`),animations:'disabled'});
    }
    const during = await nativeChanges();
    assert.deepEqual(during.slice(0, before.length), before);
    assert.deepEqual(during.slice(before.length).map(row => row.slice(0, 3)), [['music-audio-control', 'pause', 1]],
      'selecting an exact video pauses, but does not replace, the existing audio queue');
    await search.getByRole('button', { name: 'Close video', exact: true }).click();
    await frame.waitFor({ state: 'detached' });
    assert.ok(await videoRow.evaluate(node => document.activeElement === node), 'closing the video returns focus to its result');
    await field.focus();
    await page.keyboard.press('Escape');
    const resultPanel=search.locator('[data-ui="ink-video-content"]');
    await resultPanel.waitFor({state:'detached'});
    assert.ok(await field.evaluate(node=>document.activeElement===node),'Escape closes results and returns focus to the persistent field');
    assert.equal(await field.inputValue(),query);
    await field.press('Enter');
    await resultPanel.getByRole('button',{name:'Done',exact:true}).click();
    await resultPanel.waitFor({state:'detached'});
    assert.ok(await field.evaluate(node=>document.activeElement===node),'Done closes results without removing the search field');
    await ink.getByRole('heading', { name: 'On the air' }).waitFor();
    await ink.getByRole('heading', { name: 'Live sessions' }).waitFor();
    await ink.getByRole('heading', { name: 'DJ sets' }).waitFor();
    await page.setViewportSize({width:2048,height:1124});
    await ink.locator('[data-ink-shelf="sessions"] .oto-ink-recording').first().waitFor();
    await ink.locator('[data-ink-shelf="sets"] .oto-ink-recording').first().waitFor();
    if(screenshotDir) {
      await search.evaluate(node=>{for(let p=node.parentElement;p;p=p.parentElement)p.scrollTop=0;window.scrollTo(0,0);});
      await page.screenshot({path:join(screenshotDir,'Radio-and-Sets-app-2048.png'),animations:'disabled'});
    }
    for (const kind of ['sessions', 'sets']) {
      const shelf = ink.locator(`[data-ink-shelf="${kind}"] .oto-ink-shelf`);
      const cards = shelf.getByRole('button');
      await cards.nth(9).waitFor();
      if(kind==='sessions') assert.match(await cards.first().innerText(),/Tiny Desk/,'mixed sessions start with Tiny Desk');
      const box = await shelf.evaluate(node => ({ width: node.clientWidth, extent: node.scrollWidth, scrollbar: getComputedStyle(node).scrollbarWidth }));
      assert.ok(box.extent > box.width, 'fixture overflows the ' + kind + ' shelf');
      assert.equal(box.scrollbar, baseline ? 'thin' : 'none');
      await shelf.evaluate(node => { node.scrollLeft = 0; node.scrollIntoView({ block: 'center', behavior: 'instant' }); });
      if (screenshotDir && kind === 'sessions') await page.screenshot({path:join(screenshotDir,'ink-live-sessions-2048.png'),animations:'disabled'});
      assert.equal(await shelf.getAttribute('data-more'),'true');
      const shelfSection=ink.locator(`[data-ink-shelf="${kind}"]`);
      await shelfSection.getByRole('button',{name:'Scroll forward',exact:true}).click();
      await page.waitForFunction(kind=>document.querySelector(`[data-ink-shelf="${kind}"] .oto-ink-shelf`).scrollLeft>50,kind);
      await shelf.evaluate(node=>{node.scrollLeft=0;});
      await shelf.hover({ position: { x: 120, y: 120 } });
      await page.mouse.wheel(650, 0);
      await page.waitForFunction(kind => document.querySelector(`[data-ink-shelf="${kind}"] .oto-ink-shelf`).scrollLeft > 50, kind);
      await cards.first().focus();
      for (let index = 1, count=await cards.count(); index < count; index++) await page.keyboard.press('Tab');
      const last = await cards.last().evaluate(node => {
        const card = node.getBoundingClientRect(), shelf = node.parentElement.getBoundingClientRect(), style = getComputedStyle(node);
        return { visible: node === document.activeElement && node.matches(':focus-visible') && card.left >= shelf.left - 1 && card.right <= shelf.right + 1,
          outlineOffset: style.outlineOffset, outlineStyle: style.outlineStyle, active:document.activeElement?.textContent?.trim().slice(0,100), expected:node.textContent?.trim().slice(0,100), card:[card.left,card.right], shelf:[shelf.left,shelf.right], focused:node.matches(':focus-visible') };
      });
      assert.ok(last.visible && last.outlineStyle === 'solid', 'tabbing reaches and focuses the last card without a visible scroll thumb: '+JSON.stringify(last));
      if (!baseline) assert.equal(last.outlineOffset, '-2px', 'focused cards keep the focus outline inside the clipped shelf');
    }
    const shelf = ink.locator('[data-ink-shelf="sessions"] .oto-ink-shelf');
    await page.setViewportSize({width:440,height:900});
    await shelf.evaluate(node => { node.scrollLeft = 0; node.scrollIntoView({ block: 'center' }); });
    const touch = await page.context().newCDPSession(page);
    try {
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: true, maxTouchPoints: 1 });
      const viewport = await shelf.boundingBox();
      const startX = viewport.x + viewport.width - 24, y = viewport.y + 70;
      await touch.send('Input.dispatchTouchEvent', { type:'touchStart', touchPoints:[{x:startX, y}] });
      for (const offset of [24, 72, 132, 192]) {
        await touch.send('Input.dispatchTouchEvent', { type:'touchMove', touchPoints:[{x:startX-offset, y}] });
      }
      await touch.send('Input.dispatchTouchEvent', { type:'touchEnd', touchPoints:[] });
      await page.waitForFunction(node => node.scrollLeft > 50, await shelf.elementHandle());
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'ink-live-sessions-440.png'),animations:'disabled'});
    } finally {
      await touch.send('Emulation.setTouchEmulationEnabled', { enabled: false });
      await touch.detach();
    }
    await page.setViewportSize({width:2048,height:1124});
    const programmes = ink.getByRole('group',{name:'Session programmes',exact:true});
    const programmeChoices = programmes.getByRole('button');
    assert.deepEqual(await programmeChoices.allTextContents(),['All','Tiny Desk','KEXP','COLORS']);
    const first = programmeChoices.first(), second = programmeChoices.nth(1);
    const indicator = programmes.locator('.tsugi-selection-glide[data-ready]');
    await indicator.waitFor();
    const indicatorX = () => indicator.evaluate(node => new DOMMatrix(getComputedStyle(node).transform).m41);
    const start = await indicatorX();
    const end = await second.evaluate(node => node.offsetLeft+1);
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate',{playbackRate:.1});
    try {
      await second.click();
      assert.equal(await second.getAttribute('aria-pressed'),'true','programme selection takes effect immediately');
      await page.waitForFunction(([from,to]) => {
        const node = document.querySelector('[data-ink-shelf="sessions"] .tsugi-selection-glide');
        if (!node) return false;
        const x = new DOMMatrix(getComputedStyle(node).transform).m41;
        return x > from+2 && x < to-2;
      },[start,end]);
      await second.press('ArrowLeft');
      assert.equal(await first.getAttribute('aria-pressed'),'true','keyboard reverses to the previous programme');
      assert.ok(await indicatorX() < end,'reversing mid-glide does not jump to the rejected endpoint');
      assert.ok(await first.evaluate(el=>document.activeElement===el),'programme arrow navigation carries focus');
      await page.emulateMedia({reducedMotion:'reduce'});
      await second.press('Enter');
      assert.ok(Math.abs((await indicatorX())-end)<1,'the selected rim updates without a glide in Reduced Motion');
    } finally {
      await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
      await cdp.send('Animation.disable');
      await page.emulateMedia({reducedMotion:'no-preference'});
    }
    assert.deepEqual(errors, []);
    console.log('PASS: INK search, player and fallbacks at 2048 and 440px; native recording shelves remain scrollable by wheel and keyboard.');
  } finally {
    // A cover fixture may be finishing a local asset fetch after the final
    // assertion. Let Playwright drain its active handlers before closing.
    try { await page.unrouteAll({ behavior: 'wait' }); }
    finally { await page.close(); }
  }
}
