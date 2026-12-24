import assert from 'node:assert/strict';
import {join} from 'node:path';

export async function verifyFilePickerDesignBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const baseline=process.env.TSUGI_FILE_PICKER_BASELINE==='1';
  for(const [width,height] of [[2560,1440],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"welcome"');localStorage.setItem('tsugi-onboarding-complete-v1','true');`});
      await page.goto(origin);
      await page.getByRole('button',{name:'App settings',exact:true}).click();
      const settings=page.getByRole('dialog',{name:'App settings',exact:true});
      const inputs=settings.locator('input[type=file]:not([hidden],.hidden,.sr-only):visible');
      const music=settings.getByLabel('Preview music library restore',{exact:true});
      await music.scrollIntoViewIfNeeded();
      const styles=await inputs.evaluateAll(nodes=>nodes.map(node=>{
        const box=node.getBoundingClientRect(),field=getComputedStyle(node),button=getComputedStyle(node,'::file-selector-button');
        return {name:node.labels?.[0]?.textContent?.trim(),width:box.width,height:box.height,left:box.left,right:box.right,
          fieldBackground:field.backgroundColor,fieldBorder:field.borderTopWidth,background:button.backgroundColor,color:button.color,radius:button.borderRadius,icon:button.backgroundImage,buttonHeight:parseFloat(button.minHeight)};
      }));
      assert.ok(styles.length>=6,'all visible backup file controls present');
      console.log('FILE_PICKERS '+width+' '+JSON.stringify(styles));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`file-pickers-${baseline?'before':'after'}-${width}.png`)});
      if(baseline)continue;
      for(const row of styles){
        assert.equal(row.background,'rgb(245, 245, 245)',row.name+' shares the neutral file capsule');
        assert.equal(row.color,'rgb(17, 17, 17)');
        assert.equal(row.radius,'999px');
        assert.match(row.icon,/data:image\/svg\+xml/);
        assert.equal(row.fieldBackground,'rgba(0, 0, 0, 0)');
        assert.equal(row.fieldBorder,'0px');
        assert.ok(row.buttonHeight>=36&&row.height>=44&&row.left>=0&&row.right<=width+.5,JSON.stringify(row));
      }
      // Actual keyboard file chooser, not a programmatically clicked clone.
      const prefs=settings.getByRole('region',{name:'Preferences backup',exact:true});
      const pick=prefs.getByLabel('Preview preferences restore',{exact:true});
      await pick.scrollIntoViewIfNeeded();
      await pick.focus();
      const opening=page.waitForEvent('filechooser');
      await pick.press('Enter');
      await (await opening).setFiles({name:'invalid-fixture.json',mimeType:'application/json',buffer:Buffer.from('{}')});
      await prefs.getByRole('alert').waitFor();
      assert.equal(await pick.evaluate(node=>node.value),'','original invalid-file reset behavior remains');
      await settings.getByRole('searchbox').fill('Home background');
      await settings.getByRole('button',{name:'Home background',exact:true}).click();
      const choose=settings.getByRole('button',{name:'Choose image',exact:true});
      await choose.scrollIntoViewIfNeeded();
      const custom=await choose.evaluate(node=>({background:getComputedStyle(node).backgroundColor,color:getComputedStyle(node).color,radius:getComputedStyle(node).borderRadius,icon:getComputedStyle(node,'::before').backgroundImage,box:node.getBoundingClientRect().toJSON()}));
      assert.equal(custom.background,'rgb(245, 245, 245)');assert.equal(custom.color,'rgb(17, 17, 17)');assert.equal(custom.radius,'999px');assert.match(custom.icon,/data:image\/svg\+xml/);
      assert.ok(custom.box.height>=36&&custom.box.right<=width+.5);
      await choose.hover();
      assert.equal(await choose.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(228, 228, 228)');
      await page.mouse.move(0,0);
      await choose.focus();
      const customOpening=page.waitForEvent('filechooser');await choose.press('Enter');await (await customOpening).setFiles([]);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`file-picker-home-${width}.png`)});
      await page.emulateMedia({forcedColors:'active'});
      assert.equal(await choose.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),'none');
      await page.emulateMedia({forcedColors:'none'});
      await settings.getByRole('button',{name:'Close',exact:true}).click();
      await page.evaluate(()=>localStorage.setItem('aiokai-desktop-player-theme-v1','\"dune\"'));
      await page.reload();
      await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='dune'&&document.documentElement.dataset.tsugiTone==='dark');
      await page.getByRole('button',{name:'App settings',exact:true}).click();
      await music.scrollIntoViewIfNeeded();
      const light=await music.evaluate(node=>{const style=getComputedStyle(node,'::file-selector-button');return {background:style.backgroundColor,color:style.color,border:style.borderTopColor};});
      assert.equal(light.background,'rgb(245, 245, 245)');assert.equal(light.color,'rgb(17, 17, 17)');assert.match(light.border,/rgba\(17, 17, 17, 0\.13/);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`file-pickers-dead-black-${width}.png`)});
    }finally{await page.close();}
  }
  console.log('PASS: shared file picker design and native file chooser behavior');
}

export async function verifyMusicFileActionsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const [width,height] of [[2560,1440],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(15000);
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');`});
      await page.goto(origin);
      const music=page.locator('[data-page="music"]');
      await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true}).click();
      await music.getByRole('navigation',{name:'Music collection'}).getByRole('button',{name:/Local music/}).click();
      await music.getByRole('heading',{name:'Add your music',exact:true}).waitFor();
      const check=async button=>{
        await button.scrollIntoViewIfNeeded();
        const style=await button.evaluate(node=>{const css=getComputedStyle(node);return {background:css.backgroundColor,radius:css.borderRadius,color:css.color,icon:getComputedStyle(node,'::before').backgroundImage,box:node.getBoundingClientRect().toJSON()};});
        assert.equal(style.background,'rgb(245, 245, 245)');assert.equal(style.radius,'999px');assert.equal(style.color,'rgb(17, 17, 17)');assert.match(style.icon,/data:image\/svg\+xml/);
        assert.ok(style.box.left>=0&&style.box.right<=width+.5&&style.box.height>=36);
        const file=page.waitForEvent('filechooser');await button.click();await (await file).setFiles([]);
      };
      await check(music.getByRole('button',{name:'Open files',exact:true}));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`music-local-file-picker-${width}.png`)});
      await music.getByRole('button',{name:'Import playlist',exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'Import playlist',exact:true});
      await check(dialog.getByRole('button',{name:'Choose playlist file',exact:true}));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`music-playlist-file-picker-${width}.png`)});
    }finally{await page.close();}
  }
  console.log('PASS: Music local audio and playlist selectors share the upload capsule and invoke the native chooser.');
}
