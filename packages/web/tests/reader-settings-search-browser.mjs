// Shared ReaderSettings behavior in the global and live chapter contexts.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installReaderSettingsSearchFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('read'));
  window.__readerFixture.titleSettingsFixture = true;
  if (localStorage.getItem('tsugi-reader-preferences') === null) localStorage.setItem('tsugi-reader-preferences', JSON.stringify({
    mode: 'single', width: 65, gap: true, rtl: false, fit: 'height',
    background: 'graphite', focus: false, autoNext: false, wheelZoom: true, resume: true,
  }));
  const fixture = window.__readerSettingsSearchFixture = { writes: 0 };
  const set = Storage.prototype.setItem;
  Storage.prototype.setItem = function (key, value) {
    if (this === localStorage && key === 'tsugi-reader-preferences') fixture.writes++;
    return set.call(this, key, value);
  };
}

export async function verifyReaderSettingsSearchBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const read = page.locator('[data-page="read"]');
  const rail = read.locator('.tsugi-reading-rail');
  const reader = page.locator('.tsugi-chapter-reader');
  const settings = page.locator('[data-ui="reader-settings"]');
  const search = () => settings.getByRole('searchbox', { name: 'Search reader settings', exact: true });
  const frames = () => page.evaluate(async () => { await new Promise(requestAnimationFrame); await new Promise(requestAnimationFrame); });
  const groups = async () => { await frames(); return settings.locator('[data-reader-setting]').evaluateAll(rows => rows.map(row => row.dataset.readerSetting)); };
  const preferences = () => page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-reader-preferences')));
  const writes = () => page.evaluate(() => window.__readerSettingsSearchFixture.writes);
  const providerCalls = () => page.evaluate(() => window.__readerFixture.requests.filter(action => ['manga', 'catalogue', 'source-preferences', 'source-inventory', 'chapter'].includes(action.kind)));
  const section = name => settings.getByRole('navigation', { name: 'Reader settings sections', exact: true }).getByRole('button', { name, exact: true });
  const clear = async () => { await settings.getByRole('button', { name: 'Clear settings search', exact: true }).click(); await frames(); };
  const surfaces = async () => {
    assert.deepEqual(await groups(), ['size', 'wheel', 'shortcuts']);
    const framed = await settings.locator('.tsugi-reader-setting-group[data-reader-setting]').evaluateAll(groups=>groups.length>0&&groups.every(group=>{
      const style=getComputedStyle(group);
      return style.backgroundImage.includes('gradient')&&style.borderTopWidth==='1px'&&parseFloat(style.borderTopLeftRadius)>=12;
    }));
    assert.ok(framed,'the full Reader page and live chapter settings both use the Player Settings section treatment');
    const toggle = settings.locator('label.tsugi-reader-setting-toggle[data-reader-setting="wheel"]');
    assert.equal(await toggle.getByRole('checkbox').count(), 1, 'the retained surface belongs to a single interactive setting');
    await page.mouse.move(1, 1);
    await search().focus();
    await frames();
    assert.equal(await toggle.evaluate(node => getComputedStyle(node).backgroundImage.startsWith('repeating-linear-gradient')),false,'the resting toggle label has no zebra stripe');
    const categorySurfaces = await settings.locator('.tsugi-read-subnav > button').evaluateAll(nodes => nodes.map(node => getComputedStyle(node).backgroundColor));
    assert.ok(categorySurfaces.length > 0 && categorySurfaces.every(color => ['transparent', 'rgba(0, 0, 0, 0)'].includes(color)), 'Reader settings categories have no boxed labels');
  };
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installReaderSettingsSearchFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
    await page.route('**/__tsugi_read/page/*', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const importTrigger=read.getByRole('button',{name:'Import',exact:true});
    await importTrigger.waitFor();
    await importTrigger.focus();await page.keyboard.press('Enter');
    // Radix names its content from the associated trigger (aria-labelledby).
    const importMenu=page.getByRole('menu',{name:'Import',exact:true});
    await importMenu.waitFor();
    assert.equal(await importMenu.getByRole('menuitem').count(),9);
    assert.equal(await importMenu.locator('[data-reader-transfer="anilist"] [data-provider-mark="anilist"]').count(),1);
    await page.waitForFunction(()=>{const images=[...document.querySelectorAll('[data-ui="reader-import-menu"] [data-ui="provider-artwork"] img')];return images.length===4&&images.every(img=>img.complete&&img.naturalWidth>0);});
    const backupMenuItem=importMenu.locator('[data-reader-transfer="tsugi"]');
    assert.equal(await backupMenuItem.locator('strong').innerText(),'Backup');
    const compactMark=backupMenuItem.locator('[data-ui="tsugi-pictorial-mark"]');
    await compactMark.evaluate(img=>img.decode());
    const geometry=await compactMark.evaluate(img=>{
      const size=400,canvas=document.createElement('canvas');
      canvas.width=canvas.height=size;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0,size,size);
      const data=ctx.getImageData(0,0,size,size).data;
      const opaque=(x,y)=>data[(y*size+x)*4+3]>=128;
      const axes=[200,200].map((center,axis)=>Array.from({length:size},(_,i)=>axis?opaque(center,i):opaque(i,center)));
      const insets=axes.flatMap(axis=>[axis.indexOf(true),size-1-axis.lastIndexOf(true)]);
      const cuts=[18,50,82].map(y=>{
        const row=Array.from({length:size},(_,x)=>opaque(x,y*4));
        const start=row.indexOf(false,row.indexOf(true));
        return [start,row.indexOf(true,start)-start];
      });
      return {insets,cuts};
    });
    assert.ok(geometry.insets.every(inset=>Math.abs(inset-16)<=1),'mark has equal four-unit outer insets');
    assert.ok(geometry.cuts.every(([,width])=>Math.abs(width-44)<=1),'slit is a continuous, evenly spaced knockout');
    assert.ok(Math.abs((geometry.cuts[0][0]-geometry.cuts[2][0])-147.5)<=2,'cut retains the original diagonal direction');
    assert.equal(await backupMenuItem.locator('.tsugi-brand-wordmark').count(),0,'compact backup action never repeats the wordmark');
    assert.equal(await importMenu.locator('[data-provider-mark="mal"]').count(),1);
    for (const [label,count] of [['Local files',2],['Tracker lists',3],['Reader backups',4]]) {
      const group=importMenu.getByRole('group',{name:label,exact:true});
      assert.equal(await group.getByRole('menuitem').count(),count,`Import actions are grouped by task: ${label}`);
    }
    for (const width of [1440,1024,768,390]) {
      await page.keyboard.press('Escape');
      await importMenu.waitFor({state:'hidden'});
      await page.setViewportSize({width,height:width===390?600:900});
      await importTrigger.scrollIntoViewIfNeeded();
      await importTrigger.focus();
      await page.keyboard.press('Enter');
      await importMenu.waitFor();
      await frames();
      const bounds=await importMenu.evaluate(el=>{
        const {left,right,top,bottom}=el.getBoundingClientRect();
        return {left,right,top,bottom,w:innerWidth,h:innerHeight,scroll:el.scrollWidth,client:el.clientWidth};
      });
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,`reader-import-menu-${width}.png`),animations:'disabled'});
      assert.ok(bounds.left>=-1&&bounds.right<=bounds.w+1&&bounds.top>=-1&&bounds.bottom<=bounds.h+1&&bounds.scroll<=bounds.client+1,`Import menu remains contained at ${width}px: ${JSON.stringify(bounds)}`);
    }
    await page.setViewportSize({width:1440,height:1000});
    await page.keyboard.press('Escape');
    await importMenu.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Import');
    await importTrigger.click();
    await importMenu.locator('[data-reader-transfer="mihon"]').click();
    const transfer=read.locator('[data-ui="reader-transfer-settings"]');
    await transfer.waitFor();
    const panel=transfer.locator('[data-ui="reader-transfer-panel"]');
    for(const id of ['mihon','tachiyomi','komikku']){
      await transfer.locator('button[data-reader-transfer="'+id+'"]').click();
      assert.equal(await panel.getAttribute('data-transfer-platform'),id);
      await panel.getByLabel('Choose a Mihon backup',{exact:true}).waitFor();
      assert.equal(await panel.getByLabel('Choose a Mihon backup',{exact:true}).evaluate(node=>getComputedStyle(node,'::file-selector-button').backgroundColor),'rgb(245, 245, 245)');
    }
    await transfer.locator('button[data-reader-transfer="mal"]').click();
    await panel.getByLabel('Choose MyAnimeList export',{exact:true}).waitFor({state:'attached'});
    await transfer.locator('button[data-reader-transfer="mangabaka"]').click();
    await panel.getByRole('button',{name:'Export for MangaBaka',exact:true}).waitFor();
    await panel.getByLabel('Choose MyAnimeList export',{exact:true}).waitFor({state:'attached'});
    const downloaded=page.waitForEvent('download');
    await panel.getByRole('button',{name:'Export for MangaBaka',exact:true}).click();
    assert.equal((await downloaded).suggestedFilename(),'tsugi-mangabaka-library.json');
    await panel.getByRole('status').filter({hasText:'Export requested'}).waitFor();
    const backupOption=transfer.locator('button[data-reader-transfer="tsugi"]');
    assert.equal(await backupOption.locator('strong').innerText(),'Backup');
    await backupOption.locator('[data-ui="tsugi-pictorial-mark"]').evaluate(img=>img.decode());
    const assertBackupMark=async()=>assert.ok(await backupOption.evaluate(row=>{
      const img=row.querySelector('[data-ui="tsugi-pictorial-mark"]'),label=row.querySelector('.yomi-transfer-copy');
      const a=img.getBoundingClientRect(),b=label.getBoundingClientRect();
      return img.naturalWidth===img.naturalHeight&&Math.abs(a.width-a.height)<.5&&a.width===28&&a.right<=b.left-8&&getComputedStyle(img).filter==='none'&&!row.querySelector('.tsugi-brand-wordmark');
    }),'Backup mark is sharp, square, and cannot overlap the label');
    await assertBackupMark();
    await backupOption.click();
    await panel.getByRole('button',{name:'Export manga progress',exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-import-export-settings.png'),animations:'disabled'});
    await page.setViewportSize({width:440,height:650});
    await frames();await assertBackupMark();
    assert.ok(await transfer.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Reader transfer settings fit narrow windows');
    const assertSelectedHeadingVisible=async()=>page.waitForFunction(()=>{
      const heading=document.querySelector('[data-ui="reader-transfer-panel"] .yomi-transfer-panel-heading h3');
      if(!heading||document.activeElement!==heading)return false;
      const r=heading.getBoundingClientRect(),scrollport=heading.closest('.tsugi-reading-content')?.getBoundingClientRect();
      return r.top>=Math.max(0,scrollport?.top??0)&&r.bottom<=Math.min(innerHeight,scrollport?.bottom??innerHeight);
    });
    await transfer.locator('button[data-reader-transfer="mihon"]').click();
    await assertSelectedHeadingVisible();
    await backupOption.click();
    await assertSelectedHeadingVisible();
    assert.equal(await panel.getByRole('heading',{name:'Backup',exact:true}).evaluate(el=>el.id),await panel.getAttribute('aria-labelledby'),'the selected importer has a named region');
    assert.equal(await backupOption.locator('small').evaluate(el=>getComputedStyle(el).fontSize),'13px','format descriptions stay readable');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-import-export-settings-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:1000});
    await read.getByRole('button',{name:'Return to previous view',exact:true}).click();
    await importTrigger.waitFor();
    await rail.getByRole('button', { name: 'Settings', exact: true }).click();
    const transferSearch=read.locator('.tsugi-reading-header').getByRole('searchbox',{name:'Search reader settings',exact:true});
    await transferSearch.fill('MangaBaka');await transferSearch.press('Enter');
    await transfer.waitFor();
    await read.locator('.yomi-settings-nav').getByRole('button',{name:'Overview',exact:true}).click();
    const overviewSearch = read.locator('.tsugi-reading-header').getByRole('searchbox', { name: 'Search reader settings', exact: true });
    await overviewSearch.waitFor();
    assert.equal(await read.locator('.tsugi-reading-header').getByRole('textbox', { name: 'Global manga search', exact: true }).count(), 0, 'Settings overview offers the relevant search, not catalogue search');
    const overviewPreferences = await preferences(), overviewWrites = await writes(), overviewCalls = await providerCalls();
    await page.setViewportSize({ width: 440, height: 900 });
    await overviewSearch.fill('  zoom  ');
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'settings overview search fits a narrow window');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'reader-settings-overview-search-narrow.png'), animations: 'disabled' });
    await overviewSearch.press('Enter');
    await settings.waitFor();
    assert.equal(await search().inputValue(), 'zoom');
    assert.deepEqual(await groups(), ['size', 'wheel', 'shortcuts'], 'direct overview search opens the matching settings controls');
    await page.waitForFunction(() => document.activeElement?.closest('[data-ui="reader-settings"]') && document.activeElement?.getAttribute('role') === 'searchbox');
    assert.deepEqual(await preferences(), overviewPreferences);
    assert.equal(await writes(), overviewWrites, 'opening settings search does not write preferences');
    assert.deepEqual(await providerCalls(), overviewCalls, 'opening settings search performs no provider calls');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'reader-settings-overview-search-results.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await read.locator('.yomi-settings-nav').getByRole('button', { name: 'Overview', exact: true }).click();
    await overviewSearch.waitFor();
    assert.equal(await overviewSearch.inputValue(), '', 'returning to Overview resets the search');
    await read.getByRole('button', { name: /Reader Set the default reading layout/ }).click();
    await settings.waitFor();
    await section('Appearance').click();
    const original = await preferences(), originalWrites = await writes(), originalCalls = await providerCalls();
    await search().fill('  ZOOM  ');
    assert.deepEqual(await groups(), ['size', 'wheel', 'shortcuts'], 'search matches Pages and Controls together');
    assert.equal(await settings.getByRole('slider', { name: 'Page width', exact: true }).inputValue(), '65');
    await search().fill('last saved');
    assert.deepEqual(await groups(), ['resume'], 'localized help text is searchable');
    await search().fill('appearance');
    assert.deepEqual(await groups(), ['background', 'mascot', 'focus'], 'translated section names find their settings');
    await search().fill('no-such-reader-setting');
    await settings.getByRole('status').getByText('No reader settings match this search.', { exact: true }).waitFor();
    assert.deepEqual(await groups(), []);
    await page.keyboard.press('Escape');
    assert.equal(await search().inputValue(), '');
    assert.equal(await section('Appearance').getAttribute('aria-current'), 'page');
    assert.deepEqual(await groups(), ['background', 'mascot', 'focus', 'reset']);
    assert.equal(await search().evaluate(element => document.activeElement === element), true);
    assert.deepEqual(await preferences(), original);
    assert.equal(await writes(), originalWrites, 'typing, clearing and no-results do not write preferences');
    assert.deepEqual(await providerCalls(), originalCalls, 'global settings search performs no provider requests');

    await search().fill('mascot');
    assert.deepEqual(await groups(), ['mascot'], 'the new companion is discoverable in settings search');
    const catSetting=settings.getByRole('checkbox',{name:'Reading cat',exact:true});
    assert.equal(await catSetting.isChecked(),false);
    await catSetting.check();
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-reading-cat-v1')),'true');
    await catSetting.uncheck();
    assert.deepEqual(await preferences(),original,'device-wide companion does not modify scoped reading layout');
    assert.equal(await writes(),originalWrites);
    await search().fill('gap');
    assert.deepEqual(await groups(), ['spacing']);
    await settings.getByRole('checkbox', { name: /Page spacing/ }).uncheck();
    await clear();
    assert.deepEqual(await preferences(), { ...original, gap: false }, 'a matching control changes only its own setting');
    assert.equal(await section('Appearance').getAttribute('aria-current'), 'page');
    await search().fill('zoom');
    await surfaces();
    const wheelRow = settings.locator('label[data-reader-setting="wheel"]');
    const wheel = wheelRow.getByRole('checkbox');
    await page.mouse.move(1430, 5);
    const restingTone = await wheelRow.evaluate(node => getComputedStyle(node).backgroundColor);
    await wheelRow.hover();
    assert.notEqual(await wheelRow.evaluate(node => getComputedStyle(node).backgroundColor), restingTone, 'hover identifies the clickable setting row');
    await wheel.focus(); await page.mouse.move(1430, 5);
    assert.notEqual(await wheelRow.evaluate(node => getComputedStyle(node).backgroundColor), restingTone, 'keyboard focus keeps the setting row distinguishable');
    const beforeWheel = await preferences(), beforeWheelWrites = await writes();
    await page.keyboard.press('Space');
    assert.equal(await wheel.isChecked(), false);
    assert.deepEqual(await preferences(), { ...beforeWheel, wheelZoom: false }, 'keyboard activation changes only wheel zoom');
    await page.keyboard.press('Space');
    assert.equal(await wheel.isChecked(), true);
    assert.deepEqual(await preferences(), beforeWheel);
    assert.equal(await writes(), beforeWheelWrites + 2);
    assert.deepEqual(await providerCalls(), originalCalls, 'toggle interaction does not contact providers');
    await search().focus();
    if (screenshotDir) { await mkdir(screenshotDir, { recursive: true }); await page.screenshot({ path: join(screenshotDir, 'reader-settings-search-global.png'), animations: 'disabled' }); }
    await page.setViewportSize({ width: 440, height: 1000 }); await frames();
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true, 'global settings search fits a narrow window');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'reader-settings-search-narrow.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 1440, height: 1000 });
    await rail.getByRole('button', { name: 'Library', exact: true }).click();
    await read.locator('.tsugi-manga-card').filter({ hasText: 'Tsugi Original Fixture' }).click();
    await read.getByRole('button', { name: /Start or resume reading/ }).click();
    await reader.waitFor();
    await reader.locator('[data-reader-page="0"] img').waitFor();
    await reader.getByRole('button', { name: 'Reader settings', exact: true }).click();
    await search().waitFor();
    assert.equal(await search().inputValue(), '', 'search text is session-only and not carried into a new settings instance');
    await page.setViewportSize({ width: 390, height: 844 }); await frames();
    const chapterLayout = await settings.evaluate(node => {
      const layout = node.querySelector('[data-reader-setting="layout"] .tsugi-reader-layout-options');
      const buttons = [...layout.querySelectorAll('button')].map(button => button.getBoundingClientRect().toJSON());
      const searchBox = node.querySelector('[role="searchbox"]').getBoundingClientRect();
      return { buttons, width:node.clientWidth, scroll:node.scrollWidth, searchHeight:searchBox.height };
    });
    assert.ok(chapterLayout.scroll<=chapterLayout.width+1&&chapterLayout.searchHeight>=44&&chapterLayout.buttons.length===3&&chapterLayout.buttons.every((button,index,all)=>button.height>=64&&(index===0||button.top>=all[index-1].bottom)), 'compact chapter settings use readable stacked layout choices: '+JSON.stringify(chapterLayout));
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'p4-reader-chapter-settings-390.png'), animations: 'disabled' });
    await page.setViewportSize({ width: 1440, height: 1000 }); await frames();
    await section('Controls').click(); await frames();
    const chapterPreferences = await preferences(), chapterWrites = await writes(), chapterCalls = await providerCalls();
    const distance = settings.getByRole('slider', {name:'Keyboard scroll distance',exact:true});
    assert.equal(await distance.inputValue(),'160');
    await distance.fill('320');
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-reader-keyboard-scroll-v1')),'320');
    await settings.getByRole('button',{name:'Reset scroll distance',exact:true}).click();
    assert.equal(await distance.inputValue(),'160');
    assert.deepEqual(await preferences(),chapterPreferences,'device-wide keyboard preference leaves title layout untouched');
    await search().fill('f'); await page.keyboard.press('ArrowRight'); await page.keyboard.press('s');
    assert.equal(await settings.isVisible(), true, 'typing shortcut keys in search does not close the panel');
    assert.equal(await reader.locator('[data-reader-page="0"]').count(), 1, 'arrow keys in search do not turn the page');
    await search().fill('no-such-reader-setting');
    await page.keyboard.press('Escape'); await frames();
    assert.equal(await settings.isVisible(), true, 'Escape clears the search before the chapter panel handles it');
    assert.equal(await section('Controls').getAttribute('aria-current'), 'page');
    assert.deepEqual(await groups(), ['click-zones', 'resume', 'continuous', 'wheel', 'scroll-distance', 'shortcuts', 'reset']);
    assert.deepEqual(await preferences(), chapterPreferences);
    assert.equal(await writes(), chapterWrites);
    assert.deepEqual(await providerCalls(), chapterCalls);

    await search().fill('paper');
    assert.deepEqual(await groups(), ['background']);
    await settings.getByRole('button', { name: 'Paper', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('.tsugi-chapter-reader')?.getAttribute('data-background') === 'paper');
    assert.deepEqual(await preferences(), { ...chapterPreferences, background: 'paper' });
    await clear();
    assert.equal(await section('Controls').getAttribute('aria-current'), 'page');
    await search().fill('zoom');
    await surfaces();
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'reader-settings-search-chapter.png'), animations: 'disabled' });
    await search().focus(); await page.keyboard.press('Escape');
    assert.equal(await settings.isVisible(), true);
    await page.keyboard.press('Escape');
    await settings.waitFor({ state: 'hidden' });
    assert.equal(await reader.isVisible(), true, 'the next Escape retains the existing close-settings behavior');

    // A source+title hash, not a database row ID, scopes a complete snapshot.
    const global = await preferences(), globalWrites = await writes();
    const key = 'tsugi-title-reader-preferences-v1';
    const scope = () => settings.getByRole('checkbox', { name: 'Use settings for this title', exact: true });
    const openSettings = async () => {
      await reader.getByRole('button',{name:'Reader settings',exact:true}).click();
      await settings.waitFor();
    };
    const closeReader = async () => {
      await reader.getByRole('button',{name:'Chapters',exact:true}).click();
      await reader.waitFor({state:'hidden'});
    };
    const titleStore = () => page.evaluate(key=>JSON.parse(localStorage.getItem(key)),key);
    await openSettings();
    await scope().check();
    await page.waitForFunction(()=>document.querySelector('.tsugi-chapter-reader')?.dataset.preferenceScope==='title');
    await section('Pages').click();
    await settings.getByRole('button',{name:'Spread Two pages',exact:true}).click();
    await section('Controls').click();
    await settings.getByRole('checkbox',{name:/Resume reading/}).uncheck();
    await page.waitForFunction(()=>document.querySelector('.tsugi-chapter-reader')?.dataset.mode==='spread');
    assert.deepEqual(await preferences(),global);
    assert.equal(await writes(),globalWrites);
    assert.deepEqual(await titleStore(),{version:1,titles:[{identity:'1'.padStart(64,'0'),preferences:{...global,mode:'spread',resume:false}}]});
    await closeReader();

    // A real page reload and another title must not inherit the first override.
    await page.reload({waitUntil:'domcontentloaded'});
    await rail.getByRole('button',{name:'Library',exact:true}).click();
    await read.locator('.tsugi-manga-card').filter({hasText:'Second reader fixture'}).click();
    await read.getByRole('button',{name:'Start or resume reading',exact:true}).click();
    await reader.waitFor();
    assert.equal(await reader.getAttribute('data-preference-scope'),'global');
    assert.equal(await reader.getAttribute('data-mode'),global.mode);
    await closeReader();

    // History opens through an async cached details lookup. It must apply the
    // selected title's resume policy rather than a previous React render.
    await rail.getByRole('button',{name:'History',exact:true}).click();
    const history=read.locator('.tsugi-reader-activity-row').filter({hasText:'Tsugi Original Fixture'});
    await history.click();
    await reader.waitFor();
    assert.equal(await reader.getAttribute('data-preference-scope'),'title');
    assert.equal(await reader.getAttribute('data-mode'),'spread');
    assert.equal(await reader.getByRole('slider',{name:'Jump to page',exact:true}).inputValue(),'0');
    await openSettings();
    assert.equal(await scope().isChecked(),true);
    await settings.getByRole('button',{name:'Reset to global settings',exact:true}).click();
    assert.equal(await scope().isChecked(),false);
    assert.equal(await titleStore(),null);
    assert.deepEqual(await preferences(),global);
    await closeReader();
    await rail.getByRole('button',{name:'History',exact:true}).click();
    await history.click();
    await reader.waitFor();
    assert.equal(await reader.getAttribute('data-preference-scope'),'global');
    assert.equal(await reader.getByRole('slider',{name:'Jump to page',exact:true}).inputValue(),'2');
    console.log('PASS: title-scoped reader settings persist across reload, isolate titles, use the History target resume policy and reset to global without global writes.');
    assert.deepEqual(errors, []);
    console.log('PASS: localized Reader settings search across groups, hint matching, preserved values/tabs, keyboard clear/no-results, tonal layout and live chapter editing without provider requests.');
  } finally { await page.close(); }
}
