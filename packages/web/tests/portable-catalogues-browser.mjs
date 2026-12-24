import assert from 'node:assert/strict';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyPortableCataloguesBrowser({browser,origin,installDesktopFixture}) {
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(25_000);
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${(function(){
      const keys=['tsugi-light-novels-v1','tsugi-anime-themes-v1','tsugi-watch-amvs-v1:profile-1'];
      window.__portableFixtureKeys=keys;
      localStorage.setItem(keys[0],JSON.stringify({version:1,entries:[{id:'a'.repeat(32),title:'Backup light novel',edition:'Original novel',status:'reading',volume:1,chapter:4,bookId:null,updatedAt:100}]}));
      localStorage.setItem(keys[1],JSON.stringify({version:1,themes:[{animeId:100,anime:'Fixture season',theme:{id:5,kind:'OP',number:1,title:'Fixture theme',artists:['Fixture artist']}}]}));
      localStorage.setItem(keys[2],JSON.stringify({version:1,rows:[{id:'abcdefghijk',title:'Saved video',creator:'Creator',anime:'Anime'}]}));
      window.__stremioFixture.profiles.push({...structuredClone(window.__stremioFixture.profiles[0]),profileId:2,name:'Other'});
    }).toString()})();`});
    await page.route('**/*',r=>new URL(r.request().url()).origin===origin?r.continue():r.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="desktop-landing"] .tsugi-world-toolbar').getByRole('button',{name:'App settings',exact:true}).click();
    const settings=page.getByRole('region',{name:'Portable backup',exact:true});
    const manga=settings.getByRole('checkbox',{name:'Include manga progress',exact:true});
    if(await manga.count()) await manga.uncheck();
    await settings.getByText('Other saved collections',{exact:true}).click();
    await settings.getByRole('checkbox',{name:'Include Light Novel shelves',exact:true}).check();
    await settings.getByRole('checkbox',{name:'Include saved anime themes',exact:true}).check();
    await settings.getByRole('checkbox',{name:'Include AMV bookmarks from the active Watch profile',exact:true}).check();
    await settings.getByText('Watch profile: Default',{exact:true}).waitFor();
    await settings.getByRole('button',{name:'Save managed backup',exact:true}).click();
    await settings.getByRole('button',{name:'Open and verify',exact:true}).first().waitFor();
    const copied=await page.evaluate(()=>JSON.parse(window.__readerFixture.managedBackups[0].archive));
    assert.equal(copied.version,2);
    assert.deepEqual(copied.entries.map(row=>row.kind).slice(-3),['novels','animeMusic','amvs']);
    assert.ok(!JSON.stringify(copied.entries.slice(-3)).includes('profile-1'));
    await page.evaluate(()=>{for(const key of window.__portableFixtureKeys)localStorage.removeItem(key);});
    await settings.getByRole('button',{name:'Open and verify',exact:true}).first().click();
    await settings.getByRole('button',{name:'Prepare restore checkpoint',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.__portableFixtureKeys.map(key=>localStorage.getItem(key))),[null,null,null]);
    await settings.getByRole('button',{name:'Review Light Novel shelves',exact:true}).click();
    await settings.getByRole('button',{name:'Apply reviewed Light Novel shelves',exact:true}).click();
    await settings.getByRole('button',{name:'Review saved anime themes',exact:true}).click();
    await settings.getByRole('button',{name:'Apply reviewed saved anime themes',exact:true}).click();
    await settings.getByRole('button',{name:'Review AMV bookmarks',exact:true}).click();
    await page.evaluate(()=>window.__stremioFixture.active=2);
    await settings.getByRole('button',{name:'Apply reviewed AMV bookmarks',exact:true}).click();
    await settings.getByRole('alert').last().waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-watch-amvs-v1:profile-2')),null);
    await page.evaluate(()=>window.__stremioFixture.active=1);
    await settings.getByRole('button',{name:'Review AMV bookmarks',exact:true}).click();
    await settings.getByRole('button',{name:'Apply reviewed AMV bookmarks',exact:true}).click();
    await page.waitForFunction(()=>window.__portableFixtureKeys.every(key=>localStorage.getItem(key)));
    const restored=await page.evaluate(()=>window.__portableFixtureKeys.map(key=>JSON.parse(localStorage.getItem(key))));
    assert.equal(restored[0].entries[0].chapter,4);
    assert.equal(restored[1].themes[0].theme.title,'Fixture theme');
    assert.equal(restored[2].rows[0].id,'abcdefghijk');
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-watch-amvs-v1:profile-2')),null);
    for(const section of ['Light Novel shelves','saved anime themes','AMV bookmarks']){
      await settings.getByRole('button',{name:`Review ${section}`,exact:true}).click();
      await settings.getByText('Add 0 items. Existing items stay as they are.',{exact:true}).waitFor();
      await settings.getByRole('button',{name:`Apply reviewed ${section}`,exact:true}).click();
      await settings.getByText('Reviewed items added. Existing items were kept.',{exact:true}).waitFor();
    }
    assert.deepEqual(await page.evaluate(()=>window.__portableFixtureKeys.map(key=>JSON.parse(localStorage.getItem(key)))),restored);
    console.log('PASS: selected collections restore independently, can be reapplied without duplication, and cannot cross Watch profiles.');
  }finally{await page.close();}
}
