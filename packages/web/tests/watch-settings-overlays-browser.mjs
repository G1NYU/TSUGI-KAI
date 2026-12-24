import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture, openOriginalFixtureFromWatchSearch } from './stremio-addons-browser.mjs';

/** Real Watch routes, deterministic fixture data, and no provider traffic. */
export async function verifyWatchSettingsOverlaysBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}) {
  const art=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
  for(const [width,height] of [[2560,1440],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:width<500?'reduce':'no-preference'});
    page.setDefaultTimeout(13_000);
    const shot=async label=>{
      if(!screenshotDir)return;
      await page.evaluate(()=>document.fonts.ready.then(()=>undefined));
      await page.mouse.move(0,0);
      await page.screenshot({path:join(screenshotDir,'watch-'+label+'-'+width+'.png'),animations:'disabled'});
    };
    const fit=async panel=>{
      const paint=await panel.evaluate(async el=>{
        await Promise.allSettled(el.getAnimations().map(anim=>anim.finished));
        const r=el.getBoundingClientRect();
        return {left:r.left,right:r.right,width:innerWidth,scroll:el.scrollWidth,client:el.clientWidth};
      });
      assert.ok(paint.left>=-1&&paint.right<=paint.width+1&&paint.scroll<=paint.client+2,
        'panel fits without losing controls at '+width+'px: '+JSON.stringify(paint));
    };
    try{
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin)return route.continue();
        return /(^|\.)tmdb\.org$|(^|\.)metahub\.space$/.test(url.hostname)?route.fulfill({contentType:'image/webp',body:art}):route.abort();
      });
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        if(top!==window)return;
        localStorage.setItem('tsugi-startup-area-v1','"video"');
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi.landscape.local-only','true');
        localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi-watch-appearance-v1:1',JSON.stringify({addons:false}));
        const f=window.__stremioFixture;
        f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        f.holdSubtitleCompletion=true;
        f.spanishDefault=true;

        f.profiles[0].sources=[{sourceId:3,enabled:true,manifest:{id:'org.fixture',name:'Original addon fixture',version:'1.0.0',resources:['catalog','meta','stream','subtitles'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[{id:'search',mediaType:'movie',name:'Original films',extras:[{name:'search',required:true,options:[],optionsLimit:null}]}]}}];
        f.profiles[0].sources.push({sourceId:44,enabled:true,manifest:{...f.profiles[0].sources[0].manifest,id:'slow.fixture',name:'Slow subtitle provider',resources:['subtitles'],catalogs:[]}});
      }.toString()+')();'});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const watch=page.locator('[data-page="direct-watch"]');
      const trigger=watch.locator('.watch-tools').getByRole('button',{name:'Appearance',exact:true});
      await trigger.press('Enter');
      const appearance=watch.locator('.watch-panel');
      await appearance.waitFor();
      await fit(appearance);
      if(!baseline){
        const close=appearance.getByRole('button',{name:'Close settings',exact:true});
        await close.focus();
        const focus=await close.evaluate(node=>{
          const style=getComputedStyle(node);
          return [node.matches(':focus-visible'),style.outlineWidth,style.outlineOffset];
        });
        assert.deepEqual(focus,[true,'2px','-2px'],'keyboard uses a single inset settings focus cue');
      }
      await shot('appearance');
      const style=appearance.getByRole('group',{name:'Row card style'});
      if(!baseline){
        assert.equal(await appearance.locator('.tsugi-settings-section').count(),4,'all Appearance sections are grouped');
        assert.equal(await appearance.getByRole('heading',{name:'Theme & appearance',exact:true}).evaluate(el=>parseFloat(getComputedStyle(el).fontSize)),20);
        assert.deepEqual(await appearance.locator('.tsugi-settings-section-header h3').evaluateAll(headings=>headings.map(heading=>parseFloat(getComputedStyle(heading).fontSize))),[17,17,17,17],'Home display heading styles cannot override drawer hierarchy');
        const search=appearance.getByRole('searchbox',{name:'Search settings'});
        await search.fill('corner radius');
        await appearance.getByRole('heading',{name:'Poster card style'}).waitFor();
        assert.equal(await appearance.getByRole('heading',{name:'Card behaviour'}).isVisible(),false);
        await search.fill('catalogue region');
        await appearance.getByRole('combobox',{name:'Catalogue region',exact:true}).waitFor();
        assert.equal(await appearance.getByText('No setting matches.',{exact:true}).isVisible(),false);

        await search.fill('nonexistent control');
        await appearance.getByText('No setting matches.',{exact:true}).waitFor();
        await search.press('Escape');
        assert.equal(await search.inputValue(),'');
        assert.ok(await appearance.isVisible(),'first Escape clears search instead of exiting');
        await style.getByRole('button',{name:'Poster',exact:true}).press('ArrowRight');
        await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='TV');
      }else await style.getByRole('button',{name:'TV',exact:true}).click();
      assert.equal(await style.getByRole('button',{name:'TV',exact:true}).getAttribute('aria-pressed'),'true');
      if(!baseline){
        const wide=await appearance.locator('.sample>div').boundingBox();
        assert.ok(wide&&Math.abs(wide.width/wide.height-16/9)<.02,'TV preview retains its landscape proportions');
      }
      await style.getByRole('button',{name:'Poster',exact:true}).click();
      if(!baseline){
        const narrow=await appearance.locator('.sample>div').boundingBox();
        assert.ok(narrow&&Math.abs(narrow.width/narrow.height-2/3)<.02,'poster preview retains its proportions');
      }
      if(!baseline){
        const control=appearance.getByRole('switch',{name:'Focused Card'});
        await control.press('Space');assert.equal(await control.getAttribute('aria-checked'),'true');
        await control.press('Space');assert.equal(await control.getAttribute('aria-checked'),'false');
        assert.ok(await control.evaluate(el=>el===document.activeElement));
      }
      const last=appearance.getByRole('button',{name:'Reset appearance'});
      await last.scrollIntoViewIfNeeded();
      if(!baseline)assert.ok(await appearance.getByRole('button',{name:'Close settings'}).isVisible(),'sticky exit remains visible');
      if(!baseline&&width===440)assert.equal(await appearance.evaluate(el=>getComputedStyle(el).animationName),'none');
      await shot('appearance-lower');
      await page.keyboard.press('Escape');
      await appearance.waitFor({state:'hidden'});
      assert.ok(await trigger.evaluate(el=>el===document.activeElement),'appearance returns focus to trigger');
      const homeAppearance=watchHomeAppearance(watch);
      await homeAppearance.open();
      const layout=homeAppearance.layout;
      await layout.waitFor();
      await fit(layout);
      const hero=layout.getByRole('checkbox',{name:'Cinematic hero'});
      await hero.press('Space');assert.equal(await hero.isChecked(),false);
      await hero.press('Space');assert.equal(await hero.isChecked(),true);
      await layout.getByRole('heading',{name:'Home layout'}).scrollIntoViewIfNeeded();
      await shot('home-customize');
      await homeAppearance.close();
      await watch.locator('[data-ui="watch-rail-actions"]').getByRole('button',{name:'Settings',exact:true}).click();
      if(!baseline){
        const settingsNav=watch.locator('[data-ui="watch-settings-navigation"]');
        const section=async(label,id)=>{
          const desktop=settingsNav.getByRole('button',{name:label,exact:true});
          if(await desktop.isVisible())await desktop.click();
          else await settingsNav.getByRole('combobox',{name:'Settings section',exact:true}).selectOption(id);
        };
        await section('Subtitles','subtitles');
        const settings=watch.locator('[data-ui="watch-playback-settings"] [data-ui="subtitle-studio"]');
        await settings.locator('[data-ui="settings-card-title"]').getByText('Default subtitles',{exact:true}).waitFor();
        assert.equal(await page.locator('[data-ui="direct-watch-player"]').count(),0,'subtitle defaults are configured outside the player');
        const language=settings.locator('[data-ui="settings-card"][data-name="language"]');
        await language.getByText('Add a language',{exact:true}).click();
        await page.getByRole('option',{name:'English',exact:true}).click();
        await language.locator('[data-ui="language-list"]').getByText('English',{exact:true}).waitFor();
        await page.waitForFunction(()=>{
          const prefs=JSON.parse(localStorage.getItem('tsugi-watch-playback-prefs-v1')??'{}');
          return prefs.SubtitleMode==='Always'&&/^(en|eng)$/.test(prefs.SubtitleLanguages?.[0]??'');
        });
        await shot('settings-subtitles-global-default');
        await section('Your addons','addons');
      }
      const options=await openOriginalFixtureFromWatchSearch(watch);
      await options.getByRole('button',{name:'Play',exact:true}).click();
      const player=watch.locator('[data-ui="direct-watch-player"]');
      await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
      await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(call=>call.type==='player-set'&&call.subtitle==='3'));
      assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-subtitle-options').length),0,
        'Watch uses the global English preference over the stream Spanish default without fetching add-ons');

      await player.hover();
      const opener=player.getByRole('button',{name:'Subtitles',exact:true});
      if(!baseline){
        await opener.hover();
        await page.waitForTimeout(300);
        const chrome=await player.locator(':is([data-ui="player-button"],[data-ui="player-window-buttons"] button)').evaluateAll(buttons=>buttons.filter(x=>x.getClientRects().length).map(button=>{
          const style=getComputedStyle(button);
          return [style.backgroundImage,style.backdropFilter,button.hasAttribute('data-liquid-refracting')];
        }));
        assert.ok(chrome.length>=5&&chrome.every(([image,filter,refraction])=>image==='none'&&filter==='none'&&!refraction),
          'player transport and window controls stay flat on hover: '+JSON.stringify(chrome));
      }
      await shot('flat-video-controls');
      await opener.click();
      const subtitles=page.locator('[data-ui="subtitle-selector-modal"]');
      await subtitles.getByText('English fixture',{exact:true}).waitFor();
      if(!baseline){
        const embedded=subtitles.locator('[data-ui="subtitle-result-row"]').filter({hasText:'Spanish subtitles'}).locator('.tsugi-subtitle-result-main');
        await subtitles.getByRole('status').filter({hasText:'Finding subtitles'}).waitFor();
        assert.equal(await subtitles.getByText('Second provider fixture',{exact:true}).count(),0,'fast provider is shown before the held provider');
        assert.equal(await embedded.isEnabled(),true,'embedded subtitles can be picked before providers finish');
        assert.equal(await subtitles.getByRole('button',{name:'Use Selected Subtitle',exact:true}).count(),0);
        await shot('subtitle-provider-still-loading');
        await embedded.click();
        await subtitles.waitFor({state:'detached'});
        await page.waitForFunction(()=>window.__stremioFixture.mediaCalls.some(call=>call.type==='player-set'&&call.subtitle==='4'));
        await player.hover();await opener.click();
        await page.evaluate(()=>{window.__stremioFixture.holdSubtitleCompletion=false;});
        await subtitles.getByText('Second provider fixture',{exact:true}).waitFor();
        assert.equal(await embedded.getAttribute('aria-pressed'),'true','new results do not override a manually applied subtitle');
        const queries=await page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-subtitle-options').length);
        await subtitles.getByRole('button',{name:'Close',exact:true}).click();
        await opener.click();
        await subtitles.getByText('Second provider fixture',{exact:true}).waitFor();
        assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(call=>call.action?.kind==='begin-subtitle-options').length),queries,'reopening reuses the loaded results');
      }
      await fit(subtitles);
      if(!baseline){
        const upload=subtitles.getByRole('button',{name:'Add a file…',exact:true});
        await upload.waitFor();
        assert.deepEqual(await upload.evaluate(node=>{const style=getComputedStyle(node);return [style.backgroundColor,style.borderRadius];}),['rgb(245, 245, 245)','999px']);
        const header=await subtitles.evaluate(modal=>{
          const box=element=>element.getBoundingClientRect();
          const close=modal.querySelector('.UI-Modal__close');
          const rect=box(close);
          const row=box(modal.querySelector('.tsugi-subtitle-header-tools'));
          const heading=box(modal.querySelector('.UI-Modal__header'));
          const inset=box(modal);
          const style=getComputedStyle(close);
          return {
            size:[rect.width,rect.height],
            round:style.borderRadius,
            top:rect.top-inset.top,
            right:inset.right-rect.right,
            between:rect.left-row.right,
            axis:Math.abs(rect.top+rect.height/2-row.top-row.height/2),
            copyClearance:row.left-(heading.right-parseFloat(getComputedStyle(modal.querySelector('.UI-Modal__header')).paddingInlineEnd)),
          };
        });
        assert.deepEqual(header.size,[44,44],`Subtitle dismiss target at ${width}px`);
        assert.equal(header.round,'50%','Subtitle dismiss follows the circular settings control');
        assert.ok(Math.abs(header.top-header.right)<=1&&header.right>=12&&header.between>=8
          &&header.axis<=1&&header.copyClearance>=8,`Subtitle header clears edges, copy, and adjacent controls: ${JSON.stringify(header)}`);
        console.log(`Subtitle header ${width}px: ${JSON.stringify(header)}`);
      }
      await shot('subtitle-selector');
      if(!baseline){
        const rows=subtitles.locator('.tsugi-subtitle-results');
        const height=await rows.evaluate(el=>el.clientHeight);
        assert.ok(height>=52,'compact results show at least one usable row: '+height);
      }
      await subtitles.getByRole('button',{name:'Appearance',exact:true}).click();
      await subtitles.locator('[data-ui="subtitle-preview"]').waitFor();
      await subtitles.getByRole('button',{name:'High contrast'}).click();
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('[data-ui="subtitle-preview"] .tsugi-subtitle-preview-caption')).color==='rgb(255, 242, 163)');
      await fit(subtitles);
      await shot('subtitle-appearance');
      const typography=subtitles.locator('[data-ui="settings-card"][data-name="text"]');
      if(!baseline){const font=typography.getByLabel('Upload font',{exact:true});await font.waitFor();assert.deepEqual(await font.evaluate(node=>{const style=getComputedStyle(node,'::file-selector-button');return [style.backgroundColor,style.borderRadius];}),['rgb(245, 245, 245)','999px']);}
      await typography.scrollIntoViewIfNeeded();
      await shot('subtitle-appearance-controls');
      await subtitles.getByRole('tab',{name:/Available/}).click();
      const selected=subtitles.locator('[data-ui="subtitle-result-row"]').filter({hasText:'English fixture'}).locator('.tsugi-subtitle-result-main');
      if(!baseline){
        await page.evaluate(()=>{window.__stremioFixture.holdSubtitleCompletion=true;});
        await subtitles.getByRole('button',{name:'Refresh subtitles',exact:true}).click();
        await subtitles.getByRole('status').filter({hasText:'Finding subtitles'}).waitFor();
        await selected.waitFor();
        assert.equal(await subtitles.getByText('Second provider fixture',{exact:true}).count(),0);
      }
      if(!baseline)await page.evaluate(()=>{window.__stremioFixture.holdSubtitleApply=true;});
      await selected.click();
      if(!baseline){
        await page.waitForFunction(()=>typeof window.__stremioFixture.releaseSubtitleApply==='function');
        assert.equal(await selected.isDisabled(),true,'pending native apply prevents a second selection');
        const cursor=await selected.evaluate(button=>{
          const {x,y,width,height}=button.getBoundingClientRect();
          const target=document.elementFromPoint(x+width/2,y+height/2);
          return target&&button.contains(target)?getComputedStyle(target).cursor:null;
        });
        if(process.env.TSUGI_SUBTITLE_CURSOR_BASELINE==='1')assert.equal(cursor,'not-allowed','old picker shows a forbidden cursor while the native apply is pending');
        else{
          assert.equal(cursor,'progress','slow apply shows progress, not the forbidden cursor');
          await subtitles.getByRole('status').filter({hasText:'Applying subtitles'}).waitFor();
        }
        await shot('subtitle-apply-pending');
        await page.evaluate(()=>{
          const f=window.__stremioFixture;
          f.holdSubtitleApply=false;
          f.releaseSubtitleApply();
          delete f.releaseSubtitleApply;
        });
      }
      await subtitles.waitFor({state:'detached'});
      await player.hover();await opener.click();
      await subtitles.getByRole('button',{name:'Timing',exact:true}).click();
      await subtitles.getByRole('heading',{name:'Subtitle timing',exact:true}).waitFor();
      await subtitles.getByRole('button',{name:'+100 ms',exact:true}).press('Space');
      await subtitles.locator('.tsugi-subtitle-timing-controls strong').getByText('+100 ms',{exact:true}).waitFor();
      await fit(subtitles);
      await shot('subtitle-timing');
      await page.keyboard.press('Escape');
      await subtitles.waitFor({state:'detached'});
      if(!baseline)await page.waitForFunction(el=>el===document.activeElement,await opener.elementHandle());
      if(!baseline&&width===2560){
        const before=await page.evaluate(()=>{
          window.__stremioFixture.hideEnglishEmbedded=true;
          return window.__stremioFixture.mediaCalls.filter(call=>call.type==='stremio-consume-grant'&&call.subtitles).length;
        });
        await player.getByRole('button',{name:'Back',exact:true}).click();
        await player.waitFor({state:'detached'});
        if(!await options.getByRole('button',{name:'Play',exact:true}).isVisible())await watch.locator('[data-ui="watch-play-title"]').click();
        await options.getByRole('button',{name:'Play',exact:true}).click();
        await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
        await page.waitForFunction(n=>window.__stremioFixture.mediaCalls.filter(call=>call.type==='stremio-consume-grant'&&call.subtitles).length>n,before);
        assert.equal(await subtitles.count(),0,'Watch adopts a preferred-language provider track without opening the selector');
      }
      console.log((baseline?'BASELINE ':'PASS ')+'Watch settings overlays '+width+'px: Appearance, Home layout, subtitle selector, appearance, timing.');
    }catch(error){
      await shot('settings-diagnostic').catch(()=>{});
      throw error;
    }finally{await page.close();}
  }
}
