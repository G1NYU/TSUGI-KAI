import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
// Real Music settings UI with an in-process native-session fixture. No browser
// profile, provider cookie, live account, or external YouTube request is used.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

function installYouTubeSessionFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
  const fixture = window.__youtubeSessionFixture = { mode: 'anonymous', requests: [], quality:'best', qualityRequests:[], radioRequests: [], failNext: false };
  const host = window.aiostreamsApp, listeners = new Set();
  host.nativeMusicCrossfade = true;
  host.youtubeMusicQuality = true;
  host.musicFloating = true;
  fixture.floating = [];
  host.youtubeMusicPaging = true;
  const scopes = new Map();
  fixture.pageRequests = [];
  fixture.crossfadeMessages = [];
  const network = new EventTarget();
  Object.defineProperty(navigator, 'connection', { configurable: true, value: network });
  fixture.setNetworkHints = hints => {
    Object.assign(network, hints);
    network.dispatchEvent(new Event('change'));
  };
  fixture.emit = message => { for (const listener of listeners) listener(message); };
  fixture.progress = (position,status='playing') => fixture.emit({type:'music-audio-state',request:window.__readerFixture.nativeRequest,status,position,duration:180,error:null});
  const send = host.send.bind(host), subscribe = host.subscribe.bind(host);
  host.subscribe = listener => {
    listeners.add(listener);
    const remove = subscribe(listener);
    return () => { listeners.delete(listener); remove(); };
  };
  fixture.finishTrack=()=>{
    const request=window.__readerFixture.nativeRequest;
    for(const listener of listeners)listener({type:'music-audio-state',request,status:'ended',position:180,duration:180,error:null});
  };
  host.send = message => {
    if(message.type==='music-floating') { fixture.floating.push(message); queueMicrotask(()=>fixture.emit({type:'music-floating',value:message.value})); return; }
    if(message.type==='music-floating-state') { fixture.floating.push(message); return; }
    if (message.type==='music-audio-prefetch') { fixture.crossfadeMessages.push(message); return; }
    if(message.type==='youtube-music-request'&&['page-open','page-next','page-stop'].includes(message.operation)){
      const answer=(data,error=null)=>queueMicrotask(()=>{for(const listener of listeners)listener({type:'youtube-music-result',request:message.request,data,error});});
      fixture.pageRequests.push({operation:message.operation,value:message.value});
      const row=(id,title)=>({playlistPanelVideoRenderer:{videoId:id,title:{runs:[{text:title}]},longBylineText:{runs:[{text:'Radio artist'}]},lengthText:{runs:[{text:'3:00'}]},navigationEndpoint:{watchEndpoint:{videoId:id}}}});
      const collectionRow=(i)=>({musicResponsiveListItemRenderer:{playlistItemData:{videoId:'abcdefghij'+i.toString(36)},flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Collection track '+(i+1)}]}}}]}});
      if(message.operation==='page-open'){
        const [scope,kind,seed]=message.value.split('\n');
        if(!/^[a-f0-9-]{36}$/.test(scope)||!['radio','collection'].includes(kind))return answer(null,'Invalid scope');
        scopes.set(scope,{kind,seed});
        if(kind==='collection')return answer({more:true,contents:[{musicPlaylistShelfRenderer:{contents:Array.from({length:12},(_,i)=>collectionRow(i))}}]});
        fixture.radioRequests.push(seed);
        const panel={contents:[row(seed,'Current seed'),row('abcdefghijl','Radio fixture first'),row('abcdefghijm','Radio fixture second'),
          row('abcdefghijo','Radio fixture third'),row('abcdefghijp','Radio fixture fourth'),row('abcdefghijq','Radio fixture fifth')]};
        return answer({more:true,contents:{singleColumnMusicWatchNextResultsRenderer:{tabbedRenderer:{watchNextTabbedResultsRenderer:{tabs:[{tabRenderer:{content:{musicQueueRenderer:{content:{playlistPanelRenderer:panel}}}}}]}}}}});
      }
      if(message.operation==='page-stop'){scopes.delete(message.value);return answer({closed:true});}
      const scope=scopes.get(message.value);
      if(!scope)return answer(null,'Expired scope');
      scopes.delete(message.value);
      if(scope.kind==='collection')return answer({more:false,rows:[collectionRow(11),collectionRow(12),collectionRow(13)]});
      return answer({more:false,rows:[row(scope.seed,'Current seed'),row('abcdefghijl','Radio fixture first'),row('abcdefghijn','Radio fixture extended')]});
    }
    if (message.type==='youtube-music-request'&&message.operation==='quality') {
      fixture.qualityRequests.push(message.value);
      if (message.value==='best'||message.value==='balanced')fixture.quality=message.value;
      else if(message.value!=='status')throw Error('Unexpected YouTube quality');
      queueMicrotask(()=>fixture.emit({type:'youtube-music-result',request:message.request,data:{quality:fixture.quality},error:null}));
      return;
    }
    if (message.type !== 'youtube-music-request' || message.operation !== 'session') return send(message);
    fixture.requests.push({ operation: message.operation, value: message.value });
    let error = null;
    if (fixture.failNext) { error = 'Fixture native session unavailable'; fixture.failNext = false; }
    else if (message.value === 'anonymous' || message.value === 'firefox') fixture.mode = message.value;
    else if (message.value !== 'status') throw Error('Unexpected native session choice');
    queueMicrotask(() => { for (const listener of listeners) listener({ type: 'youtube-music-result', request: message.request, error,
      data: error ? null : { mode: fixture.mode, cookie: 'SYNTHETIC_PRIVATE_SENTINEL' } }); });
  };
}

export async function verifyYouTubeSessionBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 1000 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installYouTubeSessionFixture.toString()})();` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.waitFor();
    const requests = () => page.evaluate(() => window.__youtubeSessionFixture.requests);
    assert.deepEqual(await requests(), [], 'opening Music never reads a browser session');
    const settings = music.getByRole('dialog', { name: 'Music sources', exact: true });
    const open = async () => {
      await music.getByRole('button', { name: 'Music sources', exact: true }).click();
      await settings.getByRole('heading', { name: 'YouTube session', exact: true }).waitFor();
    };
    const anonymous = () => settings.getByText('Anonymous access. No browser session is used.', { exact: true });
    const selected = () => settings.getByText('Firefox session selected for this app session.', { exact: true });
    const useFirefox = () => settings.getByRole('button', { name: 'Use Firefox for this session', exact: true });
    const stopFirefox = () => settings.getByRole('button', { name: 'Stop using Firefox session', exact: true });

    await open();
    await anonymous().waitFor();
    assert.ok(await settings.locator('#music-source-heading').evaluate(node=>
      !!(node.compareDocumentPosition(document.getElementById('youtube-session-heading')) & Node.DOCUMENT_POSITION_FOLLOWING)),
    'the initial connection action precedes optional YouTube troubleshooting');
    assert.equal(await settings.getByLabel('Eclipse addon manifest URL',{exact:true}).count(),1);
    assert.ok((await requests()).length > 0);
    assert.ok((await requests()).every(request => request.operation === 'session' && request.value === 'status'), 'opening settings asks only for the native mode, including React development remounts');
    assert.equal(await settings.getByRole('link', { name: 'Open YouTube', exact: true }).getAttribute('href'), 'https://www.youtube.com/');
    await useFirefox().focus(); await page.keyboard.press('Enter');
    await selected().waitFor();
    assert.equal((await requests()).at(-1).value, 'firefox');
    assert.equal((await requests()).filter(request => request.value !== 'status').length, 1);
    assert.equal((await settings.innerText()).includes('SYNTHETIC_PRIVATE_SENTINEL'), false);
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    await open(); await selected().waitFor();
    assert.equal((await requests()).at(-1).value, 'status', 'reopening reads the native choice without re-enabling access');

    await page.evaluate(() => { window.__youtubeSessionFixture.failNext = true; });
    await stopFirefox().click();
    await settings.getByRole('alert').getByText('Could not change the YouTube session. Check its status before retrying playback.', { exact: true }).waitFor();
    await selected().waitFor();
    await settings.getByRole('button', { name: 'Check session again', exact: true }).click();
    await selected().waitFor();
    assert.equal(await settings.getByRole('alert').count(), 0);
    await stopFirefox().click(); await anonymous().waitFor();

    await page.setViewportSize({ width: 390, height: 844 });
    await useFirefox().scrollIntoViewIfNeeded();
    assert.equal(await settings.evaluate(element => element.scrollWidth <= element.clientWidth + 1), true, 'the session controls fit the narrow sources sheet');
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'youtube-session-mobile.png'), animations: 'disabled' });
    }
    await useFirefox().click(); await selected().waitFor();
    const stored = await page.evaluate(() => JSON.stringify({ ...localStorage }));
    assert.equal(/firefox|SYNTHETIC_PRIVATE_SENTINEL|youtube.session/i.test(stored), false, 'native session selection and private reply fields are not persisted in browser storage');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await music.waitFor(); await open(); await anonymous().waitFor();
    assert.ok((await requests()).length > 0);
    assert.ok((await requests()).every(request => request.value === 'status'), 'a fresh native-process fixture defaults to anonymous even with prior app storage');
    // Real player/queue UI against the native transport and watch-queue fixtures.
    await page.setViewportSize({width:1440,height:1000});
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    await music.getByRole('button',{name:'Connect YouTube Music',exact:true}).click();
    await open();
    const cache = settings.getByRole('checkbox',{name:'Keep recent audio in memory for this session'});
    await cache.waitFor();
    await page.waitForFunction(()=>{const input=document.querySelector('[aria-labelledby="recent-audio-heading"] input');return !!input&&!input.disabled;});
    assert.equal(await cache.isChecked(),false,'recent audio defaults off');
    const cacheActions=()=>page.evaluate(()=>window.__readerFixture.musicMetadataRequests.filter(m=>m.operation==='cache').map(m=>m.value));
    assert.ok((await cacheActions()).every(action=>action==='status'),'opening settings never enables caching');
    await cache.check();
    await page.waitForFunction(()=>window.__readerFixture.recentAudioEnabled===true);
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await open();
    await page.waitForFunction(()=>document.querySelector('[aria-labelledby="recent-audio-heading"] input')?.checked===true);
    await cache.uncheck();
    await page.waitForFunction(()=>window.__readerFixture.recentAudioEnabled===false);
    assert.deepEqual((await cacheActions()).filter(action=>action!=='status'),['enable','disable']);
    assert.equal(await page.evaluate(()=>JSON.stringify({...localStorage}).includes('recentAudioEnabled')),false);
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    const search=music.getByRole('textbox',{name:'Search music',exact:true});
    const filters=music.getByRole('group',{name:'YouTube Music search filters'});
    await search.fill('Top fixture');await search.press('Enter');
    const top=music.locator('[data-ui="music-top-result"]');
    await top.getByRole('button',{name:/Native fixture track/}).waitFor();
    assert.equal(await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).count(),1,'promoted track not duplicated');
    await filters.getByRole('button',{name:'Videos',exact:true}).click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture video'}).waitFor();
    assert.equal(await top.count(),0);
    assert.equal(await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).count(),0);
    assert.equal(await filters.getByRole('button',{name:'Videos',exact:true}).getAttribute('aria-pressed'),'true');
    await filters.getByRole('button',{name:'Playlists',exact:true}).click();
    await music.getByRole('button',{name:/Fixture playlist/}).waitFor();
    assert.equal(await music.locator('[data-ui="music-track-row"]').count(),0);
    await filters.getByRole('button',{name:'Albums',exact:true}).click();
    await music.getByRole('button',{name:/Fixture album/}).waitFor();
    assert.equal(await music.getByRole('button',{name:/Fixture playlist/}).count(),0);
    await filters.getByRole('button',{name:'Artists',exact:true}).click();
    await music.getByRole('button',{name:/Fixture artist/}).waitFor();
    assert.equal(await music.getByRole('button',{name:/Fixture album/}).count(),0);
    await filters.getByRole('button',{name:'Songs',exact:true}).click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'}).waitFor();
    assert.equal(await music.getByRole('button',{name:/Fixture playlist/}).count(),0);
    const calls=await page.evaluate(()=>window.__readerFixture.musicMetadataRequests.filter(m=>m.operation==='search-by').map(m=>m.value));
    assert.deepEqual(calls,['videos\nTop fixture','playlists\nTop fixture','albums\nTop fixture','artists\nTop fixture','songs\nTop fixture']);
    await filters.getByRole('button',{name:'All',exact:true}).click();
    await top.getByRole('button',{name:/Native fixture track/}).waitFor();
    await page.setViewportSize({width:440,height:900});
    assert.ok(await filters.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'search filters wrap at narrow width');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'youtube-search-filters-narrow.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:1000});
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'youtube-search-filters-desktop.png'),animations:'disabled'});
    console.log('PASS: typed YouTube filters request native categories, preserve exact top-result identity, and wrap on narrow screens.');
    await search.fill('fixture');await search.press('Enter');
    const seed=music.locator('[data-ui="music-track-row"]').filter({hasText:'Native fixture track'});
    await seed.click();
    const loads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').map(m=>m.url));
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-load'));
    const beforeQuality=await loads();
    const quality=settings.getByRole('group',{name:'YouTube audio quality',exact:true});
    const best=quality.getByRole('button',{name:'Best available',exact:true});
    const balanced=quality.getByRole('button',{name:'Balanced',exact:true});
    await open();
    await quality.getByRole("button",{name:"Best available",exact:true,pressed:true}).waitFor();
    assert.equal(await best.getAttribute('aria-pressed'),'true','Best available is the default');
    await balanced.click();
    await page.waitForFunction(()=>window.__youtubeSessionFixture.quality==='balanced');
    await quality.getByRole('button',{name:'Balanced',exact:true,pressed:true}).waitFor();
    assert.deepEqual(await loads(),beforeQuality,'changing the next track quality never reloads the current song');
    assert.deepEqual(await page.evaluate(()=>window.__youtubeSessionFixture.qualityRequests.filter(x=>x!=='status')),['balanced']);
    for(const [width,height] of [[2560,1440],[390,844]]){
      await page.setViewportSize({width,height});
      await quality.scrollIntoViewIfNeeded();
      const bounds=await settings.evaluate(node=>{
        const left=node.getBoundingClientRect().left;
        const right=node.getBoundingClientRect().right;
        const group=node.querySelector('[role="group"][aria-labelledby="youtube-quality-heading"]').getBoundingClientRect();
        const close=node.querySelector('button[aria-label="Close"]').getBoundingClientRect();
        return {left:group.left-left,right:right-group.right,close:right-close.right,overflow:node.scrollWidth-node.clientWidth};
      });
      assert.ok(bounds.left>=23&&Math.abs(bounds.left-bounds.right)<=1&&bounds.close>=(width===390?14:23)&&bounds.overflow<=1,JSON.stringify(bounds));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'youtube-quality-'+width+'.png'),animations:'disabled'});
    }
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await open();
    await quality.getByRole("button",{name:"Balanced",exact:true,pressed:true}).waitFor();
    await best.focus(); await page.keyboard.press("Enter");
    await page.waitForFunction(()=>window.__youtubeSessionFixture.quality==='best');
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await page.setViewportSize({width:1440,height:1000});
    console.log('PASS: YouTube quality retains the native choice, keeps playback and fits desktop/compact.');

    const floating=music.getByRole('button',{name:'Floating player',exact:true});
    await floating.click();
    await page.waitForFunction(()=>window.__youtubeSessionFixture.floating.some(m=>m.type==='music-floating-state'&&m.snapshot.available&&!m.snapshot.loading));
    const floatingState=()=>page.evaluate(()=>window.__youtubeSessionFixture.floating.filter(m=>m.type==='music-floating-state').at(-1).snapshot);
    const current=await floatingState();
    assert.equal(current.transportTheme,'inkline','the detached snapshot receives the current default');
    assert.match(current.transportAccent,/^#[a-f0-9]{6}$/i,'default Inkline follows the app accent');
    const beforeFloating=await loads();
    await openWorkspacePlayerSettings(music);
    const playerSettings=music.getByRole('dialog',{name:'Music settings',exact:true});
    await playerSettings.getByLabel('Seek bar color',{exact:true}).fill('#33c1dd');
    await page.waitForFunction(()=>window.__youtubeSessionFixture.floating.filter(m=>m.type==='music-floating-state').at(-1)?.snapshot.seekColor==='#33c1dd');
    await playerSettings.getByRole('button',{name:'Reset to theme'}).click();
    await page.waitForFunction(()=>window.__youtubeSessionFixture.floating.filter(m=>m.type==='music-floating-state').at(-1)?.snapshot.seekColor===undefined);
    await playerSettings.getByRole('button',{name:'Close',exact:true}).click();
    assert.deepEqual(await loads(),beforeFloating,'seek-color changes do not replace the detached player’s audio owner');
    const emitFloating=message=>page.evaluate(message=>window.__youtubeSessionFixture.emit(message),message);
    await emitFloating({type:'music-floating-command',epoch:current.epoch+1,command:{action:'next'}});
    assert.deepEqual(await loads(),beforeFloating,'stale floating command cannot advance the main queue');
    await emitFloating({type:'music-floating-command',epoch:current.epoch,command:{action:'toggle'}});
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Play',exact:true}).waitFor();
    await emitFloating({type:'music-floating-command',epoch:current.epoch,command:{action:'toggle'}});
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Pause',exact:true}).waitFor();
    assert.deepEqual(await loads(),beforeFloating,'detached controls reuse the existing audio load');
    await floating.click();
    await page.waitForFunction(()=>window.__youtubeSessionFixture.floating.at(-1)?.value===false);
    assert.deepEqual(await loads(),beforeFloating,'closing detached controls does not restart playback');
    const rail=music.locator('[data-ui="tsugi-desktop-rail"]');
    await rail.getByRole('button',{name:'Discover',exact:true}).click();
    const suggestions=music.locator('[data-ui="music-suggestions"]');
    await suggestions.getByText('Radio fixture first',{exact:true}).waitFor();
    assert.equal(await suggestions.getByText('Current seed',{exact:true}).count(),0);
    const pageRequests=()=>page.evaluate(()=>window.__youtubeSessionFixture.pageRequests);
    assert.equal((await pageRequests()).filter(request=>request.operation==='page-next').length,0,'radio does not eagerly request continuation');
    const radioTracks=suggestions.locator('.oto-radio-row');
    const showAll=suggestions.getByRole('button',{name:'Show all tracks',exact:true});
    const showFewer=suggestions.getByRole('button',{name:'Show fewer tracks',exact:true});
    assert.equal(await radioTracks.count(),3,'Track radio opens to only three tracks');
    assert.equal(await showAll.getAttribute('aria-expanded'),'false');
    const radioListId=await showAll.getAttribute('aria-controls');
    assert.equal(await suggestions.locator('.oto-radio-list').getAttribute('id'),radioListId);
    const loadsBeforeDisclosure=await loads();
    await showAll.focus();
    await page.keyboard.press('Enter');
    assert.equal(await radioTracks.count(),5,'expanding shows every loaded track');
    assert.equal(await showFewer.getAttribute('aria-expanded'),'true');
    assert.equal(await showFewer.evaluate(button=>button===document.activeElement),true,'the disclosure keeps focus');
    await page.keyboard.press('Space');
    assert.equal(await radioTracks.count(),3,'collapsing returns to the same three tracks');
    assert.equal(await showAll.getAttribute('aria-expanded'),'false');
    assert.deepEqual(await loads(),loadsBeforeDisclosure,'opening the preview does not restart playback');
    assert.equal((await pageRequests()).filter(request=>request.operation==='page-next').length,0,'opening the preview does not fetch another page');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-track-radio-collapsed.png'),animations:'disabled'});
    await showAll.click();
    await suggestions.getByRole('button',{name:'Load more radio',exact:true}).click();
    await suggestions.getByText('Radio fixture extended',{exact:true}).waitFor();
    // Radio is an interactive single-column track list. Recent stays a grid.
    const recentGrid=music.locator('section[aria-label="Recently played"] .tsugi-recent-music-grid');
    await recentGrid.locator('.tsugi-recent-music-card').first().waitFor();
    const discoverViewport=page.viewportSize();
    for(const [width,columns,artSize] of [[1440,3,56],[1100,2,56],[440,1,48]]){
      await page.setViewportSize({width,height:900});
      await page.mouse.move(0,0);
      await page.evaluate(()=>document.activeElement?.blur?.());
      for(const grid of [recentGrid]){
        const geometry=await grid.evaluate(node=>{
          const style=getComputedStyle(node),rows=[...node.querySelectorAll(':scope > .tsugi-recent-music-card')];
          return {columns:style.gridTemplateColumns.split(' ').length,overflow:node.scrollWidth-node.clientWidth,rows:rows.map(row=>{
            const computed=getComputedStyle(row),cover=row.querySelector('.tsugi-discovery-cover'),icon=row.querySelector(':scope > svg'),title=row.querySelector('.text-sm'),artist=row.querySelector('.text-xs'),rule=getComputedStyle(row,'::after');
            return {background:computed.backgroundColor,height:row.getBoundingClientRect().height,art:cover?.getBoundingClientRect().width,icon:icon&&getComputedStyle(icon).backgroundColor,title:title&&getComputedStyle(title).fontSize,artist:artist&&getComputedStyle(artist).fontSize,rule:rule.content,rulePointer:rule.pointerEvents,ruleHeight:rule.height};
          })};
        });
        assert.equal(geometry.columns,columns);
        assert.ok(geometry.rows.length&&geometry.overflow<=1,'Discover track grid fits the viewport');
        assert.ok(geometry.rows.every((row,index)=>row.background==='rgba(0, 0, 0, 0)'&&row.icon==='rgba(0, 0, 0, 0)'&&row.height>=63&&Math.abs(row.art-artSize)<=1&&row.title==='14px'&&(!row.artist||row.artist==='12px')&&(index+columns<geometry.rows.length?row.rule!=='none'&&row.ruleHeight==='1px'&&row.rulePointer==='none':row.rule==='none')),JSON.stringify(geometry));
      }
    }
    await page.setViewportSize(discoverViewport);
    const radioHeading=suggestions.getByRole('heading',{name:'Track radio',exact:true});
    await radioHeading.waitFor();
    assert.ok(await suggestions.evaluate(node=>!!(node.compareDocumentPosition(node.closest('.tsugi-discovery-workspace').querySelector('.oto-discover-entry'))&Node.DOCUMENT_POSITION_FOLLOWING)),
      'Track radio precedes the Discover shelf');
    const radioRow=suggestions.locator('.oto-radio-play').first(), radioList=suggestions.locator('.oto-radio-list');
    const verifyRadioLayout=async width=>{
      await page.setViewportSize({width,height:900});
      const geometry=await radioList.evaluate(node=>{
        const boxes=[...node.querySelectorAll('.oto-radio-row')].map(row=>{
          const button=row.querySelector('.oto-radio-play'),more=row.querySelector('.oto-radio-more');
          const a=button.getBoundingClientRect(),b=more.getBoundingClientRect();
          return {left:a.left,right:a.right,top:a.top,moreLeft:b.left,moreRight:b.right,moreHeight:b.height};
        });
        return {overflow:node.scrollWidth-node.clientWidth,boxes};
      });
      assert.ok(geometry.boxes.length>1&&geometry.overflow<=1,JSON.stringify(geometry));
      assert.ok(geometry.boxes.every((row,i,rows)=>row.right<=row.moreLeft+.5&&row.moreRight<=width&&row.moreHeight>=44&&
        (!i||row.left===rows[0].left&&row.top>rows[i-1].top)),JSON.stringify(geometry));
    };
    for(const width of [1440,768,480]) await verifyRadioLayout(width);
    await page.setViewportSize(discoverViewport);
    assert.equal(await radioRow.locator('.oto-radio-duration').textContent(),'3:00');
    const context=suggestions.getByRole('button',{name:'More actions for Radio fixture first',exact:true});
    assert.equal(await context.count(),1,await suggestions.ariaSnapshot());
    await context.press('Enter');
    await page.getByRole('menuitem',{name:'Add to queue',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('menuitem',{name:'Add to queue',exact:true}).waitFor({state:'hidden'});
    // Programmatic focus after pointer input need not match :focus-visible.
    // Exercise real keyboard navigation, not a pointer-mode focus assertion.
    for(const row of [radioRow,recentGrid.locator('.tsugi-recent-music-card').first()]){
      await row.focus();
      await page.keyboard.press('Tab');
      assert.equal(await row.evaluate(node=>document.activeElement===node),false,'Tab moves past the track row');
      await page.keyboard.press('Shift+Tab');
      assert.deepEqual(await row.evaluate(node=>{
        const style=getComputedStyle(node);
        return {focused:document.activeElement===node,visible:node.matches(':focus-visible'),width:style.outlineWidth,style:style.outlineStyle,offset:style.outlineOffset};
      }),{focused:true,visible:true,width:'2px',style:'solid',offset:'-2px'},'Discover retains visible keyboard focus');
    }
    await page.evaluate(()=>document.activeElement?.blur?.());
    await radioRow.hover();
    await page.waitForFunction(()=>getComputedStyle(document.querySelector('.oto-radio-play-overlay')).opacity==='1');
    assert.notEqual(await radioRow.evaluate(node=>getComputedStyle(node.closest('.oto-radio-row')).backgroundColor),'rgba(0, 0, 0, 0)');
    await page.mouse.move(0,0);
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'music-discover-flat-rows.png'),animations:'disabled'});
    console.log('PASS: Track radio is an aligned single column with duration, keyboard menus, and cover play overlay. Recent rows keep their existing grid.');
    assert.equal(await suggestions.getByText('Radio fixture first',{exact:true}).count(),1);
    assert.equal(await suggestions.getByText('Current seed',{exact:true}).count(),0);
    const automix=music.getByRole('region',{name:'Featured music',exact:true}).getByRole('button',{name:'Automix',exact:true});
    assert.equal(await automix.getAttribute('aria-pressed'),'false');
    const before=await loads();
    await page.evaluate(()=>window.__youtubeSessionFixture.finishTrack());
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Play',exact:true}).waitFor();
    assert.deepEqual(await loads(),before,'radio does not continue without opt-in');
    await rail.getByRole('button',{name:'Search',exact:true}).click();
    await seed.click();
    await page.waitForFunction(n=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===n,before.length+1);
    await rail.getByRole('button',{name:'Discover',exact:true}).click();
    await suggestions.getByText('Radio fixture first',{exact:true}).waitFor();
    await automix.click();
    assert.equal(await automix.getAttribute('aria-pressed'),'true');
    await rail.getByRole('button',{name:'Search',exact:true}).click();
    await music.locator('.tsugi-search-track-line').filter({hasText:'Native fixture track'}).getByRole('button',{name:'Queue actions',exact:true}).click();
    await page.getByRole('menuitem',{name:'Play next',exact:true}).click();
    await rail.getByRole('button',{name:'Discover',exact:true}).click();
    await suggestions.getByText('Radio fixture first',{exact:true}).waitFor();
    await page.evaluate(()=>window.__youtubeSessionFixture.finishTrack());
    await page.waitForFunction(n=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===n,before.length+2);
    assert.equal((await loads()).at(-1),'https://www.youtube.com/watch?v=abcdefghijk','explicit next beats radio');
    await suggestions.getByText('Radio fixture first',{exact:true}).waitFor();
    await page.evaluate(()=>window.__youtubeSessionFixture.finishTrack());
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-load'&&m.url==='https://www.youtube.com/watch?v=abcdefghijl'));
    assert.equal((await loads()).at(-1),'https://www.youtube.com/watch?v=abcdefghijl');
    await music.locator('[data-ui="mini-queue"] summary').click();
    await music.locator('[data-ui="mini-queue"]').getByText('Radio fixture second',{exact:true}).waitFor();
    assert.ok((await page.evaluate(()=>window.__youtubeSessionFixture.radioRequests)).every(id=>['abcdefghijk','abcdefghijl'].includes(id)));
    await music.locator('[data-ui="mini-queue"]').getByRole('button',{name:'Clear upcoming',exact:true}).click();
    assert.equal(await automix.getAttribute('aria-pressed'),'false','clear upcoming also stops automatic refill');

    const oldQueue=music.locator('[data-ui="mini-queue"]');
    if(await oldQueue.getAttribute('open')!==null) await oldQueue.locator('summary').click();
    // Build an exact deterministic queue from a real collection. The fixture
    // models native messages only; actual decoder overlap is tested in Rust.
    await rail.getByRole('button',{name:'Search',exact:true}).click();
    await search.fill('fixture'); await search.press('Enter');
    await music.getByRole('button',{name:/Fixture playlist/}).click();
    const collection=music.getByRole('region',{name:'Music collection',exact:true});
    await collection.getByRole('button',{name:'Load more tracks',exact:true}).waitFor();
    await collection.getByRole('button',{name:'Load more tracks',exact:true}).click();
    await collection.getByText('Collection track 14',{exact:true}).waitFor();
    assert.equal(await collection.locator('.tsugi-remote-track-play').count(),14,'only unique collection tracks are appended');
    assert.equal(await collection.getByRole('button',{name:'Load more tracks',exact:true}).count(),0);
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'youtube-collection-pagination.png'),animations:'disabled'});
    const countNext = () => page.evaluate(() => window.__youtubeSessionFixture.pageRequests.filter(row => row.operation === 'page-next').length);
    const beforeReturn = await countNext();
    await rail.getByRole('button', { name: 'Library', exact: true }).click();
    await collection.waitFor({ state: 'detached' });
    await music.getByRole('navigation', { name: 'Music location' }).getByRole('button', { name: 'Previous music view', exact: true }).click();
    await collection.getByText('Collection track 14', { exact: true }).waitFor();
    assert.equal(await collection.locator('.tsugi-remote-track-play').count(), 14);
    assert.equal(await countNext(), beforeReturn, 'history restores loaded playlist tracks without replaying continuation');
    await collection.locator('.tsugi-remote-track-play .tsugi-track-play-target').first().click({position:{x:10,y:15}});
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Pause',exact:true}).waitFor();
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(3));
    await page.waitForFunction(()=>window.__youtubeSessionFixture.crossfadeMessages.some(m=>m.url==='https://www.youtube.com/watch?v=abcdefghij1'&&m.crossfadeSeconds===0));
    console.log('PASS: deterministic native YouTube next-track intent is sent after three seconds, not only in the final minute.');
    const prefetchCount=()=>page.evaluate(()=>window.__youtubeSessionFixture.crossfadeMessages.length);
    let count=await prefetchCount();
    await page.evaluate(()=>window.__youtubeSessionFixture.setNetworkHints({saveData:true}));
    await page.waitForFunction(count=>{
      const messages=window.__youtubeSessionFixture.crossfadeMessages;
      return messages.length===count+1&&messages.at(-1).url===null;
    },count);
    const beforeConstrainedNext=await loads();
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Next track',exact:true}).click();
    await page.waitForFunction(n=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===n,beforeConstrainedNext.length+1);
    assert.equal((await loads()).at(-1),'https://www.youtube.com/watch?v=abcdefghij1','manual Next does not require network lookahead');
    await collection.locator('.tsugi-remote-track-play .tsugi-track-play-target').first().click({position:{x:10,y:15}});
    await music.locator('.tsugi-mini-player').getByRole('button',{name:'Pause',exact:true}).waitFor();
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(3));
    count=await prefetchCount();
    await page.evaluate(()=>window.__youtubeSessionFixture.setNetworkHints({saveData:false,effectiveType:'4g'}));
    await page.waitForFunction(count=>{
      const messages=window.__youtubeSessionFixture.crossfadeMessages;
      return messages.length===count+1&&messages.at(-1).url==='https://www.youtube.com/watch?v=abcdefghij1';
    },count);
    console.log('PASS: data saver revokes active prefetch, manual Next still starts, and normal data mode rearms the exact queue target.');
    const crossfadeSettings=music.getByRole('dialog',{name:'Music settings',exact:true});
    const openCrossfade=async()=>{
      await openWorkspacePlayerSettings(music);
      await crossfadeSettings.getByRole('slider',{name:'Crossfade duration'}).waitFor();
    };
    const closeCrossfade=()=>crossfadeSettings.getByRole('button',{name:'Close',exact:true}).click();
    await openCrossfade();
    const seconds=crossfadeSettings.getByRole('slider',{name:'Crossfade duration'});
    const knob=crossfadeSettings.locator('.tsugi-crossfade-knob');
    await knob.scrollIntoViewIfNeeded();
    assert.equal(await seconds.inputValue(),'0','crossfade is off by default');
    assert.equal(await seconds.getAttribute('aria-valuetext'),'Off');
    await knob.hover();
    await page.mouse.wheel(0,-120);
    assert.equal(await seconds.inputValue(),'0','scrolling past an unfocused knob does not change the setting');
    await knob.scrollIntoViewIfNeeded();
    await seconds.press('End');
    assert.equal(await seconds.getAttribute('aria-valuetext'),'8 seconds');
    await seconds.press('ArrowLeft');
    assert.equal(await seconds.getAttribute('aria-valuetext'),'5 seconds');
    await seconds.press('Home');
    assert.equal(await seconds.inputValue(),'0');
    assert.equal(await knob.locator('.tsugi-crossfade-cap').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');

    await page.emulateMedia({reducedMotion:'no-preference'});
    assert.notEqual(await knob.locator('.tsugi-crossfade-cap').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
    const dialBox=await knob.boundingBox();
    const cx=dialBox.x+dialBox.width/2, cy=dialBox.y+dialBox.height/2;
    await page.mouse.move(cx-22,cy);
    await page.mouse.down();
    await page.mouse.move(cx-15,cy-16,{steps:5});
    await page.mouse.move(cx,cy-22,{steps:5});
    await page.mouse.up();
    assert.equal(await seconds.getAttribute('aria-valuetext'),'3 seconds','clockwise drag lands on the next real detent');
    assert.equal(await knob.locator('[data-active="true"]').count(),5);
    assert.ok(await seconds.evaluate(input=>input===document.activeElement));
    await page.mouse.wheel(0,-120);
    await page.waitForFunction(()=>document.querySelector('[data-ui="crossfade-detent"] input')?.value==='2');
    await seconds.press('ArrowLeft');
    assert.equal(await seconds.inputValue(),'1');
    if(screenshotDir) {
      for (const [width,height] of [[2560,1440],[440,850]]) {
        await page.setViewportSize({width,height});
        await knob.scrollIntoViewIfNeeded();
        const layout=await knob.evaluate(node=>{
          const rect=node.getBoundingClientRect(), panel=node.closest('.tsugi-player-preferences').getBoundingClientRect();
          return {size:rect.width,left:rect.left-panel.left,right:panel.right-rect.right,onscreen:rect.right<=innerWidth};
        });
        assert.ok(layout.size>=44&&layout.left>=12&&layout.right>=12&&layout.onscreen,JSON.stringify(layout));
        await page.screenshot({path:join(screenshotDir,`music-crossfade-knob-${width}.png`),animations:'disabled'});
      }
      await page.setViewportSize({width:1440,height:1000});
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await closeCrossfade();
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(177));
    const arm = async (after=0) => {
      await page.waitForFunction(epoch=>window.__youtubeSessionFixture.crossfadeMessages.some(m=>m.crossfadeSeconds===3&&m.fadeEpoch>epoch),after);
      return page.evaluate(()=>window.__youtubeSessionFixture.crossfadeMessages.filter(m=>m.crossfadeSeconds===3).at(-1));
    };
    const firstOffer=await arm();
    assert.equal(firstOffer.url,'https://www.youtube.com/watch?v=abcdefghij1');
    const beforeFade=await loads();
    const event=offer=>({type:'music-audio-crossfade-ready',request:offer.request,url:offer.url,seconds:offer.crossfadeSeconds,epoch:offer.fadeEpoch});
    const sendOffer=offer=>page.evaluate(message=>window.__youtubeSessionFixture.emit(message),offer);
    await sendOffer({...event(firstOffer),epoch:firstOffer.fadeEpoch+1});
    await sendOffer({...event(firstOffer),url:'https://www.youtube.com/watch?v=abcdefghij2'});
    assert.deepEqual(await loads(),beforeFade,'wrong epoch and wrong track do not advance');
    const mini=music.locator('.tsugi-mini-player');
    await mini.getByRole('button',{name:'Pause',exact:true}).click();
    await mini.getByRole('button',{name:'Play',exact:true}).waitFor();
    await sendOffer(event(firstOffer));
    assert.deepEqual(await loads(),beforeFade,'pause synchronously revokes an outstanding offer');
    await mini.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(177));
    const resumedOffer=await arm(firstOffer.fadeEpoch);
    await mini.getByRole('slider',{name:'Seek position',exact:true}).fill('30');
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(30));
    await sendOffer(event(resumedOffer));
    assert.deepEqual(await loads(),beforeFade,'seek revokes the old offer');
    await page.evaluate(()=>window.__youtubeSessionFixture.progress(177));
    const seekOffer=await arm(resumedOffer.fadeEpoch);
    await openCrossfade();
    await seconds.press('Home');
    await closeCrossfade();
    await sendOffer(event(seekOffer));
    assert.deepEqual(await loads(),beforeFade,'turning off revokes a queued offer');
    await openCrossfade(); await seconds.press('Home'); await seconds.press('ArrowRight'); await closeCrossfade();
    const secondOffer=await arm(seekOffer.fadeEpoch);
    assert.ok(secondOffer.fadeEpoch>seekOffer.fadeEpoch);
    await sendOffer(event(firstOffer));
    assert.deepEqual(await loads(),beforeFade,'stale offer cannot be reused after rearming');
    await collection.locator('.tsugi-music-detail-track').filter({hasText:'Collection track 3'}).getByRole('button',{name:'Queue actions',exact:true}).click();
    await page.getByRole('menuitem',{name:'Play next',exact:true}).click();
    const priorityOffer=await arm(secondOffer.fadeEpoch);
    assert.equal(priorityOffer.url,'https://www.youtube.com/watch?v=abcdefghij2','manual Play next changes the exact offered target');
    await sendOffer(event(secondOffer));
    assert.deepEqual(await loads(),beforeFade,'queue edit revokes the old offer');
    await sendOffer(event(priorityOffer));
    await page.waitForFunction(n=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===n,beforeFade.length+1);
    const handoff=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').at(-1));
    assert.equal(handoff.url,priorityOffer.url);
    assert.equal(handoff.fadeFrom,priorityOffer.request);
    assert.equal(handoff.fadeEpoch,priorityOffer.fadeEpoch);
    assert.equal(await page.evaluate(request=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-control'&&m.request===request&&['advance','stop'].includes(m.action)),secondOffer.request),false,'outgoing decoder was not stopped before adoption');
    await sendOffer(event(priorityOffer));
    await sendOffer({type:'music-audio-state',request:priorityOffer.request,status:'ended',position:180,duration:180,error:null});
    await collection.locator('.tsugi-remote-track-play[aria-current="true"]').filter({hasText:'Collection track 3'}).waitFor();
    assert.equal((await loads()).length,beforeFade.length+1,'duplicate offers and stale EOF cannot advance twice');
    await openCrossfade(); await seconds.press('Home'); await closeCrossfade();
    assert.ok(await page.evaluate(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-control'&&m.action==='fade-off')));
    assert.deepEqual(errors, []);
    // Exercise the detached entry point independently of the main router and engine.
    const detached=await browser.newPage({viewport:{width:440,height:320},locale:'en-GB',reducedMotion:'reduce'});
    try {
      await detached.addInitScript(snapshot=>{
        const listeners=new Set();
        window.__floatingFixture={messages:[],publish:value=>{for(const listener of listeners)listener(value);}};
        window.__tsugiFloatingMusic={
          send(message){window.__floatingFixture.messages.push(message);if(message.type==='ready')queueMicrotask(()=>window.__floatingFixture.publish({snapshot,pinned:true}));},
          subscribe(listener){listeners.add(listener);return()=>listeners.delete(listener);},
        };
      },{...current,title:'Floating fixture track',artist:'Fixture artist',catalogueArtist:'Fixture artist',catalogueAlbum:'Fixture album',artwork:null});
      await detached.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await detached.goto(origin,{waitUntil:'domcontentloaded'});
      const surface=detached.getByRole('main',{name:'Floating Music player'});
      await surface.getByRole('heading',{name:'Floating fixture track'}).waitFor();
      assert.equal(await detached.locator('audio,video,[data-page="music"]').count(),0,'no second playback engine or main workspace');
      await surface.getByRole('button',{name:'Next track',exact:true}).focus();
      await detached.keyboard.press('Enter');
      await detached.waitForFunction(()=>window.__floatingFixture.messages.some(m=>m.type==='control'&&m.command.action==='next'));
      assert.equal(await detached.evaluate(()=>window.__floatingFixture.messages.filter(m=>m.type==='control').at(-1).epoch),current.epoch);
      await surface.getByRole('button',{name:'Go to artist: Fixture artist'}).press('Enter');
      await surface.getByRole('button',{name:'Go to album: Fixture album'}).click();
      assert.deepEqual(await detached.evaluate(()=>window.__floatingFixture.messages.slice(-2)),[
        {type:'control',epoch:current.epoch,command:{action:'open-artist'}},
        {type:'control',epoch:current.epoch,command:{action:'open-album'}},
      ],'detached catalogue commands carry no provider IDs, URL or media payload');
      await surface.getByRole('button',{name:'Always on top'}).click();
      assert.equal(await detached.evaluate(()=>window.__floatingFixture.messages.at(-1).value),false);
      await detached.setViewportSize({width:340,height:280});
      assert.ok(await surface.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'floating controls fit minimum width');
      for (const seekTheme of ['pixel','wave','wave-line','regular','dots','ferric','glass','splice','kinetic-soundwave','heatmap-energy-ribbon']) {
        await detached.evaluate(snapshot => window.__floatingFixture.publish({snapshot,pinned:false}),
          {...current,title:'Floating fixture track',seekTheme,seekColor:'#33c1dd',position:42,duration:180});
        const themed = surface.locator(`[data-seek-style="${seekTheme}"]`);
        await themed.getByRole('slider',{name:'Seek position'}).waitFor();
        assert.equal(await themed.getByRole('slider',{name:'Seek position'}).getAttribute('aria-valuetext'),'0:42 of 3:00');
        assert.equal(await themed.getAttribute('data-seek-motion'),'off','floating paint does not run a second audio meter');
        assert.equal(await themed.getAttribute('data-seek-color'),'custom','the detached entry point applies the mirrored customization');
        if (['ferric','glass','splice'].includes(seekTheme)) {
          assert.match(await themed.locator('.tsugi-seek-material-fill').evaluate(node=>getComputedStyle(node).backgroundImage),/51, 193, 221/);
        } else if (seekTheme==='kinetic-soundwave' || seekTheme==='heatmap-energy-ribbon') {
          const head=themed.locator(seekTheme==='kinetic-soundwave'?'.tsugi-kinetic-head':'.tsugi-heatmap-head');
          assert.match(await head.evaluate(node=>getComputedStyle(node).backgroundColor+getComputedStyle(node).backgroundImage),/51, 193, 221/);
        } else {
          assert.equal(await themed.locator('.tsugi-theme-seek-thumb').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(51, 193, 221)');
        }
        if (seekTheme==='splice') assert.equal(await themed.locator('.tsugi-seek-material-head').textContent(),'0:42');
      }

      for (const transportTheme of ['trace','mercury','keys','halo','split','rocker','clutch','float','prism','inkline']) {
        await detached.evaluate(snapshot => window.__floatingFixture.publish({snapshot,pinned:false}),
          {...current,title:'Floating fixture track',transportTheme,transportAccent:'#b395fb',seekTheme:'glass',position:42,duration:180});
        const styled=surface.locator('[data-transport-theme="'+transportTheme+'"]');
        await styled.waitFor();
        assert.equal(await styled.evaluate(node=>node.style.getPropertyValue('--transport-theme-accent')),'#b395fb');
        assert.equal(await styled.getByRole('button').count(),5);
        assert.equal(await styled.locator('svg[data-prototype-glyph]').count(),5,'floating player uses only prototype glyphs');
        assert.equal(await styled.locator('svg.tsugi-transport-glyph').count(),0);
        if(transportTheme==='keys')assert.equal(await styled.locator('.tsugi-transport-key-label').count(),5);
        if(transportTheme==='split')assert.equal(await styled.locator('.tsugi-transport-study-divider').count(),1);
        if(transportTheme==='prism'||transportTheme==='clutch')assert.equal(await styled.locator('.tsugi-transport-triplet button').count(),3);
        if(transportTheme==='rocker')assert.equal(await styled.locator('.tsugi-transport-rocker-pair button').count(),2);
        if(transportTheme==='halo')assert.ok(await styled.evaluate(node=>{
          const position=action=>node.querySelector('[data-transport-action="'+action+'"]').getBoundingClientRect().top;
          return position('shuffle')>position('toggle')+18;
        }),'floating Halo still has an independent modes row');
        assert.equal(await surface.locator('[data-seek-style="glass"]').getByRole('slider').getAttribute('aria-valuetext'),'0:42 of 3:00');
        assert.ok(await surface.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'floating theme fits minimum width');
      }

      await detached.evaluate(snapshot => window.__floatingFixture.publish({snapshot,pinned:false}),
        {...current,title:'Floating fixture track',seekTheme:'splice',seekColor:'#08080a',position:86399,duration:86400});
      const longHead = surface.locator('.tsugi-seek-material-head');
      await surface.getByText('1439:59',{exact:true}).waitFor();
      assert.equal(await longHead.evaluate(node=>{
        const head = node.getBoundingClientRect(), track = node.parentElement.getBoundingClientRect();
        return head.left >= track.left && head.right <= track.right + 1 && node.scrollWidth <= node.clientWidth;
      }),true,'long timestamps fit at the far end of the narrow detached timeline');
      if(screenshotDir) await detached.screenshot({path:join(screenshotDir,'music-floating-player.png'),animations:'disabled'});
      await detached.keyboard.press('Escape');
      assert.equal(await detached.evaluate(()=>window.__floatingFixture.messages.at(-1).type),'close');
    } finally { await detached.close(); }
    console.log('PASS: independent floating Music surface, single playback owner, bounded commands, pin/close and narrow layout.');
    console.log('PASS: native crossfade UI defaults off, exact queue and offer epoch, pause/seek/opt-out, Play next, stale/duplicate offer and EOF rejection, single handoff without stopping the outgoing decoder.');
    console.log('PASS: actual Music UI keeps opt-in radio behind manual queue entries, source identity and repeat/shuffle policy.');
    console.log('PASS: YouTube session requires explicit opt-in, supports revoke/recheck, excludes private replies from storage, and fits narrow screens');
    console.log('PASS: recent audio cache defaults off, explicit enable/disable and source settings reopen follow native process state without a persisted preference.');
  } finally { await page.close(); }
}
