import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { epubFixture,pdfFixture } from './ebook-fixtures.mjs';
import { assertReaderDeskSettingsSpacing } from './reader-desk-settings-spacing-browser.mjs';

export async function verifyBooksReaderDeskBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(18000);
  const frameOrigin=origin.replace('127.0.0.1','localhost');
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${(function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"read"');
      window.__readerFixture.installed=true;
      window.__systemSpeechCalls=0;
      Object.defineProperty(speechSynthesis,'speak',{value:()=>{window.__systemSpeechCalls++;}});
    }).toString()})();`});
    await page.route('**/*',route=>{
      const target=new URL(route.request().url());
      return target.origin===origin||target.origin===frameOrigin&&target.pathname.startsWith('/tsugi-books/')?route.continue():route.abort();
    });
    const land=async()=>{
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.locator('[data-page="read"]').getByRole('button',{name:'Books',exact:true}).click();
    };
    await land();
    const books=page.locator('[data-page="books"]'), reader=books.locator('[data-ui="tsugi-book-reader"]');
    const desk=reader.locator('[data-ui="reader-desk"]'), nav=desk.getByRole('complementary',{name:'Book navigation'}), prefs=desk.getByRole('complementary',{name:'Reader settings'});
    const openBook=async title=>{
      await books.locator('.tsugi-manga-card').filter({hasText:title}).click();
      await books.getByRole('button',{name:/^(Read book|Resume reading)$/}).click();
    };
    const emptyBooks=books.locator('.tsugi-reading-empty .tsugi-shelf-illustration');
    await emptyBooks.waitFor();
    assert.match(await emptyBooks.getAttribute('src'),/ebook-hardback[.]/);
    assert.equal(await emptyBooks.evaluate(img=>img.decode().then(()=>img.naturalWidth)),192);
    if(screenshotDir)await books.locator('.tsugi-reading-empty').screenshot({path:join(screenshotDir,'books-empty-state.png'),animations:'disabled'});
    const heroImport=books.locator('[data-ui="landscape-spotlight"]').getByRole('button',{name:'Import books',exact:true});
    const importControl=await heroImport.evaluate(node=>{const style=getComputedStyle(node);return [style.backgroundColor,style.borderRadius];});
    assert.deepEqual(importControl,['rgb(245, 245, 245)','999px']);
    const chooser=page.waitForEvent('filechooser');await heroImport.click();
    await (await chooser).setFiles([
      {name:'Reader desk EPUB.epub',mimeType:'application/epub+zip',buffer:epubFixture({long:true})},
      {name:'Reader desk PDF.pdf',mimeType:'application/pdf',buffer:pdfFixture()},
    ]);
    await openBook('Reader desk EPUB');
    const engine=()=>page.frames().find(frame=>frame.url().startsWith(frameOrigin+'/tsugi-books/index.html'));
    const chapterTwo=()=>reader.locator('[data-ui=book-chapter]').getByText('Chapter two',{exact:true}).waitFor();
    await nav.getByRole('button',{name:'Chapter one',exact:true}).waitFor();
    assert.equal(await desk.getAttribute('data-nav'),'true');
    assert.deepEqual(await desk.evaluate(node=>['.rd-topbar','.rd-sidebar','.rd-inspector'].map(selector=>{
      const css=getComputedStyle(node.querySelector(selector));
      return [css.borderBlockEndWidth,css.borderInlineStartWidth,css.borderInlineEndWidth];
    })),Array.from({length:3},()=>['0px','0px','0px']),'the opened Reader desk also separates surfaces without rules');
    assert.equal(await desk.getAttribute('data-settings'),'true');
    const appearancePanel=()=>prefs.locator('.rd-book-setting-panel').first();
    const assertInspectorSelectFits=async name=>{
      const select=prefs.getByRole('combobox',{name,exact:true});
      const geometry=await select.evaluate(node=>{
        const row=node.parentElement, caption=row.firstElementChild, css=getComputedStyle(node);
        const box=node.getBoundingClientRect(), label=caption.getBoundingClientRect(), edge=row.getBoundingClientRect();
        const canvas=document.createElement('canvas'), ctx=canvas.getContext('2d');
        ctx.font=`${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
        const textWidth=ctx.measureText(node.selectedOptions[0].textContent).width;
        return {height:box.height,gap:box.top-label.bottom,inlineStart:Math.abs(box.left-label.left),inlineEnd:Math.abs(box.right-edge.right),
          spareWidth:node.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight)-textWidth};
      });
      assert.ok(geometry.height>=40&&geometry.gap>=5&&geometry.inlineStart<=1&&geometry.inlineEnd<=1&&geometry.spareWidth>=4,
        `${name}: narrow inspector keeps the label aligned and the full selected value readable: ${JSON.stringify(geometry)}`);
      console.log(`Reader inspector at ${page.viewportSize().width}px, ${name}: ${JSON.stringify(geometry)}`);
      await select.focus();
      assert.ok(await select.evaluate(node=>document.activeElement===node),'native select stays keyboard reachable');
      await select.blur();
    };
    await assertInspectorSelectFits('Paragraph spacing');
    await assertInspectorSelectFits('Font weight');
    assert.ok(await appearancePanel().evaluate(el=>getComputedStyle(el).backgroundImage.startsWith('linear-gradient')));
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'reader-desk-epub-settings-1440.png'),animations:'disabled'});}
    await page.setViewportSize({width:2048,height:1124});
    await assertReaderDeskSettingsSpacing(prefs);
    await assertInspectorSelectFits('Paragraph spacing');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-epub-settings-2048.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:950});
    assert.ok(await desk.evaluate(node=>{const box=node.getBoundingClientRect();return box.left<3&&box.right>innerWidth-3&&box.bottom>innerHeight-3;}),'the desk fills the app window');
    await desk.locator('.rd-brand [data-ui="tsugi-brand"] .tsugi-brand-wordmark').waitFor();
    assert.equal(await desk.locator('.rd-mark').count(),0,'the prototype square is replaced by the shared wordmark');
    assert.ok(await reader.locator('iframe').evaluate(element=>element.contentDocument===null),'the ebook engine remains on a separate origin');
    const setAppTheme=(theme,accent='mint')=>page.evaluate(({theme,accent})=>{
      localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify(theme));
      localStorage.setItem('tsugi-global-accent-v1',JSON.stringify(accent));
      window.dispatchEvent(new CustomEvent('tsugi-theme-change',{detail:theme}));
    },{theme,accent});
    const ebookColors=(background,foreground)=>engine().waitForFunction(({background,foreground})=>{
      const view=document.querySelector('foliate-view');
      const doc=view?.renderer.getContents().find(entry=>entry.index===view.lastLocation?.section?.current)?.doc;
      const html=doc?.documentElement;
      return html&&getComputedStyle(document.querySelector('#stage')).backgroundColor===background&&
        doc.defaultView.getComputedStyle(html).backgroundColor===background&&doc.defaultView.getComputedStyle(html).color===foreground;
    },{background,foreground});
    await setAppTheme('mocha');
    await ebookColors('rgb(17, 17, 27)','rgb(205, 214, 244)');
    assert.equal(await prefs.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(17, 17, 27)');
    assert.equal(await prefs.getByRole('button',{name:'Follow app',exact:true}).evaluate(node=>getComputedStyle(node).borderTopColor),'rgb(124, 222, 181)');
    const beforeTheme=await engine().evaluate(()=>document.querySelector('foliate-view').lastLocation.cfi);
    await prefs.getByRole('button',{name:'Warm dark',exact:true}).click();
    await ebookColors('rgb(38, 27, 23)','rgb(242, 231, 219)');
    await setAppTheme('deep-tide');
    await ebookColors('rgb(38, 27, 23)','rgb(242, 231, 219)');
    assert.equal(await prefs.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(16, 32, 33)');
    await prefs.getByRole('button',{name:'Follow app',exact:true}).click();
    await ebookColors('rgb(16, 32, 33)','rgb(231, 241, 236)');
    assert.equal(await engine().evaluate(()=>document.querySelector('foliate-view').lastLocation.cfi),beforeTheme,'a palette change retains exact position');
    await reader.locator('iframe').evaluate((element,url)=>{
      element.contentWindow.postMessage({channel:'tsugi-ebook',type:'app-colors',appBackground:'red;} body{background:url(https://injected.invalid)',appForeground:'#000000'},url);
      element.contentWindow.postMessage({channel:'tsugi-ebook',type:'app-colors',appBackground:'rgb(999, 0, 0)',appForeground:'#000000'},url);
    },frameOrigin);
    await engine().evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await ebookColors('rgb(16, 32, 33)','rgb(231, 241, 236)');
    const sendChapterKey=(key)=>engine().evaluate(key=>{
      const view=document.querySelector('foliate-view');
      const doc=view.renderer.getContents().find(({index})=>index===view.lastLocation.section.current).doc;
      doc.body.dispatchEvent(new doc.defaultView.KeyboardEvent('keydown',{key,shiftKey:true,bubbles:true,cancelable:true}));
    },key);
    await sendChapterKey('J');
    await chapterTwo();
    await sendChapterKey('K');
    await engine().waitForFunction(()=>document.querySelector('foliate-view').lastLocation.section.current===0);
    const checkType=async()=>await engine().waitForFunction(()=>{
      const view=document.querySelector('foliate-view');
      const doc=view?.renderer.getContents().find(({index})=>index===view.lastLocation.section.current)?.doc;
      const paragraphs=doc?.querySelectorAll('p');
      if(!paragraphs||paragraphs.length<3)return false;
      const css=doc.defaultView.getComputedStyle(paragraphs[1]);
      const first=doc.defaultView.getComputedStyle(paragraphs[0],'::first-letter');
      return css.fontWeight==='500'&&css.letterSpacing==='1.1px'&&parseFloat(css.textIndent)>18&&parseFloat(first.fontSize)>42;
    });
    await prefs.getByRole('combobox',{name:'Font weight',exact:true}).selectOption('500');
    await prefs.getByRole('slider',{name:'Letter spacing',exact:true}).fill('1.1');
    await prefs.getByRole('checkbox',{name:'Indent paragraphs',exact:true}).check();
    await prefs.getByRole('checkbox',{name:'Chapter drop cap',exact:true}).check();
    await checkType();
    await prefs.getByRole('button',{name:'Reset reader settings',exact:true}).click();
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'reader-desk-books-1440.png'),animations:'disabled'});}
    await desk.getByRole('button',{name:'Search this book',exact:true}).click();
    await nav.getByRole('searchbox',{name:'Search book text'}).fill('Paragraph 18');
    await nav.getByRole('button',{name:'Search passages'}).click();
    await nav.locator('.rd-chapter-row').filter({hasText:/Chapter two/}).filter({has:page.locator('mark').getByText('Paragraph 18',{exact:true})}).first().click();
    await chapterTwo();
    const locate=()=>engine().evaluate(()=>document.querySelector('foliate-view').lastLocation.cfi);
    const anchor=await locate();
    await desk.getByRole('button',{name:'Bookmark current position'}).click();
    await nav.getByRole('button',{name:'Marks',exact:true}).click();
    await nav.getByRole('button',{name:/Chapter two/}).waitFor();
    const scrub=reader.getByRole('slider',{name:'Jump to book progress'});
    await scrub.fill('0');
    await engine().waitForFunction(()=>document.querySelector('foliate-view').lastLocation.section.current===0);
    await nav.getByRole('button',{name:/Chapter two/}).click();
    await chapterTwo();
    assert.equal(await locate(),anchor,'bookmark jumps back to the exact saved CFI');

    await prefs.getByRole('button',{name:'Presets',exact:true}).click();
    await prefs.getByRole('button',{name:'Apply Paper study'}).click();
    await prefs.getByRole('button',{name:'Save current preset'}).click();
    await prefs.getByRole('textbox',{name:'Profile name'}).fill('Custom study');
    await prefs.getByRole('button',{name:'Save profile'}).click();
    await prefs.getByRole('button',{name:'Apply Custom study'}).waitFor();
    await prefs.getByRole('button',{name:'Audio',exact:true}).click();
    await prefs.getByText('Pocket narration is available in the Windows desktop app.',{exact:true}).waitFor();
    assert.equal(await prefs.getByRole('combobox', {name:'Voice',exact:true}).count(),0,'no system voices on unsupported hosts');
    assert.equal(await page.evaluate(()=>window.__systemSpeechCalls),0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-books-audio-1440.png'),animations:'disabled'});

    await prefs.getByRole('button',{name:'Layout',exact:true}).click();
    const layout=prefs.getByRole('combobox',{name:'Page layout',exact:true});
    await layout.selectOption('spread');
    await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.getAttribute('max-column-count')==='2');
    await page.setViewportSize({width:820,height:930});
    await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.getAttribute('max-column-count')==='2');
    await page.setViewportSize({width:390,height:570});
    await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.getAttribute('max-column-count')==='1');
    assert.equal(await layout.inputValue(),'spread','a narrow canvas suspends rather than clears the saved spread');
    await page.setViewportSize({width:1440,height:950});
    await engine().waitForFunction(()=>document.querySelector('foliate-view').renderer.getAttribute('max-column-count')==='2');
    await layout.selectOption('scrolled');
    await engine().waitForFunction(()=>{const v=document.querySelector('foliate-view');return v?.renderer.scrolled&&v.renderer.viewSize-v.renderer.end>50;});
    await prefs.getByRole('button',{name:'Controls',exact:true}).click();
    await prefs.getByRole('slider',{name:'Auto-scroll speed',exact:true}).fill('100');
    const beforeScroll=await engine().evaluate(()=>document.querySelector('foliate-view').renderer.containerPosition);
    const startAuto=prefs.getByRole('button',{name:'Start auto-scroll',exact:true});
    const pauseAuto=prefs.getByRole('button',{name:'Pause auto-scroll',exact:true});
    await startAuto.click();
    await pauseAuto.waitFor();
    await engine().waitForFunction(before=>document.querySelector('foliate-view').renderer.containerPosition>before+16,beforeScroll);
    await engine().evaluate(()=>document.dispatchEvent(new WheelEvent('wheel',{deltaY:5,bubbles:true})));
    await startAuto.waitFor();
    await scrub.fill('0');
    await engine().waitForFunction(()=>document.querySelector('foliate-view').lastLocation.section.current===0);
    await engine().evaluate(()=>{
      const view=document.querySelector('foliate-view'),renderer=view.renderer;
      renderer.containerPosition+=renderer.viewSize-renderer.end-70;
    });
    await startAuto.click();
    await pauseAuto.waitFor();
    await startAuto.waitFor();
    assert.equal(await engine().evaluate(()=>document.querySelector('foliate-view').lastLocation.section.current),0,'hands-free scrolling never crosses a chapter boundary');
    const contents=desk.getByRole('button',{name:'Contents',exact:true});
    if(await contents.getAttribute('aria-expanded')!=='true')await contents.click();
    await nav.getByRole('button',{name:'Marks',exact:true}).click();
    await nav.getByRole('button',{name:/Chapter two/}).click();
    await chapterTwo();

    await reader.locator('.rd-topbar').getByRole('button',{name:'Focus mode',exact:true}).click();
    assert.equal(await desk.getAttribute('data-focus'),'true');
    assert.equal(await nav.count(),0,'focus keeps reader panes out of the accessibility tree');
    await reader.locator('.rd-topbar').getByRole('button',{name:'Exit focus mode',exact:true}).click();
    assert.equal(await desk.getAttribute('data-focus'),'false');
    await assertFlatDetailBack(reader.getByRole('button',{name:'Back to books',exact:true}),'Book reading desk');
    await reader.getByRole('button',{name:'Back to books',exact:true}).click();
    await land();
    const resumeHero=books.locator('.tsugi-landscape-spotlight[data-artwork-mode="featured"]');
    await resumeHero.waitFor();
    assert.deepEqual(await resumeHero.evaluate(node=>{
      const style=getComputedStyle(node);
      return [style.overflow,style.borderTopWidth,style.borderTopLeftRadius];
    }),['visible','0px','0px'],'the Books resume hero does not pick up a frame without artwork');
    const coverMeter=books.locator('.tsugi-reading-resume-card .tsugi-manga-cover progress');
    await coverMeter.waitFor();
    assert.ok(await coverMeter.evaluate(node=>{
      const art=node.parentElement.getBoundingClientRect(),meter=node.getBoundingClientRect();
      return node.value>0&&node.value<1&&Math.abs(art.bottom-meter.bottom)<1&&Math.abs(art.width-meter.width)<1;
    }),'in-progress EPUB shows the saved reading fraction at the cover edge');
    await openBook('Tsugi Original EPUB');
    await chapterTwo();
    await nav.getByRole('button',{name:'Marks',exact:true}).click();
    await nav.getByRole('button',{name:/Chapter two/}).waitFor();
    await page.setViewportSize({width:390,height:570});
    await prefs.getByRole('button',{name:'Presets',exact:true}).click();
    await prefs.getByRole('button',{name:'Apply Custom study'}).waitFor();
    assert.ok(await desk.evaluate(el=>el.scrollWidth<=el.clientWidth+1&&el.scrollHeight<=el.clientHeight+1),'compact desk fits');
    const settingsToggle=reader.getByRole('button',{name:'Reading settings',exact:true});
    assert.ok(await settingsToggle.evaluate(el=>{const r=el.getBoundingClientRect();return r.width>=44&&r.height>=44;}),'compact toolbar action has a full touch target');
    const motion=await settingsToggle.evaluate(el=>getComputedStyle(el).transitionDuration);
    assert.ok(motion.split(',').every(value=>parseFloat(value)===0),'reduced motion disables transitions');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-books-390.png'),animations:'disabled'});
    const typeTab=prefs.getByRole('button',{name:'Type',exact:true});
    await typeTab.press('Enter');
    assert.equal(await typeTab.getAttribute('aria-pressed'),'true');
    await assertReaderDeskSettingsSpacing(prefs);
    await assertInspectorSelectFits('Paragraph spacing');
    assert.ok(await appearancePanel().evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(screenshotDir){
      // Show the opening composition rather than the body position reached by the field-focus check.
      await prefs.locator('.rd-settings-content').evaluate(el=>{el.scrollTop=0;});
      await page.mouse.move(8,8);
      await page.screenshot({path:join(screenshotDir,'reader-desk-epub-settings-390.png'),animations:'disabled'});
    }
    await reader.getByRole('button',{name:'Back to books',exact:true}).click();
    await openBook('Reader desk PDF');
    await reader.frameLocator('iframe').locator('canvas').waitFor();
    await reader.getByLabel('Reading canvas',{exact:true}).getByText('Page 1 of 2',{exact:true}).waitFor();
    const pdfPixels=()=>engine().evaluate(async()=>{
      const stage=document.querySelector('#stage'),canvas=stage.querySelector('canvas');
      const {width,height}=canvas;
      const bytes=canvas.getContext('2d').getImageData(0,0,width,height).data;
      // Snapshot style and page with the measured pixels before the async hash.
      // A late resize can replace the canvas during digest; querying the
      // detached element would report an empty computed background.
      const paper=getComputedStyle(canvas).backgroundColor,page=stage.dataset.page;
      const digest=[...new Uint8Array(await crypto.subtle.digest('SHA-256',bytes))];
      return {page,width,height,digest,paper};
    });
    const beforePdfTheme=await pdfPixels();
    assert.equal(beforePdfTheme.paper,'rgb(255, 255, 255)','PDF paper is white before theme change');
    await setAppTheme('aio-dark');
    await engine().waitForFunction(()=>getComputedStyle(document.querySelector('#stage')).backgroundColor==='rgb(9, 13, 16)');
    assert.deepEqual(await pdfPixels(),beforePdfTheme,'theme changes only the PDF surround, not the page, its dimensions, or rendered pixels');
    assert.equal(await reader.getByRole('button',{name:'Search this book',exact:true}).count(),0);
    assert.equal(await reader.getByRole('button',{name:'Notes',exact:true}).count(),0);
    assert.equal(await reader.getByRole('button',{name:'Read aloud',exact:true}).count(),0);
    await reader.getByRole('button',{name:'Reading settings',exact:true}).click();
    await prefs.getByRole('button',{name:'Layout',exact:true}).waitFor();
    await assertReaderDeskSettingsSpacing(prefs);
    await page.waitForFunction(()=>document.querySelector('.rd-inspector')?.contains(document.activeElement));
    assert.equal(await desk.locator('.rd-reading-area').evaluate(el=>el.inert),true);
    await prefs.getByRole('combobox',{name:'Page fit',exact:true}).selectOption('page');
    await assertInspectorSelectFits('Page fit');
    assert.ok(await appearancePanel().evaluate(el=>getComputedStyle(el).backgroundImage.startsWith('linear-gradient')));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-pdf-settings-390.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:950});
    await appearancePanel().waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-pdf-settings-1440.png'),animations:'disabled'});
    await page.setViewportSize({width:2048,height:1124});
    await assertInspectorSelectFits('Page fit');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-pdf-settings-2048.png'),animations:'disabled'});
    await prefs.getByRole('button',{name:'Controls',exact:true}).click();
    const controls=prefs.getByRole('navigation',{name:'Settings categories'});
    await controls.getByRole('button',{name:'Controls',exact:true}).press('ArrowRight');
    assert.equal(await controls.getByRole('button',{name:'Presets',exact:true}).getAttribute('aria-pressed'),'true');
    await controls.getByRole('button',{name:'Presets',exact:true}).press('ArrowLeft');
    assert.equal(await controls.getByRole('button',{name:'Controls',exact:true}).getAttribute('aria-pressed'),'true');
    // Verify the ordinary pointer-selected appearance separately from keyboard focus.
    await controls.getByRole('button',{name:'Controls',exact:true}).click();
    const checkPdfControls=async(width)=>{
      await assertReaderDeskSettingsSpacing(prefs);
      await page.waitForFunction(()=>document.querySelector('.rd-settings-tabs .tsugi-selection-glide[data-ready]:not([hidden])'));
      const measured=await reader.evaluate(host=>{
        const top=host.querySelector('.rd-topbar'), b=top.getBoundingClientRect();
        const rect=el=>el.getBoundingClientRect();
        const buttons=[...top.querySelectorAll('button')].filter(el=>rect(el).width&&rect(el).height);
        const tab=host.querySelector('.rd-settings-tabs'), active=tab.querySelector('button[aria-pressed=true]'), marker=tab.querySelector('.tsugi-selection-glide');
        const groups=[...host.querySelectorAll('[data-book-settings-tab=controls]>.rd-setting-group')].map(rect);
        const cat=host.querySelector('.rd-book-control-group [data-reader-setting=mascot] label'), focus=host.querySelector('.rd-book-focus-setting');
        return {width:innerWidth,centerError:Math.max(...buttons.map(el=>Math.abs(rect(el).y+rect(el).height/2-b.y-b.height/2))),minHeight:Math.min(...buttons.map(el=>rect(el).height)),
          overflow:Math.max(0,...buttons.map(el=>rect(el).right-b.right)),tabBorder:parseFloat(getComputedStyle(tab).borderBottomWidth),
          markerError:Math.abs(rect(active).left+rect(active).width/2-rect(marker).left-rect(marker).width/2),
          groupGaps:groups.slice(1).map((group,i)=>group.top-groups[i].bottom),groupAxis:Math.max(...groups.map(group=>Math.abs(group.left-groups[0].left))),groupWidthDelta:Math.max(...groups.map(group=>Math.abs(group.width-groups[0].width))),rowGap:rect(focus).top-rect(cat).bottom,
          rowHeights:[rect(cat).height,rect(focus).height]};
      });
      console.log('PDF controls geometry',JSON.stringify(measured));
      assert.ok(measured.centerError<=1.5,'all visible toolbar buttons share one center line');
      assert.ok(measured.minHeight>=43.5&&measured.overflow<=1,'visible toolbar actions fit with 44px targets');
      assert.equal(measured.tabBorder,0,'unwanted tab separator is absent');
      assert.ok(measured.markerError<=2,'shared moving indicator aligns with selected tab');
      assert.ok(measured.groupGaps.every(gap=>gap>=10)&&measured.rowGap>=6&&measured.rowHeights.every(height=>height>=44),'reading controls and shortcut sections have consistent breathing room');
      assert.ok(measured.groupAxis<=1&&measured.groupWidthDelta<=1,'all control cards align on the same full-width axis');
      const catToggle=prefs.getByRole('checkbox',{name:'Reading cat',exact:true});
      assert.ok(await catToggle.evaluate(el=>el.classList.contains('tsugi-settings-switch')),'Reading cat uses the shared native transparent switch');
      await catToggle.blur();
      await page.mouse.move(0,0);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-desk-pdf-controls-'+width+'.png'),animations:'disabled'});
    };
    await checkPdfControls(2048);
    await page.setViewportSize({width:440,height:900});
    await checkPdfControls(440);
    await page.setViewportSize({width:390,height:570});
    await page.keyboard.press('Escape');
    assert.ok(await settingsToggle.evaluate(el=>el===document.activeElement),'closing a compact drawer restores toolbar focus');
    await scrub.fill('1000');
    await reader.locator('[data-ui=book-progress]').getByText('100%',{exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: Reader Desk EPUB/PDF layout, real search, CFI bookmarks, seek, profiles, optional natural narration, spread and bounded auto-scroll.');
  }finally{await page.close();}
}
