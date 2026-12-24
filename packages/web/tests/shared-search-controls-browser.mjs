import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifySharedSearchControlsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const rail=music.locator('[data-ui="tsugi-desktop-rail"]');
    const measure=async(input,variant,withArrow=false)=>{
      await input.click();
      const pointer = await input.evaluate(el => {
        const shell = el.closest('[data-tsugi-search]'), entry = el.closest('[data-tsugi-search-entry]') ?? shell;
        return [...new Set([el,entry,shell])].map(node=>getComputedStyle(node).outlineStyle);
      });
      assert.ok(pointer.every(style=>style==='none'), 'pointer focus does not add a visible rim: '+pointer);
      await page.keyboard.press('Shift+Tab');
      await page.keyboard.press('Tab');
      await input.evaluate(el=>{
        if(document.activeElement!==el)throw new Error('Keyboard navigation did not return to '+el.getAttribute('aria-label'));
      });
      const visual=await input.evaluate(el=>{
        const shell=el.closest('[data-tsugi-search]'), entry=el.closest('[data-tsugi-search-entry]')||shell;
        if(!shell||!entry) return null;
        const frame=getComputedStyle(shell), field=getComputedStyle(entry), inner=getComputedStyle(el), box=shell.getBoundingClientRect();
        const arrow=shell.querySelector('[data-tsugi-search-action="submit"]');
        const arrowBox=arrow?.getBoundingClientRect();
        const inputBox=el.getBoundingClientRect(), probe=document.createElement('span');
        probe.style.color='var(--tsugi-field-focus)';shell.after(probe);
        const token=getComputedStyle(probe).color;probe.remove();
        return {
          variant:shell.dataset.tsugiSearch, border:frame.borderInlineStartWidth, radius:parseFloat(frame.borderStartStartRadius),
          ring:frame.outlineWidth, ringOffset:frame.outlineOffset, ringColor:frame.outlineColor,
          token,
          entryRing:entry!==shell?field.outlineStyle:'none', innerRing:inner.outlineStyle, innerBorder:inner.borderInlineStartWidth,
          fill:frame.backgroundColor, icon:!!entry.querySelector('svg'), contained:box.left>=0&&box.right<=innerWidth+.75,
          arrow:arrowBox?{width:arrowBox.width,height:arrowBox.height,inFrame:arrowBox.left>=box.left&&arrowBox.right<=box.right && arrowBox.left>=inputBox.right-.75}:null,
          barTreatment:arrowBox?{height:box.height,inset:box.right-arrowBox.right,glyph:arrow.querySelector('svg')?.innerHTML}:null,
        };
      });
      assert.ok(visual?.variant===variant&&visual.border==='1px'&&visual.radius>=100&&visual.ring==='2px'&&visual.ringOffset==='-2px'&&visual.ringColor===visual.token&&visual.entryRing==='none'&&visual.innerRing==='none'&&
        visual.innerBorder==='0px'&&visual.fill!=='rgba(0, 0, 0, 0)'&&visual.icon&&visual.contained,JSON.stringify(visual));
      if(withArrow)assert.deepEqual(visual.arrow,{width:44,height:44,inFrame:true});
      return visual;
    };
    await rail.getByRole('button',{name:'Search',exact:true}).click();
    const musicSearch=music.getByRole('textbox',{name:'Search music',exact:true});
    const musicTreatment=new Map();
    for(const [width,height] of [[2048,1124],[480,800]]){
      await page.setViewportSize({width,height});
      musicTreatment.set(width,(await measure(musicSearch,'bar',true)).barTreatment);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`shared-control-music-search-${width}.png`),animations:'disabled'});
    }
    await musicSearch.fill('Fixture');
    const submit=musicSearch.locator('xpath=ancestor::*[@data-tsugi-search][1]').locator('[data-tsugi-search-action="submit"]').first();
    const submitIcon=submit.locator('svg');
    const searchTarget=await submit.boundingBox();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await submit.hover();
    await page.waitForFunction(icon=>parseFloat(getComputedStyle(icon).translate)===2,await submitIcon.elementHandle());
    assert.deepEqual(await submit.boundingBox(),searchTarget,'hover moves the search glyph, not the hit target');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await submitIcon.evaluate(icon=>getComputedStyle(icon).translate),'none','reduced motion keeps the same search glyph still');
    await musicSearch.press('Enter');
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).first().waitFor();
    await rail.getByRole('button',{name:'App settings',exact:true}).click();
    const app=page.getByRole('dialog',{name:'App settings',exact:true});
    const settingsSearch=app.getByRole('searchbox',{name:'Search app settings',exact:true});
    for (const [width,height] of [[2048,1124],[480,800]]) {
      await page.setViewportSize({width,height});
      await measure(settingsSearch,'compact');
      const layout=await settingsSearch.evaluate(input=>{
        const frame=input.closest('[data-tsugi-search]');
        const icon=frame.querySelector('svg');
        const bounds=frame.getBoundingClientRect(), glyph=icon.getBoundingClientRect(), field=input.getBoundingClientRect();
        const mid=rect=>rect.top+rect.height/2;
        return {verticalOffset:mid(glyph)-mid(bounds), gap:field.left-glyph.right, hidden:icon.getAttribute('aria-hidden')};
      });
      assert.ok(Math.abs(layout.verticalOffset)<=1&&layout.gap>=7&&layout.hidden==='true',
        'App Settings uses a centered, unobstructed decorative search icon: '+JSON.stringify(layout));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`shared-control-app-settings-search-${width}.png`),animations:'disabled'});
    }
    await settingsSearch.fill('Discord');
    await app.getByRole('heading',{name:'Discord Rich Presence',exact:true}).waitFor();
    await app.getByRole('button',{name:'Close',exact:true}).click();
    await rail.getByRole('button',{name:'Read',exact:true}).click();
    const manga=page.locator('[data-page="read"]');
    await manga.locator('.tsugi-manga-card').filter({hasText:'Tsugi Original Fixture'}).click();
    const mangaSearch=manga.getByRole('textbox',{name:'Global manga search',exact:true});
    for (const [width,height] of [[2048,1124],[480,800]]) {
      await page.setViewportSize({width,height});
      const look=await measure(mangaSearch,'bar',true);
      assert.deepEqual(look.barTreatment,musicTreatment.get(width),'Manga reuses the actual Music bar height, inset, and submit glyph');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`shared-control-manga-global-search-${width}.png`),animations:'disabled'});
    }
    const chapters=manga.getByRole('textbox',{name:'Find a chapter',exact:true});
    await measure(chapters,'compact');
    await chapters.fill('Chapter 2');
    assert.equal(await manga.locator('.tsugi-chapter-row').count(),1);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'shared-control-manga-chapter-search-480.png'),animations:'disabled'});
    const readerSettings=manga.locator('.tsugi-reading-rail').getByRole('button',{name:'Settings',exact:true});
    await readerSettings.click();
    const settingsHeader=manga.locator('.tsugi-reading-header');
    const readerSettingsSearch=settingsHeader.getByRole('searchbox',{name:'Search reader settings',exact:true});
    const settingsSubmit=settingsHeader.getByRole('button',{name:'Search',exact:true});
    for (const [width,height] of [[2048,1124],[480,800]]) {
      await page.setViewportSize({width,height});
      const look=await measure(readerSettingsSearch,'bar',true);
      assert.deepEqual(look.barTreatment,musicTreatment.get(width),'Reader Settings reuses the actual Music bar height, inset, and submit glyph');
      assert.ok(await settingsSubmit.isDisabled(),'empty Reader Settings query cannot submit');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`shared-control-reader-settings-search-${width}.png`),animations:'disabled'});
    }
    await readerSettingsSearch.fill('  rotate page artwork  ');
    await readerSettingsSearch.press('Tab');
    assert.ok(await settingsSubmit.evaluate(node=>node.matches(':focus-visible')),'keyboard can reach and visibly focus the submit');
    await settingsSubmit.press('Enter');
    const matchedSettings=manga.locator('[data-ui="reader-settings"]');
    await matchedSettings.locator('[data-reader-setting="rotation"]').waitFor();
    assert.equal(await matchedSettings.getByRole('searchbox',{name:'Search reader settings',exact:true}).inputValue(),'rotate page artwork');
    await readerSettings.click();
    await readerSettingsSearch.fill('import');
    await settingsSubmit.click();
    await manga.locator('[data-ui="reader-transfer-settings"]').waitFor();
    console.log('PASS: shared pill, single keyboard ring and original query behavior for Music, App settings, Manga and Reader Settings across wide and compact views.');
  }finally{await page.close();}
}
