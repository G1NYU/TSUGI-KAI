import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assertReaderDeskSettingsSpacing } from './reader-desk-settings-spacing-browser.mjs';

/** Drive the real chapter reader with offline copies. Same-title editions use
 * different checked source paths; no third-party text or extensions load. */
export async function verifyNovelReadingWorkspaceBrowser({browser,origin,installDesktopFixture,screenshotDir,verifyTools=true}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(18_000);
  const shelf=page.locator('[data-page="books"] [data-ui="tsugi-light-novels"]');
  const nav=shelf.getByRole('navigation',{name:'Light Novels views'});
  const reading=shelf.locator('[data-ui="reader-desk"]');
  const modal=reading.getByRole('complementary',{name:'Reader settings',exact:true});
  const copy=reading.locator('.tsugi-lnreader-copy');
  const panel=shelf.locator('[data-ui="novel-reader-settings"]');
  const screenshot=async name=>{
    if(!screenshotDir)return;
    await mkdir(screenshotDir,{recursive:true});
    await page.screenshot({path:join(screenshotDir,name),animations:'disabled'});
  };
  const visit=async()=>{
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="read"]').getByRole('button',{name:'Light Novels',exact:true}).click();
    await shelf.waitFor();
  };
  const open=async title=>{
    await nav.getByRole('button',{name:'Downloads',exact:true}).click();
    await shelf.getByRole('listitem').filter({hasText:title}).getByRole('button',{name:'Read offline',exact:true}).click();
    await reading.getByRole('heading',{name:title,exact:true}).waitFor();
  };
  const openSettings=async()=>{
    const trigger=reading.getByRole('button',{name:'Reading settings for this chapter',exact:true});
    if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click();
    await modal.waitFor();
  };
  const look=()=>copy.evaluate(node=>[node.dataset.novelPaper,getComputedStyle(node).fontSize,getComputedStyle(node).lineHeight]);
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${function() {
      if(window.top!==window)return;
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
      localStorage.setItem('tsugi-onboarding-complete-v1','true');

      const speechTrace={calls:[],starts:[],stops:0,system:0};
      window.__readerSpeech=speechTrace;
      Object.defineProperty(speechSynthesis,'speak',{value:()=>{speechTrace.system++;}});
      const actualSource=AudioContext.prototype.createBufferSource;
      AudioContext.prototype.createBufferSource=function(){
        const source=actualSource.call(this);
        const start=source.start.bind(source);
        source.start=(when,...rest)=>{
          if(source.buffer?.sampleRate===24000)speechTrace.starts.push({when,now:this.currentTime,duration:source.buffer.duration});
          return start(when,...rest);
        };
        return source;
      };
      const native=window.aiostreamsApp;
      const listeners=new Set();
      const renders=new Map();
      const pcm=new Uint8Array(24_000*2*2);
      for(let i=0;i<pcm.length;i+=2){pcm[i]=64;pcm[i+1]=4;}
      const bytes=Array.from({length:Math.ceil(pcm.length/8192)},(_,i)=>String.fromCharCode(...pcm.subarray(i*8192,(i+1)*8192))).join('');
      window.aiostreamsApp={...native,novelSources:true,readerPocket:true,
        subscribe(fn){
          const stop=native.subscribe(fn);listeners.add(fn);
          return ()=>{stop();listeners.delete(fn);};
        },
        send(msg){
          if(msg.type!=='reader-pocket-request')return native.send(msg);
          const {action,request}=msg;
          const reply=(data,error)=>{for(const observer of listeners)observer({type:'reader-pocket-result',request,data,error});};
          if(action.kind==='status'){queueMicrotask(()=>reply({supported:true,installed:true,extra:true}));return;}
          if(action.kind==='cancel'){
            const timer=renders.get(action.target);
            if(timer){clearTimeout(timer);renders.delete(action.target);speechTrace.stops++;}
            queueMicrotask(()=>reply({accepted:true}));return;
          }
          if(action.kind!=='render')throw Error('unexpected Pocket request');
          speechTrace.calls.push(action);
          const delay=speechTrace.delayNextRender??10;
          speechTrace.delayNextRender=null;
          const timer=setTimeout(()=>{renders.delete(request);reply({pcm:btoa(bytes)});},delay);
          renders.set(request,timer);
        },
      };
    }.toString()})();`});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await visit();
    await page.evaluate(async()=>{
      for(const name of ['tsugi-reader-kokoro-en-v1','another-reader-cache']){
        const cache=await caches.open(name);
        await cache.put('/voice-test',new Response('fixture'));
      }
      const source={sourceKey:'proof',sourceOrigin:'https://fiction.example.org',digest:'b'.repeat(64),name:'Fixture Fiction'};
      const blocks=Array.from({length:42},(_,i)=>'Reading paragraph '+i+'. Rain made thick beads on the sill and followed the wood grain down. Behind the glass a small light shone.');
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-lnreader-offline-v1');
        request.onupgradeneeded=()=>{request.result.createObjectStore('chapters',{keyPath:'id'});request.result.createObjectStore('text');};
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      for(const [suffix,chapterName] of [['first','The window'],['second','The lantern']]){
        const novel={name:'The last light',path:'/novel/proof-'+suffix};
        const chapter={name:chapterName,path:'/chapter/'+suffix};
        const id=JSON.stringify([source.sourceKey,source.digest,source.sourceOrigin+novel.path,source.sourceOrigin+chapter.path]);
        const row={id,source,novel,chapter,bytes:new TextEncoder().encode(JSON.stringify(blocks)).length,savedAt:suffix==='first'?2:1,paragraph:0};
        await new Promise((resolve,reject)=>{
          const transaction=db.transaction(['chapters','text'],'readwrite');
          transaction.objectStore('chapters').put(row);
          transaction.objectStore('text').put(blocks,id);
          transaction.oncomplete=resolve;transaction.onabort=reject;
        });
      }
      db.close();
    });
    await nav.getByRole('button',{name:'Reading settings',exact:true}).click();
    const palette=panel.getByRole('group',{name:'Paper',exact:true});
    assert.equal(await palette.getByRole('radio').count(),6);
    await palette.getByRole('radio',{name:'Sepia',exact:true}).focus();
    await page.keyboard.press('Space');
    assert.ok(await palette.getByRole('radio',{name:'Sepia',exact:true}).isChecked());
    const preview=shelf.locator('.tsugi-novel-setting-preview .tsugi-lnreader-copy');
    assert.equal(await preview.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(245, 239, 220)');
    for (const width of [2048,1440,1024,768,390]) {
      await page.setViewportSize({width,height:950});
      assert.ok(await panel.evaluate(node=>node.clientWidth+1>=node.scrollWidth),'settings fit at '+width);
      if(width===1440||width===390)await screenshot('light-novel-reading-settings-'+width+'.png');
    }

    await page.setViewportSize({width:1440,height:950});
    await open('The window');
    await reading.getByRole('complementary',{name:'Book navigation'}).waitFor();
    await modal.waitFor();
    const geometry=await reading.evaluate(node=>{
      const rect=selector=>node.querySelector(selector).getBoundingClientRect();
      const [a,b,c]=['.rd-sidebar','.rd-reading-area','.rd-inspector'].map(rect);
      return [a.width,c.width,Math.round(a.right-b.left),Math.round(b.right-c.left)];
    });
    assert.deepEqual(geometry,[258,320,0,0],'Desk matches the prototype desktop rail widths');
    await reading.locator('.rd-brand [data-ui="tsugi-brand"] .tsugi-brand-wordmark').waitFor();
    assert.equal(await reading.locator('.rd-mark').count(),0);
    const canvas=reading.locator('.novel-desk-canvas');
    const paperColor=()=>canvas.evaluate(node=>getComputedStyle(node).backgroundColor);
    const chromeColor=()=>modal.evaluate(node=>getComputedStyle(node).backgroundColor);
    const chooseTheme=theme=>page.evaluate(theme=>{
      localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify(theme));
      window.dispatchEvent(new CustomEvent('tsugi-theme-change',{detail:theme}));
    },theme);
    await chooseTheme('mocha');
    assert.equal(await chromeColor(),'rgb(17, 17, 27)');
    assert.equal(await paperColor(),'rgb(245, 239, 220)','explicit Sepia remains independent of the app');
    await modal.getByRole('radio',{name:'Follow app',exact:true}).check();
    assert.equal(await paperColor(),'rgb(17, 17, 27)');
    assert.equal(await copy.evaluate(node=>getComputedStyle(node).color),'rgb(205, 214, 244)');
    await chooseTheme('deep-tide');
    assert.equal(await chromeColor(),'rgb(16, 32, 33)');
    assert.equal(await paperColor(),'rgb(16, 32, 33)');
    assert.equal(await modal.locator('.rd-preview-type').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(16, 32, 33)');
    await screenshot('light-novel-desk-deep-tide-1440.png');
    await modal.getByRole('radio',{name:'Warm dark',exact:true}).check();
    assert.equal(await paperColor(),'rgb(38, 27, 23)');
    await chooseTheme('aio-dark');
    assert.equal(await chromeColor(),'rgb(9, 13, 16)');
    assert.equal(await paperColor(),'rgb(38, 27, 23)');
    await modal.getByLabel('Custom page background').fill('#233021');
    await modal.getByLabel('Custom text color').fill('#e9e9d8');
    assert.equal(await paperColor(),'rgb(35, 48, 33)');
    assert.equal(await copy.evaluate(node=>getComputedStyle(node).color),'rgb(233, 233, 216)');
    assert.equal(await modal.locator('.rd-preview-type').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(35, 48, 33)');
    await chooseTheme('deep-tide');
    assert.equal(await paperColor(),'rgb(35, 48, 33)','custom paper remains independent of the app');
    await modal.getByRole('radio',{name:'Sepia',exact:true}).check();
    assert.ok(await modal.locator('.rd-novel-setting-panel').first().evaluate(node=>getComputedStyle(node).backgroundImage.startsWith('linear-gradient')));
    const assertSettingsRules=async()=>{
      const borders=await modal.locator('.rd-novel-setting-panel fieldset').evaluateAll(groups=>groups.map(group=>{
        const title=group.querySelector('legend'), first=title.nextElementSibling;
        return {outer:getComputedStyle(group.parentElement).borderBlockStartWidth,
          before:getComputedStyle(first).borderBlockStartWidth,after:getComputedStyle(group).borderBlockEndWidth};
      }));
      assert.deepEqual(borders,[{outer:'1px',before:'0px',after:'0px'},{outer:'1px',before:'0px',after:'0px'}],
        'the two titled cards own their outer rules; no duplicate rules hug the first and last controls');
      const between=await modal.getByRole('slider',{name:'Text size',exact:true}).evaluate(node=>getComputedStyle(node.closest('label')).borderBlockStartWidth);
      assert.equal(between,'1px','the rule between adjacent settings still aids scanning');
    };
    await assertReaderDeskSettingsSpacing(modal);
    await assertSettingsRules();
    await screenshot('light-novel-desk-1440.png');
    await page.setViewportSize({width:390,height:950});
    assert.deepEqual((await look()).slice(0,2),['paper','19px']);
    await openSettings();
    assert.ok(await reading.getByRole('button',{name:'Reading settings for this chapter',exact:true}).evaluate(el=>{
      const {width,height}=el.getBoundingClientRect();return width>=44&&height>=44;
    }),'compact toolbar action has a full touch target');
    await assertReaderDeskSettingsSpacing(modal);
    await assertSettingsRules();
    assert.equal(await reading.locator('.rd-reading-area').evaluate(el=>el.inert),true,'the compact drawer keeps reading controls out of the tab order');
    await modal.getByRole('button',{name:'This novel',exact:true}).click();
    await modal.getByRole('radio',{name:'Dark',exact:true}).check();
    await modal.getByRole('slider',{name:'Text size',exact:true}).press('ArrowRight');
    await modal.getByRole('button',{name:'Close settings',exact:true}).click();
    await modal.waitFor({state:'hidden'});
    assert.deepEqual((await look()).slice(0,2),['dark','20px']);
    await reading.getByRole('button',{name:'Back to downloads',exact:true}).click();
    await nav.getByRole('button',{name:'Reading settings',exact:true}).click();
    assert.equal(await panel.getByRole('slider',{name:'Text size',exact:true}).inputValue(),'19');
    assert.ok(await panel.getByRole('radio',{name:'Sepia',exact:true}).isChecked());
    await panel.getByRole('slider',{name:'Line spacing',exact:true}).press('ArrowRight');
    await open('The lantern');
    assert.deepEqual((await look()).slice(0,2),['paper','19px'],'same-name edition still uses the defaults');
    const inherited=await copy.evaluate(node=>parseFloat(getComputedStyle(node).lineHeight)/parseFloat(getComputedStyle(node).fontSize));
    assert.ok(Math.abs(inherited-1.8)<.01,'global line height changed');
    await visit();
    await open('The window');
    assert.deepEqual((await look()).slice(0,2),['dark','20px'],'edition preferences survive a real reload');
    const sameInherited=await copy.evaluate(node=>parseFloat(getComputedStyle(node).lineHeight)/parseFloat(getComputedStyle(node).fontSize));
    assert.ok(Math.abs(sameInherited-1.8)<.01,'edition inherits fields it never edited');
    await openSettings();
    assert.equal(await reading.locator('.tsugi-reading-note-button').count(),1,'each toolbar renders exactly one Notes action');
    assert.equal(await modal.getByRole('button',{name:'This novel',exact:true}).getAttribute('aria-pressed'),'true');
    assert.ok(await modal.evaluate(node=>node.clientWidth+1>=node.scrollWidth));
    await screenshot('light-novel-settings-this-novel-390.png');
    await modal.getByRole('button',{name:'Reset reader settings',exact:true}).click();
    await modal.getByRole('button',{name:'Close settings',exact:true}).click();
    await modal.waitFor({state:'hidden'});
    assert.deepEqual((await look()).slice(0,2),['paper','19px']);
    const jump=reading.getByRole('slider',{name:'Jump to chapter progress',exact:true});
    await jump.press('End');
    await page.waitForFunction(()=>Number(document.querySelector('.rd-footer-position input[type=range]')?.value)>=98);
    await jump.press('Home');
    await page.waitForFunction(()=>Number(document.querySelector('.rd-footer-position input[type=range]')?.value)<=2);
    await reading.getByRole('region',{name:'Chapter text',exact:true}).focus();
    await page.keyboard.press('j');
    await page.waitForFunction(()=>document.querySelector('.novel-desk-scroll')?.scrollTop>80);
    await page.keyboard.press('k');
    await page.waitForFunction(()=>document.querySelector('.novel-desk-scroll')?.scrollTop<5);
    await reading.getByRole('button',{name:'Bookmark current position',exact:true}).click();
    await reading.locator('.rd-topbar').getByRole('button',{name:'Contents',exact:true}).click();
    const sidebar=reading.getByRole('complementary',{name:'Book navigation'});
    await page.waitForFunction(()=>document.querySelector('.rd-sidebar')?.contains(document.activeElement));
    await sidebar.getByRole('button',{name:'Marks',exact:true}).click();
    await sidebar.getByText('Paragraph 1',{exact:true}).waitFor();
    await sidebar.getByRole('button',{name:'Close navigation',exact:true}).click();
    if (verifyTools) await verifyChapterTools(page,reading,screenshot);
    await openSettings();
    await modal.getByRole('button',{name:'Audio',exact:true}).click();
    const voices=modal.getByRole('combobox',{name:'Voice',exact:true});
    assert.deepEqual(await voices.locator('option').allTextContents(),['Eve','Jane','Mary','Michael','George','Anna','Charles','Paul']);
    await page.waitForFunction(async()=>!(await caches.has('tsugi-reader-kokoro-en-v1')));
    assert.equal(await page.evaluate(()=>caches.has('another-reader-cache')),true,'only the retired voice cache is reclaimed');
    await voices.selectOption('pocket:jane');
    await modal.getByRole('slider',{name:'Reading speed',exact:true}).fill('1.1');
    const beforePreview=await jump.inputValue();
    await modal.getByRole('button',{name:'Preview voice',exact:true}).click();
    await page.waitForFunction(()=>window.__readerSpeech.calls.length===1);
    const sample=await page.evaluate(()=>window.__readerSpeech.calls[0]);
    assert.match(sample.text,/sample/i);
    assert.equal(sample.voice,'jane');
    assert.equal(await jump.inputValue(),beforePreview,'audition must not advance the reading position');
    await modal.getByRole('button',{name:'Stop preview',exact:true}).click();
    await modal.getByRole('button',{name:'This novel',exact:true}).click();
    await voices.selectOption('pocket:charles');
    await modal.getByRole('button',{name:'Preview voice',exact:true}).click();
    await page.waitForFunction(()=>window.__readerSpeech.calls.some(call=>call.voice==='charles'));
    await modal.getByRole('button',{name:'Stop preview',exact:true}).click();
    await modal.getByRole('button',{name:'Use default voice settings',exact:true}).click();
    assert.equal(await voices.inputValue(),'pocket:jane','reset inherits the global voice');
    assert.equal(await page.evaluate(()=>window.__readerSpeech.system),0,'never invokes operating-system speech');
    await screenshot('light-novel-audio-390.png');

    await modal.getByText(/^Pocket reads as it goes/).waitFor();
    const previousCalls=await page.evaluate(()=>{
      window.__readerSpeech.starts.splice(0);
      window.__readerSpeech.delayNextRender=1200;
      return window.__readerSpeech.calls.length;
    });
    await modal.getByRole('button',{name:'Read aloud',exact:true}).click();
    await page.waitForFunction(count=>window.__readerSpeech.calls.length>count,previousCalls);
    await modal.getByRole('button',{name:'Stop reading',exact:true}).click();
    await page.waitForFunction(()=>window.__readerSpeech.stops>0);
    assert.equal(await page.evaluate(()=>window.__readerSpeech.starts.length),0,'cancel while buffering never plays partially rendered speech');

    const beforePlayback=await page.evaluate(()=>window.__readerSpeech.calls.length);
    await modal.getByRole('button',{name:'Read aloud',exact:true}).click();
    await page.waitForFunction(()=>window.__readerSpeech.starts.length>=2);
    const trace=await page.evaluate(count=>({calls:window.__readerSpeech.calls.slice(count),starts:window.__readerSpeech.starts}),beforePlayback);
    assert.ok(trace.calls.length<42,'Pocket starts playback before rendering the whole chapter');
    assert.ok(trace.calls.every(call=>call.voice==='jane'),'chapter playback keeps the selected voice');
    assert.match(trace.calls[0].text,/Reading paragraph/);
    const [first,second]=trace.starts;
    assert.ok(Math.abs((second.when-first.when-first.duration)-.13)<.005,'no unexpected gap between the first two paragraphs');
    await reading.locator('[data-novel-speaking]').first().waitFor();
    await modal.getByRole('button',{name:'Stop reading',exact:true}).click();
    assert.equal(await reading.locator('[data-novel-speaking]').count(),0,'stopping removes the audible paragraph highlight');

    await modal.getByRole('button',{name:'Presets',exact:true}).click();
    await modal.getByRole('button',{name:'Save current preset',exact:true}).click();
    await modal.getByRole('textbox',{name:'Profile name',exact:true}).fill('Desk proof');
    await modal.getByRole('button',{name:'Save profile',exact:true}).click();
    await modal.getByRole('button',{name:'Apply Late-night reading',exact:true}).click();
    assert.deepEqual((await look()).slice(0,2),['dark','22px'],'built-in profile changes the rendered text');
    await modal.getByRole('button',{name:'Apply Desk proof',exact:true}).click();
    assert.deepEqual((await look()).slice(0,2),['paper','19px'],'saved profile restores its stored appearance');
    await modal.getByRole('button',{name:'Close settings',exact:true}).click();
    const wordmark=reading.getByRole('button',{name:'All media',exact:true});
    assert.ok(await wordmark.evaluate(node=>node.getBoundingClientRect().height>=44),'compact wordmark keeps a full click target');
    assert.equal(await reading.getByRole('button',{name:'Back to downloads',exact:true}).count(),1);
    // Leave before the queued scroll event can save, then open the exact same
    // offline edition again. The wordmark must synchronously capture the view.
    await wordmark.evaluate(node=>{
      node.closest('.tsugi-reader-desk').querySelector('[data-paragraph="12"]').scrollIntoView({block:'start',behavior:'instant'});
      node.click();
    });
    const home=page.locator('[data-page="desktop-landing"]');
    await home.waitFor();
    let saved=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-lnreader-offline-v1');
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try {
        return await new Promise((resolve,reject)=>{
          const rows=db.transaction('chapters').objectStore('chapters').getAll();
          rows.onsuccess=()=>resolve(rows.result.find(row=>row.chapter.name==='The window')?.paragraph);
          rows.onerror=()=>reject(rows.error);
        });
      } finally {db.close();}
    });
    assert.ok(Math.abs(saved-12)<=1,'Home saves the last visible paragraph, not a stale queued position: '+saved);
    await visit();
    await open('The window');
    await page.waitForFunction(()=>document.querySelector('.novel-desk-scroll')?.scrollTop>80);
    console.log('PASS: Light Novel Desk geometry, chapter seek, position marks, scoped typography, local-only voice controls, saved profiles, and wordmark exit with offline resume.');
  } finally { await page.close(); }
}

async function verifyChapterTools(page,reading,screenshot) {
  const tool=reading.getByRole('button',{name:'Chapter reading tools',exact:true});
  const dialog=page.getByRole('dialog',{name:'Reading tools',exact:true});
  const ruler=page.locator('[data-ui="novel-ruler-focus-band"]');
  const pause=page.getByRole('button',{name:'Pause auto-scroll',exact:true});
  const position=()=>{
    let node=document.querySelector('.tsugi-lnreader-reading')?.parentElement;
    while(node&&!/(auto|scroll)/.test(getComputedStyle(node).overflowY))node=node.parentElement;
    return node?.scrollTop??window.scrollY;
  };
  await tool.click();
  await dialog.getByRole('checkbox',{name:'Show reading ruler',exact:true}).check();
  await dialog.getByRole('combobox',{name:'Lines to highlight',exact:true}).selectOption('3');
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'hidden'});
  await ruler.waitFor();
  assert.ok(await ruler.evaluate(node=>{
    const r=node.getBoundingClientRect();
    return r.height>9&&r.height<innerHeight/2&&r.left>=0&&r.right<=innerWidth+1&&getComputedStyle(node).pointerEvents==='none';
  }),'focus band follows text within the chapter without intercepting input');
  await screenshot('light-novel-reading-ruler-390.png');
  const before=await page.evaluate(position);
  assert.equal(await pause.count(),0,'reading ruler never starts auto-scroll');
  await tool.click();
  await dialog.getByRole('slider',{name:'Auto-scroll speed',exact:true}).press('End');
  await screenshot('light-novel-reading-tools-390.png');
  await dialog.getByRole('button',{name:'Start auto-scroll',exact:true}).click();
  await pause.waitFor();
  await page.waitForFunction(({before,selector})=>{
    let node=document.querySelector(selector)?.parentElement;
    while(node&&!/(auto|scroll)/.test(getComputedStyle(node).overflowY))node=node.parentElement;
    return (node?.scrollTop??window.scrollY)>before+24;
  },{before,selector:'.tsugi-lnreader-reading'});
  await pause.click();
  const resume=page.getByRole('button',{name:'Resume auto-scroll',exact:true});
  await resume.waitFor();
  const stopped=await page.evaluate(position);
  await page.waitForTimeout(120);
  assert.ok(Math.abs((await page.evaluate(position))-stopped)<=1,'pause holds the reading position');
  await resume.click();
  await pause.waitFor();
  await reading.locator('[data-paragraph="1"]').dispatchEvent('wheel',{deltaY:14,bubbles:true});
  await pause.waitFor({state:'hidden'});
  assert.equal(await resume.count(),0,'manual input stops rather than silently resuming');
  console.log('PASS: new chapter tools highlight rendered lines and auto-scroll only on request, with pause and manual interruption.');
}
