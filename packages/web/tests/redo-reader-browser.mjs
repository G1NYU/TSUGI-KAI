import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyRedoReaderBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const width of [2048, 440]) {
  const page = await browser.newPage({viewport:{width,height:width===2048?1124:844},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(30_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const image = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  const sourceId = 'ORIGINAL_HTML', sourceName = 'Original HTML source';
  const mangaId = sourceId + ':-9223372036854775808', chapterId = mangaId + ':71';
  try {
    await page.route('**/__tsugi_read/page/*', async route => {
      const current = await page.evaluate(() => window.__readerFixture.lastPath);
      await route.fulfill(new URL(route.request().url()).pathname===current
        ? {status:200,contentType:'image/png',body:image,headers:{'cache-control':'no-store'}}
        : {status:404,body:'expired image capability'});
    });
    await page.route('**/*', route => route.request().url().startsWith(origin+'/') ? route.fallback() : route.abort());
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
      localStorage.setItem('tsugi-reader-preferences',JSON.stringify({mode:'single',rtl:false,resume:true}));
      window.__readerFixture.enableChapterDiscussionFixture();
      window.__readerFixture.redoFixture={saved:false,progress:null,active:null,sourceId:'ORIGINAL_HTML',testOrigins:true};
      window.__readerFixture.stores.push({name:'Keiyoushi',indexUrl:'https://keiyoushi.example.org/index.min.json'},{name:'Reader community',indexUrl:'https://community.example.org/reader/index.min.json'});
    }.toString()+')();'});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.getByText('Tsugi Original Fixture',{exact:true}).last().waitFor();
    const rail=page.getByRole('navigation',{name:'Reading sections'});
    await rail.getByRole('button',{name:'Extensions',exact:true}).click();
    const extensions=page.locator('[data-ui="extension-browser"]');
    const originA=extensions.locator('[data-extension-package="org.tsugi.originfixture0"] [data-ui="reader-repository-origin"]');
    const originB=extensions.locator('[data-extension-package="org.tsugi.originfixture1"] [data-ui="reader-repository-origin"]');
    await originA.getByText('Keiyoushi',{exact:true}).waitFor();
    await originB.getByText('Reader community',{exact:true}).waitFor();
    assert.ok((await originA.innerText()).includes('keiyoushi.example.org/index.min.json'));
    assert.ok((await originB.innerText()).includes('community.example.org/reader/index.min.json'));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`redo-extension-origins-${width}.png`),animations:'disabled'});
    const filter=extensions.getByRole('combobox',{name:'Repository',exact:true});
    await filter.selectOption('https://community.example.org/reader/index.min.json');
    await originB.waitFor();
    assert.equal(await originA.count(),0);
    await rail.getByRole('button',{name:'Browse',exact:true}).click();
    const browseNav=page.getByRole('navigation',{name:'Browse sections'});
    const sourceSwitch=page.getByRole('group',{name:'Sources by engine'});
    const openKotatsu=()=>sourceSwitch.getByRole('button',{name:'Kotatsu sources',exact:true}).click();
    assert.equal(await browseNav.getByText('Kotatsu Redo',{exact:true}).count(),0);
    await openKotatsu();
    const workspace=page.locator('[data-ui="redo-workspace"]');
    const settings=page.locator('[data-ui="reader-repositories"]');
    const manage=settings.locator('[data-ui="redo-repositories"]');
    const openSettings=async()=>{
      await page.locator('.tsugi-reading-rail').getByRole('button',{name:'Settings',exact:true}).click();
      await page.getByRole('button',{name:/Extension repositories Add or remove/}).click();
      await manage.waitFor();
    };
    await workspace.getByText('No Kotatsu repositories added.',{exact:true}).waitFor();
    await workspace.getByRole('button',{name:'Manage repositories',exact:true}).click();
    await manage.getByText('No Kotatsu repositories added.',{exact:true}).waitFor();
    const wotaku=settings.getByRole('link',{name:'Wotaku directory',exact:true});
    assert.equal(await wotaku.getAttribute('href'),'https://wotaku.wiki/ext/');
    assert.equal(await wotaku.getAttribute('target'),'_blank');
    assert.equal(await wotaku.getAttribute('rel'),'noopener noreferrer');
    const url='https://directory.example.org/kotatsu.json';
    const replacement='https://replacement.example.org/redo.json';
    const field=manage.getByRole('textbox',{name:'Kotatsu repository URL'});
    await field.fill(url);
    await field.press('Enter');
    await manage.getByText(url,{exact:true}).waitFor();
    assert.equal(await field.inputValue(),'');
    await page.mouse.move(1,1);
    await field.blur();
    const images = settings.locator('.yomi-repository-family-title img');
    assert.equal(await images.count(),3);
    await page.waitForFunction(()=>[...document.querySelectorAll('.yomi-repository-family-title img')].every(i=>i.complete&&i.naturalWidth>0));
    const metrics=await settings.locator('.yomi-repository-family').evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect();
      return {x:r.x,y:r.y,right:r.right,fieldY:el.querySelector('input').getBoundingClientRect().y,overflow:el.scrollWidth>el.clientWidth+1};
    }));
    assert.equal(metrics.length,2);
    assert.ok(metrics.every(m=>!m.overflow&&m.right<=width));
    if(width===2048) {
      assert.ok(Math.abs(metrics[0].y-metrics[1].y)<1);
      assert.ok(Math.abs(metrics[0].fieldY-metrics[1].fieldY)<1, JSON.stringify(metrics));
      const columnGap=metrics[1].x-metrics[0].right;
      assert.ok(columnGap>=20, `repository families need at least a 20px gutter, got ${columnGap}px: ${JSON.stringify(metrics)}`);
    } else assert.ok(metrics[0].y<metrics[1].y);
    if(screenshotDir) {
      await page.screenshot({path:join(screenshotDir,`redo-repositories-settings-${width}.png`),animations:'disabled'});
      if(width===440) {
        await manage.getByRole('button',{name:'Remove',exact:true}).scrollIntoViewIfNeeded();
        await page.screenshot({path:join(screenshotDir,'redo-repositories-settings-440-kotatsu.png'),animations:'disabled'});
      }
    }
    await page.evaluate(()=>{window.__readerFixture.redoFixture.failRepoRefresh=true;});
    await manage.getByRole('button',{name:'Refresh',exact:true}).click();
    await manage.getByRole('alert').filter({hasText:'Original repository refresh failure'}).waitFor();
    await manage.getByText(url,{exact:true}).waitFor();
    await page.evaluate(()=>{window.__readerFixture.redoFixture.failRepoRefresh=false;});
    await manage.getByRole('button',{name:'Refresh',exact:true}).click();
    await manage.getByRole('alert').waitFor({state:'detached'});
    await field.fill(replacement);
    await manage.getByRole('button',{name:'Add repository',exact:true}).click();
    await manage.getByText(replacement,{exact:true}).waitFor();
    assert.equal(await manage.getByText(url,{exact:true}).count(),1,'both directories can list the same source');
    await settings.getByRole('button',{name:'Return to Browse',exact:true}).click();
    await openKotatsu();
    const repos=workspace.locator('[data-ui="redo-repositories"]');
    const repoSources=repos.locator('[data-ui="redo-repository-sources"]');
    await repos.getByRole('button',{name:/replacement\.example\.org/}).click();
    await repoSources.locator('[data-ui="reader-repository-origin"]').getByText('replacement.example.org/redo.json',{exact:true}).waitFor();
    assert.equal(await repoSources.locator('[data-repository-source="'+sourceName+'"]').count(),1);
    await repos.getByRole('button',{name:/https:\/\/directory\.example\.org\/kotatsu\.json/}).click();
    const repoMangaDex=repoSources.locator('[data-repository-source="'+sourceName+'"]');
    await repoMangaDex.waitFor();
    await repoSources.locator('[data-ui="reader-repository-origin"]').getByText('directory.example.org/kotatsu.json',{exact:true}).waitFor();
    assert.ok(await repoMangaDex.isEnabled());
    assert.equal(await repoMangaDex.locator('[data-source-language]').getAttribute('data-source-language'),'all');
    assert.ok(await repoSources.locator('[data-repository-source="Original French"]').isDisabled());
    await repoSources.getByRole('combobox',{name:'Repository source language'}).selectOption('pt-BR');
    assert.equal(await repoMangaDex.count(),0);
    assert.ok(await repoSources.locator('[data-repository-source="Original Portuguese"]').isDisabled());
    await repoSources.getByRole('combobox',{name:'Repository source language'}).selectOption('*');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`redo-source-directory-${width}.png`),animations:'disabled'});
    await repoMangaDex.click();
    const catalogue=workspace.locator('[data-ui="redo-catalogue"]');
    const card=catalogue.locator('.tsugi-manga-card').filter({hasText:'Original Redo title'});
    await card.waitFor();
    await catalogue.locator('[data-ui="reader-repository-origin"]').getByText('directory.example.org/kotatsu.json',{exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`redo-catalogue-origin-${width}.png`),animations:'disabled'});
    await catalogue.getByRole('button',{name:'More results',exact:true}).click();
    await catalogue.getByRole('button',{name:'More results',exact:true}).waitFor({state:'detached'});
    await catalogue.getByRole('textbox',{name:'Search manga',exact:true}).fill('Original');
    await catalogue.getByRole('button',{name:'Search',exact:true}).click();
    await catalogue.getByRole('button',{name:'More results',exact:true}).waitFor();
    await card.locator('img').waitFor();
    assert.ok(await card.locator('img').evaluate(img=>img.complete&&img.naturalWidth>0));
    await card.click();
    const details=workspace.locator('[data-ui="redo-details"]');
    await details.getByRole('button',{name:'Add to library',exact:true}).click();
    await details.getByRole('button',{name:'Remove from library',exact:true}).waitFor();
    await details.getByText('Kotatsu Redo · ' + sourceName).waitFor();
    assert.equal(await details.locator('[data-count-badge="heading"]').innerText(),'2');
    const chapter=details.locator('[data-engine-chapter="'+chapterId+'"]');
    const [base, alternate] = await details.locator('.tsugi-chapter-list-item').evaluateAll(rows =>
      rows.map(row => ({color:getComputedStyle(row).backgroundColor,width:row.getBoundingClientRect().width})));
    assert.notEqual(base.color, alternate.color);
    assert.ok(Math.abs(base.width-alternate.width)<1);
    await chapter.focus();
    await page.keyboard.press('Tab');
    assert.equal(await page.locator(':focus-visible').count(),1);
    await page.mouse.move(1,1);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`redo-details-${width}.png`),animations:'disabled'});
    await chapter.click();
    const reader=page.locator('.tsugi-chapter-reader');
    await reader.waitFor();
    assert.equal(await reader.getAttribute('data-mode'),'single');
    await page.waitForFunction(()=>{const img=document.querySelector('[data-reader-page="0"] img');return img?.complete&&img.naturalWidth>0;});
    const firstSession=await page.evaluate(()=>window.__readerFixture.redoFixture.active);
    const comments=reader.locator('header').getByRole('button',{name:'Chapter comments',exact:true});
    const commentsBox=await comments.boundingBox();
    assert.ok(commentsBox && commentsBox.width>=44 && commentsBox.height>=44 && commentsBox.x+commentsBox.width<=width);
    await comments.press('Enter');
    const record = await page.evaluate(()=>window.__readerFixture.chapterDiscussions[0]);
    assert.match(record.key,/^source-chapter:[a-f0-9]{64}$/,'Kotatsu opens a source-specific thread without a link');
    assert.equal(await reader.getByRole('textbox',{name:'Manga catalogue URL'}).count(),0);
    await comments.press('Enter');
    const legacyAt=await page.evaluate(()=>window.__readerFixture.requests.filter(a=>['chapter','page','progress','close-chapter'].includes(a.kind)).length);
    await reader.getByRole('button',{name:'Next page',exact:true}).click();
    await page.waitForFunction(()=>{const img=document.querySelector('[data-reader-page="1"] img');return img?.complete&&img.naturalWidth>0;});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`redo-shared-reader-${width}.png`),animations:'disabled'});
    await reader.getByRole('button',{name:'Chapters',exact:true}).first().click();
    await details.waitFor();
    await page.waitForFunction(()=>window.__readerFixture.redoFixture.active===null&&window.__readerFixture.redoFixture.progress?.index===1);
    await workspace.getByRole('button',{name:'History',exact:true}).click();
    const saved=workspace.locator('[data-ui="redo-saved"] .tsugi-manga-card').filter({hasText:'Original Redo title'});
    await saved.click();
    await chapter.click();
    await reader.waitFor();
    await page.waitForFunction(()=>{const img=document.querySelector('[data-reader-page="1"] img');return img?.complete&&img.naturalWidth>0;});
    assert.notEqual(await page.evaluate(()=>window.__readerFixture.redoFixture.active),firstSession);
    await comments.press('Enter');
    assert.equal(await page.evaluate(()=>window.__readerFixture.chapterDiscussions.at(-1)?.key),record.key,'the same Kotatsu chapter keeps its thread after reopening');
    await reader.getByRole('button',{name:'Chapters',exact:true}).first().click();
    await details.waitFor();
    await openSettings();
    const remove=(index)=>manage.locator('.yomi-redo-repository-row').filter({hasText:index}).getByRole('button',{name:'Remove',exact:true}).click();
    await remove(url);
    await manage.getByText(url,{exact:true}).waitFor({state:'detached'});
    await manage.getByText(replacement,{exact:true}).waitFor();
    await remove(replacement);
    await manage.getByText('No Kotatsu repositories added.',{exact:true}).waitFor();
    await settings.getByRole('button',{name:'Return to Browse',exact:true}).click();
    await openKotatsu();
    await workspace.getByText('No Kotatsu repositories added.',{exact:true}).waitFor();
    assert.equal(await workspace.locator('[data-repository-source],[data-engine-source]').count(),0);
    await workspace.getByRole('button',{name:'History',exact:true}).click();
    await workspace.locator('[data-ui="redo-saved"] .tsugi-manga-card').filter({hasText:'Original Redo title'}).waitFor();
    await openSettings();
    await field.fill(replacement);
    await manage.getByRole('button',{name:'Add repository',exact:true}).click();
    await manage.getByText(replacement,{exact:true}).waitFor();
    assert.equal(await manage.getByText(url,{exact:true}).count(),0);
    await rail.getByRole('button',{name:'Library',exact:true}).click();
    await page.getByText('Tsugi Original Fixture',{exact:true}).last().waitFor();
    const requests=await page.evaluate(()=>window.__readerFixture.requests);
    const engineRequests=requests.filter(a=>a.kind==='engine-read').map(a=>a.request);
    for(const kind of ['add-repository','refresh-repository','repository-sources','remove-repository']) {
      assert.ok(engineRequests.some(q=>q.kind===kind&&q.engine==='kotatsu-redo'&&q.url==='https://directory.example.org/kotatsu.json'));
    }
    assert.ok(engineRequests.some(q=>q.kind==='catalogue'&&q.page===2));
    assert.ok(engineRequests.some(q=>q.kind==='catalogue'&&q.mode==='search'&&q.query==='Original'));
    assert.ok(engineRequests.some(q=>q.kind==='cover'&&q.manga.id===mangaId));
    assert.ok(engineRequests.some(q=>q.kind==='progress'&&q.index===1&&q.session===firstSession));
    assert.ok(engineRequests.some(q=>q.kind==='close-chapter'&&q.session===firstSession));
    for(const q of engineRequests.filter(q=>['chapter','session-page','progress','close-chapter'].includes(q.kind))) {
      assert.deepEqual(q.chapter,{kind:'chapter',engine:'kotatsu-redo',id:chapterId});
    }
    assert.equal(requests.filter(a=>['chapter','page','progress','close-chapter'].includes(a.kind)).length,legacyAt);
    assert.deepEqual(errors,[]);
  } catch (error) {
    if (screenshotDir) await page.screenshot({path:join(screenshotDir,`redo-failure-${width}.png`)}).catch(()=>{});
    if (errors.length) console.error('Redo browser page errors:', errors);
    throw error;
  } finally {await page.unrouteAll({behavior:'ignoreErrors'}); await page.close();}
  }
  console.log('PASS: Redo pasted repository, language/compatibility filtering, failed refresh recovery, catalogue, cover, shared Reader, save/close/resume, repository removal preserves history and Suwayomi library.');
}
