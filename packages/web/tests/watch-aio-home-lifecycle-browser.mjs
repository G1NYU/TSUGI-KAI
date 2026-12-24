import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** DOM/admission and bridge request contract; no native GPU or real catalogues. */
export async function verifyWatchAioHomeLifecycleBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1440,height:640},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(12_000);
  const art=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  try {
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      return url.hostname==='image.tmdb.org'?route.fulfill({contentType:'image/webp',body:art}):route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true;
      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      f.profiles[0].history=[{updatedAt:Date.now(),progress:{mediaType:'movie',itemId:'tt90001',
        videoId:'tt90001',title:'Hidden resume witness',episodeTitle:null,positionMs:45_000,durationMs:120_000,completed:false}}];
      f.heroTitleLogos={'tmdb:movie:90060':'https://image.tmdb.org/t/p/w500/aio-lifecycle-logo.png'};
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('tsugi-watch-appearance-v1:1',JSON.stringify({addons:false}));
      localStorage.setItem('tsugi-watch-home-layout-v1:1',JSON.stringify({orderVersion:2,hero:true,controlsVisible:true,hidden:['resume','next']}));
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const hero=board.locator('[data-ui="hero"]');
    const title=hero.locator('[data-hero-title-state]');
    const posterSelector='[data-ui="poster-card"]';
    const frames=()=>page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.waitForFunction(()=>['movie','series'].every(kind=>window.__stremioFixture.calls.some(c=>c.action?.kind==='tmdb-popular'&&c.action.mediaType===kind))
      &&window.__stremioFixture.calls.some(c=>c.action?.kind==='watch-history'));
    await hero.waitFor();
    await frames();
    assert.equal(await board.locator('[data-home-resume]').count(),0);
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(c=>c.action?.kind==='tmdb-title'&&c.action.itemId==='tt90001').length),0,
      'a returned but hidden Continue Watching title must not trigger artwork enrichment');

    for(const kind of ['movie','series']) {
      const row=board.locator('[data-home-spotlight="'+kind+'"]');
      await row.waitFor({state:'attached'});
      const before=await row.evaluate(el=>{
        const root=el.closest('[data-page="direct-watch"]');
        const edge=Math.min(innerHeight,root.getBoundingClientRect().bottom);
        return {distance:el.getBoundingClientRect().top-edge,height:el.getBoundingClientRect().height,
          rootScroll:getComputedStyle(root).overflowY};
      });
      assert.equal(before.rootScroll,'auto','Movies uses its own scrolling element');
      assert.ok(before.distance>400 && before.height>100,JSON.stringify(before));
      assert.equal(await row.locator(posterSelector).count(),0,'no real poster subtree far below the fold: '+kind);
    }
    const movieRow=board.locator('[data-home-spotlight="movie"]');
    const poster=movieRow.locator(posterSelector).first();
    await movieRow.evaluate(el=>{
      const root=el.closest('[data-page="direct-watch"]');
      const edge=Math.min(innerHeight,root.getBoundingClientRect().bottom);
      root.scrollTop+=el.getBoundingClientRect().top-edge-160;
    });
    await poster.waitFor({state:'attached'});
    const early=await movieRow.evaluate(el=>{
      const root=el.closest('[data-page="direct-watch"]');
      return el.getBoundingClientRect().top-Math.min(innerHeight,root.getBoundingClientRect().bottom);
    });
    assert.ok(early>24&&early<400,'poster mounted while shelf still below viewport: '+early);
    const identity=await poster.elementHandle();
    assert.ok(identity);
    try {
      await watch.evaluate(el=>{el.scrollTop=0;});
      await frames();
      assert.equal(await poster.evaluate((node,saved)=>node===saved&&saved.isConnected,identity),true,
        'leaving the admission margin must not remount an already active shelf');
    } finally {await identity.dispose();}

    const first='Spotlight movie three', second='Related fixture series';
    const firstId='tmdb:movie:90060', secondId='tmdb:tv:90025';
    const reads=id=>page.evaluate(id=>window.__stremioFixture.calls.filter(c=>c.action?.kind==='tmdb-title'&&c.action.itemId===id).length,id);
    async function show(name) {
      await hero.getByRole('button',{name:'Show '+name,exact:true}).click();
      await title.and(hero.locator('[aria-label="'+name+'"]')).waitFor();
      if(name===first)await hero.locator('[data-hero-title-state="logo"]').waitFor();
      else await hero.getByText('A separate related title.',{exact:true}).waitFor();
      await frames();
    }
    await show(first);
    await show(second);
    const requests=[await reads(firstId),await reads(secondId)];
    assert.deepEqual(requests,[1,1],'fixture proved both underlying metadata operations ran');
    const later=(await page.evaluate(()=>Date.now()))+130_000;
    await page.clock.setFixedTime(new Date(later));
    assert.ok((await page.evaluate(()=>Date.now()))>=later,'shared 120-second title TTL expired');
    await show(first);
    await show(second);
    assert.deepEqual([await reads(firstId),await reads(secondId)],requests,
      'returning to two already-settled slides after the shared cache TTL must not reissue metadata');
    console.log('PASS Movies Home: wait below-fold, admit before intersection, keep poster node, skip hidden resume artwork, and reuse hero metadata after 120s.');
  } finally {await page.close();}
}
