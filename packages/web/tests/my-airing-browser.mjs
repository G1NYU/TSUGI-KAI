import { chooseAnimeSection, assertAnimeMoreMenu } from './anime-navigation-browser.mjs';
import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyMyAiringBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1024,height:900},locale:'en-GB',timezoneId:'Europe/Brussels',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const title='Airing fixture';
  const base={mal_id:49403,title,type:'TV',rating:'PG-13 - Teens 13 or older',year:2026,airing:true,broadcast:{day:'Sundays',time:'00:30',timezone:'Asia/Tokyo'}};
  const calls=[];
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('video'));
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1',JSON.stringify('anime'));
      window.__stremioFixture.profiles[0].collections={favorites:[
        {id:'tt14503',mediaType:'movie',name:'Follow film fixture'},
        {id:'tt14504',mediaType:'series',name:'Follow TV fixture'},
      ],queue:[]};
      window.__stremioFixture.profiles.push({...structuredClone(window.__stremioFixture.profiles[0]),profileId:2,name:'Other profile',collections:{favorites:[],queue:[]}});

    `});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tenrai.org'){
        const day=url.searchParams.get('filter');
        if(url.pathname.endsWith('/schedules'))calls.push(day);
        return route.fulfill({headers,json:{data:day==='sunday'?[base,{...base,mal_id:58514,title:'Other fixture'}]:[],pagination:{has_next_page:false}}});
      }
      return route.abort();
    });
    async function enter(){
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const anime=page.getByRole('navigation',{name:'Anime Hub sections'});
      await chooseAnimeSection(anime,'Schedule');
      const section=page.locator('[data-ui="anime-public-discovery"]').filter({has:page.getByRole('heading',{name:'Airing schedule',exact:true})});
      await section.getByRole('combobox',{name:'Broadcast day'}).selectOption('sunday');
      await section.getByRole('button',{name:title,exact:true}).waitFor();
      return section;
    }
    const schedule=await enter();
    const rows=schedule.locator('[data-ui="anime-schedule-rows"]');
    const animeNav=page.getByRole('navigation',{name:'Anime Hub sections'});
    const watchNav=page.getByRole('navigation',{name:'Watch navigation'});
    const follow=(selected=false)=>schedule.getByRole('button',{name:(selected?'Unfollow ':'Follow ')+title,exact:true});
    const columnGeometry=()=>rows.locator('.tsugi-airing-follow-row').evaluateAll(nodes=>nodes.map(row=>{
      const a=row.querySelector('.tsugi-anime-air-row').getBoundingClientRect();
      const b=row.querySelector('.tsugi-airing-follow-action').getBoundingClientRect();
      return [a.x,a.y,a.width,a.height,b.x,b.y,b.width,b.height];
    }));
    for(const width of [2048,390]){
      await page.setViewportSize({width,height:900});
      const initial=await columnGeometry();
      assert.equal(initial[0][4],initial[1][4],'both Follow columns align');
      await follow().click();
      assert.deepEqual(await columnGeometry(),initial,'toggling follow cannot alter row geometry');
      await follow(true).click();
      assert.deepEqual(await columnGeometry(),initial,'unfollowing also leaves the grid still');
    }
    await page.setViewportSize({width:1024,height:900});
    await follow().click();
    const before=calls.length;
    const scheduleViews=schedule.getByRole('group',{name:'Schedule view',exact:true});
    await scheduleViews.locator('.tsugi-selection-glide').waitFor();
    await scheduleViews.getByRole('button',{name:'All broadcasts',exact:true}).press('End');
    const followed=scheduleViews.getByRole('button',{name:'My Airing',exact:true});
    assert.equal(await followed.getAttribute('aria-pressed'),'true','End skips the non-selection View all action');
    assert.ok(await followed.evaluate(el=>document.activeElement===el));

    assert.equal(await rows.getByRole('button',{name:'Other fixture',exact:true}).count(),0);
    assert.match(await rows.textContent(),/Sat.*(?:16|17):30/);
    assert.equal(calls.length,before,'following view is an in-memory filter, not another request');
    await page.setViewportSize({width:390,height:900});
    assert.ok(await rows.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'following fits a compact viewport');
    await schedule.getByRole('combobox',{name:'Broadcast day'}).selectOption('monday');
    await schedule.getByText('No followed shows are on this broadcast day.',{exact:true}).waitFor();
    await schedule.getByRole('button',{name:'View all followed anime',exact:true}).click();
    const animeList=page.locator('[data-ui="anime-following"]');
    await animeList.getByRole('button',{name:title,exact:true}).waitFor();
    const compactTabs=animeNav.locator('.tsugi-anime-nav-tabs [data-tabs-value]');
    assert.equal(await compactTabs.count(),2);
    assert.ok(await compactTabs.evaluateAll(nodes=>nodes.every(node=>node.getBoundingClientRect().height>=44)),'compact BeUI tabs retain 44px targets');
    for(const tab of await compactTabs.all()){
      await tab.focus();
      await page.waitForFunction(()=>{const active=document.activeElement,viewport=active?.closest('[data-beui-list]')?.parentElement;if(!active||!viewport)return false;const b=active.getBoundingClientRect(),r=viewport.getBoundingClientRect();return b.left>=r.left-2&&b.right<=r.right+2;});
    }
    await assertAnimeMoreMenu(animeNav);
    await animeList.getByRole('button',{name:title,exact:true}).press('Shift+F10');
    await page.getByRole('menuitem',{name:'Unfollow',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    if(screenshotDir)await page.screenshot({path:screenshotDir+'/watch-followed-anime-compact.png',animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
    await watchNav.getByRole('button',{name:'Favorites',exact:true}).click();
    const favorites=page.locator('[data-ui="watch-collection"]');
    for(const name of ['Follow film fixture','Follow TV fixture']){
      await favorites.getByRole('button',{name:'Preview '+name,exact:true}).click({button:'right'});
      await page.getByRole('menuitem',{name:'Follow',exact:true}).click();
    }
    await watchNav.getByRole('button',{name:'Following',exact:true}).click();
    const regular=page.locator('[data-ui="watch-following"]');
    await regular.getByRole('button',{name:'Follow film fixture',exact:true}).waitFor();
    assert.equal(await regular.getByRole('button',{name:title,exact:true}).count(),0,'anime is not in the regular followed shelf');
    await regular.getByRole('button',{name:'Series',exact:true}).click();
    await regular.getByRole('button',{name:'Follow TV fixture',exact:true}).waitFor();
    assert.equal(await regular.getByRole('button',{name:'Follow film fixture',exact:true}).count(),0,'Series filters out movies');
    await regular.getByRole('button',{name:'Movies',exact:true}).click();
    await regular.getByRole('button',{name:'Follow film fixture',exact:true}).waitFor();
    assert.equal(await regular.getByRole('button',{name:'Follow TV fixture',exact:true}).count(),0,'Movies filters out series');
    await regular.getByRole('button',{name:'Follow film fixture',exact:true}).click();
    await page.getByRole('button',{name:'Close title',exact:true}).click();
    await regular.getByRole('button',{name:'Follow film fixture',exact:true}).waitFor();
    assert.equal(await regular.getByRole('button',{name:'Movies',exact:true}).getAttribute('aria-pressed'),'true','closing a title keeps the filter');
    await regular.getByRole('button',{name:'All',exact:true}).click();
    if(screenshotDir)await page.screenshot({path:screenshotDir+'/watch-followed-movies-and-tv.png',animations:'disabled'});
    await watchNav.getByRole('button',{name:'Anime Hub',exact:true}).click();
    await chooseAnimeSection(animeNav,'Followed anime');
    await animeList.getByRole('button',{name:title,exact:true}).waitFor();
    assert.equal(await animeList.getByRole('button',{name:'Follow film fixture',exact:true}).count(),0,'regular movies are not in the anime shelf');
    const reloaded=await enter();
    await reloaded.getByRole('button',{name:'My Airing',exact:true}).click();
    await reloaded.getByRole('button',{name:'Unfollow '+title,exact:true}).click();
    await reloaded.getByText('Follow a show in All broadcasts to see it here.',{exact:true}).waitFor();
    await reloaded.getByRole('button',{name:'All broadcasts',exact:true}).click();
    await reloaded.getByRole('button',{name:'Other fixture',exact:true}).click({button:'right'});
    await page.getByRole('menuitem',{name:'Follow',exact:true}).click();
    await chooseAnimeSection(animeNav,'Followed anime');
    await animeList.getByRole('button',{name:'Other fixture',exact:true}).waitFor();
    await animeList.getByRole('button',{name:'Other fixture',exact:true}).click({button:'right'});
    await page.getByRole('menuitem',{name:'Unfollow',exact:true}).click();
    await animeList.getByText('Follow a title from its card menu or the airing schedule.',{exact:false}).waitFor();
    await watchNav.getByRole('button',{name:'Following',exact:true}).click();
    await regular.getByRole('button',{name:'Follow TV fixture',exact:true}).waitFor();
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('button',{name:'Switch profile',exact:true}).click();
    await page.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Other profile/}).click();
    const hubs=page.locator('[data-ui="watch-hub-picker"]');
    await hubs.locator('[data-watch-destination="standalone"]').click();
    await hubs.getByRole('button',{name:'Continue',exact:true}).click();
    await watchNav.getByRole('button',{name:'Following',exact:true}).click();
    await regular.getByText('Follow a movie or series from its card menu to keep it here.',{exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>!window.__stremioFixture.calls.some(c=>c.action?.kind==='watch-record'||c.action?.kind==='watch-complete')));
    console.log('PASS: schedule follow geometry, My Airing, dedicated Anime/Watch followed shelves, search-independent context actions, filters, persistence, and unchanged progress.');
  }finally{await page.close();}
}
