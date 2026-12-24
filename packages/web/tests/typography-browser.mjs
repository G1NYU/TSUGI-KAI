import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyTypographyBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [width,height] of [[2560,1440],[440,850]]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"welcome"');
        localStorage.setItem('tsugi-vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.installed=true;
        window.__stremioFixture.profiles[0].sources=[{sourceId:7,enabled:true,manifest:{
          id:'typography.fixture.watch',name:'Typography fixture',version:'1.0.0',resources:['stream'],
          configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
        }}];
      `});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const area=name=>page.locator(`[data-page="${name}"]`).filter({visible:true});
      const rail=name=>area(name).locator('[data-ui="tsugi-desktop-rail"]');
      const choose=(owner,label)=>owner.getByRole('button',{name:label,exact:true}).press('Enter');
      const capture=async (label,root)=>{
        await root.waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const info=await root.evaluate(node=>({
          family:getComputedStyle(node).fontFamily,
          body:getComputedStyle(document.body).fontFamily,
          heading:[...node.querySelectorAll('h1,h2,h3')].filter(e=>e.getBoundingClientRect().width>0).slice(0,4).map(e=>({label:e.textContent,family:getComputedStyle(e).fontFamily})),
          overflow:document.documentElement.scrollWidth-innerWidth,
          loaded:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family)
        }));
        assert.ok(info.overflow<=1,label+' does not widen viewport: '+JSON.stringify(info));
        if(!process.env.TSUGI_TYPOGRAPHY_BASELINE) {
          assert.ok(info.body.startsWith('Onest'),label+' uses shared interface face');
          assert.ok(info.loaded.includes('Onest'),label+' loaded the local variable face');
        }
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${label}-${width}.png`),animations:'disabled'});
        console.log(label,width,JSON.stringify(info));
      };
      const home=area('desktop-landing');
      await capture('home',home);
      await home.locator('[data-world=music]').press('Enter');
      await capture('music',area('music'));
      await choose(rail('music'),'Read');
      await area('read').getByRole('heading',{name:'Library',exact:true}).waitFor();
      await capture('reader',area('read'));
      await choose(rail('read'),'App settings');
      const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
      await capture('settings',dialog);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await choose(rail('read'),'Vault');
      await capture('vault',area('vault'));
      await choose(rail('vault'),'Movies & TV');
      const watch=area('direct-watch');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default 1 addon/}).press('Enter');
      await capture('watch-hubs',watch.locator('[data-ui="watch-hub-picker"]'));
    } finally { await page.close(); }
  }
}
