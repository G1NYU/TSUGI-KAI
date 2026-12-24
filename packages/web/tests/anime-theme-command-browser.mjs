import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
export async function verifyAnimeThemeCommand({browser,origin,installDesktopFixture,screenshotDir}){
 const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
 page.setDefaultTimeout(20_000);
 try{
  await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
  await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  const music=page.locator('[data-page="music"]');
  await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click({timeout:60_000});
  const hub=music.getByRole('region',{name:'Anime Music',exact:true});
  for(const [tab,inputName] of [['Videos','Search Videos'],['Music','Search Music']]){
   const tabControl=hub.getByRole('tab',{name:tab,exact:true});await tabControl.click();
   await hub.locator('button[data-anime-theme-search]').first().waitFor();
   await page.keyboard.press('Control+k');
   const dialog=page.getByRole('dialog',{name:'My Library',exact:true});
   const themes=dialog.getByRole('button',{name:'Find anime themes',exact:true});
   await themes.waitFor();await dialog.getByRole('button',{name:'Search music providers',exact:true}).waitFor();
   if(screenshotDir)await page.screenshot({path:join(screenshotDir,'shared-search-anime-'+tab.toLowerCase()+'.png'),animations:'disabled'});
   await themes.click();await dialog.waitFor({state:'hidden'});
   assert.equal(await tabControl.getAttribute('aria-selected'),'true','the specialist search opens without changing tabs');
   const input=hub.getByRole('searchbox',{name:inputName,exact:true});await input.waitFor();
   await page.waitForFunction(el=>document.activeElement===el,await input.elementHandle());
  }
  await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true}).click();
  await page.keyboard.press('Control+k');
  const dialog=page.getByRole('dialog',{name:'My Library',exact:true});
  await dialog.getByRole('button',{name:'Search music providers',exact:true}).waitFor();
  assert.equal(await dialog.getByRole('button',{name:'Find anime themes',exact:true}).count(),0,'hidden specialist route cannot leak into other views');
  console.log('PASS: shared anime search command remains optional, opens current Music/Video tab search and does not appear in Discover.');
 }finally{await page.close();}
}
