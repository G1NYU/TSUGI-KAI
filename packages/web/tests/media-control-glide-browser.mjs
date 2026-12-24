import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** Match the active switcher/footer across unrelated workspace rails, and
 * observe the actual selection marker while it moves and comes to rest. */
export async function verifyMediaControlGlideBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const pages=[];
  async function open(area, reducedMotion='no-preference') {
    const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion});
    pages.push(page);
    page.setDefaultTimeout(14_000);
    await page.addInitScript({content:
      '('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+(function(destination){
        if(top!==window)return;
        localStorage.setItem('tsugi-startup-area-v1',JSON.stringify(destination));
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi.vault.intro','seen');
        window.__readerFixture.installed=true;
        const sourceId='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
        localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
        localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:sourceId,kind:'youtube-music',url:'https://music.youtube.com/'}]));
        localStorage.setItem('tsugi-recent-music-v1',JSON.stringify([{sourceId,playedAt:Date.now(),track:{id:'abcdefghijk',title:'Glide fixture song',artist:'Fixture'}}]));
        localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        const fixture=window.__stremioFixture;
        fixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        fixture.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture stream',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
        fixture.profiles[0].history=[{updatedAt:Date.now()-1,progress:{mediaType:'series',itemId:'tt10001',videoId:'tt10001:2:7',title:'Glide fixture series',episodeTitle:'Seventh episode',positionMs:2340000,durationMs:6720000,completed:false}}];
      }).toString()+')('+JSON.stringify(area)+');'});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    return page;
  }
  async function checkGroup(label,group) {
    const page=group.page();
    const beui=group.locator('[data-ui="beui-navigation"]');
    if(await beui.count()){
      const marker=beui.locator('[data-tabs-indicator]'),choices=beui.locator('[data-tabs-value]');
      await marker.waitFor();
      const active=()=>beui.locator('[data-tabs-active=true]');
      const check=async()=>{
        const box=await beui.evaluate(row=>{const m=row.querySelector('[data-tabs-indicator]'),a=row.querySelector('[data-tabs-active=true]');const r=m.getBoundingClientRect(),b=a.getBoundingClientRect(),s=getComputedStyle(m);return {radius:s.borderRadius,dx:Math.abs(r.x-b.x),dy:Math.abs(r.y-b.y),dw:Math.abs(r.width-b.width),dh:Math.abs(r.height-b.height),clip:!!a.querySelector('[data-tabs-label]')};});
        assert.ok(parseFloat(box.radius)>=100&&box.dx<=2&&box.dy<=2&&box.dw<=2&&box.dh<=2&&box.clip,label+' uses the actual BeUI indicator: '+JSON.stringify(box));
      };
      await page.waitForFunction(()=>{const row=document.querySelector('[data-ui="beui-navigation"]');const a=row?.querySelector('[data-tabs-active=true]'),m=row?.querySelector('[data-tabs-indicator]');return !!a&&!!m&&Math.abs(a.getBoundingClientRect().x-m.getBoundingClientRect().x)<1;});
      await check();
      const first=choices.first(),second=choices.nth(1);
      // Sample actual rendered positions before the key event; a remote
      // Playwright round trip can otherwise miss the entire short glide.
      const row=await beui.elementHandle();
      const old=await row.evaluate(node=>{
        const trace={positions:[],frame:0};
        node.__tsugiGlideTrace=trace;
        const start=performance.now();
        const sample=()=>{
          const marker=node.querySelector('[data-tabs-indicator]');
          if(marker)trace.positions.push(marker.getBoundingClientRect().x);
          if(performance.now()-start<3000)trace.frame=requestAnimationFrame(sample);
        };
        sample();
        return trace.positions[0];
      });
      await first.press('ArrowRight');
      assert.equal(await second.getAttribute('aria-pressed'),'true');
      assert.ok(await second.evaluate(el=>document.activeElement===el),'BeUI keyboard navigation owns real focus');
      const target=await second.evaluate(el=>el.getBoundingClientRect().x);
      try {
        await page.waitForFunction(({node,old,target})=>node.__tsugiGlideTrace.positions.some(x=>x>Math.min(old,target)+2&&x<Math.max(old,target)-2),{node:row,old,target});
      } finally {
        console.log('BEUI_GLIDE '+label+' '+JSON.stringify({old,target,positions:await row.evaluate(node=>node.__tsugiGlideTrace.positions)}));
        await row.evaluate(node=>{cancelAnimationFrame(node.__tsugiGlideTrace.frame);delete node.__tsugiGlideTrace;});
        await row.dispose();
      }
      await first.press('Enter');
      await page.waitForFunction(()=>{const row=document.querySelector('[data-ui="beui-navigation"]');const a=row?.querySelector('[data-tabs-active=true]'),m=row?.querySelector('[data-tabs-indicator]');return !!a&&!!m&&Math.abs(a.getBoundingClientRect().x-m.getBoundingClientRect().x)<1;});
      assert.equal(await first.getAttribute('aria-pressed'),'true');
      await check();
      return;
    }
    const marker=group.locator('.tsugi-selection-glide[data-ready]:not([hidden])');
    if(await group.getAttribute('data-selection-glide')==='border'){
      const paint=await marker.evaluate(point=>{
        const current=point.parentElement.querySelector(':scope > button:is([aria-pressed=true],[aria-current=page],[aria-current=location],[aria-selected=true])');
        const a=point.getBoundingClientRect(),b=current.getBoundingClientRect(),s=getComputedStyle(point);
        return {insets:[a.left-b.left,a.top-b.top,b.right-a.right,b.bottom-a.bottom],
          edges:[s.borderLeftWidth,s.borderTopWidth,s.borderRightWidth,s.borderBottomWidth], radius:s.borderRadius, plate:s.backgroundImage,
          focus:getComputedStyle(current).outlineStyle,activeShadow:getComputedStyle(current).boxShadow};
      });
      assert.ok(paint.insets.every(inset=>Math.abs(inset-1)<=1),label+' rim surrounds the full current button: '+JSON.stringify(paint));
      assert.ok(paint.edges.every(edge=>edge==='1px')&&paint.radius==='12px'&&paint.plate.startsWith('linear-gradient('),label+' has the Silk Segment raised plate');
      assert.equal(paint.activeShadow,'none',label+' does not paint a second underline');
    }
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    try {
      for(const to of [1,0]) {
        await marker.waitFor();
        await marker.evaluate(async point=>{
          await Promise.allSettled(point.getAnimations().map(animation=>animation.finished));
        });
        // Sample the browser's real transform transition at known times rather
        // than relying on 30 frames having elapsed on a busy CI runner.
        await cdp.send('Animation.setPlaybackRate',{playbackRate:0});
        try {
          const button=group.locator(':scope > button').nth(to);
          await button.click();
          assert.ok(await button.evaluate(el=>el.matches('[aria-current="page"],[aria-pressed="true"]')),
            label+' selects the correct accessible button');
          const check=await marker.evaluate(point=>{
            const move=point.getAnimations().find(animation=>animation.transitionProperty==='transform');
            if(!move)return null;
            const duration=move.effect.getComputedTiming().activeDuration;
            const at=fraction=>{
              move.currentTime=duration*fraction;
              return new DOMMatrixReadOnly(getComputedStyle(point).transform).m41;
            };
            const start=at(0), middle=at(.35), end=at(1);
            move.finish();
            return {start,middle,end};
          });
          assert.ok(check,label+' creates an actual transform transition');
          const low=Math.min(check.start,check.end),high=Math.max(check.start,check.end);
          assert.ok(high-low>24,label+' endpoints are distinct: '+JSON.stringify(check));
          assert.ok(check.middle>low+3&&check.middle<high-3,label+' selection moves through intervening positions');
        }finally{
          await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
        }
      }
    }finally{await cdp.detach();}
  }
  // Actual input dispatch, not a React handler called in isolation. Slow the
  // document timeline to 10% and reverse without waiting for the first glide.
  async function checkKeyboardGlide(page,label,group){
    const marker=group.locator('.tsugi-selection-glide'),first=group.locator(':scope > button').first(),second=group.locator(':scope > button').nth(1);
    const x=()=>marker.evaluate(el=>el.getBoundingClientRect().x);
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate',{playbackRate:.1});
    try{
      const start=await x();
      const far=await second.evaluate(el=>el.getBoundingClientRect().x);
      await first.press('ArrowRight');
      await page.waitForFunction(({name,start,far})=>{
        const group=[...document.querySelectorAll('[data-selection-glide]')].find(el=>el.getAttribute('aria-label')===name);
        const x=group?.querySelector('.tsugi-selection-glide')?.getBoundingClientRect().x;
        return typeof x==='number'&&x>start+3&&x<far-3;
      },{start,far,name:await group.getAttribute('aria-label')});
      assert.ok(await second.evaluate(el=>el===document.activeElement&&el.matches('[aria-current="page"],[aria-pressed=true]')),label+' receives real keyboard focus/selection');
      await second.press('ArrowLeft');
      assert.ok(await first.evaluate(el=>el===document.activeElement&&el.matches('[aria-current="page"],[aria-pressed=true]')));
      assert.ok(await x()<far-2,label+' reverses instead of snapping to the right endpoint');
    }finally{
      await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
      await cdp.detach();
    }
  }
  async function checkRailTravel(rail,from,to,label) {
    const marker=rail.locator('.tsugi-rail-selection-glide');
    const first=rail.getByRole('button',{name:from,exact:true});
    const second=rail.getByRole('button',{name:to,exact:true});
    const settle=()=>marker.evaluate(node=>Promise.allSettled(node.getAnimations().map(anim=>anim.finished)));
    await settle();
    const captured=rail.locator('.tsugi-rail-selection-glide[data-rail-test-captured]');
    // Freeze each real CSS transition as it starts, before a slow Playwright
    // round trip can let the browser finish a shortened reverse transition.
    const arm=()=>marker.evaluate(node=>{
      node.removeAttribute('data-rail-test-captured');
      const previous=node.__railTestTransition;
      const arm={};node.__railTestArm=arm;
      const started=performance.now();
      function capture(){
        if(node.__railTestArm!==arm)return false;
        const transition=node.getAnimations().find(animation=>
          animation.transitionProperty==='transform'&&animation!==previous&&animation.playState!=='finished');
        if(!transition)return false;
        node.removeEventListener('transitionrun',onRun);
        transition.pause();
        node.__railTestTransition=transition;
        node.setAttribute('data-rail-test-captured','');
        return true;
      }
      function onRun(event){if(event.target===node&&event.propertyName==='transform')capture();}
      // Chromium may batch the reverse transition's event while the previous
      // transition is paused. Inspect the real CSS animation on each frame too.
      function poll(){if(node.__railTestArm===arm&&!node.hasAttribute('data-rail-test-captured')&&!capture()&&performance.now()-started<12000)requestAnimationFrame(poll);}
      node.addEventListener('transitionrun',onRun);
      requestAnimationFrame(poll);
    });
    const sample=(fractions,finish=false)=>marker.evaluate(async(node,{fractions,finish})=>{
      const transition=node.__railTestTransition;
      await transition.ready;
      const duration=transition.effect.getComputedTiming().activeDuration;
      const positions=fractions.map(fraction=>{
        transition.currentTime=duration*fraction;
        return new DOMMatrixReadOnly(getComputedStyle(node).transform).m42;
      });
      if(finish)transition.finish();
      return {duration,positions};
    },{fractions,finish});
    await arm();
    await second.press('Enter');
    await second.and(rail.locator('[data-rail-glide-current]')).waitFor();
    await captured.waitFor();
    const outgoing=await sample([0,.25,1,.25]);
    const [start,inFlight,destination]=outgoing.positions;
    assert.ok(outgoing.duration>0&&inFlight>Math.min(start,destination)+2&&inFlight<Math.max(start,destination)-2,
      label+' traverses an intermediate position on the real outgoing transition');
    // Reader's own fetch can briefly disable route buttons. Wait for it,
    // not for the moving marker, then use the real keyboard action again.
    await first.and(rail.locator('button:enabled')).waitFor();
    await first.focus();
    assert.ok(await first.evaluate(node=>node===document.activeElement),label+' keeps keyboard focus independent of the marker');
    await arm();
    await first.press('Enter');
    await first.and(rail.locator('[data-rail-glide-current]')).waitFor();
    await captured.waitFor();
    const returning=await sample([0,.25,1],true);
    const [reverseStart,reverseMid,reverseEnd]=returning.positions;
    assert.ok(returning.duration>0&&Math.abs(reverseStart-inFlight)<=1&&Math.abs(reverseEnd-start)<Math.abs(reverseStart-start)&&
      reverseMid>Math.min(reverseStart,reverseEnd)+1&&reverseMid<Math.max(reverseStart,reverseEnd)-1,
      label+' reverses from the painted in-flight position rather than snapping: '+JSON.stringify({outgoing,returning}));
    await settle();
    assert.ok(await first.evaluate(node=>{
      const tile=node.closest('.tsugi-rail-workspace').querySelector('.tsugi-rail-selection-glide');
      return Math.abs(tile.getBoundingClientRect().y-node.getBoundingClientRect().y)<=1;
    }),label+' rests precisely over the selected row');
  }
  const measurements=new Map();
  async function measureRail(page,area) {
    for(const width of [1440,390]) {
      await page.setViewportSize({width,height:950});
      const rail=page.locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const brand=rail.getByRole('button',{name:'All media',exact:true});
      const mark=rail.locator('[data-ui="tsugi-pictorial-mark"]');
      const compact=await rail.getAttribute('data-expanded')==='false';
      assert.equal(await mark.count(),0,area+' keeps the pictorial mark out of the entire sidebar');
      const wordmark=brand.locator('.tsugi-brand-wordmark');
      await wordmark.waitFor();
      const [brandBounds,wordBounds]=await Promise.all([brand.boundingBox(),wordmark.boundingBox()]);
      assert.ok(brandBounds&&wordBounds&&Math.abs(wordBounds.width-(compact?40:66))<=1&&
        Math.abs((brandBounds.x+brandBounds.width/2)-(wordBounds.x+wordBounds.width/2))<=1,
        area+' centers the wordmark in its existing hit target: '+JSON.stringify({compact,brandBounds,wordBounds}));
      const dockEnds=await rail.locator('.tsugi-rail-media').evaluate(node=>{
        const nav=node.getBoundingClientRect();
        const buttons=[...node.querySelectorAll(':scope > button')].map(button=>button.getBoundingClientRect());
        const first=buttons[0],last=buttons.at(-1);
        return [first.top-nav.top,nav.bottom-last.bottom];
      });
      assert.ok(dockEnds.every(gap=>gap>=5.5)&&Math.abs(dockEnds[0]-dockEnds[1])<=1,
        area+' at '+width+'px keeps equal breathing room above and below the highlighted media controls: '+JSON.stringify(dockEnds));
      const routes=rail.locator('.tsugi-rail-workspace .tsugi-rail-local');
      const current=routes.locator('button:not([data-rail-primary]):is([aria-current="page"],[aria-pressed="true"]):visible').first();
      await current.waitFor();
      // The shared rail now animates its real width when crossing a breakpoint.
      // Wait for that finite motion to finish before checking settled tile geometry.
      await rail.evaluate(async node=>{
        const animations=[];for(let el=node;el;el=el.parentElement) animations.push(...el.getAnimations());
        await Promise.all(animations.filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
      });
      const tile=await current.evaluate(node=>{
        const b=node.getBoundingClientRect(),s=getComputedStyle(node);
        const marker=node.closest('.tsugi-rail-workspace')?.querySelector('.tsugi-rail-selection-glide');
        const color=node.hasAttribute('data-rail-glide-current')&&marker?.getClientRects().length?getComputedStyle(marker).backgroundColor:s.backgroundColor;
        return {width:b.width,height:b.height,radius:s.borderRadius,color,label:node.getAttribute('aria-label')||node.title||node.textContent};
      });
      assert.ok(tile.color!=='rgba(0, 0, 0, 0)'&&tile.radius==='10px'&&
        (!compact||(Math.abs(tile.width-48)<=1&&Math.abs(tile.height-44)<=1)),area+' selected tile keeps the shared fill and compact dimensions: '+JSON.stringify(tile));
      if(width===1440){
        const idle=routes.locator('button:not([data-rail-primary],[aria-current="page"],[aria-pressed="true"],:disabled):visible').filter({has:page.locator('svg')}).first();
        const icon=idle.locator(':scope > svg').first();
        await idle.scrollIntoViewIfNeeded();
        await page.mouse.move(width-80,20);
        const beforeHover=await idle.boundingBox();
        await idle.hover();
        await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-rail-workspace .tsugi-rail-local button:hover')].some(b=>getComputedStyle(b).backgroundColor!=='rgba(0, 0, 0, 0)'));
        await page.mouse.down();
        try{
          await icon.evaluate(svg=>Promise.all(svg.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
          await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-rail-workspace .tsugi-rail-local button:active > svg')].some(svg=>getComputedStyle(svg).scale==='0.94'));
          assert.deepEqual(await idle.boundingBox(),beforeHover,area+' feedback never moves the pointer target');
        }finally{
          await page.mouse.move(width-80,20);
          await page.mouse.up();
        }
        await page.emulateMedia({reducedMotion:'reduce'});
        assert.equal(await idle.evaluate(node=>getComputedStyle(node).transitionDuration),'0s',area+' honors reduced motion');
        assert.equal(await rail.locator('.tsugi-rail-selection-glide').isVisible(),false,area+' reduced motion hides the travelling tile');
        assert.notEqual(await current.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)',area+' reduced motion retains a static selection');
        await page.emulateMedia({reducedMotion:'no-preference'});
      }
      if(area==='reader'){
        const chapterUpdates=rail.getByRole('button',{name:'Chapter updates',exact:true});
        await chapterUpdates.locator('.tsugi-reading-unread-dot').waitFor({state:'visible'});
        assert.match((await chapterUpdates.getAttribute('aria-describedby'))??'',/unread-description/);
        const geometry=await chapterUpdates.evaluate(button=>{
          const bell=button.querySelector('svg'),dot=button.querySelector('.tsugi-reading-unread-dot');
          const neighbors=[button.previousElementSibling,button.nextElementSibling].map(node=>node.querySelector('svg'));
          const center=el=>{const box=el.getBoundingClientRect();return [box.x+box.width/2,box.y+box.height/2];};
          const before=center(bell),other=neighbors.map(node=>center(node)[0]);
          const box=button.getBoundingClientRect(),badge=dot.getBoundingClientRect();
          dot.style.display='none'; const after=center(bell); dot.style.removeProperty('display');
          return {before,after,other,contained:badge.left>=box.left&&badge.right<=box.right&&badge.top>=box.top&&badge.bottom<=box.bottom};
        });
        assert.ok(geometry.contained&&geometry.before.every((value,i)=>Math.abs(value-geometry.after[i])<=.5)&&
          geometry.other.every(x=>Math.abs(x-geometry.before[0])<=.5),'Reader bell stays aligned with or without the badge: '+JSON.stringify(geometry));
      }
      if(area==='watch'){
        const active=rail.locator('[data-ui="watch-hub-navigation"] > button[aria-current="page"]');
        assert.ok(await active.evaluate(node=>{
          const nav=node.parentElement,center=el=>{const r=el.getBoundingClientRect();return r.x+r.width/2;};
          const rows=[...nav.querySelectorAll(':scope > button')];
          const dividers=[...nav.querySelectorAll(':scope > .tsugi-rail-label:not(:first-child)')];
          return rows.every(row=>{
            const r=row.getBoundingClientRect(),next=row.nextElementSibling,style=getComputedStyle(row);
            return Math.abs(r.width-48)<1&&Math.abs(r.height-44)<1&&style.borderRadius==='10px'&&
              Math.abs(center(row)-center(row.querySelector('svg')))<1&&Math.abs(center(row)-center(nav))<1&&
              (!next?.matches('button')||Math.abs(next.getBoundingClientRect().y-r.y-48)<1);
          })&&dividers.length>0&&dividers.every(divider=>{
            const r=divider.getBoundingClientRect();
            return Math.abs(r.width-34)<1&&Math.abs(r.height-1)<1&&Math.abs(center(divider)-center(nav))<1;
          })&&node.hasAttribute('data-rail-glide-current');
        }),'collapsed Watch matches the reference tiles, centered dividers, and 48px row rhythm');
        assert.ok(await rail.getByRole('button',{name:'Manage Watch profile',exact:true}).evaluate(button=>{
          const avatar=button.querySelector('.tsugi-watch-avatar'),a=avatar.getBoundingClientRect(),b=button.getBoundingClientRect();
          return a.width>=30&&a.height>=30&&a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
        }),'compact Watch never clips the profile avatar inside its button');
      }
      if(area==='watch') await checkRailTravel(rail,'Home','Discover','Watch collapsed '+width);
      if(area==='music'&&width===1440) await checkRailTravel(rail,'Discover','Listen','Music');
      if(area==='reader'&&width===1440) await checkRailTravel(rail,'Library','History','Reader');
      if(area==='vault'&&width===1440) await checkRailTravel(rail,'All downloads','Active','Vault');
      await brand.focus();
      assert.ok(await brand.evaluate(node=>document.activeElement===node),area+' keeps the branded Home button keyboard reachable');
      await brand.evaluate(node=>node.blur());
      await rail.locator('.tsugi-rail-body').evaluate(node=>node.scrollTop=0);
      await rail.locator('.tsugi-rail-workspace').evaluate(node=>node.scrollTop=0);
      if(screenshotDir)await rail.screenshot({path:join(screenshotDir,'sidebar-'+area+'-'+width+'.png'),animations:'disabled'});
      if(area==='watch'&&width===1440){
        const toggle=rail.getByRole('button',{name:'Expand sidebar',exact:true});
        assert.ok(await toggle.evaluate(node=>{
          const rail=node.closest('aside'),header=rail.querySelector('.tsugi-rail-header'),r=rail.getBoundingClientRect(),b=node.getBoundingClientRect();
          return header.querySelector('.tsugi-brand-wordmark')&&node.closest('[data-ui="tsugi-shared-rail-footer"]')?.lastElementChild===node&&
            b.top>r.top+r.height*.8&&b.bottom<=r.bottom&&Math.abs(b.width-32)<=.5;
        }),'collapsed Watch matches the other compact headers and the smaller control is pinned at the bottom');
        await toggle.press('Enter');
        const collapse=rail.getByRole('button',{name:'Collapse sidebar',exact:true});
        await page.waitForFunction(()=>Math.abs(document.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect().width-(innerWidth<=760?Math.min(221,innerWidth*.52):innerWidth<=1300?232:270))<1);
        assert.ok(await brand.locator('.tsugi-brand-wordmark').isVisible());
        assert.equal(await mark.count(),0,'expanded Watch has no pictorial mark');
        const [header,button]=await Promise.all([brand.boundingBox(),collapse.boundingBox()]);
        assert.ok(header&&button&&button.y>header.y+header.height&&Math.abs(button.width-32)<=.5&&Math.abs(button.height-32)<=.5,
          'expanded Watch keeps the wordmark at the top and the smaller toggle at the bottom');
        assert.ok(await collapse.evaluate(node=>{
          const footer=node.closest('[data-ui="tsugi-shared-rail-footer"]');
          const width=button=>button.querySelector('svg').getBoundingClientRect().width;
          return footer?.lastElementChild===node&&Math.abs(width(node)-width(footer.querySelector('.tsugi-rail-global')))<.5;
        }),'the frameless toggle matches the neighboring Settings glyph');
        assert.ok(await collapse.evaluate(node=>node===document.activeElement&&getComputedStyle(node).borderStyle==='none'),'keyboard collapse keeps focus and no square frame');
        await checkRailTravel(rail,'Home','Discover','Watch expanded');
        await collapse.evaluate(node=>node.blur());
        if(screenshotDir)await rail.screenshot({path:join(screenshotDir,'sidebar-watch-expanded.png'),animations:'disabled'});
        await collapse.press('Enter');
        await page.waitForFunction(()=>Math.abs(document.querySelector('.tsugi-watch-shared-rail').getBoundingClientRect().width-72)<1);
      }
      const mediaIcons=await rail.locator('.tsugi-rail-media button svg').evaluateAll(nodes=>
        nodes.map(svg=>[svg.closest('button').dataset.name,svg.dataset.tsugiIcon,svg.getAttribute('stroke-width')]));
      assert.deepEqual(mediaIcons,[['video','Clapperboard','1.75'],['music','MusicNotes','1.75'],
        ['read','BookOpen','1.75'],['vault','Vault','1.75']],area+' uses the shared media icons');
      const value=await rail.evaluate(async node=>{
        const body=node.querySelector('.tsugi-rail-body');
        body.scrollTop=body.scrollHeight;
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        const nav=node.querySelector('.tsugi-rail-media'), footer=node.querySelector('[data-ui="tsugi-shared-rail-footer"]');
        const tools=node.querySelector('.tsugi-rail-utilities');
        const signature=node.querySelector('.tsugi-rail-header .tsugi-brand-wordmark').getBoundingClientRect();
        return {offset:innerHeight-nav.getBoundingClientRect().top,baseline:innerHeight-nav.getBoundingClientRect().bottom,footer:Number(footer.getBoundingClientRect().bottom),
          brandCenter:signature.y+signature.height/2,toolsBefore:!tools||!!(tools.compareDocumentPosition(nav)&Node.DOCUMENT_POSITION_FOLLOWING)};
      });
      const measure=measurements.get(width)??[];
      measurements.set(width,[...measure,{area,...value}]);
    }
    await page.setViewportSize({width:1440,height:950});
  }
  try {
    const home=await open('welcome');
    const homeQueue=home.getByRole('group',{name:'Choose an item to feature'});
    await homeQueue.getByRole('button',{name:/Glide fixture song/}).waitFor();
    const song=homeQueue.getByRole('button',{name:/Glide fixture song/});
    await song.focus();
    await home.keyboard.press('Enter');
    assert.equal(await song.getAttribute('aria-pressed'),'true','Home Up Next retains accessible selection without the strip');
    assert.equal(await homeQueue.locator('.tsugi-selection-glide').count(),0,'no colored bar before the Home thumbnails');
    assert.equal(await song.locator('.queue-indicator').count(),1,'the active row retains its icon');
    await home.close();
    const watch=await open('video');
    const watchHome=watchHomeAppearance(watch.locator('[data-page="direct-watch"]'));
    await watchHome.open();
    const watchTypes=watchHome.layout.getByRole('group',{name:'Titles on Home',exact:true});
    await watchTypes.getByRole('button',{name:'All titles',exact:true}).press('ArrowRight');
    assert.equal(await watchTypes.getByRole('button',{name:'Movies',exact:true}).getAttribute('aria-pressed'),'true');
    await watchHome.close();
    await measureRail(watch,'watch');
    await watch.close();
    const reader=await open('read');
    const manga=reader.locator('[data-page="read"]');
    const mangaNav=manga.getByRole('navigation',{name:'Library view',exact:true});
    await checkGroup('Manga library',mangaNav);
    await checkKeyboardGlide(reader,'Manga library',mangaNav);
    await measureRail(reader,'reader');
    await manga.getByRole('button',{name:'Books',exact:true}).click();
    const books=reader.locator('[data-page="books"]');
    await books.getByRole('button',{name:'Light Novels',exact:true}).click();
    const novelNav=reader.getByRole('navigation',{name:'Light Novels views',exact:true});
    await checkGroup('Light Novels',novelNav);
    await checkKeyboardGlide(reader,'Light Novels',novelNav);
    await reader.close();
    const music=await open('music');
    const musicPage=music.locator('[data-page="music"]');
    await musicPage.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true}).click();
    await checkGroup('Music collection',musicPage.getByRole('navigation',{name:'Music collection'}));
    await musicPage.getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await musicPage.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Songs',exact:true}).click();
    const sourceFilter=musicPage.getByRole('combobox',{name:'Filter music source',exact:true});
    await sourceFilter.focus();
    await music.keyboard.press('Enter');
    const sourcePopup=music.locator('.tsugi-library-source-popup[role="listbox"]');
    await sourcePopup.waitFor();
    assert.ok(await sourcePopup.evaluate(node=>getComputedStyle(node).animationName==='tsugi-picker-open'&&
      !!getComputedStyle(node).getPropertyValue('--radix-select-content-transform-origin').trim()),
      'the source combobox uses the shared origin-aware menu entrance');
    const focusedChoice=sourcePopup.getByRole('option').filter({hasText:'All sources'});
    await focusedChoice.waitFor();
    await music.waitForFunction(()=>document.activeElement?.matches('.tsugi-library-source-popup [role="option"]'));
    const outline=await sourcePopup.evaluate(node=>{
      const active=document.activeElement,style=getComputedStyle(active),probe=document.createElement('span');
      probe.style.color='var(--tsugi-accent)';
      node.append(probe);
      const accent=getComputedStyle(probe).color;
      probe.remove();
      return {color:style.outlineColor,accent,offset:style.outlineOffset,width:style.outlineWidth};
    });
    assert.deepEqual(outline,{color:outline.accent,accent:outline.accent,offset:'-2px',width:'1px'},'keyboard focus keeps an inset theme accent in the shared choice menu');
    await music.keyboard.press('Escape');
    await sourcePopup.waitFor({state:'hidden'});
    assert.equal(await sourceFilter.textContent(),'All sources','escape does not select a source');
    await music.waitForFunction(()=>document.activeElement?.dataset.musicNavKey==='library-source-filter');
    const libraryRail=musicPage.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true});
    await musicPage.getByRole('button',{name:'Collapse sidebar',exact:true}).click();
    await music.setViewportSize({width:390,height:950});
    await music.waitForFunction(()=>[...document.querySelectorAll('.tsugi-music-navigation > button[aria-current="location"]')].some(node=>{
      const s=getComputedStyle(node),b=node.getBoundingClientRect();
      return b.width>=47&&(node.hasAttribute('data-rail-glide-current')||s.backgroundColor!=='rgba(0, 0, 0, 0)');
    }));
    assert.equal(await libraryRail.getAttribute('aria-current'),'location','hidden Songs link keeps Library highlighted in the compact sidebar');
    await music.setViewportSize({width:1440,height:950});
    await musicPage.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true}).click();
    await measureRail(music,'music');
    await music.close();
    const vault=await open('vault');
    const vaultRoot=vault.locator('[data-page="vault"]');
    await vaultRoot.getByRole('navigation',{name:'Vault tools',exact:true}).getByRole('button',{name:'Open folder',exact:true}).waitFor();
    await measureRail(vault,'vault');
    for(const [width,values] of measurements) {
      assert.equal(values.length,4);
      assert.ok(values.every(value=>value.toolsBefore));
      const baselines=values.map(value=>value.baseline);
      assert.ok(Math.max(...baselines)-Math.min(...baselines)<=1,
        'Even the vertical Watch dock ends on the shared baseline at '+width+': '+JSON.stringify(values));
      const compact=values.find(value=>value.area==='watch');
      assert.ok(compact.offset>0&&compact.footer<=951,'Watch vertical media switcher and footer remain reachable');
      if(width===390) {
        const headers=values.map(value=>value.brandCenter);
        assert.ok(Math.max(...headers)-Math.min(...headers)<=1,'compact hub wordmarks share the same top baseline: '+JSON.stringify(values));
      }
      const offsets=values.filter(value=>value.area!=='watch').map(value=>value.offset);
      assert.ok(Math.max(...offsets)-Math.min(...offsets)<=1,
        'Standard media switchers share one baseline at '+width+': '+JSON.stringify(values));
    }
    const dock=page=>page.locator('.tsugi-rail-media:visible').last();
    const current=(page,name)=>dock(page).locator('[aria-current="page"]').filter({has:page.locator('svg')}).and(dock(page).getByRole('button',{name,exact:true}));
    const marker=page=>dock(page).locator('.tsugi-selection-glide');
    async function verifyDockHandoff(axis,key){
      // Use real keyboard and pointer input in both orientations. Let the
      // selected tile finish aligning after navigation, resize or expansion.
      await vault.waitForFunction(()=>{
        const current=document.querySelector('[data-page="vault"] .tsugi-rail-media > [data-name="vault"][aria-current="page"]');
        const marker=current?.parentElement.querySelector('.tsugi-selection-glide[data-ready]:not([hidden])');
        if(!marker||marker.getAnimations().length) return false;
        const button=current.getBoundingClientRect(),pill=marker.getBoundingClientRect();
        return Math.abs(pill.x-button.x-1)<1&&Math.abs(pill.y-button.y-1)<1;
      });
      const beforeAxis=await marker(vault).evaluate((node,axis)=>node.getBoundingClientRect()[axis],axis);
      const musicTarget=await dock(vault).getByRole('button',{name:'Music',exact:true}).evaluate((node,axis)=>node.getBoundingClientRect()[axis]+1,axis);
      const cdp=await vault.context().newCDPSession(vault);
      await cdp.send('Animation.enable');
      // Freeze the document clock before dispatching real input. A busy runner
      // can miss every frame of a 220ms animation even at 10% speed. Sample the
      // actual rendered effect at known times instead of racing its completion.
      await cdp.send('Animation.setPlaybackRate',{playbackRate:0});
      async function workspacePill(){
        const effect=await marker(vault).evaluateHandle(node=>node.getAnimations().find(animation=>
          animation.effect?.getKeyframes().some(frame=>frame.translate&&frame.translate!=='0px 0px')));
        assert.equal(await effect.evaluate(animation=>animation instanceof Animation),true,'workspace navigation created a real pill animation');
        return effect;
      }
      const paintAt=(effect,fraction)=>effect.evaluate((animation,{point,axis})=>{
        const element=animation.effect.target;
        animation.currentTime=animation.effect.getComputedTiming().activeDuration*point;
        return element.getBoundingClientRect()[axis];
      },{point:fraction,axis});
      try{
        const currentVault=await current(vault,'Vault').elementHandle();
        await dock(vault).getByRole('button',{name:'Movies & TV',exact:true}).press(key);
        await vault.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Music');
        assert.equal(await currentVault.getAttribute('aria-current'),'page','arrow keys move focus without leaving the current workspace');
        await vault.keyboard.press('Enter');
        await current(vault,'Music').waitFor();
        await vault.waitForFunction(()=>document.activeElement?.matches('.tsugi-rail-media > [data-name="music"][aria-current="page"]'));
        const outbound=await workspacePill();
        const departed=await paintAt(outbound,0);
        assert.ok(Math.abs(departed-beforeAxis)<2,'the pill departs exactly from the previous workspace: '+JSON.stringify({departed,beforeAxis,musicTarget}));
        const middle=await paintAt(outbound,.24);
        assert.ok(middle<beforeAxis-3&&middle>musicTarget+3,'the rendered pill crosses intermediate pixels');
        // Reverse while the first animation is still crossing the rail.
        await dock(vault).getByRole('button',{name:'Vault',exact:true}).click();
        await current(vault,'Vault').waitFor();
        const inbound=await workspacePill();
        const reversed=await paintAt(inbound,0);
        const returning=await paintAt(inbound,.24);
        assert.ok(Math.abs(reversed-middle)<2,'on rapid reversal the new pill starts at the old pill’s painted location: '+JSON.stringify({middle,reversed}));
        assert.ok(returning>reversed+3&&returning<beforeAxis,'the pill glides back instead of snapping to Vault');
        assert.ok(Math.abs((await paintAt(inbound,1))-beforeAxis)<2,'the pill settles on the selected Vault button');
        await Promise.all([outbound.dispose(),inbound.dispose()]);
      }finally{
        await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
        await cdp.detach();
      }
    }
    await verifyDockHandoff('y','ArrowDown');
    const activeMusicRail=()=>vault.locator('[data-page="music"]:visible [data-ui=tsugi-desktop-rail]');
    await dock(vault).getByRole('button',{name:'Music',exact:true}).click();
    await activeMusicRail().getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await dock(vault).getByRole('button',{name:'Vault',exact:true}).click();
    await vaultRoot.getByRole('button',{name:'Collapse sidebar',exact:true}).waitFor();
    await verifyDockHandoff('x','ArrowRight');
    await vaultRoot.getByRole('button',{name:'Collapse sidebar',exact:true}).click();
    await dock(vault).getByRole('button',{name:'Music',exact:true}).click();
    await activeMusicRail().getByRole('button',{name:'Expand sidebar',exact:true}).waitFor();
    await current(vault,'Music').waitFor();
    await vault.setViewportSize({width:480,height:480});
    await vault.emulateMedia({reducedMotion:'reduce'});
    await current(vault,'Music').press('ArrowDown');
    await vault.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Read');
    await vault.keyboard.press('Enter');
    await current(vault,'Read').waitFor();
    assert.equal(await marker(vault).evaluate(node=>node.getAnimations().length),0,'reduced motion never animates a workspace change');
    const rows=await dock(vault).getByRole('button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().toJSON()));
    assert.ok(rows.every((row,i)=>i===0||(row.y>=rows[i-1].bottom&&Math.abs(row.x-rows[0].x)<1)),'compact dock keeps four separate vertical targets');
    await dock(vault).getByRole('button',{name:'Movies & TV',exact:true}).click();
    await vault.locator('[data-page="direct-watch"] [data-ui="watch-catalogue-board"][data-watch-home="true"]').waitFor();
    await current(vault,'Movies & TV').waitFor();
    await dock(vault).getByRole('button',{name:'Vault',exact:true}).click();
    await current(vault,'Vault').waitFor();
    await vault.setViewportSize({width:1440,height:950});
    await vault.emulateMedia({reducedMotion:'no-preference'});
    const filters=vaultRoot.getByRole('group',{name:'Download type',exact:true});
    await checkGroup('Vault',filters);
    await checkKeyboardGlide(vault,'Vault filters',filters);
    await vault.emulateMedia({reducedMotion:'reduce'});
    await filters.getByRole('button',{name:'Books',exact:true}).click();
    const selected=filters.getByRole('button',{name:'Books',exact:true});
    assert.equal(await selected.getAttribute('aria-pressed'),'true');
    assert.equal(await filters.locator('.tsugi-selection-glide').evaluate(node=>node.getAnimations().length),0,'reduced motion uses a static marker');
    console.log('PASS: standard media rails align and compact Watch stays reachable at two widths; five tab/filter groups retain directional glide, and the Library source dropdown uses the shared short entrance with keyboard focus restoration. Home Up Next selects without a strip. The dock respects reduced motion and keeps all four routes reachable.');
  }finally{await Promise.all(pages.map(page=>page.close()));}
}
