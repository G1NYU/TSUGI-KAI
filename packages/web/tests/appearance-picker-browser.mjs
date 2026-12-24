import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyAppearancePickerBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const width of [2560,2048,390]){
    const page=await browser.newPage({viewport:{width,height:width===2560?1440:width===2048?1124:840},locale:'en-GB'});
    page.setDefaultTimeout(16000);
    try{
      await page.route('**/*',r=>r.request().url().startsWith(origin+'/')?r.continue():r.abort());
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-startup-area-v1','"welcome"');`});
      await page.goto(origin);
      const home=page.locator('[data-page="desktop-landing"]');
      const open=async()=>{await home.getByRole('button',{name:'App settings',exact:true}).click();await page.getByRole('dialog',{name:'App settings',exact:true}).waitFor();};
      const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
      const picker=dialog.locator('.tsugi-global-appearance');
      const trays=picker.locator('.tsugi-appearance-tray');
      const palette=picker.locator('.tsugi-global-palettes');
      const accents=picker.locator('.tsugi-accent-options');
      const photo=async name=>screenshotDir&&page.screenshot({path:join(screenshotDir,`appearance-${name}-${width}.png`),animations:'disabled'});
      await page.locator('#splash').waitFor({state:'detached'});await open();await picker.scrollIntoViewIfNeeded();await page.evaluate(()=>document.fonts.ready);
      assert.equal(await palette.getByRole('button').count(),12);assert.equal(await accents.getByRole('button').count(),15);
      await palette.getByRole('button',{name:'Carbon',exact:true}).click();await accents.getByRole('button',{name:'Rose',exact:true}).click();
      assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiTheme),'carbon');assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiAccent),'rose');
      const geometry=await picker.evaluate(node=>{const box=node.getBoundingClientRect();const controls=[...node.querySelectorAll('.tsugi-global-palettes button,.tsugi-accent-options button')].map(button=>{const b=button.getBoundingClientRect();return {w:b.width,h:b.height,left:b.left-box.left,right:box.right-b.right,scroll:button.scrollWidth,client:button.clientWidth};});return {width:box.width,scroll:node.scrollWidth,controls};});
      assert.ok(geometry.scroll<=geometry.width+1&&geometry.controls.every(r=>r.w>=44&&r.h>=44&&r.left>=0&&r.right>=0&&r.scroll<=r.client+1),'all controls have room '+JSON.stringify(geometry));
      await photo('presets');
      const first=trays.first().locator('.tsugi-appearance-tray-trigger');await first.press('Enter');assert.equal(await first.getAttribute('aria-expanded'),'false');await first.press('Enter');assert.equal(await first.getAttribute('aria-expanded'),'true');
      const studio=picker.locator('.tsugi-accent-studio');await studio.getByRole('button',{name:'Custom color',exact:true}).click();
      const hex=studio.getByRole('textbox',{name:'Color hex code'});await hex.fill('bad');await studio.getByRole('button',{name:'Apply',exact:true}).click();await studio.getByRole('alert').waitFor();assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiAccent),'rose');
      await hex.fill('#12ABEF');await hex.press('Enter');await page.waitForFunction(()=>document.documentElement.dataset.tsugiAccent==='#12ABEF');
      const hue=studio.getByRole('slider',{name:'Hue',exact:true});await hue.press('ArrowRight');assert.notEqual(await hex.inputValue(),'#12ABEF');
      const area=studio.getByRole('slider',{name:'Saturation and brightness'});await area.press('ArrowLeft');await area.click({position:{x:50,y:45}});assert.match(await hex.inputValue(),/^#[0-9A-F]{6}$/);
      await hex.fill('#12ABEF');await studio.getByRole('button',{name:'Apply',exact:true}).click();
      await studio.scrollIntoViewIfNeeded();await photo('studio');
      await hex.press('Escape');assert.equal(await studio.getByRole('button',{name:'Custom color',exact:true}).getAttribute('aria-expanded'),'false');
      await dialog.getByRole('button',{name:'Close',exact:true}).click();await page.reload();await page.locator('#splash').waitFor({state:'detached'});await page.waitForFunction(()=>document.documentElement.dataset.tsugiAccent==='#12ABEF');await open();
      await palette.getByRole('button',{name:'Dead black',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='dune'&&getComputedStyle(document.documentElement).getPropertyValue('--tsugi-canvas').trim()==='#000000');assert.equal(await page.evaluate(()=>document.documentElement.dataset.tsugiAccent),'#12ABEF');
      await picker.scrollIntoViewIfNeeded();await photo('dead-black');await accents.getByRole('button',{name:'Coral',exact:true}).click();await page.waitForFunction(()=>document.documentElement.dataset.tsugiAccent==='coral');
      console.log('PASS: shared appearance palettes, preset and custom colors, storage, keyboard and layout at '+width+'px');
    }finally{await page.close();}
  }
}
