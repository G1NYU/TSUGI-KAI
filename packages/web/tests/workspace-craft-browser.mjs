import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const screens=['desktop-landing','music','read','vault','direct-watch'];
const area=(page,name)=>page.locator(`[data-page="${name}"]`).filter({visible:true});

const feedbackStyle=node=>{
  const style=getComputedStyle(node);
  return {
    active:node.matches(':active'), scale:style.scale, translate:style.translate,
    background:style.backgroundColor, border:style.borderTopColor, color:style.color,
    iconColor:node.querySelector(':scope > svg') ? getComputedStyle(node.querySelector(':scope > svg')).color : null,
    duration:style.transitionDuration, opacity:style.opacity, transform:style.transform,
    width:node.offsetWidth,height:node.offsetHeight,
  };
};
const nextFrame=page=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(()=>resolve()))));

async function verifySourceForm(page,dialog) {
  const url='https://hairline.fixture.invalid/manifest.json';
  let release;
  const pending=new Promise(resolve=>{release=resolve;});
  await page.route(url,async route=>{
    await pending;
    await route.fulfill({status:503,headers:{'access-control-allow-origin':'*'},body:'Fixture temporarily unavailable.'});
  });
  const input=dialog.getByRole('textbox',{name:'Eclipse addon manifest URL',exact:true});
  const submit=dialog.locator('button[type="submit"]');
  const sizes=()=>submit.evaluate(button=>[button.offsetWidth,button.offsetHeight,button.form.querySelector('input').offsetWidth]);
  try {
    await input.fill(url);
    const idle=await sizes();
    const attempts=await input.evaluate((field,expected)=>{
      const fetch=window.fetch;
      let requests=0;
      window.fetch=function(input,init){
        if (input===expected) requests++;
        return fetch.call(this,input,init);
      };
      try {
        // Two submissions before React has committed the disabled state.
        field.form.requestSubmit();
        field.form.requestSubmit();
        return requests;
      } finally { window.fetch=fetch; }
    },url);
    assert.equal(attempts,1,'Music sources submits only once while a request is pending');
    await dialog.getByRole('button',{name:'Connecting…',exact:true}).waitFor();
    assert.equal(await submit.getAttribute('aria-busy'),'true','the pending state is announced');
    assert.equal(await submit.isDisabled(),true);
    assert.deepEqual(await sizes(),idle,'the submit button and neighboring field remain steady');
    release();
    await dialog.getByRole('alert').getByText(/HTTP 503/).waitFor();
    await dialog.getByRole('button',{name:'Connect',exact:true}).waitFor();
    assert.equal(await submit.isEnabled(),true,'a failed request leaves an actionable form');
    assert.deepEqual(await sizes(),idle);
    await input.clear();
  } finally { release(); await page.unroute(url); }
}

async function verifyButtonFeedback(page,button,label,motion,{scale=true,disabled=false,hoverCue=true}={}) {
  await button.scrollIntoViewIfNeeded();
  await page.mouse.move(2,2);
  await button.evaluate(node=>node.blur());
  await nextFrame(page);
  const settle=()=>button.evaluate(node=>Promise.all(node.getAnimations({subtree:true}).filter(animation=>animation instanceof CSSTransition).map(animation=>animation.finished.catch(()=>{}))));
  await settle();
  const box=await button.boundingBox();
  assert.ok(box?.width&&box.height,label+' has a real target');
  const idle=await button.evaluate(feedbackStyle);
  const x=box.x+box.width/2,y=box.y+box.height/2;
  // Observe the actual CSS event. On a constrained runner two rAFs can
  // span the whole 110ms transition, making getAnimations() alone a race.
  await button.evaluate(node=>{
    const properties=[];
    const listener=event=>{if(event.target===node||event.target===node.querySelector(':scope > svg'))properties.push(event.propertyName);};
    window.__craftHoverProbe={properties,listener};
    node.addEventListener('transitionrun',listener);
  });
  await page.mouse.move(x,y);
  await nextFrame(page);
  await settle();
  const transitions=await button.evaluate(node=>{
    const {properties,listener}=window.__craftHoverProbe;
    node.removeEventListener('transitionrun',listener);
    delete window.__craftHoverProbe;
    return properties;
  });
  const hover=await button.evaluate(feedbackStyle);
  await page.mouse.down();
  let hold;
  try {
    await nextFrame(page);
    await settle();
    hold=await button.evaluate(feedbackStyle);

  }finally{
    await page.mouse.move(2,2);
    await page.mouse.up();
  }
  await settle();
  const release=await button.evaluate(feedbackStyle);
  assert.deepEqual([hold.width,hold.height],[idle.width,idle.height],label+' preserves layout while held');
  assert.equal(release.scale,'none',label+' returns to the exact resting scale');
  if(disabled) {
    assert.equal(hold.scale,'none',label+' disabled control stays still');
    assert.deepEqual([idle.background,idle.border,idle.color],[hold.background,hold.border,hold.color],label+' disabled control does not misleadingly react');
    return;
  }
  assert.equal(hold.active,true,label+' receives the pointer press');
  if(hoverCue) assert.notDeepEqual([idle.background,idle.border,idle.color,idle.iconColor],[hover.background,hover.border,hover.color,hover.iconColor],label+' has a visible hover cue');
  if(motion==='reduce') {
    assert.ok(hold.duration.split(',').every(duration=>parseFloat(duration)===0),label+' reduced motion has no transition');
    assert.equal(hold.scale,'none',label+' reduced motion preserves scale');
  } else {
    if(scale) assert.ok(Math.abs(parseFloat(hold.scale)-.96)<.002,label+' has tactile .96 press feedback, got '+hold.scale);
    else assert.equal(hold.scale,'none',label+' row stays still');
    if(hoverCue)assert.ok(transitions.some(property=>['color','background-color','border-top-color'].includes(property)),label+' blends its hover without a jump: '+transitions.join(','));
  }
}

/** Measure actual painted frames rather than waiting until overlapping workspaces settle. */
export async function verifyWorkspaceCraftBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const [width,height,motion,rapid] of [[1440,900,'no-preference',false],[390,720,'reduce',false],[390,720,'no-preference',true]]){
    const context=await browser.newContext({viewport:{width,height},locale:'en-GB',reducedMotion:motion});
    const page=await context.newPage();
    page.setDefaultTimeout(18_000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"welcome"');
        localStorage.setItem('tsugi-global-accent-v1','"mint"');
        localStorage.setItem('tsugi.vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.installed=true;
        window.__stremioFixture.profiles[0].sources=[{sourceId:7,enabled:true,manifest:{
          id:'craft.watch',name:'Craft fixture',version:'1.0.0',resources:['stream'],
          configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
        }}];
      `});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const home=area(page,'desktop-landing');
      await home.waitFor();
      const shot=async label=>{if(screenshotDir)await page.screenshot({path:join(screenshotDir,`craft-${label}-${width}.png`),animations:'disabled'});};
      const sample=(destination)=>page.evaluate(({screens,destination})=>{
        // Inert blocks input/focus, not paint. Keep this predicate independent
        // from the existing focus, hit target and activation assertions.
        const eligibleForPaint=node=>{
          if(!node.getClientRects().length)return false;
          const box=node.getBoundingClientRect();
          if(box.width===0||box.height===0)return false;
          for(let parent=node;parent;parent=parent.parentElement){
            const style=getComputedStyle(parent);
            if(parent.hidden||style.display==='none'||style.visibility!=='visible'||Number(style.opacity)<0.02)return false;
          }
          return true;
        };
        if(!window.__craftCanaryVerified){
          const exiting=document.createElement('div');
          exiting.inert=true;
          Object.assign(exiting.style,{position:'fixed',inset:'0 auto auto 0',width:'8px',height:'8px',background:'magenta'});
          const control=document.createElement('button');
          exiting.append(control);
          document.body.append(exiting);
          try{
            control.focus();
            if(!eligibleForPaint(exiting)||document.activeElement===control)
              throw new Error('Inspector must count a visible inert surface without treating it as focusable');
            exiting.style.opacity='0';
            if(eligibleForPaint(exiting))throw new Error('Inspector must exclude a fully transparent surface');
          }finally{exiting.remove();}
          window.__craftCanaryVerified=true;
        }
        window.__craftSample=new Promise(resolve=>{
          const frames=[];
          const startSample=()=>{
            window.removeEventListener('keydown',startSample,true);
            window.removeEventListener('click',startSample,true);
            const start=performance.now();
            let destinationPaintedAt=null;
            const tick=()=>{
              const now=performance.now();
              const painted=screens.filter(key=>Array.from(document.querySelectorAll(`[data-page="${key}"]`)).some(eligibleForPaint));
              frames.push(painted);
              if(painted.includes(destination))destinationPaintedAt??=now;
              // The rapid path has two keyboard actions. On slower renderers the
              // second action can arrive after the initial animation window.
              // Record continuously until the intended destination actually paints.
              const settled=now-start>=380&&destinationPaintedAt!==null&&now-destinationPaintedAt>=120;
              if(!settled&&now-start<18_000)requestAnimationFrame(tick);
              else resolve(frames);
            };
            requestAnimationFrame(tick);
          };
          window.addEventListener('keydown',startSample,{once:true,capture:true});
          window.addEventListener('click',startSample,{once:true,capture:true});
        });
      },{screens,destination});
      const swap=async (from,to,button,press)=>{
        await button.scrollIntoViewIfNeeded();
        await sample(to);
        if(press)await button.press('Enter');else await button.click();
        await area(page,to).waitFor();
        const frames=await page.evaluate(()=>window.__craftSample);
        assert.ok(frames.some(row=>row.includes(to)),`${to} painted during handoff`);
        assert.equal(await area(page,from).count(),0,`${from} is no longer visible`);
        assert.ok(frames.every(row=>row.length<=1),`${from} → ${to}: previous workspace must not paint under its neighbor (${JSON.stringify(frames.filter(row=>row.length>1))})`);
      };
      const rail=(owner,label)=>owner.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:label,exact:true});
      const world=label=>home.locator('.tsugi-world-grid').getByRole('button',{name:label,exact:true});
      if(rapid){
        const musicEntry=world('Music');
        await musicEntry.scrollIntoViewIfNeeded();
        await sample('read');
        await musicEntry.press('Enter');
        await rail(area(page,'music'),'Read').press('Enter');
        await area(page,'read').waitFor();
        const frames=await page.evaluate(()=>window.__craftSample);
        assert.ok(frames.some(row=>row.includes('read')),'the final rapid navigation painted Reader');
        assert.ok(frames.every(row=>row.length<=1),'rapid Home → Music → Reader never paints overlapping workspaces: '+JSON.stringify(frames.filter(row=>row.length>1)));
        assert.equal(await home.count()+await area(page,'music').count(),0,'no earlier workspace is visible once Reader opens');
        assert.deepEqual(errors,[],'no renderer errors after rapid navigation');
        continue;
      }
      await shot('home');
      await verifyButtonFeedback(page,home.getByRole('button',{name:'App settings',exact:true}),'home-toolbar',motion);
      await verifyButtonFeedback(page,home.locator('.primary').filter({visible:true}).first(),'home-primary',motion);
      const arrow=world('Music').locator('.hub-arrow');
      assert.equal(await world('Music').locator('img').count(),0,'the media dock has no blurred image tiles');
      await world('Music').hover();
      await nextFrame(page);
      await arrow.evaluate(node=>Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>{}))));
      assert.equal((await arrow.evaluate(feedbackStyle)).translate,motion==='reduce'?'none':'2px','the Home arrow nudges only when motion is enabled');
      await swap('desktop-landing','music',world('Music'),true);
      const music=area(page,'music');
      const railOffset=owner=>owner.locator('[data-ui="tsugi-desktop-rail"] .tsugi-rail-media:visible').evaluate(node=>{
        const bounds=node.getBoundingClientRect();
        return innerHeight-bounds.bottom;
      });
      const musicRail=await railOffset(music);
      const assertSameRail=async(owner,hub)=>{
        const offset=await railOffset(owner);
        assert.ok(Math.abs(offset-musicRail)<=1,hub+' and Music use one media-switcher baseline: '+JSON.stringify({offset,musicRail}));
      };
      await shot('music');
      await verifyButtonFeedback(page,rail(music,'Read'),'music-media-rail',motion);
      const musicSources=music.getByRole('button',{name:'Music sources',exact:true});
      await musicSources.press('Enter');
      const sourceDialog=music.getByRole('dialog',{name:'Music sources',exact:true});
      await sourceDialog.waitFor();
      assert.equal(await sourceDialog.evaluate(node=>getComputedStyle(node).overscrollBehaviorY),'contain');
      await page.keyboard.press('Escape');
      await sourceDialog.waitFor({state:'hidden'});
      const configure=music.getByRole('button',{name:'Connect a music source',exact:true});
      const focusLog=[];
      for(let attempt=0;attempt<5;attempt++){
        if(attempt%2)await configure.click();
        else await configure.press('Enter');
        await sourceDialog.waitFor();
        await page.keyboard.press('Escape');
        await sourceDialog.waitFor({state:'hidden'});
        focusLog.push(await configure.evaluate(node=>document.activeElement===node));
      }
      assert.deepEqual(focusLog,[true,true,true,true,true],'rapid Music sources dismissals always return focus to the actual opener');
      await musicSources.press('Enter');
      await sourceDialog.waitFor();
      await verifySourceForm(page,sourceDialog);
      await page.keyboard.press('Escape');
      await sourceDialog.waitFor({state:'hidden'});
      await music.getByRole('button',{name:'Open library',exact:true}).click();
      await verifyButtonFeedback(page,music.getByRole('button',{name:'Browse local music',exact:true}),'music-browse-local',motion);
      await swap('music','read',rail(music,'Read'),false);
      const reader=area(page,'read');
      await assertSameRail(reader,'Reader');
      for (const selector of ['.tsugi-rail-body','.tsugi-reading-content']) {
        assert.equal(await reader.locator(selector).evaluate(node=>getComputedStyle(node).overscrollBehaviorY),'contain');
      }
      await verifyButtonFeedback(page,reader.getByRole('button',{name:'Refresh library',exact:true}),'reader-library',motion);
      const settings=rail(reader,'App settings');
      await settings.press('Enter');
      const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
      await dialog.waitFor();
      await verifyButtonFeedback(page,dialog.locator('.tsugi-accent-options').getByRole('button',{name:'Iris',exact:true}),'settings-accent-choice',motion,{scale:false});
      const connections=dialog.getByRole('button',{name:'Connections',exact:true});
      await verifyButtonFeedback(page,connections,'settings-section',motion,{scale:false});
      await connections.press('Enter');
      assert.ok(await dialog.getByRole('heading',{name:'Connections',exact:true}).evaluate(node=>{
        const text=document.createRange();text.selectNodeContents(node);
        return document.activeElement===node&&node.clientWidth<=text.getBoundingClientRect().width+4;
      }),'keyboard focus follows the destination heading, not a full-width decoration');
      await shot('settings');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.ok(await settings.evaluate(node=>document.activeElement===node),'dismissing settings restores its original control');
      await shot('reader');
      await rail(reader,'Settings').press('Enter');
      await verifyButtonFeedback(page,reader.locator('.tsugi-reading-settings-index').getByRole('button',{name:/^Reader Set the default/}),'reader-settings-link',motion,{scale:false});
      await swap('read','vault',rail(reader,'Vault'),true);
      const vault=area(page,'vault');
      await assertSameRail(vault,'Vault');
      await verifyButtonFeedback(page,rail(vault,'Music downloads'),'vault-sidebar-link',motion,{scale:false});
      await rail(vault,'Add links').press('Enter');
      const file=vault.getByRole('textbox',{name:'Download link',exact:true});
      assert.ok(await file.evaluate(node=>document.activeElement===node),'Vault intake focuses the real URL field');
      await shot('vault');
      const queue=vault.getByRole('button',{name:'Download',exact:true});
      await queue.waitFor();
      assert.equal(await queue.isDisabled(),true);
      await verifyButtonFeedback(page,queue,'vault-disabled-submit',motion,{disabled:true});
      await file.fill('https://example.test/test.epub');
      await verifyButtonFeedback(page,queue,'vault-submit',motion);
      await file.clear();
      await swap('vault','direct-watch',rail(vault,'Movies & TV'),false);
      const watch=area(page,'direct-watch');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default 1 addon/}).click();
      const hub=watch.locator('[data-ui="watch-hub-picker"]');
      const standalone=hub.locator('[data-watch-destination="standalone"]');
      const anime=hub.locator('[data-watch-destination="anime"]');
      await standalone.click();
      await anime.click();
      await standalone.click();
      assert.equal(await standalone.getAttribute('aria-pressed'),'true');
      assert.equal(await hub.locator('[data-watch-destination][aria-pressed="true"]').count(),1,'rapid changes select a single destination immediately');
      const check=tile=>tile.locator('.tsugi-watch-destination-check svg').evaluate(async node=>{
        await new Promise(resolve=>requestAnimationFrame(resolve));
        await Promise.all(node.getAnimations().map(animation=>animation.finished.catch(()=>{})));
        const css=getComputedStyle(node);
        return {opacity:Number(css.opacity),duration:css.transitionDuration};
      });
      const chosen=await check(standalone);
      assert.equal(chosen.opacity,1,'last-selected indicator is visible after the transition');
      assert.equal((await check(anime)).opacity,0,'no stale indicator survives repeated changes');
      assert.equal(chosen.duration==='0s',motion==='reduce','only normal motion gives the check a transition');
      await hub.getByRole('button',{name:'Continue',exact:true}).click();
      await assertSameRail(watch,'Movies collapsed');
      const expandRail=rail(watch,'Expand sidebar');
      const assertWatchFooter=async(toggle)=>{
        const footer=await toggle.evaluate(node=>{
          const rail=node.closest('[data-ui="tsugi-desktop-rail"]'), dock=rail.querySelector('.tsugi-rail-media');
          const actions=rail.querySelector('[data-ui="tsugi-shared-rail-footer"]');
          const update=rail.querySelector('[data-ui="tsugi-release-shortcut"]');
          const settings=node.previousElementSibling;
          const control=node.getBoundingClientRect(),dockBox=dock.getBoundingClientRect(),settingsBox=settings.getBoundingClientRect();
          return {width:control.width,height:control.height,glyph:node.querySelector('svg').getBoundingClientRect().width,
            last:actions.lastElementChild===node,ordered:dockBox.bottom<=settingsBox.top&&settingsBox.bottom<=control.top,
            updatesBeforeDock:!!(update?.compareDocumentPosition(dock)&Node.DOCUMENT_POSITION_FOLLOWING),
            visible:control.top>=0&&control.bottom<=innerHeight,noMark:!rail.querySelector('[data-ui=tsugi-pictorial-mark]')};
        });
        assert.deepEqual(footer,{width:32,height:32,glyph:15,last:true,ordered:true,updatesBeforeDock:true,visible:true,noMark:true},
          'Watch keeps the small collapse control last without moving or masking the shared dock');
      };
      await assertWatchFooter(expandRail);
      await shot('watch-collapsed');
      await expandRail.press('Enter');
      const collapseRail=rail(watch,'Collapse sidebar');
      await collapseRail.waitFor();
      await assertSameRail(watch,'Movies expanded');
      await assertWatchFooter(collapseRail);
      await shot('watch-expanded');
      await collapseRail.press('Enter');
      await expandRail.waitFor();
      await assertSameRail(watch,'Movies recollapsed');
      const history=watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Watch history',exact:true});
      await history.press('Enter');
      await watch.locator('[data-ui="watch-history"]').getByText('No Watch history for this profile.',{exact:true}).waitFor();
      await shot('watch-history-empty');
      if(width>900){
        await rail(watch,'Settings').click();
        await verifyButtonFeedback(page,watch.locator('[data-ui="watch-settings-navigation"]').getByRole('button',{name:'Playback',exact:true}),'watch-settings-link',motion,{scale:false});
      }
      await swap('direct-watch','desktop-landing',rail(watch,'All media'),true);
      const discovery=home.locator('.tsugi-world-discovery');
      const bannerArt=await discovery.evaluate(async banner=>{
        const art=new Image();art.src='/design/launch/vault-archive.webp';await art.decode();
        return {paint:getComputedStyle(banner,'::before').backgroundImage,wide:art.naturalWidth>art.naturalHeight*2};
      });
      assert.ok(bannerArt.wide&&bannerArt.paint.includes('/design/launch/vault-archive.webp'),'Home renders the dedicated wide Vault illustration');
      await discovery.getByRole('button',{name:'Manage downloads',exact:true}).click();
      await area(page,'vault').waitFor();
      assert.deepEqual(errors,[],'no renderer errors across workspace changes');
    }finally{await context.close();}
  }
  console.log('PASS: rendered hover/press/reduced-motion feedback on each workspace; frame-by-frame desktop workspace swaps, keyboard focus, Settings dismissal, Vault intake and empty History at wide and compact sizes, including rapid compact normal-motion swaps and the inert paint canary.');
}
