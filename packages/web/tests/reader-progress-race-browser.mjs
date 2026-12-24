// Delayed acknowledgements exercise the real ChapterReader component and
// its native bridge contract without a Windows runtime or personal data.
import assert from 'node:assert/strict';

function installProgressRaceFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
  localStorage.setItem('tsugi-reader-preferences',JSON.stringify({
    mode:'single',width:65,gap:true,rtl:false,fit:'height',
    background:'graphite',focus:false,autoNext:false,wheelZoom:true,resume:true,
  }));
}

export async function verifyReaderProgressRaceBrowser({browser,origin,installDesktopFixture}) {
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64');
  for (const finish of [false,true]) {
    const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(20000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installProgressRaceFixture.toString()})();`});
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.route('**/__tsugi_read/page/*',route=>route.fulfill({contentType:'image/png',body:png}));
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const read=page.locator('[data-page="read"]');
      await read.getByRole('button',{name:/Tsugi Original Fixture/}).first().click();
      await read.locator('.tsugi-chapter-row').filter({hasText:'Chapter 2'}).click();
      const reader=page.locator('.tsugi-chapter-reader');
      await reader.waitFor();
      assert.equal(await reader.getAttribute('data-mode'),'single');
      const shown=async index=>page.waitForFunction(index=>{
        const image=document.querySelector('[data-reader-page="'+index+'"] img');
        return image?.complete&&image.naturalWidth>0;
      },index);
      await shown(0);
      await reader.getByRole('button',{name:'Next page',exact:true}).click();
      await shown(1);
      // With the second page visible, the reader prefetches the final two.
      await page.waitForFunction(()=>window.__readerFixture.requests.some(a=>a.kind==='page'&&a.chapterId===12&&a.index===3));
      // The fixture route returns immediately. Await the preceding confirmed
      // progress before initiating the deliberately outstanding request.
      await page.waitForFunction(()=>window.__readerFixture.progress.some(a=>a.chapterId===12&&a.index===1));
      await page.evaluate(()=>{window.__readerFixture.deferProgressIndex=2;});
      await reader.getByRole('button',{name:'Next page',exact:true}).click();
      await shown(2);
      await page.waitForFunction(()=>typeof window.__readerFixture.completeProgress==='function');
      const session=await page.evaluate(()=>window.__readerFixture.activeChapter.session);
      // Same chapter ID, older session: cannot save or complete the active read.
      const stale=await page.evaluate(async session=>{
        const host=window.aiostreamsApp;
        return await new Promise(resolve=>{
          const unsubscribe=host.subscribe(message=>{
            if(message.type==='read-result'&&message.request==='stale-progress-probe'){
              unsubscribe();resolve(message.error);
            }
          });
          host.send({type:'read-request',request:'stale-progress-probe',action:{kind:'progress',chapterId:12,session:session+'-old',index:3,finished:true}});
        });
      },session);
      assert.equal(stale,'Reading session changed. Open the chapter again.');
      assert.ok(await page.evaluate(()=>!window.__readerFixture.progress.some(a=>a.session?.endsWith('-old'))));
      await page.evaluate(finish => {
        if (finish) window.__readerFixture.failProgressAckOnce = true;
        else window.__readerFixture.failCloseOnce = true;
      }, finish);
      await reader.getByRole('button',{name:'Next page',exact:true}).click();
      await shown(3);
      await reader.getByRole('button',{name:finish?'Finish chapter':'Chapters',exact:true}).click();
      assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),session);
      await page.evaluate(()=>window.__readerFixture.completeProgress());
      if(finish){
        await reader.getByRole('alert').filter({hasText:'Reading progress was not confirmed. Retry the save.'}).waitFor();
        assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),session);
        assert.ok(await page.evaluate(()=>!window.__readerFixture.progress.some(a=>a.chapterId===12&&a.finished)));
        assert.equal(await page.evaluate(() => window.__readerFixture.requests.filter(a => a.kind === 'close-chapter').length), 0);
      } else {
        await reader.getByRole('alert').filter({ hasText: 'Fixture close busy' }).waitFor();
        assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.session), session);
      }
      // Retry the same pending action, not an ordinary page-only save.
      await reader.getByRole('button', { name: 'Retry', exact: true }).click();
      await reader.waitFor({state:'hidden'});
      const evidence=await page.evaluate(session=>{
        const state=window.__readerFixture;
        const save=state.requests.findIndex(a=>a.kind==='progress'&&a.chapterId===12&&a.session===session&&a.index===3);
        const close=state.requests.findIndex(a=>a.kind==='close-chapter'&&a.session===session);
        const closeAttempts = state.requests.filter(a => a.kind === 'close-chapter' && a.session === session).length;
        return {last:state.progress.filter(a=>a.chapterId===12).at(-1),save,close,closeAttempts,active:state.activeChapter};
      },session);
      assert.equal(evidence.last?.session,session);
      assert.equal(evidence.last?.index,3);
      assert.equal(evidence.last?.finished,finish);
      assert.ok(evidence.save>=0&&evidence.close>evidence.save,'latest progress confirmed before release');
      assert.equal(evidence.active,null);
      assert.equal(evidence.closeAttempts, finish ? 1 : 2);
      assert.deepEqual(errors,[]);
    } finally {await page.close();}
  }
  console.log('PASS: Reader drains newer page and completion intents before closing a delayed progress save.');
}
