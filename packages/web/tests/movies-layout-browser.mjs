// Real Movies routes, original fixture artwork and a synthetic Jellyfin session.
// No private server, account, external images or native playback are needed.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertKaiRailMaterial, assertKaiRailLabel } from './kai-rail-material-browser.mjs';
import { assertKaiBackgroundSeam } from './kai-background-seam-browser.mjs';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { assertPrimarySearchLine } from './shared-layout-browser.mjs';
import { captureConnectedSettings } from './hub-settings-blueprint-browser.mjs';
import { assertContextMenuDesign } from './context-menu-design-browser.mjs';
import { collectAppPerformance, installAppPerformanceFixture } from './app-performance-browser.mjs';
import { installLowerDiscoverFixture } from './music-discover-lower-browser.mjs';

export async function verifyMoviesLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir, sidebarOnly = false, settingsGallery = false, aioVisualCorrections = false, baseline = false, performanceViewport, aioSearchSpotlight = false, kaiAioCohesion = false, kaiHeroBackdrop = false, kaiVersionSelector = false }) {
  const page = await browser.newPage({ viewport: performanceViewport ?? (aioVisualCorrections ? { width: 2048, height: 1124 } : { width: 1600, height: 1000 }), locale: 'en-GB', reducedMotion: performanceViewport || aioSearchSpotlight ? 'no-preference' : 'reduce' });
  page.setDefaultTimeout(20_000);
  const failures = [];
  const unexpected = new Set();
  const requests = new Set();
  const detailIds=new Set(),nextUpModes=[];
  let washFixture = false;
  let kaiArtPreference;
  let kaiHeroMode;
  const kaiHeroVisuals = kaiHeroBackdrop === 'visual';
  const kaiArt = kaiHeroVisuals ? await Promise.all(['art-neon','art-train','art-torii'].map(name=>readFile(new URL('../public/design/anime/'+name+'.webp',import.meta.url)))) : [];
  let holdHomeChannels;
  let homeChannelsRequested = false;
  let emptyHomeChannels = false;
  let holdVersions;
  let cancelledVersionFixture=false;
  let versionRequests = 0;
  let singleVersion = false, failVersion=false, preloadVersionFixture=false;
  const versionFixtures = Array.from({length: 29}, (_,index)=>({
    Id:'fixture-version-'+index, Name:index%2===0?'4K Remux '+index:'1080p Encode '+index,
    Type:'Default', RunTimeTicks:54_000_000_000,
    aiostreams:{id:'fixture-version-'+index,name:index%2===0?'4K Remux '+index:'1080p Encode '+index,
      description:'Original fixture • English', resolution:index%2===0?'2160p':'1080p', index}
  }));
  if(kaiVersionSelector)for (const [index,name,resolution] of [[2,'720p Encode 2','720p'],[4,'Unspecified fixture',undefined],[6,'1440p Encode 6','1440p'],[8,'SD Encode 8','480p']]) {
    const source=versionFixtures[index];source.Name=name;Object.assign(source.aiostreams,{name,resolution});
  }
  const washPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAQCAIAAACQkWg2AAAAHElEQVR4nGOU04hiYWAgBbEyM5ACRjWMahg6GgCzOAGS0Fm3NwAAAABJRU5ErkJggg==', 'base64');
  page.on('pageerror', error => failures.push(error.message));
  const secretCanary = 'fixture-only-connection-capability-'.repeat(7);
  const basePath = '/__tsugi_movies_layout/' + secretCanary;
  const base = origin + basePath;
  const userId = '22222222222222222222222222222222';
  const user = { Id: userId, Name: 'Original movie viewer', Configuration: {}, Policy: { EnableUserPreferenceAccess: true } };
  const libraries = [{ Id: 'original-movies', Name: 'Original movies', CollectionType: 'movies' },
    { Id: 'original-live', Name: 'Live TV', CollectionType: 'livetv' }];
  const channelTitle = 'Harbour Television — A Long Weekend Sports Special with Live Coverage and Commentary';
  const channel = { Id:'fixture-channel', Name:channelTitle, Type:'TvChannel', MediaType:'Video', ChannelNumber:'31', UserData:{IsFavorite:true} };
  const movies = ['The Quiet Coast', 'A Winter Crossing', 'The Last Observatory', 'Letters from Home', 'The Paper Moon', 'A Small Departure'].map((Name, i) => ({
    Id: `original-movie-${i + 1}`, Name, Type: 'Movie', MediaType: 'Video',
    ProductionYear: 2024, RunTimeTicks: 54_000_000_000, CommunityRating: 8.1,
    Overview: 'An original story follows a small expedition along a remote coast, where an unexpected discovery changes the journey home.',
    Genres: ['Adventure'], People: [], Studios: [], MediaSources: [],
    RemoteTrailers: [{Name:'Fixture trailer',Url:'https://fixture.googlevideo.com/trailer.mp4'}],
    ImageTags: { Primary: 'original-poster' }, BackdropImageTags: ['original-backdrop'],
    UserData: { Played: false, PlayCount: 0, IsFavorite: false, UnplayedItemCount: i === 2 ? 601 : undefined },
  }));
  const importedEpisode = {Id:'kai-next-304',Type:'Episode',Name:'The exact imported episode',SeriesName:'Imported series fixture',
    SeriesId:'kai-series-300',SeasonId:'kai-season-303',ParentIndexNumber:3,IndexNumber:4,RunTimeTicks:14_400_000_000,
    UserData:{PlaybackPositionTicks:0,Played:false},MediaSources:[],ImageTags:{Primary:'fixture-episode'},BackdropImageTags:['fixture-backdrop'],SeriesPrimaryImageTag:'fixture-series'};
  const importedSeries = {Id:'kai-series-300',Type:'Series',Name:'Imported series fixture',Overview:'Imported server fixture',MediaSources:[],ImageTags:{Primary:'fixture-series'},BackdropImageTags:['fixture-backdrop']};
  const nodes = Items => ({ Items, TotalRecordCount: Items.length, StartIndex: 0 });
  const originalArt = (poster, i) => `<svg xmlns="http://www.w3.org/2000/svg" width="${poster ? 480 : 1600}" height="${poster ? 720 : 900}" viewBox="0 0 1600 900" preserveAspectRatio="xMidYMid slice"><rect width="1600" height="900" fill="${(kaiVersionSelector && i%3===1 ? '#eee5c6' : ['#45585c','#5c5047','#404e65'][i % 3])}"/><circle cx="1190" cy="200" r="100" fill="#e5d4ae"/><path d="M0 660L310 340L700 620L1080 330L1600 590V900H0Z" fill="#22383e"/><path d="M0 790L420 600L820 810L1220 570L1600 740V900H0Z" fill="#17292f"/></svg>`;
  const capture = async name => {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await page.mouse.move(1590, 5);
    await page.screenshot({ path: join(screenshotDir, name + '.png'), animations: 'disabled', timeout: 10_000 });
  };
  const visibleShell = () => page.locator('.tsugi-video-shell:visible');
  const sidebar = () => visibleShell().locator('[data-ui="sidebar"]');
  const home = () => page.locator('[data-page="home"]:not([inert])');
  const settingsPage = () => page.locator('[data-page="settings"]:not([inert])');
  const noHorizontalOverflow = async label => {
    const dimensions = await page.evaluate(() => {
      const width=innerWidth,scroll=document.documentElement.scrollWidth;
      const outside=scroll>width+1?[...document.querySelectorAll('[data-ui="home-rows"] [data-ui="media-row"],[data-ui="home-rows"] [class~="lg:-me-10"]')].map(node=>({ui:node.getAttribute('data-ui'),right:node.getBoundingClientRect().right,marginEnd:getComputedStyle(node).marginInlineEnd})).filter(row=>row.right>width+1):[];
      return {width,scroll,outside};
    });
    assert.ok(dimensions.scroll <= dimensions.width + 1, `${label}: no horizontal document overflow (${JSON.stringify(dimensions)})`);
  };
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);if(window.top===window)window.aiostreamsApp.miniPlayer=true;${performanceViewport ? `if(window.top===window){(${installLowerDiscoverFixture.toString()})();(${installAppPerformanceFixture.toString()})();}` : ''}`});
    await page.addInitScript(({ base, userId, sidebarOnly, aioVisualCorrections, kaiAioCohesion, kaiVersionSelector }) => {
      const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
      put('aiostreams-web-servers', [{ base, name: 'Original movie server', logo: null, lastUsed: 1 }]);
      put('aiostreams-web-server', base);
      if (new URL(location.href).searchParams.has('signed-out-fixture')) localStorage.removeItem('jellyfin_credentials');
      else put('jellyfin_credentials', { Servers: [{ Id: 'original-fixture-server', ManualAddress: base, AccessToken: 'original-test-only', UserId: userId, DateLastAccessed: 1, LastConnectionMode: 2 }] });
      put(`aiostreams-web-picked-user:${base}`, userId);
      // This is an existing configured installation, not a first-launch welcome test.
      put('tsugi-onboarding-complete-v1', true);
      put('tsugi-startup-area-v1', 'video');
      if(kaiAioCohesion||kaiVersionSelector) put('tsugi-watch-first-version-mode','off');
      put('aiostreams-web-interface-desktop-navigation', 'sidebar');
      if (aioVisualCorrections && window.top===window) {
        window.__stremioFixture.profiles[0].refract={connected:true,username:'Original fixture',enabled:false,pending:0,sent:0,skipped:0,retryAt:0,lastError:null};
      }
      if (sidebarOnly) {
        localStorage.setItem('tsugi-watch-sidebar', 'expanded');
        localStorage.setItem('tsugi-music-sidebar', 'collapsed');
      }
    }, { base, userId, sidebarOnly, aioVisualCorrections, kaiAioCohesion, kaiVersionSelector });
    await page.routeWebSocket(url => url.pathname.startsWith(basePath + '/'), () => {});
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (performanceViewport && ((url.origin === origin && /^\/(?:__tsugi_read\/page\/|api\/v1\/manga\/)/.test(url.pathname))
        || (url.hostname === 'lh3.googleusercontent.com' && url.pathname.includes('lower-discover-fixture')))) {
        return route.fulfill({ contentType: 'image/svg+xml', body: originalArt(true, 0) });
      }
      if (!url.href.startsWith(base + '/')) {
        if (url.origin === origin) return route.continue();
        return route.abort();
      }
      const path = url.pathname.slice(basePath.length);
      requests.add(path);
      if (kaiAioCohesion && /^\/Items\/kai-(?:next-304|series-300)\/Images\//.test(path)) return route.fulfill({ contentType:'image/svg+xml',body:originalArt(path.includes('/Primary'),2) });
      if (/^\/Items\/original-movie-\d+\/Images\//.test(path)) {
        const i = Number(path.match(/movie-(\d+)/)[1]) - 1;
        if (washFixture || (kaiHeroBackdrop && !kaiHeroVisuals)) return route.fulfill({ contentType: 'image/png', body: washPng });
        if (kaiHeroVisuals) return route.fulfill({contentType:'image/webp',body:kaiArt[i%kaiArt.length]});
        return route.fulfill({ contentType: 'image/svg+xml', body: originalArt(path.includes('/Primary'), i) });
      }
      let json;
      if (path === '/Users/Me') json = user;
      else if (path === '/System/Info/Public' && kaiVersionSelector==='stock') json={ServerName:'Original movie server',Id:'original-fixture-server'};
      else if (path === '/System/Info/Public') json = { ServerName: 'Original movie server', Id: 'original-fixture-server', aiostreams: { features: aioVisualCorrections || kaiAioCohesion ? {history:1} : {}, ...(aioVisualCorrections?{configureUrl:"/configure"}:{}) } };
      else if (path === '/UserViews') json = nodes(libraries);
      else if (path === '/QuickConnect/Enabled') json = true;
      else if (path === '/Users/Public') json = [{ ...user, HasPassword:true }];
      else if (path === '/QuickConnect/Initiate') json = { Code:'654321', Secret:'fixture-code-only', Authenticated:false };
      else if (path === '/QuickConnect/Connect') json = { Code:'654321', Authenticated:false };
      else if (path === '/LiveTv/Channels') {
        if (holdHomeChannels) {
          homeChannelsRequested = true;
          await holdHomeChannels;
        }
        json = nodes(emptyHomeChannels ? [] : [channel]);
      }
      else if (path === '/LiveTv/Programs') json = nodes([]);
      else if (path === '/UserItems/Resume') json = nodes([
        { ...movies[2], UserData:{ PlaybackPositionTicks: 45_000_000_000 } },
        { ...channel, UserData:{ PlaybackPositionTicks: 12_000_000 } },
      ]);
      else if (path === '/Items') {
        if(url.searchParams.has('Ids')) detailIds.add(url.searchParams.get('Ids'));
        if(aioSearchSpotlight && url.searchParams.get('SearchTerm')==='Delayed' && url.searchParams.get('IncludeItemTypes')==='TvChannel'){
          await new Promise(resolve=>setTimeout(resolve,900));
          return route.fulfill({json:nodes([{...channel,Name:'Delayed Fixture Channel'}]),headers:{'cache-control':'no-store'}});
        }
        const items = (aioSearchSpotlight || kaiHeroVisuals) && url.searchParams.has('SearchTerm') ? movies.filter(movie=> (url.searchParams.get('IncludeItemTypes')||'').includes('Movie') && movie.Name.toLowerCase().includes(url.searchParams.get('SearchTerm').toLowerCase())) : aioVisualCorrections && url.searchParams.get('IncludeItemTypes')==='Playlist' ? [] : url.searchParams.has('Ids') ? [...movies,...(kaiAioCohesion?[importedEpisode,importedSeries]:[])].filter(movie => movie.Id === url.searchParams.get('Ids')) : movies;
        // A distinct artwork tag keeps the PNG wash fixture independent of
        // earlier cached SVG layout art.
        json = nodes(washFixture ? items.map(movie => ({ ...movie, ImageTags:{Primary:'wash-poster'}, BackdropImageTags:['wash-backdrop'] })) : items);
      }
      else if (path === '/Search/Hints' && aioSearchSpotlight) json = { SearchHints: [] };
      else if (kaiVersionSelector && /^\/Items\/original-movie-\d+\/PlaybackInfo$/.test(path)) {
        versionRequests++;
        if(holdVersions) {await holdVersions;if(cancelledVersionFixture)return route.abort().catch(()=>{});}
        if(failVersion) return route.fulfill({status:503,json:{error:'Fixture version provider unavailable'}});
        json={MediaSources:singleVersion?versionFixtures.slice(0,1):versionFixtures};
      }
      else if (kaiVersionSelector && /^\/Items\/original-movie-\d+$/.test(path)) json=movies.find(movie=>movie.Id===path.split('/').pop());
      else if (kaiAioCohesion && path === '/Items/kai-next-304/PlaybackInfo') json={MediaSources:[]};
      else if (kaiAioCohesion && path === '/Shows/kai-series-300/Seasons') json=nodes([{Id:'kai-season-303',Type:'Season',Name:'Season 3',IndexNumber:3,SeriesId:'kai-series-300'}]);
      else if (kaiAioCohesion && path === '/Shows/kai-series-300/Episodes') json=nodes([importedEpisode]);
      else if (kaiAioCohesion && path === '/Shows/NextUp') { nextUpModes.push(url.searchParams.get('EnableResumable'));json=nodes([importedEpisode]); }
      else if (kaiAioCohesion && path === '/Items/kai-series-300') json=importedSeries;
      else if (kaiAioCohesion && path === '/Items/kai-next-304') json=importedEpisode;
      else if (['/Shows/NextUp', '/Shows/Upcoming', '/Genres'].includes(path) || path.endsWith('/Similar')) json = nodes([]);
      else if (path === '/Sessions') json = [];
      else if (path.startsWith('/DisplayPreferences/')) json = { CustomPrefs: preloadVersionFixture ? {saved:'1',preloadVersions:'1'} : washFixture ? {saved:'1',artBackground:'1',heroSeconds:'30'} : kaiHeroBackdrop ? {saved:'1',heroSeconds:'30',...(kaiArtPreference?{artBackground:kaiArtPreference}:{}),...(kaiHeroMode?{heroMode:kaiHeroMode}:{})} : {} };
      else if (path === '/Sessions/Capabilities/Full' || path === '/Sessions/Logout' || path === '/Users/Configuration') return route.fulfill({ status: 204 });
      else {
        unexpected.add(`${route.request().method()} ${path}`);
        return route.fulfill({ status: 404, json: { error: 'Unimplemented original fixture route' } });
      }
      return route.fulfill({ json, headers: { 'cache-control': 'no-store' } });
    });

    await page.route('https://api.tenrai.org/v1/**',route=>route.fulfill({json:{data:[]},headers:{'access-control-allow-origin':'*'}}));
    await page.goto(`${origin}/#/`);
    await home().locator('[data-slide="0"][data-details] [data-ui="hero-title"]').filter({ hasText: movies[0].Name }).waitFor();
    await home().locator('[data-row="view:original-movies"]').getByText(movies[2].Name, { exact: true }).waitFor();
    assert.ok(requests.has('/Users/Me') && requests.has('/Items'), 'Home uses the real signed-in session and catalog query');
    const nativeSetup=await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='watch-setup-status'));
    if(kaiAioCohesion||kaiVersionSelector)assert.equal(nativeSetup,false,'Kai must not reopen the legacy Watch setup gate on an existing AIO account');
    else assert.ok(nativeSetup,'existing server startup still verifies mandatory native setup');
    const sharedRail=sidebar().locator('[data-ui="tsugi-desktop-rail"][data-area="video"]');
    await sharedRail.waitFor({state:'visible'});
    assert.equal(await sharedRail.count(),1,'connected Movies uses the same desktop rail as other worlds');
    if (kaiHeroBackdrop) {
      // An existing profile with no explicit artBackground override gets the stock
      // AIO wash on Home, without pretending a screenshot of the hero proves it.
      for (const [width,height] of [[2048,1124],[440,900]]) {
        await page.setViewportSize({width,height});
        await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash')&&[...document.querySelectorAll('[data-ui="art-wash"] canvas')].some(node=>getComputedStyle(node).visibility==='visible'));
        const dots=home().locator('[data-kai-hero-dots]');
        await dots.waitFor();
        const geometry=await dots.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          return {right:innerWidth-rect.right,left:rect.left,top:rect.top,gap:parseFloat(getComputedStyle(node).gap),
            buttons:[...node.children].map(child=>({width:child.getBoundingClientRect().width,height:child.getBoundingClientRect().height,marker:parseFloat(getComputedStyle(child,'::after').width)}))};
        });
        assert.ok(geometry.right>=16&&geometry.left>=0&&geometry.gap>=4&&geometry.buttons.length>=2,JSON.stringify(geometry));
        assert.ok(geometry.buttons.every(button=>button.width>=24&&button.height>=32)&&geometry.buttons.some(button=>button.marker===22),JSON.stringify(geometry));
        if(width<1024) {
          const actions=await home().locator('[data-slide="0"] [data-ui="hero-actions"]').boundingBox();
          const clearance=geometry.top-actions.y-actions.height;
          assert.ok(clearance>=12,`compact carousel must leave action hit targets clear: ${clearance}px`);
          console.log('Kai compact carousel/action clearance',clearance);
        }
        await dots.locator('button').nth(1).click();
        await dots.locator('button').nth(1).evaluate(node=>node.focus());
        assert.equal(await dots.locator('button').nth(1).getAttribute('data-current'),'true');
        await page.mouse.move(width-2,2);
        if(kaiHeroVisuals)await page.waitForFunction(()=>[...document.querySelectorAll('[data-page="home"]:not([inert]) [data-slide="0"] [data-ui="hero-backdrop"]')].some(image=>image.complete&&image.naturalWidth>300&&getComputedStyle(image).opacity==='1'));
        await page.evaluate(()=>document.fonts.ready);
        if(kaiHeroVisuals) {
          const topShot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-aio-home-dots-'+width+'.png'):undefined,animations:'disabled'});
          if(width>=1024)await assertKaiBackgroundSeam(page,topShot,(await sharedRail.boundingBox()).width,'AIO Home hero');
        }
        if(width>=1024&&kaiHeroVisuals){
          await assertKaiRailMaterial(page,sharedRail,'AIO Home');await assertKaiRailLabel(page,sharedRail);
          const search=sharedRail.locator('[data-rail-primary="search"]');
          await page.emulateMedia({reducedMotion:'no-preference'});
          await search.hover();await page.mouse.down();
          try {await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-kai-rail] [data-rail-primary="search"] > svg')).scale==='0.94');}
          finally {await page.mouse.move(width-2,2);await page.mouse.up();await page.emulateMedia({reducedMotion:'reduce'});}
        }
        if(kaiHeroVisuals) {
          const quick=home().locator('[data-ui="hero-quick-search"]');
          const trigger=quick.getByRole('button',{name:'Search titles',exact:true});
          await trigger.waitFor();
          const hero=home().locator('[data-ui="hero"]').first();
          const before=await hero.boundingBox();
          const closed=await quick.boundingBox();
          const native=await page.locator('[data-ui="window-controls"]').boundingBox();
          assert.ok(closed.width>=44&&closed.width<=45&&closed.height>=44&&closed.y>=native.y+native.height+12);
          assert.equal(await trigger.getAttribute('aria-haspopup'),'dialog');
          assert.equal(await quick.locator('input').count(),0,'Kai never expands a separate hero input');
          const buttonMaterial=await trigger.evaluate(node=>{const style=getComputedStyle(node);return {fill:style.backgroundColor,blur:style.backdropFilter};});
          assert.deepEqual(buttonMaterial,{fill:'rgba(0, 0, 0, 0)',blur:'none'});
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-hero-quick-closed-'+width+'.png'),animations:'disabled'});
          const spotlight=page.locator('dialog[data-aio-search][open]');
          const field=spotlight.locator('[data-ui="search-input"]');
          const geometry=()=>spotlight.evaluate(node=>{
            const frame=node.getBoundingClientRect(),bar=node.querySelector('.aio-spotlight-bar').getBoundingClientRect(),close=node.querySelector('.tsugi-spotlight-close').getBoundingClientRect();
            const style=getComputedStyle(node.querySelector('.tsugi-spotlight-field'));
            return {x:frame.x,y:frame.y,w:frame.width,barX:bar.x,barY:bar.y,barW:bar.width,closeX:close.x,closeW:close.width,fill:style.backgroundColor,blur:style.backdropFilter};
          });
          await trigger.click();
          await field.waitFor();
          await page.waitForFunction(()=>document.activeElement?.matches('dialog[data-aio-search][open] [data-ui="search-input"]'));
          assert.equal(await field.inputValue(),'');
          assert.equal(await spotlight.count(),1);
          const right=await geometry();
          assert.ok(Math.abs((right.x+right.w/2)-width/2)<=1&&right.closeW>=44,JSON.stringify(right));
          await noHorizontalOverflow('right hero Spotlight');
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-hero-quick-spotlight-'+width+'.png'),animations:'disabled'});
          await page.keyboard.press('Escape');
          await spotlight.waitFor({state:'hidden'});
          await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="hero-quick-search"] button'));
          assert.deepEqual(await hero.boundingBox(),before,'Spotlight must not shift the underlying hero');
          const leftOpener=width<600?page.getByRole('button',{name:'Search',exact:true}):sharedRail.getByRole('button',{name:'Search',exact:true});
          await leftOpener.click();
          await field.waitFor();
          await page.waitForFunction(()=>document.activeElement?.matches('dialog[data-aio-search][open] [data-ui="search-input"]'));
          assert.equal(await field.inputValue(),'');
          assert.deepEqual(await geometry(),right,'both search icons open the identical centered field and close target');
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-rail-search-spotlight-'+width+'.png'),animations:'disabled'});
          await spotlight.getByRole('button',{name:'Close search',exact:true}).click();
          await spotlight.waitFor({state:'hidden'});
          await page.waitForFunction(()=>document.activeElement?.matches('[data-rail-primary="search"],[data-ui="mobile-nav-item"][data-name="search"]'));
          await trigger.focus();
          await page.keyboard.press('Enter');
          await field.waitFor();
          await field.fill(movies[1].Name);
          await field.press('Enter');
          await spotlight.locator('.aio-spotlight-best').filter({hasText:movies[1].Name}).waitFor();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-hero-quick-results-'+width+'.png'),animations:'disabled'});
          await page.keyboard.press('Escape');
          await home().waitFor();
          await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="hero-quick-search"] button'));
          assert.equal(await quick.locator('input').count(),0);
          console.log('PASS Kai identical hero and navigation Spotlight',JSON.stringify({width,closed,right,buttonMaterial,focusReturned:true}));
        }
        // Scroll content away from the cinematic artwork. Compare the actual
        // painted right-gutter pixels to the neutral canvas, not just DOM flags.
        await page.evaluate(()=>window.scrollTo(0,document.documentElement.scrollHeight));
        const wash=await page.locator('[data-ui="page-background"]').evaluate(node=>{
          const box=node.getBoundingClientRect();
          return {top:box.top,height:box.height,css:getComputedStyle(node).backgroundColor};
        });
        assert.ok(Math.abs(wash.top)<=1&&wash.height>=height,JSON.stringify(wash));
        if(kaiHeroVisuals)await page.waitForFunction(()=>[...document.querySelectorAll('[data-page="home"]:not([inert]) [data-row="view:original-movies"] img')].some(image=>image.complete&&image.naturalWidth>0));
        const screenshot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-aio-wash-'+(kaiHeroVisuals?'':'controlled-')+width+'.png'):undefined,animations:'disabled'});
        const sample=await page.evaluate(async({data,width,height,kaiHeroVisuals})=>{
          const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
          const pixels=kaiHeroVisuals?ctx.getImageData(width-6,Math.floor(height*.82),4,8).data:ctx.getImageData(width-14,Math.floor(height*.72),5,8).data;
          const avg=[0,0,0];
          for(let index=0;index<pixels.length;index+=4)for(let channel=0;channel<3;channel++)avg[channel]+=pixels[index+channel];
          return avg.map(channel=>Math.round(channel/(pixels.length/4)));
        },{data:screenshot.toString('base64'),width,height,kaiHeroVisuals});
        console.log('Kai Home wash, dots and screenshot sampled RGB',JSON.stringify({width,geometry,wash,sample}));
        if(kaiHeroVisuals)assert.ok(sample.reduce((sum,c,index)=>sum+Math.abs(c-[12,13,16][index]),0)>25,'actual painted page retains artwork coloration below hero');
        else assert.ok(sample[2]-sample[0]>20,'controlled blue wash retains its hue below hero');
        await page.evaluate(()=>window.scrollTo(0,0));
        await page.goto(origin+'/#/item/'+movies[0].Id);
        const item=page.locator('[data-kai-item-hero]:visible');
        await item.locator('[data-ui="item-backdrop-image"]').waitFor();
        if(kaiHeroVisuals)await page.waitForFunction(()=>[...document.querySelectorAll('[data-kai-item-hero] [data-ui="item-backdrop-image"]')].some(image=>image.complete&&image.naturalWidth>300&&getComputedStyle(image).opacity==='1'));
        // Wait for the existing page entrance to settle before measuring the final hero geometry.
        await page.waitForFunction(()=>Math.abs(document.querySelector('[data-page="item"]:not([inert]) [data-ui="item-backdrop"]')?.getBoundingClientRect().top??100)<=1);
        const detail=await item.evaluate(node=>{
          const frame=node.querySelector('[data-ui="item-backdrop"]').getBoundingClientRect();
          const rail=document.querySelector('[data-ui="sidebar"]');
          return {x:frame.x,right:frame.right,top:frame.top,rail:rail?.getBoundingClientRect().right||0,titleShade:getComputedStyle(document.querySelector('.tsugi-workspace-titlebar'),'::before').backgroundImage};
        });
        assert.ok(Math.abs(detail.right-width)<=2&&Math.abs(detail.top)<=2&&detail.titleShade.includes('linear-gradient'),JSON.stringify(detail));
        assert.ok(Math.abs(detail.x)<=2,JSON.stringify(detail));
        const itemShot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-aio-detail-hero-'+(kaiHeroVisuals?'':'controlled-')+width+'.png'):undefined,animations:'disabled'});
        if(width>=1024) {
          await assertKaiBackgroundSeam(page,itemShot,detail.rail,'AIO item hero');
          if(kaiHeroVisuals) {
            // Windows can request reduced transparency. The rail itself is not
            // glass: it must still share the opaque artwork underneath it.
            const cdp=await page.context().newCDPSession(page);
            try {
              await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
              assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches));
              const reduced=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-aio-detail-reduced-transparency-'+width+'.png'):undefined,animations:'disabled'});
              await assertKaiBackgroundSeam(page,reduced,detail.rail,'AIO item with reduced transparency');
              await assertKaiRailMaterial(page,sharedRail,'AIO item with reduced transparency');
            } finally {
              await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
              await cdp.detach();
              await page.emulateMedia({reducedMotion:'reduce'});
            }
          }
        }
        console.log('Kai item hero edges',JSON.stringify({width,detail}));
        await page.goto(origin+'/#/settings?tab=browsing');
        const settingPage=page.locator('[data-page="settings"]:not([inert])');
        await settingPage.locator(width>=1024?'[data-ui="page-title"]':'[data-ui="settings-header"]').first().waitFor();
        await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash'));
        const chrome=await page.evaluate(()=>{
          const node=document.querySelector('.tsugi-video-shell .tsugi-workspace-titlebar[data-kai-chrome]');
          const rect=node?.getBoundingClientRect(),native=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
          const header=document.querySelector('[data-page="settings"]:not([inert]) :is([data-ui="page-title"],[data-ui="settings-header"])').getBoundingClientRect();
          const visible=!!rect?.height&&getComputedStyle(node).visibility!=='hidden';
          return {visible,top:visible?rect.top:null,height:visible?rect.height:null,nativeTop:native.top,headerTop:header.top,shade:visible?getComputedStyle(node,'::before').backgroundImage:null};
        });
        assert.ok(chrome.nativeTop===0&&chrome.headerTop>=36,JSON.stringify(chrome));
        if(width>=1024)assert.ok(chrome.visible,'desktop workspace shortcuts stay visible');
        if(chrome.visible)assert.ok(chrome.top===0&&chrome.shade.includes('linear-gradient'),JSON.stringify(chrome));
        const settingsShot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-aio-settings-chrome-'+(kaiHeroVisuals?'':'controlled-')+width+'.png'):undefined,animations:'disabled'});
        if(width>=1024)await assertKaiBackgroundSeam(page,settingsShot,(await sharedRail.boundingBox()).width,'AIO Settings');
        const seam=await page.evaluate(async({data,width,height})=>{
          const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=width;canvas.height=height;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
          const x=width-180;
          const rgb=y=>Array.from(ctx.getImageData(x,y,1,1).data.slice(0,3));
          return {above:rgb(32),below:rgb(40)};
        },{data:settingsShot.toString('base64'),width,height});
        assert.ok(seam.above.reduce((sum,c,index)=>sum+Math.abs(c-seam.below[index]),0)<=18,JSON.stringify(seam));
        assert.ok(seam.above.reduce((sum,c,index)=>sum+Math.abs(c-[12,13,16][index]),0)>15,'the artwork color reaches the native strip');
        console.log('Kai settings chrome continuity',JSON.stringify({width,chrome,seam}));
        await page.goto(origin+'/#/');
        await home().locator('[data-ui="hero-title"]:visible').first().waitFor();
      }
      kaiArtPreference='item';
      await page.evaluate(id=>localStorage.setItem('aiostreams-web-prefs:'+id,JSON.stringify({artBackground:'item',heroSeconds:'30'})),userId);
      await page.reload();
      await home().locator('[data-ui="hero-title"]:visible').first().waitFor();
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ui="art-wash"]')).display==='none');
      assert.equal(await page.locator('html').getAttribute('data-art-wash'),null,'explicit item-only preference survives the Kai default change');
      if(kaiHeroVisuals) {
        kaiArtPreference='1';
        for(const mode of ['follow','corner']) {
          kaiHeroMode=mode;
          await page.setViewportSize({width:2048,height:1124});
          await page.evaluate(({id,mode})=>localStorage.setItem('aiostreams-web-prefs:'+id,JSON.stringify({artBackground:'1',heroSeconds:'30',heroMode:mode})),{id:userId,mode});
          await page.reload();
          const hero=home().locator('[data-ui="hero"][data-follow]');
          await hero.waitFor();
          const quick=hero.locator('[data-ui="hero-quick-search"]');
          const trigger=quick.getByRole('button',{name:'Search titles',exact:true});
          await trigger.waitFor();
          const prior=await hero.boundingBox();
          const collapsed=await quick.boundingBox();
          await trigger.click();
          const spot=page.locator('dialog[data-aio-search][open]');
          const field=spot.locator('[data-ui="search-input"]');
          await field.waitFor();
          await page.waitForFunction(()=>document.activeElement?.matches('dialog[data-aio-search][open] [data-ui="search-input"]'));
          const opened=await spot.boundingBox();
          assert.ok(Math.abs(opened.x+opened.width/2-1024)<=1);
          await field.fill(movies[1].Name);
          await field.press('Enter');
          await spot.locator('.aio-spotlight-best').filter({hasText:movies[1].Name}).waitFor();
          await page.keyboard.press('Escape');
          await hero.waitFor();
          await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="hero-quick-search"] button'));
          assert.deepEqual(await hero.boundingBox(),prior);
          assert.deepEqual(await quick.boundingBox(),collapsed);
          console.log('PASS Kai hero Spotlight alternate mode',JSON.stringify({mode,collapsed,opened}));
        }
        kaiHeroMode='rotate';
        const cdp=await page.context().newCDPSession(page);
        try {
          await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
          for(const [width,height] of [[2560,1440],[440,900]]) {
            await page.setViewportSize({width,height});
            for(const glass of [false,true]) {
              await page.evaluate(({glass,userId})=>{
                localStorage.setItem('aiostreams-web-theme-art-glass',JSON.stringify(glass));
                localStorage.setItem('aiostreams-web-prefs:'+userId,JSON.stringify({artBackground:'1',heroSeconds:'30'}));
              },{glass,userId});
              await page.reload();
              await home().locator('[data-ui="hero-title"]:visible').first().waitFor();
              await page.waitForFunction(glass=>document.documentElement.hasAttribute('data-art-glass')===glass,glass);
              await page.waitForFunction(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches);
              const quick=home().locator('[data-ui="hero-quick-search"]');
              const qtrigger=quick.getByRole('button',{name:'Search titles',exact:true});
              await qtrigger.click();
              const dialog=page.locator('dialog[data-aio-search][open]');
              const field=dialog.locator('[data-ui="search-input"]');
              await field.waitFor();
              const material=()=>dialog.evaluate(node=>{
                const panel=getComputedStyle(node),field=node.querySelector('.tsugi-spotlight-field'),style=getComputedStyle(field),close=node.querySelector('.tsugi-spotlight-close');
                const f=field.getBoundingClientRect(),c=close.getBoundingClientRect(),native=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
                return {clearance:c.top-native.bottom,panel:panel.backgroundColor,panelBlur:panel.backdropFilter,field:style.backgroundColor,fieldBlur:style.backdropFilter,gap:c.left-f.right,closeWidth:c.width,overflow:node.scrollWidth-node.clientWidth};
              });
              const rightIdle=await material();
              if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-hero-quick-reduced-${glass?'glass':'solid'}-${width}.png`),animations:'disabled'});
              await page.keyboard.press('Escape');
              await dialog.waitFor({state:'hidden'});
              await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="hero-quick-search"] button'));
              const opener=width<600?page.getByRole('button',{name:'Search',exact:true}):sharedRail.getByRole('button',{name:'Search',exact:true});
              await opener.click();
              await field.waitFor();
              const idle=await material();
              assert.deepEqual(idle,rightIdle,'both trigger paths share the same assistive-preference material and geometry');
              assert.equal(idle.panel,'rgba(0, 0, 0, 0)','the idle wrapper never paints a black capsule');
              assert.equal(idle.panelBlur,'none');
              assert.ok(idle.gap>=6&&idle.closeWidth>=44&&idle.overflow<=1&&idle.clearance>=8,JSON.stringify(idle));
              if(glass)assert.equal(idle.fieldBlur,'blur(24px) saturate(1.8)');else assert.equal(idle.fieldBlur,'none');
              if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-search-reduced-${glass?'glass':'solid'}-${width}.png`),animations:'disabled'});
              await field.fill(movies[1].Name);
              await dialog.locator('.aio-spotlight-best').filter({hasText:movies[1].Name}).waitFor();
              const active=await material();
              assert.equal(active.panelBlur,glass?'blur(24px) saturate(1.8)':'none');
              assert.ok(active.gap>=6&&active.closeWidth>=44&&active.overflow<=1&&active.clearance>=8,JSON.stringify(active));
              if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-search-results-reduced-${glass?'glass':'solid'}-${width}.png`),animations:'disabled'});
              console.log('PASS Kai reduced transparency search',JSON.stringify({width,glass,idle,active}));
              if(glass) {
                await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'},{name:'forced-colors',value:'active'}]});
                assert.ok(await page.evaluate(()=>matchMedia('(forced-colors:active)').matches));
                assert.equal((await material()).panelBlur,'none','forced colors overrides the app glass selection');
                await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
              }
              await page.keyboard.press('Escape');
              await dialog.waitFor({state:'hidden'});
              if(glass){
                await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'},{name:'forced-colors',value:'active'}]});
                await qtrigger.click();
                await field.waitFor();
                assert.equal((await material()).panelBlur,'none','forced colours override hero-opened Spotlight glass');
                await page.keyboard.press('Escape');
                await dialog.waitFor({state:'hidden'});
                await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="hero-quick-search"] button'));
                await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
              }
            }
          }
        } finally {
          await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
          await cdp.detach();
        }
      }
      if(!kaiHeroVisuals) {
        kaiArtPreference='1';
        await page.evaluate(id=>{
          localStorage.setItem('aiostreams-web-prefs:'+id,JSON.stringify({artBackground:'1',heroSeconds:'30'}));
          localStorage.setItem('aiostreams-web-interface-trailers-item','true');
          localStorage.setItem('aiostreams-web-interface-trailers-hero','false');
        },userId);
        await page.setViewportSize({width:2048,height:1124});
        await page.emulateMedia({reducedMotion:'no-preference'});
        await page.reload();
        await home().locator('[data-ui="hero-title"]:visible').first().waitFor();
        await page.goto(origin+'/#/item/'+movies[0].Id);
        await page.waitForFunction(()=>document.documentElement.hasAttribute('data-video-hole')
          && [...window.__stremioFixture.mediaCalls].some(call=>call.type==='player-load'&&call.url==='https://fixture.googlevideo.com/trailer.mp4')
          && [...window.__stremioFixture.mediaCalls].some(call=>call.type==='player-frame'&&call.frame!==null));
        const trailer=await page.evaluate(()=>{
          const portal=document.querySelector('[data-ui="item-trailer"]').getBoundingClientRect();
          const frame=window.__stremioFixture.mediaCalls.filter(call=>call.type==='player-frame'&&call.frame).at(-1).frame;
          const control=document.querySelector('[data-ui="item-trailer-hint"] [data-name="controls"]').getBoundingClientRect();
          const chrome=getComputedStyle(document.querySelector('[data-kai-chrome]'),'::before').backgroundImage;
          return {portal:{x:portal.x,y:portal.y,w:portal.width,h:portal.height},frame,controlTop:control.top,chrome};
        });
        assert.ok(trailer.portal.x===0&&trailer.portal.y===0&&trailer.portal.w===2048&&trailer.portal.h===1124,JSON.stringify(trailer));
        assert.ok(trailer.frame.x<=0&&trailer.frame.y<=0&&trailer.frame.x+trailer.frame.width>=2048&&trailer.frame.y+trailer.frame.height>=1124&&trailer.controlTop>=36&&trailer.chrome.includes('linear-gradient'),JSON.stringify(trailer));
        console.log('Kai synthetic native trailer viewport',JSON.stringify(trailer));
      }

      return;
    }
    if (kaiVersionSelector) {
      // The exact connected-server version picker is reached via the real
      // detail Play button, not by opening a test-only overlay.
      const fixtures = kaiVersionSelector==='stock'
        ? [[2048,1124]] : [[2048,1124],[440,850],[1440,460]];
      for (const [width,height] of fixtures) {
        await page.setViewportSize({width,height});
        const isCompact = width < 600;
        if(isCompact){
          const dots=home().locator('[data-kai-hero-dots] [data-ui="hero-dot"]');
          if(await dots.count()>1){await dots.nth(1).click();await page.waitForTimeout(300);}
        }
        const opener = isCompact ? page.getByRole('button',{name:'Search',exact:true}) : sharedRail.locator('[data-rail-primary="search"]');
        await opener.click();
        const spot = page.locator('dialog[data-aio-search][open] [data-ui="search-input"]');
        await spot.waitFor();
        const fieldGeometry = node=>{
          const frame=node.parentElement, input=node.getBoundingClientRect(), box=frame.getBoundingClientRect();
          const style=getComputedStyle(frame), typing=getComputedStyle(node), icon=frame.querySelector('svg').getBoundingClientRect();
          const prompt=frame.querySelector('.tsugi-spotlight-placeholder');
          return {height:box.height,fill:style.backgroundColor,blur:style.backdropFilter,rim:style.borderTopColor,radius:style.borderRadius,iconWidth:icon.width,
            font:typing.fontFamily,fontSize:typing.fontSize,weight:typing.fontWeight,promptDelta:prompt?Math.abs(prompt.getBoundingClientRect().left-input.left):0,
            scrollWidth:frame.scrollWidth,clientWidth:frame.clientWidth};
        };
        const material=node=>{const style=getComputedStyle(node);return {fill:style.backgroundColor,rim:style.borderTopColor,blur:style.backdropFilter,image:style.backgroundImage.replace(/, none$/,'')};};
        const idleGeometry=await spot.evaluate(fieldGeometry);
        const idleMaterial=await spot.evaluate(node=>{const style=getComputedStyle(node.parentElement);return {fill:style.backgroundColor,rim:style.borderTopColor,blur:style.backdropFilter,image:style.backgroundImage.replace(/, none$/,'')};});
        assert.ok(idleGeometry.promptDelta<=1,'Spotlight ghost prompt aligns with typed text');
        assert.equal(await spot.evaluate(node=>getComputedStyle(node.parentElement.querySelector('.tsugi-spotlight-placeholder')).color),'rgb(217, 221, 229)','bright-backdrop prompt ink stays readable');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-version-glass-spotlight-idle-${kaiVersionSelector}-${width}.png`),animations:'disabled'});
        await spot.fill('The');
        await page.locator('dialog[data-aio-search][open]:not([data-spotlight-idle])').waitFor();
        const searchGeometry=await spot.evaluate(fieldGeometry);
        const activeMaterial=await page.locator('dialog[data-aio-search][open]').evaluate(material);
        assert.equal(searchGeometry.blur,'none','no second field blur inside active glass');
        assert.equal(idleMaterial.blur,activeMaterial.blur,'same single blur in each Spotlight state');
        assert.equal(idleMaterial.fill,activeMaterial.fill,'same glass tint between detached idle field and typed shell');
        assert.equal(idleMaterial.image,activeMaterial.image,'exact same grain and sheen');
        await page.locator('dialog[data-aio-search][open] .aio-spotlight-best').waitFor();
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-version-glass-spotlight-active-${kaiVersionSelector}-${width}.png`),animations:'disabled'});
        await page.keyboard.press('Escape');
        await home().waitFor();
        const item=movies[fixtures.findIndex(row=>row[0]===width)];
        // Navigate with the actual card in the catalogue, then invoke Play.
        await home().locator('[data-row="view:original-movies"]').getByText(item.Name,{exact:true}).first().click();
        const detail=page.locator('[data-page="item"]:not([inert]) [data-ui="item-page"]');
        await detail.locator('[data-ui="item-title"]').filter({hasText:item.Name}).waitFor();
        const play=detail.locator('[data-ui="item-action"][data-name="play"]');
        const prior=versionRequests;
        let release;
        holdVersions=new Promise(resolve=>{release=resolve});
        try {
          // A stock server used to spend 350ms waiting for quick results. The
          // dialog is now available while the provider promise is unresolved.
          await play.evaluate(node=>{
            node.addEventListener('click',()=>{
              window.__kaiSelectorDelay=undefined;
              window.__kaiSelectorDispatchAt=undefined;
              if(!window.__kaiSelectorFetchWrapped){
                const original=window.fetch;
                window.fetch=function(input,init){const url=typeof input==='string'?input:input instanceof URL?input.href:input.url;if(url.includes('/PlaybackInfo'))window.__kaiSelectorDispatchAt=performance.now();return original.call(this,input,init);};
                window.__kaiSelectorFetchWrapped=true;
              }
              window.__kaiSelectorOpenedAt=performance.now();
              const observer=new MutationObserver(()=>{
                if(document.querySelector('[data-ui="dialog"][data-name="versions"][data-state="open"]')){
                  window.__kaiSelectorDelay=performance.now()-window.__kaiSelectorOpenedAt;
                  observer.disconnect();
                }
              });
              observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['data-state']});
            },{once:true,capture:true});
          });
          await play.click();
          const picker=page.locator('[data-ui="dialog"][data-name="versions"]:visible');
          await picker.waitFor();
          await page.waitForFunction(()=>Number.isFinite(window.__kaiSelectorDelay));
          const delay=await page.evaluate(()=>window.__kaiSelectorDelay);
          assert.ok(Number.isFinite(delay) && delay < 300,`picker DOM opens without legacy 350ms wait: ${delay}ms`);
          await picker.getByText('Finding versions',{exact:true}).waitFor();
          for(let attempt=0;attempt<100&&versionRequests===prior;attempt++)await page.waitForTimeout(20);
          if(screenshotDir) await page.screenshot({path:join(screenshotDir,`kai-version-loading-${kaiVersionSelector}-${width}.png`),animations:'disabled'});
          const requested=versionRequests-prior;
          assert.equal(requested,1,'one unresolved provider request while loading');
          const dispatch=await page.evaluate(()=>window.__kaiSelectorDispatchAt-window.__kaiSelectorOpenedAt);
          assert.ok(dispatch>=0&&dispatch<=delay+16,`exact request starts by first dialog commit: ${dispatch}ms/${delay}ms`);
          await picker.evaluate(node=>{
            window.__kaiVersionPaint={start:performance.now()};
            const observer=new MutationObserver(()=>{
              const rows=node.querySelectorAll('[data-ui="version-play"]');
              if(rows.length&&!window.__kaiVersionPaint.first){requestAnimationFrame(()=>{window.__kaiVersionPaint.first=performance.now()-window.__kaiVersionPaint.start;});}
              if(rows.length===29){requestAnimationFrame(()=>{window.__kaiVersionPaint.full=performance.now()-window.__kaiVersionPaint.start;});observer.disconnect();}
            });
            observer.observe(node,{childList:true,subtree:true});
          });
          release(); holdVersions=undefined;
          const filter=picker.locator('[data-ui="versions-filter"]');
          await filter.waitFor();
          await picker.locator('[data-ui="version-play"]').first().waitFor();
          const count=await picker.locator('[data-ui="version-play"]').count();
          assert.equal(count,29,'real list contains every fixture version');
          await page.waitForFunction(()=>Number.isFinite(window.__kaiVersionPaint?.full));
          const paint=await page.evaluate(()=>window.__kaiVersionPaint);
          const chips=picker.getByRole('group',{name:'Resolution'});await chips.waitFor();
          const layout=await chips.evaluate(el=>({width:el.getBoundingClientRect().width,scroll:el.scrollWidth,client:el.clientWidth,buttons:[...el.querySelectorAll('button')].map(button=>({w:button.offsetWidth,h:button.offsetHeight})),rect:el.getBoundingClientRect().toJSON()}));
          assert.ok(layout.scroll<=layout.client+1&&layout.buttons.every(b=>b.w>=32&&b.h>=(width<640?44:32)),'discreet accessible filter targets without overflow: '+JSON.stringify(layout));
          assert.equal(await chips.getByRole('button',{name:'All',exact:true}).getAttribute('aria-pressed'),'true');
          const visibleRows=count=>page.waitForFunction(n=>document.querySelectorAll('[data-ui="versions-list"] [data-ui="version-play"]').length===n,count);
          await chips.getByRole('button',{name:'4K',exact:true}).click();await visibleRows(11);
          await filter.fill('1080p');await picker.getByText('No versions match.').waitFor();
          await filter.fill('Remux');await visibleRows(11);
          await picker.getByRole('button',{name:'Clear search',exact:true}).click();
          await chips.getByRole('button',{name:'Unknown',exact:true}).click();await visibleRows(1);
          assert.equal(await picker.locator('[data-ui="version-name"]').textContent(),'Unspecified fixture');
          await chips.getByRole('button',{name:'All',exact:true}).click();await visibleRows(29);
          assert.equal(versionRequests-prior,1,'resolution and text filters make no provider request');
          const dimensions=await filter.evaluate(fieldGeometry);
          const modalClose=await picker.locator(':is(.UI-Modal__close,.UI-Drawer__close)').boundingBox();
          const nativeChrome=await page.locator('[data-ui="window-controls"]').boundingBox();
          assert.ok(modalClose.y>=nativeChrome.y+nativeChrome.height+8,`version close must clear native chrome: ${JSON.stringify({modalClose,nativeChrome})}`);
          const pickerRect=await picker.boundingBox();
          assert.ok(pickerRect.y+pickerRect.height<=height+1,'selector fits the viewport vertically');
          const isSheet=height<500;
          const selectorMaterial=await picker.evaluate(material);
          assert.deepEqual(selectorMaterial,activeMaterial,'same actual AIO panel grain, tint, rim and single backdrop blur');
          assert.equal(dimensions.fill,searchGeometry.fill,'exact same translucent Spotlight field');
          assert.equal(dimensions.rim,searchGeometry.rim);
          assert.equal(dimensions.blur,'none','selector field adds no nested blur');
          assert.equal(dimensions.fill,'rgba(255, 255, 255, 0.03)','same translucent version-row tint');
          assert.equal(dimensions.rim,'rgba(255, 255, 255, 0.05)','same subtle version-row rim');
          assert.equal(dimensions.radius,searchGeometry.radius);
          assert.equal(dimensions.font,searchGeometry.font);
          assert.equal(dimensions.fontSize,searchGeometry.fontSize);
          assert.equal(dimensions.weight,searchGeometry.weight);
          assert.equal(dimensions.height,isSheet?56:searchGeometry.height);
          assert.equal(dimensions.iconWidth,isSheet?20:searchGeometry.iconWidth);
          assert.ok(dimensions.promptDelta<=1 && dimensions.scrollWidth<=dimensions.clientWidth+1,JSON.stringify(dimensions));
          if(screenshotDir) await page.screenshot({path:join(screenshotDir,`kai-version-filter-${kaiVersionSelector}-${width}.png`),animations:'disabled'});
          // Existing right utility actions are icon-only; their 32px hitbox,
          // focus semantics and operations remain independent of Play.
          const utilityStyle=async button=>button.evaluate(node=>{
            const css=getComputedStyle(node),glyph=getComputedStyle(node.querySelector('svg')),rect=node.getBoundingClientRect();
            return {fill:css.backgroundColor,image:css.backgroundImage,rim:css.borderTopColor,shadow:css.boxShadow,blur:css.backdropFilter,
              width:node.offsetWidth,height:node.offsetHeight,transform:glyph.transform,focus:node.matches(':focus-visible'),outline:css.outlineStyle};
          });
          const waitGlyphScale=async(button,scale)=>{
            let style;
            for(let attempt=0;attempt<30;attempt++){
              style=await utilityStyle(button);
              if(Math.abs(parseFloat(style.transform.slice(7))-scale)<.01)return style;
              await page.waitForTimeout(50);
            }
            assert.fail(`expected glyph scale ${scale}: ${JSON.stringify(style)}`);
          };
          const assertFlat=style=>{
            assert.equal(style.fill,'rgba(0, 0, 0, 0)');assert.equal(style.image,'none');assert.equal(style.rim,'rgba(0, 0, 0, 0)');assert.equal(style.shadow,'none');assert.equal(style.blur,'none');
            assert.ok(style.width>=32&&style.height>=32,'existing utility hitbox is retained: '+JSON.stringify(style));
          };
          await page.evaluate(()=>{window.__fixtureCopiedVersion=null;Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async text=>{window.__fixtureCopiedVersion=text;}}});});
          const firstRow=picker.locator('[data-ui="version"]').first();
          if(width<600||height<500){
            const more=firstRow.locator('[data-ui="version-action"][data-name="more"]:visible');
            await more.waitFor();assertFlat(await utilityStyle(more));await more.hover();assertFlat(await utilityStyle(more));
            await more.click();const menu=page.getByRole('menu');await menu.waitFor();
            await menu.getByRole('menuitem',{name:'Copy stream link',exact:true}).click();
            await page.waitForFunction(()=>typeof window.__fixtureCopiedVersion==='string'&&window.__fixtureCopiedVersion.length>0);
            assert.ok(await picker.isVisible(),'compact Copy does not start playback or dismiss selector');
          }
          if(height>=500){
            // Exercise the same icon pair on dark desktop art and bright
            // compact artwork at wide layout without changing the selected title.
            if(width<600)await page.setViewportSize({width:2048,height:850});
            await page.emulateMedia({reducedMotion:'no-preference'});
            const copy=firstRow.locator('[data-ui="version-action"][data-name="copy-link"]:visible');
            const downloadBtn=firstRow.locator('[data-ui="version-action"][data-name="download"]:visible');
            await copy.waitFor();await downloadBtn.waitFor();
            await page.mouse.move(20,40);
            for(const button of [copy,downloadBtn])assertFlat(await utilityStyle(button));
            await downloadBtn.focus();await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
            const focused=await utilityStyle(downloadBtn);assertFlat(focused);assert.ok(focused.focus&&focused.outline==='solid','flat Download retains visible keyboard focus');
            await downloadBtn.hover();const hover=await waitGlyphScale(downloadBtn,1.08);assertFlat(hover);
            await page.mouse.down();const pressed=await waitGlyphScale(downloadBtn,.88);assertFlat(pressed);
            console.log('Kai flat glyph motion',JSON.stringify({server:kaiVersionSelector,width,hover:hover.transform,pressed:pressed.transform,hitbox:[hover.width,hover.height]}));
            // Drag out and release so the test cannot dispatch a download.
            const filterBox=await filter.boundingBox();
            await page.mouse.move(filterBox.x+filterBox.width/2,filterBox.y+filterBox.height/2);await page.mouse.up();
            await copy.hover();await page.waitForTimeout(180);assertFlat(await utilityStyle(copy));
            await page.evaluate(()=>{window.__fixtureCopiedVersion=null;});
            await copy.click();await page.waitForFunction(()=>typeof window.__fixtureCopiedVersion==='string'&&window.__fixtureCopiedVersion.length>0);
            assert.ok(await picker.isVisible(),'Copy keeps selector open');
            if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-version-flat-actions-${kaiVersionSelector}-${width<600?'bright':width}.png`),animations:'disabled'});
            await page.emulateMedia({reducedMotion:'reduce'});
            if(width<600)await page.setViewportSize({width,height});
          }
          console.log('Kai version flat utility actions verified',JSON.stringify({server:kaiVersionSelector,width,height}));
          const fieldBefore=await filter.boundingBox();
          await filter.fill('1080p');
          await picker.locator('[data-ui="version-play"]').first().waitFor();
          await page.waitForFunction(()=>document.querySelectorAll('[data-ui="versions-list"] [data-ui="version-play"]').length===14);
          assert.ok((await picker.locator('[data-ui="version-name"]').allTextContents()).every(name=>name.includes('1080p')));
          const fieldAfter=await filter.boundingBox();
          assert.ok(Math.abs(fieldAfter.y-fieldBefore.y)<=1 && Math.abs(fieldAfter.x-fieldBefore.x)<=1,'typing cannot relocate the selector field');
          await filter.fill('/[/');
          await picker.getByText('That pattern is not a valid regular expression.').waitFor();
          await picker.getByRole('button',{name:'Clear search',exact:true}).click();
          assert.equal(await filter.inputValue(),'');
          assert.ok(await filter.evaluate(node=>document.activeElement===node),'clear restores focus');
          await page.waitForFunction(()=>document.querySelectorAll('[data-ui="versions-list"] [data-ui="version-play"]').length===29);
          await page.keyboard.press('Escape');
          await picker.waitFor({state:'hidden'});
          await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="item-action"][data-name="play"]'));
          assert.ok(await play.evaluate(node=>document.activeElement===node),'Escape closes and restores actual Play focus');
          console.log('Kai selector shared field and delayed provider',JSON.stringify({server:kaiVersionSelector,width,height,delay,dispatch,versionRequests:versionRequests-prior,closeGap:modalClose.y-(nativeChrome.y+nativeChrome.height),selectorHeight:pickerRect.height,dimensions,searchGeometry,paint,selectorMaterial:{...selectorMaterial,image:selectorMaterial.image.includes("feTurbulence")?"shared grain and sheen":selectorMaterial.image}}));
          await page.goBack();
          await home().waitFor();
        } finally {release();holdVersions=undefined;}
      }
      // A deliberate list remains a list when the provider finds one version.
      // Only the explicit auto-first preference should skip it in Kai.
      if(kaiVersionSelector==='aio'){
        await home().locator('[data-row="view:original-movies"]').getByText(movies[4].Name,{exact:true}).first().click();
        const play=page.locator('[data-page="item"]:not([inert]) [data-ui="item-action"][data-name="play"]');
        singleVersion=true;
        const singlePrior=versionRequests;await play.click();
        const picker=page.locator('[data-ui="dialog"][data-name="versions"]:visible');
        await picker.locator('[data-ui="version-play"]').first().waitFor();
        assert.equal(await picker.locator('[data-ui="version-play"]').count(),1);
        assert.equal(versionRequests-singlePrior,1,'fast one-version result is not fetched twice');
        await page.keyboard.press('Escape');
        await picker.waitFor({state:'hidden'});
        singleVersion=false;
        await page.goBack();await home().waitFor();
        await home().locator('[data-row="view:original-movies"]').getByText(movies[5].Name,{exact:true}).first().click();
        const failedPlay=page.locator('[data-page="item"]:not([inert]) [data-ui="item-action"][data-name="play"]');
        const failedRequests=versionRequests;
        failVersion=true;await failedPlay.click();
        await picker.getByText(/Could not load the versions/).waitFor();
        assert.equal(versionRequests-failedRequests,1,'failed provider makes no hidden retries');
        failVersion=false;await picker.getByRole('button',{name:'Try again',exact:true}).click();
        await picker.locator('[data-ui="version-play"]').first().waitFor();
        assert.equal(await picker.locator('[data-ui="version-play"]').count(),29);
        assert.equal(versionRequests-failedRequests,2,'explicit retry produces one more request');
        await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
        // Abort a real in-flight listing when its exact chooser is closed.
        await page.goBack();await home().waitFor();
        await home().locator('[data-row="view:original-movies"]').getByText(movies[3].Name,{exact:true}).first().click();
        const cancelledPlay=page.locator('[data-page="item"]:not([inert]) [data-ui="item-action"][data-name="play"]');
        const cancelPrior=versionRequests;let releaseCancelled;
        cancelledVersionFixture=true;holdVersions=new Promise(resolve=>{releaseCancelled=resolve;});
        try {
          const aborted=page.waitForEvent('requestfailed',{predicate:r=>r.url().includes('/Items/original-movie-4/PlaybackInfo')&&r.failure()?.errorText.includes('ABORTED'),timeout:10000});
          await cancelledPlay.click();await picker.getByText('Finding versions',{exact:true}).waitFor();
          for(let attempt=0;attempt<100&&versionRequests===cancelPrior;attempt++)await page.waitForTimeout(20);
          assert.equal(versionRequests-cancelPrior,1);
          await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});await aborted;
          console.log('PASS Kai selector aborts exact closed pending listing');
        } finally {releaseCancelled();holdVersions=undefined;await page.waitForTimeout(100);cancelledVersionFixture=false;}
        // Existing opt-in stored on the server preloads the detail query; no
        // extra request may be dispatched when the picker opens within TTL.
        preloadVersionFixture=true;
        await page.goto(`${origin}/#/`);await page.reload();await home().waitFor();
        await home().locator('[data-row="view:original-movies"]').getByText(movies[3].Name,{exact:true}).first().waitFor();
        const preloadRequests=versionRequests;
        const preloadedResponse=page.waitForResponse(response=>response.url().includes('/Items/original-movie-4/PlaybackInfo'));
        await home().locator('[data-row="view:original-movies"]').getByText(movies[3].Name,{exact:true}).first().click();
        await preloadedResponse;
        assert.equal(versionRequests-preloadRequests,1,'preload happens only when preference already enabled');
        await page.locator('[data-page="item"]:not([inert]) [data-ui="item-action"][data-name="play"]').click();
        await picker.locator('[data-ui="version-play"]').first().waitFor();
        assert.equal(await picker.locator('[data-ui="version-play"]').count(),29);
        assert.equal(versionRequests-preloadRequests,1,'opening the preloaded list does not refetch');
        console.log('Kai selector error and preload: failed fetch once, explicit retry once, opted-in preload once and opener reused it');
        await page.keyboard.press('Escape');await picker.waitFor({state:'hidden'});
      }
      assert.deepEqual(failures,[],'no application exceptions');
      return;
    }
    if (aioSearchSpotlight) {
      const railSearch = sharedRail.locator('[data-rail-primary="search"]');
      const geometry = async field => field.evaluate(node=>{
        const box=node.parentElement.getBoundingClientRect();
        const dialog=node.closest('dialog'), frame=dialog.getBoundingClientRect(), close=dialog.querySelector('.tsugi-spotlight-close').getBoundingClientRect();
        return { x:box.x,y:box.y,w:box.width,h:box.height,anchorX:frame.x,anchorY:frame.y,width:frame.width,
          material:getComputedStyle(dialog).getPropertyValue('--spotlight-material').trim(),
          closeWidth:close.width,closeHeight:close.height,closeGap:close.x-box.right,
          scrollWidth:dialog.scrollWidth,clientWidth:dialog.clientWidth };
      });
      const evidence=[];
      for (const [width,height] of [[2560,1440],kaiAioCohesion?[440,900]:[390,844]]) {
        if(kaiAioCohesion){
          // The app intentionally scales its complete root during the splash
          // handoff. Test resize on the settled application, not that launch
          // presentation (including after a settings reload between widths).
          // Retain every subsequent animation-frame edge check.
          const arrival = await page.locator('#root').evaluate(node=>({
            arriving:node.hasAttribute('data-arriving'),transform:getComputedStyle(node).transform,
          }));
          console.log('Kai Home launch presentation before resize',width,JSON.stringify(arrival));
          await page.locator('#splash').waitFor({state:'detached'});
          await page.locator('#root:not([data-arriving])').waitFor({state:'attached'});
          assert.equal(await page.locator('#root').evaluate(node=>getComputedStyle(node).transform),'none','ready app no longer has the splash transform');
        }
        await page.setViewportSize({width,height});
        const prefix=kaiAioCohesion?'kai-':'';
        if(kaiAioCohesion){
          // Record actual post-resize frames before the route's later geometry check.
          const resized=await home().evaluate(async node=>{
            const frames=[];
            for(let i=0;i<24;i++){
              await new Promise(resolve=>requestAnimationFrame(resolve));
              const art=node.querySelector('[data-slide="0"] [data-ui="backdrop-frame"]');
              if(art){
                const right=art.getBoundingClientRect().right;
                const frame={right,width:innerWidth};
                if(Math.abs(right-innerWidth)>1&&!frames.some(previous=>previous.chain)){
                  frame.chain=[];
                  for(let el=art;el;el=el.parentElement){
                    const b=el.getBoundingClientRect(),c=getComputedStyle(el);
                    frame.chain.push({ui:el.getAttribute('data-ui'),page:el.getAttribute('data-page'),
                      classes:el.className.toString().slice(0,180),left:b.left,right:b.right,width:b.width,
                      cssWidth:c.width,scale:c.scale,transform:c.transform,animation:c.animationName,transition:c.transitionProperty,
                      padding:c.paddingInlineStart,margin:c.marginInlineStart,sideBar:c.getPropertyValue('--side-bar')});
                  }
                }
                frames.push(frame);
              }
            }
            return frames;
          });
          console.log('Kai Home resize frame edges',width,JSON.stringify(resized));
          assert.ok(resized.length&&resized.every(frame=>Math.abs(frame.right-frame.width)<=1),'Kai Home hero remains flush throughout resize: '+JSON.stringify(resized));
          await page.evaluate(()=>document.fonts.ready);
          assert.equal(await page.locator('[data-page="direct-watch"]').count(),0,'Kai never mounts standalone Watch');
          assert.equal(await sharedRail.locator('[data-name="streaming-hubs"]').count(),0,'no old standalone hub chooser');
          await home().locator('[data-ui="hero-title"]:visible').first().waitFor();
          await home().locator('[data-row="resume"] [data-ui="wide-card"]').filter({hasText:movies[2].Name}).waitFor();
          const resume=home().locator('[data-row="resume"] [data-ui="wide-card"]').filter({hasText:movies[2].Name});
          assert.equal(await resume.getAttribute('data-in-progress'),'true','imported Continue Watching progress stays visible');
          const bar=await resume.locator('[data-ui="progress-bar-fill"]').evaluate(node=>node.getBoundingClientRect().width/node.parentElement.getBoundingClientRect().width);
          assert.ok(Math.abs(bar-45/54)<.02,`imported resume ratio preserved: ${bar}`);
          const nextCard=home().locator('[data-row="next-up"] [data-ui="wide-card"],[data-row="resume"] [data-ui="wide-card"]').filter({hasText:importedEpisode.SeriesName});
          await nextCard.waitFor();
          assert.match(await nextCard.innerText(),/S03 E04|S03E04|3.*4/);
          assert.match(await nextCard.innerText(),/The exact imported episode/);
          assert.ok(nextUpModes.includes('false'),'next-up fetch explicitly excludes resumable duplicate episodes');
          console.log('Kai imported progress and next-up',JSON.stringify({width,ratio:bar,nextUpModes}));
          await page.evaluate(()=>window.scrollTo(0,0));
          await noHorizontalOverflow(`Kai Home ${width}`);
          const homeGeometry=await home().evaluate(node=>{
            const hero=node.querySelector('[data-ui="hero-content"]'),rows=node.querySelector('[data-ui="home-rows"]');
            const art=node.querySelector('[data-slide="0"] [data-ui="backdrop-frame"]');
            const rail=document.querySelector('.tsugi-video-shell [data-ui="sidebar"]');
            const start=element=>element.getBoundingClientRect().left+parseFloat(getComputedStyle(element).paddingInlineStart||'0');
            const railRight=rail?.getBoundingClientRect().right||0;
            return {heroStart:start(hero),rowsStart:start(rows),artRight:art.getBoundingClientRect().right,railRight,width:innerWidth};
          });
          console.log('Kai Home geometry',JSON.stringify(homeGeometry));
          assert.ok(Math.abs(homeGeometry.artRight-width)<=1,'Kai Home artwork is flush with the right edge: '+JSON.stringify(homeGeometry));
          if(width>=1024)assert.ok(Math.abs(homeGeometry.heroStart-homeGeometry.rowsStart)<=1,'Kai AIO Home hero and shelves share leading alignment');
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-home-${width}.png`),animations:'disabled'});
          await resume.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-resume-${width}.png`),animations:'disabled'});
          await nextCard.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-imported-${width}.png`),animations:'disabled'});
          await page.evaluate(()=>window.scrollTo(0,0));
          await page.waitForTimeout(300);
          // The route must retain the exact upstream episode identity, not text search.
          if(width>=600){
            await nextCard.getByRole('button').first().click();
            await page.waitForFunction(()=>location.hash.includes('/item/kai-series-300')&&location.hash.includes('episode=kai-next-304'));
            console.log('Kai exact imported episode route',await page.evaluate(()=>location.hash));
            const picker=page.locator('[data-ui="dialog"][data-name="versions"]:visible');
            await picker.waitFor();
            assert.match(await picker.innerText(),/S03E04.*The exact imported episode/,'picker identity is the exact imported episode');
            await page.keyboard.press('Escape');
            await picker.waitFor({state:'hidden'});
            await page.goBack();
            await home().waitFor();
          }
        }
        const opener=width<600?page.getByRole('button',{name:'Search',exact:true}):railSearch;
        await opener.click();
        const dialog=page.locator('dialog[data-aio-search][open]');
        const field=dialog.locator('[data-ui="search-input"]');
        await field.waitFor();
        await page.waitForTimeout(360);
        assert.equal(await dialog.locator('[data-spotlight-shortcut]').count(),5);
        assert.ok(await field.evaluate(node=>document.activeElement===node),'search opens focused');
        assert.equal(await page.locator('[data-page="home"][inert]:visible').count(),1,'one actual previous page remains visible through backdrop; older retained entries stay hidden');
        const idle=await geometry(field);
        if(width>=600){
          await dialog.getByRole('button',{name:'Movies',exact:true}).hover();
          const prompt=dialog.locator('.tsugi-spotlight-placeholder').filter({hasText:'Movies'});
          await prompt.waitFor();
          assert.equal(await prompt.evaluate(node=>getComputedStyle(node).animationName),'tsugi-spotlight-prompt-in','actual shared hover prompt animation');
          await page.mouse.move(10,10);
        }
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${prefix}aio-search-idle-${width}.png`),animations:'disabled'});
        await field.fill('The');
        const first=dialog.locator('.aio-spotlight-result').filter({hasText:'The Quiet Coast'});
        await first.waitFor();
        const typed=await geometry(field);
        if(kaiAioCohesion)assert.match(typed.material,/^(?:#0e0e128c|rgb\(14 14 18 \/ (?:0?\.55)\))$/);else assert.equal(typed.material,'#101114');
        assert.ok(Math.abs(idle.x-typed.x)<=1&&Math.abs(idle.y-typed.y)<=1,`search field cannot jump: ${JSON.stringify({idle,typed})}`);
        assert.equal(idle.anchorX,typed.anchorX);
        assert.equal(idle.anchorY,typed.anchorY);
        for(const state of [idle,typed])assert.ok(state.closeWidth>=44&&state.closeHeight>=44&&state.closeGap>=6&&state.scrollWidth<=state.clientWidth+1,JSON.stringify(state));
        await field.press('ArrowDown');
        assert.ok(await dialog.locator('[data-aio-result]').first().evaluate(node=>document.activeElement===node),'ArrowDown focuses first result');
        await field.focus();
        await dialog.getByRole('button',{name:'People',exact:true}).click();
        await dialog.getByText('Nothing found for “The”.').waitFor();
        await dialog.getByRole('button',{name:'Movies',exact:true}).click();
        await first.waitFor();
        if(screenshotDir) await page.screenshot({path:join(screenshotDir,`${prefix}aio-search-query-${width}.png`),animations:'disabled'});
        await first.click({button:'right'});
        await dialog.getByRole('menu').waitFor();
        await page.keyboard.press('Escape');
        await dialog.getByRole('menu').waitFor({state:'hidden'});
        if(width>=600||kaiAioCohesion){
          await field.focus();
          await field.press('ArrowDown');
          await page.keyboard.press('Enter');
          await page.waitForURL(/#\/item\/original-movie-1$/);
          await dialog.waitFor({state:'hidden'});
          if(kaiAioCohesion){
            const detail=page.locator('[data-page="item"]:not([inert]) [data-ui="item-page"]');
            await detail.locator('[data-ui="item-title"]').filter({hasText:movies[0].Name}).waitFor();
            assert.ok(detailIds.has(movies[0].Id),'title details fetched by exact server identity');
            await noHorizontalOverflow(`Kai title detail ${width}`);
            const title=await detail.locator('[data-ui="item-title"]').boundingBox();
            assert.ok(title&&title.x>=0&&title.x+title.width<=width+1&&title.y>=36,'actual detail title clears viewport and titlebar');
            console.log('Kai actual title heading',JSON.stringify({width,title,font:await detail.locator('[data-ui="item-title"]').evaluate(node=>getComputedStyle(node).fontFamily)}));
            if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-detail-${width}.png`),animations:'disabled'});
          }
          await page.goBack();
          await field.waitFor();
          assert.equal(await field.inputValue(),'The','back restores the retained search and exact query');
        }
        await dialog.getByRole('button',{name:'Clear search',exact:true}).click();
        await field.waitFor();
        assert.equal(await field.inputValue(),'');
        assert.ok(await field.evaluate(node=>document.activeElement===node),'clear restores focus');
        if(width>=600||kaiAioCohesion) await dialog.getByRole('button',{name:'Clear all',exact:true}).click();
        await dialog.getByRole('button',{name:'All',exact:true}).click();
        if(width>=600){
          const channelRequest=page.waitForRequest(request=>{const url=new URL(request.url());return url.searchParams.get('SearchTerm')==='Delayed'&&url.searchParams.get('IncludeItemTypes')==='TvChannel';});
          await field.fill('Delayed');
          await channelRequest;
          await dialog.getByRole('status').filter({hasText:'Searching'}).waitFor();
          assert.equal(await dialog.getByText('Nothing found for “Delayed”.').count(),0,'no early empty message while channel group is pending');
          await dialog.locator('.aio-spotlight-result').filter({hasText:'Delayed Fixture Channel'}).waitFor();
          await dialog.getByRole('button',{name:'Close search',exact:true}).click();
        } else await page.keyboard.press('Escape');
        await dialog.waitFor({state:'hidden'});
        await home().waitFor();
        const restored=await opener.evaluate(node=>({focused:document.activeElement===node,expected:node.getAttribute('data-name'),actual:document.activeElement?.getAttribute('data-name'),tag:document.activeElement?.tagName}));
        assert.ok(restored.focused,`dismiss returns to the actual Search opener: ${JSON.stringify(restored)}`);
        evidence.push({width,idle,typed});
        if(kaiAioCohesion){
          if(width>=600)await sidebar().locator('[data-name="settings"]').click();
          else{
            await page.locator('[data-ui="mobile-nav"] button[aria-label="Account"]').click();
            await page.locator('[data-ui="account-menu"] [data-name="settings"]').click();
          }
          const settings=settingsPage();
          await settings.locator(width>=1024?'[data-ui="settings-layout"]':'[data-ui="settings-tabs"]').waitFor();
          const search=settings.getByRole('searchbox',{name:'Search settings'});
          await search.waitFor();
          // Measure the settled rendered header, rather than a font/layout
          // exchange during the route's existing entrance handoff.
          await page.evaluate(()=>document.fonts.ready);
          await page.waitForTimeout(250);
          const header=await settings.locator('[data-ui="page-title"]:visible').first().boundingBox();
          const searchBox=await search.evaluate(node=>{const box=node.parentElement.getBoundingClientRect();return {x:box.x,y:box.y,width:box.width,height:box.height};});
          assert.ok(header&&searchBox&&header.y>=36&&searchBox.x>=0&&searchBox.x+searchBox.width<=width+1,'settings heading and search clear the shell');
          const spacing=width>=1024?{gap:searchBox.x-header.x-header.width,center:Math.abs(header.y+header.height/2-searchBox.y-searchBox.height/2)}:{gap:searchBox.y-header.y-header.height};
          assert.ok(spacing.gap>=8,'settings title and search have deliberate separation');
          if(width>=1024)assert.ok(spacing.center<=3,'settings heading and search centerlines aligned on wide screens: '+JSON.stringify({header,searchBox,spacing}));
          await noHorizontalOverflow(`Kai settings ${width}`);
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-settings-${width}.png`),animations:'disabled'});
          await search.fill('Quick filters');
          await settings.locator('[data-ui="settings-results"]').getByText('Quick filters',{exact:true}).waitFor();
          await search.clear();
          const active=await search.evaluate(node=>document.activeElement===node);
          assert.ok(active,'settings live search retains focus');
          const settingsFont=await search.evaluate(node=>getComputedStyle(node).fontFamily);
          // The Kai compatibility bridge is deliberately retained for these
          // unrelated AIO capabilities, not for retired standalone Watch.
          await settingsPage().locator('[data-ui="settings-tab"][data-name="playback"]:visible').click();
          const playback=settingsPage().locator('[data-ui="settings-panel"][data-name="playback"]:visible');
          const firstVersion=playback.getByRole('switch',{name:'Auto-play the first version',exact:true});
          await firstVersion.waitFor();
          assert.equal(await playback.locator('[data-name="autoplay-stream-filters"]').count(),0,'Kai must hide dead direct-Watch-only stream filters while retaining AIO autoplay');
          assert.equal(await firstVersion.getAttribute('aria-checked'),'false');
          await firstVersion.click();
          assert.equal(await firstVersion.getAttribute('aria-checked'),'true');
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'on','shared AIO playback first-version preference remains functional');
          await firstVersion.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-playback-on-${width}.png`),animations:'disabled'});
          await firstVersion.click();
          assert.equal(await firstVersion.getAttribute('aria-checked'),'false');
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'off');
          await firstVersion.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-playback-settings-${width}.png`),animations:'disabled'});
          if(width<600){
            await playback.getByRole('button',{name:'Back',exact:true}).click();
            await settingsPage().getByRole('searchbox',{name:'Search settings'}).waitFor();
          }
          await settingsPage().locator('[data-ui="settings-tab"][data-name="account"]:visible').click();
          const account=settingsPage().locator('[data-ui="settings-panel"][data-name="account"]:visible');
          const refract=account.locator('[data-name="refract-server"]');
          await refract.getByRole('button',{name:'Connect Refract',exact:true}).waitFor();
          await refract.getByRole('button',{name:'Connect Refract',exact:true}).click();
          const keyField=refract.getByLabel('Refract API key',{exact:true});
          await keyField.waitFor();
          assert.equal(await keyField.inputValue(),'','Kai Refract connection is available; no key is supplied or transmitted');
          await keyField.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-refract-setup-${width}.png`),animations:'disabled'});
          await refract.getByRole('button',{name:'Hide connection setup',exact:true}).click();
          await noHorizontalOverflow(`Kai Refract account ${width}`);
          assert.ok(await account.getByText('Refract tracking',{exact:true}).isVisible());
          const legacyCalls=await page.evaluate(()=>window.__stremioFixture.calls.filter(call=>['catalog','stream','watch-history','watch-setup-status'].includes(call.kind)||['catalog','stream','watch-history','watch-setup-status'].includes(call.action?.kind)));
          assert.deepEqual(legacyCalls,[],'AIO primary flow cannot invoke retired standalone native Watch catalogue/history/playback/setup');
          // Theme option is explicit, device-local and reversible. Recreate
          // the maintainer's reported 1280×760 settings viewport and compact.
          const originalViewport=page.viewportSize();
          if(width>=1024)await page.setViewportSize({width:1280,height:760});
          const measurePaint=locator=>locator.evaluate(el=>{const c=getComputedStyle(el);return {fill:c.backgroundColor,image:c.backgroundImage,rim:c.borderTopColor,shadow:c.boxShadow};});
          const goSettings=async tab=>{
            const back=settingsPage().getByRole('button',{name:'Back',exact:true});
            if(await back.isVisible())await back.click();
            if(tab){await settingsPage().locator(`[data-ui="settings-tab"][data-name="${tab}"]:visible`).click();await settingsPage().locator(`[data-ui="settings-panel"][data-name="${tab}"]:visible`).waitFor();}
            else await settingsPage().getByRole('searchbox',{name:'Search settings'}).waitFor();
          };
          await goSettings('playback');
          const baselineCard=settingsPage().locator('[data-ui="settings-card"][data-name="versions"]:visible');await baselineCard.waitFor();
          await page.waitForTimeout(300);
          const baselineBox=await baselineCard.boundingBox();
          const baselinePaint=await measurePaint(baselineCard);assert.ok(baselinePaint.fill!=='rgba(0, 0, 0, 0)'||baselinePaint.image!=='none','default retains normal panel material');
          const materialAlpha=locator=>locator.evaluate(el=>{const style=getComputedStyle(el);const canvas=document.createElement('canvas');canvas.width=canvas.height=1;const ctx=canvas.getContext('2d');ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);return {alpha:ctx.getImageData(0,0,1,1).data[3]/255,image:style.backgroundImage};});
          const defaultSwitch=baselineCard.getByRole('switch',{name:'Auto-play the first version',exact:true});
          const defaultOff=await materialAlpha(defaultSwitch);
          assert.ok(defaultOff.alpha>.04&&defaultOff.alpha<.12&&defaultOff.image==='none',JSON.stringify(defaultOff));
          await defaultSwitch.focus();await page.keyboard.press('Space');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-checked')==='true');
          await page.waitForTimeout(220);
          const defaultOn=await materialAlpha(defaultSwitch);
          assert.ok(defaultOn.alpha>.19&&defaultOn.alpha<.25&&defaultOn.image==='none',JSON.stringify(defaultOn));
          await page.keyboard.press('Space');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-checked')==='false');
          await goSettings('theme');
          const transparent=settingsPage().getByRole('switch',{name:'Transparent settings',exact:true});
          try{await transparent.waitFor();}catch(e){console.error('TRANSPARENT SETTING DIAGNOSTIC',await settingsPage().innerText(),await page.evaluate(()=>location.hash));throw e;}assert.equal(await transparent.getAttribute('aria-checked'),'false');
          await transparent.click();await settingsPage().locator('.tsugi-settings-transparent').waitFor();
          await transparent.scrollIntoViewIfNeeded();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-settings-transparency-toggle-${page.viewportSize().width}.png`),animations:'disabled'});
          assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-kai-transparent-settings-v1'))),true);
          await goSettings('playback');
          await page.waitForTimeout(300);
          const samePageBox=await baselineCard.boundingBox();
          assert.ok(Math.abs(samePageBox.x-baselineBox.x)<2&&Math.abs(samePageBox.width-baselineBox.width)<2,`transparent surfaces retain column geometry ${JSON.stringify({baselineBox,samePageBox})}`);
          await page.reload();
          if(!(await settingsPage().isVisible())){
            if(width>=600)await sidebar().locator('[data-name="settings"]').click();
            else {await page.locator('[data-ui="mobile-nav"] button[aria-label="Account"]').click();await page.locator('[data-ui="account-menu"] [data-name="settings"]').click();}
          }
          await settingsPage().waitFor();
          if(!(await settingsPage().locator('[data-ui="settings-panel"][data-name="playback"]:visible').isVisible()))await goSettings('playback');
          const transparentRoot=settingsPage().locator('.tsugi-settings-transparent');await transparentRoot.waitFor();
          const glassCard=transparentRoot.locator('[data-ui="settings-card"][data-name="versions"]:visible');await glassCard.waitFor();
          await page.waitForTimeout(300);
          const transparentBox=await glassCard.boundingBox();
          const bodyPaint=await measurePaint(glassCard.locator('[data-ui="settings-card-body"]'));assert.equal(bodyPaint.fill,'rgba(0, 0, 0, 0)');assert.equal(bodyPaint.image,'none');
          const paint=await measurePaint(glassCard);assert.equal(paint.fill,'rgba(0, 0, 0, 0)');assert.equal(paint.image,'none');assert.equal(paint.rim,'rgba(0, 0, 0, 0)');assert.equal(paint.shadow,'none');
          await noHorizontalOverflow('transparent Playback settings');
          const offSwitch=glassCard.getByRole('switch',{name:'Auto-play the first version',exact:true});
          const editButton=glassCard.getByRole('button',{name:'Edit',exact:true}).first();
          assert.equal(await offSwitch.getAttribute('aria-checked'),'false');
          const offMaterial=await materialAlpha(offSwitch),editMaterial=await materialAlpha(editButton);
          assert.deepEqual(offMaterial,defaultOff,'surface transparency preference must not change switch material');
          assert.ok(editMaterial.alpha>0&&editMaterial.alpha<.25&&editMaterial.image==='none',JSON.stringify(editMaterial));
          await offSwitch.focus();await page.keyboard.press('Space');
          await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-checked')==='true');
          await page.waitForTimeout(220);
          const onMaterial=await materialAlpha(offSwitch);assert.deepEqual(onMaterial,defaultOn,'on state must retain the same transparent accent in either surface mode');
          assert.equal(await offSwitch.getAttribute('aria-checked'),'true');
          await page.keyboard.press('Space');await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-checked')==='false');
          const compactNav=page.locator('[data-kai-flat-nav]:visible');
          if(width<1024){
            await compactNav.waitFor();assert.equal(await compactNav.locator('svg filter').count(),0);
            const navPaint=await measurePaint(compactNav);assert.equal(navPaint.fill,'rgba(0, 0, 0, 0)');assert.equal(navPaint.image,'none');assert.equal(navPaint.shadow,'none');
            const navItem=compactNav.locator('[data-ui="mobile-nav-item"][aria-current="page"]').first();await navItem.waitFor();
            assert.equal((await measurePaint(navItem)).fill,'rgba(0, 0, 0, 0)');
            const navBounds=await navItem.boundingBox();assert.ok(navBounds.height>=44&&navBounds.width>=44,JSON.stringify(navBounds));
            await page.setViewportSize({width:355,height:735});await page.waitForTimeout(300);
            await noHorizontalOverflow('reported compact settings');
            if(screenshotDir){
              const bg=page.locator('[data-ui="page-background"]').first(),existingStyle=await bg.getAttribute('style');
              await bg.evaluate(el=>el.style.setProperty('background-image','radial-gradient(ellipse at 70% 8%, #50402b 0%, #27221b 56%, #110f0d 100%)','important'));
              await page.screenshot({path:join(screenshotDir,'kai-settings-transparent-controls-flat-355.png'),animations:'disabled'});
              await bg.evaluate((el,style)=>style===null?el.removeAttribute('style'):el.setAttribute('style',style),existingStyle);
            }
            await page.setViewportSize(originalViewport);
          }
          console.log('Kai transparent switch and action materials',JSON.stringify({width,offMaterial,onMaterial,editMaterial,flatCompact:width<1024}));
          if(screenshotDir) {
            await page.screenshot({path:join(screenshotDir,`kai-settings-transparent-playback-${page.viewportSize().width}.png`),animations:'disabled'});
            // A controlled background witness makes transmission visible instead
            // of relying on the fixture server's neutral/no-art background.
            const background=page.locator('[data-ui="page-background"]').first();
            const existingStyle=await background.getAttribute('style');
            await background.evaluate(el=>el.style.setProperty('background-image','radial-gradient(ellipse at 70% 8%, #50402b 0%, #27221b 56%, #110f0d 100%)','important'));
            await page.screenshot({path:join(screenshotDir,`kai-settings-transparent-background-witness-${page.viewportSize().width}.png`),animations:'disabled'});
            await background.evaluate((el,style)=>style===null?el.removeAttribute('style'):el.setAttribute('style',style),existingStyle);
          }
          if(width<1024)await goSettings('');
          const group=transparentRoot.locator('[data-ui="settings-tab-group"]:visible').first();await group.waitFor();
          const groupPaint=await measurePaint(group);assert.equal(groupPaint.fill,'rgba(0, 0, 0, 0)');assert.equal(groupPaint.image,'none');assert.equal(groupPaint.rim,'rgba(0, 0, 0, 0)');
          const searchParent=transparentRoot.locator('[data-tsugi-search]:has(> [data-ui="settings-search"])');await searchParent.waitFor();
          const searchPaint=await measurePaint(searchParent);const searchAlpha=await searchParent.evaluate(el=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');ctx.fillStyle=getComputedStyle(el).backgroundColor;ctx.fillRect(0,0,1,1);return ctx.getImageData(0,0,1,1).data[3]/255;});
          assert.ok(searchAlpha>0&&searchAlpha<.3,JSON.stringify(searchPaint));assert.equal(searchPaint.image,'none');
          assert.match(await transparentRoot.locator('[data-ui="settings-tab"][data-name="account"]').innerText(),width>=1024?/^Account$/:/Account & tracking/);
          if(width>=1024){const selected=transparentRoot.locator('[data-ui="settings-tab"][data-name="playback"]');assert.equal(await selected.getAttribute('data-state'),'active');assert.match((await measurePaint(selected)).fill,/color\(srgb|rgba\(/);}
          const cdp=await page.context().newCDPSession(page);
          await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
          assert.equal((await measurePaint(group)).fill,'rgba(0, 0, 0, 0)','explicit preference still applies with OS reduction');
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-settings-transparent-index-reduced-${page.viewportSize().width}.png`),animations:'disabled'});
          const normalFill=await searchParent.evaluate(el=>getComputedStyle(el).getPropertyValue('--tsugi-search-fill').trim());
          await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
          assert.notEqual(await searchParent.evaluate(el=>getComputedStyle(el).getPropertyValue('--tsugi-search-fill').trim()),normalFill,'forced colours restore the ordinary accessible materials');
          await cdp.send('Emulation.setEmulatedMedia',{features:[]});await cdp.detach();
          await goSettings('theme');await transparent.waitFor();assert.equal(await transparent.getAttribute('aria-checked'),'true');await transparent.click();
          await transparentRoot.waitFor({state:'detached'});assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-kai-transparent-settings-v1')),null);
          await page.setViewportSize(originalViewport);
          console.log('PASS Kai transparent settings option',JSON.stringify({width:width>=1024?1280:width,baselineBox,samePageBox,transparentBox,paint,bodyPaint,groupPaint,searchAlpha,persisted:true,forcedColors:true}));
          if(width>=600)await sidebar().locator('[data-name="home"]').click();
          else await page.locator('[data-ui="mobile-nav"] button[data-name="home"]').click();
          await home().waitFor();

          console.log('Kai AIO Home, imported rows, exact details, settings',JSON.stringify({width,title:header,search:searchBox,spacing,font:settingsFont}));
        }
      }
      console.log('AIO Spotlight geometry and keyboard proof',JSON.stringify(evidence));
      assert.deepEqual(failures,[]);
      return;
    }
    if (performanceViewport) {
      await collectAppPerformance({ page, ...performanceViewport, browserVersion: browser.version() });
      return;
    }
    if(aioVisualCorrections){
      const account=sharedRail.locator('button[data-name="account"]');
      const avatar=account.locator('[data-rail-icon]');
      const checkIcon=async()=>{
        const geometry=await avatar.evaluate(node=>{
          const rect=node.getBoundingClientRect(),button=node.closest('button').getBoundingClientRect();
          return {width:rect.width,height:rect.height,clipped:getComputedStyle(node).clipPath,center:Math.abs(rect.top+rect.height/2-button.top-button.height/2)};
        });
        assert.ok(geometry.width>=20&&geometry.height>=20&&geometry.clipped==='none'&&geometry.center<=1,JSON.stringify(geometry));
      };
      await checkIcon();
      await account.hover();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'aio-account-icon-hover.png'),animations:'disabled'});
      await account.press('Enter');
      const panel=settingsPage().locator('[data-ui="settings-panel"][data-name="account"]:visible');
      const lastCard=panel.locator('[data-name="refract-server"]');
      await lastCard.getByRole('button',{name:'Link this server account'}).waitFor();
      await page.evaluate(()=>document.fonts.ready);
      for(const size of [{width:2048,height:1124},{width:2560,height:1440}]){
        await page.setViewportSize(size);
        await page.waitForFunction(()=>{
        const settings=document.querySelector('[data-page="settings"]:not([inert])'),groups=settings?.querySelectorAll('[data-ui="settings-tab-group"]');
        const card=settings?.querySelector('[data-ui="settings-panel"][data-name="account"] [data-name="refract-server"]');
        if(!groups?.length||!card)return false;
        return Math.abs(groups[groups.length-1].getBoundingClientRect().bottom-card.getBoundingClientRect().bottom)<=1;
      });
        await capture('aio-account-aligned-'+size.width);
      }
      await page.setViewportSize({width:440,height:800});
      await panel.waitFor();
      await noHorizontalOverflow('compact Account');
      await capture('aio-account-440');
      await page.setViewportSize({width:2048,height:1124});
      await page.locator('[data-ui="tsugi-desktop-rail"][data-area="video"]:visible').locator('button[data-name="home"]').click();
      await home().waitFor();
      const playlists=sharedRail.locator('button[data-name="playlists"]');
      await playlists.click();
      const drawer=page.locator('[data-ui="dialog"][data-name="playlists"]');
      const header=drawer.locator('[data-ui="playlists-header"]');
      await drawer.getByText('No playlists yet. Make one here, or add a title to one from its menu.').waitFor();
      for(const size of [{width:2048,height:1124},{width:440,height:800}]){
        await page.setViewportSize(size);
        await header.waitFor();
        const geometry=await header.evaluate(node=>{
          const next=node.nextElementSibling,head=node.getBoundingClientRect(),row=next.getBoundingClientRect(),drawer=node.closest('[role="dialog"]').getBoundingClientRect();
          return {border:getComputedStyle(next).borderTopWidth,headerBorder:getComputedStyle(node).borderBottomWidth,gap:row.top-head.bottom,within:row.right<=drawer.right+1&&row.left>=drawer.left-1};
        });
        assert.equal(geometry.border,'0px',JSON.stringify(geometry));
        assert.equal(geometry.headerBorder,'0px',JSON.stringify(geometry));
        assert.equal(await drawer.locator('[data-ui="playlists-list"]').evaluate(node=>getComputedStyle(node).borderTopWidth),'0px');
        assert.ok(geometry.within&&geometry.gap>=-1,JSON.stringify(geometry));
        await capture('aio-playlists-'+size.width);
      }
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden'});
      console.log('PASS AIO account icon, account card/nav alignment, playlist header and compact fit.');
      return;
    }
    if (settingsGallery) {
      await sidebar().locator('[data-name="settings"]').click();
      await captureConnectedSettings({page,screenshotDir,baseline});
      return;
    }
    if (sidebarOnly) {
      // A real signed-in AIO route: the rail must carry the other hubs'
      // setting even when the previous per-World values conflict.
      const railFor = area => page.locator(`[data-ui="tsugi-desktop-rail"][data-area="${area}"]:visible`).last();
      const toggleFor = area => railFor(area).locator('[data-ui="tsugi-rail-toggle"]');
      const switchTo = (from, to) => railFor(from).locator(`.tsugi-rail-media > button[data-name="${to}"]`).click();
      const check = async (area, expanded) => {
        const toggle = toggleFor(area);
        await toggle.waitFor();
        await toggle.scrollIntoViewIfNeeded();
        assert.equal(await toggle.getAttribute('aria-expanded'), String(expanded), `${area} inherits the shared width`);
        assert.equal(await toggle.getAttribute('aria-label'), expanded ? 'Collapse sidebar' : 'Expand sidebar');
        const metrics = await toggle.evaluate(node => {
          const rail = node.closest('[data-ui="tsugi-desktop-rail"]');
          const parent = node.parentElement;
          const railBox = rail.getBoundingClientRect();
          const control = node.getBoundingClientRect();
          const app = parent.querySelector('[data-settings-scope=app]').getBoundingClientRect();
          return { width: rail.offsetWidth, reserved: rail.closest('[data-ui="sidebar"]')?.offsetWidth,
            size: [node.offsetWidth,node.offsetHeight], last: parent.lastElementChild === node,
            aligned: Math.abs(app.left+app.width/2-control.left-control.width/2)<=1,
            visible: control.top >= railBox.top && control.bottom <= innerHeight,
            hit: node.contains(document.elementFromPoint(control.left+control.width/2,control.top+control.height/2)) };
        });
        assert.ok(metrics.last && metrics.visible && metrics.hit, `${area}: bottom toggle is reachable: ${JSON.stringify(metrics)}`);
        assert.deepEqual(metrics.size,[32,32]);
        assert.equal(metrics.width, expanded ? ((await page.viewportSize()).width > 1300 ? 270 : 232) : 72);
        if(area==='video') assert.equal(metrics.reserved,metrics.width,'AIO reserves no phantom gutter');
        if(!expanded) assert.ok(metrics.aligned,`${area}: bottom toggle aligns with App settings`);
        return toggle;
      };
      for (const [width,height] of [[2048,1124],[1100,620]]) {
        await page.setViewportSize({width,height});
        let toggle = await check('video',false);
        if(screenshotDir) await capture(`aio-sidebar-collapsed-${width}`);
        await toggle.hover();
        // Connected AIO uses an AppLayout reservation and a full-bleed hero.
        // Verify the live slide, including its workspace and art alignment.
        await page.emulateMedia({reducedMotion:'no-preference'});
        const cdp=await page.context().newCDPSession(page);
        await cdp.send('Animation.enable');
        await cdp.send('Animation.setPlaybackRate',{playbackRate:0});
        try {
          await toggle.press('Enter');
          const frames=await railFor('video').evaluate(rail=>{
            const shell=rail.closest('.tsugi-video-shell');
            const sidebar=rail.closest('[data-ui="sidebar"]');
            const hero=shell.querySelector('[data-ui="hero-content"]');
            const rows=shell.querySelector('[data-ui="home-rows"]');
            rail.getBoundingClientRect();
            const motion=rail.getAnimations().find(animation=>animation.transitionProperty==='width');
            if(!motion)throw Error('No direct rail width transition');
            const peers=shell.getAnimations({subtree:true}).filter(animation=>animation instanceof CSSTransition && Number(animation.effect.getTiming().duration)===300);
            const all=[...new Set([motion,...peers])];
            const edge=node=>node.getBoundingClientRect().left+parseFloat(getComputedStyle(node).paddingLeft);
            return [0,.25,.5,.75,1].map(fraction=>{
              for(const animation of all)animation.currentTime=Number(animation.effect.getComputedTiming().activeDuration)*fraction;
              const box=rail.getBoundingClientRect();
              return {rail:box.width,reservation:sidebar.getBoundingClientRect().width,hero:edge(hero)-box.right,rows:edge(rows)-box.right};
            });
          });
          assert.ok(frames[2].rail>frames[0].rail+3&&frames[2].rail<frames[4].rail-3,'AIO has visible intermediate width');
          assert.ok(frames.every(frame=>Math.abs(frame.rail-frame.reservation)<=1&&Math.abs(frame.hero-frame.rows)<=1&&Math.abs(frame.rows-frames[0].rows)<=1),'AIO rail and hero/shelf edges remain synchronized '+JSON.stringify(frames));
          console.log('PASS: AIO direct slide geometry',width,JSON.stringify(frames));
        } finally {
          await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
          await cdp.detach();
          await page.emulateMedia({reducedMotion:'reduce'});
        }
        await check('video',true);
        if(screenshotDir) await capture(`aio-sidebar-expanded-${width}`);
        await switchTo('video','music');
        toggle=await check('music',true);
        await toggle.press('Space');
        await check('music',false);
        await switchTo('music','video');
        await check('video',false);
        await switchTo('video','read');
        toggle=await check('read',false);
        await toggle.click();
        await switchTo('read','video');
        toggle=await check('video',true);
        await toggle.click();
        await switchTo('video','vault');
        await check('vault',false);
        await switchTo('vault','video');
        await check('video',false);
        await page.reload();
        await home().locator('[data-slide="0"][data-details] [data-ui="hero-title"]').waitFor();
        await check('video',false);
        await noHorizontalOverflow('AIO shared sidebar');
      }
      console.log('PASS: signed-in AIO sidebar shares both states bidirectionally with Music, Reader and Vault, with a reachable bottom toggle at 2048px and 1100px.');
      return;
    }

    // The following layout fixture measures the labelled desktop rail.
    // The independent shared-sidebar case covers its collapsed default.
    const expandRail=sharedRail.getByRole('button',{name:'Expand sidebar',exact:true});
    if(await expandRail.count())await expandRail.click();
    await assertPrimarySearchLine(sharedRail.locator('[data-rail-primary="search"]'), 'Connected Movies');
    const menuNames = await sharedRail.locator('.tsugi-rail-local > button').evaluateAll(nodes => nodes.map(node => node.getAttribute('data-name')));
    assert.deepEqual(menuNames.slice(0, 2), ['search', 'home'], 'Search precedes the local movie destinations');
    assert.ok(menuNames.includes('calendar') && menuNames.includes('streaming-hubs'));
    assert.ok(!menuNames.some(name => ['discover','anime-hub','addon-library'].includes(name)), 'AIOStreams does not present standalone destinations as local navigation');
    assert.ok(!menuNames.some(name => ['music', 'read', 'vault', 'all-media'].includes(name)), 'Other media use the shared media switch, not duplicate local routes');
    for(const id of ['home','search','favourites','calendar','streaming-hubs','settings']) {
      const glyph=sidebar().locator(`[data-name="${id}"] [data-rail-glyph]`);
      assert.equal(await glyph.count(),1,`${id} has the reference outline vector glyph`);
      assert.equal(await glyph.getAttribute('fill'),'none');assert.equal(await glyph.getAttribute('stroke'),'currentColor');
    }
    const geometry = await page.evaluate(() => {
      const side = document.querySelector('.tsugi-video-shell [data-ui="sidebar"]');
      const hero = document.querySelector('[data-ui="hero-content"]');
      const rows = document.querySelector('[data-ui="home-rows"]');
      const sideRect = side.getBoundingClientRect();
      const heroRect = hero.getBoundingClientRect();
      const rowRect = rows.getBoundingClientRect();
      return {
        sidebar: { x: sideRect.x, y: sideRect.y, width: sideRect.width, height: sideRect.height },
        sidebarBackground: getComputedStyle(side).backgroundColor,
        logoTop: side.querySelector('.tsugi-rail-brand').getBoundingClientRect().top,
        sharedWidth:parseFloat(getComputedStyle(side).getPropertyValue('--tsugi-rail-width')),
        heroStart: heroRect.x + parseFloat(getComputedStyle(hero).paddingLeft),
        rowsStart: rowRect.x + parseFloat(getComputedStyle(rows).paddingLeft),
      };
    });
    assert.equal(geometry.sidebar.y, 0, 'Movies sidebar backing reaches the top edge');
    assert.equal(geometry.sidebar.height, 1000, 'Movies sidebar backing fills the viewport');
    assert.equal(geometry.sidebar.width,geometry.sharedWidth,'Movies reserves the shared TSUGI rail width');
    assert.ok(geometry.logoTop >= 40, 'Sidebar controls clear the native drag strip with the shared 4px clearance');
    assert.ok(!['transparent', 'rgba(0, 0, 0, 0)'].includes(geometry.sidebarBackground), 'Sidebar remains legible over artwork');
    assert.ok(geometry.heroStart >= geometry.sidebar.width+44, 'Wide Home hero content has at least 44px clearance from the shared sidebar');
    assert.equal(geometry.heroStart, geometry.rowsStart, 'Hero and catalog content share an inset');
    await page.mouse.move(1100, 15);
    const icons = await sharedRail.locator('.tsugi-rail-local > button:not([data-rail-primary])').evaluateAll(nodes => nodes.map(node => {
      const s = getComputedStyle(node);
      return { background: s.backgroundColor, image: s.backgroundImage, shadow: s.boxShadow, current: node.getAttribute('aria-current') };
    }));
    assert.ok(icons.length > 0 && icons.some(item => item.current === 'page'), 'Movies sidebar has a selected navigation icon');
    assert.ok(icons.every(item => ['transparent', 'rgba(0, 0, 0, 0)'].includes(item.background) === (item.current !== 'page') && item.image === 'none' && item.shadow === 'none'), 'Movies fills only the selected destination');
    await sidebar().locator('[data-name="home"]').hover();
    assert.ok(!['transparent', 'rgba(0, 0, 0, 0)'].includes(await sidebar().locator('[data-name="home"]').evaluate(el => getComputedStyle(el).backgroundColor)), 'Selected Movies tile remains visible on hover');
    await noHorizontalOverflow('Connected Movies home');
    assert.ok(await home().locator('[data-ui="home-rows"]').evaluate(node=>{
      const gutter=parseFloat(getComputedStyle(node).paddingInlineEnd);
      const bleeds=[...node.querySelectorAll('[data-ui="media-row"]:not([data-contained]) [class~="lg:-me-10"]')];
      return bleeds.length>0&&bleeds.every(row=>Math.abs(parseFloat(getComputedStyle(row).marginInlineEnd)+gutter)<=1);
    }),'non-contained desktop carousel bleed equals its page gutter');
    assert.equal(await page.locator('[data-ui="tsugi-workspace-titlebar"]').isVisible(),false,'full-bleed Movies hero is exempt from workspace title strip');
    await capture('40-movies-home-restored-sidebar');
    await page.setViewportSize({ width: 2048, height: 1124 });
    const checkWideHome = async (direction) => {
      const measured = await page.evaluate(dir => {
        document.documentElement.dir = dir;
        const rail = document.querySelector('.tsugi-video-shell [data-ui="sidebar"]').getBoundingClientRect();
        const hero = document.querySelector('[data-ui="hero-content"]');
        const rows = document.querySelector('[data-ui="home-rows"]');
        const leading = node => {
          const box = node.getBoundingClientRect();
          const padding = parseFloat(getComputedStyle(node).paddingInlineStart);
          return dir === 'rtl' ? rail.left - box.right + padding : box.left - rail.right + padding;
        };
        const artwork = document.querySelector('[data-slide="0"] [data-ui="backdrop-frame"]');
        const fade = getComputedStyle(artwork).maskImage;
        const right = artwork.getBoundingClientRect().right;
        return { hero: leading(hero), rows: leading(rows), width: innerWidth, fade, right };
      }, direction);
      assert.ok(measured.hero >= 68, `Connected wide Home ${direction}: ${JSON.stringify(measured)}`);
      assert.ok(Math.abs(measured.hero - measured.rows) <= 1, 'Hero and shelves keep one leading edge in either direction');
      assert.ok(measured.fade.includes('8%') && measured.fade.includes('22%'), 'artwork enters progressively, not at a dark vertical seam');
      if (direction === 'ltr') assert.ok(measured.right >= measured.width - 1, 'artwork still fills the right edge');
      await noHorizontalOverflow(`Connected wide Home ${direction}`);
      console.log('Connected Home geometry', direction, measured);
    };
    await checkWideHome('ltr');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'connected-home-clearance-2048.png'), animations: 'disabled' });
    await checkWideHome('rtl');
    await page.evaluate(() => { document.documentElement.dir = 'ltr'; });
    await page.setViewportSize({ width: 1600, height: 1000 });
    console.log('PASS: connected Movies home shares the desktop rail, retains original navigation order and aligns hero/catalog gutters.');
    const catalogueShelf = home().locator('[data-row="view:original-movies"]');
    await catalogueShelf.getByText(movies[2].Name, { exact:true }).waitFor();
    assert.equal(await catalogueShelf.locator('[data-ui="unwatched-count"]').count(),0,'catalogue posters omit the numeric episode-count badge');
    const liveShelf = home().locator('[data-row="live"]');
    const liveCard = liveShelf.getByText(channelTitle,{exact:true});
    await liveCard.click({button:'right'});
    const menu = page.locator('[data-ui="item-menu"]:visible');
    await assertContextMenuDesign(menu);
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await liveCard.click({button:'right'});
    await assertContextMenuDesign(menu,{motion:true});
    await page.emulateMedia({reducedMotion:'reduce'});
    const labelFit = await menu.evaluate(root=>{
      const title=root.querySelector('.tsugi-card-menu-title-text');
      const body=root.querySelector('[role=menuitem]');
      return { titleHeight:title.getBoundingClientRect().height, height:parseFloat(getComputedStyle(title).lineHeight), clear:body.getBoundingClientRect().top-root.querySelector('.tsugi-card-menu-title').getBoundingClientRect().bottom };
    });
    assert.ok(labelFit.titleHeight>labelFit.height && labelFit.titleHeight<=labelFit.height*2+1 && labelFit.clear>=2, JSON.stringify(labelFit));
    await menu.getByRole('menuitem',{name:'Remove favourite',exact:true}).waitFor();
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-home-live-card-menu.png'),animations:'disabled'});
    await menu.getByRole('menuitem',{name:'Remove from Home',exact:true}).click();
    await liveCard.waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Undo',exact:true}).click();
    await liveCard.waitFor();
    const resumeCard=home().locator('[data-row="resume"]').getByText(movies[2].Name,{exact:true});
    await resumeCard.click({button:'right'});
    await menu.getByRole('menuitem',{name:'Remove from Continue watching',exact:true}).click();
    await resumeCard.waitFor({state:'hidden'});
    await page.reload();
    await catalogueShelf.getByText(movies[2].Name,{exact:true}).waitFor();
    await resumeCard.waitFor({state:'hidden'});
    const resumeChannel = home().locator('[data-row="resume"] [data-ui="wide-card-title"]').filter({hasText:channelTitle});
    await resumeChannel.click({button:'right'});
    await menu.getByRole('menuitem',{name:'Remove from Continue watching',exact:true}).click();
    await resumeChannel.waitFor({state:'hidden'});
    // A configured Live TV service may have no favourites or recents to show.
    // Keep the response pending to inspect the first render, not just settled Home.
    for (const [width, height] of [[2048, 1124], [720, 800]]) {
      await page.setViewportSize({ width, height });
      const { promise, resolve } = Promise.withResolvers();
      holdHomeChannels = promise;
      homeChannelsRequested = false;
      emptyHomeChannels = true;
      try {
        await page.reload();
        await catalogueShelf.getByText(movies[2].Name,{exact:true}).waitFor();
        assert.equal(homeChannelsRequested,true,'the Home channel request is held open');
        if (screenshotDir) await page.screenshot({
          path:join(screenshotDir,`aio-home-channel-request-pending-${width}.png`),animations:'disabled',
        });
        assert.equal(await liveShelf.count(),0,'no empty Live TV shelf mounts while its first request is pending');
        assert.equal(await resumeChannel.count(),0,'the dismissed Live TV resume entry stays hidden after reload');
        const response = page.waitForResponse(result => new URL(result.url()).pathname === basePath + '/LiveTv/Channels');
        resolve();
        await (await response).finished();
      } finally {
        holdHomeChannels = undefined;
        resolve();
      }
      assert.equal(await liveShelf.count(),0,'an empty channel response does not mount a shelf');
    }
    await page.setViewportSize({ width:1600,height:1000 });
    emptyHomeChannels = false;
    await page.reload();
    await liveCard.waitFor();
    assert.equal(await resumeChannel.count(),0,'resume dismissal does not suppress a real Live TV favourite');
    assert.ok(![...requests].some(path=>path.includes('/UserData')||path.startsWith('/UserFavoriteItems/')),
      'dismissing cards never clears server progress or favourites');
    console.log('PASS: AIO Home never mounts an empty Live TV row on reload, and preserves real channels, favourites and progress.');


    await home().locator('[data-slide="0"][data-details] [data-ui="hero-action"][data-name="info"]').click();
    await page.locator('[data-ui="item-page"] [data-ui="item-title"]').filter({ hasText: movies[0].Name }).waitFor();
    assert.ok(page.url().includes(movies[0].Id), 'Hero More info preserves actual title navigation');
    await sidebar().locator('[data-name="home"]').click();
    await home().locator('[data-slide="0"][data-details] [data-ui="hero-title"]').waitFor();
    console.log('PASS: Movies hero opens the real title route and sidebar Home returns to the catalog.');

    await sidebar().locator('[data-name="settings"]').click();
    await settingsPage().locator('[data-ui="settings-layout"]').waitFor();
    const workspaceStrip=page.locator('[data-ui="tsugi-workspace-titlebar"]');
    await workspaceStrip.waitFor({state:'visible'});
    await workspaceStrip.getByRole('button',{name:'Open workspace settings',exact:true}).click();
    await settingsPage().locator('[data-ui="settings-tab"][data-name="playback"]').click();
    const playback=settingsPage().locator('[data-ui="settings-panel"][data-name="playback"]');
    const versionRows=playback.locator('[data-ui="settings-card"][data-name="versions"] [data-ui="settings-card-body"] > [data-ui="settings-card-item"]');
    assert.equal(await versionRows.count(),4,'version settings use four peer rows, not a row containing three cramped controls');
    const versionActions=await versionRows.evaluateAll(rows=>rows.map(row=>{
      const action=row.querySelector('button,[role=switch]');
      const rect=action?.getBoundingClientRect();
      return {right:rect?.right,height:row.getBoundingClientRect().height};
    }));
    assert.ok(versionActions.every(row=>row.height>=40&&row.right!==undefined&&Math.abs(row.right-versionActions[0].right)<.5),'version settings retain equal action alignment and full row insets');
    const firstVersion=playback.getByRole('switch',{name:'Auto-play the first version',exact:true});
    await firstVersion.waitFor();
    assert.equal(await firstVersion.getAttribute('aria-checked'),'false');
    await firstVersion.click();
    assert.equal(await firstVersion.getAttribute('aria-checked'),'true');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'on');
    await firstVersion.click();
    assert.equal(await firstVersion.getAttribute('aria-checked'),'false');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-watch-first-version-mode'))),'off');
    console.log('PASS: existing Movies Playback switch uses the same device preference as standalone Watch.');
    await page.setViewportSize({ width: 2048, height: 1124 });
    const searchField = settingsPage().getByRole('searchbox', { name: 'Search settings' });
    await searchField.fill('Quick filters');
    await settingsPage().locator('[data-ui="settings-results"]').getByText('Quick filters', { exact: true }).waitFor();
    await searchField.clear();
    await firstVersion.waitFor();
    await searchField.blur();
    await page.mouse.move(8, 8);
    const playbackValues = await playback.locator('[data-name="next-episode"] .UI-Select__root').evaluateAll(nodes => nodes.map(select => {
      const field = select.closest('.UI-BasicField__field');
      const box = select.getBoundingClientRect(), container = field.getBoundingClientRect();
      return { proportion: box.width / container.width, gap: container.right - box.right };
    }));
    assert.ok(playbackValues.length >= 3 && playbackValues.every(field=>field.proportion<.5&&Math.abs(field.gap)<=1),
      'desktop Playback choices use compact, right-aligned controls: '+JSON.stringify(playbackValues));
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-playback-2048.png'),animations:'disabled'});
    await settingsPage().locator('[data-ui="settings-tab"][data-name="account"]').click();
    const accountPanel = settingsPage().locator('[data-ui="settings-panel"][data-name="account"]:visible');
    const changeServer = accountPanel.getByRole('button',{name:'Change server',exact:true});
    await changeServer.waitFor();
    await accountPanel.getByRole('button',{name:'Enter a code',exact:true}).waitFor();
    const serverRow = changeServer.locator('xpath=../..');
    assert.ok((await serverRow.innerText()).includes(new URL(base).host));
    assert.ok(!(await accountPanel.innerText()).includes(secretCanary), 'the server capability is not rendered anywhere in Account');
    const accountActions = await accountPanel.evaluate(panel => {
      const row = [...panel.querySelectorAll('button')].find(button => button.textContent.trim() === 'Change server').parentElement.parentElement;
      const text = row.firstElementChild.getBoundingClientRect(), action = row.lastElementChild.getBoundingClientRect();
      return { clear: action.left - text.right, actions: [...panel.querySelectorAll('[data-ui="settings-card-item"] button')].map(button=>button.getBoundingClientRect().right) };
    });
    assert.ok(accountActions.clear >= 16, JSON.stringify(accountActions));
    assert.ok(accountActions.actions.every(edge=>Math.abs(edge-accountActions.actions[0])<=1), 'Account row actions share the same right edge');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-account-2048.png'),animations:'disabled'});
    await page.setViewportSize({ width: 1600, height: 1000 });

    const checkAioSelects = async (id, minimum, width) => {
      await settingsPage().locator('[data-ui="settings-tab"][data-name="'+id+'"]').click();
      const panel = settingsPage().locator('[data-ui="settings-panel"][data-name="'+id+'"]:visible');
      const fields = panel.locator('[data-ui="settings-card"] .UI-BasicField__field:has(.UI-BasicField__fieldLabel) > .UI-Input__inputContainer > .UI-Select__root');
      await fields.first().waitFor();
      const rows = await fields.evaluateAll(nodes => nodes.map(node => {
        const rect = node.getBoundingClientRect();
        const field = node.closest('.UI-BasicField__field');
        const label = field.querySelector('.UI-BasicField__fieldLabel');
        const indicator = node.querySelector('[data-ui-dropdown-indicator]');
        return {
          width: rect.width,
          available: field.getBoundingClientRect().width,
          trailingGap: field.getBoundingClientRect().right - rect.right,
          labelStart: label.getBoundingClientRect().left,
          valueStart: rect.left,
          dots: (getComputedStyle(indicator).backgroundImage.match(/radial-gradient/g) ?? []).length,
          chevron: getComputedStyle(indicator.querySelector('path')).display,
        };
      }));
      assert.ok(rows.length >= minimum, JSON.stringify(rows));
      assert.ok(rows.every(row => row.width < row.available/2 && Math.abs(row.trailingGap) <= 1 &&
        row.valueStart > row.labelStart && row.dots === 3 && row.chevron === 'none'), id+' choices form a quiet trailing field column: '+JSON.stringify(rows));
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-'+id+'-'+width+'.png'),animations:'disabled'});
    };
    await page.setViewportSize({ width: 2048, height: 1124 });
    await checkAioSelects('interface',5,2048);
    await checkAioSelects('browsing',3,2048);
    await checkAioSelects('audio',2,2048);
    await page.setViewportSize({ width: 1600, height: 1000 });
    await settingsPage().locator('[data-ui="settings-tab"][data-name="interface"]').click();
    await settingsPage().locator('[data-ui="settings-panel"][data-name="interface"]').getByText('Navigation', { exact: true }).waitFor();
    const donateAligned = await settingsPage().evaluate(el => {
      const firstCategory = el.querySelector('[data-ui="settings-tab-group"] [data-ui="settings-tab"]');
      const donate = el.querySelector('[data-ui="settings-donate"]');
      return !!firstCategory && !!donate &&
        Math.abs(firstCategory.getBoundingClientRect().left - donate.getBoundingClientRect().left) < .5;
    });
    assert.ok(donateAligned, 'AIO Donate begins on the same line as the settings navigation actions');
    const settings = await page.evaluate(() => {
      const rect = selector => { const { x, y, width, right } = document.querySelector('[data-page="settings"]:not([inert]) ' + selector).getBoundingClientRect(); return { x, y, width, right }; };
      return { layout: rect('[data-ui="settings-layout"]'), index: rect('[data-ui="settings-index"]'), content: rect('[data-ui="settings-content"]'), title: rect('[data-ui="page-title"]'), search: rect('.tsugi-aio-settings-header > [data-tsugi-search]') };
    });
    assert.ok(settings.title.x >= geometry.sidebar.width+24 && settings.title.y >= 60, 'Settings clears both shared sidebar and native titlebar');
    assert.ok(settings.layout.width <= 1280, 'Settings maintains a readable content measure');
    assert.equal(settings.index.width, 240, 'Settings retains its category index');
    assert.ok(settings.content.x - settings.index.right >= 24, 'Settings columns have visible separation');
    assert.ok(settings.content.width <= 880, 'Settings labels and controls share a readable, left-anchored measure');
    assert.ok(Math.abs(settings.title.x-settings.index.x)<.5&&Math.abs(settings.search.x-settings.content.x)<.5,
      'Settings title and search align to the navigation and content columns respectively');
    const settingsSurfaces = await settingsPage().evaluate(root => {
      const styles = selector => {
        const element = root.querySelector(selector);
        if (!element) return null;
        const s = getComputedStyle(element);
        return { image: s.backgroundImage, shadow: s.boxShadow, border: s.borderTopWidth, radius: s.borderTopLeftRadius };
      };
      return {groups: ['[data-ui="settings-tab-group"]','[data-ui="settings-card"]'].map(styles),
        rows: ['[data-ui="settings-card-body"]','[data-ui="settings-card-item"]'].map(styles)};
    });
    assert.ok(settingsSurfaces.groups.every(item=>item&&item.image.includes('gradient')&&item.border==='1px'&&parseFloat(item.radius)>=12),'AIO settings categories and controls use one rimmed surface per group: '+JSON.stringify(settingsSurfaces));
    assert.ok(settingsSurfaces.rows.every(item=>item&&item.image==='none'&&item.shadow==='none'&&item.border==='0px'),'individual rows remain flat inside the shared surface');
    const selectedSettings = settingsPage().locator('[data-ui="settings-tab"][data-name="interface"]');
    const settledSelectionColor = () => selectedSettings.evaluate(async el => {
      void getComputedStyle(el).backgroundColor;
      await Promise.allSettled(el.getAnimations().map(animation=>animation.finished));
      return getComputedStyle(el).backgroundColor;
    });
    const selectionColor = await settledSelectionColor();
    assert.ok(!['transparent', 'rgba(0, 0, 0, 0)'].includes(selectionColor), 'selected settings category has a subtle stable marker');
    await selectedSettings.hover();
    assert.equal(await settledSelectionColor(),selectionColor,'hover does not replace the selected category treatment');
    await capture('41-movies-settings-bounded');
    console.log('PASS: real Movies settings retain a240px index, bounded detail column and native titlebar clearance.');
    const aboutTab = settingsPage().locator('[data-ui="settings-tab"][data-name="about"]');
    await aboutTab.scrollIntoViewIfNeeded();
    await aboutTab.click();
    assert.equal(await settingsPage().locator('[data-ui="settings-tab"] > span').count(), 0, 'settings scroll does not leave a sliding rounded marker over other categories');
    await settingsPage().locator('[data-ui="settings-tab"][data-name="about"][data-state="active"]').waitFor();
    await settingsPage().locator('[data-ui="settings-panel"][data-name="about"]:visible').waitFor();
    assert.equal(await aboutTab.getAttribute('data-state'), 'active', 'selected category stays attached to its own row');
    await settingsPage().locator('[data-ui="settings-tab"][data-name="theme"]').click();
    assert.equal(await settingsPage().locator('[data-ui="settings-tab"] > span').count(), 0, 'selection remains static after scrolling between categories');
    console.log('PASS: Movies Settings category selection remains stable during sidebar scrolling.');

    for (const [destination, surface] of [['music', '.tsugi-music-root'], ['read', '.tsugi-read-root'], ['vault', '.tsugi-vault-root']]) {
      await sidebar().locator(`.tsugi-rail-media > button[data-name="${destination}"]`).click();
      await page.locator(surface + ':visible').first().waitFor();
      // Reload the saved Movies preference to exercise each destination from a
      // genuine connected movie session, independently of other workspaces' UI.
      await page.reload();
      await settingsPage().locator('[data-ui="settings-layout"]').waitFor();
    }
    console.log('PASS: the shared Movies media switch reaches Music, Read and Vault through desktop routing.');

    await page.setViewportSize({ width: 1100, height: 620 });
    const switcher = sidebar().locator('.tsugi-rail-media > button[data-name="music"]');
    await switcher.scrollIntoViewIfNeeded();
    const bounds = await switcher.boundingBox();
    await switcher.focus();
    await page.keyboard.press('Enter');
    await page.locator('.tsugi-music-root:visible').waitFor();
    await page.reload();
    await settingsPage().locator('[data-ui="settings-layout"]').waitFor();
    assert.ok(bounds.y >= 36 && bounds.y + bounds.height <= 620, 'Short windows can scroll to the footer below the drag strip');
    const accountControl = sidebar().locator('[data-name="account"]');
    await accountControl.scrollIntoViewIfNeeded();
    const accountBounds = await accountControl.boundingBox();
    assert.ok(accountBounds.y >= 36 && accountBounds.y + accountBounds.height <= 620, 'Short windows can also reach the account control');
    await noHorizontalOverflow('Short desktop settings');
    await capture('42-movies-settings-short');
    console.log('PASS: the shared sidebar preserves short-window account access and keyboard media switching.');

    await page.setViewportSize({width:1600,height:1000});
    washFixture = true;
    const assertServerPreviewCleared = async (stops) => {
      await page.waitForFunction(previousStops => {
        const root = document.documentElement;
        const background = document.querySelector('[data-ui="page-background"]');
        const wash = background?.querySelector('[data-ui="art-wash"]');
        const calls = window.__stremioFixture.mediaCalls;
        return !document.querySelector('.tsugi-video-shell,[data-ui="item-trailer"],[data-ui="hero-trailer"]') &&
          !root.hasAttribute('data-art-wash') && !root.hasAttribute('data-art-glass') && !root.hasAttribute('data-video-hole') &&
          !!background && !background.style.getPropertyValue('mask-image') && !background.style.getPropertyValue('-webkit-mask-image') &&
          (!wash || getComputedStyle(wash).display === 'none') &&
          calls.filter(m => m.type === 'player-stop').length > previousStops &&
          calls.filter(m => m.type === 'player-frame').at(-1)?.frame === null;
      }, stops);
    };
    for(const [destination,pane,spot] of [['anime','anime','item'],['standalone','home','hero']]){
      // Both settings layers deliberately allow the wash, so changing only the
      // router path or loading the standalone preferences cannot pass the test.
      await page.evaluate(({userId,spot})=>{
        const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('aiostreams-web-prefs:'+userId,{artBackground:'1',heroSeconds:'30'});
        put('tsugi-watch-display-prefs-v1',{artBackground:'1'});
        put('aiostreams-web-theme-art-glass',true);
        put('aiostreams-web-interface-trailers-hero',spot==='hero');
        put('aiostreams-web-interface-trailers-item',spot==='item');
        put('aiostreams-web-interface-trailers-cards',false);
      },{userId,spot});
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.reload();
      await sidebar().locator('[data-name="home"]').click();
      await home().locator('[data-slide="0"][data-details] [data-ui="hero-title"]').waitFor();
      if(spot==='item'){
        await home().locator('[data-slide="0"][data-details] [data-ui="hero-action"][data-name="info"]').click();
        await page.locator('[data-ui="item-page"] [data-ui="item-title"]').waitFor();
        await page.mouse.move(1590,5);
      }else{
        await home().locator('[data-ui="hero-dot"]').first().click();
      }
      // Wait for the real painted wash and the native trailer's cutout, not
      // simply for the idle timer or a placeholder trailer element.
      await page.waitForFunction(spot=>{
        const root=document.documentElement;
        const wash=document.querySelector('[data-ui="page-background"] [data-ui="art-wash"]');
        const background=document.querySelector('[data-ui="page-background"]');
        return !!document.querySelector('[data-ui="'+spot+'-trailer"]') &&
          root.hasAttribute('data-art-wash') && root.hasAttribute('data-art-glass') && root.hasAttribute('data-video-hole') &&
          !!background?.style.getPropertyValue('mask-image') &&
          !!wash && getComputedStyle(wash).display!=='none' && [...wash.querySelectorAll('canvas')].some(canvas=>getComputedStyle(canvas).visibility==='visible') &&
          window.__stremioFixture.mediaCalls.some(m=>m.type==='player-load'&&m.url==='https://fixture.googlevideo.com/trailer.mp4');
      },spot);
      const stops=await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='player-stop').length);
      await sidebar().locator('[data-name="streaming-hubs"]').click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.waitFor();
      // Only the first entry needs profile selection; the destination is
      // chosen explicitly from the shared streaming hubs screen.
      if(destination==='anime')await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 0 addons',exact:true}).click();
      const chooser=watch.locator('[data-ui="watch-hub-picker"]');
      await chooser.waitFor();
      await assertServerPreviewCleared(stops);
      await chooser.locator(`[data-watch-destination="${destination}"]`).click();
      await chooser.getByRole('button',{name:'Continue',exact:true}).click();
      const assertWatchDestination=async()=>{
        await watch.locator(`[data-watch-pane="${pane}"]`).waitFor();
        await watch.locator('[data-ui="watch-profile-badge"]').waitFor();
        assert.equal(await watch.locator('[data-ui="watch-profile-picker"]').count(),0,'confirmed Watch profile is not requested again');
        assert.equal(await watch.locator('[data-ui="watch-profile-badge"] .tsugi-rail-profile-copy > strong').innerText(),'Default');
        assert.equal(await watch.locator('.tsugi-watch-nav button[aria-pressed="true"]').count(),1);
        await page.waitForFunction(expected=>localStorage.getItem('tsugi-streaming-destination-v1')===JSON.stringify(expected)&&localStorage.getItem('tsugi-remembered-watch-profile-v1')==='1',pane);
      };
      await assertWatchDestination();
      await assertServerPreviewCleared(stops);
      if(screenshotDir)await capture('movies-hub-switch-'+spot+'-clean');
      await page.reload();
      await assertWatchDestination();
      assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(a=>a.kind==='profile-request'&&a.action.kind==='watch-setup-status')),'restored Watch destination still verifies native setup');
      // The selected Watch hub wins over a saved server on restart. Return
      // through the genuine hub chooser rather than mutating fixture storage.
      await watch.getByRole('button',{name:'Streaming hubs',exact:true}).click();
      await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="aio"]').click();
      await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
      await visibleShell().waitFor();
      await page.waitForFunction(()=>{
        const wash=document.querySelector('[data-ui="page-background"] [data-ui="art-wash"]');
        return document.documentElement.hasAttribute('data-art-wash') && !!wash &&
          getComputedStyle(wash).display!=='none' && [...wash.querySelectorAll('canvas')].some(canvas=>getComputedStyle(canvas).visibility==='visible');
      });
      await page.emulateMedia({reducedMotion:'reduce'});
      await sidebar().locator('[data-name="settings"]').click();
      await settingsPage().locator('[data-ui="settings-layout"]').waitFor();
      await page.waitForFunction(()=>localStorage.getItem('tsugi-streaming-destination-v1')==='"server"');
      await page.reload();
      await settingsPage().locator('[data-ui="settings-layout"]').waitFor();
      assert.equal(await watch.count(),0,'explicit server choice is also restored on restart');
    }
    console.log('PASS: Anime, standalone Watch and connected server choices survive restart; confirmed Watch profile is retained.');
    for(const id of ['stremio-import','nuvio-import']) assert.equal(await sidebar().locator(`[data-name="${id}"]`).count(),0);
    console.log('PASS: AIOStreams uses an explicit hub chooser; native hero/title previews and their artwork wash are cleared across hub switches, and the server wash returns only in its own workspace.');
    await page.setViewportSize({ width: 700, height: 820 });
    await page.locator('[data-ui="mobile-nav"]:visible').waitFor();
    await noHorizontalOverflow('Narrow Movies settings');
    const narrowHeader = await settingsPage().locator('[data-ui="page-body"] > :first-child').boundingBox();
    assert.ok(narrowHeader.y >= 60, 'Narrow Movies settings clear the native drag strip');
    await capture('43-movies-settings-narrow');
    const compactTheme = settingsPage().locator('[data-ui="settings-tab"][data-name="theme"]');
    const compactShortcuts = settingsPage().locator('[data-ui="settings-tab"][data-name="shortcuts"]');
    await compactTheme.focus();
    await page.keyboard.press('Tab');
    await page.waitForFunction(() => document.activeElement?.getAttribute('data-name') === 'shortcuts');
    await page.waitForFunction(() => {
      const row = document.activeElement;
      if (row?.getAttribute('data-name') !== 'shortcuts') return false;
      const rect = row.getBoundingClientRect();
      const dock = row.closest('[data-ui="shell"]').querySelector('[data-ui="mobile-nav"] > :first-child').getBoundingClientRect();
      return Math.min(dock.top, innerHeight) - rect.bottom >= 7 &&
        row.contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2));
    }, undefined, { timeout: 1500, polling: 50 }).catch(async error => {
      const details=await compactShortcuts.evaluate(row=>({top:row.getBoundingClientRect().top, scrollY:window.scrollY, focused:row===document.activeElement}));
      throw new Error('Compact Settings focus is not clear of the dock: '+JSON.stringify(details),{cause:error});
    });
    assert.equal(await compactShortcuts.evaluate(row => row.matches(':focus-visible')), true,
      'Tab keeps focus visible above the compact Settings dock');
    for (const width of [700, 440]) {
      await page.setViewportSize({ width, height: 820 });
      await compactTheme.focus();
      await page.keyboard.press('Tab');
      const corners = await compactShortcuts.evaluate(row => {
        const ring = getComputedStyle(row, '::after');
        const group = row.closest('[data-ui="settings-tab-group"]');
        const groupStyle = getComputedStyle(group);
        const groupRadius = parseFloat(groupStyle.borderEndEndRadius);
        const groupInset = parseFloat(groupStyle.paddingBlockEnd) + parseFloat(groupStyle.borderBlockEndWidth);
        const rowBox = row.getBoundingClientRect();
        const nav = row.closest('.tsugi-video-shell').querySelector('[data-ui="mobile-nav"] > .glass-surface');
        const tab = nav.querySelector('[data-name="account"]');
        const dock = nav.getBoundingClientRect();
        const you = tab.getBoundingClientRect();
        const dockInset = dock.right-you.right;
        return {
          ringGeometry:[ring.content,ring.borderBottomStyle,ring.borderBottomWidth,ring.top,ring.right,ring.bottom,ring.left,ring.borderEndEndRadius,groupRadius],
          focused:document.activeElement===row && row.matches(':focus-visible'),
          ringInside: ring.content !== 'none' && ring.borderBottomStyle === 'solid' &&
            parseFloat(ring.borderBottomWidth) >= 2 &&
            [ring.top,ring.right,ring.bottom,ring.left].every(edge => parseFloat(edge) >= 3) &&
            Math.abs(parseFloat(ring.borderEndEndRadius)+parseFloat(ring.bottom)+groupInset-groupRadius) <= 1,
          nextGroupGap:group.parentElement.nextElementSibling.getBoundingClientRect().top-rowBox.bottom,
          dockCentered:Math.abs(dock.left-(innerWidth-dock.right)) <= 1 && dock.left >= 12,
          safeBottom:innerHeight-dock.bottom,
          tabConcentric:dockInset >= 6 &&
            Math.abs(dockInset-(you.top-dock.top)) <= 1 &&
            Math.abs(dockInset-(dock.bottom-you.bottom)) <= 1 &&
            parseFloat(getComputedStyle(tab).borderEndEndRadius) >= you.height/2,
        };
      });
      assert.ok(corners.focused && corners.ringInside && corners.nextGroupGap >= 16,
        `AIO ${width}px: keyboard ring clears both corners and the next heading: ${JSON.stringify(corners)}`);
      assert.ok(corners.dockCentered && corners.safeBottom >= 12 && corners.tabConcentric,
        `AIO ${width}px: dock and active tab share a centered capsule with even insets: ${JSON.stringify(corners)}`);
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,`aio-settings-keyboard-clear-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({ width: 700, height: 820 });
    await settingsPage().locator('[data-ui="settings-tab"][data-name="interface"]').click();
    const compactInterface = settingsPage().locator('[data-ui="settings-panel"][data-name="interface"]:visible');
    const compactChoice = compactInterface.locator('.UI-Select__root').first();
    await compactChoice.waitFor();
    assert.ok(await compactChoice.evaluate(node => {
      const field = node.closest('.UI-BasicField__field');
      const label = field.querySelector('label');
      const value = node.getBoundingClientRect();
      return value.width >= field.getBoundingClientRect().width*.95 &&
        value.top >= label.getBoundingClientRect().bottom &&
        (getComputedStyle(node.querySelector('[data-ui-dropdown-indicator]')).backgroundImage.match(/radial-gradient/g) ?? []).length === 3;
    }), 'compact AIO keeps full-width choices beneath their labels with the same indicator');
    await noHorizontalOverflow('Compact Interface choices');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-interface-700.png'),animations:'disabled'});
    await compactChoice.focus();

    await page.keyboard.press('Space');
    await page.getByRole('listbox').waitFor();
    assert.ok(await page.getByRole('listbox').getByRole('option').count() > 1, 'select exposes real keyboard options');
    await page.keyboard.press('Escape');
    await page.getByRole('listbox').waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.matches('.UI-Select__root:focus-visible'));
    const focusStyle=await compactChoice.evaluate(node=>{
      const css=getComputedStyle(node);
      return {style:css.outlineStyle,width:css.outlineWidth,offset:css.outlineOffset};
    });
    assert.deepEqual(focusStyle,{style:'solid',width:'2px',offset:'-2px'},
      'keyboard focus uses one visible inset ring, not nested outlines');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-interface-focus-700.png'),animations:'disabled'});
    const finalChoice = compactInterface.locator('.UI-Select__root').last();
    await page.getByRole('listbox', {includeHidden:true}).waitFor({state:'detached'});
    await page.mouse.move(60, 610);
    await page.mouse.wheel(0, 1200);
    const lastRow = await finalChoice.evaluate(async node => {
      const deadline = performance.now() + 1000;
      // The compact route can still be settling after the select restores
      // focus. Measure the settled scroll and hit test, not the pre-paint frame.
      for (;;) {
        const choice = node.getBoundingClientRect();
        const dock = document.querySelector('[data-ui="mobile-nav"]').getBoundingClientRect();
        const clear = dock.top - choice.bottom;
        const clickable = node.contains(document.elementFromPoint(choice.left + choice.width/2, choice.top + choice.height/2));
        if ((clear >= 8 && clickable) || performance.now() >= deadline) return {clear,clickable};
        await new Promise(resolve => requestAnimationFrame(resolve));
      }
    });
    assert.ok(lastRow.clear >= 8 && lastRow.clickable, 'the final Interface choice scrolls clear of the mobile dock: '+JSON.stringify(lastRow));
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-settings-interface-scrolled-700.png'),animations:'disabled'});
    await finalChoice.click();
    await page.getByRole('listbox').waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('listbox').waitFor({state:'hidden'});
    await compactInterface.getByRole('button',{name:'Back',exact:true}).click();
    await settingsPage().getByRole('searchbox',{name:'Search settings'}).waitFor();
    console.log('PASS: connected Settings choices align at desktop width and stay keyboard- and pointer-accessible above the mobile dock at 700px.');

    await page.locator('[data-ui="mobile-nav"] button[aria-label="Account"]').click();
    const account = page.locator('[data-ui="account-menu"]');
    await account.waitFor();
    for (const id of ['music', 'read', 'vault', 'all-media', 'streaming-hubs']) assert.equal(await account.locator(`[data-name="${id}"]`).count(), 1, `Narrow Movies menu keeps ${id} accessible`);
    for(const id of ['discover','anime-hub','addon-library','stremio-import','nuvio-import']) assert.equal(await account.locator(`[data-name="${id}"]`).count(),0);
    await account.locator('[data-name="music"]').click();
    await page.locator('.tsugi-music-root:visible').waitFor();
    console.log('PASS: narrow Movies navigation retains all media destinations and opens Music.');

    await page.setViewportSize({width:2048,height:1124});
    await page.goto(`${origin}/?signed-out-fixture=1#/`);
    const entry = page.locator('[data-page="sign-in"][data-name="user-picker"]:visible');
    await entry.getByRole('heading',{name:"Who's watching?",exact:true}).waitFor();
    const panel = entry.locator('.tsugi-profile-desk-panel');
    assert.ok(await panel.evaluate(node=>getComputedStyle(node).backdropFilter.includes('blur') &&
      getComputedStyle(node.closest('[data-desk-wallpaper]'),'::before').backgroundImage.includes('home-ocean.jpg')));
    const profile = entry.getByRole('button',{name:'Original movie viewer',exact:true});
    const masthead = entry.locator('.tsugi-streaming-mast.tsugi-profile-mast');
    const navLabels = ['Tsugi Home','Tsugi updates','App settings'];
    const assertProfileWithoutTile = async () => {
      const styles = await profile.evaluate(button => {
        const surface = getComputedStyle(button);
        const focusFrame = getComputedStyle(button.querySelector('[data-focus-frame]'));
        const avatar = getComputedStyle(button.querySelector('[data-ui="avatar"]'));
        return { background:surface.backgroundColor, border:surface.borderTopWidth, outline:surface.outlineStyle, radius:focusFrame.borderTopLeftRadius, avatarRadius:avatar.borderTopLeftRadius };
      });
      assert.equal(styles.background,'rgba(0, 0, 0, 0)','profile has no background tile');
      assert.equal(styles.border,'0px','profile does not have a square frame');
      assert.equal(styles.outline,'none','profile never draws an outer outline');
      assert.equal(styles.radius,'30%','profile focus follows the rounded avatar');
      assert.equal(styles.avatarRadius,'30%','avatar uses the Watch rail proportions, not a circle');
    };
    const assertMasthead = async (width, compact=false) => {
      await masthead.waitFor();
      const bounds=[];
      for (const label of navLabels) {
        const button=masthead.getByRole('button',{name:label,exact:true});
        await button.waitFor();
        bounds.push(await button.boundingBox());
        assert.equal(await button.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)','header controls do not paint a tile at rest');
      }
      assert.ok(bounds.every(({x,y,width:w,height:h})=>x>=0&&y>=36&&w>=44&&h>=44&&x+w<=width),'masthead targets fit below the window buttons');
      assert.ok(bounds.slice(1).every((rect,i)=>rect.x>=bounds[i].x+bounds[i].width-0.5),'brand and utilities remain ordered without overlapping');
      assert.ok(bounds.every(rect=>Math.abs(rect.y-bounds[0].y)<1),'header controls share the same baseline');
      const crumbs=masthead.getByRole('navigation',{name:'Watch',exact:true});
      assert.equal(await crumbs.getByText('Watch',{exact:true}).textContent(),'Watch');
      assert.equal(await crumbs.locator('[aria-current="page"]').textContent(),'AIOStreams');
      assert.equal(await masthead.locator('.tsugi-brand-wordmark:visible').count(),1,'reuse the Streaming hubs wordmark, not the square logo');
      assert.equal(await page.locator('.tsugi-entry-media-nav:visible').count(),0,'do not render the old boxy navigation above the approved header');
      if (!compact) {
        assert.ok(await masthead.evaluate(node=>getComputedStyle(node).backdropFilter.includes('blur')),'header uses the Streaming hubs glass treatment');
        assert.equal(await masthead.getByRole('button',{name:'App settings',exact:true}).getByText('App settings',{exact:true}).isVisible(),true,'desktop keeps utility labels');
      }
    };
    await profile.waitFor();
    await entry.getByRole('button',{name:'Change server',exact:true}).waitFor();
    await assertProfileWithoutTile();
    await assertMasthead(2048);
    const settingsUtility=masthead.getByRole('button',{name:'App settings',exact:true});
    await settingsUtility.hover();
    assert.notEqual(await settingsUtility.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)','hover provides feedback without a persistent tile');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await profile.hover();
    await assertProfileWithoutTile();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ui="user-picker-user"] [data-focus-frame]')).translate==='0px -2px');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await profile.locator('[data-focus-frame]').evaluate(node=>getComputedStyle(node).translate),'none','reduced motion disables the hovered avatar lift');
    await page.mouse.move(8,160);
    await page.keyboard.press('Tab');
    await profile.focus();
    assert.ok(await profile.locator('[data-focus-frame]').evaluate(node=>getComputedStyle(node).outlineStyle==='solid' &&
      getComputedStyle(node).outlineWidth==='2px'),'keyboard focus follows the avatar rather than the old tile');
    await profile.evaluate(node=>node.blur());
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-profile-desk-2048.png'),animations:'disabled'});
    await page.setViewportSize({width:480,height:800});
    await noHorizontalOverflow('Compact AIO profile desk');
    await assertMasthead(480,true);
    await assertProfileWithoutTile();
    const compactButtons = await entry.locator('[data-ui="sign-in-links"] button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
    assert.ok(compactButtons.every(rect=>rect.width>=44&&rect.height>=44&&rect.right<=480),'compact sign-in buttons stay readable and reachable');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'aio-profile-desk-480.png'),animations:'disabled'});
    await page.setViewportSize({width:360,height:720});
    await noHorizontalOverflow('Narrow AIO profile desk');
    await assertMasthead(360,true);
    await page.setViewportSize({width:480,height:800});
    await masthead.getByRole('button',{name:'App settings',exact:true}).click();
    await page.locator('.tsugi-app-settings-dialog:visible').waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.tsugi-app-settings-dialog:visible').waitFor({state:'hidden'});
    await masthead.getByRole('button',{name:'Tsugi updates',exact:true}).click();
    await page.getByRole('region',{name:'Tsugi updates',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.locator('.tsugi-app-settings-dialog:visible').waitFor({state:'hidden'});
    await page.mouse.move(8,160);
    await profile.press('Enter');
    const selectedProfileForm=page.locator('[data-page="sign-in"][data-name="sign-in"]:visible');
    await selectedProfileForm.getByRole('heading',{name:'Original movie viewer',exact:true}).waitFor();
    await selectedProfileForm.locator('input[type="password"]').waitFor();
    await selectedProfileForm.getByRole('button',{name:'Back',exact:true}).click();
    await profile.waitFor();
    await entry.getByRole('button',{name:'Other profile',exact:true}).click();
    await page.locator('[data-page="sign-in"][data-name="sign-in"] input').first().waitFor();
    await page.getByRole('button',{name:'Back',exact:true}).click();
    await entry.getByRole('button',{name:'Quick Connect',exact:true}).click();
    await page.locator('[data-ui="quick-connect-code"]').getByText('654321',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Back',exact:true}).click();
    await entry.getByRole('heading',{name:"Who's watching?",exact:true}).waitFor();
    console.log('PASS: AIO sign-in reuses the Home wallpaper and the Streaming hubs masthead, profile avatars have no surrounding tile, and desktop/compact navigation, focus, manual sign-in and Quick Connect work.');
    assert.deepEqual([...unexpected], [], 'All fixture server requests are deliberate');
    assert.deepEqual(failures, [], 'Connected Movie routes and media switches raise no browser errors');
  } catch (error) {
    await capture('movies-layout-failure').catch(captureError=>console.warn('Could not capture Movies layout failure:',captureError.message));
    throw error;
  } finally {
    await page.close();
  }
}
