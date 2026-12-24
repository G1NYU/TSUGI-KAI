import assert from 'node:assert/strict';
import { join } from 'node:path';

// Real compiled first-run route with deterministic native preparation results.
export async function verifyReaderSetupBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for (const [width,height] of [[2048,1124],[440,850]]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${function(){
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"read"');
        localStorage.setItem('tsugi-sidebar-v1',innerWidth>1000?'expanded':'collapsed');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.deferReadingSetup=true;
      }.toString()})();`});
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.goto(origin+'/?readerSetup=1');
      const setup=page.locator('[data-page="read-setup"]');
      const hero=setup.locator('[data-read-hero="setup"]');
      const action=hero.getByRole('button',{name:'Set up reading',exact:true});
      await action.waitFor();
      await page.evaluate(()=>document.fonts.ready);
      await hero.locator('img').first().evaluate(img=>img.decode());
      const measurements=async()=>setup.evaluate(node=>{
        const box=s=>node.querySelector(s).getBoundingClientRect().toJSON();
        const content=node.querySelector('.tsugi-reading-content');
        const close=document.querySelector('[data-ui="window-controls"] button:last-child')?.getBoundingClientRect().toJSON();
        return {rail:box('.tsugi-desktop-rail'),content:box('.tsugi-reading-content'),art:box('.tsugi-spotlight-backdrop'),header:box('.tsugi-reading-header h1'),title:box('.tsugi-spotlight-copy h2'),action:box('.tsugi-spotlight-copy > button'),details:box('.yomi-setup-details'),chrome:box('.tsugi-workspace-titlebar'),close,overflow:content.scrollWidth-content.clientWidth,documentOverflow:document.documentElement.scrollWidth-innerWidth};
      });
      const m=await measurements();
      assert.ok(Math.abs(m.art.left-m.content.left)<=1&&Math.abs(m.art.right-m.content.right)<=1&&Math.abs(m.art.top)<=1,'full-bleed setup '+JSON.stringify(m));
      assert.ok(Math.abs(m.header.left-m.title.left)<=1&&Math.abs(m.title.left-m.action.left)<=1&&Math.abs(m.details.left-m.title.left)<=1,'shared copy gutter');
      assert.ok(m.close && m.close.right<=width && m.close.bottom<m.header.top && m.header.top>=m.chrome.bottom+8&&m.action.height>=44&&m.title.bottom<=m.action.top&&m.overflow<=1&&m.documentOverflow<=1,'setup clearance '+JSON.stringify(m));
      assert.equal(await setup.getByRole('heading',{name:'Mihon-compatible extensions',exact:true}).count(),1);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-setup-${width}.png`),animations:'disabled'});
      // Alternatives remain usable before engine setup. Return using Manga
      // from the normal Books/Light Novels shared rail.
      await setup.getByRole('button',{name:'Open local books',exact:true}).click();
      await page.locator('[data-page="books"]:visible').waitFor();
      await page.locator('[data-page="books"]:visible').getByRole('button',{name:'Manga',exact:true}).click();
      await setup.waitFor();
      await setup.getByRole('button',{name:'Open Light Novels',exact:true}).click();
      await page.locator('[data-page="books"][data-read-view="light-novels"]:visible').waitFor();
      await page.locator('[data-page="books"]:visible').getByRole('button',{name:'Manga',exact:true}).click();
      await setup.waitFor();
      await setup.getByRole('button',{name:'Back to all media',exact:true}).click();
      await page.locator('.tsugi-world-card[data-world="read"]').click();
      await setup.waitFor();
      await action.hover();
      await action.focus();
      assert.ok(await action.evaluate(el=>el.matches(':focus-visible')||el===document.activeElement));
      await action.press('Enter');
      await setup.getByRole('status').filter({hasText:'Preparing reading engine'}).waitFor();
      assert.equal(await setup.getByRole('button',{name:'Preparing…',exact:true}).isDisabled(),true);
      assert.equal(await setup.getByRole('button',{name:'Open local books',exact:true}).isDisabled(),true);
      await page.evaluate(()=>window.__readerFixture.finishReadingSetup(false));
      await setup.getByRole('alert').filter({hasText:'Fixture setup failed'}).waitFor();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-setup-error-${width}.png`),animations:'disabled'});
      await setup.getByRole('button',{name:'Retry setup',exact:true}).click();
      await page.waitForFunction(()=>typeof window.__readerFixture.finishReadingSetup==='function');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-setup-busy-${width}.png`),animations:'disabled'});
      await page.evaluate(()=>window.__readerFixture.finishReadingSetup(true));
      const manga=page.locator('[data-page="read"]:visible');
      await manga.locator('[data-read-hero="library"]').waitFor();
      assert.equal(await setup.count(),0);
      const target=await manga.locator('.tsugi-reading-content').boundingBox();
      assert.ok(Math.abs(target.x-m.content.left)<=1,'normal Manga retains same rail width');
      assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='prepare').length),2);
      assert.deepEqual(errors,[]);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-setup-ready-${width}.png`),animations:'disabled'});
      console.log('PASS Reader setup',width,JSON.stringify(m));
    } catch(error) {
      console.log('Reader setup failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-setup-failure-${width}.png`)});
      throw error;
    } finally {await page.close();}
  }
}
