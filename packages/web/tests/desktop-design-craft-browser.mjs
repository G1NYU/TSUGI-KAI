import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

const area=(page,name)=>page.locator(`[data-page="${name}"]`).filter({visible:true});
const button=(root,name)=>root.getByRole('button',{name,exact:true});
const rail=owner=>owner.locator('[data-ui="tsugi-desktop-rail"]');

/** Actual desktop controls, rather than a disposable component gallery. */
export async function verifyDesktopDesignCraftBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const results=[];
  for(const [width,height,coarse] of [[1440,900,false],[390,620,true]]){
    const context=await browser.newContext({viewport:{width,height},locale:'en-GB',hasTouch:coarse,
      reducedMotion:coarse?'reduce':'no-preference',forcedColors:coarse?'active':'none'});
    const page=await context.newPage();
    page.setDefaultTimeout(18_000);
    const shot=async label=>{if(screenshotDir)await page.screenshot({path:join(screenshotDir,`craft-details-${label}-${width}.png`),animations:'disabled'});};
    try {
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"welcome"');
        localStorage.setItem('tsugi-global-accent-v1','"mint"');
        localStorage.setItem('tsugi.vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.installed=true;
        window.__stremioFixture.profiles[0].sources=[{sourceId:7,enabled:true,manifest:{
          id:'craft.details.watch',name:'Craft fixture',version:'1.0.0',resources:['stream'],
          configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]
        }}];
      `});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const home=area(page,'desktop-landing'), gallery=home.locator('.tsugi-world-grid');
      const heading=home.locator('h1');
      await heading.waitFor();
      const direction=button(gallery,'Music').locator('.tsugi-world-card-arrow svg');
      const homeType=await heading.evaluate(async node=>{
        await document.fonts.ready;
        const css=getComputedStyle(node);
        return {family:css.fontFamily,wrap:css.textWrapStyle,display:[...document.fonts].filter(font=>font.status==='loaded').map(font=>font.family)};
      });
      const rtl=await direction.evaluate(glyph=>{
        const directionRoot=glyph.closest('[dir]')??document.documentElement;
        const prior=directionRoot.getAttribute('dir');
        directionRoot.setAttribute('dir','rtl');
        try { const css=getComputedStyle(glyph); return {scale:css.scale,transform:css.transform}; }
        finally { if(prior===null)directionRoot.removeAttribute('dir');else directionRoot.setAttribute('dir',prior); }
      });
      await shot('home');
      await button(gallery,'Music').press('Enter');
      const music=area(page,'music'), musicRail=rail(music);
      const media=musicRail.locator('.tsugi-rail-media');
      const selected=button(media,'Music'), unselected=button(media,'Read');
      await selected.waitFor();
      if(coarse)await unselected.scrollIntoViewIfNeeded();
      const measure=control=>control.evaluate(node=>{
        const css=getComputedStyle(node), box=node.getBoundingClientRect();
        return {x:box.x,y:box.y,width:box.width,height:box.height,style:css.outlineStyle,outline:parseFloat(css.outlineWidth),color:css.color,background:css.backgroundColor,border:css.borderColor};
      });
      const selectedPaint=await measure(selected), ordinaryPaint=await measure(unselected);
      if(coarse) {
        const wordmark=musicRail.locator('.tsugi-rail-brand .tsugi-brand-wordmark');
        assert.ok(await wordmark.evaluate(node=>{
          const mask=getComputedStyle(node,'::before');
          const canvas=getComputedStyle(node.closest('[data-ui="tsugi-desktop-rail"]')).backgroundColor;
          return mask.maskImage!=='none'&&mask.forcedColorAdjust==='none'&&mask.backgroundColor!==canvas&&mask.backgroundColor!=='rgba(0, 0, 0, 0)';
        }),'system colors keep the masked Home shortcut visible');
      }
      if(coarse&&screenshotDir)await musicRail.screenshot({path:join(screenshotDir,'craft-details-touch-rail-390.png'),animations:'disabled'});
      const search=button(musicRail,'Search');
      await search.press('Shift+Tab');
      await page.keyboard.press('Tab');
      const focus=await search.evaluate(node=>{
        const css=getComputedStyle(node),outer=node.closest('.tsugi-rail-body');
        const b=node.getBoundingClientRect(),scroll=outer.getBoundingClientRect();
        const extent=parseFloat(css.outlineWidth)+parseFloat(css.outlineOffset);
        return {active:document.activeElement===node,style:css.outlineStyle,offset:css.outlineOffset,clip:b.left-extent<scroll.left-.5||b.right+extent>scroll.right+.5};
      });
      await shot('music');
      const source=button(music,'Music sources');
      await source.press('Enter');
      const drawer=page.getByRole('dialog',{name:'Music sources',exact:true});
      await drawer.waitFor();
      await page.keyboard.press('Escape');
      await drawer.waitFor({state:'hidden'});
      const sourceFocus=await source.evaluate(el=>document.activeElement===el);
      if(coarse)await unselected.tap();
      else await unselected.press('Enter');
      const reader=area(page,'read'), readerRail=rail(reader);
      await reader.getByRole('heading',{name:'Library',exact:true}).waitFor();
      const cover=reader.locator('.tsugi-library-workspace .tsugi-manga-card .tsugi-manga-cover').first();
      await cover.waitFor();
      const frame=await cover.evaluate(node=>{
        const box=node.getBoundingClientRect(),rim=getComputedStyle(node,'::after');
        return {ratio:box.width/box.height,ink:rim.boxShadow,content:rim.content};
      });
      await shot('reader');
      const settings=button(readerRail,'App settings');
      await settings.press('Enter');
      const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
      await dialog.waitFor();
      await button(dialog,'Connections').press('Enter');
      const settingsTitle=dialog.getByRole('heading',{name:'Connections',exact:true});
      assert.ok(await settingsTitle.evaluate(node=>document.activeElement===node),'settings moves focus to the selected section');
      const control=dialog.getByLabel('Enable Discord Rich Presence',{exact:true});
      if(await control.count()) await control.focus();
      const sourceHealth=dialog.locator('.tsugi-source-health-toggle');
      await sourceHealth.press('Enter');
      assert.equal(await sourceHealth.getAttribute('aria-expanded'),'true','keyboard opens Source Health immediately');
      await sourceHealth.press('Enter');
      const indicator=sourceHealth.locator('svg').first();
      assert.equal(await indicator.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','keyboard and reduced motion skip indicator motion');
      await sourceHealth.evaluate(node=>node.blur());
      await sourceHealth.click();
      await sourceHealth.click();
      await sourceHealth.click();
      assert.equal(await sourceHealth.getAttribute('aria-expanded'),'true','the last fast disclosure click wins');
      if(!coarse)assert.equal(await indicator.evaluate(node=>getComputedStyle(node).transitionProperty),'transform');
      await shot('settings');
      if(!coarse){
        await button(dialog,'Preferences').press('Enter');
        await button(dialog,'Deep Tide').click();
        await page.waitForFunction(()=>document.documentElement.dataset.tsugiTheme==='deep-tide');
      }
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      await button(readerRail,'Vault').press('Enter');
      const vault=area(page,'vault'), vaultRail=rail(vault);
      const metrics=vault.locator('.tsugi-dashboard-metrics strong').first();
      await metrics.waitFor();
      const vaultUpdates=vault.getByRole('button',{name:'Tsugi updates',exact:true});
      assert.equal(await vaultUpdates.count(),1,'Vault keeps exactly one Updates shortcut');
      assert.equal(await vaultRail.getByRole('button',{name:'Tsugi updates',exact:true}).count(),1,'Vault Updates stays in the shared rail');
      assert.equal(await vault.locator('.tsugi-vault-page-header').getByRole('button',{name:'Tsugi updates',exact:true}).count(),0);
      if(coarse)await vaultUpdates.tap();else await vaultUpdates.press('Enter');
      await dialog.locator('[data-ui="tsugi-release-settings"]').waitFor();
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      const numbers=await metrics.evaluate(node=>getComputedStyle(node).fontVariantNumeric);
      await shot('vault');
      await button(vaultRail,'Movies & TV').press('Enter');
      const watch=area(page,'direct-watch');
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default 1 addon/}).press('Enter');
      const hubs=watch.locator('[data-ui="watch-hub-picker"]');
      const chosen=hubs.locator('[data-watch-destination="standalone"]');
      await chosen.press('Enter');
      if(!coarse){
        await chosen.press('ArrowDown');
        const anime=hubs.locator('[data-watch-destination="anime"]');
        assert.equal(await anime.getAttribute('aria-pressed'),'true','arrow keys keep selecting the preview');
        const feature=hubs.locator('article').filter({has:anime});
        assert.equal(await feature.getByRole('heading').textContent(),'Anime Hub');
        const animeArt=feature.locator('img');
        assert.equal(await animeArt.getAttribute('src'),'/design/watch/desk-anime.webp');
        await animeArt.evaluate(img=>img.decode());
        await page.waitForFunction(()=>{
          const img=document.querySelector('article[data-selected="true"] img[data-preview-art="anime"]');
          const selected=document.querySelector('[data-watch-destination="anime"] .tsugi-watch-destination-check');
          return img&&selected&&getComputedStyle(img).opacity==='1'&&getComputedStyle(selected).backgroundColor==='rgb(124, 222, 181)';
        });
        const theme=await hubs.evaluate(node=>{
          const css=(selector,pseudo)=>getComputedStyle(node.querySelector(selector),pseudo);
          return {
            background:getComputedStyle(node,'::before').backgroundImage,
            filter:css('.tsugi-streaming-panel').backdropFilter,
            mastY:node.querySelector('.tsugi-streaming-mast').getBoundingClientRect().top,
            border:css('.tsugi-streaming-panel').borderColor,
            surface:css('.tsugi-streaming-feature').backgroundColor,
            check:css('[aria-pressed=true] .tsugi-watch-destination-check').backgroundColor,
            continueAction:css('.tsugi-watch-chooser-continue').backgroundImage,
            onAccent:css('.tsugi-watch-chooser-continue').color,
          };
        });
        assert.match(theme.background,/rgb\(16, 32, 33\)/,'Deep Tide canvas replaces the hardcoded chooser blue');
        assert.match(theme.background,/home-ocean\.jpg/,'chooser keeps the same bundled ocean as Home');
        assert.equal(theme.filter,'blur(20px) saturate(1.35)','chooser uses the shared Home glass material');
        assert.equal(theme.mastY,0,'the mast surface reaches the real top');
        assert.equal(theme.border,'rgb(52, 81, 83)','panel uses the same base palette line');
        assert.equal(theme.surface,'rgb(24, 43, 44)','art fallback uses the same base palette surface');
        assert.equal(theme.check,'rgb(124, 222, 181)','selection uses Mint instead of fixed orange');
        assert.match(theme.continueAction,/rgb\(124, 222, 181\)/);
        assert.equal(theme.onAccent,'rgb(16, 18, 20)','the continue action uses shared on-accent ink');
        await shot('watch-hubs-anime-deep-tide');
        await anime.press('ArrowUp');
        assert.equal(await chosen.getAttribute('aria-pressed'),'true','the Movies preview is still reachable by keyboard');
      }
      await shot('watch-hubs');
      const geometry=await hubs.evaluate(node=>({client:node.clientWidth,scroll:node.scrollWidth,viewport:innerWidth,document:document.documentElement.scrollWidth}));
      assert.ok(geometry.document<=geometry.viewport+1,'full-bleed Watch art cannot widen the app window');
      await button(hubs,'Continue').press('Enter');
      await watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Watch history',exact:true}).press('Enter');
      await watch.locator('[data-ui="watch-history"]').getByText('No Watch history for this profile.',{exact:true}).waitFor();
      assert.match(homeType.family,/Outfit/,'Home uses the approved display typeface');
      assert.ok(homeType.display.some(font=>font.includes('Outfit')),'the selected type actually loaded');
      assert.equal(homeType.wrap,'balance','only short headings get balanced wrapping');
      assert.equal(rtl.scale,'-1 1','the Home arrow points toward the destination in RTL');
      assert.ok(focus.active&&focus.style==='solid'&&!focus.clip,'the sidebar focus ring is in view');
      assert.ok(sourceFocus,'dismissing the Music source panel restores the trigger');
      assert.ok(Math.abs(frame.ratio-2/3)<.01,'Reader retains its exact cover ratio');
      assert.equal(numbers,'tabular-nums','changing numbers use steady-width digits');
      if(coarse){
        assert.ok(selectedPaint.width>=44&&selectedPaint.height>=44,'touch destination has at least a 44px target');
        assert.ok(ordinaryPaint.width>=44&&ordinaryPaint.height>=44,'the adjoining destination has its own 44px target');
        assert.ok(ordinaryPaint.y>=selectedPaint.y+selectedPaint.height,'touch targets do not overlap');
        assert.notEqual(selectedPaint.background,ordinaryPaint.background,'the selected destination is distinct in forced colors');
        assert.notEqual(selectedPaint.color,selectedPaint.background,'the selected glyph has visible contrast');
        assert.doesNotMatch(selectedPaint.background,/^rgba\(.*0\)$/,'the selected destination keeps its painted fill');
      }else{
        assert.match(frame.ink,/255, 255, 255, 0\.1/,'Reader edges use a subtle neutral rim, not the accent');
      }
      results.push({width,coarse,homeType,rtl,selectedPaint,ordinaryPaint,focus,sourceFocus,frame,numbers,geometry});
    }finally{await context.close();}
  }
  console.log('PASS: desktop craft surfaces, text, RTL, touch targets, forced colors, fast disclosure and keyboard focus. '+JSON.stringify(results));
}
