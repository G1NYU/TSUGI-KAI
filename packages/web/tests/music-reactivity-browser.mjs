import { choosePlayerSetting, playerChoiceValue } from './player-setting-choice-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

function tone() {
  const rate=8000, frames=rate*90, wav=Buffer.alloc(44+frames*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
  wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);
  wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*2,40);
  for(let i=0;i<frames;i++)wav.writeInt16LE(Math.round(11000*Math.sin(2*Math.PI*220*i/rate)),44+i*2);
  return wav;
}
function fixture() {
  if (window.top!==window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));
  localStorage.setItem('tsugi-matrix-mode-v1',JSON.stringify('off'));
  // Leave the theme unset to exercise the shipped default independently of the reference.
  // Init scripts also run on reload; never overwrite the custom mascot just saved.
  if (localStorage.getItem('tsugi-player-visuals-v1') === null)
    localStorage.setItem('tsugi-player-visuals-v1',JSON.stringify({seekMotion:true,mascot:'off'}));
  const host=window.aiostreamsApp, listeners=new Set(), subscribe=host.subscribe.bind(host);
  host.subscribe=listener=>{
    listeners.add(listener);
    const remove=subscribe(listener);
    return ()=>{listeners.delete(listener);remove();};
  };
  window.__motionFixture={meter(level,request=window.__readerFixture.nativeRequest){
    for(const listener of listeners)listener({type:'music-audio-meter',request,level});
  }};
}
const gif=Buffer.from('R0lGODlhDAAMAIEAAHZcqAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAADAAMAAAIFgABCBxIsKDBgwgTKlzIsKHDhxARBgQAIfkEAQoAAQAsAAAAAAwADACBeMa8AAAAAAAAAAAACBYAAQgcSLCgwYMIEypcyLChw4cQEQYEADs=','base64');
export async function verifyMusicReactivityBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'no-preference'});
  page.setDefaultTimeout(20_000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+fixture.toString()+')();'});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const mini=music.getByRole('region',{name:'Music player',exact:true});
    const expanded=music.getByRole('dialog',{name:'Now playing',exact:true});
    const state=async(locator,expected)=>page.waitForFunction(({selector,expected})=>document.querySelector(selector)?.dataset.audioMotion===expected,{selector:locator,expected});
    const energy=selector=>page.evaluate(s=>Number(document.querySelector(s)?.style.getPropertyValue('--tsugi-audio-energy')),selector);
    const openSettings=async()=>{await expanded.getByRole('button',{name:'Player settings',exact:true}).click();return expanded.getByRole('dialog',{name:'Player settings',exact:true});};
    const closeSettings=async settings=>settings.getByRole('button',{name:'Close',exact:true}).click();
    const art=expanded.locator('[data-ui="listening-mascot"] img');

    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true}).click();
    await music.getByRole('navigation',{name:'Music collection'}).getByRole('button',{name:/Local music/}).click();
    await music.getByRole('heading',{name:'Add your music',exact:true}).waitFor();
    assert.equal(await music.getByRole('combobox',{name:'Sort tracks',exact:true}).count(),0,'no inert sort in an empty local library');
    assert.equal(await music.getByRole('textbox',{name:'Find tracks',exact:true}).count(),0,'no inert search in an empty local library');
    await music.locator('input[aria-label="Open local audio"]').setInputFiles({name:'Reactivity fixture.wav',mimeType:'audio/wav',buffer:tone()});
    await music.locator('.tsugi-library-detail-head').getByText('1 track',{exact:true}).waitFor();
    assert.ok(await music.getByRole('combobox',{name:'Sort tracks',exact:true}).isVisible());
    const localTrack=music.getByRole('button',{name:/Reactivity fixture/});
    await localTrack.click({button:'right'});
    const trackMenu=page.locator('[data-card-menu="context"]');
    await trackMenu.waitFor();
    assert.equal(await trackMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).count(),1);
    await trackMenu.getByRole('menuitem',{name:'Play',exact:true}).click();
    await mini.waitFor();
    await state('.oto-mini-player','reactive');
    assert.ok(await energy('.oto-mini-player')>.05,'real PCM moves the mini pixel ruler without expanding');
    assert.equal(await mini.locator('.tsugi-seek-wave,[data-ui="seek-wave"]').count(),0,'no hidden SVG waveform behind the pixel ruler');
    assert.equal(await mini.locator('[data-ui="listening-mascot"]').count(),0);
    await mini.getByRole('button',{name:'Expand player',exact:true}).click();
    await state('.oto-player','reactive');
    let settings=await openSettings();
    assert.equal(await settings.getByRole('checkbox',{name:'Reactive seek bar'}).isChecked(),true);
    const seekThemePicker=settings.getByRole('combobox',{name:'Seek bar theme'});
    const colorInput=settings.locator('input[aria-label="Seek bar color"]');
    assert.equal(await playerChoiceValue(seekThemePicker),'kinetic-soundwave','unconfigured theme uses Kinetic Soundwave');
    const defaultPreview=settings.locator('[data-seek-preview][data-seek-style="kinetic-soundwave"]');
    const defaultLive=expanded.locator('[data-seek-style="kinetic-soundwave"]:not([data-seek-preview])');
    for (const [width,height] of [[2048,1124],[440,900]]) {
      await page.setViewportSize({width,height});
      await defaultPreview.scrollIntoViewIfNeeded();
      for (const node of [defaultPreview,defaultLive.getByRole('slider',{name:'Seek position',exact:true})]) {
        const rect=await node.boundingBox();
        assert.ok(rect&&rect.x>=-1&&rect.x+rect.width<=width+1,'default Kinetic seek fits at '+width+'px');
      }
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kinetic-default-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    for(const theme of ['kinetic-soundwave','heatmap-energy-ribbon']){
      const kinetic=theme==='kinetic-soundwave';
      const head=kinetic?'.tsugi-kinetic-head':'.tsugi-heatmap-head';
      const shape=kinetic?'.tsugi-kinetic-played':'.tsugi-heatmap-ridge';
      await choosePlayerSetting(seekThemePicker,theme);
      const preview=settings.locator(`[data-seek-preview][data-seek-style="${theme}"]`);
      await preview.locator(head).waitFor();
      assert.equal(await preview.locator('input').count(),0,'settings sample is not a second range');
      if(kinetic){
        const bars=await preview.locator('.tsugi-kinetic-played rect').evaluateAll(rects=>rects.map(rect=>[Number(rect.getAttribute('y')),Number(rect.getAttribute('height'))]));
        assert.ok(bars.length>=16&&Math.max(...bars.map(([,h])=>h))>3*Math.min(...bars.map(([,h])=>h)));
        assert.ok(bars.every(([y,h])=>Math.abs(y+h/2-23)<.01),'soundwave peaks are centered');
      }else{
        assert.equal(await preview.locator('.tsugi-heatmap-time').innerText(),'2:14');
        assert.equal(await preview.locator('.tsugi-heatmap-ridge path').count(),2);
        assert.ok(await preview.evaluate(node=>{
          const time=node.querySelector('.tsugi-heatmap-time').getBoundingClientRect();
          const card=node.closest('.tsugi-player-seek-preview').getBoundingClientRect();
          return time.top>=card.top+2&&time.bottom<card.bottom;
        }),'time badge stays fully inside its reference preview');
      }
      if(screenshotDir)await settings.locator('.tsugi-player-seek-preview').screenshot({path:join(screenshotDir,`${theme}-settings.png`)});
      await colorInput.fill('#22aacc');
      assert.ok(await preview.locator(head).evaluate(el=>{
        const color=getComputedStyle(el);
        return (color.backgroundColor+color.backgroundImage).includes('34, 170, 204');
      }),'selected custom color reaches the playhead');
      await page.emulateMedia({forcedColors:'active'});
      const highContrast=await preview.locator(head).evaluate(el=>getComputedStyle(el).backgroundColor);
      assert.notEqual(highContrast,'rgb(34, 170, 204)');
      assert.notEqual(highContrast,'rgba(0, 0, 0, 0)');
      await page.emulateMedia({forcedColors:'none'});
      await settings.getByRole('button',{name:'Reset to theme',exact:true}).click();
      await closeSettings(settings);

      const live=expanded.locator(`[data-seek-style="${theme}"]:not([data-seek-preview])`);
      const range=live.getByRole('slider',{name:'Seek position',exact:true});
      await page.evaluate(()=>document.activeElement?.blur());
      if(!kinetic){
        await page.mouse.move(0,0);
        assert.equal(await live.locator('.tsugi-heatmap-time').isVisible(),false,'the timeline stays quiet when not engaged');
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await live.locator(shape).evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await expanded.getByRole('button',{name:'Pause',exact:true}).click();
      const rangeBox=await range.boundingBox();
      await range.click({position:{x:rangeBox.width*.25,y:rangeBox.height/2}});
      await page.waitForFunction(()=>{
        const audio=document.querySelector('[data-ui="tsugi-audio-engine"]');
        return audio&&Math.abs(audio.currentTime-audio.duration*.25)<2;
      });
      if(!kinetic){
        await range.press('Home');
        await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime<.04);
        assert.equal(await live.locator('.tsugi-heatmap-time').innerText(),'0:00');
        assert.ok(await live.evaluate(el=>el.querySelector('.tsugi-heatmap-time').getBoundingClientRect().left>=el.querySelector('.tsugi-theme-seek-ink').getBoundingClientRect().left-1));
      }
      await range.fill('24');
      await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime-24)<.04);
      await range.press('ArrowRight');
      await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime-24.1)<.04);
      if(!kinetic)assert.equal(await live.locator('.tsugi-heatmap-time').innerText(),'0:24');
      assert.ok(await range.evaluate((input,head)=>{
        const frame=input.parentElement,marker=frame.querySelector(head);
        const sample=document.createElement('span');
        sample.style.color='var(--seek-ink)';sample.hidden=true;frame.append(sample);
        const ink=getComputedStyle(sample).color;sample.remove();
        const focus=getComputedStyle(marker);
        return input.matches(':focus-visible')&&focus.outlineStyle==='solid'&&focus.outlineWidth==='2px'
          &&focus.outlineColor===ink
          &&getComputedStyle(frame).outlineStyle==='none';
      },head),'keyboard focus is on the playhead rather than outlining the full track');
      await page.setViewportSize({width:480,height:690});
      assert.ok(await live.evaluate((el,head)=>{
        const ink=el.querySelector('.tsugi-theme-seek-ink').getBoundingClientRect();
        const marker=el.querySelector(head).getBoundingClientRect();
        const pct=parseFloat(el.style.getPropertyValue('--seek-progress'))/100;
        return ink.left>=0&&ink.right<=innerWidth&&Math.abs(marker.left+marker.width/2-ink.left-pct*ink.width)<.75;
      },head),'compact playhead is aligned with the real audio position');
      if(screenshotDir)await live.screenshot({path:join(screenshotDir,`${theme}-compact.png`)});
      await page.setViewportSize({width:1440,height:900});
      if(screenshotDir){
        const box=await live.locator('..').boundingBox();
        const top=Math.max(0,box.y-26);
        await page.screenshot({path:join(screenshotDir,`${theme}-timeline.png`),clip:{x:box.x,y:top,width:box.width,height:box.y-top+box.height}});
      }
      await expanded.getByRole('button',{name:'Play',exact:true}).click();
      settings=await openSettings();
    }
    await choosePlayerSetting(seekThemePicker, 'regular');
    const regularPreview=settings.locator('[data-seek-preview][data-seek-style="regular"]');
    const regularPaint=locator=>locator.evaluate(node=>{
      const thumb=node.querySelector('.tsugi-theme-seek-thumb');
      const rail=node.querySelector('.tsugi-seek-regular-line.tsugi-theme-seek-base');
      const played=node.querySelector('.tsugi-seek-regular-line.tsugi-theme-seek-played');
      const dot=thumb.getBoundingClientRect();
      const base=rail.getBoundingClientRect(), fill=played.getBoundingClientRect();
      const center=rect=>rect.top+rect.height/2;
      return {
        dot:[dot.width,dot.height], midpoint:Math.max(Math.abs(center(dot)-center(base)),Math.abs(center(fill)-center(base))),
        color:getComputedStyle(thumb).backgroundColor, played:getComputedStyle(played).backgroundColor,
        stroke:[getComputedStyle(rail).height,getComputedStyle(played).height],
      };
    });
    const regularDefault=await regularPaint(regularPreview);
    assert.deepEqual(regularDefault.dot,[12,12]);
    assert.deepEqual(regularDefault.stroke,['3px','3px']);
    assert.ok(regularDefault.midpoint<.03,'Regular dot and both rails share one measured center');
    assert.equal(regularDefault.color,regularDefault.played,'Regular dot follows the current theme with no custom color');
    if(screenshotDir)await regularPreview.screenshot({path:join(screenshotDir,'regular-preview-theme-color.png')});
    const seekColor=settings.locator('input[type="color"][aria-label="Seek bar color"]');
    await seekColor.fill('#65e7e0');
    assert.equal((await regularPaint(regularPreview)).color,'rgb(101, 231, 224)','Regular also follows a custom color');
    await page.emulateMedia({forcedColors:'active'});
    const regularContrast=await regularPaint(regularPreview);
    assert.equal(regularContrast.color,regularContrast.played,'the Regular dot and line use the same system Highlight');
    assert.notEqual(regularContrast.color,'rgb(101, 231, 224)','Windows high contrast takes priority over custom color');
    await page.emulateMedia({forcedColors:'none'});
    if(screenshotDir)await settings.locator('.tsugi-player-seek-preview').screenshot({path:join(screenshotDir,'regular-settings-preview.png')});
    await closeSettings(settings);
    const regularLive=expanded.locator('[data-seek-style="regular"]:not([data-seek-preview])');
    const regularRange=regularLive.getByRole('slider',{name:'Seek position',exact:true});
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await regularRange.fill('23');
    await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime-23)<.04);
    await regularRange.press('ArrowRight');
    await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime-23.1)<.04);
    assert.ok(await regularRange.evaluate(node=>node.matches(':focus-visible')
      &&getComputedStyle(node.parentElement.querySelector('.tsugi-theme-seek-thumb')).outlineStyle==='solid'
      &&getComputedStyle(node.parentElement).outlineStyle==='none'),'Regular also focuses the playhead without outlining the whole bar');
    await page.setViewportSize({width:2048,height:1124});
    assert.ok((await regularPaint(regularLive)).midpoint<.03,'Regular centers on the reported desktop size');
    for(const scale of ['.8','1.25']){
      await regularLive.evaluate((node,zoom)=>{node.style.zoom=zoom;},scale);
      assert.ok((await regularPaint(regularLive)).midpoint<.03,'Regular forms share their center at fractional zoom '+scale);
      if(screenshotDir)await regularLive.screenshot({path:join(screenshotDir,'regular-fractional-'+scale+'.png')});
    }
    await regularLive.evaluate(node=>{node.style.removeProperty('zoom');});
    if(screenshotDir)await regularLive.screenshot({path:join(screenshotDir,'regular-paused-control.png')});
    await page.setViewportSize({width:480,height:690});
    const compact=await regularPaint(regularLive);
    assert.deepEqual(compact.dot,[12,12]);
    assert.deepEqual(compact.stroke,['3px','3px']);
    assert.ok(compact.midpoint<.03,'Regular playhead remains centered after resizing');
    assert.ok(await regularLive.evaluate(node=>{
      const {left,right}=node.getBoundingClientRect();
      return left>=0&&right<=innerWidth;
    }),'the compact player keeps the complete seek range onscreen');
    if(screenshotDir)await regularLive.screenshot({path:join(screenshotDir,'regular-compact-control.png')});
    await page.setViewportSize({width:1440,height:900});
    await expanded.getByRole('button',{name:'Play',exact:true}).click();
    settings=await openSettings();
    await choosePlayerSetting(seekThemePicker, 'pixel');
    const pixelPreview=settings.locator('[data-seek-preview][data-seek-style="pixel"]');
    await pixelPreview.locator('.tsugi-theme-seek-played rect').first().waitFor();
    const columns=await pixelPreview.locator('.tsugi-theme-seek-played rect').evaluateAll(rects=>{
      const byX=new Map();
      for(const rect of rects){
        const x=rect.getAttribute('x'), y=Number(rect.getAttribute('y')), h=Number(rect.getAttribute('height'));
        const range=byX.get(x)??{min:Infinity,max:-Infinity,count:0};
        range.min=Math.min(range.min,y);range.max=Math.max(range.max,y+h);range.count++;byX.set(x,range);
      }
      return [...byX.values()];
    });
    assert.ok(columns.length>=14&&columns.some(c=>c.count>=5),'LED pixels form varying-height columns');
    assert.ok(columns.every(c=>Math.abs(c.min+c.max-46)<.01),'each LED column is centered vertically');
    await seekColor.fill('#65e7e0');
    assert.equal(await pixelPreview.evaluate(node=>getComputedStyle(node.querySelector('.tsugi-theme-seek-played rect')).fill),'rgb(101, 231, 224)','the LED segments follow the chosen color');
    if(screenshotDir)await settings.locator('.tsugi-player-seek-preview').screenshot({path:join(screenshotDir,'pixel-settings-preview.png')});
    await settings.getByRole('button',{name:'Reset to theme',exact:true}).click();
    await choosePlayerSetting(seekThemePicker, 'wave-line');
    const linePreview=settings.locator('[data-seek-preview][data-seek-style="wave-line"]');
    assert.equal(await linePreview.locator('.tsugi-theme-seek-base path').getAttribute('d'),'M0 23 H1000');
    const clip=await linePreview.locator('clipPath rect').evaluateAll(rects=>rects.map(r=>({x:Number(r.getAttribute('x')||0),width:Number(r.getAttribute('width'))})));
    assert.equal(clip.length,2);
    assert.ok(Math.abs(clip[0].width-clip[1].x)<.01&&Math.abs(clip[0].width+clip[1].width-1000)<.01,'played wave and straight remaining track meet at the real progress');
    const fade=await linePreview.locator('linearGradient').first().evaluate(node=>[Number(node.getAttribute('x1')),Number(node.getAttribute('x2'))]);
    assert.ok(fade[0]<fade[1]&&Math.abs(fade[1]-clip[0].width)<.01,'the wave blends into the straight line at the actual playhead');
    if(screenshotDir)await settings.locator('.tsugi-player-seek-preview').screenshot({path:join(screenshotDir,'wave-line-settings-preview.png')});
    await closeSettings(settings);
    await page.waitForFunction(()=>{
      const wave=document.querySelector('.oto-player [data-seek-style="wave-line"]:not([data-seek-preview]) .tsugi-seek-wave-line-phase');
      return wave&&getComputedStyle(wave).animationPlayState==='running';
    });
    const liveLine=expanded.locator('[data-seek-style="wave-line"]:not([data-seek-preview])').first();
    if(screenshotDir)await liveLine.screenshot({path:join(screenshotDir,'wave-line-playing.png')});
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>{
      const line=document.querySelector('.oto-player [data-seek-style="wave-line"][data-playing="false"]:not([data-seek-preview])');
      return line&&getComputedStyle(line.querySelector('.tsugi-seek-wave-line-rest')).opacity==='1'
        &&[...line.querySelectorAll('.tsugi-seek-wave-line-moving')].every(node=>getComputedStyle(node).opacity==='0');
    });
    if(screenshotDir)await liveLine.screenshot({path:join(screenshotDir,'wave-line-paused.png')});
    await expanded.getByRole('button',{name:'Play',exact:true}).click();
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.waitForFunction(()=>{
      const line=document.querySelector('.oto-player [data-seek-style="wave-line"][data-playing="true"]:not([data-seek-preview])');
      return line&&getComputedStyle(line.querySelector('.tsugi-seek-wave-line-rest')).opacity==='1'
        && getComputedStyle(line.querySelector('.tsugi-seek-wave-line-phase')).animationName==='none';
    });
    await page.emulateMedia({reducedMotion:'no-preference'});
    settings=await openSettings();
    await choosePlayerSetting(settings.getByRole('combobox',{name:'Seek bar theme'}), 'wave');
    console.log('PASS: centered LED columns; Wave Line animates only the played track and settles flat on pause.');
    const matrixChoice=settings.getByRole('combobox',{name:'Pixel matrix'});
    await matrixChoice.press('Space');
    const matrixListbox=page.locator('.tsugi-player-choice-popup[role="listbox"]');
    await matrixListbox.waitFor();
    assert.equal(await matrixListbox.getByRole('group').count(),4,'visualizer families remain visible in the themed listbox');
    await page.keyboard.press('Escape');
    await matrixListbox.waitFor({state:'hidden'});
    assert.ok(await settings.locator('[data-ui="visualizer-colors"]').evaluate(el=>el.getBoundingClientRect().top<el.parentElement.querySelector('.oto-visualizer-gallery').getBoundingClientRect().top));
    const previewsDisclosure=settings.locator('details.oto-visualizer-gallery > summary');
    assert.equal(await settings.locator('.oto-visualizer-choice canvas').count(),0,'the closed preview grid does not render canvases');
    await previewsDisclosure.focus();
    await previewsDisclosure.press('Enter');
    await settings.getByRole('button',{name:'Fluid ring',exact:true}).waitFor();
    assert.equal(await settings.locator('.oto-visualizer-choice').count(),22,'the twelve reference shapes and ten classic visualizers have real previews');
    if(screenshotDir){
      await settings.locator('[data-ui="visualizer-colors"]').scrollIntoViewIfNeeded();
      await page.screenshot({path:join(screenshotDir,'music-visualizer-presets.png')});
      await settings.getByRole('button',{name:'Fluid ring',exact:true}).scrollIntoViewIfNeeded();
      await page.screenshot({path:join(screenshotDir,'music-visualizer-radial-presets.png')});
    }
    await settings.locator('details.oto-visualizer-classic summary').click();
    await settings.getByRole('button',{name:'Ribbon',exact:true}).click();
    assert.equal(await playerChoiceValue(settings.getByRole('combobox',{name:'Pixel matrix'})),'ribbon');
    assert.equal(await settings.getByRole('button',{name:'Ribbon',exact:true}).getAttribute('aria-pressed'),'true');
    const previews=()=>settings.locator('.oto-visualizer-choice canvas').evaluateAll(nodes=>nodes.map(node=>node.toDataURL()));
    const beforeColor=await previews();
    await choosePlayerSetting(settings.getByRole('combobox',{name:'Visualizer colors'}), 'custom');
    await settings.getByLabel('Primary visualizer color',{exact:true}).fill('#22aacc');
    await settings.getByRole('checkbox',{name:'Two-color gradient'}).check();
    await settings.getByLabel('Secondary visualizer color',{exact:true}).fill('#e15c42');
    await page.waitForFunction(()=>{const value=JSON.parse(localStorage.getItem('tsugi-art-visual-palette-v1')||'null');return value?.mode==='custom'&&value.primary==='#22AACC'&&value.secondary==='#E15C42'&&value.gradient===true;});
    await page.waitForFunction(before=>[...document.querySelectorAll('.oto-visualizer-choice canvas')].every((node,index)=>node.toDataURL()!==before[index]),beforeColor);
    assert.equal(await expanded.locator('.tsugi-seek-wave,[data-ui="seek-wave"]').count(),0);
    // Compare each new mode against its real paused and reduced-motion state.
    // The local fixture is actual decoded PCM, not a fabricated spectrum.
    for(const mode of ['columns','rings','terrain','frequency','ribbon','spectrum-blocks','flow','pulse-field','halo','wave-pixels','radial-fluid']){
      await choosePlayerSetting(settings.getByRole('combobox',{name:'Pixel matrix'}), mode);
      await closeSettings(settings);
      const canvas=expanded.locator('canvas[data-ui="tsugi-pixel-matrix"][data-mode="'+mode+'"]');
      await canvas.waitFor();
      await state('.oto-player','reactive');
      const signature=()=>canvas.evaluate(node=>node.toDataURL());
      const waitFrames=()=>page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);});
      await waitFrames();
      const active=await signature();
      if(mode==='frequency'||mode==='rings'||mode==='halo'||mode==='radial-fluid'){
        await canvas.evaluate(node=>{
          const {data}=node.getContext('2d').getImageData(0,0,node.width,node.height);
          let turquoise=0,coral=0;
          for(let index=0;index<data.length;index+=4){
            if(data[index+3]<12)continue;
            if(data[index]<80&&data[index+1]>100&&data[index+2]>130)turquoise++;
            if(data[index]>165&&data[index+1]<145&&data[index+2]<135)coral++;
          }
          if(!turquoise||!coral)throw Error(node.dataset.mode+' did not paint both user-selected gradient colors');
        });
      }
      await expanded.getByRole('button',{name:'Pause',exact:true}).click();
      await state('.oto-player','still');await waitFrames();
      const still=await signature();
      assert.notEqual(active,still,mode+': real PCM differs from paused matrix');
      await waitFrames();assert.equal(await signature(),still,mode+': paused matrix stays still');
      await expanded.getByRole('button',{name:'Play',exact:true}).click();
      await state('.oto-player','reactive');
      await page.emulateMedia({reducedMotion:'reduce'});await waitFrames();
      assert.equal(await signature(),still,mode+': reduced motion uses the same still matrix');
      await page.emulateMedia({reducedMotion:'no-preference'});await state('.oto-player','reactive');
      settings=await openSettings();
      assert.equal(await playerChoiceValue(settings.getByRole('combobox',{name:'Pixel matrix'})),mode);
    }
    await choosePlayerSetting(settings.getByRole('combobox',{name:'Pixel matrix'}), 'off');
    await choosePlayerSetting(settings.getByRole('combobox',{name:'Listening mascot'}), 'builtin');
    await closeSettings(settings);
    const cat=expanded.locator('[data-ui="listening-mascot"][data-mascot="builtin"] svg[data-mascot-art="cat"]');
    await cat.waitFor();
    assert.equal(await cat.getAttribute('viewBox'),'0 0 250 280');
    assert.equal(await cat.locator('.floating-note').count(),3,'approved ink cat has three note glyphs instead of headphones');
    assert.equal(await cat.locator('.book').count(),0);
    assert.ok(await cat.evaluate(node=>{const box=node.getBoundingClientRect();return box.width>0&&box.height>0&&node.querySelector('.head path[fill="#070708"]')&&node.querySelector('.eyes-open path[fill="#ecebe5"]');}),'built-in mascot retains the approved black silhouette and off-white eyes');
    await page.waitForFunction(()=>document.querySelector('.oto-player svg.tsugi-ink-cat .music-notes')?.getAttribute('opacity')==='1');
    const note=cat.locator('.floating-note').nth(1);
    const firstNote=await note.getAttribute('transform');
    await page.waitForFunction(first=>document.querySelector('.oto-player svg.tsugi-ink-cat .floating-note[data-offset=".36"]')?.getAttribute('transform')!==first,firstNote);
    assert.ok(await cat.locator('.floating-note').evaluateAll(nodes=>nodes.every(node=>Number(node.getAttribute('opacity'))>=0&&Number(node.getAttribute('opacity'))<=.4)),'notes remain subdued');
    await state('.oto-player','reactive');
    assert.ok(await energy('.oto-player')>.05,'cat inherits measured playback motion');
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await state('.oto-player','still');
    assert.equal(await energy('.oto-player'),0);
    assert.ok(await cat.isVisible(),'cat remains visible and still when paused');
    assert.equal(await cat.getAttribute('data-idle'),'true');
    assert.equal(await cat.locator('.music-notes').getAttribute('opacity'),'0');
    await expanded.getByRole('button',{name:'Play',exact:true}).click();
    await state('.oto-player','reactive');
    await page.emulateMedia({reducedMotion:'reduce'});
    await state('.oto-player','still');
    assert.equal(await cat.locator('.music-notes').evaluate(node=>getComputedStyle(node).display),'none');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await state('.oto-player','reactive');
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await state('.oto-player','still');
    settings=await openSettings();
    assert.equal(await settings.getByRole('combobox',{name:'Listening mascot'}).locator('xpath=..').locator('select').last().locator('option[value="builtin"]').textContent(),'Listening cat');
    const input=settings.locator('input[accept="image/png,image/webp,image/gif"]');
    await input.setInputFiles({name:'spirit.gif',mimeType:'image/gif',buffer:gif});
    await settings.getByRole('img',{name:'Saved mascot preview'}).waitFor();
    assert.equal(await playerChoiceValue(settings.getByRole('combobox',{name:'Listening mascot'})),'custom');
    await input.setInputFiles({name:'invalid.png',mimeType:'image/png',buffer:Buffer.from('<svg/>')});
    await settings.getByRole('alert').filter({hasText:'Could not import the mascot'}).waitFor();
    assert.equal(await playerChoiceValue(settings.getByRole('combobox',{name:'Listening mascot'})),'custom');
    await closeSettings(settings);
    await art.waitFor();
    await page.waitForFunction(()=>{const img=document.querySelector('.oto-player [data-motion-art]');return img?.complete&&img.naturalWidth===12&&img.getAttribute('src')===img.dataset.staticArt;});
    await expanded.getByRole('button',{name:'Play',exact:true}).click();
    await state('.oto-player','reactive');
    await page.waitForFunction(()=>{const img=document.querySelector('.oto-player [data-motion-art]');return img?.getAttribute('src')===img?.dataset.motionArt;});
    await page.emulateMedia({reducedMotion:'reduce'});
    await state('.oto-player','still');
    assert.equal(await art.getAttribute('src'),await art.getAttribute('data-static-art'));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await state('.oto-player','reactive');
    await expanded.getByRole('button',{name:'Minimise player',exact:true}).click();
    await state('.oto-mini-player','reactive');
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Listen',exact:true}).click();
    await page.waitForFunction(()=>{
      const canvas=document.querySelector('[data-signal="spectrum"] canvas[data-ui="listen-signal-matrix"]');
      const data=canvas?.getContext('2d').getImageData(0,0,canvas.width,canvas.height).data;
      if(!data)return false;
      for(let index=0;index<data.length;index+=4)
        if(data[index+3]>100&&data[index]<80&&data[index+1]>100&&data[index+2]>130)return true;
      return false;
    });
    await music.getByRole('button',{name:'Read',exact:true}).click();
    await state('.oto-mini-player','still');
    assert.equal(await page.evaluate(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused),false);

    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1'))),{seekMotion:true,seekTheme:'wave',mascot:'custom'},'custom mascot is saved before reload');
    await page.reload({waitUntil:'domcontentloaded'});
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1'))),{seekMotion:true,seekTheme:'wave',mascot:'custom'},'initialization preserves the saved custom mascot after reload');
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    await music.getByRole('button',{name:'Connect YouTube Music',exact:true}).click();
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
    const search=music.getByRole('textbox',{name:'Search music',exact:true});
    await search.fill('native');await search.press('Enter');
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).click();
    await mini.getByRole('button',{name:'Expand player',exact:true}).click();
    await art.waitFor();
    await page.waitForFunction(()=>{const img=document.querySelector('.oto-player [data-motion-art]');return img?.complete&&img.naturalWidth===12;});
    await page.evaluate(()=>window.__motionFixture.meter(.65));
    await state('.oto-player','reactive');
    assert.ok(await energy('.oto-player')>.5);
    await state('.oto-player','still');
    await page.evaluate(()=>window.__motionFixture.meter(.9,'stale-request'));
    assert.equal(await energy('.oto-player'),0);
    for(const [mode,label] of [['frequency','Level-history bars · no frequency data'],['ribbon','Audio level history'],['spectrum-blocks','Audio level history'],['flow','Audio level history'],['pulse-field','Audio level history'],['spectrum-pixels','Audio level history'],['radial-fluid','Audio level history']]){
      settings=await openSettings();
      await choosePlayerSetting(settings.getByRole('combobox',{name:'Pixel matrix'}), mode);
      await closeSettings(settings);
      await expanded.getByText(label,{exact:true}).waitFor();
      const canvas=expanded.locator('canvas[data-mode="'+mode+'"]');
      await canvas.waitFor();
      await page.evaluate(async()=>{for(let i=0;i<5;i++)await new Promise(requestAnimationFrame);});
      const idle=await canvas.evaluate(node=>node.toDataURL());
      await page.evaluate(()=>window.__motionFixture.meter(.65));
      await page.waitForFunction(({mode,idle})=>document.querySelector('canvas[data-mode="'+mode+'"]')?.toDataURL()!==idle,{mode,idle});
      await state('.oto-player','still');
      await page.waitForFunction(({mode,idle})=>document.querySelector('canvas[data-mode="'+mode+'"]')?.toDataURL()===idle,{mode,idle});
      await page.evaluate(()=>window.__motionFixture.meter(.9,'stale-request'));
      assert.equal(await canvas.evaluate(node=>node.toDataURL()),idle,mode+': stale native data cannot create movement');
    }
    settings=await openSettings();
    await choosePlayerSetting(settings.getByRole('combobox',{name:'Pixel matrix'}), 'off');
    const picker=settings.getByRole('combobox',{name:'Listening mascot'});
    const additional=['Jake','Red ribbons','Teal bob'].map(name=>({name:name+'.gif',mimeType:'image/gif',buffer:gif}));
    const more=settings.locator('input[accept="image/png,image/webp,image/gif"]');
    await more.setInputFiles(additional);
    await picker.locator('xpath=..').locator('select').last().locator('option[value="custom-4"]').waitFor({state:'attached'});
    assert.equal(await picker.locator('xpath=..').locator('select').last().locator('option[value="custom-4"]').textContent(),'Teal bob');
    assert.equal(await playerChoiceValue(picker),'custom-2');
    assert.ok(await more.isDisabled(),'four saved mascots cannot be overwritten by another import');
    await choosePlayerSetting(picker, 'custom-4');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).mascot),'custom-4');
    await choosePlayerSetting(picker, 'custom');
    await settings.getByRole('button',{name:'Remove custom image'}).click();
    await picker.locator('xpath=..').locator('select').last().locator('option[value="custom"]').waitFor({state:'detached'});
    assert.equal(await picker.locator('xpath=..').locator('select').last().locator('option[value="custom-4"]').count(),1,'removal preserves other slots');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1'))?.mascot==='off');
    await settings.getByRole('checkbox',{name:'Reactive seek bar'}).uncheck();
    await closeSettings(settings);
    await state('.oto-player','still');
    await page.evaluate(()=>window.__motionFixture.meter(.9));
    assert.equal(await expanded.locator('[data-ui="listening-mascot"]').count(),0);
    assert.equal(await energy('.oto-player'),0);
    assert.deepEqual(errors,[]);
    console.log('PASS: shared visualizer palettes and previews, measured mini/expanded/LISTEN reactivity, opt-in mascot, bounded local GIF import, pause/reduced motion and native meter isolation.');
  } finally {await page.close();}
}
