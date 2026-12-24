import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchAmvArchiveBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(15000);
  try {
    const mediaRequests = [];
    const thumbnailRequests = [];
    await page.route('**/*', route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'i.ytimg.com') {
        thumbnailRequests.push(url.href);
        if (['/vi/N94A1wrfu28/hqdefault.jpg', '/vi/abcd1234XY5/hqdefault.jpg'].includes(url.pathname)) {
          return route.fulfill({ contentType: 'image/svg+xml', body: '<svg xmlns="http://www.w3.org/2000/svg" width="160" height="90"><rect width="160" height="90" fill="steelblue"/></svg>' });
        }
      }
      if (url.origin === 'https://www.youtube.com' && /^\/embed\//.test(url.pathname)) {
        mediaRequests.push(url.href);
        return route.fulfill({contentType:'text/html',body:'<!doctype html><title>Player fixture</title><p>Official YouTube player fixture</p>'});
      }
      if (/(^|\.)(youtube\.com|youtube-nocookie\.com|youtu\.be)$/.test(url.hostname)) mediaRequests.push(url.href);
      return route.abort();
    });
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + installStremioFixture.toString() + ')();(' + function () {
      localStorage.setItem('tsugi.landscape.local-only', 'true');
      const host=window.aiostreamsApp, send=host.send.bind(host);
      host.amvCatalogue=true;
      const amv=window.__amvSearch={calls:[], stopped:[], unavailable:false, empty:false, hold:false};
      const f = window.__stremioFixture;
      f.profiles.push({ ...structuredClone(f.profiles[0]), profileId: 2, name: 'Other' });
      host.send=message=>{
        if(message.type==='youtube-music-request' && message.operation==='amv-stop'){
          amv.stopped.push(message.request);return;
        }
        if(message.type!=='youtube-music-request'||message.operation!=='amv-search')return send(message);
        amv.calls.push(message);
        const anime=message.value.slice(message.value.indexOf(':')+1);
        const finish=()=>f.emitPlayer({type:'youtube-music-result',request:message.request,
          data:amv.unavailable?null:amv.empty?[]:[{id:'12345abcdef',title:'A new Frieren edit',creator:'Fixture creator',anime}],
          error:amv.unavailable?'YouTube search is unavailable.':null});
        if(amv.hold)amv.finish=finish;
        else queueMicrotask(finish);
      };
    }.toString() + ')();' });
    await page.goto(origin);
    await page.getByRole('button', { name: 'Movies & TV', exact: true }).first().click();
    const watch = page.locator('[data-page="direct-watch"]');
    async function enter(profile) {
      await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button', { name: new RegExp('^' + profile + ' 0 addons') }).click();
      const hub = watch.locator('[data-ui="watch-hub-picker"]');
      await hub.locator('[data-watch-destination="standalone"]').click();
      await hub.getByRole('button', { name: 'Continue', exact: true }).click();
    }
    const nav=watch.getByRole('navigation',{name:'Watch navigation'});
    const amvs=nav.getByRole('button',{name:'AMVs',exact:true});
    const archive=watch.locator('[data-ui="watch-amv-library"]');
    async function appSettings() {
      await watch.getByRole('button',{name:'App settings',exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
      await dialog.waitFor();
      return dialog;
    }
    const amvSetting=dialog=>dialog.locator('[data-ui="amv-opt-in"]').getByRole('checkbox',{name:/Show AMVs/});
    async function changeAmvs(enabled) {
      const dialog=await appSettings();
      await amvSetting(dialog).setChecked(enabled);
      await dialog.getByRole('button',{name:'Close',exact:true}).click();
    }
    await enter('Default');
    await nav.getByRole('button',{name:'Asian Drama',exact:true}).waitFor();
    assert.equal(await amvs.count(),0,'AMVs are absent from Watch by default');
    assert.equal(await archive.count(),0,'the disabled AMV hub never mounts');
    assert.deepEqual(await page.evaluate(()=>window.__amvSearch.calls),[]);
    assert.deepEqual(thumbnailRequests,[],'the disabled hub issues no AMV art requests');
    assert.deepEqual(mediaRequests,[],'the disabled hub issues no AMV playback requests');
    const settings=await appSettings();
    await settings.getByRole('searchbox',{name:'Search app settings',exact:true}).fill('AMVs');
    await settings.getByRole('button',{name:'AMV preferences',exact:true}).click();
    assert.equal(await amvSetting(settings).isChecked(),false);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'amv-app-settings-opt-in-1440.png'),animations:'disabled'});
    await amvSetting(settings).check();
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await amvs.waitFor();
    assert.equal(await amvs.locator('[data-rail-glyph]').getAttribute('data-rail-glyph'),'amv');
    assert.equal(await archive.count(),0,'enabling does not open or preload the hub');
    assert.deepEqual(thumbnailRequests,[]);
    await amvs.click();
    await archive.getByRole('heading', { name: 'AMV archive', exact: true }).waitFor();
    await archive.getByText('No AMVs saved yet.', { exact: true }).waitFor();
    const discover=archive.locator('[data-ui="watch-amv-discover"]');
    const starter=discover.getByRole('list',{name:'Starter selection'});
    await starter.getByRole('button',{name:'Watch Still Here',exact:true}).waitFor();
    assert.equal(await starter.getByRole('listitem').count(),3,'the first visit includes real starter content without saved videos');
    const checkContextSearch = async (width, height) => {
      await page.setViewportSize({width,height});
      const field=discover.locator('.tsugi-watch-context-search');
      const input=field.getByRole('searchbox',{name:'Anime title'});
      const action=field.getByRole('button',{name:'Search YouTube',exact:true});
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`amv-reader-search-idle-${width}.png`),animations:'disabled'});
      await input.click();
      assert.equal(await field.evaluate(element=>getComputedStyle(element).outlineStyle),'none','mouse focus does not add a bright outline');
      await page.keyboard.press('Tab');
      assert.equal(await action.evaluate(element=>element===document.activeElement),true);
      await page.keyboard.press('Shift+Tab');
      assert.equal(await input.evaluate(element=>element===document.activeElement),true);
      const visual=await field.evaluate(element=>{
        const shell=getComputedStyle(element);
        const input=getComputedStyle(element.querySelector('input'));
        const action=element.querySelector('button');
        const control=element.getBoundingClientRect();
        return {
          height:control.height,border:shell.borderInlineStartWidth,innerBorder:input.borderInlineStartWidth,
          ring:shell.outlineWidth,ringOffset:shell.outlineOffset,innerRing:input.outlineStyle,innerShadow:input.boxShadow,radius:shell.borderStartStartRadius,
          actionWidth:action.getBoundingClientRect().width,contained:control.left>=0&&control.right<=innerWidth,
        };
      });
      assert.equal(visual.height,44,'the AMV search matches the approved Reader control height');
      assert.deepEqual([visual.border,visual.innerBorder,visual.ring,visual.ringOffset,visual.innerRing,visual.innerShadow],['1px','0px','2px','-2px','none','none'],'one frame and one visible focus ring without a second input halo');
      assert.ok(parseFloat(visual.radius)>0&&visual.actionWidth>=44&&visual.contained,'search action remains independently accessible and unclipped');
      assert.equal(await action.isEnabled(),true);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`amv-reader-search-${width}.png`),animations:'disabled'});
      await input.press('Tab');
      assert.equal(await action.evaluate(element=>element===document.activeElement),true);
      assert.equal(await action.evaluate(element=>getComputedStyle(element).outlineWidth),'2px','the button owns its own keyboard focus indicator');
      assert.equal(await field.evaluate(element=>getComputedStyle(element).outlineStyle),'none','the input frame does not also light up while its button is focused');
      await action.evaluate(element=>element.blur());
      console.log('AMV contextual search geometry',width,visual);
    };
    await checkContextSearch(1440,900);
    await checkContextSearch(768,900);
    await page.setViewportSize({width:1440,height:900});
    // Keep thumbnail failure local to its button rather than deriving it
    // from a descendant's mutable inline style.
    const featuredStarter=starter.locator('[data-featured="true"]');
    await featuredStarter.getByText('Watch edit',{exact:true}).waitFor();
    await featuredStarter.getByRole('heading',{name:'Still Here',exact:true}).waitFor();
    for (const width of [2048,1440,1024,390]) {
      await page.setViewportSize({width,height:width===2048?1124:900});
      const geometry=await starter.evaluate(el=>{
        const [main,...support]=[...el.querySelectorAll('li > button')].map(button=>button.getBoundingClientRect());
        const [featureCard,firstCard,lastCard]=[...el.querySelectorAll('li')].map(card=>card.getBoundingClientRect());
        return {wide:el.clientWidth>700, spans:main.width>support[0].width*1.5 && main.height>support[0].height*1.4,
          supportStacked:support[0].y<support[1].y, supportBelow:main.bottom<=support[0].top,
          aligned:Math.abs(featureCard.top-firstCard.top)<=1&&Math.abs(featureCard.bottom-lastCard.bottom)<=1,
          captionsFit:[...el.querySelectorAll('li')].every(card=>card.querySelector('.tsugi-amv-discover-caption').getBoundingClientRect().bottom<=card.getBoundingClientRect().bottom+1),
          fits:el.scrollWidth<=el.clientWidth+1};
      });
      assert.ok(geometry.fits,`starter gallery fits at ${width}px`);
      assert.ok(geometry.wide ? geometry.spans && geometry.supportStacked : geometry.supportBelow,`featured starter has distinct geometry at ${width}px`);
      assert.ok(geometry.captionsFit,`starter captions stay inside their cards at ${width}px`);
      if(geometry.wide)assert.ok(geometry.aligned,`Still Here and Play share an exact bottom edge at ${width}px`);
      if(screenshotDir&&width===2048)await starter.screenshot({path:join(screenshotDir,'amv-starter-aligned.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    const failedThumbnail=starter.getByRole('button',{name:'Watch Still Here',exact:true});
    const loadedThumbnail=starter.getByRole('button',{name:'Watch In the Name of Love',exact:true});
    await failedThumbnail.scrollIntoViewIfNeeded();
    await loadedThumbnail.scrollIntoViewIfNeeded();
    await page.mouse.move(0,0);
    await failedThumbnail.and(starter.locator('[data-artwork-unavailable="true"]')).waitFor();
    await loadedThumbnail.locator('img').evaluate(img=>img.decode());
    assert.equal(await failedThumbnail.locator('img').evaluate(img=>getComputedStyle(img).visibility),'hidden');
    assert.equal(await failedThumbnail.locator('svg').evaluate(icon=>getComputedStyle(icon).opacity),'1','failed artwork keeps the fallback icon visible');
    assert.equal(await loadedThumbnail.getAttribute('data-artwork-unavailable'),null,'successful artwork never enters the fallback state');
    assert.equal(await loadedThumbnail.locator('img').evaluate(img=>getComputedStyle(img).visibility),'visible');
    assert.equal(await loadedThumbnail.locator('svg').evaluate(icon=>getComputedStyle(icon).opacity),'0','loaded artwork retains its existing resting appearance');
    assert.equal(await archive.locator('iframe').count(),0,'opening discovery never starts a player');
    assert.deepEqual(await page.evaluate(()=>window.__amvSearch.calls),[]);
    const amvMenu=page.getByRole('menu',{name:'Actions for Still Here'});
    await page.evaluate(()=>{window.open=(url,target,features)=>{window.__amvSearch.reference={url,target,features};return null;};});
    await starter.getByRole('button',{name:'More actions for Still Here',exact:true}).click();
    await amvMenu.waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'amv-menu-1440.png'),animations:'disabled'});
    await amvMenu.getByRole('menuitem',{name:'Look up anime on MyAnimeList',exact:true}).click();
    const mal=await page.evaluate(()=>window.__amvSearch.reference);
    assert.equal(new URL(mal.url).origin,'https://myanimelist.net');
    assert.match(new URL(mal.url).searchParams.get('q'),/Frieren/);
    assert.equal(mal.features,'noopener,noreferrer');
    await starter.getByRole('button',{name:'More actions for Still Here',exact:true}).click();
    await amvMenu.getByRole('menuitem',{name:'Find more edits for this anime',exact:true}).click();
    await page.waitForFunction(()=>document.activeElement?.type==='search');
    assert.match(await discover.getByRole('searchbox',{name:'Anime title'}).inputValue(),/Frieren/);
    assert.equal(await page.evaluate(()=>window.__amvSearch.calls.length),0,'opening a more-edits search does not issue another request');
    const still=starter.getByRole('button',{name:'Watch Still Here',exact:true});
    await still.click();
    const frame=discover.locator('iframe');
    assert.equal(await frame.getAttribute('src'),'https://www.youtube.com/embed/xkbP9sImVro');
    await frame.contentFrame().getByText('Official YouTube player fixture').waitFor();
    await page.keyboard.press('Escape');
    await frame.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Watch Still Here');
    const term=discover.getByRole('searchbox',{name:'Anime title'});
    assert.equal(await discover.getByText('YouTube Data API key',{exact:true}).count(),0);
    await term.fill('');
    await term.press('Enter');
    await discover.getByRole('alert').getByText('Enter an anime title to search YouTube.').waitFor();
    await term.fill('Frieren');
    await discover.getByRole('combobox',{name:'Search for'}).selectOption('edit');
    await page.evaluate(()=>{window.__amvSearch.hold=true;});
    await term.press('Enter');
    await discover.getByRole('status').getByText('Searching YouTube…').waitFor();
    await page.evaluate(()=>{window.__amvSearch.hold=false;window.__amvSearch.finish();});
    await discover.getByRole('heading',{name:'YouTube edits for Frieren'}).waitFor();
    assert.equal(await discover.getByRole('button',{name:'Save A new Frieren edit'}).count(),0,'search results do not advertise saving');
    const calls=await page.evaluate(()=>window.__amvSearch.calls);
    assert.equal(calls.length,1);
    assert.deepEqual({...calls[0],request:'request'},{type:'youtube-music-request',operation:'amv-search',request:'request',value:'edit:Frieren'});
    await discover.getByRole('button',{name:'Watch A new Frieren edit',exact:true}).click();
    assert.equal(await frame.getAttribute('src'),'https://www.youtube.com/embed/12345abcdef');
    await frame.contentFrame().getByText('Official YouTube player fixture').waitFor();
    await discover.getByRole('button',{name:'Close player'}).click();
    await frame.waitFor({state:'detached'});
    await page.evaluate(()=>{window.__amvSearch.unavailable=true;});
    await discover.getByRole('button',{name:'Search YouTube',exact:true}).click();
    await discover.getByRole('alert').getByText(/In-app search is unavailable/).waitFor();
    assert.equal(await discover.getByRole('link',{name:'Search on YouTube',exact:true}).getAttribute('href'),'https://www.youtube.com/results?search_query=Frieren%20edit');
    await term.fill('Different draft');
    await discover.getByRole('alert').getByText(/Frieren/).waitFor();
    assert.equal(await discover.getByRole('link',{name:'Search on YouTube',exact:true}).getAttribute('href'),'https://www.youtube.com/results?search_query=Frieren%20edit','failed lookup keeps the submitted query, not the next draft');
    await discover.getByRole('alert').getByText(/previous results below/).waitFor();
    await discover.getByRole('button',{name:'Back to starter selection'}).click();
    await still.waitFor();
    await page.evaluate(()=>{window.__amvSearch.unavailable=false;window.__amvSearch.empty=true;});
    await term.fill('No matches');
    await term.press('Enter');
    await discover.getByRole('status').getByText(/^No videos matched/).waitFor();
    await discover.getByRole('link',{name:'Search on YouTube',exact:true}).waitFor();
    await discover.getByRole('button',{name:'Back to starter selection'}).click();
    assert.deepEqual(mediaRequests,['https://www.youtube.com/embed/xkbP9sImVro','https://www.youtube.com/embed/12345abcdef'],'only explicitly selected videos open players');
    mediaRequests.length=0;
    const emptyArchive=archive.getByRole('region',{name:'No AMVs saved yet.'});
    const addLink=emptyArchive.getByRole('button',{name:'Add a YouTube link',exact:true});
    await addLink.click();
    await page.waitForFunction(()=>document.activeElement?.type==='url');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Add a YouTube link');
    if (screenshotDir) {
      for (const [width,height] of [[2048,1124],[1440,900],[1024,900],[390,900]]) {
        await page.setViewportSize({width,height});
        await archive.getByRole('heading',{name:'AMV archive',exact:true}).evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.screenshot({path:join(screenshotDir,`amv-screening-room-${width}.png`),animations:'disabled'});
      }
      await page.setViewportSize({width:1440,height:900});
    }
    await featuredStarter.getByRole('button',{name:'Save Still Here',exact:true}).click();
    await archive.getByRole('list',{name:'Saved AMVs'}).getByText('Still Here',{exact:true}).waitFor();
    await archive.getByRole('button',{name:'Remove saved video: Still Here',exact:true}).click();
    await emptyArchive.waitFor();
    const add = archive.getByRole('button', { name: 'Add video', exact: true });
    const youtube = archive.getByLabel('YouTube video link');
    await add.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.activeElement?.type === 'url');
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Add video');
    assert.equal(await add.evaluate(el => document.activeElement === el), true);

    async function save(item) {
      await add.click();
      await youtube.fill(item.url);
      await archive.getByLabel('Video title').fill(item.title);
      await archive.getByLabel('Creator').fill(item.creator);
      await archive.getByLabel('Anime (optional)').fill(item.anime);
      await archive.getByLabel('Song (optional)').fill(item.song);
      await archive.getByRole('button', { name: 'Save video', exact: true }).click();
    }
    const items = [
      { url: 'https://youtu.be/abcd1234XY1?si=discard', title: 'Afterimage', creator: 'Aoi', anime: 'Spirited Away', song: 'Moonlit Walk' },
      { url: 'https://youtu.be/abcd1234XY2', title: 'A cut in chrome', creator: 'Iori', anime: 'Ghost in the Shell', song: 'Night Signal' },
      { url: 'https://youtu.be/abcd1234XY3', title: 'Slow burn', creator: 'Aoi', anime: 'Cowboy Bebop', song: 'Night Signal' },
      { url: 'https://youtu.be/abcd1234XY4', title: 'A city on pause', creator: 'Mika', anime: 'Ghost in the Shell', song: 'Street Lights' },
      { url: 'https://youtu.be/abcd1234XY5', title: 'Blue hour in motion', creator: 'Akira', anime: 'Cowboy Bebop', song: 'Blue Minor' },
      { url: 'https://youtu.be/abcd1234XY6', title: 'Where the tide breaks', creator: 'Rin', anime: 'Spirited Away', song: 'Low Tide' },
      { url: 'https://youtu.be/abcd1234XY7', title: 'All the ways home', creator: 'Aoi', anime: 'Spirited Away', song: 'Last Light' },
    ];
    for (const item of items) await save(item);
    const selection = archive.getByRole('complementary', { name: 'The selection' });
    assert.equal(await selection.getByRole('button').count(), 3);
    await selection.getByRole('button', { name: /Blue hour in motion/ }).click();
    const featured = archive.getByRole('region', { name: 'Featured edit' });
    await featured.getByRole('heading', { name: 'Blue hour in motion' }).waitFor();
    await featured.locator('.tsugi-amv-archive-art[data-artwork-ready="true"]').waitFor();
    assert.equal(await featured.locator('img').evaluate(img=>img.complete && img.naturalWidth>0),true);
    assert.equal(await featured.locator('.tsugi-amv-archive-art > svg').evaluate(svg=>getComputedStyle(svg).visibility),'hidden');
    const source = featured.getByRole('link', { name: 'Open on YouTube: Blue hour in motion', exact: true });
    assert.equal(await source.getAttribute('href'), 'https://www.youtube.com/watch?v=abcd1234XY5');
    assert.equal(await source.getAttribute('target'), '_blank');
    assert.match(await source.getAttribute('rel') ?? '', /noreferrer/);
    await featured.getByRole('button', { name: 'Next featured edit' }).focus();
    await page.keyboard.press('Enter');
    await featured.getByRole('heading', { name: 'All the ways home' }).waitFor();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.tsugi-amv-feature-art img')).visibility==='hidden');
    assert.equal(await featured.locator('.tsugi-amv-archive-art > svg').evaluate(svg=>getComputedStyle(svg).visibility),'visible');
    assert.equal(await archive.getByRole('region', { name: 'In rotation' }).getByRole('listitem').count(), 4);
    for (const width of [1440, 1024, 768, 390]) {
      await page.setViewportSize({ width, height: width <= 768 ? 844 : 900 });
      await archive.getByRole('heading', { name: 'AMV archive' }).evaluate(el => el.scrollIntoView({ block: 'center' }));
      assert.ok(await archive.evaluate(el => el.scrollWidth <= el.clientWidth + 1), 'no archive overflow at ' + width);
      const reelAndFeature = await archive.locator('.tsugi-amv-feature-layout').evaluate(el => ({
        archiveWidth: el.clientWidth,
        columns: getComputedStyle(el).gridTemplateColumns.split(' ').length,
      }));
      assert.equal(reelAndFeature.columns, reelAndFeature.archiveWidth <= 710 ? 1 : 2);
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'amv-archive-' + width + '.png'), animations: 'disabled' });
    }
    const browse = archive.getByRole('region', { name: 'Find your cut' });
    const matches = browse.getByRole('list', { name: 'Matching AMVs' });
    await browse.getByLabel('Sort by').selectOption('title');
    assert.equal(await matches.getByRole('listitem').first().getByRole('link').getAttribute('aria-label'),'Open saved edit on YouTube: A city on pause');
    await browse.getByLabel('Sort by').selectOption('recent');
    assert.equal(await matches.getByRole('listitem').first().getByRole('link').getAttribute('aria-label'),'Open saved edit on YouTube: All the ways home');
    await archive.getByRole('searchbox',{name:'Search AMVs',exact:true}).fill('Moonlit Walk');
    await page.keyboard.press('Enter');
    assert.equal(await browse.getByRole('heading', { name: 'Find your cut' }).evaluate(el => document.activeElement === el), true);
    assert.equal(await matches.getByRole('listitem').count(), 1);
    await matches.getByRole('link', { name: /Afterimage/ }).waitFor();
    await browse.getByRole('button', { name: 'Clear filters' }).click();
    await browse.getByLabel('Filter by anime').selectOption({ label: 'Ghost in the Shell' });
    assert.equal(await matches.getByRole('listitem').count(), 2);
    await browse.getByRole('button', { name: 'Clear filters' }).click();
    await archive.getByRole('region', { name: 'From the soundtrack' }).getByRole('button', { name: /Night Signal/ }).click();
    assert.equal(await matches.getByRole('listitem').count(), 2);
    await browse.getByRole('button', { name: 'Clear filters' }).click();
    if (screenshotDir) {
      await page.setViewportSize({ width: 1440, height: 900 });
      await browse.getByRole('heading', { name: 'Find your cut' }).evaluate(el => el.scrollIntoView({ block: 'center' }));
      await page.screenshot({ path: join(screenshotDir, 'amv-archive-browse-1440.png'), animations: 'disabled' });
    }

    await page.setViewportSize({width:390,height:900});
    const longTitle='夜と光のアーカイブ '+ 'UnbrokenTitle'.repeat(10);
    await save({ ...items[0], url:'https://youtu.be/abcd1234XY8', title:longTitle });
    await featured.getByRole('heading',{name:longTitle,exact:true}).waitFor();
    const bounded=await featured.locator('.tsugi-amv-feature-copy h2').evaluate(el=>({height:el.clientHeight,line:parseFloat(getComputedStyle(el).lineHeight),title:el.title}));
    assert.ok(bounded.height<=bounded.line*3.25 && bounded.title===longTitle);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'amv-long-title-390.png'),animations:'disabled'});
    assert.ok(await featured.evaluate(el=>{
      const frame=el.getBoundingClientRect();
      return [...el.querySelectorAll('h2, p, a, button')].every(node=>{
        const box=node.getBoundingClientRect();
        return box.left>=frame.left-1&&box.right<=frame.right+1&&box.bottom<=frame.bottom+1;
      });
    }),'the featured title, metadata, and controls stay inside the frame');
    assert.ok(await archive.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'the long-title archive itself does not scroll horizontally');
    await archive.getByRole('button',{name:'Remove saved video: '+longTitle,exact:true}).click();
    await archive.getByRole('button',{name:'Remove saved video: '+longTitle,exact:true}).waitFor({state:'detached'});
    await page.setViewportSize({width:1440,height:900});

    await save({ ...items[0], url: 'https://www.youtube.com/watch?v=abcd1234XY1' });
    await archive.getByRole('alert').getByText('This video is already saved.').waitFor();
    await page.keyboard.press('Escape');
    await archive.getByRole('button', { name: 'Remove saved video: Afterimage' }).click();
    await archive.getByRole('status').getByText('Video removed.').waitFor();
    assert.equal(await archive.getByRole('list', { name: 'Saved AMVs' }).getByRole('listitem').count(), 6);

    await watch.getByRole('button', { name: 'Switch profile', exact: true }).click();
    await page.evaluate(()=>{
      window.aiostreamsApp.amvCatalogue=false;
      window.open=url=>{window.__amvSearch.external=String(url);return null;};
    });
    await enter('Other');
    await amvs.click();
    await archive.getByText('No AMVs saved yet.', { exact: true }).waitFor();
    await starter.getByRole('button',{name:'Watch Still Here',exact:true}).waitFor();
    await term.fill('Cowboy Bebop');
    await discover.getByRole('button',{name:'Search on YouTube',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__amvSearch.external),'https://www.youtube.com/results?search_query=Cowboy%20Bebop%20AMV');
    assert.equal(await page.evaluate(()=>window.__amvSearch.calls.length),3,'unsupported platforms only open the external search');
    await watch.getByRole('button', { name: 'Switch profile', exact: true }).click();
    await enter('Default');
    await amvs.click();
    assert.equal(await archive.getByRole('list', { name: 'Saved AMVs' }).getByRole('listitem').count(), 6);
    assert.deepEqual(mediaRequests, [], 'selecting, saving and browsing do not load YouTube');
    await archive.getByRole('list',{name:'Saved AMVs'}).getByRole('button',{name:'More actions for A cut in chrome',exact:true}).click();
    const savedMenu=page.getByRole('menu',{name:'Actions for A cut in chrome'});
    await savedMenu.getByRole('menuitem',{name:'Browse saved edits for this anime',exact:true}).click();
    // Radix close/focus handoff and the facet render are separate commits.
    // Wait for the scoped result, then verify the exact number of matches.
    await matches.getByRole('link',{name:/A cut in chrome/}).waitFor();
    await matches.getByRole('listitem').nth(1).waitFor();
    assert.equal(await matches.getByRole('listitem').count(),2);
    await matches.getByRole('link',{name:/A cut in chrome/}).click({button:'right'});
    await savedMenu.getByRole('menuitem',{name:'Find this anime in Watch',exact:true}).click();
    const watchAnimeSearch=watch.getByRole('searchbox',{name:'Search across addons',exact:true});
    await watchAnimeSearch.waitFor();
    assert.equal(await watchAnimeSearch.inputValue(),'Ghost in the Shell');
    assert.ok(await watch.getByRole('button',{name:'Anime Hub',exact:true}).evaluate(el=>el.getAttribute('aria-current')==='page'));
    await page.keyboard.press('Escape');
    await watch.getByRole('dialog',{name:'Search titles',exact:true}).waitFor({state:'hidden'});
    await amvs.click();
    await starter.getByRole('button',{name:'Watch Still Here',exact:true}).click();
    await frame.waitFor();
    await changeAmvs(false);
    await archive.waitFor({state:'detached'});
    assert.equal(await frame.count(),0,'disabling unmounts active playback');
    assert.equal(await amvs.count(),0);
    await nav.getByRole('button',{name:'Home',exact:true}).waitFor();
    assert.equal(await nav.getByRole('button',{name:'Home',exact:true}).getAttribute('aria-current'),'page','disabling returns the active AMV pane to Watch Home');

    await changeAmvs(true);
    await amvs.click();
    assert.equal(await archive.getByRole('list',{name:'Saved AMVs'}).getByRole('listitem').count(),6,'opting out does not delete saved videos');
    await watch.getByRole('button',{name:'Settings',exact:true}).click();
    await changeAmvs(false);
    await watch.getByRole('button',{name:'Back to streaming hub',exact:true}).click();
    assert.equal(await nav.getByRole('button',{name:'Home',exact:true}).getAttribute('aria-current'),'page','a stale Watch Settings return cannot re-open disabled AMVs');
    assert.equal(await archive.count(),0);

    await changeAmvs(true);
    // Persistence is observed through the restored controls, not unrelated artwork loads.
    await page.reload({waitUntil:'domcontentloaded'});
    if (!await watch.isVisible()) await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    await amvs.waitFor();
    const restored=await appSettings();
    assert.equal(await amvSetting(restored).isChecked(),true,'the preference survives application reload');
    await amvSetting(restored).uncheck();
    await restored.getByRole('button',{name:'Close',exact:true}).click();
    await page.reload({waitUntil:'domcontentloaded'});
    if (!await watch.isVisible()) await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    await nav.getByRole('button',{name:'Asian Drama',exact:true}).waitFor();
    assert.equal(await amvs.count(),0,'the disabled preference also survives application reload');
    assert.equal(await archive.count(),0);
    console.log('PASS: AMV opt-in, no prefetch, playback closes, stale return, reload and archive preservation.');
    console.log('PASS: Watch AMV archive preview/reel, keyboard, filters, source attribution, 4 widths and per-profile persistence.');
  } finally { await page.close(); }
}
