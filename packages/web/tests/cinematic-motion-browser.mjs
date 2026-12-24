import assert from 'node:assert/strict';
import { join } from 'node:path';

const nextFrame = page => page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve))));
/** Sample the actual shared moving plate with a paused document clock, then
 * reverse direction and verify the reduced-motion keyboard path. */
export async function verifyCinematicPillMotion(page, pill, toRight, toLeft, selected, shot) {
  const marker=pill.locator('.tsugi-selection-glide');
  await marker.waitFor();
  await page.emulateMedia({reducedMotion:'no-preference'});
  await marker.evaluate(node=>Promise.allSettled(node.getAnimations().map(anim=>anim.finished)));
  const target=button=>button.evaluate(node=>node.offsetLeft+1);
  const x=()=>marker.evaluate(node=>new DOMMatrixReadOnly(getComputedStyle(node).transform).m41);
  const left=await target(toLeft),right=await target(toRight);
  assert.ok(Math.abs((await x())-left)<=1,'initial marker is aligned without an entrance glide');
  const cdp=await page.context().newCDPSession(page);
  await cdp.send('Animation.enable');
  await cdp.send('Animation.setPlaybackRate',{playbackRate:0});
  try {
    await toRight.click();
    assert.equal(await toRight.getAttribute(selected),selected==='aria-current'?'page':'true');
    const sample=await marker.evaluate(node=>{
      const anim=node.getAnimations().find(effect=>effect.transitionProperty==='transform');
      if(!anim)return null;
      const duration=anim.effect.getComputedTiming().activeDuration;
      anim.currentTime=duration*.35;
      return new DOMMatrixReadOnly(getComputedStyle(node).transform).m41;
    });
    assert.ok(sample!==null&&sample>left+3&&sample<right-3,'selection travels through intermediate pixels');
    if(shot)await page.screenshot({path:shot});
    await toRight.press('ArrowLeft');
    assert.equal(await toLeft.getAttribute(selected),selected==='aria-current'?'page':'true');
    const reverse=await marker.evaluate(node=>{
      const anim=node.getAnimations().find(effect=>effect.transitionProperty==='transform');
      if(!anim)return null;
      anim.currentTime=0;
      const before=new DOMMatrixReadOnly(getComputedStyle(node).transform).m41;
      anim.currentTime=anim.effect.getComputedTiming().activeDuration*.35;
      const after=new DOMMatrixReadOnly(getComputedStyle(node).transform).m41;
      anim.finish();
      return {before,after};
    });
    assert.ok(reverse&&Math.abs(reverse.before-sample)<=2&&reverse.after<reverse.before&&reverse.after>left,'rapid reversal starts at the painted position and follows the latest selection');
    assert.ok(await toLeft.evaluate(el=>document.activeElement===el),'keyboard focus follows the left tab');
  } finally {
    await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
    await cdp.send('Animation.disable');
    await page.emulateMedia({reducedMotion:'reduce'});
  }
  await nextFrame(page);
  assert.equal(await marker.evaluate(node=>getComputedStyle(node).transitionDuration),'0s');
  await toRight.click();
  assert.ok(Math.abs((await x())-right)<=1,'reduced-motion selection snaps to the destination');
  await toRight.press('ArrowLeft');
  assert.equal(await toLeft.getAttribute(selected),selected==='aria-current'?'page':'true');
  assert.ok(Math.abs((await x())-left)<=1,'keyboard return snaps without interpolating');
}

export async function verifyCinematicTileAndMenuMotion(page,{tile,more,menu,screenshotDir,tag}){
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.mouse.move(0,0);
  await tile.scrollIntoViewIfNeeded();
  await tile.hover();
  await tile.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
  assert.equal(await tile.evaluate(el=>getComputedStyle(el).translate),'0px -2px');
  await page.mouse.down();
  await tile.evaluate(el=>new Promise(resolve=>requestAnimationFrame(resolve)));
  await tile.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
  assert.equal(await tile.evaluate(el=>getComputedStyle(el).scale),'0.96');
  await page.mouse.move(0,0);
  await page.mouse.up();
  await page.emulateMedia({reducedMotion:'reduce'});
  await tile.hover();
  assert.equal(await tile.evaluate(el=>getComputedStyle(el).translate),'none','Reduced Motion removes the lift, not the visual state');
  assert.match(await tile.evaluate(el=>getComputedStyle(el).transitionDuration),/^(0s)(, 0s)*$/);
  await page.emulateMedia({reducedMotion:'no-preference'});
  await more.scrollIntoViewIfNeeded();
  await more.focus();
  const focus=await more.evaluate(el=>{const style=getComputedStyle(el);return [el.matches(':focus-visible'),style.outlineStyle,style.outlineWidth]});
  // Switch into keyboard modality before checking the ring.
  await more.press('Tab');
  await more.focus();
  assert.ok(await more.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineStyle!=='none'),JSON.stringify(focus));
  await more.press('Enter');
  await menu.waitFor();
  assert.match(await menu.evaluate(el=>getComputedStyle(el).animationName),/^(tsugi-action-menu-in|tsugi-picker-open)$/,'the menu retains its origin-aware entrance');
  if(screenshotDir)await page.screenshot({path:join(screenshotDir,tag+'-menu.png'),animations:'disabled'});
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await page.waitForFunction(id=>document.activeElement?.id===id,await more.getAttribute('id'));
  await page.emulateMedia({reducedMotion:'reduce'});
  await more.press('Enter');
  await menu.waitFor();
  assert.equal(await menu.evaluate(el=>getComputedStyle(el).animationName),'none');
  await page.keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
}
