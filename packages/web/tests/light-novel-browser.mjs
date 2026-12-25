import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pdfFixture } from './ebook-fixtures.mjs';
import { assertPendingReaderArt } from './reader-resume-browser.mjs';

export async function novelCardMenu(page,card){
  const button=card.getByRole('button',{name:/^More actions for /});
  await button.click();
  const menu=page.getByRole('menu');
  await menu.waitFor();
  return menu;
}

export async function verifyLightNovelShelfBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const localBookOrigin = new URL(origin);
  localBookOrigin.hostname = 'localhost';
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();if(window.top===window){localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');window.__readerFixture.installed=true;}` });
    await page.route('**/*', route => {
      const url = route.request().url();
      return url.startsWith(origin + '/') || url.startsWith(localBookOrigin.origin + '/tsugi-books/')
        ? route.continue() : route.abort();
    });
    const reader = page.locator('[data-page="read"]');
    const books = page.locator('[data-page="books"]');
    const shelf = books.locator('[data-ui="tsugi-light-novels"]');
    const novels = books.getByRole('button', { name: 'Light Novels', exact: true });
    const booksNav = books.getByRole('button', { name: 'Books', exact: true });
    const form = shelf.getByRole('form');
    const shelfRows = shelf.getByRole('list', { name: 'Saved light novels' });
    const save = () => form.getByRole('button', { name: 'Save light novel', exact: true }).click();
    const card = name => shelfRows.getByRole('listitem').filter({ has: page.getByRole('heading', { name, exact: true }) });
    async function openShelf() {
      await reader.getByRole('button', { name: 'Books', exact: true }).click();
      await novels.click();
      await shelf.waitFor();
    }
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await reader.getByRole('button', { name: 'Books', exact: true }).click();
    await books.getByLabel('Choose ebook files').setInputFiles({
      name: 'Local fiction fixture.pdf', mimeType: 'application/pdf', buffer: pdfFixture(),
    });
    await books.locator('.tsugi-manga-card').filter({ hasText: 'Local fiction fixture' }).waitFor();
    await novels.click();
    assert.equal(await novels.getAttribute('aria-current'), 'page');
    await shelf.getByRole('heading', { name: 'No light novels saved', exact: true }).waitFor();
    const emptyArt=shelf.locator('.tsugi-reading-empty .tsugi-shelf-illustration');
    assert.match(await emptyArt.getAttribute('src'),/light-novel-paperback[.]/);
    assert.equal(await emptyArt.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
    if(screenshotDir)await shelf.locator('.tsugi-reading-empty').screenshot({path:join(screenshotDir,'novels-empty-state.png'),animations:'disabled'});
    assert.equal(await shelf.getByText('Local fiction fixture', { exact: true }).count(), 0, 'ordinary books stay out of the novel shelf');

    await shelf.getByRole('button', { name: 'Add light novel', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.closest('label')?.textContent?.trim() === 'Novel title');
    await form.getByLabel('Novel title').fill('Zeta Novel');
    await form.getByLabel('Edition or translation (optional)').fill('Japanese paperback');
    await form.getByLabel('Reading status').selectOption('reading');
    await form.getByLabel('Volumes read').fill('3');
    await form.getByLabel('Chapters read').fill('19');
    const bookLink = form.getByLabel('Local ebook edition (optional)');
    await bookLink.selectOption({ index: 1 });
    await save();
    await card('Zeta Novel').getByText('Volumes read: 3', { exact: true }).waitFor();
    await card('Zeta Novel').getByText('Chapters read: 19', { exact: true }).waitFor();
    const zeta=card('Zeta Novel');
    assert.equal(await zeta.locator('button').count(),2,'cover and compact menu are the only visible card controls');
    await zeta.locator('.tsugi-novel-cover-button').click({button:'right'});
    await page.getByRole('menuitem',{name:'Open local edition',exact:true}).waitFor();
    await page.keyboard.press('Escape');

    await shelf.getByRole('button', { name: 'Add light novel', exact: true }).click();
    await form.getByLabel('Novel title').fill('Alpha Novel');
    await save();
    await card('Alpha Novel').waitFor();
    await shelf.getByLabel('Sort light novels').selectOption('title');
    assert.deepEqual(await shelfRows.getByRole('heading').allTextContents(), ['Alpha Novel', 'Zeta Novel']);
    await shelf.getByLabel('Light novel status filter').selectOption('reading');
    assert.deepEqual(await shelfRows.getByRole('heading').allTextContents(), ['Zeta Novel']);
    await shelf.getByLabel('Light novel status filter').selectOption('all');
    await shelf.getByLabel('Search light novels').fill('Japanese');
    assert.deepEqual(await shelfRows.getByRole('heading').allTextContents(), ['Zeta Novel']);
    await shelf.getByLabel('Search light novels').clear();

    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'light-novel-shelf-wide.png') });
    }
    await page.setViewportSize({ width: 600, height: 900 });
    await zeta.getByRole('button',{name:'More actions for Zeta Novel'}).press('Enter');
    await page.getByRole('menuitem',{name:'Edit',exact:true}).click();
    await form.getByLabel('Novel title').waitFor();
    assert.equal(await form.getByLabel('Novel title').evaluate(node=>node===document.activeElement),true,'menu action moves focus to the editor');
    assert.ok(await form.evaluate(node => node.scrollWidth <= node.clientWidth + 1), 'no horizontal overflow in the narrow editor');
    await form.getByLabel('Chapters read').fill('20');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'light-novel-editor-narrow.png') });
    await save();
    await card('Zeta Novel').getByText('Chapters read: 20', { exact: true }).waitFor();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.addInitScript(()=>{
      if(window.top!==window)return;
      window.__novelShelfFrames=[];
      const sample=()=>{
        const view=document.querySelector('[data-ui="tsugi-light-novels"]');
        if(view?.getClientRects().length&&view.querySelector('.tsugi-novel-header')){
          window.__novelShelfFrames.push(!!view.querySelector('[data-read-hero="novels"]'));
          if(window.__novelShelfFrames.length>=6)return;
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await page.reload({ waitUntil: 'domcontentloaded' });
    await openShelf();
    await page.waitForFunction(()=>window.__novelShelfFrames.length>=6);
    assert.ok(await page.evaluate(()=>window.__novelShelfFrames.every(Boolean)),
      'a saved novel shelf is never painted with a detached header before its hero');
    const pending=shelf.locator('[data-read-hero="novels"] [data-ui="series-backdrop"][data-artwork-kind="fallback"]');
    await pending.waitFor();
    for(const width of [2560,440]){
      await page.setViewportSize({width,height:width===2560?1440:820});
      await assertPendingReaderArt(pending,width);
      assert.equal(await shelf.locator('[data-read-hero=novels] .tsugi-novel-destinations').evaluate(nav=>getComputedStyle(nav).backgroundColor),'rgba(0, 0, 0, 0)','novel navigation does not paint a strip over the hero');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-light-novels-before-art-'+width+'.png')});
    }
    await page.setViewportSize({width:1440,height:900});
    await card('Zeta Novel').getByText('Volumes read: 3', { exact: true }).waitFor();
    await card('Zeta Novel').getByText('Chapters read: 20', { exact: true }).waitFor();

    await (await novelCardMenu(page,zeta)).getByRole('menuitem',{name:'Open local edition',exact:true}).click();
    const bookReader = books.locator('[data-ui="tsugi-book-reader"]');
    await bookReader.waitFor();
    await bookReader.getByRole('button', { name: 'Back to Light Novels', exact: true }).click();
    await card('Zeta Novel').getByText('Chapters read: 20', { exact: true }).waitFor();
    let actions=await novelCardMenu(page,zeta);
    await actions.getByRole('menuitem',{name:'Remove from shelf',exact:true}).click();
    await actions.getByRole('menuitem',{name:'Cancel',exact:true}).click();
    await page.keyboard.press('Escape');
    assert.ok(await zeta.isVisible(),'cancel leaves the entry on the shelf');
    actions=await novelCardMenu(page,zeta);
    await actions.getByRole('menuitem',{name:'Remove from shelf',exact:true}).click();
    await actions.getByRole('menuitem',{name:'Confirm removal',exact:true}).click();
    await card('Zeta Novel').waitFor({ state: 'detached' });
    await booksNav.click();
    await books.locator('.tsugi-manga-card').filter({ hasText: 'Local fiction fixture' }).waitFor();
    assert.deepEqual(errors, []);
    console.log('PASS: Light Novels remembers explicit editions, separate status/chapter/volume progress, search/sort, and opens an existing local book without reclassifying or deleting it.');
  } finally { await page.close(); }
  await verifyCatalogueBrowser({ browser, origin, installDesktopFixture, screenshotDir });
}

export async function verifyCatalogueBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const localBookOrigin = new URL(origin);
  localBookOrigin.hostname = 'localhost';
  const errors = [];
  const requests = [];
  const starterRequests = [];
  const previewRequests = [];
  const coverDetails=[];
  const coverTemplate='https://cdn.mangabaka.org/plain/w{width}/aHR0cHM6Ly9lLmlvL2MuanBn.{format}';
  const fixture = (id, title, patch = {}) => ({
    id, titles: [{ title, language: 'en', is_primary: true }], type: 'novel', state: 'active',
    merged_with: null, content_rating: 'safe', authors: ['Fixture Author'], published: { start_date: '2021-01-30' }, ...patch,
  });
  const sourceRequests=[];
  const unexpectedPluginRequests=[];
  let failDirectory=true;
  let failStarter=true;
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();if(window.top===window){localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');window.__readerFixture.installed=true;}` });
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.hostname === 'j-novel.club') { previewRequests.push(url.href);return route.abort(); }
      if (url.hostname === 'raw.githubusercontent.com') {
        if (url.pathname !== '/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json') {
          unexpectedPluginRequests.push(url.href);
          return route.abort();
        }
        sourceRequests.push(route.request().headers());
        const headers={'access-control-allow-origin':'*'};
        if(failDirectory)return route.fulfill({status:503,headers});
        return route.fulfill({headers,json:[
          {id:'public',name:'Novel source',lang:'English',site:'https://novels.example.org/',url:'https://raw.githubusercontent.com/LNReader/lnreader-plugins/bundle.js'},
          {id:'disabled',name:'Local source',lang:'Français',site:'https://127.0.0.1/',customCSS:'https://raw.githubusercontent.com/LNReader/lnreader-plugins/custom.css'},
        ]});
      }
      if(url.origin === 'https://cdn.mangabaka.org')
        return route.fulfill({ contentType:'image/gif', body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64') });
      if(url.origin === 'https://api.mangabaka.org' && url.pathname === '/v2/series/501') {
        coverDetails.push(route.request().headers());
        return route.fulfill({ json:{ status:200, data:fixture(501, 'Catalogue fixture', {cover:{url_template:coverTemplate}}) },
          headers:{'Access-Control-Allow-Origin':'*'} });
      }
      if (url.origin === 'https://api.mangabaka.org' && url.pathname === '/v2/series/search') {
        const q = url.searchParams.get('q');
        if (q === null) {
          starterRequests.push({ url, headers: route.request().headers() });
          if (failStarter) return route.fulfill({ status:503, headers:{'Access-Control-Allow-Origin':'*'} });
          return route.fulfill({ headers:{'Access-Control-Allow-Origin':'*'}, json:{status:200,data:[
            fixture(701, 'Starter novel', {cover:{url_template:coverTemplate}}),
            fixture(702, 'Bad starter type', {type:'manga'}),
            fixture(703, 'Another starter novel'),
            fixture(704, 'Excluded starter rating', {content_rating:'suggestive'}),
          ]} });
        }
        requests.push({ url, headers: route.request().headers() });
        if (q === 'rate limited') return route.fulfill({ status: 429, headers: { 'Access-Control-Allow-Origin': '*', 'Retry-After': '8' } });
        const results = q === 'no match' ? []
          : q === 'different alias' ? [fixture(501, 'Catalogue alias')]
            : [fixture(501, 'Catalogue fixture', {cover:{url_template:coverTemplate}}), fixture(502, 'Manga adaptation', { type: 'manga' }),
              fixture(503, 'Hidden rating', { content_rating: 'pornographic' }), fixture(504, 'Long title ' + 'x'.repeat(160))];
        return route.fulfill({ json: { status: 200, pagination: { next: null }, data: results }, headers: { 'Access-Control-Allow-Origin': '*' } });
      }
      return url.origin === origin || url.href.startsWith(localBookOrigin.origin + '/tsugi-books/')
        ? route.continue() : route.abort();
    });
    const reader = page.locator('[data-page="read"]');
    const books = page.locator('[data-page="books"]');
    const shelf = books.locator('[data-ui="tsugi-light-novels"]');
    const find = shelf.getByRole('button', { name: 'Find titles', exact: true });
    const findForm = shelf.getByRole('form', { name: 'Search the light novel catalogue' });
    const title = findForm.getByLabel('Catalogue title');
    const row = shelf.getByRole('listitem').filter({ has: page.getByRole('heading', { name: 'Catalogue fixture', exact: true }) });
    async function openShelf() {
      await reader.getByRole('button', { name: 'Books', exact: true }).click();
      await books.getByRole('button', { name: 'Light Novels', exact: true }).click();
      await shelf.waitFor();
    }
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await openShelf();
    await shelf.getByRole('button',{name:'Sources',exact:true}).click();
    const directory=shelf.locator('[data-ui="lnreader-sources"]');
    await directory.getByRole('heading',{name:'LNReader sources',exact:true}).waitFor();
    assert.equal(sourceRequests.length,0,'opening the Sources tab does not load a remote repository');
    await directory.getByRole('button',{name:'Load directory',exact:true}).click();
    await directory.getByRole('alert').waitFor();
    failDirectory=false;
    await directory.getByRole('button',{name:'Retry directory',exact:true}).click();
    const site=directory.getByRole('link',{name:'Open website: Novel source',exact:true});
    await site.waitFor();
    assert.equal(await site.getAttribute('href'),'https://novels.example.org/');
    assert.match(await site.getAttribute('rel'),/noreferrer/);
    await directory.getByRole('combobox',{name:'Source language'}).selectOption('Français');
    await directory.getByText('No public HTTPS website',{exact:true}).waitFor();
    assert.equal(await site.count(),0);
    await directory.getByRole('combobox',{name:'Source language'}).selectOption('');
    await directory.getByRole('searchbox',{name:'Filter LNReader sources'}).fill('example.org');
    await site.waitFor();
    assert.equal(await directory.getByText('Local source',{exact:true}).count(),0);
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert.ok(await directory.evaluate(el=>el.clientWidth+1>=el.scrollWidth),'source filters and result fit at '+width);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'lnreader-source-directory-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    assert.equal(sourceRequests.length,2);
    assert.ok(sourceRequests.every(headers=>!headers.cookie&&!headers.authorization&&!headers.referer));
    assert.deepEqual(unexpectedPluginRequests,[],'no plugin bundles, styles or icons are requested');
    assert.equal(starterRequests.length,0,'opening shelf and sources does not contact the novel catalogue');
    await shelf.getByRole('button',{name:'Your shelf',exact:true}).click();
    await shelf.getByRole('button', { name: 'Find a title', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.getAttribute('aria-label') === 'Catalogue title');
    assert.ok(await title.evaluate(el=>getComputedStyle(el).outlineStyle==='none'&&getComputedStyle(el.parentElement).outlineStyle!=='none'),'search uses one focus ring on the field wrapper');
    const starterList=shelf.getByRole('list',{name:'Popular light novels',exact:true});
    const starterRetry=shelf.getByRole('button',{name:'Retry popular titles',exact:true});
    await starterRetry.waitFor();
    const previews=shelf.getByRole('region',{name:'Free publisher previews',exact:true});
    const previewLinks=previews.getByRole('link');
    assert.equal(await previewLinks.count(),4,'publisher links are usable even when the catalogue is unavailable');
    assert.equal(await previews.getByRole('link',{name:'The Apothecary Diaries',exact:true}).getAttribute('href'),
      'https://j-novel.club/read/the-apothecary-diaries-volume-1-part-1');
    assert.ok(await previewLinks.evaluateAll(links=>links.every(link=>link.href.startsWith('https://j-novel.club/read/')&&
      link.target==='_blank'&&link.relList.contains('noopener')&&link.relList.contains('noreferrer'))));
    assert.deepEqual(previewRequests,[],'publisher is contacted only if the user follows a preview link');
    assert.ok(await title.isEnabled(),'starter outage does not block explicit title lookup');
    failStarter=false;
    await starterRetry.press('Enter');
    await starterList.waitFor();
    assert.deepEqual(await starterList.getByRole('heading').allTextContents(),['Starter novel','Another starter novel']);
    assert.equal(await starterList.getByRole('link',{name:'Starter novel',exact:true}).getAttribute('href'),'https://mangabaka.org/novel/701');
    assert.equal(starterRequests.length,2,'one initial fetch and one explicit retry');
    assert.ok(starterRequests.every(({url,headers})=>JSON.stringify(Object.fromEntries(url.searchParams))===
      JSON.stringify({type:'novel',content_rating:'safe',sort_by:'popularity_asc',limit:'6'})&&
      !headers.authorization&&!headers.cookie&&!headers.referer));
    for (const width of [1440,1024,768,390]) {
      await page.setViewportSize({width,height:900});
      assert.ok(await starterList.evaluate(node => node.scrollWidth <= node.clientWidth + 1),`starter cards fit at ${width}px`);
      assert.ok(await previews.evaluate(node => node.scrollWidth <= node.clientWidth + 1),`publisher previews fit at ${width}px`);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`light-novel-popular-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    await starterList.getByRole('button',{name:'Save Starter novel to shelf',exact:true}).click();
    await starterList.getByRole('button',{name:'Starter novel is on your shelf',exact:true}).waitFor();
    await shelf.getByRole('button',{name:'Your shelf',exact:true}).click();
    const savedStarter=shelf.getByRole('list',{name:'Saved light novels',exact:true}).getByRole('listitem')
      .filter({has:page.getByRole('heading',{name:'Starter novel',exact:true})});
    await (await novelCardMenu(page,savedStarter)).getByRole('menuitem',{name:'Remove from shelf',exact:true}).click();
    await page.getByRole('menuitem',{name:'Confirm removal',exact:true}).click();
    await savedStarter.waitFor({state:'detached'});
    await find.click();
    await starterList.getByRole('button',{name:'Save Starter novel to shelf',exact:true}).waitFor();
    assert.equal(starterRequests.length,2,'one healthy anonymous response is reused across catalogue re-entry');
    await title.fill('Catalogue fixture');
    assert.equal(requests.length, 0, 'entering the view and typing do not send a query');
    await title.press('Enter');
    const exact = shelf.getByRole('link', { name: 'Catalogue fixture', exact: true });
    await exact.waitFor();
    assert.equal(await exact.getAttribute('href'), 'https://mangabaka.org/novel/501');
    const catalogueCover=exact.locator('xpath=ancestor::li[1]').locator('.tsugi-novel-cover img');
    await catalogueCover.waitFor();
    assert.match(await catalogueCover.getAttribute('src'),/cdn\.mangabaka\.org\/plain\/w240\//);
    assert.equal(await shelf.getByRole('link', { name: 'MangaBaka data and license', exact: true }).getAttribute('href'), 'https://mangabaka.org/about/data-license');
    assert.equal(await shelf.getByText('Manga adaptation', { exact: true }).count(), 0);
    assert.equal(await shelf.getByText('Hidden rating', { exact: true }).count(), 0);
    assert.equal(requests.length, 1);
    assert.deepEqual(requests[0].url.searchParams.getAll('content_rating'), ['safe', 'suggestive']);
    assert.equal(requests[0].url.searchParams.get('type'), 'novel');
    assert.equal(requests[0].headers.authorization, undefined);
    assert.equal(requests[0].headers.cookie, undefined);
    assert.equal(requests[0].headers.referer, undefined);

    if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: 900 });
      assert.ok(await shelf.getByRole('region', { name: 'Find light novels' }).evaluate(node => node.scrollWidth <= node.clientWidth + 1),
        `catalogue results fit at ${width}px`);
      const bounded=await shelf.getByRole('link',{name:/^Long title /}).evaluate(el=>({height:el.clientHeight,line:parseFloat(getComputedStyle(el).lineHeight),title:el.title}));
      assert.ok(bounded.height<=bounded.line*3.25 && bounded.title.length>150, 'long titles have three lines and retain their full label');
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `light-novel-catalogue-${width}.png`) });
    }
    await page.setViewportSize({ width: 1440, height: 900 });
    await shelf.getByRole('button', { name: 'Save Catalogue fixture to shelf', exact: true }).click();
    const saved = shelf.getByRole('button', { name: 'Catalogue fixture is on your shelf' });
    await saved.waitFor();
    assert.equal(await saved.getAttribute('aria-disabled'), 'true');
    assert.equal(await saved.evaluate(element => document.activeElement === element), true, 'save retains keyboard focus');
    await shelf.getByRole('button', { name: 'Your shelf', exact: true }).click();
    await row.getByText('Plan to read', { exact: true }).waitFor();
    assert.equal(await row.getByRole('link',{name:'View on MangaBaka'}).count(),0);
    await page.evaluate(()=>{window.open=(...args)=>{window.__novelMenuExternalOpen=args;return null;};});
    const savedActions=await novelCardMenu(page,row);
    assert.equal(await savedActions.getByRole('menuitem',{name:'Open local edition'}).count(),0);
    await savedActions.getByRole('menuitem',{name:'View on MangaBaka',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.__novelMenuExternalOpen),
      ['https://mangabaka.org/novel/501','_blank','noopener,noreferrer'],'the card menu opens the exact catalogue entry');
    await row.locator('.tsugi-novel-cover img').waitFor();
    assert.equal(coverDetails.length,0,'saving a result reuses the known cover');

    await page.reload({ waitUntil: 'domcontentloaded' });
    await openShelf();
    await (await novelCardMenu(page,row)).getByRole('menuitem',{name:'View on MangaBaka',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await row.locator('.tsugi-novel-cover img').waitFor();
    assert.equal(coverDetails.length,1,'an existing shelf retrieves art by exact provider id after reload');
    assert.ok(coverDetails.every(headers=>!headers.cookie&&!headers.authorization&&!headers.referer));
    await find.click();
    await title.fill('different alias');
    await title.press('Enter');
    await shelf.getByRole('button', { name: 'Catalogue alias is on your shelf' }).waitFor();

    await title.fill('no match');
    await title.press('Enter');
    await shelf.getByText('No light novels matched “no match”. Try another title or spelling.', { exact: true }).waitFor();
    await title.fill('rate limited');
    await title.press('Enter');
    await shelf.getByRole('alert').filter({ hasText: 'MangaBaka is limiting searches right now.' }).waitFor();

    await books.getByLabel('Choose ebook files').setInputFiles({
      name: 'Catalogue edition fixture.pdf', mimeType: 'application/pdf', buffer: pdfFixture(),
    });
    await shelf.getByRole('button', { name: 'Your shelf', exact: true }).click();
    await (await novelCardMenu(page,row)).getByRole('menuitem',{name:'Edit',exact:true}).click();
    const editor = shelf.getByRole('form', { name: 'Edit light novel', exact: true });
    assert.equal(await editor.getByLabel('Novel title').getAttribute('readonly'), '');
    await editor.getByLabel('Local ebook edition (optional)').selectOption({ index: 1 });
    await editor.getByLabel('Reading status').selectOption('reading');
    await editor.getByLabel('Volumes read').fill('2');
    await editor.getByLabel('Chapters read').fill('14');
    await editor.getByRole('button', { name: 'Save light novel', exact: true }).click();
    await row.getByText('Volumes read: 2', { exact: true }).waitFor();
    await row.getByText('Chapters read: 14', { exact: true }).waitFor();
    await (await novelCardMenu(page,row)).getByRole('menuitem',{name:'Open local edition',exact:true}).click();
    const bookReader = books.locator('[data-ui="tsugi-book-reader"]');
    await bookReader.waitFor();
    await bookReader.getByRole('button', { name: 'Back to Light Novels' }).click();
    await (await novelCardMenu(page,row)).getByRole('menuitem',{name:'View on MangaBaka',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.deepEqual(errors, []);
    console.log('PASS: Light Novels starts with attributed anonymous popular novels, retries an outage, and saves/removes the exact edition. Explicit title search stays submit-only and can link a local copy later.');
  } finally { await page.close(); }
}
