import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { epubFixture, pdfFixture } from './ebook-fixtures.mjs';

export async function verifyEpubReadingWidthBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport:{ width:1440, height:900 }, locale:'en-GB', reducedMotion:'reduce' });
  page.setDefaultTimeout(20_000);
  const engineOrigin = origin.replace('127.0.0.1', 'localhost');
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript(installDesktopFixture);
    await page.route('**/*', route => {
      const requestOrigin = new URL(route.request().url()).origin;
      return requestOrigin === origin || requestOrigin === engineOrigin ? route.continue() : route.abort();
    });
    const land = async () => {
      await page.locator('.tsugi-world-card[data-world="read"]').click();
      await page.locator('[data-page="read"]').getByRole('button', { name:'Books', exact:true }).click();
    };
    await page.goto(origin, { waitUntil:'domcontentloaded' });
    await land();
    const books = page.locator('[data-page="books"]');
    const reader = books.locator('[data-ui="tsugi-book-reader"]');
    const appearance = reader.getByRole('button', { name:'Reading settings', exact:true });
    const contents = reader.getByRole('button', { name:'Contents', exact:true });
    const panel = reader.getByRole('complementary', { name:'Reader settings', exact:true });
    const show = async (control) => {if(await control.getAttribute('aria-expanded')!=='true')await control.click();};
    const widthMode = panel.getByRole('combobox', { name:'Reading width', exact:true });
    const slider = panel.getByRole('slider', { name:'Maximum width', exact:true });
    const engine = () => page.frames().find(frame => frame.url().startsWith(engineOrigin + '/tsugi-books/index.html'));
    const readWidth = async expected => {
      const frame = engine();
      assert.ok(frame, 'ebook uses the separate renderer origin');
      await frame.waitForFunction(target => {
        const view = document.querySelector('foliate-view');
        return view?.lastLocation && view.renderer?.getAttribute('max-inline-size') === target;
      }, expected + 'px');
    };
    const actualTextWidth = () => engine().evaluate(() => {
      const view = document.querySelector('foliate-view');
      const doc = view.renderer.getContents().find(entry => entry.index === view.lastLocation.section.current).doc;
      return doc.body.getBoundingClientRect().width;
    });
    const readingParagraph = () => {
      const location = document.querySelector('foliate-view')?.lastLocation;
      const start = location?.range?.startContainer;
      const element = start?.nodeType === 1 ? start : start?.parentElement;
      return Number(element?.closest('p')?.textContent?.match(/Paragraph (\d+)/)?.[1]) || 0;
    };
    const chapterTwo = () => reader.locator('[data-ui="book-chapter"]').getByText('Chapter two', { exact:true }).waitFor();
    await books.getByLabel('Choose ebook files').setInputFiles([
      { name:'Width test EPUB.epub', mimeType:'application/epub+zip', buffer:epubFixture({ long:true }) },
      { name:'Width test PDF.pdf', mimeType:'application/pdf', buffer:pdfFixture() },
    ]);
    await books.locator('.tsugi-manga-card').filter({ hasText:'Width test EPUB' }).click();
    await books.getByRole('button', { name:'Read book', exact:true }).click();
    await show(contents);
    await reader.getByRole('button', { name:'Chapter two', exact:true }).click();
    await chapterTwo();
    await readWidth(640);

    await show(appearance);
    await panel.getByRole('button',{name:'Layout',exact:true}).click();
    assert.equal(await slider.count(), 0, 'presets do not add a permanent settings row');
    await panel.getByRole('combobox', { name:'Page layout' }).selectOption('scrolled');
    await widthMode.selectOption('custom');
    await slider.fill('440');
    await slider.press('ArrowRight');
    assert.equal(await slider.inputValue(), '460');
    assert.equal(await slider.getAttribute('aria-valuetext'), '460 pixels');
    await readWidth(460);
    const narrow = await actualTextWidth();
    await slider.fill('880');
    await readWidth(880);
    const wide = await actualTextWidth();
    assert.ok(wide - narrow >= 300, `custom width reflows the rendered EPUB (${narrow}px to ${wide}px)`);
    await chapterTwo();
    await widthMode.selectOption('wide');
    await readWidth(760);
    await widthMode.selectOption('custom');
    assert.equal(await slider.inputValue(), '880', 'switching presets remembers the custom value');
    await readWidth(880);
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive:true });
      await slider.scrollIntoViewIfNeeded();
      await page.screenshot({ path:join(screenshotDir, 'epub-custom-width-desktop.png'), animations:'disabled' });
    }

    await page.setViewportSize({ width:390, height:520 });
    await slider.scrollIntoViewIfNeeded();
    await readWidth(880);
    const compact = await actualTextWidth();
    assert.ok(compact <= 390 && compact < wide, `compact viewport clamps the visible text (${compact}px)`);
    assert.ok(await panel.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'settings remain within the compact panel');
    if (screenshotDir) await page.screenshot({ path:join(screenshotDir, 'epub-custom-width-compact.png'), animations:'disabled' });
    await page.keyboard.press('Escape');
    assert.ok(await appearance.evaluate(el => el === document.activeElement), 'closing settings restores toolbar focus');
    const turn = reader.getByRole('button', { name:'Next page', exact:true });
    for (let i=0; i<2; i++) {
      const before = await engine().evaluate(() => document.querySelector('foliate-view').lastLocation.cfi);
      await turn.click();
      await engine().waitForFunction(cfi => document.querySelector('foliate-view').lastLocation.cfi !== cfi, before);
      await engine().evaluate(() => new Promise(resolve => setTimeout(resolve, 125)));
    }
    const savedParagraph = await engine().evaluate(readingParagraph);
    assert.ok(savedParagraph > 1, 'resume is tested away from the chapter opening');
    await reader.getByRole('button', { name:'Back to books', exact:true }).click();
    await books.locator('.tsugi-manga-card').filter({ hasText:'Tsugi Original EPUB' }).waitFor();

    await page.reload({ waitUntil:'domcontentloaded' });
    await land();
    await books.locator('.tsugi-manga-card').filter({ hasText:'Tsugi Original EPUB' }).click();
    await books.getByRole('button', { name:'Resume reading', exact:true }).click();
    await chapterTwo();
    await readWidth(880);
    const restoredParagraph = await engine().evaluate(readingParagraph);
    assert.ok(restoredParagraph > 1 && Math.abs(restoredParagraph - savedParagraph) <= 2,
      `saved width and reading position restore together (${savedParagraph} to ${restoredParagraph})`);
    await show(appearance);
    await panel.getByRole('button',{name:'Layout',exact:true}).click();
    assert.equal(await widthMode.inputValue(), 'custom');
    assert.equal(await slider.inputValue(), '880');
    await panel.getByRole('combobox', { name:'Page layout' }).selectOption('paginated');
    await readWidth(880);
    await chapterTwo();
    await reader.getByRole('button', { name:'Back to books', exact:true }).click();

    await books.locator('.tsugi-manga-card').filter({ hasText:'Width test PDF' }).click();
    await books.getByRole('button', { name:'Read book', exact:true }).click();
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    await show(appearance);
    await panel.getByRole('combobox', { name:'Page fit', exact:true }).waitFor();
    assert.equal(await widthMode.count(), 0, 'custom width does not apply to PDF pages');
    assert.equal(await slider.count(), 0);
    assert.deepEqual(errors, []);
    console.log('PASS: custom EPUB width reflows the actual ebook, fits compact windows, persists alongside reading position, and leaves PDF display unchanged.');
  } finally { await page.close(); }
}
