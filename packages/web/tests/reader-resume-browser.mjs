import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
import { assertDropdownDesign } from './dropdown-design-browser.mjs';
import { join } from 'node:path';
import assert from 'node:assert/strict';

export async function verifyReaderResumeBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();window.__readerFixture?.enableExactResumeFixture();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-reader-preferences',JSON.stringify({mode:'single',resume:true}));` });
    await page.route('**/*', route => {
      const url = route.request().url();
      if (url.startsWith(origin + '/__tsugi_read/page/')) return route.fulfill({
        contentType: 'image/png', body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64'),
      });
      return url.startsWith(origin + '/') ? route.continue() : route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const read = page.locator('[data-page="read"]');
    await read.locator('.tsugi-manga-card').filter({ hasText: 'Tsugi Original Fixture' }).click();
    const versions=read.locator('.tsugi-chapter-versions');
    await page.setViewportSize({width:480,height:900});
    const disclosure=versions.locator('summary');
    await read.getByRole('checkbox',{name:'Select visible chapters',exact:true}).focus();
    await page.keyboard.press('Tab');
    assert.ok(await disclosure.evaluate(node=>document.activeElement===node),'Tab reaches the versions disclosure');
    await page.keyboard.press('Enter');
    assert.equal(await versions.evaluate(node=>node.open),true,'versions expand by keyboard');
    assert.equal(await disclosure.evaluate(node=>getComputedStyle(node).outlineStyle),'solid','disclosure focus is visible');
    const nested=versions.locator('.tsugi-chapter-list-item').first();
    const ordinary=read.locator('.tsugi-chapter-list-item').filter({hasText:'Chapter 2'});
    // Measure both inputs in one layout snapshot; separate Playwright calls
    // can observe different frames of the shared rail's responsive slide.
    const nestedInput=await nested.getByRole('checkbox').elementHandle();
    const ordinaryInput=await ordinary.getByRole('checkbox').elementHandle();
    const assertAligned=async width=>{
      const columns=await page.evaluate(([grouped,single])=>{
        const a=grouped.getBoundingClientRect(),b=single.getBoundingClientRect();
        return {grouped:a.x,single:b.x,groupWidth:a.width,singleWidth:b.width};
      },[nestedInput,ordinaryInput]);
      assert.ok(Math.abs(columns.grouped-columns.single)<=1&&Math.abs(columns.groupWidth-columns.singleWidth)<=1,
        'grouped and ordinary checkbox columns share an inset at '+width+': '+JSON.stringify(columns));
      console.log('Reader checkbox alignment',width,JSON.stringify(columns));
    };
    await assertAligned(480);
    if(screenshotDir)await page.screenshot({path:screenshotDir+'/reader-checkbox-aligned-480.png',animations:'disabled'});
    const title=await nested.locator('.reader-chapter-main').boundingBox();
    const status=await nested.locator('.manga-chapter-status').boundingBox();
    assert.ok(status.y>=title.y+title.height,'compact status does not squeeze the title column');
    for(const action of await nested.locator('.tsugi-reader-icon').all()){
      const bounds=await action.boundingBox();
      assert.ok(bounds.height>=44,'compact chapter actions have a full-height target');
    }
    await page.setViewportSize({width:390,height:900});
    await assertAligned(390);
    if(screenshotDir)await page.screenshot({path:screenshotDir+'/reader-checkbox-aligned-390.png',animations:'disabled'});
    await page.setViewportSize({width:1440,height:900});
    await assertAligned(1440);
    await nestedInput.dispose();
    await ordinaryInput.dispose();
    await read.getByRole('button', { name: 'Start or resume reading', exact: true }).click();
    const reader = page.locator('.tsugi-chapter-reader');
    await reader.getByText('Chapter 1 · Alternate', { exact: true }).waitFor();
    await reader.locator('[data-reader-page="2"] img').waitFor();
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.id), 13, 'resume exact saved scanlation, at its own page');
    await page.evaluate(() => { window.__readerFixture.invalidChapterPages = true; });
    await reader.getByRole('button', { name: 'Next chapter', exact: true }).click();
    await read.getByRole('alert').filter({ hasText: 'This chapter has no supported pages.' }).waitFor();
    await page.waitForFunction(() => document.activeElement?.dataset.readerChapterId === '13');
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter), null, 'neither native session survives the failed switch');
    await page.evaluate(() => { window.__readerFixture.invalidChapterPages = false; });
    await page.keyboard.press('Enter');
    await reader.getByText('Chapter 1 · Alternate', { exact: true }).waitFor();
    await reader.locator('[data-reader-page="2"] img').waitFor();
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter.id), 13);
    assert.deepEqual(errors, []);
    console.log('PASS: series resume uses the exact scanlation and page; a failed next chapter releases both sessions and returns to a keyboard-operable retry row.');
  } catch (error) {
    const active = await page.evaluate(() => ({
      chapter: window.__readerFixture?.activeChapter?.id,
      title: document.querySelector('.tsugi-chapter-toolbar')?.textContent,
      error: document.querySelector('[data-page="read"] [role="alert"]')?.textContent,
    })).catch(() => undefined);
    throw new Error('Exact resume fixture state: ' + JSON.stringify(active), { cause: error });
  } finally { await page.close(); }
}

export async function verifyReaderReturnScrollBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64');
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();window.__readerFixture?.enableScrollReturnFixture();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-reader-preferences',JSON.stringify({mode:'single'}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.route('**/__tsugi_read/page/*', route => route.fulfill({ contentType: 'image/png', body: png }));
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const read = page.locator('[data-page="read"]');
    await read.getByRole('button', { name: /Tsugi Original Fixture/ }).first().click();
    const target = read.locator('button[data-reader-chapter-id="145"]');
    await target.scrollIntoViewIfNeeded();
    await target.focus();
    const anchor = async () => target.evaluate(row => {
      const root = row.closest('.tsugi-reading-content');
      return { top: root.scrollTop, offset: row.getBoundingClientRect().top - root.getBoundingClientRect().top };
    });
    const saved = await anchor();
    assert.ok(saved.top > 600, 'the test starts well inside a long chapter list');
    await page.keyboard.press('Enter');
    const reader = page.locator('.tsugi-chapter-reader');
    await reader.getByText('Chapter 45 · Original', { exact: true }).waitFor();
    const activeSession=await page.evaluate(()=>window.__readerFixture.activeChapter.session);
    await reader.locator('[data-reader-page="0"]').waitFor();
    const trigger=reader.getByRole('button',{name:'Chapter list',exact:true});
    await trigger.click();
    const picker=reader.getByRole('complementary',{name:'Chapter list',exact:true});
    const search=picker.getByRole('textbox',{name:'Find a chapter',exact:true});
    await assertDropdownDesign(picker,'.tsugi-reader-chapter-group button');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-chapter-picker.png'),animations:'disabled'});
    await search.fill('no matching title');
    assert.equal(await picker.locator('[aria-current="page"]').count(),0);
    await picker.getByRole('button',{name:'Jump to current',exact:true}).press('Enter');
    assert.equal(await search.inputValue(),'','jump clears an excluding filter');
    const exactRow=picker.locator('[aria-current="page"]');
    await exactRow.waitFor();
    assert.match(await exactRow.innerText(),/Chapter 45/);
    assert.ok(await exactRow.evaluate(row=>{
      const drawer=row.closest('aside'),a=drawer.getBoundingClientRect(),b=row.getBoundingClientRect();
      return row===document.activeElement&&drawer.scrollTop>0&&b.top>=a.top&&b.bottom<=a.bottom;
    }),'jump focuses and scrolls the exact chapter into the drawer viewport');
    assert.equal(await page.evaluate(()=>window.__readerFixture.activeChapter.session),activeSession,'jump preserves native reader session');
    await reader.locator('[data-reader-page="0"]').waitFor();
    await page.keyboard.press('Escape');
    await picker.waitFor({state:'hidden'});
    await page.waitForFunction(el=>document.activeElement===el,await trigger.elementHandle());
    console.log('PASS: Jump to current restores the exact filtered chapter without turning a page or changing the reading session.');
    await reader.getByRole('button', { name: 'Chapters', exact: true }).click();
    await page.waitForFunction(() => document.activeElement?.dataset.readerChapterId === '145');
    const restored = await anchor();
    assert.ok(Math.abs(saved.offset - restored.offset) <= 2,
      'Back restores the previous viewport anchor even if the height above the list changed: ' + JSON.stringify({ saved, restored }));
    assert.equal(await page.evaluate(() => window.__readerFixture.activeChapter), null);
    console.log('PASS: leaving a long chapter list preserves the viewport anchor and keyboard focus on return.');
  } finally { await page.close(); }
}

export async function verifyReaderHeroBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-GB',reducedMotion:'reduce'});
  const art='https://s4.anilist.co/file/anilistcdn/media/manga/banner/8111.jpg';
  const queried=[],coverQueries=[];
  const jacket='https://cdn.myanimelist.net/images/manga/1/2.jpg';
  let releaseCover;
  const coverGate=new Promise(resolve=>{releaseCover=resolve;});
  try {
    await page.addInitScript({content:
      `(${installDesktopFixture.toString()})();window.__readerFixture.heroFeatured=true;localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));localStorage.setItem('tsugi-onboarding-complete-v1','true');`});
    await page.route('**/*',async route=>{
      const url=route.request().url();
      const svg='<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="600"><rect width="1000" height="600" fill="#62463b"/><circle cx="755" cy="320" r="205" fill="#c59d7c"/></svg>';
      if(url===art)return route.fulfill({contentType:'image/svg+xml',body:svg});
      if(url.startsWith(origin+'/__tsugi_read/page/')) await coverGate;
      if(url===jacket||url.startsWith(origin+'/__tsugi_read/page/'))return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64')});
      if(url.startsWith(origin+'/'))return route.continue();
      if(url.startsWith('https://api.tenrai.org/v1/manga?')){
        coverQueries.push(new URL(url).searchParams.get('q'));
        return route.fulfill({headers:{'access-control-allow-origin':'*'},json:{data:[{
          mal_id:42,type:'Manga',title:'ZZ Missing Fixture',authors:[{name:'Tsugi'}],images:{jpg:{large_image_url:jacket}},
        }]}});
      }
      if(url==='https://graphql.anilist.co/'){
        const headers={'access-control-allow-origin':'*','access-control-allow-methods':'POST, OPTIONS','access-control-allow-headers':'content-type'};
        if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers});
        const title=route.request().postDataJSON().variables.search;
        queried.push(title);
        return route.fulfill({headers,json:{data:{Page:{media:title==='ZZ Missing Fixture'?[{
          id:8111,type:'MANGA',format:'MANGA',isAdult:false,title:{english:title},staff:{nodes:[]},bannerImage:art,
        }]:[]}}}});
      }
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const read=page.locator('[data-page="read"]');
    const hero=read.locator('.tsugi-landscape-spotlight[data-artwork-mode="featured"]');
    const pending=hero.locator('[data-ui="series-backdrop"][data-artwork-kind="fallback"]');
    await pending.waitFor();
    for(const width of [2560,440]){
      await page.setViewportSize({width,height:width===2560?1440:820});
      await assertPendingReaderArt(pending,width);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-manga-before-art-'+width+'.png')});
    }
    releaseCover();
    const sourceArt = hero.locator('[data-ui="series-backdrop"][data-artwork-provider="source"] img');
    await sourceArt.waitFor();
    const sourceCover = hero.locator('.tsugi-spotlight-source-cover img');
    await sourceCover.waitFor();
    for(const width of [2560,2048,440]) {
      await page.setViewportSize({width,height:width===2560?1440:width===2048?1124:820});
      const strip=read.locator('.tsugi-workspace-titlebar');
      assert.equal(await strip.evaluate(el=>getComputedStyle(el).boxShadow),'none','Reader shares the divider-free titlebar');
      assert.equal((await strip.textContent()).trim(),'','Reader shares the label-free titlebar');
      assert.match(await hero.locator('.tsugi-spotlight-copy h2').evaluate(el=>getComputedStyle(el).fontFamily),/^(?:Onest|Outfit),/,'Reader spotlight uses interface typography at '+width);
      const backdrop = await sourceArt.evaluate(node=>({filter:getComputedStyle(node).filter,scale:getComputedStyle(node).scale}));
      assert.deepEqual(backdrop,{filter:'brightness(0.75) blur(4px)',scale:'1.04'},'only the enlarged source cover is slightly softened');
      assert.equal(await sourceCover.evaluate(node=>getComputedStyle(node).filter),'none','jacket stays sharp');
      const edges=await hero.evaluate(node=>{
        const art=node.querySelector('[data-ui="series-backdrop"]').getBoundingClientRect();
        const surface=node.closest('.tsugi-reading-content');
        const rect=surface.getBoundingClientRect();
        const cover=node.querySelector('.tsugi-spotlight-source-cover').getBoundingClientRect();
        const heading=node.querySelector('.tsugi-spotlight-copy').getBoundingClientRect();
        return {
          leading:art.left-rect.left,trailing:rect.right-art.right,artTop:art.top,
          coverTrailing:rect.right-cover.right,titleLeading:heading.left-rect.left,
          overflow:surface.scrollWidth-surface.clientWidth,
        };
      });
      assert.ok(Math.abs(edges.leading)<=1&&Math.abs(edges.trailing)<=1&&edges.overflow<=1,'Manga artwork fills the content canvas: '+JSON.stringify(edges));
      assert.ok(edges.coverTrailing>=12&&edges.titleLeading>=12,'Title and cover retain their own safe gutters at '+width+': '+JSON.stringify(edges));
      assert.ok(Math.abs(edges.artTop)<=1,'library artwork continues into the native titlebar');
      const field=hero.getByRole('textbox',{name:'Global manga search',exact:true});
      await field.waitFor();
      assert.equal(await field.count(),1,'Library has a single immediately editable compact search like Books');
      const matte=await field.evaluate(input=>{const style=getComputedStyle(input.closest('form')),ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);return {alpha:ctx.getImageData(0,0,1,1).data[3],blur:style.backdropFilter,image:style.backgroundImage};});
      if(await page.locator('html').getAttribute('data-edition')==='kai')assert.ok(matte.alpha===255&&matte.blur==='none'&&matte.image.split(',').every(layer=>layer.trim()==='none'),'Manga search remains genuinely matte over artwork: '+JSON.stringify(matte));
      const settings=hero.getByRole('button',{name:'Reading settings',exact:true});
      await settings.waitFor();
      const bounds=await field.evaluate(input=>{
        const form=input.closest('form'),header=input.closest('header');
        const rect=form.getBoundingClientRect(),outer=header.getBoundingClientRect();
        const chrome=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
        const title=header.querySelector('h1').getBoundingClientRect();
        const settings=form.nextElementSibling.getBoundingClientRect();
        return {height:rect.height,width:rect.width,right:rect.right,outerRight:outer.right,chromeClear:rect.top-chrome.bottom,
          titleGap:innerWidth<=760?rect.top-title.bottom:rect.left-title.right,
          settingsHeight:settings.height,settingsGap:innerWidth<=760?settings.top-rect.bottom:settings.left-rect.right,
          settingsRight:settings.right,aligned:Math.abs(rect.top-settings.top)<=1};
      });
      assert.ok(bounds.height>=48&&bounds.settingsHeight>=44&&bounds.right<=bounds.outerRight+1&&bounds.settingsRight<=bounds.outerRight+1&&bounds.chromeClear>=8&&bounds.titleGap>=8&&bounds.settingsGap>=7,
        'Manga shared search/settings clear the title and native controls at both sizes: '+JSON.stringify(bounds));
      if(width>760)assert.ok(bounds.aligned&&Math.abs(bounds.width-350)<=1&&Math.abs(bounds.height-bounds.settingsHeight)<=1,'same geometry as Books on desktop');
      if(screenshotDir)await page.screenshot({path:screenshotDir+'/reader-manga-shelf-art-'+width+'.png',animations:'disabled'});
      await field.focus();
      assert.ok(await field.evaluate(node=>document.activeElement===node));
      await field.fill('Test title');
      await hero.getByRole('button',{name:'Search',exact:true}).waitFor();
      if(screenshotDir)await page.screenshot({path:screenshotDir+'/reader-library-search-open-'+width+'.png',animations:'disabled'});
      await field.fill('');
      assert.equal(await hero.getByRole('button',{name:'Search',exact:true}).count(),0,'idle control is the same clean input as Books');
    }
    await page.setViewportSize({width:1440,height:1000});
    assert.ok(!queried.includes('Tsugi Original Fixture'),'a working jacket is projected without public lookup');
    await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
    await hero.locator('[data-artwork-provider="anilist"] img').waitFor();
    assert.equal(await hero.locator('[data-artwork-provider="anilist"] img').getAttribute('src'),art);
    assert.equal(await hero.locator('[data-artwork-provider="anilist"] img').evaluate(node=>getComputedStyle(node).filter),'brightness(0.75)','wide source banners stay sharp');
    await hero.getByRole('button',{name:'Use source or local artwork',exact:true}).click();
    assert.equal(await hero.locator('[data-ui="series-backdrop"] img').count(),0,'no replacement artwork after opt-out');
    assert.deepEqual(coverQueries,[],'library cover recovery stays opt-in');
    await read.getByRole('button',{name:'Settings',exact:true}).click();
    await read.getByRole('button',{name:/Reader Set the default reading layout/}).click();
    const coverSwitch=read.getByRole('checkbox',{name:/Find missing library covers/});
    const coverSwitchFinish=()=>coverSwitch.evaluate(node=>{
      const style=getComputedStyle(node),c=document.createElement('canvas');c.width=c.height=1;
      const ctx=c.getContext('2d');ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);
      return {image:style.backgroundImage,alpha:ctx.getImageData(0,0,1,1).data[3]/255,kai:document.documentElement.dataset.edition==='kai'};
    });
    const checkFinish=async checked=>{
      const finish=await coverSwitchFinish();
      if(finish.kai)assert.ok(finish.image==='none'&&(checked?finish.alpha>.19&&finish.alpha<.25:finish.alpha>.04&&finish.alpha<.12),JSON.stringify(finish));
      else assert.match(finish.image,/^linear-gradient\(168deg,/, 'Reader retains the regular TSUGI pill finish');
    };
    await checkFinish(false);
    await coverSwitch.check();
    await checkFinish(true);
    await read.getByRole('button',{name:'Library',exact:true}).click();
    await hero.getByRole('heading',{name:'ZZ Missing Fixture',exact:true}).waitFor();
    const heroJacket=hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="metadata"]');
    await heroJacket.waitFor();
    assert.equal(await heroJacket.getAttribute('src'),jacket);
    const card=read.locator('.tsugi-manga-card').filter({hasText:'ZZ Missing Fixture'});
    await card.scrollIntoViewIfNeeded();
    const cardJacket=card.locator('img[data-cover-origin="metadata"]');
    await cardJacket.waitFor();
    assert.equal(await cardJacket.getAttribute('src'),jacket);
    // Bring the jacket itself into the scrolling work area, not just its lower controls.
    await hero.evaluate(element=>element.scrollIntoView({block:'start'}));
    await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
    await hero.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).waitFor();
    await hero.locator('.tsugi-spotlight-source-cover img[data-cover-origin="source"]').waitFor();
    await hero.getByRole('button',{name:'Next featured title',exact:true}).click();
    await hero.getByRole('heading',{name:'ZZ Missing Fixture',exact:true}).waitFor();
    await heroJacket.waitFor();
    assert.deepEqual(coverQueries,['ZZ Missing Fixture'],'hero and Library reuse a single verified jacket lookup');
    assert.equal(await hero.locator('[data-ui="series-backdrop"] img').count(),0,'the existing backdrop preference remains independent');
    await read.locator('.tsugi-manga-card').filter({hasText:'Tsugi Original Fixture'}).click();
    const edition=read.locator('.reader-edition-hero');
    await edition.locator('[data-artwork-provider="source"] img').waitFor();
    for(const width of [2048,1440,1024,768,390]){
      await page.setViewportSize({width,height:width===2048?1124:1000});
      const box=await edition.boundingBox();
      assert.ok(box.height>=(width>760?460:370));
      assert.ok(await edition.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'title fits '+width);
      assert.match(await edition.getByRole('heading',{name:'Tsugi Original Fixture',exact:true}).evaluate(el=>getComputedStyle(el).fontFamily),/^(?:Onest|Outfit),/,'Reader series title uses interface typography at '+width);
      assert.equal(await edition.getByText('Manga / In your library',{exact:true}).count(),0);
      assert.ok(await edition.locator('.tsugi-series-actions > button').first().evaluate(el=>el.classList.contains('tsugi-series-primary')));
      assert.equal(await edition.locator('.reader-cover-actions').getByRole('button',{name:'Remove from library',exact:true}).count(),1);
      const badge=read.locator('.reader-chapter-count');
      assert.equal(await badge.textContent(),'2');
      const badgeBox=await badge.boundingBox();
      assert.ok(badgeBox.width>=32&&Math.abs(badgeBox.width-badgeBox.height)<=1,'count stays circular at '+width);
      const about=read.locator('.reader-manga-edition .yomi-series-summary');
      assert.ok(await about.locator('p').evaluate(p=>parseFloat(getComputedStyle(p).fontSize)>=15&&parseFloat(getComputedStyle(p).lineHeight)>=23),'synopsis has a comfortable reading size');
      const accentProof=await about.evaluate(aside=>{
        const root=aside.closest('.reader-manga-edition'), badge=root.querySelector('.reader-chapter-count');
        const reference=document.createElement('span');
        reference.style.color='var(--tsugi-accent)';
        const normal=document.createElement('span');
        normal.style.color='var(--tsugi-ink)';
        const canvas=document.createElement('span');
        canvas.style.backgroundColor='var(--tsugi-canvas)';
        aside.append(reference,normal,canvas);
        const title=getComputedStyle(aside.querySelector('h3')).color;
        const expected=getComputedStyle(reference).color;
        const plain=getComputedStyle(normal).color;
        const canvasColor=getComputedStyle(canvas).backgroundColor;
        const badgeInk=getComputedStyle(badge).color;
        const badgeFill=getComputedStyle(badge).backgroundColor;
        reference.remove(); normal.remove(); canvas.remove();
        const sample=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
        const l=color=>{
          sample.clearRect(0,0,1,1);
          sample.fillStyle=color;
          sample.fillRect(0,0,1,1);
          return [...sample.getImageData(0,0,1,1).data].slice(0,3).map(n=>n/255)
            .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
            .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],.05);
        };
        function ratio(a,b){const x=l(a),y=l(b);return Math.max(x,y)/Math.min(x,y);}
        return {heading: title===expected, badge:badgeInk!==plain, headingRatio:ratio(title,canvasColor), badgeRatio:ratio(badgeInk,badgeFill)};
      });
      assert.ok(accentProof.heading&&accentProof.badge&&accentProof.headingRatio>=4.5&&accentProof.badgeRatio>=4.5, 'the marked accents remain readable: '+JSON.stringify(accentProof));
      if(width>1050){
        const body=await about.boundingBox();
        const table=await read.locator('.tsugi-series-chapters').boundingBox();
        assert.ok(body.x-(table.x+table.width)>=23&&body.x-(table.x+table.width)<=41,'desktop chapter index and synopsis share a balanced gutter');
      }

      assert.ok(await read.locator('.tsugi-chapter-list-item').first().getByRole('button',{name:/Download chapter/}).isVisible());
      const selectAll=await read.locator('.tsugi-chapter-selection input').boundingBox();
      const firstCheck=await read.locator('.tsugi-chapter-list-item input').first().boundingBox();
      assert.ok(Math.abs(selectAll.x-firstCheck.x)<=1,'selection column lines up at '+width);
      if(width<=560){
        const search=await read.getByRole('textbox',{name:'Find a chapter',exact:true}).boundingBox();
        const status=await read.getByRole('combobox',{name:'Chapter status',exact:true}).boundingBox();
        assert.ok(search.width>=200&&search.y+search.height<=status.y+1,'compact chapter search is readable and sits above status and sort');
      }
      await assertFlatDetailBack(read.getByRole('button',{name:'Back',exact:true}),'Manga detail '+width);
      if(screenshotDir)await page.screenshot({path:screenshotDir+'/reader-edition-'+width+'.png'});
    }
    const filter=read.getByRole('textbox',{name:'Find a chapter',exact:true});
    await filter.press('Tab');
    await filter.focus();
    assert.equal(await filter.evaluate(el=>getComputedStyle(el.parentElement).outlineStyle),'solid');
    await filter.fill('Chapter 2');
    assert.equal(await read.locator('.reader-chapter-count').textContent(),'1');
    assert.equal(await read.locator('button[data-reader-chapter-id="11"]').count(),0);
    await filter.fill('');
    await edition.getByRole('button',{name:'Tracking',exact:true}).press('Enter');
    assert.equal(await edition.getByRole('button',{name:'Tracking',exact:true}).getAttribute('aria-expanded'),'true');
    await edition.getByRole('button',{name:'Tracking',exact:true}).press('Enter');
    const row=read.locator('.tsugi-chapter-list-item').first();
    const id=Number(await row.locator('[data-reader-chapter-id]').getAttribute('data-reader-chapter-id'));
    await row.getByRole('button',{name:/Download chapter/}).click();
    await page.waitForFunction(expected=>window.__readerFixture.requests.some(action=>action.kind==='enqueue-downloads'&&action.ids.length===1&&action.ids[0]===expected),id);
    console.log('PASS: unchanged Library and edition flow; source artwork, exact catalogue fallback, opt-out, responsive hero and single-chapter download.');
  }finally{await page.close();}
}

export async function assertPendingReaderArt(backdrop,width){
  const edge=await backdrop.evaluate(node=>{
    const art=node.getBoundingClientRect(),hero=node.parentElement;
    const surface=hero.closest('.tsugi-reading-content').getBoundingClientRect(),style=getComputedStyle(hero);
    return {start:art.left-surface.left,end:surface.right-art.right,top:art.top,
      border:style.borderTopWidth,radius:style.borderTopLeftRadius,
      hasHeader:!!hero.querySelector('.tsugi-reading-hero-header')};
  });
  assert.ok(Math.abs(edge.start)<1&&Math.abs(edge.end)<1&&Math.abs(edge.top)<1
    &&edge.border==='0px'&&edge.radius==='0px'&&edge.hasHeader,
    'the loading hero is full bleed, unframed and contains its header at '+width+': '+JSON.stringify(edge));
}
