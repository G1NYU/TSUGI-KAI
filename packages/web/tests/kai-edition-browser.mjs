import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertKaiBackgroundSeam, assertKaiEditorialBottomSeam } from './kai-background-seam-browser.mjs';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { chooseAnimeSection } from './anime-navigation-browser.mjs';
import { assertKaiCardMotion } from './kai-card-motion-browser.mjs';

// The shared rail deliberately dismisses hover tips on scroll. In a short
// viewport Playwright's implicit hover scroll can dispatch that event *after*
// pointerover. Complete the real scroll with the pointer outside the rail,
// wait for the exposed center to settle, then move the real pointer into it.
async function hoverKaiTasteKey(page,rail) {
  const taste=rail.locator('[data-name=taste]');
  await page.mouse.move(page.viewportSize().width/2,80);
  const center=await taste.evaluate(async button=>{
    const scroller=button.closest('.tsugi-rail-workspace');
    let lastScroll=performance.now();
    const onScroll=()=>{lastScroll=performance.now();};
    document.addEventListener('scroll',onScroll,true);
    try {
      button.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'});
      let previous=null,stable=0;
      const deadline=performance.now()+5000;
      while(performance.now()<deadline){
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const box=button.getBoundingClientRect();
        const x=box.left+box.width/2,y=box.top+box.height/2;
        const hit=document.elementFromPoint(x,y);
        const current=[x,y,scroller?.scrollTop??0];
        stable=previous&&current.every((value,index)=>Math.abs(value-previous[index])<0.25)?stable+1:0;
        previous=current;
        if(stable>=3&&performance.now()-lastScroll>=120&&hit&&button.contains(hit))return {x,y};
      }
      throw new Error('Your Taste keycap never became an exposed stable pointer target');
    } finally {document.removeEventListener('scroll',onScroll,true);}
  });
  await page.mouse.move(center.x,center.y);
  await page.locator('.tsugi-rail-tip').filter({hasText:'Your Taste'}).waitFor();
}

export async function verifyKaiEdition({browser,origin,installDesktopFixture,screenshotDir}) {
  const artwork=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  const homeArtwork=await readFile(new URL('../public/design/anime/art-neon.webp',import.meta.url));
  for (const width of [2048,1440,440]) {
    const page=await browser.newPage({viewport:{width,height:width===2048?1124:900},locale:'en-GB',reducedMotion:'reduce'});
    const neighbourRequests=[];
    try {
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi-sidebar-v1','expanded');
        // Test the card itself, not the optional delayed AIO preview overlay.
        localStorage.setItem('aiostreams-web-interface-card-previews','false');
        if(innerWidth<=440)localStorage.setItem('tsugi-kai-transparent-settings-v1','true');
        localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
        localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
        localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
        localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
        localStorage.setItem('aiostreams-web-prefs:fixture-user',JSON.stringify({artBackground:'1',heroSeconds:'30'}));
        const host=window.aiostreamsApp,send=host.send.bind(host),f=window.__stremioFixture;
        f.profiles[0].watchSetup={tmdbConnected:false,accountProvider:null};
        host.send=message=>{
          const scoped=message.action,action=scoped?.action;
          if(message.type!=='stremio-request'||action?.kind!=='tmdb-asian-drama') return send(message);
          const {originCountry,page}=action,profileId=scoped.profileId;
          f.calls.push(scoped);
          if(!f.profiles[0].watchSetup.tmdbConnected)return queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,data:null,error:'tmdb-auth'}));
          const item={id:'tmdb:tv:1234',mediaType:'series',originCountry,name:'Drama '+originCountry,originalLanguage:'ko',genreIds:[18],description:'Synthetic drama metadata witness',poster:'https://image.tmdb.org/t/p/w500/kai-proof.webp',background:'https://image.tmdb.org/t/p/w1280/kai-proof.webp',releaseInfo:'2026-03-15'};
          queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,data:{profileId,originCountry,page,items:[item],nextPage:null},error:null}));
        };
      }.toString()+')();'});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        const json=(data)=>route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
        if(url.origin===origin&&!path.startsWith('/fixture-api'))return route.continue();
        if(path.includes('/fixture-api')){
          if(path.endsWith('/Users/Me'))return json({Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}});
          if(path.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
          if(path.endsWith('/UserItems/Resume'))return json({Items:[{Id:'episode-anime-4',Type:'Episode',Name:'Exact anime chapter',SeriesName:'Kai AIO anime resume',SeriesId:'series-anime-1',SeasonId:'season-anime-1',ParentIndexNumber:1,IndexNumber:4,ProviderIds:{MyAnimeList:'1234'},ImageTags:{Primary:'resume-still'},RunTimeTicks:1200000000,UserData:{PlaybackPositionTicks:420000000}}],TotalRecordCount:1});

          if(path.includes('/Images/')){if(path.includes('movie-row-neighbour'))neighbourRequests.push({path,requestedWidth:url.searchParams.get('maxWidth')});return route.fulfill({contentType:'image/webp',body:path.includes('movie-home-wash')?homeArtwork:artwork});}
          if(path.endsWith('/UserViews'))return json({Items:[{Id:'movie-catalog',Name:'Fixture movies',Type:'CollectionFolder',CollectionType:'movies'}],TotalRecordCount:1});
          if(path.includes('/DisplayPreferences/'))return json({CustomPrefs:{saved:'1',artBackground:'1',heroSeconds:'30'}});
          if(path.endsWith('/Items')&&url.searchParams.get('ParentId')==='movie-catalog'){const Items=[{Id:'movie-home-wash',Name:'Distinct AIO home artwork',Type:'Movie',ImageTags:{Primary:'home-poster'},BackdropImageTags:['home-neon']}];if(width===2048&&url.searchParams.has('StartIndex'))Items.push({Id:'movie-row-neighbour',Name:'Neighbour artwork witness',Type:'Movie',ImageTags:{Primary:'neighbour-poster'},BackdropImageTags:['neighbour-backdrop']});return json({Items,TotalRecordCount:Items.length});}
          if(path.includes('/Views'))return json({Items:[],TotalRecordCount:0});
          if(path.endsWith('/Items')&&url.searchParams.get('Filters')==='IsPlayed')return json({Items:[{Id:'movie-taste-proof',Name:'Kai watched fixture',Type:'Movie',Genres:['Drama'],ImageTags:{Primary:'taste-fixture'},BackdropImageTags:['taste-fixture'],UserData:{Played:true,LastPlayedDate:'2026-12-24T11:00:00Z'},RunTimeTicks:1200000000}],TotalRecordCount:1});
          if(path.includes('/Items'))return json({Items:[],TotalRecordCount:0});
          return json({});
        }
        if(url.hostname==='api.tenrai.org')return json({data:[{mal_id:1234,title:'Kai anime fixture',type:'TV',rating:'PG-13 - Teens 13 or older',year:2026,score:8.7,airing:true,genres:[{name:'Action'}],images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/anime/7/1234.jpg'}}},{mal_id:1235,title:'Kai anime fixture two',type:'TV',rating:'PG-13 - Teens 13 or older',year:2026,score:8.4,airing:true,genres:[{name:'Action'}],images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/anime/7/1235.jpg'}}}],pagination:{has_next_page:false}});
        if(url.hostname==='api.tvmaze.com') {
          const year=new Date().getFullYear();
          const show={id:1234,name:'Kai series fixture',type:'Scripted',status:'Running',rating:{average:8.2},genres:['Drama'],externals:{imdb:'tt91234'},image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/90021.jpg'},premiered:`${year}-01-01`,language:'English',network:{country:{code:'US'}}};
          const global={...show,id:1235,name:'Kai global streaming fixture',rating:{average:8},externals:{imdb:'tt91235'},premiered:`${year}-01-02`,network:null,webChannel:{country:null}};
          const active={...show,id:1236,name:'Kai active UK fixture',rating:{average:9},externals:{imdb:'tt91236'},premiered:`${year-10}-01-01`,network:{country:{code:'GB'}}};
          const classic={...show,id:1237,name:'Kai classic Western fixture',status:'Ended',rating:{average:9.5},externals:{imdb:'tt91237'},premiered:`${year-20}-01-01`};
          const korean={...show,id:1238,name:'Kai Korean drama fixture',rating:{average:9.9},externals:{imdb:'tt91238'},premiered:`${year}-01-03`,language:'Korean',network:{country:{code:'KR'}}};
          const unrated={...show,id:1239,name:'Kai unrated new fixture',rating:{average:null},externals:{imdb:'tt91239'},premiered:`${year}-01-02`};
          if(path==='/shows')return json([classic,korean,active,unrated]);
          if(path==='/schedule/web')return json([{_embedded:{show:global}}]);
          return json(url.searchParams.get('country')==='US'?[{show}]:url.searchParams.get('country')==='GB'?[{show:active}]:[{show:korean}]);
        }
        if(['image.fixture.test','cdn.myanimelist.net','image.tmdb.org','static.tvmaze.com'].includes(url.hostname))return route.fulfill({contentType:'image/webp',body:path.includes('1235.jpg')?homeArtwork:artwork,headers:{'access-control-allow-origin':'*'}});
        return route.abort();
      });
      page.on('pageerror',error=>console.log('PAGE ERROR',error.message));
      await page.goto(origin);
      const rail=page.locator(width>=1024?'[data-ui="tsugi-desktop-rail"]:visible':'[data-ui="mobile-nav"]:visible').first();
      await rail.waitFor({timeout:20000});
      if(width>=1024&&screenshotDir){
        await page.locator('#splash').waitFor({state:'detached'});
        await page.locator('#root:not([data-arriving])').waitFor({state:'attached'});
        await page.locator('[data-ui="hero-title"]:visible').first().waitFor();
        await hoverKaiTasteKey(page,rail);
        await page.screenshot({path:join(screenshotDir,'kai-taste-sidebar-home-'+width+'.png'),animations:'disabled'});
        await page.mouse.move(width/2,80);
      }
      console.log('Rail',width,await rail.innerText(),await page.evaluate(()=>location.hash));
      await assertKaiCardMotion(page,page.locator('[data-row=resume] [data-ui=wide-card] button[data-focus=own]:visible').first(),'home-resume',screenshotDir);
      await assertKaiCardMotion(page,page.locator('[data-ui=home-rows] [data-ui=poster-card]:visible').first(),'home-poster',screenshotDir);
      const home=page.locator('[data-page="home"]:not([inert])'),trigger=home.locator('[data-ui="kai-home-appearance-trigger"]'),panel=page.locator('dialog.watch-panel[open]');
      await trigger.waitFor();const triggerBox=await trigger.boundingBox();assert.ok(triggerBox.width>=44&&triggerBox.height>=44&&triggerBox.y>=36&&triggerBox.x+triggerBox.width<=width-4,JSON.stringify(triggerBox));
      await trigger.click();await panel.waitFor();assert.equal(await panel.getByRole('switch',{name:'Show Stremio catalogues'}).count(),0);
      assert.equal(await panel.evaluate(el=>el.classList.contains('tsugi-settings-transparent')),width===440);
      // The material must be translucent in the ordinary (default) panel as
      // well as in opt-in transparent settings. Check the actual track, not
      // the surrounding card or a single manually enabled fixture.
      const material=locator=>locator.evaluate(el=>{const c=document.createElement('canvas');c.width=c.height=1;const ctx=c.getContext('2d');const style=getComputedStyle(el);ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);return {alpha:ctx.getImageData(0,0,1,1).data[3]/255,image:style.backgroundImage,fill:style.backgroundColor,opacity:style.opacity};});
      const sw=panel.getByRole('switch',{name:'Focused Card'});
      const off=await material(sw);assert.ok(off.alpha>.04&&off.alpha<.12&&off.image==='none'&&off.opacity==='1',JSON.stringify(off));
      // Witness actual compositing, rather than only testing the declared CSS:
      // change the real label background in a controlled fixture and sample an
      // interior track pixel away from the unchanged thumb.
      const witness=async checked=>{
        const label=sw.locator('..'),old=await label.getAttribute('style');
        const pngs=[];
        try {
          for(const fill of ['#1d405c','#74452e']){
            await label.evaluate((node,color)=>node.style.backgroundColor=color,fill);
            pngs.push((await sw.screenshot({animations:'disabled'})).toString('base64'));
          }
        }finally{await label.evaluate((node,style)=>style===null?node.removeAttribute('style'):node.setAttribute('style',style),old);}
        const pixels=await page.evaluate(async ({pngs,checked})=>Promise.all(pngs.map(async src=>{
          const im=new Image();im.src='data:image/png;base64,'+src;await im.decode();
          const c=document.createElement('canvas');c.width=im.width;c.height=im.height;
          const ctx=c.getContext('2d');ctx.drawImage(im,0,0);
          return [...ctx.getImageData(checked?Math.floor(im.width*.25):Math.floor(im.width*.75),Math.floor(im.height*.5),1,1).data];
        })),{pngs,checked});
        assert.ok(Math.abs(pixels[1][0]-pixels[0][0])>45,'background must remain visible through track: '+JSON.stringify(pixels));
        return pixels;
      };
      const offPixels=width===2048?await witness(false):undefined;
      await sw.check();await page.waitForTimeout(220);
      const on=await material(sw);assert.ok(on.alpha>.19&&on.alpha<.25&&on.image==='none'&&on.opacity==='1',JSON.stringify(on));
      const onPixels=width===2048?await witness(true):undefined;
      // The segmented controls in this same menu must not contain solid white pills.
      const activePill=panel.getByRole('group',{name:'Row card style'}).locator('.glide');
      const pill=await material(activePill);assert.ok(pill.alpha>.19&&pill.alpha<.25&&pill.image==='none',JSON.stringify(pill));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-home-appearance-translucent-on-${width}.png`),animations:'disabled'});
      await sw.uncheck();
      console.log('Kai appearance real control translucency',JSON.stringify({width,containerOptIn:width===440,off,on,pill,offPixels,onPixels}));
      const geometry=await panel.evaluate(el=>{const box=node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};const h=el.querySelector('.ph');return {panel:box(el),title:box(h.querySelector('h2')),close:box(h.querySelector('button')),search:box(h.querySelector('[data-tsugi-search]')),overflow:el.scrollWidth-el.clientWidth};});
      assert.ok(geometry.close.w>=44&&geometry.close.h>=44&&geometry.title.right+8<=geometry.close.x&&Math.abs(geometry.title.x-geometry.search.x)<=2&&geometry.search.y-geometry.close.bottom>=6&&geometry.panel.right<=width+1&&geometry.overflow<=1,JSON.stringify(geometry));
      console.log('Kai appearance dialog alignment',JSON.stringify({width,geometry}));
      const sample=panel.locator('.sample > div');const preview=await sample.evaluate(el=>({image:getComputedStyle(el).backgroundImage,width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height}));assert.match(preview.image,/\/design\/gradients\/appearance\.webp/);assert.ok(Math.abs(preview.width/preview.height-2/3)<.03,JSON.stringify(preview));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-home-appearance-menu-${width}.png`),animations:'disabled'});
      await panel.getByRole('group',{name:'Row card style'}).getByRole('button',{name:'TV',exact:true}).click();
      await panel.getByRole('slider',{name:'Poster size'}).press('End');await panel.getByRole('slider',{name:'Corner radius'}).press('End');await panel.getByRole('slider',{name:'Home headings'}).press('End');
      await panel.getByRole('group',{name:'Load effect'}).getByRole('button',{name:'Fade',exact:true}).click();await panel.getByRole('group',{name:'Quality'}).getByRole('button',{name:'Maximum',exact:true}).click();
      await panel.getByRole('switch',{name:'Focused Card'}).check();await panel.getByRole('switch',{name:'Poster dock magnification'}).check();
      await panel.getByRole('switch',{name:'Expanding Cards'}).check();assert.notEqual(await page.evaluate(()=>localStorage.getItem('aiostreams-web-interface-card-previews')),'false');
      await panel.getByRole('switch',{name:'Expanding Cards'}).uncheck();
      await panel.getByRole('slider',{name:'Player title'}).press('End');await panel.getByRole('switch',{name:'Series name first'}).uncheck();
      await panel.getByRole('button',{name:'Close settings'}).click();await panel.waitFor({state:'hidden'});
      const card=home.locator('[data-row="view:movie-catalog"] [data-ui="poster-card"]').first();await card.waitFor();
      const frame=card.locator('[data-ui="poster-card-image"]');await page.waitForFunction(()=>document.querySelector('[data-row="view:movie-catalog"] [data-ui="poster-card"]')?.getAttribute('data-shape')==='landscape');
      const metrics=await frame.evaluate(el=>({r:el.getBoundingClientRect().width/el.getBoundingClientRect().height,radius:getComputedStyle(el).borderRadius,width:el.getBoundingClientRect().width}));assert.ok(Math.abs(metrics.r-16/9)<.02,JSON.stringify(metrics));assert.equal(metrics.radius,'40px');
      assert.equal(await home.locator('[data-row="view:movie-catalog"] [data-ui="media-row-title"]').evaluate(el=>getComputedStyle(el).fontSize),'32px');
      const rows=home.locator('[data-kai-home-appearance]');assert.equal(await rows.getAttribute('data-effect'),'1');assert.equal(await rows.getAttribute('data-size'),'4');assert.equal(await rows.getAttribute('data-focus-cards'),'true');assert.equal(await rows.getAttribute('data-dock'),'true');
      if(width===2048){
        const neighbour=home.locator('[data-row="view:movie-catalog"] [data-ui="poster-card"]').nth(1);await neighbour.waitFor();await card.scrollIntoViewIfNeeded();
        await page.emulateMedia({reducedMotion:'no-preference'});await card.hover();await page.waitForTimeout(300);
        const motion=await neighbour.evaluate(el=>{const s=getComputedStyle(el.closest('[data-ui="media-row-item"]'));return {opacity:s.opacity,scale:s.scale};});
        assert.ok(Number(motion.opacity)<.6&&Number(motion.scale)>1,JSON.stringify(motion));
        await frame.locator('[data-ui="artwork"]:is(.opacity-100,[data-artwork-loaded="true"])').waitFor();assert.equal(await frame.locator('[data-ui="artwork"]:is(.opacity-100,[data-artwork-loaded="true"])').evaluate(el=>getComputedStyle(el).animationName),'watch-fade');
        await neighbour.locator('[data-ui="artwork"]:is(.opacity-100,[data-artwork-loaded="true"])').waitFor();assert.ok(neighbourRequests.some(r=>r.path.includes('/Backdrop/')&&r.requestedWidth===null),JSON.stringify(neighbourRequests));
        await page.mouse.move(2,2);await page.emulateMedia({reducedMotion:'reduce'});
        console.log('Kai actual neighbour focus/dock, artwork fade and original-quality request',JSON.stringify({motion,neighbourRequests}));
      }
      const prefs=await page.evaluate(()=>Object.keys(localStorage).filter(key=>key.startsWith('tsugi-watch-appearance-v1:kai:')).map(key=>JSON.parse(localStorage.getItem(key))));assert.ok(prefs.some(v=>v.tv&&v.quality===2&&v.player===40&&!v.series));
      if(screenshotDir){await card.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,`kai-home-appearance-tv-${width}.png`),animations:'disabled'});}
      await page.reload();await trigger.waitFor();await card.waitFor();assert.equal(await card.getAttribute('data-shape'),'landscape');assert.equal(await frame.evaluate(el=>getComputedStyle(el).borderRadius),'40px');
      await trigger.click();await panel.waitFor();await panel.getByRole('button',{name:'Reset appearance'}).click();await panel.getByRole('switch',{name:'Expanding Cards'}).uncheck();await panel.getByRole('button',{name:'Close settings'}).click();await panel.waitFor({state:'hidden'});await card.waitFor();assert.equal(await card.getAttribute('data-shape'),'poster');
      console.log('Kai real appearance controls',JSON.stringify({width,triggerBox,metrics,persisted:true,reset:true}));
      assert.equal(await page.locator('[data-page="direct-watch"]').count(),0);
      assert.equal(await rail.locator('[data-name="streaming-hubs"]').count(),0);
      for(const [id,pane,content] of [['anime','anime','Kai anime fixture'],['discover','discover','Kai series fixture'],['asian-drama','drama','Drama KR']]){
        // Start every editorial visit from a genuinely painted, unrelated AIO
        // hero. Merely checking a page opened without a prior wash misses the bug.
        await rail.locator('[data-name="home"]').click();
        await page.locator('[data-ui="hero-title"]:visible').filter({hasText:'Distinct AIO home artwork'}).waitFor();
        await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash')&&[...document.querySelectorAll('[data-ui="art-wash"] canvas')].some(node=>getComputedStyle(node).visibility==='visible'));
        let item=rail.locator('[data-name="'+id+'"]');
        if(width<1024 && id!=='discover'){await rail.getByRole('button',{name:'Account'}).click();item=page.locator('[data-ui="account-menu"] [data-name="'+id+'"]');}
        if(width<1024 && id==='discover')item=rail.getByRole('button',{name:'Discover'});
        console.log('Opening',width,id,await item.count());
        await item.click({timeout:10000});
        const active=page.locator('[data-kai-pane="'+pane+'"]:visible');
        await active.waitFor();
        const backdrop=await page.evaluate(()=>{
          const root=document.documentElement;
          const background=document.querySelector('[data-ui="page-background"]');
          const layer=background?.querySelector('[data-ui="art-wash"]');
          const reference=document.createElement('span');
          reference.style.backgroundColor='var(--tsugi-canvas)';root.append(reference);
          const canvas=getComputedStyle(reference).backgroundColor;reference.remove();
          return {root:root.hasAttribute('data-art-wash'),wash:layer&&getComputedStyle(layer).display,background:background&&getComputedStyle(background).backgroundColor,canvas};
        });
        assert.deepEqual(backdrop,{root:false,wash:'none',background:backdrop.canvas,canvas:backdrop.canvas},'editorial route must suppress only the unrelated AIO artwork and match its own hero fade');
        if(pane==='drama'){
          await active.getByLabel('TMDB v3 API key').waitFor();
          await active.getByLabel('TMDB v3 API key').fill('00000000000000000000000000000000');
          await active.getByRole('button',{name:'Validate and save key'}).click();
          await page.waitForFunction(()=>window.__stremioFixture.profiles[0].watchSetup.tmdbConnected);
        }
        await (pane==='anime'?active.getByRole('heading',{name:/Kai anime fixture/}).first():active.getByText(content,{exact:true}).first()).waitFor({timeout:25000});
        if(width>=1024)assert.equal(await item.getAttribute('aria-current'),'page');
        assert.equal(await page.locator('[data-page="direct-watch"]').count(),0);
        const box=await active.boundingBox();
        assert.ok(box.width<=width,'page must fit viewport');
        const hero=active.locator({anime:'.tsugi-anime-hero',discover:'.tsugi-discover-hero',drama:'.tsugi-drama-premiere'}[pane]);
        const art=await hero.boundingBox();
        const railEdge=width>=1024?await rail.evaluate(el=>el.getBoundingClientRect().right):0;
        assert.ok(Math.abs(art.x)<=2,`hero leading edge ${art.x} must align viewport behind rail ${railEdge}`);
        assert.ok(Math.abs(art.x+art.width-width)<=2,`hero right edge ${art.x+art.width} must align viewport ${width}`);
        assert.ok(Math.abs(art.y)<=2,`hero top ${art.y} must align workspace`);
        const navOrCopy=active.locator({anime:'.tsugi-anime-nav',discover:'.tsugi-discover-intro',drama:'.tsugi-drama-jump'}[pane]).first();
        assert.ok((await navOrCopy.boundingBox()).y>=36,"hero controls must clear title strip");
        if(pane==='drama'&&width<1024){
          const navBox=await navOrCopy.boundingBox();
          const toolsBox=await active.locator('.kai-drama-tools').boundingBox();
          assert.ok(navBox.width>=width-34,'compact drama jump nav must occupy its row');
          assert.ok(toolsBox.y>=navBox.y+navBox.height-1,'compact metadata tools must not overlap jump nav');
        }
        console.log('Hero edges',width,pane,JSON.stringify({art,railEdge}));
        const metrics=await active.evaluate(node=>({scroll:node.scrollWidth,client:node.clientWidth,left:node.getBoundingClientRect().left,right:node.getBoundingClientRect().right}));
        assert.ok(metrics.right<=width+1,'editorial right gutter must not overflow');
        console.log('Geometry',width,pane,JSON.stringify(metrics));
        await active.evaluate(async node=>{const imgs=[...node.querySelectorAll('img')].filter(el=>el.getBoundingClientRect().top<innerHeight);await Promise.race([Promise.all(imgs.map(el=>el.decode().catch(()=>{}))),new Promise(resolve=>setTimeout(resolve,1500))]);});
        if(pane==='discover'){
          // The full-screen hero must not be treated as a shelf card even
          // when the artwork itself, rather than a CTA, is the pointer target.
          const feature=hero.locator(':scope > .tsugi-discover-feature');
          const hit=feature.locator('.tsugi-discover-feature-hit');
          const stable=()=>feature.evaluate(el=>({translate:getComputedStyle(el).translate,scale:getComputedStyle(el).scale,transform:getComputedStyle(el).transform,art:getComputedStyle(el.querySelector('.tsugi-discover-art img')).transform}));
          const rest={translate:'none',scale:'none',transform:'none',art:'none'};
          await page.emulateMedia({reducedMotion:'no-preference'});
          await hit.hover();await page.waitForTimeout(300);
          assert.deepEqual(await stable(),rest,'hero never lifts or zooms on hover');
          await page.mouse.down();await page.waitForTimeout(150);
          assert.deepEqual(await stable(),rest,'hero never depresses as a card');
          await page.mouse.move(2,2);await page.mouse.up();
          await page.keyboard.press('Tab');await hit.focus();await page.waitForTimeout(300);
          assert.deepEqual(await stable(),rest,'hero never moves on keyboard focus');
          await hit.blur();await page.emulateMedia({reducedMotion:'reduce'});
          assert.deepEqual(await hero.boundingBox(),art,'hero bounds remain unchanged');
        }
        if(pane==='drama'){
          const controls=active.locator('.kai-drama-tools');
          const favourites=controls.getByRole('button',{name:'AIO favourites',exact:true});
          const settings=controls.getByRole('button',{name:'TMDB metadata settings',exact:true});
          for(const [button,label] of [[favourites,'AIO favourites'],[settings,'TMDB metadata settings']]){
            assert.equal((await button.textContent()).trim(),'');assert.equal(await button.locator('svg').count(),1);
            assert.equal(await button.getAttribute('title'),label);
            const rect=await button.boundingBox();assert.ok(rect.width>=44&&rect.height>=44&&rect.x>=0&&rect.x+rect.width<=width+1);
          }
          const a=await favourites.boundingBox(),b=await settings.boundingBox();assert.ok(Math.abs(a.y-b.y)<1&&b.x-a.x-a.width>=7,'aligned icon tools with gap');
        }
        const heroShot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-'+pane+'-'+width+'.png'):undefined,animations:'disabled'});
        await assertKaiBackgroundSeam(page,heroShot,railEdge,'Kai '+pane+' '+width);
        await assertKaiEditorialBottomSeam(page,heroShot,art.y+art.height,'Kai '+pane+' '+width);
        console.log('PASS Kai editorial backdrop isolation',JSON.stringify({width,pane,backdrop}));
        console.log('PASS',width,pane,'visible',box);
        const motionTarget=active.locator({anime:'.tsugi-anime-rank-card:visible',discover:'.tsugi-discover-tile-main:visible',drama:'.tsugi-drama-landscape:visible'}[pane]).first();
        await assertKaiCardMotion(page,motionTarget,pane,screenshotDir);
        if(pane==='discover'){
          const catalogue=active.locator('[data-ui="watch-discover-catalogue"]');
          const cards=catalogue.locator('.tsugi-discover-tile-main');
          const names=()=>cards.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label')));
          const expected=['Kai series fixture','Kai global streaming fixture','Kai active UK fixture','Kai unrated new fixture','Kai classic Western fixture','Kai Korean drama fixture'];
          assert.deepEqual(await names(),expected,'default order puts recent US/global titles above older and Korean titles without filtering them out');
          await catalogue.locator('[data-ui="watch-catalogue-heading"]').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-discover-western-catalogue-'+width+'.png'),animations:'disabled'});
          const sort=active.getByRole('combobox',{name:'Sort series',exact:true});
          const status=active.getByRole('combobox',{name:'Series status',exact:true});
          await sort.selectOption('rating');
          assert.deepEqual(await names(),['Kai Korean drama fixture','Kai classic Western fixture','Kai active UK fixture','Kai series fixture','Kai global streaming fixture','Kai unrated new fixture'],'explicit rating ignores editorial preference');
          await sort.selectOption('newest');
          assert.equal((await names())[0],'Kai Korean drama fixture','explicit chronology remains unrestricted');
          await sort.selectOption('provider');
          await status.selectOption('Ended');
          assert.deepEqual(await names(),['Kai classic Western fixture'],'status filtering remains exact');
          await status.selectOption('all');
          await catalogue.getByRole('button',{name:'Korean dramas',exact:true}).click();
          assert.deepEqual(await names(),['Kai Korean drama fixture'],'explicit Korean genre remains available');
          await catalogue.getByRole('button',{name:'Clear filters',exact:true}).click();
          assert.deepEqual(await names(),expected,'clearing filters restores the same editorial order');
          if(width<1024&&await rail.getAttribute('data-away')){
            await rail.getByRole('button',{name:'Discover'}).focus();
            await rail.locator('xpath=self::*[not(@data-away)]').waitFor();
          }
          console.log('PASS Kai Western catalogue default, explicit ordering, status, Korean selection and reset',width);
        }
        if(pane==='anime'){
          const resumed=active.locator('[data-ui="kai-anime-resume"]').getByRole('button',{name:/Kai AIO anime resume/});
          await resumed.waitFor();
          const strip=resumed.locator('.tsugi-anime-air-strip');
          await strip.scrollIntoViewIfNeeded();
          await strip.locator('[data-ui="artwork"]:is(img,canvas)').first().waitFor();
          await page.waitForFunction(()=>{
            const art=document.querySelector('[data-kai-pane="anime"] [data-ui="kai-anime-resume"] .tsugi-anime-air-strip [data-ui="artwork"]');
            return art instanceof HTMLImageElement?art.complete&&art.naturalWidth>0:art instanceof HTMLCanvasElement&&art.width>0&&art.height>0&&art.getContext('2d').getImageData(Math.floor(art.width/2),Math.floor(art.height/2),1,1).data[3]>0;
          });
          const contained=()=>strip.evaluate(el=>{const row=el.closest('.tsugi-anime-resume-row'),r=row.getBoundingClientRect(),s=el.getBoundingClientRect();return {position:getComputedStyle(row).position,isolation:getComputedStyle(row).isolation,overflow:getComputedStyle(row).overflow,inside:el.offsetParent===row&&s.left>=r.left-1&&s.right<=r.right+1&&s.top>=r.top-1&&s.bottom<=r.bottom+1};});
          assert.deepEqual(await contained(),{position:'relative',isolation:'isolate',overflow:'hidden',inside:true});
          const feature=await hero.getAttribute('data-feature-id');
          await hero.getByRole('button',{name:'Next featured title'}).click();
          await page.waitForFunction(old=>document.querySelector('[data-kai-pane="anime"] .tsugi-anime-hero')?.getAttribute('data-feature-id')!==old,feature);
          assert.deepEqual(await contained(),{position:'relative',isolation:'isolate',overflow:'hidden',inside:true});
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-anime-rotated-contained-'+width+'.png'),animations:'disabled'});
          await resumed.click();
          await page.waitForURL(/#\/item\/series-anime-1\?season=season-anime-1&episode=episode-anime-4&pick=episode-anime-4/);
          await page.goBack();await active.waitFor();
          await active.getByRole('button',{name:'AIO favourites',exact:true}).click();
          await page.waitForURL(/#\/favourites/);
          await page.goBack();await active.waitFor();
          await chooseAnimeSection(active.locator('.tsugi-anime-nav'),'Seasonal');
          await active.getByText('Season lineup',{exact:true}).waitFor();
          await chooseAnimeSection(active.locator('.tsugi-anime-nav'),'Schedule');
          await active.getByRole('heading',{name:'Airing schedule',exact:true}).waitFor();
          await active.getByRole('combobox',{name:'Broadcast day',exact:true}).waitFor();
          await active.getByRole('button',{name:'Overview',exact:true}).click();
          await active.locator('.tsugi-anime-hero').waitFor();
          if(width<1024&&await rail.getAttribute('data-away')){
            // The dock intentionally hides on scroll; its keyboard-focus
            // contract also reveals it without changing route or state.
            await rail.getByRole('button',{name:'Discover'}).focus();
            await rail.locator('xpath=self::*[not(@data-away)]').waitFor();
          }
        }
      }
      const drama=page.locator('[data-kai-pane="drama"]:visible');
      assert.equal(await drama.getByRole('button',{name:'My drama list'}).count(),0);
      await drama.getByRole('button',{name:'TMDB metadata settings',exact:true}).click();
      await drama.locator('[data-ui="kai-drama-metadata"]').waitFor();
      await drama.getByRole('button',{name:'Back to Asian Drama',exact:true}).click();
      await drama.getByRole('button',{name:'AIO favourites',exact:true}).waitFor();
      await drama.getByRole('button',{name:'View episodes'}).first().click();
      await page.waitForURL(/#\/search\?q=Drama/);
      const calls=await page.evaluate(()=>window.__stremioFixture.calls);
      assert.ok(!calls.some(c=>['stream','catalog','watch-history'].includes(c.action?.kind)));
      console.log('PASS',width,'AIO search handoff; old Watch shell, catalogue/history/playback not mounted');
      await page.keyboard.press('Escape');
      await page.locator('dialog[data-aio-search]').waitFor({state:'hidden'});
      if(width>=1024){
        const tasteNav=rail.locator('[data-name=taste]');
        const playlistNav=rail.locator('[data-name=playlists]');
        const downloadNav=rail.locator('[data-name=downloads]');
        assert.equal(await tasteNav.locator('svg[data-tsugi-icon=TasteKey]').count(),1);
        assert.equal(await rail.locator('[data-name=favourites] svg[data-tsugi-icon=Heart]').count(),1);
        const [tasteBounds,playlistBounds,downloadBounds]=await Promise.all([tasteNav.boundingBox(),playlistNav.boundingBox(),downloadNav.boundingBox()]);
        assert.ok(tasteBounds&&playlistBounds&&downloadBounds&&tasteBounds.y>playlistBounds.y&&tasteBounds.y<downloadBounds.y,'Your Taste sits between Playlists and Downloads');
        assert.ok(Math.abs(tasteBounds.x-playlistBounds.x)<=1&&Math.abs(tasteBounds.width-playlistBounds.width)<=1&&Math.abs(tasteBounds.height-playlistBounds.height)<=1,'Your Taste shares the rail geometry');
        await hoverKaiTasteKey(page,rail);
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-taste-sidebar-'+width+'.png'),animations:'disabled'});
        await tasteNav.focus();
        await page.keyboard.press('Enter');
      } else {
        await rail.getByRole('button',{name:'Account'}).click();
        const tasteNav=page.locator('[data-ui="account-menu"] [data-name=taste]');
        assert.equal(await tasteNav.locator('svg[data-tsugi-icon=TasteKey]').count(),1);
        await tasteNav.click();
      }
      const taste=page.locator('[data-kai-pane=taste]:visible');
      await taste.getByText('Kai watched fixture',{exact:true}).first().waitFor({timeout:20000});
      assert.equal(await taste.locator('[data-ui="taste-crt-monitor"]').count(),1);
      assert.ok(!await page.evaluate(()=>window.__stremioFixture.calls.some(c=>['watch-history','meta','mal-anime-list'].includes(c.action?.kind))));
      const hero=taste.locator('[data-taste-bleed]');
      const heroBounds=await hero.boundingBox();
      const railEdge=width>=1024?await rail.evaluate(el=>el.getBoundingClientRect().right):0;
      const mast=await hero.locator('.tsugi-taste-hero-masthead').boundingBox();
      assert.ok(Math.abs(heroBounds.x)<=2&&Math.abs(heroBounds.x+heroBounds.width-width)<=2&&Math.abs(heroBounds.y)<=2,JSON.stringify({heroBounds,railEdge,width}));
      assert.ok(mast.y>=36&&Math.abs(mast.x-railEdge-(width>=1024?32:16))<=2,'Taste title clears native chrome and retains foreground gutter');
      await hero.locator('.tsugi-taste-hero-art img').first().evaluate(img=>img.decode());
      console.log('Kai Taste hero edges',JSON.stringify({width,heroBounds,railEdge,mast}));
      const tasteShot=await page.screenshot({path:screenshotDir?join(screenshotDir,'kai-taste-'+width+'.png'):undefined,animations:'disabled'});
      await assertKaiBackgroundSeam(page,tasteShot,railEdge,'Kai Taste '+width);
      console.log('PASS',width,'AIO Taste history without native Watch history calls');
      // The boundary is route-specific, not a persisted preference rewrite.
      // A hard navigation must work even before any home wash has been painted.
      await page.goto(origin+'/#/kai/anime');
      await page.reload();
      await page.locator('[data-kai-pane="anime"]:visible .tsugi-anime-hero').waitFor();
      assert.equal(await page.locator('html').getAttribute('data-art-wash'),null);
      assert.equal(await page.locator('[data-ui="art-wash"]').evaluate(node=>getComputedStyle(node).display),'none');
      await page.evaluate(()=>location.hash='/');
      await page.locator('[data-ui="hero-title"]:visible').filter({hasText:'Distinct AIO home artwork'}).waitFor();
      await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash')&&[...document.querySelectorAll('[data-ui="art-wash"] canvas')].some(node=>getComputedStyle(node).visibility==='visible'));
      console.log('PASS',width,'direct Kai editorial route stays isolated; the existing AIO artwork preference returns on Home');
    } catch (error) { console.log('Snapshot at failure',width,await page.evaluate(()=>({hash:location.hash,title:document.title,body:document.body.innerText.slice(0,2000),shell:document.querySelector('[data-ui=\x22shell\x22]')?.getAttribute('data-navigation')}))); if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-failure-'+width+'.png')}); throw error; } finally {await page.close();}
  }
}

/** Existing AIO/Jellyfin UI receiving already-imported server state. No account or real addon. */
export async function verifyKaiImportedWatchRows({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  const resumed={Id:'movie-resume-100',Type:'Movie',Name:'Imported resume fixture',ProductionYear:2026,RunTimeTicks:1200000000,UserData:{PlaybackPositionTicks:420000000,Played:false,LastPlayedDate:'2026-12-24T11:00:00Z'}};
  const next={Id:'episode-next-304',Type:'Episode',Name:'The exact next fixture',SeriesName:'Imported series fixture',SeriesId:'series-300',SeasonId:'season-303',ParentIndexNumber:3,IndexNumber:4,RunTimeTicks:1440000000,UserData:{PlaybackPositionTicks:0,Played:false}};
  const requested=[];
  try {
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
      const base=location.origin+'/fixture-api';
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"auto"');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
      localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
      localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
      localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
    }.toString()+')();'});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),path=url.pathname;
      const json=(data)=>route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
      if(url.origin===origin&&!path.startsWith('/fixture-api'))return route.continue();
      if(path.includes('/fixture-api')){
        requested.push({path,search:url.search});
        if(path.endsWith('/Users/Me'))return json({Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}});
        if(path.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
        if(path.endsWith('/UserItems/Resume'))return json({Items:[resumed],TotalRecordCount:1});
        if(path.endsWith('/Shows/NextUp'))return json({Items:[next],TotalRecordCount:1});
        if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:art});
        if(path.endsWith('/Items/movie-resume-100'))return json(resumed);
        if(path.endsWith('/Items/episode-next-304'))return json(next);
        if(path.endsWith('/Items/series-300'))return json({Id:'series-300',Type:'Series',Name:'Imported series fixture'});
        if(path.includes('/Views')||path.includes('/Items'))return json({Items:[],TotalRecordCount:0});
        return json({});
      }
      return route.abort();
    });
    await page.goto(origin);
    const resume=page.locator('[data-row="resume"] [data-ui="wide-card"]').filter({hasText:'Imported resume fixture'});
    const nextCard=page.locator('[data-row="next-up"] [data-ui="wide-card"],[data-row="resume"] [data-ui="wide-card"]').filter({hasText:'Imported series fixture'});
    await resume.waitFor({timeout:20000});
    await nextCard.waitFor({timeout:10000});
    assert.equal(await resume.getAttribute('data-in-progress'),'true');
    assert.match(await nextCard.innerText(),/S03 E04|S03E04|3.*4/);
    assert.match(await nextCard.innerText(),/The exact next fixture/);
    const calls=requested.filter(x=>x.path.endsWith('/UserItems/Resume')||x.path.endsWith('/Shows/NextUp'));
    assert.ok(calls.some(x=>x.path.endsWith('/UserItems/Resume')));
    assert.ok(calls.some(x=>x.path.endsWith('/Shows/NextUp')&&new URLSearchParams(x.search).get('EnableResumable')==='false'));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-imported-watch-rows-1440.png'),animations:'disabled'});
    await nextCard.getByRole('button').first().click();
    // Handoff must target the exact server episode identity, not text search.
    await page.waitForFunction(()=>location.hash.includes('/item/series-300')&&location.hash.includes('episode=episode-next-304'),{},{timeout:10000});
    console.log('PASS watch-state fixture: stored resume visible as in-progress; next episode retained S03E04 identity via',await page.evaluate(()=>location.hash));
  } finally {await page.close();}
}

/** Actual Kai server identity, favourite action and retained release calendar. */
export async function verifyKaiEditorialCalendar({browser,origin,installDesktopFixture,screenshotDir}) {
  const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  const homeArtwork=await readFile(new URL('../public/design/anime/art-neon.webp',import.meta.url));
  for(const width of [2560,2048,440]){
    const page=await browser.newPage({viewport:{width,height:width===2560?1440:900},locale:'en-GB',reducedMotion:'reduce'});
    const writes=[];
    const saved=new Set();
    const personal={SeriesPrimaryImageTag:'kai-calendar-fixture',Id:'episode-calendar-1',Type:'Episode',Name:'Saved episode release',SeriesName:'My saved series',SeriesId:'series-calendar',SeasonId:'season-calendar',ParentIndexNumber:2,IndexNumber:4,PremiereDate:new Date().toISOString(),UserData:{Played:false}};
    const futureDate=new Date();futureDate.setDate(futureDate.getDate()+20);
    const laterDate=new Date();laterDate.setDate(laterDate.getDate()+31);
    const future={...personal,Id:'episode-calendar-2',IndexNumber:5,Name:'Upcoming beyond this month',PremiereDate:futureDate.toISOString()};
    const later={...personal,Id:'episode-calendar-3',IndexNumber:6,Name:'Outside 30 days',PremiereDate:laterDate.toISOString()};
    const exact={Id:'exact-series',Type:'Series',Name:'Public exact fixture',ProviderIds:{Imdb:'tt991234'},UserData:{IsFavorite:false}};
    const wrong={...exact,Id:'wrong-series',ProviderIds:{Imdb:'tt991999'}};
    const ambiguous={Id:'ambiguity-a',Type:'Series',Name:'Public ambiguous fixture',ProviderIds:{Imdb:'tt992345'}};
    try {
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('aiokai-desktop-player-theme-v1','"matte"');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-sidebar-v1','expanded');
        localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
        localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
        localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
        localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
        localStorage.setItem('aiostreams-web-prefs:fixture-user',JSON.stringify({artBackground:'1',heroSeconds:'30'}));
      }.toString()+')();'});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname,params=url.searchParams;
        const json=data=>route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
        if(url.origin===origin&&!path.startsWith('/fixture-api'))return route.continue();
        if(path.includes('/fixture-api')){
          if(path.endsWith('/Users/Me'))return json({Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}});
          if(path.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
          if(path.includes('/UserFavoriteItems/')){
            const id=path.split('/').at(-1),method=route.request().method();
            writes.push({id,method});
            if(method==='POST')saved.add(id);if(method==='DELETE')saved.delete(id);
            return json({});
          }
          if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:path.includes('movie-home-wash')?homeArtwork:art,headers:{'access-control-allow-origin':'*'}});
          if(path.endsWith('/UserViews'))return json({Items:[{Id:'movie-catalog',Name:'Fixture movies',Type:'CollectionFolder',CollectionType:'movies'}],TotalRecordCount:1});
          if(path.includes('/DisplayPreferences/'))return json({CustomPrefs:{saved:'1',artBackground:'1',heroSeconds:'30'}});
          if(path.endsWith('/Items')&&params.get('ParentId')==='movie-catalog')return json({Items:[{Id:'movie-home-wash',Name:'Distinct AIO home artwork',Type:'Movie',ImageTags:{Primary:'home-poster'},BackdropImageTags:['home-neon']}],TotalRecordCount:1});
          if(path.endsWith('/Items')&&params.has('MinPremiereDate')){
            const items=[personal,future,later].filter(item=>item.PremiereDate>=params.get('MinPremiereDate')&&item.PremiereDate<=params.get('MaxPremiereDate'));return json({Items:items,TotalRecordCount:items.length});
          }
          if(path.endsWith('/Items')&&params.get('Filters')==='IsFavorite')return json({Items:saved.has(exact.Id)?[{...exact,UserData:{IsFavorite:true}}]:[],TotalRecordCount:saved.size});
          if(path.endsWith('/Items')&&params.get('SearchTerm')?.includes('Public exact'))return json({Items:[wrong,{...exact,UserData:{IsFavorite:saved.has(exact.Id)}}],TotalRecordCount:2});
          if(path.endsWith('/Items')&&params.get('SearchTerm')?.includes('Public ambiguous'))return json({Items:[ambiguous,{...ambiguous,Id:'ambiguity-b'}],TotalRecordCount:2});
          if(path.endsWith('/Items')&&params.get('Ids')===exact.Id)return json({Items:[exact],TotalRecordCount:1});
          if(path.endsWith('/Items/'+exact.Id))return json(exact);
          if(path.includes('/Views')||path.includes('/Items')||path.includes('/Shows'))return json({Items:[],TotalRecordCount:0});
          return json({});
        }
        if(url.hostname==='api.tvmaze.com'){
          const row=(id,name,imdb)=>({id,season:2,number:4,name:'Public airing episode',airtime:'20:00',runtime:42,show:{id,name,type:'Scripted',genres:['Drama'],externals:{imdb},network:{name:'Fixture channel',country:{code:'US',timezone:'America/New_York'}},image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/90021.jpg'}}});
          return json([row(1234,'Public exact fixture','tt991234'),row(2345,'Public ambiguous fixture','tt992345')]);
        }
        if(url.hostname==='static.tvmaze.com')return route.fulfill({contentType:'image/webp',body:art,headers:{'access-control-allow-origin':'*'}});
        return route.abort();
      });
      await page.goto(origin);
      const rail=page.locator(width>=1024?'[data-ui="tsugi-desktop-rail"]:visible':'[data-ui="mobile-nav"]:visible').first();
      await rail.waitFor({timeout:20000});
      await page.locator('[data-ui="hero-title"]:visible').filter({hasText:'Distinct AIO home artwork'}).waitFor();
      await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash')&&[...document.querySelectorAll('[data-ui="art-wash"] canvas')].some(node=>getComputedStyle(node).visibility==='visible'));
      if(width>=1024)await rail.locator('[data-name="calendar"]').click();
      else{
        const calendarButton=rail.locator('[data-name="calendar"]');
        if(await calendarButton.isVisible())await calendarButton.click();
        else{await rail.getByRole('button',{name:'Account'}).click();await page.locator('[data-ui="account-menu"] [data-name="calendar"]').click();}
      }
      const heading=page.locator('[data-ui="kai-personal-calendar-title"]');
      const publicReleases=page.locator('[data-ui="kai-public-releases"]');
      await heading.waitFor();await publicReleases.waitFor();
      await page.waitForFunction(()=>document.documentElement.hasAttribute('data-art-wash')&&[...document.querySelectorAll('[data-ui="art-wash"] canvas')].some(node=>getComputedStyle(node).visibility==='visible'));
      const entry=page.locator('[data-ui="kai-personal-releases"] a[data-ui="release-calendar-card"]:visible').filter({hasText:'My saved series'}).first();
      await entry.waitFor();
      assert.equal(await entry.getAttribute('href'),'#/item/series-calendar?season=season-calendar&episode=episode-calendar-1');
      assert.equal(await page.locator('[data-ui="calendar-grid"]:visible, [data-ui="calendar-agenda"]:visible').count(),0,'no month grid in default release view');
      const personalShelf=page.locator('[data-ui="kai-personal-releases"]');
      await personalShelf.getByText('S02E05 · Upcoming beyond this month',{exact:true}).waitFor();
      assert.equal(await personalShelf.getByText('S02E06 · Outside 30 days',{exact:true}).count(),0);

      const geometry=await personalShelf.evaluate(el=>{
        const rect=el.getBoundingClientRect(),card=el.querySelector('[data-ui="calendar-entry"]').getBoundingClientRect(),pub=document.querySelector('[data-ui="kai-public-releases"]').getBoundingClientRect();
        return {height:rect.height,cardHeight:card.height,publicGap:Math.round(pub.top-rect.bottom),overflow:document.documentElement.scrollWidth>innerWidth};
      });
      assert.ok(geometry.height<260 && geometry.cardHeight<=155 && geometry.publicGap<80,JSON.stringify(geometry));
      assert.equal(geometry.overflow,false);
      await page.getByRole('group',{name:'Calendar',exact:true}).getByRole('button',{name:'Calendar',exact:true}).click();
      await page.locator(width>=768?'[data-ui="calendar-grid"]:visible':'[data-ui="calendar-agenda"]:visible').waitFor();
      const originalMonth=await page.locator('[data-ui="calendar-month"]').innerText();
      await page.getByRole('button',{name:'Next month'}).click();
      await page.waitForFunction(original=>!document.querySelector('[data-ui="calendar-month"]')?.textContent?.includes(original),originalMonth);
      await page.locator('[data-ui="calendar-today"]').click();
      await page.waitForFunction(original=>document.querySelector('[data-ui="calendar-month"]')?.textContent?.includes(original),originalMonth);
      await page.getByRole('group',{name:'Calendar',exact:true}).getByRole('button',{name:'Upcoming',exact:true}).click();
      await entry.waitFor();
      console.log('PASS',width,'compact personal release geometry; optional month/agenda and next/Today navigation:',geometry);

      assert.ok(await heading.evaluate(el=>!!(el.compareDocumentPosition(document.querySelector('[data-ui="kai-public-releases"]'))&Node.DOCUMENT_POSITION_FOLLOWING)),'server-owned personal calendar precedes public rows');
      assert.deepEqual(await publicReleases.locator('[data-ui="series-discovery-feed"]').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-feed'))),['broadcast-us','broadcast-kr','broadcast-jp','broadcast-gb','streaming-today','streaming-tomorrow']);
      assert.equal(await publicReleases.locator('[data-ui="personal-airing-calendar"]').count(),0,'no native Watch calendar or permanent loading placeholder');
      const publicCard=publicReleases.locator('[data-ui="release-calendar-card"]').filter({hasText:'Public exact fixture'}).first();
      await publicCard.waitFor({timeout:25000});
      const publicButton=publicCard.getByRole('button',{name:'View series: Public exact fixture',exact:true});
      const cardMaterial=locator=>locator.evaluate(el=>{
        const style=getComputedStyle(el),canvas=document.createElement('canvas');
        canvas.width=canvas.height=1;
        const ctx=canvas.getContext('2d');
        ctx.fillStyle=style.backgroundColor;
        ctx.fillRect(0,0,1,1);
        const alpha=ctx.getImageData(0,0,1,1).data[3]/255;
        const {height,width}=el.getBoundingClientRect();
        return {alpha,background:style.backgroundColor,filter:style.backdropFilter,image:style.backgroundImage,height,width};
      });
      const publicMaterial=await cardMaterial(publicButton),personalMaterial=await cardMaterial(entry);
      for(const material of [publicMaterial,personalMaterial]){
        assert.ok(material.alpha>0.3&&material.alpha<0.7,JSON.stringify(material));
        assert.equal(material.filter,'none','no per-card backdrop filter');
        assert.ok(material.image.startsWith('linear-gradient(')&&!material.image.includes('url('),'shared AIO sheen, no grain');
      }
      assert.equal(publicMaterial.background,personalMaterial.background,'personal and public releases share material');
      assert.ok(Math.abs(publicMaterial.height-personalMaterial.height)<1);
      assert.ok(Math.abs(publicMaterial.width-personalMaterial.width)<1);
      await publicCard.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-release-calendar-public-'+width+'.png'),animations:'disabled'});
      await heading.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-release-calendar-personal-'+width+'.png'),animations:'disabled'});
      await publicCard.getByRole('button',{name:'Save to AIO favourites',exact:true}).click();
      await publicCard.getByRole('button',{name:'Remove from AIO favourites',exact:true}).waitFor();
      assert.deepEqual(writes,[{id:exact.Id,method:'POST'}]);
      await publicCard.getByRole('button',{name:'Remove from AIO favourites',exact:true}).click();
      await publicCard.getByRole('button',{name:'Save to AIO favourites',exact:true}).waitFor();
      assert.deepEqual(writes,[{id:exact.Id,method:'POST'},{id:exact.Id,method:'DELETE'}]);
      await publicButton.click();
      await page.waitForURL(/#\/item\/exact-series/);
      await page.goBack();await publicReleases.waitFor();
      const ambiguousCard=publicReleases.locator('[data-ui="release-calendar-card"]').filter({hasText:'Public ambiguous fixture'}).first();
      await ambiguousCard.getByRole('button',{name:'View series: Public ambiguous fixture',exact:true}).click();
      await page.waitForURL(/#\/search\?q=Public%20ambiguous%20fixture/);
      assert.ok(!await page.evaluate(()=>window.__stremioFixture.calls.some(c=>['stream','catalog','watch-history','meta','mal-anime-list'].includes(c.action?.kind))));
      // Exercise visual states after the original pointer workflow. On
      // compact screens keyboard focus can move the carousel's scroll snap.
      await page.goBack();await publicReleases.waitFor();await publicButton.waitFor();
      await publicButton.scrollIntoViewIfNeeded();
      await publicButton.hover();
      const hovered=await cardMaterial(publicButton);
      assert.ok(hovered.alpha>publicMaterial.alpha&&hovered.alpha<1,JSON.stringify(hovered));
      assert.equal(hovered.height,publicMaterial.height,'hover does not resize cards');
      await page.mouse.move(0,0);
      await publicButton.focus();
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await publicButton.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'),'keyboard focus remains visible');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-release-calendar-focus-'+width+'.png'),animations:'disabled'});
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
      await page.evaluate(()=>document.documentElement.removeAttribute('data-art-glass'));
      assert.ok((await cardMaterial(publicButton)).alpha<.7,'Kai release cards remain glass with OS reduced transparency');
      assert.ok((await cardMaterial(entry)).alpha<.7,'personal cards share glass without changing preferences');
      await publicButton.scrollIntoViewIfNeeded();
      const previousPaint=await publicReleases.evaluate(el=>el.style.backgroundColor);
      const sample=async colour=>{
        await publicReleases.evaluate((el,c)=>el.style.backgroundColor=c,colour);
        const png=await publicButton.screenshot({animations:'disabled'});
        return page.evaluate(async data=>{
          const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
          const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
          return [...ctx.getImageData(img.width-14,Math.floor(img.height*.57),1,1).data].slice(0,3);
        },png.toString('base64'));
      };
      try {
        const cool=await sample('#102030'),warm=await sample('#704a26');
        const delta=warm[0]-cool[0];
        assert.ok(delta>=25&&delta<=75,'actual Kai glass should transmit the underlying artwork: '+JSON.stringify({cool,warm,delta}));
        console.log('PASS Kai glass painted transmission',width,{cool,warm,delta});
      } finally {await publicReleases.evaluate((el,c)=>el.style.backgroundColor=c,previousPaint);}
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-release-calendar-reduced-'+width+'.png'),animations:'disabled'});
      // Explicit Glass panels preference takes precedence over the OS
      // transparency preference, just as on Kai search and stream selectors.
      await page.evaluate(()=>document.documentElement.setAttribute('data-art-glass','frosted'));
      assert.ok((await cardMaterial(publicButton)).alpha<1,'explicit glass preference retains translucency');
      assert.ok((await cardMaterial(entry)).alpha<1,'explicit glass preference also applies to personal releases');
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'forced-colors',value:'active'}]});
      assert.equal((await cardMaterial(publicButton)).alpha,1,'opaque forced-colors fallback');
      assert.equal((await cardMaterial(publicButton)).image,'none','forced-colors suppresses sheen');
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
      await cdp.detach();
      await page.evaluate(()=>document.documentElement.removeAttribute('data-art-glass'));
      await publicButton.blur();
      console.log('PASS',width,'shared Kai calendar glass:',{publicMaterial,personalMaterial,hovered});
      console.log('PASS',width,'Kai personal calendar exact episode ID precedes US/KR/JP/GB/public schedules; exact-only AIO save/remove; ambiguous title opens search; no native Watch writes.');
    }catch(error){if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-calendar-failure-'+width+'.png')});throw error;}
    finally{await page.close();}
  }
}
