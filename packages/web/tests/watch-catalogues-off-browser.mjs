import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** The Home catalogue preference must not disconnect an installed stream source. */
export async function verifyWatchCataloguesOffBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(14000);
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true;
      localStorage.removeItem('tsugi-watch-appearance-v1:1');
      localStorage.setItem('tsugi.landscape.local-only','true');
      const profile=f.profiles[0];
      profile.watchSetup={tmdbConnected:true,accountProvider:null};
      profile.sources=[{sourceId:102,enabled:true,manifest:{
        id:'fixture.combined',name:'Connected movie and series addon',version:'1.0.0',resources:['catalog','stream'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,
        catalogs:[{id:'films',name:'Addon catalogue that must stay off Home',mediaType:'movie',extras:[]}],
      }}];
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:'Default 1 addons',exact:true}).click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const movie=board.locator('[data-home-spotlight="movie"]').getByRole('button',{name:'Fixture franchise sequel',exact:true});
    const series=board.locator('[data-home-spotlight="series"]').getByRole('button',{name:'Spotlight series fixture',exact:true});
    const groups=page.locator('[data-ui="watch-stream-groups"]');
    const detail=watch.locator('[data-ui="watch-item-details"]');
    const player=page.locator('[data-ui="direct-watch-player"]');
    const autoCatalogues=()=>page.evaluate(()=>window.__stremioFixture.calls.filter(call=>
      call.kind==='profile-request'&&['browse-catalog','catalog'].includes(call.action?.kind)));
    const assertHome=async()=>{
      await board.locator('[data-home-spotlight="movie"]').scrollIntoViewIfNeeded();
      await movie.waitFor();
      await board.locator('[data-home-spotlight="series"]').scrollIntoViewIfNeeded();
      await series.scrollIntoViewIfNeeded();
      assert.equal(await board.locator('[data-home-catalogue]').count(),0);
      assert.deepEqual(await autoCatalogues(),[]);
    };
    const prepare=async (id,kind,startMs)=>{
      await groups.getByRole('heading',{name:'Connected movie and series addon',exact:true}).waitFor();
      assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.streamQuery),{mediaType:kind,videoId:id,sourceIds:[102]});
      await groups.getByRole('button',{name:startMs?'Resume':'Play',exact:true}).first().click();
      await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
      const last=await page.evaluate(()=>window.__stremioFixture.mediaCalls.filter(c=>c.type==='prepare-media').at(-1));
      assert.equal(last.startMs??0,startMs);
    };
    const exit=async()=>{
      await player.getByRole('button',{name:'Back',exact:true}).click();
      await player.waitFor({state:'detached'});
      const close=detail.getByRole('button',{name:'Close title',exact:true});
      if(await close.isVisible())await close.click();
    };
    await assertHome();
    await watchHomeAppearance(watch).refresh();
    await assertHome();
    await movie.click();
    await detail.locator('[data-ui="watch-play-title"]').click();
    await prepare('tt90008','movie',0);
    await page.evaluate(()=>window.__stremioFixture.emitPlayer({type:'player-state',paused:false,positionMs:45000,durationMs:120000}));
    await player.hover();
    await player.locator('[data-ui="player-time"]').filter({hasText:'0:45 / 2:00'}).waitFor();
    await exit();
    await page.waitForFunction(()=>window.__stremioFixture.profiles[0].history.some(row=>row.progress.videoId==='tt90008'&&row.progress.positionMs===45000));
    await assertHome();
    await movie.click();
    await detail.getByRole('button',{name:'Resume',exact:true}).click();
    await prepare('tt90008','movie',45000);
    await exit();
    await series.click();
    await detail.locator('[data-video-id="tt90021:1:1"]').click();
    await prepare('tt90021:1:1','series',0);
    await exit();
    await assertHome();
    console.log('PASS: Movies Home makes no automatic addon catalogue calls with rows off, while connected movie resume and exact episode playback remain available.');
  }finally{await page.close();}
}
