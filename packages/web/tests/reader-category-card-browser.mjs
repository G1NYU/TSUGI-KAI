import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyReaderCategoryCardBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const title = 'Reincarnation';
  const compactTitle = 'JourneysAcrossFrontiersAndForgottenCitiesWithConstellationsAndUnfinishedLetters';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + ((primary, long) => {
      if (window.top !== window) return;
      localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      const fixture = window.__readerFixture;
      fixture.installed = true;
      fixture.categorySequence = 2;
      fixture.categories = [{ id: 1, name: primary, order: 1 }, { id: 2, name: long, order: 2 }];
    }).toString() + ')(' + JSON.stringify(title) + ',' + JSON.stringify(compactTitle) + ');' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const read = page.locator('[data-page="read"]');
    const rail = read.getByRole('navigation', { name: 'Reading sections' });
    await rail.getByRole('button', { name: 'Categories', exact: true }).click();
    const categoryList = read.getByRole('navigation', { name: 'Custom categories' });
    const category = categoryList.getByRole('button', { name: /^Reincarnation/ });
    const long = categoryList.getByRole('button', { name: /^JourneysAcrossFrontiers/ });
    const hero = read.locator('.yomi-banner h2');
    await category.waitFor();
    assert.ok(await page.evaluate(async () => (await document.fonts.load('800 48px "Outfit"')).some(font => font.status === 'loaded')), 'the bundled Outfit cut loaded');
    const layout = node => node.evaluate(card => {
      const copy = card.querySelector('.yomi-category-copy');
      const heading = copy.querySelector('strong');
      const cardRect = card.getBoundingClientRect();
      const bounds = heading.getBoundingClientRect();
      const covers = card.querySelector('.yomi-cover-stack').getBoundingClientRect();
      const style = getComputedStyle(heading);
      return {
        family: style.fontFamily, size: parseFloat(style.fontSize), weight: Number(style.fontWeight),
        centerError: Math.abs((bounds.left + bounds.right - cardRect.left - cardRect.right) / 2),
        wrapped: bounds.height > parseFloat(style.lineHeight) * 1.5,
        insideCard: bounds.left >= cardRect.left && bounds.right <= cardRect.right &&
          bounds.top >= cardRect.top && bounds.bottom <= cardRect.bottom,
        coverClearance: covers.height === 0 || covers.top >= copy.getBoundingClientRect().bottom + 4,
      };
    });
    const wide = await layout(category);
    assert.match(wide.family, /Outfit/);
    assert.ok(wide.size >= 44 && wide.weight >= 700 && wide.centerError < 1.5 && wide.insideCard);
    assert.equal(await category.locator('img.yomi-category-art').getAttribute('src'), await page.locator('html').getAttribute('data-edition')==='kai'?'/design/gradients/browse.webp':'/design/shared/hero-neon.webp');
    assert.doesNotMatch(await hero.evaluate(node => getComputedStyle(node).fontFamily), /Outfit/, 'only category cards switch type');
    if (screenshotDir) await category.screenshot({ path: join(screenshotDir, 'reader-category-card-wide.png'), animations: 'disabled' });

    await page.setViewportSize({ width: 390, height: 870 });
    const compact = await layout(long);
    assert.ok(compact.size > 30 && compact.centerError < 1.5 && compact.insideCard && compact.wrapped, 'long category names wrap inside a narrow card');
    if (screenshotDir) await long.screenshot({ path: join(screenshotDir, 'reader-category-card-compact.png'), animations: 'disabled' });
    await category.focus();
    await page.keyboard.press('Tab');
    assert.ok(await long.evaluate(el => document.activeElement === el), 'Tab advances to the next category card');
    assert.equal(await long.evaluate(el => getComputedStyle(el).outlineStyle), 'solid', 'keyboard focus is visible');
    await page.keyboard.press('Enter');
    await read.getByRole('heading', { name: compactTitle, exact: true }).waitFor();
    assert.equal(await long.getAttribute('aria-current'), 'page');
    await read.getByRole('checkbox', { name: 'Tsugi Original Fixture', exact: true }).check();
    await long.locator('.yomi-cover-stack .tsugi-manga-cover').waitFor();
    assert.ok((await layout(long)).coverClearance, 'decorative cover art stays below the long title and count');
    await read.getByRole('button', { name: 'Open shelf', exact: true }).click();
    await read.getByRole('button', { name: /^Tsugi Original Fixture/ }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: Category cards center their loaded Outfit titles, wrap long names at 390px, preserve artwork and keep the keyboard shelf flow.');
  } finally { await page.close(); }
}
