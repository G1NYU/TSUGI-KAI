import { assertDropdownDesign } from './dropdown-design-browser.mjs';
// Original source/extension metadata against the real Reader UI. No provider
// catalogues or executable extension mutations are needed to change filters.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installSourceMetadataFixture(grouped = false, manyLanguages = false) {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
  const host = window.aiostreamsApp;
  const base = window.__readerFixture;
  const repository = 'https://metadata.example.invalid/index.pb';
  base.installed = true;
  base.stores = [{ name: 'Original metadata repository', indexUrl: repository }];
  const extension = (id, name, lang, warning, patch = {}) => ({
    pkgName: `org.tsugi.metadata.${id}`, name, lang, versionName: '1.6.4', versionCodeLong: '4',
    storeIndexUrl: repository, isInstalled: true, hasUpdate: false, isObsolete: false,
    ...(warning ? { contentWarning: warning } : {}), ...patch,
  });
  const extensions = [
    extension('alpha', 'Alpha bundle', 'en', 'SAFE', { hasUpdate: true }),
    extension('beta', 'Beta bundle', 'ja', 'MIXED', { hasUpdate: true }),
    extension('gamma', 'Gamma bundle', 'en', 'NSFW'),
    extension('unknown', 'Unrated bundle', 'en', undefined),
    extension('multi', 'Multilingual bundle', 'all', 'MIXED'),
    extension('obsolete', 'Obsolete bundle', 'en', 'SAFE', { isObsolete: true, hasUpdate: true }),
    ...Array.from({ length: 100 }, (_, i) => extension(`page${i}`, `Pagination bundle ${String(i).padStart(3, '0')}`, 'en', 'SAFE', { isInstalled: false })),
  ];
  const source = (id, name, owner, configurable) => ({
    id, name, displayName: name, lang: owner.lang, supportsLatest: true, isConfigurable: configurable,
    ...(owner.contentWarning ? { contentWarning: owner.contentWarning } : {}),
    extension: Object.fromEntries(['name', 'pkgName', 'versionName', 'versionCodeLong', 'storeIndexUrl', 'isInstalled', 'hasUpdate', 'isObsolete']
      .map(key => [key, owner[key]])),
  });
  const sources = [
    { id: '0', name: 'Local fixture', lang: '', supportsLatest: false, contentWarning: 'SAFE', isConfigurable: false },
    source('12345', 'Alpha source', extensions[0], true),
    source('9007199254740993', 'Beta source', extensions[1], false),
    source('-9', 'Gamma source', extensions[2], true),
    source('42', 'Unrated source', extensions[3], false),
    source('43', 'Multilingual source', extensions[4], false),
  ];
  if (grouped) {
    sources.splice(1, sources.length - 1,
      source('78', 'Fixture Press', { ...extensions[4], name: 'Fixture Press', lang: 'en' }, false),
      source('79', 'Fixture Press', { ...extensions[4], name: 'Fixture Press', lang: 'fr' }, false),
      source('77', 'Fixture Press', { ...extensions[4], name: 'Fixture Press', lang: 'pt-BR' }, false),
      source('80', 'Fixture Press', { ...extensions[4], name: 'Fixture Press', lang: 'fr', storeIndexUrl: 'https://other.example.invalid/index.pb' }, false));
  }
  if (manyLanguages) {
    for (const [index, lang] of ['ar', 'cs', 'da', 'de', 'el', 'es', 'fi', 'he', 'hu', 'id', 'it', 'ja', 'ko', 'nl', 'no', 'sv', 'tr', 'uk', 'vi', 'zh'].entries()) {
      sources.push(source(String(100 + index), 'Fixture Press', { ...extensions[4], name: 'Fixture Press', lang }, false));
    }
  }
  const state = window.__sourceMetadataFixture = { calls: [], failSources: false, failExtensions: false, failRefreshAfterMutation: false, acceptedMutations: [], catalogueFailure: null };
  const send = host.send.bind(host), subscribe = host.subscribe.bind(host), listeners = new Set();
  host.subscribe = listener => {
    listeners.add(listener);
    const remove = subscribe(listener);
    return () => { listeners.delete(listener); remove(); };
  };
  const emit = (request, data, error = null) => queueMicrotask(() => {
    for (const listener of listeners) listener({ type: 'read-result', request, data, error });
  });
  host.send = message => {
    if (message.type !== 'read-request') return send(message);
    const action = message.action;
    state.calls.push(action);
    if (action.kind === 'source-inventory' || (grouped && action.kind === 'sources')) {
      base.requests.push(action);
      if (state.failSources) return emit(message.request, null, typeof state.failSources === 'string'
        ? state.failSources : 'The original source inventory could not be verified.');
      const english = state.secondEnglishSource && action.kind === 'sources' && sources.find(item => item.id === '78');
      const nodes = english ? [...sources, { ...english, id: '81' }] : sources;
      const reply = () => emit(message.request, { nodes, totalCount: nodes.length + 2, complete: true });
      if (state.holdSources) { state.releaseSources = reply; return; }
      return reply();
    }
    if (action.kind === 'extension-website-status') {
      const row = extensions.find(row => row.pkgName === action.package);
      if (!row || row.isInstalled || row.versionCodeLong !== action.version || row.storeIndexUrl !== action.store) {
        return emit(message.request, null, 'Unexpected website check identity.');
      }
      return emit(message.request, { status: row.pkgName.endsWith('.page0') ? 'website-error' : 'website-responded' });
    }
    if (action.kind === 'extensions') {
      base.requests.push(action);
      if (state.failExtensions) return emit(message.request, null, 'The original extension catalogue could not be verified.');
      const rows = extensions.filter(row =>
        (action.installed === undefined || action.installed === row.isInstalled) &&
        (!action.updatesOnly || row.hasUpdate) && (!action.obsoleteOnly || (row.isInstalled && row.isObsolete)) &&
        (action.languages?.length ? action.languages.some(lang => row.lang === lang || (row.lang === 'all' && grouped && ['en', 'fr', 'pt-BR'].includes(lang))) : !action.language || row.lang === action.language) &&
        (!action.contentWarning || row.contentWarning === action.contentWarning) &&
        (!action.store || row.storeIndexUrl === action.store) &&
        (!action.query || row.name.toLowerCase().includes(action.query.toLowerCase())));
      return emit(message.request, { nodes: rows.slice(action.offset, action.offset + 100), totalCount: rows.length });
    }
    if (action.kind === 'catalogue' || action.kind === 'global-catalogue') {
      base.requests.push(action);
      if (state.catalogueFailure) return emit(message.request, null, state.catalogueFailure);
      if (grouped && action.kind === 'global-catalogue' && action.query === 'with problems') {
        if (action.source === '78') return emit(message.request, { mangas: [], hasNextPage: false });
        if (action.source === '77') return emit(message.request, null, 'Fixture source timed out.');
      }
      const title = grouped ? { 78: 'English fixture title', 79: 'French fixture title', 77: 'Portuguese fixture title', 80: 'Other repository fixture title', 81: 'Another English edition fixture' }[action.source] : undefined;
      const mangaTitle = action.source === '78' && action.query === 'Dungeon Reset' ? 'Dungeon Reset' : title;
      const manga = mangaTitle ? { id: Number(action.source), sourceId: action.source, title: mangaTitle, thumbnailUrl: '' } : null;
      const mangas = manga ? [manga] : [];
      if (manga && action.kind === 'global-catalogue' && ['77', '78'].includes(action.source)) {
        mangas.push({ ...manga, id: manga.id + 100, title: 'Shared multilingual fixture' });
      }
      return emit(message.request, { mangas, hasNextPage: action.kind === 'global-catalogue' && action.source === '77' });
    }
    if (action.kind === 'install-extension' || action.kind === 'uninstall-extension') {
      base.requests.push(action);
      const row = extensions.find(row => row.pkgName === action.package);
      if (!row) return emit(message.request, null, 'The original extension fixture is missing.');
      row.isInstalled = action.kind === 'install-extension';
      state.acceptedMutations.push(action);
      if (state.failRefreshAfterMutation) state.failExtensions = true;
      return emit(message.request, { ok: true });
    }
    return send(message);
  };
}

export async function verifySourceMetadataBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const read = page.locator('[data-page="read"]');
  const rail = read.locator('.tsugi-reading-rail');
  const sources = page.locator('[data-ui="source-browser"]');
  const extensions = page.locator('[data-ui="extension-browser"]');
  const sourceRow = id => sources.locator(`[data-source-id="${id}"]`);
  const extensionRow = id => extensions.locator(`[data-extension-package="org.tsugi.metadata.${id}"]`);
  const sourceLanguage = () => sources.getByRole('combobox', { name: 'Source language', exact: true });
  const sourceContent = () => sources.getByRole('combobox', { name: 'Source content', exact: true });
  const extensionLanguage = () => extensions.getByRole('combobox', { name: 'Extension language', exact: true });
  const extensionContent = () => extensions.getByRole('combobox', { name: 'Extension content', exact: true });
  const extensionStatus = () => extensions.getByRole('combobox', { name: 'Extension status', exact: true });
  const calls = kind => page.evaluate(kind => window.__sourceMetadataFixture.calls.filter(action => action.kind === kind), kind);
  const frames = () => page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  const sourceIds = async () => { await frames(); return sources.locator('[data-source-id]').evaluateAll(rows => rows.map(row => row.dataset.sourceId)); };
  const extensionIdle = async () => {
    await page.waitForFunction(() => {
      const buttons = document.querySelector('[data-ui="extension-browser"]')?.querySelectorAll('button') ?? [];
      const search = [...buttons].find(button => button.textContent.trim() === 'Search');
      return search && !search.disabled;
    });
    await frames();
  };
  const extensionIds = async () => { await extensionIdle(); return extensions.locator('[data-extension-package]').evaluateAll(rows => rows.map(row => row.dataset.extensionPackage)); };
  const changeExtension = async (control, value) => { await control().selectOption(value); await extensionIdle(); };
  const lastExtensionRequest = async () => (await calls('extensions')).at(-1);
  const openSources = async () => { await rail.getByRole('button', { name: 'Browse', exact: true }).click(); await sources.waitFor(); await frames(); };
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installSourceMetadataFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
    await page.route('**/__tsugi_read/page/*', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await openSources();
    await sourceRow('12345').waitFor();
    assert.deepEqual(await sourceIds(), ['12345', '9007199254740993', '-9', '42', '43']);
    assert.equal(await sourceContent().inputValue(), '');
    assert.equal(await sourceLanguage().inputValue(), '');
    await sourceRow('12345').getByText('Not flagged', { exact: true }).waitFor();
    await sourceRow('9007199254740993').getByText('Mixed content', { exact: true }).waitFor();
    await sourceRow('-9').getByText('18+ content', { exact: true }).waitFor();
    await sourceRow('42').getByText('Unknown', { exact: true }).waitFor();
    assert.equal(await sourceContent().getByRole('option', { name: /^(safe|sfw)$/i }).count(), 0);
    assert.match(await sourceRow('12345').innerText(), /Alpha bundle/);
    assert.match(await sourceRow('12345').innerText(), /1\.6\.4/);
    const inventoryCalls = (await calls('source-inventory')).length;

    const chooseNotFlagged = async control => {
      await control.focus();
      const modern=await control.evaluate(node=>getComputedStyle(node).appearance==='base-select');
      if(modern) {
        await page.keyboard.press('Space');
        await page.waitForFunction(()=>document.querySelector('select:open')!==null);
      }
      await page.keyboard.press('Home'); await page.keyboard.press('ArrowDown');
      if(modern)await page.keyboard.press('Enter');
    };
    await chooseNotFlagged(sourceContent());
    assert.equal(await sourceContent().inputValue(), 'SAFE', 'keyboard selection chooses the declared Not flagged filter');
    assert.deepEqual(await sourceIds(), ['12345'], 'missing metadata is not admitted by Not flagged');
    await sourceContent().selectOption('NSFW');
    assert.deepEqual(await sourceIds(), ['-9']);
    await sourceContent().selectOption('MIXED');
    assert.deepEqual(await sourceIds(), ['9007199254740993', '43']);
    await sourceLanguage().selectOption('all');
    assert.deepEqual(await sourceIds(), ['43'], 'Multilingual is an exact language value');
    await sourceLanguage().selectOption('en');
    assert.deepEqual(await sourceIds(), [], 'language and content filters intersect');
    await sourceContent().selectOption('');
    assert.deepEqual(await sourceIds(), ['12345', '-9', '42'], 'All content includes unclassified sources');
    const sourceSearch = sources.getByRole('textbox', { name: 'Filter installed sources', exact: true });
    await sourceSearch.fill('unrated'); assert.deepEqual(await sourceIds(), ['42']);
    await sourceSearch.fill(''); await sourceLanguage().selectOption('ja');
    assert.deepEqual(await sourceIds(), ['9007199254740993']);
    assert.equal((await calls('source-inventory')).length, inventoryCalls, 'local source filters do not repeat the complete native inventory');
    assert.deepEqual(await calls('catalogue'), [], 'source filters never request provider catalogues');
    await sourceRow('9007199254740993').focus(); await page.keyboard.press('Enter');
    await read.getByRole('heading', { name: 'Beta source', exact: true }).waitFor();
    assert.deepEqual((await calls('catalogue')).map(({ kind, source, mode, page }) => ({ kind, source, mode, page })),
      [{ kind: 'catalogue', source: '9007199254740993', mode: 'popular', page: 1 }], 'keyboard activation retains the exact signed64 source ID');
    await read.locator('button.tsugi-read-action').filter({ hasText: /^Sources$/ }).click();
    await sources.waitFor();
    await sourceLanguage().selectOption('');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'source-metadata-wide.png'), animations: 'disabled' });
    }
    await page.setViewportSize({ width: 440, height: 1000 }); await frames();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'source metadata fits a narrow window');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'source-metadata-narrow.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 1440, height: 1000 });

    await rail.getByRole('button', { name: 'Extensions', exact: true }).click(); await extensions.waitFor(); await extensionIdle();
    assert.equal((await extensionIds()).length, 100);
    await extensionRow('alpha').getByText('Not flagged', { exact: true }).waitFor();
    await extensionRow('beta').getByText('Mixed content', { exact: true }).waitFor();
    await extensionRow('gamma').getByText('18+ content', { exact: true }).waitFor();
    await extensionRow('unknown').getByText('Unknown', { exact: true }).waitFor();
    assert.equal(await extensionContent().getByRole('option', { name: /^(safe|sfw)$/i }).count(), 0);
    assert.match(await extensionRow('alpha').innerText(), /Original metadata repository/);
    assert.match(await extensionRow('alpha').innerText(), /1\.6\.4/);
    await extensions.getByRole('button', { name: 'Next', exact: true }).click(); await extensionIdle();
    assert.equal((await lastExtensionRequest()).offset, 100);
    assert.equal((await extensionIds()).length, 6);
    await chooseNotFlagged(extensionContent()); await extensionIdle();
    assert.equal(await extensionContent().inputValue(), 'SAFE');
    assert.equal((await lastExtensionRequest()).contentWarning, 'SAFE');
    assert.equal((await lastExtensionRequest()).offset, 0, 'content changes reset native pagination');
    assert.equal(await extensionRow('unknown').count(), 0);
    await changeExtension(extensionLanguage, 'ja');
    assert.deepEqual(await extensionIds(), []);
    await changeExtension(extensionContent, 'MIXED');
    assert.deepEqual(await extensionIds(), ['org.tsugi.metadata.beta']);
    assert.match(await extensions.innerText(), /1 matching extensions/);
    await changeExtension(extensionStatus, 'updates');
    assert.deepEqual(await extensionIds(), ['org.tsugi.metadata.beta']);
    assert.equal((await lastExtensionRequest()).installed, true);
    assert.equal((await lastExtensionRequest()).updatesOnly, true);
    assert.equal((await lastExtensionRequest()).language, 'ja');
    assert.equal((await lastExtensionRequest()).contentWarning, 'MIXED');
    await extensionRow('beta').getByRole('checkbox').check();
    await page.evaluate(() => { window.__sourceMetadataFixture.failExtensions = true; });
    await extensionContent().selectOption('NSFW'); await extensionIdle();
    await read.getByRole('alert').waitFor();
    assert.deepEqual(await extensionIds(), [], 'a failed filtered load cannot leave stale extension rows actionable');
    assert.equal(await extensions.locator('[data-extension-package]').getByRole('checkbox').count(), 0);
    assert.equal(await extensions.getByRole('button', { name: /^Update selected/ }).count(), 0);
    await page.evaluate(() => { window.__sourceMetadataFixture.failExtensions = false; });
    await extensions.getByRole('button', { name: 'Search', exact: true }).click(); await extensionIdle();
    assert.equal((await lastExtensionRequest()).contentWarning, 'NSFW', 'retry keeps the chosen content filter');
    assert.equal((await lastExtensionRequest()).language, 'ja');
    assert.equal((await lastExtensionRequest()).updatesOnly, true);
    assert.equal(await read.getByRole('alert').count(), 0);
    await changeExtension(extensionLanguage, 'en');
    assert.deepEqual(await extensionIds(), [], 'a matching content rating does not bypass Updates');
    await changeExtension(extensionStatus, 'installed');
    assert.deepEqual(await extensionIds(), ['org.tsugi.metadata.gamma']);
    await changeExtension(extensionContent, '');
    await changeExtension(extensionStatus, 'obsolete');
    assert.deepEqual(await extensionIds(), ['org.tsugi.metadata.obsolete']);
    assert.equal((await lastExtensionRequest()).obsoleteOnly, true);
    assert.equal((await lastExtensionRequest()).installed, true);
    assert.equal(await extensionRow('obsolete').getByRole('button', { name: 'Update', exact: true }).count(), 0);
    assert.equal(await extensionRow('obsolete').getByText('Update available', { exact: true }).count(), 0, 'an obsolete row cannot advertise a stale update candidate');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'extension-metadata-filter.png'), animations: 'disabled' });
    assert.equal((await calls('catalogue')).length, 1, 'extension filters do not perform source discovery');
    assert.deepEqual((await page.evaluate(() => window.__sourceMetadataFixture.calls)).filter(action => /^(install|update|uninstall)-extension$/.test(action.kind)), [], 'filtering never mutates installed packages');

    await changeExtension(extensionStatus, 'all');
    await changeExtension(extensionContent, 'NSFW');
    await page.evaluate(() => { window.__sourceMetadataFixture.failRefreshAfterMutation = true; });
    for (const [label, kind, nextLabel] of [['Uninstall', 'uninstall-extension', 'Install'], ['Install', 'install-extension', 'Uninstall']]) {
      await extensionRow('gamma').getByRole('button', { name: label, exact: true }).click(); await extensionIdle();
      const alert = read.getByRole('alert');
      await alert.waitFor();
      assert.match(await alert.innerText(), /The original extension catalogue could not be verified\./, 'a failed post-mutation refresh stays visible after its row is removed');
      assert.deepEqual(await extensionIds(), [], 'accepted mutation with failed refresh cannot leave the old action state visible');
      assert.deepEqual(await page.evaluate(() => window.__sourceMetadataFixture.acceptedMutations.at(-1)), { kind, package: 'org.tsugi.metadata.gamma' });
      await page.evaluate(() => { window.__sourceMetadataFixture.failExtensions = false; });
      await extensions.getByRole('button', { name: 'Search', exact: true }).click(); await extensionIdle();
      assert.equal(await read.getByRole('alert').count(), 0);
      await extensionRow('gamma').getByRole('button', { name: nextLabel, exact: true }).waitFor();
      assert.equal((await lastExtensionRequest()).contentWarning, 'NSFW');
      assert.equal((await lastExtensionRequest()).language, 'en');
      assert.equal(await extensionStatus().inputValue(), 'all');
    }

    await page.reload({ waitUntil: 'domcontentloaded' });
    await rail.getByRole('button', { name: 'Browse', exact: true }).waitFor();
    await page.evaluate(() => { window.__sourceMetadataFixture.failSources = true; });
    await openSources();
    await read.getByRole('alert').waitFor();
    assert.deepEqual(await sourceIds(), [], 'a failed first inventory does not present unverified source rows');
    assert.deepEqual(await calls('catalogue'), []);
    await page.evaluate(() => { window.__sourceMetadataFixture.failSources = false; });
    await openSources(); await sourceRow('12345').waitFor();
    assert.equal(await read.getByRole('alert').count(), 0);
    assert.equal((await sourceIds()).length, 5, 'explicit inventory retry recovers the source list');
    const verified = await sourceIds();
    const reloadSources = sources.getByRole('button', { name: 'Reload installed sources', exact: true });
    await page.evaluate(() => { window.__sourceMetadataFixture.failSources = 'Could not verify reading listener ownership.'; });
    await reloadSources.press('Enter');
    await sources.getByRole('status').getByText('Showing the last verified source list.').waitFor();
    await read.getByRole('alert').getByText('Could not verify reading listener ownership.').waitFor();
    assert.deepEqual(await sourceIds(), verified, 'a backend restart failure must not clear known sources');
    assert.equal(await sources.getByText('No installed sources.', { exact: false }).count(), 0);
    await page.evaluate(() => { window.__sourceMetadataFixture.failSources = false; });
    await reloadSources.press('Enter');
    await sources.getByRole('status').getByText(/sources shown/).waitFor();
    assert.deepEqual(await sourceIds(), verified);
    assert.equal(await read.getByRole('alert').count(), 0, 'successful reload clears the listener error');
    assert.deepEqual(errors, [], 'metadata filters have no uncaught browser errors');
    console.log('PASS: source and extension content/language metadata, exact local filters, native pagination/counts, keyboard selection, unknown ratings, error recovery, obsolete/update separation and accepted install/uninstall refresh failures.');
  } finally { await page.close(); }
}


async function verifyLongLanguageSettings(browser, origin, installDesktopFixture, screenshotDir, width) {
  const page = await browser.newPage({ viewport: { width, height: width === 2048 ? 1124 : 800 }, locale: 'en-GB', reducedMotion: 'reduce' });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installSourceMetadataFixture.toString()})(true,true);` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    await page.getByRole('button', { name: 'Extensions', exact: true }).click();
    const extension = page.locator('[data-extension-package="org.tsugi.metadata.multi"]');
    const trigger = extension.getByRole('button', { name: 'Languages', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Source languages', exact: true });
    // The trigger can be disabled while the first inventory is in flight.
    // Close during that window, then let the source reply finish.
    await page.evaluate(() => { window.__sourceMetadataFixture.holdSources = true; });
    await trigger.press('Enter');
    await dialog.waitFor();
    await page.waitForFunction(() => typeof window.__sourceMetadataFixture.releaseSources === 'function');
    assert.equal(await trigger.isEnabled(), false);
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    await page.evaluate(() => {
      const fixture = window.__sourceMetadataFixture;
      fixture.holdSources = false;
      fixture.releaseSources();
    });
    await page.waitForFunction(() => {
      const active = document.activeElement;
      return active?.textContent?.trim() === 'Languages' && active.closest('[data-extension-package="org.tsugi.metadata.multi"]');
    }, undefined, {timeout:3000});
    assert.equal(await trigger.evaluate(node=>node===document.activeElement),true,'Escape during a pending inventory restores the exact trigger once enabled');
    await trigger.press('Enter');
    const filter = dialog.getByRole('textbox', { name: 'Filter languages', exact: true });
    const close = await dialog.getByRole('button',{name:'Close',exact:true}).boundingBox();
    assert.ok(close && Math.abs(close.width-close.height)<=1, 'dialog presents a circular close control');

    await filter.waitFor();
    const rows = dialog.locator('.tsugi-reader-language-option');
    assert.equal(await rows.count(),23);
    const list = dialog.locator('.yomi-source-language-options');
    assert.ok(await list.evaluate(node=>node.scrollHeight>node.clientHeight),'the long list scrolls separately from preset actions');
    assert.deepEqual(await rows.nth(1).evaluate(node=>{
      const style=getComputedStyle(node), previous=getComputedStyle(node.previousElementSibling);
      return [style.backgroundColor, style.backgroundImage, previous.backgroundColor, previous.backgroundImage, Math.round(node.getBoundingClientRect().height)];
    }),['rgba(0, 0, 0, 0)','none','rgba(0, 0, 0, 0)','none',44],'language choices have a single material and no zebra striping');
    const panel=dialog.locator('.tsugi-reader-language-panel');
    assert.ok(await panel.evaluate(node=>getComputedStyle(node).backgroundImage.startsWith('linear-gradient')));
    assert.ok(await dialog.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'dialog does not overflow');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reader-source-language-collection-${width}.png`),animations:'disabled'});
    await filter.fill('Czech');
    assert.equal(await rows.count(),1);
    const language=dialog.getByRole('checkbox',{name:'Czech',exact:true});
    await language.press('Space');
    assert.equal(await language.isChecked(),false);
    await filter.fill('nothing-matches-this-language');
    await dialog.getByText('No languages match this search.',{exact:true}).waitFor();
    await filter.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.equal(await trigger.evaluate(node=>node===document.activeElement),true,'Escape returns focus to the extension language button');
  } finally { await page.close(); }
}

export async function verifySourceLanguageGroupsBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const width of [2560, 480]) {
    await verifyLongLanguageSettings(browser, origin, installDesktopFixture, screenshotDir, width);
    const page = await browser.newPage({ viewport: { width, height: width === 2560 ? 1440 : 800 }, locale: 'en-GB' });
    const read = page.locator('[data-page="read"]');
    const rail = read.locator('.tsugi-reading-rail');
    const source = id => read.locator(`[data-source-id="${id}"]`);
    const row = id => read.locator('[data-ui="installed-source-row"]').filter({ has: page.locator(`[data-source-id="${id}"]`) });
    const language = read.getByRole('combobox', { name: 'Source language', exact: true });
    const menuButton = read.getByRole('button', { name: /Change source language/ });
    const menu = page.locator('.yomi-source-language-menu[role="menu"]');
    const dialog = read.getByRole('dialog', { name: 'Source languages', exact: true });
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    const lastCatalogue = () => page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'catalogue').at(-1)?.source);
    const sourceList = () => read.getByRole('heading', { name: 'Fixture Press', exact: true }).locator('../..').getByRole('button', { name: 'Sources', exact: true }).click();
    const editLanguages = async () => {
      await rail.getByRole('button', { name: 'Extensions', exact: true }).click();
      const extension = read.locator('[data-extension-package="org.tsugi.metadata.multi"]');
      await extension.getByRole('button', { name: 'Languages', exact: true }).click();
      await dialog.getByRole('checkbox', { name: 'French', exact: true }).waitFor();
    };
    try {
      await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installSourceMetadataFixture.toString()})(true);` });
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.goto(origin, { waitUntil: 'domcontentloaded' });
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('78').getByText('3 languages', { exact: true }).waitFor();
      const preference = read.getByRole('button', { name: 'Reader languages', exact: true });
      const languageDialog = read.getByRole('dialog', { name: 'Reader languages', exact: true });
      const applyLanguages = async (label) => {
        await preference.focus(); await page.keyboard.press('Enter');
        await languageDialog.getByRole('checkbox', { name: 'Filipino (FIL)', exact: true }).waitFor();
        await languageDialog.getByRole('checkbox', { name: 'Filipino (TL)', exact: true }).waitFor();
        await languageDialog.getByRole('checkbox', { name: label, exact: true }).check();
        if (screenshotDir) await page.screenshot({path:join(screenshotDir, `reader-persistent-languages-${width}.png`), animations:'disabled'});
        const option = languageDialog.getByRole('checkbox', { name: label, exact: true }).locator('..');
        const parts = await option.evaluate(node => [...node.children].map(child => child.getBoundingClientRect()));
        assert.ok(parts[1].left - parts[0].right <= 18 && parts[2].left - parts[1].right <= 18, 'flag and language belong to the same aligned row');
        const bounds = await languageDialog.boundingBox();
        assert.ok(bounds && bounds.x >= 0 && bounds.x + bounds.width <= width + 1, JSON.stringify(bounds));
        await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      };
      await applyLanguages('French');
      await source('79').waitFor();
      assert.equal(await source('78').count(), 0, 'disabled languages are not shown in Sources');
      await rail.getByRole('button', { name: 'Extensions', exact: true }).click();
      await read.locator('[data-extension-package="org.tsugi.metadata.multi"]').waitFor();
      assert.equal(await read.locator('[data-extension-package="org.tsugi.metadata.alpha"]').count(), 0);
      assert.deepEqual(await page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'extensions').at(-1).languages), ['fr']);
      await page.reload({ waitUntil: 'domcontentloaded' });
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await source('79').waitFor();
      assert.equal(await source('78').count(), 0, 'the chosen language is retained across reloads');
      await rail.getByRole('button', { name: 'Global search', exact: true }).click();
      const scopedSearch = read.getByRole('textbox', { name: 'Global manga search' });
      await scopedSearch.fill('reader language fixture'); await scopedSearch.press('Enter');
      await page.waitForFunction(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').length === 2);
      assert.deepEqual(await page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').map(action => action.source)), ['79', '80']);
      await page.evaluate(() => { window.__sourceMetadataFixture.calls.length = 0; });
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await source('79').waitFor();
      await preference.click();
      await languageDialog.getByRole('button', { name: 'Show all languages', exact: true }).click();
      await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      await row('78').getByText('3 languages', { exact: true }).waitFor();

      assert.equal(await read.locator('[data-ui="installed-source-row"]').count(), 2, 'one row per package and repository');
      await source('80').waitFor();
      assert.equal(await source('79').count(), 0, 'translations are not separate rows');
      await language.selectOption('en');
      await row('78').getByText('English', { exact: true }).waitFor();
      assert.equal(await row('78').getByText('3 languages').count(), 0);
      assert.equal(await row('78').getByRole('checkbox').count(), 0);
      if (screenshotDir) { await row('78').scrollIntoViewIfNeeded(); await page.screenshot({ path: join(screenshotDir, `reader-one-language-${width}.png`), animations: 'disabled' }); }
      await source('78').click();
      await read.getByRole('heading', { name: 'Fixture Press', exact: true }).waitFor();
      assert.equal(await menuButton.count(), 0, 'one filtered language does not get a menu');
      const permanentChip = read.locator('[data-ui="source-language-indicator"]');
      assert.equal(await permanentChip.getByText('English', { exact: true }).count(), 1);
      assert.equal(await permanentChip.locator('img').getAttribute('src'), '/reader-marks/languages/EN.svg');
      await page.waitForFunction(() => document.querySelector('[data-ui="source-language-indicator"] img')?.naturalWidth > 0);
      assert.equal(await lastCatalogue(), '78');
      await read.locator('.tsugi-manga-title').filter({ hasText: /^English fixture title$/ }).waitFor();
      assert.equal(await read.locator('.tsugi-manga-title').filter({ hasText: /^French fixture title$/ }).count(), 0);
      await sourceList();
      await language.selectOption('');
      await editLanguages();
      const french = dialog.getByRole('checkbox', { name: 'French', exact: true });
      await french.focus(); await page.keyboard.press('Space');
      assert.equal(await french.isChecked(), false);
      await page.keyboard.press('Escape');
      await dialog.waitFor({ state: 'hidden' });
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('78').getByText('2 languages', { exact: true }).waitFor();
      assert.equal(await source('80').isEnabled(), true, 'same package/lang from another repo stays available');
      const geometry = await row('78').evaluate(node => ({ overflow: node.scrollWidth - node.clientWidth, right: node.getBoundingClientRect().right, height: node.getBoundingClientRect().height }));
      assert.ok(geometry.overflow <= 1 && geometry.right <= width, JSON.stringify(geometry));
      const comparisonHeight = (await row('80').boundingBox()).height;
      assert.ok(geometry.height <= comparisonHeight + 2, `a grouped row (${geometry.height}px) should be no taller than its single-language counterpart (${comparisonHeight}px)`);
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
      if (width === 480) {
        const input = read.getByRole('textbox', { name: 'Filter installed sources' });
        assert.ok((await input.boundingBox()).width >= 230, 'the compact search must not collapse beside the filters');
      }
      if (screenshotDir) { await row('78').scrollIntoViewIfNeeded(); await page.screenshot({ path: join(screenshotDir, `reader-slim-source-rows-${width}.png`), animations: 'disabled' }); }
      await source('78').click();
      const pickerWidth=width===480?440:width;
      await page.setViewportSize({width:pickerWidth,height:width===480?800:1440});
      await menuButton.focus(); await page.keyboard.press('Enter');
      await menu.waitFor();
      await assertDropdownDesign(menu,'[role=menuitemradio]');
      const options = menu.getByRole('menuitemradio');
      assert.equal(await options.count(), 2);
      assert.equal(await menu.getByRole('menuitemradio', { name: 'French' }).count(), 0, 'unselected French is not offered');
      assert.equal(await menu.getByRole('menuitemradio', { name: 'English' }).getAttribute('aria-checked'), 'true');
      assert.equal(await menu.getByRole('menuitemradio', { name: /Portuguese/ }).locator('img').getAttribute('src'), '/reader-marks/languages/BR.svg');
      const portuguese = menu.getByRole('menuitemradio', { name: /Portuguese/ });
      const menuBox = await menu.boundingBox();
      assert.ok(menuBox.x >= 0 && menuBox.x + menuBox.width <= pickerWidth + 1, JSON.stringify(menuBox));
      const focus = await menu.locator('[role="menuitemradio"]:focus').evaluate(node => getComputedStyle(node).outlineWidth);
      assert.equal(focus, '1px', 'keyboard focus retains the Reader’s slim inset outline');
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `reader-source-language-menu-${pickerWidth}.png`), animations: 'disabled' });
      await page.keyboard.press('Escape');
      await menu.waitFor({ state: 'hidden' });
      assert.equal(await menuButton.evaluate(node => document.activeElement === node), true);
      await menuButton.click(); await portuguese.click();
      if(pickerWidth!==width)await page.setViewportSize({width,height:800});
      await page.waitForFunction(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'catalogue').at(-1)?.source === '77');
      await menuButton.filter({ hasText: /Portuguese/ }).waitFor();
      await read.locator('.tsugi-manga-title').filter({ hasText: /^Portuguese fixture title$/ }).waitFor();
      assert.equal(await read.locator('.tsugi-manga-title').filter({ hasText: /^English fixture title$/ }).count(), 0);
      await sourceList();
      await source('77').click();
      await menuButton.filter({ hasText: /Portuguese/ }).waitFor();
      assert.equal(await lastCatalogue(), '77', 'reopening uses the selected language, not the first member');
      await page.reload({ waitUntil: 'domcontentloaded' });
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('77').getByText('2 languages', { exact: true }).waitFor();
      await source('80').waitFor();
      await source('77').click();
      await menuButton.filter({ hasText: /Portuguese/ }).waitFor();
      assert.equal(await lastCatalogue(), '77', 'the source default survives restart and stays separate by repository');
      await rail.getByRole('button', { name: 'Global search', exact: true }).click();
      const search = read.getByRole('textbox', { name: 'Global manga search' });
      await search.fill('fictional'); await search.press('Enter');
      await page.waitForFunction(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').length === 3);
      assert.deepEqual(await page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').map(action => action.source)), ['78', '77', '80']);
      const workspace = read.locator('.tsugi-global-search-workspace');
      const cardTitle = (region, title) => region.locator('.tsugi-manga-title').filter({ hasText: title });
      const sameName = workspace.getByRole('region', { name: 'Fixture Press', exact: true });
      const groupedResults = sameName.filter({ hasText: 'English fixture title' });
      const mirrorResults = sameName.filter({ hasText: 'Other repository fixture title' });
      await cardTitle(groupedResults, /^English fixture title$/).waitFor();
      await cardTitle(groupedResults, /^Portuguese fixture title$/).waitFor();
      await cardTitle(mirrorResults, /^Other repository fixture title$/).waitFor();
      assert.equal(await sameName.count(), 2, 'identical display names from separate repositories stay distinct');
      assert.equal(await cardTitle(groupedResults, /^Shared multilingual fixture$/).count(), 2,
        'the same title in two languages is preserved under one extension');
      assert.equal(await preference.count(), 1, 'the saved languages control is not duplicated');
      assert.ok(await preference.evaluate(button => !button.closest('form')), 'language settings are not nested in the search form');

      // Applying a saved language filter runs the committed search, not an
      // unsubmitted draft that happens to be in the input.
      await search.fill('unsubmitted draft');
      await preference.click();
      await languageDialog.getByRole('checkbox', { name: 'French', exact: true }).check();
      await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      await workspace.locator('progress[value="1"][max="1"]').waitFor();
      assert.equal(await groupedResults.count(), 0, 'disabled French from this owner stays hidden');
      assert.equal(await mirrorResults.count(), 1, 'French from the other repository stays enabled');
      assert.equal(await search.inputValue(), 'unsubmitted draft');
      assert.deepEqual(await page.evaluate(() => {
        const calls = window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue');
        return calls.slice(3).map(action => [action.query, action.source]);
      }), [['fictional', '80']]);
      await preference.click();
      await languageDialog.getByRole('button', { name: 'Show all languages', exact: true }).click();
      await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      await cardTitle(groupedResults, /^Portuguese fixture title$/).waitFor();

      const requestsBeforeSelect = await page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').length);
      await groupedResults.getByRole('button', { name: /Result language for Fixture Press/ }).click();
      await page.getByRole('menuitemradio', { name: /Portuguese/ }).click();
      const portugueseResults = sameName.filter({ hasText: 'Portuguese fixture title' });
      await cardTitle(portugueseResults, /^Portuguese fixture title$/).waitFor();
      assert.equal(await cardTitle(portugueseResults, /^English fixture title$/).count(), 0);
      assert.equal(await cardTitle(portugueseResults, /^Shared multilingual fixture$/).count(), 1);
      assert.equal(await page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'global-catalogue').length),
        requestsBeforeSelect, 'selecting an already-searched result language does not refetch');
      await portugueseResults.getByRole('button', { name: 'More results', exact: true }).click();
      await read.getByRole('button', { name: 'Next', exact: true }).click();
      await page.waitForFunction(() => window.__sourceMetadataFixture.calls.some(action =>
        action.kind === 'catalogue' && action.page === 2 && action.mode === 'search' && action.query === 'fictional' && action.source === '77'));

      await rail.getByRole('button', { name: 'Global search', exact: true }).click();
      await search.fill('with problems'); await search.press('Enter');
      await workspace.locator('progress[value="3"][max="3"]').waitFor();
      const status = sameName.locator('summary').filter({ hasText: /1 source with no matches.*1 source unavailable/s });
      assert.equal(await status.count(), 1, 'one compact disclosure for an empty sibling and failed sibling');
      const statusRows = status.locator('..').locator('li');
      const failedSource = statusRows.filter({ hasText: 'Fixture source timed out.' });
      assert.equal(await failedSource.count(), 1);
      assert.equal(await failedSource.isVisible(), false);
      await status.click();
      await failedSource.waitFor();
      await statusRows.filter({ hasText: 'No matches.' }).waitFor();
      await cardTitle(mirrorResults, /^Other repository fixture title$/).waitFor();

      await editLanguages();
      assert.equal(await french.isChecked(), false, 'preference persists across reload');
      const englishOnly = dialog.getByRole('button', { name: 'English only', exact: true });
      await englishOnly.focus(); await page.keyboard.press('Enter');
      await dialog.getByRole('status').getByText('1 of 3 languages enabled', { exact: true }).waitFor();
      assert.equal(await dialog.getByRole('checkbox', { name: 'English', exact: true }).isChecked(), true);
      assert.equal(await french.isChecked(), false);
      assert.equal(await dialog.getByRole('checkbox', { name: /Portuguese/ }).isChecked(), false);
      if (screenshotDir) await page.screenshot({path:join(screenshotDir, `reader-english-only-${width}.png`), animations:'disabled'});
      const disableAll=dialog.getByRole('button',{name:'Disable all',exact:true});
      await disableAll.press('Enter');
      await dialog.getByRole('status').getByText('0 of 3 languages enabled', { exact: true }).waitFor();
      assert.equal(await dialog.getByRole('checkbox', { name: 'English', exact: true }).isChecked(), false);
      if (screenshotDir) await page.screenshot({path:join(screenshotDir, `reader-disable-all-${width}.png`), animations:'disabled'});
      await dialog.getByRole('button',{name:'Close',exact:true}).click();
      await rail.getByRole('button',{name:'Global search',exact:true}).click();
      await cardTitle(mirrorResults, /^Other repository fixture title$/).waitFor();
      assert.equal(await sameName.count(), 1, 'cached results from disabled languages are hidden immediately, but the other repo stays');
      await search.fill('after disabling'); await search.press('Enter');
      await page.waitForFunction(()=>window.__sourceMetadataFixture.calls.filter(action=>action.kind==='global-catalogue'&&action.query==='after disabling').length===1);
      assert.deepEqual(await page.evaluate(()=>window.__sourceMetadataFixture.calls.filter(action=>action.kind==='global-catalogue'&&action.query==='after disabling').map(action=>action.source)),['80']);
      await page.reload({waitUntil:'domcontentloaded'});
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await source('80').waitFor();
      assert.equal(await source('78').count(),0,'all disabled hides only this installed repository copy');
      await editLanguages();
      await dialog.getByRole('status').getByText('0 of 3 languages enabled', { exact: true }).waitFor();
      await dialog.getByRole('checkbox', { name:'English',exact:true }).check();
      await page.reload({waitUntil:'domcontentloaded'});
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('78').getByText('English', { exact: true }).waitFor();
      await rail.getByRole('button',{name:'Global search',exact:true}).click();
      const dungeonSources = () => page.evaluate(() => window.__sourceMetadataFixture.calls
        .filter(action => action.kind === 'global-catalogue' && action.query === 'Dungeon Reset').map(action => action.source));
      await page.evaluate(() => { window.__sourceMetadataFixture.secondEnglishSource = true; });
      await search.fill('Dungeon Reset'); await search.press('Enter');
      await workspace.locator('progress[value="3"][max="3"]').waitFor();
      await cardTitle(workspace, /^Dungeon Reset$/).waitFor();
      assert.deepEqual(await dungeonSources(), ['78', '80', '81'],
        'this extension keeps both exact English source IDs and leaves another repository alone');
      await preference.click();
      await languageDialog.getByRole('checkbox', { name: 'English', exact: true }).check();
      await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      await workspace.locator('progress[value="2"][max="2"]').waitFor();
      assert.deepEqual(await dungeonSources(), ['78', '80', '81', '78', '81'],
        'enabling only English globally reruns Dungeon Reset without non-English native lookups');
      assert.equal(await sameName.count(), 1, 'two distinct English IDs from one repository render as one extension');
      await cardTitle(sameName, /^Another English edition fixture$/).waitFor();
      assert.equal(await cardTitle(sameName, /^Other repository fixture title$/).count(), 0);
      await preference.click();
      await languageDialog.getByRole('button', { name: 'Show all languages', exact: true }).click();
      await languageDialog.getByRole('button', { name: 'Apply languages', exact: true }).click();
      await workspace.locator('progress[value="3"][max="3"]').waitFor();
      await editLanguages();
      await dialog.getByRole('status').getByText('1 of 3 languages enabled', { exact: true }).waitFor();
      await dialog.getByRole('button', { name: 'Enable all languages', exact: true }).click();
      await dialog.getByRole('status').getByText('3 of 3 languages enabled', { exact: true }).waitFor();
      await englishOnly.click();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('78').getByText('English', { exact: true }).waitFor();
      await source('78').click();
      assert.equal(await menuButton.count(), 0, 'one enabled language does not get a menu');
      await editLanguages();
      await dialog.getByRole('checkbox', { name: 'English', exact: true }).uncheck();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await source('80').waitFor();
      assert.equal(await source('78').count(), 0, 'no enabled languages hides only that repository copy');
      await editLanguages(); await french.check();
      await dialog.getByRole('button', { name: 'Close', exact: true }).click();
      await rail.getByRole('button', { name: 'Browse', exact: true }).click();
      await row('79').getByText('French', { exact: true }).waitFor();
      await source('79').click();
      assert.equal(await permanentChip.locator('img').getAttribute('src'), '/reader-marks/languages/FR.svg');
      await page.waitForFunction(() => Array.from(document.querySelectorAll('[data-ui="source-language-indicator"] img')).some(img => img.naturalWidth > 0 && img.src.endsWith('/FR.svg')));
      if (screenshotDir) { await permanentChip.scrollIntoViewIfNeeded(); await page.screenshot({ path: join(screenshotDir, `reader-flat-french-flag-${width}.png`), animations: 'disabled' }); }
      assert.deepEqual(await page.evaluate(() => window.__sourceMetadataFixture.acceptedMutations), [], 'toggling never touches the package or library');
      assert.deepEqual(errors, []);
    } catch (error) {
      console.error(await read.innerText().catch(() => '[no Reader]'));
      console.error(await page.evaluate(() => window.__sourceMetadataFixture).catch(() => null));
      console.error(errors);
      throw error;
    } finally { await page.close(); }
  }
  console.log('PASS: slim source rows, exact filtered language menu and switching, separate repositories, keyboard, persistence, search exclusion, recovery and compact geometry.');
}

export async function verifyPreinstallHealthBrowser({browser, origin, installDesktopFixture, screenshotDir}) {
  for (const width of [1440, 480]) {
    const page = await browser.newPage({viewport:{width,height:900},locale:'en-GB'});
    page.setDefaultTimeout(30_000);
    const read = page.locator('[data-page=read]'), rail = read.locator('.tsugi-reading-rail');
    const card = name => read.locator(`[data-extension-package="org.tsugi.metadata.${name}"]`);
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installSourceMetadataFixture.toString()})();`});
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.goto(origin, {waitUntil:'domcontentloaded'});
      await rail.getByRole('button',{name:'Browse',exact:true}).click();
      const installedSource = read.locator('[data-source-id="12345"]');
      await installedSource.waitFor();
      const installedRow = read.locator('[data-ui="installed-source-row"]').filter({has:page.locator('[data-source-id="12345"]')});
      const installedBadge = (state, label) => read.locator(`[data-ui="source-health-label"][data-health="${state}"]`).getByText(label,{exact:true});
      await installedRow.getByText('Not checked',{exact:true}).waitFor();
      await page.evaluate(() => { window.__sourceMetadataFixture.catalogueFailure = 'Source extension reported access denied.'; });
      await installedSource.click();
      const error = read.getByRole('alert').filter({ hasText: 'Could not load this source' });
      await error.waitFor();
      await installedBadge('failed','Check failed').waitFor();
      assert.equal(await read.getByText('No manga found.',{exact:true}).count(),0,'request error is not an empty catalogue');
      // Retry the exact failed request without manual re-entry.
      await page.evaluate(() => { window.__sourceMetadataFixture.catalogueFailure = null; });
      await read.getByRole('button',{name:'Retry',exact:true}).click();
      await read.getByText('No manga found.',{exact:true}).waitFor();
      await installedBadge('online','Online').waitFor();
      assert.equal(await error.count(),0);
      assert.equal(await installedBadge('failed','Check failed').count(),0,'successful retry clears failed installed-source health');
      // A newer failure should be visible before subsequent reinstall.
      await page.evaluate(() => { window.__sourceMetadataFixture.catalogueFailure = 'Source catalogue request was rejected.'; });
      await read.getByRole('button',{name:'Popular',exact:true}).click();
      await error.waitFor();
      const catalogueRequests = () => page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'catalogue'));
      const before = await catalogueRequests();
      assert.deepEqual(before.map(x=>[x.mode,x.page,x.source]),[['popular',1,'12345'],['popular',1,'12345'],['popular',1,'12345']]);
      await rail.getByRole('button',{name:'Extensions',exact:true}).click();
      await card('alpha').getByRole('button',{name:'Uninstall',exact:true}).click();
      await card('alpha').getByRole('button',{name:'Install',exact:true}).waitFor();
      await card('alpha').getByText('Recent source issue',{exact:true}).waitFor();
      const unknown = card('page0');
      await unknown.getByText('Availability not checked',{exact:true}).waitFor();
      const hide = read.getByRole('checkbox',{name:'Hide available extensions with recent issues',exact:true});
      await hide.focus(); await page.keyboard.press('Space');
      assert.equal(await card('alpha').count(),0);
      await unknown.waitFor();
      assert.deepEqual(await catalogueRequests(),before,'reading or filtering uninstalled rows does not fetch catalogues');
      const websiteRequests = () => page.evaluate(() => window.__sourceMetadataFixture.calls.filter(action => action.kind === 'extension-website-status'));
      assert.deepEqual(await websiteRequests(),[],'no website checks before enabling the bounded live pass');
      await hide.uncheck();
      await read.getByRole('checkbox',{name:'Check websites while browsing',exact:true}).check();
      await unknown.scrollIntoViewIfNeeded();
      await unknown.getByText('Website error',{exact:true}).waitFor();
      const next = card('page1');
      await next.scrollIntoViewIfNeeded();
      await next.getByText('Website responded',{exact:true}).waitFor();
      assert.equal(await next.locator('[data-ui=preinstall-health]').getAttribute('data-health'),'not-checked','HTTP success is not a green source health result');
      await read.getByRole('checkbox',{name:'Check websites while browsing',exact:true}).uncheck();
      const requested = await websiteRequests();
      assert.ok(requested.length >= 2 && requested.length <= 8,'checks are limited to the viewport');
      assert.ok(requested.every(x=>x.package.startsWith('org.tsugi.metadata.page')||x.package==='org.tsugi.metadata.alpha'),'no installed extension or whole-directory sweep');
      await hide.check();
      assert.equal(await unknown.count(),0,'hide skips a visible red website result');
      await hide.uncheck();
      if (screenshotDir) {
        await mkdir(screenshotDir,{recursive:true});
        await card('alpha').scrollIntoViewIfNeeded();
        await page.screenshot({path:join(screenshotDir,`preinstall-health-${width}.png`),animations:'disabled'});
      }
      assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1),true);
    } finally { await page.close(); }
  }
  console.log('PASS: passive pre-install status, red-only filtering, unknown rows retained, exact retry, no probe traffic, and compact geometry.');
}
