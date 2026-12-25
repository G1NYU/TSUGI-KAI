import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// The original bundled image and runtime blur remain the safe fallback if an
// optimized packaged file is unavailable, including in an offline profile.
export async function verifyBakedArtworkFallbackBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB'});
  try{
    let failed=0;
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/')&&url.includes('-soft.webp')){failed++;return route.abort();}
      return url.startsWith(origin+'/')?route.continue():route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
      localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-startup-area-v1','"welcome"');localStorage.setItem('tsugi.landscape.local-only','true');window.__readerFixture.installed=true;
    `});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="desktop-landing"]').getByRole('button',{name:'Read',exact:true}).first().click();
    await page.waitForFunction(()=>{
      const img=document.querySelector('[data-page="read"] img.tsugi-design-illustration');
      return img?.complete&&img.naturalWidth>0&&!img.srcset&&getComputedStyle(img).filter==='blur(2px)'&&img.currentSrc.endsWith(document.documentElement.dataset.edition==='kai'?'/design/gradients/reader.webp':'/design/yomi/hero-torii.webp');
    });
    assert.ok(failed>0,'optimized file was attempted and failed');
    const rail=page.locator('[data-page="read"] [data-ui="tsugi-desktop-rail"]');
    await rail.getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-page="read"] [data-ui="tsugi-desktop-rail"]').getBoundingClientRect().width>=269);
    assert.equal(await page.locator('[data-page="read"] img.tsugi-design-illustration').evaluate(img=>getComputedStyle(img).filter),'blur(2px)');
    console.log('PASS: offline baked-artwork failure restores the original illustration and live blur; sidebar remains usable.');
  }finally{await page.close();}
}
