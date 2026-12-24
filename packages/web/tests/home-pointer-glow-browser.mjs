import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyHomePointerGlowBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB'});
  page.setDefaultTimeout(16000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-startup-area-v1','"welcome"');`});
    await page.goto(origin);
    const home=page.locator('[data-page="desktop-landing"]');
    const overlay=home.locator('[data-ui="home-pointer-glow"]');
    const cell=overlay;
    const dock=home.getByRole('navigation',{name:'Media sections'});
    await overlay.waitFor();await page.locator('#splash').waitFor({state:'detached'});await page.evaluate(()=>document.fonts.ready);
    await home.evaluate(async node=>{const animations=node.getAnimations({subtree:true}).filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime));await Promise.allSettled(animations.map(a=>a.finished));});
    const geometry=()=>home.evaluate(node=>['.mast','.titlebar','.scene','.tsugi-hub-dock','.vault'].map(sel=>{const target=node.querySelector(sel);if(!target)return null;const r=target.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}));
    const initial=await geometry();
    assert.equal(await overlay.evaluate(node=>getComputedStyle(node).pointerEvents),'none');
    assert.equal(await home.locator('.tsugi-home-grid-lines,.tsugi-home-pointer-grid').count(),0,'no visible or hidden grid layer');
    const move=async (x,y)=>{
      await page.mouse.move(x,y);
      await page.waitForFunction(({x,y})=>{const node=document.querySelector('.tsugi-home-pointer-glow'),r=node.getBoundingClientRect();return Number(getComputedStyle(node).opacity)>.95&&Math.abs(x-r.left-r.width/2)<.5&&Math.abs(y-r.top-r.height/2)<.5;},{x,y});
      const p=await cell.evaluate(node=>{const r=node.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height};});
      assert.equal(p.w,44);assert.equal(p.h,44);
      return p;
    };
    // Blank lower artwork: the glow tracks the real mouse with no grid.
    const first=await move(460,1050);
    const previous=await cell.evaluate(node=>getComputedStyle(node).transform);
    await page.waitForTimeout(100);assert.equal(await cell.evaluate(node=>getComputedStyle(node).transform),previous,'idle pointer does not animate the glow');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-glow-left-2560.png')});
    const second=await move(1775,1040);assert.ok(Math.abs(second.x-first.x)>1000);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-glow-right-2560.png')});
    await move(2558,1100);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'edge glow cannot expand the page');
    assert.deepEqual(await geometry(),initial,'no hero, dock, title or Vault geometry changes');
    assert.ok(await dock.getByRole('button',{name:'Music',exact:true}).evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'glow never intercepts hub clicks');
    await home.getByRole('button',{name:'App settings',exact:true}).click();
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.tsugi-home-pointer-glow')).opacity)===0);
    const frozen=await cell.evaluate(node=>getComputedStyle(node).transform);await page.waitForTimeout(100);assert.equal(await cell.evaluate(node=>getComputedStyle(node).transform),frozen,'animation stops while dialog is open');
    await page.getByRole('dialog',{name:'App settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
    await move(700,1070);
    await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    await page.emulateMedia({forcedColors:'none'});await page.setViewportSize({width:390,height:900});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    await page.setViewportSize({width:2048,height:1124});await page.waitForFunction(()=>matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (min-width: 781px)').matches);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await move(450,900);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-glow-2048.png')});
    await dock.getByRole('button',{name:'Music',exact:true}).click();await page.locator('[data-page="music"]').waitFor();assert.equal(await page.locator('[data-ui="home-pointer-glow"]').count(),0,'glow is not installed elsewhere');
    assert.deepEqual(errors,[]);
    console.log('PASS: Home glow tracks pointer exactly; no grid lines, idle animation, geometry shift or hit interception; hides in dialogs/reduced-motion/compact and unmounts on navigation.');
  }finally{await page.close();}
}
