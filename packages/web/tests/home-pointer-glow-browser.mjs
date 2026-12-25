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
    await page.addInitScript(()=>{
      window.homeWebglAttempts=0;window.homeDropletAnimations=[];window.homeWakeAnimations=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(...args){
        const result=animate.apply(this,args);
        if(this.classList.contains('tsugi-home-pointer-droplet'))window.homeDropletAnimations.push(result);
        if(this.classList.contains('tsugi-home-pointer-wake'))window.homeWakeAnimations.push(result);
        return result;
      };
      const original=HTMLCanvasElement.prototype.getContext;
      HTMLCanvasElement.prototype.getContext=function(type,...args){
        if(type==='webgl'||type==='webgl2'||type==='experimental-webgl')window.homeWebglAttempts++;
        return original.call(this,type,...args);
      };
    });
    await page.goto(origin);
    const home=page.locator('[data-page="desktop-landing"]');
    const overlay=home.locator('[data-ui="home-pointer-glow"]');
    const cell=overlay;
    const dock=home.getByRole('navigation',{name:'Media sections'});
    await overlay.waitFor();await page.locator('#splash').waitFor({state:'detached'});await page.evaluate(()=>document.fonts.ready);
    await home.evaluate(async node=>{const animations=node.getAnimations({subtree:true}).filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime));await Promise.allSettled(animations.map(a=>a.finished));});
    const geometry=()=>home.evaluate(node=>['.mast','.titlebar','.scene','.tsugi-hub-dock','.vault'].map(sel=>{const target=node.querySelector(sel);if(!target)return null;const r=target.getBoundingClientRect();return [r.x,r.y,r.width,r.height];}));
    const initial=await geometry();
    const kai=await page.locator('html').getAttribute('data-edition')==='kai';
    const droplet=overlay.locator('.tsugi-home-pointer-droplet');
    const wakes=home.locator('.tsugi-home-pointer-wake');
    assert.equal(await home.getAttribute('data-desk-wallpaper'),'ocean');
    assert.match(await home.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),/home-ocean\.jpg/);
    assert.equal(await home.locator('[data-ui="home-ether-wallpaper"]').count(),0);
    if(kai){
      assert.equal(await overlay.getAttribute('data-pointer-shape'),'droplet');
      assert.equal(await droplet.count(),1);assert.equal(await wakes.count(),2);
      assert.ok(await wakes.evaluateAll(nodes=>nodes.every(node=>{const s=getComputedStyle(node);return s.pointerEvents==='none'&&s.filter==='none'&&s.backdropFilter==='none';})));
      const style=await droplet.evaluate(node=>{const c=getComputedStyle(node);return {radius:c.borderRadius,filter:c.backdropFilter,duration:c.transitionDuration,shadow:c.boxShadow};});
      assert.match(style.radius,/%/);assert.equal(style.filter,'none');assert.equal(style.duration,'0s');
    }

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
    if(kai){await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-home-pointer-droplet,.tsugi-home-pointer-wake')].every(node=>node.getAnimations().length===0));await page.evaluate(()=>{window.homeDropletAnimations=[];window.homeWakeAnimations=[];});}
    const second=await move(1775,1040);assert.ok(Math.abs(second.x-first.x)>1000);
    if(kai){
      // Control the timeline of the actual animation produced by the real
      // mouse input to inspect its stretch and recoil despite software GPU
      // screenshots potentially missing a short compositor frame.
      const sampled=await droplet.evaluate(async shape=>{
        const animation=window.homeDropletAnimations.at(-1),wake=window.homeWakeAnimations.at(-1);
        if(!animation||!wake)return null;
        animation.pause();wake.pause();await Promise.all([animation.ready,wake.ready]);
        const duration=animation.effect.getTiming().duration;
        const scaleAt=time=>{animation.currentTime=time;const m=new DOMMatrixReadOnly(getComputedStyle(shape).transform);return [Math.hypot(m.a,m.b),Math.hypot(m.c,m.d)];};
        const start=scaleAt(0),recoil=scaleAt(duration*.64),peak=scaleAt(duration*.24);
        const wakeDuration=wake.effect.getTiming().duration;
        wake.currentTime=40;const wakeOpacity=Number(getComputedStyle(wake.effect.target).opacity);
        wake.currentTime=wakeDuration;const endOpacity=Number(getComputedStyle(wake.effect.target).opacity);
        wake.currentTime=40;
        return {duration,start,peak,recoil,wakeDuration,wakeOpacity,endOpacity};
      });
      assert.ok(sampled&&sampled.duration===280&&sampled.peak[0]>1.1&&sampled.peak[1]<.9&&sampled.recoil[0]<.99&&sampled.wakeDuration===200&&sampled.wakeOpacity>.15&&sampled.endOpacity===0,JSON.stringify(sampled));
      console.log('Kai actual spring at sampled animation times',sampled);
      if(screenshotDir){
        await page.screenshot({path:join(screenshotDir,'home-droplet-spring-2560.png')});
        await page.screenshot({path:join(screenshotDir,'home-droplet-spring-detail-2560.png'),clip:{x:1650,y:980,width:200,height:120}});
      }
      await droplet.evaluate(()=>{window.homeDropletAnimations.at(-1).play();window.homeWakeAnimations.at(-1).play();});
      await page.waitForFunction(()=>{
        const el=document.querySelector('.tsugi-home-pointer-droplet'),m=new DOMMatrixReadOnly(getComputedStyle(el).transform);
        return Math.abs(Math.hypot(m.a,m.b)-1)<.005&&Math.abs(Math.hypot(m.c,m.d)-1)<.005&&el.getAnimations().length===0&&[...document.querySelectorAll('.tsugi-home-pointer-wake')].every(node=>node.getAnimations().length===0);
      });
      // A burst of pointer events must commit only the final position, and
      // settle completely rather than scheduling an idle simulation.
      const writes=await overlay.evaluate(async node=>{
        window.homeDropletAnimations=[];window.homeWakeAnimations=[];let count=0;const observer=new MutationObserver(records=>count+=records.length);
        observer.observe(node,{attributes:true,attributeFilter:['style']});
        const root=node.closest('[data-page="desktop-landing"]');
        for(let i=0;i<50;i++)root.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:800+i*15,clientY:1060}));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve())));
        const r=node.getBoundingClientRect();observer.disconnect();
        return {count,springs:window.homeDropletAnimations.length,wakes:window.homeWakeAnimations.length,x:r.x+r.width/2,y:r.y+r.height/2};
      });
      assert.ok(writes.count<=2&&writes.springs===1&&writes.wakes===1&&Math.abs(writes.x-1535)<.5&&Math.abs(writes.y-1060)<.5,JSON.stringify(writes));
      await page.waitForTimeout(420);
      const idle=await overlay.evaluate(async node=>{
        let writes=0;const observer=new MutationObserver(records=>writes+=records.length);
        observer.observe(node,{subtree:true,attributes:true,attributeFilter:['style']});
        const wakes=Array.from(document.querySelectorAll('.tsugi-home-pointer-wake'));
        wakes.forEach(wake=>observer.observe(wake,{attributes:true,attributeFilter:['style']}));
        await new Promise(resolve=>setTimeout(resolve,300));observer.disconnect();
        return {writes,active:node.getAnimations({subtree:true}).length+wakes.reduce((sum,wake)=>sum+wake.getAnimations().length,0),webgl:window.homeWebglAttempts};
      });
      assert.deepEqual(idle,{writes:0,active:0,webgl:0});
      console.log('Kai droplet: 50 queued pointer events ->',writes.count,'position style mutation,',writes.springs,'spring,',writes.wakes,'wake; 300ms idle ->',idle);
      const budget=await overlay.evaluate(async node=>{
        const root=node.closest('[data-page="desktop-landing"]'),trail=Array.from(root.querySelectorAll('.tsugi-home-pointer-wake'));
        window.homeWakeAnimations=[];
        const started=performance.now();let maxActive=0;
        for(let i=0;i<12;i++){
          root.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',clientX:700+i*60,clientY:1000+Math.sin(i)*16}));
          await new Promise(resolve=>setTimeout(resolve,45));
          maxActive=Math.max(maxActive,trail.reduce((sum,el)=>sum+el.getAnimations().length,0));
        }
        const elapsed=performance.now()-started;
        const emitted=window.homeWakeAnimations.length;
        await new Promise(resolve=>setTimeout(resolve,400));
        return {elapsed,emitted,maxActive,nodes:trail.length,settled:trail.every(el=>el.getAnimations().length===0&&Number(getComputedStyle(el).opacity)===0)};
      });
      assert.ok(budget.nodes===2&&budget.emitted>1&&budget.emitted<=Math.ceil(budget.elapsed/105)+1&&budget.maxActive<=2&&budget.settled,JSON.stringify(budget));
      console.log('Kai watery wake budget',budget);
    }

    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-glow-right-2560.png')});
    await move(2558,1100);assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),'edge glow cannot expand the page');
    assert.deepEqual(await geometry(),initial,'no hero, dock, title or Vault geometry changes');
    assert.ok(await dock.getByRole('button',{name:'Music',exact:true}).evaluate(node=>{const r=node.getBoundingClientRect();return node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'glow never intercepts hub clicks');
    await home.getByRole('button',{name:'App settings',exact:true}).click();
    await page.waitForFunction(()=>Number(getComputedStyle(document.querySelector('.tsugi-home-pointer-glow')).opacity)===0);
    if(kai)assert.ok(await wakes.evaluateAll(nodes=>nodes.every(node=>node.getAnimations().length===0)));
    const frozen=await cell.evaluate(node=>getComputedStyle(node).transform);await page.waitForTimeout(100);assert.equal(await cell.evaluate(node=>getComputedStyle(node).transform),frozen,'animation stops while dialog is open');
    await page.getByRole('dialog',{name:'App settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
    await move(700,1070);
    await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    if(kai)assert.ok(await wakes.evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).display==='none')));
    await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    await page.emulateMedia({forcedColors:'none'});await page.setViewportSize({width:390,height:900});assert.equal(await overlay.evaluate(node=>getComputedStyle(node).display),'none');
    await page.setViewportSize({width:2048,height:1124});await page.waitForFunction(()=>matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (min-width: 781px)').matches);await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));await move(450,900);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-glow-2048.png')});
    if(kai){
      // Capture the settled real 44px droplet at readable scale without altering
      // the application layout, as well as a full-screen proof above.
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-droplet-detail-2048.png'),clip:{x:390,y:840,width:120,height:120}});
    }

    await dock.getByRole('button',{name:'Music',exact:true}).click();await page.locator('[data-page="music"]').waitFor();assert.equal(await page.locator('[data-ui="home-pointer-glow"]').count(),0,'glow is not installed elsewhere');
    assert.deepEqual(errors,[]);
    console.log('PASS: Home glow tracks pointer exactly; no grid lines, idle animation, geometry shift or hit interception; hides in dialogs/reduced-motion/compact and unmounts on navigation.');
  }finally{await page.close();}
}
