import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchWindowChromeBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const proofDir=process.env.TSUGI_DISCOVER_ART_PROOF;
  const showFixtures=[
    {id:169,name:'Breaking Bad',imdb:'tt0903747',year:'2008',rating:9.2,genres:['Drama','Crime','Thriller'],summary:'A chemistry teacher is drawn into a dangerous new world after a life-changing diagnosis.'},
    {id:82,name:'Game of Thrones',imdb:'tt0944947',year:'2011',rating:9,genres:['Drama','Fantasy','Adventure']},
    {id:2993,name:'Stranger Things',imdb:'tt4574334',year:'2016',rating:8.7,genres:['Drama','Mystery','Science-Fiction']},
    {id:13,name:'The Flash',imdb:'tt3107288',year:'2014',rating:7.7,genres:['Action','Adventure','Science-Fiction']},
    {id:48830,name:'Only Murders in the Building',imdb:'tt11691774',year:'2021',rating:6.8,genres:['Comedy','Crime','Mystery']},
  ];
  const shows=await Promise.all(showFixtures.map(async show=>proofDir?JSON.parse(await readFile(join(proofDir,show.id+'.json'),'utf8')):{
    id:show.id,name:show.name,type:'Scripted',status:'Ended',rating:{average:show.rating},genres:show.genres,
    premiered:show.year+'-01-01',externals:{imdb:show.imdb},summary:show.summary,
    image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/'+show.id+'.jpg'},
  }));
  const fallbackArt=await readFile(new URL('../public/design/shared/hero-train.webp',import.meta.url));
  const page = await browser.newPage({ viewport: { width: 1361, height: 921 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(10_000);
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})(); (${installStremioFixture.toString()})(false);
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"auto"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      window.__stremioFixture.boardFixture=true;
      window.__stremioFixture.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture streaming source',version:'1.0.0',resources:['stream'],catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult:false}}];
      const host=window.aiostreamsApp, send=host.send.bind(host), actions=window.__windowActions=[], previews=window.__restorePreviews=[], guards=window.__windowFrameGuards=[];
      host.send=message=>{
        if(message.type==='prepare-window-restore') previews.push(actions.length);
        if(message.type==='watch-home-window-frames') guards.push(message);
        if(['minimize','window-maximize','close','fullscreen'].includes(message.type)) actions.push(message);
        if(message.type==='close'||message.type==='minimize')return;
        send(message);
      };` });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if(url.hostname==='api.tvmaze.com'&&url.pathname==='/shows')return route.fulfill({json:shows,headers:{'access-control-allow-origin':'*'}});
      if(url.hostname==='static.tvmaze.com'||url.hostname==='images.metahub.space'){
        const show=shows.find(entry=>entry.externals.imdb===url.pathname.split('/').at(-2)||entry.image?.medium===url.href);
        const file=proofDir&&show&&(show.id===169&&url.hostname==='images.metahub.space'?'169-backdrop.jpg':show.id+'.jpg');
        const art=file?await readFile(join(proofDir,file)).catch(()=>fallbackArt):fallbackArt;
        return route.fulfill({body:art,headers:{'access-control-allow-origin':'*'},contentType:file&&art!==fallbackArt?'image/jpeg':'image/webp'});
      }
      if (url.hostname === 'image.tmdb.org' && url.pathname.includes('/spotlight-')) return route.fulfill({
        contentType: 'image/svg+xml',
        body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#344451"/><circle cx="1030" cy="195" r="220" fill="#8a706b"/><path d="M0 640L720 360 1280 600V720H0Z" fill="#171f2b"/></svg>',
      });
      return route.abort();
    });
    await page.goto(origin);
    const watch = page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-badge"]').waitFor();
    const buttons = page.locator('[data-ui="window-controls"]');
    const rail = page.locator('[data-ui="watch-hub-navigation"]');
    const emit = message => page.evaluate(value => window.__stremioFixture.emitPlayer(value), message);
    const check = async (label, middle = 'maximise') => {
      await page.waitForFunction(() => document.querySelector('[data-ui="window-controls"]')?.getClientRects().length > 0);
      assert.deepEqual(await buttons.locator('button').evaluateAll(elements => elements.map(button => {
        const r = button.getBoundingClientRect();
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return [button.dataset.name, button.contains(hit), r.right <= innerWidth && r.top >= 0];
      })), [['minimise', true, true], [middle, true, true], ['close', true, true]], label);
    };

    const panes = [['home', 'Home', '.tsugi-home-featured'], ['discover', 'Discover', '[data-ui="series-discovery"]'], ['anime', 'Anime Hub', '.tsugi-anime-hero']];
    for (const [pane, label, content] of panes) {
      await rail.getByRole('button', { name: label, exact: true }).click();
      await watch.locator(`.tsugi-watch-hub[data-watch-pane="${pane}"]`).waitFor();
      const hero = watch.locator(content);
      await hero.waitFor();
      await page.setViewportSize({ width: 1361, height: 921 });
      if (pane !== 'discover') assert.equal(await watch.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(), false, `${label}: preserve the full-bleed hero, not an opaque titlebar`);
      else {
        const spotlight=watch.locator('[data-ui="watch-discover-hero"]');
        await spotlight.getByRole('heading',{name:'Breaking Bad',exact:true}).waitFor();
        await spotlight.locator('.tsugi-discover-art img').evaluate(img=>img.decode());
        for(const [width,height] of [[2560,1440],[440,900]]){
          await page.setViewportSize({width,height});
          const geometry=await spotlight.evaluate(el=>{
            const r=node=>node.getBoundingClientRect();
            const hub=el.closest('[data-watch-pane]');
            const rail=r(hub.querySelector('.tsugi-watch-shared-rail'));
            const art=r(el.querySelector('.tsugi-discover-art'));
            const copy=r(el.querySelector('.tsugi-discover-feature-copy'));
            const moods=hub.querySelector('[data-ui="watch-discover-moods"]');
            const catalogue=hub.querySelector('[data-ui="watch-discover-catalogue"]');
            const actions=selector=>[...el.querySelectorAll(selector)].map(button=>{
              const box=r(button);
              return {height:box.height,top:box.top,hit:button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2))};
            });
            const controls=actions('.tsugi-discover-feature-copy .tsugi-discover-actions button');
            const commands=actions('.tsugi-discover-intro button');
            const filters=[...hub.querySelectorAll('[data-ui="watch-discover-controls"] :is(select,button)')].map(r);
            return {left:art.left,right:art.right,top:art.top,rail:rail.right,copy:copy.left,mood:r(moods).left,moodTop:r(moods).top,
              bottom:art.bottom,catalogueTop:r(catalogue).top,heroHeight:art.height,
              controls,commands,filters:filters.map(box=>box.height),
              viewport:el.closest('[data-page="direct-watch"]').scrollWidth,
              shade:getComputedStyle(el.querySelector('.tsugi-discover-feature'),'::after').backgroundImage};
          });
          assert.ok(Math.abs(geometry.left-geometry.rail)<=1&&Math.abs(geometry.right-width)<=1&&Math.abs(geometry.top)<=1,JSON.stringify(geometry));
          assert.ok(geometry.heroHeight>=(width===2560?640:365)&&Math.abs(geometry.copy-geometry.mood)<=1&&geometry.viewport<=width+1,JSON.stringify(geometry));
          assert.ok(geometry.bottom<geometry.moodTop&&geometry.moodTop<geometry.catalogueTop&&geometry.shade.includes('linear-gradient'),JSON.stringify(geometry));
          for(const row of [geometry.controls,geometry.commands]){
            assert.equal(row.length,2,JSON.stringify(geometry));
            assert.ok(row.every(box=>box.height===44&&Math.abs(box.top-row[0].top)<=1&&box.hit),JSON.stringify(geometry));
          }
          assert.ok(geometry.filters.length===5&&new Set(geometry.filters).size===1,JSON.stringify(geometry));
          await check(`Discover ${width}: the hero never intercepts captions`);
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`TSUGI-Discover-${width}.png`),animations:'disabled'});
        }
        await page.setViewportSize({width:1361,height:921});
        const genre=watch.getByRole('navigation',{name:'Series genres'});
        await genre.getByRole('button',{name:'Crime',exact:true}).click();
        await spotlight.waitFor({state:'hidden'});
        await watch.locator('[data-ui="watch-filtered-series"]').getByRole('button',{name:'Breaking Bad',exact:true}).waitFor();
        await genre.getByRole('button',{name:'All genres',exact:true}).click();
        await spotlight.waitFor();
        await page.evaluate(()=>document.querySelector('[data-page="direct-watch"]').scrollTop=0);
      }
      await check(`${label}: restored window buttons are all visible and hit-testable`);
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `watch-window-buttons-${pane}-wide.png`), animations: 'disabled' });
      if (pane === 'home') {
        // The connected Home has its own gutter; standalone should already clear
        // the rail through its page grid. Don't add another offset to both.
        for (const width of [1600, 2048]) {
          await page.setViewportSize({ width, height: width === 2048 ? 1124 : 900 });
          const measured = await hero.evaluate(element => {
            const hub = element.closest('.tsugi-watch-hub');
            const rail = hub.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect();
            const art = element.querySelector('.tsugi-watch-featured-art').getBoundingClientRect();
            const copy = element.querySelector('.tsugi-watch-featured-copy').getBoundingClientRect();
            const rows = hub.querySelector('[data-collection-group], [data-home-resume], [data-home-spotlight]').getBoundingClientRect();
            return { clearance: copy.left - rail.right, alignment: copy.left - rows.left, artStart: art.left - rail.right, artEnd: art.right };
          });
          assert.ok(measured.clearance >= 44 && measured.clearance < 68, `Standalone Home ${width}: hero clearance ${JSON.stringify(measured)}`);
          assert.ok(Math.abs(measured.alignment) <= 1, 'Standalone hero copy and shelf/control column share their leading edge');
          assert.ok(Math.abs(measured.artStart) <= 2 && measured.artEnd >= width - 18, 'Standalone hero art remains full bleed');
          await check(`Standalone Home ${width}: the hero never intercepts captions`);
          console.log('Standalone Home geometry', width, measured);
          if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `standalone-home-clearance-${width}.png`), animations: 'disabled' });
        }
        await page.setViewportSize({ width: 1361, height: 921 });
      }
      await buttons.getByRole('button', { name: 'Minimise', exact: true }).click();
      await buttons.getByRole('button', { name: 'Maximise', exact: true }).click();
      await emit({ type: 'window-state', maximized: true });
      await page.setViewportSize({ width: 2048, height: 1124 });
      await buttons.getByRole('button', { name: 'Restore', exact: true }).waitFor();
      await check(`${label}: maximized window buttons follow the new viewport`);
      // Record the actual React handler's IPC before a same-input-turn click.
      // Deliberately don't sleep on the Restore button, as that hid the cold path.
      const restoreEvents = await buttons.getByRole('button', { name: 'Restore', exact: true }).evaluate(button => {
        const previousPreviewCount = window.__restorePreviews.length;
        const previousActionCount = window.__windowActions.length;
        button.dispatchEvent(new PointerEvent('pointerover', { bubbles: true, pointerType: 'mouse' }));
        button.click();
        return {
          previews: window.__restorePreviews.slice(previousPreviewCount).map(before => before - previousActionCount),
          actions: window.__windowActions.slice(previousActionCount).map(message => message.type),
        };
      });
      assert.deepEqual(restoreEvents.actions, ['window-maximize'], `${label}: Restore sends one native command`);
      assert.deepEqual(restoreEvents.previews, [], `${label}: Restore never prepares a view-specific snapshot`);
      await emit({ type: 'fullscreen', value: true });
      await buttons.getByRole('button', { name: 'Exit full screen', exact: true }).waitFor();
      await check(`${label}: fullscreen keeps minimize, exit, and close available`, 'fullscreen');
      await buttons.getByRole('button', { name: 'Exit full screen', exact: true }).click();
      await emit({ type: 'window-state', maximized: false });
      await page.setViewportSize({ width: 480, height: 320 });
      await buttons.getByRole('button', { name: 'Maximise', exact: true }).waitFor();
      await check(`${label}: compact restore does not clip the window buttons`);
      await buttons.getByRole('button', { name: 'Close', exact: true }).click();
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `watch-window-buttons-${pane}.png`), animations: 'disabled' });
      await page.setViewportSize({ width: 1361, height: 921 });
    }
    assert.deepEqual(await page.evaluate(() => window.__windowActions.map(action => action.type)),
      panes.flatMap(() => ['minimize', 'window-maximize', 'window-maximize', 'fullscreen', 'close']));
    assert.deepEqual(await page.evaluate(() => window.__windowFrameGuards), [],
      'Home, Discover and Anime use the same direct Windows resize path');

    await watch.locator('[data-ui="tsugi-desktop-rail"] button[data-name="music"]').click();
    const music = page.locator('[data-page="music"]');
    await music.getByRole('navigation', { name: 'Music sections' }).getByRole('button', { name: 'Anime Music', exact: true }).click();
    await music.getByRole('tab', { name: 'Videos', exact: true }).click();
    await music.getByRole('button', { name: 'Enter fullscreen', exact: true }).click();
    await music.locator('.screening[data-native-full="true"]').waitFor();
    assert.equal(await buttons.evaluate(element => getComputedStyle(element).visibility), 'hidden', 'active clip owns fullscreen');
    // App navigation can be dispatched while a fullscreen overlay covers the rail.
    await music.locator('[data-ui="tsugi-desktop-rail"] button[data-name="video"]').evaluate(element => element.click());
    await watch.locator('[data-ui="watch-profile-badge"]').waitFor();
    await buttons.getByRole('button', { name: 'Maximise', exact: true }).waitFor();
    await check('a retained Music Videos panel must not hide Movies window buttons');
    assert.ok(await page.evaluate(() => window.__windowActions.at(-1)?.value === false), 'leaving the owning workspace releases fullscreen');
    console.log('PASS: Movies Home, Discover and Anime window controls across maximize, fullscreen, compact restore and retained Music.');
  } catch (error) {
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'watch-window-chrome-failure.png'),animations:'disabled'}).catch(()=>{});
    throw error;
  } finally {
    await page.close();
  }
}
