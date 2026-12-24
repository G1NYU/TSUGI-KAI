// Real Kai settings and server-backed catalogue cards. All media and profile
// data are synthetic; this exercises no external provider or account.
import assert from 'node:assert/strict';
import { readFile, mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyKaiEpisodeBadgesBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  const items=[
    {Id:'badge-count-833',Name:'Count fixture',UserData:{Played:false,UnplayedItemCount:833,PlaybackPositionTicks:0}},
    {Id:'badge-watched',Name:'Watched fixture',UserData:{Played:true,UnplayedItemCount:2}},
    {Id:'badge-progress',Name:'Progress fixture',UserData:{Played:false,UnplayedItemCount:24,PlaybackPositionTicks:600000000}},
    {Id:'badge-zero',Name:'No count fixture',UserData:{Played:false,UnplayedItemCount:0}},
  ].map(item=>({...item,Type:'Series',ProductionYear:2026,MediaType:'Video',RunTimeTicks:1200000000,ImageTags:{Primary:'fixture'},BackdropImageTags:['fixture']}));
  const user={Id:'badge-profile',Name:'Fixture',Configuration:{},Policy:{EnableUserPreferenceAccess:true}};
  const library={Id:'badge-library',Name:'Fixture shows',CollectionType:'tvshows'};
  for(const [width,height] of [[2048,1124],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    let prefs={}, writes=[];
    const base=origin+'/badge-api';
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/badge-api', put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');
        localStorage.setItem('tsugi-sidebar-v1',innerWidth>=1024?'expanded':'collapsed');
        put('aiostreams-web-servers',[{base,name:'Fixture',logo:null,lastUsed:1}]);put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'badge-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'badge-profile',DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,'badge-profile');
      }.toString()})();`});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        if(url.origin===origin&&!path.startsWith('/badge-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        const nodes=Items=>({Items,TotalRecordCount:Items.length,StartIndex:0});
        const json=data=>route.fulfill({json:data,headers:{'cache-control':'no-store'}});
        if(path.endsWith('/System/Info/Public'))return json({ServerName:'Fixture',Id:'badge-server',aiostreams:{features:{}}});
        if(path.endsWith('/Users/Me'))return json(user);
        if(path.endsWith('/UserViews'))return json(nodes([library]));
        if(path.includes('/DisplayPreferences/')){
          if(route.request().method()==='POST'){
            prefs=route.request().postDataJSON().CustomPrefs??{};writes.push({...prefs});
            return route.fulfill({status:204});
          }
          return json({CustomPrefs:prefs});
        }
        if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:art});
        if(path.endsWith('/Items'))return json(nodes(items));
        if(path.endsWith('/Items/badge-library'))return json(library);
        if(path.includes('/Items/'))return json(items.find(i=>path.endsWith('/'+i.Id))??{});
        if(path.endsWith('/Genres')||path.endsWith('/Resume')||path.endsWith('/NextUp'))return json(nodes([]));
        return json({});
      });
      await page.routeWebSocket(url=>url.pathname.startsWith('/badge-api/'),()=>{});
      await page.goto(origin+'/#/');
      const home=page.locator('[data-page="home"]:not([inert])');
      const shelf=home.locator('[data-row="view:badge-library"]');
      const count=shelf.locator('[data-ui="unwatched-count"]').filter({hasText:'833'});
      const card=name=>shelf.locator('[data-ui="poster-card"]').filter({has:page.getByText(name,{exact:true})});
      const independentlyPainted=async()=>{
        assert.equal(await card('Watched fixture').locator('[data-ui="unwatched-count"]').count(),0,'completed show must not display an unread count');
        await card('Watched fixture').locator('[data-ui="watched-badge"]').waitFor();
        await card('Progress fixture').locator('[data-ui="progress-bar"]').waitFor();
        assert.equal(await card('No count fixture').locator('[data-ui="unwatched-count"]').count(),0);
      };
      await card('Count fixture').waitFor();
      await independentlyPainted();
      assert.equal(await shelf.locator('[data-ui="unwatched-count"]').count(),0,'Kai catalogue defaults to clean posters without counts');
      const before=await card('Count fixture').locator('[data-ui="poster-card-image"]').boundingBox();
      assert.ok(writes.every(value=>value.tsugiShowUnwatchedCounts===undefined),'default hidden needs no explicit preference write');
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-unwatched-default-${width}.png`),animations:'disabled'});}
      // Direct settings route is also the destination of the normal settings tab.
      await page.evaluate(()=>location.hash='/settings?tab=browsing');
      const panel=page.locator('[data-ui="settings-panel"][data-name="browsing"]:visible');
      const toggle=panel.locator('[data-name="posters-and-grids"]').getByRole('switch',{name:'Unwatched episode counts'});
      await toggle.waitFor();
      assert.equal(await toggle.getAttribute('aria-checked'),'false');
      await toggle.scrollIntoViewIfNeeded();
      const row=await toggle.evaluate(el=>{const r=el.getBoundingClientRect();const field=el.closest('.UI-BasicField__field');const f=field.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,fieldLeft:f.left,fieldRight:f.right,fieldHeight:f.height,width:innerWidth};});
      assert.ok(row.left>=row.fieldLeft-1&&row.right<=row.fieldRight+1&&row.right<=width&&row.fieldHeight>=44,'switch is contained by its accessible row: '+JSON.stringify(row));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-unwatched-settings-${width}.png`),animations:'disabled'});
      await toggle.focus();await toggle.press('Space');
      assert.equal(await toggle.getAttribute('aria-checked'),'true');
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('aiostreams-web-prefs:badge-profile')||'{}').tsugiShowUnwatchedCounts==='1');
      for(let attempts=0;attempts<20&&!writes.some(value=>value.tsugiShowUnwatchedCounts==='1');attempts++)await new Promise(r=>setTimeout(r,100));
      assert.ok(writes.some(value=>value.tsugiShowUnwatchedCounts==='1'),'opt-in persists to this profile');
      await page.evaluate(()=>location.hash='/');
      await count.waitFor();await independentlyPainted();
      const after=await card('Count fixture').locator('[data-ui="poster-card-image"]').boundingBox();
      const badge=await count.boundingBox();
      assert.ok(after&&badge&&badge.x>=after.x&&badge.y>=after.y&&badge.x+badge.width<=after.x+after.width+1&&badge.y+badge.height<=after.y+after.height+1,'numeric badge stays fully on artwork when opted in');
      assert.ok(before&&after&&Math.abs(after.width-before.width)<=1&&Math.abs(after.height-before.height)<=1,'toggle does not change poster dimensions');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-unwatched-enabled-${width}.png`),animations:'disabled'});
      await page.reload();await count.waitFor();await independentlyPainted();
      await page.evaluate(()=>location.hash='/settings?tab=browsing');
      await toggle.waitFor();assert.equal(await toggle.getAttribute('aria-checked'),'true');
      await toggle.click();assert.equal(await toggle.getAttribute('aria-checked'),'false');
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('aiostreams-web-prefs:badge-profile')||'{}').tsugiShowUnwatchedCounts===undefined);
      for(let attempts=0;attempts<20&&prefs.tsugiShowUnwatchedCounts!==undefined;attempts++)await new Promise(r=>setTimeout(r,100));
      assert.equal(prefs.tsugiShowUnwatchedCounts,undefined,'return to default persists to this profile');
      await page.evaluate(()=>location.hash='/');
      await card('Count fixture').waitFor();await count.waitFor({state:'detached'});await independentlyPainted();
      await page.reload();await card('Count fixture').waitFor();await independentlyPainted();
      assert.equal(await shelf.locator('[data-ui="unwatched-count"]').count(),0,'disable survives reload');
      assert.deepEqual(errors,[]);
      console.log('PASS Kai unwatched episode badge preference',width,JSON.stringify({before,after,settingsRow:row}));
    } catch (error) {
      console.log('Kai badge fixture failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-unwatched-failure-${width}.png`)});
      throw error;
    } finally {await page.close();}
  }
}
