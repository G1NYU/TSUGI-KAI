import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifySourceHealthBrowser({browser, origin, installDesktopFixture, screenshotDir}) {
  const page = await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  try {
    await page.route('**/*', route => new URL(route.request().url()).origin === origin ? route.continue() : route.abort());
    await page.addInitScript({content:`
      (${installDesktopFixture.toString()})();
      if (window.top === window) {
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
        window.__readerFixture.installed = true;
        window.__readerFixture.searchLayout = true;
      }
    `});
    await page.goto(origin);
    const manga = page.locator('[data-page="read"]');
    await manga.getByRole('button',{name:'Browse',exact:true}).click();
    const browserView = manga.locator('[data-ui="source-browser"]');
    const row = id => browserView.locator('.tsugi-read-row').filter({has:page.locator(`[data-source-id="${id}"]`)});
    const label = id => row(id).locator('[data-ui="source-health-label"]');
    await label('12345').filter({hasText:'Not checked'}).waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='catalogue').length),0,'opening the source list sends no health probes');
    await row('12345').getByRole('button',{name:'Check source',exact:true}).focus();
    await page.keyboard.press('Enter');
    await label('12345').filter({hasText:'Online'}).waitFor();
    await row('45678').getByRole('button',{name:'Check source',exact:true}).click();
    await label('45678').filter({hasText:'Check failed'}).waitFor();
    await row('34567').getByRole('button',{name:'Check source',exact:true}).click();
    await label('34567').filter({hasText:'Online'}).waitFor();
    assert.equal(await label('23456').textContent(),'Not checked','checking three sources leaves a fourth untouched');
    assert.deepEqual(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='catalogue').map(({source,page,mode,query})=>({source,page,mode,query:query??null}))),[
      {source:'12345',page:1,mode:'popular',query:null},
      {source:'45678',page:1,mode:'popular',query:null},
      {source:'34567',page:1,mode:'popular',query:null},
    ]);
    const colors = await Promise.all(['12345','45678'].map(id=>label(id).locator('.tsugi-source-health-dot').evaluate(node=>getComputedStyle(node).backgroundColor)));
    assert.notEqual(colors[0],colors[1],'working and failed dots differ without relying on color for the label');
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await row('45678').evaluate(node=>node.scrollWidth<=node.clientWidth+1),'status actions do not overflow the row');
      if (screenshotDir) {
        await mkdir(screenshotDir,{recursive:true});
        await row('45678').screenshot({path:join(screenshotDir,`source-health-manga-${width}.png`)});
      }
    }
    await manga.getByRole('button',{name:'App settings',exact:true}).click();
    const health = page.locator('[data-ui="source-health-settings"]');
    await health.getByRole('heading',{name:'Source Health',exact:true}).waitFor();
    const toggle = health.getByRole('button',{name:'Source Health',exact:true});
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    const panelId = await toggle.getAttribute('aria-controls');
    const panel = health.locator(`[id="${panelId}"]`);
    await panel.waitFor({state:'hidden'});
    assert.equal(await health.getByRole('listitem').count(),0,'closed report takes no list space');
    const closedHeight = (await health.boundingBox()).height;
    for (const width of [1440,390]) {
      await page.setViewportSize({width,height:900});
      await toggle.scrollIntoViewIfNeeded();
      assert.ok(await toggle.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.getBoundingClientRect().height>=44),'compact disclosure has a usable target');
      if (screenshotDir) await health.screenshot({path:join(screenshotDir,`source-health-collapsed-${width}.png`)});
    }
    await toggle.focus();
    await page.keyboard.press('Enter');
    const reportRow = health.getByRole('listitem').filter({hasText:'Unavailable source'});
    await reportRow.getByText('Check failed',{exact:true}).waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true');
    assert.ok((await health.boundingBox()).height>closedHeight*2,'expansion reveals the report on demand');
    assert.match(await reportRow.textContent(),/Catalogue: Check failed/);
    if (screenshotDir) await health.screenshot({path:join(screenshotDir,'source-health-expanded-390.png')});
    await page.keyboard.press('Space');
    await panel.waitFor({state:'hidden'});
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.ok(await toggle.evaluate(node=>document.activeElement===node),'closing the report retains keyboard focus');
    await toggle.click();
    await reportRow.waitFor({state:'visible'});
    await page.getByRole('dialog',{name:'App settings',exact:true}).getByRole('button',{name:'Close',exact:true}).click();
    await manga.getByRole('button',{name:'App settings',exact:true}).click();
    assert.equal(await toggle.getAttribute('aria-expanded'),'false','each settings visit starts compact');
    await page.getByRole('button',{name:'Create support summary',exact:true}).click();
    const summary = page.getByRole('textbox',{name:'Support summary preview'});
    const report = JSON.parse(await summary.inputValue());
    assert.equal(report.sourceHealth.manga.outcomes.online,2);
    assert.equal(report.sourceHealth.manga.outcomes.failed,1);
    assert.doesNotMatch(JSON.stringify(report),/Original source|Unavailable source|12345|45678/);
    assert.equal(await page.evaluate(()=>window.__readerFixture.requests.filter(a=>a.kind==='catalogue').length),3,'opening Settings and exporting counts sends no probes');
    console.log('PASS: Source Health is collapsed by default, expands by keyboard, retains source-specific results and exports redacted counts without extra requests.');
    await page.setViewportSize({width:1440,height:900});
    await page.goto(origin);
    await manga.getByRole('button',{name:'Browse',exact:true}).click();
    await page.evaluate(()=>window.__readerFixture.enableMangaRefreshFixture());
    await row('12345').getByRole('button',{name:/Original source/}).click();
    const card = manga.locator('.tsugi-manga-card').filter({hasText:'Tsugi Original Fixture'});
    const warning = manga.locator('[data-ui="reader-refresh-warning"]');
    await card.click();
    await warning.getByText('Source extension reported missing issue data.',{exact:true}).waitFor();
    await manga.locator('[data-reader-chapter-id="11"]').waitFor();
    await manga.getByRole('button',{name:'Back',exact:true}).click();
    await manga.locator('[data-ui="source-health-label"]').filter({hasText:'Limited'}).waitFor();
    await card.click();
    await warning.waitFor();
    await page.evaluate(()=>{window.__readerFixture.mangaRefreshFailure=false;});
    await warning.getByRole('button',{name:'Retry refresh',exact:true}).click();
    await warning.waitFor({state:'hidden'});
    await manga.locator('[data-reader-chapter-id="11"]').waitFor();
    await manga.getByRole('button',{name:'Back',exact:true}).click();
    await manga.locator('[data-ui="source-health-label"]').filter({hasText:'Online'}).waitFor();
    console.log('PASS: partial source refresh keeps saved issues readable, marks source Limited, and clears the warning after a successful explicit retry.');
  } finally { await page.close(); }
}
