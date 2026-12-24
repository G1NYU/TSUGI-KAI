import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyNovelDownloadsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport:{ width:1440, height:900 }, locale:'en-GB', reducedMotion:'reduce' });
  page.setDefaultTimeout(20_000);
  const repo = 'https://raw.githubusercontent.com/LNReader/lnreader-plugins/';
  const revision = 'd'.repeat(40);
  const bundle = '/.js/src/plugins/english/downloadfixture.js';
  const ref = 'https://api.github.com/repos/LNReader/lnreader-plugins/git/ref/heads/plugins/v3.0.0';
  const manifest = [{ id:'downloadfixture', name:'Offline Fiction', lang:'English', site:'https://fiction.example.org/', version:'1.0.0', url:repo+'plugins/v3.0.0'+bundle }];
  const program = `
    const { fetchText } = require('@libs/fetch');
    module.exports.default = {
      id:'downloadfixture',site:'https://fiction.example.org/',version:'1.0.0',
      popularNovels: async () => JSON.parse(await fetchText('/popular')),
      searchNovels: async () => JSON.parse(await fetchText('/popular')),
      parseNovel: async path => JSON.parse(await fetchText(path)),
      parseChapter: async path => fetchText(path),
    };`;
  const errors = [], external = [];
  let sourceDisabled = false;
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content:`(${installDesktopFixture.toString()})();(${function () {
      if(window.top!==window)return;
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      const base=window.aiostreamsApp, handlers=new Set();
      const novels=['a','b'].map(id=>({ name:'Original offline novel', author:'Fixture author', path:'/titles/'+id }));
      const sourceCalls=window.__novelDownloadFixture=[];
      window.aiostreamsApp = { ...base, novelSources:true,
        subscribe(fn){ handlers.add(fn);const stop=base.subscribe(fn);return()=>{handlers.delete(fn);stop();}; },
        send(msg){
          const a=msg.action;
          if(msg.type!=='read-request'||!a?.kind?.startsWith('novel-'))return base.send(msg);
          sourceCalls.push(a);
          queueMicrotask(()=>{
            let data,error;
            if(a.kind==='novel-approve')data={ approved:true };
            else if(a.kind==='novel-revoke')data={ revoked:true };
            else if(a.kind==='novel-end')data={ closed:true };
            else if(localStorage.getItem('offline-fixture-disabled'))error='lnreader-site-unavailable';
            else if(a.kind==='novel-begin')data={ session:'novel-1' };
            else if(a.kind==='novel-get'){
              const url=new URL(a.url);
              if(url.pathname==='/popular')data={ text:JSON.stringify(novels),status:200,url:url.href };
              else if(url.pathname.startsWith('/titles/')){
                const id=url.pathname.split('/').at(-1);
                data={ text:JSON.stringify({name:'Original offline novel',chapters:[
                  {name:'Opening',path:'/chapter/'+id+'/1'}, {name:'🔒 Future chapter',path:'/chapter/'+id+'/2'},
                  {name:'Middle',path:'/chapter/'+id+'/3'}, {name:'Closing',path:'/chapter/'+id+'/4'},
                ]}),status:200,url:url.href };
              } else if(url.pathname.startsWith('/chapter/')) {
                const [, , id, chapter]=url.pathname.split('/');
                if(localStorage.getItem('offline-fixture-fail-chapter')===url.pathname)error='lnreader-empty-chapter';
                else data={ text:'<p>Text from edition '+id+', chapter '+chapter+'.</p><p><em>Only the words are stored.</em></p>'+
                  Array.from({length:36},(_,index)=>'<p>Reading paragraph '+index+' of a longer downloaded novel chapter.</p>').join(''),status:200,url:url.href };
              } else error='lnreader-site-unavailable';
            }
            handlers.forEach(fn=>fn({type:'read-result',request:msg.request,data,error}));
          });
        },
      };
    }.toString()})();` });
    await page.route('**/*', route => {
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.continue();
      external.push(url);
      if(sourceDisabled)return route.abort();
      const headers={'access-control-allow-origin':'*'};
      if(url===ref)return route.fulfill({headers,json:{ref:'refs/heads/plugins/v3.0.0',object:{type:'commit',sha:revision}}});
      if(url===repo+revision+'/.dist/plugins.min.json')return route.fulfill({headers,json:manifest});
      if(url===repo+revision+bundle)return route.fulfill({headers,contentType:'text/plain',body:program});
      return route.abort();
    });
    const books=page.locator('[data-page="books"]');
    const shelf=books.locator('[data-ui="tsugi-light-novels"]');
    const workspace=shelf.locator('[data-ui="lnreader-extensions"]');
    const novelNav=shelf.getByRole('navigation',{name:'Light Novels views'});
    const nativeCalls=()=>page.evaluate(()=>window.__novelDownloadFixture.map(row=>({kind:row.kind,url:row.url})));
    const enter=async()=>{
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.locator('[data-page="read"]').getByRole('button',{name:'Light Novels',exact:true}).click();
      await shelf.waitFor();
    };
    await enter();
    await novelNav.getByRole('button',{name:'Extensions',exact:true}).click();
    await workspace.getByRole('button',{name:'Load repository',exact:true}).click();
    await workspace.getByRole('button',{name:'Install Offline Fiction',exact:true}).click();
    await workspace.getByRole('list',{name:'Installed novel extensions'}).getByRole('button',{name:'Browse',exact:true}).click();
    const titles=workspace.getByRole('button',{name:'View chapters for Original offline novel',exact:true});
    await titles.nth(1).waitFor();
    await titles.first().click();
    const chapters=workspace.getByRole('list',{name:'Source chapters'});
    const bookmark=chapters.getByRole('button',{name:'Bookmark Opening',exact:true});
    const download=chapters.getByRole('button',{name:'Download Opening',exact:true});
    assert.ok(await chapters.getByRole('button',{name:'Download Future chapter',exact:true}).isDisabled());
    await bookmark.click();
    assert.equal(await bookmark.getAttribute('aria-pressed'),'true');
    assert.ok(await download.evaluate(el=>el.previousElementSibling?.getAttribute('aria-pressed')==='true'),'download is beside the chapter bookmark');
    await download.click();
    await workspace.getByText('Chapter saved for offline reading.',{exact:true}).waitFor();
    const saved=chapters.getByRole('button',{name:'Downloaded: Opening',exact:true});
    assert.ok(await saved.isDisabled());
    assert.equal((await nativeCalls()).filter(row=>row.kind==='novel-get'&&row.url?.endsWith('/chapter/a/1')).length,1);
    await chapters.getByRole('button',{name:'Opening',exact:true}).click();
    await workspace.getByText('Text from edition a, chapter 1.',{exact:true}).waitFor();
    assert.equal((await nativeCalls()).filter(row=>row.kind==='novel-get'&&row.url?.endsWith('/chapter/a/1')).length,1,'normal chapter entry uses its exact cached copy');
    await workspace.getByRole('button',{name:'Chapter list',exact:true}).click();
    if(screenshotDir){
      await mkdir(screenshotDir,{recursive:true});
      await chapters.scrollIntoViewIfNeeded();
      await page.screenshot({path:join(screenshotDir,'novel-download-chapter.png'),animations:'disabled'});
    }
    await workspace.getByRole('button',{name:'Back to results',exact:true}).click();
    await titles.nth(1).click();
    assert.equal(await bookmark.getAttribute('aria-pressed'),'false');
    await chapters.getByRole('button',{name:'Opening',exact:true}).click();
    await workspace.getByText('Text from edition b, chapter 1.',{exact:true}).waitFor();
    await workspace.getByRole('button',{name:'Chapter list',exact:true}).click();

    // Same title and chapter labels are not treated as the same edition. A
    // failing chapter must not prevent a later selected chapter from saving.
    await page.evaluate(()=>localStorage.setItem('offline-fixture-fail-chapter','/chapter/b/3'));
    const select=label=>chapters.getByRole('checkbox',{name:'Select chapter '+label,exact:true});
    const downloadSelected=workspace.getByRole('button',{name:'Download selected',exact:true});
    const batchStatus=workspace.locator('[data-ui="novel-batch-progress"]').getByRole('status');
    assert.ok(await select('Future chapter').isDisabled());
    await select('Middle').focus(); await page.keyboard.press('Space');
    await select('Closing').check();
    assert.ok(await workspace.getByRole('checkbox',{name:'Select visible chapters',exact:true}).evaluate(el=>el.indeterminate));
    await downloadSelected.focus(); await page.keyboard.press('Enter');
    await batchStatus.getByText(/Saved 1 of 2 selected chapters/).waitFor();
    assert.match(await batchStatus.innerText(),/Failed: 1/);
    assert.ok(await select('Middle').isChecked());
    assert.ok(await select('Closing').isDisabled(),'a successful chapter remains saved and cannot be selected again');
    await workspace.getByText('Download errors',{exact:true}).click();
    await workspace.getByText(/Middle:/).waitFor();
    if(screenshotDir){
      await mkdir(screenshotDir,{recursive:true});
      await page.screenshot({path:join(screenshotDir,'novel-download-batch-wide.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:390,height:700});
    assert.ok(await chapters.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'chapter selection fits a compact screen');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'novel-download-batch-compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>localStorage.removeItem('offline-fixture-fail-chapter'));
    await downloadSelected.click();
    await batchStatus.getByText(/Saved 1 of 1 selected chapters/).waitFor();
    const batchPaths=(await nativeCalls()).filter(row=>row.kind==='novel-get'&&/\/chapter\/[ab]\/[234]$/u.test(row.url)).map(row=>new URL(row.url).pathname);
    assert.deepEqual(batchPaths,['/chapter/b/3','/chapter/b/4','/chapter/b/3'],'retry fetches only the failed exact chapter; no locked or previously saved request');
    await novelNav.getByRole('button',{name:'Downloads',exact:true}).click();
    const batchRows=workspace.getByRole('list',{name:'Saved novel chapters'});
    for (const name of ['Middle','Closing']) {
      const row=batchRows.getByRole('listitem').filter({hasText:name});
      await row.getByRole('button',{name:'Remove download',exact:true}).click();
      await row.getByRole('button',{name:'Confirm removal',exact:true}).click();
      await row.waitFor({state:'hidden'});
    }

    await novelNav.getByRole('button',{name:'Extensions',exact:true}).click();
    await workspace.getByRole('list',{name:'Installed novel extensions'}).getByRole('button',{name:'Uninstall Offline Fiction',exact:true}).click();
    await workspace.getByText(/Removed Offline Fiction/).waitFor();
    await page.evaluate(()=>localStorage.setItem('offline-fixture-disabled','1'));
    sourceDisabled=true;
    await enter();
    await novelNav.getByRole('button',{name:'Downloads',exact:true}).click();
    const savedRows=workspace.getByRole('list',{name:'Saved novel chapters'});
    await savedRows.waitFor();
    assert.equal(await savedRows.getByRole('listitem').count(),1);
    await page.setViewportSize({width:390,height:700});
    assert.ok(await savedRows.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'download actions fit a compact screen');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'novel-downloads-compact.png'),animations:'disabled'});
    const beforeExternal=external.length;
    await savedRows.getByRole('button',{name:'Read offline',exact:true}).click();
    const reader=workspace.getByRole('article',{name:'Opening',exact:true});
    await reader.getByText('Text from edition a, chapter 1.',{exact:true}).waitFor();
    await reader.getByText('Only the words are stored.',{exact:true}).waitFor();
    assert.equal(await reader.locator('[data-paragraph] em').count(),0,'saved chapter contains only inert text');
    assert.deepEqual(await nativeCalls(),[],'offline reading does not invoke an installed source or native transport');
    assert.deepEqual(external.slice(beforeExternal),[],'opening the cached text did not fetch external assets');
    await reader.locator('[data-paragraph="18"]').evaluate(node=>node.scrollIntoView({block:'start'}));
    const savedPosition=()=>page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-lnreader-offline-v1');
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try {
        const rows=await new Promise((resolve,reject)=>{
          const request=db.transaction('chapters').objectStore('chapters').getAll();
          request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
        });
        return rows[0]?.paragraph;
      } finally { db.close(); }
    });
    let at;
    for(let i=0;i<60;i++){
      at=await savedPosition();
      if(Number.isInteger(at)&&Math.abs(at-18)<=1)break;
      await new Promise(resolve=>setTimeout(resolve,100));
    }
    assert.ok(Number.isInteger(at)&&Math.abs(at-18)<=1,`expected to store paragraph 18, got ${at}`);
    await enter();
    await novelNav.getByRole('button',{name:'Downloads',exact:true}).click();
    const beforeResume=external.length;
    await savedRows.getByRole('button',{name:'Read offline',exact:true}).click();
    await page.waitForFunction(position=>{
      const row=document.querySelector('.tsugi-lnreader-reading [data-paragraph="'+position+'"]');
      const box=row?.getBoundingClientRect();return box&&box.top>=0&&box.top<innerHeight*0.75;
    },at,{timeout:10000}).catch(async error=>{
      const bounds=await page.evaluate(position=>{
        const rows=[...document.querySelectorAll('.tsugi-lnreader-reading [data-paragraph]')];
        return {position,window:innerHeight,neighbors:rows.slice(position-2,position+4).map(row=>[row.getAttribute('data-paragraph'),row.getBoundingClientRect().top,row.getBoundingClientRect().bottom])};
      },at);
      throw new Error('Offline resume geometry '+JSON.stringify(bounds),{cause:error});
    });
    assert.deepEqual(await nativeCalls(),[],'restoring an offline position still does not start a source');
    assert.deepEqual(external.slice(beforeResume).filter(value=>/fiction\.example\.org|githubusercontent\.com|api\.github\.com|mangabaka\.org|openlibrary\.org/u.test(value)),
      [],'offline resume did not contact the source or a Reader catalogue');
    await workspace.locator('[data-ui="reader-desk"]').getByRole('button',{name:'Back to downloads',exact:true}).click();
    await savedRows.getByRole('button',{name:'Remove download',exact:true}).click();
    await savedRows.getByRole('button',{name:'Cancel',exact:true}).click();
    await savedRows.getByRole('button',{name:'Remove download',exact:true}).click();
    await savedRows.getByRole('button',{name:'Confirm removal',exact:true}).click();
    await workspace.getByRole('heading',{name:'No saved chapters',exact:true}).waitFor();
    await enter();
    await novelNav.getByRole('button',{name:'Downloads',exact:true}).click();
    await workspace.getByRole('heading',{name:'No saved chapters',exact:true}).waitFor();
    const storedCounts=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-lnreader-offline-v1');
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try {
        const tx=db.transaction(['chapters','text']);
        return await Promise.all(['chapters','text'].map(table=>new Promise((resolve,reject)=>{
          const request=tx.objectStore(table).count();request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
        })));
      } finally { db.close(); }
    });
    assert.deepEqual(storedCounts,[0,0],'removing a download deletes both metadata and offline text');
    assert.deepEqual(errors,[]);
    console.log('PASS: novel bookmarks and exact chapter downloads, safe offline reading and retained position after uninstall/reload, and durable removal.');
  } catch (reason) {
    if(screenshotDir) {
      await mkdir(screenshotDir,{recursive:true});
      await page.screenshot({path:join(screenshotDir,'novel-download-failure.png'),animations:'disabled'}).catch(()=>{});
    }
    throw reason;
  } finally { await page.close(); }
}
