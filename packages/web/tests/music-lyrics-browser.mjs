import { choosePlayerSetting } from './player-setting-choice-browser.mjs';
// Real Music UI, controlled native-clock events and an original PCM recording.
// Lyrics and recording metadata are original fixtures; no provider is contacted.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:http';

function installLyricsFixture(videoTranscript) {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
  localStorage.setItem('tsugi.landscape.local-only', 'true');
  localStorage.setItem('aiostreams-desktop-music-remember-v1', 'true');
  localStorage.setItem('aiostreams-desktop-music-sources-v1', JSON.stringify([{ id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/' }]));
  const host=window.aiostreamsApp,listeners=new Set(),send=host.send.bind(host),subscribe=host.subscribe.bind(host);
  const state=window.__lyricsFixture={request:'',position:13,duration:188,seeks:[],lyricsRequests:[]};
  host.youtubeMusicLyrics=true;
  host.subscribe=listener=>{listeners.add(listener);const remove=subscribe(listener);return()=>{listeners.delete(listener);remove();};};
  state.emit=(position=state.position,duration=state.duration,status='playing')=>{
    state.position=position;state.duration=duration;
    for(const listener of listeners)listener({type:'music-audio-state',request:state.request,status,position,duration,error:null});
  };
  state.format=(request=state.request,codec='aac')=>{
    for(const listener of listeners)listener({type:'music-audio-format',request,codec,sampleRate:44100,bitrate:128000,channels:2});
  };
  host.send=message=>{
    if(message.type==='youtube-music-request'&&message.operation==='lyrics'){
      const data={videoId:message.value,plain:message.value==='lyricvideo1'?videoTranscript:[]};
      queueMicrotask(()=>{for(const listener of listeners)listener({type:'youtube-music-result',request:message.request,data});});
      return;
    }
    if(message.type==='youtube-music-request'&&['home','search'].includes(message.operation)){
      const data=message.operation==='home'?[]:[['lyricvideo1','Original video','Video','3:08'],['lyricaudio1','Original audio','Song','2:00'],['unisonvid01','Original Unison track','Video','3:08']].map(([id,title,type,duration])=>({musicResponsiveListItemRenderer:{
        playlistItemData:{videoId:id},flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:title}]}}},
          {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:type},{text:' · '},{text:'Original artist',navigationEndpoint:{browseEndpoint:{browseId:'UCoriginal'}}},{text:' · '},{text:duration}]}}}],
      }}));
      queueMicrotask(()=>{for(const listener of listeners)listener({type:'youtube-music-result',request:message.request,data,error:null});});return;
    }
    if(message.type==='music-audio-load'){
      state.request=message.request;state.position=13;state.duration=message.url.includes('lyricaudio1')?0:188;
      window.__readerFixture.nativeRequest=message.request;
      queueMicrotask(()=>state.emit());return;
    }
    if(message.type==='music-audio-control'&&message.request===state.request&&['seek','pause'].includes(message.action)){
      if(message.action==='seek'){state.seeks.push(message.value);queueMicrotask(()=>state.emit(message.value));}
      else queueMicrotask(()=>state.emit(state.position,state.duration,message.value?'paused':'playing'));
      return;
    }
    return send(message);
  };
}

function originalTone() {
  const rate=8000,samples=188*rate,wav=Buffer.alloc(44+samples*2);
  wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(samples*2,40);
  for(let at=0;at<samples;at++)wav.writeInt16LE(Math.round(4000*Math.sin(2*Math.PI*220*at/rate)),44+at*2);
  return wav;
}

export async function verifyMusicLyricsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[],requests=[],unisonRequests=[];page.on('pageerror',error=>errors.push(error.message));
  const source='https://original-lyrics-source.example',media='https://original-lyrics-media.example';
  const wav=originalTone();
  const mediaServer=createServer((request,response)=>{
    const headers={'access-control-allow-origin':'*','content-type':'audio/wav','accept-ranges':'bytes','cache-control':'no-store'};
    const range=/^bytes=(\d+)-(\d*)$/.exec(request.headers.range??'');
    if(range){
      const start=Number(range[1]),end=Math.min(wav.length-1,range[2]?Number(range[2]):wav.length-1);
      if(start>end){response.writeHead(416,{...headers,'content-range':'bytes */'+wav.length});response.end();return;}
      response.writeHead(206,{...headers,'content-length':end-start+1,'content-range':`bytes ${start}-${end}/${wav.length}`});response.end(wav.subarray(start,end+1));return;
    }
    response.writeHead(200,{...headers,'content-length':wav.length});response.end(wav);
  });
  const lrc=['[00:10.00]First original line','[00:20.00]Second original line','[00:30.00]Third original line',
    ...Array.from({length:14},(_,index)=>{
      const seconds=40+index*10;
      return '['+String(Math.floor(seconds/60)).padStart(2,'0')+':'+String(seconds%60).padStart(2,'0')+'.00]Later original line '+(index+1);
    })].join('\n');
  try {
    await new Promise((resolve,reject)=>{mediaServer.once('error',reject);mediaServer.listen(0,'127.0.0.1',resolve);});
    const mediaLoopback='http://127.0.0.1:'+mediaServer.address().port;
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installLyricsFixture.toString()})(${JSON.stringify(lrc.split('\n').map(line=>line.slice(line.indexOf(']')+1)))});`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      const headers={'access-control-allow-origin':'*','access-control-allow-headers':'Lrclib-Client','access-control-allow-methods':'GET, OPTIONS','cache-control':'no-store'};
      if(url.origin===origin||url.origin===mediaLoopback)return route.continue();
      if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
      if(url.hostname==='lrclib.net'){
        requests.push(url.href);const title=url.searchParams.get('track_name');
        if(title==='Original Unison track')return route.fulfill({headers,json:[]});
        if(['Original Eclipse recording','Original plain Eclipse'].includes(title))return route.fulfill({headers,json:[{id:98,trackName:title,
          artistName:'Original artist',albumName:'Original studio',duration:188,plainLyrics:'Only plain text from LRCLIB'}]});
        const row={id:title==='Original audio'?20:10,trackName:title,artistName:'Original artist',albumName:'Original studio',duration:title==='Original audio'?180:188,syncedLyrics:lrc};
        return route.fulfill({headers,json:title==='Original audio'?[{...row,id:19,duration:120,syncedLyrics:'[00:10.00]Wrong catalog timing'},
          row,{...row,id:21,duration:179.7,syncedLyrics:lrc.replace(/\.(?:00)\]/g,'.70]')}]:[row]});
      }
      if(url.hostname==='unison.betterlyrics.org'){
        const id=url.searchParams.get('v');unisonRequests.push(url.href);
        if(url.searchParams.get('isrc')==='ZZTST2600001')return route.fulfill({headers,json:{success:true,data:{
          id:124,videoId:'unisonisrc1',isrc:'ZZ-TST-26-00001',matchedBy:'isrc',format:'ttml',syncType:'linesync',
          submitter:{keyId:'fixture-curator',displayName:'Original curator'},
          lyrics:'<tt xmlns="http://www.w3.org/ns/ttml"><body dur="3:08.000"><div><p begin="0:06.000">First Eclipse line</p><p begin="0:19.000">Second Eclipse line</p></div></body></tt>'}}});
        if(id!=='unisonvid01')return route.fulfill({headers,status:404,json:{success:false}});
        return route.fulfill({headers,json:{success:true,data:{id:123,videoId:id,format:'ttml',syncType:'richsync',
          submitter:{keyId:'fixture-curator',displayName:'Original curator'},
          lyrics:'<tt xmlns="http://www.w3.org/ns/ttml" xmlns:ttm="http://www.w3.org/ns/ttml#metadata"><body dur="3:08.000"><div><p begin="0:10.000" end="0:18.000"><span begin="0:10.000">First</span> Unison line<span ttm:role="x-bg">Not lead</span></p><p begin="0:20.000" end="0:22.000">Second Unison line</p></div></body></tt>'}}});
      }
      if(url.origin===source){
        if(url.pathname==='/manifest.json')return route.fulfill({headers,json:{id:'original.lyrics',name:'Original lyrics source',version:'1',resources:['search','stream']}});
        if(url.pathname==='/search')return route.fulfill({headers,json:{tracks:[
          {id:'lyricvideo1',title:'Original video',artist:'Original artist',album:'Original studio',duration:120},
          {id:'private-eclipse-recording-id',title:'Original Eclipse recording',artist:'Original artist',
            album:'Original studio',duration:120,isrc:'zz-tst-26-00001'},
          {id:'private-plain-eclipse-id',title:'Original plain Eclipse',artist:'Original artist',album:'Original studio',duration:120},
        ]}});
        if(url.pathname.startsWith('/stream/'))return route.fulfill({headers,json:{url:media+'/tone.wav',format:'WAV'}});
      }
      if(url.origin===media&&url.pathname==='/tone.wav')return route.fulfill({status:302,headers:{...headers,location:mediaLoopback+'/tone.wav'}});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('Original');
    await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
    const expanded=music.getByRole('dialog',{name:'Now playing',exact:true});
    const details=()=>expanded.getByRole('button',{name:'Lyrics details',exact:true});
    const revealDetails=async()=>{if(await details().getAttribute('aria-expanded')==='false')await details().click();};
    const play=async title=>{
      await music.locator('[data-ui="music-track-row"]').filter({hasText:title}).click();
      await music.getByRole('button',{name:'Expand player',exact:true}).click();
      await expanded.getByRole('button',{name:'Lyrics',exact:true}).click();
      await revealDetails();
    };
    const close=()=>expanded.getByRole('button',{name:'Minimise player',exact:true}).click();
    const openTiming=()=>expanded.getByRole('button',{name:'Adjust lyrics timing',exact:true}).click();
    const offset=()=>expanded.locator('.tsugi-lyrics-timing output').textContent();
    const unconfirmed=()=>expanded.getByText('This video may have a different intro or edit. Lyric timing is unconfirmed.',{exact:true});
    const alignFirst=async()=>{
      await openTiming();await expanded.getByRole('button',{name:'Match a sung line',exact:true}).click();
      await expanded.getByRole('button',{name:'First original line',exact:true}).click();
      await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First original line'}).waitFor();
    };
    await play('Original video');await unconfirmed().waitFor();
    const firstRequest=await page.evaluate(()=>window.__lyricsFixture.request);
    await page.evaluate(()=>window.__lyricsFixture.format());
    const badges=expanded.locator('[data-ui="lyric-audio-badges"]');
    await badges.getByText('AAC',{exact:true}).waitFor();
    assert.equal(await badges.getByText('AAC',{exact:true}).getAttribute('data-origin'),'decoder');
    assert.equal(await badges.locator('[data-mark="aac"]').count(),1,'AAC includes its original technical glyph');
    await badges.getByText('44.1 kHz',{exact:true}).waitFor();
    assert.ok(await badges.evaluate(node=>node.getBoundingClientRect().top-node.previousElementSibling.getBoundingClientRect().bottom>=19),'lyrics sleeve audio badges are separated from the artist');
    await details().click();
    assert.equal(await details().getAttribute('aria-expanded'),'false');
    assert.equal(await expanded.locator('.oto-lyrics-control-content').isVisible(),false,'lyrics source and timing text are hidden by default');
    const beforeLayoutRequest=await page.evaluate(()=>window.__lyricsFixture.request);
    const chooseLayout=async layout=>{
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      const settings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
      await choosePlayerSetting(settings.getByRole('group', {name:'Player layout',exact:true}), layout);
      await settings.getByRole('button',{name:'Close',exact:true}).click();
      await expanded.locator('[data-ui="tsugi-junction"][data-layout="'+layout+'"]').waitFor();
    };
    await chooseLayout('junction');
    const mascotSetting=async value=>{
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      const settings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
      await choosePlayerSetting(settings.getByRole('combobox',{name:'Listening mascot',exact:true}),value);
      await settings.getByRole('button',{name:'Close',exact:true}).click();
    };
    const companion=expanded.locator('[data-listening-companion]');
    await mascotSetting('builtin');
    assert.equal(await companion.locator('[data-mascot-character="tsugi-ink-cat"]').count(),1,'Music uses the shared character');
    assert.equal(await companion.locator('.book').count(),0,'the book is only a Reader prop');
    for(const view of ['lyrics','queue']){
      if(view==='queue') await expanded.getByRole('button',{name:'Queue desk',exact:true}).click();
      for(const [width,height] of [[2048,1124],[1440,900],[440,800]]){
        await page.setViewportSize({width,height});
        if(width<1000) await companion.waitFor({state:'hidden'});
        else await companion.waitFor();
        const placement=await companion.evaluate(node=>{
          const art=node.closest('.oto-reference-art').querySelector('.tsugi-junction-art');
          const mascot=node.getBoundingClientRect(),cover=art.getBoundingClientRect();
          const ground=node.querySelector('[data-mascot-ground]').getBoundingClientRect();
          const paws=node.querySelector('[data-mascot-paws]').getBoundingClientRect();
          return {width:mascot.width,left:mascot.left,gap:cover.left-mascot.right,
            groundBaseline:cover.bottom-ground.bottom,pawBaseline:cover.bottom-paws.bottom,
            canFocus:node.querySelector('svg').getAttribute('focusable')!=='false',
            ariaHidden:node.getAttribute('aria-hidden')==='true',
            seated:node.querySelector('svg').getAttribute('data-mascot-pose')==='seated'};
        });
        if(width<1000) assert.equal(placement.width,0,view+' compact view keeps its cover, transport and text unobstructed');
        else{
          assert.ok(placement.width>=78&&placement.left>=12&&placement.gap>=23.5&&Math.abs(placement.groundBaseline)<=1&&Math.abs(placement.pawBaseline)<=1,
            view+' mascot sits next to the cover rather than on it: '+JSON.stringify(placement));
          assert.ok(placement.ariaHidden&&!placement.canFocus&&placement.seated,'the seated mascot remains decorative and out of keyboard order');
        }
        if(screenshotDir) await page.screenshot({path:join(screenshotDir,`expanded-music-cat-${view}-${width}.png`),animations:'disabled'});
      }
      await page.setViewportSize({width:1440,height:1000});
    }
    await mascotSetting('off');
    assert.equal(await companion.count(),0,'the expanded music desk still honors the mascot opt-out');
    for(const layout of ['default','junction','nocturne','offcut']){
      await chooseLayout(layout);
      if(layout==='junction'){
        await expanded.getByRole('button',{name:'Queue desk',exact:true}).click();
      }else if(layout==='default'){
        // Selecting the already active layout can retain its current pane.
        const closeLyrics=expanded.getByRole('button',{name:'Close lyrics',exact:true});
        if(await closeLyrics.isVisible())await closeLyrics.click();
      }
      const row=expanded.locator('[data-ui="audio-badges"]');
      await row.getByText('AAC',{exact:true}).waitFor();
      assert.equal(await row.locator('[data-mark="aac"]').count(),1,layout+' uses the same codec icon');
      assert.equal(await row.getByText('AAC',{exact:true}).getAttribute('data-origin'),'decoder');
      const badgeGap=await row.evaluate((node,layout)=>{
        const selector=layout==='default'?'.oto-gallery-controls':layout==='junction'?'.oto-reference-left > .oto-reference-meta-row':layout==='nocturne'?'.oto-reference-copy > .oto-reference-meta':'.oto-offcut-metadata > div > :is(h2,p):last-of-type';
        const prior=node.closest('.oto-reference-composition').querySelector(selector);
        return prior ? node.getBoundingClientRect().top-prior.getBoundingClientRect().bottom : -1;
      },layout);
      assert.ok(badgeGap>=19,layout+' reserves distinct space before audio badges: '+badgeGap);
      const title=expanded.locator('.tsugi-track-title');
      assert.ok(await title.evaluate(node=>{
        const style=getComputedStyle(node);
        return style.fontFamily.startsWith('Outfit')&&style.fontStretch==='100%'&&style.fontWeight==='850';
      }),layout+' uses the exact playlist face, never the retired compressed font');
      assert.equal(await page.evaluate(()=>window.__lyricsFixture.request),beforeLayoutRequest,layout+' preserves the playback request');
    }
    await chooseLayout('default');
    await expanded.getByRole('button',{name:'Lyrics',exact:true}).click();
    assert.equal(await details().getAttribute('aria-expanded'),'false','reopening lyrics starts with details collapsed');
    await revealDetails();
    assert.equal(await expanded.locator('.oto-lyric-line').count(),0,'unconfirmed video timestamps do not highlight or seek automatically');
    const plainScroll=expanded.locator('[data-ui="lyric-scroll"][data-plain-auto-scroll]');
    await expanded.getByRole('button',{name:'Auto-scroll (estimated)',exact:true}).click();
    await page.evaluate(()=>window.__lyricsFixture.emit(94,188,'paused'));
    await page.waitForFunction(()=>{
      const view=document.querySelector('[data-ui="lyric-scroll"][data-estimated-focus="true"]');
      const focus=view?.querySelector('[data-lyric-distance="0"]');
      return focus&&getComputedStyle(focus).filter==='none'&&view.querySelector('[aria-current]')===null;
    });
    await page.waitForFunction(()=>{
      const view=document.querySelector('[data-ui="lyric-scroll"][data-plain-auto-scroll="true"]');
      return view&&view.scrollHeight>view.clientHeight&&Math.abs(view.scrollTop-(view.scrollHeight-view.clientHeight)/2)<=2;
    });
    assert.equal(await plainScroll.locator('[aria-current="true"]').count(),0,'estimated scroll never invents a current sung line');
    await plainScroll.dispatchEvent('wheel',{deltaY:0});
    await expanded.getByRole('button',{name:'Auto-scroll (estimated)',exact:true}).waitFor();
    const beforePlainBrowse=await plainScroll.evaluate(node=>node.scrollTop);
    await page.evaluate(()=>window.__lyricsFixture.emit(13,188,'paused'));
    assert.equal(await plainScroll.evaluate(node=>node.scrollTop),beforePlainBrowse,'manual scrolling suspends estimated follow');
    assert.equal(await plainScroll.getAttribute('data-estimated-focus'),null,'manual browsing clears estimated focus');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-lyrics-estimated-scroll.png'),animations:'disabled'});
    await expanded.getByRole('button',{name:'Follow available timestamps',exact:true}).click();
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First original line'}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__lyricsFixture.seeks),[]);
    await openTiming();
    await expanded.getByRole('button',{name:'Reset timing',exact:true}).click();
    await openTiming();
    await alignFirst();assert.equal(await offset(),'+3.00 s');
    assert.deepEqual(await page.evaluate(()=>window.__lyricsFixture.seeks),[],'matching a sung line never seeks audio');
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second original line'}).click();
    await page.waitForFunction(()=>window.__lyricsFixture.seeks.at(-1)===23);
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Second original line'}).waitFor();
    assert.equal(await expanded.locator('.oto-lyric-line[aria-current="true"] .oto-lyric-time').textContent(),'0:23');
    const activeTime=expanded.locator('.oto-lyric-line[aria-current="true"] .oto-lyric-time');
    const inactiveTime=expanded.locator('.oto-lyric-line:not([aria-current]) .oto-lyric-time').first();
    assert.equal(await activeTime.evaluate(node=>getComputedStyle(node).color),
      await inactiveTime.evaluate(node=>getComputedStyle(node).color),'lyric timestamps do not take the accent color');

    const lyricScroll=expanded.locator('[data-ui="lyric-scroll"]');
    assert.equal(await lyricScroll.locator('.oto-lyric-line').count(),17,'complete transcript is available even before later lines play');
    // Close the editing controls so the acceptance image shows the listening view.
    await openTiming();
    // A native clock update, not a row click, drives the focus transfer.
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.mouse.move(1,1);
    const previousScroll=await lyricScroll.evaluate(node=>node.scrollTop);
    await lyricScroll.evaluate(node=>{
      const scrollTo=node.scrollTo.bind(node);
      window.__lyricScrollCalls=[];
      node.scrollTo=options=>{window.__lyricScrollCalls.push(options);scrollTo(options);};
    });
    const beforeClock=await page.evaluate(()=>window.__lyricsFixture.seeks.length);
    await page.evaluate(()=>window.__lyricsFixture.emit(33,188,'playing'));
    await lyricScroll.locator('[aria-current="true"]').filter({hasText:'Third original line'}).waitFor();
    await page.waitForFunction(()=>{
      const view=document.querySelector('[data-ui="lyric-scroll"]'), line=view?.querySelector('[aria-current="true"]');
      const previous=[...(view?.querySelectorAll('.oto-lyric-line')||[])].find(node=>node.textContent.includes('Second original line'));
      if(!view||!line||!previous)return false;
      const v=view.getBoundingClientRect(),r=line.getBoundingClientRect();
      return Math.abs(r.y+r.height/2-v.y-v.height*.4)<=3
        &&getComputedStyle(line).filter==='none'&&getComputedStyle(line).opacity==='1'
        &&getComputedStyle(previous).filter==='blur(0.9px)'&&Math.abs(Number(getComputedStyle(previous).opacity)-.52)<.02;
    });
    assert.ok(await lyricScroll.evaluate(node=>node.scrollTop)>previousScroll,'automatic scrolling advances with the real audio clock');
    assert.ok(await page.evaluate(()=>window.__lyricScrollCalls.some(call=>call?.behavior==='smooth')),'ordinary adjacent lines glide smoothly');
    assert.equal(await page.evaluate(()=>window.__lyricsFixture.seeks.length),beforeClock,'automatic following never seeks playback');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-lyrics-focus-timed.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'reduce'});
    const seeksBeforeBrowse=await page.evaluate(()=>window.__lyricsFixture.seeks.length);
    await page.evaluate(()=>window.__lyricsFixture.emit(135,188,'paused'));
    await lyricScroll.locator('[aria-current="true"]').filter({hasText:'Later original line 10'}).waitFor();
    await page.waitForFunction(()=>document.querySelector('[data-ui="lyric-scroll"]')?.scrollTop>100);
    await lyricScroll.focus();
    await page.keyboard.press('Home');
    await expanded.getByRole('button',{name:'Return to current line',exact:true}).waitFor();
    assert.equal(await lyricScroll.evaluate(node=>node.scrollTop),0,'manual Home browses the transcript');
    assert.ok(await lyricScroll.locator('.oto-lyric-line').evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).filter==='none'&&getComputedStyle(node).opacity==='1')),'manual browsing restores all lyric text to sharp full opacity');
    await page.evaluate(()=>window.__lyricsFixture.emit(153,188,'paused'));
    await lyricScroll.locator('[aria-current="true"]').filter({hasText:'Later original line 12'}).waitFor();
    assert.equal(await lyricScroll.evaluate(node=>node.scrollTop),0,'manual browsing suppresses automatic scrolling but not active highlighting');
    assert.equal(await page.evaluate(()=>window.__lyricsFixture.seeks.length),seeksBeforeBrowse,'browsing never seeks native audio');
    const beforeReopen=requests.length;
    await close();
    await music.getByRole('button',{name:'Expand player',exact:true}).click();
    await expanded.getByRole('button',{name:'Lyrics',exact:true}).click();
    await revealDetails();
    await expanded.getByRole('button',{name:'Return to current line',exact:true}).waitFor();
    await lyricScroll.locator('[aria-current="true"]').filter({hasText:'Later original line 12'}).waitFor();
    assert.equal(await lyricScroll.evaluate(node=>node.scrollTop),0,'manual browsing position survives player reopening');
    assert.equal(requests.length,beforeReopen,'same recording reuses the successful lyric lookup');
    await openTiming();
    assert.equal(await offset(),'+3.00 s','reopening keeps the timing correction');
    await expanded.getByRole('button',{name:'Return to current line',exact:true}).click();
    await page.waitForFunction(()=>{
      const view=document.querySelector('[data-ui="lyric-scroll"]'), line=view?.querySelector('[aria-current="true"]');
      if(!view||!line||view.scrollTop<=100)return false;
      const a=view.getBoundingClientRect(),b=line.getBoundingClientRect();
      return b.top>=a.top-1&&b.bottom<=a.bottom+1;
    });
    await page.evaluate(()=>window.__lyricsFixture.emit(23,188,'paused'));
    await lyricScroll.locator('[aria-current="true"]').filter({hasText:'Second original line'}).waitFor();
    await expanded.getByRole('button',{name:'Lyrics earlier',exact:true}).click();assert.equal(await offset(),'+2.50 s');
    await expanded.getByRole('button',{name:'Lyrics later',exact:true}).click();assert.equal(await offset(),'+3.00 s');
    await expanded.getByRole('button',{name:'Reset timing',exact:true}).click();await unconfirmed().waitFor();
    assert.equal(await expanded.locator('.oto-lyric-line[aria-current]').count(),0);
    await page.evaluate(()=>window.__lyricsFixture.emit(13));
    await expanded.getByRole('button',{name:'Match a sung line',exact:true}).click();
    await expanded.getByRole('button',{name:'First original line',exact:true}).click();
    assert.equal(await offset(),'+3.00 s');
    const stableRequests=requests.length;
    await page.evaluate(()=>{window.__lyricsFixture.emit(13,188.012);window.__lyricsFixture.emit(13,188.009);});
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First original line'}).waitFor();
    await expanded.getByRole('button',{name:'Lyrics later',exact:true}).click();
    assert.equal(await offset(),'+3.50 s');
    await expanded.getByRole('button',{name:'Lyrics earlier',exact:true}).click();
    assert.equal(await offset(),'+3.00 s','tiny decoder jitter keeps the current correction');
    assert.equal(requests.length,stableRequests,'tiny decoder jitter does not repeat the lookup');
    await close();

    await play('Original audio');
    assert.equal(await badges.getByText('AAC',{exact:true}).count(),0,'new playback clears prior codec metadata');
    await page.evaluate(request=>window.__lyricsFixture.format(request,'aac'),firstRequest);
    assert.equal(await badges.getByText('AAC',{exact:true}).count(),0,'stale native request cannot add a badge');
    await page.evaluate(()=>window.__lyricsFixture.format(undefined,'opus'));
    await badges.getByText('Opus',{exact:true}).waitFor();
    await expanded.getByText('Lyrics found; timing is unconfirmed for this recording.',{exact:true}).waitFor();
    assert.equal(await expanded.locator('.oto-lyric-line').count(),0,'playing with unknown media duration never synchronizes the catalog estimate');
    await page.evaluate(()=>window.__lyricsFixture.emit(13,180));
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First original line'}).waitFor();
    assert.equal(await expanded.getByText('Wrong catalog timing',{exact:true}).count(),0,'actual native duration outranks stale catalog duration');
    await openTiming();assert.equal(await offset(),'0.00 s','another selected track starts without the prior correction');
    await page.evaluate(()=>window.__lyricsFixture.emit(25,180,'paused'));
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Second original line'}).waitFor();
    await close();await play('Original video');
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First original line'}).waitFor();
    await openTiming();assert.equal(await offset(),'+3.00 s','the exact recording retains its session adjustment');
    await page.evaluate(()=>window.__lyricsFixture.emit(13,190));await unconfirmed().waitFor();
    await openTiming();assert.equal(await offset(),'0.00 s','changed media duration invalidates the correction');
    await close();

    await play('Original Unison track');
    const credit=expanded.locator('[data-ui="unison-lyrics-credit"]');
    await credit.getByRole('link',{name:'Lyrics from Unison'}).waitFor();
    assert.equal(await credit.getByRole('link',{name:'Lyrics from Unison'}).getAttribute('href'),'https://unison.betterlyrics.org/song/unisonvid01');
    assert.equal(await credit.getByRole('link',{name:'Original curator'}).getAttribute('href'),'https://unison.betterlyrics.org/curator/fixture-curator');
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'First Unison line'}).waitFor();
    assert.equal(await expanded.getByText('Not lead',{exact:false}).count(),0);
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second Unison line'}).click();
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Second Unison line'}).waitFor();
    assert.equal(await page.evaluate(()=>window.__lyricsFixture.seeks.at(-1)),20);
    assert.deepEqual(unisonRequests.filter(url=>url.includes('unisonvid01')),['https://unison.betterlyrics.org/lyrics?v=unisonvid01']);
    await page.setViewportSize({width:390,height:844});
    assert.ok(await credit.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'linked credit fits narrow player');
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'music-unison-lyrics.png'),animations:'disabled'});}
    await page.setViewportSize({width:1440,height:1000});
    await close();

    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    const sources=music.getByRole('dialog',{name:'Music sources',exact:true});
    await sources.getByRole('textbox',{name:'Eclipse addon manifest URL'}).fill(source+'/manifest.json');
    await sources.getByRole('button',{name:'Connect',exact:true}).click();await sources.waitFor({state:'hidden'});
    // Adding an addon does not replace the remembered search catalogue.
    const sourceFilter=music.getByRole('combobox',{name:'Search source',exact:true});
    await sourceFilter.waitFor();
    assert.equal(await sourceFilter.getAttribute('title'),'YouTube Music');
    const query='Original Eclipse fixture';
    const search=music.getByRole('textbox',{name:'Search music',exact:true});
    await search.fill(query);
    await sourceFilter.click();
    const popup=page.getByRole('listbox');
    await popup.getByRole('option',{name:'Original lyrics source',exact:true}).click();
    await popup.waitFor({state:'hidden'});
    assert.equal(await sourceFilter.getAttribute('title'),'Original lyrics source');
    assert.equal(await search.inputValue(),query);
    await Promise.all([
      page.waitForRequest(request=>{const target=new URL(request.url());return target.origin===source&&target.pathname==='/search'&&target.searchParams.get('q')===query;}),
      music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click(),
    ]);
    await play('Original Eclipse recording');
    await credit.getByRole('link',{name:'Lyrics from Unison'}).waitFor();
    assert.equal(await credit.getByRole('link',{name:'Lyrics from Unison'}).getAttribute('href'),
      'https://unison.betterlyrics.org/song/unisonisrc1');
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second Eclipse line'}).click();
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Second Eclipse line'}).waitFor();
    await page.waitForFunction(()=>Math.abs(document.querySelector('audio[data-ui="tsugi-audio-engine"]').currentTime-19)<.01);
    assert.deepEqual(unisonRequests.filter(url=>url.includes('isrc=')), ['https://unison.betterlyrics.org/lyrics?isrc=ZZTST2600001']);
    await close();
    await play('Original plain Eclipse');
    await expanded.getByText('Plain lyrics · No timing found for this recording',{exact:true}).waitFor();
    assert.equal(await expanded.locator('.oto-lyric-line[aria-current]').count(),0);
    await close();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Original video'}).click();
    await page.waitForFunction(()=>{const audio=document.querySelector('audio[data-ui="tsugi-audio-engine"]');return audio?.duration===188&&!audio.paused;});
    await music.getByRole('button',{name:'Expand player',exact:true}).click();
    await expanded.getByRole('button',{name:'Lyrics',exact:true}).click();
    await revealDetails();
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second original line'}).waitFor();
    await badges.getByText('WAV',{exact:true}).waitFor();
    assert.equal(await badges.getByText('WAV',{exact:true}).getAttribute('data-origin'),'provider');
    assert.equal(await badges.getByText('Opus',{exact:true}).count(),0,'browser stream replaces native badges');
    await openTiming();assert.equal(await offset(),'0.00 s','same track ID on a different source has no inherited correction');
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second original line'}).click();
    await page.waitForFunction(()=>{const audio=document.querySelector('audio[data-ui="tsugi-audio-engine"]');return audio?.paused&&Math.abs(audio.currentTime-20)<.01;});
    await expanded.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Second original line'}).waitFor();
    await expanded.getByRole('button',{name:'Lyrics later',exact:true}).click();
    await expanded.locator('.oto-lyric-line').filter({hasText:'Second original line'}).click();
    await page.waitForFunction(()=>Math.abs(document.querySelector('audio[data-ui="tsugi-audio-engine"]').currentTime-20.5)<.01);
    await page.setViewportSize({width:390,height:844});
    await expanded.locator('.tsugi-lyrics-timing').scrollIntoViewIfNeeded();
    assert.equal(await expanded.locator('.tsugi-lyrics-timing').evaluate(node=>node.scrollWidth<=node.clientWidth+1),true,'timing controls fit narrow screens');
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'music-lyrics-timing.png'),animations:'disabled'});}
    await page.setViewportSize({width:1440,height:1000});
    const playingMedia=page.locator('[data-ui="tsugi-audio-engine"]');
    const playbackRequest=await playingMedia.getAttribute('data-audio-request');
    const playbackPosition=await playingMedia.evaluate(node=>node.currentTime);
    await chooseLayout('offcut');
    const offcut=expanded.locator('[data-layout="offcut"]');
    const lyricsTrigger=offcut.getByRole('button',{name:'Lyrics',exact:true});
    await lyricsTrigger.press('Enter');
    const closeLyrics=offcut.getByRole('button',{name:'Close lyrics',exact:true});
    assert.ok(await closeLyrics.evaluate(node=>document.activeElement===node),'Offcut focuses its lyrics close control');
    await page.keyboard.press('Tab');
    assert.ok(await details().evaluate(node=>document.activeElement===node),'Lyrics details follows Close in keyboard order');
    const offcutBadges=offcut.locator('[data-ui="lyric-audio-badges"]');
    const wavBadge=offcutBadges.getByText('WAV',{exact:true});
    await wavBadge.waitFor();
    assert.equal(await wavBadge.getAttribute('data-origin'),'provider','reported codec stays present and is not promoted to decoder-verified');
    assert.equal(await offcutBadges.getByText('Provider-reported',{exact:true}).count(),0);
    assert.equal(await offcutBadges.getAttribute('aria-label'),'Contains provider-reported audio details');
    const measure=()=>offcut.evaluate(node=>{
      const rect=selector=>node.querySelector(selector).getBoundingClientRect();
      const art=rect('.oto-reference-cover'),close=rect('.oto-lyrics-focus-actions .oto-reference-icon'),details=rect('.oto-lyric-details-toggle');
      return {delta:close.left-art.left,closeWidth:close.width,closeHeight:close.height,detailsRight:details.right,
        gap:details.left-close.right,centerDelta:(details.top+details.bottom-close.top-close.bottom)/2};
    });
    for(const [width,height] of [[1904,1076],[1440,680],[440,900],[390,844]]){
      await page.setViewportSize({width,height});
      for(const open of [false,true]){
        if(open){
          if(width>620)await details().press('Enter');
          else{
            await details().hover();
            await details().click();
          }
        }
        assert.equal(await details().getAttribute('aria-expanded'),String(open));
        await page.waitForFunction(()=>{
          const actions=document.querySelector('[data-layout="offcut"] .oto-lyrics-focus-actions');
          const cover=document.querySelector('[data-layout="offcut"] .oto-reference-cover');
          return actions&&cover&&Math.abs(actions.firstElementChild.getBoundingClientRect().left-cover.getBoundingClientRect().left)<=1;
        },null,{timeout:4000});
        const placement=await measure();
        assert.ok(Math.abs(placement.delta)<=1&&placement.closeWidth>=40&&placement.closeHeight>=40&&
          placement.detailsRight<=width&&placement.gap>=8&&Math.abs(placement.centerDelta)<=1,
          'Offcut lyrics controls align to the sleeve and keep their targets: '+JSON.stringify(placement));
        if(!open&&screenshotDir)await page.screenshot({path:join(screenshotDir,'music-listening-room-'+width+'.png'),animations:'disabled'});
        if(open)await details().press('Enter');
      }
    }
    await closeLyrics.press('Escape');
    assert.ok(await lyricsTrigger.evaluate(node=>document.activeElement===node),'Escape closes Offcut lyrics and restores the trigger');
    assert.equal(await playingMedia.getAttribute('data-audio-request'),playbackRequest,
      'Offcut lyrics layout and controls retain the active playback request');
    assert.ok(await playingMedia.evaluate((node,position)=>node.paused&&Math.abs(node.currentTime-position)<.05,playbackPosition),
      'Offcut lyrics controls leave paused playback at its original time');
    await page.setViewportSize({width:1440,height:1000});
    await chooseLayout('default');
    const beforeStudio=requests.length;
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    const settings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
    const template={schemaVersion:4,formFactor:'desktop',name:'Original lyrics stage',layers:[
      {id:'title',kind:'songTitle',visible:true,transform:{x:.5,y:.12,width:.7,height:.1}},
      {id:'lyrics',kind:'lyricsInline',visible:true,transform:{x:.5,y:.45,width:.7,height:.4}},
    ]};
    await settings.locator('input[accept=".eclipseplayer,application/json"]').setInputFiles({name:'original-lyrics.eclipseplayer',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template))});
    const studio=page.locator('[data-ui="tsugi-studio-viewport"]');
    await studio.getByRole('button',{name:'Show lyrics',exact:true}).click();
    await studio.getByRole('button',{name:'Adjust lyrics timing',exact:true}).click();
    const studioTiming=studio.getByRole('complementary',{name:'Lyrics timing',exact:true});
    assert.equal(await studioTiming.locator('output').textContent(),'+0.50 s','imported Studio uses the same exact-recording correction');
    assert.equal(requests.length,beforeStudio,'same addon recording retains its lyric transcript across layouts');
    await studioTiming.getByRole('button',{name:'Lyrics later',exact:true}).click();
    await studioTiming.locator('.oto-lyric-line').filter({hasText:'Third original line'}).click();
    await page.waitForFunction(()=>Math.abs(document.querySelector('audio[data-ui="tsugi-audio-engine"]').currentTime-31)<.01);
    await studioTiming.locator('.oto-lyric-line[aria-current="true"]').filter({hasText:'Third original line'}).waitFor();
    assert.ok(requests.length>=5);assert.ok(requests.every(url=>!url.includes('lyricvideo1')&&!url.includes('source.example')),'lookup transmits only public title/artist metadata');
    assert.deepEqual(errors,[]);
    console.log('PASS: Lyrics rank actual duration, keep video timing unconfirmed, align without seeking, correct native/browser/Studio seek and highlight, reset and isolate session offsets, and fit narrow controls');
  } finally { await page.close();mediaServer.closeAllConnections();await new Promise(resolve=>mediaServer.close(resolve)); }
}
