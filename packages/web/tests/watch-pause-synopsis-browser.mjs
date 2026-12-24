import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchPauseSynopsisBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [width,height] of [[2560,1440],[390,844]]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:width===390?'reduce':'no-preference'});
    page.setDefaultTimeout(16000);
    try {
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi.landscape.local-only','true');
        const f=window.__stremioFixture;
        f.boardFixture=true;
        f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        const addon=(sourceId,name,resources)=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}});
        f.profiles[0].sources=[addon(103,'Movie metadata',['meta']),addon(102,'Movie streams',['stream'])];
        f.profiles[0].history=[{progress:{mediaType:'movie',itemId:'tt90001',videoId:'tt90001',title:'Fixture cinema film',episodeTitle:null,positionMs:18000,durationMs:120000,completed:false},updatedAt:Date.now()}];
      }.toString()+')();'});
      await page.goto(origin);
      const watch=page.locator('[data-page="direct-watch"]');
      const settingsNav=watch.locator('[data-ui="watch-settings-navigation"]');
      const openPlayerSettings=async()=>{
        await watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true}).click();
        await settingsNav.waitFor();
        if(width===390)await settingsNav.getByRole('combobox',{name:'Settings section'}).selectOption('player');
        else await settingsNav.getByRole('button',{name:'Player',exact:true}).click();
        const setting=watch.getByRole('switch',{name:'Show synopsis while paused',exact:true});
        await setting.waitFor();
        return setting;
      };
      const player=watch.locator('[data-ui="direct-watch-player"]');
      const controls=player.locator('[data-ui="player-controls"]');
      const startMovie=async()=>{
        const continueCard=watch.locator('[data-ui="watch-continue-shelf"] [data-ui="wide-card"]').filter({hasText:'Fixture cinema film'}).first();
        await continueCard.locator('button').first().click();
        const detail=watch.locator('[data-ui="watch-item-details"]'), groups=page.locator('[data-ui="watch-stream-groups"]');
        if(!await groups.isVisible())await detail.locator('[data-ui="watch-play-title"]').click();
        await groups.locator('[data-ui="version"]').filter({hasText:'HD fixture'}).first().getByRole('button',{name:/^(Play|Resume)$/}).click();
        await controls.getByRole('button',{name:'Pause',exact:true}).first().waitFor();
        await controls.getByRole('button',{name:'Pause',exact:true}).first().click();
        await controls.and(page.locator('[data-paused="true"]')).waitFor();
      };
      const resumeAndLeave=async()=>{
        await controls.getByRole('button',{name:'Play',exact:true}).first().click();
        await controls.getByRole('button',{name:'Pause',exact:true}).first().waitFor();
        await player.locator('[data-ui="pause-screen"]').waitFor({state:'detached'});
        await controls.getByRole('button',{name:'Back',exact:true}).click();
        await player.waitFor({state:'detached'});
      };
      // Verify the ordinary pause flow before changing any setting.
      await startMovie();
      await page.waitForTimeout(5500); // Longer than the player's real 5-second idle timeout.
      assert.equal(await player.locator('[data-ui="pause-screen"]').count(),0,'default OFF never covers the paused picture');
      assert.equal(await controls.getAttribute('data-visible'),'true','ordinary pause keeps playback controls available');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-pause-synopsis-off-${width}.png`),animations:'disabled'});
      await resumeAndLeave();
      await page.reload();
      const setting=await openPlayerSettings();
      assert.equal(await setting.getAttribute('aria-checked'),'false','new device defaults to off');
      await setting.click();
      assert.equal(await setting.getAttribute('aria-checked'),'true');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('aiostreams-web-controls-pause-synopsis'))),true);
      await setting.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-pause-synopsis-setting-${width}.png`),animations:'disabled'});
      // Reload checks the setting is durable, not just component state. The saved
      // Home destination offers the same title again without a new account setup.
      await page.reload();
      await startMovie();
      const overlay=player.locator('[data-ui="pause-screen"][data-visible="true"]');
      await overlay.waitFor();
      assert.equal(await overlay.locator('[data-ui="pause-overview"]').innerText(),'Metadata from the separate metadata addon.');
      const layout=await overlay.evaluate(node=>{
        const r=node.getBoundingClientRect(),title=node.querySelector('[data-ui="pause-title"]').getBoundingClientRect(),description=node.querySelector('[data-ui="pause-overview"]').getBoundingClientRect();
        return {width:r.width,height:r.height,titleLeft:title.left,titleRight:title.right,gap:description.top-title.bottom,descRight:description.right,background:getComputedStyle(node).backgroundColor};
      });
      assert.equal(layout.background,'rgb(0, 0, 0)');
      assert.equal(layout.width,width);assert.equal(layout.height,height);
      assert.ok(layout.titleLeft>=20&&layout.titleRight<=width-12&&layout.descRight<=width-12&&layout.gap>=8,JSON.stringify(layout));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-pause-synopsis-${width}.png`),animations:'disabled'});
      await page.mouse.move(width/2,height-10);
      await overlay.waitFor({state:'hidden'});
      await resumeAndLeave();
      console.log(`PASS: ${width}px ordinary pause stays visible beyond idle with synopsis off, real settings switch, persisted opt-in, actual metadata-backed black pause overlay, pointer recovery and resume; ${JSON.stringify(layout)}`);
    } finally {await page.close();}
  }
}
