import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyWatchBrowseHero({page,artSelector,screenshotDir,tag}){
  const toolbar=page.locator('.tsugi-discover-topbar');
  const controls=toolbar.getByRole('button');
  assert.equal(await controls.count(),2,'browse chrome retains Back and Settings');
  await assertFlatDetailBack(toolbar.getByRole('button',{name:'Back to Movies & TV',exact:true}),tag+' top-left');
  for(const [width,height] of [[2560,1440],[440,900]]){
    await page.setViewportSize({width,height});
    await page.mouse.move(0,0);
    const art=page.locator(artSelector).filter({visible:true}).first();
    await art.waitFor();
    // Route-entry scaling and the real rail-width transition can still be
    // settling when the artwork first becomes visible. Measure the final UI.
    await art.evaluate(async node=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const animations=[];for(let el=node;el;el=el.parentElement) animations.push(...el.getAnimations());
      await Promise.all(animations.filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
    });
    const geometry=await page.evaluate(selector=>{
      const area=document.querySelector('[data-page="direct-watch"]');
      area.scrollTop=0;
      const rect=element=>element.getBoundingClientRect();
      const art=rect(document.querySelector(selector));
      const rail=rect(document.querySelector('.tsugi-watch-shared-rail'));
      const header=document.querySelector('.tsugi-discover-topbar');
      const close=document.querySelector('[data-ui="window-controls"] button[data-name="close"]');
      const closeBox=rect(close);
      const measuredControls=[...header.querySelectorAll('button')].map(button=>{
        const {height,width,top,bottom}=rect(button);
        return {height,width,top,bottom,background:getComputedStyle(button).backgroundColor};
      });
      return {right:art.right,top:art.top,left:art.left,railRight:rail.right,headerBottom:rect(header).bottom,
        closeBottom:closeBox.bottom,closeRight:closeBox.right,
        closeHit:close.contains(document.elementFromPoint(closeBox.x+closeBox.width/2,closeBox.y+closeBox.height/2)),
        controls:measuredControls};
    },artSelector);
    assert.ok(Math.abs(geometry.right-width)<=1&&Math.abs(geometry.top)<=1&&Math.abs(geometry.left-geometry.railRight)<=1,JSON.stringify(geometry));
    assert.ok(geometry.closeHit&&geometry.closeRight<width,JSON.stringify(geometry));
    assert.ok(geometry.controls.every(control=>control.width>=44&&control.height>=44&&control.top>=geometry.closeBottom&&control.background==='rgba(0, 0, 0, 0)'),JSON.stringify(geometry));
    for(const button of await controls.all()){
      const before=await button.evaluate(el=>getComputedStyle(el).color);
      await button.hover();
      if(await button.getAttribute('data-ui')==='detail-back'){
        // Playwright's hover can resolve before the first painted frame of
        // the colour transition. Observe real frames until the cue appears;
        // still fail if the hover never changes the glyph or paints a box.
        const hover=await button.evaluate(async (el,original)=>{
          const deadline=performance.now()+1500;
          let flat=true;
          do {
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const css=getComputedStyle(el);
            flat&&=css.backgroundColor==='rgba(0, 0, 0, 0)'&&css.backgroundImage==='none'&&css.boxShadow==='none';
            if(el.matches(':hover')&&css.color!==original)return {flat,changed:true,color:css.color};
          } while(performance.now()<deadline);
          return {flat,changed:false,color:getComputedStyle(el).color};
        },before);
        assert.ok(hover.flat,'the back chevron remains flat on hover');
        assert.ok(hover.changed,'hover gives a visible colour cue: '+JSON.stringify({before,...hover}));
      }else{
        assert.notEqual(await button.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)','settings hover restores a visible affordance');
      }
    }
    await page.mouse.move(0,0);
    await controls.first().focus();
    await page.keyboard.press('Tab');
    const hasFocusCue=button=>button.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineWidth==='2px');
    assert.ok(await hasFocusCue(controls.last()),'Tab exposes the focus cue on Settings');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await hasFocusCue(controls.first()),'Shift+Tab exposes the focus cue on Back');
    await controls.first().blur();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${tag}-edge-${width}.png`),animations:'disabled'});
    console.log(`PASS: ${tag} ${width}×${height}, art ends at ${geometry.right}, starts at ${geometry.top}, clear Close and 44px transparent Back/Settings.`);
  }
}
