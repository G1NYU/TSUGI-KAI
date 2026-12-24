import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

const KEY='tsugi-light-novels-v1';
const LINKS='tsugi-lnreader-shelf-links-v1';
const id=n=>n.toString(16).padStart(32,'0');
const row=(n,patch={})=>({id:id(n),title:`Shelf entry ${n}`,edition:'English print',status:'reading',volume:2,chapter:19,bookId:null,updatedAt:n,...patch});

export async function verifyLightNovelShelfTransferBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  async function setup(entries,links=[],expectLocalArtworkLookup=false) {
    const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce',acceptDownloads:true});
    page.setDefaultTimeout(20_000);
    const errors=[],remote=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();if(window.top===window){
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');window.__readerFixture.installed=true;
      if(!localStorage.getItem(${JSON.stringify(KEY)})){
        localStorage.setItem(${JSON.stringify(KEY)},${JSON.stringify(JSON.stringify({version:1,entries}))});
        localStorage.setItem(${JSON.stringify(LINKS)},${JSON.stringify(JSON.stringify(links))});
      }
    }`});
    await page.route('**/*',route=>{
      const request=route.request().url();
      if(request.startsWith(origin+'/'))return route.continue();
      if(request.includes('mangabaka.org'))remote.push(request);
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="read"]').getByRole('button',{name:'Books',exact:true}).click();
    const books=page.locator('[data-page="books"]');
    const opening=books.getByRole('button',{name:'Light Novels',exact:true});
    if(expectLocalArtworkLookup)await Promise.all([
      page.waitForRequest(request=>new URL(request.url()).searchParams.get('q')===entries[0].title&&request.url().includes('api.mangabaka.org')),
      opening.click(),
    ]);else await opening.click();
    const shelf=books.locator('[data-ui="tsugi-light-novels"]');
    const opener=shelf.getByRole('button',{name:'Light Novel shelf backup',exact:true});
    return {page,shelf,opener,errors,remote};
  }

  const sourceRow=row(1,{ title:'Matched title',edition:'Reader source · novels/raw-edition?signature=never-export',bookId:id(100) });
  const sourceLink={sourceKey:'test/reader:fiction',novel:{name:'Matched title',path:'/novels/raw-edition?signature=never-export'},chapter:'/chapters/raw-chapter',chapterName:'Chapter one',paragraph:29};
  const originShelf=await setup([sourceRow,row(2,{title:'Matched title',catalogue:{provider:'mangabaka',id:84752}})],[[id(1),sourceLink]]);
  let exported;
  try {
    const {page,opener,errors}=originShelf;
    await opener.click();
    await page.getByRole('menuitem',{name:'Export shelf backup',exact:true}).click();
    const dialogue=page.getByRole('dialog',{name:'Light Novel shelf backup'});
    await dialogue.getByText('Titles to export: 2',{exact:true}).waitFor();
    await dialogue.getByText('Edition labels omitted for privacy: 1',{exact:true}).waitFor();
    const [download]=await Promise.all([
      page.waitForEvent('download'),dialogue.getByRole('button',{name:'Save shelf backup',exact:true}).click(),
    ]);
    assert.equal(download.suggestedFilename(),'tsugi-light-novel-shelf.json');
    const stream=await download.createReadStream();
    const bytes=[];for await(const chunk of stream)bytes.push(chunk);
    exported=Buffer.concat(bytes);
    assert.doesNotMatch(exported.toString(),/bookId|sourceKey|raw-edition|never-export|raw-chapter|paragraph/);
    assert.deepEqual(JSON.parse(exported).entries.map(row=>[row.id,row.catalogue?.id,row.chapter]),[[id(1),undefined,19],[id(2),84752,19]]);
    assert.deepEqual(errors,[]);
  } finally { await originShelf.page.close(); }

  const existing=row(1,{title:'Matched title',status:'completed',chapter:78,bookId:id(101)});
  const target=await setup([existing],[[id(1),sourceLink]],true);
  try {
    const {page,shelf,opener,errors,remote}=target;
    const dialogue=page.getByRole('dialog',{name:'Light Novel shelf backup'});
    const original=await page.evaluate(key=>localStorage.getItem(key),LINKS);
    remote.length=0; // Ignore the pre-existing title's normal shelf-opening lookup.
    const preview=async()=>{
      await opener.click();
      const [chooser]=await Promise.all([page.waitForEvent('filechooser'),page.getByRole('menuitem',{name:'Import shelf backup',exact:true}).click()]);
      await chooser.setFiles({name:'tsugi-light-novel-shelf.json',mimeType:'application/json',buffer:exported});
      await dialogue.getByRole('button',{name:'Add reviewed titles',exact:true}).waitFor();
    };
    await preview();
    assert.deepEqual(await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).entries,KEY),[existing]);
    await page.keyboard.press('Escape');
    await dialogue.waitFor({state:'hidden'});
    assert.equal(await shelf.getByRole('list',{name:'Saved light novels'}).getByRole('listitem').count(),1);
    await preview();
    const summary=await dialogue.getByRole('term').allTextContents();
    assert.deepEqual(summary,['To add','Already saved','Conflicts skipped']);
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:800});
      assert.ok(await dialogue.evaluate(el=>el.clientWidth+1>=el.scrollWidth),`preview fits at ${width}px`);
      const positions=await dialogue.locator('[aria-label="Shelf import summary"] dd').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().top));
      assert.equal(new Set(positions).size,1,`count baselines stay aligned when their labels wrap at ${width}px`);
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`light-novel-transfer-${width}.png`)});}
    }
    await dialogue.getByRole('button',{name:'Add reviewed titles',exact:true}).click();
    await dialogue.waitFor({state:'hidden'});
    await shelf.getByRole('status').filter({hasText:'Added 1 to your Light Novel shelf.'}).waitFor();
    assert.equal(await shelf.getByRole('list',{name:'Saved light novels'}).getByRole('listitem').count(),2);
    const stored=await page.evaluate(key=>JSON.parse(localStorage.getItem(key)).entries,KEY);
    assert.deepEqual(stored[0],existing);
    assert.deepEqual(stored[1].catalogue,{provider:'mangabaka',id:84752});
    assert.equal(stored[1].bookId,null);
    assert.equal(await page.evaluate(key=>localStorage.getItem(key),LINKS),original);
    assert.deepEqual(remote,[],'preview and restore do not even fetch catalogue cover metadata');
    assert.deepEqual(errors,[]);
    console.log('PASS: Light Novel shelf backup explicitly exports metadata, previews import, cancels cleanly, and restores a distinct exact edition without network or changing existing progress.');
  } finally { await target.page.close(); }
}
