import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { join } from 'node:path';
import { mkdir } from 'node:fs/promises';
import { epubFixture } from './ebook-fixtures.mjs';

const PARAGRAPH = 'The floor creaked softly as Mira stepped into the room. Beyond the door, someone was already waiting.';
const waitFor = async (probe, predicate, description) => {
  const end = Date.now()+12000;
  for(let value;Date.now()<end;){
    value=await probe();
    if(predicate(value))return value;
    await new Promise(resolve=>setTimeout(resolve,30));
  }
  assert.fail(description);
};

export async function verifyNarrationFollowBrowser(options) {
  await verifyNarrationTransportBrowser(options);
  await verifyNarrationContinuityBrowser(options);
  await verifyPocketReaderBrowser({...options,format:'epub',followFlow:'paginated'});
  await verifyPocketReaderBrowser({...options,format:'epub',followFlow:'scrolled'});
  await verifyPocketReaderBrowser({...options,format:'novel',followFlow:'scrolled'});
}

export async function verifyNarrationContinuityBrowser(options) {
  for(const width of [2048,480])await verifyPocketReaderBrowser({
    ...options,format:'novel',extra:false,continuityWidth:width,
  });
}

export async function verifyNarrationTransportBrowser(options) {
  for(const format of ['epub','novel'])await verifyPocketReaderBrowser({...options,format,followFlow:'scrolled',transport:true,extra:false});
}

export async function verifyPocketReaderBrowser({browser,origin,installDesktopFixture,screenshotDir,format='epub',rate=1,extra=true,followFlow,transport=false,naturalSeams=false,continuityWidth}) {
  const page=await browser.newPage({viewport:{width:continuityWidth??1440,height:continuityWidth===2048?1124:continuityWidth?780:followFlow?505:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(25_000);
  const localBookOrigin=origin.replace('127.0.0.1','localhost');
  const pack=followFlow||continuityWidth?undefined:process.env.TSUGI_TEST_POCKET_CLI;
  const blocksCount=continuityWidth?3:followFlow?22:6;
  if(naturalSeams)assert.ok(pack,'natural seam validation requires a pinned local Pocket pack');
  const liveChildren=new Map();
  const msgs=[];
  let installed=Boolean(continuityWidth), extended=false, renders=0;
  let releaseLateParagraph;
  const delayedParagraph=new Promise(resolve=>{releaseLateParagraph=resolve;});
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.exposeBinding('__testPocketCall', async (_, msg)=>{
      msgs.push({id:msg.request,kind:msg.action.kind,voice:msg.action.voice,text:msg.action.text});
      const {action,request}=msg;
      if(action.kind==='status')return {supported:true,installed,extra:extended,expanded:extended};
      if(action.kind==='install'){installed=true;return {installed};}
      if(action.kind==='install-extra'){assert.ok(installed);extended=true;return {extra:true};}
      if(action.kind==='remove'){installed=false;extended=false;return {installed};}
      if(action.kind==='cancel'){
        liveChildren.get(action.target)?.kill();
        return {accepted:true};
      }
      assert.equal(action.kind,'render');
      assert.ok(installed && (['eve','michael'].includes(action.voice) || extended && ['jane','mary','george','anna','charles','paul','bill-boerst','javert','marius'].includes(action.voice)));
      assert.ok(action.text.length<=320);
      renders++;
      if(!pack){
        if(continuityWidth&&renders===2)await delayedParagraph;
        // Vary by paragraph so the analysis can verify real buffer boundaries.
        await new Promise(resolve=>setTimeout(resolve,followFlow?8:renders===2?1100:45));
        const count=continuityWidth?Math.round(24000*(renders===1?3.4:1.2)):followFlow?24000:24000*4;
        const pcm=Buffer.alloc(count*2);
        for(let i=0;i<count;i++){
          // Match Pocket's hard digital-zero reset 20 ms *inside* the played
          // buffer. Both outer endpoints already passed with the old taper.
          if(transport&&(i<360||i>=count-1040))continue;
          pcm.writeInt16LE(Math.round(1800*Math.sin(i/15)+(transport?2600:0)),i*2);
        }
        return {pcm:pcm.toString('base64')};
      }
      return await new Promise((resolve,reject)=>{
        const child=spawn(join(pack,process.platform==='win32'?'pocket-tts.exe':'pocket-tts'),
          ['generate','--quiet','--text','-','--output-path','-','--config','config.yaml','--voice',action.voice.replace('-','_')+'.safetensors'],
          {cwd:pack,env:{...process.env,RAYON_NUM_THREADS:'2',HF_HUB_OFFLINE:'1',HTTPS_PROXY:'http://127.0.0.1:1'},stdio:['pipe','pipe','ignore']});
        liveChildren.set(request,child);
        const chunks=[];
        const timer=setTimeout(()=>child.kill(),16000);
        child.stdin.on('error',()=>{});
        child.on('error',reject);
        child.stdout.on('data',data=>chunks.push(data));
        child.on('close',status=>{
          clearTimeout(timer);
          liveChildren.delete(request);
          if(status!==0)return reject(Error('cancelled'));
          const wav=Buffer.concat(chunks);
          if(wav.length<=44||wav.toString('ascii',36,40)!=='data')return reject(Error('bad-audio'));
          resolve({pcm:wav.subarray(44).toString('base64')});
        });
        child.stdin.end(action.text);
      });
    });
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-startup-area-v1','"read"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      window.__readerFixture.installed=true;
      const native=window.aiostreamsApp;
      const observers=new Set();
      window.__pocketReadingPresence=[];
      window.aiostreamsApp={...native,readerPocket:true,novelSources:true,
        subscribe(fn){
          const stop=native.subscribe(fn);observers.add(fn);
          return ()=>{observers.delete(fn);stop();};
        },
        send(msg){
          if(msg.type==='presence')window.__pocketReadingPresence.push(msg.presence);
          if(msg.type!=='reader-pocket-request')return native.send(msg);
          const reply=(data,error)=>{for(const observer of observers)observer({type:'reader-pocket-result',request:msg.request,data,error});};
          window.__testPocketCall(msg).then(data=>reply(data,null),()=>reply(null,'cancelled'));
        }
      };
      window.__pocketAudio={starts:[],system:0,closes:0};
      let context,gain;
      const buffers=[];
      window.__pocketClock=()=>({time:context?.currentTime??0,state:context?.state??'none',gain:gain?.gain.value??null});
      const close=AudioContext.prototype.close;
      AudioContext.prototype.close=function(){window.__pocketAudio.closes++;return close.call(this);};
      const makeGain=AudioContext.prototype.createGain;
      AudioContext.prototype.createGain=function(){context=this;gain=makeGain.call(this);return gain;};
      Object.defineProperty(speechSynthesis,'speak',{value:()=>{window.__pocketAudio.system++;}});
      const actual=AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource=function(){
        const source=actual.call(this),start=source.start.bind(source);
        source.start=(when,...rest)=>{
          if(source.buffer?.sampleRate===24000){
            const samples=source.buffer.getChannelData(0);
            if(buffers.length<4)buffers.push(source.buffer);
            window.__pocketAudio.starts.push({when,now:this.currentTime,duration:source.buffer.duration,
              leading:samples[0],trailing:samples.at(-1),interior:samples[720]});
          }
          return start(when,...rest);
        };
        return source;
      };
      window.__pocketSeams=async()=>{
        const rows=window.__pocketAudio.starts.slice(0,4);
        const offline=new OfflineAudioContext(1,Math.ceil((rows.at(-1).when+rows.at(-1).duration-rows[0].when+.04)*48000),48000);
        for(let i=0;i<rows.length;i++){
          const clip=offline.createBufferSource();
          clip.buffer=buffers[i];
          clip.connect(offline.destination);
          clip.start(rows[i].when-rows[0].when);
        }
        const mixed=(await offline.startRendering()).getChannelData(0);
        const peakStep=(from,until)=>{
          let peak=0;
          for(let i=Math.max(1,Math.floor(from*48000));i<Math.ceil(until*48000);i++)peak=Math.max(peak,Math.abs(mixed[i]-mixed[i-1]));
          return peak;
        };
        return rows.slice(1).map((current,i)=>{
          const previous=rows[i], onset=current.when-rows[0].when+.015;
          const reset=previous.when-rows[0].when+previous.duration-.02;
          return {onset:peakStep(onset-.002,onset+.006),reset:peakStep(reset-.006,reset+.002)};
        });
      };
    }.toString()})();`});
    await page.route('**/*',route=>{
      const target=new URL(route.request().url());
      return target.origin===origin||target.origin===localBookOrigin&&target.pathname.startsWith('/tsugi-books/')?route.continue():route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const read=page.locator('[data-page="read"]');
    const books=page.locator('[data-page="books"]');
    let reader, back;
    if(format==='epub'){
      await read.getByRole('button',{name:'Books',exact:true}).click();
      await books.getByLabel('Choose ebook files').setInputFiles({
        name:'Pocket narration.epub',mimeType:'application/epub+zip',buffer:epubFixture({title:'Pocket narration',speechBlocks:blocksCount}),
      });
      await books.locator('.tsugi-manga-card').filter({hasText:'Pocket narration'}).click();
      await books.getByRole('button',{name:/^(Read book|Resume reading)$/}).click();
      reader=books.locator('[data-ui="tsugi-book-reader"]');
      back=reader.getByRole('complementary',{name:'Book navigation'}).getByRole('button',{name:'Chapter two',exact:true});
    } else {
      await page.evaluate(async ({paragraph,blocksCount,transport})=>{
        const blocks=Array.from({length:blocksCount},(_,i)=>transport&&i>8&&i%3===0?'❖ ❖ ❖':'Paragraph '+(i+1)+'. '+paragraph);
        const source={sourceKey:'pocket-proof',sourceOrigin:'https://fiction.example.org',digest:'b'.repeat(64),name:'Fixture Fiction'};
        const db=await new Promise((resolve,reject)=>{
          const request=indexedDB.open('tsugi-lnreader-offline-v1');
          request.onupgradeneeded=()=>{request.result.createObjectStore('chapters',{keyPath:'id'});request.result.createObjectStore('text');};
          request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
        });
        const novel={name:'Pocket narration',path:'/novel/proof'};
        const chapter={name:'The window',path:'/chapter/first'};
        const id=JSON.stringify([source.sourceKey,source.digest,source.sourceOrigin+novel.path,source.sourceOrigin+chapter.path]);
        const row={id,source,novel,chapter,bytes:new TextEncoder().encode(JSON.stringify(blocks)).length,savedAt:2,paragraph:0};
        await new Promise((resolve,reject)=>{
          const tr=db.transaction(['chapters','text'],'readwrite');
          tr.objectStore('chapters').put(row);
          tr.objectStore('text').put(blocks,id);
          tr.oncomplete=resolve;tr.onabort=reject;
        });
        db.close();
      },{paragraph:PARAGRAPH,blocksCount,transport});
      await read.getByRole('button',{name:'Light Novels',exact:true}).click();
      const shelf=books.locator('[data-ui="tsugi-light-novels"]');
      await shelf.getByRole('navigation',{name:'Light Novels views'}).getByRole('button',{name:'Downloads',exact:true}).click();
      await shelf.getByRole('button',{name:'Read offline',exact:true}).click();
      reader=shelf.locator('[data-ui="reader-desk"]');
      back=reader.getByRole('button',{name:'Back to downloads',exact:true});
      await page.waitForFunction(()=>window.__pocketReadingPresence.at(-1)?.media==='books');
      const readingPresence=await page.evaluate(()=>window.__pocketReadingPresence.at(-1));
      assert.equal(readingPresence.title,'Reading a light novel');
      assert.equal(readingPresence.lightNovel,true,'active Light Novel reading selects only the built-in Discord artwork');
      assert.equal(readingPresence.subtitle,null);
      assert.equal(readingPresence.artwork,undefined,'the extension cannot supply a private artwork URL');
    }
    const prefs=reader.getByRole('complementary',{name:'Reader settings'});
    const engine=()=>page.frames().find(frame=>frame.url().startsWith(localBookOrigin+'/tsugi-books/'));
    if(continuityWidth){
      // Start from the footer button marked in the Windows report, not Settings.
      // At desktop size keep the Type pane open, as in the actual report.
      const settings=reader.getByRole('button',{name:'Reading settings for this chapter',exact:true});
      if(await settings.getAttribute('aria-expanded')!=='true')await settings.click();
      await prefs.getByRole('button',{name:'Audio',exact:true}).click();
      await prefs.getByRole('combobox',{name:'Voice',exact:true}).waitFor();
      if(continuityWidth===2048)await prefs.getByRole('button',{name:'Type',exact:true}).click();
      else await prefs.getByRole('button',{name:'Done',exact:true}).click();
      const footer=reader.locator('.rd-footer');
      const transport=footer.locator('[data-ui="reader-narration-transport"]');
      await footer.getByRole('button',{name:'Read chapter aloud',exact:true}).click();
      const active=reader.locator('[data-paragraph][data-novel-speaking]');
      await active.filter({hasText:'Paragraph 1.'}).waitFor();
      await page.waitForFunction(()=>{
        const first=window.__pocketAudio.starts[0];
        return first&&window.__pocketClock().time>first.when+first.duration+.18 || window.__pocketAudio.closes>0;
      });
      assert.equal(await transport.getAttribute('data-state'),'playing','the first paragraph ending does not cancel the chapter while Pocket is still generating');
      assert.equal(await page.evaluate(()=>window.__pocketAudio.closes),0,'an empty queue does not tear down the audio context');
      assert.deepEqual(msgs.filter(row=>row.kind==='render').map(row=>row.text.match(/^Paragraph \d+/u)?.[0]),['Paragraph 1','Paragraph 2']);
      if(continuityWidth===2048){
        // The repro is one click: restore the stalled native reply, not the UI.
        releaseLateParagraph();
      }else{
        // Pausing while waiting must not drop or restart the pending paragraph.
        await transport.focus();
        await page.keyboard.press('Space');
        await page.waitForFunction(()=>window.__pocketClock().state==='suspended');
        const pausedAt=await page.evaluate(()=>window.__pocketClock().time);
        releaseLateParagraph();
        await page.waitForFunction(()=>window.__pocketAudio.starts.length===3);
        assert.equal(await page.evaluate(()=>window.__pocketClock().time),pausedAt);
        await footer.getByRole('button',{name:'Resume reading aloud',exact:true}).focus();
        await page.keyboard.press('Enter');
      }
      await active.filter({hasText:'Paragraph 2.'}).waitFor();
      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await page.screenshot({path:join(screenshotDir,`novel-narration-continuity-${continuityWidth}.png`)});
      }
      await active.filter({hasText:'Paragraph 3.'}).waitFor();
      await footer.getByRole('button',{name:'Read chapter aloud',exact:true}).waitFor();
      const clips=await page.evaluate(()=>window.__pocketAudio.starts);
      assert.equal(clips.length,3,'each synthesized paragraph was scheduled exactly once');
      assert.ok(clips[1].when>=clips[1].now&&clips[1].when-clips[1].now<.08,'the late clip is scheduled promptly without starting in the past');
      assert.deepEqual(msgs.filter(row=>row.kind==='render').map(row=>row.text.match(/^Paragraph \d+/u)?.[0]),['Paragraph 1','Paragraph 2','Paragraph 3']);
      assert.equal(msgs.filter(row=>row.kind==='cancel').length,0,'normal chapter completion never cancels native synthesis');
      assert.equal(await reader.getByText(/^Pocket could not keep up/).count(),0);
      assert.deepEqual(errors,[]);
      console.log(`PASS: Light Novel footer continued all three paragraphs after a forced audio underrun at ${continuityWidth}px (${continuityWidth===2048?'one click':'keyboard pause/resume'}) with audible highlights.`);
      return;
    }
    if(followFlow==='scrolled'&&format==='epub'){
      await prefs.getByRole('button',{name:'Layout',exact:true}).click();
      await prefs.getByRole('combobox',{name:'Page layout',exact:true}).selectOption('scrolled');
      await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.scrolled);
    }
    await prefs.getByRole('button',{name:'Audio',exact:true}).click();
    assert.equal(msgs.filter(row=>row.kind==='install').length,0,'opening Audio never downloads');
    await prefs.getByRole('button',{name:'Download Pocket voices',exact:true}).click();
    const voices=prefs.getByRole('combobox',{name:'Voice',exact:true});
    await voices.locator('option[value="pocket:eve"]').waitFor({state:'attached'});
    assert.deepEqual(await voices.locator('option').allTextContents(),['Eve','Michael']);
    if(extra){
      await prefs.getByRole('button',{name:'Download 9 more voices',exact:true}).click();
      await voices.locator('option[value="pocket:paul"]').waitFor({state:'attached'});
      assert.equal(msgs.filter(row=>row.kind==='install').length,1,'extra voices do not re-install Pocket');
      assert.deepEqual(await voices.locator('option').allTextContents(),['Eve','Jane','Mary','Michael','George','Bill','Anna','Charles','Paul','Javert','Marius']);
    }
    const selected=extra?(rate===2?'pocket:paul':'pocket:jane'):(rate===2?'pocket:michael':'pocket:eve');
    await voices.selectOption(selected);
    await prefs.getByRole('slider',{name:'Reading speed',exact:true}).fill(String(rate));
    if(screenshotDir&&!followFlow){
      await mkdir(screenshotDir,{recursive:true});
      await page.screenshot({path:join(screenshotDir,`pocket-${format}-${rate}x-1440.png`)});
      await page.setViewportSize({width:390,height:900});
      const settings=reader.getByRole('button',{name:format==='epub'?'Reading settings':'Reading settings for this chapter',exact:true});
      if(await settings.getAttribute('aria-expanded')!=='true')await settings.click();
      await prefs.getByRole('button',{name:'Audio',exact:true}).click();
      await page.screenshot({path:join(screenshotDir,`pocket-${format}-${rate}x-390.png`)});
      assert.ok(await prefs.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Audio settings fit without horizontal overflow');
      await page.setViewportSize({width:1440,height:950});
      if(await settings.getAttribute('aria-expanded')!=='true')await settings.click();
      await prefs.getByRole('button',{name:'Audio',exact:true}).click();
    }
    const play=prefs.getByRole('button',{name:'Read aloud',exact:true});
    if(transport){
      const volume=prefs.getByRole('slider',{name:'Narration volume',exact:true});
      assert.equal(await volume.inputValue(),'100');
      if(format==='epub'){
        await engine().evaluate(async()=>{
          const view=document.querySelector('foliate-view');
          const contents=view.renderer.getContents().find(entry=>entry.index===0);
          await view.renderer.scrollToAnchor(contents.doc.body.querySelectorAll('p')[7],false,false);
        });
        await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.containerPosition>100);
      }else{
        await reader.getByRole('region',{name:'Chapter text',exact:true}).evaluate(frame=>{
          const row=frame.querySelector('[data-paragraph="7"]');
          frame.scrollTop+=row.getBoundingClientRect().top-frame.getBoundingClientRect().top;
        });
      }
      await play.click();
      await page.waitForFunction(()=>window.__pocketClock().state==='running'&&window.__pocketClock().time>.22&&window.__pocketAudio.starts.length>=4);
      const first=msgs.find(row=>row.kind==='render')?.text;
      assert.match(first??'',/^Paragraph (?:[5-9]|1\d)\./,'a fresh request starts at the visible reading position, not at the top');
      await prefs.getByRole('button',{name:'Pause reading',exact:true}).click();
      await page.waitForFunction(()=>window.__pocketClock().state==='suspended');
      const paused=await page.evaluate(()=>({clock:window.__pocketClock(),closes:window.__pocketAudio.closes}));
      const queued=await page.evaluate(()=>window.__pocketAudio.starts.map(row=>row.when));
      await page.waitForTimeout(360);
      assert.deepEqual(await page.evaluate(()=>window.__pocketClock().time),paused.clock.time,'pause freezes the actual audio clock');
      await volume.fill('30');
      assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-reader-narration-volume-v1')),'0.3');
      await prefs.getByRole('button',{name:'Resume reading',exact:true}).click();
      await page.waitForFunction(before=>window.__pocketClock().time>before+.1&&Math.abs(window.__pocketClock().gain-.3)<.03,paused.clock.time);
      assert.equal(await page.evaluate(()=>window.__pocketAudio.closes),paused.closes,'pause and resume keep the same audio context');
      assert.deepEqual(await page.evaluate(n=>window.__pocketAudio.starts.slice(0,n).map(row=>row.when),queued.length),queued,
        'resume keeps the original playback schedule');
      assert.equal(msgs.filter(row=>row.kind==='render'&&row.text===first).length,1,'resume never requests the first spoken passage again');
      await volume.fill('0');
      await page.waitForFunction(()=>window.__pocketClock().gain<.01);
      await volume.fill('65');
      await page.waitForFunction(()=>Math.abs(window.__pocketClock().gain-.65)<.03);
      const clips=await page.evaluate(()=>window.__pocketAudio.starts);
      assert.ok(clips.every(clip=>clip.leading===0&&clip.trailing===0&&clip.interior>.03),'nonzero source edges are tapered to silence without flattening the voice');
      for(let index=1;index<clips.length;index++)assert.ok(clips[index].when-(clips[index-1].when+clips[index-1].duration)<=.145,'de-clicking does not pad the normal gap');

      const seams=await page.evaluate(()=>window.__pocketSeams());
      assert.equal(seams.length,3,'measure three successive seams in a 48 kHz rendered mix');
      assert.ok(seams.every(seam=>seam.onset<.002&&seam.reset<.002),JSON.stringify(seams));
      if(format==='novel')assert.ok(msgs.filter(row=>row.kind==='render').every(row=>/[\p{L}\p{N}]/u.test(row.text)));
      console.log(`POCKET_SEAMS ${format}: ${JSON.stringify(seams)}`);

      await page.setViewportSize({width:480,height:780});
      const settings=reader.getByRole('button',{name:format==='epub'?'Reading settings':'Reading settings for this chapter',exact:true});
      if(await settings.getAttribute('aria-expanded')!=='true')await settings.click();
      await prefs.getByRole('button',{name:'Audio',exact:true}).click();
      assert.equal(await volume.inputValue(),'65');
      await volume.focus();
      await page.keyboard.press('ArrowRight');
      assert.equal(await volume.inputValue(),'66','narration volume responds to the keyboard');
      assert.ok(await prefs.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'voice and volume settings fit the compact drawer');
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await volume.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,`pocket-${format}-volume-480.png`)});}
      await prefs.getByRole('button',{name:'Done',exact:true}).click();
      const footer=reader.locator('.rd-footer');
      const pause=footer.getByRole('button',{name:'Pause reading aloud',exact:true});
      await pause.focus();
      await page.keyboard.press('Space');
      const resume=footer.getByRole('button',{name:'Resume reading aloud',exact:true});
      await resume.waitFor();
      assert.ok(await footer.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'compact footer fits with the narration transport');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`pocket-${format}-paused-480.png`)});
      await resume.focus();
      await page.keyboard.press('Enter');
      await pause.waitFor();
      await reader.getByRole('button',{name:format==='epub'?'Focus mode':'Toggle focus mode',exact:true}).click();
      await reader.locator('.rd-top-actions').getByRole('button',{name:'Pause reading aloud',exact:true}).waitFor();
      assert.deepEqual(errors,[]);
      console.log(`PASS: ${format} Pocket starts at the visible position, preserves its queue and clock through real pause/resume, applies live volume, and tapers clip edges.`);
      return;
    }
    if(followFlow){
      const preference=prefs.getByRole('checkbox',{name:'Follow spoken text',exact:true});
      const toggle=reader.getByRole('button',{name:'Follow spoken text',exact:true});
      const viewport=reader.getByRole('region',{name:'Chapter text',exact:true});
      const displayState=()=>format==='epub'?engine().evaluate(()=>{
        const view=document.querySelector('foliate-view'),renderer=view.renderer;
        const contents=renderer.getContents().find(entry=>entry.index===0);
        const highlight=contents?.doc.defaultView.CSS.highlights.get('tsugi-epub-speech');
        return {offset:renderer.containerPosition,line:highlight?[...highlight][0]?.toString():'',chapter:view.lastLocation.section.current};
      }):viewport.evaluate(frame=>({offset:frame.scrollTop,line:frame.querySelector('[data-novel-speaking]')?.textContent??'',chapter:0}));
      assert.equal(await preference.isChecked(),true,'narration follows text by default');
      const initial=await displayState();
      await play.click();
      await waitFor(()=>toggle.getAttribute('aria-pressed'),v=>v==='true','the footer enables following during narration');
      const followed=await waitFor(displayState,state=>Math.abs(state.offset-initial.offset)>20&&state.line,'audible text moves the reading viewport');
      assert.equal(followed.chapter,0,'following never leaves the active chapter');
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`narration-follow-${format}-${followFlow}.png`)});}
      if(format==='epub'){
        const canvas=await reader.locator('iframe').boundingBox();
        await page.mouse.move(canvas.x+canvas.width*.5,canvas.y+canvas.height*.48);
      }else await viewport.hover();
      await page.mouse.wheel(0,-120);
      await waitFor(()=>toggle.getAttribute('aria-pressed'),v=>v==='false','manual scroll input pauses following');
      // Keep listening across two different passages; no recenter while manual.
      const manual=await displayState();
      const next=await waitFor(displayState,state=>state.line&&state.line!==manual.line,'narration continues while following is paused');
      const later=await waitFor(displayState,state=>state.line&&state.line!==next.line,'narration keeps advancing while paused');
      assert.equal(later.offset,next.offset,'the viewport is not pulled back by the narration');
      await toggle.click();
      await waitFor(()=>toggle.getAttribute('aria-pressed'),v=>v==='true','footer restores following');
      // A setting change doesn't restart Pocket or invalidate the audible span.
      await waitFor(displayState,state=>Math.abs(state.offset-later.offset)>20&&state.line,'resume returns to the audible passage');
      const beforeToggle=await displayState();
      await preference.uncheck();
      await toggle.waitFor({state:'hidden'});
      await prefs.getByRole('button',{name:'Stop reading',exact:true}).waitFor();
      const disabled=await waitFor(displayState,state=>state.line&&state.line!==beforeToggle.line,'turning off follow does not stop Pocket');
      assert.equal(disabled.offset,beforeToggle.offset,'disabled follow does not change location');
      assert.equal(await preference.isChecked(),false);
      assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-reader-narration-follow-v1')),'false');
      await prefs.getByRole('button',{name:'Stop reading',exact:true}).click();
      await waitFor(displayState,state=>!state.line,'stop clears the spoken passage');
      const still=await displayState();
      await page.waitForTimeout(600);
      assert.equal((await displayState()).offset,still.offset,'the viewport stays still after stop');
      assert.ok(disabled.chapter===0);
      assert.deepEqual(errors,[]);
      console.log(`PASS: ${format} ${followFlow} Pocket follow moves on audible passage, yields to manual scroll and persists its setting.`);
      return;
    }
    await play.click();
    await page.waitForFunction(()=>window.__pocketAudio.starts.length>=6,undefined,{timeout:85000});
    const stop=prefs.getByRole('button',{name:'Stop reading',exact:true});
    if(naturalSeams){
      const clips=await page.evaluate(()=>window.__pocketAudio.starts);
      const gaps=clips.slice(1).map((clip,i)=>clip.when-clips[i].when-clips[i].duration);
      assert.ok(gaps.every(gap=>gap>=0&&gap<=.145),'real Pocket joins are scheduled without underflow');
      assert.ok(clips.every(clip=>clip.leading===0&&clip.trailing===0),'real Pocket clip endpoints remain quiet');
      assert.ok(msgs.filter(row=>row.kind==='render').every(row=>row.voice===selected.slice(7)));
      assert.ok(!errors.length);
      const closes=await page.evaluate(()=>window.__pocketAudio.closes);
      await stop.click();
      await page.waitForFunction(count=>window.__pocketAudio.closes>count,closes);
      console.log(`POCKET_NATIVE ${format} ${rate}x: ${clips.length} genuine buffers, max gap ${Math.max(...gaps).toFixed(3)}s`);
      return;
    }
    await stop.waitFor({state:'hidden',timeout:85000});
    const observed=await page.evaluate(()=>window.__pocketAudio);
    for(let i=1;i<observed.starts.length;i++){
      const before=observed.starts[i-1],on=observed.starts[i];
      assert.ok(on.when-(before.when+before.duration)<=.145,'no unscheduled dead air at paragraph joins');
      assert.ok(on.when>=on.now-.005,'no late or retroactive schedule');
    }
    assert.equal(observed.system,0,'no system speech fallback');
    assert.equal(observed.starts.length,renders,'every rendered part played');
    assert.ok(msgs.filter(row=>row.kind==='render').every(row=>row.voice===selected.slice(7)),'native calls retain the exact voice');
    assert.ok(renders>=6,'full chapter fetched, not a short preview');
    assert.equal(await prefs.getByText(/^Pocket could not keep up/).count(),0,'no underflow error');
    if(format==='epub'&&!await back.isVisible())await reader.getByRole('button',{name:'Contents',exact:true}).click();
    const closed=await page.evaluate(()=>window.__pocketAudio.closes);
    await play.click();
    await page.waitForFunction(n=>window.__pocketAudio.starts.length>n,observed.starts.length,{timeout:30000});
    // A real navigation must stop. No stale render/audio should survive the
    // old chapter, even when the tone engine already returned queued output.
    await back.click();
    await page.waitForFunction(count=>window.__pocketAudio.closes>count,closed);
    if(format==='epub')await reader.locator('[data-ui=book-chapter]').getByText('Chapter two',{exact:true}).waitFor();
    const after=await page.evaluate(()=>window.__pocketAudio.starts.length);
    await page.waitForTimeout(600);
    assert.equal(await page.evaluate(()=>window.__pocketAudio.starts.length),after);
    assert.deepEqual(errors,[]);
    console.log(`PASS: ${format} Pocket full chapter at ${rate}×; retained voice, no schedule gaps, navigation cancelled.`);
  } catch (error) {
    console.error('Pocket fixture state', await page.evaluate(()=>({
      text:document.body.innerText.slice(-6500),pocket:window.aiostreamsApp?.readerPocket,
      active:document.activeElement?.outerHTML?.slice(0,200),
    })).catch(()=>null), {msgs,errors});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`failed-pocket-${format}-${rate}x.png`)}).catch(()=>{});
    throw error;
  } finally {releaseLateParagraph();for(const child of liveChildren.values())child.kill();await page.close();}
}
