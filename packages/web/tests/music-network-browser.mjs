import { assertNestedSelectionRail } from './nested-selection-rail-browser.mjs';
// Real Music settings and queue, with a synthetic Windows IPC peer. No live server credentials.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';

function installNetworkFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
  const host = window.aiostreamsApp;
  host.musicNetwork = true;
  const fixture = window.__musicNetworkFixture = { requests: [], connected: false, davConnected: false };
  const listeners = new Set();
  const send = host.send.bind(host), subscribe = host.subscribe.bind(host);
  host.subscribe = listener => {
    listeners.add(listener);
    const remove = subscribe(listener);
    return () => { listeners.delete(listener); remove(); };
  };
  host.send = message => {
    if (message.type !== 'music-network') return send(message);
    const action = message.action;
    fixture.requests.push({ kind: action.kind, id: action.id, query: action.query, folder: action.folder, profileId: message.profileId });
    let data = null, error = null;
    switch (action.kind) {
      case 'status': data = { connected: fixture.connected }; break;
      case 'connect':
        if (action.url !== 'https://music.invalid/navidrome' || action.apiKey !== 'fixture-api-key') error = 'The music server rejected the API key.';
        else fixture.connected = true;
        break;
      case 'search':
        data = { tracks: fixture.connected ? [
          { id: 'one', title: 'Lakeside', artist: 'Rina', album: 'Water', duration: 180 },
          { id: 'two', title: 'Stillwater', artist: 'Oren', album: 'Water', duration: 180 },
        ] : [] };
        break;
      case 'prepare':
        if (!fixture.connected) error = 'Network music was disconnected.';
        else data = { url: 'tsugi-network://' + (action.id === 'one' ? 'a1' : 'b2').repeat(16) };
        break;
      case 'disconnect': fixture.connected = false; break;
      case 'webdav-status': data = { connected: fixture.davConnected }; break;
      case 'webdav-connect':
        if (action.url !== 'https://nas.invalid/music/' || action.username !== 'fixture-user' || action.password !== 'fixture-webdav-password')
          error = 'The WebDAV server refused access.';
        else {
          fixture.davConnected = true;
          data = { entries:[{ id:'1', name:'Night Records', folder:true }], truncated:false };
        }
        break;
      case 'webdav-browse':
        if (!fixture.davConnected) error = 'WebDAV was disconnected.';
        else data = action.folder === '1' ? { entries:[
          { id:'2', name:'Night Walk.m4a', folder:false }, { id:'3', name:'The Rest of the Night.flac', folder:false },
        ], truncated:false } : { entries:[{ id:'1', name:'Night Records', folder:true }], truncated:false };
        break;
      case 'webdav-prepare':
        if (!fixture.davConnected) error = 'WebDAV was disconnected.';
        else data = { url: 'tsugi-network://' + (action.id === '2' ? '22' : '33').repeat(16) };
        break;
      case 'webdav-disconnect': fixture.davConnected = false; break;
    }
    queueMicrotask(() => {
      for (const listener of listeners) listener({ type: 'music-network-result', request: message.request, data, error });
    });
  };
}

export async function verifyMusicNetworkBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, reducedMotion: 'reduce', locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + installNetworkFixture.toString() + ')();' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const settings = music.locator('.tsugi-source-sheet');
    const open = async () => {
      await music.getByRole('button', { name: 'Music sources', exact: true }).click();
      await settings.getByRole('button', { name: 'Playback & desktop', exact: true }).click();
      await settings.getByRole('heading', { name: 'Subsonic server' }).waitFor();
    };
    await open();
    const network = settings.getByRole('region', { name: 'Subsonic server', exact: true });
    const address = network.getByLabel('Server address');
    const key = network.getByLabel('API key');
    await address.fill('https://music.invalid/navidrome');
    await key.fill('wrong-fixture-key');
    await network.getByRole('button', { name: 'Connect', exact: true }).click();
    await network.getByRole('alert').getByText('The music server rejected the API key.').waitFor();
    assert.equal(await key.inputValue(), '');
    await address.fill('https://music.invalid/navidrome');
    await key.fill('fixture-api-key');
    await network.getByRole('button', { name: 'Connect', exact: true }).click();
    const search = network.getByRole('searchbox', { name: 'Search your music server' });
    await search.fill('lakeside');
    await search.press('Enter');
    const track = network.getByRole('button', { name: 'Lakeside Rina', exact: true });
    await track.waitFor();
    const proof = process.env.TSUGI_MUSIC_NETWORK_EVIDENCE;
    if (proof) {
      await mkdir(proof, { recursive: true });
      await network.scrollIntoViewIfNeeded();
      await page.screenshot({path: proof + '/music-network-wide.png'});
    }
    for (const viewport of [{ width:2560, height:1440 }, { width:440, height:880 }]) {
      await page.setViewportSize(viewport);
      const rect = await network.evaluate(element => ({
        width: element.clientWidth, scroll: element.scrollWidth,
        buttonHeight: element.querySelector('button').getBoundingClientRect().height,
      }));
      assert.ok(rect.width >= rect.scroll - 1, 'source pane cannot overflow horizontally');
      assert.ok(rect.buttonHeight >= 43, 'controls keep their click area');
    }
    if (proof) {
      await network.scrollIntoViewIfNeeded();
      await page.screenshot({path: proof + '/music-network-compact.png'});
    }
    await page.setViewportSize({ width:1440, height:900 });
    await track.click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load' && m.url === 'tsugi-network://' + 'a1'.repeat(16)));
    await music.getByRole('button', { name: 'Next track', exact: true }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load' && m.url === 'tsugi-network://' + 'b2'.repeat(16)));
    await open();
    await network.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await network.getByRole('button', { name: 'Connect', exact: true }).waitFor();
    const saved = await page.evaluate(() => JSON.stringify(localStorage));
    assert.ok(!saved.includes('fixture-api-key') && !saved.includes('tsugi-network://'));
    assert.deepEqual(errors, []);
    console.log('PASS: Subsonic setup, recovery, keyboard search, exact current and Next grants, local credential isolation, compact sizing.');
  } finally { await page.close(); }
}

export async function verifyMusicWebDavBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport: { width: 2560, height: 1440 }, reducedMotion: 'reduce', locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + installNetworkFixture.toString() + ')();' });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const settings = music.locator('.tsugi-source-sheet');
    const dossier = settings.getByRole('region', { name: 'WebDAV music folder', exact:true });
    const open = async () => {
      await music.getByRole('button', { name: 'Music sources', exact:true }).click();
      await settings.getByRole('button', { name: 'Playback & desktop', exact:true }).click();
      await dossier.waitFor();
    };
    await open();
    await dossier.getByLabel('WebDAV folder URL', { exact:true }).fill('https://nas.invalid/music/');
    await dossier.getByLabel('WebDAV username', { exact:true }).fill('fixture-user');
    await dossier.getByLabel('WebDAV password', { exact:true }).fill('wrong');
    await dossier.getByRole('button', { name:'Connect WebDAV', exact:true }).click();
    await dossier.getByRole('alert').getByText('The WebDAV server refused access.').waitFor();
    assert.equal(await dossier.getByLabel('WebDAV password', { exact:true }).inputValue(), '');
    assert.equal(await dossier.getByLabel('WebDAV folder URL', { exact:true }).inputValue(), 'https://nas.invalid/music/');
    await dossier.getByLabel('WebDAV password', { exact:true }).fill('fixture-webdav-password');
    await dossier.getByRole('button', { name:'Connect WebDAV', exact:true }).click();
    const folder = dossier.getByRole('button', { name:'Open folder Night Records', exact:true });
    await folder.focus();
    await folder.press('Enter');
    const track = dossier.getByRole('button', { name:'Play Night Walk.m4a', exact:true });
    await track.waitFor();
    await page.waitForFunction(() => document.activeElement?.textContent === 'Night Records');
    const proof = process.env.TSUGI_MUSIC_NETWORK_EVIDENCE;
    if (proof) await mkdir(proof, { recursive:true });
    for (const viewport of [{ width:2560, height:1440 }, { width:440, height:880 }]) {
      await page.setViewportSize(viewport);
      await dossier.scrollIntoViewIfNeeded();
      const bounds = await dossier.evaluate(el => ({
        width:el.clientWidth, scroll:el.scrollWidth,
        trackHeight:el.querySelector('li button').getBoundingClientRect().height,
        align:getComputedStyle(el.querySelector('li button')).justifyContent,
        focus:getComputedStyle(el.querySelector('[data-ui="webdav-folder-title"]')).outlineColor,
      }));
      assert.ok(bounds.width >= bounds.scroll - 1, 'folder browser cannot overflow horizontally');
      assert.ok(bounds.trackHeight >= 43, 'files have a comfortably sized click target');
      assert.equal(bounds.align,'flex-start','file icons and names share a left edge');
      assert.notEqual(bounds.focus,'rgb(255, 255, 255)','folder focus uses the shared accent rather than a white frame');
      if (proof) await page.screenshot({path: proof + '/music-webdav-' + viewport.width + '.png'});
    }
    await dossier.getByRole('button', { name:'Parent folder', exact:true }).click();
    await folder.waitFor();
    await folder.click();
    await track.click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load' && m.url === 'tsugi-network://' + '22'.repeat(16)));
    await page.setViewportSize({ width:1440, height:900 });
    await music.getByRole('button', { name: 'Next track', exact:true }).first().click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(m => m.type === 'music-audio-load' && m.url === 'tsugi-network://' + '33'.repeat(16)));
    await open();
    await dossier.getByRole('button', { name:'Disconnect WebDAV', exact:true }).click();
    await dossier.getByRole('button', { name:'Connect WebDAV', exact:true }).waitFor();
    const saved = await page.evaluate(() => JSON.stringify(localStorage));
    assert.ok(!saved.includes('fixture-webdav-password') && !saved.includes('Night Walk.m4a') && !saved.includes('tsugi-network://'));
    assert.deepEqual(errors, []);
    console.log('PASS: WebDAV invalid credential recovery, folder/parent with keyboard focus, 2560/440 layout, Play/Next, disconnect and session-only state.');
  } finally { await page.close(); }
}

export async function verifyMusicSettingsDrawerDensityBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport:{width:2048,height:1124},reducedMotion:'reduce',locale:'en-GB' });
  page.setDefaultTimeout(13_000);
  const sizes=[[2048,1124],[2560,1440],[440,880]];
  const layouts=[];
  try {
    await page.addInitScript({content:'(' + installDesktopFixture.toString() + ')();(' + installNetworkFixture.toString() + ')();(' + (() => {
      const bridge=window.aiostreamsApp;
      bridge.nativeMusicGapless=true;
      bridge.nativeMusicOutputs=true;
      bridge.musicDesktopPreferences=true;
      bridge.musicDlna=true;
      const subscribers=new Set();
      const subscribe=bridge.subscribe,send=bridge.send;
      bridge.subscribe=handler=>{
        subscribers.add(handler);
        const release=subscribe(handler);
        return ()=>{subscribers.delete(handler);release();};
      };
      bridge.send=message=>{
        let result;
        if(message.type==='get-music-desktop-preferences')result={type:'music-desktop-preferences',hardwareAccelerationActive:true,
          preferences:{closeToTray:false,minimizeToTray:false,preventSleep:false,hardwareAcceleration:true,previousKey:null,playPauseKey:null,nextKey:null}};
        if(message.type==='music-dlna')result={type:'music-dlna-result',request:message.request,data:{devices:[],active:null},error:null};
        if(message.type==='music-audio-outputs')result={type:'music-audio-outputs',request:message.request,devices:[],error:null};
        if(!result)return send(message);
        queueMicrotask(()=>subscribers.forEach(handler=>handler(result)));
      };
    }).toString()+')();'});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url=== 'https://eclipsemusic.app/addonstore/registry.json')return route.fulfill({
        headers:{'access-control-allow-origin':'*'},json:{addons:[{
          id:'fixture.music.source',name:'Community Music',author:'Catalogue fixture',
          description:'Browse, search and play from a connected music source.',
          setupUrl:'https://example.test/music/setup',
        }]},
      });
      return url.startsWith(origin+'/')?route.continue():route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const opener=music.getByRole('button',{name:'Music sources',exact:true});
    const dialog=music.locator('.tsugi-source-sheet');
    const tab=(name)=>dialog.getByRole('button',{name,exact:name!=='Installed sources'});
    const close=dialog.getByRole('button',{name:'Close',exact:true});
    const measure=()=>dialog.evaluate(sheet=>{
      const box=node=>node.getBoundingClientRect();
      const panel=box(sheet),title=box(sheet.querySelector('.tsugi-source-title')),
        close=box(sheet.querySelector('button[aria-label="Close"]')), tabs=sheet.querySelector('.tsugi-source-tabs'), nav=box(tabs);
      const sections=[...sheet.querySelectorAll('.tsugi-music-settings-content > section')]
        .map(el=>{const r=box(el);return {left:r.left,right:r.right,top:r.top,bottom:r.bottom};});
      return {width:panel.width,top:panel.top,right:innerWidth-panel.right,gutter:nav.left-panel.left,closeGutter:panel.right-close.right,
        closeHeight:close.height,titleGap:nav.top-title.bottom,titleLeft:title.left-panel.left,titleInset:title.top-panel.top,
        tabHeights:[...tabs.querySelectorAll(':scope>button')].map(button=>box(button).height),
        scrollRoom:sheet.scrollHeight-sheet.clientHeight,horizontalOverflow:sheet.scrollWidth-sheet.clientWidth,sections};
    });
    for(const [width,height] of sizes){
      await page.setViewportSize({width,height});
      await opener.focus();
      await opener.press('Enter');
      await dialog.waitFor();
      await close.focus();
      await page.keyboard.press('Tab');
      assert.ok(await tab('Installed sources').evaluate(node=>document.activeElement===node),'keyboard reaches installed sources from Close');
      await assertNestedSelectionRail(dialog.getByRole('group',{name:'Music source views',exact:true}),{exactCenter:true});
      const installed=await measure();
      await tab('Addon store').press('Enter');
      await dialog.getByRole('heading',{name:'Community Music',exact:true}).waitFor();
      await page.evaluate(()=>document.fonts.ready);
      await assertNestedSelectionRail(dialog.getByRole('group',{name:'Music source views',exact:true}),{exactCenter:true});
      const store=await measure();
      if(screenshotDir){
        await tab('Addon store').blur();
        await page.screenshot({path:screenshotDir+'/music-settings-store-'+width+'.png',animations:'disabled'});
      }
      await tab('Playback & desktop').press('Enter');
      const fade=dialog.getByRole('checkbox',{name:'Fade on manual pause',exact:true});
      const original=await fade.isChecked();
      const checkSwitchMaterial=async checked=>{
        const material=await fade.evaluate(node=>{
          const style=getComputedStyle(node),c=document.createElement('canvas');c.width=c.height=1;
          const ctx=c.getContext('2d');ctx.fillStyle=style.backgroundColor;ctx.fillRect(0,0,1,1);
          return {kai:document.documentElement.dataset.edition==='kai',alpha:ctx.getImageData(0,0,1,1).data[3]/255,image:style.backgroundImage};
        });
        if(material.kai)assert.ok(material.image==='none'&&(checked?material.alpha>.19&&material.alpha<.25:material.alpha>.04&&material.alpha<.12),JSON.stringify({width,checked,material}));
        if(material.kai&&checked){
          const scope=fade.locator('..'),oldStyle=await scope.getAttribute('style');
          try {
            await scope.evaluate(node=>node.style.setProperty('--tsugi-accent','#468bbd'));
            const rgba=await fade.evaluate(node=>{
              const c=document.createElement('canvas');c.width=c.height=1;
              const ctx=c.getContext('2d');ctx.fillStyle=getComputedStyle(node).backgroundColor;ctx.fillRect(0,0,1,1);
              return [...ctx.getImageData(0,0,1,1).data];
            });
            assert.ok(Math.abs(rgba[0]-70)<=4&&Math.abs(rgba[1]-139)<=4&&Math.abs(rgba[2]-189)<=4&&rgba[3]>48&&rgba[3]<64,JSON.stringify(rgba));
          } finally {await scope.evaluate((node,style)=>style===null?node.removeAttribute('style'):node.setAttribute('style',style),oldStyle);}
        }
      };
      await checkSwitchMaterial(original);
      await dialog.getByRole('combobox',{name:'Windows output device',exact:true}).waitFor();
      await dialog.getByRole('checkbox',{name:'Hardware acceleration',exact:true}).waitFor();
      await dialog.getByRole('heading',{name:'DLNA speakers',exact:true}).waitFor();
      await dialog.getByRole('heading',{name:'WebDAV music folder',exact:true}).waitFor();
      await assertNestedSelectionRail(dialog.getByRole('group',{name:'Music source views',exact:true}),{exactCenter:true});
      const playback=await measure();
      layouts.push({width,installed,store,playback});
      if(screenshotDir){
        await tab('Playback & desktop').blur();
        await page.screenshot({path:screenshotDir+'/music-settings-playback-'+width+'.png',animations:'disabled'});
      }
      await fade.press('Space');
      assert.notEqual(await fade.isChecked(),original,'keyboard setting remains operable');
      await checkSwitchMaterial(!original);
      await dialog.evaluate(node=>{node.scrollTop=0;});
      await tab('Installed sources').press('Enter');
      await dialog.getByRole('region',{name:'Connected music sources',exact:true}).waitFor();
      await tab('Playback & desktop').press('Enter');
      assert.notEqual(await fade.isChecked(),original,'setting survives switching tabs');
      await fade.press('Space');
      assert.equal(await fade.isChecked(),original);
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});
      assert.ok(await opener.evaluate(node=>node===document.activeElement),'Escape returns focus to the opener');
    }
    const geometry=({width,top,right,gutter,closeGutter,titleLeft,titleInset,titleGap,tabHeights})=>
      [width,top,right,gutter,closeGutter,titleLeft,titleInset,titleGap,tabHeights];
    for(const {width,installed,store,playback} of layouts){
      assert.deepEqual(geometry(store),geometry(installed),'Addon store and Installed sources align at '+width);
      assert.deepEqual(geometry(playback),geometry(store),'Playback and Addon store align at '+width);
      assert.ok(playback.width<=540&&playback.width<=width&&playback.top>=30&&playback.titleInset<=2&&playback.closeGutter>=12&&playback.closeHeight>=40);
      assert.ok(playback.horizontalOverflow<=1&&playback.scrollRoom>0);
      assert.ok(playback.tabHeights.every(height=>height>=42));
      assert.ok(playback.sections.length>=6);
      assert.ok(playback.sections.every(card=>card.left===playback.sections[0].left&&card.right===playback.sections[0].right));
      assert.ok(playback.sections.slice(1).every((card,i)=>card.top-playback.sections[i].bottom>=0&&card.top-playback.sections[i].bottom<=16));
    }
    console.log('PASS: Music settings tabs share the 540px drawer, all playback sections stack without gaps at desktop and compact widths, keyboard changes settings and Escape restores focus.');
  }finally{ await page.close(); }
}
