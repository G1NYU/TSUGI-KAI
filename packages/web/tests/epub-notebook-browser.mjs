import assert from 'node:assert/strict';
import { epubFixture,pdfFixture } from './ebook-fixtures.mjs';

export async function verifyEpubNotebookBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:720,height:920},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(25000);
  const frameOrigin=origin.replace('127.0.0.1','localhost');
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${(function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"read"');
      window.__readerFixture.installed=true;
    }).toString()})();`});
    const external=[];
    await page.route('**/*',route=>{
      const target=new URL(route.request().url());
      if(target.origin===origin||target.origin===frameOrigin&&target.pathname.startsWith('/tsugi-books/'))return route.continue();
      external.push(target.hostname);return route.abort();
    });
    const books=page.locator('[data-page="books"]');
    async function openShelf(){await page.getByRole('button',{name:'Books',exact:true}).first().click();await books.waitFor();}
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await openShelf();
    await books.getByLabel('Choose ebook files').setInputFiles([
      {name:'Notebook fixture.epub',mimeType:'application/epub+zip',buffer:epubFixture()},
      {name:'Plain PDF sample.pdf',mimeType:'application/pdf',buffer:pdfFixture()},
    ]);
    const reader=books.locator('[data-ui="tsugi-book-reader"]');
    const openBook=async title=>{await books.locator('.tsugi-manga-card').filter({hasText:title}).click();await books.getByRole('button',{name:/^(Read book|Resume reading)$/}).click();};
    const notes=page.getByRole('dialog',{name:'Reading notes',exact:true});
    const button=reader.getByRole('button',{name:'Notes',exact:true});
    await openBook('Notebook fixture');
    await button.waitFor();
    const first='Original words for the first chapter.';
    async function frame(){
      const found=page.frames().find(item=>item.url().startsWith(frameOrigin+'/tsugi-books/index.html'));
      assert.ok(found);
      await found.waitForFunction(text=>document.querySelector('foliate-view')?.renderer?.getContents?.().some(item=>item.doc?.body?.textContent.includes(text)),first);
      return found;
    }
    let readingFrame=await frame();
    await readingFrame.evaluate(text=>{
      const doc=document.querySelector('foliate-view').renderer.getContents().find(({doc})=>doc?.body?.textContent.includes(text)).doc;
      const paragraph=[...doc.querySelectorAll('p')].find(row=>row.textContent===text);
      const range=doc.createRange();range.selectNodeContents(paragraph);
      const selection=doc.getSelection();selection.removeAllRanges();selection.addRange(range);
    },first);
    await button.click();
    await notes.getByText(first,{exact:true}).waitFor();
    await notes.getByRole('textbox',{name:'Note (optional)',exact:true}).fill('A private EPUB notebook entry');
    await notes.getByRole('button',{name:'Save',exact:true}).click();
    await notes.getByText('A private EPUB notebook entry',{exact:true}).waitFor();
    await notes.getByRole('button',{name:'Done',exact:true}).click();
    async function verifyHighlight(frame){
      await frame.waitForFunction(text=>document.querySelector('foliate-view').renderer.getContents().some(({doc})=>
        [...(doc?.defaultView?.CSS?.highlights?.get('tsugi-epub-note')??[])].some(range=>range.toString()===text)),first);
      assert.equal(await frame.evaluate(()=>document.querySelector('foliate-view').renderer.getContents().some(({doc})=>doc?.body?.hasAttribute('data-unsafe-script-ran'))),false);
    }
    await verifyHighlight(readingFrame);
    const settings=reader.getByRole('button',{name:'Reading settings',exact:true});
    await settings.click();
    await reader.getByRole('button',{name:'Sepia',exact:true}).click();
    await settings.click();
    await verifyHighlight(readingFrame);
    await page.setViewportSize({width:390,height:840});
    assert.equal(await reader.locator('.tsugi-book-tools').evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    await reader.getByRole('button',{name:'Back to books',exact:true}).click();
    await page.reload({waitUntil:'domcontentloaded'});
    await openShelf();
    await openBook('Tsugi Original EPUB');
    await button.waitFor();
    readingFrame=await frame();
    await verifyHighlight(readingFrame);
    await button.click();
    await notes.getByText('A private EPUB notebook entry',{exact:true}).waitFor();
    await notes.getByRole('button',{name:'Go to passage',exact:true}).click();
    await notes.waitFor({state:'hidden'});
    await verifyHighlight(readingFrame);
    await reader.getByRole('button',{name:'Back to books',exact:true}).click();
    await openBook('Plain PDF sample');
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    assert.equal(await button.count(),0,'PDF keeps its existing reader without a Notes action');
    assert.deepEqual(errors,[]);
    assert.ok(external.every(domain=>!domain.includes('unsafe-fixture')));
    console.log('PASS: isolated EPUB notes persist and reapply to the exact selected passage after reflow and reload. PDF and untrusted book scripts stay isolated.');
  }finally{await page.close();}
}
