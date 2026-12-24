import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchCollectionsBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB'});
  page.setDefaultTimeout(15_000);
  const localPoster='https://image.tmdb.org/t/p/w500/cached-portrait.webp';
  const uncached='https://image.tmdb.org/t/p/w500/uncached-portrait.webp';
  const savedPoster=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  const testPosters=await Promise.all([
    'shared/hero-train.webp','yomi/hero-torii.webp','anime/art-neon.webp',
    'watch/watch-anime.webp','watch/watch-movies.webp','launch/home-autumn.webp',
  ].map(path=>readFile(new URL('../public/design/'+path,import.meta.url))));
  const longTitle='The Night Train to the City at the End of the World: A Cartographer’s Record of an Impossible Journey';
  const longEpisode='Part 3: The last passenger, the missing hour, and a map nobody remembers drawing';
  const longerThanTrack='TheLongestUnbrokenTitleInTheWatchHistoryIsStillNotAllowedToResizeItsArtworkOrDisplaceTheOtherCards';
  const remoteHistoryReads=[];
  try{
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.continue();
      if(url===localPoster)return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:savedPoster});
      if(url===uncached||url.includes('/history-fixture-')||url.includes('/bad-cached-fixture.webp'))remoteHistoryReads.push(url);
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      const poster='https://image.tmdb.org/t/p/w500/cached-portrait.webp';
      const noPoster='https://image.tmdb.org/t/p/w500/uncached-portrait.webp';
      f.profiles[0].sources=[{sourceId:7,enabled:true,manifest:{id:'fixture.watch',name:'Watch fixture',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      const film={id:'tt123',mediaType:'movie',name:'Fixture movie',poster};
      const peer={id:'tt456',mediaType:'series',name:'The Night Train to the City at the End of the World: A Cartographer’s Record of an Impossible Journey',poster};
      f.profiles[0].collections={favorites:[film,peer],queue:[film,peer]};
      f.holdSavedDetails=true;
      const progress=(episodeTitle,videoId,positionMs,completed)=>({updatedAt:Date.now(),progress:{mediaType:'series',itemId:'tt111',videoId,title:'Fixture series',episodeTitle,positionMs,durationMs:120000,completed}});
      f.profiles[0].history=[
        progress('Second chapter','tt111:1:2',45000,false),
        progress('First chapter','tt111:1:1',120000,true),
      ];
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify({
        [JSON.stringify(['series','tt111','tt111:1:2'])]:[poster],
        [JSON.stringify(['series','tt111','tt111:1:1'])]:[noPoster],
      }));
      host.send=message=>{
        const request=message.action?.action;
        if(message.type==='stremio-request'&&request?.kind==='tmdb-title'&&request.itemId===peer.id){
          const respond=()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,data:{profileId:1,item:{
            id:'tmdb:tv:456',tmdbId:456,imdbId:peer.id,mediaType:peer.mediaType,name:peer.name,releaseInfo:'2026',
            description:'A cartographer boards the last night train. The map shows a city that no other passenger remembers. With each stop, another street disappears from the map, until the only route left leads back to the station where the journey began.',
          }}});
          if(f.holdSavedDetails)f.releaseSavedDetails=()=>{f.holdSavedDetails=false;respond();};
          else queueMicrotask(respond);
          return;
        }
        if(message.type==='stremio-request'&&request?.kind==='watch-complete'){
          const rows=f.profiles.find(profile=>profile.profileId===message.action.profileId)?.history??[];
          const row=rows.find(({progress,updatedAt})=>progress.mediaType===request.mediaType&&progress.itemId===request.itemId&&progress.videoId===request.videoId&&updatedAt===request.updatedAt);
          if(row&&!row.progress.completed){
            row.progress={...row.progress,completed:true,positionMs:row.progress.durationMs};
            f.emitPlayer({type:'stremio-result',request:message.request,data:{profileId:message.action.profileId,history:rows},error:null});
          }else f.emitPlayer({type:'stremio-result',request:message.request,data:null,error:'watch-history-changed'});
          return;
        }
        if(message.type==='stremio-request'&&message.action?.action?.kind==='watch-history'&&f.holdLocalHistory){
          f.holdLocalHistory=false;
          f.releaseLocalHistory=fail=>fail
            ?f.emitPlayer({type:'stremio-result',request:message.request,data:null,error:'profile-store'})
            :send(message);
          return;
        }
        return send(message);
      };
    }.toString()+')();' });
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').locator('[data-profile-id="1"]').click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    const nav=watch.getByRole('navigation',{name:'Watch navigation'});
    const collections=watch.locator('[data-ui="watch-collection"]');
    const history=watch.locator('[data-ui="watch-history"]');
    const verifyHeading=async name=>{
      const heading=watch.getByRole('heading',{name,exact:true});
      await heading.waitFor();
      assert.equal(await heading.count(),1);
    };
    const geometry=async (section,title,action)=>{
      const poster=section.getByRole('button',{name:title,exact:true}).locator('[data-ui="poster-card-image"]');
      const badge=section.getByRole('button',{name:action,exact:true});
      await poster.waitFor();
      const p=await poster.boundingBox(),b=await badge.boundingBox();
      assert.ok(p&&b&&b.y>=p.y+p.height-1,'History menu stays off the artwork');
      assert.ok(b.width>=44&&b.height>=44,'History menu keeps a full hit target');
      assert.ok(Math.abs(p.height-p.width*1.5)<=2,'retain true 2:3 portrait art');
      assert.ok(await section.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'History grid does not overflow');
    };
    const assertWorkspaceWidth=async(label,feature)=>{
      const pane=watch.locator('[data-watch-layout="rail"]');
      const [content,header,body]=await Promise.all([
        pane.locator(':scope > .tsugi-watch-content').boundingBox(),
        pane.locator(':scope > header').boundingBox(),
        feature.boundingBox(),
      ]);
      assert.ok(content&&header&&body,'saved views and Watch content are visible');
      for(const [part,box] of [['heading',header],['content',body]]){
        assert.ok(Math.abs(box.x-content.x)<=1&&Math.abs(box.width-content.width)<=1,
          label+' '+part+' fills the Watch workspace: '+JSON.stringify({content,box}));
      }
    };
    const select=name=>collections.getByRole('button',{name:'Preview '+name,exact:true});
    const options=name=>collections.getByRole('button',{name:'Options for '+name,exact:true});
    const open=collections.getByRole('button',{name:'Open title',exact:true});
    const neighbor='The Night Train to the City at the End of the World: A Cartographer’s Record of an Impossible Journey';
    const stage=collections.locator('[data-ui="watch-saved-stage"]');
    const posters=()=>collections.locator('[data-ui="watch-saved-art"]').evaluateAll(art=>art.map(el=>{const box=el.getBoundingClientRect();return [box.y,box.width,box.height];}));
    await nav.getByRole('button',{name:'Favorites',exact:true}).click();
    await verifyHeading('Favorites');
    await select('Fixture movie').waitFor();
    for(const width of [2048,1366,820,440,360]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      await page.emulateMedia({reducedMotion:'reduce'});
      await assertWorkspaceWidth('Favorites at '+width,stage);
      await select('Fixture movie').press('Enter');
      await stage.getByRole('heading',{name:'Fixture movie',exact:true}).waitFor();
      const bounds=()=>collections.evaluate(section=>{
        const hero=section.querySelector('[data-ui="watch-saved-stage"]').getBoundingClientRect();
        const art=section.querySelector('[data-ui="watch-saved-art"]').getBoundingClientRect();
        const button=section.querySelector('[data-ui="watch-saved-open"]').getBoundingClientRect();
        return {height:hero.height,width:hero.width,posterOffset:art.top-hero.top,buttonInset:hero.bottom-button.bottom};
      });
      const short=await bounds();
      await select(neighbor).press('Enter');
      await stage.getByRole('heading',{name:neighbor,exact:true}).waitFor();
      if(width===2048){
        const pending=await bounds();
        await page.waitForFunction(()=>window.__stremioFixture.releaseSavedDetails);
        await page.evaluate(()=>window.__stremioFixture.releaseSavedDetails());
        await stage.getByText(/^A cartographer boards/).waitFor();
        assert.deepEqual(await bounds(),pending,'late synopsis does not move the hero, posters or action');
      }
      const long=await bounds();
      const titleInset=await stage.getByRole('heading').evaluate(el=>{
        const title=el.getBoundingClientRect(),hero=el.closest('section').getBoundingClientRect();
        return title.top-hero.top;
      });
      assert.ok(titleInset>=16,'the heading is not clipped by the top of the hero');
      for(const field of Object.keys(short))assert.ok(Math.abs(short[field]-long[field])<=1,`Favorites ${field} stays fixed at ${width}px`);
      assert.ok(long.buttonInset>=16,'Open title stays inside the hero');
      if(screenshotDir&&[2048,440].includes(width)){
        await page.mouse.move(5,10);
        await watch.getByRole('heading',{name:'Favorites',exact:true}).evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.screenshot({path:join(screenshotDir,`watch-favorites-long-${width}.png`),animations:'disabled'});
      }
      const [first,second]=await posters();
      assert.deepEqual(first,second,'movie and long series title have identical poster edges');
      assert.ok(Math.abs(first[2]-first[1]*1.5)<=1&&first[1]<=143,'favorite is a bounded portrait');
      const art=await select(neighbor).locator('[data-ui="watch-saved-art"]').boundingBox();
      const menu=await options(neighbor).boundingBox();
      assert.ok(art&&menu&&menu.width>=44&&menu.height>=44&&menu.y>=art.y+art.height,'options stay in the caption with a 44px target');
      assert.ok(await collections.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Saved page does not overflow');
    }
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.setViewportSize({width:2048,height:1124});
    await select('Fixture movie').click();
    await stage.getByRole('heading',{name:'Fixture movie',exact:true}).waitFor();
    assert.equal(await watch.getByRole('button',{name:'Close title',exact:true}).count(),0,'preview does not open playback details');
    await open.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ui=watch-saved-open]')).transform!=='none');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await open.evaluate(el=>getComputedStyle(el).transform),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await open.click();
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.getAttribute('data-ui')==='watch-saved-open');
    await page.waitForFunction(()=>!!document.querySelector('[data-ui="watch-collection"] img[data-ui="artwork"]')?.naturalWidth);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-favorites-cards.png'),animations:'disabled'});
    await options('Fixture movie').press('Enter');
    await page.getByRole('menuitem',{name:'Remove from favorites',exact:true}).click();
    await select('Fixture movie').waitFor({state:'detached'});
    await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')==='Preview '+name,neighbor);
    await collections.getByRole('button',{name:'Undo',exact:true}).click();
    await select('Fixture movie').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles[0].collections.favorites.map(row=>row.id)),['tt123','tt456']);

    await nav.getByRole('button',{name:'Queue',exact:true}).click();
    await verifyHeading('Your queue');
    const program=collections.locator('[data-ui="watch-saved-program"]');
    await program.getByRole('heading',{name:'Watch order',exact:true}).waitFor();
    assert.equal(await program.getByRole('list').evaluate(el=>el.tagName),'OL','queue order is exposed as an ordered list');
    assert.equal(await collections.getByText('2 titles',{exact:true}).count(),1,'the queue shows one real count');
    for(const width of [2048,1366,820,440,360]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      await page.emulateMedia({reducedMotion:'reduce'});
      await assertWorkspaceWidth('Queue at '+width,collections.locator('.tsugi-saved-board'));
      await select('Fixture movie').press('Enter');
      await stage.getByRole('heading',{name:'Fixture movie',exact:true}).waitFor();
      const bounds=()=>collections.evaluate(section=>{
        const hero=section.querySelector('[data-ui="watch-saved-stage"]').getBoundingClientRect();
        const programRect=section.querySelector('[data-ui="watch-saved-program"]').getBoundingClientRect();
        const button=section.querySelector('[data-ui="watch-saved-open"]').getBoundingClientRect();
        const title=section.querySelector('[data-ui="watch-saved-stage"] h4').getBoundingClientRect();
        return {
          hero:[hero.width,hero.height],
          program:[programRect.left-hero.left,programRect.top-hero.top],
          titleInset:title.top-hero.top,buttonInset:hero.bottom-button.bottom,
          noOverflow: section.scrollWidth<=section.clientWidth+1,
        };
      });
      const short=await bounds();
      await select(neighbor).press('Enter');
      await stage.getByRole('heading',{name:neighbor,exact:true}).waitFor();
      await stage.getByText(/^A cartographer boards/).waitFor();
      const long=await bounds();
      assert.deepEqual(long.hero,short.hero,'selection preserves the Queue projection');
      assert.deepEqual(long.program,short.program,'selection does not move the program');
      assert.ok(long.noOverflow&&long.titleInset>=16&&long.buttonInset>=16,`Queue hero and actions stay inside the frame at ${width}px`);
      const menu=await options(neighbor).boundingBox();
      assert.ok(menu&&menu.width>=44&&menu.height>=44,'Queue options remain separately hit-testable');
      if(screenshotDir&&width===440)await page.screenshot({path:join(screenshotDir,'watch-queue-cards-compact.png'),animations:'disabled'});
    }
    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles[0].collections.queue.map(row=>row.id)),['tt123','tt456'],'projection does not reorder the queue');
    const search=collections.getByRole('searchbox');
    await search.fill('fictional no match');
    await collections.getByText('No titles match your filters.',{exact:true}).waitFor();
    await search.fill('night train');
    assert.equal(await program.getByRole('listitem').getAttribute('value'),'2','filtering does not renumber the queue');
    await options(neighbor).press('Enter');
    await page.getByRole('menuitem',{name:'Remove from queue',exact:true}).click();
    await select(neighbor).waitFor({state:'detached'});
    await collections.getByRole('button',{name:'Undo',exact:true}).click();
    await select(neighbor).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles[0].collections.queue.map(row=>row.id)),['tt123','tt456'],'Undo restores the persisted index while filtered');
    await search.fill('');
    await page.setViewportSize({width:2048,height:1124});
    await select('Fixture movie').click();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-queue-cards.png'),animations:'disabled'});

    // Following uses the existing full-width grid, not the saved-title stage.
    await nav.getByRole('button',{name:'Following',exact:true}).click();
    await verifyHeading('Followed movies & TV');
    for(const width of [2048,440]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      await assertWorkspaceWidth('Following at '+width,watch.locator('[data-ui="watch-following"]'));
    }
    await page.setViewportSize({width:2048,height:1124});

    // Populate real artwork IndexedDB through the same format as the client.
    // The test route never serves an uncached history poster.
    await page.evaluate(async ({posters})=>{
      const toBlob=data=>new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],{type:'image/webp'});
      await new Promise((resolve,reject)=>{
        const request=indexedDB.open('aiostreams-web-cache',1);
        request.onupgradeneeded=()=>{
          const entries=request.result.createObjectStore('entries',{keyPath:'id'});
          entries.createIndex('category','category');entries.createIndex('scope','scope');
          request.result.createObjectStore('bodies',{keyPath:'id'});
        };
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const db=request.result,tx=db.transaction(['entries','bodies'],'readwrite');
          const id='https://image.tmdb.org/t/p/w500/cached-portrait.webp';
          const put=(url,blob)=>{
            tx.objectStore('entries').put({id:url,category:'artwork',scope:'',size:blob.size,usedAt:Date.now()});
            tx.objectStore('bodies').put({id:url,type:'image/webp',blob});
          };
          put(id,toBlob(posters[0]));
          for(let index=1;index<posters.length;index++)put('https://image.tmdb.org/t/p/w500/history-fixture-'+index+'.webp',toBlob(posters[index]));
          put('https://image.tmdb.org/t/p/w500/bad-cached-fixture.webp',new Blob(['not an image'],{type:'image/webp'}));
          tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>{db.close();reject(tx.error);};
        };
      });
    },{posters:[savedPoster,...testPosters].map(buf=>buf.toString('base64'))});

    await page.evaluate(()=>{window.__stremioFixture.holdLocalHistory=true;});
    await nav.getByRole('button',{name:'Watch history',exact:true}).click();
    await verifyHeading('Watch history');
    await history.getByRole('status').filter({hasText:'Loading your watch history…'}).waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.releaseLocalHistory);
    await page.evaluate(()=>window.__stremioFixture.releaseLocalHistory(true));
    await history.getByRole('alert').filter({hasText:'Watch history couldn’t be loaded.'}).waitFor();
    await history.getByRole('button',{name:'Try again',exact:true}).click();
    const episode='Fixture series: Second chapter';
    await geometry(history,episode,'More actions for '+episode);
    assert.equal(await history.getByText('00:00:45 / 00:02:00',{exact:true}).count(),1);
    assert.equal(await history.getByText('Completed',{exact:true}).count(),1);
    await page.waitForFunction(()=>document.querySelector('[data-ui="watch-history"] img[data-ui="artwork"]')?.naturalWidth>0);
    assert.ok(await history.locator('img[data-ui="artwork"]').getAttribute('src').then(src=>src.startsWith('blob:')));
    assert.equal(remoteHistoryReads.length,0,'cache misses do not contact artwork hosts');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-history-cards.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:780});
    await geometry(history,episode,'More actions for '+episode);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-history-cards-compact.png'),animations:'disabled'});
    const remove=history.getByRole('button',{name:'More actions for '+episode,exact:true});
    await remove.press('Enter');
    await page.getByRole('menuitem',{name:'Remove from history',exact:true}).click();
    await page.getByRole('menuitem',{name:'Confirm removal',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await remove.waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.profiles[0].history.length),2,'dismissing the badge confirmation preserves history');
    await remove.press('Enter');
    await page.getByRole('menuitem',{name:'Remove from history',exact:true}).click();
    await page.getByRole('menuitem',{name:'Confirm removal',exact:true}).click();
    await remove.waitFor({state:'detached'});
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles[0].history.map(({progress:p})=>p.videoId)),['tt111:1:1'],'removal is exact to the saved video, not the series name');
    await nav.getByRole('button',{name:'Queue',exact:true}).click();
    for(const name of ['Fixture movie',neighbor]){
      await options(name).click();
      await page.getByRole('menuitem',{name:'Remove from queue',exact:true}).click();
      await select(name).waitFor({state:'detached'});
    }
    await collections.getByText('Add movies and series to watch next from their details page.',{exact:true}).waitFor();
    // A real library has several rows, subtitle-length titles, and mixed cache
    // hits/misses. A two-card fixture never exercised grid min-content sizing.
    await page.setViewportSize({width:2048,height:1124});
    await page.evaluate(({longTitle,longEpisode,longerThanTrack,posterCount})=>{
      const f=window.__stremioFixture,cache={};
      const titles=[longTitle,'The Lantern District','Under a Paper Moon','Harbor Season',
        'The Silent Orchard','A Room Facing North','The River at Midnight','Stay for the Rain',
        'A Field of Blue','The Station After Dark','The Seventh Letter','Old Harbor',
        'The Last Map','The Lighthouse Door','A Season of Small Things','Pacific Lines','Summer Radio'];
      for(let index=0;index<48;index++){
        const itemId='tt'+String(90100+index),mediaType=index%3===0?'series':'movie';
        const videoId=mediaType==='series'?itemId+':1:3':itemId;
        const progress={mediaType,itemId,videoId,title:index===22?longerThanTrack:titles[index%titles.length],
          ...(mediaType==='series'?{episodeTitle:index===0?longEpisode:'The third evening'}:{episodeTitle:null}),
          positionMs:index%5===4?120000:30000+index*1000,durationMs:120000,completed:index%5===4};
        if(index%5!==3||index===18){
          const url='https://image.tmdb.org/t/p/w500/history-fixture-'+(1+index%posterCount)+'.webp';
          cache[JSON.stringify([mediaType,itemId,index===18?itemId:videoId])]=index===0?['https://image.tmdb.org/t/p/w500/bad-cached-fixture.webp',url]:[url];
        }
        f.profiles[0].history.push({progress,updatedAt:Date.now()-index*1000});
      }
      f.profiles[0].history.shift();
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify(cache));
    },{longTitle,longEpisode,longerThanTrack,posterCount:testPosters.length});
    await nav.getByRole('button',{name:'Watch history',exact:true}).click();
    const longName=longTitle+': '+longEpisode;
    const longCard=history.getByRole('button',{name:longName,exact:true});
    await longCard.waitFor();
    const paintedVisible=()=>page.waitForFunction(()=>[...document.querySelector('[data-ui="watch-history"] ul').children].every((card,index)=>{
      const poster=card.querySelector('[data-ui="poster-card-image"]');
      const rect=poster.getBoundingClientRect();
      // The first row deliberately contains a damaged primary image; the
      // fallback is asserted separately after the layout check.
      return index===0||index%5===3||rect.bottom<=40||rect.top>=innerHeight||poster.querySelector('img[data-ui="artwork"]')?.naturalWidth>0;
    }));
    if(screenshotDir){await paintedVisible();await page.screenshot({path:join(screenshotDir,'watch-history-full.png'),animations:'disabled'});}
    const audit=async width=>{
      await page.setViewportSize({width,height:width>=1600?1124:900});
      const errors=await history.evaluate(section=>{
        const grid=section.querySelector('ul');
        const entries=[...grid.children].map(card=>{
          const rect=card.getBoundingClientRect();
          const poster=card.querySelector('[data-ui="poster-card-image"]').getBoundingClientRect();
          const remove=card.querySelector('[data-ui="watch-history-item-actions"]').getBoundingClientRect();
          return {title:card.querySelector('button').getAttribute('aria-label'),rect,poster,remove};
        });
        const errors=[];
        if(grid.scrollWidth>grid.clientWidth+1)errors.push('horizontal overflow: '+grid.scrollWidth+' > '+grid.clientWidth);
        for(const [index,{title,rect,poster,remove}] of entries.entries()){
          const next=entries[index+1]?.rect;
          if(Math.abs(poster.width-rect.width)>1||Math.abs(poster.height-poster.width*1.5)>2)
            errors.push('poster escaped its slot: '+title+' '+JSON.stringify({rect:rect.width,poster:poster.width}));
          if(remove.left<poster.left||remove.right>poster.right||remove.top<poster.bottom-1||remove.bottom>rect.bottom+1)
            errors.push('history menu escaped its caption: '+title);
          if(next&&Math.abs(next.top-rect.top)<1&&poster.right>next.left-8)
            errors.push('overlap between neighbors: '+title);
        }
        return errors;
      });
      assert.deepEqual(errors,[],'no poster overlap, overflow or misaligned remove targets at '+width);
    };
    for(const width of [2048,1600,1440,1024,768,390])await audit(width);
    await page.setViewportSize({width:2048,height:1124});
    await longCard.locator('img[data-ui="artwork"]').evaluate(img=>img.decode());
    assert.ok(await longCard.locator('[data-ui="poster-card-image"]').evaluate(node=>{
      const rim=getComputedStyle(node,'::after');
      return rim.pointerEvents==='none'&&rim.boxShadow==='rgba(255, 255, 255, 0.1) 0px 0px 0px 1px inset';
    }),'the neutral poster rim preserves cached artwork, geometry and pointer input');

    const missing=history.getByRole('button',{name:'Harbor Season: The third evening',exact:true}).first();
    await missing.locator('[data-ui="artwork-fallback"]').waitFor();
    await history.locator('li').nth(30).scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('[data-ui="watch-history"]').getBoundingClientRect().top<0);
    await history.locator('li').nth(18).locator('img[data-ui="artwork"]').evaluate(img=>img.decode());
    if(screenshotDir){await paintedVisible();await page.screenshot({path:join(screenshotDir,'watch-history-scrolled.png'),animations:'disabled'});}
    await longCard.scrollIntoViewIfNeeded();
    await longCard.click();
    await watch.getByText('Saved playback position: 00:00:30',{exact:true}).waitFor();
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')===name,longName);
    const more=history.getByRole('button',{name:'More actions for '+longName,exact:true});
    await more.press('Enter');
    await page.getByRole('menuitem',{name:'Mark watched',exact:true}).waitFor();
    assert.equal(await page.locator('[data-ui="watch-history-actions-menu"]').evaluate(el=>getComputedStyle(el).animationName),'none','the repeated keyboard menu opens without entrance motion');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-history-menu.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await page.waitForFunction(name=>document.activeElement?.getAttribute('aria-label')===name,'More actions for '+longName);
    await more.click();
    await page.getByRole('menuitem',{name:'Mark watched',exact:true}).click();
    await history.locator('li').filter({has:page.getByRole('button',{name:longName,exact:true})}).getByText('Completed',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.profiles[0].history.filter(row=>row.progress.itemId==='tt90100').map(row=>[row.progress.videoId,row.progress.completed])),[['tt90100:1:3',true]]);
    await more.click();
    await page.getByRole('menuitem',{name:'Remove from history',exact:true}).click();
    await page.getByRole('menuitem',{name:'Confirm removal',exact:true}).click();
    await longCard.waitFor({state:'detached'});
    assert.equal(await history.locator('li').count(),47,'exact removal after opening and returning from the long-title card');
    await history.getByRole('button',{name:'Refresh history',exact:true}).click();
    await history.locator('li').first().waitFor();
    assert.equal(await history.locator('li').count(),47,'refresh keeps the remaining local entries');
    assert.equal(remoteHistoryReads.length,0,'opening and refreshing history leave uncached artwork offline');
    console.log('PASS: long Watch history on six widths, cached/fallback covers, scroll, exact entry, menus, focus, cancel, removal and refresh.');
  }finally{await page.close();}
}
