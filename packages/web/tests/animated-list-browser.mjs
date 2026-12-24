import assert from 'node:assert/strict';
import { join } from 'node:path';

function installAnimatedListFixture() {
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1','"welcome"');
  localStorage.setItem('tsugi.vault.intro','seen');
  const id='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
  localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id,kind:'youtube-music',url:'https://music.youtube.com/'}]));
  localStorage.setItem('tsugi-recent-music-v1',JSON.stringify(['First Signal','Second Signal'].map((title,i)=>({
    sourceId:id,playedAt:1760000001000-i,track:{id:i?'bcdefghijkl':'abcdefghijk',title,artist:'Test artist'},
  }))));
  const bridge=window.aiostreamsApp, native=window.__readerFixture;
  const subscribe=bridge.subscribe.bind(bridge), listeners=new Set();
  bridge.subscribe=handler=>{
    listeners.add(handler);
    const stop=subscribe(handler);
    return ()=>{stop();listeners.delete(handler);};
  };
  window.publishAnimatedVaultRows=rows=>{
    native.vaultJobs=rows;
    for(const receive of listeners)receive({type:'download-state',folder:'Test downloads',jobs:rows,aria2_available:true});
  };
}

export async function verifyAnimatedListBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const [width, reducedMotion] of [[2560,'no-preference'],[440,'no-preference'],[440,'reduce']]){
    const page=await browser.newPage({viewport:{width,height:width===2560?1440:900},locale:'en-GB',reducedMotion});
    page.setDefaultTimeout(15000);
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installAnimatedListFixture.toString()+')();'});
      await page.goto(origin);
      const home=page.locator('[data-page="desktop-landing"]');
      const queue=home.locator('.queue-list');
      const second=queue.getByRole('button',{name:/Second Signal/});
      await second.waitFor();
      const tracked=queue.getByRole('button',{name:/Signal/});
      assert.equal(await tracked.count(),2,'both controls exist before any entrance finishes');
      const markers=()=>tracked.evaluateAll(els=>els.map(el=>el.getAttribute('data-list-entrance')));
      assert.equal((await markers()).every(marker=>reducedMotion==='reduce'?marker===null:marker!==null),true);
      await second.press('Enter');
      await home.getByRole('heading',{name:'Second Signal',exact:true}).waitFor();
      assert.equal(await second.evaluate(el=>el===document.activeElement&&getComputedStyle(el).transform==='none'),true);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'animated-home-'+width+'-'+reducedMotion+'.png')});
      await home.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name:'Vault',exact:true}).click();
      const vault=page.locator('[data-page="vault"]');
      await vault.getByRole('heading',{name:'Downloads',exact:true}).waitFor();
      const jobs=Array.from({length:6},(_,i)=>({id:'vault-arrival-'+i,vault_title:'Download '+i+'.m4a',state:'downloading',bytes:4096,total:8192,vault_direct:true}));
      await page.evaluate(rows=>window.publishAnimatedVaultRows(rows),jobs);
      const rows=vault.locator('[data-vault-job-id^="vault-arrival-"]');
      await rows.last().waitFor();
      assert.equal(await rows.count(),6);
      const rowState=()=>rows.evaluateAll(els=>els.map(el=>[
        el.dataset.listEntrance??null, el.offsetHeight, getComputedStyle(el).opacity, getComputedStyle(el).transform,
      ]));
      const initial=await rowState();
      assert.deepEqual(initial.map(row=>row[0]),reducedMotion==='reduce'?[null,null,null,null,null,null]:['0','45','90','135','180',null]);
      assert.ok(initial.every(row=>row[1]>36&&Number(row[2])>=.77),'all rows are laid out and legible during the entrance');
      if(reducedMotion==='reduce')assert.ok(initial.every(row=>row[2]==='1'&&row[3]==='none'));
      await page.waitForFunction(()=>[...document.querySelectorAll('[data-vault-job-id^="vault-arrival-"]')].every(el=>getComputedStyle(el).opacity==='1'&&getComputedStyle(el).transform==='none'));
      const original=await rows.first().elementHandle();
      await page.evaluate(next=>window.publishAnimatedVaultRows(next),jobs.map(job=>({...job,bytes:5000})));
      assert.ok(await rows.first().evaluate((el,old)=>el===old,original),'live progress retains the keyed row');
      assert.deepEqual((await rowState()).map(row=>row.slice(2)),Array.from({length:6},()=>['1','none']),'progress updates do not replay entrances');
      const last=rows.last().getByRole('button',{name:'Discard download',exact:true});
      await last.press('Enter');
      await page.getByRole('dialog').getByRole('button',{name:'Keep download',exact:true}).click();
      assert.ok(await last.evaluate(el=>el===document.activeElement),'dialog close restores the same row control');
    } finally { await page.close(); }
  }
}
