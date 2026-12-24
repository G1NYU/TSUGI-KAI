import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// Exercise real desktop Watch controls on the actual title entry path. The
// fixture only supplies deterministic media/ratings, never replacement UI.
export async function verifyWatchDetailControlsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'no-preference'});
  try {
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const art=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
    for (const url of ['https://image.tmdb.org/t/p/**','https://images.metahub.space/**']) {
      await page.route(url, route=>route.fulfill({contentType:'image/webp',body:art,headers:{'access-control-allow-origin':'*'}}));
    }
    await page.route('https://api.tenrai.org/v1/**',route=>route.fulfill({json:{data:[{mal_id:90004,title:'Public anime discovery fixture',type:'TV',rating:'PG-13 - Teens 13 or older',score:8.5,images:{webp:{large_image_url:'https://image.tmdb.org/t/p/w500/anime.jpg'}},synopsis:'Public discovery with a MAL score.',year:2026,airing:true,genres:[{name:'Drama'}]}],pagination:{has_next_page:false}},headers:{'access-control-allow-origin':'*'}}));
    await page.route('https://relations.yuna.moe/api/ids?**',route=>route.fulfill({json:{kitsu:90004},headers:{'access-control-allow-origin':'*'}}));
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true;f.detailControlsFixture=true;
      const source=(sourceId,name,resources,catalogs=[])=>({sourceId,enabled:true,manifest:{id:'fixture.'+sourceId,name,version:'1.0.0',resources,configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs}});
      f.profiles[0].sources=[source(101,'Anime catalogue',['catalog','meta'],[{id:'anime',mediaType:'series',name:'Trending anime',extras:[{name:'search',required:false,options:[],optionsLimit:null}]}]),source(102,'Streams',['stream']),source(103,'Metadata',['meta'])];
      f.profiles[0].history=[];
      localStorage.setItem('tsugi.landscape.local-only','true');
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 3 addons',exact:true}).click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.locator('.tsugi-watch-nav').getByRole('button',{name:'Anime Hub',exact:true}).click();
    await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search anime',exact:true}).click();
    const search=page.getByRole('dialog',{name:'Search titles',exact:true});
    await search.getByRole('searchbox',{name:'Search across addons',exact:true}).fill('Fixture anime series');
    await search.locator('[data-search-kind="series"]').getByRole('button',{name:'Fixture anime series',exact:true}).click();
    const item=watch.locator('[data-ui="watch-item-details"]');
    const season=item.getByRole('combobox',{name:'Select season',exact:true});
    const filter=item.getByRole('combobox',{name:'Filter episodes',exact:true});
    const facts=item.locator('.tsugi-watch-title-facts');
    await page.waitForFunction(()=>{
      const controls=[...document.querySelectorAll('[data-ui="watch-episode-grid"] select')];
      return controls.length===2&&controls.every(node=>!node.disabled);
    });
    await item.locator('[data-rating-source="tmdb"]').filter({hasText:'8.4'}).waitFor();
    const shape=control=>control.evaluate(node=>{
      const r=node.getBoundingClientRect(),s=getComputedStyle(node);
      return {width:r.width,height:r.height,filter:s.filter,border:s.borderTopColor,indicator:s.backgroundImage,radius:s.borderRadius};
    });
    const waitForPaint=(element,filterValue)=>page.waitForFunction(([el,value])=>getComputedStyle(el).filter===value,[element,filterValue],{timeout:2500});
    async function assertProvider(provider,score) {
      // Use the stable provider ID rather than relying on localized label text.
      const mark=facts.locator(`dt [data-rating-provider="${provider}"]`);
      const hero=item.locator(`.tsugi-watch-title-meta [data-rating-provider="${provider}"]`).first();
      await mark.scrollIntoViewIfNeeded();
      const actual=await mark.evaluate(node=>{
        const svg=node.querySelector('svg'),r=svg?.getBoundingClientRect();
        const term=node.closest('dt'),row=term.parentElement,value=row.querySelector('dd');
        return {viewBox:svg?.getAttribute('viewBox'),path:svg?.querySelector('path')?.getAttribute('d'),width:r?.width,height:r?.height,label:node.textContent.trim(),score:value.textContent.trim(),overlap:term.getBoundingClientRect().right>value.getBoundingClientRect().left};
      });
      assert.ok(actual.width>8&&actual.height>6&&actual.label.length&&!actual.overlap&&actual.score===score,`${provider} logo and score retain their distinct accessible columns: ${JSON.stringify(actual)}`);
      assert.deepEqual([actual.viewBox,actual.path],await hero.locator('svg').evaluate(svg=>[svg.getAttribute('viewBox'),svg.querySelector('path')?.getAttribute('d')]),`${provider} reuses the hero provider logo`);
    }
    for (const width of [2048,390]) {
      await page.setViewportSize({width,height:width===2048?1124:844});
      await item.locator('[data-ui="watch-episode-grid"]').scrollIntoViewIfNeeded();
      for (const control of [season,filter]) {
        await control.scrollIntoViewIfNeeded();
        await page.mouse.move(1,1);
        const element=await control.elementHandle();
        await waitForPaint(element,'none');
        const idle=await shape(control);
        await control.hover();
        await waitForPaint(element,'brightness(1.12)');
        const hover=await shape(control);
        assert.notEqual(hover.border,idle.border,'hover adds a visible edge cue');
        assert.deepEqual([hover.width,hover.height,hover.radius,hover.indicator],[idle.width,idle.height,idle.radius,idle.indicator],'hover does not resize or restyle the picker');
        await page.mouse.down();
        try {
          await waitForPaint(element,'brightness(0.94)');
          const press=await shape(control);
          assert.notEqual(press.filter,hover.filter,'press paints a distinct state');
          assert.deepEqual([press.width,press.height],[idle.width,idle.height],'press keeps the native anchor fixed');
        } finally {
          await page.mouse.up();
          await page.keyboard.press('Escape');
          await page.mouse.move(1,1);
        }
        await waitForPaint(element,'none');
        await page.keyboard.press('Tab');
        await control.focus();
        assert.ok(await control.evaluate(node=>document.activeElement===node&&getComputedStyle(node).outlineStyle==='solid'),'keyboard focus remains visible');
      }
      assert.ok(await facts.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'facts panel has no horizontal clipping');
      for(const [provider,score] of [['imdb','8.6/10'],['tmdb','8.4/10']]){
        await assertProvider(provider,score);
      }
      await facts.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-detail-provider-logos-${width}.png`),animations:'disabled'});
      await season.scrollIntoViewIfNeeded();
      await season.hover();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-detail-filter-hover-${width}.png`),animations:'disabled'});
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await season.hover();
    assert.ok(await season.evaluate(node=>getComputedStyle(node).transitionDuration.split(',').every(t=>parseFloat(t)===0)),'reduced motion has no transition');
    assert.equal((await shape(season)).filter,'brightness(1.12)','reduced motion keeps the immediate hover cue');
    await season.selectOption('2');
    await item.locator('[data-video-id="tt90002:2:1"]').waitFor();
    await filter.selectOption('watched');
    await item.getByText('No episodes in this selection.',{exact:true}).waitFor();
    await filter.selectOption('all');
    await item.locator('[data-video-id="tt90002:2:1"]').waitFor();
    // MAL scores originate from the public Anime catalogue, not the native
    // addon catalogue decoder (which intentionally drops arbitrary ratings).
    await page.setViewportSize({width:2048,height:1124});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await watch.locator('[data-ui="anime-public-discovery"]').getByRole('button',{name:'Public anime discovery fixture',exact:true}).first().click();
    await item.locator('[data-video-id="kitsu:90004:1"]').waitFor();
    for (const width of [2048,390]) {
      await page.setViewportSize({width,height:width===2048?1124:844});
      await assertProvider('mal','8.5/10');
      await facts.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-detail-mal-logo-${width}.png`),animations:'disabled'});
    }
    console.log('PASS: shared native select hover, distinct press paint, keyboard focus, reduced motion and season/filter behavior; original IMDb/TMDB/MAL provider marks and scores at 2048 and 390.');
  } finally {await page.close();}
}
