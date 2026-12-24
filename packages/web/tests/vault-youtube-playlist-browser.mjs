import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installPlaylistFixture() {
  if(window.top!==window)return;
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('vault'));
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi.vault.intro','seen');
  const app=window.aiostreamsApp, native=window.__readerFixture;
  app.vaultYouTubePlaylists=true;
  const fixture=window.__vaultPlaylistFixture={requests:[],writes:[],failPage:2,hold:false,empty:false,reply:null};
  const send=app.send.bind(app), subscribe=app.subscribe.bind(app), listeners=new Set();
  app.subscribe=listener=>{
    listeners.add(listener);
    const stop=subscribe(listener);
    return ()=>{listeners.delete(listener);stop();};
  };
  const emit=message=>queueMicrotask(()=>{for(const listener of listeners)listener(message);});
  app.send=message=>{
    if(message.type==='youtube-music-request' && ['vpl-load','vpl-stop'].includes(message.operation)){
      fixture.requests.push(message);
      if(message.operation==='vpl-stop')return;
      const [number,id]=message.value.split(':');
      const page=Number(number);
      const data={id,page,title:'Evening Drive',skipped:page===1?1:0,more:page===1,limited:false,
        tracks:page===1?[
          {id:'abcdefghijk',position:1,title:'Glass Signal',seconds:202},
          {id:'bcdefghijkl',position:3,title:'Slow Satellites',seconds:191},
          {id:'cdefghijklm',position:4,title:'長いタイトルで幅と折り返しを確認するサウンドトラックの曲',seconds:409},
        ]:[{id:'abcdefghijk',position:101,title:'Repeated track',seconds:202},{id:'defghijklmn',position:102,title:'Morning Transit',seconds:151}]};
      if(fixture.empty) Object.assign(data,{tracks:[],skipped:2,more:false});
      const response=()=>emit({type:'youtube-music-result',request:message.request,data:page===fixture.failPage?null:data,
        error:page===fixture.failPage?'Preview failed':null});
      if(fixture.hold) fixture.reply=response; else response();
      return;
    }
    if(message.type==='download-add'){
      fixture.writes.push(message);
      for(const job of message.jobs) native.vaultJobs.push({id:job.id,state:'queued',bytes:0,total:null,vault_title:job.title,vault_direct:false});
      emit({type:'download-state',folder:'Fixture downloads',jobs:native.vaultJobs.map(job=>({...job}))});return;
    }
    return send(message);
  };
}

export async function verifyVaultYouTubePlaylistBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const playlistId='PLfixture123456789';
  const playlistLink='https://music.youtube.com/playlist?list='+playlistId+'&si=tracking';
  try {
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installPlaylistFixture.toString()+')();'});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const vault=page.locator('[data-page="vault"]'), composer=vault.locator('#kura-link-capture');
    const input=composer.getByRole('textbox',{name:'Download link',exact:true});
    const region=composer.locator('.kura-playlist-preview');
    const state=()=>page.evaluate(()=>window.__vaultPlaylistFixture);
    const showPlaylist=async()=>{
      await input.fill(playlistLink);
      await composer.getByRole('button',{name:'Load playlist',exact:true}).click();
    };
    await page.evaluate(()=>{window.__vaultPlaylistFixture.hold=true;});
    await showPlaylist();
    await region.getByRole('status').getByText('Loading playlist tracks…',{exact:true}).waitFor();
    assert.equal((await state()).writes.length,0);
    await region.getByRole('button',{name:'Close playlist',exact:true}).press('Enter');
    await region.waitFor({state:'detached'});
    await page.waitForFunction(()=>window.__vaultPlaylistFixture.requests.some(call=>call.operation==='vpl-stop'));
    await page.evaluate(()=>{window.__vaultPlaylistFixture.reply?.();window.__vaultPlaylistFixture.hold=false;});
    assert.equal(await region.count(),0,'a late preview cannot reopen Vault UI');
    assert.equal(await input.evaluate(el=>document.activeElement===el),true);
    await showPlaylist();
    await region.getByRole('heading',{name:'Evening Drive'}).waitFor();
    assert.equal(await region.getByRole('checkbox',{checked:true}).count(),3);
    await region.getByText('1 unavailable entry skipped.',{exact:true}).waitFor();
    assert.equal((await state()).writes.length,0,'previewing never downloads files');
    await region.getByRole('button',{name:'Clear selection',exact:true}).click();
    assert.equal(await region.getByRole('button',{name:'Download 0 tracks',exact:true}).isDisabled(),true);
    await region.getByRole('button',{name:'Select all loaded',exact:true}).click();
    const station=region.getByRole('checkbox',{name:'Slow Satellites',exact:true});
    await station.focus();
    await page.keyboard.press('Space');
    assert.equal(await station.isChecked(),false);
    await region.getByRole('button',{name:'Load more tracks',exact:true}).click();
    await region.getByRole('alert').getByText(/current selection is still here/).waitFor();
    assert.equal(await region.getByRole('checkbox',{checked:true}).count(),2);
    await page.evaluate(()=>{window.__vaultPlaylistFixture.failPage=0;});
    await region.getByRole('button',{name:'Try again',exact:true}).click();
    await region.getByRole('checkbox',{name:'Morning Transit',exact:true}).waitFor();
    assert.equal(await region.getByRole('checkbox',{checked:true}).count(),3);
    assert.equal(await region.getByRole('checkbox').count(),4,'duplicate from the next page is not queued twice');
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      const aligned=await region.evaluate(el=>{
        const tracks=el.querySelector('ol');
        return el.scrollWidth<=el.clientWidth+1&&tracks.scrollWidth<=tracks.clientWidth+1;
      });
      assert.equal(aligned,true,'playlist rows should never overflow at '+width);
      const checkbox=await station.evaluate(node=>{
        const view=node.getBoundingClientRect(),style=getComputedStyle(node);
        const marker=getComputedStyle(node,'::before');
        return {width:view.width,height:view.height,radius:style.borderRadius,marker:marker.visibility};
      });
      assert.deepEqual(checkbox,{width:20,height:20,radius:'5px',marker:'hidden'},'Vault uses the shared unchecked square at '+width);
      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await region.scrollIntoViewIfNeeded();
        await region.screenshot({path:join(screenshotDir,'vault-youtube-playlist-'+width+'.png'),animations:'disabled'});
      }
    }
    await region.getByRole('button',{name:'Download 3 tracks',exact:true}).click();
    await region.waitFor({state:'detached'});
    await vault.locator('[data-vault-job-id][data-state="queued"]').first().waitFor();
    assert.deepEqual((await state()).writes[0].jobs.map(job=>job.files[0].url),[
      'https://www.youtube.com/watch?v=abcdefghijk','https://www.youtube.com/watch?v=cdefghijklm','https://www.youtube.com/watch?v=defghijklmn',
    ]);
    assert.ok((await state()).writes[0].jobs[0].title.startsWith('Glass Signal'));

    const watchLink='https://www.youtube.com/watch?v=efghijklmno&list='+playlistId;
    await input.fill(watchLink);
    const normalDownload=composer.getByRole('button',{name:'Download',exact:true});
    await composer.getByRole('button',{name:'Open playlist',exact:true}).waitFor();
    await normalDownload.click();
    await page.waitForFunction(()=>window.__vaultPlaylistFixture.writes.length===2);
    assert.deepEqual((await state()).writes[1].jobs.map(job=>job.files[0].url),['https://www.youtube.com/watch?v=efghijklmno']);
    await input.fill(watchLink);
    await composer.getByRole('button',{name:'Open playlist',exact:true}).click();
    await region.getByRole('heading',{name:'Evening Drive'}).waitFor();
    assert.equal((await state()).writes.length,2);
    await input.fill('https://www.youtube.com/playlist?list=RDAMVMabcdefghijk');
    await composer.getByRole('button',{name:'Load playlist',exact:true}).click();
    await vault.getByRole('alert').getByText(/Mixes and Watch Later aren’t supported/).waitFor();
    assert.equal((await state()).requests.filter(call=>call.operation==='vpl-load').length,5);

    await page.evaluate(()=>{window.__vaultPlaylistFixture.empty=true;});
    await showPlaylist();
    await region.getByText('No downloadable tracks in this playlist.',{exact:true}).waitFor();
    assert.equal(await region.getByRole('button',{name:'Download 0 tracks',exact:true}).isDisabled(),true);
    assert.equal((await state()).writes.length,2);
    assert.deepEqual(errors,[]);
  } finally { await page.close(); }
}
