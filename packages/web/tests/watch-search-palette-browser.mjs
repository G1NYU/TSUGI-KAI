import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { assertCompactWatchSearchCommands, installStremioFixture } from './stremio-addons-browser.mjs';
import { assertContextMenuDesign } from './context-menu-design-browser.mjs';

export async function verifyWatchSearchPalette({browser,origin,installDesktopFixture,screenshotDir,verify=true}) {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const art=await readFile(new URL('../public/design/shared/hero-train.webp',import.meta.url));
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"auto"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      const f=window.__stremioFixture;
      f.boardFixture=true;
      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      f.paletteOverflowFixture=true;
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture streaming source',version:'1.0.0',resources:['stream'],catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult:false}}];
      if(localStorage.getItem('test-federated-metadata')==='true'){
        const f=window.__stremioFixture;
        f.federatedSearchFixture=true;
        f.metadataSearchUnavailable=true;
        const base={name:'French metadata fixture',version:'1.0.0',resources:['catalog','meta'],configurable:false,configurationRequired:false,p2p:false,adult:false};
        const catalog=i=>({id:'metadata-search-'+i,mediaType:'series',name:'Metadata search '+i,extras:[{name:'search',required:true,options:[],optionsLimit:null}]});
        f.profiles[0].sources=[{sourceId:103,enabled:true,manifest:{...base,id:'fixture.french',catalogs:[...Array.from({length:27},(_,i)=>catalog(i)),{...catalog(28),extras:[]},{...catalog(29),extras:[...catalog(29).extras,{name:'genre',required:true,options:['Drama'],optionsLimit:null}]}]}},
          {sourceId:104,enabled:false,manifest:{...base,id:'fixture.disabled',catalogs:[catalog(30)]}},
          {sourceId:105,enabled:true,manifest:{...base,id:'fixture.adult',adult:true,catalogs:[catalog(31)]}},
          {sourceId:106,enabled:true,manifest:{...base,id:'fixture.config',configurationRequired:true,catalogs:[catalog(32)]}}];
      }
      if(localStorage.getItem('test-exclusive-metadata')==='true'){
        f.exclusiveSearchFixture=true;
        const base={name:localStorage.getItem('test-renamed-metadata')?'My French catalogue':'AIOMetadata – French',version:'4.0.0',resources:['catalog','meta'],configurable:true,configurationRequired:false,p2p:false,adult:false};
        const catalog=(id,name)=>({id,mediaType:'series',name,extras:[{name:'search',required:true,options:[],optionsLimit:null},{name:'skip',required:false,options:[],optionsLimit:null}]});
        f.profiles[0].sources=[{sourceId:103,enabled:true,manifest:{...base,id:'aiometadata',catalogs:[catalog('people_search.people_search_series','Personnalités'),catalog('search.series','Recherche TV')]}},
          {sourceId:107,enabled:true,manifest:{...base,id:'org.aiostreams.configured',name:'AIOStreams · Combined',catalogs:[catalog('wrapped42.people_search.people_search_series','People Search'),catalog('wrapped42.search.series','Series Search')]}},
          {sourceId:108,enabled:true,manifest:{...base,id:'org.aiostreams.catalogue-only',name:'Catalogue-only bundle',resources:['catalog'],catalogs:[catalog('wrapped42.search.series','Series Search')]}},
          {sourceId:102,enabled:true,manifest:{...base,id:'fixture.stream',name:'Streaming source',resources:['stream'],catalogs:[]}}];
      }
      if(localStorage.getItem('test-identical-metadata')==='true'){
        f.identicalSearchFixture=true;
        const manifest={id:'org.aiostreams.same-configured',name:'AIOStreams · Combined',version:'4.0.0',resources:['catalog','meta'],configurable:true,configurationRequired:false,p2p:false,adult:false};
        const catalog=(id,name)=>({id,mediaType:'series',name,extras:[{name:'search',required:true,options:[],optionsLimit:null}]});
        f.profiles[0].sources=[{sourceId:107,enabled:true,manifest:{...manifest,catalogs:[catalog('instance-a.search.series','Catalogue A')]}},{sourceId:109,enabled:true,manifest:{...manifest,catalogs:[catalog('instance-b.search.series','Catalogue B')]}}];
        f.identicalCopyManifest={...manifest,catalogs:[catalog('instance-new.search.series','Catalogue New')]};
        f.sequence=109;
      }`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tvmaze.com'){
        const show={id:21,name:'Family Guy',type:'Animation',status:'Running',rating:{average:8.2},genres:['Comedy'],externals:{imdb:'tt90021'},image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/90021.jpg'},premiered:'1999-01-31'};
        return route.fulfill({json:url.pathname==='/shows'?[show]:[{show}],headers:{'access-control-allow-origin':'*'}});
      }
      if(url.hostname==='api.tenrai.org'){
        const series={mal_id:90004,title:'Anime catalogue fixture',type:'TV',year:2026,rating:'PG-13 - Teens 13 or older',images:{jpg:{image_url:'https://cdn.myanimelist.net/images/anime/7/90004.jpg'}},synopsis:'A visible result from the public anime metadata provider.'};
        return route.fulfill({json:{data:[series],pagination:{has_next_page:false}},headers:{'access-control-allow-origin':'*'}});
      }
      if(['image.tmdb.org','images.metahub.space','static.tvmaze.com','cdn.myanimelist.net'].includes(url.hostname))return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:art});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const watch=page.locator('[data-page="direct-watch"]');
    const trigger=watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true});
    const dialog=page.getByRole('dialog',{name:'Search titles',exact:true});
    const input=dialog.getByRole('searchbox',{name:'Search across addons',exact:true});
    const results=dialog.locator('[data-ui="watch-search-results"]');
    const family=results.getByRole('button',{name:'Family Guy',exact:true});
    const long=results.getByRole('button',{name:'Family Guy Presents: Something, Something, Something, Dark Side',exact:true});
    const short=results.getByRole('button',{name:'Family Guy Presents: Blue Harvest',exact:true});
    const focused=element=>element.evaluate(node=>document.activeElement===node);
    const capture=async (label)=>{if(screenshotDir){await page.evaluate(()=>document.fonts.ready);await page.screenshot({path:join(screenshotDir,label+'.png'),animations:'disabled'});}};
    const assertTopMatchSpacing=async (minInline,minBlock,minGroup,minFooter)=>{
      const measured=await dialog.evaluate(modal=>{
        const bounds=selector=>modal.querySelector(selector).getBoundingClientRect();
        const card=bounds('.tsugi-search-best-match');
        const metadata=bounds('.tsugi-search-best-copy small'),title=bounds('.tsugi-search-best-copy h4');
        const synopsis=bounds('.tsugi-search-best-copy p'),action=bounds('.tsugi-search-best-copy button');
        return {inline:metadata.left-card.left,top:metadata.top-card.top,bottom:card.bottom-action.bottom,
          titleGap:title.top-metadata.bottom,descriptionGap:synopsis.top-title.bottom,actionGap:action.top-synopsis.bottom,
          groupGap:bounds('.tsugi-watch-search-section').top-card.bottom,
          footerGap:bounds('.tsugi-search-palette-keys').top-modal.querySelector('[data-ui="watch-search-result"]:last-of-type').getBoundingClientRect().bottom};
      });
      assert.ok(measured.inline>=minInline&&measured.top>=minBlock&&measured.bottom>=minBlock,`Top match has breathing room on all open sides: ${JSON.stringify(measured)}`);
      assert.ok(measured.titleGap>=5&&measured.descriptionGap>=5&&measured.actionGap>=9,`Top match separates metadata, title, synopsis and action: ${JSON.stringify(measured)}`);
      assert.ok(measured.groupGap>=minGroup&&measured.footerGap>=minFooter,`Grouped results leave space at both ends: ${JSON.stringify(measured)}`);
      console.log('Anime search spacing',JSON.stringify(measured));
    };
    await trigger.waitFor();await trigger.focus();
    await page.keyboard.press('Control+k');await dialog.waitFor();
    const searchPill=dialog.locator('.tsugi-watch-search-field[data-tsugi-search="compact"]');
    assert.match(await searchPill.evaluate(el=>getComputedStyle(el).backgroundImage),/^none(?:, none)*$/,'matte Spotlight field has no glossy gradients');
    assert.equal(await focused(input),true,'Ctrl+K focuses the real search field');
    const allShortcut=dialog.getByRole('group',{name:'Media type'}).getByRole('button',{name:'All titles',exact:true});
    const shortcutGeometry=await allShortcut.evaluate(el=>{
      const r=el.getBoundingClientRect();return {width:r.width,height:r.height,radius:getComputedStyle(el).borderRadius};
    });
    console.log('Spotlight shortcut geometry',JSON.stringify(shortcutGeometry));
    assert.ok(shortcutGeometry.width>=44&&Math.abs(shortcutGeometry.width-shortcutGeometry.height)<.5&&parseFloat(shortcutGeometry.radius)>=shortcutGeometry.width/2,'idle Spotlight uses circular shortcut pods');
    await allShortcut.hover();
    assert.equal(await input.getAttribute('placeholder'),'All titles','empty field previews the real hovered shortcut');
    await input.hover();
    assert.match(await input.getAttribute('placeholder'),/Search/,'leaving the shortcut restores the real search prompt');
    await capture('search-idle-1440');
    // When no element in the command head has focus, pointer exit returns the
    // extra width to the field; pointer entry restores the real shortcut rail.
    await page.mouse.move(2,2);
    await input.evaluate(node=>node.blur());
    const closedWidth=await searchPill.evaluate(node=>node.getBoundingClientRect().width);
    await searchPill.hover();
    const revealedWidth=await searchPill.evaluate(node=>node.getBoundingClientRect().width);
    assert.ok(closedWidth-revealedWidth>200,'pointer entry separates the shortcut pods and contracts the field');
    await input.focus();
    await page.setViewportSize({width:2560,height:1440});
    await capture('spotlight-idle-2560');
    await page.setViewportSize({width:390,height:600});
    await capture('spotlight-idle-390');
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'idle shortcut pods fit narrow layout');
    await page.setViewportSize({width:1440,height:940});
    if(verify){
      // A paired input event in one renderer task represents a rapid edit,
      // regardless of cloud transport/CPU delays between Playwright calls.
      // React still receives both actual native input events.
      await input.evaluate(node=>{
        const set=Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set;
        for(const value of ['not-real-then-family','family guy']){
          set.call(node,value);
          node.dispatchEvent(new InputEvent('input',{bubbles:true,inputType:'insertText',data:value}));
        }
      });
    }else await input.fill('family guy');
    await short.waitFor();await long.waitFor();await family.waitFor();
    assert.deepEqual(await results.locator('[data-search-kind]').evaluateAll(nodes=>nodes.map(node=>node.dataset.searchKind)),['series','movie']);
    await capture('search-results-1440');
    await page.setViewportSize({width:2560,height:1440});
    await capture('spotlight-results-2560');
    await page.setViewportSize({width:2048,height:1124});
    await capture('home-search-2048');
    await page.setViewportSize({width:440,height:800});
    await capture('home-search-440');
    await page.setViewportSize({width:1440,height:940});
    if(verify){
      assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='tmdb-search'&&c.action.query==='not-real-then-family')),false,'superseded text never starts a provider query');
      await input.focus();await page.keyboard.press('ArrowDown');
      assert.equal(await focused(family),true,'Arrow Down enters the grouped result list');
      await page.keyboard.press('End');assert.equal(await focused(long),true,'End jumps to last result');
      await page.keyboard.press('Home');assert.equal(await focused(family),true,'Home jumps to first result');
      await page.keyboard.press('ArrowDown');assert.equal(await focused(short),true,'arrows cross group boundaries');
      await page.keyboard.press('ArrowUp');assert.equal(await focused(family),true);
      await page.keyboard.press('ArrowUp');assert.equal(await focused(input),true,'Arrow Up from first result returns to input');
    }
    await page.setViewportSize({width:480,height:800});
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'compact dialog has no horizontal clipping');
    assert.ok(await long.locator('[data-ui="watch-search-result-title"]').evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),'long movie titles are not truncated');
    await capture('search-results-480');
    await page.setViewportSize({width:390,height:600});
    await dialog.locator('.tsugi-watch-search-bar').evaluate(el=>el.scrollIntoView({block:'start'}));
    if(verify) await assertCompactWatchSearchCommands(dialog);
    await capture('search-results-390');
    await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
    if(verify){
      assert.equal(await focused(trigger),true,'Escape returns focus to the launcher');
      await page.keyboard.press('Meta+k');await dialog.waitFor();
      assert.equal(await input.inputValue(),'family guy','a closed/reopened palette keeps the current query');
      await short.waitFor();
      await family.click({button:'right'});
      const context=dialog.locator('[data-ui="watch-card-menu"]');await assertContextMenuDesign(context);
      await capture('watch-context-menu-390');
      await page.keyboard.press('Escape');await context.waitFor({state:'hidden'});
      assert.equal(await dialog.evaluate(node=>node.open),true,'Escape closes a nested context menu before the palette');
      await input.focus();await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');
      await dialog.waitFor({state:'hidden'});
      await watch.locator('[data-ui="watch-item-details"]').getByRole('heading',{name:'Family Guy',exact:true}).waitFor();
    }
    await page.setViewportSize({width:2048,height:1124});
    if(verify)await watch.getByRole('button',{name:'Close title',exact:true}).click();
    for(const entry of [{hub:'Discover',preset:'Series',initial:'Family Guy'},{hub:'Anime Hub',preset:'Anime',initial:'Anime catalogue fixture'}]){
      await watch.locator('.tsugi-watch-nav').getByRole('button',{name:entry.hub,exact:true}).click();
      const entryTrigger=watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]');
      await entryTrigger.waitFor();
      await entryTrigger.focus();
      await page.keyboard.press('Control+k');
      const filters=dialog.getByRole('group',{name:'Media type',exact:true});
      const getFilter=name=>filters.getByRole('button',{name,exact:true});
      await filters.waitFor();
      assert.equal(await dialog.count(),1,entry.hub+' mounts one visible search dialog');
      assert.deepEqual(await filters.getByRole('button').allTextContents(),['All titles','Series','Movies','Anime']);
      assert.equal(await getFilter(entry.preset).getAttribute('aria-pressed'),'true');
      await dialog.getByRole('searchbox').fill(entry.initial);
      const initialResult=results.getByRole('button',{name:entry.initial,exact:true});
      // The title can arrive from more than one configured catalogue before
      // search settles. Verify a real decoded poster, not a transient row.
      await initialResult.first().waitFor();
      await initialResult.locator('img[src]').first().evaluate(async image=>await image.decode());
      if(entry.preset==='Anime')await assertTopMatchSpacing(20,16,20,22);
      await capture(entry.preset.toLowerCase()+'-search-2048');
      await page.setViewportSize({width:440,height:800});
      assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),entry.hub+' does not clip at compact width');
      if(entry.preset==='Anime')await assertTopMatchSpacing(16,14,16,18);
      await capture(entry.preset.toLowerCase()+'-search-440');
      await getFilter('Movies').click();
      await dialog.getByRole('searchbox').fill('family guy');
      await short.waitFor();
      assert.deepEqual(await results.locator('[data-search-kind]').evaluateAll(nodes=>nodes.map(node=>node.dataset.searchKind)),['movie']);
      assert.equal(await focused(getFilter('Movies')),false,'typing returns keyboard focus to the search field');
      await getFilter('All titles').click();
      // Switching filters can replace the result tree while requests settle.
      // Assert both exact groups together against the current, settled results.
      await page.waitForFunction(() => {
        const modal=document.querySelector('dialog.tsugi-watch-search-palette[open]');
        const current=modal?.querySelector('[data-ui="watch-search-results"]');
        if(!current || current.querySelector('[role="status"]')) return false;
        const groups=[...current.querySelectorAll('[data-search-kind]')];
        return groups.length===2 && groups[0].dataset.searchKind==='series' &&
          groups[1].dataset.searchKind==='movie' &&
          !!groups[0].querySelector('button[aria-label="Family Guy"]') &&
          !!groups[1].querySelector('button[aria-label="Family Guy Presents: Blue Harvest"]');
      },undefined,{timeout:10_000});
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.equal(await focused(entryTrigger),true);
      await page.setViewportSize({width:2048,height:1124});
    }
    const glassPaint=[];
    for(const [palette,accent] of [['sumi','coral'],['deep-tide','blue']]){
      await page.evaluate(([theme,accent])=>{
        localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify(theme));
        localStorage.setItem('tsugi-global-accent-v1',JSON.stringify(accent));
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      },[palette,accent]);
      await page.reload({waitUntil:'domcontentloaded'});
      await trigger.waitFor();
      await page.waitForFunction(accent=>document.documentElement.dataset.tsugiAccent===accent,accent);
      await trigger.click();
      await dialog.getByRole('searchbox').fill('collection fixture');
      const viewport=dialog.locator('[data-ui="watch-search-viewport"]');
      const resultRows=viewport.locator('[data-ui="watch-search-result"]');
      await resultRows.first().waitFor();
      assert.equal(await resultRows.count(),42,'the fixture must overflow even at desktop height');
      const paint=await dialog.evaluate(modal=>{
        const glass=getComputedStyle(modal,'::before');
        return {surface:glass.getPropertyValue('--tsugi-surface').trim().toLowerCase(),color:glass.backgroundColor,
          image:glass.backgroundImage,filter:glass.backdropFilter};
      });
      assert.equal(paint.surface,'#101114','Spotlight keeps the matte-black material under every app theme');
      assert.equal(paint.image,'none','no specular or gradient paint in the matte surface');
      assert.equal(paint.color,'rgb(16, 17, 20)');
      assert.equal(paint.filter,'none','avoid repaints from full-dialog live backdrop blur');
      glassPaint.push(paint.color);
      for(const [width,height] of [[2048,1124],[440,800]]){
        await page.setViewportSize({width,height});
        await dialog.getByRole('searchbox').focus();
        await viewport.evaluate(el=>el.scrollTop=0);
        const metrics=await viewport.evaluate(el=>{
          const outer=el.closest('dialog'),box=el.getBoundingClientRect(),dialogBox=outer.getBoundingClientRect();
          const head=outer.querySelector('.tsugi-search-palette-header').getBoundingClientRect();
          const foot=outer.querySelector('.tsugi-search-palette-keys').getBoundingClientRect();
          return {right:dialogBox.right-box.right,top:box.top-dialogBox.top,bottom:dialogBox.bottom-box.bottom,
            headerGap:box.top-head.bottom,footerGap:foot.top-box.bottom,
            scrollHeight:el.scrollHeight,clientHeight:el.clientHeight,
            bar:el.offsetWidth-el.clientWidth,barStyle:getComputedStyle(el).scrollbarWidth,outerOverflow:getComputedStyle(outer).overflowY};
        });
        assert.ok(metrics.scrollHeight>metrics.clientHeight+250,'real results overflow: '+JSON.stringify(metrics));
        assert.ok(metrics.top>=80&&metrics.right>=8&&metrics.bottom>=30,'results viewport is inset from all rounded edges: '+JSON.stringify(metrics));
        assert.ok(metrics.headerGap>=-.5&&metrics.footerGap>=-.5&&metrics.outerOverflow!=='auto','only results scroll');
        assert.equal(metrics.barStyle,'none','search results have no visible scrollbar');
        assert.equal(metrics.bar,0,'hidden scrollbar reserves no horizontal gutter');
        console.log('Watch palette overflow',palette,width,JSON.stringify(metrics));
        await capture('watch-glass-overflow-'+palette+'-'+width);
        const headBefore=await dialog.locator('.tsugi-search-palette-header').boundingBox();
        const footerBefore=await dialog.locator('.tsugi-search-palette-keys').boundingBox();
        await viewport.hover();
        await page.mouse.wheel(0,350);
        await viewport.evaluate(el=>new Promise((resolve,reject)=>{
          const start=performance.now();
          const check=()=>el.scrollTop>100?resolve():performance.now()-start>1500?reject(new Error('Wheel did not scroll results')):requestAnimationFrame(check);
          check();
        }));
        assert.deepEqual(await dialog.locator('.tsugi-search-palette-header').boundingBox(),headBefore);
        assert.deepEqual(await dialog.locator('.tsugi-search-palette-keys').boundingBox(),footerBefore);
        await dialog.getByRole('searchbox').focus();
        await page.keyboard.press('ArrowDown');
        await page.keyboard.press('End');
        assert.equal(await focused(resultRows.last()),true);
        assert.ok(await resultRows.last().evaluate(el=>el.getBoundingClientRect().bottom<=el.closest('[data-ui="watch-search-viewport"]').getBoundingClientRect().bottom+.5),'keyboard scroll keeps the final focused row clear of the footer');
        await page.keyboard.press('Home');
        assert.equal(await focused(resultRows.first()),true);
        assert.ok(await resultRows.first().evaluate(el=>{
          const frame=el.closest('[data-ui="watch-search-viewport"]').getBoundingClientRect();
          const title=el.closest('[data-search-kind]').querySelector('.tsugi-watch-search-heading').getBoundingClientRect();
          return title.top>=frame.top-.5&&title.bottom<=el.getBoundingClientRect().top+.5;
        }),'Home keeps the first result and its entire section label and count visible');
        assert.ok(await resultRows.first().evaluate(el=>{
          const css=getComputedStyle(el),row=el.getBoundingClientRect();
          const scroller=el.closest('[data-ui="watch-search-viewport"]'),frame=scroller.getBoundingClientRect();
          return el.matches(':focus-visible')&&css.outlineStyle==='solid'&&parseFloat(css.outlineWidth)>=1&&
            parseFloat(css.outlineOffset)<=-parseFloat(css.outlineWidth)&&
            row.left>=frame.left&&row.right<=frame.left+scroller.clientWidth+.5;
        }),'keyboard focus stays visibly inset on both sides of the viewport');
        if(width===440)await capture('watch-glass-keyboard-'+palette+'-440');
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
    }
    assert.equal(glassPaint[0],glassPaint[1],'the deliberately dark material does not become themed or white');
    const beforeForced=await page.evaluate(()=>document.documentElement.dataset.tsugiAccent);
    assert.equal(beforeForced,'blue');
    await page.setViewportSize({width:2048,height:1124});
    await page.emulateMedia({reducedMotion:'no-preference'});
    // Slow the real CSS animation before the opening click. Sampling at
    // normal speed after a Playwright round-trip may miss the entire entry.
    const animationSession=await page.context().newCDPSession(page);
    await animationSession.send('Animation.enable');
    await animationSession.send('Animation.setPlaybackRate',{playbackRate:.1});
    try{
      await trigger.click();
      await dialog.waitFor();
      const startup=await dialog.evaluate(modal=>{
        const css=getComputedStyle(modal.querySelector('.tsugi-spotlight-entry')).animationName;
        const animations=modal.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('tsugi-spotlight-'));
        const names=animations.map(a=>a.animationName);
        for(const animation of animations){animation.pause();animation.currentTime=animation.effect.getTiming().delay+30;}
        return {css,names};
      });
      console.log('Spotlight entry slowed', JSON.stringify(startup));
      assert.ok(startup.css.includes('tsugi-spotlight-enter')&&startup.names.includes('tsugi-spotlight-enter'),'Spotlight plays its bounded spring-like entry');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-motion-ten-percent.png')});
      await dialog.evaluate(modal=>modal.getAnimations({subtree:true}).filter(a=>a.animationName?.startsWith('tsugi-spotlight-')).forEach(a=>a.finish()));
      await animationSession.send('Animation.setPlaybackRate',{playbackRate:1});
      await dialog.getByRole('button',{name:'Clear search',exact:true}).click();
      await page.mouse.move(2,2);
      await input.evaluate(node=>node.blur());
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('dialog[data-spotlight][open] .tsugi-search-palette-tools')).opacity==='0');
      await animationSession.send('Animation.setPlaybackRate',{playbackRate:.1});
      await searchPill.hover();
      const sliding=await dialog.evaluate(modal=>modal.getAnimations({subtree:true}).filter(a=>a instanceof CSSTransition).map(a=>a.transitionProperty));
      console.log('Spotlight pod reveal slowed', JSON.stringify(sliding));
      assert.ok(sliding.includes('grid-template-columns')&&sliding.includes('transform'),'shortcut disclosure animates field width and pod position');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-pods-ten-percent.png')});
    }finally{
      await animationSession.send('Animation.setPlaybackRate',{playbackRate:1});
      await animationSession.detach();
    }
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'reduce',forcedColors:'active'});
    await trigger.click();
    assert.equal(await dialog.evaluate(el=>getComputedStyle(el,'::before').backdropFilter),'none','forced-colors switches to solid material');
    assert.equal(await dialog.locator('[data-ui="watch-search-viewport"]').evaluate(el=>getComputedStyle(el).scrollbarWidth),'thin','forced colors preserves visible scroll affordance');
    await page.mouse.click(2,2);
    await dialog.waitFor({state:'hidden'});
    if(verify){
      // A late catalogue provides a reality title which is absent from both
      // built-in search providers. No live provider or real credentials used.
      await page.emulateMedia({reducedMotion:'reduce',forcedColors:'none'});
      await page.evaluate(()=>localStorage.setItem('test-federated-metadata','true'));
      let tvmazeUnavailable=true,tvmazeSearchCalls=0;
      await page.route('https://api.tvmaze.com/search/shows?**',route=>{tvmazeSearchCalls++;return route.fulfill({status:tvmazeUnavailable?503:200,json:[],headers:{'access-control-allow-origin':'*'}});});
      await page.reload({waitUntil:'domcontentloaded'});
      const lesAnges=results.getByRole('button',{name:'Les Anges de la Téléréalité',exact:true});
      for(const [hub,width,height] of [['Home',2560,1440],['Discover',390,600]]){
        await page.setViewportSize({width,height});
        await watch.locator('.tsugi-watch-nav').getByRole('button',{name:hub,exact:true}).click();
        const start=await page.evaluate(()=>window.__stremioFixture.calls.length);
        await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
        if(hub==='Home'){
          await input.fill('empty failure fixture');
          const noResultsFailure=results.locator('[data-ui="watch-search-catalogue-failures"]');
          await noResultsFailure.waitFor();
          await page.waitForFunction(()=>window.__stremioFixture.catalogPending===0);
          assert.equal(await results.locator('[data-ui="watch-search-result"]').count(),0);
          assert.ok(await noResultsFailure.getByRole('button',{name:'Retry',exact:true}).isVisible(),'a total failure still has an honest visible recovery action');
          assert.equal(await results.locator('[data-ui="watch-search-partial-failures"]').count(),0);
        }
        await input.fill('les anges');
        await lesAnges.waitFor();
        await page.waitForFunction(()=>window.__stremioFixture.catalogPending===0&&!document.querySelector('[data-ui="watch-search-results"] [role="status"]')?.textContent?.includes('Searching metadata'));
        assert.equal(await lesAnges.count(),1,'two addon catalogues of the same identity merge into one card');
        const calls=await page.evaluate(start=>window.__stremioFixture.calls.slice(start).map(c=>c.action).filter(Boolean),start);
        assert.ok(calls.some(c=>c.kind==='tmdb-search'&&c.query==='les anges'));
        const queried=calls.filter(c=>c.kind==='browse-catalog'&&c.extras?.search==='les anges');
        assert.equal(new Set(queried.filter(c=>c.sourceId===103).map(c=>c.catalogId)).size,27,'every searchable catalogue is queried, including entries after the old 24-catalogue cap');
        assert.ok(!queried.some(c=>[104,105,106].includes(c.sourceId)||['metadata-search-28','metadata-search-29'].includes(c.catalogId)),'disabled, adult, configuration-required and nonsearchable catalogues remain excluded');
        assert.ok(await page.evaluate(()=>window.__stremioFixture.catalogPeak<=4),'native catalogue request concurrency remains bounded');
        assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'federated results fit the existing palette');
        if(hub==='Home'){
          const failures=results.locator('[data-ui="watch-search-partial-failures"]');
          await failures.waitFor();
          assert.equal(await results.locator('[data-ui="watch-search-catalogue-failures"]').count(),0,'partial results never show the disruptive error banner');
          assert.ok(await failures.evaluate(el=>el.closest('.tsugi-watch-search-summary')!==null),'retry belongs in the summary, not a blocking results row');
          const y=await results.locator('[data-ui="watch-top-match"]').evaluate(el=>el.getBoundingClientRect().top);
          await capture('search-partial-results-quiet-2560');
          await page.evaluate(()=>window.__stremioFixture.metadataSearchUnavailable=false);
          await failures.getByRole('button',{name:'Retry',exact:true}).click();
          await failures.waitFor({state:'detached'});
          await lesAnges.waitFor();
          const afterY=await results.locator('[data-ui="watch-top-match"]').evaluate(el=>el.getBoundingClientRect().top);
          assert.ok(Math.abs(y-afterY)<=1,'retry must not move the result hero vertically: '+JSON.stringify({y,afterY}));
        }else{
          const failure=results.locator('[data-ui="watch-search-partial-failures"]');
          await failure.waitFor();
          assert.equal(await results.locator('[data-ui="tvmaze-search-unavailable"]').count(),0,'partial TVmaze outage never takes over useful results');
          await capture('search-partial-results-quiet-390');
          tvmazeUnavailable=false;
          await failure.getByRole('button',{name:'Retry',exact:true}).click();
          await failure.waitFor({state:'detached'});
          await lesAnges.waitFor();
        }
        await capture('les-anges-'+hub.toLowerCase()+'-'+width);
        await lesAnges.click();
        const detail=watch.locator('[data-ui="watch-item-details"]');
        await detail.locator('[data-video-id="tmdb:68702:1:1"]').waitFor();
        assert.ok(await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.sourceId===103&&['metadata','browse-metadata'].includes(c.action.kind)&&c.action.itemId==='tmdb:68702'),start),'the selected metadata-only addon resolves the exact series and episode');
        await watch.getByRole('button',{name:'Close title',exact:true}).click();
      }
      console.log('PASS: Home and Discover query all enabled metadata catalogues with a bounded scheduler; addon-only French reality result, duplicate identity, retry and exact episode detail verified.');
      await page.evaluate(()=>localStorage.setItem('test-exclusive-metadata','true'));
      await page.reload({waitUntil:'domcontentloaded'});
      await page.setViewportSize({width:2560,height:1440});
      const settings=watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true});
      const searchChoice=watch.getByRole('combobox',{name:'Search source',exact:true});
      const back=watch.getByRole('button',{name:'Back to streaming hub',exact:true});
      await settings.click();await searchChoice.waitFor();
      assert.equal(await searchChoice.inputValue(),'all','federated search remains the default');
      assert.deepEqual(await searchChoice.locator('option').allTextContents(),['All sources','AIOMetadata – French','AIOStreams · Combined','Catalogue-only bundle'],'only configured searchable metadata sources are choices');
      await searchChoice.selectOption('103');
      assert.ok(await searchChoice.evaluate(el=>el.getBoundingClientRect().height>=44&&el.scrollWidth<=el.clientWidth+1),'selected control uses the existing 44px settings geometry');
      await capture('aiometadata-source-setting-2560');
      await back.click();
      for(const [hub,width,height] of [['Home',2560,1440],['Discover',390,600]]){
        await page.setViewportSize({width,height});
        await watch.locator('.tsugi-watch-nav').getByRole('button',{name:hub,exact:true}).click();
        const start=await page.evaluate(()=>window.__stremioFixture.calls.length),tvmazeBefore=tvmazeSearchCalls;
        await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
        await input.fill('raphael pepin');
        await lesAnges.waitFor();
        await page.waitForFunction(()=>window.__stremioFixture.catalogPending===0&&!document.querySelector('[data-ui="watch-search-results"] [role="status"]')?.textContent?.includes('Searching metadata'));
        const queries=await page.evaluate(start=>window.__stremioFixture.calls.slice(start).map(c=>c.action).filter(c=>c&&(c.kind==='tmdb-search'||c.kind==='browse-catalog'&&c.extras?.search)),start);
        assert.deepEqual(queries.map(c=>[c.sourceId,c.catalogId,c.extras?.search]),[[103,'people_search.people_search_series','raphael pepin'],[103,'search.series','raphael pepin']],'exclusive search only queries the configured source in manifest order');
        assert.equal(tvmazeSearchCalls,tvmazeBefore,'exclusive Discover never calls TVmaze search');
        assert.deepEqual(await results.locator('[data-ui="watch-search-result"]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),['Les Anges de la Téléréalité','Other cast appearance fixture'],'people-search output keeps provider relevance despite a non-title query');
        assert.match(await dialog.locator('[data-ui="watch-search-source-status"]').innerText(),/AIOMetadata/);
        assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
        await capture('aiometadata-only-'+hub.toLowerCase()+'-'+width);
        await lesAnges.click();await watch.locator('[data-ui="watch-item-details"] [data-video-id="tmdb:68702:1:1"]').waitFor();
        await watch.getByRole('button',{name:'Close title',exact:true}).click();
      }
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await dialog.getByRole('group',{name:'Media type'}).getByRole('button',{name:'Movies',exact:true}).click();
      const incompatibleStart=await page.evaluate(()=>window.__stremioFixture.calls.length);
      await input.fill('family guy');await input.press('Enter');
      await dialog.getByText('The selected addon has no compatible search catalogue for this query.',{exact:true}).waitFor();
      assert.equal(await results.count(),0,'a deliberately missing movie search is not replaced with the default provider');
      assert.ok(!await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='tmdb-search'||c.action?.kind==='browse-catalog'&&c.action.extras?.search),incompatibleStart));
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await page.evaluate(()=>localStorage.setItem('test-renamed-metadata','true'));
      await page.reload({waitUntil:'domcontentloaded'});
      await settings.click();await searchChoice.waitFor();
      assert.equal(await searchChoice.inputValue(),'103','choice survives manifest display rename and app reload');
      assert.equal(await searchChoice.locator('option:checked').innerText(),'My French catalogue');
      await capture('aiometadata-source-setting-390');
      const selectedRow=watch.locator('[data-stremio-source-id="103"]');
      await selectedRow.getByRole('button',{name:'Disable',exact:true}).click();
      await searchChoice.locator('option[value="unavailable"]').waitFor({state:'attached'});
      await back.click();
      let start=await page.evaluate(()=>window.__stremioFixture.calls.length);
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await input.fill('family guy');
      await dialog.locator('[data-ui="watch-search-source-status"][role="alert"]').waitFor();
      await page.waitForFunction(()=>document.querySelector('[data-ui="watch-search-viewport"]')?.textContent?.includes('Your selected search addon is unavailable.'));
      // Submit immediately rather than sleeping on the debounce timer.
      await input.press('Enter');
      assert.equal(await results.count(),0,'unavailable source is distinct from an empty result set');
      assert.ok(!await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='tmdb-search'||c.action?.kind==='browse-catalog'&&c.action.extras?.search),start),'unavailable selected addon must not silently broaden the search');
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await settings.click();await searchChoice.selectOption('107');await back.click();
      start=await page.evaluate(()=>window.__stremioFixture.calls.length);
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await input.fill('raphael pepin');await lesAnges.waitFor();
      await page.waitForFunction(()=>window.__stremioFixture.catalogPending===0&&!document.querySelector('[data-ui="watch-search-results"] [role="status"]')?.textContent?.includes('Searching metadata'));
      const wrapperQueries=await page.evaluate(start=>window.__stremioFixture.calls.slice(start).map(c=>c.action).filter(c=>c&&(c.kind==='tmdb-search'||c.kind==='browse-catalog'&&c.extras?.search)),start);
      assert.deepEqual(wrapperQueries.map(c=>[c.sourceId,c.catalogId]),[[107,'wrapped42.people_search.people_search_series'],[107,'wrapped42.search.series']],'renamed wrapper is selected by identity and uses its advertised prefixed catalogue IDs');
      await capture('aiometadata-wrapped-'+390);
      await lesAnges.click();await watch.locator('[data-ui="watch-item-details"] [data-video-id="tmdb:68702:1:1"]').waitFor();
      assert.ok(await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.sourceId===107&&['metadata','browse-metadata'].includes(c.action.kind)&&c.action.itemId==='tmdb:68702'),start),'the selected wrapper resolves the exact title metadata');
      await watch.getByRole('button',{name:'Close title',exact:true}).click();
      await settings.click();await searchChoice.selectOption('108');await back.click();
      start=await page.evaluate(()=>window.__stremioFixture.calls.length);
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await input.fill('family guy');
      await page.waitForFunction(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='browse-catalog'&&c.action.sourceId===108&&c.action.catalogId==='wrapped42.search.series'&&c.action.extras?.search==='family guy'),start);
      assert.deepEqual(await page.evaluate(start=>window.__stremioFixture.calls.slice(start).map(c=>c.action).filter(c=>c&&(c.kind==='tmdb-search'||c.kind==='browse-catalog'&&c.extras?.search)).map(c=>c.sourceId),start),[108],'a catalogue-only wrapper is an explicit searchable choice without title-query fallback');
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await settings.click();await searchChoice.selectOption('all');await back.click();
      start=await page.evaluate(()=>window.__stremioFixture.calls.length);
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await input.fill('family guy');await family.waitFor();
      await page.waitForFunction(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='tmdb-search'&&c.action.query==='family guy')&&window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='browse-catalog'&&c.action.sourceId===107&&c.action.extras?.search==='family guy'),start);
      assert.equal(await dialog.locator('[data-ui="watch-search-source-status"]').count(),0,'All sources restores the original palette');
      console.log('PASS: AIOMetadata-only configured manifest order, non-title people search, no built-in/sibling searches, source identity, persisted choice, disabled-source fail-closed and default all-source reset.');
      // Two installed copies can have identical public name and manifest ID.
      // Refresh/replace keeps the selected local ID; removal never rebinds it.
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await page.evaluate(()=>localStorage.setItem('test-identical-metadata','true'));
      await page.reload({waitUntil:'domcontentloaded'});
      await page.setViewportSize({width:2048,height:1124});
      await settings.click();await searchChoice.waitFor();
      assert.deepEqual(await searchChoice.locator('option').allTextContents(),['All sources','AIOStreams · Combined · #107','AIOStreams · Combined · #109']);
      const rowB=watch.locator('[data-stremio-source-id="109"]');
      assert.match(await rowB.innerText(),/AIOStreams · Combined · #109/);
      await searchChoice.selectOption('109');
      await capture('same-name-wrapper-selection-2048');
      await page.setViewportSize({width:390,height:600});
      assert.ok(await searchChoice.evaluate(el=>el.getBoundingClientRect().height>=44&&el.getBoundingClientRect().right<=innerWidth),'duplicate label fits compact selector');
      await capture('same-name-wrapper-selection-390');
      await page.setViewportSize({width:2048,height:1124});
      async function assertInstance(sourceId,catalogue,title,query){
        await back.click();
        const from=await page.evaluate(()=>window.__stremioFixture.calls.length),tvmazeFrom=tvmazeSearchCalls;
        await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
        await input.fill(query);
        await results.getByRole('button',{name:title,exact:true}).waitFor();
        await page.waitForFunction(()=>window.__stremioFixture.catalogPending===0);
        const requests=await page.evaluate(from=>window.__stremioFixture.calls.slice(from).map(c=>c.action).filter(c=>c&&(c.kind==='tmdb-search'||c.kind==='browse-catalog'&&c.extras?.search)),from);
        assert.deepEqual(requests.map(c=>[c.sourceId,c.catalogId,c.extras.search]),[[sourceId,catalogue,query]],'only the selected installed instance is queried');
        assert.equal(tvmazeSearchCalls,tvmazeFrom);
        assert.deepEqual(await results.locator('[data-ui="watch-search-result"]').evaluateAll(nodes=>nodes.map(n=>n.getAttribute('aria-label'))),[title]);
        await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
        await settings.click();await searchChoice.waitFor();
      }
      await assertInstance(109,'instance-b.search.series','Wrapper B fixture','instance before');
      await rowB.getByRole('button',{name:'Configure',exact:true}).click();
      await rowB.getByRole('button',{name:'Refresh manifest',exact:true}).click();
      await rowB.getByText('4.1.0',{exact:false}).waitFor();
      assert.equal(await searchChoice.inputValue(),'109','refresh preserves the local selection');
      await assertInstance(109,'instance-b-refreshed.search.series','Wrapper B refreshed fixture','instance refreshed');
      await rowB.getByRole('button',{name:'Configure',exact:true}).click();
      await rowB.getByLabel('New manifest link').fill('https://example.invalid/replacement-fixture/manifest.json?token=fixture');
      await rowB.getByRole('checkbox').check();
      await rowB.getByRole('button',{name:'Review update',exact:true}).click();
      await rowB.getByRole('button',{name:'Apply update',exact:true}).click();
      await rowB.getByText('4.2.0',{exact:false}).waitFor();
      assert.equal(await searchChoice.inputValue(),'109','approved in-place replacement preserves the local choice');
      await assertInstance(109,'instance-b-replaced.search.series','Wrapper B replaced fixture','instance replaced');
      await rowB.getByRole('button',{name:'Remove',exact:true}).click();
      await rowB.waitFor({state:'detached'});
      const settingsNav=watch.locator('[data-ui="watch-settings-navigation"]');
      await settingsNav.getByRole('button',{name:'Add addon',exact:true}).click();
      await watch.getByLabel('Configured manifest URL').fill('https://example.invalid/private-fixture/manifest.json?token=fixture');
      await watch.getByRole('checkbox').check();
      await watch.getByRole('button',{name:'Review addon',exact:true}).click();
      await watch.getByRole('button',{name:'Install into profile',exact:true}).click();
      await page.waitForFunction(()=>window.__stremioFixture.profiles[0].sources.some(s=>s.manifest.catalogs.some(c=>c.id==='instance-new.search.series')));
      const newId=await page.evaluate(()=>window.__stremioFixture.profiles[0].sources.find(s=>s.manifest.catalogs.some(c=>c.id==='instance-new.search.series')).sourceId);
      assert.notEqual(newId,109);
      await settings.click();
      await searchChoice.waitFor();
      assert.equal(await searchChoice.inputValue(),'unavailable','a freshly installed same-name copy cannot replace the removed selection');
      await back.click();const afterRemoval=await page.evaluate(()=>window.__stremioFixture.calls.length),tvmazeAfterRemoval=tvmazeSearchCalls;
      await watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]').click();
      await input.fill('instance removed');await input.press('Enter');
      await dialog.locator('[data-ui="watch-search-source-status"][role="alert"]').waitFor();
      assert.equal(await results.count(),0);
      assert.equal(tvmazeSearchCalls,tvmazeAfterRemoval);
      assert.ok(!await page.evaluate(start=>window.__stremioFixture.calls.slice(start).some(c=>c.action?.kind==='tmdb-search'||c.action?.kind==='browse-catalog'&&c.action.extras?.search),afterRemoval),'removal must never broaden search to another same-name instance or default provider');
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await settings.click();await searchChoice.waitFor();
      await searchChoice.selectOption(String(newId));
      await assertInstance(newId,'instance-new.search.series','Wrapper new fixture','instance reselected');
      console.log('PASS: duplicate display and manifest names, configured refresh/replace, fresh installation requires explicit reselection and exclusive catalogue requests.');


    }
    console.log('PASS: Watch search fixture states'+(verify?', keyboard groups/activation, nested Escape, debounce, routing and focus return':''));
  }finally{await page.close();}
}
