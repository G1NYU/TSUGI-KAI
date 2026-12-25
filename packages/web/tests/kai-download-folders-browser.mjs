import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyKaiDownloadFoldersBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const artwork=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  const base=origin+'/folder-api',userId='folder-user';
  for(const [width,height] of [[2048,1124],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:width===2048?'no-preference':'reduce'});
    try{
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/folder-api',put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');put('aiostreams-web-servers',[{base,name:'Fixture',lastUsed:1}]);put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'folder-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'folder-user',DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,'folder-user');
      }.toString()})();`});
      await page.routeWebSocket(url=>url.pathname.startsWith('/folder-api/'),()=>{});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        if(url.origin===origin&&!path.startsWith('/folder-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:artwork});
        if(path.endsWith('/System/Info/Public'))return route.fulfill({json:{Id:'folder-server',ServerName:'Fixture',aiostreams:{features:{dropped:1}}}});
        if(path.endsWith('/Users/Me'))return route.fulfill({json:{Id:userId,Name:'Fixture',Configuration:{},Policy:{EnableContentDownloading:true}}});
        if(path.includes('/DisplayPreferences/'))return route.fulfill({json:{CustomPrefs:{}}});
        return route.fulfill({json:{Items:[],TotalRecordCount:0,StartIndex:0}});
      });
      await page.goto(origin+'/#/downloads');
      const view=page.locator('[data-page="downloads"]:not([inert])'),deck=view.locator('[data-ui="glass-folder-deck"]');
      const empty=deck.locator('[data-folder="empty"]');await empty.waitFor();
      assert.equal(await empty.getAttribute('data-count'),'0');assert.equal(await empty.locator('[data-file]').count(),0);
      const emptyGeometry=await empty.evaluate(el=>{
        const center=node=>{const b=node.getBoundingClientRect();return b.x+b.width/2;};
        return {folder:center(el),deck:center(el.closest('.gf-deck')),guidance:center(el.closest('[data-page="downloads"]').querySelector('.gf-empty-guidance'))};
      });
      assert.ok(Math.abs(emptyGeometry.folder-emptyGeometry.deck)<=2&&Math.abs(emptyGeometry.guidance-emptyGeometry.deck)<=2,'centered empty composition '+JSON.stringify(emptyGeometry));
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-aio-folder-empty-${width}.png`)});}
      const build=(id,state,owner=userId,server=base)=>({id,base:server,userId:owner,item:{Id:id,Name:'Fixture '+id,Type:'Movie',ImageTags:{Primary:'fixture'},BackdropImageTags:['fixture']},state,bytes:state==='done'?100000:25,total:100000,addedAt:Date.now()});
      const jobs=[...Array.from({length:6},(_,i)=>build('archive-'+i,'done')),build('ongoing','paused'),build('failed','failed'),build('other-owner','done','different-user'),build('other-server','done',userId,base+'/other')];
      await page.evaluate(jobs=>new Promise((resolve,reject)=>{
        const request=indexedDB.open('aiostreams-web-downloads',1);
        request.onerror=()=>reject(request.error);
        request.onsuccess=()=>{const db=request.result,tx=db.transaction('jobs','readwrite');jobs.forEach(job=>tx.objectStore('jobs').put(job));tx.oncomplete=()=>{db.close();resolve();};tx.onerror=()=>reject(tx.error);};
      }),jobs);
      await page.reload();
      const completed=deck.locator('[data-folder="done"]');await completed.waitFor();
      assert.equal(await completed.getAttribute('data-count'),'6','scope only includes current profile');
      assert.equal(await completed.locator('[data-file]').count(),4,'fan previews at most four records');
      assert.equal(await view.locator('[data-ui="download"]').count(),8,'all jobs remain available');
      assert.equal(await completed.locator('.gf-files').getAttribute('inert'),'');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-download-folders-closed-${width}.png`)});
      if(width===2048){
        await completed.locator('.gf-hit').hover();
        assert.equal(await completed.locator('.gf-front').evaluate(node=>getComputedStyle(node).getPropertyValue('--gf-hinge').trim()),'-11deg','actual pointer hover hinges the glass');
      }
      await completed.locator('.gf-hit').focus();await completed.locator('.gf-hit').press('Enter');
      assert.equal(await completed.locator('.gf-hit').getAttribute('aria-expanded'),'true');
      assert.equal(await completed.locator('.gf-files').getAttribute('inert'),null);
      await completed.scrollIntoViewIfNeeded();
      await completed.evaluate(async node=>{await Promise.allSettled(node.getAnimations({subtree:true}).map(animation=>animation.finished));});
      const geometry=await completed.evaluate(node=>{
        const bounds=el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
        const style=getComputedStyle(node.querySelector('.gf-front'));
        return {root:bounds(node),title:bounds(node.querySelector('.gf-label')),titleFits:node.querySelector('.gf-title').scrollWidth<=node.querySelector('.gf-title').clientWidth+1,titleFont:parseFloat(getComputedStyle(node.querySelector('.gf-title')).fontSize)*Number(getComputedStyle(node).getPropertyValue('--gf-scale')),metaFont:parseFloat(getComputedStyle(node.querySelector('.gf-meta')).fontSize)*Number(getComputedStyle(node).getPropertyValue('--gf-scale')),key:bounds(node.querySelector('.gf-key')),files:[...node.querySelectorAll('.gf-sheet')].map(bounds),hinge:style.getPropertyValue('--gf-hinge').trim(),clip:style.clipPath,blur:style.backdropFilter,label:node.querySelector('.gf-meta')?.textContent};
      });
      assert.equal(geometry.label,'6 files');assert.equal(geometry.hinge,'-24deg');assert.match(geometry.clip,/path/);assert.match(geometry.blur,/blur\(22px\)/);
      assert.ok(geometry.key.width>=44&&geometry.key.height>=44,'folder key has a comfortable hit target');
      assert.ok(geometry.root.width<=(width===2048?241:226)&&geometry.root.width>=205,'folder is deliberately smaller '+JSON.stringify(geometry.root));
      assert.ok(geometry.titleFont>=13&&geometry.metaFont>=12&&geometry.titleFits,'scaled text remains readable without truncating the group title');
      assert.ok(geometry.title.right<=geometry.key.left-2,'label has clearance from the key');
      assert.ok(geometry.files.every(file=>file.left>=-1&&file.right<=width+1),'open fan is visible in viewport '+JSON.stringify(geometry));
      if(screenshotDir){await page.screenshot({path:join(screenshotDir,`kai-aio-download-folders-${width}.png`)});}
      const card=completed.locator('[data-file="archive-0"]');
      await card.focus();await card.press('Enter');
      const actual=view.locator('[data-download-id="archive-0"] [data-ui="download-image"]');await actual.waitFor();
      assert.ok(await actual.evaluate(el=>document.activeElement===el),'actual row receives focus');
      const topCard=completed.locator('[data-file="archive-3"]');
      await completed.scrollIntoViewIfNeeded();
      const hit=await topCard.evaluate(el=>{
        const b=el.getBoundingClientRect();
        for(let y=b.top+8;y<b.bottom-8;y+=8)for(let x=b.left+8;x<b.right-8;x+=8){
          const hit=document.elementFromPoint(x,y);if(hit&&el.contains(hit))return {x,y};
        }
        return null;
      });
      assert.ok(hit,'top fan card has a real exposed pointer target');await page.mouse.click(hit.x,hit.y);
      assert.ok(await view.locator('[data-download-id="archive-3"] [data-ui="download-image"]').evaluate(el=>document.activeElement===el));
      await completed.locator('.gf-key').click();
      assert.ok(await view.locator('[data-ui="downloads-section"][data-name="done"]').evaluate(el=>document.activeElement===el));
      // The compact floating navigation may cover rows during scrolling, but a
      // folder jump must bring the matching row and its actions fully into reach.
      const attention=deck.locator('[data-folder="attention"]');
      await attention.locator('[data-file="failed"]').focus();
      await attention.locator('[data-file="failed"]').press('Enter');
      const failed=view.locator('[data-download-id="failed"]');
      const failedMore=failed.locator('[data-name="more"]');
      await failedMore.click();
      assert.ok(await page.getByRole('menuitem',{name:'Cancel',exact:true}).isVisible(),'failed download actions remain reachable above the floating navigation');
      await page.keyboard.press('Escape');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-download-attention-${width}.png`)});
      console.log('PASS actual Kai AIO downloads folder',width,geometry);
    } catch(error){
      console.log('AIO folder failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000),folders:[...document.querySelectorAll('[data-folder]')].map(node=>node.dataset.folder)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-aio-folders-failure-${width}.png`)});
      throw error;
    } finally {await page.close();}
  }
}
