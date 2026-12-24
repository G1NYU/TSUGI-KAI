import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyExactUpNextBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1024,height:830},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(22000);
  const outside=[];
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${(function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"welcome"');
      const sourceId='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:sourceId,kind:'youtube-music',url:'https://music.youtube.com/'}]));
      localStorage.setItem('tsugi-recent-music-v1',JSON.stringify(Array.from({length:16},(_,i)=>({
        sourceId,playedAt:1765000000000-i,track:{id:'music'+String(i).padStart(6,'0'),title:'Newer music '+i,artist:'Fixture music'},
      }))));

      window.aiostreamsApp.novelSources=true;
      window.__stremioFixture.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture stream',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      window.__stremioFixture.profiles[0].history=[{updatedAt:1760000000000,progress:{mediaType:'series',itemId:'tt10001',videoId:'tt10001:2:7',title:'Resume exact episode',episodeTitle:'Seventh episode',positionMs:35000,durationMs:120000,completed:false}}];
      const current={id:'a'.repeat(32),title:'Resume exact novel',edition:'Original novel',status:'reading',volume:1,chapter:4,bookId:null,updatedAt:100};
      const source={sourceKey:'fixture:removed',sourceOrigin:'https://fiction.example',digest:'f'.repeat(64),name:'Removed fixture source'};
      localStorage.setItem('tsugi-light-novels-v1',JSON.stringify({version:1,entries:[current]}));
      localStorage.setItem('tsugi-lnreader-shelf-links-v1',JSON.stringify([[current.id,{sourceKey:source.sourceKey,novel:{name:'Same title',path:'/novel/1'},chapter:'/novel/1/chapter-4',chapterName:'Exact chapter 4',paragraph:1}]]));
      window.__resumeOfflineSource=source;
    }).toString()})();`});
    await page.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside.push(new URL(r.request().url()).hostname);return r.abort();});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.evaluate(async()=>{
      const source=window.__resumeOfflineSource;
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('tsugi-lnreader-offline-v1',1);
        req.onupgradeneeded=()=>{req.result.createObjectStore('chapters',{keyPath:'id'});req.result.createObjectStore('text');};
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      try{
        const tx=db.transaction(['chapters','text'],'readwrite');
        const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});
        for(const [edition,name,paragraph] of [['1','Exact chapter 4',12],['2','Wrong edition chapter',2]]){
          const novel={name:'Same title',path:'/novel/'+edition},chapter={name,path:novel.path+'/chapter-4'};
          const id=JSON.stringify([source.sourceKey,source.digest,source.sourceOrigin+novel.path,source.sourceOrigin+chapter.path]);
          const text=Array.from({length:36},(_,index)=>`${name} §${index}. ${'Independent fixture paragraph. '.repeat(22)}`);
          tx.objectStore('chapters').put({id,source,novel,chapter,bytes:32000,savedAt:150,paragraph});
          tx.objectStore('text').put(text,id);
        }
        await done;
      }finally{db.close();}
    });
    const landing=page.locator('[data-page="desktop-landing"]');
    const dialog=page.getByRole('dialog',{name:'Up next',exact:true});
    await landing.getByRole('heading',{name:'Home',exact:true}).waitFor();
    const open=()=>landing.locator('.tsugi-world-toolbar').getByRole('button',{name:'Up next',exact:true}).click();
    await open();
    const novel=dialog.locator('article').filter({has:page.getByRole('heading',{name:'Resume exact novel',exact:true})});
    await dialog.getByRole('region',{name:'Recently played',exact:true}).getByRole('heading',{name:'Newer music 0',exact:true}).waitFor();
    await novel.waitFor({timeout:8000});
    const homeQueue=landing.getByRole('complementary',{name:'Up next',exact:true});
    await homeQueue.getByRole('button',{name:/Resume exact novel|Tsugi Original Fixture/}).waitFor();
    assert.equal(await homeQueue.locator('.queue-item').count(),3,'Home stays compact while surfacing reading');

    const novelArt=novel.locator('[data-ui="resume-fallback-art"][data-kind="novel"]');
    await novelArt.scrollIntoViewIfNeeded();
    assert.match(await novelArt.getAttribute('src'),/up-next-novel-scene[.]/);
    assert.equal(await novelArt.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192,'a missing cover uses the bundled light novel art');
    await novel.getByRole('button',{name:'Read offline',exact:true}).click();
    const reader=page.locator('.tsugi-lnreader-reading');
    await reader.getByRole('heading',{name:'Exact chapter 4',exact:true}).waitFor();
    await page.waitForFunction(()=>{
      const p=document.querySelector('.tsugi-lnreader-reading [data-paragraph="12"]');
      const earlier=document.querySelector('.tsugi-lnreader-reading [data-paragraph="1"]');
      const top=document.querySelector('.novel-desk-scroll')?.getBoundingClientRect().top??0;
      return p&&earlier&&p.getBoundingClientRect().top>=top-10&&p.getBoundingClientRect().top<top+280&&earlier.getBoundingClientRect().bottom<top;
    });
    assert.ok(!outside.includes('fiction.example'),'no reads from the disconnected novel provider');
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    const watch=dialog.locator('article').filter({has:page.getByRole('heading',{name:'Resume exact episode',exact:true})});
    await watch.getByRole('button',{name:'Continue watching',exact:true}).click();
    await page.waitForFunction(()=>window.__stremioFixture.streamQuery?.videoId==='tt10001:2:7');
    await page.getByRole('dialog',{name:'Choose your stream',exact:true}).waitFor();
    const playbackCalls=()=>page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(call=>['prepare-media','stremio-consume-grant'].includes(call.type)));
    assert.deepEqual(await playbackCalls(),[],'manual selector remains in control');
    await page.evaluate(()=>localStorage.setItem('tsugi-watch-first-version-mode','"on"'));
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    await watch.getByRole('button',{name:'Continue watching',exact:true}).click();
    await page.locator('[data-ui="direct-watch-player"]').waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(call=>call.type==='stremio-consume-grant'));
    assert.equal((await playbackCalls()).find(call=>call.type==='prepare-media')?.startMs,35000);
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    await watch.waitFor();
    await page.evaluate(()=>{
      const fixture=window.__stremioFixture;
      fixture.profiles.push({...structuredClone(fixture.profiles[0]),profileId:2,name:'Other',history:[]});
      fixture.active=2;
    });
    await watch.getByRole('button',{name:'Continue watching',exact:true}).click();
    await page.locator('[data-ui="watch-profile-picker"]').waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.streamQuery??null),null);
    assert.deepEqual(await playbackCalls(),[],'another profile cannot open this saved episode');
    console.log('PASS: Up next restores the exact local novel chapter and paragraph and opens the selector for the saved Watch episode.');
  }finally{await page.close();}
}
