import { assertDropdownDesign, assertDropdownFilterFocus } from './dropdown-design-browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const screens = [{width:2560,height:1440},{width:440,height:800}];
const firstFrame = page => page.evaluate(async () => {
  await document.fonts.ready;
  await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
});
async function capture(page, screenshotDir, key, baseline) {
  await firstFrame(page);
  if (!screenshotDir) return;
  await mkdir(screenshotDir,{recursive:true});
  await page.screenshot({
    path:join(screenshotDir,`${key}-${page.viewportSize().width}${baseline?'-before':''}.png`),
    animations:'disabled',
  });
}
async function measures(surface) {
  return surface.evaluate(node=>{
    const style=getComputedStyle(node), box=node.getBoundingClientRect();
    return {radius:parseFloat(style.borderStartStartRadius),rim:parseFloat(style.borderBlockStartWidth),
      image:style.backgroundImage,fill:style.backgroundColor,spill:node.scrollWidth-node.clientWidth,
      left:box.left,right:box.right,viewport:innerWidth};
  });
}
async function assertSurface(surface, name) {
  const shape=await measures(surface);
  assert.ok(shape.radius>=12&&shape.rim===1&&(shape.image!=='none'||!['transparent','rgba(0, 0, 0, 0)'].includes(shape.fill)),
    `${name} uses the inset-rim Player Settings section treatment: ${JSON.stringify(shape)}`);
  assert.ok(shape.spill<=1&&shape.left>=-1&&shape.right<=shape.viewport+1,
    `${name} does not clip horizontally: ${JSON.stringify(shape)}`);
}
async function assertSingleSelector(nav,name){
  const shape=await nav.evaluate(node=>{
    const css=getComputedStyle(node), box=node.getBoundingClientRect();
    const field=node.querySelector('select'), r=field.getBoundingClientRect();
    return {fill:css.backgroundColor,image:css.backgroundImage,shadow:css.boxShadow,rim:parseFloat(css.borderTopWidth),
      left:r.left-box.left,height:r.height,overflow:r.right-box.right};
  });
  assert.equal(shape.fill,'rgba(0, 0, 0, 0)',name+' has no outer painted panel');
  assert.equal(shape.image,'none',name+' has no outer gradient');
  assert.equal(shape.shadow,'none',name+' has no outer recess');
  assert.equal(shape.rim,0,name+' has no outer border');
  assert.ok(Math.abs(shape.left)<=1&&shape.height>=44&&shape.overflow<=1,name+' retains a flush usable dropdown: '+JSON.stringify(shape));
}
async function assertField(field,label){
  const shape=await field.evaluate(node=>{
    const s=getComputedStyle(node),r=node.getBoundingClientRect();
    return {h:r.height,r:s.borderRadius,bg:s.backgroundImage,p:s.paddingInlineEnd};
  });
  assert.ok(shape.h>=42&&parseFloat(shape.r)>=8&&shape.bg.includes('gradient'),`${label} has the Player Settings inset treatment: ${JSON.stringify(shape)}`);
}

async function assertSubtitleTabPaint(surface) {
  const tabs=surface.getByRole('tablist',{name:'Subtitle settings',exact:true});
  await tabs.waitFor();
  const paint=await tabs.evaluate(row=>{
    const active=getComputedStyle(row.querySelector('.tsugi-selection-glide'));
    const resting=getComputedStyle(row.querySelector('[aria-selected=false]'));
    return {
      rule:getComputedStyle(row).borderBlockEndWidth,
      selected:active.backgroundColor,
      resting:resting.backgroundColor,
      radius:active.borderRadius,
    };
  });
  assert.equal(paint.rule,'0px','the studio has no decorative line under the tabs');
  assert.equal(paint.radius,'12px','the selected tab has the Silk Segment radius');
  assert.notEqual(paint.selected,paint.resting,'the selected and idle tabs remain visibly distinguishable');
}

export async function captureConnectedSettings({page,screenshotDir,baseline=false}) {
  const settings=page.locator('[data-page="settings"]:not([inert])').last();
  const picks=['playback','player','audio','subtitles','interface','browsing','theme','shortcuts','account','downloads','cache','desktop','about'];
  for(const size of screens){
    await page.setViewportSize(size);
    const narrow=size.width<1024;
    if(narrow)await page.goto(new URL('/#/settings',page.url()).href);
    for(const id of picks){
      const tab=settings.locator(`[data-ui="settings-tab"][data-name="${id}"]:visible`).first();
      // Some tabs are native-feature gated by the desktop bridge.
      if(id==='downloads'&&!await tab.count())continue;
      await tab.waitFor();
      await tab.press('Enter');
      const panel=settings.locator(`[data-ui="settings-panel"][data-name="${id}"]:visible`).last();
      await panel.locator('[data-ui="settings-header"]').waitFor();
      if(!baseline&&id==='subtitles')await assertSubtitleTabPaint(panel);
      const card=panel.locator('[data-ui="settings-card"]:visible').first();
      if(!baseline&&await card.count()){
        await assertSurface(card,`AIO ${id} ${size.width}`);
        const field=panel.locator('.UI-Select__root:visible').first();
        if(id==='interface'&&await field.count()) {
          await assertField(field,`AIO ${id} select`);
          const edges=await field.evaluate(node=>{
            const field=node.closest('.UI-BasicField__field');
            const value=node.getBoundingClientRect();
            const label=field.querySelector('label').getBoundingClientRect();
            const row=field.getBoundingClientRect();
            const panel=node.closest('[data-page="settings"]');
            const donate=panel.querySelector('[data-ui="settings-donate"]')?.getBoundingClientRect();
            const nav=panel.querySelector('[data-ui="settings-tab-group"] [data-ui="settings-tab"]')?.getBoundingClientRect();
            const dots= (getComputedStyle(node.querySelector('[data-ui-dropdown-indicator]')).backgroundImage.match(/radial-gradient/g)??[]).length;
            return {dots,compact:value.top>=label.bottom&&value.width>=row.width*.95,
              aligned:!!donate&&!!nav&&Math.abs(value.right-row.right)<=1&&value.left>=label.right&&Math.abs(donate.left-nav.left)<=1};
          });
          assert.equal(edges.dots,3,'AIO uses actual TSUGI dots rather than a prototype chevron');
          assert.ok(narrow?edges.compact:edges.aligned, `AIO Interface field alignment: ${JSON.stringify(edges)}`);
          await field.focus();
          await page.keyboard.press('Space');
          const menu=page.getByRole('listbox');
          await menu.waitFor();
          assert.ok(await menu.getByRole('option').count()>1,'AIO field offers its original keyboard-selectable values');
          await assertDropdownDesign(menu,'.UI-Select__item');
          await page.keyboard.press('Escape');
          await menu.waitFor({state:'hidden'});
          await page.waitForFunction(()=>document.activeElement?.matches('.UI-Select__root:focus-visible'));
          const ring=await field.evaluate(node=>{const style=getComputedStyle(node);return [style.outlineWidth,style.outlineOffset];});
          assert.deepEqual(ring,['2px','-2px'],'AIO select restores a single inset keyboard focus cue');
        }
      }
      if(!baseline&&id==='theme') {
        const artwork=panel.locator('.UI-Combobox__root:visible').first();
        await artwork.press('Enter');
        const choices=page.locator('.UI-Combobox__popover:visible');
        const filter=choices.locator('[cmdk-input]');
        await filter.waitFor();
        await assertDropdownFilterFocus(filter);
        await assertDropdownDesign(choices,'[cmdk-item]');
        await filter.fill('Title pages');
        await choices.getByRole('option',{name:'Title pages',exact:true}).waitFor();
        assert.equal(await choices.getByRole('option').count(),1,'search narrows the actual options');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'shared-searchable-settings-picker-'+size.width+'.png'),animations:'disabled'});
        await filter.press('Escape');
        await choices.waitFor({state:'hidden'});
      }
      if(!baseline&&id==='about') {
        const text=await panel.innerText();
        assert.ok(text.includes(new URL(page.url()).host),'About identifies the connected server');
        assert.ok(!text.includes('fixture-only-connection-capability'),'About hides the server capability path like Account');
      }
      await capture(page,screenshotDir,'aio-settings-'+id,baseline);
      if(narrow) {
        const back=panel.getByRole('link',{name:'Back',exact:true}).or(panel.getByRole('button',{name:'Back',exact:true})).first();
        if(await back.count())await back.click();else await page.goto(new URL('/#/settings',page.url()).href);
      }
    }
  }
}

function initHubGallery(area){
  if(window.top!==window)return;
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify(area));
  localStorage.setItem('tsugi.vault.intro','seen');
  if(area==='read')window.aiostreamsApp.novelSources=true;
  const stremio=window.__stremioFixture;
  if(stremio&&area==='video'){
    localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
    localStorage.setItem('tsugi-streaming-destination-v1','"home"');
    stremio.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
    stremio.profiles[0].sources=[
      {sourceId:103,enabled:true,manifest:{
        id:'fixture.catalogue',name:'Fixture catalogue',version:'1.0.0',resources:['meta','catalog','subtitles'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,
        catalogs:[{id:'movies',name:'Feature films',mediaType:'movie',extras:[]}]
      }},
      {sourceId:104,enabled:false,manifest:{
        id:'fixture.subtitles',name:'Fixture subtitles',version:'2.0.0',resources:['subtitles'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
      }},
      {sourceId:105,enabled:true,manifest:{
        id:'fixture.alternate-subtitles',name:'Alternate subtitles',version:'1.0.0',resources:['subtitles'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
      }},
    ];
  }
}
async function prepare(browser, origin, installDesktopFixture, size, area) {
  const page=await browser.newPage({viewport:size,locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(14_000);
  await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
  await page.addInitScript({content:
    `(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${initHubGallery.toString()})(${JSON.stringify(area)});`});
  await page.goto(origin,{waitUntil:'domcontentloaded'});
  return page;
}

export async function verifyHubSettingsBlueprintBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}) {
  for(const size of screens){
    const narrow=size.width<1024;
    const watch=await prepare(browser,origin,installDesktopFixture,size,'video');
    try{
      const root=watch.locator('[data-page="direct-watch"]');
      await root.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true}).click();
      const nav=root.locator('[data-ui="watch-settings-navigation"]');
      const addons=root.locator('[data-ui="watch-installed-addons"]');
      await addons.locator('[data-stremio-source-id="103"]').waitFor();
      // Capture the active desktop and compact section selectors and verify the
      // subtitle-only source has no obsolete catalogue browser.
      assert.equal(await addons.locator('[data-stremio-source-id="104"]').getByRole('button',{name:'Browse catalogues'}).count(),0);
      if(!baseline) {
        const card=addons.locator('..');
        await assertSurface(card,'Watch installed add-ons');
        const measures=await Promise.all([nav.boundingBox(),card.boundingBox()]);
        const [index,content]=measures;
        if(narrow)await assertSingleSelector(nav,'Watch settings section');
        assert.ok(index&&content&&Math.abs(content.x-index.x)<=1&&
          Math.abs(content.x+content.width-index.x-index.width)<=1,
          `Watch settings index and installed add-ons share their edges: ${JSON.stringify(measures)}`);
      }
      await capture(watch,screenshotDir,'watch-settings-addons',baseline);
      const choices=await nav.locator('option').evaluateAll(nodes=>nodes.map(node=>[node.value,node.textContent]));
      for(const [id,label] of choices.filter(([id])=>id!=='addons')){
        if(narrow)await nav.getByRole('combobox',{name:'Settings section'}).selectOption(id);
        else await nav.getByRole('button',{name:label.trim(),exact:true}).click();
        await root.locator(`[data-ui="stremio-addon-settings"][data-watch-pane="${id}"]`).waitFor();
        if(!baseline&&id==='subtitles'){
          await assertSubtitleTabPaint(root);
          await root.getByRole('tab',{name:'Sources',exact:true}).press('Enter');
          const sources=root.locator('.tsugi-subtitle-source-row');
          await sources.first().waitFor();
          assert.equal(await sources.count(),2,'only the enabled subtitle providers appear for reordering');
          const paint=await sources.evaluateAll(rows=>{
            const endRule=node=>parseFloat(getComputedStyle(node).borderBlockEndWidth);
            const item=node=>node.closest('[data-ui="settings-card-item"]');
            const first=rows[0],last=rows.at(-1);
            const firstButton=first.querySelector('button').getBoundingClientRect();
            const lastButton=last.querySelector('button').getBoundingClientRect();
            const rowBottom=first.getBoundingClientRect().bottom;
            const nextTop=last.getBoundingClientRect().top;
            return {between:endRule(first)+endRule(item(first)),trailing:endRule(last)+endRule(item(last)),
              rowGap:nextTop-rowBottom,controlGap:lastButton.top-firstButton.bottom};
          });
          assert.ok(paint.trailing===0&&paint.between<=1&&paint.rowGap>=0&&paint.controlGap>=20,
            'subtitle sources keep separate reorder controls without stacked or trailing rules: '+JSON.stringify(paint));
          await capture(watch,screenshotDir,'watch-settings-subtitle-sources',baseline);
          await root.getByRole('tab',{name:'Appearance',exact:true}).press('Enter');
        }
        await capture(watch,screenshotDir,'watch-settings-'+id,baseline);
      }
    }finally{await watch.close();}
    const reader=await prepare(browser,origin,installDesktopFixture,size,'read');
    try{
      const read=reader.locator('[data-page="read"]');
      await read.locator('.tsugi-reading-rail').getByRole('button',{name:'Settings',exact:true}).click();
      const root=read.locator('.tsugi-read-settings');
      await root.waitFor();
      if(!baseline)await assertSurface(root.locator('.tsugi-reading-settings-index').first(),'Reader preference index');
      await capture(reader,screenshotDir,'reader-settings-overview',baseline);
      await root.getByRole('button',{name:/Reader Set the default reading layout/}).click();
      const panel=root.locator('[data-ui="reader-settings"]');
      const sectionNav=root.locator('.yomi-settings-nav');
      if(!baseline&&narrow)await assertSingleSelector(sectionNav,'Reader settings section');
      for(const name of ['Pages','Appearance','Page filters','Controls']){
        const section=panel.getByRole('navigation',{name:'Reader settings sections'});
        await section.getByRole('button',{name,exact:true}).click();
        const card=panel.locator('.tsugi-reader-setting-group:visible').first();
        if(!baseline)await assertSurface(card,`Reader ${name}`);
        await capture(reader,screenshotDir,'reader-settings-reader-'+name.toLowerCase().replaceAll(' ','-'),baseline);
      }
      for(const [value,name,selector] of [
        ['repositories','Extension repositories','[data-ui="reader-repositories"]'],
        ['trackers','Trackers','.tsugi-reading-settings-index'],
        ['transfer','Import & export','[data-ui="reader-transfer-settings"]'],
      ]){
        if(narrow)await sectionNav.getByRole('combobox',{name:'Settings section'}).selectOption(value);
        else await sectionNav.getByRole('button',{name,exact:true}).click();
        await root.locator(selector).waitFor();
        await capture(reader,screenshotDir,'reader-settings-'+value,baseline);
      }
      await read.locator('.tsugi-reading-rail').getByRole('button',{name:'Books',exact:true}).click();
      const books=reader.locator('[data-page="books"]:visible');
      const bookPrefs=books.locator('#book-reading-defaults');
      await books.getByRole('button',{name:'Reading settings',exact:true}).click();
      if(!baseline){
        const nav=bookPrefs.getByRole('navigation',{name:'Book settings formats'});
        const geometry=await nav.evaluate(node=>{
          const buttons=[...node.querySelectorAll('button')];
          const [epub,pdf]=buttons.map(button=>button.getBoundingClientRect());
          const surface=node.nextElementSibling.getBoundingClientRect();
          const centers=buttons.map(button=>{
            const range=document.createRange();
            range.selectNodeContents(button);
            const label=range.getBoundingClientRect(),target=button.getBoundingClientRect();
            return Math.abs(label.left+label.width/2-target.left-target.width/2);
          });
          return {width:epub.width,height:epub.height,gap:pdf.left-epub.right,below:surface.top-node.getBoundingClientRect().bottom,left:Math.abs(surface.left-node.getBoundingClientRect().left),inset:Math.abs(epub.left-node.getBoundingClientRect().left),centers};
        });
        assert.ok(geometry.width>=64&&geometry.height>=44&&geometry.gap>=12&&geometry.below>=14&&geometry.left<=1&&Math.abs(geometry.inset)<=1&&geometry.centers.every(offset=>offset<=1),
          'Books format shortcuts have clearance and align with the settings surface: '+JSON.stringify(geometry));
        await nav.getByRole('button',{name:'EPUB',exact:true}).press('ArrowRight');
        assert.equal(await nav.getByRole('button',{name:'PDF',exact:true}).getAttribute('aria-pressed'),'true');
      }
      for(const format of ['EPUB','PDF']){
        await bookPrefs.getByRole('button',{name:format,exact:true}).click();
        if(!baseline)await assertSurface(bookPrefs.locator('.tsugi-book-preferences'),`Books ${format}`);
        await capture(reader,screenshotDir,'books-settings-'+format.toLowerCase(),baseline);
      }
      await bookPrefs.getByRole('button',{name:'Close settings',exact:true}).click();
      await books.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Light Novels',exact:true}).click();
      const novel=reader.locator('[data-ui="tsugi-light-novels"]:visible');
      const novelNav=novel.getByRole('navigation',{name:'Light Novels views'});
      await novelNav.getByRole('button',{name:'Reading settings',exact:true}).click();
      const novelSettings=novel.locator('[data-ui="novel-reader-settings"]');
      await novelSettings.waitFor();
      if(!baseline)await assertSurface(novelSettings.locator('fieldset').first(),'Light Novel paper settings');
      await capture(reader,screenshotDir,'light-novel-settings',baseline);
    }finally{await reader.close();}
    const vault=await prepare(browser,origin,installDesktopFixture,size,'vault');
    try{
      const home=vault.locator('[data-page="vault"]');
      const open=home.getByRole('button',{name:'Open transfer settings'});
      await open.click();
      const details=home.locator('.tsugi-vault-transfer-settings[open]');
      await details.waitFor();
      const choice=details.getByLabel('Simultaneous local downloads');
      await choice.scrollIntoViewIfNeeded();
      if(!baseline) {
        await assertSurface(details,'Vault transfer settings');
        await assertField(choice,'Vault concurrent downloads');
        await choice.focus();
        const value=await choice.inputValue();
        const styledPicker=await choice.evaluate(el=>getComputedStyle(el).appearance==='base-select');
        if(styledPicker) {
          await choice.click();
          await choice.evaluate(el=>new Promise((resolve,reject)=>{
            const deadline=performance.now()+2000;
            function read(){
              const picker=getComputedStyle(el,'::picker(select)');
              if(el.matches(':open')&&picker.appearance==='base-select'&&parseFloat(picker.borderTopWidth)===1&&parseFloat(picker.borderRadius)>=8) return resolve();
              if(performance.now()>deadline) return reject(new Error('Native picker did not open with shared finish'));
              requestAnimationFrame(read);
            }
            read();
          }));
          await assertDropdownDesign(choice,'option',{native:true});
          if(screenshotDir) await vault.screenshot({path:join(screenshotDir,'vault-native-picker-'+size.width+'.png'),animations:'disabled'});
          await vault.keyboard.press('Escape');
          assert.ok(await choice.evaluate(el=>!el.matches(':open')&&document.activeElement===el),'Escape restores native trigger focus');
          assert.equal(await choice.inputValue(),value,'Escape does not commit a change');
        }
        if(styledPicker){
          await choice.press('Space');
          await vault.waitForFunction(()=>document.querySelector('.tsugi-vault-transfer-settings select:open'));
          await vault.keyboard.press(value==='1'?'End':'Home');
          await vault.keyboard.press('Enter');
        }else await choice.press(value==='1'?'ArrowDown':'ArrowUp');
        assert.notEqual(await choice.inputValue(),value,'Vault choice still works with the keyboard');
      }
      await capture(vault,screenshotDir,'vault-transfer-settings',baseline);
    }finally{await vault.close();}
  }
}
