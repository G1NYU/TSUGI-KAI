// Full opt-in path using original deterministic native fixtures only.
import assert from 'node:assert/strict';
import { join } from 'node:path';

function installStoryFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
  const host=window.aiostreamsApp;
  host.storyCatalogue=true;
  const send=host.send.bind(host),subscribe=host.subscribe.bind(host),listeners=new Set();
  const f=window.__storyFixture={searches:[],cancellations:[],resolutions:[],loads:[],stops:0,pending:null};
  const emit=message=>{for(const listener of listeners)listener(message);};
  host.subscribe=listener=>{listeners.add(listener);const remove=subscribe(listener);return()=>{listeners.delete(listener);remove();};};
  f.complete=(request,title='Original long story fixture')=>emit({type:'youtube-music-result',request,error:null,data:[
    {id:'abcdefghijk',title,creator:'Original fixture creator',duration:7200},
    {id:'abcdefghijl',title:'A one-hour illustrated story',creator:'Fixture channel A',duration:3600},
    {id:'abcdefghijm',title:'B kingdom-building marathon',creator:'Fixture channel B',duration:10800},
    {id:'abcdefghijn',title:'C six-hour survival adventure',creator:'Fixture channel C',duration:21600},
    {id:'abcdefghijo',title:'D ten-hour visual story',creator:'Fixture channel D',duration:36000},
    {id:'abcdefghijp',title:'E '+('Long title '.repeat(20)),creator:'Fixture channel E',duration:14400},
  ]});
  f.completePage=(request,page,rows,hasMore,scanned=100)=>emit({type:'youtube-music-result',request,error:null,data:{rows,page,hasMore,scanned}});
  f.fail=(request)=>emit({type:'youtube-music-result',request,error:'Fixture search failure',data:null});
  f.completeSingle=(request,id,title)=>emit({type:'youtube-music-result',request,error:null,data:[{id,title,creator:'Fixture creator',duration:7200}]});
  f.completeExact=(request,row)=>emit({type:'youtube-music-result',request,error:null,data:[row]});
  f.position=positionMs=>emit({type:'player-state',positionMs,durationMs:f.durationMs??7200000,paused:false});
  f.completeVideo=(request,url='https://tsugi-story.invalid/play/1')=>emit({type:'youtube-resolved',request,url,originalLanguage:'en'});
  host.send=message=>{
    if(message.type==='youtube-music-request'&&message.operation==='stories'){
      f.searches.push({request:message.request,category:message.value});f.pending=message.request;return;
    }
    if(message.type==='youtube-music-request'&&message.operation==='story-stop'){
      f.cancellations.push(message.request);if(f.pending===message.request)f.pending=null;return;
    }
    if(message.type==='youtube-music-request'&&message.operation==='story-play'){
      f.resolutions.push(message.value);f.videoRequest=message.request;
      if(!f.holdVideo)queueMicrotask(()=>f.completeVideo(message.request,f.visualUnavailable?null:'https://tsugi-story.invalid/play/1'));return;
    }
    if(message.type==='player-load'){
      f.loads.push({url:message.url,startMs:message.startMs});
      queueMicrotask(()=>{
        emit({type:'player-event',name:'start'});
        emit({type:'player-tracks',tracks:[{id:'1',type:'audio',title:'English',language:'eng',default:true,forced:false,hearingImpaired:false,visualImpaired:false,external:false}]});
        emit({type:'player-state',positionMs:message.startMs,durationMs:f.durationMs??7200000,paused:false,volume:1,maxVolume:1,muted:false,speed:1,audio:'1',subtitle:null});
        emit({type:'player-event',name:'loaded'});emit({type:'player-event',name:'restart'});
      });return;
    }
    if(message.type==='player-stop'){f.stops++;return;}
    if(message.type==='player-seek'){queueMicrotask(()=>f.position(message.positionMs));return;}
    if(message.type==='player-set'){queueMicrotask(()=>emit({...message,type:'player-state'}));return;}
    if(message.type==='fullscreen'){queueMicrotask(()=>emit({type:'fullscreen',value:false}));return;}
    return send(message);
  };
}

export async function verifyStoriesBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStoryFixture.toString()+')();'});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64');
    await page.route('https://i.ytimg.com/vi/**',route=>route.fulfill({contentType:'image/png',body:png}));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const manga=page.locator('[data-page="read"]'),books=page.locator('[data-page="books"]'),stories=page.locator('[data-page="stories"]');
    const menu=scope=>scope.locator('.tsugi-reading-rail');
    const entry=scope=>menu(scope).getByRole('button',{name:'AI Slop Stories',exact:true});
    const dialog=page.locator('dialog.tsugi-global-settings');
    const toggle=dialog.locator('[data-ui="story-opt-in"]').getByRole('checkbox');
    const openSettings=async scope=>{await menu(scope).getByRole('button',{name:'App settings',exact:true}).click();await toggle.waitFor();};
    const closeSettings=()=>dialog.getByRole('button',{name:'Close',exact:true}).click();
    const searchCount=()=>page.evaluate(()=>window.__storyFixture.searches.length);
    const refresh=()=>stories.getByRole('button',{name:'Refresh',exact:true}).click();
    const request=()=>page.evaluate(()=>window.__storyFixture.searches.at(-1).request);
    const history=()=>page.evaluate(()=>localStorage.getItem('tsugi-ai-stories-history-v1'));
    const library=()=>page.evaluate(()=>localStorage.getItem('tsugi-ai-stories-library-v1'));
    const section=()=>stories.getByRole('navigation',{name:'Story sections',exact:true});
    const tab=name=>section().getByRole('button',{name,exact:true}).click();
    const discover=stories.locator('[data-ui="story-discover"]');
    const cards=scope=>scope.locator('[data-ui="story-result"]');
    const exactCard=scope=>scope.locator('[data-story-id="abcdefghijk"]');
    const countCards=async(scope,count)=>{await page.waitForFunction(({ui,count})=>document.querySelectorAll('[data-ui="'+ui+'"] [data-ui="story-result"]').length===count,{ui:await scope.getAttribute('data-ui'),count});};
    const assertContained=async()=>{
      assert.ok(await stories.locator('.tsugi-reading-content').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'hub must not horizontally overflow');
      assert.ok(await stories.locator('[data-ui="story-result"],.tsugi-story-hero,.tsugi-story-moods > button,.tsugi-story-resume-card').evaluateAll(rows=>rows.every(row=>row.scrollWidth<=row.clientWidth+1)),'story surfaces must stay contained');
    };
    await manga.waitFor({state:'visible'});
    assert.equal(await entry(manga).count(),0);
    assert.equal(await searchCount(),0);
    await menu(manga).getByRole('button',{name:'Books',exact:true}).click();
    await books.waitFor({state:'visible'});assert.equal(await entry(books).count(),0);
    assert.equal(await menu(books).evaluate(node=>getComputedStyle(node).borderInlineEndWidth),'0px','Books has no rail divider');
    await openSettings(books);assert.equal(await toggle.isChecked(),false);
    await toggle.check();await closeSettings();
    await entry(books).click();await stories.waitFor({state:'visible'});
    const sectionGlide=section().locator('.tsugi-selection-glide[data-ready]:not([hidden])');
    await sectionGlide.waitFor();
    assert.equal(await sectionGlide.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','story navigation honors reduced motion');

    assert.equal(await menu(stories).evaluate(node=>getComputedStyle(node).borderInlineEndWidth),'0px','Stories has no rail divider');
    const storyHeader=stories.locator('.tsugi-reading-header');
    const title=storyHeader.getByRole('heading',{name:'AI Slop Stories',level:1,exact:true});
    const titleStyle=await title.evaluate(async node=>{
      const {fontFamily,fontSize,fontWeight}=getComputedStyle(node);
      const loaded=await document.fonts.load(`${fontWeight} ${fontSize} "Outfit"`,node.textContent);
      return {fontFamily,fontWeight,loaded:loaded.some(face=>face.status==='loaded')};
    });
    assert.ok(titleStyle.fontFamily.includes('Outfit')&&titleStyle.fontWeight==='700'&&titleStyle.loaded,'Stories uses the actual bundled Outfit Bold face');
    assert.equal(await storyHeader.getByText('Your reading space',{exact:true}).count(),0,'Stories no longer shows the generic Reader eyebrow');
    assert.equal(await storyHeader.getByText(/^Reader\s*\//).count(),0,'no breadcrumb before the Stories title');
    const searchTrigger=storyHeader.locator('[data-ui="story-search-trigger"]');
    const importTrigger=storyHeader.locator('[data-ui="story-import-trigger"]');
    const search=storyHeader.getByRole('searchbox',{name:'Search YouTube stories',exact:true});
    const importField=storyHeader.getByRole('searchbox',{name:'YouTube video link',exact:true});
    const openSearch=async()=>{await searchTrigger.click();await search.waitFor();};
    const openImport=async()=>{await importTrigger.click();await importField.waitFor();};
    assert.equal(await search.count(),0,'page starts with a compact search button, not an exposed input');
    await openSearch();
    assert.equal(await searchTrigger.getAttribute('aria-expanded'),'true');
    assert.equal(await search.evaluate(el=>document.activeElement===el),true);
    assert.equal(await stories.getByRole('dialog').count(),0,'Stories expands its search inline, not in a modal');
    await search.press('Escape');
    assert.equal(await search.count(),0);
    assert.equal(await searchTrigger.evaluate(el=>document.activeElement===el),true,'Escape returns focus to the compact button');
    const initialSize=page.viewportSize();
    for(const viewport of [{width:2560,height:1440},{width:440,height:800},{width:390,height:650}]){
      await page.setViewportSize(viewport);
      await openSearch();
      await searchTrigger.hover();
      const spacing=await search.evaluate(input=>{
        const form=input.form.getBoundingClientRect();
        const trigger=input.form.querySelector('[data-ui="story-search-trigger"]');
        const icon=trigger.getBoundingClientRect(),field=input.getBoundingClientRect();
        const style=getComputedStyle(input);
        const context=document.createElement('canvas').getContext('2d');
        const left=parseFloat(style.paddingLeft),right=parseFloat(style.paddingRight);
        context.font=[style.fontWeight,style.fontSize,style.fontFamily].join(' ');
        return {
          inset:Math.min(icon.left-form.left,icon.top-form.top,form.bottom-icon.bottom),
          gap:field.left+left-icon.right,
          hitSize:Math.min(icon.width,icon.height),
          round:getComputedStyle(trigger).borderTopLeftRadius,
          readable:field.width-left-right>=context.measureText(input.placeholder).width,
          fits:form.right<=innerWidth+1,
        };
      });
      assert.ok(spacing.inset>=3&&spacing.gap>=9&&spacing.hitSize>=44&&spacing.round==='50%'&&spacing.readable&&spacing.fits,
        'the hovered search button fits inside the pill, clear of the full placeholder at '+viewport.width+': '+JSON.stringify(spacing));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-search-clearance-'+viewport.width+'.png'),animations:'disabled'});
      await search.press('Escape');
      assert.equal(await searchTrigger.evaluate(el=>document.activeElement===el),true);
    }
    await page.setViewportSize(initialSize);
    assert.equal(await searchCount(),0,'opening the enabled hub and expanding search do not perform a request');
    const overviewHero=stories.locator('[data-ui="story-overview-hero"]');
    await overviewHero.waitFor();
    const heroArt=await overviewHero.evaluate(async stage=>{
      const background=getComputedStyle(stage,'::before').backgroundImage;
      const kai=document.documentElement.dataset.edition==='kai';
      const image=new Image();image.src=kai?'/design/gradients/stories.webp':'/design/stories/night-train.webp';await image.decode();
      return {background,width:image.naturalWidth,height:image.naturalHeight,kai};
    });
    assert.ok(heroArt.background.includes(heroArt.kai?'/design/gradients/stories.webp':'/design/stories/night-train.webp'),'the full-bleed hero keeps its edition-specific local artwork');
    assert.deepEqual([heroArt.width,heroArt.height],heroArt.kai?[3072,1024]:[2172,724],'the replacement panoramic story art decodes at its full bundled resolution');
    const savedShortcut=overviewHero.locator('[data-ui="story-saved-shortcut"]');
    const assertHeroLayout=async()=>{
      const geometry=await overviewHero.evaluate(stage=>{
        const content=stage.closest('.tsugi-reading-content');
        content.scrollTop=0;
        const art=getComputedStyle(stage,'::before'),frame=stage.getBoundingClientRect();
        const surface=content.getBoundingClientRect();
        const title=stage.querySelector('h1').getBoundingClientRect(),nav=stage.querySelector('.tsugi-story-tabs').getBoundingClientRect();
        const close=document.querySelector('[data-ui="window-controls"] button[data-name="close"]');
        const native=close.getBoundingClientRect();
        const copy=stage.querySelector('.tsugi-story-hero-copy').getBoundingClientRect();
        const book=stage.querySelector('[data-ui="story-saved-shortcut"]').getBoundingClientRect();
        return {top:frame.top+parseFloat(art.top),left:frame.left+parseFloat(art.left),right:frame.right-parseFloat(art.right),
          surface:surface.left,width:innerWidth,titleTop:title.top,navTop:nav.top,nativeBottom:native.bottom,
          closeHit:close.contains(document.elementFromPoint(native.x+native.width/2,native.y+native.height/2)),
          titleToHero:copy.top-Math.max(title.bottom,nav.bottom),savedHeight:book.height};
      });
      assert.ok(Math.abs(geometry.top)<=1&&Math.abs(geometry.left-geometry.surface)<=1&&Math.abs(geometry.right-geometry.width)<=1,'story artwork reaches the top, right and rail edge '+JSON.stringify(geometry));
      assert.ok(geometry.closeHit&&Math.min(geometry.titleTop,geometry.navTop)>=geometry.nativeBottom&&geometry.titleToHero>=0,'toolbar, hero and native Close remain usable '+JSON.stringify(geometry));
      assert.ok(geometry.savedHeight>=44,'Saved Stories is a compact, actionable hero button');
    };
    await assertHeroLayout();
    const tiles=stories.locator('[data-ui="story-theme-tiles"]');
    const artSet=await tiles.locator('button').evaluateAll(async buttons=>Promise.all(buttons.map(async button=>{
      const image=button.querySelector('.tsugi-story-mood-art');
      await image.decode();
      return {id:button.dataset.storyTheme,asset:image.currentSrc,width:image.naturalWidth,height:image.naturalHeight,
        position:getComputedStyle(image).objectPosition,filter:getComputedStyle(image).filter,alt:image.getAttribute('alt')};
    })));
    assert.deepEqual(artSet.map(art=>art.id),['reincarnation','kingdom-building','stone-age','apocalypse','system-progression','visual-stories']);
    assert.ok(artSet.every(art=>art.asset.endsWith('/design/stories/themes/'+art.id+'.webp')&&art.width>=960&&art.height>=320&&art.width/art.height>=2&&art.position==='65% 50%'&&art.filter==='none'&&art.alt===''),
      'six distinct bundled panoramic paintings decode with the same desktop framing: '+JSON.stringify(artSet));
    const themeTile=tiles.getByRole('button',{name:'Reincarnation',exact:true});
    const animation=await page.context().newCDPSession(page);
    const themeImage=themeTile.locator('img');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await animation.send('Animation.enable');
    await animation.send('Animation.setPlaybackRate',{playbackRate:.1});
    await themeTile.scrollIntoViewIfNeeded();
    const artBox=await themeTile.boundingBox();
    const oldRim=await themeTile.evaluate(node=>getComputedStyle(node,'::after').boxShadow);
    await themeTile.hover();
    await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-story-mood-art')].some(image=>{
      const scale=new DOMMatrix(getComputedStyle(image).transform).m11;
      return scale>1.003&&scale<1.058;
    }));
    assert.equal(await themeImage.evaluate(image=>getComputedStyle(image).transitionProperty),'transform');
    assert.deepEqual(await themeTile.boundingBox(),artBox,'zoom leaves the tile and its neighbours in place');
    await animation.send('Animation.setPlaybackRate',{playbackRate:1});
    await themeImage.evaluate(image=>Promise.all(image.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
    assert.ok(await themeTile.evaluate((node,rim)=>getComputedStyle(node,'::after').boxShadow!==rim,oldRim),'the inner hairline brightens during hover');
    if(screenshotDir)await tiles.locator('..').screenshot({path:join(screenshotDir,'reader-stories-theme-art-hover.png'),animations:'disabled'});
    await animation.detach();
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await themeImage.evaluate(image=>getComputedStyle(image).transform),'none','hover is motionless under reduced motion');
    await page.mouse.move(10,180);
    await page.emulateMedia({reducedMotion:'reduce',forcedColors:'active'});
    await themeTile.focus();
    await page.keyboard.press('Tab');
    const forced=await tiles.locator('button').evaluateAll(nodes=>nodes.map(node=>({
      image:getComputedStyle(node.querySelector('img')).display,rim:getComputedStyle(node,'::after').display,
      focus:getComputedStyle(node).outlineStyle,active:node===document.activeElement,
    })));
    assert.ok(forced.every(x=>x.image==='none'&&x.rim==='none'),'forced-colors hides decorative art and the decorative rim');
    assert.ok(forced.some(x=>x.active&&x.focus==='solid'),'a keyboard-visible focus ring survives high contrast');
    await page.emulateMedia({reducedMotion:'reduce',forcedColors:'none'});
    await storyHeader.evaluate(node=>{node.closest('.tsugi-reading-content').scrollTop=0;});
    const originalViewport=page.viewportSize();
    for (const width of [2048,2560]) {
      await page.setViewportSize({width,height:width===2560?1440:1124});
      const bounds=await stories.locator('.tsugi-reading-content').evaluate(el=>{
        const inner=el.querySelector('.tsugi-stories-hub');
        const w=el.getBoundingClientRect(), h=inner.getBoundingClientRect(), style=getComputedStyle(el);
        return {extraStart:h.left-w.left-parseFloat(style.paddingLeft),extraEnd:w.left+el.clientWidth-h.right-parseFloat(style.paddingRight)};
      });
      assert.ok(Math.abs(bounds.extraStart)<2&&Math.abs(bounds.extraEnd)<2,'Stories fills the desktop shell without a second gutter');
      await assertHeroLayout();
      await assertContained();
    }
    if(screenshotDir){
      await page.screenshot({path:join(screenshotDir,'reader-stories-overview-wide.png'),animations:'disabled'});
      await page.setViewportSize({width:2048,height:1124});
      await tiles.locator('..').screenshot({path:join(screenshotDir,'reader-stories-theme-art-2048.png'),animations:'disabled'});
    }
    await page.setViewportSize(originalViewport);
    await storyHeader.evaluate(node=>{node.closest('.tsugi-reading-content').scrollTop=0;});
    assert.equal(await tiles.locator('button').count(),6);
    const art=await page.evaluate(async()=>{
      const names=['reader','red-moon','archive','shrine','blue-night','library','autumn','landscape'];
      return await Promise.all(names.map(async name=>{const img=new Image();img.src='/design/stories/'+name+'.jpg';await img.decode();return [img.naturalWidth,img.naturalHeight];}));
    });
    assert.deepEqual(art,Array.from({length:8},()=>[1450,816]),'exact bundled reference illustrations decode');
    await assertContained();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-overview-empty.png'),animations:'disabled'});
    await tiles.getByRole('button',{name:'Reincarnation',exact:true}).click();
    await discover.waitFor();
    await page.waitForFunction(()=>window.__storyFixture.searches.length===1);
    assert.equal(await page.evaluate(()=>window.__storyFixture.searches[0].category),'reincarnation','the new art opens the exact same topic');
    const first=await request();
    await stories.getByRole('button',{name:'Stone age',exact:true}).click();
    await page.waitForFunction(()=>window.__storyFixture.searches.length===2);
    assert.ok(await page.evaluate(id=>window.__storyFixture.cancellations.includes(id),first));
    const second=await request();
    await page.evaluate(id=>window.__storyFixture.complete(id,'Stale fixture result'),first);
    await page.evaluate(id=>{
      const rows=[{id:'abcdefghijk',title:'Original long story fixture',creator:'Original fixture creator',duration:7200},
        {id:'abcdefghijl',title:'A one-hour illustrated story',creator:'Fixture channel A',duration:3600},
        {id:'abcdefghijm',title:'B kingdom-building marathon',creator:'Fixture channel B',duration:10800},
        {id:'abcdefghijn',title:'C six-hour survival adventure',creator:'Fixture channel C',duration:21600},
        {id:'abcdefghijo',title:'D ten-hour visual story',creator:'Fixture channel D',duration:36000},
        {id:'abcdefghijp',title:'E '+('Long title '.repeat(20)),creator:'Fixture channel E',duration:14400}];
      window.__storyFixture.completePage(id,1,rows,true);
    },second);
    await stories.getByText('Original long story fixture',{exact:true}).waitFor();
    assert.equal(await stories.getByText('Stale fixture result',{exact:true}).count(),0);
    const themeButtons=stories.locator('.tsugi-story-themes > button');
    const assertThemeSurfaces=async()=>{
      await page.mouse.move(0,0);
      const themes=await themeButtons.evaluateAll(async buttons=>{
        await new Promise(resolve=>requestAnimationFrame(resolve));
        await Promise.all(buttons.flatMap(button=>button.getAnimations().filter(a=>a.playState==='running').map(a=>a.finished.catch(()=>{}))));
        return buttons.map(button=>{
          const probe=document.createElement('span');probe.style.color='var(--tsugi-accent)';button.append(probe);
          const accent=getComputedStyle(probe).color;probe.remove();
          const style=getComputedStyle(button);
          return {current:button.getAttribute('aria-current')==='page',background:style.backgroundColor,image:style.backgroundImage,shadow:style.boxShadow,color:style.color,accent,height:button.getBoundingClientRect().height};
        });
      });
      assert.equal(themes.length,7);
      assert.equal(themes.filter(theme=>theme.current).length,1);
      assert.ok(themes.every(theme=>theme.background==='rgba(0, 0, 0, 0)'&&theme.image==='none'&&theme.shadow==='none'&&theme.height>=36),'Story themes use unboxed, accessible controls: '+JSON.stringify(themes));
      assert.ok(themes.every(theme=>theme.current?theme.color===theme.accent:theme.color!==theme.accent),'only the selected story theme uses the theme accent: '+JSON.stringify(themes));
    };
    await assertThemeSurfaces();
    await countCards(discover,6);
    const longTitle=discover.locator('[data-story-id="abcdefghijp"] h3');
    const originalTitle='E '+('Long title '.repeat(20));
    assert.equal(await longTitle.getAttribute('title'),originalTitle,'title attribute retains full original title');
    assert.equal(await longTitle.textContent(),originalTitle,'clamped heading retains full original DOM text');
    assert.equal(await longTitle.evaluate(el=>getComputedStyle(el).webkitLineClamp),'3');
    await page.keyboard.press('Control+k');
    await search.waitFor();
    assert.equal(await search.evaluate(el=>document.activeElement===el),true);
    await search.press('Escape');
    // Continue a sparse theme beyond the first batch. Keep duration filters
    // and existing cards, deduplicate results, retry errors and skip empty pages.
    const extraDuration=stories.getByRole('combobox',{name:'Duration',exact:true});
    await extraDuration.selectOption('long');await countCards(discover,2);
    const loadMore=discover.getByRole('button',{name:'Load more stories',exact:true});
    await loadMore.click();
    assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'page:2:stone-age');
    await countCards(discover,2);
    await page.evaluate(id=>window.__storyFixture.completePage(id,2,[
      {id:'abcdefghijn',title:'Duplicate survival adventure',creator:'Fixture channel C',duration:21600},
      {id:'paged000001',title:'Deep catalogue story',creator:'Extra fixture creator',duration:25200}
    ],true),await request());
    await countCards(discover,3);assert.equal(await extraDuration.inputValue(),'long');
    const local=discover.getByRole('textbox',{name:'Filter loaded stories',exact:true});
    await local.fill('Extra fixture');await countCards(discover,1);
    assert.equal(await cards(discover).first().getAttribute('data-story-id'),'paged000001');
    await local.fill('not found');await countCards(discover,0);
    await loadMore.click();assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'page:3:stone-age');
    await page.evaluate(id=>window.__storyFixture.completePage(id,3,[],true),await request());
    await loadMore.waitFor();await page.waitForFunction(()=>!document.querySelector('[data-ui="story-discover"] button:disabled')?.textContent?.includes('Loading more'));
    await loadMore.click();assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'page:4:stone-age');
    await page.evaluate(id=>window.__storyFixture.fail(id),await request());
    await stories.getByText('The search did not complete. Existing results are kept. Try loading more again.',{exact:true}).waitFor();
    await loadMore.click();assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'page:4:stone-age');
    await page.evaluate(id=>window.__storyFixture.completePage(id,4,[],false,0),await request());
    await discover.getByText('End of this search batch.',{exact:false}).waitFor();
    await discover.getByRole('button',{name:'Clear filters',exact:true}).click();
    await countCards(discover,7);assert.equal(await extraDuration.inputValue(),'all');
    assert.equal(await loadMore.count(),0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-paginated.png'),animations:'disabled'});
    const beforeQuery=await searchCount();
    await openSearch();
    await search.fill('The Wandering Emperor Chapter 37');
    assert.equal(await searchCount(),beforeQuery,'typing does not start a network request');
    await search.press('Enter');
    await page.waitForFunction(count=>window.__storyFixture.searches.length===count+1,beforeQuery);
    assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'search:The Wandering Emperor Chapter 37');
    const titleRequest=await request();
    await openSearch();
    await search.fill('The Wandering Emperor Chapter 38');await search.press('Enter');
    await page.waitForFunction(count=>window.__storyFixture.searches.length===count+2,beforeQuery);
    assert.ok(await page.evaluate(id=>window.__storyFixture.cancellations.includes(id),titleRequest));
    await page.evaluate(id=>window.__storyFixture.completeSingle(id,'abcdefghijs','Stale chapter'),titleRequest);
    await page.evaluate(id=>window.__storyFixture.completeSingle(id,'abcdefghijt','The Wandering Emperor Chapter 38'),await request());
    await countCards(discover,1);
    assert.equal(await cards(discover).first().getAttribute('data-story-id'),'abcdefghijt');
    assert.equal(await stories.getByText('Stale chapter',{exact:true}).count(),0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-youtube-search.png'),animations:'disabled'});
    await openImport();
    await importField.fill('https://youtube.com.evil.test/watch?v=abcdefghijk');
    await importField.press('Enter');
    await stories.getByText('Paste a valid HTTPS YouTube video link.',{exact:true}).waitFor();
    assert.equal(await searchCount(),beforeQuery+2);
    await importField.fill('https://youtu.be/abcdefghijt?si=tracking&list=discard');
    await importField.press('Enter');
    await page.waitForFunction(count=>window.__storyFixture.searches.length===count+3,beforeQuery);
    assert.equal(await page.evaluate(()=>window.__storyFixture.searches.at(-1).category),'import:abcdefghijt');
    await page.evaluate(id=>window.__storyFixture.completeSingle(id,'abcdefghijt','The Wandering Emperor Chapter 38'),await request());
    await stories.getByText('Video added to your library.',{exact:true}).waitFor();
    assert.deepEqual(JSON.parse(await library()).rows.map(row=>row.id),['abcdefghijt']);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-youtube-import.png'),animations:'disabled'});
    await tab('Library');await countCards(stories.locator('[data-ui="story-library"]'),1);
    await cards(stories.locator('[data-ui="story-library"]')).first().getByRole('button',{name:'Save story',exact:true}).click();
    await countCards(stories.locator('[data-ui="story-library"]'),0);
    await tab('Discover');
    const layoutMarker=stories.getByRole('group',{name:'Story layout'}).locator('.tsugi-selection-glide[data-ready]:not([hidden])');
    await layoutMarker.waitFor();
    assert.ok(await layoutMarker.evaluate(node=>{
      const active=node.parentElement.querySelector('[aria-pressed=true]');
      return Math.abs(node.getBoundingClientRect().x-active.getBoundingClientRect().x)<=1.5;
    }),'layout marker lands on the real selected view');
    await stories.getByRole('button',{name:'Stone age',exact:true}).click();
    await page.waitForFunction(count=>window.__storyFixture.searches.length===count+4,beforeQuery);
    await page.evaluate(id=>window.__storyFixture.complete(id),await request());
    await countCards(discover,6);
    const duration=stories.getByRole('combobox',{name:'Duration',exact:true});
    await duration.selectOption('long');await countCards(discover,2);
    await stories.getByRole('combobox',{name:'Sort stories',exact:true}).selectOption('duration');
    assert.equal(await cards(discover).first().getAttribute('data-story-id'),'abcdefghijo');
    await duration.selectOption('all');await countCards(discover,6);
    await stories.getByRole('combobox',{name:'Sort stories',exact:true}).selectOption('source');
    const save=exactCard(discover).getByRole('button',{name:'Save story',exact:true});
    const saveSize=await save.evaluate(node=>[node.offsetWidth,node.offsetHeight]);
    await save.click();assert.equal(await save.getAttribute('aria-pressed'),'true');
    assert.equal(await save.locator('[data-morph-current="true"] svg').count(),1,'one active glyph confirms save');
    assert.deepEqual(await save.evaluate(node=>[node.offsetWidth,node.offsetHeight]),saveSize,'bookmark and check use the same target');
    assert.deepEqual(JSON.parse(await library()).rows.map(row=>row.id),['abcdefghijk']);
    await tab('Library');
    const libraryPage=stories.locator('[data-ui="story-library"]');
    await countCards(libraryPage,1);
    await exactCard(libraryPage).getByRole('button',{name:'Save story',exact:true}).click();await countCards(libraryPage,0);
    assert.deepEqual(JSON.parse(await library()).rows,[]);
    await tab('Discover');await countCards(discover,6);
    await save.click();
    await tab('Overview');await stories.locator('[data-ui="story-overview-hero"]').waitFor();
    assert.equal(await savedShortcut.locator('[data-count-badge]').innerText(),'1');
    await assertContained();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-overview-populated.png'),animations:'disabled'});
    await savedShortcut.click();
    await countCards(libraryPage,1);
    await tab('Discover');await countCards(discover,6);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-wide.png'),animations:'disabled'});
    for(const width of [900,440]){
      await page.setViewportSize({width,height:650});
      assert.ok(await storyHeader.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'title and actions fit the compact header');
      await assertThemeSurfaces();
      if(width===440){
        const saveTarget=await exactCard(discover).getByRole('button',{name:'Save story',exact:true}).evaluate(button=>{
          const r=button.getBoundingClientRect();return {width:r.width,height:r.height};
        });
        assert.ok(saveTarget.width>=44&&saveTarget.height>=44,'compact save target is at least 44px per side: '+JSON.stringify(saveTarget));
        assert.equal(await themeButtons.first().locator('..').evaluate(el=>getComputedStyle(el).overflowX),'auto');
      }
      await openSearch();
      const readableSearch=await search.evaluate(input=>{
        const style=getComputedStyle(input),canvas=document.createElement('canvas'),context=canvas.getContext('2d');
        context.font=[style.fontWeight,style.fontSize,style.fontFamily].join(' ');
        const close=input.form.querySelector('[data-tsugi-search-action]');
        return input.clientWidth>=context.measureText(input.placeholder).width+4&&close.getBoundingClientRect().height>=44;
      });
      assert.ok(readableSearch,'expanded inline search fits the compact toolbar with an accessible submit target');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-inline-search-'+width+'.png'),animations:'disabled'});
      await search.press('Escape');
      for(const layout of ['List','Compact','Cards']){
        await discover.getByRole('button',{name:layout,exact:true}).click();
        assert.equal(await discover.locator('.tsugi-story-grid').getAttribute('data-layout'),layout.toLowerCase());
        assert.equal(await longTitle.evaluate(el=>getComputedStyle(el).webkitLineClamp),layout==='List'?'none':'3');
        await assertContained();
      }
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-'+width+'.png'),animations:'disabled'});
      await tab('Overview');await assertContained();await assertHeroLayout();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-stories-overview-${width}.png`),animations:'disabled'});
      if(width===440){
        const decoded=await tiles.locator('img').evaluateAll(async art=>Promise.all(art.map(async image=>{
          await image.decode();return {width:image.naturalWidth,shown:getComputedStyle(image).display!=='none',loading:image.loading};
        })));
        assert.ok(decoded.length===6&&decoded.every(row=>row.width>=960&&row.shown&&row.loading!=='lazy'),'all six cropped artworks load at initial overview mount');
        assert.ok(await tiles.locator('button').evaluateAll(nodes=>nodes.length===6&&nodes.every(node=>getComputedStyle(node.querySelector('.tsugi-story-mood-art')).objectPosition==='71% 50%'&&node.getBoundingClientRect().height>=120)),
          'all six compact tiles use the right-weighted art crop and maintain their tap area');
        if(screenshotDir)await tiles.screenshot({path:join(screenshotDir,'reader-stories-theme-art-440.png'),animations:'disabled'});
      }
      if(screenshotDir)await savedShortcut.screenshot({path:join(screenshotDir,'reader-stories-saved-shortcut-'+width+'.png'),animations:'disabled'});
      await tab('Discover');await countCards(discover,6);
    }
    await page.setViewportSize({width:1440,height:900});
    const player=page.locator('[data-ui="story-player"]');
    const play=()=>exactCard(discover).getByRole('button',{name:'Play',exact:true}).click();
    await page.evaluate(()=>{window.__storyFixture.holdVideo=true;});
    await play();
    await page.waitForFunction(()=>window.__storyFixture.resolutions.length===1);
    const videoRequest=await page.evaluate(()=>window.__storyFixture.videoRequest);
    await stories.getByRole('button',{name:'Cancel',exact:true}).click();
    await page.waitForFunction(id=>window.__storyFixture.cancellations.includes(id),videoRequest);
    await page.evaluate(id=>{window.__storyFixture.completeVideo(id);window.__storyFixture.holdVideo=false;},videoRequest);
    assert.equal(await player.count(),0,'a cancelled video resolver cannot open its late reply');
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.length),0);
    await page.evaluate(()=>{window.__storyFixture.visualUnavailable=true;});
    await play();
    await stories.getByText('A playable video with picture and sound was not available.',{exact:false}).waitFor();
    assert.equal(await player.count(),0,'unavailable visual format never opens audio-only playback');
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.length),0);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length),0);
    await page.evaluate(()=>{window.__storyFixture.visualUnavailable=false;});
    await play();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__storyFixture.resolutions),['abcdefghijk','abcdefghijk','abcdefghijk']);
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.at(-1).url),'https://tsugi-story.invalid/play/1');
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.at(-1).startMs),0);
    await page.evaluate(()=>window.__storyFixture.position(3750000));
    // The existing player Back action is shared with direct Watch.
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await stories.waitFor({state:'visible'});
    await stories.locator('[data-ui="story-resume"]').waitFor();
    const saved=await history();assert.equal(JSON.parse(saved).rows[0].positionMs,3750000);
    assert.equal(await stories.locator('[data-ui="story-resume"] progress').getAttribute('value'),'3750000');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-resume.png'),animations:'disabled'});
    await tab('History');
    const historyPage=stories.locator('[data-ui="story-history"]');
    await countCards(historyPage,1);
    assert.equal(await exactCard(historyPage).getByRole('button',{name:'Resume',exact:true}).count(),1);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-history.png'),animations:'disabled'});
    await tab('Overview');
    await stories.locator('[data-ui="story-resume"]').getByRole('button',{name:'Resume',exact:true}).click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.at(-1).startMs),3750000,'long-form resume reaches the native video engine in milliseconds');
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await stories.waitFor({state:'visible'});
    await menu(stories).getByRole('button',{name:'Manga',exact:true}).click();
    await entry(manga).click();await stories.waitFor({state:'visible'});
    await stories.locator('[data-ui="story-resume"]').waitFor();
    const before=await history(),beforeLibrary=await library();
    await tab('Library');await countCards(libraryPage,1);
    assert.equal(await exactCard(libraryPage).getByRole('button',{name:'Save story',exact:true}).getAttribute('aria-pressed'),'true');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-library.png'),animations:'disabled'});
    const expectedFinalSearchCount=(await searchCount())+1;
    await refresh();await page.waitForFunction(count=>window.__storyFixture.searches.length===count,expectedFinalSearchCount);
    const third=await request();
    await openSettings(stories);await toggle.uncheck();
    await page.waitForFunction(()=>!document.querySelector('[data-page="stories"]'));
    await closeSettings();await books.waitFor({state:'visible'});
    assert.ok(await page.evaluate(id=>window.__storyFixture.cancellations.includes(id),third));
    await page.evaluate(id=>window.__storyFixture.complete(id,'Disabled stale fixture'),third);
    assert.equal(await entry(books).count(),0);assert.equal(await history(),before);assert.equal(await library(),beforeLibrary);
    await menu(books).getByRole('button',{name:'Manga',exact:true}).click();
    await manga.waitFor({state:'visible'});assert.equal(await entry(manga).count(),0);
    // Disable during a held visual resolve from the persisted library.
    await openSettings(manga);await toggle.check();await closeSettings();
    await entry(manga).click();await stories.waitFor({state:'visible'});
    await tab('Library');await countCards(libraryPage,1);
    await page.evaluate(()=>{window.__storyFixture.holdVideo=true;});
    const resolutionsBefore=await page.evaluate(()=>window.__storyFixture.resolutions.length);
    const loadsBefore=await page.evaluate(()=>window.__storyFixture.loads.length);
    await exactCard(libraryPage).getByRole('button',{name:'Resume',exact:true}).click();
    await page.waitForFunction(count=>window.__storyFixture.resolutions.length===count+1,resolutionsBefore);
    const pendingVideo=await page.evaluate(()=>window.__storyFixture.videoRequest);
    await openSettings(stories);await toggle.uncheck();
    await page.waitForFunction(()=>!document.querySelector('[data-page="stories"]'));
    await page.waitForFunction(id=>window.__storyFixture.cancellations.includes(id),pendingVideo);
    await closeSettings();await books.waitFor({state:'visible'});
    await page.evaluate(id=>window.__storyFixture.completeVideo(id),pendingVideo);
    assert.equal(await player.count(),0);
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.length),loadsBefore);
    assert.equal(await history(),before);assert.equal(await library(),beforeLibrary);
    assert.equal(await searchCount(),expectedFinalSearchCount);
    // Re-enable only after the opt-out persistence checks, then exercise the
    // real card menu and ensure history removal never unsaves the story.
    await openSettings(books);await toggle.check();await closeSettings();
    await entry(books).click();await stories.waitFor({state:'visible'});
    await tab('Overview');
    const resumeCard=stories.locator('[data-ui="story-resume"] .tsugi-story-resume-card').first();
    await resumeCard.click({button:'right'});
    const context=page.locator('[data-ui="watch-card-menu"]');
    await context.waitFor();
    assert.equal(await context.getAttribute('data-card-menu'),'context');
    assert.ok(await context.locator('.tsugi-card-menu-icon').count()>0);
    assert.equal(await context.locator('[data-action-id="restart"]').count(),1);
    await context.locator('[data-action-id="remove-history"]').click();
    await context.getByRole('menuitem',{name:'Confirm removal from history',exact:true}).click();
    await context.waitFor({state:'hidden'});
    await stories.getByText('No stories in progress.',{exact:true}).waitFor();
    assert.deepEqual(JSON.parse(await history()).rows,[]);
    assert.equal(await library(),beforeLibrary);
    await tab('Library');await countCards(libraryPage,1);
    // The reference channel uses duplicate titles with no part numbers.
    // Match exact channel identity, keep the ordering honest and seek a
    // provider-supplied chapter inside a 13h52m fixture without an extra save.
    const example={id:'jYj9zEDDuuw',title:'Illustrated sky islands and the missing hourglass',creator:'Fixture studio',
      channelId:'UCq0dmizYYTl_QcBuHTPOLMQ',duration:49926,chapters:[{title:'Opening',startMs:0},{title:'Second island',startMs:3663000}]};
    await openImport();
    await importField.fill('https://www.youtube.com/watch?v='+example.id);
    await importField.press('Enter');
    await page.waitForFunction(id=>window.__storyFixture.searches.at(-1)?.category==='import:'+id,example.id);
    await page.evaluate(({id,example})=>window.__storyFixture.completeExact(id,example),{id:await request(),example});
    const exampleCard=discover.locator('[data-story-id="'+example.id+'"]');
    await exampleCard.getByRole('button',{name:'Parts',exact:true}).click();
    const parts=page.getByRole('dialog',{name:'Parts & chapters',exact:true});
    await parts.waitFor();
    assert.ok(await exampleCard.getByText('13:52:06',{exact:true}).count());
    await parts.getByRole('button',{name:'Find other uploads',exact:true}).click();
    await page.waitForFunction(query=>window.__storyFixture.searches.at(-1)?.category==='search:'+query,example.title);
    await page.evaluate(({id,example})=>{
      const {chapters,...anchor}=example;
      window.__storyFixture.completePage(id,1,[
        anchor,{...anchor,id:'fixturept01',duration:4852},
        {...anchor,id:'fixturept02',title:anchor.title+' Part 2',duration:6300},
        {...anchor,id:'fixturefake',channelId:'UC'+'x'.repeat(22),duration:4811},
      ],false,4);
    },{id:await request(),example});
    const related=parts.getByRole('region',{name:'Uploads with the same title'});
    await related.getByRole('button',{name:/Part 2$/}).waitFor();
    assert.equal(await related.locator('li').count(),3,'a same-title upload from a different channel is not grouped');
    assert.equal(JSON.parse(await library()).rows.length,2,'looking up related parts does not import them');
    await page.setViewportSize({width:390,height:700});
    assert.ok(await parts.evaluate(node=>node.getBoundingClientRect().width<innerWidth&&node.scrollWidth<=node.clientWidth+1),'parts dialog fits a compact window');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-parts-390.png'),animations:'disabled'});
    await page.evaluate(ms=>{window.__storyFixture.durationMs=ms;window.__storyFixture.holdVideo=false;},example.duration*1000);
    await parts.getByRole('button',{name:/Second island/}).click();
    await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
    assert.equal(await page.evaluate(()=>window.__storyFixture.loads.at(-1).startMs),3663000);
    await player.getByRole('button',{name:'Back',exact:true}).click();
    await page.waitForFunction(id=>JSON.parse(localStorage.getItem('tsugi-ai-stories-history-v1')).rows.some(row=>row.id===id&&row.positionMs>=3663000),example.id);
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}

export async function verifyStoryResumeLayoutBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  const rows=[
    {id:'abcdefghijk',title:'The Ashen Kingdom',creator:'Fixture channel',duration:7200,positionMs:2700000,durationMs:7200000,updatedAt:2},
    {id:'abcdefghijl',title:'One Hour in the Library',creator:'Another fixture',duration:3600,positionMs:900000,durationMs:3600000,updatedAt:1},
  ];
  try{
    await page.addInitScript({content:
      `(${installDesktopFixture.toString()})();(${installStoryFixture.toString()})();localStorage.setItem('tsugi-ai-stories-enabled-v1','true');localStorage.setItem('tsugi-ai-stories-history-v1',${JSON.stringify(JSON.stringify({version:1,rows}))});`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='i.ytimg.com')return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="#334760"/><circle cx="105" cy="40" r="20" fill="#ce9d72"/></svg>'});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="read"]').getByRole('button',{name:'AI Slop Stories',exact:true}).click();
    const shelf=page.locator('[data-ui="story-resume"]');
    await shelf.waitFor();
    for (const width of [1440,1024,768,480]){
      await page.setViewportSize({width,height:940});
      const boxes=await shelf.evaluate(node=>{
        const [left,right]=[...node.children].map(card=>card.getBoundingClientRect());
        const grid=node.getBoundingClientRect();
        return {sameRow:Math.abs(left.top-right.top)<1,difference:Math.abs(left.width-right.width),
          fills:Math.abs(left.left-grid.left)<1&&Math.abs(right.right-grid.right)<1,
          fits:node.scrollWidth<=node.clientWidth+1&&right.right<=innerWidth+1};
      });
      assert.equal(boxes.sameRow,width>=901,'Desktop stories fill two columns; compact stories stack');
      assert.ok(boxes.difference<1&&boxes.fills&&boxes.fits,JSON.stringify(boxes)+' at '+width);
      assert.deepEqual(await shelf.locator('progress').evaluateAll(nodes=>nodes.map(node=>{
        const art=node.parentElement.querySelector('.tsugi-story-poster-play').getBoundingClientRect();
        const bar=node.getBoundingClientRect();
        return {value:node.value,max:node.max,bottom:Math.abs(art.bottom-bar.bottom)<1,width:Math.abs(art.width-bar.width)<1};
      })),rows.map(row=>({value:row.positionMs,max:row.durationMs,bottom:true,width:true})),`exact resume progress sits at the edge of each thumbnail at ${width}px`);
      if(screenshotDir&&(width===1440||width===480))await shelf.screenshot({path:join(screenshotDir,'stories-two-resume-'+width+'.png')});
    }
    await shelf.getByRole('button',{name:'Resume',exact:true}).nth(1).press('Enter');
    await page.waitForFunction(()=>window.__storyFixture.loads.some(item=>item.startMs===900000));
  }finally{await page.close();}
}

export async function verifyStoriesFloatingGlassBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const yt='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStoryFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-ai-stories-enabled-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const hero=music.getByRole('region',{name:'Featured music',exact:true});
    await hero.getByRole('button',{name:'Feature Native fixture track',exact:true}).click();
    await hero.getByRole('button',{name:'Play',exact:true}).click();
    await music.getByRole('region',{name:'Music player',exact:true}).getByRole('button',{name:'Pause',exact:true}).waitFor();
    await music.locator('.tsugi-desktop-rail button[data-name=read]').click();
    const manga=page.locator('[data-page="read"]');
    await manga.waitFor({state:'visible'});
    const doc=await page.context().newCDPSession(page),dock=page.locator('[data-ui="reading-music-controls"]');
    await dock.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const material=()=>dock.evaluate(node=>{
      const box=node.getBoundingClientRect(),style=getComputedStyle(node);
      return {width:style.borderTopWidth,radius:parseFloat(style.borderRadius),filter:getComputedStyle(node,'::before').backdropFilter,
        rim:getComputedStyle(node,'::after').boxShadow,fill:style.backgroundColor,hasSpace:box.right<=innerWidth-5&&box.bottom<=innerHeight-5,
        labelFilter:getComputedStyle(node.querySelector('.tsugi-reading-track')).filter};
    });
    let skin=await material();
    assert.match(skin.filter,/blur\(18px\)/);assert.equal(skin.width,'1px');assert.ok(skin.radius>=10&&skin.hasSpace);
    assert.notEqual(skin.rim,'none');assert.equal(skin.labelFilter,'none');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-stories-floating-glass.png'),animations:'disabled'});
    await page.setViewportSize({width:480,height:790});
    await dock.getByRole('button',{name:'Minimize music controls',exact:true}).click();
    assert.equal(await dock.getAttribute('data-mode'),'minimized');
    assert.ok((await material()).hasSpace);
    await dock.getByRole('button',{name:'Restore music controls',exact:true}).click();
    const loads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    assert.equal(await loads(),1,'the artwork treatment and presentation controls do not replace playback');
    await doc.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    skin=await material();
    assert.equal(skin.filter,'none');assert.notEqual(skin.fill,'rgba(0, 0, 0, 0)');assert.equal(skin.width,'1px');
    await doc.detach();
    await manga.locator('.tsugi-reading-rail').getByRole('button',{name:'AI Slop Stories',exact:true}).click();
    await page.locator('[data-page="stories"]').waitFor({state:'visible'});
    await dock.getByRole('button',{name:'Play',exact:true}).waitFor();
    assert.equal(await loads(),1,'Stories still reserves the video environment and opens no second audio decoder');
  }finally{await page.close();}
  const floating=await browser.newPage({viewport:{width:340,height:280},locale:'en-GB',reducedMotion:'reduce'});
  floating.setDefaultTimeout(13_000);
  try{
    await floating.addInitScript(()=>{
      let subscribed;
      window.__tsugiFloatingMusic={
        send(message){if(message.type==='ready')queueMicrotask(()=>subscribed?.({pinned:true,snapshot:{
          available:true,loading:false,paused:false,position:23,duration:183,volume:.7,title:'Floating fixture title',
        }}));},
        subscribe(listener){subscribed=listener;return()=>{subscribed=undefined;};},
      };
    });
    await floating.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await floating.goto(origin,{waitUntil:'domcontentloaded'});
    const panel=floating.getByRole('main',{name:'Floating Music player',exact:true});
    await panel.getByRole('heading',{name:'Floating fixture title',exact:true}).waitFor();
    const paint=()=>panel.evaluate(node=>{
      const style=getComputedStyle(node);
      const header=node.querySelector('.tsugi-floating-header'), close=header.querySelector('[data-window-action=close]');
      const closeBox=close.getBoundingClientRect();
      return {gradient:style.backgroundImage,shadow:style.boxShadow,border:style.borderTopWidth,
        fill:style.backgroundColor,radius:parseFloat(style.borderRadius),
        headerLine:getComputedStyle(header).borderBlockEndWidth,fit:node.scrollWidth<=node.clientWidth+1,
        closeHit:close.contains(document.elementFromPoint(closeBox.x+closeBox.width/2,closeBox.y+closeBox.height/2))};
    });
    const panelSkin=await paint();
    assert.equal(panelSkin.gradient,'none','the approved detached player uses a single tinted surface, not the old glass gradient');
    assert.equal(panelSkin.shadow,'none');
    assert.equal(panelSkin.border,'1px');
    assert.equal(panelSkin.headerLine,'0px','track identity replaces a separate titlebar');
    assert.notEqual(panelSkin.fill,'rgba(0, 0, 0, 0)');
    assert.ok(panelSkin.fit&&panelSkin.radius>0&&panelSkin.closeHit,'rounded compact window keeps Close reachable');
    const doc=await floating.context().newCDPSession(floating);
    await doc.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    assert.deepEqual(await paint(),panelSkin,'the opaque detached surface already respects reduced transparency');
    await doc.detach();
    assert.equal(await floating.locator('audio,video').count(),0,'detached controls still do not start a second player');
    if(screenshotDir)await floating.screenshot({path:join(screenshotDir,'detached-music-glass.png'),animations:'disabled'});
  }finally{await floating.close();}
  console.log('PASS: Reader/Stories glass, detached floating Music surface, reduced transparency, and unchanged playback ownership.');
}
