import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchCustomPosterBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const art=await readFile(new URL('../public/design/shared/hero-train.webp',import.meta.url));
  const config='https://postersplus.cc/trending/cfg-'+Buffer.from('tg=low&mdblist_key=fixture-private-poster','ascii').toString('base64url')+'/manifest.json';
  const anime={mal_id:56000,title:'Custom poster anime fixture',type:'TV',year:2026,season:'fall',rating:'PG-13 - Teens 13 or older',
    airing:true,score:8.5,genres:[{name:'Fantasy'}],synopsis:'Synthetic anime entry.',images:{jpg:{image_url:'https://cdn.myanimelist.net/images/anime/7/56000.jpg'}}};
  const missing=[];
  let failLandscape=false;
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"auto"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      f.boardFixture=true;
      f.profiles[0].mdblistConnected=true;
      f.profiles[0].simkl={connected:true,username:'Test',pin:null,retryAfter:0,error:null,autoEnabled:false,autoPending:0,autoReview:0,autoAcknowledged:0,autoOverflow:false};
      f.ratingCalls=[];
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture streaming source',version:'1.0.0',resources:['stream'],catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult:false}}];
      host.send=message=>{
        const scope=message.action,action=scope?.action;
        if(message.type==='stremio-request'&&scope?.kind==='profile-request'){
          const sendResult=(data,error=null)=>queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,data:data===null?null:{...data,profileId:scope.profileId},error}));
          if(action?.kind==='poster-pattern-save'&&action.pattern===${JSON.stringify(config)}){
            f.profiles[0].posterPattern='fixture';f.profiles[0].posterRevision=(f.profiles[0].posterRevision??0)+1;
            f.posterImport=action.pattern===${JSON.stringify(config)};return sendResult({configured:true});
          }
          if(action?.kind==='watch-rating'){
            f.ratingCalls.push(action);
            return sendResult({score:action.itemId==='mal:56000'?(action.provider==='mdblist'?84:8.7):null});
          }
          if(action?.kind==='tmdb-popular'){
            const movie=action.mediaType==='movie';
            const ids=movie?[90008,90022,90060,90061]:[90025,90021,90062,90063];
            const names=movie?['Fixture franchise sequel','Spotlight movie fixture','Spotlight movie three','Spotlight movie four']:['Related fixture series','Spotlight series fixture','Spotlight series three','Spotlight series four'];
            return sendResult({mediaType:action.mediaType,items:ids.map((id,index)=>({
              id:'tmdb:'+(movie?'movie':'tv')+':'+id,mediaType:action.mediaType,name:names[index],imdbId:'tt'+id,
              background:'https://image.tmdb.org/t/p/w1280/spotlight-'+id+'.jpg',releaseInfo:'2025',tmdbRating:7.8+index/10,
            }))});
          }
          if(action?.kind==='tmdb-title'&&['tmdb:movie:90008','tt90008'].includes(action.itemId)){
            return sendResult({item:{id:'tmdb:movie:90008',tmdbId:90008,mediaType:'movie',name:'Fixture franchise sequel',imdbId:'tt90008',collectionId:99008,releaseInfo:'2025'}});
          }
          if(action?.kind==='tmdb-collection'&&action.collectionId===99008&&action.tmdbId===90008){
            return sendResult({collectionId:99008,tmdbId:90008,name:'Poster rating franchise fixture',items:[{id:'tmdb:movie:90205',mediaType:'movie',name:'Franchise badge fixture',poster:'https://image.tmdb.org/t/p/w500/sequel.jpg',releaseInfo:'2024',tmdbRating:7.6}]});
          }
          if(action?.kind==='tmdb-asian-drama'){
            const {originCountry,page}=action;
            const key=originCountry==='KR'?90062:originCountry==='IN'?90320:90021;
            const language=originCountry==='IN'?'hi':'ko';
            const makeItem=(id,name,rating,backdrop)=>({id:'tmdb:tv:'+id,mediaType:'series',originCountry,name,originalLanguage:language,
              genreIds:[18],poster:'https://image.tmdb.org/t/p/w500/drama-fixture.webp',
              background:backdrop?'https://image.tmdb.org/t/p/w1280/drama-fixture.webp':undefined,
              releaseInfo:'2026-03-15',tmdbRating:rating});
            return sendResult({originCountry,page,nextPage:null,items:originCountry==='IN'?
              [makeItem(key,'India featured fixture',8.4,true),...Array.from({length:4},(_,i)=>makeItem(key+i+1,'India poster fixture '+(i+1),8.1-i/10,false))]:
              [makeItem(key,originCountry==='KR'?'Korean poster fixture':'Drama fixture '+originCountry,8.4,true)]});
          }
        }
        return send(message);
      };`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='tsugi-addon-art.localhost'){
        assert.ok(/^\/poster\/[a-f0-9]{32}\//.test(url.pathname));
        assert.equal(url.search,'','capability requests contain no private configuration');
        if(failLandscape&&url.pathname.endsWith('/landscape')){missing.push(url.pathname);return route.fulfill({status:404});}
        return route.fulfill({contentType:'image/webp',headers,body:art});
      }
      if(url.hostname==='api.tenrai.org')return route.fulfill({headers,json:{data:[anime,{...anime,mal_id:56001,title:'Neighboring anime without provider scores',score:7.3}],pagination:{has_next_page:false}}});
      if(url.hostname==='api.tvmaze.com'){
        const show={id:1,name:'Series poster fixture',url:'https://www.tvmaze.com/shows/1',type:'Scripted',language:'English',genres:['Drama'],status:'Running',premiered:'2026-01-01',rating:{average:8},externals:{imdb:'tt0167260'},image:{medium:'https://image.tmdb.org/t/p/w500/series-fixture.webp',original:'https://image.tmdb.org/t/p/w1280/series-fixture.webp'}};
        return route.fulfill({headers,json:url.pathname.includes('/schedule')?[{id:2,show,_embedded:{show}}]:[show]});
      }
      if(['image.tmdb.org','cdn.myanimelist.net','images.metahub.space'].includes(url.hostname))
        return route.fulfill({contentType:'image/webp',headers,body:art});
      return route.abort();
    });
    await page.goto(origin);
    const watch=page.locator('[data-page="direct-watch"]'),rail=watch.locator('[data-ui="watch-hub-navigation"]');
    const select=label=>rail.getByRole('button',{name:label,exact:true}).click();
    const settings=async()=>{
      await watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true}).click();
      const nav=watch.locator('[data-ui="watch-settings-navigation"]');
      const compact=nav.getByRole('combobox',{name:'Settings section'});
      if(await compact.isVisible())await compact.selectOption('artwork');
      else await nav.getByRole('button',{name:'Artwork',exact:true}).click();
      return watch.locator('[data-ui="watch-poster-settings"]');
    };
    const artwork=await settings();
    const input=artwork.getByLabel('Custom poster URL pattern',{exact:true});
    await input.fill('https://fixture.invalid/catalog/manifest.json');
    await artwork.getByRole('button',{name:'Save poster preference'}).click();
    await artwork.getByRole('alert').getByText(/Other addon manifests belong in Add-ons/).waitFor();
    await input.fill(config);
    await artwork.getByRole('button',{name:'Save poster preference'}).click();
    await artwork.getByText('Custom posters enabled for this profile.',{exact:true}).waitFor();
    assert.equal(await input.inputValue(),'');
    assert.ok(await page.evaluate(()=>window.__stremioFixture.posterImport===true));
    assert.ok(await page.evaluate(value=>!JSON.stringify(localStorage).includes(value),config));
    const check=artwork.getByRole('checkbox',{name:'Show MAL rating badges on posters'});
    const assertRatingLegend=async()=>assert.ok(await artwork.evaluate(card=>{
      const field=card.querySelector('.tsugi-rating-preferences');
      const legend=field.querySelector('legend');
      const status=card.querySelector('[role=status]').getBoundingClientRect();
      return getComputedStyle(field).borderBlockStartWidth==='0px'&&
        parseFloat(getComputedStyle(card).borderBlockStartWidth)>0&&legend.getBoundingClientRect().top-status.bottom>=12;
    }),'rating badges use a clear heading and whitespace inside the existing card instead of a rule through the legend');
    assert.ok(await check.isChecked());
    await assertRatingLegend();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-artwork-provider-and-rating.png'),animations:'disabled'});
    await page.setViewportSize({width:480,height:550});
    await check.scrollIntoViewIfNeeded();
    await assertRatingLegend();
    assert.ok(await artwork.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'artwork form fits the minimum desktop width');
    await check.focus();
    await page.keyboard.press('Space');
    assert.equal(await check.isChecked(),false,'MAL badge switch works with the keyboard');
    await page.keyboard.press('Space');
    assert.ok(await check.isChecked());
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-artwork-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:940});

    const scrollArtwork=locator=>locator.evaluate(element=>element.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
    const assertCustom=async(card,identity,landscape=false)=>{
      await scrollArtwork(card);
      const image=card.locator('img[src*="tsugi-addon-art.localhost/poster/"]').first();
      await image.waitFor();
      await image.evaluate(img=>img.decode());
      const src=await image.getAttribute('src');
      assert.ok(src.includes(identity),src);
      assert.equal(src.endsWith('/landscape'),landscape);
    };
    const assertArtworkBadges=async(card,artSelector,providers,captionSelector)=>{
      await scrollArtwork(card);
      const art=artSelector===':scope'?card:card.locator(artSelector);
      const scores=card.locator('[data-ui="watch-rating-badges"]');
      await scores.first().waitFor();
      assert.equal(await scores.count(),1,'no separate badge row or duplicate');
      const layout=await art.evaluate((node,captionSelector)=>{
        const score=node.querySelector('[data-ui="watch-rating-badges"][data-placement="artwork"]');
        const b=node.getBoundingClientRect();
        const rect=element=>element?.getBoundingClientRect().toJSON();
        return {
          art:rect(node),group:rect(score),caption:captionSelector?rect(node.querySelector(captionSelector)):null,
          providers:[...(score?.querySelectorAll('[data-rating-provider]')??[])].map(item=>item.dataset.ratingProvider),
          pills:[...(score?.children??[])].map(pill=>({rect:rect(pill),background:getComputedStyle(pill).backgroundColor})),
        };
      },captionSelector??null);
      assert.deepEqual(layout.providers,providers,'all expected provider marks belong to the artwork');
      const {art:box,group,pills,caption}=layout;
      assert.ok(Math.abs(group.right-box.right+8)<=1.5&&Math.abs(group.bottom-box.bottom+8)<=1.5,'same 8px bottom/right inset as a MAL poster');
      if(captionSelector)assert.ok(caption&&caption.bottom<=group.top-3,'in-art copy and wrapped badges do not collide');
      for(const [index,pill] of pills.entries()){
        const rr=pill.rect;
        assert.ok(rr.left>=box.left+6.5&&rr.right<=box.right-6.5&&rr.top>=box.top+5&&rr.bottom<=box.bottom-6.5,'the whole pill fits inside the art');
        assert.equal(pill.background,'rgba(0, 0, 0, 0.8)','the same translucent black pill as the MAL badge');
        for(const other of pills.slice(index+1))assert.ok(
          rr.right<=other.rect.left-3||rr.left>=other.rect.right+3||rr.bottom<=other.rect.top-3||rr.top>=other.rect.bottom+3,'badge pills never overlap');
      }
    };
    await select('Home');
    await watch.locator('[data-home-spotlight="movie"]').scrollIntoViewIfNeeded();
    const home=watch.locator('[data-home-spotlight="movie"] [data-ui="poster-card"]').filter({hasText:'Fixture franchise sequel'}).first();
    const tv=watch.locator('[data-home-spotlight="series"] [data-ui="poster-card"]').filter({hasText:'Related fixture series'}).first();
    const assertHomeCaptionBelow=async card=>assert.ok(await card.evaluate(node=>{
      const art=node.querySelector('[data-ui="poster-card-image"]'),caption=node.querySelector('[data-ui="poster-card-text"]');
      return !!art&&!!caption&&!art.contains(caption)&&caption.getBoundingClientRect().top>=art.getBoundingClientRect().bottom-.5;
    }),'Home card titles stay below artwork, separate from the bottom-right ratings');
    await assertCustom(home,'tmdb:movie:90008');
    assert.equal(await home.getAttribute('data-shape'),'poster');
    await assertArtworkBadges(home,'[data-ui="poster-card-image"]',['tmdb']);
    await assertHomeCaptionBelow(home);

    await watch.locator('.watch-tools').getByRole('button',{name:'Appearance',exact:true}).click();
    const appearance=watch.locator('.watch-panel');
    await appearance.getByRole('group',{name:'Row card style'}).getByRole('button',{name:'TV',exact:true}).click();
    await appearance.getByRole('button',{name:'Close settings'}).click();
    await assertCustom(home,'tmdb:movie:90008',true);
    assert.equal(await home.getAttribute('data-shape'),'landscape');
    await watch.locator('[data-home-spotlight="series"]').scrollIntoViewIfNeeded();
    for(const card of [home,tv]){
      await assertArtworkBadges(card,'[data-ui="poster-card-image"]',['tmdb']);
      await assertHomeCaptionBelow(card);
    }
    await page.setViewportSize({width:2048,height:1124});
    await scrollArtwork(home);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-tmdb-inset.png'),animations:'disabled'});
    assert.equal(await watch.locator('.tsugi-home-featured img[src*="tsugi-addon-art"]').count(),0,'full-bleed Home hero is not replaced');
    const franchise=watch.locator('[data-ui="watch-franchise"]').getByRole('button',{name:'Franchise badge fixture',exact:true});
    await home.click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('button',{name:'Details',exact:true}).click();
    await assertArtworkBadges(franchise,'[data-ui="poster-card-image"]',['tmdb']);
    await watch.getByRole('button',{name:'Close title'}).click();
    await select('Discover');
    const discover=watch.locator('.tsugi-discover-tile').filter({hasText:'Series poster fixture'}).first();
    await assertCustom(discover,'tt0167260',true);
    await assertArtworkBadges(discover,'.tsugi-discover-tile-art',['tvmaze']);
    await select('Anime Hub');
    const rank=watch.locator('[data-ui="anime-ranked"]').getByRole('button',{name:anime.title,exact:true});
    await rank.locator('.tsugi-anime-rank-score').waitFor();
    await assertCustom(rank,'mal:56000');
    await (await settings()).getByRole('checkbox',{name:'Show MAL rating badges on posters'}).uncheck();
    await select('Anime Hub');
    await rank.waitFor();
    assert.equal(await rank.locator('.tsugi-anime-rank-score').count(),0);
    assert.ok(await watch.locator('.tsugi-anime-hero-meta [data-provider="mal"], .tsugi-anime-hero-meta .tsugi-anime-stats').count()>0,'hero rating is separate');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-custom-poster-no-mal-badge.png'),animations:'disabled'});
    await select('Asian Drama');
    const drama=watch.locator('[data-ui="watch-asian-drama-grid"] [data-ui="poster-card"]').filter({hasText:'Korean poster fixture'}).first();
    await assertCustom(drama,'tmdb:tv:90062');
    const indiaFeature=watch.locator('.tsugi-drama-spotlight[data-tmdb-id="tmdb:tv:90320"]');
    const indiaPoster=watch.locator('.tsugi-drama-country-grid .tsugi-drama-card[data-tmdb-id="tmdb:tv:90321"]');
    for(const width of [2048,768,480]){
      await page.setViewportSize({width,height:width===2048?1124:760});
      await assertArtworkBadges(indiaFeature,'.tsugi-drama-landscape',['tmdb'],'.tsugi-drama-spotlight-copy');
      await assertArtworkBadges(indiaPoster,'[data-ui="poster-card-image"]',['tmdb']);
      assert.equal(await indiaPoster.locator('[data-ui="poster-card-image"] [data-ui="poster-card-text"]').count(),0,'portrait captions stay below the image');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-india-tmdb-inset-'+width+'.png'),animations:'disabled'});
    }
    // A real narrow poster with six same-sized copies of its rendered pill is
    // the layout stress case, independent of which providers rate this title.
    const allPillsFit=await indiaPoster.evaluate(card=>{
      const art=card.querySelector('[data-ui="poster-card-image"]');
      const group=art.querySelector('[data-placement="artwork"]');
      const original=group.firstElementChild;
      const nodes=Array.from({length:5},()=>original.cloneNode(true));
      try {
        for(const node of nodes)group.append(node);
        const box=art.getBoundingClientRect();
        const pills=[...group.children].map(node=>node.getBoundingClientRect());
        const rows=new Set(pills.map(pill=>pill.top));
        return rows.size>=2&&pills.every((a,i)=>a.left>=box.left+6.5&&a.right<=box.right-6.5&&a.top>=box.top+5&&a.bottom<=box.bottom-6.5&&
          pills.slice(i+1).every(b=>a.right+3<=b.left||b.right+3<=a.left||a.bottom+3<=b.top||b.bottom+3<=a.top));
      } finally {for(const node of nodes)node.remove();}
    });
    assert.ok(allPillsFit,'six pill footprints wrap inside the narrow poster without overlap');
    await page.setViewportSize({width:1440,height:940});
    failLandscape=true;
    await settings();
    await input.fill(config);
    await artwork.getByRole('button',{name:'Save poster preference'}).click();
    await artwork.getByText('Custom posters enabled for this profile.',{exact:true}).waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.profiles[0].posterRevision===2);
    assert.equal(await check.isChecked(),false,'MAL setting stays off when saving another poster preset');
    await select('Home');
    await watch.locator('[data-home-spotlight="movie"]').scrollIntoViewIfNeeded();
    await scrollArtwork(home);
    await page.waitForFunction(()=>{
      const card=document.querySelector('[data-home-spotlight="movie"] [aria-label="Fixture franchise sequel"]');
      const image=card?.querySelector('[data-ui="artwork"]');
      return image&&getComputedStyle(image).opacity==='1'&&!image.getAttribute('src')?.includes('tsugi-addon-art')&&
        (image instanceof HTMLImageElement?image.complete&&image.naturalWidth>0:image instanceof HTMLCanvasElement&&image.width>0);
    });
    assert.ok(missing.some(path=>path.includes('/tmdb:movie:90008/')&&path.endsWith('/landscape')));
    await settings();
    await input.fill('https://btttr.cc/poster/imdb/poster-default/{imdb_id}.jpg');
    await artwork.getByRole('button',{name:'Save poster preference'}).click();
    await page.waitForFunction(()=>window.__stremioFixture.profiles[0].posterRevision===3);
    await page.waitForFunction(()=>document.querySelector('[aria-label="Custom poster URL pattern"]')?.value==='');
    await select('Discover');
    await watch.getByRole('group',{name:'Catalogue layout',exact:true}).getByRole('button',{name:'Posters',exact:true}).click();
    const discoverCard=watch.locator('[data-layout="poster"] [data-ui="poster-card"]').filter({hasText:'Series poster fixture'}).first();
    await assertCustom(discoverCard,'tt0167260');
    await assertArtworkBadges(discoverCard,'[data-ui="poster-card-image"]',['tvmaze']);
    await settings();
    const mdb=artwork.getByRole('checkbox',{name:'Show MDBList score badges'});
    const simkl=artwork.getByRole('checkbox',{name:'Show SIMKL score badges'});
    assert.equal(await mdb.isChecked(),false);
    assert.equal(await simkl.isChecked(),false);
    await mdb.check();await simkl.focus();await page.keyboard.press('Space');await check.check();
    for(const name of ['IMDb','TMDB','TVmaze'])await artwork.getByRole('checkbox',{name:`Show ${name} score badges`}).check();
    assert.equal(await artwork.locator('input[type="checkbox"]:checked').count(),6,'all six independent switches fit and can be on together');
    await select('Anime Hub');
    await rank.locator('.tsugi-anime-rank-score').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.ratingCalls),[],'browsing never bulk-maps an addon catalogue to rating providers');
    await rank.click();
    const details=watch.locator('[data-ui="watch-item-details"]');
    const provider=(where,id)=>where.locator('[data-rating-provider="'+id+'"]');
    await provider(details,'mdblist').waitFor();
    await provider(details,'simkl').waitFor();
    assert.match(await provider(details,'mdblist').textContent(),/84%/);
    assert.match(await provider(details,'simkl').textContent(),/8\.7\/10/);
    await details.getByRole('button',{name:'Close title'}).click();
    const scores=rank.locator('[data-ui="watch-rating-badges"]');
    await provider(scores,'simkl').waitFor();
    assert.deepEqual(await scores.locator('[data-rating-provider]').evaluateAll(nodes=>nodes.map(node=>node.dataset.ratingProvider)),['mal','mdblist','simkl']);
    for(const width of [1440,768,480]){
      await page.setViewportSize({width,height:760});
      await assertArtworkBadges(rank,':scope',['mal','mdblist','simkl'],'.tsugi-anime-rank-copy');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-rating-badges-${width}.png`),animations:'disabled'});
    }
    await settings();await mdb.uncheck();assert.ok(await simkl.isChecked());
    for(const name of ['IMDb','TMDB','TVmaze']){
      const badge=artwork.getByRole('checkbox',{name:`Show ${name} score badges`});
      await badge.uncheck();assert.ok(await simkl.isChecked());
    }
    await select('Home');
    await watch.locator('[data-home-spotlight="movie"]').scrollIntoViewIfNeeded();
    await home.waitFor();
    assert.equal(await provider(home,'tmdb').count(),0,'the TMDB toggle removes the overlay on Home');
    await home.click();
    await watch.locator('[data-ui="watch-item-details"]').getByRole('button',{name:'Details',exact:true}).click();
    await franchise.waitFor();
    assert.equal(await provider(franchise,'tmdb').count(),0,'the TMDB toggle also removes the overlay on franchise collection cards');
    await watch.getByRole('button',{name:'Close title'}).click();
    await select('Discover');
    const posterLayout=watch.getByRole('group',{name:'Catalogue layout',exact:true}).getByRole('button',{name:'Posters',exact:true});
    await posterLayout.click();
    await discoverCard.waitFor();
    assert.equal(await provider(discoverCard,'tvmaze').count(),0,'TVmaze independently disables the Discover overlay');
    await select('Asian Drama');
    await indiaPoster.waitFor();
    assert.equal(await provider(indiaPoster,'tmdb').count(),0,'the TMDB toggle removes the overlay on Drama posters');
    assert.equal(await provider(indiaFeature,'tmdb').count(),0,'the TMDB toggle also removes the featured Drama overlay');
    await select('Anime Hub');await provider(scores,'simkl').waitFor();assert.equal(await provider(scores,'mdblist').count(),0);
    assert.equal(await page.evaluate(()=>window.__stremioFixture.ratingCalls.filter(a=>a.itemId==='mal:56000').length),2,'cached scores do not trigger new provider requests');
    console.log('PASS: custom artwork, independently toggled MAL/MDBList/SIMKL badges, on-demand requests and three widths without overlap.');
  }catch(error){
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'poster-test-failure.png'),animations:'disabled'}).catch(()=>{});
    throw error;
  }finally{await page.close();}
}
