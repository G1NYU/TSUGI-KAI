// Test-only script loaded by a copied standalone index.html on the Windows
// runner. The app builds without DevTools and uses its normal bundled origin.
// Never include this script in a test installer or public package.
(() => {
  localStorage.setItem('tsugi-startup-area-v1','"read"');
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-reader-first-v1','true');
  const log=(msg)=>window.aiostreamsApp?.send({type:'log',level:'info',message:'POCKET_E2E '+msg});
  // Report bootstrap errors from the real bundled app before testing controls.
  // This fresh profile has synthetic data only. Do not retain chapter text.
  let reports=0;
  function diagnostic(kind,value) {
    if(reports++>=12)return;
    log('DIAG '+kind+' '+String(value).replace(/[\r\n]/g,' ').slice(0,240));
  }
  window.addEventListener('error',event=>{
    const source=event.target?.getAttribute?.('src')||event.target?.getAttribute?.('href');
    if(event.message)diagnostic('JS',event.message+' '+(event.filename||'')+':'+(event.lineno||0));
    else if(source)diagnostic('RESOURCE',source);
  },true);
  window.addEventListener('unhandledrejection',event=>diagnostic('PROMISE',event.reason?.message||event.reason));
  const bootState=()=>JSON.stringify({
    origin:location.origin, box:[innerWidth,innerHeight], visibility:document.visibilityState,
    secure:isSecureContext, crypto:!!crypto.subtle, ready:document.readyState,
    bridge:{protocol:window.aiostreamsApp?.protocol,pocket:window.aiostreamsApp?.readerPocket,
      reading:window.aiostreamsApp?.reading,setup:window.aiostreamsApp?.readingSetup},
    root:document.querySelector('#root')?.childElementCount,
    splash:!!document.querySelector('#splash'),
    pages:Array.from(document.querySelectorAll('[data-page]')).slice(0,10).map(p=>p.getAttribute('data-page'))
  });
  async function diagnoseBootAssets(){
    const scripts=Array.from(document.scripts).filter(script=>script.getAttribute('src')?.startsWith('static/'));
    return await Promise.all(scripts.slice(0,4).map(async script=>{
      const src=script.getAttribute('src');
      try {
        const response=await fetch(src,{cache:'no-store',signal:AbortSignal.timeout(3000)});
        if(response.body)await response.body.cancel();
        return src+' '+response.status+' '+(response.headers.get('Content-Type')||'no-content-type');
      } catch(error) {return src+' '+error.message;}
    }));
  }
  let pending=[];
  const starts=[];
  const makeNode=AudioContext.prototype.createBufferSource;
  AudioContext.prototype.createBufferSource=function(){
    const node=makeNode.call(this);
    const start=node.start.bind(node);
    node.start=(at,...args)=>{
      if(node.buffer?.sampleRate===24000){
        starts.push({at,duration:node.buffer.duration,clock:this.currentTime});
        pending.push(new Promise(resolve=>node.addEventListener('ended',resolve,{once:true})));
      }
      return start(at,...args);
    };
    return node;
  };
  Object.defineProperty(speechSynthesis,'speak',{value:()=>{throw Error('Unexpected system speech');}});
  const delay=ms=>new Promise(resolve=>setTimeout(resolve,ms));
  async function until(fn,message,seconds=32) {
    const expiry=Date.now()+seconds*1000;
    while(Date.now()<expiry) {
      const match=fn();
      if(match)return match;
      await delay(55);
    }
    throw Error(message+' timed out');
  }
  const visible=node=>Boolean(node && node.getClientRects().length && getComputedStyle(node).visibility==='visible' && !node.disabled && !node.closest('[inert]'));
  function named(scope,selector,label) {
    return Array.from(scope.querySelectorAll(selector)).find(node=>visible(node)&&
      ((node.getAttribute('aria-label')||node.textContent).trim()===label));
  }
  function scope(selector){return document.querySelector(selector);}
  async function click(root,label) {
    const el=await until(()=>{const section=typeof root==='string'?scope(root):root;return section && named(section,'button',label);},label);
    el.click();
  }
  const bookshelf='[data-page="books"]';
  const housing='[data-page="read"]';
  const readerSetup='[data-page="read-setup"]';
  async function openShelf(options, label) {
    const trigger=await until(()=>{
      for(const [selector, name] of options){
        const section=scope(selector);
        if(!section)continue;
        const el=named(section,'button',name);
        if(el)return el;
      }
      return null;
    },label);
    trigger.click();
  }
  async function importBook() {
    // A clean native profile can open EPUBs without installing the Manga server.
    // The setup route labels that ordinary action "Open local books".
    await until(()=>[bookshelf,housing,readerSetup,'[data-page="desktop-landing"]'].some(selector=>visible(scope(selector))),'Application Reader route');
    const home=scope('[data-page="desktop-landing"]');
    if(visible(home)){
      const read=home.querySelector('button[data-world="read"]');
      if(!visible(read))throw Error('Home is missing its Reader shortcut');
      read.click();
      await until(()=>[bookshelf,housing,readerSetup].some(selector=>visible(scope(selector))),'Reader opened from Home');
    }
    if(!visible(scope(bookshelf)))await openShelf([[housing,'Books'],[readerSetup,'Open local books']],'Books shelf');
    const input=await until(()=>scope(bookshelf)?.querySelector('input[type="file"][accept*=".epub"]'),'EPUB picker');
    const bytes=Uint8Array.from(atob('__FIXTURE_BASE64__'),x=>x.charCodeAt(0));
    const data=new DataTransfer();
    data.items.add(new File([bytes],'Pocket narration probe.epub',{type:'application/epub+zip'}));
    input.files=data.files;
    input.dispatchEvent(new Event('change',{bubbles:true}));
    const cover=await until(()=>Array.from(scope(bookshelf).querySelectorAll('.tsugi-manga-card'))
      .find(node=>visible(node)&&node.textContent.includes('Pocket narration probe')),'Imported cover');
    cover.click();
    await click(bookshelf,'Read book');
    return await until(()=>scope('[data-ui="tsugi-book-reader"]'),'EPUB reader');
  }
  async function novelCopy() {
    const blocks=Array.from({length:6},(_,i)=>'Paragraph '+(i+1)+'. Mira opened the door and set the lantern down. Her footsteps were the only sound.');
    const source={sourceKey:'pocket-proof',sourceOrigin:'https://fiction.example.org',digest:'b'.repeat(64),name:'Fixture Fiction'};
    const novel={name:'Pocket narration probe',path:'/novel/proof'};
    const chapter={name:'The lantern',path:'/chapter/1'};
    const id=JSON.stringify([source.sourceKey,source.digest,source.sourceOrigin+novel.path,source.sourceOrigin+chapter.path]);
    const db=await new Promise((resolve,reject)=>{
      const req=indexedDB.open('tsugi-lnreader-offline-v1');
      req.onupgradeneeded=()=>{req.result.createObjectStore('chapters',{keyPath:'id'});req.result.createObjectStore('text');};
      req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
    });
    try {
      await new Promise((resolve,reject)=>{
        const tr=db.transaction(['chapters','text'],'readwrite');
        tr.objectStore('chapters').put({id,source,novel,chapter,bytes:1024,savedAt:2,paragraph:0});
        tr.objectStore('text').put(blocks,id);
        tr.oncomplete=resolve;tr.onabort=reject;
      });
    } finally {db.close();}
    const novels='[data-ui="tsugi-light-novels"]';
    await openShelf([[bookshelf,'Light Novels'],[housing,'Light Novels'],[readerSetup,'Open Light Novels']],'Light Novels shelf');
    await click(novels,'Downloads');
    await click(novels,'Read offline');
    return await until(()=>scope(novels)?.querySelector('[data-ui="reader-desk"]'),'Light Novel reader');
  }
  async function speak(reader,format,rate) {
    if(!visible(reader.querySelector('.rd-inspector')))await click(reader,format==='EPUB'?'Reading settings':'Reading settings for this chapter');
    const settings=await until(()=>{const element=reader.querySelector('.rd-inspector');return visible(element)&&element;},'Reading settings');
    await click(settings,'Audio');
    log('STEP '+format+' opened Audio');
    const pocketVoice=()=>Array.from(settings.querySelectorAll('select'))
      .find(el=>visible(el)&&Array.from(el.options).some(o=>o.value==='pocket:eve'&&!o.disabled));
    const availability=await until(()=>{
      if(pocketVoice())return {installed:true};
      const download=named(settings,'button','Download Pocket voices');
      return download?{download}:null;
    },'Pocket voice pack or download');
    if(availability.download)availability.download.click();
    const voice=await until(pocketVoice,'Native Pocket pack',420);
    log('STEP '+format+' Pocket pack is ready');
    if(rate===2){
      await click(settings,'Download 6 more voices');
      await until(()=>Array.from(voice.options).some(option=>option.value==='pocket:paul'&&!option.disabled),'Native extra Pocket presets',565);
      if(voice.options.length!==8)throw Error('wrong Pocket preset count');
    }
    voice.value=rate===2?'pocket:paul':'pocket:eve';
    voice.dispatchEvent(new Event('change',{bubbles:true}));
    const slider=await until(()=>named(settings,'input','Reading speed'),'Reading speed');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,String(rate));
    slider.dispatchEvent(new Event('input',{bubbles:true}));
    slider.dispatchEvent(new Event('change',{bubbles:true}));
    await until(()=>settings.textContent.includes(rate.toFixed(1)+"×"),"Applied rate");
    starts.length=0;pending=[];
    const start=performance.now();
    await click(settings,'Read aloud');
    log('STEP '+format+' requested '+rate+'x reading');
    await until(()=>starts.length>=6,format+' playing full chapter',60);
    await until(()=>!named(settings,'button','Stop reading'),format+' audio finished',90);
    await Promise.all(pending);
    if(settings.textContent.includes('Pocket could not keep up'))throw Error(format+' playback starved');
    const maxGap=Math.max(...starts.slice(1).map((chunk,i)=>chunk.at-starts[i].at-starts[i].duration));
    if(maxGap>.150||starts.some(chunk=>chunk.at<chunk.clock-.01))throw Error(format+' has an audio gap');
    log('PASS '+format+' '+rate+'x '+starts.length+' clips max_gap_s='+maxGap.toFixed(3)+' elapsed_ms='+Math.round(performance.now()-start));
    // Stop immediately after clicking into a new request. Ensure queued or late
    // audio from this chapter cannot restart once the user navigates away.
    starts.length=0;
    await click(settings,'Read aloud');
    await click(settings,'Stop reading');
    await delay(1000);
    if(starts.length)throw Error(format+' played after Stop');
  }
  window.addEventListener('load',()=>{
    void(async()=>{
      if(!window.aiostreamsApp?.readerPocket)throw Error('Trusted Windows Pocket bridge unavailable');
      const book=await importBook();
      await speak(book,'EPUB',1);
      await click(book,'Back to books');
      const novel=await novelCopy();
      await speak(novel,'Light Novel',2);
      log('PASS DONE');
    })().catch(async error=>{
      diagnostic('BOOT',bootState());
      for(const row of await diagnoseBootAssets())diagnostic('BOOT-ASSET',row);
      const routes=Array.from(document.querySelectorAll('[data-page]')).filter(visible).map(node=>node.getAttribute('data-page'));
      log('FAIL '+String(error.message).replace(/[\r\n]/g,' ').slice(0,160)+'; open='+routes.join(',').slice(0,65));
    });
  },{once:true});
})();
