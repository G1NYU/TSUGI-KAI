import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyMusicMixBuilderBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page = await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors = [], searchTerms = [], streams = [];
  let previewGate;
  const host = 'https://mix-eclipse.test';
  const id = 'c0d20151-c3bb-45d0-889d-2f3dd33ec1b8';
  const localId = 'vault-audio:' + 'a'.repeat(64);
  const manifest = {id:'mix-fixture',name:'Mix Fixture Eclipse',version:'1',resources:['search','stream','catalog'],
    catalogs:[{id:'night',name:'From Eclipse',type:'track'}]};
  const sources = [{id,kind:'eclipse',url:host+'/manifest.json',manifest},
    {id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}];
  const catalogTrack = {id:'river-night',title:'Night River',artist:'Fixture band',type:'track',duration:144};
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({content:
      '('+installDesktopFixture.toString()+')(false,undefined,true);'+
      'localStorage.setItem("tsugi-startup-area-v1",\'"music"\');'+
      'localStorage.setItem("tsugi-onboarding-complete-v1","true");'+
      'localStorage.setItem("tsugi.landscape.local-only","true");'+
      'localStorage.setItem("aiostreams-desktop-music-remember-v1","true");'+
      'localStorage.setItem("aiostreams-desktop-music-sources-v1",JSON.stringify('+JSON.stringify(sources)+'));'});
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.origin !== host) return route.abort();
      const headers = {'access-control-allow-origin':'*'};
      if (url.pathname === '/manifest.json') return route.fulfill({headers,json:manifest});
      if (url.pathname === '/catalog/night') return route.fulfill({headers,json:{items:[catalogTrack]}});
      if (url.pathname === '/search') {
        const query = url.searchParams.get('q');
        searchTerms.push(query);
        if (query === 'Night River' && previewGate) await previewGate;
        return route.fulfill({headers,json:{tracks:[catalogTrack,{id:'remove-me',title:'Night Rehearsal',artist:'Fixture band'}]}});
      }
      if (url.pathname.startsWith('/stream/')) streams.push(url.pathname);
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.evaluate(async id => {
      const database = await new Promise((resolve,reject) => {
        const request = indexedDB.open('tsugi-vault-audio-v1',1);
        request.onupgradeneeded = () => {
          request.result.createObjectStore('tracks',{keyPath:'id'});
          request.result.createObjectStore('files');
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error);
      });
      const transaction = database.transaction(['tracks','files'],'readwrite');
      const complete = new Promise((resolve,reject) => {
        transaction.oncomplete = resolve;
        transaction.onabort = () => reject(transaction.error);
      });
      const wave = new Uint8Array(16044);
      const header = new DataView(wave.buffer);
      for (const [at, text] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']]) {
        wave.set(new TextEncoder().encode(text),at);
      }
      header.setUint32(4,wave.length-8,true);
      header.setUint32(16,16,true);
      header.setUint16(20,1,true);
      header.setUint16(22,1,true);
      header.setUint32(24,8000,true);
      header.setUint32(28,16000,true);
      header.setUint16(32,2,true);
      header.setUint16(34,16,true);
      header.setUint32(40,wave.length-44,true);
      transaction.objectStore('tracks').put({id,name:'Night Train.wav',title:'Night Train',size:wave.length,duration:1,addedAt:1,jobs:['vault-mix-fixture']});
      transaction.objectStore('files').put(new Blob([wave],{type:'audio/wav'}),id);
      await complete;
      database.close();
      window.dispatchEvent(new Event('tsugi-vault-audio-changed'));
    },localId);

    const music = page.locator('[data-page="music"]');
    const rail = music.getByRole('navigation',{name:'Music sections'});
    await rail.getByRole('button',{name:'Local music',exact:true}).click();
    await music.getByText('Night Train',{exact:true}).first().waitFor();
    await rail.getByRole('button',{name:'Discover',exact:true}).click();
    const opener = music.getByRole('button',{name:'Make me a mix',exact:true});
    const dialog = page.getByRole('dialog',{name:'Make me a mix',exact:true});
    const currentQueue = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')||'{}').queue??[]);
    const currentLoads = () => page.evaluate(() => window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length);
    const beforeLoads = await currentLoads();
    const searchesBefore = searchTerms.length;
    await opener.press('Enter');
    await dialog.waitFor();
    assert.equal(searchTerms.length,searchesBefore,'opening the mix does not search an addon');
    assert.deepEqual(await currentQueue(),[]);
    await dialog.getByRole('textbox',{name:'What do you want to hear?',exact:true}).fill('Night songs for a quiet evening');
    await dialog.getByRole('textbox',{name:'Search Eclipse too (optional)',exact:true}).fill('Night River');
    const submit = dialog.locator('[data-ui="mix-preview-button"]');
    const preview = dialog.getByRole('list',{name:'Tracks in this mix',exact:true});
    if (screenshotDir) await mkdir(screenshotDir,{recursive:true});
    async function settledLabel() {
      await page.waitForFunction(() => {
        const button=document.querySelector('[data-ui="mix-preview-button"]');
        const visual=button?.querySelector('[data-dynamic-action-label]');
        if(!visual) return !!button;
        return visual.childElementCount===1
          && Math.abs(visual.getBoundingClientRect().width-Math.ceil(button.lastElementChild.getBoundingClientRect().width))<1;
      });
    }
    async function verifyPreviewMotion(width, reduced) {
      await page.setViewportSize({width,height:width===2560?1440:800});
      await page.emulateMedia({reducedMotion:reduced?'reduce':'no-preference'});
      await dialog.getByRole('button',{name:'Preview mix',exact:true}).waitFor();
      await submit.locator('[data-dynamic-action-label]').waitFor({state:reduced?'hidden':'visible'});
      await settledLabel();
      await submit.focus();
      const before = await submit.evaluate(button => {
        const rect=button.getBoundingClientRect();
        const form=button.form.getBoundingClientRect();
        if (button.querySelector('[data-dynamic-action-label]')) {
          const samples=window.__mixButtonMotion=[];
          const start=performance.now();
          function sample(now) {
            samples.push({width:button.getBoundingClientRect().width, layers:button.querySelectorAll('[data-dynamic-action-label] > span').length});
            if (now-start<600) requestAnimationFrame(sample);
          }
          requestAnimationFrame(sample);
        }
        return {width:rect.width, left:rect.left, formRight:form.right, icon:button.querySelector('svg')?.innerHTML};
      });
      const requests=searchTerms.length;
      let release;
      previewGate=new Promise(resolve=>{release=resolve;});
      try {
        await submit.press('Enter');
        await dialog.getByRole('button',{name:'Finding tracks…',exact:true}).waitFor();
        await page.waitForFunction(() => document.querySelector('[data-ui="mix-preview-button"]').getAttribute('aria-busy')==='true');
        await submit.press('Enter'); // Pending is focusable, but a second activation is an existing no-op.
        assert.equal(await submit.getAttribute('aria-disabled'),'true');
        assert.equal(await submit.evaluate(button=>button===document.activeElement),true,'changing state does not unmount the focused button');
        assert.equal(searchTerms.length,requests+1,'double activation never repeats the provider request');
        await settledLabel();
        const after=await submit.evaluate(button=>({
          left:button.getBoundingClientRect().left, right:button.getBoundingClientRect().right, width:button.getBoundingClientRect().width,
          icon:button.querySelector('svg')?.innerHTML, motionLayers:button.querySelectorAll('[data-dynamic-action-label]').length,
          samples:window.__mixButtonMotion,
        }));
        assert.notEqual(after.icon,before.icon,'the state shows a different icon as well as a different label');
        assert.ok(after.width>before.width+10 && Math.abs(after.left-before.left)<=1 && after.right<=before.formRight+1,
          'the real button grows without shifting its leading edge or overflowing the form');
        if (reduced) assert.equal(after.motionLayers,0,'reduced motion uses one immediately visible label and icon');
        else {
          assert.ok(after.samples.some(row=>row.layers===2),'incoming and outgoing icon/label briefly coexist visually');
          assert.ok(after.samples.some(row=>row.width>before.width+2 && row.width<after.width-2),'a real intermediate button width is painted');
        }
        if(screenshotDir&&!reduced) await page.screenshot({path:join(screenshotDir,'mix-preview-dynamic-active-'+width+'.png'),animations:'disabled'});
        console.log('Mix Preview',width,reduced?'reduced motion':'crossfade',before.width,'→',after.width);
      } finally { release(); previewGate=undefined; }
      await preview.getByText('Night Train',{exact:true}).waitFor();
      await dialog.getByRole('button',{name:'Preview mix',exact:true}).waitFor();
    }
    await verifyPreviewMotion(2560,false);
    await verifyPreviewMotion(440,false);
    await verifyPreviewMotion(440,true);

    await preview.getByText('Night River',{exact:true}).waitFor();
    const drop = preview.getByRole('checkbox',{name:/Night Rehearsal/});
    await drop.uncheck();
    assert.equal(await drop.isChecked(),false);
    assert.deepEqual(searchTerms.slice(searchesBefore),['Night River','Night River','Night River'],'the freeform prompt never goes to the add-on');
    assert.deepEqual(await currentQueue(),[],'previewing and editing do not change the queue');
    assert.equal(await currentLoads(),beforeLoads);
    assert.equal(streams.length,0,'previewing does not resolve a stream');
    if (screenshotDir) {
      await page.setViewportSize({width:1440,height:940});
      await page.screenshot({path:join(screenshotDir,'music-mix-preview-1440.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:440,height:800});
    assert.ok(await dialog.evaluate(node => {
      const r=node.getBoundingClientRect();
      return r.left>=0 && r.right<=innerWidth && r.top>=0 && r.bottom<=innerHeight && node.scrollWidth<=node.clientWidth+1;
    }),'the mix dialog stays inside the compact viewport');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'music-mix-preview-440.png'),animations:'disabled'});
    await dialog.getByRole('button',{name:'Add to Up Next',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')||'{}').queue?.length===2);
    const queued = await currentQueue();
    assert.deepEqual(queued.map(entry=>[entry.queueSourceId,entry.id,entry.eclipseOnly]), [[id,'river-night',true],['tsugi-local',localId,undefined]]);
    assert.equal(await currentLoads(),beforeLoads,'appending never starts or reloads playback');
    assert.equal(streams.length,0,'appending never requests stream data');
    assert.deepEqual(errors,[]);
    console.log('PASS: Mix preview resolves real connected/local fixtures; no key, hidden fallback or autoplay; only selected tracks append.');
  } finally { await page.close(); }
}
