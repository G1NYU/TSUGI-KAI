import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchCollectionResultArrowsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},deviceScaleFactor:2,locale:'en-BE'});
  page.setDefaultTimeout(12000);
  try{
    const pictures=await Promise.all(['watch/desk-movies','watch/desk-aio','watch/desk-anime','shared/hero-train','shared/hero-neon','launch/world-video','stories/night-train']
      .map(asset=>readFile(new URL('../public/design/'+asset+'.webp',import.meta.url))));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='image.tmdb.org'){
        const hash=[...url.pathname].reduce((sum,c)=>sum+c.charCodeAt(0),0);
        return route.fulfill({contentType:'image/webp',body:pictures[hash%pictures.length]});
      }
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
      const f=window.__stremioFixture;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      if(!localStorage.getItem('tsugi-startup-area-v1'))localStorage.setItem('tsugi-startup-area-v1','"welcome"');
      f.boardFixture=true; f.homeProviderFixture=true;
      localStorage.removeItem('tsugi-watch-appearance-v1:1');
      localStorage.setItem('tsugi.landscape.local-only','true');
      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:null};
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{
        id:'fixture.combined',name:'Connected movie and series addon',version:'1.0.0',resources:['catalog','stream'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,
        catalogs:[{id:'films',name:'Addon catalogue that must stay off Home',mediaType:'movie',extras:[]}],
      }}];
      const host=window.aiostreamsApp,send=host.send.bind(host);
      host.send=message=>{
        const request=message.type==='stremio-request'?message.action:null;
        const action=request?.action;
        if(!((action?.kind==='tmdb-provider-catalog'&&action.provider==='hbo-max')
          ||(action?.kind==='tmdb-discovery-catalog'&&['trending','drama'].includes(action.collection))))return send(message);
        const {mediaType}=action, movie=mediaType==='movie', slug=action.provider??action.collection;
        const items=Array.from({length:20},(_,index)=>({mediaType,id:'tmdb:'+(movie?'movie':'tv')+':'+(83000+index),name:slug+' '+mediaType+' '+(index+1),
          poster:'https://image.tmdb.org/t/p/w500/'+slug+'-'+index+'.jpg',background:'https://image.tmdb.org/t/p/w1280/'+slug+'-'+index+'.jpg',releaseInfo:'2025'}));
        queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,
          data:{profileId:request.profileId,mediaType,provider:action.provider,region:action.region,collection:action.collection,items}}));
      };
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] button[data-profile-id="1"]').click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const group=id=>board.locator('[data-collection-group="'+id+'"]');
    const card=name=>board.locator('[data-collection-tile]').and(board.getByRole('button',{name,exact:true}));
    const opened=board.locator('[data-ui="watch-home-collection-panel"]');
    const capture=async (name,anchor)=>{
      if(!screenshotDir)return;
      await anchor.evaluate(el=>el.scrollIntoView({block:'start'}));
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('img:visible').evaluateAll(imgs=>Promise.allSettled(imgs.filter(img=>{
        const rect=img.getBoundingClientRect();return rect.bottom>0&&rect.top<innerHeight&&rect.right>0&&rect.left<innerWidth;
      }).map(img=>img.decode())));
      await page.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled'});
    };
    const close=()=>opened.getByRole('button',{name:'Close catalogue'}).click();
    const discover=group('discover-collections');
    const checkResultArrows=async()=>{
      const nav=opened.locator('[data-ui="media-row-nav"]');
      const previous=nav.getByRole('button',{name:'Previous',exact:true});
      const next=nav.getByRole('button',{name:'Next',exact:true});
      const poster=opened.locator('[data-ui="media-row-item"]');
      const geometry=()=>opened.evaluate(panel=>{
        const bounds=el=>{const r=el?.getBoundingClientRect();return r&&{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width};};
        const group=panel.closest('[data-collection-group]');
        const viewport=panel.querySelector('.UI-Carousel__content');
        const row=panel.querySelector('[data-ui="media-row"]');
        const slides=[...row.querySelectorAll('[data-ui="media-row-item"]')];
        return {screen:innerWidth,group:bounds(group),panel:bounds(panel),close:bounds(panel.querySelector('.tsugi-home-collection-close')),
          nav:bounds(row.querySelector('[data-ui="media-row-nav"]')),row:bounds(row),viewport:bounds(viewport),first:bounds(slides[0]),last:bounds(slides.at(-1)),count:slides.length};
      });
      // Open an overflow lane with real loaded result cards, not the launcher carousel.
      await page.setViewportSize({width:2048,height:1124});
      const expand=watch.getByRole('button',{name:'Expand sidebar',exact:true});
      if(await expand.isVisible())await expand.click();
      for(const width of [2048,390]) {
        await page.setViewportSize({width,height:width===2048?1124:900});
        if(width===390){
          const fold=watch.getByRole('button',{name:'Collapse sidebar',exact:true});
          if(await fold.isVisible())await fold.click();
          await watch.getByRole('button',{name:'Expand sidebar',exact:true}).waitFor();
          await page.waitForFunction(()=>document.querySelector('[data-collection-group]')?.getBoundingClientRect().left<125);
        }
        for(const name of ['HBO Max','Trending Movies','Drama']) {
          await card(name).press('Enter');
          await page.waitForFunction(()=>document.querySelectorAll('[data-ui="watch-home-collection-panel"] [data-ui="media-row-item"]').length===20);
          await opened.evaluate(el=>el.scrollIntoView({block:'start'}));
          const before=await geometry();
          await capture('standalone-arrows'+'-'+name.toLowerCase().replaceAll(' ','-')+'-'+width,opened);
          console.log('Result poster row geometry:',JSON.stringify({name,width,...before}));
          assert.ok(before.last.right>before.viewport.right+8,`${name} must overflow its contained viewport: ${JSON.stringify(before)}`);
          await nav.waitFor({state:'visible'});
          const actual=await geometry();
          assert.ok(actual.close.right<=actual.group.right+1&&actual.nav.right<=actual.group.right+1&&actual.nav.bottom<=actual.first.top+1,
            'close and working arrows remain above results inside shared content gutter: '+JSON.stringify(actual));
          // The shared history can reopen a row at its precise earlier
          // scroll offset, even just short of an edge. Reach the true start
          // with ordinary wheel input before checking its button state.
          if(await previous.isEnabled()){
            await opened.locator('.UI-Carousel__content').hover({position:{x:50,y:60}});
            await page.mouse.wheel(-25000,0);
          }
          await page.waitForFunction(()=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-nav"] button')?.disabled===true);
          assert.equal(await previous.isEnabled(),false,'Previous is unavailable at the start');
          const sizes=await nav.locator('button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect()));
          assert.ok(sizes.every(button=>button.width>=44&&button.height>=44),'both shared arrows have 44px targets');
          assert.equal(await next.isEnabled(),true,'Next is available for clipped posters');
          const left=await poster.first().evaluate(el=>el.getBoundingClientRect().left);
          await next.click();
          await page.waitForFunction(x=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-item"]').getBoundingClientRect().left<x-20,left);
          assert.equal(await previous.isEnabled(),true,'Previous enables after moving the result posters');
          if(name==='HBO Max'&&width===2048){
            await opened.locator('.UI-Carousel__content').hover({position:{x:60,y:70}});
            await page.mouse.wheel(25000,0);
            await page.waitForFunction(()=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-nav"] button:last-child')?.disabled===true);
            assert.equal(await previous.isEnabled(),true,'Previous is still available at the true end');
            await page.mouse.wheel(-25000,0);
            await page.waitForFunction(()=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-nav"] button')?.disabled===true);
            await next.click();
            await page.waitForFunction(x=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-item"]').getBoundingClientRect().left<x-20,left);
          }
          await previous.press('Enter');
          await page.waitForFunction(x=>Math.abs(document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-item"]').getBoundingClientRect().left-x)<=.25,left);
          await page.waitForFunction(()=>document.querySelector('[data-ui="watch-home-collection-panel"] [data-ui="media-row-nav"] button')?.disabled===true);
          await opened.getByRole('heading',{name,exact:true}).press('Escape');
          await opened.waitFor({state:'detached'});
          await page.waitForFunction(tile=>document.activeElement?.dataset.collectionTile===tile,await card(name).getAttribute('data-collection-tile'));
        }
      }
        await page.setViewportSize({width:2048,height:1124});
        await card('New Movies').press('Enter');
        await opened.getByRole('button',{name:'new movie 1',exact:true}).waitFor();
        assert.equal(await nav.count(),0,'no arrows on result rows that fit');
        await page.setViewportSize({width:390,height:900});
        await nav.waitFor({state:'visible'});
        assert.equal(await next.isEnabled(),true,'the same open row gains arrows after narrowing');
        await page.setViewportSize({width:2048,height:1124});
        await nav.waitFor({state:'detached'});
        await close();
    };
    await discover.waitFor();
    await checkResultArrows();
    console.log('PASS: shared result arrows move Discover, Streaming Services and Genres posters at desktop and compact widths, preserve return focus and disappear when the row fits.');
  }finally{await page.close();}
}
