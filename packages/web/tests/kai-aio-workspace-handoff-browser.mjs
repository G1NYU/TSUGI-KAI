import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// A fresh page opens in Music before a server user has ever been cached. Return
// to the same AIO workspace from each retained hub, at the actual reported and
// compact widths, with normal motion (the old fade was invisible to tests that
// use prefers-reduced-motion). All data is a deterministic local fixture.
export async function verifyKaiAioWorkspaceHandoff({browser,origin,installDesktopFixture,screenshotDir,baseline=false,cpuThrottle=1,compactOnly=false}) {
  const user={Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}};
  const other={Id:'fixture-other',Name:'Protected fixture',Policy:{IsAdministrator:false},Configuration:{}};
  for(const [width,height] of compactOnly?[[440,850]]:[[2048,1124],[440,850]]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'no-preference'});
    if(cpuThrottle!==1){const cdp=await page.context().newCDPSession(page);await cdp.send('Emulation.setCPUThrottlingRate',{rate:cpuThrottle});}
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    let requests=0,tokenRequests=0,activeUser=user,expired=false;
    const pickable=[{user,avatar:null,needs:null},{user:other,avatar:null,needs:'pin'}];
    try {
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')(true);('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"music"');
        localStorage.setItem('tsugi-sidebar-v1','collapsed');
        localStorage.setItem('tsugi.landscape.local-only','true');
        localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
        localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
        localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
        localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
      }.toString()+')();'});
      await page.route('**/*',async route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        const json=(data,status=200)=>route.fulfill({json:data,status,headers:{'access-control-allow-origin':'*'}});
        if(url.origin===origin&&!path.startsWith('/fixture-api'))return route.continue();
        if(path.startsWith('/fixture-api')) {
          if(path.endsWith('/Users/Me')) {
            requests++;
            // Make auth deliberately slow so cold and warm behaviour is observable.
            await new Promise(resolve=>setTimeout(resolve,300));
            return expired?json({},401):json(activeUser);
          }
          if(path.endsWith('/AIOStreams/Users'))return json(pickable);
          if(path.endsWith('/AIOStreams/Token')) {
            const posted=route.request().postDataJSON();
            tokenRequests++;
            assert.equal(posted.UserId,other.Id);
            assert.equal(posted.Pw,'1234');
            activeUser=other;
            return json({User:other,AccessToken:'fixture-token-2',ServerId:'fixture'});
          }
          if(path.endsWith('/Users/Public'))return json([]);
          if(path.endsWith('/QuickConnect/Enabled'))return json(false);
          if(path.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
          if(path.includes('/Items')||path.includes('/Views')||path.includes('/NextUp'))return json({Items:[],TotalRecordCount:0});
          return json({});
        }
        return route.abort();
      });
      const rail=()=>page.locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const video=page.locator('.tsugi-video-shell');
      const mobile=()=>page.locator('[data-ui="mobile-nav"]:visible').first();
      const goVideo=async (name,cold)=>{
        const startRequests=requests;
        await page.evaluate(()=>{
          window.__kaiHandoff=[];
          window.__kaiSampling=true;
          const paint=el=>{
            if(!el||!el.getClientRects().length)return 0;
            const rect=el.getBoundingClientRect();
            if(rect.width<=0||rect.height<=0||rect.bottom<=0||rect.right<=0)return 0;
            let opacity=1;
            while(el instanceof HTMLElement || el instanceof SVGElement){
              const css=getComputedStyle(el);
              if(css.visibility==='hidden'||css.display==='none')return 0;
              opacity*=Number(css.opacity);
              el=el.parentElement;
            }
            return opacity;
          };
          const sample=at=>{
            if(!window.__kaiSampling)return;
            const shell=document.querySelector('.tsugi-video-shell');
            const loading=Math.max(0,...Array.from(document.querySelectorAll('.UI-LoadingOverlay__overlay .UI-LoadingSpinner__icon')).map(paint));
            const routeEntry=document.querySelector('[data-ui="kai-router-entry"]');
            const hub=Math.max(0,...Array.from(document.querySelectorAll('[data-page="music"],[data-page="read"],[data-page="books"],[data-page="vault"],[data-page="desktop-landing"]')).map(paint));
            const rail=Math.max(0,...Array.from(shell?.querySelectorAll('[data-ui="tsugi-desktop-rail"],[data-ui="mobile-nav"]')??[]).map(paint));
            window.__kaiHandoff.push({at,hub,shell:rail,loading,routerChildren:routeEntry?.childElementCount??null,shellPresent:!!shell});
            requestAnimationFrame(sample);
          };
          requestAnimationFrame(sample);
        });
        const returnButton=rail().locator('.tsugi-rail-media button[data-name="video"]');
        if(name==='music-cold'){await returnButton.focus();await returnButton.press('Enter');}
        else await returnButton.click({timeout:10000});
        await video.waitFor({timeout:20000});
        if(width>=1024) await rail().filter({has:page.locator('[data-name="search"]')}).waitFor();else await mobile().waitFor();
        await page.waitForFunction(()=>!!localStorage.getItem('aiostreams-web-saved-user:'+location.origin+'/fixture-api'));
        await page.waitForTimeout(700);
        const frames=await page.evaluate(()=>{window.__kaiSampling=false;return window.__kaiHandoff;});
        const first=frames.findIndex(x=>x.hub===0);
        const switchFrames=frames.slice(Math.max(first,0));
        // Scan actual ancestor opacity, not just DOM existence: a 0-opacity
        // shell is the exact full black flash from the annotated screenshot.
        const blank=switchFrames.filter(x=>Math.max(x.hub,x.shell,x.loading)<0.2);
        const painted=switchFrames.filter(x=>x.shell>0);
        const loading=switchFrames.filter(x=>x.loading>=0.2);
        const metrics={hub:name,cold,frames:frames.length,blank:blank.length,loading:loading.length,minShellOpacity:Math.min(...painted.map(x=>x.shell)),authRequests:requests-startRequests};
        console.log('Kai handoff',width,JSON.stringify(metrics));
        if(blank.length)console.log('Kai handoff blank frames',width,name,JSON.stringify(blank));
        if(!baseline){
          assert.ok(first>=0&&switchFrames.length>2,'sample the transition');
          assert.equal(blank.length,0,name+' must not have a nearly-black frame');
          assert.ok(painted.length>0&&metrics.minShellOpacity>=0.99,name+' must not fade the whole shell');
          assert.ok(cold?loading.length>0:loading.length===0,name+' cold loading indicator / no warm spinner');
          assert.ok(metrics.authRequests>=1,name+' retains server token revalidation');
          assert.ok(await page.evaluate(()=>!document.activeElement?.closest('[hidden],[inert]')),'focus is never left in a hidden source hub');
        }
        assert.equal(await page.locator('[data-page="direct-watch"]').count(),0);
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-handoff-${name}-${width}.png`),animations:'disabled'});
      };
      await page.goto(origin);
      await page.locator('[data-page="music"]:visible').waitFor({timeout:20000});
      await goVideo('music-cold',true);
      for(const [id,selector] of [['music','[data-page="music"]:visible'],['read','[data-page="read"]:visible,[data-page="books"]:visible'],['vault','[data-page="vault"]:visible']]) {
        if(width<1024){
          await mobile().getByRole('button',{name:'Account'}).click();
          await page.locator('[data-ui="account-menu"] [data-name="'+id+'"]').click({timeout:10000});
        }else await rail().locator('.tsugi-rail-media button[data-name="'+id+'"]').click({timeout:10000});
        await page.locator(selector).first().waitFor({timeout:20000});
        await goVideo(id,false);
      }
      assert.ok(requests>=4,'every AIO re-entry still validates server credentials');
      if(!baseline){
        const openMusic=async()=>{
          if(width<1024){await mobile().getByRole('button',{name:'Account'}).click();await page.locator('[data-ui="account-menu"] [data-name="music"]').click();}
          else await rail().locator('.tsugi-rail-media button[data-name="music"]').click();
          await page.locator('[data-page="music"]:visible').waitFor();
        };
        await openMusic();
        // Explicit account departure must defeat even a valid cached user.
        await page.evaluate(()=>{
          const base=location.origin+'/fixture-api';
          localStorage.setItem('aiostreams-web-account-ask-who','true');
          localStorage.setItem('aiostreams-web-left-user:'+base,JSON.stringify('fixture-user'));
        });
        await rail().locator('.tsugi-rail-media button[data-name="video"]').click();
        const picker=page.locator('[data-ui="user-picker"]');
        await picker.waitFor({timeout:15000});
        assert.equal(await video.count(),0,'previous account not mounted before profile selection');
        const protectedProfile=picker.locator('[data-ui="user-picker-user"]').filter({hasText:other.Name});
        await protectedProfile.click();
        const pin=page.getByLabel('PIN',{exact:true});
        await pin.waitFor();
        assert.equal(await video.count(),0,'PIN protected profile cannot expose AIO');
        assert.equal(tokenRequests,0,'no token switch before explicit PIN submission');
        await pin.fill('1234');await page.getByRole('button',{name:'Continue',exact:true}).click();
        await video.waitFor({timeout:15000});
        assert.equal(tokenRequests,1,'profile switch uses the selected account token');
        await page.waitForFunction(()=>JSON.parse(localStorage.getItem('jellyfin_credentials')).Servers[0].UserId==='fixture-other');
        await openMusic();
        // Cache-disabled sessions cannot synchronously reveal any cached account.
        await page.evaluate(()=>{
          localStorage.setItem('aiostreams-web-account-ask-who','false');
          localStorage.setItem('aiostreams-web-cache-account','false');
        });
        expired=true;
        await rail().locator('.tsugi-rail-media button[data-name="video"]').click();
        await page.locator('[data-page="sign-in"][data-name="sign-in"]').waitFor({timeout:15000});
        assert.equal(await video.count(),0,'expired token with disabled cache must not open AIO');
        console.log('PASS Kai handoff profile picker, PIN, and expired token with disabled cache',width);
      }
      assert.deepEqual(errors,[]);
    } catch(error) {
      console.log('Kai workspace handoff failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000),frames:window.__kaiHandoff?.slice(0,30),blankFrames:window.__kaiHandoff?.filter(x=>Math.max(x.hub,x.shell,x.loading)<0.2)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-handoff-failure-${width}.png`)});
      throw error;
    } finally {await page.close();}
  }
}
