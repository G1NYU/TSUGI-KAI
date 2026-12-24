import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyAnimeSeriesLinksBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(25_000);
  const title='The Apothecary Diaries';
  const seasonOne={mal_id:49403,type:'TV',title_english:title,title,rating:'PG-13 - Teens 13 or older',year:2023,airing:true,score:8.9,genres:[{name:'Mystery'}],synopsis:'A fixture anime entry.'};
  const seasonTwo={...seasonOne,mal_id:58514,title_english:title+' Season 2',title:title+' Season 2',year:2025};
  const relationChecks=[], themeChecks=[], editionChecks=[];
  function themeRow(anime,id,song,artist) {
    return {id,name:anime.title_english,resources:[{site:'MyAnimeList',external_id:anime.mal_id}],animethemes:[{id,type:'OP',sequence:1,song:{title:song,artists:[{name:artist}]}}]};
  }
  async function anime(entry) {
    const watch=page.locator('[data-page="direct-watch"]');
    const animeNav=watch.getByRole('navigation',{name:'Anime Hub sections'});
    await animeNav.waitFor();
    await watch.getByRole('button',{name:entry.title_english,exact:true}).first().click();
    const available=page.locator('[data-ui="watch-detail-tabs"]');
    await available.getByRole('button',{name:'More like this',exact:true}).click();
    return page.locator('[data-ui="watch-series-links"]');
  }
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('video'));
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1',JSON.stringify('anime'));
    `});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tenrai.org'){
        if(url.pathname.endsWith('/relations')){
          assert.equal(url.searchParams.get('sfw'),'true');
          relationChecks.push(url.pathname);
          return route.fulfill({headers,json:{data:[
            {relation:'Adaptation',entry:[{type:'manga',mal_id:42,name:title}]},
            {relation:'Sequel',entry:[{type:'anime',mal_id:58514,name:title+' Season 2'}]},
          ]}});
        }
        return route.fulfill({headers,json:{data:[seasonOne,seasonTwo]}});
      }
      if(url.hostname==='api.animethemes.moe'){
        const mal=url.searchParams.get('filter[external_id]');
        if(mal)themeChecks.push(mal);
        return route.fulfill({headers,json:{anime:[
          themeRow(seasonOne,100,'Hana ni Natte','Ryokuoushoku Shakai'),
          themeRow(seasonTwo,101,'Hyakka Ryouran','Lilas Ikuta'),
        ]}});
      }
      if(url.hostname==='api.mangabaka.org'){
        if(url.pathname==='/v1/source/my-anime-list/42'){
          editionChecks.push(url.pathname);
          const base={source:{my_anime_list:{id:42}},state:'active',merged_with:null,content_rating:'safe',title};
          return route.fulfill({headers,json:{status:200,data:{series:[{...base,id:84242,type:'novel'},{...base,id:222,type:'manga'}]}}});
        }
        return route.fulfill({headers,json:{status:200,data:[]}});
      }
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const links=await anime(seasonOne);
    assert.deepEqual(relationChecks,[],'opening an anime does not look up relationships');
    await links.getByRole('button',{name:'Find related works',exact:true}).click();
    await links.getByRole('link',{name:'View on MyAnimeList',exact:true}).filter({visible:true}).last().waitFor();
    const written=links.getByRole('listitem').filter({hasText:'Source material'});
    await written.getByRole('button',{name:'Find reading editions',exact:true}).click();
    await written.getByRole('link',{name:'View on MangaBaka'}).first().waitFor();
    const hrefs=await written.getByRole('link',{name:'View on MangaBaka'}).evaluateAll(links=>links.map(a=>a.href));
    assert.deepEqual(hrefs,['https://mangabaka.org/novel/84242','https://mangabaka.org/manga/222']);
    assert.deepEqual(editionChecks,['/v1/source/my-anime-list/42']);
    assert.deepEqual(relationChecks,['/v1/anime/49403/relations']);
    await page.setViewportSize({width:390,height:900});
    assert.ok(await links.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'series links fit the compact view');
    if(screenshotDir) {await mkdir(screenshotDir,{recursive:true});await links.screenshot({path:join(screenshotDir,'series-links-390.png')});}
    await page.setViewportSize({width:1440,height:900});
    await links.getByRole('button',{name:'Openings and endings',exact:true}).click();
    const songs=page.getByRole('list',{name:'Theme songs',exact:true});
    await songs.getByText('Hana ni Natte',{exact:true}).waitFor();
    assert.equal(await songs.getByText('Hyakka Ryouran',{exact:true}).count(),0);
    assert.deepEqual(themeChecks,['49403']);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),0);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const sequel=await anime(seasonTwo);
    await sequel.getByRole('button',{name:'Openings and endings',exact:true}).click();
    await songs.getByText('Hyakka Ryouran',{exact:true}).waitFor();
    assert.equal(await songs.getByText('Hana ni Natte',{exact:true}).count(),0);
    assert.deepEqual(themeChecks,['49403','58514']);
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const again=await anime(seasonOne);
    await again.getByRole('button',{name:'Find related works',exact:true}).click();
    await again.getByRole('button',{name:'Find reading editions',exact:true}).click();
    await again.getByRole('button',{name:'Search Light Novels',exact:true}).click();
    const finder=page.getByRole('region',{name:'Find light novels',exact:true});
    await finder.waitFor();
    assert.equal(await finder.getByRole('textbox',{name:'Catalogue title',exact:true}).inputValue(),title);
    assert.deepEqual(editionChecks,['/v1/source/my-anime-list/42','/v1/source/my-anime-list/42']);
    console.log('PASS: Watch series links keep two seasons and two editions distinct, open the correct Reader search, and do not play anything automatically.');
  } catch(error) {
    if(screenshotDir) {await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'series-links-failure.png')}).catch(()=>{});}
    throw error;
  } finally {await page.close();}
}
