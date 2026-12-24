import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
import { assertFlatHeroIcons as checkHeroGlyphs } from './flat-hero-icon-check.mjs';
import { assertNestedSelectionRail } from './nested-selection-rail-browser.mjs';
import { assertDropdownDesign } from './dropdown-design-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { choosePlayerSetting, playerChoiceValue } from './player-setting-choice-browser.mjs';

export async function verifyPlayerSettingsDrawer({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB' });
  page.setDefaultTimeout(13_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  let base = installDesktopFixture.toString()
    .replaceAll('Navigation fixture artist', 'Night Arcade').replaceAll('Navigation fixture album', 'After the Rain');
  const glassOnly=process.env.TSUGI_MUSIC_GLASS_ONLY==='1';
  if(glassOnly)base=base.replace("contents: [fixtureTrack, fixturePlaylist, ...(fullDiscoverCarousel",
    `contents: [fixtureTrack, {musicResponsiveListItemRenderer:{
      ...fixtureTrack.musicResponsiveListItemRenderer,
      playlistItemData:{videoId:'abcdefghijQ'},
      flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Dawn Switch'}]}}}],
      thumbnail:{musicThumbnailRenderer:{thumbnail:{thumbnails:[{url:'https://lh3.googleusercontent.com/tsugi-frost-dawn=w544-h544',width:544,height:544}]}}}
    }}, fixturePlaylist, ...(fullDiscoverCarousel`);

  try {
    await page.addInitScript({ content: `(${base})(false,'City Lights');localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));` });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'lh3.googleusercontent.com') {
        const image=await route.fetch({url:origin+(url.pathname.includes('tsugi-frost-dawn')?'/design/shared/hero-neon.webp':'/design/launch/music-resume.webp')});
        return route.fulfill({response:image,headers:{...image.headers(),'access-control-allow-origin':'*'}});
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const hero = music.getByRole('region', { name: 'Featured music', exact: true });
    const mini = music.getByRole('region', { name: 'Music player', exact: true });
    await hero.getByRole('button', { name: 'Play', exact: true }).click();
    await mini.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    const settingsControls=sheet=>sheet.locator('.tsugi-player-settings-controls');
    const checkFixedHeader=async(sheet,label)=>{
      const header=sheet.locator('.tsugi-player-settings-head');
      const before=await header.boundingBox();
      const controls=await settingsControls(sheet).count()?settingsControls(sheet):sheet;
      const bounds=await controls.boundingBox();
      assert.ok(before&&bounds&&bounds.y>=before.y+before.height-1,'controls have a clipped viewport below the header');
      await page.mouse.move(bounds.x+bounds.width/2,bounds.y+bounds.height/2);
      await page.mouse.wheel(0,502);
      await controls.evaluate(async el=>{
        const deadline=performance.now()+2000;
        while(el.scrollTop<24&&performance.now()<deadline)await new Promise(resolve=>requestAnimationFrame(resolve));
      });
      assert.ok(await controls.evaluate(el=>el.scrollTop>=24),'the wheel scrolls only the controls');
      assert.deepEqual(await header.boundingBox(),before,'title, search and close stay in place');
      const headerFit=await header.evaluate(el=>{
        const title=el.querySelector('h2').getBoundingClientRect();
        const search=el.querySelector('[data-tsugi-search]').getBoundingClientRect();
        const close=el.querySelector('button').getBoundingClientRect();
        return Math.abs(title.left-search.left)<=1&&search.top-title.bottom>=12&&close.left-title.right>=10;
      });
      assert.ok(headerFit,'header gutters, search spacing and Close clearance remain aligned');
      assert.ok(await header.evaluate(el=>{
        const style=getComputedStyle(el);
        return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backdropFilter==='none';
      }),'scrolling does not paint a second layer over the drawer');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,label+'-'+page.viewportSize().width+'.png')});
    };
    await music.getByRole('button',{name:'Radio & Sets',exact:true}).click();
    const openSettings=music.getByRole('button',{name:'Music settings',exact:true});
    const loadsBeforeSettings=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    for(const [width,height] of [[2560,1440],[2048,1124],[440,820],[390,850]]){
      await page.setViewportSize({width,height});
      const sheet=await openWorkspacePlayerSettings(music);
      assert.equal(await music.getByRole('dialog').count(),1,'one settings dialog, not a nested sheet');
      const measure=()=>sheet.evaluate(el=>{
        const rect=n=>n.getBoundingClientRect().toJSON();
        const tabs=el.querySelector('.tsugi-source-tabs');
        return {panel:rect(el),title:rect(el.querySelector('.tsugi-source-title')),
          close:rect(el.querySelector('.tsugi-source-title button')),tabs:rect(tabs),
          tabButtons:[...tabs.querySelectorAll(':scope>button')].map(rect),
          search:rect(el.querySelector('[data-tsugi-search]')),controls:rect(el.querySelector('.tsugi-player-settings-controls')),
          overflow:el.scrollWidth-el.clientWidth,controlsOverflow:el.querySelector('.tsugi-player-settings-controls').scrollWidth-el.querySelector('.tsugi-player-settings-controls').clientWidth};
      });
      const before=await measure();
      const visual=await sheet.evaluate(el=>{
        const state=group=>{
          const marker=group.querySelector('.tsugi-selection-glide'), active=group.querySelector('button[aria-pressed="true"]');
          const vals=node=>{const s=getComputedStyle(node);return {radius:s.borderRadius,bgColor:s.backgroundColor,bgImage:s.backgroundImage,
            ink:s.color,shadow:s.boxShadow,computedRadius:s.getPropertyValue('--tsugi-glide-radius'),border:s.borderWidth,padding:s.padding}};
          return {group:vals(group),marker:vals(marker),active:vals(active), labels:[...group.querySelectorAll(':scope>button')].map(button=>({text:button.textContent,overflow:button.scrollWidth-button.clientWidth}))};
        };
        return {source:state(el.querySelector('.tsugi-source-tabs')),layout:state(el.querySelector('.tsugi-player-layout-switcher'))};
      });
      console.log('MUSIC_SETTINGS_PAINT',width,JSON.stringify(visual));
      await assertNestedSelectionRail(sheet.locator('.tsugi-source-tabs'));
      await assertNestedSelectionRail(sheet.locator('.tsugi-player-layout-switcher'));
      assert.ok(visual.layout.labels.every(label=>label.overflow<=1),'all player layout labels fit');
      assert.ok(visual.layout.active.ink!==visual.layout.group.bgColor,'selected layout label remains readable');
      assert.equal(before.tabButtons.length,4,'installed sources, store, playback and Player settings are reachable');
      assert.ok(before.close.right<=before.panel.right-12&&before.overflow<=1&&before.controlsOverflow<=1&&before.controls.top>=before.search.bottom&&
        before.controls.bottom<=before.panel.bottom&&Math.abs(before.search.left-before.tabs.left)<=1&&
        before.tabButtons.every(btn=>btn.height>=42&&btn.left>=before.tabs.left&&btn.right<=before.tabs.right),
      'settings header, search and tabs fit '+JSON.stringify(before));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-settings-player-'+width+'.png')});
      const controls=settingsControls(sheet);
      await controls.evaluate(el=>{el.scrollTop=500;});
      assert.ok(await controls.evaluate(el=>el.scrollTop>=24),'the player section has one scrollable control viewport');
      assert.deepEqual(await measure(),before,'title, tabs, search and Close stay fixed while scrolling');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-settings-player-scrolled-'+width+'.png')});
      const search=sheet.getByRole('searchbox',{name:'Search settings',exact:true});
      await search.fill('visualizer');
      assert.equal(await controls.evaluate(el=>el.scrollTop),0,'search resets the controls, not the header');
      await search.press('Escape');
      assert.equal(await search.inputValue(),'','Escape clears search before dismissing the modal');
      const headerToggle=sheet.getByRole('checkbox',{name:'Show player header',exact:true});
      const wasChecked=await headerToggle.isChecked();
      await headerToggle.press('Space');
      await sheet.getByRole('button',{name:'Playback & desktop',exact:true}).click();
      await sheet.getByRole('button',{name:'Installed sources',exact:false}).click();
      const sources=music.getByRole('dialog',{name:'Music sources',exact:true});
      await sources.getByRole('heading',{name:'Connect a music source',exact:true}).waitFor();
      await sources.getByRole('button',{name:'Player settings',exact:true}).click();
      assert.notEqual(await headerToggle.isChecked(),wasChecked,'player setting survives switching tabs');
      await headerToggle.press('Space');
      await page.keyboard.press('Escape');
      await sheet.waitFor({state:'hidden'});
      assert.ok(await openSettings.evaluate(node=>node===document.activeElement),'Escape returns focus to the workspace opener');
    }
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),loadsBeforeSettings,'settings navigation does not reload the active audio');
    if(process.env.TSUGI_MUSIC_SETTINGS_WORKSPACE_ONLY==='1')return;
    await page.setViewportSize({width:2048,height:1124});
    await music.getByRole('button',{name:'Discover',exact:true}).click();
    assert.equal(await mini.getByRole('button',{name:'Pause',exact:true}).count(),1,'settings does not interrupt playback');
    if (glassOnly) {
      const frost=mini.locator('[data-ui="mini-frost-art"]');
      await frost.locator('img').evaluate(img=>img.decode());
      const noBackdrop=await page.addStyleTag({content:'.tsugi-oto .oto-mini-player[data-player-material="glass"]::before { backdrop-filter:none!important; }'});
      assert.equal(await frost.locator('img').evaluate(img=>getComputedStyle(img).filter),'blur(24px) saturate(1.5)');
      assert.equal(await frost.evaluate(node=>getComputedStyle(node).pointerEvents),'none');
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'mini-frost-without-backdrop-filter.png'),animations:'disabled'});
      await noBackdrop.evaluate(node=>node.remove());
    }
    if (glassOnly && screenshotDir) {
      await page.screenshot({path:join(screenshotDir,'floating-frost-reference.png'),animations:'disabled'});
    }
    await mini.getByRole('button', { name: 'Expand player', exact: true }).click();
    const expanded = music.getByRole('dialog', { name: 'Now playing', exact: true });
    // Expanded header is text only, not a glass pill. Verify both visible
    // states at the reported and compact widths, then restore the preference.
    const headerAutomix=expanded.locator('.tsugi-player-hud').getByRole('button',{name:'Automix',exact:true});
    await headerAutomix.waitFor();
    const beforeAutomix=await headerAutomix.getAttribute('aria-pressed');
    const beforeAudio=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    for(const [width,height] of [[2560,1440],[1207,787],[440,900]]){
      await page.setViewportSize({width,height});
      for(const enabled of [false,true]){
        if(await headerAutomix.getAttribute('aria-pressed')!==String(enabled))await headerAutomix.click();
        await headerAutomix.and(expanded.locator('[aria-pressed="'+enabled+'"]')).waitFor();
        await checkHeroGlyphs(headerAutomix,'Expanded Automix '+width+' '+(enabled?'on':'off'));
        await page.mouse.move(0,0);
        const measure=await headerAutomix.evaluate(node=>{
          const b=node.getBoundingClientRect(),s=getComputedStyle(node);
          return {width:b.width,height:b.height,color:s.color,right:b.right,left:b.left};
        });
        assert.ok(measure.height>=40&&measure.left>=0&&measure.right<=width,'flat Automix remains usable: '+JSON.stringify(measure));
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'expanded-automix-flat-'+width+'-'+(enabled?'on':'off')+'.png'),animations:'disabled'});
        console.log('AUTOMIX_FLAT '+width+' '+JSON.stringify({enabled,...measure}));
      }
    }
    if(await headerAutomix.getAttribute('aria-pressed')!==beforeAutomix)await headerAutomix.click();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),beforeAudio,'toggle styling does not change audio ownership');
    await page.setViewportSize({width:2048,height:1124});
    if (glassOnly) {
      const backdrop = expanded.locator('[data-ui="tsugi-album-backdrop"]');
      const cover = expanded.locator('[data-ui="gallery-current-sleeve"]');
      const checkCover = async () => {
        await backdrop.locator('img').evaluate(img=>img.decode());
        await cover.locator('img').evaluate(img=>img.decode());
      };
      for (const [width,height] of [[2048,1124],[440,820]]) {
        await page.setViewportSize({width,height});
        await checkCover();
        const material = await backdrop.evaluate(node=>{
          const art=node.querySelector('img');
          return {
            filter:getComputedStyle(art).filter,
            backdropFilter:getComputedStyle(node).backdropFilter,
            pointerEvents:getComputedStyle(node).pointerEvents,
            reflection:getComputedStyle(node,'::before').backgroundImage,
          };
        });
        assert.match(material.filter,/blur\(56px\) saturate\(1.5\)/);
        assert.equal(material.backdropFilter,'none','blur album art only; do not sample other panels');
        assert.equal(material.pointerEvents,'none');
        assert.match(material.reflection,/linear-gradient/);
        assert.equal(await backdrop.locator('canvas:not([hidden])').count(),0,'no continuously visible rendering canvas');
        assert.equal(await cover.locator('img').evaluate(img=>getComputedStyle(img).filter),'none');
        const hud=expanded.getByRole('button',{name:'Player settings',exact:true});
        await hud.focus();
        assert.equal(await hud.evaluate(node=>node===document.activeElement),true);
        const box=await hud.boundingBox();
        assert.ok(box && box.x>=0 && width-box.x-box.width>=8 && box.y>=0);
        await page.evaluate(()=>document.activeElement?.blur());
        if (screenshotDir) await page.screenshot({path:join(screenshotDir,'expanded-soft-frost-'+width+'.png'),animations:'disabled'});
      }
      await page.setViewportSize({width:2048,height:1124});
      const retained = backdrop.locator('canvas[data-ui="music-artwork-retained"]');
      await expanded.locator('.oto-gallery-neighbor[data-offset="1"][title="Dawn Switch"]').click();
      await expanded.getByRole('heading',{name:'Dawn Switch',exact:true}).waitFor();
      await backdrop.locator('img[src*="tsugi-frost-dawn"]').waitFor();
      await checkCover();
      await retained.waitFor({state:'hidden'});
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'expanded-soft-frost-dawn.png'),animations:'disabled'});
      await page.emulateMedia({reducedMotion:'reduce'});
      await expanded.locator('.oto-gallery-neighbor[data-offset="-1"][title="City Lights"]').click();
      await expanded.getByRole('heading',{name:'City Lights',exact:true}).waitFor();
      assert.equal(await retained.isVisible(),false,'reduced motion skips the outgoing cover');
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
      assert.equal(await backdrop.evaluate(node=>getComputedStyle(node,'::before').display),'none');
      assert.equal(await backdrop.locator('img').isVisible(),true,'opaque artwork wash is not glass and remains visible');
      await expanded.getByRole('button',{name:'Minimise player',exact:true}).click();
      await mini.waitFor();
      const reducedBar = mini.locator('[data-ui="mini-frost-art"]');
      await reducedBar.locator('img').evaluate(img=>img.decode());
      assert.equal(await mini.evaluate(node=>getComputedStyle(node,'::before').backdropFilter),'none');
      assert.equal(await reducedBar.locator('img').evaluate(img=>getComputedStyle(img).opacity),'0.26');
      for (const [width,height] of [[2048,1124],[440,820]]) {
        await page.setViewportSize({width,height});
        const geometry=await mini.evaluate(node=>{
          const bar=node.getBoundingClientRect();
          const art=node.querySelector('[data-ui="mini-frost-art"]');
          const inner=art.getBoundingClientRect();
          const grid=node.querySelector('.tsugi-mini-player-grid');
          return {
            gutters:[bar.left,inner.left-bar.left,bar.right-inner.right,inner.top-bar.top,bar.bottom-inner.bottom],
            artZ:Number(getComputedStyle(art).zIndex),
            controlZ:Number(getComputedStyle(grid).zIndex),
          };
        });
        assert.ok(geometry.gutters[0]>=6 && geometry.gutters.slice(1).every(gutter=>Math.abs(gutter-1)<.25));
        assert.ok(geometry.artZ>=0 && geometry.controlZ>geometry.artZ,'frost is painted above the base and below the controls');
        const withFrost=await mini.screenshot({animations:'disabled'});
        const flatStyle=await page.addStyleTag({content:'.tsugi-oto .oto-mini-frost-art { visibility:hidden!important; }'});
        const flat=await mini.screenshot({animations:'disabled'});
        await flatStyle.evaluate(node=>node.remove());
        const delta=await page.evaluate(async images=>{
          const sample=async base64=>{
            const img=new Image();
            img.src='data:image/png;base64,'+base64;
            await img.decode();
            const canvas=document.createElement('canvas');
            const w=canvas.width=48, h=canvas.height=12;
            const ctx=canvas.getContext('2d');
            ctx.drawImage(img,img.width*.18,img.height*.19,img.width*.66,img.height*.62,0,0,w,h);
            return ctx.getImageData(0,0,w,h).data;
          };
          const [a,b]=await Promise.all(images.map(sample));
          let total=0;
          for(let i=0;i<a.length;i+=4) total+=Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
          return total/(a.length/4*3);
        },[withFrost.toString('base64'),flat.toString('base64')]);
        assert.ok(delta>=4,'art must change the painted pixels versus a flat bar at '+width+'px; got '+delta);
        console.log('Mini-player opaque frost pixel delta',width,delta.toFixed(2));
        if(screenshotDir) await page.screenshot({path:join(screenshotDir,'mini-opaque-frost-'+width+'.png'),animations:'disabled'});
      }
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'forced-colors',value:'active'}]});
      await reducedBar.waitFor({state:'hidden'});
      await mini.getByRole('button',{name:'Pause',exact:true}).click();
      await mini.getByRole('button',{name:'Play',exact:true}).waitFor();
      await mini.getByRole('button',{name:'Play',exact:true}).click();
      await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
      console.log('PASS: expanded frost, track changes, reduced motion/transparency and playback at desktop and compact widths.');
      return;
    }
    const opener = expanded.getByRole('button', { name: 'Player settings', exact: true });
    await opener.click();
    const settings = expanded.getByRole('dialog', { name: 'Player settings', exact: true });
    const find = settings.getByRole('searchbox', { name: 'Search settings' });
    const layout = settings.getByRole('group', { name: 'Player layout', exact: true });
    const transport = settings.getByRole('combobox', { name: 'Transport theme', exact: true });
    const nativeRequests = () => page.evaluate(() => window.__readerFixture.nativeMessages.filter(msg => msg.type === 'music-audio-load').length);
    const originalRequests = await nativeRequests();
    const shot = async (name, animations = 'disabled') => {
      if (!screenshotDir) return;
      await page.evaluate(() => document.fonts.ready);
      await page.screenshot({ path: join(screenshotDir, name + '.png'), animations });
    };
    const assertDefaults = async () => {
      await assertNestedSelectionRail(layout);
      assert.equal(await layout.getByRole('button',{name:'Gallery',exact:true}).getAttribute('aria-pressed'),'true');
      assert.equal(await settings.getByRole('checkbox',{name:'Show player header',exact:true}).isChecked(),true);
      for (const [label,value] of [
        ['Transport theme','inkline'],['Seek bar theme','kinetic-soundwave'],['Pixel matrix','ribbon'],
        ['Visualizer colors','artwork'],['Listening mascot','off'],
      ]) assert.equal(await playerChoiceValue(settings.getByRole('combobox',{name:label,exact:true})),value,label);
      assert.equal(await settings.getByRole('checkbox',{name:'Reactive seek bar',exact:true}).isChecked(),true);
      assert.equal(await settings.getByText('Uses the theme color',{exact:true}).count(),1);
      assert.equal(await settings.getByRole('button',{name:'Reset to theme',exact:true}).count(),0);
      assert.equal(await expanded.locator('[data-ui="listening-mascot"]').count(),0);
      assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-art-visual-palette-v1')),null,'do not write a preference just by showing its default');
    };
    await assertDefaults();
    await shot('TSUGI Player defaults - desktop');
    await page.setViewportSize({width:440,height:820});
    await assertDefaults();
    await shot('TSUGI Player defaults - compact');
    await settings.getByRole('combobox',{name:'Listening mascot',exact:true}).scrollIntoViewIfNeeded();
    await shot('TSUGI Player defaults - compact lower');
    await settingsControls(settings).evaluate(node=>{node.scrollTop=0;});
    await page.setViewportSize({width:2048,height:1124});
    await choosePlayerSetting(layout, 'nocturne');
    const previewTrace=settings.locator('[data-transport-preview][data-transport-theme="trace"] [data-transport-action="toggle"]');
    const liveTrace=music.locator('[data-ui="tsugi-junction"] [data-transport-theme="trace"] button[data-transport-action="toggle"]');
    const paint=node=>[getComputedStyle(node).backgroundColor,getComputedStyle(node).color];
    const expectedPaint=locator=>locator.evaluate(node=>{
      const bank=node.closest('[data-transport-theme]');
      return ['--transport-theme-accent','--transport-theme-on-accent'].map(prop=>{
        const values=bank.style.getPropertyValue(prop).trim().slice(1).match(/../g).map(value=>Number.parseInt(value,16));
        return 'rgb('+values.join(', ')+')';
      });
    });
    const assertSwatch = async (control, screenshot) => {
      await control.scrollIntoViewIfNeeded();
      const options = {animations:'disabled',scale:'css',...(screenshotDir && screenshot ? {path:join(screenshotDir,screenshot+'.png')} : {})};
      const hex = await control.inputValue();
      const png = await control.screenshot(options);
      const measured = await page.evaluate(async ({base64,hex}) => {
        const image = new Image();
        image.src = 'data:image/png;base64,'+base64;
        await image.decode();
        const canvas = document.createElement('canvas');
        const w=canvas.width=image.naturalWidth,h=canvas.height=image.naturalHeight;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});
        ctx.drawImage(image,0,0);
        const rgb=hex.slice(1).match(/../g).map(value=>parseInt(value,16));
        const ink=(x,y)=>ctx.getImageData(x,y,1,1).data.slice(0,3).every((v,i)=>Math.abs(v-rgb[i])<=3);
        const horizontal=Array.from({length:w},(_,x)=>x).filter(x=>ink(x,Math.floor(h/2)));
        const vertical=Array.from({length:h},(_,y)=>y).filter(y=>ink(Math.floor(w/2),y));
        const insets=[horizontal[0],w-1-horizontal.at(-1),vertical[0],h-1-vertical.at(-1)];
        const corners=[[4,4],[w-5,4],[4,h-5],[w-5,h-5]].map(([x,y])=>ink(x,y));
        return {w,h,insets,corners};
      },{base64:png.toString('base64'),hex});
      assert.ok(measured.w>=44 && measured.h>=44 && measured.insets.every(n=>Number.isFinite(n) && Math.abs(n-4)<=1) &&
        measured.corners.every(corner=>!corner),
        'painted color has a continuous 4px inset and rounded corners: '+JSON.stringify(measured));
    };
    const checkTrace=async(locator)=>{
      await locator.evaluate(async node=>{
        void getComputedStyle(node).backgroundColor;
        await Promise.allSettled(node.getAnimations().map(anim=>anim.finished));
      });
      assert.deepEqual(await locator.evaluate(paint),await expectedPaint(locator),'Trace paints the current app accent and its contrasting glyph');
    };
    const previousAccent=await settings.locator('.tsugi-accent-options button[aria-pressed="true"] > span').innerText();
    await choosePlayerSetting(transport,'trace');
    for(const [color,width,height] of [['Coral',480,820],['Mint',2048,1124]]){
      await page.setViewportSize({width,height});
      await settings.getByRole('button',{name:color,exact:true}).click();
      await checkTrace(previewTrace);
      await checkTrace(liveTrace);
      assert.deepEqual(await liveTrace.evaluate(paint),await previewTrace.evaluate(paint),'preview and player keep the same Trace color');
      if(screenshotDir) {
        await previewTrace.scrollIntoViewIfNeeded();
        await shot('trace-accent-'+color.toLowerCase()+'-'+width);
      }
      const seekSwatch=settings.getByLabel('Seek bar color',{exact:true});
      await assertSwatch(seekSwatch,'seek-color-corners-'+width);
      if (screenshotDir) {
        await settings.getByRole('region',{name:'Seek bar',exact:true})
          .screenshot({path:join(screenshotDir,'seek-color-context-'+width+'.png'),animations:'disabled'});
        if (width===2048) await settings.getByRole('region',{name:'Transport controls',exact:true})
          .screenshot({path:join(screenshotDir,'trace-mint-settings-detail.png'),animations:'disabled'});
      }
      if (width===2048) {
        const originalColor=await seekSwatch.inputValue();
        await seekSwatch.fill('#147bd1');
        assert.equal(await seekSwatch.inputValue(),'#147bd1');
        await settings.getByRole('button',{name:'Reset to theme',exact:true}).click();
        assert.equal(await seekSwatch.inputValue(),originalColor,'the custom color resets to the current theme');
        assert.ok(await seekSwatch.evaluate(el=>el===document.activeElement),'Reset restores focus to the actual color control');
      }
    }
    await page.setViewportSize({width:2048,height:1124});
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await settings.waitFor({state:'hidden'});
    await liveTrace.hover();
    await checkTrace(liveTrace);
    await shot('trace-live-mint');
    await liveTrace.click();
    await liveTrace.locator('svg[data-prototype-glyph="play"]').waitFor();
    await checkTrace(liveTrace);
    await liveTrace.click();
    await liveTrace.locator('svg[data-prototype-glyph="pause"]').waitFor();
    assert.equal(await nativeRequests(),originalRequests,'Trace play/pause does not reload the track');
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
    assert.deepEqual(await liveTrace.evaluate(paint),await liveTrace.evaluate(node=>{
      const probe=document.createElement('span');
      probe.style.cssText='background-color:Highlight;color:HighlightText;forced-color-adjust:none';
      node.append(probe);
      const result=[getComputedStyle(probe).backgroundColor,getComputedStyle(probe).color];
      probe.remove();
      return result;
    }),'Trace respects the OS highlight on pointer hover');
    await page.emulateMedia({forcedColors:'none',reducedMotion:'no-preference'});
    await opener.click();
    await settings.waitFor();
    await settings.getByRole('button',{name:previousAccent.trim(),exact:true}).click();
    const finish = await settings.evaluate(el => {
      const css = getComputedStyle(el), group = getComputedStyle(el.querySelector('.tsugi-player-setting-group'));
      return { radius:parseFloat(css.borderRadius), glass:css.backdropFilter, groupRadius:parseFloat(group.borderRadius) };
    });
    assert.ok(finish.radius>=20 && finish.groupRadius>=14 && finish.glass.includes('blur'), JSON.stringify(finish));
    assert.equal(await page.locator('[data-ui="music-cover-flight"]').count(),0,'layout changes cannot paint cover flight over the modal drawer');
    const selected = layout.getByRole('button', { name:'Nocturne', exact:true });
    await selected.press('ArrowRight');
    assert.equal(await playerChoiceValue(layout),'offcut','keyboard selection moves the same four-way control');
    await layout.getByRole('button',{name:'Offcut',exact:true}).press('ArrowLeft');
    assert.equal(await playerChoiceValue(layout),'nocturne');
    const selectedPill=layout.locator('.tsugi-selection-glide');
    await selectedPill.waitFor({state:'visible'});
    assert.match(await selectedPill.evaluate(el=>getComputedStyle(el).backgroundImage),/^linear-gradient\(/, 'the travelling layout selection uses Silk Segment');

    await settingsControls(settings).evaluate(node => { node.scrollTop = 0; });
    await page.mouse.move(110, 150);
    await layout.getByRole('button',{name:'Nocturne',exact:true}).blur();
    const neutral = await settings.evaluate(el => {
      const header = getComputedStyle(el.querySelector('.tsugi-player-settings-head'));
      const input = el.querySelector('input[type="search"]'), search = getComputedStyle(input);
      const shell=getComputedStyle(input.closest('[data-tsugi-search]'));
      return [header.backgroundColor, search.backgroundColor, search.backgroundImage, shell.backgroundImage, shell.borderRadius];
    });
    assert.ok(neutral[0] === 'rgba(0, 0, 0, 0)' && neutral[1] === 'rgba(0, 0, 0, 0)' && neutral[2]==='none' &&
      neutral[3].startsWith('linear-gradient(168deg,') && parseFloat(neutral[4])>=100,
      'the translucent pill, not the input or header, supplies the search material: ' + JSON.stringify(neutral));
    const assertTitleSpacing=async()=>{
      const titleMetrics=await settings.evaluate(node=>{
        const title=node.querySelector('.tsugi-player-settings-head h2');
        const search=node.querySelector('.tsugi-player-settings-search [data-tsugi-search]');
        const card=node.querySelector('.tsugi-player-setting-group:not([hidden])');
        const close=node.querySelector('.tsugi-player-settings-head > button');
        const a=title.getBoundingClientRect(),b=search.getBoundingClientRect(),frame=node.getBoundingClientRect();
        const c=card.getBoundingClientRect(),d=close.getBoundingClientRect();
        return {
          pixels:parseFloat(getComputedStyle(title).fontSize),
          left:a.left-frame.left,top:a.top-frame.top,
          searchEdge:Math.abs(a.left-b.left),cardEdge:Math.abs(a.left-c.left),
          gap:b.top-a.bottom,closeGap:d.left-a.right,
        };
      });
      assert.ok(titleMetrics.pixels<=22 && titleMetrics.left>=20 && titleMetrics.top>=19 &&
        titleMetrics.searchEdge<=1 && titleMetrics.cardEdge<=1 && titleMetrics.gap>=12 && titleMetrics.closeGap>=10,
        'drawer title has room from the rim, matches the content gutter, and clears both controls: '+JSON.stringify(titleMetrics));
      console.log('Player Settings header at '+page.viewportSize().width+'px:',titleMetrics);
    };
    await assertTitleSpacing();
    await shot('TSUGI Player settings - desktop');
    const visuals = settings.getByRole('combobox', { name: 'Pixel matrix', exact: true });
    const checkWheel = async () => {
      await visuals.click();
      const visualMenu = page.getByRole('listbox');
      const viewport = visualMenu.locator('.UI-Select__viewport');
      assert.ok(await visualMenu.evaluate(node=>{
        const css=getComputedStyle(node);
        return node.hasAttribute('data-side') && !!css.getPropertyValue('--radix-select-content-transform-origin').trim() &&
          (matchMedia('(prefers-reduced-motion: reduce)').matches || css.animationName==='tsugi-picker-open');
      }), 'the select uses the actual anchor origin, not viewport center');
      await viewport.waitFor();
      await visualMenu.evaluate(async node=>{
        await Promise.allSettled(node.getAnimations().map(animation=>animation.finished));
      });
      const topBox=await viewport.boundingBox();
      await page.mouse.move(topBox.x+topBox.width/2,topBox.y+topBox.height/2);
      await page.mouse.wheel(0,-100000);
      await page.waitForFunction(()=>document.querySelector('[data-radix-select-viewport]').scrollTop===0);
      const reduced=await page.evaluate(()=>matchMedia('(prefers-reduced-motion: reduce)').matches);
      const fade=async ()=>{
        await viewport.evaluate(el=>new Promise((resolve,reject)=>{
          const deadline=performance.now()+2000;
          function read(){
            const css=getComputedStyle(el);
            const edges=['start','end'].map(edge=>parseFloat(css.getPropertyValue('--tsugi-fade-'+edge)));
            const expected=[Math.min(76,el.scrollTop),Math.min(76,Math.max(0,el.scrollHeight-el.clientHeight-el.scrollTop))];
            if(edges.every((edge,i)=>Math.abs(edge-expected[i])<2)&&css.maskImage!=='none') return resolve();
            if(performance.now()>deadline) return reject(new Error('Scroll fade expected '+expected+'; painted '+edges+' / '+css.maskImage+' at '+el.scrollTop+'; '+css.animationRange));
            requestAnimationFrame(read);
          }
          read();
        }));
      };
      await fade();
      const before = await viewport.evaluate(el => ({
        height:el.clientHeight, max:el.scrollHeight-el.clientHeight, scroll:el.scrollTop,
        contained:getComputedStyle(el).overscrollBehaviorY, scrollbar:getComputedStyle(el).scrollbarWidth,
      }));
      assert.ok(before.max>120 && before.scroll===0,'long visualizer list really overflows');
      assert.equal(await visualMenu.locator('.UI-Select__scrollButton').count(),0,'no moving hover-scroll rows');
      assert.equal(before.contained,'contain','wheel stays inside the popup');
      assert.notEqual(before.scrollbar,'none','native draggable scrollbar remains available');
      // Radix hides its surroundings from assistive technology while the
      // listbox is open, but the same drawer must not scroll underneath it.
      const drawer=page.locator('.tsugi-player-settings-controls');
      const drawerScroll=await drawer.evaluate(el=>el.scrollTop);
      const box = await viewport.boundingBox();
      await page.mouse.move(box.x+box.width/2, box.y+box.height/2);
      await page.mouse.wheel(0,120);
      await page.waitForFunction(()=>document.querySelector('[data-radix-select-viewport]').scrollTop>=100);
      assert.equal(await viewport.evaluate(el=>el.clientHeight),before.height,'wheel cannot resize the scroll viewport');
      await fade();
      await page.mouse.wheel(0,before.max*2);
      await page.waitForFunction(()=>{
        const el=document.querySelector('[data-radix-select-viewport]');
        return el.scrollTop+el.clientHeight>=el.scrollHeight-1;
      });
      await fade();
      assert.equal(await drawer.evaluate(el=>el.scrollTop),drawerScroll,'wheel cannot move the drawer below the popup');
      await page.mouse.wheel(0,-120);
      await page.waitForFunction(()=>{
        const el=document.querySelector('[data-radix-select-viewport]');
        return el.scrollTop+el.clientHeight<el.scrollHeight-80;
      });
      assert.equal(await viewport.evaluate(el=>el.clientHeight),before.height,'wheel in either direction keeps the viewport steady');
      await shot('TSUGI Player settings - visualizer scroll '+page.viewportSize().width+(reduced?' reduced':''),'allow');
      await page.keyboard.press('End');
      const last = await visualMenu.getByRole('option',{name:'Off',exact:true}).elementHandle();
      await page.waitForFunction(el=>el===document.activeElement,last);
      assert.equal(await viewport.evaluate(el=>getComputedStyle(el).maskImage),'none','keyboard focus stays fully legible at the scroll edge');
      await page.keyboard.press('Escape');
      await visualMenu.waitFor({state:'hidden'});
      assert.ok(await visuals.evaluate(el=>el===document.activeElement),'keyboard leaves the trigger focused');
    };
    const checkSwitch = async (label) => {
      const field = settings.getByRole('checkbox', { name: label, exact: true });
      const sample = async () => field.evaluate(el=>{
        const track=getComputedStyle(el), knob=getComputedStyle(el,'::before');
        const size=el.getBoundingClientRect();
        return {
          checked:el.checked, width:size.width, height:size.height, knobWidth:parseFloat(knob.width), knobHeight:parseFloat(knob.height),
          top:parseFloat(track.borderTopWidth)+parseFloat(knob.top)+parseFloat(knob.marginTop),
          start:parseFloat(track.borderLeftWidth)+parseFloat(knob.left),
          end:parseFloat(track.borderRightWidth)+parseFloat(knob.right),
          border:parseFloat(knob.borderRightWidth)+parseFloat(knob.borderBottomWidth),
          transform:knob.transform, material:track.backgroundImage,
        };
      });
      await field.scrollIntoViewIfNeeded();
      await field.focus();
      for (let i=0;i<2;i++) {
        const mark=await sample();
        assert.match(mark.material,/^linear-gradient\(168deg,/, 'Music player uses the common pill finish');
        assert.equal(mark.transform,'none','switch dot must not inherit the checkmark rotation and offset');
        assert.equal(mark.border,0,'switch dot must not inherit the checkmark border');
        assert.ok(Math.abs((mark.top+mark.knobHeight/2)-mark.height/2)<.1,
          JSON.stringify({label,mark}));
        assert.ok(Math.abs((mark.checked?mark.end:mark.start)-3)<.1,
          'equal inset at the selected end: '+JSON.stringify({label,mark}));
        await field.press('Space');
        assert.equal(await field.isChecked(),!mark.checked,'keyboard toggles the switch');
      }
    };
    const checkDrawerSwitches = async () => {
      await checkSwitch('Show player header');
      await find.fill('seek bar');
      const seek = settings.getByRole('combobox',{name:'Seek bar theme',exact:true});
      const oldSeek=await playerChoiceValue(seek);
      await choosePlayerSetting(seek,'wave');
      await checkSwitch('Reactive seek bar');
      await choosePlayerSetting(seek,oldSeek);
      await find.fill('visualizer');
      const colors=settings.getByRole('combobox',{name:'Visualizer colors',exact:true});
      const oldColors=await playerChoiceValue(colors);
      await choosePlayerSetting(colors,'custom');
      await assertSwatch(settings.getByLabel('Primary visualizer color',{exact:true}));
      await checkSwitch('Two-color gradient');
      await shot('TSUGI Player settings - gradient switch '+page.viewportSize().width);
      await choosePlayerSetting(colors,oldColors);
      await find.fill('badge pack');
      const badge= settings.getByRole('combobox',{name:'Audio badge pack',exact:true});
      const upload=settings.getByLabel('Import audio badge JSON',{exact:true});
      assert.deepEqual(await upload.evaluate(node=>{const style=getComputedStyle(node,'::file-selector-button');return [style.backgroundColor,style.borderRadius];}),['rgb(245, 245, 245)','999px']);
      const oldBadge=await playerChoiceValue(badge);
      await choosePlayerSetting(badge,'capsule');
      const preview=settings.locator('[data-ui="audio-badge-preview"][data-audio-pack-style="capsule"]');
      const badgePaint=await preview.locator('[data-kind="detail"]').first().evaluate(el=>getComputedStyle(el).backgroundImage);
      assert.match(badgePaint,/^linear-gradient\(168deg,.*linear-gradient\(110deg,/, 'capsule badges keep their colored technical readouts under the common finish');
      await shot('TSUGI Player settings - pill badge preview '+page.viewportSize().width);
      await choosePlayerSetting(badge,oldBadge);
      await find.fill('');
    };
    await page.setViewportSize({width:2560,height:1440});
    await checkWheel();
    await checkDrawerSwitches();
    await settingsControls(settings).evaluate(node=>{node.scrollTop=0;});
    await shot('TSUGI Player settings - centered switches');
    await checkFixedHeader(settings,'expanded-player-settings-scrolled');

    assert.ok(await transport.evaluate(node => {
      const indicator = node.querySelector('[data-ui-dropdown-indicator]');
      return node.tagName === 'BUTTON' && indicator &&
        (getComputedStyle(indicator).backgroundImage.match(/radial-gradient/g) ?? []).length === 3 &&
        getComputedStyle(indicator.querySelector('path')).display === 'none';
    }), 'uses the approved three dots, not a Linux/Windows select or a chevron');

    await find.fill('mércury');
    await transport.waitFor();
    assert.equal(await layout.isVisible(), false, 'search filters other sections and finds translated option text');
    assert.match(await transport.evaluate(el=>getComputedStyle(el).backgroundImage),/^linear-gradient\(168deg,/, 'the choice pill uses the same finish');
    const triggerElement = await transport.elementHandle();
    await transport.press('Space');
    const menuId = await triggerElement.getAttribute('aria-controls');
    const menu = page.locator('[id=' + JSON.stringify(menuId) + ']');
    const mercury = menu.getByRole('option', { name: 'Mercury', exact: true });
    await mercury.waitFor();
    // Frosted Glass adds another legitimate option. The menu may now
    // overflow slightly, so assert the actual scroll distance, not old item count.
    const transportViewport=menu.locator('.UI-Select__viewport');
    const transportScroll=await transportViewport.evaluate(el=>({top:el.scrollTop,max:el.scrollHeight-el.clientHeight,options:el.querySelectorAll('[role=option]').length}));
    assert.equal(transportScroll.options,12,'all approved transport themes remain available');
    await page.waitForFunction(()=>{
      const el=document.querySelector('[role=listbox] .UI-Select__viewport');
      if(!el)return false;
      const style=getComputedStyle(el),fadeTop=parseFloat(style.getPropertyValue('--tsugi-fade-start')),fadeBottom=parseFloat(style.getPropertyValue('--tsugi-fade-end'));
      return Math.abs(fadeTop-Math.min(76,el.scrollTop))<2&&Math.abs(fadeBottom-Math.min(76,el.scrollHeight-el.clientHeight-el.scrollTop))<2;
    });
    console.log('Transport scroll fade matches the remaining distance',JSON.stringify(transportScroll));
    await assertDropdownDesign(menu,'.UI-Select__item');
    await menu.evaluate(async node=>{
      void getComputedStyle(node).animationName;
      await Promise.allSettled(node.getAnimations().map(animation=>animation.finished));
    });
    const bounds = await menu.boundingBox(), trigger = await triggerElement.boundingBox();
    assert.ok(Math.abs(bounds.width - trigger.width) <= 2 && bounds.y >= 8 && bounds.y + bounds.height <= page.viewportSize().height - 7,
      'settled popup anchors to the trigger and stays on screen: '+JSON.stringify({bounds,trigger}));
    await shot('TSUGI Player settings - dropdown');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    assert.ok(await transport.evaluate(button => button === document.activeElement), 'the popup closes without closing the drawer');
    await choosePlayerSetting(transport, 'mercury');
    // Keep an independent no-overflow assertion on a genuinely short picker.
    await find.fill('listening mascot');
    const mascot=settings.getByRole('combobox',{name:'Listening mascot',exact:true});
    await mascot.waitFor();
    await mascot.press('Space');
    const shortMenu=page.getByRole('listbox');
    await shortMenu.getByRole('option',{name:'Off',exact:true}).waitFor();
    const shortViewport=shortMenu.locator('.UI-Select__viewport');
    assert.ok(await shortViewport.evaluate(el=>el.scrollHeight-el.clientHeight<=1),'the short mascot picker fits without scrolling');
    await page.waitForFunction(()=>{
      const el=document.querySelector('[role=listbox] .UI-Select__viewport');
      if(!el)return false;
      const style=getComputedStyle(el);
      return style.getPropertyValue('--tsugi-fade-start').trim()==='0px'&&style.getPropertyValue('--tsugi-fade-end').trim()==='0px';
    });
    await assertDropdownDesign(shortMenu,'.UI-Select__item');
    await shot('TSUGI Player settings - genuinely short dropdown');
    await page.keyboard.press('Escape');
    await shortMenu.waitFor({state:'hidden'});
    await find.fill('does not exist 902');
    await settings.getByText('No setting matches.', { exact: true }).waitFor();
    await find.press('Escape');
    assert.equal(await find.inputValue(), '');
    await layout.waitFor();
    assert.equal(await playerChoiceValue(transport), 'mercury');
    assert.equal(await nativeRequests(), originalRequests, 'theme and search changes do not reload audio');

    await page.setViewportSize({ width: 440, height: 820 });
    await checkWheel();
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await checkWheel();
    await checkDrawerSwitches();
    await find.fill('transport');
    await transport.waitFor();
    await assertTitleSpacing();
    await shot('TSUGI Player settings - compact');
    await transport.press('Space');
    await menu.waitFor();
    const compact = await menu.boundingBox();
    assert.ok(compact.x >= 0 && compact.x + compact.width <= 481 && compact.y >= 0 && compact.y + compact.height <= 821, 'the menu fits a compact drawer');
    assert.equal(await menu.evaluate(node => getComputedStyle(node).animationName), 'none');
    await page.keyboard.press('Escape');
    await menu.waitFor({ state: 'hidden' });
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Emulation.setEmulatedMedia',{features:[
      {name:'prefers-reduced-transparency',value:'reduce'},
      {name:'prefers-reduced-motion',value:'reduce'},
    ]});
    assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency: reduce)').matches));
    await transport.press('Space');
    await menu.waitFor();
    assert.equal(await menu.evaluate(node=>getComputedStyle(node).backdropFilter),'none','reduced transparency removes menu frost');
    await page.keyboard.press('Escape');
    await menu.waitFor({state:'hidden'});
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    await settings.waitFor({ state: 'hidden' });
    assert.ok(await opener.evaluate(button => button === document.activeElement), 'drawer restores its real opener');
    assert.equal(await nativeRequests(), originalRequests);
  } catch (error) {
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'player-settings-failure.png') }).catch(() => {});
    throw error;
  } finally { await page.close(); }
}
