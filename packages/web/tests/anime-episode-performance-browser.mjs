import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyAnimeEpisodePerformanceBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'no-preference'});
  const baseline=process.env.TSUGI_ANIME_EPISODE_BASELINE==='1';
  const starts=[];
  const now=()=>Date.now();
  let scheduleFinished=0,brokenPosterRequests=0;
  // Browser-process metrics add an independent explanation for rAF stalls;
  // use the same counters on baseline and repaired renderer.
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Performance.enable');
  const metricsNow=async()=>Object.fromEntries((await cdp.send('Performance.getMetrics')).metrics.map(({name,value})=>[name,value]));
  try {
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true;f.detailControlsFixture=true;f.episodePerfFixture=true;
      const source=(sourceId,name,resources,catalogs=[])=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs}});
      f.profiles[0].sources=[source(101,'Anime catalogue',['catalog','meta'],[{id:'anime',mediaType:'series',name:'Trending anime',extras:[{name:'search',required:false,options:[],optionsLimit:null}]}]),source(102,'Streams',['stream']),source(103,'Metadata',['meta'])];
      f.profiles[0].history=[2,60].map(episode=>({
        progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:'+episode,title:'Fixture anime series',episodeTitle:'Fixture episode '+episode,positionMs:120000,durationMs:120000,completed:true},updatedAt:Date.now(),
      }));
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"video"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"anime"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      window.__perfArtworkObservers={posters:0,episodes:0};
      const Native=ResizeObserver;
      window.ResizeObserver=class extends Native{
        observe(el,...args){
          if(el.closest('.tsugi-anime-public [data-ui="poster-card-image"]'))window.__perfArtworkObservers.posters++;
          if(el.closest('.tsugi-watch-episode-art'))window.__perfArtworkObservers.episodes++;
          return super.observe(el,...args);
        }
      };
    }.toString()+')();'});
    const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tenrai.org'){
        const film=url.searchParams.get('type')==='movie',upcoming=url.pathname.endsWith('/seasons/upcoming'),daily=url.pathname.includes('/schedules'),popular=url.searchParams.has('filter');
        const kind=film?'films':upcoming?'upcoming':daily?'daily':popular?'popular':'airing';
        starts.push({kind,time:now()});
        console.log('ANIME_PROVIDER_FIXTURE '+kind+' '+url.pathname);
        // Deliberately slow independent feed: a normal transient provider delay,
        // not an artificial delay added to production, isolates head-of-line blocking.
        if(daily){await new Promise(r=>setTimeout(r,7000));scheduleFinished=now();}
        const offset={airing:1000,daily:2000,popular:3000,films:4000,upcoming:5000}[kind];
        const data=Array.from({length:25},(_,i)=>({mal_id:60000+offset+i,title:kind+' fixture '+(i+1),type:film?'Movie':'TV',rating:'PG-13 - Teens 13 or older',score:8.5,images:{jpg:{image_url:`https://cdn.myanimelist.net/images/anime/7/${60000+offset+i}.jpg`}},synopsis:'Deterministic artwork fixture.',year:2026,airing:true,genres:[{name:'Drama'}]}));
        if(film)data[0].images.webp={large_image_url:'https://cdn.myanimelist.net/images/anime/7/missing-fixture.webp'};
        return route.fulfill({headers,json:{data,pagination:{has_next_page:false}}});
      }
      if(url.pathname.endsWith('/missing-fixture.webp')){brokenPosterRequests++;return route.fulfill({status:404,headers});}
      if(['cdn.myanimelist.net','image.tmdb.org','images.metahub.space'].includes(url.hostname))
        return route.fulfill({headers,contentType:'image/webp',body:art});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const anime=page.locator('.tsugi-anime-public');
    const shelf=title=>anime.locator('[data-ui="media-row"]').filter({has:page.getByRole('heading',{name:title,exact:true})});
    const films=shelf('Anime films'),upcoming=shelf('Upcoming season');
    await films.locator('[data-ui="poster-card-image"]').first().waitFor({timeout:30000});
    const filmsAt=now();
    await upcoming.locator('[data-ui="poster-card-image"]').first().waitFor({timeout:30000});
    const upcomingAt=now();
    const relative=starts.map(({kind,time})=>({kind,ms:time-starts[0].time}));
    console.log('ANIME_FEED_TIMELINE '+JSON.stringify({starts:relative,filmsReady:filmsAt-starts[0].time,upcomingReady:upcomingAt-starts[0].time,dailyFinished:scheduleFinished?scheduleFinished-starts[0].time:null}));
    if(!baseline){
      assert.ok(scheduleFinished===0||filmsAt<scheduleFinished,'slow schedule no longer holds the films shelf');
      for(let i=1;i<relative.length;i++)assert.ok(relative[i].ms-relative[i-1].ms>=1050,'provider network starts stay paced');
    }
    const sweep=async target=>target.evaluate(async node=>{
      let scroller=node.parentElement;
      while(scroller&&!(scroller.scrollHeight>scroller.clientHeight+30&&/auto|scroll/.test(getComputedStyle(scroller).overflowY)))scroller=scroller.parentElement;
      const root=scroller||document.scrollingElement,original=root.scrollTop;
      const initial=node.getBoundingClientRect().top+root.scrollTop;
      const intervals=[];const drifts=[];let last=performance.now();
      for(let i=0;i<42;i++){
        root.scrollTop=original+(i<21?i:41-i)*90;
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const stamp=performance.now();intervals.push(stamp-last);last=stamp;
        drifts.push(Math.abs(node.getBoundingClientRect().top+root.scrollTop-initial));
      }
      root.scrollTop=original;
      intervals.sort((a,b)=>a-b);
      return {p95FrameMs:intervals[Math.floor(intervals.length*.95)],maxFrameMs:intervals.at(-1),maxAnchorDriftPx:Math.max(...drifts),scrollCapacity:root.scrollHeight-root.clientHeight};
    });
    const measuredSweep=async target=>{
      const before=await metricsNow(),scroll=await sweep(target),after=await metricsNow();
      return {...scroll,engine:Object.fromEntries(['LayoutCount','RecalcStyleCount','LayoutDuration','RecalcStyleDuration','ScriptDuration','TaskDuration'].map(name=>[name,Math.round((after[name]-before[name])*(name.endsWith('Duration')?1000:1))]))};
    };
    for(const width of [2048,390]){
      await page.setViewportSize({width,height:width===2048?1124:844});
      await page.waitForTimeout(250);
      await films.scrollIntoViewIfNeeded();
      await page.waitForFunction(()=>{
        const card=document.querySelector('.tsugi-anime-public [data-ui="media-row"] [data-ui="poster-card-image"]');
        const art=card?.querySelector('[data-ui="artwork"]');
        if(!art||Number(getComputedStyle(art).opacity)<.98)return false;
        return art instanceof HTMLImageElement?art.complete&&art.naturalWidth>0:art instanceof HTMLCanvasElement&&art.width>0&&art.height>0;
      },undefined,{timeout:10000});
      await page.waitForTimeout(700);
      const metrics=await measuredSweep(films);
      const image=await films.locator('[data-ui="poster-card-image"]').first().evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,imgs:el.querySelectorAll('img').length,canvases:el.querySelectorAll('canvas').length}));
      console.log('ANIME_SCROLL '+JSON.stringify({width,...metrics,image,observers:await page.evaluate(()=>window.__perfArtworkObservers)}));
      if(!baseline){
        assert.ok(metrics.scrollCapacity>100&&metrics.maxAnchorDriftPx<=2,'scrolling preserves poster row anchor');
        assert.ok(image.imgs===1&&image.canvases===0,'poster uses fixed-source image renderer');
      }
      await films.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${baseline?'before':'after'}-anime-films-${width}.png`),animations:'disabled'});
    }
    assert.ok(brokenPosterRequests>0,'failed preferred artwork was really requested; the valid same-title fallback remains visible');
    await page.setViewportSize({width:2048,height:1124});
    await page.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search anime',exact:true}).click();
    const search=page.getByRole('dialog',{name:'Search titles',exact:true});
    await search.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('Fixture anime series');
    await search.locator('[data-search-kind="series"]').getByRole('button',{name:'Fixture anime series',exact:true}).click();
    const detail=page.locator('[data-ui="watch-item-details"]'),list=detail.locator('.tsugi-watch-episode-list');
    const rows=list.locator('[data-video-id]');
    await list.locator('[data-video-id="tt90002:1:120"]').waitFor({state:'attached'});
    assert.equal(await rows.count(),120);
    await rows.first().getByText('Reviewed TMDB fixture title',{exact:true}).waitFor();
    assert.ok(await rows.nth(1).getByText('Episode two',{exact:true}).isVisible(),'duplicate TMDB episode numbers retain the provider title, not an arbitrary duplicate');
    for(const width of [2048,390]){
      await page.setViewportSize({width,height:width===2048?1124:844});
      await page.waitForTimeout(250);
      await rows.first().scrollIntoViewIfNeeded();
      await page.waitForTimeout(500);
      const trace=width===2048&&process.env.TSUGI_EPISODE_INVALIDATION_TRACE==='1';
      const invalidations=[];
      const events=({value})=>{for(const event of value??[])if(/InvalidationTracking|ScheduleStyleRecalculation/.test(event.name))invalidations.push(event);};
      if(trace){
        cdp.on('Tracing.dataCollected',events);
        await cdp.send('Tracing.start',{categories:'devtools.timeline,disabled-by-default-devtools.timeline.invalidationTracking',options:'record-as-much-as-possible',transferMode:'ReportEvents'});
      }
      const metrics=await measuredSweep(rows.first());
      if(trace){
        const done=new Promise(resolve=>cdp.once('Tracing.tracingComplete',resolve));
        await cdp.send('Tracing.end');await done;
        cdp.off('Tracing.dataCollected',events);
        const counts=new Map();
        for(const event of invalidations){
          const data=event.args?.data??{},key=JSON.stringify({name:event.name,reason:data.reason,selector:data.selectorPart,changed:data.changedClass??data.changedAttribute,node:data.nodeName,extra:data.extraData});
          counts.set(key,(counts.get(key)??0)+1);
        }
        console.log('EPISODE_INVALIDATION_TRACE '+JSON.stringify([...counts.entries()].sort((a,b)=>b[1]-a[1]).slice(0,30).map(([key,count])=>({...JSON.parse(key),count}))));
      }
      const image=await rows.first().locator('.tsugi-watch-episode-art').evaluate(el=>({width:el.getBoundingClientRect().width,height:el.getBoundingClientRect().height,imgs:el.querySelectorAll('img').length,canvases:el.querySelectorAll('canvas').length}));
      const observers=await page.evaluate(()=>window.__perfArtworkObservers);
      const containment=await rows.first().evaluate(el=>({visibility:getComputedStyle(el).contentVisibility,intrinsic:getComputedStyle(el).containIntrinsicBlockSize}));
      console.log('EPISODE_SCROLL '+JSON.stringify({width,...metrics,image,observers,containment,rows:await rows.count()}));
      if(!baseline){
        assert.ok(metrics.scrollCapacity>1000&&metrics.maxAnchorDriftPx<=2,'episode list preserves natural row geometry while scrolling');
        assert.equal(observers.episodes,0,'fixed thumbnails never subscribe to the resize/worker loop');
        assert.equal(containment.visibility,width===2048?'auto':'visible','only wide long seasons use browser row layout containment');
        assert.ok(image.imgs===1&&image.canvases===0,'episode thumbnails use browser image');
      }
      await rows.nth(59).scrollIntoViewIfNeeded();
      await rows.nth(59).focus();
      assert.ok(await rows.nth(59).evaluate(el=>document.activeElement===el),'offscreen episodes remain keyboard focusable');
      await page.mouse.move(1,1);
      await page.waitForTimeout(300);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${baseline?'before':'after'}-episode-scroll-${width}.png`),animations:'disabled'});
    }
    if(!baseline){
      // Stress the exact live row layout independently of the measured fixture:
      // a genuinely long provider title must expand, not overlap a thumb or action.
      await page.setViewportSize({width:2048,height:1124});
      const longRow=rows.nth(74),title=longRow.locator('strong');
      const original=await title.textContent();
      await title.evaluate(el=>{el.textContent='Long translated episode title '.repeat(24);});
      await longRow.scrollIntoViewIfNeeded();
      await longRow.focus();
      const longGeometry=await longRow.evaluate(async el=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const box=el.getBoundingClientRect(),copy=el.querySelector('.tsugi-watch-episode-copy').getBoundingClientRect();
        const art=el.querySelector('.tsugi-watch-episode-art').getBoundingClientRect(),action=el.querySelector('.tsugi-watch-episode-action').getBoundingClientRect();
        return {height:box.height,contentHeight:copy.height,visible:copy.top>=box.top&&copy.bottom<=box.bottom,collision:copy.left<art.right||copy.right>action.left,focused:document.activeElement===el};
      });
      console.log('EPISODE_LONG_TITLE '+JSON.stringify(longGeometry));
      assert.ok(longGeometry.visible&&!longGeometry.collision&&longGeometry.focused&&longGeometry.height>121.25,'long title can expand without clipping or losing focus');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'after-episode-long-title-2048.png'),animations:'disabled'});
      await title.evaluate((el,text)=>{el.textContent=text;},original);
    }
    const filter=detail.getByRole('combobox',{name:'Filter episodes',exact:true});
    await filter.selectOption('watched');
    assert.deepEqual(await rows.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('data-video-id'))),['tt90002:1:2','tt90002:1:60']);
    await filter.selectOption('all');
    assert.equal(await rows.count(),120,'watched filter retains all exact episode IDs on reset');
    console.log(baseline?'BASELINE CAPTURE: exact episode identity/focus and geometry; repaired-pipeline assertions disabled.':'PASS: paced independent Anime feeds, artwork renderer, exact 120-episode rows and geometry (fixture-backed; frame timings diagnostic only).');
  } catch(error){
    console.log('ANIME_EPISODE_ERROR '+JSON.stringify({starts,scheduleFinished,visible:(await page.locator('body').innerText()).slice(0,3500)}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'aniperf-failure.png')});
    throw error;
  } finally {await page.close();}
}
