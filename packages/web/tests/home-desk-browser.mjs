import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyHomeDeskBrowser({ browser,origin,installDesktopFixture,screenshotDir,fixtureArt }) {
  const page=await browser.newPage({viewport:{width:1440,height:996}, deviceScaleFactor:1.25, locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(18000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const imagery=fixtureArt??await readFile(new URL('../public/design/launch/welcome-city.webp',import.meta.url));
  try{
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/__tsugi_read/page/'))return route.fulfill({contentType:'image/webp',body:imagery});
      if(url.startsWith(origin+'/'))return route.continue();
      if(url==='https://images.metahub.space/background/medium/tt10001/img')return route.fulfill({contentType:'image/webp',body:imagery});
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      if(window.top!==window)return;
      const shell=window.aiostreamsApp,send=shell.send.bind(shell);
      window.__homeWindowIntents=[];
      shell.send=message=>{
        if(['window-drag','window-resize','window-maximize'].includes(message.type))window.__homeWindowIntents.push(message.type);
        return send(message);
      };
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"welcome"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi-vault-intro','seen');
      const sourceId='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:sourceId,kind:'youtube-music',url:'https://music.youtube.com/'}]));
      localStorage.setItem('tsugi-recent-music-v1',JSON.stringify([{sourceId,playedAt:1760000000000,track:{id:'abcdefghijk',title:localStorage.getItem('tsugi-fixture-song-title')??'Again',artist:'Original artist'}}]));
      const f=window.__stremioFixture;f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture stream',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      f.profiles[0].history=[{updatedAt:1760000001500,progress:{mediaType:'series',itemId:'tt10001',videoId:'tt10001:2:7',title:'Neon After Rain',episodeTitle:'Seventh episode',positionMs:2340000,durationMs:6720000,completed:false}}];
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify({[JSON.stringify(['series','tt10001','tt10001:2:7'])]:['https://images.metahub.space/background/medium/tt10001/img']}));
    }.toString()+')();'});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const home=page.locator('[data-page="desktop-landing"]'),hero=home.locator('.feature'),queue=home.locator('.queue'),dock=home.locator('.dock');
    const exact=hero.getByRole('heading',{name:'Neon After Rain',exact:true});
    await page.locator('#splash').waitFor({state:'detached'});
    await queue.getByRole('button',{name:/Neon After Rain/}).click();
    await exact.waitFor();
    await page.waitForFunction(()=>!!document.querySelector('.art-layer img')?.naturalWidth);
    assert.match(await hero.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),/linear-gradient/,'actual title art retains its text scrim');
    await queue.getByRole('button',{name:/Again/}).click();
    const again=hero.getByRole('heading',{name:'Again',exact:true});
    for(const width of [1638,390,320]) {
      await page.setViewportSize({width,height:899});
      await again.waitFor();
      await page.evaluate(()=>document.fonts.ready);
      const ink=await again.evaluate(node=>{
        const styles=getComputedStyle(node),title=node.getBoundingClientRect();
        // Locate the actual inline baseline, then measure the descender from the
        // exact font used to draw the heading (the range box is not the glyph ink).
        const marker=document.createElement('span');
        marker.style='display:inline-block;width:0;height:0;padding:0';
        node.append(marker);
        const baseline=marker.getBoundingClientRect().top;
        marker.remove();
        const canvas=document.createElement('canvas').getContext('2d');
        canvas.font=styles.fontWeight+' '+styles.fontSize+' '+styles.fontFamily;
        const descender=canvas.measureText(node.textContent).actualBoundingBoxDescent;
        const feature=node.closest('.feature'),box=feature.getBoundingClientRect();
        const actions=feature.querySelector('.actions').getBoundingClientRect(),top=feature.querySelector('.feature-top').getBoundingClientRect();
        return {family:styles.fontFamily,descender,clearance:title.bottom-baseline-descender,
          titleGap:title.top-top.bottom,lifts:box.bottom-actions.bottom,laidOut:title.top>top.bottom&&title.bottom<actions.top&&actions.bottom<box.bottom,
          thumbnailFilter:getComputedStyle(document.querySelector('.queue [data-ui="resume-fallback-art"][data-kind="music"]')).filter};
      });
      assert.match(ink.family,/Outfit/);
      assert.ok(ink.descender>0&&ink.clearance>=1,'Clamped Again heading clears rather than clips the real descender at '+width+'px: '+JSON.stringify(ink));
      assert.ok(ink.laidOut&&ink.lifts>=(width===1638?65:38),'Title and buttons are raised and clear of the header at '+width+'px: '+JSON.stringify(ink));
      assert.ok(ink.titleGap>=18&&ink.titleGap<=36,'Title stays close to Continue listening instead of sinking when the card stretches: '+width+'px '+JSON.stringify(ink));
      assert.equal(ink.thumbnailFilter,'none','frost stays behind the row, not over thumbnail art');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-again-dpr125-'+width+'.png'),animations:'disabled'});
    }
    await page.evaluate(()=>localStorage.setItem('tsugi-fixture-song-title','八方來財(Stacks from All Sides)'));
    await page.setViewportSize({width:1440,height:996});
    await page.reload({waitUntil:'domcontentloaded'});
    await exact.waitFor();
    await page.locator('#splash').waitFor({state:'detached'});
    const wallpaper=await home.evaluate(async node=>{
      const style=getComputedStyle(node,'::before');
      const src=style.backgroundImage.match(/url\("([^"]+home-ocean\.jpg)"\)/)?.[1];
      const image=new Image();
      if(src){image.src=src;await image.decode();}
      const mast=node.querySelector('.mast'),mastStart=mast.getBoundingClientRect().top;
      const dragStrip=40;
      const controls=document.querySelector('[data-ui="window-controls"]');
      const button=controls?.querySelector('button');
      const box=button?.getBoundingClientRect();
      const aboveArt=box&&document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('[data-ui="window-controls"]')===controls;
      return {position:style.position,inset:style.inset,pointer:style.pointerEvents,fade:style.backgroundImage.includes('98%'),
        intrinsic:[image.naturalWidth,image.naturalHeight],aboveArt,mastStart,toolbarBelowDragStrip:[...mast.querySelectorAll(".mast-inner button")].every(button=>button.getBoundingClientRect().top>dragStrip)};
    });
    assert.deepEqual(wallpaper,{position:'fixed',inset:'0px',pointer:'none',fade:true,intrinsic:[2048,1152],aboveArt:true,mastStart:0,toolbarBelowDragStrip:true},'the sea wallpaper and one continuous mast surface reach the top, with the controls still below the native drag strip');
    await page.mouse.click(100,16);
    await page.mouse.click(100,1);
    await page.mouse.dblclick(100,16);
    assert.deepEqual(await page.evaluate(()=>window.__homeWindowIntents),['window-drag','window-resize','window-drag','window-maximize'],'native shell receives the correct move, resize and double-click intents through the wallpaper');
    await page.emulateMedia({forcedColors:'active'});
    assert.equal(await home.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),'none','forced-colors mode suppresses wallpaper');
    await page.emulateMedia({forcedColors:'none'});
    const introTool=home.getByRole('button',{name:'Introduction',exact:true});
    await page.emulateMedia({reducedMotion:'no-preference'});
    const beforeHover=await introTool.boundingBox();
    const animation=await page.context().newCDPSession(page);
    await animation.send('Animation.enable');
    await animation.send('Animation.setPlaybackRate',{playbackRate:.1});
    await introTool.hover();
    const slowHover=await introTool.evaluate(button=>{
      void getComputedStyle(button).backgroundColor;
      const transitions=button.getAnimations();
      for(const transition of transitions)transition.playbackRate=.1;
      return transitions.map(transition=>transition.effect?.getTiming().duration);
    });
    assert.ok(slowHover.length>0&&slowHover.every(duration=>typeof duration==='number'&&duration<=150),'toolbar hover can slow to 10% without a long transition');
    assert.deepEqual(await introTool.boundingBox(),beforeHover,'toolbar hover never moves or resizes the button');
    await animation.send('Animation.setPlaybackRate',{playbackRate:1});
    await animation.detach();
    await page.mouse.move(10,180);
    await page.emulateMedia({reducedMotion:'reduce'});
    await introTool.hover();
    assert.equal(await introTool.evaluate(button=>getComputedStyle(button).transitionDuration),'0s','the reduced-motion toolbar still changes state instantly');
    await page.mouse.move(10,180);
    const bookOrSong=queue.getByRole('button',{name:/Stacks from All Sides/});
    const fallback=bookOrSong.locator('[data-ui="resume-fallback-art"][data-kind="music"]');
    await fallback.waitFor();
    assert.match(await fallback.getAttribute('src'),/up-next-music-scene[.]/,'the approved asset is used only when there is no music cover');
    assert.equal(await fallback.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192,'the music scene is available in the artwork bundle');
    const mangaFallback=queue.locator('[data-ui="resume-fallback-art"][data-kind="manga"]');
    await mangaFallback.waitFor();
    assert.match(await mangaFallback.getAttribute('src'),/up-next-manga-scene[.]/);
    assert.equal(await mangaFallback.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
    assert.equal(await hero.locator('[data-ui="resume-fallback-art"]').count(),0,'illustrations are restricted to thumbnails');
    assert.equal(await queue.getByRole('button',{name:/Neon After Rain/}).locator('.thumb img').evaluate(img=>img.decode().then(()=>getComputedStyle(img).filter)),'none','real title art remains sharp');
    await bookOrSong.press('Enter');
    const songHeading=hero.getByRole('heading',{name:'八方來財(Stacks from All Sides)',exact:true});
    await songHeading.waitFor();
    const textured=[
      hero.locator('.chip'),
      hero.getByRole('button',{name:'Details',exact:true}),
      home.getByRole('button',{name:'Manage downloads',exact:true}),
    ];
    for (const control of textured) {
      const style=await control.evaluate(node=>{
        const css=getComputedStyle(node);
        return {image:css.backgroundImage,blur:css.backdropFilter,radius:css.borderTopLeftRadius,expectedRadius:node.matches('button')?'11px':'999px'};
      });
      assert.match(style.image,/^linear-gradient/);
      assert.doesNotMatch(style.image,/repeating/);
      assert.match(style.blur,/blur\(9px\)/);
      assert.equal(style.radius,style.expectedRadius,'Home action buttons use Silk while the media badge remains a pill');
    }
    await page.emulateMedia({forcedColors:'active'});
    for (const control of textured) {
      assert.equal(await control.evaluate(node=>getComputedStyle(node).backgroundImage),'none');
    }
    await page.emulateMedia({forcedColors:'none'});
    for (const width of [2048,390,320]) {
      await page.setViewportSize({width,height:996});
      await page.evaluate(()=>document.fonts.ready);
      const song=await songHeading.evaluate(node=>{
        const range=document.createRange();range.selectNodeContents(node);
        const lines=new Set([...range.getClientRects()].map(box=>Math.round(box.bottom)));
        const box=node.getBoundingClientRect(),hero=node.closest('.feature').getBoundingClientRect();
        const actions=node.closest('.story').querySelector('.actions').getBoundingClientRect();
        return {lines:lines.size,bottom:hero.bottom-actions.bottom,contained:box.left>=hero.left&&box.right<=hero.right&&node.scrollWidth<=node.clientWidth+1};
      });
      assert.equal(song.contained,true,`Music headline stays inside the card at ${width}px`);
      assert.ok(song.bottom>=(width===2048?48:32),`Listening title and actions are lifted within the card at ${width}px`);
      if(width===2048)assert.equal(song.lines,1,'the reported mixed-script track fits on one line when there is room');
      else assert.ok(song.lines>1,'a narrow window can wrap instead of cutting off the track name');
      await hero.getByRole('button',{name:'Details',exact:true}).waitFor();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`home-song-title-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:996});
    const glass=await home.evaluate(node=>{
      const feature=node.querySelector('.feature'),next=node.querySelector('.queue');
      const heroStyle=getComputedStyle(feature),upNextStyle=getComputedStyle(next);
      return {hero:heroStyle.backgroundImage,upNext:upNextStyle.backgroundImage,filter:heroStyle.backdropFilter,queueFilter:upNextStyle.backdropFilter,scrim:getComputedStyle(feature,'::before').content};
    });
    assert.equal(glass.hero,glass.upNext,'the feature fallback and Up Next use the same frosted fill');
    assert.equal(glass.filter,glass.queueFilter);
    assert.match(glass.filter,/blur\(20px\)/);
    assert.equal(glass.scrim,'none','an empty media cover does not black out the wallpaper behind the glass');
    assert.equal(await bookOrSong.getAttribute('aria-pressed'),'true');
    assert.ok(await bookOrSong.evaluate(button=>document.activeElement===button),'selection does not steal focus');
    assert.equal(await hero.getByRole('progressbar').count(),0,'play history is not fabricated into playback progress');
    const manga=queue.getByRole('button',{name:/Tsugi Original Fixture/});
    await manga.click();
    await page.waitForFunction(()=>{const art=document.querySelector('.art-layer[data-kind="manga"] img');return art?.src.startsWith('blob:')&&art.naturalWidth>0;});
    const privateArtKeys=await page.evaluate(async()=>{
      if(!(await indexedDB.databases()).some(db=>db.name==='aiostreams-web-cache'))return [];
      return new Promise((resolve,reject)=>{
        const request=indexedDB.open('aiostreams-web-cache');
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{
          const db=request.result;
          if(!db.objectStoreNames.contains('entries')){db.close();resolve([]);return;}
          const rows=db.transaction('entries').objectStore('entries').getAllKeys();
          rows.onsuccess=()=>{db.close();resolve(rows.result.filter(id=>typeof id==='string'&&id.startsWith('blob:')));};
          rows.onerror=()=>{db.close();reject(rows.error);};
        };
      });
    });
    assert.deepEqual(privateArtKeys,[],'native reading artwork is displayed without entering the Movies & TV cache');
    const film=queue.getByRole('button',{name:/Neon After Rain/});
    await film.click();await exact.waitFor();
    assert.equal(await hero.getByRole('progressbar').getAttribute('value'),String(2340000/6720000*100));
    const details=hero.getByRole('button',{name:'Details',exact:true});
    await details.click();await home.getByRole('dialog',{name:'Neon After Rain',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.ok(await details.evaluate(el=>document.activeElement===el),'Details restores focus on Escape');
    await page.waitForFunction(()=>!document.querySelector('.home-detail').open);

    // Reproduce the reported Windows screenshot through the real Introduction,
    // with the returning Home visible behind the modal while colors change.
    await home.getByRole('button',{name:'Introduction',exact:true}).click();
    const introduction=home.getByRole('dialog',{name:'Make Tsugi yours',exact:true});
    await introduction.waitFor();
    const homePaint=()=>home.evaluate(node=>{
      const paint=(selector,pseudo)=>getComputedStyle(selector?node.querySelector(selector):node,pseudo);
      return {
        canvas:paint().backgroundColor, atmospheric:paint(null,'::before').backgroundImage,
        mast:paint('.mast').backgroundColor, dock:paint('.tsugi-hub-dock-lens').backdropFilter,
        ink:paint('.titlebar h1').color, accent:paint('.titlebar .dot').color,
        feature:paint('.feature').backgroundImage, queue:paint('.queue').backgroundImage, selected:paint('.queue-item[aria-pressed=true]').backgroundImage,
        primary:paint('.feature .primary').backgroundColor, onAccent:paint('.feature .primary').color,
      };
    });
    let previous;
    for(const [label,id,canvas,ink] of [
      ['Matte black','matte','rgb(8, 9, 11)','rgb(232, 232, 235)'],
      ['Mocha','mocha','rgb(17, 17, 27)','rgb(205, 214, 244)'],
      ['Ink','aio-dark','rgb(9, 13, 16)','rgb(232, 237, 240)'],
      ['Deep Tide','deep-tide','rgb(16, 32, 33)','rgb(231, 241, 236)'],
    ]){
      await introduction.getByRole('button',{name:label,exact:true}).click();
      await page.waitForFunction(selected=>document.documentElement.dataset.tsugiTheme===selected,id);
      const actual=await homePaint();
      assert.equal(actual.canvas,canvas,`${label}: Home canvas changes while the modal stays open`);
      assert.equal(actual.ink,ink,`${label}: Home title follows theme ink`);
      assert.equal(actual.feature,actual.queue,`${label}: both Home cards use the same palette-derived glass`);
      assert.notEqual(actual.atmospheric,'none','the prototype keeps its atmospheric canvas wash');
      assert.notEqual(actual.dock,'none','the prototype keeps its glass-like dock');
      if(previous)for(const key of ['atmospheric','mast','feature','selected']){
        assert.notEqual(actual[key],previous[key],`${label}: Home ${key} also follows the palette live`);
      }
      previous=actual;
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-introduction-theme-'+id+'.png'),animations:'disabled'});
    }
    await introduction.getByRole('button',{name:'Mint',exact:true}).click();
    await page.waitForFunction(()=>document.documentElement.dataset.tsugiAccent==='mint');
    const mint=await homePaint();
    assert.equal(mint.canvas,previous.canvas,'accent choice does not replace the base palette');
    assert.equal(mint.accent,'rgb(124, 222, 181)','Home eyebrow/period follows the chosen Mint accent');
    assert.equal(mint.primary,'rgb(124, 222, 181)','the real playback action uses the chosen accent, not fixed orange');
    assert.notEqual(mint.selected,previous.selected,'the selected resume entry uses the chosen accent');
    assert.equal(mint.onAccent,'rgb(16, 18, 20)','the shared on-accent ink stays readable');
    await introduction.getByRole('button',{name:'Back',exact:true}).click();
    await introduction.waitFor({state:'hidden'});
    assert.deepEqual(await homePaint(),mint,'the same palette remains applied after Introduction closes');
    await home.locator('.titlebar h1').click();
    for(const width of [2560,1440,1040,768,390]){
      await page.setViewportSize({width,height:996});
      await page.evaluate(()=>document.fonts.ready);
      const oceanSize=await home.evaluate(node=>getComputedStyle(node,'::before').getPropertyValue('--desk-ocean-size').trim());
      assert.equal(oceanSize==='cover',width<=760,'compact gets its own wallpaper crop');
      assert.ok(await home.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'home fits horizontally');
      assert.ok(await home.evaluate(el=>{
        const outer=el.getBoundingClientRect(),dock=el.querySelector('.dock').getBoundingClientRect();
        const left=dock.left-outer.left,right=outer.right-dock.right;
        return left>=14&&left<=65&&Math.abs(left-right)<1;
      }),`Home uses normal edge padding, not a centered width cap at ${width}px`);
      assert.ok(await home.evaluate(el=>el.querySelector('.mast').getBoundingClientRect().bottom<=el.querySelector('h1').getBoundingClientRect().top),'the native titlebar and toolbar never cover the Home heading');
      assert.equal(await hero.locator('.primary').evaluate(el=>getComputedStyle(el).color),'rgb(16, 18, 20)','the accent action keeps its readable on-accent color');
      const alignment=await home.locator('.mast').evaluate(el=>{
        const mid=node=>{const box=node.getBoundingClientRect();return (box.top+box.bottom)/2;};
        return {wordmark:mid(el.querySelector('.tsugi-brand-wordmark')),crumb:mid(el.querySelector('.crumb')),controls:mid(el.querySelector('.tool'))};
      });
      assert.ok(Math.abs(alignment.wordmark-alignment.crumb)<=1,'the wordmark sits on the Home label centerline');
      if(width>485)assert.ok(Math.abs(alignment.wordmark-alignment.controls)<=1,'the brand and utility controls share the header centerline');
      assert.ok(await dock.locator('button').evaluateAll(nodes=>nodes.length===4&&nodes.every(button=>{const box=button.getBoundingClientRect(),icon=button.querySelector('svg').getBoundingClientRect();return box.width>=52&&box.height>=52&&icon.left>=box.left&&icon.right<=box.right;})),'all four dock targets and glyphs fit');
      assert.equal(await home.locator('.vault-copy .hub-icon').evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)','Vault summary keeps its plain glyph');
      assert.ok(await dock.locator('button').evaluateAll(nodes=>nodes.every(button=>button.getBoundingClientRect().height>=44)),'whole dock entries retain their hit area');
      const positions=await home.locator('.scene').evaluate(el=>{
        const art=el.querySelector('.feature').getBoundingClientRect(),queue=el.querySelector('.queue').getBoundingClientRect();
        return {sameRow:Math.abs(art.y-queue.y)<2,below:queue.y>=art.bottom};
      });
      assert.equal(width>780?positions.sameRow:positions.below,true);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-media-desk-'+width+'.png'),animations:'disabled',fullPage:true});
    }
    await page.setViewportSize({width:1440,height:996});
    await queue.getByRole('button',{name:'Open Up next',exact:true}).click();
    const upNext=home.getByRole('dialog',{name:'Up next',exact:true});
    await upNext.getByRole('heading',{name:'Neon After Rain',exact:true}).waitFor();
    const seenManga=upNext.locator('article').filter({has:page.getByRole('heading',{name:'Tsugi Original Fixture',exact:true})});
    const cachedArt=seenManga.locator('.un-thumb img[src^="blob:"]');
    await cachedArt.waitFor();
    assert.ok(await cachedArt.evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),'a real cached manga cover replaces its placeholder');
    await page.keyboard.press('Escape');
    await hero.getByRole('button',{name:'Resume episode',exact:true}).click();
    await page.waitForFunction(()=>window.__stremioFixture.streamQuery?.videoId==='tt10001:2:7');
    await page.getByRole('dialog',{name:'Choose your stream',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
