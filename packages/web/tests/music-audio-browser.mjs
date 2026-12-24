import { choosePlayerSetting, playerChoiceValue } from './player-setting-choice-browser.mjs';
// Real browser audio and Web Audio samples from an original WAV. All provider
// responses are fixtures; no account, remote music, or signed URL is involved.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { createServer } from 'node:http';
import { join } from 'node:path';
import { assertMusicRailPlayerSeam } from './music-player-seam.mjs';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// Keep one real playback session alive through all eleven transport layouts
// on slow runners. Track metadata stays aligned with the separate radio
// catalogue fixture; the natural-end check uses the actual media duration.
function toneFixture() {
  const sampleRate = 8000, samples = sampleRate * 300;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(sampleRate, 24); wav.writeUInt32LE(sampleRate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) {
    const envelope = .65 + .3 * Math.sin(2 * Math.PI * i / sampleRate);
    wav.writeInt16LE(Math.round(8000 * envelope * Math.sin(2 * Math.PI * 220 * i / sampleRate)), 44 + i * 2);
  }
  return wav;
}

function inspectAudioGraphs() {
  if (window.top !== window) return;
  const state = window.__musicAudioFixture = { graphs: [], analysers: [], elements: [], rejectNextResume: false, resumeRejections: 0 };
  const createAnalyser = AudioContext.prototype.createAnalyser;
  AudioContext.prototype.createAnalyser = function (...args) {
    const node = createAnalyser.apply(this, args);
    state.analysers.push(node);
    return node;
  };
  const createSource = AudioContext.prototype.createMediaElementSource;
  AudioContext.prototype.createMediaElementSource = function (element) {
    const source = createSource.call(this, element);
    const graph = { context: this, element, mode: element.dataset.audioMode, request: element.dataset.audioRequest, disconnected: false };
    state.graphs.push(graph);
    const disconnect = source.disconnect;
    source.disconnect = function (...args) { graph.disconnected = true; return disconnect.apply(this, args); };
    if (state.rejectNextResume) {
      state.rejectNextResume = false;
      // Exercise a device/context failure after the real element is attached.
      // Successful cases use the native methods and native PCM data unchanged.
      Object.defineProperty(this, 'state', { configurable: true, get: () => 'suspended' });
      this.resume = () => {
        delete this.state;
        state.resumeRejections++;
        return Promise.reject(new DOMException('Fixture resume rejection', 'NotAllowedError'));
      };
    }
    return source;
  };
  new MutationObserver(records => {
    for (const record of records) for (const added of record.addedNodes) {
      if (!(added instanceof Element)) continue;
      const elements = added.matches('[data-ui="tsugi-audio-engine"]') ? [added] : added.querySelectorAll('[data-ui="tsugi-audio-engine"]');
      for (const element of elements) state.elements.push({ element, mode: element.dataset.audioMode, request: element.dataset.audioRequest });
    }
  }).observe(document, { childList: true, subtree: true });
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
  localStorage.setItem('tsugi-onboarding-complete-v1', JSON.stringify(true));
  localStorage.setItem('tsugi-matrix-mode-v1', JSON.stringify('wave'));
  // Keep the intentional first-graph-on-expand cases independent of seek motion.
  localStorage.setItem('tsugi-player-visuals-v1',JSON.stringify({seekMotion:false,mascot:'off'}));
}

// A stopped broadcast deliberately stays selected so Play can retune it.
// Use a separate page/context to leave the existing Eclipse idle-queue test idle.
export async function verifyInkRadioBrowser(options) {
  return verifyMusicAudioBrowser({ ...options, inkRadioOnly: true });
}

export async function verifyProviderBadgeLayoutsBrowser(options) {
  return verifyMusicAudioBrowser({ ...options, badgeLayoutsOnly:true });
}

export async function verifyWatchMusicContinuityBrowser(options) {
  return verifyMusicAudioBrowser({ ...options, watchContinuityOnly:true });
}

export async function verifyMusicAudioBrowser({ badgeLayoutsOnly = false, watchContinuityOnly = false, interactionMotionOnly = false, transportChecksOnly = false, transportClearanceOnly = false, inkRadioOnly = false, listenOnly = false, browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', ...(transportClearanceOnly ? {deviceScaleFactor:1.25} : {}) });
  page.setDefaultTimeout(20_000);
  const errors = [], mediaRequests = [];
  page.on('pageerror', error => errors.push(error.message));
  const wav = toneFixture();
  const addonOrigin = 'https://tsugi-addon.example';
  const mediaOrigin = 'https://tsugi-audio.example';
  const replacementStations = [
    {name:'Dinamo FM Deep',url:'https://channels.dinamo.fm/deep-mp3'},
    {name:'Ibiza Global Radio',url:'https://cdn-peer012.streaming-pro.com:8025/ibizaglobalradio.mp3'},
    {name:'Phonkio Radio',url:'https://stream.phonkioradio.com/listen/phonkio_radio/radio.mp3'},
  ];
  const stationRequests=[];
  // DevTools-fulfilled media responses can bypass the browser's CORS response
  // check. Redirect fixture URLs to real loopback responses to exercise it.
  const mediaServer = createServer((request, response) => {
    const path = new URL(request.url, 'http://127.0.0.1').pathname;
    mediaRequests.push({ path, cors: !!request.headers.origin });
    if (path === '/broken.wav') { response.writeHead(404, { 'access-control-allow-origin': '*', 'cache-control': 'no-store' }); response.end(); return; }
    const headers = { 'content-type': 'audio/wav', 'cache-control': 'no-store',
      'accept-ranges': 'bytes', ...(path === '/cors.wav' ? { 'access-control-allow-origin': '*' } : {}) };
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    if (range) {
      const start = Number(range[1]), end = Math.min(wav.length - 1, range[2] ? Number(range[2]) : wav.length - 1);
      if (start > end) { response.writeHead(416, { ...headers, 'content-range': 'bytes */' + wav.length }); response.end(); return; }
      response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': `bytes ${start}-${end}/${wav.length}` });
      response.end(wav.subarray(start, end + 1));
      return;
    }
    response.writeHead(200, { ...headers, 'content-length': wav.length });
    response.end(wav);
  });
  const tracks = [
    { id: 'cors', title: 'CORS audio fixture', artist: 'Tsugi', duration: 120, ...((listenOnly||badgeLayoutsOnly) ? { artworkURL: addonOrigin+'/listen-cover.webp', album:'After Hours' } : {}) },
    { id: 'opaque', title: 'Direct audio fixture', artist: 'Tsugi', duration: 120 },
  ];
  const relatedCover = addonOrigin + '/related-cover.png';
  const relatedTrack = { id: 'related', title: 'New radio fixture', artist: 'Another artist', duration: 120, artworkURL: relatedCover };
  let blockMetadataPreviewMatches = false;
  try {
    await new Promise((resolve, reject) => { mediaServer.once('error', reject); mediaServer.listen(0, '127.0.0.1', resolve); });
    const mediaLoopback = 'http://127.0.0.1:' + mediaServer.address().port;
    await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();' + (watchContinuityOnly ? '('+installStremioFixture.toString()+')(false);' : '') + ' if (window.top === window) { const bridge = window.aiostreamsApp; bridge.musicFloating = true; bridge.musicTaskbar = true; const send = bridge.send.bind(bridge); bridge.send = message => { if (message.type === "music-taskbar-state") window.__readerFixture.taskbarState = message.state; if (message.type === "music-browser-meter") { const state = window.__readerFixture; (state.browserMeterRequests ??= []).push(message.request); if (state.browserMeterRespond !== false) state.emitBrowserAudioMeter(message.request, .45); return; } send(message); }; }' });
    await page.addInitScript(inspectAudioGraphs);
    await page.route('**/*', async route => {
      const request = route.request(), url = new URL(request.url());
      if (url.origin === origin || url.origin === mediaLoopback) return route.continue();
      if (url.origin === addonOrigin) {
        const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
        if (url.pathname === '/listen-cover.webp') {
          const image=await route.fetch({url:origin+'/design/launch/music-resume.webp'});
          return route.fulfill({headers,contentType:'image/webp',body:await image.body()});
        }
        if (url.href === relatedCover) return route.fulfill({ headers, contentType: 'image/png',
          body: Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=', 'base64') });
        if (url.pathname === '/manifest.json') return route.fulfill({ headers, json: { id: 'tsugi.audio-fixture', name: 'Tsugi audio fixture', version: '1', resources: ['search', 'stream'] } });
        if (badgeLayoutsOnly && url.pathname === '/artist/artist-fixture') {
          return route.fulfill({headers,json:{id:'artist-fixture',title:'Tsugi',tracks:[],albums:[]}});
        }
        if (url.pathname === '/search') {
          const query = url.searchParams.get('q');
          if (badgeLayoutsOnly && query === 'Tsugi') return route.fulfill({headers,json:{
            tracks,artists:[{id:'artist-fixture',title:'Tsugi',type:'artist'}],
          }});
          if (blockMetadataPreviewMatches && query?.startsWith('Tsugi ')) return route.fulfill({ headers,json:{tracks:[]} });
          if (query === 'CORS audio fixture') return route.fulfill({headers,json:{tracks:[tracks[0]]}});
          if (query === 'Unplayable fixture') return route.fulfill({headers,json:{tracks:[{id:'broken',title:'Unplayable fixture',artist:'Tsugi',duration:120}]}});
          if (query === 'KEXP live performance') return route.fulfill({headers,json:{tracks:[
            {...tracks[0],title:'KEXP fixture live performance',duration:900}, {...tracks[1],title:'Unrelated studio recording'}
          ]}});
          if (query === 'Boiler Room DJ set') return route.fulfill({headers,json:{tracks:[
            {...tracks[0],title:'Boiler Room fixture DJ set',duration:3600}
          ]}});
          return route.fulfill({ headers, json: { tracks: query === 'Another artist New radio fixture' || query === 'Another artist' ? [relatedTrack] : tracks } });
        }
        if (url.pathname === '/stream/related') return route.fulfill({ headers, json: { url: mediaOrigin + '/cors.wav', format: 'WAV' } });
        if (url.pathname === '/stream/broken') return route.fulfill({ headers, json: { url: mediaOrigin + '/broken.wav', format: 'WAV' } });
        if (url.pathname === '/stream/cors' || url.pathname === '/stream/opaque') return route.fulfill({ headers, json: { url: mediaOrigin + '/' + url.pathname.split('/').at(-1) + '.wav', format: 'WAV' } });
        return route.fulfill({ status: 404, headers });
      }
      if (url.href === 'https://kexp.streamguys1.com/kexp160.aac' || replacementStations.some(station=>station.url===url.href)) {
        stationRequests.push(url.href);
        return route.fulfill({status:302,headers:{'access-control-allow-origin':'*','cache-control':'no-store',location:mediaLoopback+'/cors.wav'}});
      }
      if (url.origin === mediaOrigin) {
        return route.fulfill({ status: 302, headers: { 'access-control-allow-origin': '*', 'cache-control': 'no-store', location: mediaLoopback + url.pathname } });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    await music.waitFor({ state: 'visible' });
    if (listenOnly) {
      const rail=music.locator('[data-ui="tsugi-desktop-rail"]');
      const artistButton=rail.getByRole('button',{name:'Artists',exact:true});
      const libraryButton=rail.getByRole('button',{name:'Library',exact:true});
      const shape=button=>button.locator('svg').evaluate(node=>node.innerHTML);
      assert.notEqual(await shape(artistButton),await shape(libraryButton),'Artists and Library use distinct navigation icons');
      await artistButton.click();
      assert.equal(await artistButton.getAttribute('aria-current'),'page','the new glyph retains Artists navigation');
      await rail.getByRole('button',{name:'Listen',exact:true}).click();
      const emptyDesk=music.locator('[data-ui="music-listen"]');
      await emptyDesk.locator('[data-signal="idle"]').waitFor();
      await emptyDesk.getByRole('button',{name:'Discover music',exact:true}).waitFor();
      assert.equal(await emptyDesk.locator('[data-count-badge]').count(),0,'an empty queue does not show a redundant count');
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'music-listen-empty.png'),animations:'disabled'});
    }
    const inkNav=music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Radio & Sets',exact:true});
    const ink=music.locator('[data-ui="music-ink"]');
    await inkNav.click();
    await ink.getByRole('button',{name:'Connect a music source',exact:true}).waitFor();
    assert.ok(await ink.getByRole('button',{name:'Listen to KEXP',exact:true}).isEnabled(),'broadcast does not require an addon');
    assert.deepEqual(await ink.locator('.oto-ink-station-name').allTextContents(),['Dinamo FM Deep','Ibiza Global Radio','KEXP','Phonkio Radio']);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-ink-disconnected.png'),animations:'disabled'});
    if(inkRadioOnly){
      for (const {name} of replacementStations) {
        await ink.getByRole('button',{name:'Listen to '+name,exact:true}).click();
        await ink.getByRole('button',{name:'Stop '+name,exact:true}).waitFor();
        await page.waitForFunction(title=>{
          const audio=document.querySelector('[data-ui="tsugi-audio-engine"]');
          return audio&&!audio.paused&&audio.currentTime>.1&&document.querySelector('.tsugi-mini-title')?.textContent===title;
        },name);
        assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').count(),1);
      }
      assert.deepEqual([...new Set(stationRequests)],replacementStations.map(station=>station.url),'the station buttons reach their exact public feed URLs');
      const dock=music.getByRole('region',{name:'Music player',exact:true});
      const volume=dock.getByRole('slider',{name:'Volume',exact:true});
      for(const size of [{width:2560,height:1440},{width:440,height:900}]){
        await page.setViewportSize(size);
        await volume.waitFor();
        const paint=await volume.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          return {inBounds:rect.width>=44&&rect.height>=36&&rect.left>=0&&rect.right<=innerWidth,style:node.dataset.ui,bg:getComputedStyle(node).backgroundImage};
        });
        assert.ok(paint.inBounds);
        assert.equal(paint.style,'music-volume-fader');
        assert.match(paint.bg,/repeating-linear-gradient/);
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-hub-fader-'+size.width+'.png'),animations:'disabled'});
      }

      await ink.getByRole('button',{name:'Stop Phonkio Radio',exact:true}).click();
      await page.locator('[data-ui="tsugi-audio-engine"]').waitFor({state:'detached'});
      await ink.getByRole('button',{name:'Listen to Phonkio Radio',exact:true}).waitFor();
      assert.equal(await music.locator('.tsugi-mini-title').textContent(),'Phonkio Radio',
        'Stop ends audible playback and leaves the exact station available to retune');
      assert.deepEqual(errors,[]);
      console.log('PASS: INK deep house, electronic and phonk fixtures tune without addons, switch on one engine, and stop.');
      return;
    }
    await music.getByRole('button',{name:'Discover',exact:true}).click();
    await music.getByRole('button', { name: 'Music sources', exact: true }).click();
    const sourceSettings = music.getByRole('dialog', { name: 'Music sources', exact: true });
    await sourceSettings.getByRole('textbox', { name: 'Eclipse addon manifest URL' }).fill(addonOrigin + '/manifest.json');
    await sourceSettings.getByRole('button', { name: 'Connect', exact: true }).click();
    await sourceSettings.waitFor({ state: 'hidden' });
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('fixture');
    await music.locator('.tsugi-music-search form').getByRole('button', { name: 'Search', exact: true }).click();
    await music.locator('[data-ui="music-track-row"]').first().waitFor();
    assert.ok(await music.locator('[data-ui="music-track-row"]').first().evaluate(row=>{const art=row.querySelector('.oto-row-art');return row.getBoundingClientRect().height>=71&&art?.getBoundingClientRect().width>=43;}),'search results reserve artwork and relaxed row spacing');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-tracklist-search.png'),animations:'disabled'});
    const audio = page.locator('[data-ui="tsugi-audio-engine"]');
    const expanded = music.getByRole('dialog', { name: 'Now playing', exact: true });
    const minimise = async () => { if (await expanded.isVisible()) await expanded.getByRole('button', { name: 'Minimise player', exact: true }).click(); };
    const play = async title => {
      await minimise();
      const previous = await audio.count() ? await audio.getAttribute('data-audio-request') : null;
      await music.locator('[data-ui="music-track-row"]').filter({ hasText: title }).click();
      await page.waitForFunction(previous => {
        const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
        return media && media.dataset.audioRequest !== previous && !media.paused && media.currentTime > .1 && !media.error;
      }, previous);
      return audio.getAttribute('data-audio-request');
    };
    const expand = async () => { await music.getByRole('button', { name: 'Expand player', exact: true }).click(); await expanded.waitFor(); };
    const signal = async () => page.waitForFunction(() => window.__musicAudioFixture.analysers.some(analyser => {
      if (analyser.context.state !== 'running') return false;
      const values = new Uint8Array(analyser.fftSize);
      analyser.getByteTimeDomainData(values);
      return values.some(value => Math.abs(value - 128) > 3);
    }));
    const seek = async seconds => expanded.getByRole('slider', { name: 'Seek position', exact: true }).evaluate((input, at) => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, String(at));
      input.dispatchEvent(new Event('input', { bubbles: true }));
    }, seconds);

    const idleTrack=music.locator('.tsugi-search-track-line').filter({hasText:'CORS audio fixture'});
    await idleTrack.getByRole('button',{name:'Queue actions',exact:true}).click();
    await page.getByRole('menuitem',{name:'Add to queue',exact:true}).click();
    await music.getByRole('button',{name:'Play queue',exact:true}).waitFor();
    assert.equal(await audio.count(),0,'queuing while idle does not start audio');
    const idleQueue=music.locator('[data-ui="mini-queue"]');
    await idleQueue.locator('summary').click();
    await idleQueue.getByText('CORS audio fixture',{exact:true}).waitFor();
    await idleQueue.locator('summary').click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Direct audio fixture'}).click({button:'right'});
    await page.getByRole('menuitem',{name:'Play next',exact:true}).click();
    assert.equal(await audio.count(),0,'right-click queue action does not start audio');
    await idleQueue.locator('summary').click();
    await idleQueue.getByText('Direct audio fixture',{exact:true}).waitFor();
    assert.equal(await idleQueue.locator('.tsugi-queue-track strong').first().textContent(),'Direct audio fixture','right-click Play next keeps exact priority');
    await idleQueue.getByRole('button',{name:'Clear upcoming',exact:true}).click();
    await music.getByRole('button',{name:'Play queue',exact:true}).waitFor({state:'hidden'});
    const firstRequest = await play('CORS audio fixture');
    if (badgeLayoutsOnly) {
      await expand();
      const settings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
      const layouts=settings.getByRole('group',{name:'Player layout',exact:true});
      const verify=async (layout,width)=>{
        const view=expanded.locator(`[data-layout="${layout}"]`);
        await view.waitFor();
        const row=view.locator(':is([data-ui="audio-badges"],[data-ui="lyric-audio-badges"]):visible');
        const details=view.getByRole('button',{name:'Lyrics details',exact:true});
        if(!await row.count() && await details.isVisible() && await details.getAttribute('aria-expanded')==='false') await details.click();
        const codec=row.locator('[data-origin="provider"]').filter({hasText:/^WAV$/}).first();
        await codec.waitFor();
        assert.equal(await row.locator('.oto-audio-origin').count(),0,`${layout} at ${width}: no redundant origin row`);
        assert.equal(await row.getByText('Provider-reported',{exact:true}).count(),0);
        assert.equal(await row.getAttribute('aria-label'),'Contains provider-reported audio details');
        assert.equal(await view.locator('[data-ui=expanded-audio-level]').count(),0,layout+' no longer shows the extra meter');
        const bounds=await codec.boundingBox();
        assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=width);
        assert.equal(await audio.getAttribute('data-audio-request'),firstRequest);
        if(screenshotDir) {
          await page.locator('[data-sonner-toast]').first().waitFor({state:'hidden'});
          await page.screenshot({path:join(screenshotDir,`music-codec-${layout}-${width}.png`),animations:'disabled'});
        }
      };
      for(const layout of ['default','junction','nocturne','offcut']){
        await page.setViewportSize({width:2048,height:1124});
        await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
        await choosePlayerSetting(layouts,layout);
        await settings.getByRole('button',{name:'Close',exact:true}).click();
        await settings.waitFor({state:'hidden'});
        await verify(layout,2048);
        await page.setViewportSize({width:440,height:900});
        await verify(layout,440);
      }
      await minimise();
      await music.getByRole('button',{name:'Discover',exact:true}).click();
      const shelf=music.getByRole('region',{name:'Listening suggestions'});
      await shelf.getByRole('heading',{name:'More from this artist',exact:true}).waitFor();
      await shelf.getByText('Direct audio fixture',{exact:true}).waitFor();
      assert.equal(await shelf.getByText('CORS audio fixture',{exact:true}).count(),0,'the seed is not offered again');
      assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'the shelf does not start or replace playback');
      if(screenshotDir) {
        await shelf.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));
        await page.screenshot({path:join(screenshotDir,'Discover-artist-fallback-440.png'),animations:'disabled'});
      }
      console.log('PASS: Four player layouts keep source badges but not the extra meter. Discover shows a verified track from an incomplete artist page without restarting playback.');
      return;
    }
    if (watchContinuityOnly) {
      await minimise();
      await music.getByRole('button',{name:'Movies & TV',exact:true}).click();
      const watch=page.locator('[data-page="direct-watch"]');
      await watch.locator('[data-profile-id="1"]').click();
      const hub=watch.locator('[data-ui="watch-hub-picker"]');
      await hub.locator('[data-watch-destination="standalone"]').click();
      await page.locator('[data-ui="reading-music-controls"]').waitFor({state:'hidden'});
      assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'choosing a hub does not replace playback');
      await hub.getByRole('button',{name:'Continue',exact:true}).click();
      await watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Your Taste',exact:true}).click();
      const companion=page.locator('[data-ui="reading-music-controls"]');
      await companion.getByText('CORS audio fixture',{exact:true}).waitFor();
      const position=await audio.evaluate(el=>el.currentTime);
      await page.waitForFunction(({position,request})=>{
        const el=document.querySelector('[data-ui="tsugi-audio-engine"]');
        return el && el.dataset.audioRequest===request && !el.paused && el.currentTime>position+.1;
      },{position,request:firstRequest});
      await companion.getByRole('button',{name:'Pause',exact:true}).click();
      await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
      await companion.getByRole('button',{name:'Play',exact:true}).click();
      await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-your-taste-playing.png'),animations:'disabled'});
      for(const width of [1440,440]) {
        await page.setViewportSize({width,height:900});
        await watch.evaluate(el=>el.scrollTo({top:el.scrollHeight,behavior:'instant'}));
        const panel=await watch.getByRole('button',{name:'Open TSUGI Command',exact:true}).boundingBox();
        const dock=await companion.boundingBox();
        assert.ok(panel.y+panel.height<=dock.y-6 && dock.x>=0 && dock.x+dock.width<=width,'music dock fits and does not cover the AI signal');
        if(width===440){
          await companion.getByRole('button',{name:'Pause',exact:true}).press('Enter');
          await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
          await companion.getByRole('button',{name:'Play',exact:true}).press('Enter');
          await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
        }
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`watch-your-taste-playing-footer-${width}.png`),animations:'disabled'});
      }
      assert.deepEqual(errors,[]);
      console.log('PASS: Watch and Your Taste retain the same real audio playback session; the companion pauses and resumes it.');
      return;
    }
    assert.equal(await audio.getAttribute('crossorigin'), 'anonymous');
    const bottomSeek = music.getByRole('region',{name:'Music player',exact:true}).getByRole('slider',{name:'Seek position',exact:true});
    const timestamp = music.getByRole('region',{name:'Music player',exact:true}).locator('[data-ui="seek-time"]');
    await bottomSeek.waitFor();
    await page.waitForFunction(()=>document.querySelector('.tsugi-mini-player input[aria-label="Seek position"]:enabled'));
    const seekBounds = await bottomSeek.boundingBox();
    assert.ok(seekBounds, 'Music seek target has visible bounds');
    // Tilt settles after 105 ms. Observe the actual style mutation in Chromium
    // instead of sampling a transient effect over a second Playwright round trip.
    await timestamp.evaluate(node => {
      const observer = new MutationObserver(() => {
        if (!(Math.abs(parseFloat(node.style.rotate)) > 1)) return;
        node.setAttribute('data-test-observed-tilt', node.style.rotate);
        observer.disconnect();
      });
      observer.observe(node, { attributes: true, attributeFilter: ['style'] });
    });
    const y = seekBounds.y+seekBounds.height/2;
    await page.mouse.move(seekBounds.x+seekBounds.width*.04,y);
    await page.mouse.down();
    try {
      // Larger pointer samples stay above the same velocity threshold even
      // when CI delays an animation frame. Wait for the recorded mutation.
      await page.mouse.move(seekBounds.x+seekBounds.width*.24,y,{steps:2});
      await timestamp.locator('xpath=self::*[@data-test-observed-tilt]').waitFor();
      assert.ok(Math.abs(parseFloat(await timestamp.getAttribute('data-test-observed-tilt')))>1,'dragging tilts the real Music timestamp');
      assert.deepEqual(await bottomSeek.boundingBox(),seekBounds,'timestamp motion never moves the range hit target');
    } finally { await page.mouse.up(); }
    assert.equal(await timestamp.evaluate(node=>node.style.rotate),'','releasing the range resets the timestamp');

    if (interactionMotionOnly) {
      if(screenshotDir) await page.waitForFunction(()=>!document.querySelector('[data-sonner-toast]'));
      const mini=music.getByRole('region',{name:'Music player',exact:true});
      const favorite=mini.getByRole('button',{name:'Save playing track',exact:true});
      const liquidHeart=favorite.locator('.tsugi-heart-fill');
      assert.equal(await favorite.getAttribute('aria-pressed'),'false');
      await liquidHeart.evaluate(node=>{
        node.addEventListener('animationstart',event=>{
          if(event.animationName==='tsugi-slosh') {
            node.dataset.liquidObserved='true';
            const motion=node.getAnimations().find(animation=>animation.animationName==='tsugi-slosh');
            if(motion) {motion.pause();motion.currentTime=140;}
          }
        },{once:true});
      });
      const hitbox=await favorite.boundingBox();
      await favorite.click();
      await liquidHeart.locator('xpath=self::*[@data-liquid-observed="true"]').waitFor();
      assert.equal(await favorite.getAttribute('aria-pressed'),'true');
      assert.deepEqual(await favorite.boundingBox(),hitbox,'liquid paint never moves the favorite target');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-liquid-heart-wide.png'),animations:'allow'});
      await liquidHeart.evaluate(node=>node.getAnimations().forEach(animation=>animation.finish()));
      await favorite.press('Space');
      assert.equal(await favorite.getAttribute('aria-pressed'),'false','keyboard can remove the save');
      await page.emulateMedia({reducedMotion:'reduce'});
      await page.setViewportSize({width:430,height:844});
      await favorite.press('Enter');
      assert.equal(await favorite.getAttribute('aria-pressed'),'true');
      assert.equal(await liquidHeart.evaluate(node=>node.getAnimations().length),0,'reduced motion saves directly');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-liquid-heart-compact.png'),animations:'disabled'});
      const bounds=await bottomSeek.boundingBox();
      await page.mouse.move(bounds.x+bounds.width*.1,bounds.y+bounds.height/2);
      await page.mouse.down();
      try {
        await page.mouse.move(bounds.x+bounds.width*.4,bounds.y+bounds.height/2,{steps:4});
        assert.equal(await timestamp.evaluate(node=>node.style.rotate),'','reduced motion never tilts the real timestamp');
        assert.deepEqual(await bottomSeek.boundingBox(),bounds);
      } finally {await page.mouse.up();}
      console.log('PASS: shared liquid heart animates a real Music save without moving the target, keyboard toggles work, and compact reduced motion suppresses fill animation and seek tilt.');
      return;
    }

    const singleQueue=music.locator('[data-ui="mini-queue"]');
    await singleQueue.locator('summary').click();
    assert.deepEqual(await singleQueue.locator('.tsugi-queue-track strong').allTextContents(),['CORS audio fixture','Direct audio fixture'],
      'an Eclipse search uses its visible result order as the queue');
    assert.equal(await singleQueue.locator('[data-ui="music-queue-suggestions"]').getByText('Direct audio fixture',{exact:true}).count(),0,
      'a queued search result is not repeated in recommendations');
    await singleQueue.locator('summary').click();
    await music.locator('[data-ui="music-suggestions"]').getByRole('heading',{name:'More from this artist',exact:true}).waitFor();
    await music.getByRole('button',{name:'Discover',exact:true}).click();
    const suggestions=music.locator('[data-ui="music-suggestions"]');
    const activeFeature=music.getByRole('region',{name:'Featured music',exact:true});
    await activeFeature.getByRole('heading',{name:'CORS audio fixture',exact:true}).waitFor();
    assert.equal(await activeFeature.getAttribute('data-spotlight'),'playing');
    assert.equal(await activeFeature.getAttribute('data-artwork'),listenOnly?'true':'false','show the active fixture’s actual artwork or no artwork, never borrowed art');
    await activeFeature.getByText('Tsugi audio fixture',{exact:true}).waitFor();
    await activeFeature.getByRole('button',{name:'Open player',exact:true}).waitFor();
    const artistHeading=suggestions.getByRole('heading',{name:'More from this artist',exact:true});
    await artistHeading.waitFor();
    const [artistBox,featureBox,sourceBox]=await Promise.all([
      artistHeading.boundingBox(), activeFeature.locator('.oto-discover-hero-copy').boundingBox(),
      music.locator('.tsugi-discovery-workspace .oto-source-status').boundingBox(),
    ]);
    assert.ok(artistBox&&featureBox&&sourceBox&&Math.abs(artistBox.x-featureBox.x)<1&&Math.abs(artistBox.x-sourceBox.x)<1,
      'Now Playing and Browsing share the actual More from this artist edge');
    await suggestions.getByText('Direct audio fixture',{exact:true}).waitFor();
    assert.equal(await suggestions.getByText('CORS audio fixture',{exact:true}).count(),0,'artist suggestions exclude the current track');
    assert.equal(await activeFeature.getByRole('button',{name:'Automix',exact:true}).getAttribute('aria-pressed'),'false','cross-provider metadata and automatic continuation are explicit opt-in');
    assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'suggestions never interrupt active audio');
    if (!listenOnly) {
      // The floating player has its own bounds and does not seal the viewport.
      // Check clearances and an independently anchored rail at each width.
      const bottomPlayer=music.getByRole('region',{name:'Music player',exact:true});
      await bottomPlayer.locator('.oto-transport[data-transport-theme="inkline"]').waitFor();
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).transportTheme),undefined,'Inkline is the unconfigured default');
      const transportViewports=[[1638,899],[1024,640],[390,590],[320,520]];
      const clearanceResults=[];
      for(const theme of ['classic','trace','mercury','keys','halo','split','rocker','clutch','float','prism','inkline']){
        await page.setViewportSize({width:1440,height:900});
        await expand();
        await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
        const options=expanded.getByRole('dialog',{name:'Player settings',exact:true});
        await choosePlayerSetting(options.getByRole('combobox',{name:'Transport theme',exact:true}), theme);
        await options.getByRole('button',{name:'Close',exact:true}).click();
        await options.waitFor({state:'hidden'});
        await minimise();
        await bottomPlayer.locator('.oto-transport[data-transport-theme="'+theme+'"]').waitFor();
        for(const [width,height] of transportViewports){
          await page.setViewportSize({width,height});
          await assertMusicRailPlayerSeam(page,theme+' at '+width+'px');
          const q=await bottomPlayer.evaluate(node=>{
            const rect=selector=>node.querySelector(selector).getBoundingClientRect();
            const buttons=Array.from(node.querySelectorAll('.oto-transport button[data-transport-action]'),b=>b.getBoundingClientRect());
            const bar=node.getBoundingClientRect(),timeline=rect('.oto-timeline'),toggle=rect('[data-transport-action="toggle"]');
            const metadata=rect('.tsugi-mini-track'),controlsTop=Math.min(...buttons.map(b=>b.top));
            const controlsBottom=Math.max(...buttons.map(b=>b.bottom)), bank=node.querySelector('.tsugi-themed-transport-bank')?.getBoundingClientRect();
            return {viewport:innerWidth, height:bar.height, top:controlsTop-bar.top, bottom:bar.bottom-timeline.bottom,
              bankTop:bank?bank.top-bar.top:undefined, sideInset:Math.min(...buttons.map(b=>Math.min(b.left-bar.left,bar.right-b.right))), timelineGap:timeline.top-controlsBottom, dpr:devicePixelRatio,
              fits:buttons.length===5&&buttons.every(b=>b.width>0&&b.height>0&&b.left>=bar.left&&b.right<=bar.right)
                &&timeline.left>=bar.left&&timeline.right<=bar.right,
              lift:innerHeight-bar.bottom,
              stacked:innerWidth<=1200, rowGap:controlsTop-metadata.bottom, toggleHeight:toggle.height};
          });
          clearanceResults.push({theme,width,...q});
          if(screenshotDir&&transportClearanceOnly){
            await mkdir(screenshotDir,{recursive:true});
            const bar=await bottomPlayer.boundingBox();
            await page.screenshot({path:join(screenshotDir,`transport-clearance-${theme}-${width}.png`),
              clip:{x:bar.x,y:Math.max(0,bar.y-18),width:bar.width,height:Math.min(height,bar.y+bar.height)-Math.max(0,bar.y-18)},animations:'disabled'});
          }
        }
        assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'transport clearance checks preserve the actual playback session');
      }
      await page.setViewportSize({width:1440,height:900});
      await expand();
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      const clearanceSettings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
      await choosePlayerSetting(clearanceSettings.getByRole('combobox',{name:'Transport theme',exact:true}), 'inkline');
      await clearanceSettings.getByRole('button',{name:'Close',exact:true}).click();
      await clearanceSettings.waitFor({state:'hidden'});
      await minimise();
      if(transportClearanceOnly)console.log('TRANSPORT GEOMETRY '+JSON.stringify(clearanceResults));
      for(const result of clearanceResults){
        assert.ok(result.fits&&result.lift>7&&result.top>=11&&result.bottom>=(result.width<=600?8:11)&&result.sideInset>=8&&result.timelineGap>=5
          &&(!result.stacked||result.rowGap>=5),'Music transport stays clear of the true bar, seek row and track edges: '+JSON.stringify(result));
      }
      console.log('PASS: all eleven Music transport themes keep safe playback-bar edges at wide, medium and short compact sizes.');
      if (transportClearanceOnly) return;
    }
    const listenNav=music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Listen',exact:true});
    const listenDesk=music.locator('[data-ui="music-listen"]');
    if(listenOnly) await page.setViewportSize({width:2048,height:1124});
    await listenNav.click();
    await listenDesk.locator('[data-signal="spectrum"]').waitFor();
    await page.waitForFunction(()=>Number(document.querySelector('[data-ui="listen-signal-value"]')?.textContent)>0);
    const assertListenAxis=async(expected)=>{
      const labels=listenDesk.locator('.oto-listen-axis > span');
      assert.deepEqual(await labels.allTextContents(),expected);
      assert.ok(await labels.evaluateAll(nodes=>nodes.every((node,i)=>i===0||nodes[i-1].getBoundingClientRect().right<=node.getBoundingClientRect().left)),'LISTEN axis labels are separately positioned');
    };
    const assertListenAlignment=async()=>{
      const boxes=await listenDesk.evaluate(node=>{
        const b=s=>{const r=node.querySelector(s).getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom};};
        const style=getComputedStyle(node.querySelector('.oto-listen-signal'));
        const actions=[...node.querySelectorAll('.oto-listen-record-actions > button')].map(e=>{const r=e.getBoundingClientRect(),s=getComputedStyle(e);return {x:r.x,y:r.y,height:r.height,right:r.right,pill:parseFloat(s.borderRadius)>=20};});
        const axes=[...node.querySelectorAll('.oto-listen-axis > span')].map(e=>({width:e.getBoundingClientRect().width,align:getComputedStyle(e).textAlign}));
        const canvas=node.querySelector('canvas');
        const recordStyle=getComputedStyle(node.querySelector('.oto-listen-record'));
        return {width:node.clientWidth,signal:b('.oto-listen-signal'),head:b('.oto-listen-signal-head'),matrix:b('.oto-listen-matrix'),matrixSize:[canvas.width,canvas.height],
          record:b('.oto-listen-record'),cover:b('.oto-listen-cover'),copy:b('.oto-listen-record-copy'),actions:b('.oto-listen-record-actions'),buttonBoxes:actions,axes,
          flat:[style,recordStyle].every(css=>css.backgroundColor==='rgba(0, 0, 0, 0)'&&css.borderTopWidth==='0px'&&css.boxShadow==='none'&&css.backdropFilter==='none'),
          queue:b('.oto-listen-upnext'),heading:b('.oto-listen-queue-title')};
      });
      const equal=(a,b)=>Math.abs(a-b)<=1;
      assert.ok(boxes.flat,'LISTEN meter and recording are both unframed');
      assert.ok(equal(boxes.cover.width,boxes.cover.height),'LISTEN artwork stays square');
      assert.ok(boxes.buttonBoxes.every(b=>b.height>=44&&b.pill&&b.x>=boxes.record.x&&b.right<=boxes.record.right),
        'LISTEN controls are at least 44px and stay within the recording strip: '+JSON.stringify(boxes.buttonBoxes));
      assert.deepEqual(boxes.matrixSize,[960,264],'LISTEN keeps the same pixel matrix resolution');
      assert.ok(equal(boxes.matrix.x,boxes.signal.x)&&equal(boxes.matrix.right,boxes.signal.right)&&equal(boxes.matrix.x,boxes.heading.x),
        'matrix and queue use the same canvas guides');
      if(boxes.width>760) {
        assert.ok(equal(boxes.matrix.right,boxes.record.right)&&equal(boxes.record.right,boxes.actions.right)&&
          equal(boxes.head.y+boxes.head.height/2,boxes.record.y+boxes.record.height/2)&&
          boxes.matrix.y-Math.max(boxes.head.bottom,boxes.record.bottom)<=17,
          'the recording folds into the readout row, sharing the matrix right edge: '+JSON.stringify(boxes));
      } else {
        assert.ok(equal(boxes.cover.x,boxes.matrix.x)&&equal(boxes.copy.x-boxes.cover.right,12)&&
          boxes.record.y>boxes.matrix.bottom&&boxes.queue.y>boxes.record.bottom,
          'compact recording sits directly below the matrix on the same left edge: '+JSON.stringify(boxes));
      }
      if(boxes.axes.length===3)assert.ok(boxes.axes[1].align==='center'&&equal(boxes.axes[0].width,boxes.axes[1].width)&&equal(boxes.axes[1].width,boxes.axes[2].width),'frequency labels use equal columns');
    };
    const assertQueueTools=async()=>{
      const tools=await listenDesk.locator('.oto-listen-queue-tools').evaluate(node=>{
        const open=node.querySelector('.oto-listen-queue-open'), mix=node.querySelector('.oto-listen-automix button'), icon=open.querySelector('svg');
        const a=open.getBoundingClientRect(),b=mix.getBoundingClientRect();
        return {gap:b.left-a.right, centerDelta:Math.abs(a.y+a.height/2-b.y-b.height/2), size:parseFloat(getComputedStyle(open).fontSize),
          mixSize:parseFloat(getComputedStyle(mix).fontSize), icon:icon.getBoundingClientRect().width, height:a.height};
      });
      assert.ok(tools.gap>=15.5&&tools.centerDelta<=1&&tools.size<tools.mixSize&&tools.icon<=13.5&&tools.height>=44,
        'the smaller Open player and AutoMix share a row with accessible targets and clear space: '+JSON.stringify(tools));
    };
    await assertListenAxis(['Bass','Midrange','Treble']);
    await assertListenAlignment();
    await assertQueueTools();
    const listenType=await listenDesk.locator('[data-ui="listen-signal-value"]').evaluate(async node=>{
      const loaded=await document.fonts.load('850 48px "Outfit"',node.textContent);
      const style=getComputedStyle(node);
      return {family:style.fontFamily,weight:style.fontWeight,stretch:style.fontStretch,loaded:loaded.some(face=>face.status==='loaded')};
    });
    assert.ok(listenType.family.includes('Outfit')&&listenType.weight==='850'&&listenType.stretch==='100%'&&listenType.loaded,'LISTEN uses the actual bundled OFFCUT display face');
    assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'LISTEN keeps the same playback request');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-listen-spectrum.png'),animations:'disabled'});
    const listenViewport=page.viewportSize();
    for(const width of [1440,760,440]){
      await page.setViewportSize({width,height:900});
      assert.ok(await listenDesk.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'LISTEN stacks without horizontal overflow');
      await assertListenAxis(['Bass','Midrange','Treble']);
      await assertListenAlignment();
      await assertQueueTools();
      const automixGeometry=await listenDesk.evaluate(node=>{
        const toggle=node.querySelector('.oto-listen-automix button'),copy=node.querySelector('.oto-listen-queue-help small');
        return {width:node.clientWidth,toggle:toggle?.getBoundingClientRect().toJSON(),copy:copy?.getBoundingClientRect().toJSON()};
      });
      if(automixGeometry.width<=540&&automixGeometry.toggle&&automixGeometry.copy)assert.ok(automixGeometry.copy.top>=automixGeometry.toggle.bottom-1,'compact LISTEN keeps Automix explanation below its toggle');
    }
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-listen-narrow.png'),animations:'disabled'});
    if(listenViewport)await page.setViewportSize(listenViewport);
    await page.emulateMedia({reducedMotion:'reduce'});
    await listenDesk.locator('[data-signal="reduced"]').waitFor();
    assert.equal(await listenDesk.locator('[data-ui="listen-signal-value"]').textContent(),'—');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await listenDesk.locator('[data-signal="spectrum"]').waitFor();
    await listenDesk.getByRole('button',{name:'Pause listening',exact:true}).click();
    await listenDesk.locator('[data-signal="paused"]').waitFor();
    assert.equal(await listenDesk.locator('.oto-listen-axis').count(),0,'paused meter has no duplicate status or fictitious axis');
    assert.equal(await listenDesk.locator('.oto-listen-status[role="status"]').textContent(),'Playback paused');
    await listenDesk.getByRole('button',{name:'Resume listening',exact:true}).click();
    await listenDesk.locator('[data-signal="spectrum"]').waitFor();
    assert.equal(await audio.getAttribute('data-audio-request'),firstRequest);
    if(listenOnly){
      const record=listenDesk.getByRole('region',{name:'Current recording'});
      const expandFromDesk=listenDesk.getByRole('region',{name:'Listening queue'}).getByRole('button',{name:'Open player',exact:true});
      assert.equal(await record.getByRole('button',{name:'Open player',exact:true}).count(),0,'Open player is not duplicated beside Pause');
      await page.keyboard.press('Tab');
      await expandFromDesk.focus();
      assert.equal(await expandFromDesk.evaluate(node=>getComputedStyle(node).outlineStyle),'solid');
      await page.keyboard.press('Enter');
      await expanded.waitFor();
      await minimise();
      const automix=listenDesk.getByRole('button',{name:'Automix',exact:true});
      await automix.click();
      assert.equal(await automix.getAttribute('aria-pressed'),'true');
      assert.equal(await automix.getAttribute('data-automix-state'),'on');
      await automix.click();
      assert.equal(await automix.getAttribute('aria-pressed'),'false');
      const queue=listenDesk.getByRole('region',{name:'Listening queue'});
      const queued=queue.getByRole('button',{name:/Direct audio fixture/});
      await queued.waitFor();
      assert.equal(await audio.getAttribute('data-audio-request'),firstRequest);
      assert.equal(await queue.locator('[data-count-badge]').textContent(),'1');
      await queued.hover();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-listen-queue.png'),animations:'disabled'});
      const playControl=await record.getByRole('button',{name:'Pause listening',exact:true}).elementHandle();
      await queued.click();
      await page.waitForFunction(request=>{const el=document.querySelector('[data-ui="tsugi-audio-engine"]');return el&&el.dataset.audioRequest!==request&&el.currentTime>.1},firstRequest);
      assert.ok(await playControl.evaluate(button=>button.isConnected),'track changes keep the existing Listen controls mounted');
      assert.deepEqual(errors,[]);
      console.log('PASS: Listen matrix, material, wide and compact geometry, focus, pause/resume, AutoMix, and queued-track playback.');
      return;
    }
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}).click();
    await expand();
    await expanded.getByText('Audio-reactive dot wave', { exact: true }).waitFor();
    await signal();
    const headerAutomix=expanded.locator('.oto-reference-hud').getByRole('button',{name:'Automix',exact:true});
    assert.equal(await headerAutomix.getAttribute('aria-pressed'),'false');
    await headerAutomix.click();
    assert.equal(await headerAutomix.getAttribute('aria-pressed'),'true');
    await expanded.getByRole('button',{name:'Queue',exact:true}).click();
    const expandedQueue=expanded.getByRole('region',{name:'Playback queue',exact:true});
    await expandedQueue.waitFor();
    assert.equal(await expanded.getByRole('button',{name:'Automix',exact:true}).count(),1,'expanded queue does not duplicate its header toggle');
    await expandedQueue.getByRole('button',{name:'Close queue',exact:true}).click();
    await expandedQueue.waitFor({state:'hidden'});
    // Shuffle is not a queue action in this layout. Use the bottom
    // transport, then re-open the same playing session.
    const setShuffle=async enabled=>{
      await minimise();
      await expanded.waitFor({state:'hidden'});
      const shuffleControl=music.getByRole('region',{name:'Music player',exact:true}).getByRole('button',{name:'Shuffle',exact:true});
      assert.equal(await shuffleControl.getAttribute('aria-pressed'),String(!enabled));
      await shuffleControl.click();
      assert.equal(await shuffleControl.getAttribute('aria-pressed'),String(enabled));
      await expand();
    };
    await setShuffle(true);
    // Eclipse AutoMix now stays active with Shuffle; only conflicting repeat
    // modes suspend it. Shuffle must not restart this real audio session.
    await headerAutomix.and(expanded.locator('[data-automix-state="on"]')).waitFor();
    assert.equal(await headerAutomix.getAttribute('aria-pressed'),'true');
    assert.equal(await audio.getAttribute('data-audio-request'),firstRequest);
    await setShuffle(false);
    await headerAutomix.and(expanded.locator('[data-automix-state="on"]')).waitFor();
    await headerAutomix.click();
    assert.equal(await headerAutomix.getAttribute('aria-pressed'),'false');
    assert.equal(await audio.getAttribute('data-audio-request'),firstRequest,'Automix controls preserve the playing audio');
    assert.equal(await page.evaluate(() => window.__musicAudioFixture.graphs.length), 1);
    await expanded.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    await seek(12);
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime - 12) < .1);
    // Expanded keyboard transport operates on the same real audio element.
    await expanded.evaluate(element => element.focus());
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime - 22) < .1);
    await page.keyboard.press('ArrowLeft');
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime - 12) < .1);
    const volumeSlider = expanded.getByRole('slider', { name: 'Volume', exact: true });
    const volumeBefore = Number(await volumeSlider.inputValue());
    const gainFor=level=>Math.expm1(level*3)/Math.expm1(3);
    const volumeDown=Math.max(0,volumeBefore-.05);
    const volumeUp=Math.min(1,volumeDown+.05);
    await page.keyboard.press('ArrowDown');
    await page.waitForFunction(gain => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').volume-gain)<.011,gainFor(volumeDown));
    assert.ok(Math.abs(Number(await volumeSlider.inputValue())-volumeDown)<.011,'visible volume moves by five points');
    await page.keyboard.press('ArrowUp');
    await page.waitForFunction(gain => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').volume-gain)<.011,gainFor(volumeUp));
    assert.ok(Math.abs(Number(await volumeSlider.inputValue())-volumeUp)<.011,'visible volume returns by five points');
    const seekSlider = expanded.getByRole('slider', { name: 'Seek position', exact: true });
    await seekSlider.focus();
    await page.keyboard.press('ArrowRight');
    await page.waitForFunction(() => Math.abs(document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime - 12.1) < .05);
    await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
    const playerSettings = expanded.getByRole('dialog', { name: 'Player settings', exact: true });
    const shortcuts = playerSettings.locator('details.tsugi-player-keyboard');
    await shortcuts.locator(':scope > summary').waitFor();
    assert.equal(await shortcuts.evaluate(node=>node.open),false,'keyboard help is collapsed by default');
    await shortcuts.locator(':scope > summary').press('Enter');
    await shortcuts.getByText('Seek by ten seconds',{exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-player-settings-expanded.png'),animations:'disabled'});
    await playerSettings.getByRole('button', { name: 'Close', exact: true }).focus();
    await page.keyboard.press('ArrowRight');
    assert.ok(Math.abs(await audio.evaluate(media => media.currentTime) - 12.1) < .05, 'settings never receive music seek commands');
    await playerSettings.getByRole('button', { name: 'Close', exact: true }).click();
    await playerSettings.waitFor({ state: 'hidden' });
    const settingsOpener = expanded.getByRole('button', { name: 'Player settings', exact: true });
    assert.ok(await settingsOpener.evaluate(button => document.activeElement === button), 'closing settings restores focus in the same commit');
    assert.ok(await expanded.evaluate(async element => {
      element.focus({ preventScroll: true });
      // A late requestAnimationFrame restoration must never steal subsequent
      // deliberate focus from the expanded player keyboard shortcuts.
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
      return document.activeElement === element;
    }), 'intentional player focus survives the next paint');
    await page.keyboard.press('Space');
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media && !media.paused && media.currentTime > 12.3;
    });
    assert.equal(await audio.getAttribute('data-audio-request'), firstRequest, 'keyboard resume after settings retains the audio session');
    await signal();
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, '09-eclipse-audio-wave.png') });
    }

    // Explicitly selecting the same URL must create a fresh element/graph.
    const repeatedRequest = await play('CORS audio fixture');
    assert.notEqual(repeatedRequest, firstRequest);
    await expand();
    await signal();
    await page.waitForFunction(() => window.__musicAudioFixture.graphs[0].context.state === 'closed');
    assert.equal(await page.evaluate(() => window.__musicAudioFixture.graphs[0].disconnected), true);
    assert.equal(await page.evaluate(() => window.__musicAudioFixture.graphs.length), 2);

    const directRequest = await play('Direct audio fixture');
    assert.equal(await audio.getAttribute('data-audio-mode'), 'direct');
    assert.equal(await audio.getAttribute('crossorigin'), null);
    await expand();
    await expanded.getByText('Audio visualization unavailable for this stream', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(request => window.__musicAudioFixture.elements.filter(item => item.request === request).map(item => item.mode), directRequest), ['cors', 'direct'], 'one application fallback creates a fresh media element');
    assert.equal(await page.evaluate(request => window.__musicAudioFixture.graphs.filter(item => item.request === request).length, directRequest), 0, 'opaque playback is never attached to a Web Audio graph');
    await page.waitForFunction(() => window.__musicAudioFixture.graphs.every(item => item.context.state === 'closed' && item.disconnected));
    assert.equal(await audio.evaluate(media => media.volume > 0 && !media.muted), true);
    const opaqueRequests = mediaRequests.filter(request => request.path === '/opaque.wav');
    assert.ok(opaqueRequests.some(request => request.cors) && opaqueRequests.some(request => !request.cors), 'fixture exercises both browser CORS rejection and ordinary media playback');
    const directAt = await audio.evaluate(media => media.currentTime);
    await page.waitForFunction(at => document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime > at + .2, directAt);
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, '09-eclipse-direct-fallback.png') });
    await minimise();
    await listenNav.click();
    await listenDesk.locator('[data-signal="unavailable"]').waitFor();
    assert.equal(await listenDesk.locator('[data-ui="listen-signal-value"]').textContent(),'—');
    assert.equal(await audio.getAttribute('data-audio-request'),directRequest);
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}).click();
    await expand();

    // The Windows fallback is level-only. Browser fixture responses exercise
    // the bridge and all three visual consumers, not a physical WASAPI device.
    await page.evaluate(() => { window.aiostreamsApp.browserAudioMeter = true; });
    await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
    const transportGroup = playerSettings.getByRole('region', {name:'Transport controls', exact:true});
    const transportPicker = transportGroup.getByRole('combobox', {name:'Transport theme', exact:true});
    const transportPreview = transportGroup.locator('[data-transport-preview]');
    const layoutPicker = playerSettings.getByRole('group', {name:'Player layout', exact:true});
    const initialLayout = await playerChoiceValue(layoutPicker);
    const previousAccent = await playerSettings.locator('.tsugi-accent-options button[aria-pressed="true"] > span').innerText();
    assert.equal(await playerChoiceValue(transportPicker),'inkline');
    if (initialLayout !== 'default') await choosePlayerSetting(layoutPicker, 'default');
    const transportRequest = await audio.getAttribute('data-audio-request');
    const transportBox = expanded.locator('[data-ui="gallery-glass-transport"] [data-transport-theme]');
    const captureStudy = async (theme,width) => {
      if (!screenshotDir || !transportChecksOnly) return;
      await playerSettings.getByRole('button',{name:'Close',exact:true}).click();
      await playerSettings.waitFor({state:'hidden'});
      const bank=transportBox.locator('.tsugi-themed-transport-bank');
      const crop=await bank.boundingBox();
      if(crop){
        const {height:vh}=page.viewportSize();
        const annotated=width===2048||width===440;
        const row=annotated?await expanded.locator('[data-ui="gallery-glass-transport"]').boundingBox():null;
        const x=Math.max(0,(row?.x??crop.x)-13), y=Math.max(0,(row?.y??crop.y)-11);
        await page.screenshot({path:join(screenshotDir,`transport-actual-${theme}-${width}.png`),
          animations:'disabled',clip:{x,y,width:Math.min(width-x,(row?.width??crop.width)+26),height:Math.min(vh-y,(row?.height??crop.height)+22)}});
        if(annotated&&theme==='prism'&&width===2048){
          const toggle=bank.getByRole('button',{name:'Pause',exact:true});
          await toggle.hover();
          await toggle.locator('xpath=self::*[@data-liquid-refracting]').waitFor();
          assert.ok(await toggle.evaluate(el=>{
            const box=el.getBoundingClientRect();
            const top=document.elementFromPoint(box.x+box.width/2,box.y+box.height/2);
            return el.contains(top)&&getComputedStyle(el).backdropFilter.includes('tsugi-liquid-control-refraction');
          }),'Prism reuses the actual liquid refraction on an unobstructed button');
          await page.mouse.move(1,1);
        }
      }
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      await playerSettings.waitFor();
    };
    const header=expanded.locator('.oto-reference-hud-left');
    const assertHeader=async width=>{
      await page.setViewportSize({width,height:900});
      const geometry=await header.evaluate(node=>{
        const box=element=>element?.getBoundingClientRect();
        const chevron=box(node.querySelector('.tsugi-control svg'));
        const toggle=box(node.querySelector('.oto-reference-automix'));
        const context=box(node.querySelector('.oto-player-context'));
        return {chevron:chevron.y+chevron.height/2, toggle:toggle.y+toggle.height/2,
          label:context?.height?context.y+context.height/2:null,
          height:toggle.height, noOverlap:!context?.width||context.right<=toggle.left};
      });
      assert.ok(Math.abs(geometry.chevron-geometry.toggle)<1&&geometry.height>=40&&geometry.noOverlap,JSON.stringify(geometry));
      if(width>620)assert.ok(geometry.label!==null&&Math.abs(geometry.label-geometry.toggle)<1,JSON.stringify(geometry));
    };
    await assertHeader(1440);
    await assertHeader(390);
    await page.setViewportSize({width:1440,height:900});
    await playerSettings.getByRole('button', {name:'Mint', exact:true}).click();
    const studyThemes=['trace','mercury','keys','halo','split','rocker','clutch','float','prism','inkline'];
    const studyGeometry=locator=>locator.evaluate(node=>{
      const buttons=[...node.querySelectorAll('button[data-transport-action]')];
      const by=action=>buttons.find(button=>button.dataset.transportAction===action);
      const rect=action=>by(action).getBoundingClientRect();
      const p=by('toggle');
      return {order:buttons.map(b=>b.dataset.transportAction),toggle:[rect('toggle').width,rect('toggle').height],
        y:buttons.map(b=>{const r=b.getBoundingClientRect();return r.top+r.height/2;}),
        classic:node.querySelectorAll('.tsugi-transport-glyph,.tsugi-transport-button').length,
        pauseInk:p.querySelector('svg path')?.getAttribute('d'),
        pauseOutlines:p.querySelectorAll('svg rect').length,
        trio:[...node.querySelectorAll('.tsugi-transport-triplet button')].map(button=>button.dataset.transportAction),
        widths:buttons.map(b=>b.getBoundingClientRect().width),
        heights:buttons.map(b=>b.getBoundingClientRect().height),
        labels:buttons.map(b=>b.querySelector('.tsugi-transport-key-label')?.textContent??null),
        divider:!!node.querySelector('.tsugi-transport-study-divider'),
        rockerPair:[...node.querySelectorAll('.tsugi-transport-rocker-pair button')].map(button=>button.dataset.transportAction),
        bankRadius:getComputedStyle(node.querySelector('.tsugi-themed-transport-bank')).borderTopLeftRadius,
        buttonRadius:getComputedStyle(p).borderTopLeftRadius,
        painted:getComputedStyle(p).backgroundColor};
    });
    const preservedSeek = expanded.locator('.tsugi-theme-seeker:not([data-seek-preview])');
    const beforeTransportSeek = await preservedSeek.getAttribute('data-seek-style');
    assert.equal(beforeTransportSeek,'kinetic-soundwave','unset seek style uses the approved default');
    for (const theme of studyThemes) {
      await choosePlayerSetting(transportPicker, theme);
      await transportBox.locator('[data-transport-action="toggle"]').waitFor();
      assert.equal(await transportBox.getAttribute('data-transport-theme'),theme);
      assert.equal(await transportPreview.getAttribute('data-transport-theme'),theme);
      assert.equal(await transportPreview.getByRole('button').count(),0,'static preview does not duplicate live controls');
      assert.equal(await transportBox.getByRole('button').count(),5);
      // Theme colors can be in flight when leaving Inkline's transparent play key.
      await transportBox.locator('[data-transport-action="toggle"]').evaluate(async button => {
        void getComputedStyle(button).backgroundColor;
        await Promise.allSettled(button.getAnimations().map(animation=>animation.finished));
      });
      const drawn=await studyGeometry(transportBox);
      assert.equal(drawn.classic,0,`${theme} cannot paint Classic glyphs or button styles`);
      if(theme==='prism'||theme==='inkline')assert.equal(drawn.pauseOutlines,2,'Outline pause glyphs keep two separate strokes');
      else if(theme==='clutch'||theme==='float')assert.equal(drawn.pauseInk,'M6 4.5h4v15H6zm8 0h4v15h-4z','new themes keep their own pause glyph');
      else assert.equal(drawn.pauseInk,'M6 4h4v16H6zm8 0h4v16h-4z','the prototype straight pause bars are rendered');
      if(theme==='prism'||theme==='clutch')assert.deepEqual(drawn.trio,['previous','toggle','next'],'the central trio remains distinct');
      assert.deepEqual(drawn.toggle,{trace:[52,52],mercury:[48,48],keys:[65,47],halo:[56,56],split:[97,44],rocker:[75,43],clutch:[70,44],float:[57,52],prism:[62,62],inkline:[52,50]}[theme],`${theme}: prototype play-face dimensions`);
      if(theme==='trace'){
        assert.equal(drawn.painted,'rgb(124, 222, 181)','Trace play/pause follows the active Mint accent');
        assert.equal(await transportPreview.locator('[data-transport-action="toggle"]').evaluate(node=>getComputedStyle(node).backgroundColor),
          drawn.painted,'settings preview uses the same Trace accent');
      }
      if(theme==='mercury')assert.equal(drawn.bankRadius,'999px','Mercury retains the single capsule');
      if(theme==='keys')assert.deepEqual(drawn.labels,['Shuffle','Back','Pause','Next','Repeat'],'Keys retains every exact key label');
      if(theme==='halo'){
        assert.deepEqual(drawn.order,['shuffle','previous','toggle','next','repeat']);
        assert.ok(Math.max(...drawn.y)-Math.min(...drawn.y)<=1,'Gallery Halo keeps the mode keys aligned outside the dial');
        assert.ok(drawn.heights[0]>=40&&drawn.heights[4]>=40,'both Halo mode keys keep a full hit area');
      }
      if(theme==='split'){
        assert.deepEqual(drawn.order,['toggle','previous','next','shuffle','repeat']);
        assert.deepEqual(drawn.labels,['Pause',null,null,null,null]);
        assert.equal(drawn.divider,true,'Split has a real divider, not a pseudo-edge on an icon');
      }
      if(theme==='rocker'){
        assert.deepEqual(drawn.order,['toggle','previous','next','shuffle','repeat']);
        assert.deepEqual(drawn.rockerPair,['previous','next'],'Rocker keeps the skip controls adjacent on one switch');
      }
      await captureStudy(theme,1440);
      assert.equal(await transportBox.evaluate(node=>node.style.getPropertyValue('--transport-theme-accent')),'#7CDEB5');
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).transportTheme),theme);
      assert.equal(await audio.getAttribute('data-audio-request'),transportRequest,'transport style cannot reload playback');
      assert.equal(await preservedSeek.getAttribute('data-seek-style'),beforeTransportSeek,'transport choice leaves the current seek style alone');
    }
    for (const [width,height] of [[2048,1124],[440,900]]) {
      await page.setViewportSize({width,height});
      for (const theme of ['split','prism','clutch','halo','inkline']) {
        await choosePlayerSetting(transportPicker,theme);
        const visuals=await transportBox.evaluate(node=>{
          const bank=node.querySelector('.tsugi-themed-transport-bank');
          const triplet=node.querySelector('.tsugi-transport-triplet');
          const toggle=node.querySelector('[data-transport-action="toggle"]');
          const seek=node.closest('[data-ui="gallery-glass-transport"]').querySelector('.oto-timeline');
          const position=el=>el.getBoundingClientRect();
          const keys=[...bank.querySelectorAll('button')];
          const bounds=keys.map(position);
          const paint=getComputedStyle(toggle);
          const housing=triplet&&getComputedStyle(triplet);
          const bankStyle=getComputedStyle(bank);
          return {
            clearance:position(bank).top-position(seek).bottom,
            fits:bounds.every(box=>box.left>=0&&box.right<=innerWidth+1&&box.top>=0&&box.bottom<=innerHeight+1),
            bounds:bounds.map(({left,right})=>({left,right})),
            rules:[bankStyle.borderBlockStartWidth,bankStyle.borderBlockEndWidth],
            buttonPaint:paint.backgroundColor+paint.backgroundImage,
            housingPaint:housing?.backgroundImage,
            buttonFilter:paint.backdropFilter,housingFilter:housing?.backdropFilter,
            rim:getComputedStyle(toggle,'::before').maskComposite,
            ink:keys.map(key=>key.querySelector('svg').getAttribute('stroke-width')),
          };
        });
        assert.ok(visuals.fits,theme+' fits the photographed viewport at '+width);
        if(theme==='split')assert.deepEqual(visuals.rules,['0px','0px'],'Split has no upper or lower decorative rule');
        if(theme==='prism'){
          assert.match(visuals.buttonFilter,/blur\(6px\)/,'the Prism lens filters the backdrop');
          assert.match(visuals.buttonPaint,/rgba\(0, 0, 0, 0\).*rgba\(/,'the Prism face is clear, not a solid fill');
          assert.match(visuals.rim,/exclude/,'the spectral rim does not paint across the lens center');
        }
        if(theme==='clutch'){
          assert.match(visuals.housingPaint,/rgba\(/,'the dark Clutch housing transmits the backdrop');
          assert.match(visuals.housingFilter,/blur\(16px\)/,'Clutch diffuses the backdrop');
        }
        if(theme==='halo'){
          assert.ok(visuals.clearance>=12,JSON.stringify({width,clearance:visuals.clearance}));
          assert.ok(visuals.bounds.every((box,i,keys)=>!i||box.left>=keys[i-1].right),'Halo enters each key from left to right without overlap');
        }
        if(theme==='inkline')assert.deepEqual(visuals.ink,Array(5).fill('1.65'),'Inkline uses one optical stroke weight');
        await captureStudy(theme,width);
      }
    }
    await page.setViewportSize({width:1440,height:900});
    await choosePlayerSetting(transportPicker, 'mercury');
    await playerSettings.getByRole('button', {name:'Coral', exact:true}).click();
    const accentPaint = transportBox.getByRole('button', {name:'Pause', exact:true});
    await page.waitForFunction(()=>document.querySelector('[data-ui="gallery-glass-transport"] [data-transport-theme="mercury"]')
      ?.style.getPropertyValue('--transport-theme-accent') === '#F17960');
    assert.match(await accentPaint.evaluate(node=>getComputedStyle(node).backgroundImage),/241, 121, 96/);
    await page.setViewportSize({width:390,height:780});
    for(const theme of studyThemes){
      await choosePlayerSetting(transportPicker, theme);
      assert.equal(await transportBox.evaluate(node=>{
        const bank=node.querySelector('.tsugi-themed-transport-bank');
        const box=bank.getBoundingClientRect();
        return box.left>=0&&box.right<=innerWidth+1&&bank.scrollWidth<=bank.clientWidth+1;
      }),true,`${theme}: prototype bank fits the compact Gallery without clipping`);
      await captureStudy(theme,390);
    }
    await choosePlayerSetting(transportPicker, 'halo');
    for (const layout of ['junction','nocturne','offcut']){
      await choosePlayerSetting(layoutPicker, layout);
      const bank=expanded.locator('[data-ui="tsugi-junction"] [data-transport-theme="halo"]');
      const drawn=await studyGeometry(bank);
      assert.equal(drawn.order.length,5,layout+' keeps all five study controls');
      assert.ok(Math.max(...drawn.y)-Math.min(...drawn.y)<=1,layout+' keeps Halo modes outside the dial, even on a narrow window');
      assert.ok(await bank.evaluate(node=>{
        const controls=node.querySelector('.tsugi-themed-transport-bank');
        const r=controls.getBoundingClientRect();
        return r.left>=0&&r.right<=innerWidth+1&&controls.scrollWidth<=controls.clientWidth+1;
      }),layout+' keeps the original study bank within the window');
    }
    await page.setViewportSize({width:1440,height:900});
    await playerSettings.getByRole('button', {name:previousAccent.trim(), exact:true}).click();
    await choosePlayerSetting(transportPicker, 'classic');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).transportTheme),'classic','Classic remains a saved opt-in');
    if (await playerChoiceValue(layoutPicker) !== initialLayout) await choosePlayerSetting(layoutPicker, initialLayout);
    assert.equal(await audio.getAttribute('data-audio-request'),transportRequest);
    console.log('PASS: prototype SVGs, all ten optional transport designs, desktop/compact geometry and live accents without changing the seekbar or reloading audio.');
    if (transportChecksOnly) return;

    const seekThemePicker=playerSettings.getByRole('combobox',{name:'Seek bar theme',exact:true});
    assert.equal(await playerChoiceValue(seekThemePicker),'kinetic-soundwave');
    assert.equal(await seekThemePicker.locator('xpath=..').locator('select').last().locator('option[value="phantom"]').count(),0);
    assert.equal(await seekThemePicker.locator('xpath=..').locator('select').last().locator('option[value="wave-line"]').textContent(),'Wave Line');
    const seekRequest=await audio.getAttribute('data-audio-request');
    const seekColor=playerSettings.getByLabel('Seek bar color',{exact:true});
    const preview=playerSettings.locator('[data-seek-preview]');
    assert.equal(await preview.getAttribute('aria-hidden'),'true');
    assert.equal(await preview.locator('input').count(),0,'visual preview must not introduce a second seek control');
    const visualizerBeforeColor=await page.evaluate(()=>localStorage.getItem('tsugi-art-visual-palette-v1'));
    const defaultSeek=await expanded.locator('.tsugi-theme-seeker:not([data-seek-preview])[data-seek-style="kinetic-soundwave"]').evaluate(node=>node.style.getPropertyValue('--seek-accent'));
    assert.equal(await playerSettings.getByRole('button',{name:'Reset to theme'}).count(),0);
    await seekColor.fill('#33c1dd');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).seekColor),'#33c1dd');
    for(const [theme,shape] of [['pixel','rect'],['wave','path'],['wave-line','path.tsugi-seek-wave-line-phase'],['regular',''],['dots','ellipse']]){
      await choosePlayerSetting(seekThemePicker, theme);
      const themed=expanded.locator('.tsugi-theme-seeker:not([data-seek-preview])[data-seek-style="'+theme+'"]');
      await themed.waitFor();
      const ink=themed.locator('.tsugi-theme-seek-played'+(shape?' '+shape:'')).first();
      // A straight SVG line has zero bounding-box height; its stroke is visible.
      await ink.waitFor({state:'attached'});
      if(theme==='regular')assert.equal(await ink.evaluate(node=>getComputedStyle(node).height),'3px','Regular uses the approved thicker line');
      assert.equal(await themed.getAttribute('data-seek-color'),'custom');
      assert.equal(await themed.locator('.tsugi-theme-seek-thumb').evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(51, 193, 221)','the playhead is colored even before any progress');
      assert.equal(await preview.getAttribute('data-seek-style'),theme);
      assert.equal(await preview.getAttribute('data-seek-color'),'custom');
      assert.equal(await ink.evaluate(node=>getComputedStyle(node).color),'rgb(51, 193, 221)');
      if(theme==='wave-line') {
        assert.equal(await ink.getAttribute('fill'),'none','Wave Line never uses the filled Wave silhouette');
        assert.equal(await ink.getAttribute('stroke'),'currentColor');
        assert.equal(await ink.getAttribute('vector-effect'),'non-scaling-stroke');
        assert.ok(await ink.evaluate(node=>node.getBBox().height>0),'the line undulates instead of appearing straight');
        const rest=themed.locator('.tsugi-seek-wave-line-rest');
        assert.ok(await rest.evaluate(node=>node.getBBox().height===0 && getComputedStyle(node).opacity==='1'),
          'With reactive motion disabled, the actual player paints the straight rail');
        const previewWave=preview.locator('path.tsugi-seek-wave-line-phase');
        assert.equal(await previewWave.evaluate(node=>node.getBBox().height>0 && getComputedStyle(node).fill==='none'),true,
          'The settings preview uses the same unfilled Wave Line geometry');
      }
      assert.equal(await themed.locator('input[type="range"]').count(),1);
      if(screenshotDir)await themed.screenshot({path:screenshotDir+'/seek-theme-'+theme+'.png',animations:'disabled'});
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).seekTheme),theme);
      assert.equal(await audio.getAttribute('data-audio-request'),seekRequest);
    }
    for (const theme of ['ferric', 'glass', 'splice']) {
      await choosePlayerSetting(seekThemePicker, theme);
      const themed = expanded.locator(`.tsugi-theme-seeker:not([data-seek-preview])[data-seek-style="${theme}"]`);
      const range = themed.getByRole('slider', { name: 'Seek position' });
      await range.waitFor();
      assert.equal(await range.count(), 1);
      const paint = await themed.locator('.tsugi-seek-material-fill').evaluate(node => getComputedStyle(node).backgroundImage);
      assert.match(paint, /gradient/);
      assert.match(paint, /51, 193, 221/,'the selected color feeds the material fill');
      if (theme === 'glass') {
        const rail = await themed.locator('.tsugi-seek-material-rail').evaluate(node =>
          [...getComputedStyle(node).backgroundImage.matchAll(/rgba\(([^)]+)\)/g)]
            .map(row=>row[1].split(',').map(Number)));
        assert.ok(rail.length >= 3 && rail.every(([r,g,b,a]) => r === g && g === b && a > 0 && a < 1),
          'custom Glass tint still leaves the untouched rail clear and neutral');
      }
      assert.equal(await preview.getAttribute('data-seek-style'),theme);
      assert.equal(await preview.getAttribute('data-seek-color'),'custom');
      const valueText = await range.getAttribute('aria-valuetext');
      assert.match(valueText ?? '', /^\d+:\d{2} of \d+:\d{2}$/);
      if (theme === 'splice') {
        const handle = themed.locator('.tsugi-seek-material-head');
        const timestamp = await handle.textContent();
        assert.match(timestamp ?? '', /^\d+:\d{2}$/);
        await seekColor.fill('#08080a');
        assert.equal(await handle.evaluate(node=>getComputedStyle(node).color),'rgb(255, 255, 255)','dark custom paint keeps a readable timestamp');
        await seekColor.fill('#33c1dd');
        assert.equal(await handle.evaluate(node=>getComputedStyle(node).color),'rgb(0, 0, 0)','light custom paint keeps a readable timestamp');
        assert.equal(await themed.evaluate(node => {
          const timeline = node.parentElement;
          return timeline.classList.contains('oto-timeline-ruler') || timeline.firstElementChild.textContent === '0:00';
        }), true);
      }
      if (screenshotDir) await themed.screenshot({path:screenshotDir+'/seek-theme-'+theme+'.png',animations:'disabled'});
      assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).seekTheme),theme);
      assert.equal(await audio.getAttribute('data-audio-request'),seekRequest);
    }
    const previousViewport=page.viewportSize();
    for (const width of [390,768,1024,1440]) {
      await page.setViewportSize({width,height:900});
      const seekSettings=playerSettings.getByRole('region',{name:'Seek bar',exact:true});
      await seekSettings.scrollIntoViewIfNeeded();
      assert.equal(await preview.evaluate(node=>{
        const preview=node.parentElement.getBoundingClientRect();
        const head=node.querySelector('.tsugi-seek-material-head').getBoundingClientRect();
        return preview.left >= 0 && preview.right <= innerWidth && head.left >= preview.left && head.right <= preview.right;
      }),true,`Splice color preview and timestamp stay inside the settings panel at ${width}px`);
      if (screenshotDir) await seekSettings.screenshot({path:screenshotDir+'/seek-color-settings-'+width+'.png',animations:'disabled'});
    }
    await page.setViewportSize(previousViewport);
    console.log('PASS: all eight seek themes apply custom paint with a non-interactive preview and no audio reload.');
    await choosePlayerSetting(seekThemePicker, 'kinetic-soundwave');
    await playerSettings.getByRole('button',{name:'Reset to theme'}).click();
    assert.equal(await seekColor.evaluate(node=>document.activeElement===node),true,'reset restores focus to the picker');
    assert.equal(await expanded.locator('.tsugi-theme-seeker:not([data-seek-preview])[data-seek-style="kinetic-soundwave"]').evaluate(node=>node.style.getPropertyValue('--seek-accent')),defaultSeek);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-player-visuals-v1')).seekColor),undefined);
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-art-visual-palette-v1')),visualizerBeforeColor,'seek color does not change visualizer settings');
    await seekColor.fill('#33c1dd');
    await playerSettings.getByLabel('Import Studio layout').setInputFiles({
      name:'color-check.eclipseplayer',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({
        schemaVersion:4,formFactor:'desktop',name:'Seek color fixture',
        background:{type:'solidColor',color:{hue:.65,saturation:.2,brightness:.1,alpha:1}},
        layers:[{id:'seek',kind:'progressBar',visible:true,transform:{x:.5,y:.65,width:.6,height:.08}}],
      })),
    });
    const studioRange=expanded.locator('[data-ui="tsugi-studio-stage"]').getByRole('slider',{name:'Seek position'});
    await studioRange.waitFor();
    assert.equal(await studioRange.evaluate(node=>getComputedStyle(node).accentColor),'rgb(51, 193, 221)','imported layouts keep geometry and honor the selected color');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    await playerSettings.getByRole('button',{name:'Reset to theme'}).click();
    assert.notEqual(await studioRange.evaluate(node=>getComputedStyle(node).accentColor),'rgb(51, 193, 221)');
    await choosePlayerSetting(playerSettings.getByRole('group', {name:'Player layout'}), 'default');
    await choosePlayerSetting(seekThemePicker, 'pixel');
    await playerSettings.getByRole('checkbox', { name: 'Reactive seek bar', exact: true }).check();
    await choosePlayerSetting(playerSettings.getByRole('combobox', { name: 'Listening mascot' }), 'builtin');
    await playerSettings.getByRole('button', { name: 'Close', exact: true }).click();
    await playerSettings.waitFor({ state: 'hidden' });
    await expanded.getByText('Audio-reactive dot wave', { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const root = document.querySelector('.oto-player');
      const pixels = root?.querySelector('[data-seek-style="pixel"][data-seek-motion="on"] .tsugi-theme-seek-played');
      return root?.dataset.audioMotion === 'reactive' && !!pixels && getComputedStyle(pixels).transform !== 'none' &&
        Number(root.style.getPropertyValue('--tsugi-audio-energy')) > .012 &&
        root.querySelector('svg.tsugi-ink-cat .music-notes')?.getAttribute('opacity') === '1' &&
        window.__readerFixture.browserMeterRequests?.length >= 3;
    });
    const canvas = expanded.locator('canvas[data-ui="tsugi-pixel-matrix"]');
    const activeMatrix = await canvas.evaluate(node => node.toDataURL());
    const meterOwner = await page.evaluate(() => window.__readerFixture.browserMeterRequests.at(-1));
    await expanded.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused &&
      document.querySelector('.oto-player')?.dataset.audioMotion === 'still');
    await page.waitForFunction(active => document.querySelector('.oto-player canvas[data-ui="tsugi-pixel-matrix"]')?.toDataURL() !== active, activeMatrix);
    const stoppedPolls = await page.evaluate(() => window.__readerFixture.browserMeterRequests.length);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__readerFixture.browserMeterRequests.length), stoppedPolls, 'paused fallback stops meter requests');
    await page.evaluate(() => { window.__readerFixture.browserMeterRespond = false; });
    await expanded.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(owner => window.__readerFixture.browserMeterRequests.at(-1) !== owner, meterOwner);
    await page.evaluate(owner => window.__readerFixture.emitBrowserAudioMeter(owner, 1), meterOwner);
    await page.waitForTimeout(160);
    assert.equal(await expanded.getAttribute('data-audio-motion'), 'still', 'a previous activation cannot animate the new one');
    await expanded.getByText('Audio levels unavailable · playback continues',{exact:true}).waitFor();
    const unavailableAt=await audio.evaluate(media=>media.currentTime);
    await page.waitForFunction(at=>document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime>at+.2,unavailableAt);
    await page.evaluate(() => { window.__readerFixture.browserMeterRespond = true; });
    await expanded.getByText('Audio-reactive dot wave',{exact:true}).waitFor();
    await page.waitForFunction(() => document.querySelector('.oto-player')?.dataset.audioMotion === 'reactive');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.waitForFunction(() => document.querySelector('.oto-player')?.dataset.audioMotion === 'still');
    const reducedPolls = await page.evaluate(() => window.__readerFixture.browserMeterRequests.length);
    await page.waitForTimeout(300);
    assert.equal(await page.evaluate(() => window.__readerFixture.browserMeterRequests.length), reducedPolls, 'reduced motion stops fallback polling');
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await page.waitForFunction(() => document.querySelector('.oto-player')?.dataset.audioMotion === 'reactive');
    assert.equal(await audio.getAttribute('data-audio-request'), directRequest, 'meter does not reload the actual stream');
    assert.equal(await audio.getAttribute('data-audio-mode'), 'direct');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, '09-eclipse-direct-meter.png') });
    // A native sample can be delivered after the browser stamps an animation
    // frame but before LISTEN paints it. Reproduce that ordering without real
    // device audio or relying on a slow runner to hit the race.
    await page.evaluate(() => {
      const requestFrame = window.requestAnimationFrame;
      window.__readerFixture.restoreListenFrame = () => { window.requestAnimationFrame = requestFrame; };
      window.requestAnimationFrame = callback => requestFrame.call(window, frameAt => {
        const fixture = window.__readerFixture;
        const request = fixture.browserMeterRequests.at(-1);
        if (request && document.querySelector('[data-ui="music-listen"]')) {
          fixture.emitBrowserAudioMeter(request, .45);
          queueMicrotask(() => callback(Math.min(frameAt, performance.now() - 1)));
        } else callback(frameAt);
      });
    });
    await minimise();
    await listenNav.click();
    await listenDesk.locator('[data-signal="level"]').waitFor({ timeout: 5000 });
    await listenDesk.getByText('Measured level history · no frequency data',{exact:true}).waitFor();
    await assertListenAxis(['Earlier','Now']);
    await page.evaluate(() => window.__readerFixture.restoreListenFrame());
    assert.equal(await audio.getAttribute('data-audio-request'),directRequest);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-listen-level-history.png'),animations:'disabled'});
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}).click();
    await expand();
    await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
    await choosePlayerSetting(playerSettings.getByRole('combobox',{name:'Seek bar theme',exact:true}), 'wave');
    await playerSettings.getByRole('checkbox', { name: 'Reactive seek bar', exact: true }).uncheck();
    await choosePlayerSetting(playerSettings.getByRole('combobox', { name: 'Listening mascot' }), 'off');
    await playerSettings.getByRole('button', { name: 'Close', exact: true }).click();
    await playerSettings.waitFor({ state: 'hidden' });
    await page.evaluate(() => { window.aiostreamsApp.browserAudioMeter = false; });
    console.log('PASS: direct Eclipse audio keeps playback and uses request-scoped measured-level fixture for seek pixels, matrix and cat; pause, stale activation and reduced motion stop it.');


    // Reject graph resumption only after a successful CORS load, while paused
    // and seeked. Fallback must not lose the user's pause or saved position.
    const failureRequest = await play('CORS audio fixture');
    await music.getByRole('region', { name: 'Music player', exact: true }).getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    await page.evaluate(() => { window.__musicAudioFixture.rejectNextResume = true; });
    // Set the current playback position before opening the visualizer.
    await audio.evaluate(media => { media.currentTime = 18; });
    await expand();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.dataset.audioMode === 'direct');
    await expanded.getByText('Audio visualization unavailable for this stream', { exact: true }).waitFor();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return !!media && media.readyState >= 2 && media.paused && Math.abs(media.currentTime - 18) < .1;
    });
    assert.equal(await page.evaluate(() => window.__musicAudioFixture.resumeRejections), 1);
    assert.deepEqual(await page.evaluate(request => window.__musicAudioFixture.elements.filter(item => item.request === request).map(item => item.mode), failureRequest), ['cors', 'direct']);
    assert.equal(await page.evaluate(() => window.__musicAudioFixture.graphs.some(item => item.mode === 'direct')), false);
    await expanded.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime > 18.2);

    // An old graph/fallback must not taint the next supported source or pause
    // playback when changing workspace. This mixed-queue test deliberately
    // starts all search results through the explicit bulk action.
    await minimise();
    const previousBulkRequest = await audio.getAttribute('data-audio-request');
    await music.getByRole('button',{name:'Play search results',exact:true}).click();
    await page.waitForFunction(previous=>{const media=document.querySelector('[data-ui="tsugi-audio-engine"]');return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1;},previousBulkRequest);
    await expand();
    await signal();
    await expanded.getByText('Audio-reactive dot wave', { exact: true }).waitFor();
    await minimise();
    const finalRequest = await audio.getAttribute('data-audio-request');
    const beforeRead = await audio.evaluate(media => media.currentTime);
    await music.getByRole('button', { name: 'Read', exact: true }).click();
    await page.locator('[data-page="read"]').waitFor({ state: 'visible' });
    await page.waitForFunction(at => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return !!media && !media.paused && media.currentTime > at + .2;
    }, beforeRead);
    assert.equal(await audio.getAttribute('data-audio-request'), finalRequest);
    // Append and play an actual local WAV between two remote tracks without
    // restarting the current remote session or using its provider for the WAV.
    await page.locator('[data-page="read"]').getByRole('button',{name:'Music',exact:true}).click();
    await music.waitFor({state:'visible'});
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Local music',exact:true}).click();
    const library=music.locator('[data-ui="tsugi-library"]');
    await library.locator('input[aria-label="Open local audio"]').setInputFiles({name:'Queue local fixture.wav',mimeType:'audio/wav',buffer:wav});
    const localRow=library.locator('.tsugi-collection-row').filter({hasText:'Queue local fixture'});
    await localRow.waitFor({state:'visible'});
    assert.ok(await localRow.evaluate(row=>row.getBoundingClientRect().height>=63&&getComputedStyle(row).borderBottomWidth==='0px'),'local library uses the roomier flat track row');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-tracklist-local.png'),animations:'disabled'});
    await localRow.locator('.tsugi-collection-play').click({button:'right'});
    await page.getByRole('menuitem',{name:'Play next',exact:true}).click();
    assert.equal(await audio.getAttribute('data-audio-request'),finalRequest,'Play next preserves current remote session');
    const shuffle=music.getByRole('button',{name:'Shuffle',exact:true});
    if(await shuffle.getAttribute('aria-pressed')!=='true')await shuffle.click();
    await music.getByRole('button',{name:'Next track',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media?.dataset.audioMode==='local'&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1;
    },finalRequest);
    if(await shuffle.getAttribute('aria-pressed')==='true')await shuffle.click();
    const localRequest=await audio.getAttribute('data-audio-request');
    const mixed=music.locator('[data-ui="mini-queue"]');
    await mixed.locator('summary').click();
    await mixed.locator('button[aria-current="true"]').filter({hasText:'Queue local fixture'}).waitFor();
    await mixed.getByText('Direct audio fixture',{exact:true}).waitFor();
    await mixed.locator('summary').click();
    await music.getByRole('button',{name:'Next track',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return !!media&&media.dataset.audioRequest!==previous&&media.dataset.audioMode!=='local'&&!media.paused&&media.currentTime>.1;
    },localRequest);
    // Persist the exact selected source/position only after opting in, then exercise a real reload.
    await music.getByRole('button', { name: 'Music sources', exact: true }).click();
    await sourceSettings.getByRole('checkbox', { name: /Remember my music sources/ }).check();
    await sourceSettings.getByRole('button', { name: 'Close', exact: true }).click();
    await expand();
    await expanded.getByRole('button', { name: 'Pause', exact: true }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    await seek(30);
    await page.waitForFunction(() => {
      const snapshot = JSON.parse(localStorage.getItem('tsugi-music-queue-v1') || 'null');
      return snapshot?.position >= 29.9 && snapshot?.queue[snapshot.index]?.id === 'opaque';
    });
    const saved = await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')));
    assert.equal(saved.queue.some(row => row.id.startsWith('local:')), false, 'temporary imports never survive reload');
    assert.equal(JSON.stringify(saved).includes('https://'), false, 'queue has no stream or artwork URL');
    await page.reload({ waitUntil: 'domcontentloaded' });
    await music.waitFor({ state: 'visible' });
    const restoredPlayer = music.getByRole('region', { name: 'Music player', exact: true });
    await restoredPlayer.getByRole('button', { name: 'Play', exact: true }).waitFor();
    assert.equal(await audio.count(), 0, 'restored player never opens an audio element until explicitly played');
    const restoredTitle = restoredPlayer.locator('.tsugi-mini-title');
    await restoredTitle.waitFor({ state: 'visible' });
    assert.equal(await restoredTitle.textContent(), 'Direct audio fixture', 'the restored current track is shown in the player title');
    const restoredQueue = restoredPlayer.locator('[data-ui="mini-queue"]');
    await restoredQueue.locator('summary').click();
    const restoredCurrent = restoredQueue.locator('.tsugi-queue-track[aria-current="true"]');
    await restoredCurrent.waitFor({ state: 'visible' });
    assert.equal(await restoredCurrent.locator('strong').textContent(), 'Direct audio fixture', 'the restored queue marks the same selected track');
    assert.equal(await restoredQueue.locator('.tsugi-queue-track').count(), saved.queue.length, 'all persistable queue entries survive reload');
    await restoredQueue.locator('summary').click();
    await restoredPlayer.getByRole('button', { name: 'Play', exact: true }).click();
    await page.waitForFunction(() => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media && !media.paused && media.currentTime >= 29.8;
    });
    await music.getByRole('button', { name: 'Music sources', exact: true }).click();
    await sourceSettings.getByRole('checkbox', { name: /Remember my music sources/ }).uncheck();
    await page.waitForFunction(() => localStorage.getItem('tsugi-music-queue-v1') === null);
    await sourceSettings.getByRole('button', { name: 'Close', exact: true }).click();
    // Import actual Spotify account-export metadata using the Library file input.
    // The test provider exposes only two music tracks; a podcast is skipped.
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Local music',exact:true}).click();
    const spotifyLibrary=music.locator('[data-ui="tsugi-library"]');
    const importButton=spotifyLibrary.getByRole('button',{name:'Import playlist',exact:true});
    const importDialog=spotifyLibrary.getByRole('dialog',{name:'Import playlist',exact:true});
    assert.equal(await spotifyLibrary.getByText('Your music, always with you',{exact:true}).count(),0,'Library header has no promotional overline');
    assert.equal(await spotifyLibrary.getByText('Import TSUGI JSON, M3U',{exact:false}).isVisible(),false,'import formats stay out of the main Library');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-library-header.png'),animations:'disabled'});
    await importButton.click();
    await importDialog.waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-library-import.png'),animations:'disabled'});
    assert.equal(await importDialog.getByText('Import TSUGI JSON, M3U',{exact:false}).isVisible(),true);
    await importDialog.getByRole('button',{name:'Cancel',exact:true}).click();
    await importDialog.waitFor({state:'hidden'});
    await importButton.click();
    await importDialog.waitFor();
    const song=(id,title)=>({track:{trackUri:'spotify:track:'+id,trackName:title,artistName:'Tsugi',albumName:'Fixture'}});
    await spotifyLibrary.locator('input[aria-label="Import playlist"]').setInputFiles({
      name:'Playlist1.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({playlists:[{name:'Spotify fixture',items:[
        song('0123456789ABCDEFGHIJKL','CORS audio fixture'),{episode:{name:'Podcast'}},song('ABCDEFGHIJKL0123456789','Direct audio fixture')
      ]}]}))
    });
    await importDialog.waitFor({state:'hidden'});
    await spotifyLibrary.getByText('Imported 1 Spotify playlists. Skipped 1 unsupported entries.',{exact:false}).waitFor();
    assert.deepEqual(await spotifyLibrary.locator('.tsugi-collection-row .tsugi-collection-title strong').allTextContents(),['CORS audio fixture','Direct audio fixture']);
    assert.equal(await spotifyLibrary.getByRole('link',{name:'Open original track on Spotify'}).first().getAttribute('href'),'https://open.spotify.com/track/0123456789ABCDEFGHIJKL');
    await spotifyLibrary.getByRole('link',{name:'Open original track on Spotify'}).first().locator('[data-provider-mark="spotify"] svg path').waitFor({state:'attached'});
    const beforeImportPlay=await audio.getAttribute('data-audio-request');
    await spotifyLibrary.getByRole('button',{name:'Play all',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const state=window.__readerFixture.taskbarState;
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&state&&!state.loading&&!state.paused&&state.next;
    },beforeImportPlay);
    await page.waitForFunction(()=>{
      const state=window.__readerFixture.taskbarState;
      return state?.progress > 0 && state.progress <= 10000 &&
        Number.isInteger(state.volumePercent) && state.volumePercent >= 0 && state.volumePercent <= 100;
    });
    const transportEpoch=await page.evaluate(()=>window.__readerFixture.taskbarState.epoch);
    const importedRequest=await audio.getAttribute('data-audio-request');
    await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch+1,'toggle'),transportEpoch);
    assert.equal(await audio.evaluate(media=>media.paused),false,'stale thumbnail command cannot pause the current session');
    await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch,'toggle'),transportEpoch);
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused&&window.__readerFixture.taskbarState?.paused);
    await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch,'toggle'),transportEpoch);
    await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused&&!window.__readerFixture.taskbarState?.paused);
    assert.equal(await audio.getAttribute('data-audio-request'),importedRequest,'taskbar toggle preserves the audio session');
    await page.evaluate(epoch=>window.__readerFixture.emitMusicControl(epoch,'next'),transportEpoch);
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const state=window.__readerFixture.taskbarState;
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&state&&!state.loading&&!state.next;
    },importedRequest);
    assert.equal(await music.locator('.tsugi-mini-title').textContent(),'Direct audio fixture');
    console.log('PASS: Spotify export import, ordered provider matching, epoch-gated taskbar playback controls and next track.');
    // Hit the actual Library Shuffle button with known ordering, not the
    // transport's shuffle toggle. Saved playlist order must remain intact.
    const previousShuffle=await audio.getAttribute('data-audio-request');
    await page.evaluate(()=>{
      window.__restoreTsugiShuffleRandom=Math.random;
      Math.random=()=>0;
    });
    try {
      await spotifyLibrary.getByRole('button',{name:'Shuffle',exact:true}).click();
    } finally {
      await page.evaluate(()=>{
        Math.random=window.__restoreTsugiShuffleRandom;
        delete window.__restoreTsugiShuffleRandom;
      });
    }
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const title=document.querySelector('.tsugi-mini-title');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&title?.textContent==='Direct audio fixture';
    },previousShuffle);
    assert.deepEqual(await spotifyLibrary.locator('.tsugi-collection-row .tsugi-collection-title strong').allTextContents(),['CORS audio fixture','Direct audio fixture']);
    assert.equal(await music.getByText('Finding a playable track:',{exact:false}).isVisible(),false,'shuffle does not leave the matching prompt up');
    const shuffledPlayback=await audio.getAttribute('data-audio-request');
    await music.getByRole('button',{name:'Next track',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const title=document.querySelector('.tsugi-mini-title');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&title?.textContent==='CORS audio fixture';
    },shuffledPlayback);
    console.log('PASS: exported playlist Shuffle starts the first shuffled match, keeps playlist order and plays the next queued occurrence.');

    const transferInput=spotifyLibrary.locator('input[aria-label="Import playlist"]');
    await transferInput.setInputFiles({name:'Mixtape.csv',mimeType:'text/csv',buffer:Buffer.from('Track URI,Track Name,Artist Name(s)\nspotify:track:0123456789ABCDEFGHIJKL,CORS audio fixture,Tsugi\n,Direct audio fixture,Tsugi\nspotify:episode:0123456789ABCDEFGHIJKL,Podcast,Tsugi')});
    await spotifyLibrary.getByText('Playlist imported. Skipped 1 unsupported entries.',{exact:false}).waitFor();
    assert.deepEqual(await spotifyLibrary.locator('.tsugi-collection-row .tsugi-collection-title strong').allTextContents(),['CORS audio fixture','Direct audio fixture']);
    assert.equal(await spotifyLibrary.getByRole('link',{name:'Open original track on Spotify'}).count(),1);
    // Mixed imports deliberately have different optional action sets. Keep
    // Time and queue columns aligned; no invisible focusable placeholders.
    const mixedTable=spotifyLibrary.locator('.oto-library-track-table');
    const originalViewport=page.viewportSize();
    for(const width of [1440,900,440]){
      await page.setViewportSize({width,height:900});
      const geometry=await mixedTable.evaluate(table=>{
        const bounds=element=>element?.getBoundingClientRect().toJSON();
        const header=table.querySelector('.tsugi-collection-columns');
        const rows=[...table.querySelectorAll('.tsugi-collection-row')].map(row=>({
          row:bounds(row),play:bounds(row.querySelector('.tsugi-collection-play')),time:bounds(row.querySelector('.tsugi-track-duration')),queue:bounds(row.querySelector('.oto-library-queue')),spotify:bounds(row.querySelector('.oto-library-spotify')),remove:bounds(row.querySelector('.oto-library-remove')),overflow:row.scrollWidth>row.clientWidth+1
        }));
        return {width:table.clientWidth,header:getComputedStyle(header).display==='none'?null:bounds(header.children[4]),rows,overflow:table.scrollWidth>table.clientWidth+1};
      });
      const [a,b]=geometry.rows;
      assert.ok(geometry.rows.length===2&&!geometry.overflow&&!a.overflow&&!b.overflow&&a.spotify&&!b.spotify&&Math.abs(a.time.right-b.time.right)<=1&&a.queue&&b.queue&&Math.abs(a.queue.left-b.queue.left)<=1,'mixed Library action slots align duration and queue: '+JSON.stringify(geometry));
      if(geometry.header)assert.ok(Math.abs(geometry.header.right-a.time.right)<=1,'Library Time heading aligns with durations: '+JSON.stringify(geometry));
      if(geometry.width<=440)assert.ok(!geometry.header&&a.queue.top>=a.play.bottom-1&&b.queue.top>=b.play.bottom-1,'compact Library gives the title a full row, tools below: '+JSON.stringify(geometry));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-library-mixed-'+width+'.png'),animations:'disabled'});
    }
    if(originalViewport)await page.setViewportSize(originalViewport);
    const previousTransferRequest=await audio.getAttribute('data-audio-request');
    await spotifyLibrary.getByRole('button',{name:'Play all',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&window.__readerFixture.taskbarState?.next;
    },previousTransferRequest);
    assert.equal(await music.locator('.tsugi-mini-title').textContent(),'CORS audio fixture');
    await transferInput.setInputFiles({name:'Converted.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify([{ 'Track URI':'spotify:track:0123456789ABCDEFGHIJKL','Track Name':'CORS audio fixture','Artist Name(s)':'Tsugi' }]))});
    await spotifyLibrary.getByText('Imported 1 Spotify playlists. Skipped 0 unsupported entries.',{exact:false}).waitFor();
    assert.deepEqual(await spotifyLibrary.locator('.tsugi-collection-row .tsugi-collection-title strong').allTextContents(),['CORS audio fixture']);
    console.log('PASS: playlist CSV and converted JSON import, metadata-only source matching and skipped entries.');
    // Exercise a different-artist radio result not present in the search
    // list. Metadata identifies it; only the addon owns the audio and ID.
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('CORS audio fixture');
    await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'CORS audio fixture'}).waitFor();
    const radioSeedRequest=await play('CORS audio fixture');
    const radioSuggestions=music.locator('[data-ui="music-suggestions"]');
    await radioSuggestions.getByRole('heading',{name:'More from this artist',exact:true}).waitFor();
    await page.evaluate(()=>{window.__readerFixture.eclipseRadioFixture=true;});
    const nativeLoadsBefore=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length);
    await radioSuggestions.getByRole('button',{name:/Automix/}).click();
    await radioSuggestions.getByRole('heading',{name:'Related tracks',exact:true}).waitFor();
    await radioSuggestions.getByText('New radio fixture',{exact:true}).waitFor();
    assert.equal(await radioSuggestions.getByText('Direct audio fixture',{exact:true}).count(),0,'radio does not replay the unrelated search list');
    assert.equal(await audio.getAttribute('data-audio-request'),radioSeedRequest,'finding related tracks does not interrupt playback');
    await audio.evaluate(media=>{media.currentTime=media.duration-.15;});
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&document.querySelector('.tsugi-mini-title')?.textContent==='New radio fixture';
    },radioSeedRequest);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),nativeLoadsBefore,'metadata recommendations never load foreign audio');
    assert.ok(await page.evaluate(()=>window.__readerFixture.musicMetadataRequests.some(m=>m.operation==='radio'&&m.value==='eclSeed1234')),'related identities come from the provider radio');
    const radioQueue=music.locator('[data-ui="mini-queue"]');
    await radioQueue.locator('summary').click();
    assert.deepEqual(await radioQueue.locator('.tsugi-queue-track strong').allTextContents(),['CORS audio fixture','New radio fixture']);
    const radioToggle = radioQueue.getByRole('button', { name: 'Automix', exact: true });
    assert.equal(await radioToggle.getAttribute('aria-pressed'),'true');
    const onRadioRequest = await audio.getAttribute('data-audio-request');
    // Keep the following unrelated metadata-album checks on an explicit
    // manual queue. Otherwise active AutoMix immediately refills singles.
    await radioToggle.click();
    assert.equal(await radioToggle.getAttribute('aria-pressed'),'false');
    assert.equal(await audio.getAttribute('data-audio-request'),onRadioRequest);
    await radioQueue.locator('summary').click();
    console.log('PASS: single-track Eclipse search, immediate same-artist suggestions, opt-in different-artist metadata matching, and natural queue-tail continuation through the original addon.');
    // A search-only addon gets metadata shelves and album browsing. Only an
    // actual addon result may enter playback; metadata IDs are not stream IDs.
    await page.evaluate(() => { window.__readerFixture.eclipseDiscoveryFixture = true; });
    await music.getByRole('button', { name: 'Discover', exact: true }).click();
    const refresh = music.getByRole('button', { name: 'Refresh music', exact: true });
    await refresh.waitFor();
    await page.waitForFunction(() => Array.from(document.querySelectorAll('button')).some(button => button.textContent.includes('Refresh music') && !button.disabled));
    await refresh.click();
    const metadataShelves = music.locator('[data-catalog-origin="metadata"]');
    const openMetadataAlbum = metadataShelves.locator('.tsugi-music-tile').filter({ hasText:'Metadata fixture album' });
    await openMetadataAlbum.waitFor();
    await metadataShelves.getByText('YouTube Music metadata',{exact:true}).first().waitFor();
    assert.ok(await metadataShelves.getByRole('button', { name: /CORS audio fixture/ }).count());
    assert.equal(await metadataShelves.getByRole('button', { name: 'Queue actions', exact: true }).count(), 0);
    const metadataFeature=music.getByRole('region',{name:'Featured music',exact:true});
    await metadataFeature.getByRole('heading',{name:'New radio fixture',exact:true}).waitFor();
    const activeCover=metadataFeature.locator('.oto-discover-playing-cover img');
    await activeCover.waitFor();
    await activeCover.evaluate(image=>image.decode());
    assert.equal(await activeCover.getAttribute('src'),relatedCover,'the hero uses the actual song artwork');
    const playbackBeforeCarousel=await audio.getAttribute('data-audio-request');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'09-music-discover-now-playing.png'),animations:'disabled'});
    await metadataFeature.getByRole('button',{name:'Now playing slide',exact:true}).press('ArrowRight');
    assert.equal(await metadataFeature.getAttribute('data-spotlight'),'editorial','editorial discovery remains available during playback');
    assert.equal(await metadataFeature.getAttribute('data-artwork'),'false','no invented artwork for metadata-only items');
    assert.equal(await metadataFeature.locator('.oto-discover-playing-cover,.oto-discover-hero-art').count(),0);
    assert.equal(await metadataFeature.getAttribute('data-ui'),'discover-editorial-hero','metadata-only feature stays in the same redesigned frame');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'09-music-discover-metadata-no-art.png'),animations:'disabled'});
    await metadataFeature.getByRole('button',{name:'Now playing slide',exact:true}).click();
    await metadataFeature.getByRole('heading',{name:'New radio fixture',exact:true}).waitFor();
    assert.equal(await audio.getAttribute('data-audio-request'),playbackBeforeCarousel,'browsing hero slides preserves the audio session');
    const quickMatch = metadataShelves.getByRole('button', { name: 'Find & play: Metadata fixture album', exact: true });
    const nativeBeforeQuickMatch = await page.evaluate(() => window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length);
    blockMetadataPreviewMatches = true;
    await quickMatch.focus();
    await page.keyboard.press('Enter');
    await metadataShelves.getByText('No unambiguous matches were found in this music source.',{exact:true}).waitFor();
    assert.equal(await audio.getAttribute('data-audio-request'),playbackBeforeCarousel,'no exact match leaves existing playback intact');
    blockMetadataPreviewMatches = false;
    await quickMatch.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1&&document.querySelector('.tsugi-mini-title')?.textContent==='CORS audio fixture';
    },playbackBeforeCarousel);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),nativeBeforeQuickMatch,'metadata source never receives playback');
    assert.equal(await music.locator('[data-ui="music-collection-workspace"]').count(),0,'quick match stays in Discover');
    const quickQueue = music.locator('[data-ui="mini-queue"]');
    await quickQueue.locator('summary').click();
    assert.deepEqual(await quickQueue.locator('.tsugi-queue-track strong').allTextContents(),['CORS audio fixture','Direct audio fixture']);
    await quickQueue.locator('summary').click();
    await openMetadataAlbum.click();
    const metadataDetail = music.locator('[data-ui="music-collection-workspace"]');
    await metadataDetail.getByText('Tracks are matched against your selected music source before playback or saving.', { exact: true }).waitFor();
    const previousDiscoveryRequest = await audio.getAttribute('data-audio-request');
    const beforeDiscoveryNativeLoads = await page.evaluate(() => window.__readerFixture.nativeMessages.filter(m => m.type === 'music-audio-load').length);
    const firstMetadataRow = metadataDetail.locator('.tsugi-remote-track-play').filter({ hasText: 'CORS audio fixture' });
    await firstMetadataRow.locator('.tsugi-track-play-target').click({position:{x:10,y:15}});
    await page.waitForFunction(previous => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media && media.dataset.audioRequest !== previous && !media.paused && media.currentTime > .1 && document.querySelector('.tsugi-mini-title')?.textContent === 'CORS audio fixture';
    }, previousDiscoveryRequest);
    assert.ok(await metadataDetail.isVisible(), 'matched single-track playback preserves the album');
    assert.equal(await firstMetadataRow.getAttribute('aria-current'), 'true');
    const discoveryQueue = music.locator('[data-ui="mini-queue"]');
    await discoveryQueue.locator('summary').click();
    assert.deepEqual(await discoveryQueue.locator('.tsugi-queue-track strong').allTextContents(), ['CORS audio fixture']);
    await discoveryQueue.locator('summary').click();
    const beforeBulkRequest = await audio.getAttribute('data-audio-request');
    await metadataDetail.getByRole('button', { name: 'Play all', exact: true }).click();
    await page.waitForFunction(previous => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media && media.dataset.audioRequest !== previous && !media.paused && media.currentTime > .1;
    }, beforeBulkRequest);
    await metadataDetail.getByText('1 tracks could not be matched and were skipped.', { exact: true }).waitFor();
    await discoveryQueue.locator('summary').click();
    assert.deepEqual(await discoveryQueue.locator('.tsugi-queue-track strong').allTextContents(), ['CORS audio fixture','Direct audio fixture']);
    await discoveryQueue.locator('summary').click();
    const bulkSave = metadataDetail.getByRole('button', { name: 'Save collection to library', exact: true });
    await bulkSave.click();
    await metadataDetail.getByRole('button', { name: 'Saved to library', exact: true }).waitFor();
    const snapshot = await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1') || '[]').find(list => list.collection?.id === 'tsugi:metadata:youtube-music:MPREfixturemetadata'));
    assert.ok(snapshot, 'metadata collection is saved as a local snapshot');
    assert.deepEqual(snapshot.tracks.map(track => track.id), ['cors','opaque']);
    assert.ok(snapshot.tracks.every(track => track.sourceId === snapshot.collection.sourceId && !track.streamURL));
    assert.equal(await page.evaluate(() => window.__readerFixture.nativeMessages.filter(m => m.type === 'music-audio-load').length), beforeDiscoveryNativeLoads);
    const rowActions = metadataDetail.locator('.tsugi-music-detail-track').filter({ hasText: 'Direct audio fixture' });
    await rowActions.getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Play next', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('[data-ui="music-collection-workspace"] button[aria-label="Play all"]')?.disabled);
    await discoveryQueue.locator('summary').click();
    assert.deepEqual(await discoveryQueue.locator('.tsugi-queue-track strong').allTextContents(), ['CORS audio fixture','Direct audio fixture','Direct audio fixture']);
    await discoveryQueue.locator('summary').click();
    console.log('PASS: metadata collection playback preserves browsing, matches album tracks in order, skips missing tracks, saves addon-owned snapshots and queues matched recordings.');
    // INK uses the selected provider for recordings and the same audio element
    // for public broadcasts. The station URL is intercepted, never contacted.
    await inkNav.click();
    await ink.getByRole('button',{name:/KEXP fixture live performance/}).waitFor();
    await ink.getByRole('button',{name:/Boiler Room fixture DJ set/}).waitFor();
    assert.equal(await ink.getByText('Unrelated studio recording',{exact:true}).count(),0);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-ink-recordings.png'),animations:'disabled'});
    const inkViewport=page.viewportSize();
    await page.setViewportSize({width:440,height:900});
    assert.ok(await ink.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'INK shelves are internally scrollable');
    assert.equal(await ink.locator('.oto-ink-station-meta a').count(),0,'station websites are not duplicated on the radio cards');
    const stationButtons=await ink.locator('.oto-ink-station-button').evaluateAll(nodes=>nodes.map(node=>({label:node.getAttribute('aria-label'),height:node.getBoundingClientRect().height})));
    assert.ok(stationButtons.length===4&&new Set(stationButtons.map(button=>button.label)).size===4&&stationButtons.every(button=>button.label&&button.height>=44),'station playback has distinct accessible labels and usable hit areas');
    assert.ok(await ink.locator('.oto-ink-programmes button').evaluateAll(nodes=>nodes.length>0&&nodes.every(node=>node.getBoundingClientRect().height>=44)),'programme navigation has consistent 44px targets');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-ink-narrow.png'),animations:'disabled'});
    if(inkViewport)await page.setViewportSize(inkViewport);
    const beforeRadio=await audio.getAttribute('data-audio-request');
    await ink.getByRole('button',{name:'Listen to KEXP',exact:true}).click();
    await ink.getByText('Playing broadcast',{exact:true}).waitFor();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1;
    },beforeRadio);
    const radioRequest=await audio.getAttribute('data-audio-request');
    assert.equal(await audio.count(),1,'one mounted music engine');
    await expand();
    await expanded.locator('[data-ui="ink-broadcast-player"]').waitFor();
    assert.equal(await expanded.getByRole('slider',{name:'Seek position',exact:true}).count(),0);
    assert.ok(await expanded.getByRole('button',{name:'Previous track',exact:true}).isDisabled());
    assert.ok(await expanded.getByRole('button',{name:'Next track',exact:true}).isDisabled());
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-ink-broadcast.png'),animations:'disabled'});
    await expanded.getByRole('button',{name:'Stop broadcast',exact:true}).click();
    await audio.waitFor({state:'detached'});
    await expanded.getByRole('button',{name:'Tune in',exact:true}).click();
    await page.waitForFunction(previous=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&media.dataset.audioRequest!==previous&&!media.paused&&media.currentTime>.1;
    },radioRequest);
    await minimise();
    await ink.getByRole('button',{name:/KEXP fixture live performance/}).click();
    await page.waitForFunction(()=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&!media.paused&&media.currentTime>.1&&document.querySelector('.tsugi-mini-title')?.textContent==='KEXP fixture live performance';
    });
    assert.equal(await music.locator('[data-ui="live-broadcast-timeline"]').count(),0,'ordinary recording transport returns');
    assert.equal(await audio.count(),1);
    console.log('PASS: INK source-owned recorded sessions, public broadcast replacement, real fixture audio, no seek on live streams, stop/reconnect, return to ordinary music and compact containment.');
    // A provider can resolve a valid URL which subsequently fails both audio paths.
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    await sourceSettings.getByRole('checkbox',{name:/Remember my music sources/}).check();
    await sourceSettings.getByRole('button',{name:'Close',exact:true}).click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-recent-music-v1')||'[]').some(row=>row.track.title==='KEXP fixture live performance'));
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('Unplayable fixture');
    await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
    await music.locator('[data-ui="music-track-row"]').filter({hasText:'Unplayable fixture'}).click();
    await page.waitForFunction(()=>{const media=document.querySelector('[data-ui="tsugi-audio-engine"]');return media?.dataset.audioMode==='direct'&&!!media.error;});
    // Exercise the real failed-stream banner rather than injecting a fake footer.
    const playbackError = music.locator('.oto-mini-player > [role="alert"]');
    await playbackError.waitFor({state:'visible'});
    const errorViewport = page.viewportSize();
    for (const [width,height] of [[2048,1124],[1440,900],[440,900]]) {
      await page.setViewportSize({width,height});
      await assertMusicRailPlayerSeam(page, 'failed-stream banner at ' + width + 'px');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-rail-stream-error-'+width+'.png'),animations:'disabled'});
    }
    if(errorViewport)await page.setViewportSize(errorViewport);
    console.log('PASS: failed-stream banner and Music rail meet at wide and narrow widths.');
    await music.getByRole('button',{name:'All media',exact:true}).click();
    await page.locator('.tsugi-world-toolbar').getByRole('button',{name:'Up next',exact:true}).click();
    const resume=page.getByRole('dialog',{name:'Up next',exact:true});
    await resume.getByRole('heading',{name:'KEXP fixture live performance',exact:true}).waitFor();
    assert.equal(await resume.getByRole('heading',{name:'Unplayable fixture',exact:true}).count(),0,'failed media is absent from Up next');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-recent-music-v1')||'[]').some(row=>row.track.id==='broken')),false,'failed media is never stored in listening history');
    await resume.getByRole('button',{name:'Close',exact:true}).click();
    console.log('PASS: audio which fails after URL resolution is not listening history or Up next.');
    assert.deepEqual(errors, []);
    console.log('PASS: real Eclipse CORS audio drives PCM waveform; same-URL replay, pause/seek, one direct fallback, rejected graph resume and Read continuity preserve playback.');
  } catch (error) {
    const mediaState = await page.evaluate(() => {
      const media = document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media ? { mode: media.dataset.audioMode, request: media.dataset.audioRequest,
        ready: media.readyState, network: media.networkState, paused: media.paused,
        position: media.currentTime, error: media.error?.code } : null;
    }).catch(() => null);
    console.error('Eclipse browser audio fixture failed', { mediaState, errors, mediaRequests });
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, '09-eclipse-audio-failure.png') }).catch(() => {});
    }
    throw error;
  } finally {
    try { await page.close(); } finally {
      mediaServer.closeAllConnections();
      await new Promise(resolve => mediaServer.close(resolve));
    }
  }
}
