import { assertFlatHeroIcons } from './flat-hero-icon-check.mjs';
import { chooseAnimeSection, assertAnimeMoreMenu } from './anime-navigation-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { verifyWatchBrowseHero } from './watch-browse-hero-check.mjs';

export async function verifyAnimeFeaturedBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'no-preference'});
  page.setDefaultTimeout(18000);
  const seasonRequests=[];
  let hasSeason=true;
  const proofOnly=process.env.TSUGI_ANIME_ILLUSTRATED_PROOF_ONLY==='1';
  let visualProof=proofOnly;
  const artById=new Map();
  const titles=Array.from({length:15},(_,index)=>({mal_id:56000+index,title:`Seasonal fixture ${index+1}`,type:'TV',year:2026,season:'fall',
    rating:'PG-13 - Teens 13 or older',airing:true,score:8.5,genres:[{name:'Fantasy'}],synopsis:'Reference catalogue synopsis.',
    images:{jpg:{image_url:`https://cdn.myanimelist.net/images/anime/7/${56000+index}.jpg`}}}));
  const base=titles[0];
  try{
    await page.clock.install();
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"video"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"anime"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      window.__animeFixtureHidden=false;
      window.__animeSeasonStarts=0;
      window.__animeRotationSchedules=0;
      const schedule=window.setTimeout.bind(window);
      window.setTimeout=(task,delay,...args)=>{
        if(delay===6000)window.__animeRotationSchedules++;
        return schedule(task,delay,...args);
      };
      const fetchFixture=window.fetch.bind(window);
      window.fetch=(input,init)=>{
        const url=new URL(input instanceof Request?input.url:input,location.href);
        if(url.hostname==='api.tenrai.org'&&url.pathname.endsWith('/seasons/now'))window.__animeSeasonStarts++;
        return fetchFixture(input,init);
      };
      Object.defineProperty(document,'hidden',{configurable:true,get:()=>window.__animeFixtureHidden});
    `});
    await page.route('**/*',async route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tenrai.org'){
        const seasonal=url.pathname.endsWith('/seasons/now');
        if(seasonal)seasonRequests.push(url.search);
        const fillers=[{...base,mal_id:56900,title:'Completed fixture',airing:false},{...base,mal_id:56901,title:'Unknown status fixture',airing:undefined},{...base,mal_id:56902,title:'Out of scope fixture',rating:'Rx - Hentai'}];
        const popular=url.searchParams.get('filter')==='bypopularity';
        const upcoming=url.pathname.endsWith('/seasons/upcoming');
        const genre=url.searchParams.get('genres');
        const variant=(id,title,genre)=>({...base,mal_id:id,title,genres:[{name:genre}],airing:false,images:{jpg:{image_url:`https://cdn.myanimelist.net/images/anime/7/${id}.jpg`}}});
        const film=url.searchParams.get('type')==='movie';
        const proofItem=(id,title,genre,art,type='TV')=>{
          artById.set(id,art);
          return {...variant(id,title+' · fixture',genre),type};
        };
        const proofPopular=()=>[
          proofItem(57500,'Night Courier','Action','anime/art-neon.webp'),
          proofItem(56501,'Red Shrine','Fantasy','anime/art-torii.webp'),
          proofItem(56502,'Kingdom Beyond','Adventure','stories/themes/kingdom-building.webp'),
          proofItem(56503,'Last Bell','Drama','watch/desk-anime.webp'),
          proofItem(56504,'The Gate','Mystery','stories/themes/system-progression.webp')
        ];
        const proofUpcoming=()=>[
          proofItem(57600,'Midnight Express','Drama','anime/art-train.webp'),
          proofItem(56601,'Lost City','Adventure','stories/themes/reincarnation.webp'),
          proofItem(56602,'Summer Passage','Fantasy','stories/themes/apocalypse.webp'),
          proofItem(56603,'The Red Tide','Action','anime/hero-kagezora.webp'),
          proofItem(56604,'After Sunset','Drama','watch/desk-anime.webp')
        ];
        const proofFilm=()=>[
          proofItem(56400,'Paper Lanterns','Fantasy','anime/art-torii.webp','Movie'),
          proofItem(56401,'The Crossing','Drama','stories/themes/apocalypse.webp','Movie'),
          proofItem(56402,'High Castle','Fantasy','stories/themes/system-progression.webp','Movie'),
          proofItem(56403,'Quiet Morning','Drama','stories/themes/reincarnation.webp','Movie'),
          proofItem(56404,'Ancient Horizon','Adventure','stories/themes/stone-age.webp','Movie')
        ];
        const proofGenre=()=>[
          proofItem(56801,'The Hidden Stair','Mystery','stories/themes/system-progression.webp'),
          proofItem(56802,'Under the Red Moon','Mystery','anime/hero-kagezora.webp'),
          proofItem(56803,'Untold Journey','Mystery','stories/themes/reincarnation.webp'),
          proofItem(56804,'The Dark Shrine','Mystery','anime/art-torii.webp')
        ];
        const proofSeason=()=>titles.map((item,index)=>({...item,mal_id:57000+index,images:{jpg:{image_url:`https://cdn.myanimelist.net/images/anime/7/${57000+index}.jpg`}}}));
        const data=!hasSeason?[]:seasonal?(visualProof?proofSeason():[...titles,base,...fillers]):popular?(visualProof?proofPopular():[variant(56500,'Popular fixture','Action')]):upcoming?(visualProof?proofUpcoming():[variant(56600,'Upcoming fixture','Drama')]):film&&visualProof?proofFilm():genre==='2'?[variant(56710,'Adventure fixture','Adventure')]:genre==='4'?[variant(56700,'Comedy fixture','Comedy')]:genre==='7'?[variant(56800,'Mystery fixture','Mystery'),...(visualProof?proofGenre():[])]:[];
        return route.fulfill({headers,json:{data,pagination:{has_next_page:seasonal&&hasSeason}}});
      }
      if(url.hostname==='cdn.myanimelist.net'){
        const id=Number(url.pathname.match(/(\d+)\.jpg$/)?.[1]??0);
        const seasonArt=['anime/hero-kagezora.webp','anime/art-train.webp','anime/art-neon.webp','anime/art-torii.webp'];
        const previewArt=visualProof&&(artById.get(id)??(id>=57000&&id<57015?seasonArt[(id-57000)%seasonArt.length]:id===56700?'anime/art-train.webp':id===56800?'anime/art-neon.webp':undefined));
        if(previewArt)return route.fulfill({headers,contentType:'image/webp',body:await readFile(new URL('../public/design/'+previewArt,import.meta.url))});
        const color=id%360;
        return route.fulfill({headers,contentType:'image/svg+xml',body:`<svg xmlns="http://www.w3.org/2000/svg" width="400" height="600"><rect width="400" height="600" fill="hsl(${color},38%,33%)"/><circle cx="300" cy="150" r="120" fill="#dfb38c"/><path d="M0 500 190 190 400 420V600H0Z" fill="#16171c"/></svg>`});
      }
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const hero=page.locator('.tsugi-anime-hero[data-feature-id]');
    const current=()=>hero.getAttribute('data-feature-id');
    const rotationGeneration=()=>page.evaluate(()=>window.__animeRotationSchedules);
    const finishRotation=async(generation,id)=>{
      // Wait for React to register its new timer before advancing fake time.
      // In a busy Chromium run, dispatching an event doesn't flush effects.
      await page.waitForFunction(previous=>window.__animeRotationSchedules>previous,generation,{timeout:3500});
      await page.clock.runFor(6100);
      await page.waitForFunction(expected=>document.querySelector('.tsugi-anime-hero')?.getAttribute('data-feature-id')===expected,id,{timeout:2000});
    };
    const currentHeading=()=>hero.getByRole('heading');
    const next=hero.getByRole('button',{name:'Next featured title',exact:true});
    const previous=hero.getByRole('button',{name:'Previous featured title',exact:true});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    const blurTrigger=hero.getByRole('button',{name:'Background blur',exact:true});
    const blurStrip=page.getByRole('dialog',{name:'Background blur',exact:true});
    const openBlur=async()=>{await blurTrigger.click();await blurStrip.waitFor();};
    const closeBlur=async()=>{await heroBlur.press('Escape');await blurStrip.waitFor({state:'hidden'});};
    const heroBlur=blurStrip.getByRole('slider',{name:'Background blur',exact:true});
    const auto=blurStrip.getByRole('button',{name:'Auto background blur',exact:true});
    const artworkFilter=()=>hero.locator('.tsugi-anime-title-art').evaluate(el=>getComputedStyle(el).filter);
    if(!proofOnly){
    const poster=hero.locator('.tsugi-anime-feature-poster img[src]');
    await poster.waitFor();
    await verifyWatchBrowseHero({page,artSelector:'.tsugi-anime-hero',screenshotDir,tag:'anime'});
    for(const [width,height] of [[2048,1152],[390,850]]){
      await page.setViewportSize({width,height});
      const geometry=await hero.evaluate(el=>{
        const nav=el.parentElement.querySelector('.tsugi-anime-nav'),tabs=nav.querySelector('.tsugi-beui-track');
        const controls=[...el.querySelectorAll('.tsugi-anime-hero-tools button')].map(button=>{const b=button.getBoundingClientRect();return {w:b.width,h:b.height,y:b.y+b.height/2,hit:button.contains(document.elementFromPoint(b.x+b.width/2,b.y+b.height/2))};});
        return {nav:getComputedStyle(nav).backgroundColor,track:getComputedStyle(tabs).backgroundColor,controls};
      });
      const expected=width<=760?44:34;
      assert.ok(geometry.nav==='rgba(0, 0, 0, 0)'&&geometry.track==='rgba(0, 0, 0, 0)'&&geometry.controls.length>=3&&geometry.controls.every(b=>Math.abs(b.w-expected)<=1&&Math.abs(b.h-expected)<=1&&Math.abs(b.y-geometry.controls[0].y)<=1&&b.hit),'annotated featured hero geometry '+width+': '+JSON.stringify(geometry));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-controls-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:940});
    const resizedInstant=await hero.evaluate(el=>{
      const rail=document.querySelector('.tsugi-watch-shared-rail');
      return {heroWidth:el.offsetWidth,railWidth:rail.getBoundingClientRect().width,
        targetRailWidth:parseFloat(getComputedStyle(rail).getPropertyValue('--tsugi-rail-width')),
        transitions:rail.getAnimations().map(a=>({property:a.transitionProperty,state:a.playState}))};
    });
    console.log('ANIME_BLUR_GEOMETRY immediately after resize '+JSON.stringify(resizedInstant));
    // Geometry captures can take longer than the carousel's rotation timer.
    // Return to the first slide through the real keyboard control before
    // testing the full wraparound sequence.
    await previous.focus();
    const counter=hero.locator('.tsugi-anime-hero-controls > span');
    const start=Number((await counter.textContent())?.split('/')[0]);
    assert.ok(start>=1&&start<=15);
    for(let i=1;i<start;i++)await previous.press('Enter');
    assert.match(await counter.textContent(),/^1\s*\/\s*15$/);
    const posterBefore=await poster.getAttribute('src');
    await blurTrigger.waitFor();
    assert.equal(await heroBlur.count(),0,'the slider is closed at rest');
    const heroSize=async(label)=>{
      // The responsive rail is animated (58px compact, 72px desktop).
      // Finish the actual layout transition before comparing dialog states;
      // otherwise the earlier viewport resize can be misread as a blur resize.
      const geometry=await hero.evaluate(async el=>{
        const rail=document.querySelector('.tsugi-watch-shared-rail');
        if(!rail)throw new Error('Anime rail is missing');
        await document.fonts.ready;
        let last='',stable=0,now;
        for(let frame=0;frame<180;frame++){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const box=el.getBoundingClientRect(),railBox=rail.getBoundingClientRect();
          now={width:el.offsetWidth,height:el.offsetHeight,left:box.left,right:box.right,
            railRight:railBox.right,railWidth:railBox.width,
            expectedRailWidth:parseFloat(getComputedStyle(rail).getPropertyValue('--tsugi-rail-width')),viewport:innerWidth};
          const animations=rail.getAnimations();
          for(let node=el;node;node=node.parentElement)animations.push(...node.getAnimations());
          const moving=animations.some(a=>a.playState==='running'&&Number.isFinite(a.effect?.getComputedTiming().endTime));
          const key=JSON.stringify(now);
          stable=!moving&&key===last?stable+1:0;last=key;
          if(stable>=3)return now;
        }
        throw new Error('Anime hero did not settle: '+JSON.stringify(now));
      });
      console.log('ANIME_BLUR_GEOMETRY '+label+' '+JSON.stringify(geometry));
      // A settled layout must still match the approved edge contract. Never
      // accept a permanent dialog-induced gap merely because animation ended.
      assert.ok(Math.abs(geometry.left-geometry.railRight)<=1&&Math.abs(geometry.right-geometry.viewport)<=8,
        'hero remains flush to the rail and window: '+JSON.stringify(geometry));
      assert.ok(Math.abs(geometry.railWidth-geometry.expectedRailWidth)<=1,
        'rail reaches its rendered target: '+JSON.stringify(geometry));
      return [geometry.width,geometry.height];
    };
    const initialHero=await heroSize('initial');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-blur-before-desktop.png'),animations:'allow'});
    await blurTrigger.press('Enter');
    await heroBlur.waitFor();
    await heroBlur.focus();
    // A dialog can lock the window scrollbar. Compare slider changes within
    // the same open state rather than treating that change as a resize by blur.
    const openHero=await heroSize('open');
    assert.equal(await auto.getAttribute('aria-pressed'),'true');
    assert.equal(await heroBlur.inputValue(),'12');
    assert.match(await artworkFilter(),/blur\(12px\)/,'automatic preserves the portrait fallback');
    await heroBlur.press('Home');
    assert.match(await artworkFilter(),/blur\(0px\)/,'the banner updates without leaving Overview');
    await heroBlur.press('ArrowRight');
    assert.equal(await heroBlur.inputValue(),'1','the native range advances in one-pixel steps');
    assert.match(await artworkFilter(),/blur\(1px\)/);
    await heroBlur.press('End');
    assert.match(await artworkFilter(),/blur\(20px\)/);
    assert.equal(await auto.getAttribute('aria-pressed'),'false');
    assert.equal(await poster.getAttribute('src'),posterBefore,'custom blur does not replace the poster');
    assert.equal(await poster.evaluate(el=>getComputedStyle(el).filter),'none','the poster stays sharp');
    assert.equal(await currentHeading().evaluate(el=>getComputedStyle(el).filter),'none','the title text stays sharp');
    await page.clock.runFor(6200);
    assert.equal(await poster.getAttribute('src'),posterBefore,'focused slider holds the title while adjusting the artwork');
    await auto.click();
    assert.match(await artworkFilter(),/blur\(12px\)/,'Auto restores the default immediately');
    const adjustedHero=await heroSize('adjusted');
    assert.equal(adjustedHero[0],openHero[0],'adjusting blur does not change the open hero width');
    assert.ok(Math.abs(adjustedHero[1]-openHero[1])<=1,'adjusting blur preserves hero height within rounding');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-blur-desktop.png'),animations:'disabled'});
    await closeBlur();
    // Radix restores focus on a deferred task after its focus scope unmounts.
    await page.clock.runFor(32);
    await page.waitForFunction(()=>document.activeElement?.classList.contains('tsugi-anime-blur-trigger'));
    assert.equal(await blurTrigger.evaluate(node=>document.activeElement===node),true,'Escape returns keyboard focus to the blur icon');
    const closedHero=await heroSize('closed');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-blur-closed-desktop.png'),animations:'allow'});
    assert.ok(Math.abs(closedHero[1]-initialHero[1])<=1,'closing the dialog preserves hero height within rounding');
    assert.ok(Math.abs(closedHero[0]-initialHero[0])<=8,'closing the dialog changes hero width by at most the 8px scrollbar: '+JSON.stringify({initialHero,closedHero}));
    assert.match(await hero.locator('.tsugi-anime-hero-controls').textContent(),/1\s*\/\s*15/,'the bounded season feed contributes all 15 confirmed titles, not four');
    const nav=hero.getByRole('group',{name:'Featured titles',exact:true});
    const first=await current();
    await previous.press('Enter');
    assert.match(await nav.textContent(),/15\s*\/\s*15/,'previous wraps to the last shuffled entry');
    await next.press('Enter');
    assert.equal(await current(),first,'next wraps back to the first shuffled entry');
    const visited=[first];
    for(let i=1;i<titles.length;i++){
      await next.press('Enter');
      visited.push(await current());
    }
    assert.deepEqual([...visited].sort(),titles.map(item=>`mal:${item.mal_id}`).sort(),'the complete deck visits each eligible title once');
    await next.press('Enter');
    assert.equal(await current(),first,'finishing the loop returns to the first tile');
    await page.clock.runFor(6200);
    assert.equal(await current(),first,'keyboard focus holds the selected title');
    const idleGeneration=await rotationGeneration();
    await page.mouse.move(2,2);
    await page.evaluate(()=>document.activeElement?.blur());
    await finishRotation(idleGeneration,visited[1]);
    assert.equal(await current(),visited[1],`a visible idle banner advances without input (first: ${first})`);
    await currentHeading().hover();
    await page.clock.runFor(6200);
    assert.equal(await current(),visited[1],'hovering the copy pauses the banner');
    const pause=hero.getByRole('button',{name:'Pause featured rotation',exact:true});
    await pause.click();
    const resume=hero.getByRole('button',{name:'Resume featured rotation',exact:true});
    await resume.waitFor();
    await page.mouse.move(2,2);
    await page.evaluate(()=>document.activeElement?.blur());
    await page.clock.runFor(6200);
    assert.equal(await current(),visited[1],'explicit pause survives pointer and focus leaving');
    const resumedGeneration=await rotationGeneration();
    // Keep the pointer outside the hero when testing keyboard resume. A
    // pointer click introduces a second hover transition while this fixture
    // is trying to isolate window visibility and focus.
    await resume.press('Enter');
    await pause.waitFor();
    await page.getByRole('navigation',{name:'Anime Hub sections'}).getByRole('button',{name:'Overview',exact:true})
      .evaluate(node=>node.focus({preventScroll:true}));
    assert.ok(await hero.evaluate(node=>!node.contains(document.activeElement)),'focus has left the player controls');
    await page.clock.runFor(64);
    await page.waitForFunction(previous=>window.__animeRotationSchedules>previous,resumedGeneration,{timeout:3500});
    await page.evaluate(()=>{window.__animeFixtureHidden=true;document.dispatchEvent(new Event('visibilitychange'));});
    await page.clock.runFor(6200);
    assert.equal(await current(),visited[1],'rotation suspends while the window is hidden');
    const visibleGeneration=await rotationGeneration();
    await page.evaluate(()=>{window.__animeFixtureHidden=false;document.dispatchEvent(new Event('visibilitychange'));});
    await finishRotation(visibleGeneration,visited[2]);
    assert.equal(await current(),visited[2],`returning to the visible window resumes with a fresh interval (previous: ${visited[1]})`);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-carousel-desktop.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:900});
    await page.waitForFunction(()=>{
      const nav=document.querySelector('[data-anime-overview]>.tsugi-anime-nav');
      const copy=document.querySelector('[data-anime-overview] .tsugi-anime-hero-copy');
      if(!nav||!copy)return false;
      const bottom=nav.getBoundingClientRect().bottom;
      return [...nav.querySelectorAll('button')].every(button=>button.getBoundingClientRect().bottom<=bottom+1)
        &&copy.getBoundingClientRect().top>=bottom;
    },undefined,{timeout:5000});
    assert.ok(await hero.locator('.tsugi-anime-hero-tools button').evaluateAll(nodes=>nodes.length===4&&nodes.every(node=>{
      const r=node.getBoundingClientRect();return r.width>=44&&r.height>=44&&r.left>=0&&r.right<=innerWidth;
    })),'all carousel controls stay reachable in a narrow window');
    const assertBlurGeometry=()=>hero.evaluate(el=>{
      const copy=el.querySelector('.tsugi-anime-hero-copy').getBoundingClientRect();
      const blur=el.querySelector('.tsugi-anime-blur-trigger').getBoundingClientRect();
      const carousel=el.querySelector('.tsugi-anime-hero-controls').getBoundingClientRect();
      const poster=el.querySelector('.tsugi-anime-feature-poster').getBoundingClientRect();
      const sameRow=Math.abs(blur.top+blur.height/2-carousel.top-carousel.height/2)<2;
      return blur.top>=copy.bottom&&blur.top>=poster.bottom&&blur.right<=innerWidth&&blur.left>=0
        &&Math.abs(blur.width-(innerWidth<=760?44:34))<=1&&Math.abs(blur.height-blur.width)<=1&&carousel.right<=innerWidth
        &&(!sameRow||carousel.right<=blur.left+1)&&(innerWidth<761||sameRow);
    });
    assert.ok(await assertBlurGeometry(),'the blur icon is clear of copy, carousel and poster at 390px');
    await assertFlatHeroIcons(hero.locator('.tsugi-anime-hero-tools button'),'Anime 390');
    await page.mouse.move(0,0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-carousel-compact.png'),animations:'disabled'});
    await openBlur();
    const cardBox=await blurStrip.boundingBox();
    assert.ok(cardBox&&cardBox.x>=0&&cardBox.x+cardBox.width<=390&&cardBox.y>=0&&cardBox.y+cardBox.height<=900,'the restored popover stays within the compact viewport');
    const rangeBox=await heroBlur.boundingBox();
    await page.mouse.click(rangeBox.x+rangeBox.width*0.23,rangeBox.y+rangeBox.height/2);
    const pointerBlur=Number(await heroBlur.inputValue());
    assert.ok(pointerBlur<12&&pointerBlur>0,'pointer interaction also changes blur on the banner');
    assert.match(await artworkFilter(),new RegExp(`blur\\(${pointerBlur}px\\)`));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-blur-compact.png'),animations:'disabled'});
    const tabs=page.getByRole('navigation',{name:'Anime Hub sections',exact:true});
    await chooseAnimeSection(tabs,'Seasonal');
    await hero.waitFor({state:'detached'});
    await blurStrip.waitFor({state:'detached'});
    await tabs.getByRole('button',{name:'Overview',exact:true}).click();
    await hero.waitFor();
    assert.notEqual(await current(),visited[2],'a fresh Overview visit avoids reopening on the title just shown');
    assert.equal(seasonRequests.length,1,'expanding, rotating and revisiting the hero reuse the cached season');
    assert.equal(await page.evaluate(()=>window.__animeSeasonStarts),1,'a discarded effect must not start a seasonal fetch even if the request aborts before routing');
    const settings=()=>chooseAnimeSection(tabs,'Settings');
    await page.setViewportSize({width:1440,height:940});
    assert.ok(await assertBlurGeometry(),'the blur icon sits on the existing rotation row below the copy and poster at 1440px');
    await settings();
    const blur=page.getByRole('slider',{name:'Featured background blur',exact:true});
    assert.equal(await blur.inputValue(),String(pointerBlur),'Artwork settings reflect the value set on the banner');
    await blur.press('Home');
    await tabs.getByRole('button',{name:'Overview',exact:true}).click();
    await openBlur();
    assert.equal(await heroBlur.inputValue(),'0','the hero reflects changes made in Artwork settings');
    await closeBlur();
    assert.match(await artworkFilter(),/blur\(0px\)/,'the settings slider can turn off featured artwork blur');
    await settings();
    await blur.press('End');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-blur-setting.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.reload({waitUntil:'domcontentloaded'});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    const still=await current();
    assert.match(await artworkFilter(),/blur\(20px\)/,'the Art settings choice survives reload');
    await openBlur();
    assert.equal(await heroBlur.inputValue(),'20');
    await closeBlur();
    assert.equal(await pause.count(),0,'reduced motion disables autoplay, not manual controls');
    await page.clock.runFor(6200);
    assert.equal(await current(),still);
    await next.press('Enter');
    assert.notEqual(await current(),still,'manual navigation remains available in reduced motion');
    await page.evaluate(()=>localStorage.setItem('tsugi-anime-feature-blur-v1',JSON.stringify('frosted')));
    await page.reload({waitUntil:'domcontentloaded'});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    await openBlur();
    assert.equal(await heroBlur.inputValue(),'12','the old Frosted preset migrates to the matching slider position');
    assert.equal(await auto.getAttribute('aria-pressed'),'false','a legacy manual preset does not turn into Auto');
    await closeBlur();
    hasSeason=false;
    await page.setViewportSize({width:390,height:900});
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__animeSeasonStarts>0);
    const fallback=page.locator('.tsugi-anime-hero:not([data-feature-id])');
    const fallbackBlur=blurStrip.getByRole('slider',{name:'Background blur',exact:true});
    await fallback.getByRole('heading',{name:'Anime Hub',exact:true}).waitFor();
    await fallback.getByRole('button',{name:'Background blur',exact:true}).click();
    await fallbackBlur.waitFor();
    assert.equal(await fallbackBlur.inputValue(),'12','the slider remains available when the seasonal feed returns no featured title');
    await fallbackBlur.press('End');
    assert.match(await fallback.locator('.tsugi-anime-backdrop').evaluate(el=>getComputedStyle(el).filter),/blur\(20px\)/);
    await auto.click();
    assert.equal(await fallbackBlur.inputValue(),'0','Auto does not blur the bundled landscape');
    hasSeason=true;
    await page.evaluate(()=>localStorage.setItem('tsugi-global-accent-v1',JSON.stringify('graphite')));
    await page.setViewportSize({width:1440,height:940});
    await page.reload({waitUntil:'domcontentloaded'});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    const graphiteButton=hero.getByRole('button',{name:'Anime details',exact:true});
    const graphiteFace=await graphiteButton.evaluate(node=>{
      const style=getComputedStyle(node);
      return [style.backgroundColor,style.color];
    });
    assert.deepEqual(graphiteFace,['rgb(40, 41, 46)','rgb(241, 241, 244)'],'Graphite applies a near-black silver fill with legible text');
    await openBlur();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-graphite.png'),animations:'disabled'});
    await page.evaluate(()=>localStorage.setItem('tsugi-global-accent-v1',JSON.stringify('crimson')));
    await page.reload({waitUntil:'domcontentloaded'});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    const crimsonFace=await graphiteButton.evaluate(node=>{
      const style=getComputedStyle(node);
      return [style.backgroundColor,style.color];
    });
    assert.deepEqual(crimsonFace,['rgb(174, 22, 39)','rgb(255, 243, 240)'],'Crimson uses deep red, not the old pink fill');
    await openBlur();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-featured-crimson.png'),animations:'disabled'});
    await closeBlur();
    }
    // Additional visual-proof fixture: all geometry tests above use the
    // original deterministic synthetic data. This separate catalogue view
    // uses bundled TSUGI illustrations and explicitly invented fixture names.
    visualProof=true;
    await page.emulateMedia({reducedMotion:'no-preference'});
    if(!proofOnly)await page.reload({waitUntil:'domcontentloaded'});
    await currentHeading().filter({hasText:/^Seasonal fixture \d+$/}).waitFor();
    const explore=page.locator('.tsugi-anime-editorial-grid');
    const card=explore.locator('[data-magic-card]').first();
    // The local provider fixture supplies exactly three distinct editorial
    // titles. There is deliberately no assertion about live artwork quality.
    await explore.locator('[data-magic-card]').nth(2).waitFor();
    await explore.getByRole('button',{name:'Midnight Express · fixture',exact:true}).waitFor();
    assert.equal(await page.locator('.tsugi-anime-rank-card').count(),5,'visual fixture fills the ranked shelf');
    await page.getByText('Paper Lanterns · fixture',{exact:true}).first().waitFor();
    assert.equal(await explore.locator('[data-magic-card]').count(),3);
    const art=card.locator('.tsugi-discover-art img');
    const light=card.locator('.tsugi-magic-card-light');
    await art.waitFor();
    await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-anime-editorial-grid img,.tsugi-anime-rank-card img')].every(img=>img.complete&&img.naturalWidth>0));
    assert.ok(await explore.locator('img').evaluateAll(imgs=>imgs.length===3&&imgs.every(img=>img.naturalWidth>400)),'the cards use the larger bundled illustrations, not the earlier geometric fixtures');
    for(const [width,height] of [[2560,1440],[2048,1152],[390,900]]){
      // Resize starts the shared rail's responsive slide. Sample only after
      // the actual artwork/card bounds stop moving, with the pointer outside.
      await page.mouse.move(2,2);
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.activeElement?.blur());
      await page.evaluate(()=>document.fonts.ready);
      await card.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
      await card.evaluate(async node=>{
        let previous='',stable=0;
        for(let frame=0;frame<120;frame++){
          await new Promise(resolve=>requestAnimationFrame(resolve));
          const rect=node.getBoundingClientRect();
          const current=[rect.x,rect.y,rect.width,rect.height].join(',');
          stable=current===previous?stable+1:0;
          if(stable>=3)return;
          previous=current;
        }
        throw new Error('Explore card did not settle after the viewport change');
      });
      const box=await card.boundingBox(), image=await art.boundingBox();
      assert.ok(box&&image&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height,'Explore card is fully reachable at '+width);
      for(const fraction of [.16,.8]){
        const x=box.x+box.width*fraction,y=box.y+box.height*.38;
        // Check the real click target before moving, rather than relying
        // on a coordinate collected while the sidebar was still animating.
        assert.ok(await card.locator('.tsugi-discover-feature-hit').evaluate((node,[x,y])=>node.contains(document.elementFromPoint(x,y)),[x,y]),'settled hover point is inside the real card target');
        await page.mouse.move(x,y);
        await page.waitForFunction(([expectedX,expectedY])=>{
          const node=document.querySelector('.tsugi-anime-editorial-grid [data-magic-card]');
          const [x,y]=node.style.getPropertyValue('--magic-card-at').split(' ').map(value=>parseFloat(value));
          const light=node.querySelector('.tsugi-magic-card-light');
          return node.dataset.magicHover==='tracking'&&Math.abs(x-expectedX)<2&&Math.abs(y-expectedY)<2&&Number(getComputedStyle(light).opacity)>.95;
        },[x-box.x,y-box.y]).catch(async error=>{
          const state=await card.evaluate((node,{x,y})=>{const rect=node.getBoundingClientRect(),light=node.querySelector('.tsugi-magic-card-light');return {expected:[x-rect.x,y-rect.y],at:node.style.getPropertyValue('--magic-card-at'),tracking:node.dataset.magicHover,opacity:getComputedStyle(light).opacity,hover:node.matches(':hover'),hit:document.elementFromPoint(x,y)?.className};},{x,y});
          throw new Error('Explore pointer tracking did not settle: '+JSON.stringify(state),{cause:error});
        });
        assert.equal(await light.evaluate(node=>getComputedStyle(node).pointerEvents),'none','spotlight cannot intercept clicks');
        assert.ok(await card.locator('.tsugi-discover-feature-hit').evaluate((node,[x,y])=>node.contains(document.elementFromPoint(x,y)),[x,y]),'existing detail hit target stays clickable');
        assert.ok(await art.evaluate(node=>new DOMMatrixReadOnly(getComputedStyle(node).transform==='none'?undefined:getComputedStyle(node).transform).isIdentity),'artwork stays stationary');
        assert.deepEqual(await card.boundingBox(),box,'spotlight does not change hit geometry');
        assert.deepEqual(await art.boundingBox(),image,'spotlight does not move artwork');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`anime-explore-magic-${fraction<.5?'left':'right'}-${width}.png`),animations:'allow'});
      }
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await light.evaluate(node=>getComputedStyle(node).display),'none','reduced motion disables pointer light');
    const ranks=page.locator('.tsugi-anime-rank-grid[data-count="5"]');
    if(await ranks.count()){
      const geometry=await ranks.evaluate(node=>({columns:getComputedStyle(node).gridTemplateColumns.split(' ').length,widths:[...node.querySelectorAll('.tsugi-anime-rank-card')].map(card=>card.getBoundingClientRect().width)}));
      assert.equal(geometry.columns,2,'compact ranking uses two columns, not three cramped columns');
      assert.ok(geometry.widths[0]>geometry.widths[1]&&geometry.widths.slice(1).every(width=>width>=120),'ranked titles have meaningful reading width: '+JSON.stringify(geometry));
      if(screenshotDir){await ranks.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'anime-ranking-compact-390.png'),animations:'disabled'});}
    }
    const overviewGenres=page.getByRole('group',{name:'Browse by genre',exact:true});
    await overviewGenres.scrollIntoViewIfNeeded();
    assert.equal(await overviewGenres.locator('[data-tabs-value]').count(),13);
    const allGenres=overviewGenres.getByRole('button',{name:'All genres',exact:true});
    assert.equal(await allGenres.getAttribute('aria-pressed'),'true');
    const aligned=await allGenres.evaluate(node=>{const r=node.getBoundingClientRect(),pill=node.closest('[data-ui="beui-navigation"]').querySelector('[data-tabs-indicator]');if(!pill)return false;const b=pill.getBoundingClientRect();return Math.abs(b.x-r.x)<2&&Math.abs(b.width-r.width)<2;});
    assert.ok(aligned,'Overview uses the same visible BeUI selection marker as Discover');
    const leftEdge=page.locator('[data-ui="anime-genre-discovery"] button[aria-label="Scroll tabs left"]');
    assert.equal(await leftEdge.evaluate(el=>getComputedStyle(el).visibility),'hidden','disabled left chevron cannot paint over the first label');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-explore-genre-selected-390.png'),animations:'disabled'});
    const genreSection=page.locator('[data-ui="anime-genre-discovery"]');
    await genreSection.getByRole('button',{name:'Scroll tabs right',exact:true}).click();
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-ui="anime-genre-discovery"] *')].some(node=>node.scrollLeft>0));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-explore-genre-rail-390.png'),animations:'disabled'});
    await page.setViewportSize({width:2560,height:1440});
    await overviewGenres.scrollIntoViewIfNeeded();
    await page.mouse.move(0,0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-explore-genre-selected-2560.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await overviewGenres.getByRole('button',{name:'Comedy',exact:true}).click();
    const discoverGenres=page.getByRole('navigation',{name:'Anime genres',exact:true});
    const comedy=discoverGenres.getByRole('button',{name:'Comedy',exact:true});
    await comedy.waitFor();
    assert.equal(await comedy.getAttribute('aria-pressed'),'true','Overview genre keeps the existing navigation and filter');
    await page.getByText('Comedy fixture',{exact:true}).first().waitFor();
    const mystery=discoverGenres.getByRole('button',{name:'Mystery',exact:true});
    await mystery.evaluate(node=>{const list=node.closest('[data-ui="beui-navigation"]');window.__genreGlideX=[];node.addEventListener('click',()=>{let frames=0;const sample=()=>{const marker=list.querySelector('[data-tabs-indicator]');if(marker)window.__genreGlideX.push(marker.getBoundingClientRect().x);if(++frames<45)requestAnimationFrame(sample);};requestAnimationFrame(sample);},{once:true});});
    await mystery.click();
    assert.equal(await mystery.getAttribute('aria-pressed'),'true','selection moves to the clicked genre');
    await page.getByText('Mystery fixture',{exact:true}).first().waitFor();
    await page.setViewportSize({width:2560,height:1440});
    await discoverGenres.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>window.__genreGlideX?.length>=35);
    const positions=await page.evaluate(()=>window.__genreGlideX);
    assert.ok(new Set(positions.map(x=>Math.round(x))).size>=3,'BeUI indicator visibly glides between genres');
    await page.waitForFunction(()=>{const node=document.querySelector('[aria-label="Anime genres"] [data-tabs-active="true"]');const pill=node?.closest('[data-ui="beui-navigation"]')?.querySelector('[data-tabs-indicator]');const a=node?.getBoundingClientRect(),b=pill?.getBoundingClientRect();return a&&b&&Math.abs(a.x-b.x)<2&&Math.abs(a.width-b.width)<2;});
    const matched=await mystery.evaluate(node=>{
      const indicator=node.closest('[data-ui="beui-navigation"]').querySelector('[data-tabs-indicator]');
      if(!indicator)return false;
      const active=node.getBoundingClientRect(),pill=indicator.getBoundingClientRect();
      return Math.abs(active.x-pill.x)<2&&Math.abs(active.width-pill.width)<2;
    });
    assert.ok(matched,'BeUI indicator matches the selected genre width and x position');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-discover-genre-rail-2560.png'),animations:'disabled'});
    // Entering an Overview genre creates a nested Anime page, not another hub.
    // The global Back chevron must return to the Anime overview first.
    const watch=page.locator('[data-ui="stremio-addon-settings"]');
    const hubOverview=watch.locator('[data-ui="mal-anime-library"][data-anime-overview="true"]');
    const back=watch.getByRole('button',{name:'Back to overview',exact:true});
    await back.click();
    await hubOverview.waitFor();
    assert.equal(await watch.getAttribute('data-watch-pane'),'anime','nested Anime back stays in Anime');
    for (const [width,height] of [[2048,1124],[390,844]]) {
      await page.setViewportSize({width,height});
      await overviewGenres.getByRole('button',{name:'Adventure',exact:true}).click();
      const adventure=discoverGenres.getByRole('button',{name:'Adventure',exact:true});
      await adventure.waitFor();
      assert.equal(await adventure.getAttribute('aria-pressed'),'true','Overview genre is selected before navigating back');
      await page.getByText('Adventure fixture',{exact:true}).first().waitFor();
      await back.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`anime-genre-back-before-${width}.png`),animations:'disabled'});
      await back.click();
      await hubOverview.waitFor();
      assert.equal(await watch.getAttribute('data-watch-pane'),'anime');
      assert.equal(await discoverGenres.count(),0,'Back leaves the filtered Discover page');
      assert.equal(await hubOverview.getByRole('button',{name:'Overview',exact:true}).getAttribute('aria-current'),'page','Overview is the selected Anime section');
      assert.equal(await overviewGenres.getByRole('button',{name:'All genres',exact:true}).getAttribute('aria-pressed'),'true');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`anime-genre-back-after-${width}.png`),animations:'disabled'});
    }
    await watch.getByRole('button',{name:'Back to Movies & TV',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="stremio-addon-settings"]')?.getAttribute('data-watch-pane')==='home');

    console.log(proofOnly?'PASS: Illustrated fixture only: Explore spotlight geometry and shared genre navigation.':'PASS: Anime featured blur, compact layout, saved and legacy settings, no-repeat carousel, reduced motion, graphite and crimson fills, Explore spotlight geometry and shared genre navigation.');
  }finally{await page.close();}
}
