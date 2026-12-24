import assert from 'node:assert/strict';
import { join } from 'node:path';

export async function verifyMusicLibraryDetailToolsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page = await browser.newPage({ viewport:{width:2048,height:1124}, locale:'en-GB', acceptDownloads:true });
  page.setDefaultTimeout(15_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const eclipse = 'Eclipse library with a very long provider name for lossless music';
  const sources=[
    {id:yt,kind:'youtube-music',url:'https://music.youtube.com/'},
    {id:'lossless',kind:'eclipse',url:'https://music.fixture.test/manifest.json',
      manifest:{id:'fixture.lossless',name:eclipse,version:'1',resources:['search','stream']}},
  ];
  const playlists = [{
    id:'album-shell-fixture',name:'Remember That You Will Die',collection:{type:'album',sourceId:yt,id:'fixture-album'},
    tracks:[{id:'lmnopqrstu1',sourceId:yt,title:'First saved track',artist:'Fixture artist'},
      {id:'lmnopqrstu2',sourceId:yt,title:'Second saved track',artist:'Fixture artist'}],
  }];
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  try {
    await page.addInitScript({ content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify(${JSON.stringify(sources)}));localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify(playlists)}));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('Native fixture track');
    await music.getByRole('button',{name:'Search',exact:true}).last().click();
    await page.getByRole('listbox').getByRole('option', { name: 'YouTube Music', exact: true }).click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).first().click();
    const loads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length);
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-load'));
    await music.getByRole('button',{name:'Open saved collection: Remember That You Will Die',exact:true}).click();
    const library=music.locator('[data-ui="tsugi-library"]');
    const filter=library.getByRole('combobox',{name:'Filter music source',exact:true});
    const trackSearch=library.getByRole('textbox',{name:'Find tracks',exact:true});
    const chooser=page.locator('.tsugi-library-source-popup[role="listbox"]');
    const queue=()=>page.evaluate(()=>{
      const {queue,index}=JSON.parse(localStorage.getItem('tsugi-music-queue-v1')??'{}');
      return {queue,index,request:window.__readerFixture.nativeRequest};
    });
    const baselineQueue=await queue(), baselineLoads=await loads();
    assert.ok(baselineQueue.queue?.length&&baselineQueue.request,'source filtering is tested with a playing track and queue');
    const initialOptions=['All sources','Local','YouTube Music',eclipse];
    for (const [width,height] of [[2048,1124],[390,900]]) {
      await page.setViewportSize({width,height});
      await trackSearch.click();
      assert.equal(await trackSearch.evaluate(input=>getComputedStyle(input.closest('[data-tsugi-search]')).outlineStyle),'none','pointer focus does not add a rim');
      await page.keyboard.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await trackSearch.evaluate(input=>input===document.activeElement),'Tab returns to the track filter');
      const tools=await trackSearch.evaluate(input=>{
        const pill=input.closest('[data-tsugi-search]'), toolbar=pill.parentElement;
        const svg=pill.querySelector('svg'), source=toolbar.querySelector('[role=combobox]');
        const p=pill.getBoundingClientRect(), i=input.getBoundingClientRect();
        const g=svg.getBoundingClientRect(), s=source.getBoundingClientRect();
        const outer=getComputedStyle(pill), inner=getComputedStyle(input);
        return {height:p.height,sourceHeight:s.height,centerDelta:Math.abs((p.top+p.bottom-s.top-s.bottom)/2),
          leading:g.left-p.left,gap:i.left-g.right,radius:parseFloat(outer.borderRadius),
          outline:outer.outlineWidth,outlineOffset:outer.outlineOffset,innerOutline:inner.outlineStyle,
          overlap:p.right>s.left+.75 && s.right>p.left+.75 && p.bottom>s.top+.75 && s.bottom>p.top+.75,
          contained:p.left>=0&&s.left>=0&&p.right<=innerWidth+.75&&s.right<=innerWidth+.75};
      });
      assert.equal(tools.height,44,'the live filter keeps the shared compact pill height');
      assert.ok(tools.leading>=13&&tools.gap>=8&&tools.radius>=100,JSON.stringify(tools));
      assert.ok(tools.contained&&!tools.overlap&&tools.outline==='2px'&&tools.outlineOffset==='-2px'&&tools.innerOutline==='none',JSON.stringify(tools));
      if(width===2048)assert.ok(tools.centerDelta<1&&tools.sourceHeight===44,'search and source filter share the same desktop baseline and height');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`library-inline-filter-${width}.png`),animations:'disabled'});
      const dots=library.locator('[data-library-source-dots]');
      await dots.waitFor();
      assert.equal(await dots.locator('circle').count(),3,'the music source selector paints three dots, not a chevron');
      assert.equal(await filter.locator('[data-ui-dropdown-indicator]').isVisible(),false);
      assert.equal(await filter.evaluate(el=>getComputedStyle(el).borderRadius),'8px','the album uses the same desktop radius as the approved Player Settings control');
      await filter.focus();
      await page.keyboard.press('Enter');
      await chooser.waitFor();
      assert.deepEqual(await chooser.getByRole('option').allTextContents(),initialOptions);
      const popupStyle=await chooser.evaluate(el=>{
        const box=el.getBoundingClientRect(),css=getComputedStyle(el);
        const last=el.querySelector('[role=option]:last-child > span');
        return {left:box.left,right:box.right,radius:css.borderRadius,blur:css.backdropFilter,nameFits:last.scrollWidth<=last.clientWidth+1};
      });
      assert.ok(popupStyle.left>=7&&popupStyle.right<=width-7&&popupStyle.nameFits,'long options wrap within the in-viewport popup');
      assert.equal(popupStyle.radius,'15px');
      assert.match(popupStyle.blur,/blur\(20px\)/,'open source chooser shares the approved frost');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`library-source-dropdown-open-${width}.png`),animations:'disabled'});
      await page.keyboard.press('Escape');
      await chooser.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.dataset.musicNavKey==='library-source-filter');
      assert.equal(await filter.textContent(),'All sources');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`library-source-dropdown-closed-${width}.png`),animations:'disabled'});
    }
    await trackSearch.fill('Second saved');
    await library.getByRole('button',{name:'First saved track',exact:true}).waitFor({state:'hidden'});
    await library.getByRole('button',{name:'Second saved track',exact:true}).waitFor();
    await trackSearch.clear();
    await library.getByRole('button',{name:'First saved track',exact:true}).waitFor();
    await filter.click();
    await chooser.getByRole('option',{name:eclipse,exact:true}).click();
    await library.getByRole('button',{name:'First saved track',exact:true}).waitFor({state:'hidden'});
    assert.equal(await filter.getAttribute('title'),eclipse,'the compact trigger retains the full selected label');
    await filter.focus();
    await page.keyboard.press('Enter');
    await chooser.getByRole('option',{name:eclipse,exact:true,selected:true}).waitFor();
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='YouTube Music');
    await page.keyboard.press('Enter');
    await library.getByRole('button',{name:'First saved track',exact:true}).waitFor();
    assert.equal(await filter.textContent(),'YouTube Music','arrow keys change the saved-album filter');
    assert.equal(await loads(),baselineLoads);
    assert.deepEqual(await queue(),baselineQueue,'changing the library filter does not switch the player or reorder its queue');
    await filter.click();
    await chooser.getByRole('option',{name:'All sources',exact:true}).click();
    const actions=library.getByRole('group',{name:'Collection actions',exact:true});
    const playAll=library.getByRole('button',{name:'Play all',exact:true});
    const labels=['Shuffle','Add playing track','Export','Remove saved collection'];
    for (const width of [2048,1024,390]) {
      await page.setViewportSize({width,height:width===2048?1124:900});
      const boxes=[];
      for(const name of labels) {
        const tool=actions.getByRole('button',{name,exact:true});
        await tool.waitFor({state:'visible'});
        const style=await tool.evaluate(el=>{
          const css=getComputedStyle(el), box=el.getBoundingClientRect(), glyph=el.querySelector('svg').getBoundingClientRect();
          return { bg:css.backgroundColor,radius:css.borderRadius,padding:css.padding,border:css.borderWidth,
            width:box.width,right:box.right,left:box.left,top:box.top,height:box.height,glyph:glyph.width,text:el.textContent };
        });
        assert.equal(await tool.getAttribute('title'),name);
        assert.equal(style.bg,'rgba(0, 0, 0, 0)'); assert.equal(style.radius,'0px');
        assert.equal(style.border,'0px'); assert.equal(style.padding,'0px');
        assert.equal(style.text,''); assert.equal(style.glyph,16);
        assert.ok(style.width>=32 && style.height>=32 && style.right<=width && style.left>=0);
        boxes.push(style);
      }
      assert.equal(await playAll.evaluate(el=>el.classList.contains('tsugi-collection-primary')),true);
      assert.ok(boxes.every(box=>Math.abs(box.top-boxes[0].top)<1));
      assert.ok(boxes.slice(1).every((box,i)=>box.left>=boxes[i].right && box.left-boxes[i].right<=4));
      if (width <= 1024) await actions.evaluate(el => el.scrollIntoView({block:'center',behavior:'instant'}));
      for (const name of labels) {
        const tool=actions.getByRole('button',{name,exact:true});
        assert.equal(await tool.evaluate(el=>{
          const box=el.getBoundingClientRect();
          return el.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2));
        }),true,'collection action stays reachable above the player at '+width+'px: '+name);
      }
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,`library-detail-tools-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    const remove=actions.getByRole('button',{name:'Remove saved collection',exact:true});
    await remove.focus(); await page.keyboard.press('Enter');
    assert.equal(await remove.getAttribute('aria-expanded'),'true');
    const confirm=library.getByRole('button',{name:'Confirm deletion',exact:true});
    await confirm.waitFor();
    await library.getByRole('button',{name:'Cancel',exact:true}).click();
    await confirm.waitFor({state:'detached'});
    assert.equal(await remove.getAttribute('aria-expanded'),'false');
    await actions.getByRole('button',{name:'Add playing track',exact:true}).click();
    await library.getByRole('button',{name:'Native fixture track',exact:true}).waitFor();
    const [download]=await Promise.all([page.waitForEvent('download'),actions.getByRole('button',{name:'Export',exact:true}).click()]);
    assert.equal(download.suggestedFilename(),'Remember That You Will Die.json');
    assert.equal(await download.failure(),null);
    const before=await loads();
    await actions.getByRole('button',{name:'Shuffle',exact:true}).click();
    await page.waitForFunction(n=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===n+1,before);
    await remove.click(); await confirm.click();
    await library.getByRole('heading',{name:'Remember That You Will Die',exact:true}).waitFor({state:'detached'});
    assert.deepEqual(errors,[]);
    console.log('PASS: album filter geometry and live searching; wide/compact layout, keyboard confirmation, add, export, shuffle, and removal.');
  } finally { await page.close(); }
}
