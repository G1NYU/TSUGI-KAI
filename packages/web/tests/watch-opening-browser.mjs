import { assertDropdownDesign, assertDropdownFilterFocus } from './dropdown-design-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

async function verifyStreamToolbar(page,groups,viewport,screenshotDir){
  await page.setViewportSize(viewport);
  const search=groups.getByRole('searchbox',{name:'Search returned streams',exact:true});
  await groups.getByRole('button',{name:'Source provider',exact:true}).focus();
  await page.keyboard.press('/');
  const layout=await groups.evaluate(root=>{
    const box=selector=>root.querySelector(selector).getBoundingClientRect();
    const source=box('.tsugi-stream-provider-picker > button');
    const search=box('.tsugi-stream-search');
    const sort=box('.tsugi-stream-sort select');
    const title=box('.tsugi-stream-heading');
    const body=box('.tsugi-stream-body');
    const field=root.querySelector('.tsugi-stream-search input');
    const dialog=root.closest('.tsugi-watch-stream-page');
    const command=dialog.querySelector('.tsugi-watch-stream-header').getBoundingClientRect();
    const chrome=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
    return {
      heights:[source.height,search.height,sort.height],topEdges:[source.top,search.top,sort.top],
      gutters:[body.left,innerWidth-body.right],gap:search.top-title.bottom,windowClearance:command.top-chrome.bottom,
      overflow:dialog.scrollWidth>dialog.clientWidth+1, focused:field===document.activeElement,
      focusRing:getComputedStyle(field.parentElement).outlineStyle,
    };
  });
  const evidence=JSON.stringify(layout);
  assert.deepEqual(layout.heights,[44,44,44],'source, search and sort use the same height: '+evidence);
  assert.ok(Math.abs(layout.topEdges[0]-layout.topEdges[2])<=1
    &&(viewport.width<=640||Math.abs(layout.topEdges[0]-layout.topEdges[1])<=1),'toolbar controls align within each row: '+evidence);
  assert.ok(layout.gutters.every(gutter=>gutter>=16)&&Math.abs(layout.gutters[0]-layout.gutters[1])<=1
    &&layout.gap>=12&&layout.windowClearance>=8&&!layout.overflow,'stream controls clear the adjacent layout and window chrome: '+evidence);
  assert.ok(layout.focused&&layout.focusRing==='solid','the search shortcut shows keyboard focus: '+evidence);
  const paint=await groups.evaluate(root=>{
    const selected=root.querySelector('.tsugi-stream-row-frame[data-featured]');
    const style=getComputedStyle(selected);
    return {
      sources:[...root.querySelectorAll('[data-stream-source]')].map(source=>{
        const group=getComputedStyle(source);
        return [group.backgroundColor,group.backgroundImage,group.boxShadow,group.backdropFilter,group.borderInlineStartWidth];
      }),
      selected:[style.boxShadow,style.backgroundColor,selected.querySelector('[data-ui="stream-select-row"]').getAttribute('aria-pressed')],
    };
  });
  assert.ok(paint.sources.length>0&&paint.sources.every(group=>group.join('|')==='rgba(0, 0, 0, 0)|none|none|none|0px'),
    'stream providers sit directly on the page without frosted panels');
  assert.equal(paint.selected[0],'none','selected row has no orange side stripe');
  assert.notEqual(paint.selected[1],'rgba(0, 0, 0, 0)','selected row keeps its tint');
  assert.equal(paint.selected[2],'true','selected row keeps its accessible marker');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-stream-toolbar-'+viewport.width+'.png'),animations:'disabled'});
  await search.evaluate(field=>field.blur());
  const provider=groups.getByRole('button',{name:'Source provider',exact:true});
  await provider.press('Enter');
  const picker=groups.getByRole('group',{name:'Source providers',exact:true});
  const providerSearch=picker.getByRole('searchbox',{name:'Search providers',exact:true});
  await providerSearch.waitFor();
  await assertDropdownFilterFocus(providerSearch);
  await assertDropdownDesign(picker,'[data-ui=stream-provider-option]');
  assert.ok(await providerSearch.evaluate(input=>getComputedStyle(input.parentElement.querySelector('svg')).order==='1'),
    'search icon sits at the trailing edge like the model selector');
  assert.ok(await providerSearch.evaluate(el=>document.activeElement===el),'searchable picker focuses its filter');
  assert.match(await picker.evaluate(el=>getComputedStyle(el).animationName),/tsugi-picker-open/);
  const selectedProvider=picker.getByRole('button',{pressed:true});
  assert.equal(await selectedProvider.count(),1,'one selected provider is marked');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-provider-picker-'+viewport.width+'.png'),animations:'disabled'});
  await providerSearch.fill('not a provider');
  await picker.getByText('No matching providers.').waitFor();
  await providerSearch.press('Escape');
  await picker.waitFor({state:'hidden'});
  assert.ok(await provider.evaluate(el=>document.activeElement===el),'Escape restores provider trigger focus');

}

export async function verifyWatchOpeningBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB'});
  page.setDefaultTimeout(13_000);
  try{
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='image.tmdb.org'&&url.pathname.endsWith('/watch-opening-logo.png')){
        return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="420" height="100" viewBox="0 0 420 100"><text x="210" y="68" text-anchor="middle" fill="#e9dcc6" font-family="serif" font-size="54">Fixture Cinema</text></svg>'});
      }
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      f.boardFixture=true;f.sequence=210;
      const addon=(sourceId,name,resources)=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}});
      f.profiles[0].sources=[addon(103,'Movie metadata',['meta']),addon(102,'Movie streams',['stream'])];
      f.profiles[0].history=[{progress:{mediaType:'movie',itemId:'tt90001',videoId:'tt90001',title:'Fixture cinema film',episodeTitle:null,positionMs:18000,durationMs:120000,completed:false},updatedAt:Date.now()}];
      localStorage.setItem('tsugi.landscape.local-only','true');
      host.send=message=>{
        if(message.type==='stremio-request'&&message.action?.action?.kind==='tmdb-title'){
          const {mediaType,itemId}=message.action.action;
          if(mediaType==='movie'&&['tt90001','tmdb:movie:90001'].includes(itemId)){
            queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,data:{profileId:1,item:{
              id:'tmdb:movie:90001',tmdbId:90001,mediaType:'movie',name:'Fixture cinema film',imdbId:'tt90001',
              logo:'https://image.tmdb.org/t/p/w500/watch-opening-logo.png',tmdbRating:8.1,
              certifications:[{region:'US',rating:'PG-13'},{region:'GB',rating:'12A',descriptors:['Moderate violence','Mild language']},{region:'bad',rating:'invalid'}],
            }}}));return;
          }
        }
        if(message.type==='stremio-consume-grant'&&f.mediaGrant?.id===message.grantId){
          const grant=f.mediaGrant;f.mediaGrant=null;
          f.mediaCalls.push({type:message.type,grantId:grant.id});
          queueMicrotask(()=>{
            f.emitPlayer({type:'stremio-result',request:message.request,data:{grantId:grant.id,accepted:true,subtitles:false},error:null});
            f.emitPlayer({type:'player-event',name:'start'});
          });
          f.finishOpening=ok=>{
            if(!ok){f.emitPlayer({type:'player-ended',reason:'error',error:'loading-failed'});return;}
            f.emitPlayer({type:'player-state',paused:false,positionMs:0,durationMs:120000,volume:1,maxVolume:1,speed:1});
            f.emitPlayer({type:'player-event',name:'loaded'});
          };
          return;
        }
        send(message);
      };
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 2 addons',exact:true}).click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture cinema film'}).first().locator('button').first().click();
    const detail=watch.locator('[data-ui="watch-item-details"]'), groups=page.locator('[data-ui="watch-stream-groups"]');
    if(!await groups.isVisible())await detail.locator('[data-ui="watch-play-title"]').click();
    const transport=groups.getByRole('combobox',{name:'Transport filter'});
    const filter=async()=>{if(!await transport.isVisible())await groups.getByRole('button',{name:/More filters/}).click();};
    await filter();
    await transport.selectOption('direct');
    await verifyStreamToolbar(page,groups,{width:2560,height:1440},screenshotDir);
    const lookupCount=()=>page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-stream-options').length);
    const before=await lookupCount();
    const player=watch.locator('[data-ui="direct-watch-player"]');
    const loader=player.locator('.tsugi-watch-startup');
    const rating=player.getByRole('status',{name:'Content advisory',exact:true});
    const play=async()=>groups.locator('[data-ui="version"]').filter({hasText:'HD fixture'}).first().getByRole('button',{name:/^(Play|Resume)$/}).click();
    await play();
    await loader.locator('img.tsugi-watch-startup-logo.opacity-100').waitFor();
    assert.equal(await groups.isVisible(),false,'the original selector is hidden during playback');
    assert.equal(await rating.count(),0,'no age badge before the first frame');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-title-loader-desktop.png'),animations:'disabled'});
    await page.evaluate(()=>window.__stremioFixture.finishOpening(false));
    await player.getByRole('alert').waitFor();
    await loader.waitFor({state:'hidden'});
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await groups.waitFor();
    await filter();
    assert.equal(await transport.inputValue(),'direct');
    await page.waitForFunction(count=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-stream-options').length===count+1,before);
    assert.equal(await transport.inputValue(),'direct','the fresh native review does not reset filters');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-retained-transport-filter.png'),animations:'disabled'});
    await verifyStreamToolbar(page,groups,{width:440,height:820},screenshotDir);
    await play();
    await loader.locator('img.tsugi-watch-startup-logo.opacity-100').waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-title-loader-compact.png'),animations:'disabled'});
    await page.evaluate(()=>window.__stremioFixture.finishOpening(true));
    assert.equal(await rating.count(),0,'loading media is not the first frame');
    const clockStart=Date.now();
    await page.clock.install({time:new Date(clockStart)});
    await page.clock.pauseAt(new Date(clockStart+1000));
    await page.evaluate(()=>window.__stremioFixture.emitPlayer({type:'player-event',name:'restart'}));
    await rating.waitFor();
    await rating.getByText('12A',{exact:true}).waitFor();
    assert.equal(await rating.getByText('GB',{exact:true}).count(),0,'no visible country suffix');
    const violence=rating.getByRole('listitem').filter({hasText:'Violence & Gore'});
    await violence.getByText('Moderate',{exact:true}).waitFor();
    await rating.getByRole('listitem').filter({hasText:'Profanity'}).getByText('Mild',{exact:true}).waitFor();
    assert.equal(await rating.locator('button,svg').count(),0,'only text is shown over the video');
    await loader.waitFor({state:'hidden'});
    const stagger=await rating.evaluate(node=>{
      const lines=[...node.querySelectorAll('.tsugi-watch-advisory-title,li')];
      const animations=lines.map(line=>line.getAnimations()[0]);
      const inspect=time=>{
        animations.forEach(animation=>{animation.pause();animation.currentTime=time;});
        return lines.map(line=>{
          const style=getComputedStyle(line),{top,height}=line.getBoundingClientRect();
          return {opacity:Number(style.opacity),offset:style.transform==='none'?0:new DOMMatrixReadOnly(style.transform).m41,top,height};
        });
      };
      return {delays:animations.map(animation=>animation.effect.getTiming().delay),early:inspect(40),next:inspect(112),end:inspect(510)};
    });
    assert.deepEqual(stagger.delays,[0,76,152]);
    assert.ok(stagger.early[0].opacity>0&&stagger.early[0].opacity<1&&stagger.early[0].offset<0
      &&stagger.early[1].opacity===0&&stagger.early[2].opacity===0);
    assert.ok(stagger.next[0].opacity>stagger.early[0].opacity&&stagger.next[0].offset>stagger.early[0].offset
      &&stagger.next[1].opacity>0&&stagger.next[1].opacity<1&&stagger.next[1].offset<0&&stagger.next[2].opacity===0);
    assert.ok(stagger.end.every((line,index)=>line.opacity===1&&line.offset===0
      &&line.top===stagger.early[index].top&&line.height===stagger.early[index].height),
      'title, then each advisory line fade and slide in without reflow');
    const captureAdvisory=async (width,height,name)=>{
      await page.setViewportSize({width,height});
      const box=await rating.evaluate(node=>{
        const {x,y,right}=node.getBoundingClientRect();
        const style=getComputedStyle(node);
        return {x,y,right,background:style.backgroundColor,backgroundImage:style.backgroundImage,shadow:style.textShadow,pointer:style.pointerEvents};
      });
      assert.equal(box.x,24);
      assert.equal(box.y,80);
      assert.ok(box.right<=width-24);
      assert.equal(box.background,'rgba(0, 0, 0, 0)');
      assert.equal(box.backgroundImage,'none');
      assert.notEqual(box.shadow,'none');
      assert.equal(box.pointer,'none');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,name),animations:'disabled'});
    };
    if(screenshotDir)for(const [index,time] of [0,76,152,510].entries()){
      await rating.evaluate((node,time)=>node.getAnimations({subtree:true})
        .forEach(animation=>{animation.currentTime=time;}),time);
      await page.screenshot({path:join(screenshotDir,'watch-advisory-motion-'+index+'.png'),animations:'allow'});
    }
    await captureAdvisory(440,820,'watch-text-advisory-compact.png');
    await captureAdvisory(2560,1440,'watch-text-advisory-desktop.png');
    if(screenshotDir)await rating.screenshot({path:join(screenshotDir,'watch-text-advisory-detail.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.deepEqual(await rating.evaluate(node=>[...node.querySelectorAll('.tsugi-watch-advisory-title,li')]
      .map(line=>({motion:getComputedStyle(line).animationName,opacity:Number(getComputedStyle(line).opacity)}))),
      [{motion:'none',opacity:1},{motion:'none',opacity:1},{motion:'none',opacity:1}]);
    await page.clock.runFor(7800);
    assert.equal(await rating.getAttribute('data-phase'),'holding','advisory remains readable before its eight-second timeout');
    await page.clock.runFor(250);
    await rating.and(page.locator('[data-phase="collapsing"]')).waitFor();
    await page.clock.runFor(180);
    await rating.waitFor({state:'hidden'});
    console.log('PASS: filtered failure recovery, title loader and region-certified first-frame advisory');
  } catch(error) {
    console.error(error,await page.evaluate(()=>({
      player:document.querySelector('[data-ui="direct-watch-player"]')?.innerText,
      loader:document.querySelector('.tsugi-watch-startup')?.innerHTML,
      stream:document.querySelector('.tsugi-watch-stream-page')?.hidden,
      calls:window.__stremioFixture?.mediaCalls.slice(-10),
    })).catch(()=>undefined));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-opening-failure.png')}).catch(()=>undefined);
    throw error;
  } finally {await page.close();}
}

export async function verifyWatchAutoplayNextBrowser({browser,origin,installDesktopFixture}){
  for(const maxQuality of ['720p','any']){
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(13_000);
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(cap){
        const f=window.__stremioFixture;
        f.boardFixture=true;f.directNextFixture='exact';f.sequence=210;
        const addon=(sourceId,name,resources)=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}});
        f.profiles[0].sources=[addon(103,'Episode metadata',['meta']),addon(102,'Preferred stream addon',['stream'])];
        f.profiles[0].history=[{progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:1',title:'Fixture anime series',episodeTitle:'Episode one',positionMs:18000,durationMs:120000,completed:false},updatedAt:Date.now()}];
        localStorage.setItem('tsugi-watch-autoplay-max-quality',JSON.stringify(cap));
        localStorage.setItem('tsugi.landscape.local-only','true');
      }.toString()+')('+JSON.stringify(maxQuality)+');'});
      await page.goto(origin);
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 2 addons',exact:true}).click();
      const hub=watch.locator('[data-ui="watch-hub-picker"]');
      await hub.locator('[data-watch-destination="standalone"]').click();
      await hub.getByRole('button',{name:'Continue',exact:true}).click();
      await watch.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture anime series'}).first().locator('button').first().click();
      const groups=page.locator('[data-ui="watch-stream-groups"]');
      const episode=watch.locator('[data-ui="watch-item-details"] [data-video-id="tt90002:1:1"]');
      await episode.waitFor();
      if(!await groups.isVisible())await episode.click();
      const version=groups.locator('[data-ui="version"]').filter({hasText:'Matching fixture'});
      await version.getByRole('button',{name:'Prefer format',exact:true}).click();
      await version.getByRole('button',{name:/^(Play|Resume)$/}).click();
      await watch.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
      const consumeCount=()=>page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length);
      assert.equal(await consumeCount(),1,'manual play stays available above the autoplay cap');
      await page.evaluate(()=>{
        const f=window.__stremioFixture;
        f.emitPlayer({type:'player-state',positionMs:119000,durationMs:120000});
        f.emitPlayer({type:'player-ended',reason:'eof',error:null});
      });
      if(maxQuality==='any'){
        await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.filter(m=>m.type==='stremio-consume-grant').length===2);
        await watch.locator('[data-ui="direct-watch-player"]').getByText('Episode two',{exact:true}).waitFor();
      }else{
        const versions=page.locator('[data-ui="watch-player-versions"]');
        await versions.waitFor({timeout:7000}).catch(async error=>{
          console.error('autoplay state:',await page.evaluate(()=>({
            player:document.querySelector('[data-ui="direct-watch-player"]')?.innerText,
            body:document.body.innerText.slice(-1200),
            cap:localStorage.getItem('tsugi-watch-autoplay-max-quality'),
            calls:window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-stream-options').slice(-2),
          }))); throw error;
        });
        assert.equal(await consumeCount(),1,'the preferred 1080p stream cannot bypass a 720p cap');
        await versions.getByText('Alternate fixture',{exact:true}).waitFor();
      }
    }finally{await page.close();}
  }
  console.log('PASS: next-episode autoplay keeps its default path and respects an explicit limit.');
}
