import assert from 'node:assert/strict';
import { join } from 'node:path';

// Real primary card, with its own artwork and existing focus ring. No detached
// demo component. Use the same fixtures as Kai route/hero verification.
export async function assertKaiCardMotion(page, target, label, screenshotDir) {
  await target.waitFor({timeout:20000});
  const initialScroll=await page.evaluate(()=>window.scrollY);
  // An intersecting card may still sit under Kai's floating compact dock.
  // Center the real card in its scroll port rather than accepting intersection.
  await page.emulateMedia({reducedMotion:'no-preference'});
  await page.waitForTimeout(350);
  await target.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
  await page.waitForTimeout(100);
  const measure=()=>target.evaluate(el=>{
    const lift=el.closest('[data-ui="media-row-item"],.tsugi-discover-feature,.tsugi-discover-tile')??el;
    const press=el.closest('.tsugi-discover-feature,.tsugi-discover-tile')??el;
    const c=getComputedStyle(lift),pc=getComputedStyle(press);
    const art=lift.querySelector('[data-ui="artwork"]:not(.tsugi-anime-air-strip *),.tsugi-drama-spotlight-image');
    const matrix=art?getComputedStyle(art).transform:'none';
    return {translate:c.translate,scale:pc.scale,artPresent:!!art,artScale:matrix==='none'?1:new DOMMatrixReadOnly(matrix).a,
      width:el.offsetWidth,height:el.offsetHeight,top:lift.offsetTop,left:lift.offsetLeft,
      duration:c.transitionDuration,focus:el.matches(':focus-visible'),outline:getComputedStyle(el.querySelector('[data-focus-frame]')??el).outlineStyle};
  });
  // Park the pointer outside the card before sampling. Move back to a real
  // hit point, not the book-mark overlay or the card's decorative margins.
  const viewport=page.viewportSize();
  // Delayed home data can insert the hero after the first scroll. Find a
  // genuine unoccluded hit point, and retry the scroll after that layout.
  let box,point;
  for(let attempt=0;attempt<5;attempt++){
    box=await target.boundingBox();
    point=await target.evaluate(el=>{
      const r=el.getBoundingClientRect();
      for(const fy of [.4,.25,.6,.15,.75])for(const fx of [.5,.3,.7]){
        const x=r.x+r.width*fx,y=r.y+r.height*fy;
        if(x>8&&x<innerWidth-8&&y>40&&y<innerHeight-8&&el.contains(document.elementFromPoint(x,y)))return {x,y};
      }
      return null;
    });
    if(point)break;
    await target.evaluate(el=>el.scrollIntoView({block:'center',inline:'nearest',behavior:'instant'}));
    await page.waitForTimeout(120);
  }
  assert.ok(point,`${label} must expose an actual pointer target above fixed navigation`);
  // Native title chrome is outside the scrollable shelves at every width.
  // A point derived from the old card rectangle can land on the newly
  // positioned card after late Home artwork loads or the compact dock moves.
  const away={x:2,y:2};
  const outside=()=>target.evaluate((el,p)=>!el.contains(document.elementFromPoint(p.x,p.y))&&!el.matches(':hover'),away);
  await page.mouse.move(away.x,away.y);
  await target.evaluate(el=>el.blur());
  await page.waitForTimeout(300);
  assert.ok(await outside(),`${label} pointer must leave the card before sampling rest`);
  const base=await measure();
  assert.equal(base.translate,'none',`${label} starts without lift`);
  const geometry=({width,height,top,left})=>({width,height,top,left});
  const capture=async state=>{
    if(!screenshotDir||viewport.width===1440)return; // full-width hero evidence already captured by route verifier
    const x=Math.max(0,Math.floor(box.x-10)),y=Math.max(0,Math.floor(box.y-10));
    const width=Math.min(viewport.width-x,Math.ceil(box.width+20)),height=Math.min(viewport.height-y,Math.ceil(box.height+20));
    await page.screenshot({path:join(screenshotDir,`kai-card-motion-${label}-${state}-${viewport.width}.png`),clip:{x,y,width,height}});
  };
  try {
    await page.mouse.move(point.x,point.y);
    await page.waitForTimeout(290);
    const hoverDeadline=Date.now()+700;
    let hover=await measure();
    while(hover.translate!=='0px -4px'&&Date.now()<hoverDeadline){await page.waitForTimeout(35);hover=await measure();}
    assert.equal(hover.translate,'0px -4px',`${label} matches 4px TSUGI Home lift`);
    assert.deepEqual(geometry(hover),geometry(base),`${label} lift must not change layout`);
    if(label!=='home-resume')assert.ok(hover.artPresent&&hover.artScale>=1.029&&hover.artScale<=1.041,`${label} clipped artwork zoom is 3–4%`);
    await capture('hover');
    await page.mouse.down();
    await page.waitForTimeout(120);
    const pressDeadline=Date.now()+700;
    let press=await measure();
    while((press.scale==='none'||Math.abs(Number(press.scale)-.96)>=.002)&&Date.now()<pressDeadline){await page.waitForTimeout(35);press=await measure();}
    assert.ok(press.scale!=='none'&&Math.abs(Number(press.scale)-.96)<.002,`${label} tangible 96% press (actual ${press.scale})`);
    assert.deepEqual(geometry(press),geometry(base),`${label} press must not change layout`);
    await capture('press');
    await page.mouse.move(away.x,away.y);
    await page.mouse.up();
    await target.evaluate(el=>el.blur());
    // Mouseup can end implicit pointer capture. Move again after release
    // and prove the pointer is outside the real target before checking CSS.
    await page.mouse.move(away.x+1,away.y+1);
    await page.mouse.move(away.x,away.y);
    assert.ok(await outside(),`${label} released pointer must be outside card`);
    // Slow CI frames may delay the first paint of the exit transition. Poll
    // for the committed rest value, with a bounded 1s timeout.
    const deadline=Date.now()+1000;
    let rest=await measure();
    while((rest.translate!=='none'||rest.scale!=='none')&&Date.now()<deadline){await page.waitForTimeout(40);rest=await measure();}
    assert.equal(rest.translate,'none',`${label} no persistent lift`);
    assert.equal(rest.scale,'none',`${label} press resets`);
    await page.keyboard.press('Tab');
    await target.focus();
    await page.waitForTimeout(290);
    const focusDeadline=Date.now()+700;
    let focus=await measure();
    while(focus.translate!=='0px -4px'&&Date.now()<focusDeadline){await page.waitForTimeout(35);focus=await measure();}
    assert.equal(focus.focus,true,`${label} visible keyboard focus`);
    assert.equal(focus.translate,'0px -4px',`${label} keyboard lift`);
    assert.notEqual(focus.outline,'none',`${label} keyboard focus ring retained`);
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.mouse.move(point.x,point.y);
    await page.waitForTimeout(50);
    await page.mouse.down();
    const reduced=await measure();
    assert.equal(reduced.translate,'none',`${label} reduced motion: no lift`);
    assert.equal(reduced.scale,'none',`${label} reduced motion: no press scaling`);
    assert.equal(reduced.artScale,1,`${label} reduced motion: no artwork zoom`);
    console.log('PASS Kai card motion',label,viewport.width,JSON.stringify({base,hover,press,rest,focus,reduced}));
  } finally {
    await page.mouse.move(away.x,away.y);
    await page.mouse.up();
    await target.evaluate(el=>el.blur()).catch(()=>{});
    await page.emulateMedia({reducedMotion:'reduce'});
    // Leave the caller's route position and the auto-hiding compact dock
    // unchanged after this self-contained interaction witness.
    await page.evaluate(top=>window.scrollTo({top,behavior:'instant'}),initialScroll);
    await page.waitForTimeout(100);
  }
}
