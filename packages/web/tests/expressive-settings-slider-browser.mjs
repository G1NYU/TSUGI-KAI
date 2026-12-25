import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import {join} from 'node:path';
import {installStremioFixture} from './stremio-addons-browser.mjs';

async function expectLogo(logo){
  await logo.waitFor();
  await logo.evaluate(img=>img.decode());
  assert.doesNotMatch(await logo.getAttribute('src'),/\/logo\.png$/);
  const witness=await logo.evaluate(async img=>({src:img.getAttribute('src'),body:await fetch(img.src).then(r=>r.text()),width:img.naturalWidth,height:img.naturalHeight}));
  assert.match(witness.body,/Tsugi pictorial mark|#FF6B5E/i);
  assert.equal(witness.width,witness.height);
}
export async function verifyExpressiveSettingsSlidersBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
  const baseline=process.env.TSUGI_SLIDER_SPACING_BASELINE==='1';
  const art=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  for(const [width,height] of (baseline?[[2048,1124],[440,850]]:[[2048,1124],[440,850],[390,840]])){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB'});
    page.setDefaultTimeout(60000);
    let populated=false;
    const photo=async name=>screenshotDir&&page.screenshot({path:join(screenshotDir,`expressive-${name}-${width}.png`),animations:'disabled'});
    const measure=async control=>{
      await control.scrollIntoViewIfNeeded();
      const p=await control.evaluate(el=>{
        const w=el.closest('[data-ui="settings-slider"]'),m=w.querySelector('.tsugi-slider-material'),h=m.querySelector('.tsugi-slider-handle'),a=m.querySelector('.tsugi-slider-segment-active'),i=m.querySelector('.tsugi-slider-segment-inactive');
        const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right};};
        const style=getComputedStyle(a);
        const value=Number(el.value??el.getAttribute('aria-valuenow'));
        const min=Number(el.min??el.getAttribute('aria-valuemin'));
        const max=Number(el.max??el.getAttribute('aria-valuemax'));
        return {value,min,max,dir:getComputedStyle(m).direction,root:rect(w),material:rect(m),handle:rect(h),active:rect(a),inactive:rect(i),radius:[style.borderStartStartRadius,style.borderStartEndRadius],ticks:m.querySelectorAll('.tsugi-slider-ticks i').length,tickSize:m.querySelector('.tsugi-slider-ticks i')?rect(m.querySelector('.tsugi-slider-ticks i')).w:null,dotSize:rect(m.querySelector('.tsugi-slider-limit')).w,tooltipHeight:m.querySelector('.tsugi-slider-tooltip')?rect(m.querySelector('.tsugi-slider-tooltip')).h:null,tooltip: m.querySelector('.tsugi-slider-tooltip')?getComputedStyle(m.querySelector('.tsugi-slider-tooltip')).opacity:null,spectrum:getComputedStyle(a).backgroundImage,visibility:m.getAttribute('aria-hidden'),outline:getComputedStyle(w).outlineWidth,outlineStyle:getComputedStyle(w).outlineStyle,transition:getComputedStyle(h).transitionDuration};
      });
      assert.ok(p.root.h>=44&&p.material.w>=120&&Math.abs(p.material.h-8)<1,JSON.stringify(p));
      assert.ok(p.root.x>=-1&&p.root.right<=width+1,JSON.stringify(p));
      assert.ok(Math.abs(p.material.x-p.root.x-22)<1&&Math.abs(p.material.w-p.root.w+44)<1,JSON.stringify(p));
      const ratio=(p.value-p.min)/(p.max-p.min), center=p.dir==='rtl'?p.material.right-ratio*p.material.w:p.material.x+ratio*p.material.w;
      assert.ok(Math.abs(p.handle.x+p.handle.w/2-center)<=1,JSON.stringify(p));
      assert.deepEqual(p.radius,['4px','1.5px']);assert.equal(p.visibility,'true');
      if(p.value===p.min)assert.equal(p.active.w,0);
      if(p.value===p.max)assert.equal(p.inactive.w,0);
      return p;
    };
    try{
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
        const base=location.origin+'/fixture-api';
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('aiostreams-web-servers',JSON.stringify([{base,name:'Fixture AIO',logo:null,lastUsed:Date.now()}]));
        localStorage.setItem('aiostreams-web-server',JSON.stringify(base));
        localStorage.setItem('jellyfin_credentials',JSON.stringify({Servers:[{Id:'fixture',ManualAddress:base,AccessToken:'fixture-token',UserId:'fixture-user',DateLastAccessed:Date.now(),LastConnectionMode:2}]}));
        localStorage.setItem('aiostreams-web-picked-user:'+base,JSON.stringify('fixture-user'));
      }.toString()+')();'});
      await page.route('**/*',r=>{
        const u=new URL(r.request().url()),p=u.pathname;
        if(u.origin!==origin)return r.abort();
        if(!p.startsWith('/fixture-api'))return r.continue();
        const json=data=>r.fulfill({json:data});
        if(p.endsWith('/Users/Me'))return json({Id:'fixture-user',Name:'Fixture',Policy:{IsAdministrator:true},Configuration:{}});
        if(p.endsWith('/System/Info/Public'))return json({Id:'fixture',ServerName:'Fixture AIO',aiostreams:{features:{}}});
        if(p.endsWith('/UserViews'))return json({Items:populated?[{Id:'movie-catalog',Name:'Fixture movies',Type:'CollectionFolder',CollectionType:'movies'}]:[],TotalRecordCount:populated?1:0});
        if(p.includes('/DisplayPreferences/'))return json({CustomPrefs:{saved:'1'}});
        if(p.includes('/Images/'))return r.fulfill({contentType:'image/webp',body:art});
        if(populated&&p.endsWith('/Items')&&u.searchParams.get('ParentId')==='movie-catalog')return json({Items:[{Id:'movie-home-wash',Name:'Fixture catalogue film',Type:'Movie',ImageTags:{Primary:'home-poster'},BackdropImageTags:['home-neon']}],TotalRecordCount:1});
        if(p.includes('/Items'))return json({Items:[],TotalRecordCount:0});
        return json({});
      });
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const missing=page.locator('[data-luffy-error]').filter({has:page.getByRole('heading',{name:'No catalogs yet',exact:true})});
      await missing.waitFor();
      const logo=missing.locator('[data-luffy-error-image]');
      if(!baseline)await expectLogo(logo);
      await photo('empty-catalogue');
      await page.locator('[data-ui="kai-home-appearance-trigger"]').click();
      const panel=page.locator('dialog.watch-panel[open]');
      const rows=await panel.locator('.watch-settings-group').first().evaluate(group=>{
        const boxes=[...group.querySelectorAll(':scope > .setting[data-watch-choice],:scope > .range')].map(row=>{
          const rect=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,b:r.bottom,right:r.right};};
          return {row:rect(row),label:rect(row.firstElementChild),ctrl:rect(row.lastElementChild),kind:row.classList.contains('range')?'slider':'segments',rail:row.querySelector('.tsugi-slider-material')?rect(row.querySelector('.tsugi-slider-material')):null,value:row.querySelector('output')?rect(row.querySelector('output')):null};
        });return boxes;
      });
      console.log('Appearance geometry',width,JSON.stringify(rows));
      if(baseline){await photo('watch-baseline');continue;}
      const base=rows[0],rails=rows.filter(row=>row.kind==='slider');
      for(const row of rows){
        assert.ok(Math.abs(row.label.x-base.label.x)<1,'shared label column '+JSON.stringify(rows));
        if(width>390){
          assert.ok(Math.abs(row.ctrl.x-base.ctrl.x)<1,'shared control column '+JSON.stringify(rows));
          assert.ok(Math.abs(row.label.y+row.label.h/2-row.row.y-row.row.h/2)<1,'row centers '+JSON.stringify(row));
        }
        if(row.kind==='slider'){
          assert.ok(row.value.right<=row.row.right+.5&&row.rail.x>=row.row.x&&row.rail.right<=row.row.right,'value and rail fit '+JSON.stringify(row));
          if(width>390){assert.equal(row.row.h,44);assert.equal(row.value.w,60);}
          else assert.ok(row.rail.y>row.label.b&&Math.abs(row.value.y+row.value.h/2-row.label.y-row.label.h/2)<1,'stacked label and value align '+JSON.stringify(row));
        }
      }
      assert.ok(rails.every(row=>Math.abs(row.rail.x-rails[0].rail.x)<1&&Math.abs(row.rail.right-rails[0].rail.right)<1),'equal rail endpoints across both settings '+JSON.stringify(rails));
      for(let i=2;i<rows.length;i++)assert.ok(rows[i].row.y-rows[i-1].row.b>=7&&rows[i].row.y-rows[i-1].row.b<=12,JSON.stringify(rows));
      const poster=panel.getByRole('slider',{name:'Poster size',exact:true});
      const corner=panel.getByRole('slider',{name:'Corner radius',exact:true});
      await poster.press('Home');let geometry=await measure(poster);assert.equal(geometry.value,geometry.min);assert.equal(geometry.ticks,5);assert.equal(geometry.tickSize,geometry.root.w>180?4:0);assert.equal(geometry.handle.h,geometry.root.w>180?24:20);
      await poster.press('End');geometry=await measure(poster);assert.equal(geometry.value,geometry.max);
      await poster.press('ArrowLeft');geometry=await measure(poster);assert.equal(geometry.value,geometry.max-1);
      const c=await measure(corner);assert.equal(c.ticks,0);assert.equal(c.dotSize,4);
      await page.mouse.move(geometry.material.x+geometry.material.w/2,geometry.material.y+4);await page.mouse.down();await page.waitForTimeout(380);
      geometry=await measure(poster);assert.equal(geometry.value,2);assert.ok(Math.abs(geometry.handle.w-2)<.3,JSON.stringify(geometry));if(geometry.root.w>180){assert.equal(geometry.tooltip,'1');assert.equal(geometry.tooltipHeight,24);}assert.equal(geometry.outlineStyle,'none');await photo('poster-drag');
      await page.mouse.up();await page.waitForTimeout(300);geometry=await measure(poster);assert.equal(geometry.handle.w,3);assert.equal(geometry.handle.h,geometry.root.w>180?24:20);
      // Measure every frame during the direction flip, not just the settled
      // endpoint: logical margin transitions used to drift from the anchor.
      await poster.press('Home');
      const flipSamples=await poster.evaluate(async el=>{
        const w=el.closest('[data-ui=settings-slider]'),m=w.querySelector('.tsugi-slider-material'),h=m.querySelector('.tsugi-slider-handle');
        const offsets=[];
        const sample=()=>{
          const material=m.getBoundingClientRect(),handle=h.getBoundingClientRect();
          const fraction=(Number(el.value)-Number(el.min))/(Number(el.max)-Number(el.min));
          const center=getComputedStyle(m).direction==='rtl'?material.right-fraction*material.width:material.left+fraction*material.width;
          offsets.push(Math.abs(handle.left+handle.width/2-center));
        };
        w.dir='rtl';sample();
        const started=performance.now();
        do {await new Promise(resolve=>requestAnimationFrame(resolve));sample();} while(performance.now()-started<280);
        return offsets;
      });
      assert.ok(flipSamples.every(offset=>offset<=1),'thumb remains anchored across RTL transition: '+JSON.stringify(flipSamples));
      await poster.press('Home');geometry=await measure(poster);assert.equal(geometry.dir,'rtl');assert.equal(geometry.value,0);
      await poster.press('End');geometry=await measure(poster);assert.equal(geometry.value,4);
      await poster.evaluate(el=>el.closest('[data-ui=settings-slider]').removeAttribute('dir'));
      await page.emulateMedia({reducedMotion:'reduce'});geometry=await measure(poster);assert.equal(geometry.transition,'0s');
      await page.emulateMedia({forcedColors:'active'});await poster.press('ArrowLeft');geometry=await measure(poster);assert.equal(geometry.outline,'2px');await page.emulateMedia({forcedColors:'none',reducedMotion:'no-preference'});
      await photo('watch');
      await panel.getByRole('button',{name:'Close settings'}).click();
      populated=true;await missing.getByRole('button',{name:'Refresh',exact:true}).click();
      await missing.waitFor({state:'hidden'});
      await page.locator('[data-page=home] [data-row="view:movie-catalog"] [data-ui=poster-card]').first().waitFor();
      assert.equal(await page.locator('[data-luffy-error-image]').count(),0);
      await page.waitForFunction(()=>{const card=document.querySelector('[data-page=home] [data-row="view:movie-catalog"] [data-ui=poster-card]');return card&&[...card.querySelectorAll('img,canvas')].some(art=>art instanceof HTMLImageElement?art.complete&&art.naturalWidth>0:art.width>0&&art.height>0);},{},{timeout:20000});
      await photo('populated-catalogue');
      if(width===390){console.log('PASS expressive appearance narrow 390');continue;}
      await page.goto(origin+'/#/settings?tab=audio');
      const delay=page.getByRole('slider',{name:/Delay:/});
      await delay.press('Home');geometry=await measure(delay);assert.equal(geometry.value,geometry.min);
      await delay.press('End');geometry=await measure(delay);assert.equal(geometry.value,geometry.max);await delay.press('ArrowLeft');assert.equal((await measure(delay)).value,geometry.max-50);
      await photo('audio');
      await page.goto(origin+'/#/settings?tab=subtitles');
      const size=page.getByRole('slider',{name:/Size:/});
      await size.press('Home');geometry=await measure(size);assert.equal(geometry.value,geometry.min);
      await size.press('End');geometry=await measure(size);assert.equal(geometry.value,geometry.max);await photo('subtitle');
      await page.goto(origin+'/#/settings?tab=theme');
      const studio=page.locator('.tsugi-accent-studio');
      await studio.getByRole('button',{name:'Custom color',exact:true}).click();
      const hue=studio.getByRole('slider',{name:'Hue',exact:true});
      const hex=studio.getByRole('textbox',{name:'Color hex code'});
      await hue.press('Home');let hueGeometry=await measure(hue);
      assert.match(hueGeometry.spectrum,/linear-gradient/);
      const oldHex=await hex.inputValue();
      await hue.press('ArrowRight');assert.notEqual(await hex.inputValue(),oldHex);
      await measure(hue);await hue.evaluate(el=>el.scrollIntoView({block:'center',behavior:'instant'}));await photo('hue');
      console.log('PASS expressive native/Radix settings sliders',width,JSON.stringify({poster:4,track:8,hit:44,delayStep:50,subtitle:geometry}));
    }finally{await page.close();}
  }
}
