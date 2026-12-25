import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
// Completed-job handoff against the real Vault UI and IndexedDB. The native
// queue/files are authored fixtures; no provider or download is started.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pdfFixture, epubFixture } from './ebook-fixtures.mjs';

function installVaultBookFixture({ pdfBytes, epubBytes }) {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('vault'));
  localStorage.setItem('tsugi.vault.intro', 'seen');
  const fixture = window.__vaultBookImportFixture = { mutations: [], abortNextWrite: false };
  const base = window.__readerFixture;
  base.installed = true;
  base.vaultJobs = [
    ['vault-book-one', 'Original Vault.pdf', pdfBytes],
    ['vault-book-failure', 'Recovered Vault.pdf', pdfBytes],
    ['vault-book-epub', 'Original Vault.epub', epubBytes],
    ['vault-book-copy', 'Original Vault.pdf', pdfBytes],
  ].map(([id, vault_title, bytes]) => ({ id, vault_title, bytes, total: bytes, state: 'done', error: null }));
  const host = window.aiostreamsApp, send = host.send.bind(host);
  host.send = message => {
    if (['download-add', 'download-control', 'download-remove'].includes(message.type)) fixture.mutations.push(message);
    return send(message);
  };
  const add = IDBObjectStore.prototype.add;
  IDBObjectStore.prototype.add = function (...args) {
    const result = add.apply(this, args);
    if (this.name === 'files' && fixture.abortNextWrite) {
      fixture.abortNextWrite = false;
      this.transaction.abort();
    }
    return result;
  };
}

async function library(page) {
  return page.evaluate(async () => {
    const db = await new Promise((resolve, reject) => {
      const request = indexedDB.open('tsugi-local-books-v1', 1);
      request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error);
    });
    try {
      const tx = db.transaction(['books', 'files']);
      const read = request => new Promise((resolve, reject) => { request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      const [books, files] = await Promise.all([read(tx.objectStore('books').getAll()), read(tx.objectStore('files').count())]);
      return { books: books.map(({ id, vaultJobId, title, name, format, position, fraction }) => ({ id, vaultJobId, title, name, format, position, fraction })), files };
    } finally { db.close(); }
  });
}

export async function verifyVaultBookImportsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [], reads = new Map();
  let failRead = true;
  let holdRead = false, releaseRead, notifyRead;
  const heldRead = new Promise(resolve => { releaseRead = resolve; });
  const startedRead = new Promise(resolve => { notifyRead = resolve; });
  const pdf = pdfFixture(), epub = epubFixture();
  page.on('pageerror', error => errors.push(error.message));
  try {
    if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript(installDesktopFixture);
    await page.addInitScript(installVaultBookFixture, { pdfBytes: pdf.length, epubBytes: epub.length });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    let metadataRequests=0;
    await page.route('https://openlibrary.org/search.json?*',route=>{
      metadataRequests++;
      assert.equal(new URL(route.request().url()).searchParams.get('q'),'Recovered Vault');
      return route.fulfill({json:{docs:[{key:'/works/OL123W',title:'Recovered novel',author_name:['Fixture author'],first_publish_year:2001,cover_i:12}]},headers:{'access-control-allow-origin':'*'}});
    });
    await page.route('https://openlibrary.org/works/OL123W.json',route=>route.fulfill({json:{key:'/works/OL123W',description:{value:'Fixture book description.'}},headers:{'access-control-allow-origin':'*'}}));
    await page.route('https://covers.openlibrary.org/**',route=>route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><rect width="300" height="450" fill="#59384a"/><circle cx="224" cy="127" r="52" fill="#d2a181"/><path d="M0 335 117 204 300 359V450H0" fill="#2c2533"/><path d="M0 384 181 256 300 363V450H0" fill="#85586a"/><text x="30" y="58" font-family="serif" font-size="29" fill="#f3e5d6">Recovered</text><text x="30" y="92" font-family="serif" font-size="29" fill="#f3e5d6">novel</text><text x="31" y="418" font-family="sans-serif" font-size="13" fill="#f3e5d6">FIXTURE AUTHOR</text></svg>'}));
    await page.route('**/__tsugi_vault/file/*', async route => {
      assert.equal(route.request().headers()['x-tsugi-vault-import'], '1');
      const id = new URL(route.request().url()).pathname.split('/').at(-1);
      reads.set(id, (reads.get(id) || 0) + 1);
      if (id === 'vault-book-one' && holdRead) { notifyRead(); await heldRead; await route.abort().catch(() => {}); return; }
      if (id === 'vault-book-failure' && failRead) return route.fulfill({ status: 404, body: 'Original missing-file fixture' });
      assert.ok(['vault-book-one', 'vault-book-failure', 'vault-book-epub', 'vault-book-copy'].includes(id));
      return route.fulfill({ contentType: id === 'vault-book-epub' ? 'application/epub+zip' : 'application/pdf', body: id === 'vault-book-epub' ? epub : pdf });
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const vault = page.locator('[data-page="vault"]');
    const row = id => vault.locator(`[data-vault-job-id="${id}"]`);
    const review = page.getByRole('dialog', { name: 'Review book import', exact: true });
    const start = async (id, retry = false) => {
      await row(id).getByRole('button', { name: retry ? 'Retry import' : 'Import into Books', exact: true }).click();
      await review.waitFor();
      await review.getByText('Destination', { exact: true }).waitFor();
      await review.getByText('Books', { exact: true }).waitFor();
    };
    const confirm = async () => { await review.getByRole('button', { name: 'Confirm import', exact: true }).click(); };
    const imported = id => row(id).locator('[data-vault-import-state="imported"]').waitFor();
    const failed = id => row(id).locator('[data-vault-import-state="failed"]').waitFor();

    await start('vault-book-one');
    assert.equal(reads.size, 0, 'review loads metadata without reading or importing the completed file');
    assert.equal((await library(page)).books.length, 0);
    await page.keyboard.press('Escape');
    await review.waitFor({ state: 'hidden' });
    assert.equal(reads.size, 0, 'cancelling review performs no file transfer');
    holdRead = true;
    await start('vault-book-one'); await confirm(); await startedRead;
    await review.getByRole('button', { name: 'Cancel import', exact: true }).click();
    await review.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => [...document.querySelectorAll('[data-vault-job-id="vault-book-one"] button')].some(button => button.textContent.trim() === 'Import into Books' && !button.disabled));
    assert.equal((await library(page)).books.length, 0, 'cancelling an in-flight file read makes no book and releases the import worker');
    holdRead = false; releaseRead();
    await row('vault-book-one').getByRole('button', { name: 'Import into Books', exact: true }).focus();
    await page.keyboard.press('Enter');
    await review.waitFor(); await confirm(); await imported('vault-book-one');
    assert.equal(await vault.isVisible(), true, 'successful handoff leaves the per-job result visible');
    assert.equal((await library(page)).books.length, 1);

    await start('vault-book-failure'); await confirm(); await failed('vault-book-failure');
    await imported('vault-book-one');
    assert.equal(await vault.locator('[data-state="done"].tsugi-vault-task progress').count(),0,'completed files do not repeat their status as a full meter');
    assert.ok(await vault.locator('[data-state="done"].tsugi-vault-task .kura-task-meta .tsugi-dashboard-destination').count()>0,'completed files still identify their destination');
    if (screenshotDir) await vault.locator('.tsugi-dashboard-list').last().screenshot({ path: join(screenshotDir, 'vault-book-import-failure.png'), animations: 'disabled' });
    assert.equal(reads.get('vault-book-failure'), 1);
    failRead = false;
    await start('vault-book-failure', true);
    assert.equal(reads.get('vault-book-failure'), 1, 'retry still reviews the target before reading');
    await confirm(); await imported('vault-book-failure');
    assert.equal(reads.get('vault-book-failure'), 2);
    assert.equal((await library(page)).books.filter(book => book.vaultJobId === 'vault-book-failure').length, 1);

    await page.evaluate(() => { window.__vaultBookImportFixture.abortNextWrite = true; });
    await start('vault-book-epub'); await confirm(); await failed('vault-book-epub');
    assert.deepEqual([(await library(page)).books.length, (await library(page)).files], [2, 2], 'failed storage transaction leaves no partial book or file');
    await imported('vault-book-one'); await imported('vault-book-failure');
    await start('vault-book-epub', true); await confirm(); await imported('vault-book-epub');
    assert.equal((await library(page)).books.find(book => book.vaultJobId === 'vault-book-epub').format, 'epub');

    await start('vault-book-copy');
    await review.getByRole('region', { name: 'Possible duplicate books', exact: true }).waitFor();
    assert.equal(await review.getByRole('button', { name: 'Confirm import', exact: true }).isEnabled(), false);
    assert.equal(reads.get('vault-book-copy'), undefined);
    await review.getByRole('button', { name: 'Cancel import', exact: true }).click();
    await start('vault-book-copy');
    await review.getByRole('checkbox', { name: 'Import another copy', exact: true }).check();
    // Simulate another library change while this review is open. Confirmation
    // must refresh the duplicate review before creating a further saved copy.
    await page.evaluate(async () => {
      const db = await new Promise((resolve, reject) => { const request = indexedDB.open('tsugi-local-books-v1', 1); request.onsuccess = () => resolve(request.result); request.onerror = () => reject(request.error); });
      try {
        await new Promise((resolve, reject) => {
          const tx = db.transaction(['books', 'files'], 'readwrite');
          tx.oncomplete = resolve; tx.onabort = tx.onerror = () => reject(tx.error);
          const books = tx.objectStore('books'), files = tx.objectStore('files'), request = books.getAll();
          request.onsuccess = () => {
            const original = request.result.find(book => book.vaultJobId === 'vault-book-one');
            books.put({ ...original, position: 1, fraction: 0.4 });
            const recovered = request.result.find(book => book.vaultJobId === 'vault-book-failure');
            books.put({ ...recovered, position: 0, fraction: 0.2, lastReadAt: Date.now() });
            const saved = files.get(original.id);
            saved.onsuccess = () => {
              const { vaultJobId, ...manual } = original;
              books.add({ ...manual, id: 'manual-original-vault', title: 'Existing manual copy' });
              files.add(saved.result, 'manual-original-vault');
            };
          };
        });
      } finally { db.close(); }
    });
    await confirm();
    await review.getByText('Existing manual copy', { exact: false }).waitFor();
    assert.equal(await review.getByRole('checkbox', { name: 'Import another copy', exact: true }).isChecked(), false);
    assert.equal(reads.get('vault-book-copy'), undefined, 'changed duplicate review does not read or import');
    await review.getByRole('checkbox', { name: 'Import another copy', exact: true }).check();
    await confirm(); await imported('vault-book-copy');
    const saved = await library(page);
    assert.deepEqual([saved.books.length, saved.files], [5, 5]);
    assert.equal(saved.books.find(book => book.vaultJobId === 'vault-book-one').fraction, 0.4, 'duplicate import preserves original progress');
    assert.deepEqual(await page.evaluate(() => window.__vaultBookImportFixture.mutations), [], 'imports and retries never restart or alter downloads');

    const beforeReload = [...reads];
    await page.reload({ waitUntil: 'domcontentloaded' });
    for (const id of ['vault-book-one', 'vault-book-failure', 'vault-book-epub', 'vault-book-copy']) await row(id).locator('[data-vault-import-state="existing"]').waitFor();
    assert.deepEqual([...reads], beforeReload, 'existing vaultJobId records restore results without rereading files');
    await row('vault-book-failure').getByRole('button', { name: 'Open Books', exact: true }).click();
    const books = page.locator('[data-page="books"]');
    const spotlight = books.locator('[data-ui="landscape-spotlight"]');
    await spotlight.getByRole('heading', { name: 'Recovered Vault', exact: true }).waitFor();
    assert.equal(await spotlight.locator('img').count(), 0, 'unmatched book without an embedded cover has no unrelated artwork');
    await spotlight.getByRole('button', { name: 'Resume reading', exact: true }).waitFor();
    await books.locator('.tsugi-manga-card').filter({ hasText: 'Recovered Vault' }).click();
    const metadata=books.locator('[data-ui="book-metadata"]');
    assert.equal(metadataRequests,0,'opening a local book never sends its filename automatically');
    await metadata.getByText('Manage book metadata',{exact:true}).press('Enter');
    await metadata.getByRole('button',{name:'Find metadata',exact:true}).click();
    await metadata.getByRole('button',{name:'Use metadata',exact:true}).click();
    await metadata.getByText('Fixture book description.',{exact:true}).waitFor();
    assert.equal(metadataRequests,1);
    await books.getByRole('heading',{name:'Recovered novel',exact:true}).waitFor();
    const bookDetail=books.locator('.book-detail-page');
    await assertFlatDetailBack(bookDetail.getByRole('button',{name:'Back',exact:true}),'Book detail');
    await metadata.getByText('Manage book metadata',{exact:true}).press('Enter');
    for(const width of [2048,390]) {
      await page.setViewportSize({width,height:1124});
      assert.ok(await bookDetail.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'book detail stays inside its canvas');
      assert.ok(await bookDetail.getByRole('heading',{name:'Recovered novel',exact:true}).evaluate(el=>!getComputedStyle(el).fontFamily.includes('Amanojaku')));
      assert.equal(await bookDetail.locator('[data-ui="series-artwork-controls"]').count(),0,'no unrelated manga illustration');
      assert.ok(await bookDetail.locator('.book-detail-ambience').evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),'hero uses the matched cover');
      assert.ok(await bookDetail.locator('.book-detail-edition .book-detail-plate').count()===1,'real cover is placed beside the copy information');
      assert.ok(await bookDetail.locator('.book-detail-plate img').evaluate(img=>img.decode().then(()=>img.naturalWidth>0)),'real matched cover remains visible');
      await books.locator('.tsugi-books-content').evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
      const search = await books.getByRole('textbox',{name:'Search books',exact:true}).boundingBox();
      assert.ok(search && search.width >= 90, 'book search displays its whole placeholder');
      const heading = await bookDetail.locator('#book-detail-title').boundingBox();
      const synopsis = await metadata.locator('.yomi-book-description').boundingBox();
      const about = await metadata.getByRole('heading',{name:'About this book'}).boundingBox();
      assert.ok(heading?.y >= 36, 'book title clears the window chrome');
      const read = await bookDetail.getByRole('button',{name:'Resume reading',exact:true}).boundingBox();
      assert.ok(read && read.height >= 44 && heading && Math.abs(read.x-heading.x) < 1, 'primary action has a full target and aligns with the title');
      assert.ok(synopsis && about && synopsis.y - (about.y + about.height) < 70, 'synopsis remains grouped with its heading');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-detail-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:950});

    const stored=await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('tsugi-local-books-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try{return await new Promise((resolve,reject)=>{const r=db.transaction('books').objectStore('books').getAll();r.onsuccess=()=>resolve(r.result.find(x=>x.vaultJobId==='vault-book-failure'));r.onerror=()=>reject(r.error);});}finally{db.close();}
    });
    assert.equal(stored.metadata.workId,'OL123W');assert.equal(stored.title,'Recovered Vault');
    await bookDetail.getByRole('button', { name: 'Back', exact: true }).click();
    await spotlight.getByRole('heading', { name: 'Recovered novel', exact: true }).waitFor();
    for (const width of [2048, 390]) {
      await page.setViewportSize({ width, height: 1124 });
      const ambient = spotlight.locator('[data-ui="book-spotlight-backdrop"] img');
      const cover = spotlight.locator('.tsugi-spotlight-source-cover img');
      const source = await ambient.evaluate(async img => { await img.decode(); return img.currentSrc; });
      assert.match(source, /^https:\/\/covers\.openlibrary\.org\//);
      assert.equal(await cover.evaluate(async img => { await img.decode(); return img.currentSrc; }), source);
      assert.equal(await spotlight.locator('[data-ui="landscape-decoration"]').count(), 0);
      await spotlight.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      // The approved full-bleed artwork intentionally extends beyond the
      // content gutter. Check the real scroll viewport and interactive content,
      // not the decorative child's extra width inside the inset banner.
      const overflow=await spotlight.evaluate(el=>{
        const area=el.closest('.tsugi-reading-content'),outer=area.getBoundingClientRect(),banner=el.getBoundingClientRect();
        const art=el.querySelector('[data-ui="book-spotlight-backdrop"]').getBoundingClientRect();
        const content=[...el.children].filter(c=>!c.classList.contains('tsugi-spotlight-backdrop')).map(c=>c.getBoundingClientRect());
        return {width:area.clientWidth,scroll:area.scrollWidth,viewport:innerWidth,outer:[outer.left,outer.right],art:[art.left,art.right],bounded:content.every(r=>r.left>=banner.left-1&&r.right<=banner.right+1)};
      });
      assert.ok(overflow.scroll<=overflow.width+1&&overflow.bounded&&Math.abs(overflow.art[0]-overflow.outer[0])<=2&&Math.abs(overflow.art[1]-overflow.outer[1])<=2,'full-bleed artwork reaches the workspace edges without overflow: '+JSON.stringify(overflow));
      const search = await books.getByRole('textbox', { name: 'Search books', exact: true }).boundingBox();
      assert.ok(search && search.width >= 90, 'the shelf search displays its whole placeholder');
      const bounds = await spotlight.boundingBox();
      const resume = await spotlight.getByRole('button', { name: 'Resume reading', exact: true }).boundingBox();
      assert.ok(bounds && resume && Math.abs(resume.x-bounds.x)<=1 && resume.x + resume.width <= bounds.x + bounds.width && resume.height >= 44, 'resume clears both banner edges and has a full target');
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'books-shelf-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({ width: 1440, height: 950 });
    await spotlight.getByRole('button', { name: 'Next featured title' }).press('Enter');
    await spotlight.getByRole('heading', { name: 'Original Vault', exact: true }).waitFor();
    assert.equal(await spotlight.locator('img').count(), 0, 'changing featured book clears the previous edition art');
    await books.locator('.tsugi-manga-card').filter({ hasText: 'Recovered novel' }).click();
    await metadata.getByText('Manage book metadata',{exact:true}).press('Enter');
    await metadata.getByRole('button',{name:'Remove online metadata',exact:true}).click();
    await books.getByRole('heading',{name:'Recovered Vault',exact:true}).waitFor();
    await books.getByRole('button', { name: 'Remove from library', exact: true }).click();
    await books.getByRole('button', { name: 'Remove saved copy', exact: true }).click();
    await books.locator('.tsugi-manga-card').filter({ hasText: 'Recovered Vault' }).waitFor({ state: 'hidden' });
    await books.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button', { name: 'Vault', exact: true }).click();
    await row('vault-book-one').locator('[data-vault-import-state="existing"]').waitFor();
    await row('vault-book-failure').getByRole('button', { name: 'Import into Books', exact: true }).waitFor();
    assert.equal(await row('vault-book-failure').locator('[data-vault-import-state="existing"]').count(), 0, 'removing the saved book removes the derived imported status');
    if (screenshotDir) { await mkdir(screenshotDir, { recursive: true }); await page.screenshot({ path: join(screenshotDir, 'vault-book-import-results.png'), animations: 'disabled' }); }
    await page.setViewportSize({ width: 440, height: 900 });
    await start('vault-book-failure');
    assert.equal(await review.evaluate(node => node.scrollWidth <= node.clientWidth + 1), true, 'narrow import review does not overflow');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'vault-book-import-narrow.png'), animations: 'disabled' });
    await review.getByRole('button', { name: 'Cancel import', exact: true }).click();
    assert.deepEqual(await page.evaluate(() => window.__vaultBookImportFixture.mutations), []);
    assert.deepEqual(errors, []);
    console.log('PASS: reviewed Vault book handoff, cancellable file read, per-job import results, independent file/storage retry, duplicate re-review, persisted identity, removal reconciliation and narrow layout without restarting downloads.');
  } finally { releaseRead(); await page.close(); }
}
