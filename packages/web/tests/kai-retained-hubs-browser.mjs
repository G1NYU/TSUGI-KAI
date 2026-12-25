import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { assertKaiRailMaterial, assertKaiRailLabel } from './kai-rail-material-browser.mjs';

// AIO and the retained TSUGI hubs share one desktop app and one local profile.
// This uses repo-owned synthetic fixtures; it never signs into external services.
export async function verifyKaiRetainedHubs({browser,origin,installDesktopFixture,screenshotDir}) {
  const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  for (const width of [2048,440]) {
    const page=await browser.newPage({viewport:{width,height:width===2048?1124:900},locale:'en-GB',reducedMotion:'reduce'});
    try {
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'},{name:'prefers-reduced-transparency',value:'reduce'}]});
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')(true);('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi-sidebar-v1','expanded');
        localStorage.setItem('tsugi.landscape.local-only','true');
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
      let alignedRail;
      const checkChrome=async(hub,label)=>{
        const chrome=await hub.evaluate(node=>{
          const root=node.getBoundingClientRect();
          const bar=node.querySelector('.tsugi-workspace-titlebar[data-kai-chrome]');
          const native=document.querySelector('[data-ui="window-controls"]')?.getBoundingClientRect();
          const rail=node.querySelector('[data-ui="tsugi-desktop-rail"]')?.getBoundingClientRect();
          const content=node.querySelector('.tsugi-reading-content')?.getBoundingClientRect();
          const art=node.querySelector('.kura-hero-art,.oto-workspace-backdrop,.oto-discover-editorial[data-artwork=true] > .oto-discover-hero-art,.tsugi-landscape-spotlight[data-read-hero] > .tsugi-spotlight-backdrop')?.getBoundingClientRect();
          return {rootY:root.top,rootRight:root.right,railY:rail?.top,railRight:rail?.right,nativeY:native?.top,contentY:content?.top,artTop:art?.top,artLeft:art?.left,artRight:art?.right,shade:bar?getComputedStyle(bar,'::before').backgroundImage:null};
        });
        assert.ok(Math.abs(chrome.rootY)<=1&&chrome.nativeY===0&&chrome.railY===0&&Math.abs(chrome.rootRight-width)<=1,label+': '+JSON.stringify(chrome));
        if(chrome.shade!==null)assert.ok(chrome.shade.includes('linear-gradient'),label+': native strip must not be a solid background');
        if(label==='Reader settings')assert.ok(chrome.contentY>=36&&chrome.contentY<=37,label+': foreground scroll layout stays below native controls');
        if(chrome.artTop!==undefined)assert.ok(Math.abs(chrome.artTop)<=2&&Math.abs(chrome.artRight-width)<=2,label+': artwork extends to edges '+JSON.stringify(chrome));
        if(['Read','Books','Vault'].includes(label)&&chrome.artLeft!==undefined)assert.ok(Math.abs(chrome.artLeft)<=2,label+' hero extends under the rail '+JSON.stringify(chrome));
        console.log('Kai retained workspace continuity',width,label,JSON.stringify(chrome));
      };

      const verifyGradient=async(locator,expected,label,pseudo)=>{
        await locator.waitFor();
        const art=await locator.evaluate(async(node,pseudo)=>{
          let url;
          if(node instanceof HTMLImageElement){await node.decode();url=node.currentSrc;return {url,width:node.naturalWidth,height:node.naturalHeight};}
          const style=getComputedStyle(node,pseudo||null),match=style.backgroundImage.match(/url\(["']?([^)"']+)["']?\)/);
          if(!match)return {url:style.backgroundImage,width:0,height:0};
          const image=new Image();image.src=match[1];await image.decode();
          return {url:image.currentSrc,width:image.naturalWidth,height:image.naturalHeight};
        },pseudo);
        assert.match(art.url,expected,label+' uses original Kai local gradient');
        assert.equal(art.width,3072,label+' actual high-resolution bitmap decoded');
        console.log('Kai local gradient',width,label,JSON.stringify(art));
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-gradient-'+label+'-'+width+'.png'),animations:'disabled'});
      };
      const rail=()=>page.locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const mobile=()=>page.locator('[data-ui="mobile-nav"]:visible').first();
      await page.goto(origin);
      assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches));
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
        const material=await assertKaiRailMaterial(page,currentRail,label);
        const alignment={brand:material.dimensions.brand[0],dock:material.dimensions.dock[0],icons:material.dimensions.icons.map(icon=>icon[0])};
        if(alignedRail)assert.deepEqual(alignment,alignedRail,label+' has the exact shared rail baseline');else alignedRail=alignment;
        await assertKaiRailLabel(page,currentRail,screenshotDir?join(screenshotDir,'kai-rail-hover-'+id+'-'+width+'.png'):undefined);
        assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-sidebar-v1')),'expanded','Kai ignores but does not erase the existing regular TSUGI preference');
        const active=currentRail.locator('.tsugi-rail-media button[data-name="'+id+'"]');
        assert.equal(await active.getAttribute('aria-current'),'page',label+' retained selected state');
        const metrics=await hub.evaluate(node=>{const box=node.getBoundingClientRect();return {left:box.left,right:box.right,width:box.width,scrollWidth:document.documentElement.scrollWidth,viewport:innerWidth};});
        assert.ok(metrics.right<=width+1 && metrics.scrollWidth<=width+1,label+' fit '+JSON.stringify(metrics));
        const returnButton=currentRail.locator('.tsugi-rail-media button[data-name="video"]');
        assert.equal(await returnButton.getAttribute('aria-label'),'AIOStreams',label+' routes to AIO instead of retired Movies Watch');
        opened.push({id,metrics});
        await checkChrome(hub,label);
        if(id==='vault')await verifyGradient(hub.locator('.kura-hero-art img.tsugi-design-illustration'),/\/design\/gradients\/vault(?:-soft)?\.webp$/,'vault');
        if(id==='read') {
          const image=hub.locator('[data-ui="landscape-decoration"] img.tsugi-design-illustration').first();
          if(await image.count())await verifyGradient(image,/\/design\/gradients\/reader(?:-soft)?\.webp$/,'reader');
        }
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-retained-'+id+'-'+width+'.png'),animations:'disabled'});
        if(id==='read') {
          await currentRail.getByRole('button',{name:'Settings',exact:true}).click();
          const readerSettings=page.locator('[data-page="read"][data-read-view="settings"]:visible');
          await readerSettings.waitFor();
          await checkChrome(readerSettings,'Reader settings');
          await assertKaiRailMaterial(page,rail(),'Reader settings');
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-retained-reader-settings-'+width+'.png'),animations:'disabled'});
          for(const [name,view] of [['Books','books'],['Light Novels','light-novels']]) {
            await rail().getByRole('button',{name,exact:true}).click();
            const bookshelf=page.locator('[data-page="books"][data-read-view="'+view+'"]:visible');
            await bookshelf.waitFor();
            await checkChrome(bookshelf,name);
            if(name==='Books'){
              const fallback=bookshelf.locator('[data-ui="book-spotlight-backdrop"][data-artwork-kind="fallback"]');
              if(await fallback.count())await verifyGradient(fallback,/\/design\/gradients\/library\.webp$/,'books');
            }
            await assertKaiRailMaterial(page,rail(),name);
            if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-retained-'+view+'-'+width+'.png'),animations:'disabled'});
          }
        }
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
