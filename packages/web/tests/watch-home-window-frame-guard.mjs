// Dedicated Windows Actions fixture. Use real TSUGI shell IPC and native
// compositor; mock only catalogue/provider data in a disposable portable copy.
import assert from 'node:assert/strict';
import { readFile, writeFile, rename } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const origin = 'http://aiostreams.localhost';
const [action, file] = process.argv.slice(2);
const standardBenchmark = process.env.TSUGI_STANDARD_RESIZE_BENCHMARK === '1';
const captionChecks = [];
const scrollRuns = [];
if (action === '--prepare') {
  const boot = `(() => {
    const native = window.aiostreamsApp;
    if (!native || native.platform !== 'windows') throw new Error('Expected native Windows bridge');
    window.aiostreamsApp = { ...native };
    (${installStremioFixture.toString()})(false);
    const host = window.aiostreamsApp;
    // Show the real Reader Library without provisioning Java on the replay runner.
    // Only catalogue data is scripted; the window controls use the real host.
    host.reading = true;
    const shelf = Array.from({length: 8}, (_,index) => ({
      id:String(index + 1), title:'Restore fixture manga ' + (index + 1),
      author:'TSUGI Reader', sourceId:'12345', inLibrary:true, unreadCount:index + 1,
      categories:{nodes:[]}
    }));
    const motion = window.__nativeMotion = { actions: [], timeline: [], guard: [] };
    const mark = event => {
      const bar = document.querySelector('[data-ui="window-controls"]');
      const rect = bar?.getBoundingClientRect();
      const style = bar ? getComputedStyle(bar) : null;
      motion.timeline.push({ at:Date.now(), event, width:innerWidth, height:innerHeight,
        scale:devicePixelRatio, workWidth:screen.availWidth, workHeight:screen.availHeight,
        visibility:document.visibilityState, captionRight:rect?.right, captionTop:rect?.top,
        captionVisibility:style?.visibility, captionDisplay:style?.display, captionOpacity:style?.opacity,
        playing:document.documentElement.classList.contains('playing'), captionOwner:document.documentElement.dataset.windowButtons,
        trailerCover:!!document.querySelector('[data-page="direct-watch"][data-trailer-cover]'),
        focusInWatchNavigation:!!document.querySelector('[data-ui="watch-hub-navigation"]')?.contains(document.activeElement) });
    };
    addEventListener('resize',()=>{
      mark('dom-resize');
      requestAnimationFrame(()=>{mark('first-raf');requestAnimationFrame(()=>mark('second-raf'));});
    });
    document.addEventListener('visibilitychange',()=>mark('visibility'));
    const mock = host.send.bind(host);
    host.send = message => {
      if(message.type==='read-request'){
        const kind = message.action.kind;
        const values = kind === 'library' ? shelf : [];
        const data = kind === 'library-update-status' ? {jobsInfo:{isRunning:false,totalJobs:0,finishedJobs:0,skippedCategoriesCount:0,skippedMangasCount:0}} :
          kind === 'auto-tracker-status' ? {accounts:[],links:[],storageError:false,busy:false} :
          {nodes:values,totalCount:values.length,complete:true};
        queueMicrotask(() => window.__stremioFixture.emitPlayer({type:'read-result',request:message.request,data,error:null}));
        return;
      }
      if(message.type==='watch-home-window-frames'){
        motion.guard.push(message.active);
        if(__GUARD__) return native.send(message);
        return;
      }
      if(message.type==='prepare-window-restore'){mark('ipc-prepare-window-restore');return native.send(message);}
      if (['window-state','minimize','window-maximize','fullscreen'].includes(message.type)) {
        window.__nativeMotion.actions.push(message.type);
        mark('ipc-' + message.type);
        return native.send(message);
      }
      return mock(message);
    };
    localStorage.setItem('tsugi-onboarding-complete-v1','true');
    localStorage.setItem('tsugi-startup-area-v1','"auto"');
    localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
    localStorage.setItem('tsugi-streaming-destination-v1','"home"');
    localStorage.setItem('tsugi.landscape.local-only','true');
    window.__stremioFixture.boardFixture = true;
    window.__stremioFixture.profiles[0].sources = [{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture streaming source',version:'1.0.0',resources:['stream'],catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult:false}}];
  })();`;
  const html = await readFile(file, 'utf8');
  assert.ok(html.includes('<script>'), 'portable app HTML is present');
  await writeFile(file, html.replace('<script>', `<script>${boot.replace('__GUARD__',process.env.TSUGI_WINDOW_ENABLE_FRAME_GUARD==='1'?'true':'false')}</script>\n<script>`));
  process.exit(0);
}

const { chromium } = await import(pathToFileURL(process.env.TSUGI_MOTION_PLAYWRIGHT).href);
const port = 'http://127.0.0.1:49173';
const until = Date.now() + 30_000;
while (true) {
  try { if ((await fetch(port + '/json/version')).ok) break; } catch { /* start-up */ }
  if (Date.now() > until) throw Error('Windows WebView2 CDP is unavailable');
  await new Promise(resolve => setTimeout(resolve, 200));
}
const browser = await chromium.connectOverCDP(port);
const [context] = browser.contexts();
let page;
const targetUntil = Date.now()+20_000;
while(!page && Date.now()<targetUntil) {
  page = context.pages().find(view => view.url().startsWith(origin + '/'));
  if(!page)await new Promise(r=>setTimeout(r,150));
}
assert.ok(page,'the native TSUGI WebView must navigate to its own app origin');
const dir = process.env.TSUGI_WINDOW_CAPTURE;
const fileAt = name => join(dir, name);
assert.ok(!standardBenchmark || process.env.TSUGI_WINDOW_ENABLE_FRAME_GUARD !== '1',
  'The standard benchmark must not enable the historical frame cover');

await context.route('**/*', route => {
  const url = new URL(route.request().url());
  if (url.origin === origin) return route.continue();
  if ((url.hostname === 'image.tmdb.org' && url.pathname.includes('/spotlight-')) ||
      (standardBenchmark && url.hostname === 'static.tvmaze.com')) return route.fulfill({
    contentType: 'image/svg+xml',
    body: '<svg xmlns="http://www.w3.org/2000/svg" width="1280" height="720"><rect width="1280" height="720" fill="#344451"/><circle cx="1030" cy="195" r="220" fill="#b68278"/><path d="M0 640L720 360 1280 600V720H0Z" fill="#222c40"/></svg>',
  });
  if (standardBenchmark && url.hostname === 'api.tvmaze.com' && /^\/shows\/?$/.test(url.pathname)) {
    const shows = Array.from({length:48}, (_,idx) => ({
      id:97001+idx, name:'Resize benchmark show '+(idx+1), language:'English', status:'Running',
      type:'Scripted', premiered:'2026-01-01', genres:['Drama'], rating:{average:7.8},
      externals:{imdb:'tt'+(idx+97001)},network:{country:{code:'US'}},
      image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/'+(idx+97001)+'.jpg'},
    }));
    return route.fulfill({json:shows,headers:{'access-control-allow-origin':'*'}});
  }
  return route.abort();
});
const startupErrors = [];
page.on('pageerror',error=>startupErrors.push(error.message));
const root = page.locator('[data-page="direct-watch"]');
const profile = root.locator('[data-ui="watch-profile-badge"]');
let ready=false;
for(let attempt=0;attempt<2&&!ready;attempt++){
  await page.reload({waitUntil:'domcontentloaded'});
  ready = await profile.waitFor({timeout:attempt===0?8000:25_000}).then(()=>true,()=>false);
}
if(!ready){
  await page.screenshot({path:fileAt('startup-failure.png')}).catch(()=>{});
  console.error('BOOT_FIXTURE',JSON.stringify(await page.evaluate(()=>({
    url:location.href, view:document.querySelector('[data-page]')?.getAttribute('data-page'),
    fixture:!!window.__stremioFixture,native:!!window.aiostreamsApp
  })).catch(()=>({closed:true}))),startupErrors);
  throw Error('The exact portable Watch fixture never became ready; no frame-hold conclusion.');
}
const buttons = page.locator('[data-ui="window-controls"]:visible');
const rail = root.locator('[data-ui="watch-hub-navigation"]');
const area = name => page.getByRole('navigation',{name:'Media sections',exact:true}).filter({visible:true}).getByRole('button',{name,exact:true});
// An inert high-contrast paint witness makes the actual right/bottom viewport
// edges unambiguous in the screen grab. Installed only in this test session.
await page.evaluate(() => {
  for (const [top,bottom,color] of [['8px','auto','#00e8ff'],['auto','8px','#f955d3']]) {
    const dot = document.createElement('span');
    dot.setAttribute('aria-hidden','true');
    Object.assign(dot.style,{position:'fixed',right:'4px',top,bottom,width:'7px',height:'12px',
      background:color,pointerEvents:'none',zIndex:'2147483647'});
    document.body.append(dot);
  }
});

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));
const atomic = async (name,value) => {
  await writeFile(fileAt(name+'.pending'),value);
  await rename(fileAt(name+'.pending'),fileAt(name));
};
let count = 0;
async function physical(button, inside = false) {
  const id = ++count;
  await atomic(`click-${id}.json`,JSON.stringify({id,button,inside}));
  const end=Date.now()+2500;
  while(Date.now()<end) {
    try {
      const ack=JSON.parse(await readFile(fileAt(`click-reply-${id}.json`),'utf8'));
      if(ack.id===id) {
        assert.equal(ack.inside,inside,'physical pointer identifies the intended window surface');
        return;
      }
    } catch (error) {
      if(error instanceof assert.AssertionError)throw error;
    }
    await pause(12);
  }
  throw Error('Windows pointer input was not acknowledged: '+JSON.stringify({id,button,inside}));
}
const press = async (label, type) => {
  const control = buttons.getByRole('button',{name:label,exact:true});
  await control.waitFor();
  const result = await control.evaluate(button => {
    const box = button.getBoundingClientRect();
    return { hit: button.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)),
      before:window.__nativeMotion.actions.length };
  });
  assert.equal(result.hit,true,label+' is at the live Chrome control position');
  await physical(label==='Minimise'?0:label==='Close'?2:1);
  await page.waitForFunction(({before,type})=>window.__nativeMotion.actions.slice(before).includes(type),
    {before:result.before,type},{timeout:2000}).catch(error=>{
      if(type!=='minimize')throw error;
      // WebView rendering can suspend as the native minimize immediately takes effect.
    });
};
let phaseId = 0;
const begin = label => atomic(`phase-${++phaseId}.txt`, `${Date.now()} ${label}`);
const transition = async (label, input) => {
  await begin(label);
  await input();
  await pause(1400);
};
let restoreId = 0;
const restore = label => atomic(`restore-${++restoreId}.txt`, label);
async function check(pane, visible, maximized) {
  await visible.waitFor();
  await buttons.getByRole('button', { name: maximized ? 'Restore' : 'Maximise', exact: true }).waitFor();
  const controls = await buttons.locator('button').evaluateAll(elements => elements.map(button => {
    const r = button.getBoundingClientRect();
    const style = getComputedStyle(button);
    return r.width > 0 && r.height > 0 && r.left >= 0 && r.top >= 0 &&
      r.right <= innerWidth && r.bottom <= innerHeight && style.visibility === 'visible' &&
      Number(style.opacity) > 0 &&
      button.contains(document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2));
  }));
  assert.deepEqual(controls, [true, true, true], `${pane}: caption buttons are visible and usable`);
  const size = await page.evaluate(() => [innerWidth, innerHeight, screen.availWidth, screen.availHeight]);
  if (maximized) assert.ok(Math.abs(size[0] - size[2]) <= 3 && Math.abs(size[1] - size[3]) <= 3, `${pane}: renderer fills maximized Windows work area ${size}`);
  else assert.ok(size[0] < size[2] && size[1] < size[3], `${pane}: renderer returned to normal window geometry ${size}`);
  if (standardBenchmark) captionChecks.push({pane, maximized, controls, size});
}
// Wheel input and JS frame cadence are a separate workload, never a Windows
// presentation metric. Reject a short/blocked grid rather than timing idle frames.
async function scroll(pane) {
  const size = await page.evaluate(() => [innerWidth, innerHeight]);
  await page.mouse.move(Math.floor(size[0] * .64), Math.floor(size[1] * .56));
  for (let lap=0;lap<3;lap++) {
    await page.mouse.wheel(0,-4000);
    await pause(450);
    await page.evaluate(() => {
      const probe = window.__resizeScroll = {frames:[], wheel:[], moved:[], done:false};
      probe.onWheel = () => probe.wheel.push(performance.now());
      probe.onScroll = event => {
        const target = event.target === document ? document.scrollingElement : event.target;
        if (typeof target?.scrollTop === 'number') probe.moved.push({at:performance.now(), top:target.scrollTop});
      };
      addEventListener('wheel', probe.onWheel, {passive:true,capture:true});
      addEventListener('scroll', probe.onScroll, {passive:true,capture:true});
      const tick = time => { if (!probe.done) { probe.frames.push(time); requestAnimationFrame(tick); } };
      requestAnimationFrame(tick);
    });
    try {
      for (let i=0;i<42;i++) {
        await page.mouse.wheel(0,i<21?28:-28);
        await pause(36);
      }
    } finally {
      scrollRuns.push(await page.evaluate(({pane,lap}) => {
        const probe = window.__resizeScroll;
        probe.done = true;
        removeEventListener('wheel',probe.onWheel,true);
        removeEventListener('scroll',probe.onScroll,true);
        delete window.__resizeScroll;
        return {pane,lap,frames:probe.frames,wheel:probe.wheel,moved:probe.moved,
          viewport:[innerWidth,innerHeight],visibility:document.visibilityState};
      },{pane,lap}));
    }
  }
}
await pause(1700);
if (await buttons.getByRole('button', { name:'Restore', exact:true }).isVisible()) {
  await press('Restore','window-maximize');
  await pause(800);
}
const watchPane = pane => root.locator(`.tsugi-watch-hub[data-watch-pane="${pane}"]`);
async function compare(pane, visible, hoverRestore = true, expired = false) {
  await check(pane, visible, false);
  console.log('BEGIN_SURFACE',pane);
  await page.screenshot({path:fileAt(pane+'-resting.png')});
  await transition(`${pane}-01-maximize`, () => press('Maximise','window-maximize'));
  await check(pane, visible, true);
  const direct = !standardBenchmark && process.env.TSUGI_REPLAY_DIRECT_ONLY === '1' &&
    /^(movies-home|music-discover)(-|$)/.test(pane);
  if (!standardBenchmark && !direct) {
    await transition(`${pane}-02-minimize-maximized`, () => press('Minimise','minimize'));
    await transition(`${pane}-03-restore-maximized`, () => restore(`${pane}-03-restore-maximized`));
  }
  await check(pane, visible, true);
  // Compare identical direct clicks after focus moved to navigation. In the
  // second Movies lap keep that focus when the physical mouse presses Restore.
  // This is a QA-only variation, not a change to the packaged app or keyboard.
  const productionFocus = process.env.TSUGI_REPLAY_PRODUCTION_FOCUS === '1';
  const verifyFocus = productionFocus && direct && expired && pane.startsWith('movies-home');
  if (direct && expired) {
    const movies = pane.startsWith('movies-home');
    const source = movies ? rail.getByRole('button',{name:'Home',exact:true})
      : page.locator('[data-page="music"]:visible').getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true});
    await source.focus();
    await source.evaluate(node=>{
      if (document.activeElement !== node) throw new Error('Cannot stage the focused navigation control.');
    });
  }
  await page.evaluate(keep => {
    window.__nativeMotion.keepRestoreMouseFocus = keep;
  }, !productionFocus && direct && pane === 'movies-home-repeat-4');
  if (expired) await pause(2400);
  // Retain a warmed comparison and one brisk real click (the mouse moves
  // directly from the neighboring minimize button and clicks with no dwell).
  if (hoverRestore) {
    await buttons.getByRole('button', { name:'Restore', exact:true }).hover();
    await pause(450);
  }
  await transition(`${pane}-04-restore-windowed`, () => press('Restore','window-maximize'));
  if (verifyFocus) {
    const beforeNativeResize = await page.evaluate(() =>
      window.__nativeMotion.timeline.findLast(event => event.event === 'ipc-window-maximize'));
    assert.equal(beforeNativeResize?.focusInWatchNavigation,true,
      'Production Movies Restore retains navigation focus at the moment of the native click.');
  }
  await page.evaluate(() => { window.__nativeMotion.keepRestoreMouseFocus = false; });
  await check(pane, visible, false);
  // Keep the native Minimize hit as a separate measurement, not a resize sample.
  await transition(`${pane}-05-minimize-windowed`, () => press('Minimise','minimize'));
  await transition(`${pane}-06-restore-taskbar`, () => restore(`${pane}-06-restore-taskbar`));
  await check(pane, visible, false);
  console.log(`PASS real TSUGI ${pane}: settled caption controls and geometry; review the captured intermediate frames separately.`);
}
if (!standardBenchmark && process.env.TSUGI_REPLAY_DIRECT_ONLY === '1') {
  await page.evaluate(() => {
    document.addEventListener('mousedown', event => {
      if (window.__nativeMotion.keepRestoreMouseFocus && event.button === 0 &&
          event.target instanceof Element &&
          event.target.closest('[data-name="maximise"]')?.getAttribute('aria-label') === 'Restore' &&
          document.querySelector('[data-window-restore-intent="true"]')) event.preventDefault();
    }, true);
  });
}
await rail.getByRole('button',{name:'Home',exact:true}).click();
if (!standardBenchmark) await page.waitForFunction(()=>window.__nativeMotion.guard.at(-1)===true);
for(let lap=0;lap<(standardBenchmark?3:5);lap++){
  await compare(lap===0?'movies-home':'movies-home-repeat-'+lap,root.locator('.tsugi-home-featured'),!standardBenchmark&&lap===0,!standardBenchmark&&lap>0&&lap%2===0);
}
if (standardBenchmark) await scroll('movies-home');
await rail.getByRole('button',{name:'Discover',exact:true}).click();
if (!standardBenchmark) await page.waitForFunction(()=>window.__nativeMotion.guard.at(-1)===true);
for (let lap=0;lap<(standardBenchmark?3:1);lap++) {
  await compare(lap===0?'movies-discover':'movies-discover-repeat-'+lap,watchPane('discover'),!standardBenchmark);
}
if (standardBenchmark) {
  const tiles = watchPane('discover').locator('[data-ui="watch-filtered-series"] > *');
  await tiles.nth(11).waitFor();
  await scroll('movies-discover');
}

const music = page.locator('[data-page="music"]:visible');
const reader = page.locator('[data-page="read"][data-read-view="library"]:visible');
await area('Music').click();
await music.waitFor();
await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true}).click();
const musicDiscover = page.locator('[data-page="music"][data-music-view="discover"]:visible');
await musicDiscover.locator('.oto-topbar[data-discover-available]').waitFor();
if (!standardBenchmark) await page.waitForFunction(()=>window.__nativeMotion.guard.at(-1)===false);
for(let lap=0;lap<3;lap++) {
  await compare(lap===0?'music-discover':'music-discover-repeat-'+lap,musicDiscover,!standardBenchmark&&lap===0,!standardBenchmark&&lap===2);
}
await area('Read').click();
await reader.getByText('Restore fixture manga 1',{exact:true}).first().waitFor();
assert.equal(await page.locator('[data-page="read-setup"]').isVisible(),false,'the control is Reader Library, not preparation');
if (!standardBenchmark) await page.waitForFunction(()=>window.__nativeMotion.guard.at(-1)===false);
for(let lap=0;lap<3;lap++) {
  await compare(lap===0?'reader-library':'reader-library-repeat-'+lap,reader,!standardBenchmark&&lap===0,!standardBenchmark&&lap===2);
}

const timeline = await page.evaluate(() => window.__nativeMotion.timeline);
await writeFile(fileAt('webview-timing.json'), JSON.stringify(timeline,null,2));
if (standardBenchmark) {
  await writeFile(fileAt('caption-checks.json'), JSON.stringify(captionChecks,null,2));
  await writeFile(fileAt('renderer-scroll-timing.json'), JSON.stringify(scrollRuns,null,2));
} else {
  // Use the moving surface's real caption targets for reversal and minimize.
  await area('Movies & TV').click();
  await rail.getByRole('button',{name:'Home',exact:true}).click();
  await page.waitForFunction(()=>window.__nativeMotion.guard.at(-1)===true);
  const movieHome=root.locator('.tsugi-home-featured');
  await physical(1);
  await physical(1,true);
  await pause(1400);
  await check('physical reversal during cover', movieHome, false);
  await physical(1);
  await physical(0,true);
  await pause(480);
  await restore('after-owned-minimize');
  await pause(1400);
  await check('physical minimize during cover and taskbar restore', movieHome, true);
  console.log('PASS TSUGI physical reversal and minimize while covered.');
}
await writeFile(fileAt('done.txt'), 'pass');
if(browser.isConnected())await browser.close();
