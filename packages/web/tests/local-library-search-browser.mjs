import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyLocalLibrarySearchBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const external=[];
  const novelId='1'.repeat(32);
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${(function(id){
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('video'));
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1',JSON.stringify('home'));
      localStorage.setItem('tsugi-light-novels-v1',JSON.stringify({version:1,entries:[{id,title:'Shared fixture',edition:'Original novel',status:'reading',volume:1,chapter:2,bookId:null,updatedAt:100}]}));
      localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify([{id:'fixture-playlist',name:'Shared fixture',tracks:[]}]));
      window.__readerFixture.vaultJobs=[{id:'vault-fixture-doc',state:'done',bytes:100,total:100,error:null,vault_title:'Shared fixture.epub'}];
      const f=window.__stremioFixture;
      f.profiles[0].collections={favorites:[{id:'tt1234',mediaType:'series',name:'Shared fixture'}],queue:[]};
      f.profiles.push({...structuredClone(f.profiles[0]),profileId:2,name:'Hidden profile',collections:{favorites:[{id:'tt999',mediaType:'movie',name:'Shared fixture private'}],queue:[]}});
    }).toString()})('${novelId}');`});
    await page.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue();
      external.push(route.request().url());
      return route.abort();
    });
    async function enter() {
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-ui="watch-rail-search"]').getByRole('button',{name:'Search movies & series',exact:true}).click();
      await watch.getByRole('dialog',{name:'Search titles',exact:true}).getByRole('button',{name:'My Library',exact:true}).click();
      return page.getByRole('dialog',{name:'My Library',exact:true});
    }
    const dialog=await enter();
    const before=external.length;
    const search=dialog.getByRole('searchbox',{name:'Search My Library',exact:true});
    await search.fill('Shared fixture');
    const results=dialog.getByRole('list',{name:'Saved search results'});
    await results.getByRole('button',{name:'Shared fixture Watch',exact:true}).waitFor();
    await search.focus();await page.keyboard.press('ArrowDown');
    assert.equal(await results.getByRole('button').first().evaluate(node=>document.activeElement===node),true,'direct My Library now shares the same arrow navigation');
    await page.keyboard.press('End');
    assert.equal(await results.getByRole('button').last().evaluate(node=>document.activeElement===node),true);
    await page.keyboard.press('Home');
    assert.equal(await results.getByRole('button').first().evaluate(node=>document.activeElement===node),true);
    assert.equal(await results.getByText('Shared fixture private',{exact:true}).count(),0);
    await page.evaluate(()=>window.__stremioFixture.active=2);
    await results.getByRole('button',{name:'Shared fixture Watch',exact:true}).click();
    await dialog.getByRole('alert').getByText(/no longer available/).waitFor();
    await page.evaluate(()=>window.__stremioFixture.active=1);
    await dialog.getByRole('combobox',{name:'Library section'}).selectOption('manga');
    await search.fill('Tsugi Original Fixture');
    await results.getByRole('button',{name:/Tsugi Original Fixture/}).waitFor();
    assert.ok(!external.slice(before).some(url=>url.includes('Shared+fixture')||url.includes('Tsugi%20Original')),'local search text never leaves the device');
    await results.getByRole('button',{name:/Tsugi Original Fixture/}).click();
    await page.locator('[data-page="read"]').getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>window.__readerFixture.requests.some(action=>action.kind==='cached-manga'&&action.id===1)));
    assert.ok(await page.evaluate(()=>!window.__readerFixture.requests.some(action=>action.kind==='catalogue')));
    const after=await enter();
    await after.getByRole('combobox',{name:'Library section'}).selectOption('novel');
    await after.getByRole('searchbox',{name:'Search My Library',exact:true}).fill('Shared fixture');
    await after.getByRole('button',{name:/Shared fixture.*Original novel.*Light Novels/}).click();
    await page.locator(`[data-novel-id="${novelId}"]`).waitFor();
    const playlist=await enter();
    await playlist.getByRole('combobox',{name:'Library section'}).selectOption('playlist');
    await playlist.getByRole('searchbox',{name:'Search My Library',exact:true}).fill('Shared fixture');
    await playlist.getByRole('button',{name:/Shared fixture.*Music playlists/}).click();
    await page.locator('[data-page="music"]').getByRole('heading',{name:'Shared fixture',exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>!window.__readerFixture.nativeMessages.some(msg=>msg.type==='music-audio-load')));
    const vault=await enter();
    await vault.getByRole('combobox',{name:'Library section'}).selectOption('vault');
    await vault.getByRole('searchbox',{name:'Search My Library',exact:true}).fill('Shared fixture');
    await vault.getByRole('button',{name:/Shared fixture.epub.*Vault downloads/}).click();
    await page.locator('[data-page="vault"] [data-vault-job-id="vault-fixture-doc"]').waitFor();
    assert.ok(await page.evaluate(()=>window.__readerFixture.vaultRequests.length===0));
    console.log('PASS: My Library stays local, rejects a switched Watch profile, and opens exact manga, novel, playlist and Vault records.');
  } finally {await page.close();}
}
