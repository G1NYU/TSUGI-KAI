import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** Browser proof for real settings actions; the local book fixture can hold
 * the second hash so a genuinely determinate state is visible and testable. */
export async function verifySettingsInteractionMotionBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [width,height,reducedMotion] of [[2048,1124,'no-preference'],[430,844,'reduce']]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion,acceptDownloads:true});
    page.setDefaultTimeout(15000);
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'});
      await page.goto(origin);
      const capture=async (name,live=false)=>{
        if (!screenshotDir) return;
        await mkdir(screenshotDir,{recursive:true});
        await page.screenshot({path:join(screenshotDir,name+'-'+width+'.png'),animations:live?'allow':'disabled'});
      };
      await page.evaluate(async () => {
        await new Promise((resolve,reject) => {
          const request=indexedDB.open('tsugi-local-books-v1',1);
          request.onupgradeneeded=()=>{
            request.result.createObjectStore('books',{keyPath:'id'});
            request.result.createObjectStore('files');
          };
          request.onerror=()=>reject(request.error);
          request.onsuccess=()=>{
            const db=request.result;
            const tx=db.transaction(['books','files'],'readwrite');
            for (const [i,name] of [[2,'First fixture.pdf'],[1,'Held fixture.pdf']]) {
              const id=i.toString(16).repeat(32);
              const file=new Blob(['%PDF fixture '+i],{type:'application/pdf'});
              tx.objectStore('books').put({id,name,title:name.replace('.pdf',''),format:'pdf',size:file.size,addedAt:i});
              tx.objectStore('files').put(file,id);
            }
            tx.oncomplete=()=>{db.close();resolve();};
            tx.onerror=()=>{db.close();reject(tx.error);};
          };
        });
        const stream=File.prototype.stream;
        File.prototype.stream=function(){
          if(this.name!=='Held fixture.pdf') return stream.call(this);
          const file=this;
          return new ReadableStream({start(controller){
            window.__releaseBookHash=async ()=>{
              File.prototype.stream=stream;
              controller.enqueue(new Uint8Array(await file.arrayBuffer()));
              controller.close();
            };
          }});
        };
      });
      const open=()=>page.getByRole('button',{name:'App settings',exact:true}).first().click();
      await open();
      const settings=page.getByRole('dialog',{name:'App settings',exact:true});
      const book=settings.getByRole('region',{name:'Book progress backup',exact:true});
      const exportButton=book.getByRole('button',{name:'Export book progress',exact:true});
      await exportButton.scrollIntoViewIfNeeded();
      const box=await exportButton.boundingBox();
      const downloaded=page.waitForEvent('download');
      downloaded.catch(()=>{}); // Preserve the actual failure if this page exits before release.
      await exportButton.press('Enter');
      const fill=exportButton.locator('.tsugi-backup-progress-fill');
      await fill.waitFor();
      assert.equal(await fill.evaluate(node=>node.style.transform),'scaleX(0.5)','button reflects precisely one of two hashed books');
      assert.equal(await exportButton.getAttribute('aria-busy'),'true');
      assert.equal(await exportButton.getAttribute('aria-disabled'),'true','duplicate activation is blocked while hashing');
      assert.ok(await exportButton.evaluate(node=>node===document.activeElement), 'export keeps the current keyboard focus');
      const progressBox=await exportButton.boundingBox();
      assert.deepEqual([progressBox.width,progressBox.height,progressBox.x],[box.width,box.height,box.x],'progress keeps the outer button stable');
      assert.match(await book.getByRole('status').textContent(),/1\s*\/\s*2/);
      if (reducedMotion==='reduce') assert.equal(await fill.evaluate(node=>getComputedStyle(node).transitionDuration),'0s');
      await capture('settings-book-progress');
      await page.evaluate(()=>window.__releaseBookHash());
      const file=await downloaded;
      assert.equal(file.suggestedFilename(),'tsugi-book-progress.json');
      assert.equal(JSON.parse(await readFile(await file.path(),'utf8')).books.length,2);
      await fill.waitFor({state:'detached'});
      assert.equal(await exportButton.getAttribute('aria-busy'),null);

      await settings.getByRole('button',{name:'Manage Watch addons',exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'Watch addon manager',exact:true});
      const profiles=dialog.locator('[data-ui="stremio-profile-management"]');
      const profileName=profiles.getByLabel('New profile name',{exact:true});
      await profileName.fill('Hold motion fixture');
      await profiles.getByRole('button',{name:'Create profile',exact:true}).click();
      const options=profiles.getByRole('combobox',{name:'Active addon profile',exact:true});
      const fixture=options.locator('option').filter({hasText:'Hold motion fixture'});
      await fixture.waitFor({state:'attached'});
      await options.selectOption({label:'Default'});
      await profiles.getByText('Delete an inactive profile',{exact:true}).click();
      await profiles.getByRole('combobox',{name:'Profile to delete',exact:true}).selectOption({label:'Hold motion fixture'});
      const deleteButton=profiles.getByRole('button',{name:'Delete profile',exact:true});
      assert.ok(await deleteButton.isDisabled(),'typing the exact name remains required');
      await profiles.getByLabel('Confirm profile name',{exact:true}).fill('Hold motion fixture');
      await deleteButton.click({delay:80});
      assert.equal(await fixture.count(),1,'short pointer hold never confirms');
      const deletes=()=>page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.kind==='profile-remove').length);
      assert.equal(await deletes(),0);
      const danger=await deleteButton.boundingBox();
      await page.mouse.move(danger.x+danger.width/2,danger.y+danger.height/2);
      await page.mouse.down();
      try {
        assert.equal(await deleteButton.getAttribute('data-holding'),'true');
        if (reducedMotion==='no-preference') {
          await page.waitForFunction(button=>{
            const transform=getComputedStyle(button,'::before').transform;
            const ratio=transform==='none'?0:new DOMMatrix(transform).a;
            return ratio>.1;
          },await deleteButton.elementHandle());
        } else {
          assert.equal(await deleteButton.evaluate(node=>getComputedStyle(node,'::before').transitionDuration),'0s');
        }
        await capture('settings-profile-hold',true);
        await page.mouse.move(1,1);
      } finally {await page.mouse.up();}
      assert.equal(await deletes(),0,'moving outside aborts even when held');
      assert.equal(await deleteButton.getAttribute('data-holding'),'false');
      if(reducedMotion==='no-preference') await deleteButton.click({delay:1330});
      else await deleteButton.press('Enter');
      await fixture.waitFor({state:'detached'});
      assert.equal(await deletes(),1,'exactly one confirmed callback fires');
      console.log(`PASS: real settings export measurably progresses without changing the button target; profile confirmation guards short presses and cancel/keyboard at ${width}px.`);
    } catch (error) {
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,'settings-interaction-error-'+width+'.png')}).catch(()=>{});
      throw error;
    } finally {await page.close();}
  }
}
