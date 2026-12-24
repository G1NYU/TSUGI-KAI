import assert from 'node:assert/strict';
import { join } from 'node:path';
import { pdfFixture } from './ebook-fixtures.mjs';

function fixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('welcome'));
  window.__readerFixture.titleSettingsFixture = true;
  localStorage.setItem('tsugi-reader-preferences', JSON.stringify({mode:'single',width:65,gap:true,rtl:false,fit:'height',background:'graphite',focus:false,autoNext:false,wheelZoom:true,resume:true}));
  const sourceId='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
  localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:sourceId,kind:'youtube-music',url:'https://music.youtube.com/'}]));
  localStorage.setItem('tsugi-recent-music-v1',JSON.stringify([
    {sourceId,playedAt:1760000000000,track:{id:'abcdefghijk',title:'Resume music fixture',artist:'Original artist',artworkURL:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg'}},
    {sourceId:'missing-source',track:{id:'abcdefghijk',title:'Disconnected music fixture',artist:'Original artist'}},
    ...Array.from({length:5},(_,index)=>({sourceId,playedAt:1760000000000-index-1,
      track:{id:'history000'+index,title:'Earlier track '+(index+1),artist:'Library artist',
        ...(index===0?{artworkURL:'https://i.ytimg.com/vi/history0000/hqdefault.jpg'}:{})}})),
  ]));
}
export async function verifyUpNextBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  let allowReaderImages=false;
  try {
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+fixture.toString()+')();'});
    await page.route('**/*',route=>(route.request().url().startsWith(origin+'/')||route.request().url().startsWith(origin.replace('127.0.0.1','localhost')+'/tsugi-books/'))?route.continue():route.abort());
    await page.route('**/__tsugi_read/page/*',route=>!allowReaderImages?route.fulfill({status:404}):route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64')}));
    await page.route('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><rect width="64" height="64" fill="#9264d6"/><circle cx="32" cy="32" r="17" fill="#31254f"/></svg>'}));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.evaluate(async bytes=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-local-books-v1',1);
        request.onupgradeneeded=()=>{request.result.createObjectStore('books',{keyPath:'id'});request.result.createObjectStore('files');};
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try {
        const id='a'.repeat(32), tx=db.transaction(['books','files'],'readwrite');
        const completed=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onabort=tx.onerror=()=>reject(tx.error);});
        tx.objectStore('books').put({id,name:'Resume PDF.pdf',title:'Resume PDF fixture',format:'pdf',size:bytes.length,addedAt:1760000000000,position:1,fraction:.5,lastReadAt:1760000000001});
        tx.objectStore('files').put(new Blob([new Uint8Array(bytes)],{type:'application/pdf'}),id);
        await completed;
      } finally {db.close();}
    },Array.from(pdfFixture()));
    const landing=page.locator('[data-page="desktop-landing"]');
    const dialog=page.getByRole('dialog',{name:'Up next',exact:true});
    const opener=landing.locator('.tsugi-world-toolbar').getByRole('button',{name:'Up next',exact:true});
    const open=()=>opener.click();
    const row=title=>dialog.locator('article').filter({has:page.getByRole('heading',{name:title,exact:true})});
    assert.ok(await page.evaluate(()=>window.__readerFixture.requests.filter(item=>item.kind==='history').length)<=1,'Home uses at most one read-only history request before opening Up next');
    await open();
    await row('Tsugi Original Fixture').getByText('Page 3',{exact:true}).waitFor();
    await row('Resume PDF fixture').waitFor();
    await row('Resume music fixture').waitFor();
    await dialog.getByRole('region',{name:'In progress',exact:true}).getByRole('heading',{name:'Resume PDF fixture',exact:true}).waitFor();
    await dialog.getByRole('region',{name:'Recently played',exact:true}).getByRole('heading',{name:'Resume music fixture',exact:true}).waitFor();
    for(const [title,kind,asset] of [['Resume PDF fixture','book','up-next-book-scene'],['Tsugi Original Fixture','manga','up-next-manga-scene']]){
      const fallback=row(title).locator(`[data-ui="resume-fallback-art"][data-kind="${kind}"]`);
      await fallback.scrollIntoViewIfNeeded();
      assert.equal(await fallback.evaluate(icon=>getComputedStyle(icon).filter),'none');
      assert.match(await fallback.getAttribute('src'),new RegExp(asset+'[.]'));
      assert.equal(await fallback.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
    }
    const exactCover=row('Resume music fixture').locator('.un-thumb img');
    await exactCover.scrollIntoViewIfNeeded();
    assert.equal(await exactCover.getAttribute('src'),'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg');
    assert.equal(await exactCover.evaluate(img=>img.decode().then(()=>img.naturalWidth)),64,'the exact remembered cover paints in the modal');
    assert.equal(await row('Resume music fixture').locator('[data-ui="resume-fallback-art"]').count(),0,'a real music cover never shows the fallback scene');
    for(const title of ['Disconnected music fixture','Earlier track 1','Earlier track 2']){
      const fallback=row(title).locator('.un-thumb [data-ui="resume-fallback-art"][data-kind="music"]');
      await fallback.scrollIntoViewIfNeeded();
      assert.equal(await fallback.evaluate(img=>getComputedStyle(img).filter),'none','the full-bleed music scene stays sharp');
      assert.match(await fallback.getAttribute('src'),/up-next-music-scene[.]/,'failed or absent track art uses the bundled music scene: '+title);
      assert.equal(await fallback.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
    }
    await dialog.getByRole('heading',{name:'Up next',exact:true}).scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'up-next-dialog-1440.png'),animations:'disabled'});
    const layout=await dialog.evaluate(node=>{
      const header=node.querySelector('header'),tools=node.querySelector('.tsugi-up-next-tools'),list=node.querySelector('.tsugi-up-next-list');
      return {gap:parseFloat(getComputedStyle(node).gap),headerGap:tools.getBoundingClientRect().top-header.getBoundingClientRect().bottom,
        listGap:list.getBoundingClientRect().top-tools.getBoundingClientRect().bottom,
        border:getComputedStyle(list.querySelector('article')).borderBottomWidth,blur:getComputedStyle(node,'::backdrop').backdropFilter,
        overflow:node.scrollWidth>node.clientWidth+1};
    });
    assert.ok(layout.gap<=20&&layout.headerGap<=20&&layout.listGap<=20&&!layout.overflow,JSON.stringify(layout));
    assert.equal(layout.border,'0px');
    assert.equal(layout.blur,'none','Up Next does not blur the interface behind it');
    await page.setViewportSize({width:390,height:700});
    const compact=await dialog.evaluate(node=>{
      const bounds=node.getBoundingClientRect();const list=node.querySelector('.tsugi-up-next-list');
      const row=node.querySelector('.tsugi-up-next-row');const button=row.querySelector('button').getBoundingClientRect();
      return {bounds:[bounds.left,bounds.top,bounds.right,bounds.bottom],content:[list.clientWidth,list.scrollWidth,list.clientHeight,list.scrollHeight],target:[button.width,button.height]};
    });
    assert.ok(compact.bounds[0]>=0&&compact.bounds[1]>=0&&compact.bounds[2]<=390&&compact.bounds[3]<=700,JSON.stringify(compact));
    assert.ok(compact.content[1]<=compact.content[0]+1&&compact.content[3]>compact.content[2]&&compact.target.every(size=>size>=42),JSON.stringify(compact));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'up-next-dialog-390.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await opener.evaluate(el=>document.activeElement===el),true,'Escape returns focus to the opener');
    await page.setViewportSize({width:1440,height:1000});
    await open();
    assert.equal(await row('Disconnected music fixture').getByRole('button',{name:'Play again',exact:true}).isEnabled(),false);
    await row('Resume PDF fixture').getByRole('button',{name:'Hide Resume PDF fixture',exact:true}).click();
    assert.equal(await row('Resume PDF fixture').count(),0);
    await page.waitForFunction(()=>document.activeElement?.classList.contains('un-hide'));
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await open();
    await row('Resume music fixture').waitFor();
    assert.equal(await row('Resume PDF fixture').count(),0);
    await dialog.getByRole('button',{name:'Show hidden',exact:true}).click();
    await row('Resume PDF fixture').waitFor();
    await row('Resume music fixture').getByRole('button',{name:'Play again',exact:true}).click();
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(message=>message.type==='music-audio-load'&&message.url.includes('abcdefghijk')));
    const loadCount=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length);
    const music=page.locator('[data-page="music"]');
    await music.getByRole('button',{name:'All media',exact:true}).click();
    await open();
    await row('Resume music fixture').getByText('Current player',{exact:true}).waitFor();
    assert.equal(await row('Resume music fixture').count(),1,'the exact current track is pinned and not duplicated in history');
    await row('Resume music fixture').getByRole('button',{name:'Open player',exact:true}).click();
    await page.locator('[data-page="music"]').waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length),loadCount,'the current player shortcut does not reload audio');
    // Reload the desktop and verify a reader-local exact chapter handoff.
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    allowReaderImages=true;
    await row('Tsugi Original Fixture').getByRole('button',{name:'Resume',exact:true}).click();
    await page.locator('.tsugi-chapter-reader').waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter?.id),11);
    assert.equal(await page.evaluate(()=>window.__readerFixture.requests.some(item=>item.kind==='cached-manga'&&item.id===1)),true);
    // Opening a saved ebook uses its original local file and position.
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    await row('Resume PDF fixture').getByRole('button',{name:'Resume',exact:true}).click();
    await page.locator('[data-ui="tsugi-book-reader"]').waitFor();
    await page.locator('[data-ui="book-progress"]').getByText('50%',{exact:true}).waitFor({timeout:30000});
    assert.deepEqual(errors,[]);
    console.log('PASS: cross-media Up next is lazy, source-scoped, non-destructive and resumes exact music, manga and local book records.');
  } finally {await page.close();}
}
