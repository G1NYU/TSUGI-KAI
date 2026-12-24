import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** Observe mounts and frame samples, including setup that disappears before
 * a WebDriver visibility assertion made after the hub appears can detect it. */
export async function verifyWatchPreparedReentryBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const [width,height] of [[2048,1124],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB'});
    page.setDefaultTimeout(16000);
    try{
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"music"');
        localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi.vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        const fixture=window.__stremioFixture;
        fixture.boardFixture=true;
        fixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        window.__readerFixture.installed=true;
        const host=window.aiostreamsApp,send=host.send.bind(host);
        host.send=message=>{
          const action=message.action?.action?.kind;
          if(message.type==='stremio-request'&&(action==='watch-setup-status'||action==='list')){
            setTimeout(()=>send(message),window.__watchEntryDelay??(action==='list'?120:90));
          }else send(message);
        };
        window.__observeWatchEntry=()=>{
          const watch='[data-page="direct-watch"]';
          const gate=watch+' [data-ui="watch-required-setup"]';
          const picker=watch+' [data-ui="watch-profile-picker"]';
          const selector=gate+','+picker;
          const state={mounts:[],frames:[],railGaps:[],heroGaps:[]};
          const seen=new Set();
          const record=node=>{
            if(node instanceof Element&&!seen.has(node)){
              seen.add(node);
              if(node.matches('[data-ui="watch-required-setup"],[data-ui="watch-profile-picker"]'))state.mounts.push(node.getAttribute('data-ui'));
            }
          };
          const observer=new MutationObserver(entries=>{
            for(const entry of entries){
              for(const node of entry.addedNodes){
                if(!(node instanceof Element))continue;
                if(node.matches(selector)||entry.target instanceof Element&&entry.target.closest(watch)&&node.matches('[data-ui="watch-required-setup"],[data-ui="watch-profile-picker"]'))record(node);
                for(const child of node.querySelectorAll(selector))record(child);
              }
            }
          });
          observer.observe(document.documentElement,{childList:true,subtree:true});
          let frame=requestAnimationFrame(function tick(){
            const node=document.querySelector(selector);
            const visibleRail=[...document.querySelectorAll('.tsugi-rail-media')].some(rail=>rail.getClientRects().length&&!rail.closest('[hidden],[inert]')&&getComputedStyle(rail).visibility==='visible');
            if(!visibleRail)state.railGaps.push(performance.now());
            const home=document.querySelector(watch+' [data-watch-pane="home"]');
            if(home?.getClientRects().length&&!home.querySelector('.tsugi-home-featured'))state.heroGaps.push(performance.now());
            if(node?.getClientRects().length&&getComputedStyle(node).visibility==='visible')state.frames.push(node.getAttribute('data-ui'));
            frame=requestAnimationFrame(tick);
          });
          return ()=>{
            observer.disconnect();cancelAnimationFrame(frame);return state;
          };
        };
      }.toString()+')();'});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const dock=()=>page.locator('.tsugi-rail-media:visible:not([inert] *)');
      const watch=page.locator('[data-page="direct-watch"]:visible');
      const home=watch.locator('[data-ui="stremio-addon-settings"][data-watch-pane="home"]');
      const enter=async (label,warm=false)=>{
        await dock().getByRole('button',{name:'Movies & TV',exact:true}).waitFor();
        const callCount=await page.evaluate(()=>window.__stremioFixture.calls.length);
        await page.evaluate(()=>{window.__finishWatchObservation=window.__observeWatchEntry();});
        await dock().getByRole('button',{name:'Movies & TV',exact:true}).click();
        await home.waitFor();
        const evidence=await page.evaluate(start=>{
          const result=window.__finishWatchObservation();
          const calls=window.__stremioFixture.calls.slice(start);
          return {...result,verified:calls.filter(call=>call.action?.kind==='watch-setup-status').map(call=>call.profileId)};
        },callCount);
        assert.deepEqual({mounts:evidence.mounts,frames:evidence.frames},{mounts:[],frames:[]},label+' opens without mounting or painting setup or profile selection');
        console.log('WATCH_ENTRY '+label+' '+width+'px '+JSON.stringify({railGapFrames:evidence.railGaps.length}));
        assert.equal(evidence.railGaps.length,0,label+' must not paint a frame without an outgoing or incoming navigation rail');
        if(warm)assert.equal(evidence.heroGaps.length,0,label+' warm Movies Home has a hero from its first painted frame');
        assert.ok(evidence.verified.length&&evidence.verified.every(profileId=>profileId===1),label+' still rechecks the native active profile');
      };
      await enter('Music');
      await home.locator('.tsugi-home-featured').waitFor();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-prepared-reentry-'+width+'.png'),animations:'disabled'});
      const leave=async(label,area)=>{
        await page.evaluate(()=>{window.__finishWatchObservation=window.__observeWatchEntry();});
        await dock().getByRole('button',{name:label,exact:true}).click();
        await page.locator(`[data-page="${area}"]:visible`).waitFor();
        const exit=await page.evaluate(()=>window.__finishWatchObservation());
        assert.equal(exit.railGaps.length,0,'leaving Movies for '+label+' keeps an active navigation rail on every rendered frame');
        console.log('WATCH_EXIT '+label+' '+width+'px '+JSON.stringify({railGapFrames:exit.railGaps.length}));
      };
      await leave('Read','read');
      await enter('Reader',true);
      await leave('Vault','vault');
      await enter('Vault',true);
      // A newer hub selection supersedes an in-flight Movies entry.
      await page.evaluate(()=>{window.__watchEntryDelay=700;});
      await leave('Music','music');
      await dock().getByRole('button',{name:'Movies & TV',exact:true}).click();
      await dock().getByRole('button',{name:'Movies & TV',exact:true}).and(page.locator('[aria-busy="true"]')).waitFor();
      await dock().getByRole('button',{name:'Read',exact:true}).click();
      await page.locator('[data-page="read"]:visible').waitFor();
      await page.waitForTimeout(900);
      await page.evaluate(()=>{delete window.__watchEntryDelay;});
      assert.equal(await watch.count(),0,'late native preparation cannot override the next hub selection');
      // An unreadable verification response is not a request to reconfigure
      // or permission to enter the workspace. Recovery rechecks the bridge.
      await dock().getByRole('button',{name:'Music',exact:true}).click();
      await page.locator('[data-page="music"]:visible').waitFor();
      await page.evaluate(()=>{window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:'invalid fixture status',accountProvider:'nuvio'};});
      await dock().getByRole('button',{name:'Movies & TV',exact:true}).click();
      const retry=watch.getByRole('button',{name:'Check saved connections again',exact:true});
      await retry.waitFor();
      await watch.getByRole('alert').waitFor();
      assert.equal(await watch.locator('[data-ui="watch-required-setup"]').count(),0,'malformed native status must not be mistaken for missing setup');
      assert.equal(await home.count(),0,'unverified native result prevents hub entry');
      await page.evaluate(()=>{window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};});
      await retry.click();
      await home.waitFor();
      // Keep native verification authoritative. Missing setup on a new
      // visit must not accidentally inherit the previous successful result.
      await dock().getByRole('button',{name:'Music',exact:true}).click();
      await page.locator('[data-page="music"]:visible').waitFor();
      await page.evaluate(()=>{window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:false,accountProvider:null};});
      await dock().getByRole('button',{name:'Movies & TV',exact:true}).click();
      const gate=watch.locator('[data-ui="watch-required-setup"]');
      await gate.getByRole('textbox',{name:'TMDB v3 API key',exact:true}).waitFor();
      assert.equal(await home.count(),0,'incomplete connections still require the setup form');
      await gate.getByRole('button',{name:'Back',exact:true}).click();
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).waitFor();
      console.log('PASS: prepared Movies reentry from Music, Reader and Vault does not mount or paint setup/profile selection; read errors can retry; incomplete setup and Back still work at '+width+'px.');
    }finally{await page.close();}
  }
}
