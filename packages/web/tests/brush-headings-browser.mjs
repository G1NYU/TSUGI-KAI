// Real Read/Books screens with original titles and an authored PDF fixture.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pdfFixture } from './ebook-fixtures.mjs';

export async function assertBrushHeadingSpacing(page, selector, { labelGap = 12, followingGap = 6, labelFreeHero = false } = {}) {
  await page.locator(selector).waitFor();
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(selector => {
    const title = document.querySelector(selector);
    if (!title) return false;
    const style = getComputedStyle(title), context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const ink = context.measureText(title.textContent);
    return parseFloat(style.lineHeight) - ink.actualBoundingBoxAscent - ink.actualBoundingBoxDescent >= parseFloat(style.fontSize) * .07;
  }, selector);
  const ink = await page.locator(selector).evaluate((node, labelFreeHero) => {
    const style = getComputedStyle(node), range = document.createRange();
    range.selectNodeContents(node);
    const lines = [...range.getClientRects()];
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metrics = context.measureText(node.textContent), bounds = node.getBoundingClientRect();
    const top = lines[0].top + metrics.fontBoundingBoxAscent - metrics.actualBoundingBoxAscent;
    const bottom = lines.at(-1).top + metrics.fontBoundingBoxAscent + metrics.actualBoundingBoxDescent;
    const previous = node.previousElementSibling, following = node.nextElementSibling;
    const hero = labelFreeHero ? node.closest('.reader-edition-hero') : null;
    return {
      label: previous ? top - previous.getBoundingClientRect().bottom : null,
      following: following ? following.getBoundingClientRect().top - bottom : null,
      heroTop: hero ? top - hero.getBoundingClientRect().top : null,
      insideCopy: lines.every(line => line.left >= bounds.left - 1 && line.right <= bounds.right + 1),
      leading: parseFloat(style.lineHeight) - metrics.actualBoundingBoxAscent - metrics.actualBoundingBoxDescent,
      size: parseFloat(style.fontSize), lines: lines.length, left: bounds.left, right: bounds.right,
    };
  }, labelFreeHero);
  if (labelFreeHero) {
    assert.equal(ink.label, null, `${selector}: the Manga title is first, without a redundant label`);
    assert.ok(ink.heroTop !== null && ink.heroTop >= labelGap && ink.insideCopy,
      `${selector}: title ink stays inside the hero and its copy column: ${JSON.stringify(ink)}`);
  } else {
    assert.ok(ink.label !== null && ink.label >= labelGap,
      `${selector}: ink clears its label: ${JSON.stringify(ink)}`);
  }
  assert.ok(ink.following !== null && ink.following >= followingGap, `${selector}: ink clears following content: ${JSON.stringify(ink)}`);
  assert.ok(ink.leading >= ink.size * .07, `${selector}: wrapped glyphs do not overlap: ${JSON.stringify(ink)}`);
  assert.ok(ink.left >= 0 && ink.right <= page.viewportSize().width, `${selector}: title stays within the viewport`);
  return ink;
}

function installOriginalHeadingFixture(title) {
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
  window.__readerFixture.heroFeatured = true;
  const host = window.aiostreamsApp, subscribe = host.subscribe.bind(host);
  const rename = value => {
    if (Array.isArray(value)) return value.map(rename);
    if (!value || typeof value !== 'object') return value;
    return Object.fromEntries(Object.entries(value).map(([key, entry]) => [key, key === 'title' && entry === 'Tsugi Original Fixture' ? title : rename(entry)]));
  };
  host.subscribe = listener => subscribe(message => listener(message.type === 'read-result' ? { ...message, data: rename(message.data) } : message));
}

export async function verifyBrushHeadingsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const title = 'Following the Evening Light Across the Valley';
  const category = 'Evening journeys through changing worlds';
  const read = page.locator('[data-page="read"]'), rail = read.locator('.tsugi-reading-rail');
  const capture = async name => {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await page.screenshot({ path: join(screenshotDir, name + '.png'), animations: 'disabled', timeout: 10_000 });
  };
  const check = async (selector, options) => {
    const ink = await assertBrushHeadingSpacing(page, selector, options);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), 'Reading page has no horizontal overflow');
    return ink;
  };
  try {
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript(installDesktopFixture);
    await page.addInitScript(installOriginalHeadingFixture, title);
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
    await page.route('**/__tsugi_read/page/*', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await read.getByRole('heading', { name: title, exact: true }).waitFor();
    assert.ok((await check('[data-page="read"] .tsugi-spotlight-copy h2')).lines >= 2, 'Read spotlight uses a long original title');
    await capture('61-read-brush-title-desktop');
    await page.setViewportSize({ width: 440, height: 900 });
    await check('[data-page="read"] .tsugi-spotlight-copy h2');
    await capture('62-read-brush-title-narrow');

    await page.setViewportSize({ width: 1440, height: 900 });
    await read.locator('.tsugi-manga-card').filter({ hasText: title }).click();
    // The approved Manga detail removes its eyebrow. Don't measure the busy
    // preview or invent a label: verify the real hero boundary and ink instead.
    const mangaTitle = '[data-page="read"] .reader-manga-edition .reader-edition-hero h2';
    assert.ok((await check(mangaTitle, { labelFreeHero: true })).lines >= 2,
      'the Manga edition wraps its long title without clipping');
    await capture('63-series-brush-title-desktop');
    const mangaEdges = () => read.evaluate(root => {
      const content = root.querySelector('.tsugi-reading-content');
      const style = getComputedStyle(content);
      const right = selector => root.querySelector(selector).getBoundingClientRect().right;
      return {
        start: parseFloat(style.paddingInlineStart), end: parseFloat(style.paddingInlineEnd),
        overflow: content.scrollWidth - content.clientWidth,
        edges: ['.tsugi-manga-global-search', '.reader-manga-edition .reader-edition-hero', '.reader-manga-edition .yomi-series-body'].map(right),
      };
    });
    const checkSearchDisc = async (width, direction = 'ltr') => {
      const field = read.locator('.tsugi-reading-header > .tsugi-manga-global-search');
      const control = await field.evaluate((form, dir) => {
        form.dir = dir;
        const bounds = form.getBoundingClientRect();
        const button = form.querySelector('[data-tsugi-search-action="submit"]');
        const disc = button.getBoundingClientRect();
        const style = getComputedStyle(form);
        const border = parseFloat(style.borderInlineEndWidth);
        const end = dir === 'rtl' ? disc.left - bounds.left : bounds.right - disc.right;
        form.removeAttribute('dir');
        return { end, border, width: disc.width, height: disc.height, disabled: button.disabled };
      }, direction);
      if (screenshotDir && direction === 'ltr') await field.screenshot({path:join(screenshotDir,'manga-search-disc-'+width+'.png')});
      assert.ok(Math.abs(control.end - control.border - 3) < 1, `Manga search uses the Music bar's inset at ${width}px, ${direction}: ${JSON.stringify(control)}`);
      assert.equal(control.width, 44, 'Submit uses the shared Music bar hit target');
      assert.equal(control.height, control.width, 'Submit stays circular');
      assert.ok(control.disabled, 'An empty query is still disabled');
    };
    await page.setViewportSize({ width: 2048, height: 1124 });
    const wide = await mangaEdges();
    assert.equal(wide.start, 32, 'Series keeps the desktop sidebar inset');
    assert.equal(wide.end, 16, 'Series uses a compact right gutter at the reported desktop size');
    assert.ok(wide.edges.every(edge => Math.abs(edge - wide.edges[0]) <= 1), 'Series search, hero and chapter body share the right edge');
    assert.ok(wide.overflow <= 1, 'Series does not scroll horizontally at desktop width');
    await checkSearchDisc(2048);
    await checkSearchDisc(2048, 'rtl');

    await page.setViewportSize({ width: 440, height: 900 });
    await check(mangaTitle, { labelFreeHero: true });
    const compact = await mangaEdges();
    assert.equal(compact.start, 12, 'Series keeps its compact left inset');
    assert.equal(compact.end, compact.start, 'Series keeps balanced compact insets');
    assert.ok(compact.overflow <= 1, 'Series does not scroll horizontally at compact width');
    await capture('64-series-brush-title-narrow');
    await checkSearchDisc(440);

    const mangaSearch = read.getByRole('textbox', { name: 'Global manga search', exact: true });
    const mangaSubmit = read.locator('.tsugi-reading-header').getByRole('button', { name: 'Search', exact: true });
    await mangaSearch.fill(title);
    await mangaSubmit.hover();
    assert.ok(await mangaSubmit.isEnabled(), 'Entering a title enables search');
    await mangaSearch.press('Enter');
    await read.getByRole('heading', { name: 'Global search', exact: true }).waitFor();
    console.log('PASS: Manga search uses the Music bar inset and 44px action at 2048px and 440px, mirrors in RTL and preserves keyboard submission.');

    await page.setViewportSize({ width: 1440, height: 900 });
    await rail.getByRole('button', { name: 'Categories', exact: true }).click();
    await check('[data-page="read"] .yomi-banner h2');
    await read.getByRole('textbox', { name: 'New category', exact: true }).fill(category);
    await read.getByRole('button', { name: 'Create category', exact: true }).click();
    await read.locator('.yomi-category-copy strong').filter({ hasText: category }).waitFor();
    await check('[data-page="read"] .yomi-category-copy strong');
    await page.setViewportSize({ width: 440, height: 900 });
    await check('[data-page="read"] .yomi-banner h2');
    await check('[data-page="read"] .yomi-category-copy strong');
    await capture('65-category-brush-title-narrow');

    await page.setViewportSize({ width: 1440, height: 900 });
    await rail.getByRole('button', { name: 'Books', exact: true }).click();
    const books = page.locator('[data-page="books"]');
    for(const width of [2048,1440,1024,768,390]){
      await page.setViewportSize({width,height:900});
      const selector='[data-page="books"] .tsugi-spotlight-copy h2';
      assert.equal((await check(selector)).lines,1,'Book introduction is one line at '+width);
      assert.ok(await page.locator(selector).evaluate(node=>{
        const range=document.createRange();range.selectNodeContents(node);
        const title=range.getBoundingClientRect(),hero=node.closest('.tsugi-spotlight').getBoundingClientRect();
        return Math.abs(title.left+title.width/2-hero.left-hero.width/2)<2;
      }),'book introduction is centered across the illustration at '+width);
      if(width===390){
        const spacing=await books.evaluate(root=>{
          const box=el=>el.getBoundingClientRect();
          const hero=root.querySelector('.tsugi-spotlight');
          const credit=hero.querySelector('.tsugi-landscape-credit');
          const importButton=box(hero.querySelector('.tsugi-spotlight-copy button'));
          const fields=[...root.querySelectorAll('.tsugi-reading-filters select')];
          const ctx=document.createElement('canvas').getContext('2d');
          const widths=fields.map(el=>{
            const style=getComputedStyle(el);
            ctx.font=style.fontSize+' '+style.fontFamily;
            return box(el).width-ctx.measureText(el.selectedOptions[0].textContent).width-30;
          });
          return {creditGap:(credit?box(credit).top:box(hero).bottom)-importButton.bottom,widths};
        });
        assert.ok(spacing.creditGap>=8&&spacing.widths.every(width=>width>=0),'book filters and attribution leave readable breathing room '+JSON.stringify(spacing));
      }
      if([2048,390].includes(width))await capture('68-centered-books-hero-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
    await books.getByLabel('Choose ebook files').setInputFiles({ name: title + '.pdf', mimeType: 'application/pdf', buffer: pdfFixture() });
    await books.locator('.tsugi-manga-card').filter({ hasText: title }).click();
    await check('[data-page="books"] #book-detail-title');
    await capture('66-books-brush-title-desktop');
    await page.setViewportSize({ width: 440, height: 900 });
    await check('[data-page="books"] #book-detail-title');
    await capture('67-books-brush-title-narrow');

    await page.goto(origin + '/?readerSetup=1', { waitUntil: 'domcontentloaded' });
    await check('[data-page="read-setup"] .yomi-banner h2');
    await capture('68-read-setup-brush-title-narrow');
    await page.setViewportSize({ width: 1440, height: 900 });
    await check('[data-page="read-setup"] .yomi-banner h2');
    assert.deepEqual(errors, [], 'Font measurement and reading navigation produce no browser errors');
    console.log('PASS: loaded brush glyphs clear labels or label-free hero edges, wrapped lines and following content in Read/Books spotlights, long series/book titles, category cards and setup at desktop and narrow sizes.');
  } catch (error) {
    await capture('brush-headings-failure').catch(() => {});
    throw error;
  } finally { await page.close(); }
}
