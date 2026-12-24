import assert from 'node:assert/strict';
import { assertAnimeMoreMenu } from './anime-navigation-browser.mjs';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const area=(page,name)=>page.locator(`[data-page="${name}"]`).filter({visible:true}).last();
const rail=owner=>owner.locator('[data-ui="tsugi-desktop-rail"]');
const button=(owner,name)=>owner.getByRole('button',{name,exact:true});

/** Walk the production surfaces with local fixtures; capture every rendered
 * text control that still paints a capsule, and validate shared plates. */
export async function verifySilkControlsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(18_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const coverage=[];
  const baseline=process.env.TSUGI_SILK_REFERENCE==='1';
  const sourceId='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const annotatedWidths=new Set(['music-anime-music','music-library','watch-anime-hub','watch-settings']);
  const capture=async (name,owner)=>{
    await owner.waitFor();
    for(const [width,height] of annotatedWidths.has(name)?[[2560,1440],[2048,1152],[390,850]]:[[2560,1440],[390,850]]) {
      await page.setViewportSize({width,height});
      await page.mouse.move(width-2,height-2);
      await page.evaluate(()=>document.fonts.ready);
      const measured=await owner.evaluate(node=>{
        const visible=e=>e.getClientRects().length&&e.offsetWidth>0&&e.offsetHeight>0&&getComputedStyle(e).visibility==='visible';
        const selected='[aria-pressed=true],[aria-current=page],[aria-current=location],[aria-selected=true]';
        const all=[...node.querySelectorAll('button,a[role=button]')].filter(visible);
        const silk=all.filter(b=>getComputedStyle(b).getPropertyValue('--tsugi-silk-control').trim()==='1');
        const flatten=(el)=>{const cs=getComputedStyle(el);return {flat:cs.backgroundColor==='rgba(0, 0, 0, 0)'&&cs.backgroundImage==='none'&&cs.boxShadow==='none'&&parseFloat(cs.borderTopWidth)===0,paint:cs.backgroundColor+' '+cs.backgroundImage+' '+cs.boxShadow,radius:cs.borderRadius,color:cs.color};};
        const controls=all.map(b=>({label:(b.getAttribute('aria-label')||b.innerText||b.title).trim().slice(0,120),cls:b.className,active:b.matches(selected),...flatten(b)}));
        const flatHeroSelector='.tsugi-home-featured .watch-heart,.tsugi-home-featured .watch-options,.tsugi-home-featured .tsugi-watch-featured-nav > button,.tsugi-watch-title-hero .tsugi-watch-title-menu-trigger,.tsugi-discover-hero .tsugi-discover-actions > .tsugi-discover-icon,.tsugi-drama-hero .tsugi-drama-bookmark,.tsugi-anime-hero-tools .tsugi-anime-blur-trigger,.tsugi-anime-hero-controls > button,.oto-discover-hero-actions > .tsugi-icon-action,.oto-anime-music .carousel-rotation,.tsugi-music-detail-hero .oto-reference-collection-icon,.tsugi-reading-hero-header .tsugi-reading-hero-search-close';
        const flatActions=all.filter(b=>b.matches(flatHeroSelector+', .kura-control-group > button:not(.tsugi-series-primary), .tsugi-watch-text-action:not([aria-pressed=true]), .tsugi-watch-settings-group [data-tabs-value]:not([aria-pressed=true]), .tsugi-watch-settings-back, .tsugi-app-settings-index > button:not([aria-current=location]), .oto-reference-collection-actions > button'));
        const flatViolations=flatActions.filter(b=>flatten(b).paint!=='rgba(0, 0, 0, 0) none none'||(b.matches(flatHeroSelector+',.oto-reference-collection-actions > button')&&(!flatten(b).flat||getComputedStyle(b).backdropFilter!=='none'))).map(b=>({label:b.innerText.trim(),classes:b.className,...flatten(b)}));

        const groups=[...node.querySelectorAll('[data-selection-glide]')].filter(e=>visible(e)&&!e.closest('.tsugi-rail-media,.tsugi-hub-dock'));
        const plates=groups.flatMap(g=>{
          const marker=g.querySelector(':scope > .tsugi-selection-glide[data-ready]:not([hidden])');
          const active=[...g.querySelectorAll(':scope > button')].find(b=>b.matches(selected)&&visible(b));
          if(!marker||!active||!visible(marker))return [];
          const a=active.getBoundingClientRect(),m=marker.getBoundingClientRect(),style=getComputedStyle(marker);
          return [{label:g.getAttribute('aria-label')||g.className, radius:style.borderRadius, plate:style.backgroundImage, align:Math.abs(m.x-a.x-1)<=2&&Math.abs(m.y-a.y-1)<=2&&Math.abs(m.width-a.width+2)<=2&&Math.abs(m.height-a.height+2)<=2}];
        });
        // Report other capsules with visible text. Do not treat artwork,
        // table rows, palette swatches, icon actions or window chrome as tabs.
        const unchanged=all.filter(b=>!b.matches('.top-search,.tsugi-watch-search-trigger,[data-tsugi-search-action],[data-anime-theme-search]')&&b.innerText.trim()&&b.innerText.trim().length<55&&parseFloat(getComputedStyle(b).borderRadius)>20&&!b.closest('.tsugi-desktop-rail,[data-ui=player-controls],.tsugi-player-controls,[data-ui=window-controls]')).map(b=>({label:b.innerText.trim(),classes:b.className,group:b.parentElement?.className})).slice(0,35);
        // A visible dropdown must never sit inside a painted selection rail.
        // Real settings cards may contain fields; their section surface is not
        // a second control. Check actual paint, not inherited custom properties.
        const dropdowns=[...node.querySelectorAll('select:not([multiple]),[role=combobox]')].filter(visible);
        const nested=dropdowns.flatMap(field=>{
          const parents=[];
          for(let wrapper=field.parentElement;wrapper&&wrapper!==node;wrapper=wrapper.parentElement){
            if(!wrapper.matches('[data-selection-glide],.yomi-settings-nav,.tsugi-watch-settings-nav,[data-ui=pill-tabs],.UI-Tabs__list'))continue;
            const css=getComputedStyle(wrapper);
            if(css.backgroundColor!=='rgba(0, 0, 0, 0)'||css.backgroundImage!=='none'||css.boxShadow!=='none'||parseFloat(css.borderTopWidth)>0)
              parents.push({field:field.getAttribute('aria-label')||field.name||field.className,wrapper:wrapper.className,background:css.backgroundColor,shadow:css.boxShadow});
          }
          return parents;
        });
        const beui=[...node.querySelectorAll('[data-ui=beui-navigation]')].filter(visible).map(list=>{
          const active=list.querySelector('[data-tabs-active=true]'),indicator=list.querySelector('[data-tabs-indicator]');
          const marker=indicator?.getBoundingClientRect(),target=active?.getBoundingClientRect();
          return {label:list.getAttribute('aria-label'),choices:list.querySelectorAll('[data-tabs-value]').length,markers:list.querySelectorAll('[data-tabs-indicator]').length,active:!!active,
            trackClear:[list,list.closest('.tsugi-beui-track')].every(e=>e&&getComputedStyle(e).backgroundColor==='rgba(0, 0, 0, 0)'&&getComputedStyle(e).backgroundImage==='none'),radius:indicator&&getComputedStyle(indicator).borderRadius,align:!!marker&&!!target&&Math.abs(marker.x-target.x)<=2&&Math.abs(marker.y-target.y)<=2&&Math.abs(marker.width-target.width)<=2&&Math.abs(marker.height-target.height)<=2,
            arrows:[...list.parentElement.parentElement.querySelectorAll('button[aria-controls]:not([data-tabs-value])')].filter(visible).every(button=>!button.disabled&&!!button.querySelector('svg')?.getClientRects().length),disabledArrowsClear:[...list.parentElement.parentElement.querySelectorAll('button[aria-controls]:disabled:not([data-tabs-value])')].every(button=>getComputedStyle(button).visibility==='hidden'),flat:[...list.querySelectorAll('[data-tabs-value]')].every(b=>flatten(b).paint==='rgba(0, 0, 0, 0) none none')};
        });
        const focusedSelectors={
          'reader-settings-index':['.tsugi-reading-content','.tsugi-reading-header','.tsugi-hub-settings'],
          'reader-repositories':['.tsugi-reading-content','.tsugi-reading-header','.tsugi-hub-settings'],
          'books-settings':['.tsugi-reading-content','.tsugi-reading-header','.tsugi-hub-settings'],
          'light-novel-search':['.tsugi-novel-view','.tsugi-novel-header','.tsugi-novel-discovery:not([hidden])'],
          'light-novel-sources':['.tsugi-novel-view','.tsugi-novel-header','.tsugi-novel-discovery:not([hidden])'],
        };
        // Same optical center & leading edge for both header and actual form.
        const selectors=focusedSelectors[node.getAttribute('data-read-view')==='settings'?
          (node.querySelector('.yomi-repository-settings')?'reader-repositories':'reader-settings-index'):
          node.getAttribute('data-read-view')==='book-settings'?'books-settings':
          node.querySelector('[data-novel-view=catalogue]')?'light-novel-search':
          node.querySelector('[data-novel-view=sources]')?'light-novel-sources':''];
        let focused=null;
        if(selectors){
          const [frame,header,body]=selectors.map(selector=>node.querySelector(selector));
          if(frame&&header&&body){
            const f=frame.getBoundingClientRect(),h=header.getBoundingClientRect(),b=body.getBoundingClientRect(),css=getComputedStyle(frame);
            const left=f.left+parseFloat(css.paddingLeft),right=f.right-parseFloat(css.paddingRight);
            focused={left:b.left-left,right:right-b.right,headerLeft:h.left,bodyLeft:b.left,headerRight:h.right,bodyRight:b.right,bodyWidth:b.width};
          }
        }
        const calendar=node.querySelector('.tsugi-watch-hub[data-watch-pane=calendar]');
        if(calendar){
          const frame=calendar.getBoundingClientRect(),header=calendar.querySelector(':scope > header').getBoundingClientRect(),body=calendar.querySelector(':scope > .tsugi-watch-content').getBoundingClientRect(),css=getComputedStyle(calendar);
          const columns=css.gridTemplateColumns.split(' ').map(parseFloat),contentLeft=frame.left+parseFloat(css.paddingLeft),contentRight=frame.right-parseFloat(css.paddingRight);
          const left=contentLeft+columns.slice(0,-1).reduce((sum,width)=>sum+width,0)+Math.max(0,columns.length-1)*parseFloat(css.columnGap);
          focused={left:body.left-left,right:contentRight-body.right,headerLeft:header.left,bodyLeft:body.left,headerRight:header.right,bodyRight:body.right,bodyWidth:body.width,calendar:true};

        }
        // Annotated surfaces: no opaque header behind tabs, one square target per
        // adjacent hero control, and concentric capsule selection curves.
        const animeNav=[...node.querySelectorAll('.tsugi-anime-hub[data-anime-overview] > .tsugi-anime-nav')].filter(visible).map(nav=>({paint:flatten(nav).paint,blur:getComputedStyle(nav).backdropFilter}));
        const heroGroups=[...node.querySelectorAll('.tsugi-anime-hero-tools,.tsugi-home-featured .tsugi-watch-featured-nav,.oto-anime-music .carousel-tools')].filter(visible).map(group=>{
          const controls=[...group.querySelectorAll('.tsugi-anime-hero-controls > button,.tsugi-anime-blur-trigger,:scope > button,.carousel > button')].filter(visible);
          return {group:group.className,controls:controls.map(button=>{const b=button.getBoundingClientRect();return {w:b.width,h:b.height,y:b.y+b.height/2};})};
        });
        const capsules=groups.filter(g=>g.getAttribute('data-selection-glide')==='pill').flatMap(g=>{
          const marker=g.querySelector(':scope > .tsugi-selection-glide[data-ready]:not([hidden])');
          const rect=g.getBoundingClientRect(),radius=parseFloat(getComputedStyle(g).borderTopLeftRadius);
          if(!marker||!visible(marker)||radius<rect.height/2-1)return [];
          const b=marker.getBoundingClientRect();return [{label:g.getAttribute('aria-label')||g.className,outer:radius,inner:parseFloat(getComputedStyle(marker).borderTopLeftRadius),h:b.height}];
        });
        const nestedShapes=groups.flatMap(g=>{
          const marker=g.querySelector(':scope > .tsugi-selection-glide[data-ready]:not([hidden])');
          const css=getComputedStyle(g),radius=parseFloat(css.borderTopLeftRadius);
          const paint=css.backgroundColor!=='rgba(0, 0, 0, 0)'||css.backgroundImage!=='none'||css.boxShadow!=='none'||parseFloat(css.borderTopWidth)>0;
          if(!marker||!visible(marker)||!paint||!(radius>0))return [];
          const n=g.getBoundingClientRect(),m=marker.getBoundingClientRect();
          const outer=Math.min(radius,n.width/2,n.height/2);
          const padding=Math.min(...['Top','Right','Bottom','Left'].map(edge=>parseFloat(css['padding'+edge])+parseFloat(css['border'+edge+'Width'])))+1;
          const expected=radius>=Math.min(n.width,n.height)/2?Math.min(m.width,m.height)/2:Math.min(m.width/2,m.height/2,Math.max(0,outer-padding));
          const inner=Math.min(parseFloat(getComputedStyle(marker).borderTopLeftRadius),m.width/2,m.height/2);
          return [{label:g.getAttribute('aria-label')||g.className,outer,inner,expected,padding}];
        });
        const bounds=node.getBoundingClientRect();
        const oversized=silk.filter(b=>b.scrollWidth>b.clientWidth+3&&b.getBoundingClientRect().width>0).map(b=>b.innerText.trim()).slice(0,10);
        return {total:all.length,silk:silk.length,plates,unchanged,oversized,controls,flatViolations,beui,focused,animeNav,heroGroups,capsules,nestedShapes,nested,dropdowns:dropdowns.length,viewport:document.documentElement.scrollWidth-innerWidth,bounds:[bounds.left,bounds.right]};
      });
      coverage.push({name,width,...measured});
      if(!baseline){
        assert.deepEqual(measured.nested,[],name+' dropdowns are not nested in a painted selection rail');
        assert.deepEqual(measured.flatViolations,[],name+' originally flat action controls remain unboxed');
        for (const strip of measured.beui) {
          const selection=strip.active&&strip.markers===1&&parseFloat(strip.radius)>=100&&strip.align;
          assert.ok(strip.choices>=2&&selection&&strip.flat&&strip.arrows&&strip.disabledArrowsClear&&strip.trackClear,name+' BeUI marker and flat labels: '+JSON.stringify(strip));
        }
        for(const nav of measured.animeNav)assert.ok(nav.paint==='rgba(0, 0, 0, 0) none none'&&nav.blur==='none',name+' no hero navigation band: '+JSON.stringify(nav));
        for(const group of measured.heroGroups){
          const expected=width<=760?44:34;
          for(const control of group.controls)assert.ok(Math.abs(control.w-expected)<=1&&Math.abs(control.h-expected)<=1,name+' same square hero button targets: '+JSON.stringify(group));
        }
        for(const group of measured.capsules)assert.ok(group.inner>=group.h/2-1,name+' rounded inner indicator matches capsule: '+JSON.stringify(group));
        for(const shape of measured.nestedShapes)assert.ok(Math.abs(shape.inner-shape.expected)<=1.5,name+' nested track and indicator curvature: '+JSON.stringify(shape));
        if(measured.focused){
          const m=measured.focused;
          assert.ok(Math.abs(m.left-m.right)<=3&&Math.abs(m.headerLeft-m.bodyLeft)<=3&&Math.abs(m.headerRight-m.bodyRight)<=3,name+' balanced header and body: '+JSON.stringify(m));
          assert.ok((m.calendar||m.bodyWidth<=1281)&&m.left>=-2&&m.right>=-2,name+' aligned working column');
        }
        assert.ok(measured.viewport<=1,name+' does not widen viewport at '+width);
        for(const plate of measured.plates) {
          assert.equal(plate.align,true,name+' '+plate.label+' aligns with the active button');
        }
      }
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`silk-${name}-${width}.png`),animations:'disabled'});
      console.log('SILK',JSON.stringify({name,width,...measured}));
    }
    await page.setViewportSize({width:2560,height:1440});
  };
  try {
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.addInitScript({content:
      '('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"welcome"');
      localStorage.setItem('tsugi.vault.intro','seen');
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${sourceId}',kind:'youtube-music',url:'https://music.youtube.com/'}]));
      window.__readerFixture.installed=true;
      window.aiostreamsApp.mediaPlanner=true;
      window.__stremioFixture.profiles[0].sources=[{sourceId:7,enabled:true,manifest:{
        id:'silk.fixture.watch',name:'Silk fixture',version:'1.0.0',resources:['stream'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
      }}];
      `});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const home=area(page,'desktop-landing');
    await capture('home',home);
    await home.locator('[data-world=music]').press('Enter');
    const music=area(page,'music');
    await capture('music',music);
    await button(rail(music),'Search').click();
    const search=music.getByRole('textbox',{name:'Search music',exact:true});
    await search.fill('fixture');await search.press('Enter');
    const filters=music.getByRole('group',{name:'YouTube Music search filters'});
    await filters.waitFor();
    const mark=filters.locator('.tsugi-selection-glide');
    await filters.getByRole('button',{name:'All',exact:true}).press('ArrowRight');
    assert.equal(await filters.getByRole('button',{name:'Songs',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await mark.evaluate(m=>getComputedStyle(m).transitionDuration),'0s','reduced motion selection is immediate');
    await capture('music-search',music);
    await button(rail(music),'Music sources').click();
    const sources=music.getByRole('dialog',{name:'Music sources',exact:true});
    await capture('music-sources',sources);
    await page.keyboard.press('Escape');await sources.waitFor({state:'hidden'});
    await button(rail(music),'Library').click();
    await capture('music-library',music);
    for (const label of ['Anime Music','Radio & Sets','Listen','Discover']) {
      await button(rail(music),label).click();await capture('music-'+label.toLowerCase().replaceAll(' ','-').replaceAll('&','and'),music);
    }
    await button(rail(music),'Music settings').click();
    await capture('music-settings',music);
    await page.keyboard.press('Escape');
    await button(rail(music),'Read').click();
    const read=area(page,'read');await read.getByRole('heading',{name:'Library',exact:true}).waitFor();await capture('reader',read);
    await button(rail(read),'Settings').click();
    await capture('reader-settings-index',read);
    await read.getByRole('button',{name:/Extension repositories Add or remove/}).click();
    await capture('reader-repositories',read);
    await button(rail(read),'App settings').click();
    const global=page.getByRole('dialog',{name:'App settings',exact:true});await capture('global-settings',global);
    await page.keyboard.press('Escape');await global.waitFor({state:'hidden'});
    await button(rail(read),'Books').click();
    const books=area(page,'books');await capture('books',books);
    await button(books,'Reading settings').click();await capture('books-settings',books);
    await button(rail(books),'Light Novels').click();await capture('light-novels',books);
    const novelNavigation=books.getByRole('navigation',{name:'Light Novels views'});
    await button(novelNavigation,'Sources').click();await capture('light-novel-sources',books);
    await button(novelNavigation,'Find titles').click();await capture('light-novel-search',books);
    await button(rail(books),'Vault').click();
    const vault=area(page,'vault');await capture('vault',vault);
    const vaultKinds=vault.getByRole('group',{name:'Download type',exact:true});
    const add=vault.locator('[data-ui=kura-hero]').getByRole('button',{name:'Add links',exact:true});
    if(!baseline)assert.equal(await add.evaluate(b=>getComputedStyle(b).borderRadius),'11px','hero primary is Silk');
    if(await vaultKinds.count()) {await button(vaultKinds,'Music').click();assert.equal(await button(vaultKinds,'Music').getAttribute('aria-pressed'),'true');}
    await button(rail(vault),'Movies & TV').click();
    const watch=area(page,'direct-watch');
    await watch.locator('[data-ui=watch-profile-picker]').getByRole('button',{name:/^Default 1 addon/}).click();
    const hubs=watch.locator('[data-ui=watch-hub-picker]');await capture('watch-hubs',hubs);
    await hubs.locator('[data-watch-destination=standalone]').click();await button(hubs,'Continue').click();
    await capture('watch-home',watch);
    const nav=watch.getByRole('navigation',{name:'Watch navigation'});
    for(const label of ['Discover','Anime Hub','Asian Drama','AMVs','Your Taste','Release calendar','Continue watching','Favorites','Queue','Following','Watch history']) {
      const entry=button(nav,label);
      if(!await entry.count())continue;
      await entry.click();await capture('watch-'+label.toLowerCase().replaceAll(' ','-'),watch);
      if(label==='Anime Hub'&&!baseline){
        const anime=watch.getByRole('navigation',{name:'Anime Hub sections',exact:true});
        for(const [width,height] of [[2560,1440],[2048,1152],[390,850]]){
          await page.setViewportSize({width,height});
          await assertAnimeMoreMenu(anime);
          await anime.locator('[data-ui=anime-more]').click();
          const menu=page.locator('[data-ui=anime-more-menu]');
          await menu.waitFor();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-more-open-'+width+'.png'),animations:'disabled'});
          await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
        }
        await page.setViewportSize({width:2560,height:1440});
      }

    }
    await button(rail(watch),'Settings').click();await capture('watch-settings',watch);
    const watchSettings=watch.locator('[data-ui=watch-settings-navigation]');
    if(!baseline){
      const measure=await watchSettings.evaluate(nav=>{const parent=nav.closest('[data-watch-settings]'),header=parent.previousElementSibling,frame=parent.parentElement.getBoundingClientRect(),r=parent.getBoundingClientRect();return {left:r.left-frame.left,right:frame.right-r.right,header:header?.getBoundingClientRect().left,nav:nav.getBoundingClientRect().left};});
      assert.ok(Math.abs(measure.right-(measure.left-72))<70,'Watch settings-centered work column: '+JSON.stringify(measure));
      await page.setViewportSize({width:1024,height:850});
      const strip=watchSettings.locator('[data-ui=beui-navigation]');
      await strip.waitFor();
      const right=watchSettings.getByRole('button',{name:'Scroll tabs right'});
      await watchSettings.locator('button[aria-label="Scroll tabs right"]:enabled').waitFor();assert.equal(await right.isEnabled(),true);
      await right.click();
      const left=watchSettings.getByRole('button',{name:'Scroll tabs left'});
      await watchSettings.locator('button[aria-label="Scroll tabs left"]:enabled').waitFor();assert.equal(await left.isEnabled(),true);
      await strip.locator('[data-tabs-value=profile]').focus();
      await page.keyboard.press('Enter');
      await watch.locator('[data-ui=stremio-profile-management]').waitFor();
      assert.equal(await strip.locator('[data-tabs-value=profile]').getAttribute('aria-pressed'),'true');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'beui-watch-overflow-1024.png'),animations:'disabled'});
      await page.setViewportSize({width:390,height:850});
      const picker=watchSettings.getByRole('combobox',{name:'Settings section'});
      assert.equal(await picker.inputValue(),'profile');await picker.selectOption('addons');
      await watch.locator('[data-ui=watch-installed-addons]').waitFor();

    }

    const names=new Set(coverage.map(row=>row.name));
    assert.ok(names.size>=33,'all 33 previously verified real screen states remain covered');
    for (const name of names) assert.deepEqual(coverage.filter(row=>row.name===name).map(row=>row.width),annotatedWidths.has(name)?[2560,2048,390]:[2560,390],name+' checked at the required widths');
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
