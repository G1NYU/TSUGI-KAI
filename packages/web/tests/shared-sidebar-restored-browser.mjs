import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
export async function verifyRestoredRail({browser,origin,installDesktopFixture,screenshotDir}) {
 const page=await browser.newPage({viewport:{width:1100,height:620},locale:'en-GB',reducedMotion:'no-preference'});
 page.setDefaultTimeout(20000);
 try {
  await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
  await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
   localStorage.setItem('tsugi-onboarding-complete-v1','true');
   localStorage.setItem('tsugi-startup-area-v1','"welcome"');
   localStorage.setItem('tsugi.vault.intro','seen');
   localStorage.setItem('tsugi.landscape.local-only','true');
   localStorage.setItem('tsugi-sidebar-v1','expanded');
   window.__readerFixture.installed=true;
   window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
  `});
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  const screen=key=>page.locator(`[data-page="${key}"]:visible`);
  const railFor=key=>screen(key).locator('[data-ui="tsugi-desktop-rail"]:visible').first();
  await screen('desktop-landing').getByRole('button',{name:'Music',exact:true}).first().click();
  let reference;
  for(const [key,dest] of [['music','Movies & TV'],['direct-watch','Read'],['read','Vault'],['vault','Music'],['music',null]]){
   if(key==='direct-watch'){
    await screen(key).locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).click();
    const hub=screen(key).locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
   }
   const rail=railFor(key);await rail.waitFor();
   assert.equal(await rail.locator('[data-ui="tsugi-rail-toggle"]').getAttribute('aria-expanded'),'true');
   const arrival=await rail.evaluate(node=>node.getBoundingClientRect().width);
   assert.ok(Math.abs(arrival-232)<=1,'arrival width '+key+' '+arrival);
   await rail.evaluate(node=>{
    node.querySelector('.tsugi-rail-body').scrollTop=0; node.querySelector('.tsugi-rail-workspace').scrollTop=0;
   });
   const grid=await rail.evaluate(node=>{
    const workspace=node.querySelector('.tsugi-rail-workspace'), primary=workspace.querySelector('[data-rail-primary=search],.kura-rail-add');
    const heading=workspace.querySelector('.tsugi-rail-label'),rows=[...heading.parentElement.children].filter(el=>el.matches('button:not([data-rail-primary])')).slice(0,2);
    const rect=el=>el.getBoundingClientRect(),a=rect(primary),h=rect(heading),r=rect(rows[0]),s=rect(rows[1]),i=rect(rows[0].querySelector('svg')),t=rect(rows[0].querySelector('span'));
    return {width:rect(node).width,edge:rect(node).right,primaryX:a.left,primaryY:a.top,primaryW:a.width,primaryH:a.height,headingY:h.top,firstY:r.top+r.height/2,secondY:s.top+s.height/2,iconX:i.left,textX:t.left};
   });
   console.log('RESTORED',key,JSON.stringify(grid));
   if(reference)for(const key of Object.keys(reference))assert.ok(Math.abs(grid[key]-reference[key])<=1,key+' baseline mismatch '+JSON.stringify({reference,grid}));
   else reference=grid;
   if(screenshotDir)await page.screenshot({path:join(screenshotDir,`${key}-restored.png`),animations:'disabled'});
   if(key==='music'&&dest){
    await page.mouse.move(100,300);
    await page.mouse.wheel(0,420);
    await page.waitForFunction(node=>node.querySelector('.tsugi-rail-body').scrollTop>0,await rail.elementHandle());
   }
   if(key==='read'){
    const browse=rail.getByRole('button',{name:'Browse',exact:true});
    await browse.focus();
    await page.keyboard.press('Tab');await page.keyboard.press('Shift+Tab');
    await browse.scrollIntoViewIfNeeded();
    assert.ok(await browse.evaluate(b=>{const r=b.getBoundingClientRect();return b.matches(':focus-visible')&&b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}),'Reader Browse remains keyboard accessible in short restored window');
   }
   if(dest){
    const button=rail.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name:dest,exact:true});
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    assert.ok(await button.evaluate(b=>{const r=b.getBoundingClientRect();return b.contains(document.elementFromPoint(r.left+r.width/2,r.top+r.height/2));}),'dock remains usable');
    await button.click();
   }
  }
  console.log('PASS restored 1100x620 expanded cross-hub handoff, matching first rows and real dock hit-testing');
 }finally{await page.close();}
}
