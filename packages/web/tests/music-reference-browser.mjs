import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';
// Compare the real TSUGI app with the approved HTML, not another mockup.
// Original HTML and synthetic media only; no external music or account.
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

function tone(duration) {
  const rate = 8000, samples = Math.ceil(rate * duration);
  const bytes = Buffer.alloc(44 + samples * 2);
  bytes.write('RIFF', 0); bytes.writeUInt32LE(bytes.length - 8, 4);
  bytes.write('WAVEfmt ', 8); bytes.writeUInt32LE(16, 16);
  bytes.writeUInt16LE(1, 20); bytes.writeUInt16LE(1, 22);
  bytes.writeUInt32LE(rate, 24); bytes.writeUInt32LE(rate * 2, 28);
  bytes.writeUInt16LE(2, 32); bytes.writeUInt16LE(16, 34);
  bytes.write('data', 36); bytes.writeUInt32LE(samples * 2, 40);
  for (let i=0;i<samples;i++) bytes.writeInt16LE(Math.round(1800*Math.sin(2*Math.PI*220*i/rate)),44+i*2);
  return bytes;
}

export async function verifyMusicReferenceBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const html = await readFile(new URL('./fixtures/music-workspace-reference.html',import.meta.url));
  assert.equal(createHash('sha256').update(html).digest('hex'),'970a134624b991ad2e32d13aa37c2faf56595b26901082d2ff83e7bd2694e3b3','The approved source is unchanged');
  const viewport = {width:1440,height:900};
  const reference = await browser.newPage({viewport,locale:'en-GB'});
  const page = await browser.newPage({viewport,locale:'en-GB'});
  page.setDefaultTimeout(20000);
  const metrics = {};
  const differences = [];
  const referenceUrl = origin+'/__approved_music_reference';
  const source = 'https://music-reference.example';
  const mediaOrigin = 'https://music-reference-media.example';
  const headers = {'access-control-allow-origin':'*','cache-control':'no-store'};
  try {
    await reference.route(referenceUrl, route=>route.fulfill({contentType:'text/html; charset=utf-8',body:html}));
    await reference.goto(referenceUrl,{waitUntil:'load'});
    const fixture = await reference.evaluate(()=>({
      tracks:tracks.map((track,i)=>({...track,art:originalArts.indexOf(arts[i])})),
      albums:releases, lyrics, artist:fixtureArtist, art:originalArts
    }));
    assert.equal(fixture.tracks.length,8);
    assert.equal(fixture.albums.length,3);
    const art = i=>mediaOrigin+'/cover-'+i+'.svg';
    const tracksData = fixture.tracks.map((track,i)=>({id:String(i),title:track.title,artist:track.artist,album:track.album,duration:track.length,artworkURL:art(track.art)}));
    const artist = {id:'artist',type:'artist',title:fixture.artist,artworkURL:art(0)};
    const albums = fixture.albums.map((album,i)=>({id:'album-'+i,type:'album',title:album.name,artist:fixture.artist,year:String(album.year),artworkURL:art(album.art)}));
    const wav = tone(tracksData[0].duration);
    await page.addInitScript(installDesktopFixture);
    await page.addInitScript(()=>{
      const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
      put('tsugi-startup-area-v1','music');
      put('tsugi-onboarding-complete-v1',true);
      put('tsugi-matrix-mode-v1','off');
      // Explicitly compare the stationary reference state, independent of the
      // default-on, separately tested measured pixel seek motion.
      put('tsugi-player-visuals-v1',{seekTheme:'wave',seekMotion:false,mascot:'off'});
      put('tsugi-desktop-player-stage-v1',{id:'default',imported:null});
      put('tsugi-player-header-visible-v1',true);
      put('tsugi-music-artwork-accent-v1',true);
    });
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin===source){
        if(url.pathname==='/manifest.json')return route.fulfill({headers,json:{id:'reference.music',name:'Sample Eclipse source',version:'1',resources:['search','stream']}});
        if(url.pathname==='/search')return route.fulfill({headers,json:{tracks:tracksData,artists:[artist],albums}});
        if(url.pathname==='/artist/artist')return route.fulfill({headers,json:{...artist,topTracks:tracksData,albums}});
        if(url.pathname.startsWith('/album/')){
          const index=Number(url.pathname.slice('/album/album-'.length));
          if(albums[index])return route.fulfill({headers,json:{...albums[index],tracks:fixture.albums[index].ids.map(i=>tracksData[i])}});
        }
        if(url.pathname.startsWith('/stream/'))return route.fulfill({headers,json:{url:mediaOrigin+'/tone.wav',format:'WAV'}});
        return route.fulfill({status:404,headers});
      }
      if(url.origin===mediaOrigin){
        if(url.pathname==='/tone.wav'){
          // Chromium needs a seekable resource, not a 200 response to byte-range requests.
          const range = /^bytes=(\d+)-(\d*)$/.exec(route.request().headers().range || '');
          if(range){
            const start=Number(range[1]),end=Math.min(range[2]?Number(range[2]):wav.length-1,wav.length-1);
            if(start>end||start>=wav.length)return route.fulfill({status:416,headers:{...headers,'content-range':'bytes */'+wav.length}});
            return route.fulfill({status:206,headers:{...headers,'accept-ranges':'bytes','content-range':`bytes ${start}-${end}/${wav.length}`,'content-length':String(end-start+1)},contentType:'audio/wav',body:wav.subarray(start,end+1)});
          }
          return route.fulfill({headers:{...headers,'accept-ranges':'bytes','content-length':String(wav.length)},contentType:'audio/wav',body:wav});
        }
        const match=/^\/cover-(\d+)\.svg$/.exec(url.pathname);
        if(match&&fixture.art[Number(match[1])]){
          const svg=Buffer.from(fixture.art[Number(match[1])].split(',')[1],'base64').toString('utf8');
          return route.fulfill({headers,contentType:'image/svg+xml',body:svg});
        }
      }
      if(url.hostname==='lrclib.net'){
        const lyricHeaders={...headers,'access-control-allow-headers':'Lrclib-Client','access-control-allow-methods':'GET, OPTIONS'};
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers:lyricHeaders});
        const line=fixture.lyrics.map(({at,line})=>'['+String(Math.floor(at/60)).padStart(2,'0')+':'+String(at%60).padStart(2,'0')+'.00]'+line).join('\n');
        const row={id:1,trackName:tracksData[0].title,artistName:fixture.artist,albumName:tracksData[0].album,duration:tracksData[0].duration,syncedLyrics:line};
        return route.fulfill({headers:lyricHeaders,json:url.pathname==='/api/get'?row:[row]});
      }
      if(url.origin===origin)return route.continue();
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const toolbar=music.getByRole('navigation',{name:'Music player shortcuts',exact:true});
    await toolbar.waitFor();
    assert.equal(await toolbar.getByRole('button').count(),4,'all four remaining reference title-strip shortcuts');
    // Verify the actual rendered, bundled face on every named Music heading.
    const fontSession=await page.context().newCDPSession(page);
    try {
      await fontSession.send('DOM.enable'); await fontSession.send('CSS.enable');
      const rail=music.locator('[data-ui="tsugi-desktop-rail"]');
      for(const [destination,label] of [['Discover','Discover'],['Listen','Listen'],['Radio & Sets','Radio & Sets'],['Library','Library'],['Search','Search music']]) {
        await rail.getByRole('button',{name:destination,exact:true}).click();
        // The approved Discover masthead is an editorial hero, not the
        // old OFFCUT page label. The remaining workspaces retain OFFCUT type.
        const editorial=destination==='Discover';
        const title=editorial?'Start listening':label;
        const family='Outfit';
        const weight='700';
        const heading=editorial?music.getByRole('region',{name:'Featured music',exact:true}).getByRole('heading',{name:title,exact:true,level:2}):
          music.getByRole('heading',{name:title,exact:true,level:1});
        await heading.waitFor();
        const identity=await heading.evaluate(async (node,{family,weight})=>{
          const faces=await document.fonts.load(weight+' 60px "'+family+'"',node.textContent);const s=getComputedStyle(node);
          return {family:s.fontFamily.split(',')[0].replaceAll('"','').trim(),weight:s.fontWeight,stretch:s.fontStretch,loaded:faces.some(face=>face.status==='loaded')};
        },{family,weight});
        assert.deepEqual(identity,{family,weight,stretch:'100%',loaded:true},label+' uses the exact loaded bundled type');
        const {root}=await fontSession.send('DOM.getDocument');
        const selector=editorial?'[data-ui="discover-editorial-hero"] h2':destination==='Library'?'.tsugi-collection-header h1':'.tsugi-music-section-header h1';
        const {nodeId}=await fontSession.send('DOM.querySelector',{nodeId:root.nodeId,selector});
        const {fonts}=await fontSession.send('CSS.getPlatformFontsForNode',{nodeId});
        assert.ok(fonts.some(face=>face.isCustomFont&&/^Outfit(?:-|$)/.test(face.postScriptName)&&face.glyphCount>0),label+' must paint the exact approved face: '+JSON.stringify(fonts));
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-offcut-heading-'+destination.toLowerCase()+'.png'),animations:'disabled'});
      }
    } finally {await fontSession.detach();}
    assert.equal(await toolbar.getByRole('button',{name:'Open player settings',exact:true}).count(),0,'no duplicate workspace settings shortcut');
    const sidebarSettings=music.getByRole('button',{name:'Music settings',exact:true});
    const settings=await openWorkspacePlayerSettings(music);
    await settings.waitFor();
    assert.equal(await music.locator('.oto-player').count(),0,'settings are directly available without an active track or expanded player');
    await page.keyboard.press('Escape');
    await settings.waitFor({state:'hidden'});
    assert.ok(await sidebarSettings.evaluate(node=>node===document.activeElement),'return focus to the sidebar settings button');
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    const sources=music.getByRole('dialog',{name:'Music sources',exact:true});
    await sources.getByRole('textbox',{name:'Eclipse addon manifest URL'}).fill(source+'/manifest.json');
    await sources.getByRole('button',{name:'Connect',exact:true}).click();
    await sources.waitFor({state:'hidden'});
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill(fixture.artist);
    await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
    await music.locator('button.tsugi-search-collection').and(music.getByRole('button',{name:new RegExp('^'+fixture.artist+'(?:\\s|$)')})).click();
    const collection=music.getByRole('region',{name:'Music collection',exact:true});
    await collection.getByRole('heading',{name:fixture.artist,exact:true}).waitFor();
    await collection.locator('.tsugi-remote-track-play .tsugi-track-play-target').first().click({position:{x:10,y:15}});
    const audio=page.locator('[data-ui="tsugi-audio-engine"]');
    await page.waitForFunction(()=>{const a=document.querySelector('[data-ui="tsugi-audio-engine"]');return a&&!a.paused&&a.currentTime>.1&&!a.error});
    const request=await audio.getAttribute('data-audio-request');
    await toolbar.getByRole('button',{name:'Toggle listening panel',exact:true}).click();
    const dock=music.locator('[data-ui="music-listening-dock"]');
    // Seek through the app control so its persisted playback state and the
    // real audio clock agree; wait for the media's range before seeking.
    await page.waitForFunction(()=>{const a=document.querySelector('[data-ui="tsugi-audio-engine"]');return a?.seekable.length&&a.seekable.end(a.seekable.length-1)>=82});
    const seek=dock.getByRole('slider',{name:'Seek position',exact:true});
    await seek.fill('82');
    await page.waitForFunction(()=>{const a=document.querySelector('[data-ui="tsugi-audio-engine"]');return a&&!a.seeking&&Math.abs(a.currentTime-82)<1});
    await dock.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>{const a=document.querySelector('[data-ui="tsugi-audio-engine"]');return a?.paused&&!a.seeking});
    const position=await audio.evaluate(a=>a.currentTime);
    assert.ok(Math.abs(position-82)<2,'real audio paused at the requested reference position');
    // Exercise every top-bar mode against the same real decoder session.
    await toolbar.getByRole('button',{name:'Show lyrics',exact:true}).click();
    assert.equal(await dock.getAttribute('data-mode'),'lyrics');
    await toolbar.getByRole('button',{name:'Show queue',exact:true}).click();
    assert.equal(await dock.getAttribute('data-mode'),'queue');
    await toolbar.getByRole('button',{name:'Toggle listening panel',exact:true}).click();
    await dock.waitFor({state:'hidden'});
    await toolbar.getByRole('button',{name:'Toggle listening panel',exact:true}).click();
    assert.equal(await dock.getAttribute('data-mode'),'now');
    await openWorkspacePlayerSettings(music);
    await settings.waitFor();
    assert.equal(await music.locator('.oto-player').count(),0,'sidebar settings keeps the collection workspace open');
    await page.keyboard.press('Escape');
    await settings.waitFor({state:'hidden'});
    assert.equal(await audio.getAttribute('data-audio-request'),request,'title-strip actions retain the active audio request');
    const titleStrip = await toolbar.boundingBox();
    const windowButtons = await page.locator('[data-ui="window-controls"]').boundingBox();
    if(windowButtons)assert.ok(titleStrip.x+titleStrip.width<=windowButtons.x,'shortcut group does not cover native window buttons');
    assert.ok(titleStrip.y>=4 && titleStrip.height<=36,'shortcuts clear the native resize edge');
    const dockToggle=toolbar.getByRole('button',{name:'Toggle listening panel',exact:true});
    for (const width of [760,440,406,405,390,389,375,366,365,350]) {
      await page.setViewportSize({width,height:900});
      if(width===760||width===440){
        // The narrow dock covers the whole browse pane, including its focus
        // targets. Check both states using the same real collection and audio.
        if(width===440)await dockToggle.click();
        await dock.waitFor();
        await collection.waitFor({state:'hidden'});
        assert.equal(await music.locator('.tsugi-music-detail').evaluate(node=>getComputedStyle(node).visibility),'hidden','the open dock conceals the underlying collection at '+width);
        await dockToggle.click();
        await dock.waitFor({state:'hidden'});
        await collection.getByRole('heading',{name:fixture.artist,exact:true}).waitFor();
        const trackRows=collection.locator('.tsugi-music-detail-track');
        await trackRows.first().waitFor();
        const narrowRows=await trackRows.evaluateAll(rows=>rows.map(row=>{
          const rect=row.getBoundingClientRect(),play=row.querySelector('.tsugi-remote-track-play').getBoundingClientRect(),actions=row.querySelector('.tsugi-collection-queue-tools').getBoundingClientRect();
          return {height:rect.height,left:rect.left,right:rect.right,viewport:innerWidth,playRight:play.right,actionsLeft:actions.left,actionsRight:actions.right};
        }));
        assert.ok(narrowRows.length>0&&narrowRows.every(row=>row.height>=59&&row.left>=0&&row.right<=row.viewport+1&&row.playRight<=row.actionsLeft+1&&row.actionsRight<=row.right+1),'narrow collection retains row spacing and separate action column: '+JSON.stringify(narrowRows));
        assert.equal(await audio.getAttribute('data-audio-request'),request,'narrow dock toggles leave the same audio request');
      }
      const narrowStrip=await toolbar.boundingBox();
      const narrowWindow=await page.locator('[data-ui="window-controls"]').boundingBox();
      assert.ok(narrowStrip.x>=0&&narrowStrip.y>=4&&narrowStrip.x+narrowStrip.width<=width,'all shortcuts fit the narrow title strip at '+width);
      if(narrowWindow)assert.ok(narrowStrip.x+narrowStrip.width<=narrowWindow.x,'narrow shortcuts do not cover window controls at '+width);
      const rail=music.locator('[data-ui="tsugi-desktop-rail"]');
      const railBox=await rail.boundingBox();
      assert.ok(narrowStrip.x>=railBox.x+railBox.width-1,'shortcuts clear the entire compact rail at '+width+': '+JSON.stringify({narrowStrip,railBox}));
      assert.ok(await toolbar.getByRole('button').evaluateAll(nodes=>nodes.length===4&&nodes.every(node=>{const box=node.getBoundingClientRect();return node.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));})),'all four shortcuts retain their hit targets at '+width);
      assert.ok(await rail.evaluate(node=>{
        const box=node.getBoundingClientRect();
        return node.contains(document.elementFromPoint(box.left+box.width/2,8));
      }),'Music retains the shared top-edge rail hit target at '+width);
      const back=music.getByRole('button',{name:'Back in Music',exact:true});
      if(width>=390){
        const backBox=await back.boundingBox();
        assert.ok(backBox&&backBox.x>=railBox.x+railBox.width-1&&backBox.x+backBox.width<=narrowStrip.x+1,'Back fits between compact rail and shortcuts at '+width+': '+JSON.stringify({backBox,narrowStrip,railBox,narrowWindow}));
        assert.ok(await back.evaluate(node=>{const box=node.getBoundingClientRect();return node.contains(document.elementFromPoint(box.left+box.width/2,box.top+box.height/2));}),'Back remains clickable at '+width);
      }else{
        assert.equal(await back.isVisible(),false,'Back uses collection breadcrumb at exceptionally narrow widths');
        await collection.getByRole('button',{name:'Back to music',exact:true}).waitFor();
      }
    }
    await page.setViewportSize(viewport);
    await music.getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await dockToggle.click();
    await dock.waitFor();
    assert.equal(await dock.getAttribute('data-mode'),'now');
    assert.ok(Math.abs(await audio.evaluate(a=>a.currentTime)-position)<1,'restoring the wide dock preserves playback position');
    // Match real queue/order/favourites to the untouched reference renderer.
    await reference.evaluate(position=>{
      state.queueIds=tracks.map((_,i)=>i);state.queueAt=0;state.index=0;
      state.favorites=new Set();state.favorite=false;state.mascot=false;
      state.paused=true;state.position=position;render();
    },position);
    const readGeometry = (target,selectors)=>target.evaluate(selectors=>Object.fromEntries(Object.entries(selectors).map(([name,selector])=>{
      const node=document.querySelector(selector);
      if(!node)return [name,null];
      const rect=node.getBoundingClientRect(),s=getComputedStyle(node);
      return [name,{x:rect.x,y:rect.y,width:rect.width,height:rect.height,radius:s.borderRadius,fontSize:s.fontSize,lineHeight:s.lineHeight,columnGap:parseFloat(s.columnGap)||0}];
    })),selectors);
    const browseSelectors = {shortcuts:'.oto-workspace-shortcuts',rail:'.tsugi-desktop-rail',hero:'.tsugi-music-detail-hero',art:'.tsugi-collection-portrait',title:'.tsugi-music-detail-hero h1',play:'.oto-reference-collection-play',row:'.tsugi-music-detail-track',panel:'.tsugi-listening-dock'};
    const approvedBrowse = {shortcuts:'.ws-window-right',settingsShortcut:'.ws-window-right [aria-label="Player settings"]',rail:'.ws-sidebar',hero:'.ws-hero',art:'.ws-hero-art',title:'.ws-hero h1',play:'.ws-action.primary',row:'.ws-track-row',panel:'.ws-panel'};
    const capture = async (name,actualSelectors,referenceSelectors)=>{
      await Promise.all([page.evaluate(()=>document.fonts.ready),reference.evaluate(()=>document.fonts.ready)]);
      await page.waitForFunction(()=>Array.from(document.querySelectorAll('.tsugi-collection-portrait img,.oto-reference-cover img,img.oto-reference-cover,.tsugi-dock-cover img')).every(img=>img.complete&&img.naturalWidth>0));
      metrics[name]={actual:await readGeometry(page,actualSelectors),approved:await readGeometry(reference,referenceSelectors)};
      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await page.screenshot({path:join(screenshotDir,'music-reference-'+name+'-actual.png'),animations:'disabled'});
        await reference.screenshot({path:join(screenshotDir,'music-reference-'+name+'-approved.png'),animations:'disabled'});
      }
    };
    // Record all six screenshots before failing on any measured difference.
    const closeTo=(actual,expected,tolerance,label)=>{
      if(!Number.isFinite(actual)||!Number.isFinite(expected)||Math.abs(actual-expected)>tolerance)differences.push(label+': '+actual+' vs '+expected);
    };
    async function checkTrackRhythm(list,rowSelector,minHeight,{artSelector,artSize,requireMany=true}={}){
      const rows=await list.locator(rowSelector).evaluateAll((nodes,{artSelector})=>nodes.map((node,index)=>{
        const rect=node.getBoundingClientRect(),next=nodes[index+1]?.getBoundingClientRect(),style=getComputedStyle(node),rule=getComputedStyle(node,'::after'),art=artSelector?node.querySelector(artSelector)?.getBoundingClientRect():null;
        return {height:rect.height,gap:next?next.top-rect.bottom:null,rule:rule.content,ruleHeight:rule.height,ruleStart:parseFloat(rule.insetInlineStart),ruleEnd:parseFloat(rule.insetInlineEnd),rulePointer:rule.pointerEvents,position:style.position,border:style.borderBottomWidth,art:art?{width:art.width,height:art.height}:null};
      }),{artSelector});
      assert.ok(rows.length>=(requireMany?2:1),'populated tracklist is measured');
      assert.ok(rows.every(row=>row.height>=minHeight-1&&row.border==='0px'&&(!artSize||row.art&&Math.abs(row.art.width-artSize)<=1&&Math.abs(row.art.height-artSize)<=1)),JSON.stringify(rows));
      assert.ok(rows.slice(0,-1).every(row=>row.gap>=3.5&&row.rule!=='none'&&row.ruleHeight==='1px'&&row.ruleStart>=12&&row.ruleEnd>=8&&row.rulePointer==='none'&&row.position==='relative'),'track spacing and inset non-interactive separators: '+JSON.stringify(rows));
      assert.equal(rows.at(-1).rule,'none','no trailing separator after final track');
    }
    const checkBrowse=name=>{
      const {actual,approved}=metrics[name];
      // The latest annotated request supersedes only the reference’s duplicate
      // settings shortcut; retain exact remaining button and gap geometry.
      closeTo(actual.shortcuts.width,approved.shortcuts.width-approved.settingsShortcut.width-approved.shortcuts.columnGap,1,name+' title-strip shortcuts');
      closeTo(actual.rail.width,approved.rail.width,1,name+' sidebar');
      // OFFCUT supersedes the earlier small cover and boxed action styling.
      // Keep rail, dock, row and transport measurements intact.
      if(actual.art.width<112||actual.art.width>249||Math.abs(actual.art.width-actual.art.height)>1||actual.title.x<actual.art.x+actual.art.width+12)differences.push(name+' Offcut sleeve/title geometry: '+JSON.stringify({art:actual.art,title:actual.title}));
      closeTo(actual.panel.width,approved.panel.width,1,name+' listening panel');
      // Retain the approved track rhythm and action hit height.
      closeTo(actual.row.height,60,2,name+' refined track row');
      closeTo(actual.play.height,approved.play.height,1,name+' primary action');
      if(actual.play.radius!=='0px')differences.push(name+' unboxed action radius: '+actual.play.radius);
    };
    await dock.getByRole('button',{name:fixture.lyrics[2].line,exact:false}).waitFor();
    assert.equal(await dock.locator('.tsugi-theme-seeker').getAttribute('data-seek-motion'),'off','reference starts with the stationary Wave seeker selected for the reference');
    await dock.locator('.tsugi-theme-seeker[data-seek-style="wave"] .tsugi-theme-seek-played path').waitFor();
    assert.equal(await dock.getByRole('slider',{name:'Seek position',exact:true}).count(),1,'native dock keeps one continuous Wave range');
    await capture('artist-now',browseSelectors,approvedBrowse);
    checkBrowse('artist-now');
    await checkTrackRhythm(collection.locator('.tsugi-music-detail-track-grid'),'.tsugi-music-detail-track',60,{artSelector:'.oto-row-art',artSize:40});
    assert.ok(await music.locator('.tsugi-music-section-header h1,.tsugi-collection-header h1,.tsugi-music-detail-track[data-active="true"],.tsugi-search-track-line[data-active="true"],.tsugi-collection-row[data-active="true"]').evaluateAll(nodes=>nodes.every(node=>{
      const style=getComputedStyle(node,'::before');
      return style.content==='none'||style.content==='normal';
    })),'Music headings and selected rows do not introduce decorative diagonal marks');
    const dividerPalette=await collection.locator('.tsugi-music-detail-track').first().evaluate(row=>{
      const root=document.documentElement,key='--tsugi-ink',old=root.style.getPropertyValue(key),priority=root.style.getPropertyPriority(key);
      const probe=document.createElement('span');probe.style.backgroundColor='color-mix(in srgb,var(--tsugi-ink) 8%,transparent)';row.append(probe);
      try{
        return ['#eaeaea','#242827'].map(ink=>{root.style.setProperty(key,ink,'important');return {rule:getComputedStyle(row,'::after').backgroundColor,expected:getComputedStyle(probe).backgroundColor};});
      }finally{probe.remove();if(old)root.style.setProperty(key,old,priority);else root.style.removeProperty(key);}
    });
    assert.ok(dividerPalette.every(({rule,expected})=>rule===expected)&&dividerPalette[0].rule!==dividerPalette[1].rule,'track rules follow dark and light theme ink roles');
    const albumButton = collection.locator('.tsugi-collection-release-grid').getByRole('button',{name:fixture.albums[0].name,exact:false});
    await albumButton.click();
    await collection.getByRole('heading',{name:fixture.albums[0].name,exact:true}).waitFor();
    await music.getByRole('button',{name:'Back in Music',exact:true}).click();
    await collection.getByRole('heading',{name:fixture.artist,exact:true}).waitFor();
    await albumButton.click();
    await collection.getByRole('heading',{name:fixture.albums[0].name,exact:true}).waitFor();
    await reference.evaluate(()=>{state.browseView='album';state.browseAlbum=0;render()});
    for(const mode of ['Queue','Lyrics']){
      await dock.getByRole('button',{name:mode,exact:true}).click();
      if(mode==='Lyrics')await dock.getByRole('button',{name:fixture.lyrics[2].line,exact:false}).waitFor();
      else await dock.getByRole('heading',{name:'Now playing',exact:true}).waitFor();
      await reference.evaluate(mode=>{state.browsePanel=mode;render()},mode.toLowerCase());
      await capture('album-'+mode.toLowerCase(),browseSelectors,approvedBrowse);
      checkBrowse('album-'+mode.toLowerCase());
      await checkTrackRhythm(collection.locator('.tsugi-music-detail-track-grid'),'.tsugi-music-detail-track',60,{artSelector:'.oto-row-art',artSize:40});
      if(mode==='Queue'){
        // Playwright evaluates the inner locator relative to each candidate
        // group. Do not anchor it to the outer listening dock a second time.
        const upcoming=dock.locator('.tsugi-queue-group').filter({has:page.getByRole('heading',{name:'Up next',exact:true})}).locator('.tsugi-queue-list');
        await upcoming.waitFor({state:'visible'});
        assert.equal(await upcoming.locator(':scope > li').count(),fixture.tracks.length-1,'all remaining artist tracks stay in the real playback queue');
        await checkTrackRhythm(upcoming,':scope > li',60,{artSelector:'.tsugi-queue-art',artSize:40});
      }
      assert.equal(await audio.getAttribute('data-audio-request'),request,'browsing keeps the audio session');
    }
    await dock.getByRole('button',{name:'Now playing',exact:true}).click();
    await toolbar.getByRole('button',{name:'Expand full player',exact:true}).click();
    await toolbar.waitFor({state:'hidden'});
    const expanded=music.getByRole('dialog',{name:'Now playing'});
    const actualExpanded={art:'.oto-reference-cover',title:'.oto-reference-meta .tsugi-track-title',composition:'.oto-reference-composition',header:'.oto-reference-hud'};
    for(const [layout,label,selector] of [['default','Gallery','.gallery'],['junction','Junction','.junction'],['nocturne','Nocturne','.nocturne']]){
      assert.equal(await expanded.getByRole('navigation',{name:'Player layouts',exact:true}).count(),0,'the historical reference selector is intentionally superseded');
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      const layoutSettings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
      await choosePlayerSetting(layoutSettings.getByRole('group', {name:'Player layout'}), layout);
      await layoutSettings.getByRole('button',{name:'Close',exact:true}).click();
      await page.waitForFunction(value=>document.querySelector('.oto-player [data-ui="tsugi-junction"]')?.dataset.layout===value,layout);
      await reference.evaluate(layout=>{state.mini=false;state.mode=layout;state.panel=null;render()},layout);
      if(layout==='junction')await expanded.getByRole('button',{name:fixture.lyrics[2].line,exact:false}).waitFor();
      await capture(label.toLowerCase(),actualExpanded,{art:selector+' .cover',title:selector+' h1',composition:selector,header:'.bar'});
      const {actual,approved}=metrics[label.toLowerCase()];
      if(layout==='default'){
        // The maintainer explicitly superseded Gallery's flat reference stack.
        // Keep its historical capture but test the new interaction and geometry.
        assert.ok(actual.art.width>=340&&actual.art.width<=441&&Math.abs(actual.art.width-actual.art.height)<1,'new Gallery central sleeve stays square');
        closeTo(actual.art.x+actual.art.width/2,actual.composition.x+actual.composition.width/2,2,'Gallery central sleeve');
        assert.ok(actual.title.y>=actual.art.y+actual.art.height,'metadata clears artwork and reflection');
        closeTo(parseFloat(actual.title.fontSize),50,1,'Gallery sleeve title size');
        assert.ok(await expanded.locator('.oto-reference-meta .tsugi-track-title').evaluate(node=>{
          const style=getComputedStyle(node);
          return style.fontFamily.includes('Outfit')&&style.fontWeight==='850'&&style.fontStretch==='100%';
        }),'Gallery uses the approved playlist typeface and normal width');
        assert.ok(await expanded.locator('.oto-gallery-neighbor[data-offset="1"]').count()>0,'Gallery exposes actual queued artwork');
        assert.ok(await expanded.locator('[data-ui="gallery-glass-transport"]').evaluate(node=>{const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';}),'Gallery transport is unframed');
      }else if(layout==='junction'){
        // The latest supplied Lyrics screenshot supersedes the historical
        // Junction prototype in this comparison. Measure the actual new
        // reference constraints; keep the old prototype image labelled as such.
        const focus=await expanded.locator('.oto-reference-composition[data-lyrics-focus="true"]').evaluate(node=>{
          const body=node.closest('.oto-reference-body'), bs=getComputedStyle(body), cs=getComputedStyle(node);
          const height=body.clientHeight-parseFloat(bs.paddingTop)-parseFloat(bs.paddingBottom);
          const column=parseFloat(cs.gridTemplateColumns);
          const art=node.querySelector('.oto-reference-cover').getBoundingClientRect();
          const title=node.querySelector('.oto-lyrics-track').getBoundingClientRect();
          const controls=node.querySelector('.oto-lyrics-controls').getBoundingClientRect();
          const sleeve=node.querySelector('.oto-lyrics-sleeve');
          const gap=parseFloat(getComputedStyle(sleeve).rowGap);
          const slot=node.querySelector('.oto-lyrics-sleeve > .oto-reference-art').getBoundingClientRect();
          const sleeveStyle=getComputedStyle(sleeve);
          const sleeveHeight=sleeve.getBoundingClientRect().height-parseFloat(sleeveStyle.paddingTop)-parseFloat(sleeveStyle.paddingBottom)-parseFloat(sleeveStyle.borderTopWidth)-parseFloat(sleeveStyle.borderBottomWidth);
          const rowHeight=parseFloat(sleeveStyle.gridTemplateRows.split(/\s+/)[1]);
          const occupied=controls.height+slot.height+title.height+gap*2;
          return {expected:Math.min(slot.width,slot.height),slotHeight:slot.height,rowHeight,sleeveHeight,occupied,bodyHeight:height,slotWidth:slot.width,expectedSlotWidth:Math.min(column,innerWidth*.33,520),controlsAbove:controls.bottom<=art.top+1,centerDelta:Math.abs(art.x+art.width/2-title.x-title.width/2),titleBelow:title.y>=art.bottom,detailsHidden:node.querySelector('.oto-lyrics-control-content').hidden};
        });
        closeTo(focus.slotHeight,focus.rowHeight,2,'Lyrics artwork fills the actual allocated grid track');
        assert.ok(focus.occupied<=focus.sleeveHeight+2&&focus.sleeveHeight<=Math.min(focus.bodyHeight,720)+2,'lyrics sleeve rows fit within its actual available height');
        assert.ok(focus.detailsHidden,'lyrics details are collapsed in the listening reference');
        assert.ok(focus.slotWidth>0&&focus.slotWidth<=focus.expectedSlotWidth+2,'Lyrics sleeve slot stays inside the available column');
        closeTo(actual.art.width,focus.expected,2,'Lyrics reference sleeve width');
        assert.ok(focus.controlsAbove,'lyrics controls occupy a separate rail above artwork');
        assert.ok(Math.abs(actual.art.width-actual.art.height)<1&&focus.centerDelta<=2&&focus.titleBelow,'square sleeve with centered metadata underneath');
        closeTo(parseFloat(actual.title.fontSize),28,1,'Lyrics reference title size');
        assert.ok(await expanded.locator('.oto-reference-meta .tsugi-track-title').evaluate(node=>{
          const style=getComputedStyle(node);return style.fontFamily.includes('Outfit')&&style.fontWeight==='650';
        }),'Lyrics view uses the approved restrained typography');
        const glass=expanded.locator('[data-ui="junction-glass-desk"]');
        assert.ok(await glass.evaluate(node=>{const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';}),'Junction lyric desk is unframed');
        const desk=await glass.boundingBox();
        assert.ok(desk.x>=actual.art.x+actual.art.width+24&&desk.width>actual.art.width,'lyrics are the primary visual surface');
      }else{
        // M3r.3 changes Nocturne's material and typography, not the approved
        // asymmetric artwork size and column order.
        closeTo(actual.art.width,approved.art.width,2,label+' artwork width');
        closeTo(parseFloat(actual.title.fontSize),72,1,label+' sleeve title size');
        assert.ok(await expanded.locator('.oto-reference-meta .tsugi-track-title').evaluate(node=>{
          const style=getComputedStyle(node);
          return style.fontFamily.includes('Outfit')&&style.fontWeight==='850'&&style.fontStretch==='100%';
        }),label+': shares the approved playlist face and normal width');
        const dock=expanded.locator('[data-ui="native-listening-dock"]');
        assert.ok(await dock.evaluate(node=>{
          const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';
        }),'Nocturne transport is unframed');
        assert.ok(actual.title.x+actual.title.width<=actual.art.x-24,'Nocturne title clears the artwork');
      }
      assert.equal(await expanded.locator('.tsugi-matrix').count(),0,'No visualizer in the reference state');
      assert.equal(await audio.getAttribute('data-audio-request'),request,'layout switch keeps the audio session');
    }
    assert.equal(Object.keys(metrics).length,6,'all six reference states were captured');
    assert.deepEqual(differences,[],'reference geometry discrepancies (all six pairs captured)');
    console.log('Approved Music reference: six paired renders and geometry checks.');
  }catch(error){
    console.error('Music reference playback diagnostic',await page.evaluate(()=>{
      const a=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return a?{time:a.currentTime,duration:a.duration,paused:a.paused,seeking:a.seeking,readyState:a.readyState,error:a.error?.code,seekable:Array.from({length:a.seekable.length},(_,i)=>[a.seekable.start(i),a.seekable.end(i)])}:null;
    }).catch(()=>null));
    if(screenshotDir){
      await mkdir(screenshotDir,{recursive:true});
      await page.screenshot({path:join(screenshotDir,'music-reference-failure-actual.png'),animations:'disabled'}).catch(()=>{});
      await reference.screenshot({path:join(screenshotDir,'music-reference-failure-approved.png'),animations:'disabled'}).catch(()=>{});
    }
    throw error;
  }finally{
    console.log('MUSIC_REFERENCE_GEOMETRY',JSON.stringify(metrics));
    if(screenshotDir&&Object.keys(metrics).length){
      await mkdir(screenshotDir,{recursive:true});
      await writeFile(join(screenshotDir,'music-reference-geometry.json'),JSON.stringify(metrics,null,2));
    }
    await reference.close();
    await page.close();
  }
}
