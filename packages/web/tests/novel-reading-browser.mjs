import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { novelCardMenu } from './light-novel-browser.mjs';
import { epubFixture, pdfFixture } from './ebook-fixtures.mjs';
import { assertReadingCatFits } from './reader-cat-geometry-browser.mjs';

export async function verifyNovelReadingBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const engineOrigin = origin.replace('127.0.0.1', 'localhost');
  try {
    await page.addInitScript(installDesktopFixture);
    await page.route('**/*', route => {
      const current = new URL(route.request().url()).origin;
      return current === origin || current === engineOrigin ? route.continue() : route.abort();
    });
    const books = page.locator('[data-page="books"]');
    const goToNovels = () => books.getByRole('button', { name: 'Light Novels', exact: true }).click();
    const land = async (novels = true) => {
      await page.locator('.tsugi-world-card[data-world="read"]').click();
      await page.locator('[data-page="read"]').getByRole('button', { name: 'Books', exact: true }).click();
      if (novels) await goToNovels();
    };
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await land(false);
    const librarySettings = books.getByRole('button', { name: 'Reading settings', exact: true });
    const libraryPreferences = books.getByRole('region', { name: 'Book reading defaults' });
    await librarySettings.click();
    assert.equal(await librarySettings.getAttribute('aria-expanded'), 'true');
    await libraryPreferences.getByRole('combobox', { name: 'Text alignment' }).selectOption('justify');
    await libraryPreferences.getByRole('combobox', { name: 'Paragraph spacing' }).selectOption('0.6');
    await libraryPreferences.getByRole('combobox', { name: 'Page margins' }).selectOption('24');
    await libraryPreferences.getByRole('button', { name: 'PDF', exact: true }).click();
    assert.equal(await libraryPreferences.getByRole('combobox', { name: 'Typeface' }).count(),0);
    await libraryPreferences.getByRole('combobox', { name: 'Page fit' }).selectOption('custom');
    await libraryPreferences.getByRole('slider', { name: 'Zoom', exact: true }).fill('125');
    await libraryPreferences.getByRole('combobox', { name: 'Rotation', exact: true }).selectOption('90');
    await libraryPreferences.getByRole('combobox', { name: 'Background', exact: true }).selectOption('paper');
    await page.setViewportSize({ width:390, height:420 });
    assert.ok(await libraryPreferences.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'compact ebook settings do not overflow');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({path:join(screenshotDir,'book-defaults-pdf-narrow.png')});
    }
    await page.keyboard.press('Escape');
    assert.equal(await librarySettings.getAttribute('aria-expanded'), 'false');
    assert.ok(await librarySettings.evaluate(button => button === document.activeElement));
    await page.setViewportSize({ width:1440, height:900 });
    await goToNovels();
    const shelf = page.locator('[data-ui="tsugi-light-novels"]');
    const attach = async (label, file) => {
      await shelf.getByRole('button', { name: 'Add light novel', exact: true }).click();
      const form = shelf.getByRole('form', { name: 'Add light novel', exact: true });
      await form.getByLabel('Novel title').fill(label);
      await form.getByLabel('Choose local ebook').setInputFiles(file);
      await shelf.getByText('Local ebook added to Books.', { exact: false }).waitFor();
      assert.match(await form.getByLabel('Local ebook edition (optional)').locator('option:checked').innerText(), new RegExp(file.name));
      await form.getByRole('button', { name: 'Save light novel', exact: true }).click();
    };
    const card = (name) => shelf.locator('[data-novel-id]').filter({ has: page.getByRole('heading', { name, exact: true }) });
    const open = async (name, action = 'Open local edition') => await (await novelCardMenu(page,card(name))).getByRole('menuitem',{name:action,exact:true}).click();
    const reader = page.locator('[data-ui="tsugi-book-reader"]');
    const preferences = reader.getByRole('button', { name: 'Reading settings', exact: true });
    const contents = reader.getByRole('button', { name: 'Contents', exact: true });
    const show = async control => {if(await control.getAttribute('aria-expanded')!=='true')await control.click();};
    const settingsTab=name=>reader.getByRole('complementary',{name:'Reader settings',exact:true}).getByRole('button',{name,exact:true}).click();
    const back = reader.getByRole('button', { name: 'Back to Light Novels', exact: true });
    const activeChapter = name => reader.locator('[data-ui="book-chapter"]').getByText(name, { exact: true }).waitFor();
    const engine = () => page.frames().find(f => f.url().startsWith(engineOrigin + '/tsugi-books/index.html'));
    const checkStyle = async () => {
      const frame = engine();
      await frame.waitForFunction(() => {
        const view = document.querySelector('foliate-view');
        const doc = view?.renderer.getContents().find(entry => entry.index === 1)?.doc;
        if (!doc?.body) return false;
        const css = doc.defaultView.getComputedStyle(doc.querySelector('p'));
        return css.fontFamily.includes('system-ui') && css.fontSize === '24px' && css.lineHeight === '48px' && css.textAlign === 'justify' &&
          Math.abs(parseFloat(css.marginBlockEnd)-14.4)<0.02 &&
          view.renderer.getAttribute('flow') === 'scrolled' && view.renderer.getAttribute('max-inline-size') === '520px' &&
          view.renderer.getAttribute('margin-left') === '24px' && view.renderer.getAttribute('margin-bottom') === '24px' &&

          doc.defaultView.getComputedStyle(doc.documentElement).backgroundColor === 'rgb(245, 239, 220)';
      });
    };
    await attach('Fixture Novel', { name: 'Fixture.epub', mimeType: 'application/epub+zip', buffer: epubFixture({long: true}) });
    await open('Fixture Novel');
    await activeChapter('Chapter one');
    await show(preferences);
    await settingsTab('Controls');
    const mascotSetting=reader.getByRole('checkbox',{name:'Reading cat',exact:true});
    await mascotSetting.check();
    await preferences.click();
    const mascot=reader.locator('[data-ui="reading-mascot"] svg');
    await assertReadingCatFits(mascot);
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'novel-reading-cat-wide.png')});
    await reader.getByRole('button',{name:'Focus mode',exact:true}).click();
    await mascot.waitFor({state:'hidden'});
    await page.keyboard.press('Escape');
    await mascot.waitFor();
    await reader.getByRole('button',{name:'Fullscreen',exact:true}).click();
    await mascot.waitFor({state:'hidden'});
    await reader.getByRole('button',{name:'Exit fullscreen',exact:true}).click();
    await mascot.waitFor();
    await page.setViewportSize({width:440,height:800});
    await mascot.waitFor({state:'hidden'});
    await page.setViewportSize({width:1440,height:900});
    await assertReadingCatFits(mascot);
    await show(preferences);
    await settingsTab('Controls');
    await mascotSetting.uncheck();
    await preferences.click();
    await mascot.waitFor({state:'hidden'});
    await show(contents);
    assert.equal(await reader.getByRole('button', { name: 'Chapter one', exact: true }).getAttribute('aria-current'), 'location');
    const find = reader.getByRole('searchbox', { name: 'Find a chapter', exact: true });
    await find.fill('no match');
    await reader.getByText('No matching chapters', { exact: true }).waitFor();
    await find.fill('two');
    await reader.getByRole('button', { name: 'Chapter two', exact: true }).click();
    await activeChapter('Chapter two');
    assert.equal(await contents.getAttribute('aria-expanded'), 'true', 'the desktop rail stays visible when changing chapters');
    await show(preferences);
    await settingsTab('Type');
    await reader.getByRole('combobox', { name: 'Typeface' }).selectOption('sans');
    await reader.getByRole('slider', { name: 'Font size' }).fill('24');
    await reader.getByRole('slider', { name: 'Line spacing' }).fill('2');
    await reader.getByRole('button', { name: 'Sepia', exact: true }).click();
    await settingsTab('Layout');
    await reader.getByRole('combobox', { name: 'Reading width' }).selectOption('narrow');
    await reader.getByRole('combobox', { name: 'Page layout' }).selectOption('scrolled');
    await checkStyle();
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({path: join(screenshotDir, 'novel-reading-appearance.png')});
    }
    await page.keyboard.press('Escape');
    assert.equal(await preferences.getAttribute('aria-expanded'), 'false');
    await page.setViewportSize({ width: 390, height: 760 });
    await show(contents);
    assert.equal(await reader.getByRole('button', { name: 'Chapter two', exact: true }).getAttribute('aria-current'), 'location');
    assert.ok(await reader.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'no reader overflow at compact width');
    if (screenshotDir) await page.screenshot({path: join(screenshotDir, 'novel-reading-chapters-narrow.png')});
    await page.keyboard.press('Escape');
    const readingPosition = () => {
      const view = document.querySelector('foliate-view');
      const current = view.lastLocation;
      const start = current.range.startContainer;
      const parent = start.nodeType === 1 ? start : start.parentElement;
      return {
        paragraph: Number(parent?.closest('p')?.textContent?.match(/Paragraph (\d+)/)?.[1]) || 0,
        chapter: current.section.current,
        cfi: current.cfi,
        offset: view.renderer.containerPosition,
      };
    };
    // A compact window with generous text spacing can spend over one
    // viewport on a single paragraph; compare actual location, not page count.
    assert.equal(await contents.getAttribute('aria-expanded'), 'false', 'Escape dismisses the chapter list before reading');
    await engine().evaluate(async () => {
      const view = document.querySelector('foliate-view');
      const doc = view.renderer.getContents().find(entry => entry.index === 1).doc;
      const original = view.next;
      let completion;
      view.next = function() { completion = original.call(this); return completion; };
      try {
        const event = new doc.defaultView.KeyboardEvent('keydown', { key: 'PageDown', bubbles: true, cancelable: true });
        if (doc.body.dispatchEvent(event) || !completion) throw Error('In-book PageDown was not handled');
        await completion;
      } finally { delete view.next; }
    });
    const advance = reader.getByRole('button', { name: 'Next page', exact: true });
    for (let i = 0; i < 2; i++) {
      const previous = await engine().evaluate(readingPosition);
      await advance.click();
      try {
        await engine().waitForFunction(previousCfi => {
          const view = document.querySelector('foliate-view');
          return view.lastLocation.cfi !== previousCfi && view.lastLocation.section.current === 1;
        }, previous.cfi, { timeout: 5000 });
      } catch {
        assert.fail('Navigation did not advance: ' + JSON.stringify({ previous, current: await engine().evaluate(readingPosition) }));
      }
      // The next page action is debounced while Foliate is settling.
      await engine().evaluate(() => new Promise(resolve => setTimeout(resolve, 125)));
    }
    const before = await engine().evaluate(readingPosition);
    assert.ok(before.paragraph > 1, 'reading is inside a paragraph away from the chapter opening: ' + JSON.stringify(before));
    assert.equal(await engine().evaluate(() => document.querySelector('foliate-view').renderer.getContents().some(item => item.doc?.body?.hasAttribute('data-unsafe-script-ran'))), false);
    await back.click();
    await (await novelCardMenu(page,card('Fixture Novel'))).getByRole('menuitem',{name:'Resume reading',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await land();
    await open('Fixture Novel', 'Resume reading');
    await activeChapter('Chapter two');
    await checkStyle();
    const restored = await engine().evaluate(readingPosition);
    assert.ok(Math.abs(restored.paragraph - before.paragraph) <= 2 && restored.paragraph > 1, 'resume returns to the same paragraph or its viewport neighbour: ' + JSON.stringify({before, restored}));
    await page.setViewportSize({ width: 390, height: 420 });
    await show(preferences);
    const shortSettings = reader.getByRole('complementary', { name: 'Reader settings' });
    await settingsTab('Controls');
    const bounds = await shortSettings.locator('.rd-settings-content').evaluate(el => ({ bottom: el.getBoundingClientRect().bottom, viewport: innerHeight, room: el.clientHeight, content: el.scrollHeight }));
    assert.ok(bounds.bottom <= bounds.viewport - 4 && bounds.content > bounds.room, 'short-window settings scroll inside the visible reader: ' + JSON.stringify(bounds));
    await shortSettings.getByText('Reading cat', { exact: true }).scrollIntoViewIfNeeded();
    const cat = shortSettings.getByText('Reading cat', { exact: true });
    assert.ok(await cat.evaluate(el => el.getBoundingClientRect().bottom <= innerHeight - 4), 'last setting remains reachable in a short reader');
    assert.ok(await shortSettings.getByRole('button', { name: 'Close panel' }).evaluate(el => el.getBoundingClientRect().top >= el.closest('aside').getBoundingClientRect().top), 'close control stays visible while settings scroll');
    assert.ok(await shortSettings.locator('.tsugi-book-panel-heading').evaluate(el => el.getBoundingClientRect().top - el.closest('aside').getBoundingClientRect().top <= 2), 'sticky settings header covers the scrolled content');
    if (screenshotDir) await page.screenshot({path: join(screenshotDir, 'novel-reading-short-settings.png')});
    const useBookSettings = reader.getByRole('checkbox', { name: 'Use settings for this book' });
    await useBookSettings.check();
    await settingsTab('Type');
    await shortSettings.getByRole('combobox', { name: 'Paragraph spacing' }).selectOption('0.9');
    await settingsTab('Layout');
    await shortSettings.getByRole('combobox', { name: 'Page margins' }).selectOption('32');
    const customEpub = async () => await engine().waitForFunction(() => {
      const renderer=document.querySelector('foliate-view')?.renderer;
      const doc=renderer?.getContents().find(entry=>entry.index===1)?.doc;
      const paragraph=doc?.querySelector('p');
      return paragraph && renderer.getAttribute('margin-left')==='32px' &&
        Math.abs(parseFloat(doc.defaultView.getComputedStyle(paragraph).marginBlockEnd)-21.6)<0.02;
    });
    await customEpub();
    await page.keyboard.press('Escape');
    await page.setViewportSize({ width: 390, height: 760 });
    await back.click();
    await open('Fixture Novel', 'Resume reading');
    await activeChapter('Chapter two');
    await customEpub();
    await show(preferences);
    await settingsTab('Presets');
    assert.equal(await useBookSettings.isChecked(),true);
    await reader.getByRole('button', { name: 'Use reading defaults', exact: true }).click();
    assert.equal(await useBookSettings.isChecked(),false);
    await checkStyle();
    const afterReset = await engine().evaluate(readingPosition);
    assert.ok(afterReset.chapter===1 && Math.abs(afterReset.paragraph - before.paragraph) <= 3,
      'inheriting EPUB defaults does not rewind the reading position');
    await back.click();

    await attach('Fixture PDF', { name: 'Fixture.pdf', mimeType: 'application/pdf', buffer: pdfFixture() });
    await open('Fixture PDF');
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    assert.equal(await contents.count(), 0, 'PDF does not expose EPUB text styling');
    // Library PDF defaults take effect when the same file is opened from a
    // Light Novel shelf; the actual rotated and zoomed canvas can be panned.
    await engine().waitForFunction(() => {
      const stage=document.querySelector('#stage'), canvas=stage.querySelector('canvas');
      return canvas?.style.width==='990px' && stage.scrollWidth>stage.clientWidth &&
        getComputedStyle(stage).backgroundColor==='rgb(245, 239, 220)';
    });
    await show(preferences);
    assert.equal(await reader.getByRole('combobox', { name: 'Typeface' }).count(),0);
    await reader.getByRole('spinbutton', { name: 'Page', exact: true }).fill('2');
    await reader.getByRole('button', { name: 'Go to page', exact: true }).click();
    await reader.locator('[data-ui="book-progress"]').getByText('100%', { exact: true }).waitFor();
    await engine().evaluate(() => document.querySelector('#stage').scrollTo(300,100));
    await show(preferences);
    await settingsTab('Controls');
    await useBookSettings.check();
    await settingsTab('Layout');
    await reader.getByRole('slider', { name: 'Zoom', exact: true }).fill('150');
    await engine().waitForFunction(() => {
      const stage=document.querySelector('#stage'), canvas=stage.querySelector('canvas');
      return stage.dataset.page==='2' && canvas?.style.width==='1188px' &&
        stage.scrollLeft>100 && stage.scrollTop>25;
    });
    const fit = reader.getByRole('combobox', { name: 'Page fit', exact: true });
    await fit.selectOption('page');
    await engine().waitForFunction(() => {
      const stage=document.querySelector('#stage'), canvas=stage.querySelector('canvas');
      return !!canvas && stage.dataset.page==='2' && stage.scrollWidth<=stage.clientWidth+1 &&
        stage.scrollHeight<=stage.clientHeight+1;
    });
    await fit.selectOption('actual');
    await engine().waitForFunction(() => document.querySelector('#stage canvas')?.style.width==='792px');
    await reader.getByRole('combobox', { name: 'Rotation', exact: true }).selectOption('0');
    await engine().waitForFunction(() => document.querySelector('#stage canvas')?.style.width==='612px');
    await back.click();
    await open('Fixture PDF', 'Resume reading');
    await reader.locator('[data-ui="book-progress"]').getByText('100%', { exact: true }).waitFor();
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    await engine().waitForFunction(() => document.querySelector('#stage')?.dataset.page==='2' &&
      document.querySelector('#stage canvas')?.style.width==='612px');
    await back.click();
    await attach('Second PDF', { name: 'Second.pdf', mimeType: 'application/pdf', buffer: pdfFixture() });
    await open('Second PDF');
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    await engine().waitForFunction(() => document.querySelector('#stage')?.dataset.page==='1' &&
      document.querySelector('#stage canvas')?.style.width==='990px');
    await back.click();
    await open('Fixture PDF', 'Resume reading');
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    await show(preferences);
    await settingsTab('Presets');
    assert.equal(await useBookSettings.isChecked(),true);
    await reader.getByRole('button', { name: 'Use reading defaults', exact: true }).click();
    await engine().waitForFunction(() => document.querySelector('#stage')?.dataset.page==='2' &&
      document.querySelector('#stage canvas')?.style.width==='990px');
    assert.equal(await useBookSettings.isChecked(),false);
    assert.deepEqual(errors, []);
    console.log('PASS: Light Novels imports and opens actual EPUB/PDF; searchable active contents, live saved formatting, keyboard page navigation, paragraph resume after reload and isolated ebook renderer.');
  } finally { await page.close(); }
}
