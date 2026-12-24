import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { assertFlatDetailBack, assertFlatHeroIcons as checkHeroGlyphs } from './flat-hero-icon-check.mjs';

async function assertFlatHeroIcons(page,hero,{exercise=false}={}){
  const icons=hero.locator('.tsugi-watch-featured-actions > button:is(.watch-heart,.watch-options)');
  await icons.nth(1).waitFor();
  assert.equal(await icons.count(),2);
  const read=()=>icons.evaluateAll(nodes=>nodes.map(node=>{
    const s=getComputedStyle(node),b=node.getBoundingClientRect(),g=node.querySelector('svg').getBoundingClientRect();
    return {bg:s.backgroundColor,image:s.backgroundImage,border:parseFloat(s.borderTopWidth),blur:s.backdropFilter,shadow:s.boxShadow,
      width:b.width,height:b.height,center:Math.max(Math.abs(b.left+b.right-g.left-g.right),Math.abs(b.top+b.bottom-g.top-g.bottom))/2,
      focus:node.matches(':focus-visible'),outline:parseFloat(s.outlineWidth)};
  }));
  const flat=rows=>assert.ok(rows.every(r=>r.bg==='rgba(0, 0, 0, 0)'&&r.image==='none'&&r.border===0&&r.blur==='none'&&r.shadow==='none'&&r.width>=43.99&&r.height>=43.99&&r.center<1),'Hero icon-only actions are flat, centered 44px targets: '+JSON.stringify(rows));
  await page.mouse.move(0,0);
  flat(await read());
  if(exercise){
    const heart=icons.first(),more=icons.last();
    await heart.hover();flat(await read());
    await more.hover();flat(await read());
    const before=await heart.getAttribute('aria-pressed');
    await heart.click();await heart.and(hero.locator('[aria-pressed="'+(before==='true'?'false':'true')+'"]')).waitFor();
    await heart.click();await heart.and(hero.locator('[aria-pressed="'+before+'"]')).waitFor();
    await more.click();await hero.locator('.watch-hero-menu:popover-open').waitFor();
    await page.keyboard.press('Escape');await hero.locator('.watch-hero-menu:popover-open').waitFor({state:'hidden'});
    await heart.focus();await page.keyboard.press('Tab');
    const focused=await read();flat(focused);
    assert.ok(focused[1].focus&&focused[1].outline>=2,'More retains a visible keyboard focus cue');
    await page.mouse.move(0,0);await more.blur();
  }
}

async function assertFallbackHeadlineFits(hero,{wide=false}={}){
  const heading=hero.locator('[data-hero-title-state="text"][aria-label="Fixture franchise sequel"]');
  await heading.waitFor();
  const metrics=await heading.evaluate(node=>{
    const text=node.querySelector('span').firstChild;
    const rightEdge=node.closest('[data-ui="hero"]').getBoundingClientRect().right;
    const headingRect=node.getBoundingClientRect();
    const controls=node.parentElement.querySelector('.tsugi-watch-featured-actions').getBoundingClientRect();
    const nav=node.closest('[data-ui="hero"]').querySelector('[data-ui="watch-featured-nav"]').getBoundingClientRect();
    function measure(start,end){
      const range=document.createRange();range.setStart(text,start);range.setEnd(text,end);
      return [...range.getClientRects()].filter(rect=>rect.width>0).map(rect=>({left:rect.left,right:rect.right}));
    }
    const title=text.data;
    const words=[...title.matchAll(/\S+/g)].map(word=>({word:word[0],parts:measure(word.index,word.index+word[0].length)}));
    let extreme;
    try{
      text.data='Interstellar'.repeat(8);
      extreme=measure(0,text.length);
    }finally{text.data=title;}
    return {fontSize:parseFloat(getComputedStyle(node).fontSize),left:headingRect.left,right:rightEdge,
      maxWidth:getComputedStyle(node.parentElement).maxWidth,actionGap:controls.top-headingRect.bottom,
      actionAxis:Math.abs(controls.left-headingRect.left),navGap:nav.left-headingRect.right,words,extreme};
  });
  assert.equal(metrics.fontSize,wide?104:45,'keep the approved headline type scale');
  assert.ok(wide?metrics.maxWidth.includes('560px'):metrics.maxWidth==='100%','only wide text headings get an expanded copy measure: '+metrics.maxWidth);
  assert.ok(metrics.words.every(({parts})=>parts.length===1),'ordinary title words must not split: '+JSON.stringify(metrics.words));
  assert.ok(metrics.actionGap>=0&&metrics.actionAxis<2&&(!wide||metrics.navGap>=24),'headline stays clear of actions and navigation: '+JSON.stringify(metrics));
  assert.ok(metrics.extreme.length>1&&[...metrics.words.flatMap(({parts})=>parts),...metrics.extreme].every(part=>part.left>=metrics.left-2&&part.right<=metrics.right+1),
    'overlong unbroken words still wrap without escaping the hero: '+JSON.stringify(metrics));
  return metrics;
}

async function assertHeroAmbient(page,hero,wide){
  const ambient=hero.locator('.tsugi-home-hero-ambient');
  const metrics=await ambient.evaluate(node=>{
    const rect=node.getBoundingClientRect();
    const frame=node.parentElement;
    const hero=frame.parentElement;
    const board=hero.closest('.tsugi-watch-board');
    const target=board.querySelector('[data-collection-group="streaming-services"] .tsugi-home-collection-carousel').getBoundingClientRect();
    const front=hero.querySelector('[data-hero-frame="front"]');
    const box=hero.getBoundingClientRect();
    const sharp=front.getBoundingClientRect();
    const style=getComputedStyle(node),art=getComputedStyle(node,'::before');
    return {start:rect.top-box.bottom,end:rect.bottom-target.bottom,span:rect.height,
      pointer:style.pointerEvents,backdrop:style.backdropFilter,filter:art.filter,mask:style.maskImage,
      sameArtwork:art.backgroundImage.includes(front.currentSrc)&&art.backgroundPosition===getComputedStyle(front).objectPosition,
      sharedBottom:Math.abs(sharp.bottom-rect.bottom),sameWidth:Math.abs(rect.width-sharp.width),
      seam:Math.round(box.bottom),sampleStart:Math.round(box.left+box.width*.52),sampleEnd:Math.round(box.right-40)};
  });
  assert.equal(metrics.start,-115,'the two treatments overlap across the former join');
  assert.ok(Math.abs(metrics.end)<=1,'ambient fade ends at measured Streaming Services edge: '+JSON.stringify(metrics));
  assert.ok(metrics.span>200&&metrics.span<=(wide?1195:875),'ambient only paints the first shelves');
  assert.equal(metrics.pointer,'none');
  assert.equal(metrics.backdrop,'none');
  assert.equal(metrics.filter,'blur(16px)');
  assert.match(metrics.mask,/^linear-gradient.*240px/,'no abrupt change where the sharp hero ends');
  assert.ok(metrics.sameArtwork&&metrics.sharedBottom<1&&metrics.sameWidth<1,'sharp and blurred layers share source and pixel alignment');
  // Examine actual painted rows, not just CSS. Use the clear artwork at the
  // right of the page, excluding the title, controls and first shelf.
  const pixels=await page.screenshot({animations:'disabled',scale:'css'});
  const seamJump=await page.evaluate(async ({pixels,y,left,right})=>{
    const img=new Image();img.src='data:image/png;base64,'+pixels;await img.decode();
    const canvas=Object.assign(document.createElement('canvas'),{width:img.width,height:img.height});
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
    const width=right-left;
    const area=ctx.getImageData(left,y-8,width,17).data;
    const levels=[];
    for(let row=1;row<17;row++){
      let total=0;
      for(let x=0;x<width;x++)for(let c=0;c<3;c++){
        const i=(row*width+x)*4+c;
        total+=Math.abs(area[i]-area[i-width*4]);
      }
      levels.push(total/(width*3));
    }
    return Math.max(...levels);
  },{pixels:pixels.toString('base64'),y:metrics.seam,left:metrics.sampleStart,right:metrics.sampleEnd});
  assert.ok(seamJump<6,'no abrupt one-pixel color jump at the hero join (0–255): '+seamJump);
  assert.equal(await hero.locator('.watch-kicker').count(),0,'duplicate Featured label is removed');
  assert.equal(await hero.locator('.tsugi-home-hero-title[data-hero-title-state="text"]>span').evaluate(node=>getComputedStyle(node).backgroundClip),'text');
  await page.emulateMedia({forcedColors:'active'});
  assert.equal(await ambient.isVisible(),false,'ambient treatment does not compete with high contrast colors');
  await page.emulateMedia({forcedColors:'none'});
  return {...metrics,seamJump};
}

export async function verifyWatchHeroHandoffBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'no-preference'});
  page.setDefaultTimeout(11000);
  const art=await Promise.all(['hero-train','hero-neon'].map(name=>readFile(new URL('../public/design/shared/'+name+'.webp',import.meta.url))));
  let release,request,releaseLogo,requestLogo;
  const logoRequested=new Promise(resolve=>{requestLogo=resolve;});
  const logoGate=new Promise(resolve=>{releaseLogo=resolve;});
  const waiting=new Promise(resolve=>{request=resolve;});
  const gate=new Promise(resolve=>{release=resolve;});
  try {
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname!=='image.tmdb.org')return route.abort();
      if(url.pathname.endsWith('/fixture-series-logo.png')){
        requestLogo();
        await logoGate;
        return route.fulfill({contentType:'image/png',body:await readFile(new URL('./fixtures/watch-hero-title-logo.png',import.meta.url))});
      }
      if(url.pathname.includes('spotlight-90025')){
        request();
        await gate;
        return route.fulfill({contentType:'image/webp',body:art[1]});
      }
      return route.fulfill({contentType:'image/webp',body:art[0]});
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const fixture=window.__stremioFixture;
      fixture.boardFixture=true;
      fixture.holdTitleIds=['tmdb:tv:90025','tmdb:movie:90060'];
      fixture.heldTitleResults=[];
      fixture.heroTitleLogos={
        'tmdb:tv:90025':'https://image.tmdb.org/t/p/w500/fixture-series-logo.png',
        'tmdb:movie:90060':'https://image.tmdb.org/t/p/w500/too-late-logo.png',
      };
      fixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      fixture.profiles[0].history=[
        ['tt90008','Fixture franchise sequel','movie','tt90008',null],
        ['tt90002','Fixture anime series','series','tt90002:1:1','Episode one'],
        ['tt90001','Fixture cinema film','movie','tt90001',null],
      ].map(([itemId,title,mediaType,videoId,episodeTitle])=>({updatedAt:Date.now(),progress:{mediaType,itemId,videoId,
        title,episodeTitle,positionMs:45000,durationMs:120000,completed:false}}));
      localStorage.setItem('tsugi.landscape.local-only','true');
    }.toString()+')();'});
    await page.goto(origin);
    await page.locator('.tsugi-world-card[data-world="video"]').click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const hero=watch.locator('[data-ui="hero"]');
    await hero.getByRole('button',{name:'Show Fixture franchise sequel',exact:true}).click();
    const selector=stage=>hero.locator('[data-hero-frame="'+stage+'"]');
    await page.waitForFunction(()=>{const img=document.querySelector('[data-hero-frame=front]');return !!img?.naturalWidth&&getComputedStyle(img).opacity==='1';});
    await watch.locator('[data-home-resume] [data-ui="wide-card"]').first().waitFor();
    await assertFallbackHeadlineFits(hero,{wide:true});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-home-fallback-title-2048.png'),animations:'disabled'});
    console.log('Hero ambient desktop:',await assertHeroAmbient(page,hero,true));
    const firstSource=await selector('front').evaluate(image=>image.currentSrc);
    await hero.getByRole('button',{name:'Show Related fixture series',exact:true}).click();
    const heroTitle=hero.getByRole('heading',{name:'Related fixture series',exact:true});
    await page.waitForFunction(()=>window.__stremioFixture.heldTitleResults.length>0);
    assert.equal(await heroTitle.getAttribute('data-hero-title-state'),'pending');
    assert.equal(await heroTitle.innerText(),'','the fallback type is not painted while metadata is pending');
    await page.evaluate(()=>window.__stremioFixture.heldTitleResults.splice(0).forEach(send=>send()));
    await Promise.race([logoRequested,new Promise((_,reject)=>setTimeout(()=>reject(new Error('Hero logo was not requested')),8000).unref())]);
    assert.equal(await heroTitle.getAttribute('data-hero-title-state'),'pending');
    assert.equal(await heroTitle.innerText(),'');
    assert.equal(await heroTitle.locator('img').evaluate(img=>getComputedStyle(img).visibility),'hidden');
    releaseLogo();
    await page.waitForFunction(()=>document.querySelector('[data-hero-title-state=logo] img')?.naturalWidth>0);
    assert.equal(await heroTitle.innerText(),'','decoded logo is the only visible title treatment');
    assert.ok(await heroTitle.locator('img').evaluate(img=>{
      const copy=img.closest('.tsugi-watch-featured-copy');
      return Math.abs(img.getBoundingClientRect().width-340)<1&&getComputedStyle(copy).maxWidth.includes('530px');
    }),'a real logo retains its own width and original copy measure');
    await Promise.race([waiting,new Promise((_,reject)=>setTimeout(()=>reject(new Error('New hero artwork was not requested')),8000).unref())]);
    assert.equal(await selector('front').evaluate(image=>image.currentSrc),firstSource);
    assert.equal(await selector('front').evaluate(image=>getComputedStyle(image).opacity),'1');
    assert.equal(await selector('pending').evaluate(image=>getComputedStyle(image).opacity),'0');
    release();
    await page.waitForFunction(previous=>[...document.querySelectorAll('[data-hero-frame]')].some(image=>
      image.dataset.heroFrame==='front'&&image.currentSrc!==previous&&
      image.getAnimations().some(animation=>animation.transitionProperty==='opacity')),firstSource);
    assert.equal(await selector('back').evaluate(image=>getComputedStyle(image).opacity),'1','old pixels underlie the fade');
    await selector('back').waitFor({state:'detached'});
    assert.notEqual(await selector('front').evaluate(image=>image.currentSrc),firstSource);

    assert.equal(await watch.getByRole('button',{name:'Motion',exact:true}).count(),0);
    assert.equal(await watch.locator('[data-ui="watch-home-controls"]').count(),0,'no duplicate toolbar between hero and shelves');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-home-2048.png'),animations:'disabled'});
    // Interrupted transitions may cancel without transitionend. A retained,
    // fully opaque old frame must not reappear after changing motion settings.
    await hero.getByRole('button',{name:'Show Fixture franchise sequel',exact:true}).click();
    await page.waitForFunction(src=>{
      const img=document.querySelector('[data-hero-frame="front"]');
      return img?.currentSrc===src&&!!document.querySelector('[data-hero-frame="back"]')&&img.getAnimations().some(animation=>animation.transitionProperty==='opacity');
    },firstSource);
    await page.emulateMedia({reducedMotion:'reduce'});
    await selector('back').waitFor({state:'detached'});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await hero.getByRole('button',{name:'Pause featured rotation',exact:true}).waitFor();
    assert.equal(await selector('front').evaluate(image=>image.currentSrc),firstSource);
    assert.equal(await selector('back').count(),0,'an interrupted crossfade does not retain a stale full-size backdrop');

    // Also model abrupt compositor cancellation without a motion-preference
    // change. Safari/WebView may omit transitionend when a parent is hidden.
    await hero.getByRole('button',{name:'Show Related fixture series',exact:true}).click();
    await page.waitForFunction(src=>{
      const img=document.querySelector('[data-hero-frame="front"]');
      return img?.currentSrc!==src&&!!document.querySelector('[data-hero-frame="back"]')&&img?.getAnimations().some(animation=>animation.transitionProperty==='opacity');
    },firstSource);
    const cancelCrossfade=await page.addStyleTag({content:'.tsugi-home-featured [data-hero-frame="front"]{transition:none!important}'});
    await selector('back').waitFor({state:'detached',timeout:1600});
    await cancelCrossfade.evaluate(style=>style.remove());
    assert.notEqual(await selector('front').evaluate(image=>image.currentSrc),firstSource);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-hero-interrupted-2048.png'),animations:'disabled'});
    console.log('PASS: cancelled Movies Home crossfade releases its outgoing frame, with and without a motion-preference change.');
    await watch.getByRole('button',{name:'Appearance',exact:true}).click();
    const settings=watch.getByRole('dialog',{name:'Theme & appearance',exact:true});
    assert.equal(await settings.getByRole('button',{name:'Motion',exact:true}).count(),0);
    const cardStyle=settings.getByRole('group',{name:'Row card style'});
    await cardStyle.getByRole('button',{name:'TV',exact:true}).click();
    assert.equal(await cardStyle.getByRole('button',{name:'TV',exact:true}).getAttribute('aria-pressed'),'true');
    assert.ok(await cardStyle.locator('.glide').evaluate(node=>getComputedStyle(node).transitionProperty.includes('left')));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-appearance-2048.png'),animations:'disabled'});
    await cardStyle.getByRole('button',{name:'Poster',exact:true}).click();
    await page.keyboard.press('Escape');
    await settings.waitFor({state:'hidden'});
    const anime=watch.getByRole('button',{name:'Anime Hub',exact:true}).locator('[data-rail-glyph=anime]');
    assert.equal(await anime.getAttribute('stroke-width'),'1.75');
    assert.equal(await anime.getAttribute('data-tsugi-icon'),'ToriiGate');
    const home=watch.getByRole('button',{name:'Home',exact:true}).locator('[data-rail-glyph=home]');
    assert.equal(await home.getAttribute('data-tsugi-icon'),'WelcomeMat');
    assert.equal(await home.getAttribute('stroke-width'),'1.75');
    const rail=watch.locator('[data-ui="tsugi-desktop-rail"][data-area="video"]');
    await rail.getByRole('button',{name:'Expand sidebar',exact:true}).press('Enter');
    await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-desktop-rail"][data-area="video"]').getBoundingClientRect().width-(innerWidth<=760?Math.min(221,innerWidth*.52):innerWidth<=1300?232:270))<1);
    assert.equal(await anime.getAttribute('data-tsugi-icon'),'ToriiGate','expanded rail retains the Japanese outline');
    assert.equal(await home.getAttribute('data-tsugi-icon'),'WelcomeMat','expanded rail retains the welcome mat');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-icons-expanded.png'),animations:'disabled'});
    await rail.getByRole('button',{name:'Collapse sidebar',exact:true}).press('Enter');
    await page.waitForFunction(()=>Math.abs(document.querySelector('[data-ui="tsugi-desktop-rail"][data-area="video"]').getBoundingClientRect().width-72)<1);

    await hero.getByRole('button',{name:'Show Spotlight movie three',exact:true}).click();
    const slowTitle=hero.getByRole('heading',{name:'Spotlight movie three',exact:true});
    await page.waitForFunction(()=>document.querySelector('[data-hero-title-state=text]')?.getAttribute('aria-label')==='Spotlight movie three');
    await page.evaluate(()=>window.__stremioFixture.heldTitleResults.splice(0).forEach(send=>send()));
    await hero.getByText('Late details received.',{exact:true}).waitFor();
    assert.equal(await slowTitle.getAttribute('data-hero-title-state'),'text');
    assert.equal(await slowTitle.locator('img').count(),0,'an extremely late logo cannot replace a settled fallback');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:440,height:800});
    await hero.getByRole('button',{name:'Show Fixture franchise sequel',exact:true}).click();
    await page.waitForFunction(src=>{const img=document.querySelector('[data-hero-frame=front]');return !!img?.naturalWidth&&img.currentSrc===src;},firstSource);
    assert.equal(await selector('front').evaluate(image=>getComputedStyle(image).transitionDuration),'0s');
    assert.equal(await selector('back').count(),0);
    await assertFallbackHeadlineFits(hero);
    await assertFlatHeroIcons(page,hero);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'movies-home-440.png'),animations:'disabled'});
    console.log('Hero ambient compact:',await assertHeroAmbient(page,hero,false));
    if(screenshotDir) {
      const firstGroup=watch.locator('[data-collection-group="discover-collections"]');
      await firstGroup.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      await page.screenshot({path:join(screenshotDir,'movies-home-shelves-440.png'),animations:'disabled'});
      await page.setViewportSize({width:2048,height:1124});
      await watch.locator('[data-home-resume]').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      await page.screenshot({path:join(screenshotDir,'movies-home-shelves-2048.png'),animations:'disabled'});
      await page.setViewportSize({width:2048,height:1880});
      await hero.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      await page.screenshot({path:join(screenshotDir,'movies-home-single-scene.png'),animations:'disabled'});

    }
    console.log('PASS: Movies retains the previous frame during a delayed backdrop load, fades decoded artwork, honors reduced motion, and shows either the settled logo or text without a fallback flash.');
    // Run the independently requested icon interactions after the timing-
    // sensitive handoff checks so resizing/clicking cannot change their setup.
    for(const [width,height] of [[1207,787],[2560,1440],[440,900]]){
      await page.setViewportSize({width,height});
      await hero.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      await assertFlatHeroIcons(page,hero,{exercise:width===1207});
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`movies-home-flat-icons-${width}.png`),animations:'disabled'});
    }
    console.log('PASS: both Movies Home hero icons are flat, aligned 44px targets at 1207, 2560 and 440; favourite toggles, More opens/closes, and focus remains visible.');
    await page.evaluate(()=>{window.__stremioFixture.holdTitleIds=[];});
    await page.setViewportSize({width:1207,height:787});
    await hero.getByRole('button',{name:'More options',exact:true}).click();
    await hero.locator('.watch-hero-menu:popover-open').getByRole('button',{name:'View title',exact:true}).click();
    const detail=watch.locator('[data-ui="watch-detail-hero"]');
    const detailMore=detail.getByRole('button',{name:'More title actions',exact:true});
    await detailMore.waitFor();
    for(const [width,height] of [[1207,787],[440,900]]){
      await page.setViewportSize({width,height});
      await checkHeroGlyphs(detailMore,'Watch title detail '+width);
      const back=watch.getByRole('button',{name:'Close title',exact:true});
      await assertFlatDetailBack(back,'Watch top-left '+width);
      const backGeometry=await back.evaluate(node=>{
        const b=node.getBoundingClientRect(),h=node.parentElement.querySelector('p').getBoundingClientRect(),copy=document.querySelector('[data-ui="watch-detail-hero"] .tsugi-watch-title-copy').getBoundingClientRect();
        return {top:b.top,bottom:b.bottom,headingTop:h.top,copyTop:copy.top,axis:Math.abs(b.x+b.width/2-h.x)};
      });
      assert.ok(backGeometry.top>=36&&backGeometry.bottom<=backGeometry.headingTop+1&&backGeometry.bottom<=backGeometry.copyTop&&backGeometry.axis<=14,'back is above the header and clear of drag strip: '+JSON.stringify(backGeometry));

      await page.mouse.move(0,0);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-detail-flat-icon-'+width+'.png'),animations:'disabled'});
    }
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await detail.waitFor({state:'hidden'});
    await hero.waitFor({state:'visible'});


  }catch(error){console.error((await page.locator('body').innerText({timeout:2000}).catch(()=>'')).slice(0,1800));throw error;}finally{release();releaseLogo();await page.close();}
}
