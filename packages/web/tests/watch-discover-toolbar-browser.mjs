import { assertFlatHeroIcons } from './flat-hero-icon-check.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyDiscoverToolbar({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const artwork=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
    await page.route(/https:\/\/(static\.tvmaze\.com|image\.tmdb\.org|images\.metahub\.space)\//,route=>route.fulfill({
      contentType:'image/webp',body:artwork,headers:{'access-control-allow-origin':'*'},
    }));
    const shows=Array.from({length:6},(_,i)=>({id:90021+i,name:'Discover fixture '+(i+1),type:'Scripted',status:'Running',
      language:'English',rating:{average:9-i/10},genres:['Drama','Mystery','Action'],externals:{imdb:'tt'+(90021+i)},
      image:{original:'https://static.tvmaze.com/uploads/images/original_portrait/1/90021.webp',medium:'https://static.tvmaze.com/uploads/images/original_portrait/1/90021.webp'},
      summary:'<p>Preview of the Discover catalogue.</p>',premiered:'2020-03-01'}));
    await page.route('https://api.tvmaze.com/**',route=>route.fulfill({headers:{'access-control-allow-origin':'*'},
      json:new URL(route.request().url()).pathname==='/shows'?shows:[],
    }));
    await page.addInitScript({content:
      '('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        const fixture=window.__stremioFixture;
        fixture.boardFixture=true;
        fixture.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Stream fixture',
          version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default 1 addon/}).click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Discover',exact:true}).click();
    const discovery=watch.locator('[data-ui="series-discovery"]');
    const discoverHeroActions=discovery.locator('.tsugi-discover-intro .tsugi-discover-actions');
    const chrome=watch.locator('.tsugi-discover-topbar');
    const flatControls=[
      chrome.getByRole('button',{name:'Back to Movies & TV',exact:true}),
      chrome.getByRole('button',{name:'Open release calendar',exact:true}),
      chrome.getByRole('button',{name:'Open Watch settings',exact:true}),
      discoverHeroActions.getByRole('button',{name:'Refresh schedules',exact:true}),
      discoverHeroActions.getByRole('button',{name:'Surprise me',exact:true}),
    ];
    await discovery.locator('.tsugi-discover-hero').waitFor();
    for(const [width,height] of [[2048,1124],[2560,1440],[440,900]]){
      await page.setViewportSize({width,height});
      await page.mouse.move(0,0);
      await watch.evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
      await assertFlatHeroIcons(discovery.locator('.tsugi-discover-hero .tsugi-discover-save'),'Discover '+width);
      await page.mouse.move(0,0);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-discover-flat-'+width+'.png'),animations:'disabled'});
      const rows=await Promise.all(flatControls.map(control=>control.evaluate(node=>{
        const {left,right,top,bottom,width,height}=node.getBoundingClientRect();
        const style=getComputedStyle(node);
        return {left,right,top,bottom,width,height,background:style.backgroundColor,gradient:style.backgroundImage,
          hit:node.contains(document.elementFromPoint((left+right)/2,(top+bottom)/2))};
      })));
      assert.ok(rows.every(row=>row.background==='rgba(0, 0, 0, 0)'&&row.gradient==='none'&&
        row.left>=0&&row.right<=width&&row.top>=40&&row.width>=44&&row.height>=44&&row.hit),JSON.stringify(rows));
      assert.ok(Math.max(...rows.slice(0,3).map(row=>row.bottom))<=Math.min(...rows.slice(3).map(row=>row.top))+1,
        'the two toolbar rows do not overlap at '+width);
    }
    await flatControls[4].hover();
    assert.notEqual(await flatControls[4].evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)');
    await page.mouse.move(0,0);
    await flatControls[4].focus();
    await page.keyboard.press('Shift+Tab');
    assert.ok(await flatControls[3].evaluate(node=>node.matches(':focus-visible')&&getComputedStyle(node).outlineWidth==='2px'));
    await flatControls[1].press('Enter');
    await watch.locator('[data-ui="series-discovery"][data-calendar]').waitFor();
    console.log('PASS: five flat Discover toolbar actions at desktop and compact widths, with keyboard focus and calendar navigation.');
  }finally{await page.close();}
}
