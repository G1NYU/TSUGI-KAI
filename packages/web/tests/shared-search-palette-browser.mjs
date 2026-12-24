import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifySharedPalette({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify([{id:'fixture-playlist',name:'Shared Fixture Playlist',tracks:[]}]));`});
    const external=[];
    await page.route('**/*',route=>{
      if(new URL(route.request().url()).origin===origin)return route.continue();
      external.push(route.request().url());return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const search=music.locator('[data-rail-primary="search"]');await search.waitFor({timeout:60000});await search.focus();
    await page.keyboard.press('Control+k');
    const modal=page.getByRole('dialog',{name:'My Library',exact:true});
    await modal.waitFor();assert.equal(await modal.getAttribute('data-command-palette'),'true');
    assert.equal(await modal.evaluate(node=>getComputedStyle(node).getPropertyValue('--tsugi-surface').trim()),'#101114');
    await page.setViewportSize({width:2560,height:1440});
    const fieldGeometry=await modal.evaluate(node=>{
      const row=node.querySelector('.tsugi-library-search-controls');
      const field=row.querySelector('label').getBoundingClientRect();
      const close=row.querySelector('button').getBoundingClientRect();
      return {field:field.width,row:row.clientWidth,gap:close.left-field.right,centerDiff:Math.abs(close.top+close.height/2-field.top-field.height/2)};
    });
    assert.ok(fieldGeometry.field>fieldGeometry.row-60&&fieldGeometry.gap>=6&&fieldGeometry.gap<=12&&fieldGeometry.centerDiff<=1,'shared Spotlight field fills its primary row: '+JSON.stringify(fieldGeometry));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-music-idle-2560.png'),animations:'disabled'});
    await modal.getByRole('button',{name:'Search music providers',exact:true}).waitFor();
    const input=modal.getByRole('searchbox',{name:'Search My Library',exact:true});
    assert.equal(await input.evaluate(node=>document.activeElement===node),true);
    await input.fill('Shared Fixture Playlist');
    const match=modal.getByRole('button',{name:/Shared Fixture Playlist.*Music playlists/});
    await match.waitFor();
    await page.keyboard.press('ArrowDown');
    assert.equal(await match.evaluate(node=>document.activeElement===node),true,'saved playlist receives initial ArrowDown focus');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-music-results-2560.png'),animations:'disabled'});
    await page.keyboard.press('Escape');await modal.waitFor({state:'hidden'});
    assert.equal(await search.evaluate(node=>node===document.activeElement),true,'Escape returns focus to original music trigger');
    await page.keyboard.press('Meta+k');await modal.waitFor();
    const provider=modal.getByRole('button',{name:'Search music providers',exact:true});
    await page.keyboard.press('ArrowDown');
    assert.equal(await provider.evaluate(node=>document.activeElement===node),true);
    await page.keyboard.press('Enter');await modal.waitFor({state:'hidden'});
    await music.getByRole('heading',{name:'Search music',exact:true}).waitFor();
    await music.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name:'Read',exact:true}).click();
    const read=page.locator('[data-page="read"]'),mangaRail=read.locator('[data-rail-primary="search"]');
    await mangaRail.waitFor();await mangaRail.focus();
    await page.setViewportSize({width:390,height:800});
    await page.keyboard.press('Control+k');await modal.waitFor();
    const mangaCommand=modal.getByRole('button',{name:'Search manga sources',exact:true});
    await mangaCommand.waitFor();await input.fill('Tsugi Original Fixture');
    await modal.getByRole('button',{name:/Tsugi Original Fixture/}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-manga-results-390.png'),animations:'disabled'});
    assert.ok(await modal.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'global palette remains compact at minimum app width');
    await mangaCommand.click();await modal.waitFor({state:'hidden'});
    const mangaInput=read.getByRole('textbox',{name:'Global manga search',exact:true});
    await mangaInput.waitFor();assert.equal(await mangaInput.evaluate(node=>document.activeElement===node),true,'fallback action opens original manga query with focus');
    assert.ok(!external.some(url=>/Shared(?:%20|\+)Fixture|Tsugi(?:%20|\+)Original/i.test(url)),'saved palette queries never go to a provider');
    console.log('PASS: shared Music/Manga Cmd/Ctrl+K, exact provider handoff, saved searches and focus restoration.');
  }catch(error){
    console.log('fixture visible text', (await page.locator('body').innerText()).slice(0,800));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'shared-search-debug.png'),animations:'disabled'});
    throw error;
  }finally{await page.close();}
}
