import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// AIO and the retained TSUGI hubs share one desktop app and one local profile.
// This uses repo-owned synthetic fixtures; it never signs into external services.
export async function verifyKaiRetainedHubs({browser,origin,installDesktopFixture,screenshotDir}) {
  const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  for (const width of [2560,440]) {
    const page=await browser.newPage({viewport:{width,height:width===2560?1440:900},locale:'en-GB',reducedMotion:'reduce'});
    try {
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')(true);('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi-sidebar-v1','expanded');
        localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
        localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
        localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
        localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
      }.toString()+')();'});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        const json=(data)=>route.fulfill({json:data,headers:{'access-control-allow-origin':'*'}});
        if(url.origin===origin&&!path.startsWith('/fixture-api'))return route.continue();
        if(path.includes('/fixture-api')){
          if(path.endsWith('/Users/Me'))return json({Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}});
          if(path.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
          if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:art});
          if(path.includes('/Items')||path.includes('/Views')||path.includes('/NextUp'))return json({Items:[],TotalRecordCount:0});
          return json({});
        }
        if(['image.fixture.test','cdn.myanimelist.net','image.tmdb.org','static.tvmaze.com'].includes(url.hostname))return route.fulfill({contentType:'image/webp',body:art});
        return route.abort();
      });
      const opened=[];
      const rail=()=>page.locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const mobile=()=>page.locator('[data-ui="mobile-nav"]:visible').first();
      await page.goto(origin);
      if(width>=1024) await rail().waitFor({timeout:20000}); else await mobile().waitFor({timeout:20000});
      for (const [id,label,selector] of [['music','Music','[data-page="music"]:visible'],['read','Read','[data-page="read"]:visible,[data-page="books"]:visible'],['vault','Vault','[data-page="vault"]:visible']]) {
        if(width<1024 && id==='music'){
          await mobile().getByRole('button',{name:'Account'}).click();
          await page.locator('[data-ui="account-menu"] [data-name="music"]').click();
        }else await rail().locator('.tsugi-rail-media button[data-name="'+id+'"]').click({timeout:15000});
        const hub=page.locator(selector).first();
        await hub.waitFor({timeout:20000});
        const currentRail=hub.locator('[data-ui="tsugi-desktop-rail"]:visible').first();
        await currentRail.waitFor();
        if(width<1024 && await currentRail.getAttribute('data-rail-open')==='true'){
          // Compact evidence shows the intended collapsed view as well as validating
          // the expanded navigation transition, not a squeezed desktop layout.
          await currentRail.locator('[data-ui="tsugi-rail-toggle"]').click();
          await currentRail.waitFor({state:'visible'});
          await page.waitForFunction(()=>[...document.querySelectorAll('[data-ui="tsugi-desktop-rail"]')].some(node=>node.getClientRects().length&&node.dataset.railOpen==='false'));
        }
        const active=currentRail.locator('.tsugi-rail-media button[data-name="'+id+'"]');
        assert.equal(await active.getAttribute('aria-current'),'page',label+' retained selected state');
        const metrics=await hub.evaluate(node=>{const box=node.getBoundingClientRect();return {left:box.left,right:box.right,width:box.width,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth};});
        assert.ok(metrics.right<=width+1 && metrics.scrollWidth<=width+1,label+' fit '+JSON.stringify(metrics));
        const returnButton=currentRail.locator('.tsugi-rail-media button[data-name="video"]');
        assert.equal(await returnButton.getAttribute('aria-label'),'AIOStreams',label+' routes to AIO instead of retired Movies Watch');
        opened.push({id,metrics});
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-retained-'+id+'-'+width+'.png'),animations:'disabled'});
      }
      await rail().locator('.tsugi-rail-media button[data-name="video"]').click();
      if(width>=1024)await rail().filter({has:page.locator('[data-name="search"]')}).waitFor();else await mobile().waitFor();
      assert.equal(await page.locator('[data-page="direct-watch"]').count(),0,'retired Watch never mounts');
      const calls=await page.evaluate(()=>window.__stremioFixture.calls);
      assert.ok(!calls.some(c=>['stream','catalog','watch-history','prepare-playback'].includes(c.action?.kind)));
      console.log('PASS Kai retained media hub traversal',width,JSON.stringify(opened));
    } catch(error) {
      console.log('Kai retained failure',width,await page.evaluate(()=>({hash:location.hash,body:document.body.innerText.slice(0,2000)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-retained-failure-'+width+'.png')});
      throw error;
    }finally{await page.close();}
  }
}
