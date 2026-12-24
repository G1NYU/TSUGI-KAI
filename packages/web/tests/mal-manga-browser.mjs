import assert from 'node:assert/strict';
import { gzipSync } from 'node:zlib';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// Jackets load lazily. During restore, a deferred card can be replaced
// by its linked native card; decoding the detached image can reject.
// Re-query the live card, and require the expected image to actually
// decode. A persistent broken/missing/wrong cover still fails.
async function decodedCover(card,origin,{src,blob=false}={}){
  await card.scrollIntoViewIfNeeded();
  const selector='img[data-cover-origin="'+origin+'"]'+(src?'[src='+JSON.stringify(src)+']':blob?'[src^="blob:"]':'');
  const image=card.locator(selector);
  const deadline=Date.now()+20_000;
  let last;
  do{
    // A newly mounted native card can move relative to the import panel.
    await card.evaluateAll(nodes=>{if(nodes.length===1)nodes[0].scrollIntoView({block:'nearest',inline:'nearest'});});
    last=await image.evaluateAll(async nodes=>{
      if(nodes.length!==1)return {ok:false,count:nodes.length};
      const img=nodes[0],source=img.currentSrc;
      const state=()=>({src:img.getAttribute('src'),connected:img.isConnected,complete:img.complete,width:img.naturalWidth,height:img.naturalHeight});
      if(!source||!img.isConnected||!img.complete||!img.naturalWidth||!img.naturalHeight)return {...state(),ok:false,reason:'not loaded'};
      try{await img.decode();}catch(error){return {...state(),ok:false,reason:String(error)};}
      const bounds=img.getBoundingClientRect();
      return {...state(),ok:img.isConnected&&img.currentSrc===source&&img.complete&&img.naturalWidth>0&&img.naturalHeight>0&&bounds.width>0&&bounds.height>0};
    });
    if(last.ok)return image;
    await new Promise(resolve=>setTimeout(resolve,100));
  }while(Date.now()<deadline);
  assert.fail('Expected decoded '+origin+' cover ('+selector+'): '+JSON.stringify(last));
}

export async function verifyMalMangaCoverBatchBrowser({browser,origin,installDesktopFixture}){
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64');
  const batches=[],malFallbackIds=[];
  let releaseFallback,releaseReload=false,graphqlWhenReloaded=0;
  const coverFor=id=>'https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/fixture-'+id+'.jpg';
  const fallbackFor=id=>'https://cdn.myanimelist.net/images/manga/1/'+id+'.jpg';
  const fallback=fallbackFor(10001);
  const brokenId=10007;
  try{
    await page.route('**/*',async route=>{
      const request=route.request(),url=new URL(request.url());
      const cors={'access-control-allow-origin':'*'};
      if(url.hostname==='graphql.anilist.co'){
        const body=request.postDataJSON();
        if(!body?.query.includes('idMal_in'))return route.abort();
        const {ids,count}=body.variables;
        assert.ok(ids.length&&ids.length<=20&&count===20);
        assert.ok(ids.every(id=>id>=10001&&id<=10060),'never fetch the rest of the imported list');
        assert.deepEqual(Object.keys(body.variables).sort(),['count','ids']);
        if(releaseReload)graphqlWhenReloaded++;
        batches.push(ids);
        return route.fulfill({headers:cors,json:{data:{Page:{pageInfo:{hasNextPage:false},media:ids.filter(id=>id!==10001).map(id=>({
          id:id+10000,idMal:id,type:'MANGA',format:'MANGA',isAdult:false,title:{english:'Batch fixture '+id},coverImage:{extraLarge:coverFor(id)},
        }))}}}});
      }
      if(url.hostname==='api.tenrai.org'&&url.pathname.startsWith('/v1/manga/')){
        const id=Number(url.pathname.split('/').at(-1));malFallbackIds.push(id);
        if(id!==10001&&id!==brokenId)return route.abort();
        if(id===10001&&!releaseReload)await new Promise(resolve=>{releaseFallback=resolve;});
        return route.fulfill({headers:cors,json:{data:{mal_id:id,type:'Manga',title:'Batch fixture '+id,explicit_genres:[],images:{jpg:{large_image_url:fallbackFor(id)}}}}});
      }
      if(url.href===coverFor(brokenId))return route.fulfill({headers:cors,status:404,body:''});
      if(url.href===fallback||url.href===fallbackFor(brokenId)||url.hostname==='s4.anilist.co')return route.fulfill({headers:cors,contentType:'image/png',body:png});
      return url.href.startsWith(origin+'/')?route.continue():route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();'+
      'localStorage.setItem("tsugi-onboarding-complete-v1","true");localStorage.setItem("tsugi-startup-area-v1",JSON.stringify("read"));localStorage.setItem("tsugi.landscape.local-only","true");window.__readerFixture.installed=true;window.__readerFixture.transferEnabled=true;'});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const reader=page.locator('[data-page="read"]');
    const enter=reader.getByRole('button',{name:'MyAnimeList',exact:true});
    await enter.click();
    const panel=reader.locator('[data-ui="mal-collection"]');
    const xml='<myanimelist><myinfo><user_name>private-fixture-member</user_name></myinfo>'+
      Array.from({length:1000},(_,i)=>`<manga><manga_mangadb_id>${10001+i}</manga_mangadb_id><manga_title>Batch fixture ${10001+i}</manga_title><my_status>Reading</my_status><my_read_chapters>12</my_read_chapters></manga>`).join('')+'</myanimelist>';
    await panel.getByLabel('Choose MyAnimeList export',{exact:true}).setInputFiles({name:'mangalist.xml.gz',mimeType:'application/gzip',buffer:gzipSync(Buffer.from(xml))});
    await panel.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    const grid=reader.locator('[data-ui="unified-manga-library"]');
    const card=id=>grid.locator(`[data-imported-mal-id="${id}"]`);
    const image=id=>card(id).locator('img[data-cover-origin="metadata"]');
    await card(10001).waitFor();
    assert.equal(await reader.locator('[data-ui="watch-catalogue-menu-host"]').count(),1,
      'large imported library owns one shared context-menu host, not one Radix instance per card');
    const cardCount=await grid.locator('button[data-imported-mal-id]').count();
    assert.ok(cardCount>20,'the workload has a populated collection window');
    assert.equal(await grid.locator('[data-watch-shared-menu-trigger]').count(),cardCount);
    await card(10001).scrollIntoViewIfNeeded();
    for (const id of [10002,10003,10004,10005,10006]){
      await decodedCover(card(id),'metadata',{src:coverFor(id)});
    }
    assert.ok(batches.some(ids=>ids.length>=5),'visible titles arrive in one bounded batch');
    for(let i=0;i<60&&!releaseFallback;i++)await page.waitForTimeout(50);
    assert.ok(releaseFallback,'only the unmatched record enters the original provider lookup');
    assert.deepEqual(malFallbackIds,[10001]);
    assert.equal(await image(10001).count(),0,'matched covers decode while a slow fallback is blocked');
    releaseFallback();
    await decodedCover(card(10001),'metadata',{src:fallback});
    await decodedCover(card(brokenId),'metadata',{src:fallbackFor(brokenId)});
    assert.deepEqual(malFallbackIds,[10001,brokenId],'a 404 only retries that title via its exact MAL ID');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-mal-manga-v1')).entries.length),1000);
    for(const [id,url] of [[10002,coverFor(10002)],[brokenId,fallbackFor(brokenId)]]){
      await page.waitForFunction(({id,url})=>new Promise(resolve=>{
        const req=indexedDB.open('tsugi-reader-cover-references-v1',1);
        req.onerror=()=>resolve(false);
        req.onsuccess=()=>{const db=req.result;const get=db.transaction('covers').objectStore('covers').get('mal:'+id);get.onsuccess=()=>{db.close();resolve(get.result?.url===url);};};
      }),{id,url});
    }
    releaseReload=true;
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();
    await decodedCover(card(10002),'metadata',{src:coverFor(10002)});
    await decodedCover(card(brokenId),'metadata',{src:fallbackFor(brokenId)});
    assert.deepEqual(malFallbackIds,[10001,brokenId],'the decoded replacement survives reload without another lookup');
    if(graphqlWhenReloaded)assert.ok(batches.at(-1)?.every(id=>id!==10002),'saved covers do not need another lookup');
    console.log('PASS: 1,000-title MAL import, bounded visible cover batches, healthy covers before a stalled fallback, isolated recovery from an AniList image 404, and stable covers after reload.');
  }finally{releaseFallback?.();await page.close();}
}

export async function verifyMalMangaBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  try{
    const fixtureCover=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=96;canvas.height=144;const ctx=canvas.getContext('2d');ctx.fillStyle='#336699';ctx.fillRect(0,0,96,144);return canvas.toDataURL('image/png').split(',')[1];});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.hostname==='api.tenrai.org'&&url.pathname==='/v1/manga/501')return route.fulfill({json:{data:{mal_id:501,type:'Manga',title:'Imported manga & fixture',explicit_genres:[],images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/manga/1/501.jpg'}},authors:[{name:'Fixture author'}],synopsis:'Fixture synopsis'}},headers:{'access-control-allow-origin':'*'}});
      if(url.hostname==='cdn.myanimelist.net'&&url.pathname==='/images/manga/1/501.jpg')return route.fulfill({contentType:'image/png',body:Buffer.from(fixtureCover,'base64'),headers:{'access-control-allow-origin':'*'}});
      return route.request().url().startsWith(origin+'/')?route.continue():route.abort();
    });
    await page.route('**/__tsugi_read/page/*',route=>route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64')}));
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();'+
      'localStorage.setItem("tsugi-onboarding-complete-v1","true");localStorage.setItem("tsugi-startup-area-v1",JSON.stringify("read"));localStorage.setItem("tsugi.landscape.local-only","true");window.__readerFixture.installed=true;window.__readerFixture.transferEnabled=true;window.__readerFixture.enableImportedCoverFixture();if(JSON.parse(localStorage.getItem("tsugi-mal-manga-v1")||"null")?.links?.some(row=>row.mangaId===3))window.aiostreamsApp.send({type:"read-request",request:"restore-fixture",action:{kind:"set-library",id:3,inLibrary:true}});'});
    const errors=[];page.on('pageerror',error=>errors.push(error.message));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const reader=page.locator('[data-page="read"]');
    const enter=reader.getByRole('button',{name:'MyAnimeList',exact:true});
    await enter.click();
    const shelf=reader.locator('[data-ui="mal-manga-library"]');
    const panel=shelf.locator('[data-ui="mal-collection"]');
    const file=panel.getByLabel('Choose MyAnimeList export',{exact:true});
    const preview=panel.locator('[data-ui="mal-import-preview"]');
    const grid=reader.locator('[data-ui="unified-manga-library"]');
    const row=grid.locator('button[data-imported-mal-id="501"]');
    const coverUrl='https://cdn.myanimelist.net/images/manga/1/501.jpg';
    const bad=async xml=>{
      await file.setInputFiles({name:'mangalist.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
      await panel.getByRole('alert').waitFor();
      assert.equal(await preview.count(),0);
      assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-mal-manga-v1')),null);
    };
    await bad('<myanimelist><anime/></myanimelist>');
    await bad('<!DOCTYPE myanimelist [<!ENTITY bad SYSTEM "file:///private">]><myanimelist><manga/></myanimelist>');
    const manga='<manga><manga_mangadb_id>501</manga_mangadb_id><manga_title><![CDATA[Imported manga & fixture]]></manga_title><my_status>Reading</my_status><my_read_chapters>12</my_read_chapters><manga_chapters>30</manga_chapters><my_read_volumes>2</my_read_volumes><manga_volumes>4</manga_volumes><my_score>8</my_score></manga>';
    const xml='<myanimelist><myinfo><user_name>private-fixture-member</user_name></myinfo>'+manga+manga+'</myanimelist>';
    await bad('<myanimelist>'+manga+manga.replace('<my_read_chapters>12','<my_read_chapters>1')+'</myanimelist>');
    const zone=panel.locator('[data-ui="mal-drop-zone"]');
    const browse=zone.getByRole('button',{name:'Import MAL list',exact:true});
    const drag=(type,target,name='mangalist.xml',content=xml)=>zone.evaluate((surface,{type,target,name,content})=>{
      const transfer=new DataTransfer();
      if(target==='text')transfer.setData('text/plain','not a file');
      else transfer.items.add(new File([content],name,{type:'application/xml'}));
      const rect=surface.getBoundingClientRect();
      const receiver=target==='near'?document.body:surface;
      const unhandled=receiver.dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:transfer,clientX:rect.left+rect.width*.8,clientY:target==='near'?rect.top-24:rect.top+rect.height*.25}));
      return {unhandled, effect:transfer.dropEffect};
    },{type,target,name,content});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await zone.scrollIntoViewIfNeeded();
    const stable=await zone.boundingBox();
    assert.ok(stable);
    assert.equal((await drag('dragover','text')).unhandled,true,'ordinary text drags are ignored');
    assert.equal(await zone.getAttribute('data-approach'),null);
    assert.equal((await drag('dragover','near')).effect,'none','global file-navigation protection is not a drop acceptance');
    await zone.getByText('Bring the export closer',{exact:true}).waitFor();
    assert.equal(await zone.getAttribute('data-approach'),'near');
    assert.equal((await drag('dragover','over')).unhandled,false,'the app prevents a native file navigation on drop');
    await zone.getByText('Drop export to review',{exact:true}).waitFor();
    await page.waitForFunction(()=>{
      const inner=document.querySelector('.tsugi-mal-drop-content');
      return inner&&new DOMMatrixReadOnly(getComputedStyle(inner).transform).m41>1;
    });
    assert.deepEqual(await zone.boundingBox(),stable,'only the inner content moves');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-mal-drop-desktop.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    assert.equal(await zone.getAttribute('data-approach'),null);
    await drag('dragover','over');
    await drag('drop','over','bad.csv','wrong,type');
    await panel.getByRole('alert').waitFor();
    assert.equal(await zone.getAttribute('data-drop-state'),'error');
    assert.equal(await zone.getAttribute('data-approach'),null);
    assert.equal(await preview.count(),0);
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-mal-manga-v1')),null);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:440,height:820});
    await zone.scrollIntoViewIfNeeded();
    await drag('dragover','over');
    await zone.getByText('Drop export to review',{exact:true}).waitFor();
    assert.ok(await zone.evaluate(surface=>{
      const rect=surface.getBoundingClientRect();
      return rect.left>=0&&rect.right<=innerWidth&&surface.scrollWidth<=surface.clientWidth+1&&getComputedStyle(surface.firstElementChild).transform==='none';
    }),'compact reduced motion keeps the visual cue without translation or overflow');
    if(screenshotDir){
      await zone.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
      await page.screenshot({path:join(screenshotDir,'reader-mal-drop-compact.png'),animations:'disabled'});
    }
    await drag('drop','over');
    await preview.getByRole('heading',{name:'Review MAL import',exact:true}).waitFor();
    assert.equal(await zone.getAttribute('data-drop-state'),'ready');
    assert.equal(await zone.getAttribute('data-approach'),null,'drops reset the interaction before review');
    await zone.getByText('Export ready for review',{exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-mal-drop-ready.png'),animations:'disabled'});
    await preview.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal(await zone.getAttribute('data-drop-state'),'idle');
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-mal-manga-v1')),null,'cancelled drops never import');
    await page.setViewportSize({width:1440,height:900});
    await browse.focus();
    const [chooser]=await Promise.all([page.waitForEvent('filechooser'),browse.press('Enter')]);
    await chooser.setFiles({name:'mangalist.xml.gz',mimeType:'application/gzip',buffer:gzipSync(Buffer.from(xml))});
    await preview.getByRole('heading',{name:'Review MAL import',exact:true}).waitFor();
    assert.match(await preview.innerText(),/New titles:\s*1/);
    const requests=()=>page.evaluate(()=>window.__readerFixture.requests);
    const before=(await requests()).filter(a=>a.kind==='set-library'||a.kind.startsWith('tracker-')).length;
    await preview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await row.waitFor();
    assert.equal(await panel.locator('[data-mal-id]').count(),0);
    await reader.getByRole('button',{name:'All manga',exact:true}).click();
    await row.waitFor();
    await decodedCover(row,'metadata',{src:coverUrl});
    await reader.getByRole('button',{name:'In progress',exact:true}).click();
    await row.waitFor();
    assert.equal((await requests()).filter(a=>a.kind==='catalogue').length,0);
    await enter.click();
    assert.match(await row.innerText(),/12\s*\/\s*30 chapters/);
    assert.match(await row.innerText(),/2\s*\/\s*4 volumes/);
    assert.equal((await requests()).filter(a=>a.kind==='set-library'||a.kind.startsWith('tracker-')).length,before);
    const stored=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-mal-manga-v1')));
    assert.deepEqual((await stored()).entries.map(r=>[r.malId,r.status,r.progress,r.score]),[[501,'active',12,8]]);
    assert.deepEqual((await stored()).links,[]);
    assert.equal(JSON.stringify(await stored()).includes('private-fixture-member'),false);
    await file.setInputFiles({name:'mangalist.xml',mimeType:'application/xml',buffer:Buffer.from(xml)});
    await preview.waitFor();
    assert.equal(await preview.getByRole('button',{name:'Import reviewed list',exact:true}).isEnabled(),false);
    await preview.getByRole('button',{name:'Cancel',exact:true}).click();
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'reader-mal-collection.png'),animations:'disabled'});}
    // The entire library shares one menu host; every eligible card remains
    // independently operable using the context key or pointer.
    assert.equal(await reader.locator('[data-ui="watch-catalogue-menu-host"]').count(),1);
    assert.equal(await row.getAttribute('data-watch-shared-menu-trigger'),'true');
    const importedMenu=page.locator('[data-card-menu="context"]');
    await row.focus();
    await row.press('Shift+F10');
    await importedMenu.waitFor();
    assert.equal(await importedMenu.locator('[data-action-id="source"]').count(),1);
    await page.keyboard.press('Escape');
    await importedMenu.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.matches('[data-imported-mal-id="501"]'));
    await row.click({button:'right'});
    await importedMenu.waitFor();
    assert.equal(await importedMenu.locator('[data-action-id="mark-read"]').count(),0);
    await importedMenu.locator('[data-action-id="source"]').click();
    const source=shelf.locator('[data-ui="mal-manga-source"]');
    await source.getByRole('button',{name:'Find available sources',exact:true}).click();
    await source.locator('[data-source-id="67890"]').getByRole('button',{name:/Tsugi Original Fixture/}).click();
    const match=source.locator('[data-ui="mal-manga-match"]');
    await match.getByRole('heading',{name:'Review source match',exact:true}).waitFor();
    assert.equal((await requests()).filter(a=>a.kind==='set-library'||a.kind.startsWith('tracker-')).length,before);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-mal-source-review.png'),animations:'disabled'});
    await match.getByRole('button',{name:'Save source and open manga',exact:true}).click();
    await reader.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
    await decodedCover(reader.locator('.yomi-series-hero .tsugi-manga-cover'),'metadata',{src:coverUrl});
    assert.equal(await reader.locator('.yomi-series-hero .tsugi-manga-cover img').getAttribute('src'),coverUrl);
    assert.ok((await requests()).some(a=>a.kind==='set-library'&&a.id===3&&a.inLibrary));
    assert.equal((await requests()).some(a=>a.kind==='chapter-flags'||a.kind==='tracker-bind'),false);
    assert.deepEqual((await stored()).links,[{malId:501,mangaId:3,sourceId:'67890',identity:'3'.padStart(64,'0')}]);
    await page.evaluate(()=>{
      window.__readerFixture.trackerConnected=true;
      window.__readerFixture.trackerSearchResults=[
        {remoteId:'502',title:'Tsugi Original Fixture',totalChapters:2,publishingType:'Manga'},
        {remoteId:'501',title:'Alternate catalogue title',totalChapters:2,publishingType:'Manga'},
      ];
    });
    await reader.getByRole('button',{name:'Tracking',exact:true}).click();
    const tracking=reader.locator('.tsugi-manga-tracking');
    await tracking.getByRole('button',{name:'Load tracking',exact:true}).click();
    await tracking.getByRole('button',{name:'Search tracker',exact:true}).click();
    const matchRows=tracking.getByRole('button',{name:/Alternate catalogue title|Tsugi Original Fixture/});
    await matchRows.first().waitFor();
    assert.match(await matchRows.first().innerText(),/Alternate catalogue title.*Matches imported tracker ID/s);
    assert.equal(await matchRows.first().getAttribute('aria-pressed'),'false');
    assert.equal((await requests()).some(a=>['tracker-bind','tracker-sync','auto-tracker-bind'].includes(a.kind)),false,
      'an exact imported ID ranks a result but cannot attach or update it');
    await reader.getByRole('button',{name:'Back',exact:true}).click();
    await decodedCover(row,'metadata',{src:coverUrl});
    assert.equal(await row.locator('img').getAttribute('src'),coverUrl);
    const assertOneLinkedCard=async()=>{
      await reader.getByRole('button',{name:'All manga',exact:true}).click();
      await row.waitFor();
      assert.equal(await row.count(),1);
      assert.match(await row.innerText(),/Source selected/);
      const sourceTitles=await grid.locator('.tsugi-manga-title').allTextContents();
      assert.equal(sourceTitles.filter(title=>title==='Tsugi Original Fixture').length,1,
        'only the unrelated same-name edition remains as a standalone card');
    };
    await assertOneLinkedCard();
    await row.click();
    assert.equal(await source.count(),0);
    await reader.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
    // Persistence is separate from the disposable metadata cache.
    await page.waitForFunction(async()=>new Promise(resolve=>{
      const request=indexedDB.open('tsugi-reader-cover-references-v1',1);
      request.onerror=()=>resolve(false);
      request.onsuccess=()=>{const db=request.result;if(!db.objectStoreNames.contains('covers')){db.close();resolve(false);return;}const get=db.transaction('covers','readonly').objectStore('covers').get('mal:501');get.onsuccess=()=>{db.close();resolve(get.result?.url==='https://cdn.myanimelist.net/images/manga/1/501.jpg');};get.onerror=()=>{db.close();resolve(false);};};
    }));
    await page.evaluate(()=>localStorage.removeItem('tsugi-imported-manga-artwork-v1'));
    await page.route('https://api.tenrai.org/v1/manga/501?sfw=true',route=>route.abort());
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();
    await decodedCover(row,'metadata',{src:coverUrl});
    assert.equal(await row.locator('img').getAttribute('src'),coverUrl);
    await row.waitFor();await assertOneLinkedCard();
    assert.equal((await stored()).entries[0].progress,12);
    // A decoded local image wins during a transient CDN failure. With
    // neither the catalogue CDN nor a cached image, use the extension.
    await page.waitForFunction(url=>new Promise(resolve=>{
      const request=indexedDB.open('tsugi-reader-catalogue-image-cache-v1',1);
      request.onerror=()=>resolve(false);
      request.onsuccess=()=>{const db=request.result;if(!db.objectStoreNames.contains('images')){db.close();resolve(false);return;}const get=db.transaction('images').objectStore('images').get(url);get.onsuccess=()=>{db.close();resolve(get.result?.image instanceof Blob&&get.result.image.size>0);};get.onerror=()=>{db.close();resolve(false);};};
    }),coverUrl);
    const unavailable=route=>route.abort();
    await page.route(coverUrl,unavailable);
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();
    await decodedCover(row,'metadata',{blob:true});
    await page.evaluate(url=>new Promise((resolve,reject)=>{
      const req=indexedDB.open('tsugi-reader-catalogue-image-cache-v1',1);
      req.onerror=()=>reject(req.error);
      req.onsuccess=()=>{const db=req.result,tx=db.transaction('images','readwrite');tx.objectStore('images').delete(url);tx.oncomplete=()=>{db.close();resolve();};tx.onabort=()=>{db.close();reject(tx.error);};};
    }),coverUrl);
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();
    await decodedCover(row,'source');
    await page.unroute(coverUrl,unavailable);
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();
    await decodedCover(row,'metadata',{src:coverUrl});
    assert.equal(await row.locator('img').getAttribute('src'),coverUrl);
    const retained=(await stored()).links;
    const beforeReplacement=(await requests()).filter(a=>a.kind==='set-library'||a.kind==='chapter-flags'||a.kind.startsWith('tracker-')).length;
    const updated=manga.replace('Imported manga & fixture','Revised manga & fixture').replace('<my_status>Reading','<my_status>Completed').replace('<my_read_chapters>12','<my_read_chapters>30').replace('<my_read_volumes>2','<my_read_volumes>4').replace('<my_score>8','<my_score>9');
    const extra=manga.replace('<manga_mangadb_id>501','<manga_mangadb_id>502').replace('Imported manga & fixture','Additional manga');
    const changedXml='<myanimelist>'+updated+extra+'</myanimelist>';
    const replaceFile=()=>file.setInputFiles({name:'mangalist.xml',mimeType:'application/xml',buffer:Buffer.from(changedXml)});
    await replaceFile();await preview.waitFor();
    const conflict=preview.locator('[data-mal-conflict="501"]');
    const choice=conflict.getByRole('checkbox');
    await choice.waitFor();assert.equal(await choice.isChecked(),false);
    assert.match(await conflict.innerText(),/12 \/ 30 chapters/);assert.match(await conflict.innerText(),/30 \/ 30 chapters/);
    await preview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await grid.locator('[data-imported-mal-id="502"]').waitFor();
    assert.equal((await stored()).entries.find(r=>r.malId===501).progress,12);
    assert.deepEqual((await stored()).links,retained);
    await replaceFile();await choice.waitFor();
    assert.equal(await preview.getByRole('button',{name:'Import reviewed list',exact:true}).isEnabled(),false);
    await choice.check();await preview.getByRole('button',{name:'Cancel',exact:true}).click();
    assert.equal((await stored()).entries.find(r=>r.malId===501).progress,12);
    await replaceFile();await choice.waitFor();assert.equal(await choice.isChecked(),false);
    await choice.check();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-mal-reimport-review.png'),animations:'disabled'});
    await preview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await row.getByText('Revised manga & fixture',{exact:true}).waitFor();
    assert.deepEqual((await stored()).entries.filter(r=>r.malId===501).map(r=>[r.status,r.progress,r.volumesRead,r.score]),[['completed',30,4,9]]);
    assert.deepEqual((await stored()).links,retained);
    assert.equal((await requests()).filter(a=>a.kind==='set-library'||a.kind==='chapter-flags'||a.kind.startsWith('tracker-')).length,beforeReplacement);
    await page.reload({waitUntil:'domcontentloaded'});await enter.click();await row.waitFor();
    assert.match(await row.innerText(),/30\s*\/\s*30 chapters/);
    assert.match(await row.innerText(),/Source selected/);
    await reader.getByRole('button',{name:'All manga',exact:true}).click();
    assert.equal(await row.count(),1);
    await row.click();
    await reader.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
    await reader.getByRole('button',{name:'Remove from library',exact:true}).click();
    await reader.getByRole('button',{name:'Back',exact:true}).click();
    await row.waitFor({state:'detached'});
    assert.equal((await stored()).entries.some(entry=>entry.malId===501),false);
    // Fern CSV contains native AniList IDs, including titles with no MAL mapping.
    await reader.getByRole('button',{name:'Import',exact:true}).click();
    await page.getByRole('menu',{name:'Import',exact:true}).locator('[data-reader-transfer="anilist"]').click();
    const ani=reader.locator('[data-ui="anilist-import"]');
    await ani.getByRole('button',{name:'Fern CSV',exact:true}).click();
    const csv='AniList ID,Title,Format,Status,Progress,Volumes,Repeats,Score,Notes,Start Date,Completed Date\n901,Fern manga fixture,MANGA,REPEATING,7,1,2,87,private note,,\n902,Fern novel,NOVEL,PLANNING,0,0,0,0,,,\n';
    await ani.getByLabel('Choose Fern CSV',{exact:true}).setInputFiles({name:'fern-manga.csv',mimeType:'text/csv',buffer:Buffer.from(csv)});
    const aniReview=ani.locator('[data-ui="anilist-import-preview"]');
    await aniReview.waitFor();
    assert.match(await aniReview.innerText(),/New titles\s*1/);
    assert.match(await aniReview.innerText(),/Excluded titles\s*1/);
    const beforeAni=(await requests()).filter(a=>a.kind==='catalogue'||a.kind==='set-library'||a.kind.startsWith('tracker-')).length;
    await aniReview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await ani.getByRole('button',{name:'Open library',exact:true}).click();
    const fern=grid.locator('button[data-imported-anilist-id="901"]');
    await fern.waitFor();
    assert.match(await fern.innerText(),/Rereading/);
    assert.equal((await stored()).anilistEntries[0].malId,null);
    assert.equal((await stored()).anilistEntries[0].score,87);
    assert.equal(JSON.stringify(await stored()).includes('private note'),false);
    assert.equal((await requests()).filter(a=>a.kind==='catalogue'||a.kind==='set-library'||a.kind.startsWith('tracker-')).length,beforeAni);
    await reader.getByRole('button',{name:'All manga',exact:true}).click();
    await fern.click();
    await reader.locator('[data-ui="imported-manga-detail"]').getByRole('heading',{name:'Fern manga fixture',exact:true}).waitFor();
    await reader.getByRole('button',{name:'Find available sources',exact:true}).waitFor();
    await reader.getByRole('button',{name:'Back',exact:true}).click();
    await page.reload({waitUntil:'domcontentloaded'});
    await fern.waitFor();
    assert.equal(await fern.count(),1);
    await reader.getByRole('button',{name:'Import',exact:true}).click();
    await page.getByRole('menu',{name:'Import',exact:true}).locator('[data-reader-transfer="batch"]').click();
    await reader.getByRole('combobox',{name:'Import format',exact:true}).selectOption('csv');
    await reader.getByRole('textbox',{name:'Titles to import',exact:true}).fill('title,status,chaptersRead,score_out_of_10\nDeferred fixture,CURRENT,8,7.5');
    const beforeBatch=(await requests()).filter(a=>a.kind==='catalogue'||a.kind==='set-library').length;
    await reader.getByRole('button',{name:'Review import',exact:true}).click();
    const batchReview=reader.locator('[data-ui="deferred-import-preview"]');
    await batchReview.getByRole('button',{name:'Import reviewed list',exact:true}).click();
    await reader.getByRole('status').filter({hasText:'1 titles added'}).waitFor();
    assert.equal((await requests()).filter(a=>a.kind==='catalogue'||a.kind==='set-library').length,beforeBatch);
    assert.equal((await stored()).deferredEntries[0].progress,8);
    await reader.locator('.tsugi-reading-rail').getByRole('button',{name:'Library',exact:true}).click();
    await reader.getByRole('button',{name:'All manga',exact:true}).click();
    const deferred=grid.locator('button[data-imported-deferred-id]');
    await deferred.waitFor();
    assert.match(await deferred.innerText(),/8 chapters/);
    await deferred.click();
    await reader.locator('[data-ui="imported-manga-detail"]').getByRole('heading',{name:'Deferred fixture',exact:true}).waitFor();
    await reader.getByRole('button',{name:'Find available sources',exact:true}).waitFor();
    const editor=reader.locator('[data-ui="custom-manga-cover-editor"]');
    const chooseCover=editor.getByLabel('Choose custom manga cover',{exact:true});
    await chooseCover.setInputFiles({name:'invalid.svg',mimeType:'image/svg+xml',buffer:Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>')});
    await editor.getByRole('alert').waitFor();
    const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=160;canvas.height=240;const ctx=canvas.getContext('2d');ctx.fillStyle='#336699';ctx.fillRect(0,0,160,240);return canvas.toDataURL('image/png').split(',')[1];});
    await chooseCover.setInputFiles({name:'cover.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await editor.getByRole('img',{name:'Custom cover preview'}).waitFor();
    await editor.getByRole('button',{name:'Save cover',exact:true}).click();
    await reader.locator('[data-ui="imported-manga-detail"] img[data-cover-origin="custom"]').waitFor();
    await reader.getByRole('button',{name:'Back',exact:true}).click();
    await decodedCover(deferred,'custom');
    await page.reload({waitUntil:'domcontentloaded'});
    await decodedCover(deferred,'custom');
    await deferred.click();
    await editor.getByRole('button',{name:'Reset cover',exact:true}).click();
    await editor.getByRole('button',{name:'Confirm reset',exact:true}).click();
    await editor.getByRole('status').filter({hasText:'Automatic cover restored'}).waitFor();
    await reader.locator('[data-ui="imported-manga-detail"] img[data-cover-origin="custom"]').waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS: MAL manga XML/gzip validation, review, deduplication, source-independent import, explicit native source assignment, reviewed snapshot replacement and restored collection.');
  }finally{await page.close();}
}
