import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyReaderDisplayBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(18_000);
  const title = 'Tsugi Original Fixture';
  const base = { mode: 'single', width: 65, gap: false, rtl: false, fit: 'width', background: 'black', focus: false, autoNext: false, wheelZoom: true, resume: false };
  const fixture = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();window.__readerFixture.titleSettingsFixture=true;localStorage.setItem('tsugi-startup-area-v1','"read"');localStorage.setItem('tsugi-onboarding-complete-v1','true');if(!localStorage.getItem('tsugi-reader-preferences'))localStorage.setItem('tsugi-reader-preferences',${JSON.stringify(JSON.stringify(base))});` });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/__tsugi_read/page/')) return route.fulfill({ contentType: 'image/png', body: fixture });
      return url.startsWith(origin + '/') ? route.continue() : route.abort();
    });
    const read = page.locator('[data-page="read"]');
    const reader = page.locator('.tsugi-chapter-reader');
    const settings = reader.locator('[data-ui="reader-settings"]');
    const body = reader.locator('.tsugi-chapter-viewport');
    const open = async name => {
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await read.locator('.tsugi-manga-card').filter({ hasText: name }).click();
      await read.getByRole('button', { name: 'Start or resume reading', exact: true }).click();
      await reader.waitFor();
    };
    const displayed = async indices => page.waitForFunction(
      indices => [...document.querySelectorAll('.tsugi-chapter-reader[data-active="true"] [data-reader-page]')].map(e => Number(e.dataset.readerPage)).join() === indices.join(), indices);
    const openSettings = async () => { await reader.getByRole('button', { name: 'Reader settings', exact: true }).click(); await settings.waitFor(); };
    const closeSettings = async () => { await settings.getByRole('button', { name: 'Close settings', exact: true }).click(); await settings.waitFor({ state: 'hidden' }); };
    const tab = name => settings.getByRole('navigation', { name: 'Reader settings sections' }).getByRole('button', { name, exact: true });
    const pageButton = name => reader.getByRole('button', { name, exact: true });
    await open(title);
    await openSettings();
    for (const [width,height] of [[2048,1124],[390,820]]) {
      await page.setViewportSize({width,height});
      const group=settings.locator('[data-reader-setting="layout"]');
      const design=await group.evaluate(node=>({material:getComputedStyle(node).backgroundImage,overflow:node.scrollWidth-node.clientWidth}));
      assert.ok(design.material.startsWith('linear-gradient')&&design.overflow<=1,JSON.stringify(design));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-chapter-settings-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1200,height:900});
    await settings.getByRole('checkbox', { name: 'Use settings for this title', exact: true }).check();
    await settings.getByRole('button', { name: 'Top to bottom', exact: true }).click();
    await settings.getByRole('button', { name: '90°', exact: true }).click();
    await tab('Controls').click();
    await settings.getByRole('checkbox', { name: /Page-edge clicks/ }).check();
    await tab('Page filters').click();
    await settings.getByRole('slider', { name: 'Brightness' }).fill('80');
    await settings.getByRole('slider', { name: 'Contrast' }).fill('120');
    await settings.getByRole('checkbox', { name: /Grayscale/ }).check();
    await settings.getByRole('checkbox', { name: /Invert colors/ }).check();
    const image = reader.locator('[data-reader-page="0"] img');
    await image.evaluate(img => img.decode());
    const geometry = await image.evaluate(img => {
      const art = img.parentElement.getBoundingClientRect();
      const bounds = img.getBoundingClientRect();
      return { fit: Math.abs(art.width - bounds.width) < 1 && Math.abs(art.height - bounds.height) < 1,
        ratio: art.width / art.height, filter: getComputedStyle(img).filter };
    });
    assert.ok(geometry.fit && Math.abs(geometry.ratio - 1.5) < .02, JSON.stringify(geometry));
    assert.match(geometry.filter, /grayscale\(1\) invert\(1\) brightness\(0.8\) contrast\(1.2\)/);
    assert.equal(await settings.evaluate(el => getComputedStyle(el).filter), 'none');
    for (const width of [1200, 768, 390]) {
      await page.setViewportSize({ width, height: 820 });
      const measure = await settings.locator('..').evaluate(el => {
        const { top, bottom, left, right } = el.getBoundingClientRect();
        const canvas = document.querySelector('.tsugi-chapter-viewport').getBoundingClientRect();
        return { top, bottom, left, right, overflow: el.scrollWidth - el.clientWidth, preview: top - canvas.top };
      });
      assert.ok(measure.right <= width + 1 && measure.left >= -1 && measure.bottom <= 821 && measure.overflow <= 1, JSON.stringify(measure));
      if (width === 390) assert.ok(measure.preview >= 80, 'the bottom drawer leaves the reader visible');
      if (screenshotDir && (width === 1200 || width === 390)) await page.screenshot({path:join(screenshotDir,`reader-page-filters-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({ width: 1200, height: 900 });
    await closeSettings();
    await pageButton('Next page').focus();
    await page.keyboard.press('ArrowDown'); await displayed([1]);
    await page.keyboard.press('ArrowUp'); await displayed([0]);
    const viewport = await body.boundingBox();
    await page.mouse.click(viewport.x + viewport.width * .5, viewport.y + viewport.height * .5); await displayed([0]);
    await page.mouse.click(viewport.x + viewport.width * .5, viewport.y + viewport.height * .85); await displayed([1]);
    await page.mouse.click(viewport.x + viewport.width * .5, viewport.y + viewport.height * .15); await displayed([0]);

    await openSettings();
    await settings.getByRole('button', { name: /Spread Two pages/ }).click();
    await settings.getByRole('checkbox', { name: /Show the first page on its own/ }).check();
    await closeSettings();
    await displayed([0]);
    await pageButton('Next page').click(); await displayed([1, 2]);
    await pageButton('Previous page').click(); await displayed([0]);
    await openSettings();
    await settings.getByRole('button', { name: 'Three pages', exact: true }).click();
    await settings.getByRole('button', { name: 'Right to left', exact: true }).click();
    await closeSettings();
    await pageButton('Next page').focus();
    await page.keyboard.press('ArrowLeft'); await displayed([1, 2, 3]);
    const positions = await reader.locator('[data-reader-page]').evaluateAll(nodes => nodes.map(node => node.getBoundingClientRect().left));
    assert.ok(positions[0] > positions[1] && positions[1] > positions[2], 'RTL lays out all three pages in reading order');
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,'reader-three-page-1200.png'),animations:'disabled'});
    await openSettings();
    await settings.getByRole('button', { name: 'Fit to window', exact: true }).click();
    await closeSettings();
    await page.setViewportSize({width:768,height:900}); await displayed([1,2]);
    await page.setViewportSize({width:390,height:900}); await displayed([1]);
    await page.setViewportSize({width:1200,height:900}); await displayed([1,2,3]);
    await pageButton('Previous page').click(); await displayed([0]);
    await openSettings();
    await settings.getByRole('button', { name: /Scroll Long strip/ }).click();
    await settings.getByRole('checkbox', { name: /Page spacing/ }).check();
    await settings.getByRole('slider', { name: 'Gap between pages' }).fill('28');
    await closeSettings();
    assert.equal(await reader.locator('.tsugi-chapter-pages').evaluate(el => getComputedStyle(el).gap), '28px');
    assert.equal(await reader.getAttribute('data-page-rotation'), '0', 'long strips never rotate individual images');
    await open(title);
    assert.equal(await reader.getAttribute('data-preference-scope'), 'title');
    assert.equal(await reader.locator('.tsugi-chapter-pages').evaluate(el => getComputedStyle(el).gap), '28px');
    await openSettings();
    await tab('Page filters').click();
    await settings.getByRole('button', { name: 'Reset page filters' }).click();
    await reader.locator('[data-reader-page="0"] img').evaluate(img=>img.decode());
    assert.equal(await reader.locator('[data-reader-page="0"] img').evaluate(img=>getComputedStyle(img).filter), 'none');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-reader-preferences'))), base);
    await open('Second reader fixture');
    assert.equal(await reader.getAttribute('data-preference-scope'), 'global');
    await displayed([0]);
    assert.equal(await reader.getAttribute('data-page-axis'), 'horizontal');
    assert.equal(await reader.getAttribute('data-page-rotation'), '0');
    console.log('PASS: Reader vertical paging, click zones, two/three-page RTL spreads, adaptive sizing, solo covers, rotation, page-only filters, strip spacing, narrow drawer, and per-title persistence.');
  } finally { await page.close(); }
}
