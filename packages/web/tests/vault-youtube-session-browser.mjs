import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installVaultYouTubeFixture() {
  if(window.top!==window)return;
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi.vault.intro','seen');
  localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
  localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{
    id:'vault-eclipse-fixture',kind:'eclipse',url:'https://vault-eclipse.test/manifest.json',
    manifest:{id:'fixture.eclipse',name:'Eclipse fixture',version:'1',resources:['search','stream']},
  }]));
  const native=window.__readerFixture;
  const fixture=window.__vaultYouTubeFixture={musicMode:'anonymous',vaultMode:'follow',requests:[],writes:[],supported:true,allowPublic:true};
  const host=window.aiostreamsApp, send=host.send.bind(host), subscribe=host.subscribe.bind(host);
  const listeners=new Set();
  host.subscribe=listener=>{
    listeners.add(listener);
    const stop=subscribe(listener);
    return ()=>{listeners.delete(listener);stop();};
  };
  const emit=message=>queueMicrotask(()=>{for(const listener of listeners)listener(message);});
  const update=()=>emit({type:'download-state',folder:'Fixture downloads',jobs:native.vaultJobs.map(job=>({...job}))});
  const effective=()=>fixture.vaultMode==='follow'?fixture.musicMode:fixture.vaultMode;
  host.send=message=>{
    if(message.type==='youtube-music-request'&&['session','vault-auth'].includes(message.operation)){
      fixture.requests.push({operation:message.operation,value:message.value});
      if(message.operation==='session'&&message.value!=='status')throw Error('Vault changed the Music session');
      if(message.operation==='vault-auth'&&!fixture.supported){
        emit({type:'youtube-music-result',request:message.request,error:'Unsupported operation'});return;
      }
      if(message.operation==='vault-auth'&&message.value!=='status')fixture.vaultMode=message.value;
      emit({type:'youtube-music-result',request:message.request,data:message.operation==='session'?{mode:fixture.musicMode}
        :{mode:fixture.vaultMode,effective:effective(),cookie:'FIXTURE_PRIVATE'},error:null});
      return;
    }
    if(message.type==='download-add'){
      fixture.writes.push(message);
      for(const job of message.jobs)native.vaultJobs.push({id:job.id,state:fixture.allowPublic?'done':'failed',bytes:fixture.allowPublic?128:0,total:fixture.allowPublic?128:null,vault_title:job.title,vault_direct:false,
        error:fixture.allowPublic?null:'YouTube requires verification. Open Music sources and choose a YouTube session, then retry this track.'});
      update();return;
    }
    if(message.type==='download-control'&&message.action==='retry'){
      fixture.writes.push(message);
      const row=native.vaultJobs.find(job=>job.id===message.id);
      if(row&&effective()==='firefox'){row.state='queued';row.error=null;}
      update();return;
    }
    return send(message);
  };
}

export async function verifyVaultYouTubeSessionBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const seconds=90,hz=8000,frames=hz*seconds,wav=Buffer.alloc(44+frames*2);
  wav.write('RIFF',0);wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);wav.writeUInt32LE(16,16);
  wav.writeUInt16LE(1,20);wav.writeUInt16LE(1,22);wav.writeUInt32LE(hz,24);wav.writeUInt32LE(hz*2,28);
  wav.writeUInt16LE(2,32);wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(frames*2,40);
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installVaultYouTubeFixture.toString()})();`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname!=='vault-eclipse.test')return route.abort();
      if(url.pathname==='/search')return route.fulfill({headers,json:{tracks:[{id:'eclipse-fixture-track',title:'Keep this song',artist:'Fixture'}]}});
      if(url.pathname.startsWith('/stream/'))return route.fulfill({headers,json:{url:'https://vault-eclipse.test/fixture.wav',format:'wav'}});
      if(url.pathname==='/fixture.wav')return route.fulfill({headers,contentType:'audio/wav',body:wav});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]'), vault=page.locator('[data-page="vault"]');
    const audio=page.locator('[data-ui="tsugi-audio-engine"]');
    const state=()=>page.evaluate(()=>window.__vaultYouTubeFixture);
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('Keep this song');
    await music.getByRole('button',{name:'Search',exact:true}).last().click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Keep this song'}).first().click();
    await page.waitForFunction(()=>{const a=document.querySelector('[data-ui="tsugi-audio-engine"]');return a?.readyState>=2&&!a.paused;});
    const before=await audio.getAttribute('data-audio-request');
    await music.getByRole('button',{name:'Vault',exact:true}).click();
    const dialog=vault.getByRole('dialog',{name:'YouTube download session',exact:true});
    const composer=vault.locator('#kura-link-capture');
    const link=composer.getByRole('textbox',{name:'Download link',exact:true});
    const download=composer.getByRole('button',{name:'Download',exact:true});
    await link.fill('https://www.youtube.com/shorts/abcdefghijk?feature=share');
    assert.equal(await vault.getByRole('button',{name:'YouTube download session',exact:true}).count(),0);
    await download.click();
    await vault.locator('[data-vault-job-id][data-state="done"]').waitFor();
    assert.equal(await dialog.count(),0,'accepted public download never opens a session dialog');
    assert.equal((await state()).requests.filter(item=>item.operation==='vault-auth').length,0);
    assert.equal((await state()).writes[0].jobs[0].files[0].url,'https://www.youtube.com/watch?v=abcdefghijk');

    await page.evaluate(()=>{window.__vaultYouTubeFixture.allowPublic=false;});
    const target='https://www.youtube.com/watch?v=bcdefghijkl';
    await link.fill('https://youtu.be/bcdefghijkl');
    await download.click();
    const row=vault.locator('[data-vault-job-id][data-state="failed"]');
    await row.getByRole('alert').getByText('YouTube asked for verification. No file was saved.',{exact:true}).waitFor();
    assert.equal((await state()).writes[1].jobs[0].files[0].url,target);
    const recovery=row.getByRole('button',{name:'YouTube download session',exact:true});
    await page.evaluate(()=>{window.__vaultYouTubeFixture.supported=false;});
    await recovery.click();
    await dialog.getByRole('alert').getByText('Could not check the YouTube download session.',{exact:true}).waitFor();
    assert.ok(await dialog.getByRole('button',{name:'Use Firefox for Vault only',exact:true}).isDisabled());
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>{window.__vaultYouTubeFixture.supported=true;});
    await recovery.click();
    await dialog.getByText('Vault is using anonymous access. No browser session is used.',{exact:true}).waitFor();
    await page.setViewportSize({width:390,height:900});
    await dialog.getByRole('button',{name:'Use Firefox for Vault only',exact:true}).focus();
    await page.keyboard.press('Enter');
    await dialog.getByText('Firefox access enabled for Vault.',{exact:true}).waitFor();
    assert.ok(await dialog.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Vault access controls fit the compact dialog');
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'vault-youtube-session-mobile.png'),animations:'disabled'});}
    assert.equal((await state()).writes.length,2,'authorizing access does not retry the transfer');
    assert.equal(await audio.getAttribute('data-audio-request'),before);
    assert.equal(await audio.evaluate(el=>el.paused),false);
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await row.getByRole('button',{name:'Retry',exact:true}).click();
    await vault.locator('[data-vault-job-id][data-state="queued"]').waitFor();
    assert.deepEqual((await state()).writes.map(item=>item.type),['download-add','download-add','download-control']);
    assert.deepEqual((await state()).requests.filter(item=>item.value!=='status'),[
      {operation:'vault-auth',value:'firefox'},
    ]);
    assert.equal((await state()).musicMode,'anonymous');
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage}).includes('FIXTURE_PRIVATE')),false);
    await page.setViewportSize({width:1440,height:950});
    await vault.locator('button[data-name="music"]').click();
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    await music.getByRole('button',{name:'Eclipse fixture Active source',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
}
