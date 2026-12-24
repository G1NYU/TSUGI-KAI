import assert from 'node:assert/strict';

function installVaultQueueFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('vault'));
  localStorage.setItem('tsugi.vault.intro','seen');
  const native=window.__readerFixture;
  native.installed=true;
  const row=(id,state,bytes=0)=>({id:'vault-'+id,state,bytes,total:4096,error:state==='failed'?'Fixture interrupted':null,vault_title:id+'.epub',vault_direct:true});
  native.vaultJobs=[row('active','downloading',1024),row('first','queued'),row('priority','queued'),row('resume','failed',2048),row('missing','failed')];
  const fixture=window.__vaultQueueFixture={requests:[],stale:false};
  const host=window.aiostreamsApp, send=host.send.bind(host), subscribe=host.subscribe.bind(host);
  const listeners=new Set();
  host.subscribe=listener=>{
    listeners.add(listener);
    const stop=subscribe(listener);
    return ()=>{listeners.delete(listener);stop();};
  };
  const emit=message=>queueMicrotask(()=>{for(const listener of listeners)listener(message);});
  const update=()=>emit({type:'download-state',folder:'Fixture downloads',jobs:native.vaultJobs.map(job=>({...job}))});
  host.send=message=>{
    if(message.type==='vault-retry'){
      fixture.requests.push(message);
      const job=native.vaultJobs.find(job=>job.id===message.id);
      const answer={type:'vault-retry-result',request:message.request,destination:'D:/Original downloads',review:null,bytes:0};
      if(message.id==='vault-missing'){emit({...answer,outcome:'missing-destination'});return;}
      if(!message.review){emit({...answer,outcome:'resume',review:'native-review-token',bytes:job.bytes});return;}
      if(fixture.stale){emit({...answer,outcome:'changed'});return;}
      job.state='queued';job.error=null;
      update();
      emit({...answer,outcome:'queued'});
      return;
    }
    if(message.type==='vault-prioritize'){
      fixture.requests.push(message);
      const jobs=native.vaultJobs;
      [jobs[1],jobs[2]]=[jobs[2],jobs[1]];
      update();
      emit({type:'vault-prioritize-result',request:message.request,outcome:'prioritized'});
      return;
    }
    if(message.type==='download-control')fixture.requests.push(message);
    return send(message);
  };
}

export async function verifyVaultQueueControlBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.addInitScript(installDesktopFixture);
    await page.addInitScript(installVaultQueueFixture);
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const row=id=>page.locator('[data-vault-job-id="vault-'+id+'"]');
    const review=page.getByRole('dialog',{name:'Review download retry',exact:true});
    const requests=()=>page.evaluate(()=>window.__vaultQueueFixture.requests);
    await row('priority').getByRole('button',{name:'Move to front of queue',exact:true}).click();
    await page.getByText('Moved to the front of the local Vault queue.',{exact:true}).waitFor();
    assert.deepEqual(await page.locator('[data-vault-job-id][data-state="queued"]').evaluateAll(items=>items.map(item=>item.dataset.vaultJobId)),['vault-priority','vault-first']);
    assert.equal(await row('active').getAttribute('data-state'),'downloading');
    assert.equal(await row('active').locator('.kura-task-meta').evaluate(node=>getComputedStyle(node).fontVariantNumeric),'tabular-nums','frequently updating byte counts do not shift by digit width');
    assert.equal(await row('active').getByRole('button',{name:'Move to front of queue'}).count(),0);
    assert.equal(await row('resume').getAttribute('data-state'),'failed');
    const start=async id=>{await row(id).getByRole('button',{name:'Review retry',exact:true}).click();await review.waitFor();};
    await start('missing');
    await review.getByRole('alert').getByText(/original download folder is unavailable/i).waitFor();
    assert.equal(await review.getByRole('button',{name:/queue retry|queue resume/i}).count(),0);
    await page.keyboard.press('Escape');
    await review.waitFor({state:'hidden'});
    await start('resume');
    await review.getByText(/verified checkpoint/i).waitFor();
    await review.getByText('D:/Original downloads').waitFor();
    await review.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal((await requests()).filter(message=>message.review).length,0);
    await page.evaluate(()=>{window.__vaultQueueFixture.stale=true;});
    await start('resume');
    await review.getByRole('button',{name:'Queue resume',exact:true}).click();
    await review.getByRole('alert').getByText(/files changed/i).waitFor();
    assert.equal(await row('resume').getAttribute('data-state'),'failed');
    await review.getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>{window.__vaultQueueFixture.stale=false;});
    await page.setViewportSize({width:390,height:900});
    await start('resume');
    await review.getByRole('button',{name:'Queue resume',exact:true}).click();
    await review.waitFor({state:'hidden'});
    await page.getByText('Download retry added to the local queue.',{exact:true}).waitFor();
    assert.equal(await row('resume').getAttribute('data-state'),'queued');
    assert.equal(await row('active').getAttribute('data-state'),'downloading');
    assert.equal((await requests()).filter(message=>message.type==='download-control').length,0);
    assert.equal((await requests()).filter(message=>message.review==='native-review-token').length,2);
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
