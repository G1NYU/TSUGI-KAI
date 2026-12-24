import assert from 'node:assert/strict';
import { join } from 'node:path';

export function installLowerDiscoverFixture() {
  const bridge = window.aiostreamsApp, listeners = new Set();
  const text = value => ({ runs:[{ text:value }] });
  const image = { musicThumbnailRenderer: { thumbnail: { thumbnails:[
    { url:'https://lh3.googleusercontent.com/lower-discover-fixture=w384-h384', width:384, height:384 },
  ] } } };
  const playlist = index => ({ musicTwoRowItemRenderer: {
    title:text('Mix programme ' + index), navigationEndpoint:{ browseEndpoint:{ browseId:'VLfixturelower' + index } }, thumbnailRenderer:image,
  } });
  const track = index => ({ musicResponsiveListItemRenderer:{
    playlistItemData:{ videoId:'testtrack' + String(index).padStart(2,'0') }, thumbnail:image,
    flexColumns:[{ musicResponsiveListItemFlexColumnRenderer:{ text:text('Easy track ' + index) } },
      { musicResponsiveListItemFlexColumnRenderer:{ text:text('Fixture artist') } }],
  } });
  const shelf = (name, contents) => ({ musicCarouselShelfRenderer: {
    header:{ musicCarouselShelfBasicHeaderRenderer:{ title:text(name) } }, contents,
  } });
  window.__tsugiLowerMoodRequests = [];
  window.__tsugiLowerMixRequests = [];
  window.aiostreamsApp = {
    ...bridge, youtubeMusicMoods:true,
    subscribe(listener) {
      listeners.add(listener);
      const release = bridge.subscribe(listener);
      return () => { listeners.delete(listener); release(); };
    },
    send(message) {
      if (message.type === 'youtube-music-request' && message.operation === 'browse' && /^VLfixturelower\d+$/.test(message.value)) {
        const index = Number(message.value.split('VLfixturelower')[1]);
        const data = [track(30+index),track(50+index)];
        const deliver = () => {
          for (const listener of listeners) listener({ type:'youtube-music-result', request:message.request, data, error:null });
        };
        window.__tsugiLowerMixRequests.push(index);
        if (index === 2) window.__tsugiReleaseSlowMix = deliver;
        else setTimeout(deliver,20);
        return;
      }
      if(message.type !== 'youtube-music-request' || !['home','mood-list','mood-page'].includes(message.operation)) return bridge.send(message);
      const { operation,value,request } = message;
      if(operation!=='home') window.__tsugiLowerMoodRequests.push({ operation,value });
      const genreNames=['African','Arabic','Autumn','Blues','Bollywood & Indian','Classical','Country & Americana','Dance & electronic','Decades','Hip-hop','Rock','Pop','Electronic','Latin','Indie','K-pop','Folk','Metal','Jazz'];
      const moodNames=['Chill music','Christmas','Commute','Energize','Feel good','Focus','Gaming','Party','Romance','Sad','Sleep','Happy'];
      const moodGroup={title:'Genres',items:genreNames.map((title,i)=>({
        title,token:'SAMPLEGENRE'+String(i+1).padStart(3,'0'),
      }))};
      const data = operation==='home' ? [shelf('Song mixes',Array.from({ length:12 },(_,i)=>playlist(i+1))),
        shelf('Take it easy',Array.from({ length:13 },(_,i)=>track(i+1)))] :
        operation==='mood-list' ? { groups:[{title:'Moods & moments',items:moodNames.map((title,i)=>({title,token:'SAMPLEMOOD'+i}))},moodGroup] } :
        { contents:{ singleColumnBrowseResultsRenderer:{ tabs:[{ tabRenderer:{ content:{ sectionListRenderer:{
          contents:[shelf('Selected genre playlists',[playlist(1),playlist(2)])],
        } } } }] } } };
      const deliver = (outcome = 'success') => {
        for(const listener of listeners) listener({ type:'youtube-music-result', request,
          data:outcome === 'empty' ? { groups:[] } : data,
          error:outcome === 'error' ? 'Fixture catalogue unavailable' : null });
      };
      const directoryAttempt = window.__tsugiLowerMoodRequests.filter(entry=>entry.operation==='mood-list').length;
      setTimeout(()=>deliver(operation==='mood-list'&&directoryAttempt===1?'error':
        operation==='mood-list'&&directoryAttempt===2?'empty':'success'),20);
    },
  };
}

export async function verifyMusicDiscoverLowerBrowser({ browser,origin,installDesktopFixture,screenshotDir }) {
  const page = await browser.newPage({ viewport:{ width:1440,height:940 }, locale:'en-GB', reducedMotion:'reduce' });
  page.setDefaultTimeout(20_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const recent = [{ sourceId:yt, playedAt:123000, track:{ id:'abcdefghijk', title:'Recently heard', artist:'Desk artist' } }];
  const errorMessages=[];
  page.on('pageerror',error=>errorMessages.push(error.message));
  try {
    await page.addInitScript({ content:`(${installDesktopFixture.toString()})();(${installLowerDiscoverFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-recent-music-v1',JSON.stringify(${JSON.stringify(recent)}));` });
    await page.route('**/*', route=>{
      const url = route.request().url();
      if(url.includes('lower-discover-fixture')) return route.fulfill({ contentType:'image/svg+xml',
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 42 42"><rect width="42" height="42" fill="#26344a"/><circle cx="23" cy="21" r="13" fill="#dd9b78"/><path d="M0 33l20-13 22 17v5H0Z" fill="#427584"/></svg>' });
      return url.startsWith(origin+'/') ? route.continue() : route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const mood=music.getByRole('region',{name:'Moods & genres',exact:true});
    const recentSection=music.getByRole('region',{name:'Recently played',exact:true});
    const mixes=music.locator('.tsugi-catalog-lane').filter({ has:page.getByRole('heading',{name:'Song mixes',exact:true}) });
    const easy=music.locator('.tsugi-catalog-lane').filter({ has:page.getByRole('heading',{name:'Take it easy',exact:true}) });
    await mixes.waitFor();
    await easy.waitFor();
    const hero=music.getByRole('region',{name:'Featured music',exact:true});
    const heroTitle=hero.getByRole('heading',{name:'Mix programme 1',exact:true});
    await heroTitle.waitFor();
    await mood.getByText('YouTube Music couldn’t load this view.',{exact:true}).waitFor();
    const retry=mood.getByRole('button',{name:'Try again',exact:true});
    await retry.press('Enter');
    await mood.getByText('No categories are available right now.',{exact:true}).waitFor();
    assert.ok(await retry.evaluate(node=>document.activeElement===node),'empty directory leaves Retry focused');
    await retry.press('Enter');
    await mood.getByRole('button',{name:'Chill music',exact:true}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Chill music');
    const directoryRequests=Array.from({length:3},()=>({operation:'mood-list',value:''}));
    await page.evaluate(()=>document.fonts.ready);
    const art = await mood.locator('.oto-mood-topic').evaluateAll(cards => cards.map(card => ({
      title:card.title, image:card.querySelector('img')?.getAttribute('src'),
      fallback:card.querySelector('.oto-category-label-art')?.textContent,
    })));
    const photoPaths = art.flatMap(({ image }) => image ? [image] : []);
    assert.equal(new Set(photoPaths).size, photoPaths.length, 'no photo is reused across mood and genre rows');
    for (const [title, name] of [
      ['Chill music','chill'],['Christmas','christmas'],['Commute','commute'],['Feel good','feel-good'],
      ['African','african'],['Arabic','arabic'],['Autumn','autumn'],['Bollywood & Indian','indian'],
      ['Dance & electronic','dance'],['Electronic','electronic'],
    ]) assert.equal(art.find(card=>card.title===title)?.image,'/design/oto/categories/'+name+'.webp');
    assert.ok(art.find(card=>card.title==='Happy')?.fallback,'a second matching title gets its own vector cover');

    assert.ok(await mood.evaluate(node=>node===node.parentElement.lastElementChild),'Moods & genres follows all shelves in both scroll and Tab order');
    for(const [width,height] of [[2560,1440],[2048,1124],[480,940],[440,900],[390,940]]) {
      await page.setViewportSize({width,height});
      const [copyBox,...sections]=await Promise.all([
        hero.locator('.oto-discover-hero-copy').boundingBox(),
        mood.boundingBox(),recentSection.boundingBox(),mixes.boundingBox(),easy.boundingBox(),
      ]);
      assert.ok(copyBox&&sections.every(box=>box&&Math.abs(box.x-copyBox.x)<1),
        'moods, recent plays and both shelves align with the hero at '+width);
      const actionRow=music.locator('.oto-source-status');
      const mix=actionRow.getByRole('button',{name:'Make me a mix',exact:true});
      const refresh=actionRow.getByRole('button',{name:'Refresh music',exact:true});
      const [mixBox,refreshBox]=await Promise.all([mix.boundingBox(),refresh.boundingBox()]);
      assert.ok(mixBox&&refreshBox&&Math.abs(mixBox.y-refreshBox.y)<1&&
        refreshBox.x-(mixBox.x+mixBox.width)>=6&&refreshBox.x-(mixBox.x+mixBox.width)<=12,
        'Mix and Refresh sit side by side at '+width);
      assert.equal(await music.locator('.oto-topbar').getByRole('button',{name:'Make me a mix'}).count(),0);
      if(screenshotDir&&(width===2048||width===440)) {
        await actionRow.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
        await page.screenshot({path:join(screenshotDir,'Discover-Mix-Refresh-'+width+'.png')});
        await mix.press('Enter');
        const dialog=page.getByRole('dialog',{name:'Make me a mix',exact:true});
        await dialog.waitFor();
        await dialog.getByRole('button',{name:'Close',exact:true}).click();
        await dialog.waitFor({state:'hidden'});
      }
      const featuredCover=await music.locator('.oto-discover-pick-target').first().boundingBox();
      assert.ok(featuredCover&&featuredCover.height>=(width===2048?180:106),'Featured collection artwork is taller at '+width);
      const minCover=width===2048?256:144;
      for(const row of [mixes,easy]) {
        const cover=await row.locator('.oto-discover-tile-cover').first().boundingBox();
        const lane=await row.locator('[data-discover-scroll="covers"]').boundingBox();
        assert.ok(cover&&lane&&cover.width>=minCover&&cover.width<=lane.width&&Math.abs(cover.width-cover.height)<2,
          'Larger square covers fit within each independently scrollable lane at '+width+': '+JSON.stringify(cover));
      }
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'Larger covers do not introduce page overflow at '+width);
      if(screenshotDir&&(width===2048||width===440)) {
        await mixes.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
        await mixes.locator('.oto-discover-tile-cover img').first().evaluate(img=>img.decode());
        await page.screenshot({path:join(screenshotDir,'discover-bigger-covers-'+width+'.png')});
        if(width===2048) {
          await mood.evaluate(node=>node.scrollIntoView({block:'end',behavior:'instant'}));
          await page.screenshot({path:join(screenshotDir,'discover-moods-at-bottom-2048.png')});
        }
      }
      const ink=await heroTitle.evaluate(node=>{
        // An empty inline block reports the real baseline; Canvas reports
        // the font's painted descender rather than the text selection box.
        const probe=document.createElement('span');
        probe.style.cssText='display:inline-block;width:0;height:0;padding:0;margin:0;border:0;vertical-align:baseline';
        node.append(probe);
        try {
          const box=node.getBoundingClientRect(), baseline=probe.getBoundingClientRect().top;
          const style=getComputedStyle(node);
          const context=document.createElement('canvas').getContext('2d');
          context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
          const descent=context.measureText('gypq').actualBoundingBoxDescent;
          const byline=node.nextElementSibling.getBoundingClientRect();
          return {clearance:box.bottom-baseline-descent,gap:byline.top-box.bottom,
            lines:(box.height-parseFloat(style.paddingBlockEnd))/parseFloat(style.lineHeight),clamp:style.webkitLineClamp};
        } finally { probe.remove(); }
      });
      assert.ok(ink.clearance>=1&&ink.gap>=0&&ink.lines<=2.01&&ink.clamp==='2',
        'Discover title keeps the complete descender and its existing two-line limit at '+width+': '+JSON.stringify(ink));
    }
    await page.setViewportSize({width:1440,height:940});
    const loads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    assert.equal(await loads(),0,'Discovery must not start playback');
    const moods=mood.getByRole('region',{name:'Moods & moments',exact:true});
    const genres=mood.getByRole('region',{name:'Genres',exact:true});
    const first=moods.getByRole('button',{name:'Chill music',exact:true});
    const sad=moods.getByRole('button',{name:'Sad',exact:true});
    const genreViewport=genres.locator('[data-discover-scroll]');
    const jazz=genres.getByRole('button',{name:'Jazz',exact:true});
    await first.waitFor();
    assert.equal(await genres.locator('.oto-mood-topic').count(),19,'all provider genres are available without expanding');
    assert.equal(await mood.getByRole('button',{name:/Show more|Show less|Browse moods & genres/}).count(),0);
    assert.deepEqual(await page.evaluate(()=>window.__tsugiLowerMoodRequests),directoryRequests);
    for(const [width,height] of [[2560,1440],[2048,1124],[440,900]]) {
      await page.setViewportSize({width,height});
      const regular=easy.locator('.oto-discover-tile-cover').first();
      for(const [card,art] of [[first,'chill.webp'],[sad,'sad.webp'],[jazz,'jazz.webp']]) {
        const cover=card.locator('.oto-discover-tile-cover');
        const [box,standard]=await Promise.all([cover.boundingBox(),regular.boundingBox()]);
        assert.ok(box&&standard&&Math.abs(box.width-standard.width)<1&&Math.abs(box.height-standard.height)<1,
          'category artwork matches album-cover size at '+width);
        await card.scrollIntoViewIfNeeded();
        const image=cover.locator('img');
        assert.ok((await image.getAttribute('src')).endsWith('/'+art),'category selects its thematic cover');
        // The lazy request can still be queued after the carousel scroll settles.
        const imageHandle=await image.elementHandle();
        await page.waitForFunction(img=>img.complete&&img.currentSrc,imageHandle)
          .catch(error=>{throw new Error(art+' did not finish loading at '+width,{cause:error});});
        const resolution=await image.evaluate(async img=>{
          await img.decode().catch(error=>{throw new Error(img.currentSrc+' could not be decoded',{cause:error});});
          const box=img.getBoundingClientRect();
          return {pixels:Math.min(img.naturalWidth,img.naturalHeight),tile:Math.max(box.width,box.height),
            filter:getComputedStyle(img).filter};
        });
        assert.ok(resolution.pixels>=2*resolution.tile&&resolution.filter==='none',
          art+' paints a sharp 2× cover at '+width+': '+JSON.stringify(resolution));
      }
      await genreViewport.evaluate(node=>{ node.scrollLeft=0; });
      await moods.locator('[data-discover-scroll]').evaluate(node=>{ node.scrollLeft=0; });
      if(screenshotDir) {
        await mood.evaluate(node=>node.scrollIntoView({block:'end',behavior:'instant'}));
        await mood.locator('img').evaluateAll(async images=>{
          await Promise.all(images.filter(img=>{
            const box=img.getBoundingClientRect();
            const lane=img.closest('[data-discover-scroll]').getBoundingClientRect();
            return box.right>lane.left&&box.left<lane.right&&box.bottom>0&&box.top<innerHeight;
          }).map(img=>img.decode()));
        });
        await page.screenshot({path:join(screenshotDir,'Discover-category-cards-'+width+'.png')});
      }
    }
    await jazz.press('Enter');
    assert.equal(await jazz.getAttribute('aria-pressed'),'true');
    await mood.getByRole('heading',{name:'Selected genre playlists',exact:true}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Jazz');
    await mood.getByRole('button',{name:'Back to moods & genres',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.closest('.oto-mood-topic')?.textContent?.trim()==='Jazz');
    assert.deepEqual(await page.evaluate(()=>window.__tsugiLowerMoodRequests),[
      ...directoryRequests,{operation:'mood-page',value:'SAMPLEGENRE019'},
    ]);
    assert.equal(await loads(),0,'Automatically loading and browsing categories does not start music');
    await page.setViewportSize({width:1440,height:940});

    const lane=easy.locator('[data-discover-scroll]');
    const forward=easy.getByRole('button',{name:'Scroll forward',exact:true});
    const back=easy.getByRole('button',{name:'Scroll back',exact:true});
    const cover=easy.locator('.oto-discover-tile-cover').first();
    const overlay=cover.locator('.oto-discover-tile-play');
    await cover.locator('img').waitFor();
    await page.waitForFunction(()=>document.querySelector('.tsugi-catalog-lane:has(h3) img')?.naturalWidth>0);
    assert.equal(await mixes.locator('button.oto-discover-collection-play').count(),12,'Provider-owned playlist cards have independent Play buttons');
    assert.ok(await mixes.locator('.oto-discover-tile-group').first().evaluate(tile=>{
      const cover=tile.querySelector('.oto-discover-tile-cover').getBoundingClientRect();
      const play=tile.querySelector('.oto-discover-collection-play').getBoundingClientRect();
      return Math.abs(tile.getBoundingClientRect().width-cover.width)<2 &&
        Math.abs(cover.width-cover.height)<2 && play.right<=cover.right && play.bottom<=cover.bottom;
    }),'Collection Play stays inside the full-size square artwork');
    assert.equal(await easy.locator('.oto-discover-tile-play').count(),13,'Direct tracks have overlay affordances');
    const mixesViewport=mixes.locator('[data-discover-scroll="covers"]');
    const mixesId=await mixesViewport.getAttribute('id');
    const mixesForward=mixes.getByRole('button',{name:'Scroll forward',exact:true});
    const mixesBack=mixes.getByRole('button',{name:'Scroll back',exact:true});
    const settledOffset=viewport=>viewport.evaluate(node=>new Promise(resolve=>{
      let offset=node.scrollLeft, stable=0;
      const read=()=>{
        const next=node.scrollLeft;
        stable=next===offset ? stable+1 : 0;
        offset=next;
        if(stable>=6) resolve(offset); else requestAnimationFrame(read);
      };
      requestAnimationFrame(read);
    }));
    const waitForBeginning=async (viewport,backButton)=>{
      const id=await viewport.getAttribute('id');
      assert.ok(id);
      assert.equal(await backButton.getAttribute('aria-controls'),id,'Each control owns its own shelf');
      // Scrolling can finish before React publishes the scroll event's new edge state.
      await page.waitForFunction(id=>{
        const node=document.getElementById(id);
        const back=node?.previousElementSibling?.querySelector('button[aria-label="Scroll back"]');
        return node?.scrollLeft<=2 && node.dataset.laneAfter==='true' && back?.getAttribute('aria-disabled')==='true';
      },id);
    };
    await mixesForward.waitFor();
    await waitForBeginning(mixesViewport,mixesBack);
    await waitForBeginning(lane,back);
    assert.notEqual(await mixesViewport.evaluate(node=>getComputedStyle(node).maskImage),'none');
    for (const viewport of [mixesViewport,lane,genreViewport]) {
      assert.equal(await viewport.evaluate(node=>getComputedStyle(node).scrollbarWidth),'none','Discover hides the visual scrollbar only');
      assert.equal(await viewport.evaluate(node=>getComputedStyle(node).overflowX),'auto','Discover still uses native horizontal scrolling');
    }
    for (const reducedMotion of ['reduce','no-preference']) {
      await page.emulateMedia({reducedMotion});
      await mixesViewport.press('ArrowRight');
      await page.waitForFunction(id=>document.getElementById(id)?.scrollLeft>2,mixesId);
      await mixesBack.click();
      await waitForBeginning(mixesViewport,mixesBack);
      assert.ok(await settledOffset(mixesViewport)<=2,'Back remains at the edge when it interrupts a keyboard scroll');
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await mixesForward.press('Enter');
    await page.waitForFunction(id=>{
      const node=document.getElementById(id);
      return node?.scrollLeft>0 && node.previousElementSibling?.querySelector('button[aria-label="Scroll back"]')?.getAttribute('aria-disabled')==='false';
    },await mixesViewport.getAttribute('id'));
    assert.equal(await lane.evaluate(node=>node.scrollLeft),0,'Moving Song mixes does not scroll Take it easy');
    await mixesBack.click();
    await waitForBeginning(mixesViewport,mixesBack);
    assert.equal(await mixesBack.getAttribute('aria-disabled'),'true','Song mixes stays at its own beginning');
    for(const width of [1440,768,480]){
      await page.setViewportSize({width,height:940});
      await easy.scrollIntoViewIfNeeded();
      const bounds=await lane.evaluate(node=>{const box=node.getBoundingClientRect();return {left:box.left,right:box.right,edge:innerWidth,scrollWidth:document.documentElement.scrollWidth};});
      assert.ok(bounds.left>=-1&&bounds.right<=bounds.edge+1&&bounds.scrollWidth<=bounds.edge+1,'No viewport-level clipping at '+width);
      assert.ok(await genres.locator('[data-discover-scroll]').evaluate(node=>new Set(Array.from(node.querySelectorAll('button'),child=>Math.round(child.getBoundingClientRect().top))).size===1),'Genres must stay one visual row');
      assert.ok(await cover.evaluate(node=>Math.abs(node.getBoundingClientRect().width-node.getBoundingClientRect().height)<2),'Cover tile stays square');
      await forward.waitFor();
      await waitForBeginning(lane,back);
      assert.notEqual(await lane.evaluate(node=>getComputedStyle(node).maskImage),'none');
      assert.equal(await back.getAttribute('aria-disabled'),'true');
      await forward.focus();
      for(let clicks=0;clicks<13&&await forward.getAttribute('aria-disabled')!=='true';clicks++){
        const prior=await lane.evaluate(node=>node.scrollLeft);
        await forward.press('Enter');
        await page.waitForFunction(({id,before})=>{
          const node=document.getElementById(id);
          if (!node || node.scrollLeft<=before) return false;
          const remaining=node.scrollWidth-node.clientWidth-node.scrollLeft;
          return (remaining>2)===(node.dataset.laneAfter==='true');
        },{id:await lane.getAttribute('id'),before:prior});
      }
      assert.equal(await forward.getAttribute('aria-disabled'),'true','At end the forward action is inactive');
      assert.equal(await lane.getAttribute('data-lane-after'),null,'Last card is no longer faded');
      assert.equal(await lane.evaluate(node=>getComputedStyle(node).maskImage),'none');
      assert.equal(await forward.evaluate(node=>node===document.activeElement),true,'Keyboard focus stays in carousel controls at the edge');
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,'discover-lower-'+width+'.png')});
      for(let clicks=0;clicks<13&&await back.getAttribute('aria-disabled')!=='true';clicks++){
        const prior=await lane.evaluate(node=>node.scrollLeft);
        await back.click();
        await page.waitForFunction(({id,before})=>{
          const node=document.getElementById(id);
          const control=node?.previousElementSibling?.querySelector('button[aria-label="Scroll back"]');
          return node?.scrollLeft<before && (node.scrollLeft<=2)===(control?.getAttribute('aria-disabled')==='true');
        },{id:await lane.getAttribute('id'),before:prior});
      }
      await waitForBeginning(lane,back);
    }
    await page.setViewportSize({width:1440,height:940});
    await mixesViewport.hover();
    const wheelStart=await settledOffset(mixesViewport);
    await page.mouse.wheel(250,0);
    await page.waitForFunction(({id,before})=>document.getElementById(id)?.scrollLeft>before+2,{id:mixesId,before:wheelStart});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.emulateMedia({reducedMotion:'reduce'});
    await first.hover();
    assert.equal(await first.locator('.oto-discover-tile-cover').evaluate(node=>getComputedStyle(node).transform),'none','Reduced motion disables category lift');
    const easyTrack=easy.getByRole('button',{name:/Easy track 1 Fixture artist/});
    await easyTrack.hover();
    assert.equal(await overlay.evaluate(node=>getComputedStyle(node).opacity),'1','Track overlay visible on pointer hover');
    assert.equal(await cover.evaluate(node=>getComputedStyle(node).transform),'none','Reduced Motion disables lift');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'discover-lower-track-hover.png')});
    await mixes.getByRole('button',{name:'Mix programme 1',exact:true}).click();
    const collection=music.locator('[data-ui="music-collection-workspace"]');
    await collection.getByRole('heading',{name:'Mix programme 1',exact:true}).waitFor();
    assert.equal(await loads(),0,'Playlist opens its provider collection without starting playback');
    await collection.getByRole('button',{name:'Back to music',exact:true}).click();
    const slowMix=mixes.getByRole('button',{name:'Play Mix programme 2',exact:true});
    const playMix=mixes.getByRole('button',{name:'Play Mix programme 3',exact:true});
    await slowMix.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>window.__tsugiLowerMixRequests.includes(2));
    assert.equal(await slowMix.getAttribute('aria-busy'),'true');
    assert.equal(await loads(),0,'Loading a playlist does not change the active queue yet');
    await playMix.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(msg=>msg.type==='music-audio-load'));
    assert.equal(await collection.count(),0,'Independent Play does not open the collection view');
    await music.getByText('Easy track 33',{exact:true}).first().waitFor();
    assert.equal(await loads(),1,'The selected mix starts its first provider-owned track');
    await page.evaluate(()=>window.__tsugiReleaseSlowMix());
    assert.equal(await loads(),1,'A superseded collection response cannot start another track');
    await easyTrack.click();
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length===2);
    assert.equal(await loads(),2,'A real track uses the native player');
    await recentSection.getByRole('button',{name:/Recently heard/}).click();
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length===3);
    assert.equal(await recentSection.getByRole('button',{name:/Recently heard/}).getAttribute('data-playing'),'true');
    assert.deepEqual(errorMessages,[]);
    console.log('PASS: lower Discover automatically loads themed, album-sized category cards, native and keyboard scroll without bars, and playback/navigation at wide and compact widths.');
  } finally { await page.close(); }
}
