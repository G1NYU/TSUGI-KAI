import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const visible = '[data-liquid-refracting]';

async function assertPaintedRefraction(page) {
  // A known high-frequency backdrop exposes an actual displacement, not just
  // a declared filter. The probe exists only in this test, after the screenshot.
  await page.evaluate(()=>{
    const source=document.createElement('div');
    source.dataset.lensProbe='';
    source.style.cssText='position:fixed;left:120px;top:125px;width:210px;height:100px;z-index:2147483647;background:repeating-linear-gradient(90deg,#f26468 0 4px,#141c33 4px 8px)';
    const lens=document.createElement('button');
    lens.type='button';
    lens.textContent='Optics probe';
    lens.style.cssText='position:absolute;inset:23px;border:0;border-radius:28px;background:#12182744;color:transparent;';
    source.append(lens);
    document.body.append(source);
  });
  const button=page.getByRole('button',{name:'Optics probe',exact:true});
  try {
    await button.hover();
    await button.and(page.locator(visible)).waitFor({timeout:4_000});
    const clip={x:148,y:152,width:154,height:42};
    const warped=await page.screenshot({clip});
    await page.locator('#tsugi-liquid-control-refraction feDisplacementMap').evaluate(node=>node.setAttribute('scale','0'));
    const straight=await page.screenshot({clip});
    const change=await page.evaluate(async ({warped,straight,clip})=>{
      const canvas=document.createElement('canvas');
      canvas.width=clip.width; canvas.height=clip.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      const read=async base64=>{
        const img=new Image();
        img.src='data:image/png;base64,'+base64;
        await img.decode();
        ctx.clearRect(0,0,clip.width,clip.height);
        ctx.drawImage(img,0,0);
        return ctx.getImageData(0,0,clip.width,clip.height).data;
      };
      const a=await read(warped), b=await read(straight);
      let count=0;
      for(let i=0;i<a.length;i+=4) if(Math.abs(a[i]-b[i])>18)count++;
      return count;
    },{warped:warped.toString('base64'),straight:straight.toString('base64'),clip});
    assert.ok(change>100,'upstream lens visibly bends at least 100 probe pixels; changed: '+change);
    console.log('PASS: Liquid Glass painted backdrop displacement',change);
  } finally {
    await page.mouse.move(2,2);
    await page.locator('[data-lens-probe]').evaluate(node=>node.remove());
  }
}

export async function verifyLiquidGlassBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [area,pageId,label,scope] of [
    ['video','direct-watch','Settings','[data-ui="watch-rail-actions"]'],
    ['music','music','Open library'],
    ['read','read','Settings','.tsugi-reading-rail'],
    ['vault','vault','Open transfer settings'],
  ]) for (const width of [2560,440]) {
    const page=await browser.newPage({viewport:{width,height:width===2560?1440:900},locale:'en-GB'});
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:
        `(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${function(destination){
          localStorage.setItem('tsugi-startup-area-v1',JSON.stringify(destination));
          localStorage.setItem('tsugi-onboarding-complete-v1','true');
          localStorage.setItem('tsugi.vault.intro','seen');
          localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
          localStorage.setItem('tsugi-streaming-destination-v1','"home"');
          window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        }.toString()})(${JSON.stringify(area)});`});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const hub=page.locator(`[data-page="${pageId}"]:visible`).first();
      const button=(scope?hub.locator(scope):hub).getByRole('button',{name:label,exact:true}).first();
      await button.scrollIntoViewIfNeeded({timeout:15_000});
      const box=await button.boundingBox();
      assert.ok(box?.width>=10 && box.height>=10,`${area} has a usable control`);
      await button.hover();
      if (!process.env.TSUGI_GLASS_BASELINE) {
        await button.and(page.locator(visible)).waitFor({timeout:4_000});
        const draw=await button.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          return {filter:getComputedStyle(node).backdropFilter, hit:node.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2))};
        });
        assert.ok(draw.filter.includes('tsugi-liquid-control-refraction')&&draw.hit,`${area} refraction does not capture input`);
        assert.equal(await page.locator('.tsugi-liquid-filter').count(),1);
        assert.deepEqual(await button.boundingBox(),box,`${area} control geometry is preserved`);
      }
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,`liquid-${area}-${width}.png`),animations:'disabled'});
      if (!process.env.TSUGI_GLASS_BASELINE) {
        await page.mouse.move(2,2);
        await page.locator(visible).waitFor({state:'detached'});
        await page.keyboard.press('Tab');
        await button.focus();
        assert.equal(await button.evaluate(node=>node.matches(':focus-visible')),true);
        await button.and(page.locator(visible)).waitFor({timeout:4_000});
        await page.emulateMedia({reducedMotion:'reduce'});
        await page.locator(visible).waitFor({state:'detached'});
        await button.hover();
        assert.equal(await page.locator('.tsugi-liquid-filter').count(),0);
        await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
        await page.mouse.move(2,2);
        await button.hover();
        assert.equal(await page.locator('.tsugi-liquid-filter').count(),0);
        if (area==='read') {
          await button.click();
          await hub.locator('.tsugi-read-settings').waitFor();
        }
        if (area==='video'&&width===2560) {
          await page.emulateMedia({forcedColors:'none'});
          await assertPaintedRefraction(page);
        }
      }
      console.log('PASS: Liquid Glass',area,width,JSON.stringify(box));
    } catch (error) {
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,`failed-${area}-${width}.png`)}).catch(()=>{});
      throw error;
    } finally { await page.close(); }
  }
}
