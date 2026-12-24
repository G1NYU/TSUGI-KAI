import { choosePlayerSetting, playerChoiceValue } from './player-setting-choice-browser.mjs';
// Actual Music player, original SVG cover and an original PCM tone. All source
// and lyric responses are synthetic; no account or remote music is accessed.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { createServer } from 'node:http';
import { assertMusicRailPlayerSeam } from './music-player-seam.mjs';

async function assertFlatAutomixHeader(dialog,layout){
  const button=dialog.locator('.tsugi-player-hud .oto-reference-automix');
  await button.waitFor();
  const rendered=await button.evaluate(node=>{
    const css=getComputedStyle(node),b=node.getBoundingClientRect();
    return {flat:css.backgroundColor==='rgba(0, 0, 0, 0)'&&css.backgroundImage==='none'&&css.boxShadow==='none'&&css.backdropFilter==='none'&&css.borderTopWidth==='0px',height:b.height};
  });
  assert.ok(rendered.flat&&rendered.height>=40,layout+' expanded AutoMix remains flat: '+JSON.stringify(rendered));
  console.log('AUTOMIX_LAYOUT '+layout+' '+JSON.stringify(rendered));
}

async function assertTransportIdentity(surface, label, expectedActions = ['shuffle','previous','toggle','next','repeat']) {
  const transport = surface.locator('.oto-transport');
  assert.equal(await transport.count(), 1, label + ': exactly one transport');
  const buttons = transport.locator('button[data-transport-action]');
  const metrics = await buttons.evaluateAll(nodes => nodes.map(button => {
    const rect = button.getBoundingClientRect(), style = getComputedStyle(button);
    const svg = button.querySelector('svg.tsugi-transport-glyph');
    return {action:button.dataset.transportAction, width:rect.width, height:rect.height,
      background:style.backgroundColor, image:style.backgroundImage, shadow:style.boxShadow,
      viewBox:svg?.getAttribute('viewBox'), hidden:svg?.getAttribute('aria-hidden')};
  }));
  assert.deepEqual(metrics.map(m=>m.action), expectedActions, label + ': shared glyph family');
  for(const m of metrics) {
    assert.ok(m.width>=24 && m.height>=24, label + ': accessible target ' + m.action);
    assert.equal(m.background,'rgba(0, 0, 0, 0)',label + ': transparent ' + m.action);
    assert.equal(m.image,'none'); assert.equal(m.shadow,'none');
    assert.equal(m.viewBox,'0 0 24 24'); assert.equal(m.hidden,'true');
  }
  const toggle=transport.locator('[data-transport-action="toggle"]');
  await toggle.hover();
  assert.equal(await toggle.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)',label + ': no hover disc');
  await toggle.press('Tab');
  await toggle.focus();
  assert.ok(await toggle.evaluate(node=>{const s=getComputedStyle(node);return s.outlineStyle!=='none' && parseFloat(s.outlineWidth)>=2;}),label + ': visible focus');
  await toggle.evaluate(node=>node.blur());
}

// Compare compositor output, not merely image decoding and computed opacity.
async function assertPaintedProjection(page, image, label, surface) {
  await image.waitFor({state:'visible'});
  await image.evaluate(img=>img.decode());
  await page.waitForFunction(()=>!document.querySelector('[data-ui="music-artwork-retained"]:not([hidden])'));
  const clip = surface ? await surface.boundingBox() : undefined;
  const shown = await page.screenshot({animations:'disabled',scale:'css',clip});
  const old = await image.evaluate(img=>{const before=img.style.visibility;img.style.visibility='hidden';return before;});
  let hidden;
  try { hidden = await page.screenshot({animations:'disabled',scale:'css',clip}); }
  finally { await image.evaluate((img,before)=>{img.style.visibility=before;},old); }
  const changed = await page.evaluate(async ([a,b])=>{
    const sample=async encoded=>{
      const img=new Image();img.src='data:image/png;base64,'+encoded;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=128;canvas.height=72;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0,128,72);
      return ctx.getImageData(0,0,128,72).data;
    };
    const [left,right]=await Promise.all([sample(a),sample(b)]);
    let count=0;
    for(let i=0;i<left.length;i+=4) if(Math.abs(left[i]-right[i])+Math.abs(left[i+1]-right[i+1])+Math.abs(left[i+2]-right[i+2])>=8)count++;
    return count/(128*72);
  },[shown.toString('base64'),hidden.toString('base64')]);
  assert.ok(changed>.15,label+': projection visibly changes at least 15% of window pixels, got '+changed);
  console.log('PASS: painted album projection',label,changed.toFixed(3));
}

function originalTone() {
  const rate = 8000, samples = rate * 120;
  const wav = Buffer.alloc(44 + samples * 2);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4);
  wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22);
  wav.writeUInt32LE(rate, 24); wav.writeUInt32LE(rate * 2, 28);
  wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++) wav.writeInt16LE(Math.round(8000 * Math.sin(2 * Math.PI * 220 * i / rate)), 44 + i * 2);
  return wav;
}

// Compare compositor output inside the transformed overlap, not just CSS opacity.
export async function galleryOverlapPixels(page,flow,frontSelector,backSelector) {
  const point=await flow.evaluate((node,[frontSelector,backSelector])=>{
    const front=node.querySelector(frontSelector),back=node.querySelector(backSelector);
    const a=front.getBoundingClientRect(),b=back.getBoundingClientRect();
    for(let y=Math.ceil(Math.max(a.top,b.top))+14;y<Math.min(a.bottom,b.bottom)-14;y+=8){
      for(let x=Math.ceil(Math.max(a.left,b.left))+14;x<Math.min(a.right,b.right)-14;x+=8){
        const hit=(dx,dy)=>{
          const layers=document.elementsFromPoint(x+dx,y+dy);
          const f=layers.findIndex(el=>front.contains(el)), r=layers.findIndex(el=>back.contains(el));
          return f>=0&&r>f;
        };
        if([[0,0],[-5,0],[5,0],[0,-5],[0,5]].every(([dx,dy])=>hit(dx,dy)))return {x,y};
      }
    }
    return null;
  },[frontSelector,backSelector]);
  assert.ok(point,'fixture covers must overlap in front-to-back order');
  const clip={x:point.x-4,y:point.y-4,width:8,height:8};
  const shown=await page.screenshot({clip,animations:'disabled',scale:'css'});
  const back=flow.locator(backSelector);
  const old=await back.evaluate(el=>{const previous=el.style.visibility;el.style.visibility='hidden';return previous;});
  let hidden;
  try { hidden=await page.screenshot({clip,animations:'disabled',scale:'css'}); }
  finally { await back.evaluate((el,previous)=>{el.style.visibility=previous;},old); }
  return shown.equals(hidden);
}

export async function verifyMusicPlayerLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 2048, height: 1124 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  const source = 'https://original-player.example';
  const mediaOrigin = 'https://original-player-media.example';
  const art = `${mediaOrigin}/cover.svg`;
  const restrictedArt = `${mediaOrigin}/restricted-cover.svg`;
  const tracks = [
    { id: 'horizon', title: 'Where Is The Horizon', artist: 'Original Artist', album: 'Original Album', duration: 120, artworkURL: art },
    { id: 'without', title: 'Without Me', artist: 'Original Artist', duration: 120, artworkURL: restrictedArt },
    { id: 'next', title: 'Following The Evening Light Beyond the Distant Horizon (Album Version)', artist: 'Original Artist', duration: 120, artworkURL: art },
  ];
  const artistItem = { id: 'fixture-artist', type: 'artist', title: 'Original Artist Collection', artworkURL: art };
  const albumItem = { id: 'fixture-album', type: 'album', title: 'Original Collection Album', artist: 'Original Artist', artworkURL: art, year: '2026' };
  const artistTracks = [...tracks, ...[1, 2, 3].map(n => ({ ...tracks[0], id: 'artist-extra-' + n, title: 'Additional original track ' + n }))];
  const wav = originalTone();
  let streamRequests = 0;
  // Real byte-range transport, as in music-audio-browser and
  // music-lyrics-browser. A DevTools-fulfilled full WAV response can leave a
  // paused element with only its buffered prefix seekable.
  const mediaRequests = [];
  const mediaServer = createServer((request, response) => {
    const headers = { 'content-type': 'audio/wav', 'cache-control': 'no-store',
      'accept-ranges': 'bytes', 'access-control-allow-origin': '*' };
    if (request.url !== '/tone.wav') { response.writeHead(404, headers); response.end(); return; }
    mediaRequests.push(request.headers.range ?? '');
    const range = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? '');
    if (range) {
      const start = Number(range[1]), end = Math.min(wav.length - 1, range[2] ? Number(range[2]) : wav.length - 1);
      if (start > end) { response.writeHead(416, { ...headers, 'content-range': 'bytes */' + wav.length }); response.end(); return; }
      response.writeHead(206, { ...headers, 'content-length': end - start + 1, 'content-range': 'bytes ' + start + '-' + end + '/' + wav.length });
      response.end(wav.subarray(start, end + 1)); return;
    }
    response.writeHead(200, { ...headers, 'content-length': wav.length });
    response.end(wav);
  });
  const cover = '<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024"><rect width="1024" height="1024" fill="#4b5968"/><circle cx="740" cy="254" r="135" fill="#e9b68c"/><path d="M0 700L310 340L650 760L1024 430V1024H0Z" fill="#243d48"/><path d="M0 860L460 610L1024 900V1024H0Z" fill="#152b34"/></svg>';
  const capture = async name => {
    if (!screenshotDir) return;
    await mkdir(screenshotDir, { recursive: true });
    await page.screenshot({ path: join(screenshotDir, name + '.png'), animations: 'disabled', timeout: 10_000 });
  };
  try {
    await new Promise((resolve, reject) => { mediaServer.once('error', reject); mediaServer.listen(0, '127.0.0.1', resolve); });
    const mediaLoopback = 'http://127.0.0.1:' + mediaServer.address().port;
    await page.addInitScript(installDesktopFixture);
    await page.addInitScript(prototype => {
      const put = (key, value) => localStorage.setItem(key, JSON.stringify(value));
      put('tsugi-startup-area-v1', 'music');
      put('tsugi-onboarding-complete-v1', true);
      put('tsugi-matrix-mode-v1', prototype ? 'off' : 'wave');
      // This suite specifically exercises the original Classic glyphs and three-button OFFCUT.
      put('tsugi-player-visuals-v1', {transportTheme:'classic',seekTheme:'wave',...(prototype ? {seekMotion:false} : {})});
      put('tsugi-desktop-player-stage-v1', { id: 'default', imported: null });
      window.__playerLayoutAnalysers = [];
      const original = AudioContext.prototype.createAnalyser;
      AudioContext.prototype.createAnalyser = function (...args) {
        const analyser = original.apply(this, args);
        window.__playerLayoutAnalysers.push(analyser);
        return analyser;
      };
    }, Boolean(process.env.TSUGI_SYNTH_PROTOTYPE));
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      const headers = { 'access-control-allow-origin': '*', 'cache-control': 'no-store' };
      if (url.origin === source) {
        if (url.pathname === '/manifest.json') return route.fulfill({ headers, json: { id: 'original.player-layout', name: 'Original music source', version: '1', resources: ['search', 'stream'] } });
        if (url.pathname === '/search') return route.fulfill({ headers, json: { tracks, artists: [artistItem] } });
        if (url.pathname === '/artist/fixture-artist') return route.fulfill({ headers, json: { ...artistItem, topTracks: artistTracks, albums: [albumItem] } });
        if (url.pathname === '/album/fixture-album') return route.fulfill({ headers, json: { ...albumItem, tracks } });
        if (url.pathname.startsWith('/stream/')) {
          streamRequests++;
          return route.fulfill({ headers, json: { url: `${mediaOrigin}/tone.wav`, format: 'WAV' } });
        }
        return route.fulfill({ status: 404, headers });
      }
      if (url.href === art) return route.fulfill({ headers, contentType: 'image/svg+xml', body: cover });
      if (url.href === restrictedArt) {
        // Model the denied readable fetch explicitly: route.fulfill can bypass CORS enforcement.
        const requestHeaders = await route.request().allHeaders();
        if (requestHeaders.origin || requestHeaders['sec-fetch-mode'] === 'cors') return route.abort('failed');
        return route.fulfill({ headers: { 'cache-control': 'no-store' }, contentType: 'image/svg+xml', body: process.env.TSUGI_TAPE_ONLY ? cover.replace('#4b5968','#7d423a').replace('#243d48','#6e2d38').replace('#152b34','#432026') : cover });
      }
      if (url.origin === mediaOrigin && url.pathname === '/tone.wav') return route.fulfill({ status:302, headers:{ ...headers, location:mediaLoopback + '/tone.wav' } });
      if (url.hostname === 'lrclib.net') {
        const lyricHeaders = { ...headers, 'access-control-allow-headers': 'Lrclib-Client', 'access-control-allow-methods': 'GET, OPTIONS' };
        if (route.request().method() === 'OPTIONS') return route.fulfill({ status: 204, headers: lyricHeaders });
        const track = tracks.find(item => item.title === url.searchParams.get('track_name')) || tracks[0];
        const row = { id: tracks.indexOf(track) + 1, trackName: track.title, artistName: track.artist, albumName: track.album || '', duration: 120, syncedLyrics: ['[00:00.00]An original line for layout testing','[00:12.00]A second original line','[00:24.00]A third original line',...Array.from({length:24},(_,i)=>{const at=28+i*3;return '['+String(Math.floor(at/60)).padStart(2,'0')+':'+String(at%60).padStart(2,'0')+'.00]Original transcript line '+(i+4);})].join('\n') };
        return route.fulfill({ headers: lyricHeaders, json: url.pathname === '/api/get' ? row : [row] });
      }
      if (url.origin === origin || url.origin === mediaLoopback) return route.continue();
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sourceButton = process.env.TSUGI_SYNTH_PROTOTYPE ? 'Connect a music source' : 'Music sources';
    await music.getByRole('button', { name: sourceButton, exact: true }).click();
    const sources = music.getByRole('dialog', { name: 'Music sources', exact: true });
    await sources.getByRole('textbox', { name: 'Eclipse addon manifest URL' }).fill(source + '/manifest.json');
    await sources.getByRole('button', { name: 'Connect', exact: true }).click();
    await sources.waitFor({ state: 'hidden' });
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill('original');
    await music.locator('.tsugi-music-search form').getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('button', { name: /Original Artist Collection/ }).click();
    const collection = music.getByRole('region', { name: 'Music collection', exact: true });
    const collectionRows = collection.locator('.tsugi-music-detail-track');
    await collection.getByRole('button', { name: 'Show all 6 tracks', exact: true }).waitFor();
    assert.equal(await collectionRows.count(), 5);
    await collection.getByRole('button', { name: 'Show all 6 tracks', exact: true }).click();
    assert.equal(await collectionRows.count(), 6);
    await collection.getByRole('textbox', { name: 'Find collection tracks' }).fill('Additional original track 3');
    assert.equal(await collectionRows.count(), 1);
    await collection.getByRole('textbox', { name: 'Find collection tracks' }).fill('');
    await collection.getByRole('button', { name: 'Show fewer tracks', exact: true }).click();
    assert.equal(await collectionRows.count(), 5);
    await collectionRows.first().locator('.tsugi-track-play-target').click({position:{x:10,y:15}});
    await page.waitForFunction(() => { const media = document.querySelector('[data-ui="tsugi-audio-engine"]'); return media && !media.paused && media.currentTime > .1 && !media.error; });
    assert.equal(await collection.locator('.tsugi-remote-track-play[aria-current="true"]').count(), 1);
    await assertMusicRailPlayerSeam(page, 'playing collection at 2048px');
    const collectionAudio = await page.locator('[data-ui="tsugi-audio-engine"]').elementHandle();
    assert.ok(collectionAudio);
    const collectionRequest = await collectionAudio.getAttribute('data-audio-request');
    // The full-stage route is discoverable in the persistent bar, not behind
    // a hover-only tooltip or a second media session.
    const mini = music.locator('.oto-mini-player');
    const expandEntry = mini.getByRole('button', { name:'Expand player', exact:true });
    const coverEntry = mini.getByRole('button', { name:'Open current track player', exact:true });
    {
      const dialog = music.getByRole('dialog',{name:'Now playing',exact:true});
      const pick = async layout => {
        await dialog.getByRole('button',{name:'Player settings',exact:true}).click();
        const settings = dialog.getByRole('dialog',{name:'Player settings'});
        const header = await settings.locator('.tsugi-player-settings-head').evaluate(node=>{
          const outer=node.closest('[role=dialog]').getBoundingClientRect();
          const title=node.querySelector('h2').getBoundingClientRect();
          const search=node.querySelector('input[type="search"]').getBoundingClientRect();
          const close=node.querySelector('button').getBoundingClientRect();
          return {left:title.left-outer.left,right:outer.right-close.right,gap:search.top-title.bottom,aligned:Math.abs(close.top+close.height/2-title.top-title.height/2)};
        });
        assert.ok(header.left>=8&&header.right>=8&&header.gap>=4&&header.aligned<=8,JSON.stringify(header));
        await choosePlayerSetting(settings.getByRole('group',{name:'Player layout'}),layout);
        await settings.getByRole('button',{name:'Close',exact:true}).click();
      };
      await page.setViewportSize({width:2560,height:1440});
      await expandEntry.click();
      await pick('tape');
      await assertFlatAutomixHeader(dialog,'tape');
      const deck = dialog.locator('[data-ui="tape-deck"]');
      const seek = deck.getByRole('slider',{name:'Seek position',exact:true});
      const play = deck.locator('[data-transport-action="toggle"]');
      const reel = deck.locator('.oto-tape-reel').first();
      await deck.waitFor();
      const label = deck.locator('.oto-tape-cartridge-label');
      const reelWindow = deck.locator('[data-ui="tape-reels"]');
      const artwork=deck.locator('.oto-tape-source .oto-reference-art');
      assert.equal(await deck.locator('.oto-tape-fastener').count(),4);
      assert.equal(await deck.locator('.oto-tape-reel').count(),2);
      assert.equal(await label.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(247, 247, 245)');
      assert.ok(await label.locator('.oto-tape-stripes').evaluate(node=>getComputedStyle(node,'::before').backgroundImage.includes('linear-gradient')));
      const assertTapeCanvas = async () => {
        assert.equal(await dialog.locator('[data-ui="tsugi-album-backdrop"]').count(),0);
        const colors=await dialog.evaluate(node=>[
          getComputedStyle(node).backgroundColor,
          getComputedStyle(node.querySelector('.oto-reference-stage')).backgroundColor,
        ]);
        assert.equal(colors[1],'rgba(0, 0, 0, 0)','Cassette uses the player canvas with no separate fill');
        assert.notEqual(colors[0],'rgba(0, 0, 0, 0)');
        return colors[0];
      };
      const defaultCanvas=await assertTapeCanvas();
      await artwork.locator('img').first().evaluate(img=>img.decode());
      const repeat=deck.getByRole('button',{name:'Repeat',exact:true});
      await repeat.press('Space');
      assert.equal(await repeat.getAttribute('aria-description'),'Repeat all');
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-description'),'Repeat one');
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-pressed'),'false');
      const shuffle=deck.getByRole('button',{name:'Shuffle',exact:true});
      await shuffle.press('Space');
      assert.equal(await shuffle.getAttribute('aria-pressed'),'true');
      await shuffle.click();
      assert.equal(await shuffle.getAttribute('aria-pressed'),'false');
      await page.waitForFunction(()=>!document.querySelector('.oto-tape-ribbon input')?.disabled);
      assert.equal(await reel.evaluate(node=>getComputedStyle(node).animationPlayState),'running');
      await play.click();
      await page.waitForFunction(()=>document.querySelector('[data-ui="tape-deck"]')?.dataset.playing==='false');
      assert.equal(await reel.evaluate(node=>getComputedStyle(node).animationPlayState),'paused');
      assert.equal(await play.locator('svg').getAttribute('data-prototype-glyph'),'play');
      await seek.press('Home');
      await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime<.5);
      await seek.press('ArrowRight');
      await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.currentTime>0);
      const seekBox=await seek.boundingBox();
      await seek.click({position:{x:Math.floor(seekBox.width*.34),y:Math.floor(seekBox.height/2)}});
      await page.waitForFunction(()=>{
        const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
        return media?.duration > 0 && media.currentTime / media.duration > .25;
      });
      assert.equal(await deck.getByRole('slider',{name:'Volume',exact:true}).count(),1);
      await play.focus();
      await play.press('Tab');
      await page.keyboard.press('Shift+Tab');
      assert.ok(await play.evaluate(node=>node.matches(':focus-visible') && getComputedStyle(node).outlineStyle==='solid'));
      await play.hover();
      assert.ok(await play.evaluate(node=>node.matches(':hover')));
      await play.click();
      await page.waitForFunction(()=>document.querySelector('[data-ui="tape-deck"]')?.dataset.playing==='true');
      for (const [width,height] of [[2560,1440],[2048,1152],[440,900]]) {
        await page.setViewportSize({width,height});
        await page.mouse.move(2,2);
        const geometry = await deck.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          const stage=node.closest('.oto-player');
          const consoleBox=node.firstElementChild.getBoundingClientRect();
          const hud=stage.querySelector('.oto-reference-hud').getBoundingClientRect();
          const box=sel=>node.querySelector(sel).getBoundingClientRect();
          const cassette=box('.oto-tape-case'), label=box('.oto-tape-cartridge-label'), window=box('[data-ui="tape-reels"]');
          const internalDelta=Math.abs(cassette.right-label.right-(label.left-cassette.left));
          const reelDelta=Math.abs(label.left+label.width/2-(window.left+window.width/2));
          return {internalDelta,reelDelta,left:rect.left,right:innerWidth-rect.right, overflow:stage.scrollWidth-innerWidth, clearance:consoleBox.top-hud.bottom};
        });
        assert.ok(geometry.left>=12&&geometry.right>=12&&Math.abs(geometry.left-geometry.right)<=2&&geometry.overflow<=1&&geometry.clearance>=8&&geometry.internalDelta<=2&&geometry.reelDelta<=1,JSON.stringify(geometry));
        assert.ok(await reelWindow.isVisible());
        const coverBox=await artwork.boundingBox();
        assert.ok(coverBox&&coverBox.width===40&&coverBox.height===40,'Cassette album art stays a readable 40px square at '+width);
        assert.ok(await label.getByRole('heading').evaluate(node=>parseFloat(getComputedStyle(node).fontSize)<=25));
        assert.equal(await play.locator('svg').evaluate(node=>node.getBoundingClientRect().width),18);
        assert.equal(await label.getByText('Side A',{exact:true}).count(),1);
        assert.ok(await play.evaluate(node=>node.getBoundingClientRect().height>=44));
        await capture('tape-deck-'+width+'x'+height);
      }
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await reel.evaluate(node=>getComputedStyle(node).animationName),'none');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await deck.getByRole('button',{name:'Queue',exact:true}).click();
      const queue=dialog.getByRole('region',{name:'Queue controls',exact:true});
      await queue.waitFor();
      await queue.getByRole('button',{name:'Close queue',exact:true}).click();
      assert.ok(await deck.getByRole('button',{name:'Queue',exact:true}).evaluate(node=>document.activeElement===node));
      await deck.getByRole('button',{name:'Lyrics',exact:true}).click();
      await dialog.getByRole('button',{name:'Close lyrics',exact:true}).click();
      await deck.waitFor();
      assert.ok(await deck.getByRole('button',{name:'Lyrics',exact:true}).evaluate(node=>document.activeElement===node));
      assert.equal(await collectionAudio.getAttribute('data-audio-request'),collectionRequest);
      assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').count(),1);
      if(process.env.TSUGI_TAPE_ONLY){
        await page.setViewportSize({width:2560,height:1440});
        await deck.getByRole('button',{name:'Next track',exact:true}).click();
        await deck.getByRole('heading',{name:'Without Me',exact:true}).waitFor();
        assert.equal(await assertTapeCanvas(),defaultCanvas,'changing album art cannot tint the Cassette canvas');
        await page.waitForFunction(url=>document.querySelector('.oto-tape-source img:not([data-ui="music-artwork-retained"])')?.currentSrc===url,restrictedArt);
        await capture('tape-deck-second-album-2560x1440');
        await dialog.getByRole('button',{name:'Player settings',exact:true}).click();
        const settings=dialog.getByRole('dialog',{name:'Player settings'});
        const palettes=settings.locator('.tsugi-global-palettes');
        await palettes.getByRole('button',{name:'Mocha',exact:true}).click();
        await settings.getByRole('button',{name:'Close',exact:true}).click();
        assert.notEqual(await assertTapeCanvas(),defaultCanvas,'changing the app theme updates the Cassette canvas');
        await capture('tape-deck-mocha-2560x1440');
      }
      await pick('default');
      await dialog.getByRole('button',{name:'Minimise player',exact:true}).click();
      await page.setViewportSize({width:2048,height:1124});
      console.log('PASS: Cassette fits desktop and compact and operates the same audio engine.');
    }
    if (process.env.TSUGI_TAPE_ONLY) return;
    if (process.env.TSUGI_SYNTH_PROTOTYPE) {
      const dialog=music.getByRole('dialog',{name:'Now playing',exact:true});
      const meter=dialog.locator('[data-ui="expanded-audio-level"]');
      const fader=dialog.getByRole('slider',{name:'Volume',exact:true});
      const pickLayout=async layout=>{
        await dialog.getByRole('button',{name:'Player settings',exact:true}).click();
        const settings=dialog.getByRole('dialog',{name:'Player settings'});
        await choosePlayerSetting(settings.getByRole('group',{name:'Player layout'}),layout);
        await settings.getByRole('button',{name:'Close',exact:true}).click();
        await dialog.locator('[data-ui="tsugi-junction"][data-layout='+JSON.stringify(layout)+']').waitFor();
      };
      await page.setViewportSize({width:2560,height:1440});
      await expandEntry.click();
      for (const [width,height] of [[2560,1440],[440,900]]) {
        await page.setViewportSize({width,height});
        for (const layout of ['default','junction','nocturne','offcut']) {
          if (layout!=='default'||width===440) await pickLayout(layout);
          await dialog.locator('.tsugi-junction-art').first().evaluate(image=>image.decode());
          assert.equal(await meter.count(),0,'the small audio level display is removed');
          const source=dialog.locator('.oto-audio-source:visible').first();
          assert.equal(await source.textContent(),'Original music source');
          const box=await source.boundingBox();
          assert.ok(box&&box.x>=0&&box.x+box.width<=width&&box.y>=0&&box.y+box.height<=height);
          await fader.waitFor();
          await capture('player-no-meter-'+layout+'-'+width+'x'+height);
        }
      }
      await pickLayout('default');
      await fader.focus();
      const savedVol = Number(await fader.inputValue());
      await fader.press('ArrowLeft');
      assert.ok(Number(await fader.inputValue())<savedVol,'native keyboard changes real master volume');
      await fader.press('ArrowRight');
      assert.equal(Number(await fader.inputValue()),savedVol);
      const volume=dialog.locator('[data-ui="tsugi-volume"]');
      await volume.getByRole('button',{name:'Mute',exact:true}).click();
      assert.equal(await fader.inputValue(),'0');
      await volume.getByRole('button',{name:'Unmute',exact:true}).click();
      assert.equal(Number(await fader.inputValue()),savedVol);
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await meter.count(),0);
      await capture('gallery-synthkit-440-reduced');
      await page.emulateMedia({reducedMotion:'no-preference'});
      await page.locator('.oto-gallery-controls [data-transport-action="toggle"]').click();
      await page.waitForFunction(()=>document.querySelector('[data-ui=tsugi-audio-engine]')?.paused);
      await capture('gallery-synthkit-440-paused');
      await page.locator('.oto-gallery-controls [data-transport-action="toggle"]').click();
      await dialog.getByRole('button',{name:'Lyrics',exact:true}).click();
      await dialog.locator('[data-ui="lyric-audio-badges"] .oto-audio-source').waitFor();
      assert.equal(await meter.count(),0);
      await dialog.getByRole('button',{name:'Close lyrics',exact:true}).click();
      await dialog.getByRole('button',{name:'Player settings',exact:true}).click();
      const studioSettings=dialog.getByRole('dialog',{name:'Player settings'});
      const template={schemaVersion:4,formFactor:'desktop',name:'Original signal test',layers:[
        {id:'title',kind:'songTitle',visible:true,transform:{x:.5,y:.12,width:.7,height:.1}},
        {id:'art',kind:'artwork',visible:true,transform:{x:.5,y:.44,width:.27,height:.48}},
        {id:'volume',kind:'volumeKnob',visible:true,transform:{x:.5,y:.84,width:.27,height:.1}},
      ]};
      await studioSettings.locator('input[accept=".eclipseplayer,application/json"]').setInputFiles({
        name:'original-signal.eclipseplayer',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template)),
      });
      const studio=dialog.locator('[data-ui="tsugi-studio-viewport"]');
      await studio.waitFor();
      assert.equal(await meter.count(),0,'Studio does not add an extra meter');
      const source=dialog.locator('.oto-audio-source:visible');
      await source.waitFor();
      assert.equal(await source.textContent(),'Original music source');
      await dialog.getByRole('button',{name:'Minimise player',exact:true}).click();
      assert.equal(await mini.locator('[data-ui="expanded-audio-level"]').count(),0,'the mini player has no audio-level display');
      assert.ok(await collectionAudio.evaluate((media,request)=>media===document.querySelector('[data-ui="tsugi-audio-engine"]')&&media.dataset.audioRequest===request,collectionRequest),'no new audio session');
      assert.deepEqual(errors,[]);
      console.log('PASS: expanded players retain their source and volume controls without the extra meter.');
      return;
    }
    const entryStreamRequests = streamRequests;
    for (const width of [2048, 1440, 1301, 1001, 768, 480, 390]) {
      await page.setViewportSize({ width, height:width >= 1440 ? 900 : 850 });
      const geometry = await expandEntry.evaluate(button => {
        const box = button.getBoundingClientRect();
        const glyph = button.querySelector('svg').getBoundingClientRect();
        const tools = button.parentElement.getBoundingClientRect();
        const track = button.closest('.tsugi-mini-player-grid').querySelector('.tsugi-mini-track').getBoundingClientRect();
        const transport = [...button.closest('.tsugi-mini-player-grid').querySelectorAll('.oto-transport,.oto-timeline')].map(node=>node.getBoundingClientRect());
        const disjoint=(a,b)=>a.left>=b.right-1||a.right<=b.left+1||a.top>=b.bottom-1||a.bottom<=b.top+1;
        return {
          width:box.width, height:box.height, edge:innerWidth-box.right, glyphCenter:Math.abs(glyph.left+glyph.width/2-box.left-box.width/2),
          clearTrack:disjoint(tools,track),clearTransport:transport.every(box=>disjoint(tools,box)),
          pageFits:document.documentElement.scrollWidth<=innerWidth+1,
        };
      });
      assert.ok(geometry.width>=40 && geometry.width<=44.5 && geometry.height >= (width<=600 ? 44 : 40) && geometry.edge>=8, 'Expand player target fits the '+width+'px bar: '+JSON.stringify(geometry));
      assert.ok(geometry.glyphCenter<=1 && geometry.clearTrack && geometry.clearTransport && geometry.pageFits, 'Expand icon, tools, track and transport stay centered and separate at '+width+'px: '+JSON.stringify(geometry));
      assert.equal(await expandEntry.getAttribute('aria-haspopup'), 'dialog');
      assert.equal(await expandEntry.getAttribute('aria-label'), 'Expand player');
      assert.equal(await expandEntry.getAttribute('title'), 'Expand player');
      if(width===2048 || width===480) await capture('music-expand-entry-'+width);
    }
    await page.setViewportSize({width:2048,height:1124});
    await expandEntry.hover();
    const expandElement = await expandEntry.elementHandle();
    await page.waitForFunction(button=>getComputedStyle(button).backgroundColor!=='rgba(0, 0, 0, 0)',expandElement);
    // The global refraction layer arms after pointer-over. Assert the settled
    // hover, not an earlier frame before that separate effect can appear.
    const flatHover = await expandEntry.evaluate(async button=>{
      await Promise.allSettled(button.getAnimations().map(animation=>animation.finished));
      const style=getComputedStyle(button);
      return {shadow:style.boxShadow,backdrop:style.backdropFilter,refracting:button.hasAttribute('data-liquid-refracting')};
    });
    assert.deepEqual(flatHover,{shadow:'none',backdrop:'none',refracting:false},'settled hover fills the flat action without adding a second glass surface');
    await page.mouse.down();
    await page.waitForFunction(button=>getComputedStyle(button).scale==='0.96',expandElement);
    await page.mouse.move(8,100);
    await page.mouse.up();
    await expandElement.dispose();
    await page.emulateMedia({reducedMotion:'reduce'});
    await expandEntry.press('Tab');
    await expandEntry.focus();
    assert.ok(await expandEntry.evaluate(button => {const css=getComputedStyle(button);return css.outlineStyle!=='none' && parseFloat(css.outlineWidth)>=2;}),'labelled entry has visible keyboard focus');
    for (const opener of [expandEntry, coverEntry]) {
      const position = await collectionAudio.evaluate(media=>media.currentTime);
      await opener.press('Enter');
      const stageDialog=music.getByRole('dialog',{name:'Now playing',exact:true});
      await stageDialog.waitFor();
      await page.keyboard.press('Escape');
      await stageDialog.waitFor({state:'hidden'});
      assert.ok(await opener.evaluate(button=>document.activeElement===button),'close returns to the exact expand opener');
      assert.ok(await collectionAudio.evaluate((media, expected)=>media===document.querySelector('[data-ui="tsugi-audio-engine"]') && media.dataset.audioRequest===expected.request && !media.paused && media.currentTime+.25>=expected.position,{request:collectionRequest,position}),'expanded entry preserves playing media and position');
    }
    assert.equal(streamRequests,entryStreamRequests,'expanded entry never re-resolves the track');
    await page.emulateMedia({reducedMotion:'no-preference'});
    console.log('PASS: compact full-player entry fits 390–2048px, opens by keyboard, restores each opener and preserves the playing session.');
    await music.getByRole('button', { name: 'Open listening panel', exact: true }).click();
    const collectionDock = music.locator('[data-ui="music-listening-dock"]');
    await collectionDock.waitFor();
    const [collectionRect, dockRect] = await Promise.all([collection.boundingBox(), collectionDock.boundingBox()]);
    assert.ok(collectionRect && dockRect && collectionRect.x + collectionRect.width <= dockRect.x + 1, 'wide collection and dock must not overlap');
    const dockClose=collectionDock.getByRole('button',{name:'Close listening panel',exact:true});
    for(const width of [2048,390]) {
      await page.setViewportSize({width,height:width===2048?1124:900});
      const geometry=await dockClose.evaluate(button=>{
        const close=button.getBoundingClientRect(), glyph=button.querySelector('svg').getBoundingClientRect();
        const header=button.parentElement.getBoundingClientRect(), nav=button.previousElementSibling.getBoundingClientRect();
        const centered=Math.max(Math.abs(close.left+close.right-glyph.left-glyph.right),Math.abs(close.top+close.bottom-glyph.top-glyph.bottom))/2;
        return {width:close.width,height:close.height,right:header.right-close.right,gap:close.left-nav.right,centered,navCenter:Math.abs(close.top+close.bottom-nav.top-nav.bottom)/2};
      });
      assert.ok(geometry.width===44&&geometry.height===44&&geometry.right>=12&&geometry.gap>=4&&geometry.centered<1&&geometry.navCenter<1,
        'Listening dock close keeps a centered 44px target and independent clearance at '+width+': '+JSON.stringify(geometry));
      await collectionDock.getByRole('button',{name:'Queue',exact:true}).focus();
      await page.keyboard.press('Tab');
      const focus=await dockClose.evaluate(button=>{
        const outline=getComputedStyle(button);
        const marker=getComputedStyle(button.parentElement.querySelector('.tsugi-selection-glide'));
        const probe=document.createElement('span');button.append(probe);
        probe.style.color='var(--tsugi-accent)';
        probe.style.borderColor='color-mix(in srgb,var(--tsugi-accent) 42%,transparent)';
        const accent=getComputedStyle(probe).color, subtle=getComputedStyle(probe).borderTopColor;
        probe.remove();
        return {focused:document.activeElement===button,offset:outline.outlineOffset,color:outline.outlineColor,accent,marker:marker.borderTopColor,subtle};
      });
      assert.ok(focus.focused&&focus.offset==='-2px'&&focus.color===focus.accent&&focus.marker===focus.subtle,
        'Listening dock close uses the same theme accent as the selection marker, not a white inset focus ring: '+JSON.stringify(focus));
      console.log('Listening dock close at '+width+'px:',geometry,focus);
      const activeLyric=collectionDock.locator('.oto-lyric-line[aria-current="true"]').first();
      await activeLyric.waitFor();
      const colors=await activeLyric.evaluate(line=>{
        const reference=document.createElement('span');
        line.append(reference);
        reference.style.color='var(--tsugi-ink)';
        const ink=getComputedStyle(reference).color;
        reference.style.color='var(--tsugi-accent)';
        const accent=getComputedStyle(reference).color;
        reference.remove();
        const tab=line.closest('.tsugi-listening-dock').querySelector('nav [aria-pressed="true"]');
        return {lyric:getComputedStyle(line).color,ink,accent,tab:getComputedStyle(tab).color};
      });
      assert.equal(colors.lyric,colors.ink,'active lyric uses neutral ink at '+width+'px');
      assert.equal(colors.tab,colors.accent,'active dock tab keeps its theme accent');
      assert.notEqual(colors.lyric,colors.accent,'lyric text is not tinted by the selected accent');
      await capture('music-listening-dock-close-'+width);
    }
    await page.setViewportSize({width:1440,height:900});
    const previewGeometry = await collectionDock.evaluate(node => {
      const body = node.querySelector('.tsugi-dock-body');
      const style = getComputedStyle(body);
      return {
        width:node.getBoundingClientRect().width, bottom:node.getBoundingClientRect().bottom,
        footer:node.querySelector('[data-ui="music-dock-footer"]').getBoundingClientRect().bottom,
        art:node.querySelector('.tsugi-dock-cover').getBoundingClientRect().width,
        contentWidth:body.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
      };
    });
    assert.ok(Math.abs(previewGeometry.width-320)<=1,'approved 1440px workspace uses 320px dock');
    assert.ok(Math.abs(previewGeometry.bottom-previewGeometry.footer)<=1,'approved dock footer is pinned below scrolling lyrics');
    assert.ok(Math.abs(previewGeometry.art-Math.min(320,previewGeometry.contentWidth))<=2,'album cover fills the approved right panel without counting scrollbar width');
    await page.waitForFunction(() => {
      const art = document.querySelector('[data-ui="music-workspace-backdrop"] img');
      return art && art.complete && art.naturalWidth > 0;
    });
    const transparency = await page.context().newCDPSession(page);
    await transparency.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-transparency',value:'reduce'}]});
    assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency: reduce)').matches),'Windows reduced-transparency case is emulated');
    await assertPaintedProjection(page,music.locator('[data-ui="music-workspace-backdrop"] img'),'artist browsing with reduced transparency');
    await capture('48-artist-listening-workspace');
    await collection.getByRole('button', { name: /Original Collection Album/ }).click();
    await collection.getByRole('heading', { name: 'Original Collection Album', exact: true }).waitFor();
    await collection.getByRole('button', { name: 'Play all', exact: true }).waitFor();
    assert.equal(await collection.locator('.tsugi-remote-track-play[aria-current="true"]').count(), 1);
    await assertPaintedProjection(page,music.locator('[data-ui="music-workspace-backdrop"] img'),'album browsing with reduced transparency');
    await capture('48-album-now-1440x900');
    for (const mode of ['Queue','Lyrics']) {
      const position = await collectionAudio.evaluate(media=>media.currentTime);
      await collectionDock.getByRole('button',{name:mode,exact:true}).click();
      if(mode==='Queue') {
        await collectionDock.getByRole('heading',{name:'Now playing',exact:true}).waitFor();
        await collectionDock.getByRole('heading',{name:'Up next',exact:true}).waitFor();
      } else {
        await collectionDock.getByRole('button',{name:/A second original line/}).waitFor();
      }
      assert.equal(await music.getByRole('slider',{name:'Seek position',exact:true}).count(),1,'one primary transport in the album workspace');
      const [albumRect,panelRect] = await Promise.all([collection.boundingBox(),collectionDock.boundingBox()]);
      assert.ok(albumRect && panelRect && Math.abs(panelRect.width-320)<=1 && albumRect.x+albumRect.width<=panelRect.x+1,'1440px album and dock remain separate');
      assert.ok(await collectionAudio.evaluate((media,expected)=>media===document.querySelector('[data-ui="tsugi-audio-engine"]') && media.dataset.audioRequest===expected.request && !media.paused && media.currentTime+.25>=expected.position,{request:collectionRequest,position}), 'album dock tabs preserve playback and position');
      await capture('48-album-'+mode.toLowerCase()+'-1440x900');
    }
    await collectionDock.getByRole('button',{name:'Now playing',exact:true}).click();
    await page.setViewportSize({width:2048,height:1124});
    await capture('48-album-listening-workspace');
    await collection.getByRole('button', { name: 'Back to artist', exact: true }).click();
    await collection.getByRole('button', { name: 'Show all 6 tracks', exact: true }).waitFor();
    await collectionDock.getByRole('button', { name: 'Close listening panel', exact: true }).click();
    await collection.getByRole('button', { name: 'Back to music', exact: true }).click();
    await collection.waitFor({ state: 'detached' });
    assert.equal(await music.getByRole('textbox', { name: 'Search music', exact: true }).inputValue(), 'original');
    assert.ok(await collectionAudio.evaluate((media, request) => media === document.querySelector('[data-ui="tsugi-audio-engine"]') && media.dataset.audioRequest === request && !media.paused && media.currentTime > .1, collectionRequest), 'collection and dock navigation preserves the audio session');
    await collectionAudio.dispose();
    console.log('PASS: artist preview, full track filtering, album round trip and docked browsing preserve actual audio playback.');
    // Bulk queue is now explicit; an individual Eclipse result starts one song.
    await music.getByRole('button',{name:'Play search results',exact:true}).click();
    await page.waitForFunction(() => { const media = document.querySelector('[data-ui="tsugi-audio-engine"]'); return media && !media.paused && media.currentTime > .1 && !media.error; });
    const dockAudio = await page.locator('[data-ui="tsugi-audio-engine"]').elementHandle();
    assert.ok(dockAudio);
    const dockRequest = await dockAudio.getAttribute('data-audio-request');
    const dock = music.locator('[data-ui="music-listening-dock"]');
    const assertDockContinuity = async position => assert.ok(await dockAudio.evaluate((media, expected) => media === document.querySelector('[data-ui="tsugi-audio-engine"]') && media.dataset.audioRequest === expected.request && !media.paused && media.currentTime + .25 >= expected.position, {request:dockRequest,position}), 'Dock switches preserve the same playing audio session');
    let dockPosition = await dockAudio.evaluate(media => media.currentTime);
    const streamBaseline = streamRequests;
    await page.emulateMedia({reducedMotion:'no-preference'});
    await page.waitForFunction(() => { const img = document.querySelector('.tsugi-mini-track img'); return img?.complete && img.naturalWidth > 0; });
    // Observe real finite animations, without replacing their timing or playback.
    await page.evaluate(captureMotion => {
      window.__musicPresentationFlights = [];
      window.__captureMusicFlight = captureMotion;
      window.__musicFlightCapture = [];
      const animate = Element.prototype.animate;
      Element.prototype.animate = function(frames, options) {
        if (this instanceof HTMLCanvasElement && this.dataset.ui === 'music-cover-flight') {
          window.__musicPresentationFlights.push({ width:this.width, height:this.height,
            duration:options.duration, pointerEvents:getComputedStyle(this).pointerEvents,
            hidden:this.getAttribute('aria-hidden'), from:frames[0].transform });
        }
        const animation = animate.call(this, frames, options);
        // Sampling is isolated to the first real transition. Later reversal
        // and reduced-motion assertions run at ordinary wall-clock speed.
        if (window.__captureMusicFlight && options?.duration === 220 &&
            this.matches('[data-ui="music-cover-flight"], .tsugi-dock-cover > img, .tsugi-dock-body')) {
          animation.pause();
          animation.currentTime = 0;
          window.__musicFlightCapture.push(animation);
        }
        return animation;
      };
    }, !!screenshotDir);
    await music.getByRole('button', { name:'Open listening panel', exact:true }).click();
    await dock.waitFor();
    await page.waitForFunction(() => window.__musicPresentationFlights.length > 0);
    const firstFlight = await page.evaluate(() => window.__musicPresentationFlights[0]);
    assert.ok(firstFlight.width <= 512 && firstFlight.height <= 512 && firstFlight.width > 0 && firstFlight.height > 0);
    assert.equal(firstFlight.duration, 220);
    assert.equal(firstFlight.pointerEvents, 'none');
    assert.equal(firstFlight.hidden, 'true');
    assert.ok(firstFlight.from.includes('translate(') && firstFlight.from.includes('scale('));
    if (screenshotDir) {
      try {
        await mkdir(screenshotDir, { recursive: true });
        await page.evaluate(async () => {
          const image = document.querySelector('.tsugi-dock-cover > img');
          if (image) await image.decode();
        });
        for (const ms of [0,70,140,210]) {
          await page.evaluate(async time => {
            for (const animation of window.__musicFlightCapture) animation.currentTime = time;
            await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
          }, ms);
          await page.screenshot({path:join(screenshotDir,'u8-flight-'+String(ms).padStart(3,'0')+'.png'),animations:'allow',timeout:10_000});
        }
      } finally {
        await page.evaluate(() => {
          window.__captureMusicFlight = false;
          for (const animation of window.__musicFlightCapture) if (animation.playState === 'paused') animation.play();
          window.__musicFlightCapture = [];
        });
      }
    }
    await page.waitForFunction(() => !document.querySelector('[data-ui="music-cover-flight"]'));
    assert.equal(await music.locator('.oto-mini-player').count(), 0, 'Now playing dock owns the sole primary transport');
    await assertMusicRailPlayerSeam(page, 'Now playing dock', false);
    assert.equal(await dock.getByRole('slider', { name:'Seek position', exact:true }).count(), 1);
    await assertTransportIdentity(dock, 'listening dock');
    await assertDockContinuity(dockPosition);
    await capture('49-dock-now-playing');
    for (const mode of ['Lyrics','Queue','Now playing']) {
      dockPosition = await dockAudio.evaluate(media => media.currentTime);
      await dock.getByRole('button', {name:mode,exact:true}).click();
      assert.equal(await music.locator('.oto-mini-player').count(), mode === 'Now playing' ? 0 : 1);
      await assertMusicRailPlayerSeam(page, 'dock ' + mode, mode !== 'Now playing');
      assert.equal(await music.getByRole('slider', {name:'Seek position',exact:true}).count(), 1);
      if (mode === 'Lyrics') await dock.getByRole('button', {name:/A second original line/}).waitFor();
      if (mode === 'Queue') {
        await dock.getByRole('heading', {name:'Now playing',exact:true}).waitFor();
        await dock.getByRole('heading', {name:'Up next',exact:true}).waitFor();
        assert.equal(await dock.locator('.tsugi-queue-track[aria-current="true"] strong').textContent(), tracks[0].title);
        await dock.getByRole('heading', {name:'History',exact:true}).waitFor();
        const editable = dock.locator('.tsugi-queue-list > li:has(> .tsugi-queue-controls)');
        assert.ok(await editable.count()>0,'reference dock retains editable upcoming tracks');
        const geometry = await editable.evaluateAll(rows=>rows.map(row=>{
          const track=row.querySelector('.tsugi-queue-track'), controls=row.querySelector('.tsugi-queue-controls');
          const a=row.getBoundingClientRect(),b=track.getBoundingClientRect(),c=controls.getBoundingClientRect();
          return {height:a.height,aligned:Math.abs((b.y+b.height/2)-(c.y+c.height/2))<=2,contained:b.right<=c.left+1&&c.right<=a.right+1&&c.left>=a.left};
        }));
        assert.ok(geometry.every(row=>row.height<=64&&row.height>=59&&row.aligned&&row.contained),'roomier compact queue retains inline and contained edit controls: '+JSON.stringify(geometry));
        for(const name of ['Move earlier','Move later','Remove from queue'])assert.ok(await editable.first().getByRole('button',{name,exact:true}).isVisible(),name+' remains accessible');
      }
      await assertDockContinuity(dockPosition);
      await capture('49-dock-' + mode.toLowerCase().replace(' ','-'));
    }
    await page.setViewportSize({width:440,height:900});
    // Resizing across a rail breakpoint now animates the rail width and dock
    // inset. Sample both in one frame after the transition has settled rather
    // than comparing an intermediate panel edge with the final rail edge.
    const compactDockMetrics = () => {
      const root = document.querySelector('[data-page="music"]');
      const node = root?.querySelector(':scope > .tsugi-listening-dock');
      const rail = root?.querySelector('[data-ui="tsugi-desktop-rail"]');
      const workspace = root?.querySelector('.tsugi-music-workspace');
      if (!node || !rail || !workspace) return null;
      const panel = node.getBoundingClientRect(), sidebar = rail.getBoundingClientRect();
      return { x:panel.left, y:panel.top, right:panel.right, bottom:panel.bottom,
        railRight:sidebar.right, width:innerWidth, height:innerHeight,
        visibility:getComputedStyle(workspace).visibility,
        transitioning:[node,rail].some(el=>el.getAnimations().some(animation=>animation.playState==='running')) };
    };
    const initialCompactDock = await page.evaluate(compactDockMetrics);
    // The animation is 300ms; give a loaded CI compositor a bounded margin.
    // A genuinely misplaced panel or visible clipped workspace still fails.
    await page.waitForFunction(() => {
      const root = document.querySelector('[data-page="music"]');
      const panel = root?.querySelector(':scope > .tsugi-listening-dock');
      const rail = root?.querySelector('[data-ui="tsugi-desktop-rail"]');
      return panel && rail && [panel,rail].every(el=>el.getAnimations().every(animation=>animation.playState!=='running'));
    }, undefined, {timeout:3000});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const compact = await page.evaluate(compactDockMetrics);
    console.log('Compact dock resize geometry',JSON.stringify({initial:initialCompactDock,settled:compact}));
    assert.ok(compact && compact.x >= 0 && compact.right <= 441 && compact.y >= 0 && compact.bottom <= 901,
      'compact dock stays inside the viewport: '+JSON.stringify(compact));
    assert.ok(Math.abs(compact.x-compact.railRight)<2&&Math.abs(compact.right-compact.width)<2&&
      compact.visibility==='hidden', 'the compact panel reaches the rail edge and hides the clipped browse column: '+JSON.stringify(compact));
    await capture('49-dock-narrow');
    await page.setViewportSize({width:2048,height:1124});
    dockPosition = await dockAudio.evaluate(media => media.currentTime);
    await page.waitForFunction(() => { const img = document.querySelector('.tsugi-dock-cover > img'); return img?.complete && img.naturalWidth > 0; });
    const beforeExpand = await page.evaluate(() => window.__musicPresentationFlights.length);
    await dock.getByRole('button', {name:'Expand player',exact:true}).click();
    const dockExpanded = music.getByRole('dialog',{name:'Now playing',exact:true});
    await dockExpanded.waitFor();
    assert.equal(await dock.count(),0);
    await page.waitForFunction(count => window.__musicPresentationFlights.length > count, beforeExpand);
    await assertDockContinuity(dockPosition);
    // Reverse the presentation without waiting on the animation. No duplicate
    // dock/transport, lost focus, extra stream resolution or retained overlay.
    await dockExpanded.getByRole('button',{name:'Minimise player',exact:true}).click();
    await dock.waitFor();
    assert.ok(await dock.getByRole('button',{name:'Expand player',exact:true}).evaluate(button=>document.activeElement===button),'minimise restores the originating control');
    assert.equal(await music.getByRole('slider',{name:'Seek position',exact:true}).count(),1);
    assert.ok(await page.locator('[data-ui="music-cover-flight"]').count()<=1);
    await page.waitForFunction(() => !document.querySelector('[data-ui="music-cover-flight"]'));
    await assertDockContinuity(dockPosition);
    await page.emulateMedia({reducedMotion:'reduce'});
    const beforeReduced = await page.evaluate(() => window.__musicPresentationFlights.length);
    await dock.getByRole('button',{name:'Expand player',exact:true}).click();
    await dockExpanded.waitFor();
    await dockExpanded.getByRole('button',{name:'Minimise player',exact:true}).click();
    await dock.waitFor();
    assert.equal(await page.evaluate(()=>window.__musicPresentationFlights.length),beforeReduced,'reduced motion creates no shared-cover flight');
    assert.equal(await page.locator('[data-ui="music-cover-flight"]').count(),0);
    await assertDockContinuity(dockPosition);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await dock.getByRole('button',{name:'Close listening panel',exact:true}).click();
    assert.equal(await dock.count(),0);
    await music.getByRole('button',{name:'Open listening panel',exact:true}).waitFor();
    await assertDockContinuity(dockPosition);
    assert.equal(streamRequests,streamBaseline,'presentation changes never resolve another stream');
    console.log('PASS: bounded shared-cover flights, interruption, reduced motion, focus restoration and unchanged audio/stream request.');
    await dockAudio.dispose();
    await music.getByRole('button', { name: 'Expand player', exact: true }).click();
    const expanded = music.getByRole('dialog', { name: 'Now playing', exact: true });
    const stage = expanded.locator('[data-ui="tsugi-junction"]');
    assert.equal(await expanded.locator('.oto-reference-hud [data-ui="tsugi-brand"]').count(), 0, 'physical-device feedback removes expanded-player wordmark');
    assert.equal(await expanded.getByRole('button',{name:'Minimise player',exact:true}).count(),1,'expanded player retains accessible minimise command');
    const headerAlignment = await expanded.locator('.oto-reference-hud-left').evaluate(node=>{
      const center=el=>{const b=el.getBoundingClientRect();return b.top+b.height/2;};
      return [...node.children].filter(el=>el.getClientRects().length).map(center);
    });
    assert.ok(headerAlignment.every(y=>Math.abs(y-headerAlignment[0])<=1),'expanded header controls share their vertical centre');
    await expanded.getByText('Audio-reactive dot wave', { exact: true }).waitFor();
    await page.waitForFunction(() => window.__playerLayoutAnalysers.some(analyser => { const samples = new Uint8Array(analyser.fftSize); analyser.getByteTimeDomainData(samples); return analyser.context.state === 'running' && samples.some(value => Math.abs(value - 128) > 3); }));
    await page.evaluate(() => document.fonts.ready);
    const globalAccent = await page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--tsugi-accent').trim());
    const accentRequest = await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    const accentSettings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
    const appearanceGeometry = await accentSettings.locator('.tsugi-global-appearance').evaluate(node=>{
      const headings=[...node.querySelectorAll(':scope > h3')];
      const centers=headings.map(h=>{const a=h.getBoundingClientRect(),b=h.querySelector('svg').getBoundingClientRect();return Math.abs(a.top+a.height/2-b.top-b.height/2);});
      const palettes=[...node.querySelectorAll('.tsugi-global-palettes button')].map(b=>b.getBoundingClientRect().height);
      return {centers,palettes,scroll:node.scrollWidth,client:node.clientWidth};
    });
    assert.ok(appearanceGeometry.centers.length===2&&appearanceGeometry.centers.every(y=>y<=1)&&appearanceGeometry.palettes.every(h=>h>=64)&&appearanceGeometry.scroll<=appearanceGeometry.client+1,'player appearance headings and controls remain aligned');
    assert.ok(await accentSettings.getByRole('heading',{name:'Player settings',exact:true}).evaluate(node=>{
      const style=getComputedStyle(node);
      return style.fontFamily.includes('Outfit')&&style.fontWeight==='600'&&style.fontSize==='22px'&&style.fontStretch==='100%';
    }),'settings use the approved playlist family and real Semibold panel scale');
    assert.ok(await accentSettings.evaluate(node=>{
      const controls=node.querySelector('.tsugi-player-settings-controls');
      controls.scrollTop=0;
      const head=node.querySelector('.tsugi-player-settings-head').getBoundingClientRect();
      const first=controls.querySelector('.tsugi-player-setting-group').getBoundingClientRect();
      return first.top>=head.bottom-1&&controls.getBoundingClientRect().top>=head.bottom-1;
    }),'the first settings row and its scrolling viewport start below the fixed header');
    // All ten audio badge styles use the same live labels and audio request.
    const packPicker=accentSettings.getByRole('combobox',{name:'Audio badge pack',exact:true});
    const liveBadges=stage.locator('[data-audio-badges="true"]').first();
    await liveBadges.waitFor();
    assert.equal(await playerChoiceValue(packPicker),'original');
    const originalBadgeText=await liveBadges.innerText();
    const bundledPacks=JSON.parse(await readFile(new URL('../src/lib/music/audio-badge-packs.json',import.meta.url),'utf8'));
    for(const pack of bundledPacks){
      await choosePlayerSetting(packPicker, pack.id);
      await page.waitForFunction(id=>document.querySelector('.oto-player [data-audio-badges="true"]')?.dataset.audioPack===id,pack.id);
      assert.equal(await liveBadges.innerText(),originalBadgeText,'a theme cannot change live audio claims');
      assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),accentRequest,'theme changes never reload playback');
      const preview=accentSettings.locator('[data-ui="audio-badge-preview"]');
      assert.equal(await preview.getAttribute('data-audio-pack'),pack.id);
      if(pack.id!=='original'){
        assert.equal(await preview.locator('.audio-pack-badge').count(),8);
        const metrics=await preview.locator('.audio-pack-badge').evaluateAll(nodes=>nodes.map(node=>({height:node.getBoundingClientRect().height,clip:getComputedStyle(node).clipPath,radius:getComputedStyle(node).borderTopLeftRadius})));
        assert.ok(metrics.every(m=>m.height===25),pack.id+': approved compact badge height');
        if(pack.id==='cutline')assert.ok(metrics[0].clip.startsWith('polygon('));
        if(pack.id==='capsule')assert.equal(metrics[0].radius,'13px');
        if(pack.id==='reference')assert.equal(metrics[0].radius,'0px');
      }else assert.equal(await preview.locator('.audio-pack-badge').count(),0,'original markup remains native');

      for(const width of ((pack.id==='original'||pack.id==='color-press')?[2560,440]:[2560])){
        await page.setViewportSize({width,height:width===2560?1440:900});
        const swatches=await preview.locator('[data-kind]').evaluateAll((nodes,id)=>nodes.map(node=>{
          const css=getComputedStyle(node), box=node.getBoundingClientRect();
          const detail=node.dataset.kind==='detail';
          const lum=color=>color.match(/[\d.]+/g).slice(0,3).map(n=>Number(n)/(color.startsWith('color(srgb')?1:255))
            .map(n=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4)
            .reduce((sum,n,i)=>sum+n*[.2126,.7152,.0722][i],0);
          // The capsule can add a sheen above the numeric color; other packs serialize that layer as none.
          const gradientStart=css.backgroundImage.lastIndexOf('linear-gradient(');
          const detailFill=detail&&gradientStart>=0?css.backgroundImage.slice(gradientStart):'';
          const fills=detail?detailFill.match(/(?:color\(srgb [^)]+\)|rgb\([^)]+\))/g)??[]:[css.backgroundColor];
          const ink=lum(css.color);
          return {
            detail,fill:detailFill,
            contrast:detail||id==='original'||id==='color-press'?fills.map(value=>{
              const l=lum(value);
              return (Math.max(ink,l)+.05)/(Math.min(ink,l)+.05);
            }):[],
            line:!['none','normal'].includes(getComputedStyle(node,'::after').content)||/0px -[\d.]+px .*inset/.test(css.boxShadow),
            fits:box.left>=0&&box.right<=innerWidth
          };
        }),pack.id);
        const details=swatches.filter(swatch=>swatch.detail);
        assert.equal(new Set(details.map(swatch=>swatch.fill)).size,details.length,pack.id+': numeric colors still differ');
        assert.ok(details.every(swatch=>swatch.fill.startsWith('linear-gradient(')&&swatch.contrast.length===2),pack.id+': numeric readouts use a two-color base gradient: '+JSON.stringify(details));
        assert.ok(swatches.every(swatch=>swatch.fits&&!swatch.line&&swatch.contrast.every(ratio=>ratio>=4.5)),pack.id+': no lines, readable contrast and compact bounds at '+width);
        if(screenshotDir)await preview.screenshot({path:join(screenshotDir,'audio-badge-'+pack.id+'-'+width+'.png')});
      }
      await page.setViewportSize({width:2048,height:1124});
    }
    const customPack={...bundledPacks.find(p=>p.id==='alloy'),id:'fixture-alloy',name:'Fixture Alloy'};
    const jsonFile=accentSettings.getByLabel('Import audio badge JSON',{exact:true});
    await jsonFile.setInputFiles({name:'fixture.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(customPack))});
    await page.waitForFunction(()=>document.querySelector('[data-ui="player-settings-choice"][aria-label="Audio badge pack"]')?.dataset.value==='fixture-alloy');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-audio-badge-packs-v1')).active),'fixture-alloy');
    await jsonFile.setInputFiles({name:'invalid.json',mimeType:'application/json',buffer:Buffer.from(JSON.stringify({...customPack,css:'body{display:none}'}))});
    await accentSettings.getByText('Invalid or conflicting badge pack. Use a valid v1 JSON file with a unique ID.',{exact:true}).waitFor();
    assert.equal(await playerChoiceValue(packPicker),'fixture-alloy');
    await accentSettings.getByRole('button',{name:'Remove imported pack',exact:true}).click();
    assert.equal(await playerChoiceValue(packPicker),'original');
    const fixtureUrl='https://raw.githubusercontent.com/G1NYU/TSUGI-Audio-Badges/main/packs/fixture.json';
    await page.route(fixtureUrl,route=>route.fulfill({headers:{'access-control-allow-origin':'*'},json:{...customPack,id:'fixture-remote',name:'Fixture remote'}}));
    await accentSettings.getByLabel('Import from raw GitHub URL',{exact:true}).fill(fixtureUrl);
    await accentSettings.getByRole('button',{name:'Import badge URL',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="player-settings-choice"][aria-label="Audio badge pack"]')?.dataset.value==='fixture-remote');
    await accentSettings.getByRole('button',{name:'Restore original',exact:true}).click();
    assert.equal(await playerChoiceValue(packPicker),'original');
    await choosePlayerSetting(packPicker, 'fixture-remote');
    await accentSettings.getByRole('button',{name:'Remove imported pack',exact:true}).click();
    assert.equal(await playerChoiceValue(packPicker),'original');
    assert.equal(await liveBadges.innerText(),originalBadgeText);
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),accentRequest);
    console.log('PASS: eleven audio badge styles, underlines removed, distinct readable detail gradients, unchanged playback/provenance, safe imports and restore original.');
    if(process.env.TSUGI_AUDIO_BADGE_STYLE_ONLY==='1')return;
    const artworkToggle=accentSettings.getByRole('checkbox',{name:/Artwork accent/});
    const waveToggle=accentSettings.getByRole('checkbox',{name:/Reactive seek bar/});
    if(!await waveToggle.isChecked())await waveToggle.check();
    await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
    await page.waitForFunction(()=>{const root=document.querySelector('.oto-player'), wave=root?.querySelector('[data-seek-style="wave"][data-seek-motion="on"] .tsugi-theme-seek-played');return wave&&Number(root.style.getPropertyValue('--tsugi-audio-energy'))>.012&&getComputedStyle(wave).transform!=='none';});
    await expanded.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>Number(document.querySelector('.oto-player')?.style.getPropertyValue('--tsugi-audio-energy'))===0);
    // Real native range input, no CSS time interpolation or synthetic waveform.
    const seekRange=expanded.getByRole('slider',{name:'Seek position',exact:true});
    await seekRange.press('Home');
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime<.2);
    // Confirm the real media fixture can seek beyond the buffered prefix.
    await page.waitForFunction(()=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media?.paused&&media.duration===120&&Array.from({length:media.seekable.length},(_,i)=>media.seekable.start(i)<=60&&media.seekable.end(i)>=61).some(Boolean);
    });
    const seekRect=await seekRange.boundingBox();
    assert.ok(seekRect&&seekRect.width>24);
    await seekRange.evaluate(node=>{
      window.__u8SeekInputs=[];
      node.addEventListener('input',event=>window.__u8SeekInputs.push(Number(event.target.value)));
    });
    await seekRange.click({position:{x:seekRect.width*.5,y:seekRect.height/2}});
    const midpointInputs=await page.evaluate(()=>window.__u8SeekInputs.slice());
    assert.ok(midpointInputs.some(value=>Math.abs(value-60)<3),'pointer delivers the native midpoint value: '+JSON.stringify(midpointInputs));
    await page.waitForFunction(()=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const slider=document.querySelector('.oto-reference-stage .tsugi-theme-seeker input[type="range"]');
      return media&&!media.seeking&&Math.abs(media.currentTime-60)<3&&slider&&Math.abs(Number(slider.value)-media.currentTime)<.11;
    });
    const seekBefore=Number(await seekRange.inputValue());
    await seekRange.press('ArrowRight');
    await page.waitForFunction(before=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return media&&!media.seeking&&Math.abs(media.currentTime-before-.1)<.05;
    },seekBefore);
    const progress=await seekRange.evaluate(node=>{
      const clip=node.parentElement.querySelector('clipPath rect'), style=getComputedStyle(clip);
      return {value:Number(node.value),max:Number(node.max),width:Number(clip.getAttribute('width'))/10,
        transition:style.transitionDuration,animation:style.animationName};
    });
    assert.ok(Math.abs(progress.width-progress.value/progress.max*100)<.1,'seek fill represents the actual range value');
    assert.equal(progress.animation,'none','seek progress has no synthetic animation');
    assert.equal(progress.transition,'0s','seek fill has no delayed interpolation');
    console.log('PASS: range-capable PCM fixture, native pointer and keyboard seek, exact played width and no synthetic progress animation.');
    await seekRange.press('Home');
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime<.2);
    await expanded.getByRole('button',{name:'Play',exact:true}).click();
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    await accentSettings.waitFor();
    assert.ok(await accentSettings.evaluate(node=>node.getBoundingClientRect().top>=35),'settings scrolling area clears native window buttons');
    assert.equal(await artworkToggle.isChecked(),false,'artwork accents are opt-in');
    await artworkToggle.check();
    await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
    await page.waitForFunction(() => !!document.querySelector('.oto-player[data-music-artwork-accent="true"]'));
    const sampledAccent=await expanded.evaluate(node=>getComputedStyle(node).getPropertyValue('--tsugi-accent').trim());
    assert.notEqual(sampledAccent,globalAccent);
    assert.equal(await page.evaluate(()=>getComputedStyle(document.documentElement).getPropertyValue('--tsugi-accent').trim()),globalAccent,'Music does not change the root palette');
    await capture('50-artwork-accent-opt-in');
    await expanded.getByRole('button',{name:'Minimise player',exact:true}).click();
    await page.waitForFunction(()=>!!document.querySelector('[data-page="music"][data-music-artwork-accent="true"]'));
    assert.equal(await music.evaluate(node=>getComputedStyle(node).getPropertyValue('--tsugi-accent').trim()),sampledAccent,'browsing inherits the same cover hue');
    await music.getByRole('button',{name:'Expand player',exact:true}).click();
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    assert.equal(await artworkToggle.isChecked(),true);
    await artworkToggle.uncheck();
    await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
    assert.equal(await expanded.getAttribute('data-music-artwork-accent'),null);
    assert.equal(await expanded.evaluate(node=>getComputedStyle(node).getPropertyValue('--tsugi-accent').trim()),globalAccent);
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),accentRequest,'appearance changes preserve playback');
    const geometry = () => expanded.evaluate(node => {
      const rect = selector => { const el = node.querySelector(selector); if (!el) return null; const r = el.getBoundingClientRect(); return { x:r.x,y:r.y,width:r.width,height:r.height,right:r.right,bottom:r.bottom }; };
      const composition = node.querySelector('.oto-reference-composition');
      return { columns:getComputedStyle(composition).gridTemplateColumns.split(' ').length, stage:rect('.oto-reference-stage'), composition:rect('.oto-reference-composition'), artwork:rect('.oto-reference-art'), art:rect('.oto-reference-cover'), title:rect('.tsugi-track-title'), meta:rect('.oto-reference-meta'), desk:rect('.oto-reference-desk'), copy:rect('.oto-reference-copy'), footer:rect('.oto-reference-dock'), hud:rect('.oto-reference-hud'), transport:rect('.oto-transport'), timeline:rect('.oto-timeline'), next:rect('.oto-reference-next'), width:innerWidth,height:innerHeight,scrollWidth:node.scrollWidth,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight };
    });
    const titleSpacing = async (selector = '.tsugi-track-title') => {
      const ink = await stage.locator(selector).evaluate(async node => {
        const lyricFocus=node.closest('[data-lyrics-focus="true"]')!==null;
        const family='Outfit';
        const expectedWeight=lyricFocus?650:850;
        await document.fonts.load(expectedWeight+' 32px "'+family+'"', 'Where Is The Horizon');
        const style = getComputedStyle(node), range = document.createRange();
        range.selectNodeContents(node);
        const lines = [...range.getClientRects()];
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = style.fontWeight + ' ' + style.fontSize + ' ' + style.fontFamily;
        const metrics = ctx.measureText(node.textContent);
        const artist = node.nextElementSibling?.getBoundingClientRect();
        return { lineGap:parseFloat(style.lineHeight)-metrics.actualBoundingBoxAscent-metrics.actualBoundingBoxDescent, size:parseFloat(style.fontSize), family:style.fontFamily, stretch:style.fontStretch, weight:Number(style.fontWeight), displayLoaded:[...document.fonts].some(face=>face.family.replace(/['"]/g,'')===family && face.status==='loaded'),expectedFamily:family,expectedWeight, lines:lines.length, overlaps:!!artist && node.getBoundingClientRect().bottom > artist.top + 1, clipped:node.scrollWidth > node.clientWidth+1 };
      });
      assert.equal(ink.family.split(',')[0].replace(/['"]/g,''),ink.expectedFamily,'current listening composition uses its intended display face');
      assert.ok(ink.size>=20&&ink.size<=80&&ink.weight===ink.expectedWeight&&ink.stretch==='100%'&&ink.displayLoaded,'the intended bundled face is loaded');
      assert.ok(!ink.overlaps && !ink.clipped && ink.lineGap>=0,'title and artist stay readable without clipping: '+JSON.stringify(ink));
      // Verify the actual painted font, not just its declared CSS family.
      const fontSession=await page.context().newCDPSession(page);
      try {
        await fontSession.send('DOM.enable');await fontSession.send('CSS.enable');
        const {root}=await fontSession.send('DOM.getDocument');
        const {nodeId}=await fontSession.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.oto-player [data-ui="tsugi-junction"] '+selector});
        const {fonts}=await fontSession.send('CSS.getPlatformFontsForNode',{nodeId});
        assert.ok(fonts.some(face=>face.isCustomFont&&/^Outfit(?:-|$)/.test(face.postScriptName)&&face.glyphCount>0),'painted track title uses the bundled Outfit variable face: '+JSON.stringify(fonts));
        assert.ok(!fonts.some(face=>/Bricolage|Archivo/i.test(face.familyName+' '+face.postScriptName)),'retired font must not paint any title');
      } finally {await fontSession.detach();}
      return ink;
    };
    const chooseLayout = async layout => {
      await expanded.getByRole('button', { name: 'Player settings', exact: true }).click();
      const settings = expanded.getByRole('dialog', { name: 'Player settings' });
      const picker = settings.getByRole('group', { name: 'Player layout' });
      await choosePlayerSetting(picker, layout);
      assert.equal(await playerChoiceValue(picker),layout,'settings reflects the selected layout');
      await settings.getByRole('button', { name: 'Close', exact: true }).click();
      await stage.locator('.tsugi-junction-art').waitFor();
      await page.waitForFunction(layout => document.querySelector('.oto-player [data-ui="tsugi-junction"]')?.dataset.layout === layout, layout);
      await assertFlatAutomixHeader(expanded,layout);
    };
    const activeAudio = await page.locator('[data-ui="tsugi-audio-engine"]').elementHandle();
    assert.ok(activeAudio, 'An active Eclipse audio element exists before changing layouts');
    const audioRequest = await activeAudio.getAttribute('data-audio-request');
    assert.equal(await expanded.getByRole('navigation',{name:'Player layouts',exact:true}).count(),0,'no duplicate layout navigation in the listening header');
    assert.equal(await expanded.getByRole('button',{name:'Player settings',exact:true}).count(),1,'one settings entry in the expanded player');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    const layoutSettings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
    const closeLayoutSettings=layoutSettings.getByRole('button',{name:'Close',exact:true});
    await closeLayoutSettings.focus();
    await page.keyboard.press('Shift+Tab');
    assert.ok(await layoutSettings.evaluate(node=>node.contains(document.activeElement)&&document.activeElement!==node.querySelector('button[aria-label="Close"]')),'reverse Tab stays inside player settings');
    await page.keyboard.press('Tab');
    assert.ok(await closeLayoutSettings.evaluate(node=>document.activeElement===node),'Tab wraps back to the first player settings control');
    assert.deepEqual(await layoutSettings.getByRole('group', {name:'Player layout'}).getByRole('button').allTextContents(),['Gallery','Junction','Nocturne','Offcut','Tape Deck'],'settings retains all five shipped layouts with no duplicate selector');
    await layoutSettings.getByRole('button',{name:'Close',exact:true}).click();
    for (const layout of ['default', 'junction', 'nocturne']) {
      const positionBefore = await activeAudio.evaluate(media => media.currentTime);
      await chooseLayout(layout);
      assert.equal(await expanded.getByRole('navigation',{name:'Player layouts',exact:true}).count(),0,'layout switch does not restore the duplicate header selector');
      const backdrop = stage.locator('[data-ui="tsugi-album-backdrop"]');
      assert.equal(await backdrop.count(), 1, `${layout}: one artwork backdrop`);
      await page.waitForFunction(() => { const img = document.querySelector('[data-ui="tsugi-album-backdrop"] img'); return img?.complete && img.naturalWidth > 0; });
      assert.ok(await backdrop.evaluate(panel => {
        const img = panel.querySelector('img');
        const style = getComputedStyle(panel), rect = panel.getBoundingClientRect();
        return style.position === 'fixed' && style.pointerEvents === 'none' && panel.getAttribute('aria-hidden') === 'true' && Number(getComputedStyle(img).opacity) > 0 && getComputedStyle(img).filter.includes('blur(') && rect.width >= innerWidth - 9 && rect.height >= innerHeight - 1;
      }), `${layout}: decoded full-window artwork is visible and cannot intercept controls`);
      await assertPaintedProjection(page,backdrop.locator('img'),layout+' with reduced transparency');
      assert.ok(await activeAudio.evaluate((media, expected) => media === document.querySelector('[data-ui="tsugi-audio-engine"]') && media.dataset.audioRequest === expected.request && !media.paused && media.currentTime + .25 >= expected.position, { request:audioRequest, position:positionBefore }), `${layout}: changing presentation keeps the same playing Eclipse session and position`);
      const box = await geometry();
      const title = await titleSpacing();
      const paint = await stage.locator('.oto-reference-meta').evaluate(node => {
        const style=getComputedStyle(node); return { background:style.backgroundColor,image:style.backgroundImage };
      });
      assert.deepEqual(paint,{background:'rgba(0, 0, 0, 0)',image:'none'},layout+': unframed metadata');
      assert.equal(box.columns,layout==='default'?1:2,layout+': reference composition');
      assert.ok(Math.abs(box.art.width-box.art.height)<1,layout+': square cover');
      assert.ok(box.scrollWidth<=box.width+1,layout+': no horizontal overflow');
      assert.ok(Math.abs(box.transport.x+box.transport.width/2-box.timeline.x-box.timeline.width/2)<=2,layout+': seek and transport align');
      if(layout==='default'){
        assert.ok(box.art.width>=400 && box.art.width<=441 && box.meta.y>=box.art.bottom && box.transport.y>=box.meta.bottom,'wide Gallery centers its sleeve, metadata and controls');
        assert.ok(Math.abs(box.art.x+box.art.width/2-box.composition.x-box.composition.width/2)<=2,'Gallery central sleeve is centered');
        assert.equal(box.footer,null);
        const flow=stage.locator('[data-ui="gallery-coverflow"]');
        assert.equal(await flow.locator('[data-ui="gallery-current-sleeve"]').count(),1);
        assert.equal(await flow.locator('button[data-offset]').count(),2,'actual queue has two following sleeves, no invented previous covers');
        assert.deepEqual(await flow.locator('button[data-offset]').evaluateAll(nodes=>nodes.map(node=>Number(node.dataset.queueIndex))),[1,2]);
        assert.ok(await flow.locator('button[data-offset="1"]').evaluate(node=>{
          const style=getComputedStyle(node);
          return style.transform!=='none'&&style.opacity==='1'&&getComputedStyle(node.querySelector('.oto-gallery-side-art')).filter.includes('brightness');
        }),'adjacent sleeve uses perspective and shading without being see-through');
        assert.ok(await galleryOverlapPixels(page,flow,'button[data-offset="1"]','button[data-offset="2"]'),
          'the rear cover has no effect on foreground overlap pixels');
        assert.ok(await stage.locator('[data-ui="gallery-glass-transport"]').evaluate(node=>{
          const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';
        }),'Gallery transport is unframed in reduced transparency');
      }else if(layout==='junction'){
        const artSlot=await stage.locator('.oto-lyrics-sleeve > .oto-reference-art').boundingBox();
        assert.ok(artSlot&&box.art.width>=240&&Math.abs(box.art.width-Math.min(artSlot.width,artSlot.height))<=2&&box.art.width<=521&&box.desk.x>=box.art.right+24&&box.meta.y>=box.art.bottom,'wide Junction fills the available artwork slot without covering lyric controls');
        assert.ok(box.footer && box.footer.y>=box.composition.bottom-1 && box.footer.x>=24 && box.footer.right<=box.width-24,'Junction inset bottom transport');
        assert.ok(await stage.locator('[data-ui="junction-glass-desk"]').evaluate(node=>{
          const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';
        }),'Junction lyrics remain unframed in reduced transparency');
        assert.equal(await stage.getByRole('button',{name:'Lyrics desk',exact:true}).getAttribute('aria-pressed'),'true');
        await stage.locator('.oto-lyric-line').first().waitFor();
        const lyricsIdentity=await stage.locator('.oto-lyric-line').evaluateAll(lines=>lines.map(line=>{
          const style=getComputedStyle(line);return {family:style.fontFamily,weight:Number(style.fontWeight),lineHeight:style.lineHeight};
        }));
        assert.ok(lyricsIdentity.length>1&&lyricsIdentity.every(line=>line.family.includes('Outfit')&&line.weight===500&&line.lineHeight===lyricsIdentity[0].lineHeight),'lyrics use reference typography with stable active-line metrics');
        await stage.getByRole('button',{name:'Queue desk',exact:true}).click();
        await stage.getByRole('region',{name:'Playback queue',exact:true}).waitFor();
        await stage.getByRole('button',{name:'Lyrics desk',exact:true}).click();
      }else{
        assert.ok(box.art.width>=440 && box.art.width<=541 && box.copy.right<=box.art.x-24 && box.next,'wide Nocturne left title and next track, right artwork');
        assert.ok(box.footer && box.footer.y>=box.composition.bottom-1 && box.footer.x>=24 && box.footer.right<=box.width-24,'Nocturne inset bottom transport');
        assert.ok(await stage.locator('[data-ui="native-listening-dock"]').evaluate(node=>{
          const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';
        }),'Nocturne transport is unframed in reduced transparency');
      }
      await capture('50-player-'+layout+'-2048');
      console.log('REFERENCE PLAYER GEOMETRY',layout,JSON.stringify({...box,title}));
    }
    await transparency.send('Emulation.setEmulatedMedia',{features:[]});
    await transparency.detach();
    // Live layout changes were checked above. Keep the same track loaded but
    // pause during the purely visual matrix, which can outlast the fixture.
    await stage.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    const responsivePosition=await activeAudio.evaluate(media=>media.currentTime);
    for (const [width,height] of [[1440,900],[1536,822],[1440,680],[1024,600],[440,900]]) {
      await page.setViewportSize({width,height});
      for (const layout of ['default','junction','nocturne']) {
        await chooseLayout(layout);
        const box=await geometry();
        await titleSpacing();
        assert.equal(box.columns,width<=620||layout==='default'?1:2,layout+': approved responsive column structure');
        assert.ok(box.scrollWidth<=width+1 && Math.abs(box.art.width-box.art.height)<1,layout+': responsive square artwork without horizontal clipping');
        assert.ok(box.art.x>=0 && box.art.right<=width+1 && box.transport.x>=0 && box.transport.right<=width+1,layout+': artwork and controls horizontally visible at '+width+'x'+height+' '+JSON.stringify({art:box.art,transport:box.transport}));
        if(width>620 && (layout!=='default'||height>=680)) assert.ok(box.transport.bottom<=height+1 && box.timeline.bottom<=height+1,layout+': desktop transport remains in view');
        if(layout!=='default') {
          assert.ok(box.footer && box.footer.y>=0 && box.footer.bottom<=height+1 && box.timeline.bottom<=height+1,layout+': complete footer stays within the actual work area');
          assert.ok(box.scrollHeight<=box.clientHeight+1,layout+': lyrics and artwork cannot extend the outer player viewport');
        }
        await assertTransportIdentity(stage, layout+' '+width+'x'+height);
        if(layout==='default'){
          const glass=stage.locator('[data-ui="gallery-glass-transport"]');
          assert.ok(await glass.evaluate(node=>{const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';}),'Gallery transport is unframed');
          const badgeGap=await stage.locator('.oto-gallery-source').evaluate(node=>node.getBoundingClientRect().top-node.previousElementSibling.getBoundingClientRect().bottom);
          assert.ok(badgeGap>=(height>760&&width>620?24:12)-1,'Gallery badges clear the transport on '+width+'x'+height+': '+badgeGap);
          const sleeves=stage.locator('button.oto-gallery-neighbor:visible');
          assert.ok(await sleeves.count()>0 && await sleeves.evaluateAll(nodes=>nodes.every(node=>getComputedStyle(node).transform!=='none')),'real neighbors stay dimensional');
        }else if(layout==='junction'){
          assert.ok(await stage.locator('[data-ui="junction-glass-desk"],[data-ui="native-listening-dock"]').evaluateAll(nodes=>nodes.length===2&&nodes.every(node=>{const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';})),'Junction desk and transport sit directly on the canvas');
          if(width>620)assert.ok(box.desk.x>=box.art.right+16,'wide lyric desk clears the sleeve');
          else assert.ok(box.desk.y>=box.art.bottom,'narrow lyrics sit below the compact sleeve');
          const line=stage.locator('.oto-lyric-line').first();
          await line.waitFor();
          assert.ok(await line.evaluate(node=>{const style=getComputedStyle(node);return style.fontFamily.includes('Outfit')&&style.fontWeight==='500'&&parseFloat(style.fontSize)>=18&&parseFloat(style.fontSize)<=22;}),'lyrics retain the approved reference type scale');
        }else{
          assert.ok(await stage.locator('[data-ui="native-listening-dock"]').evaluate(node=>{const style=getComputedStyle(node);return style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.backgroundImage==='none'&&style.borderTopWidth==='0px'&&style.borderTopLeftRadius==='0px'&&style.boxShadow==='none'&&style.backdropFilter==='none';}),'Nocturne transport is unframed');
          if(width>620)assert.ok(box.copy.right+16<=box.art.x+1,'Nocturne metadata and artwork remain distinct');
          else assert.ok(box.copy.y>=box.art.bottom-1,'narrow Nocturne puts the square sleeve above metadata');
        }
        await capture('51-reference-'+layout+'-'+width+'x'+height);
      }
    }
    // The approved OFFCUT reference is a fourth native layout, not a new
    // audio engine. Verify real queue metadata and the pixel transport.
    await page.setViewportSize({width:1440,height:900});
    await chooseLayout('offcut');
    const offcutTitle=stage.locator('.oto-offcut-content .tsugi-track-title');
    assert.equal(await offcutTitle.getAttribute('title'),tracks[0].title,'the OFFCUT reference measures the original long title, not a later track');
    assert.ok(await activeAudio.evaluate((media,{request,position})=>media===document.querySelector('[data-ui="tsugi-audio-engine"]')&&media.dataset.audioRequest===request&&media.paused&&Math.abs(media.currentTime-position)<.2,{request:audioRequest,position:responsivePosition}),'the responsive layout matrix preserves the paused media element, request and position');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    const offcutSettings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
    const matrixPicker=offcutSettings.getByRole('combobox',{name:'Pixel matrix',exact:true});
    const previousMatrix=await playerChoiceValue(matrixPicker);
    await choosePlayerSetting(matrixPicker, 'frequency');
    await offcutSettings.getByRole('button',{name:'Close',exact:true}).click();
    const running=stage.getByRole('region',{name:'Running order',exact:true});
    await running.waitFor();
    await stage.locator('.oto-offcut-content .tsugi-track-title').evaluate(async node=>{
      await document.fonts.load('850 82.8px "Outfit"',node.textContent);
      await document.fonts.ready;
    });
    // CSS fontFamily is not proof of the face that Chromium actually painted.
    const fontSession=await page.context().newCDPSession(page);
    try {
      await fontSession.send('DOM.enable'); await fontSession.send('CSS.enable');
      const {root}=await fontSession.send('DOM.getDocument');
      const {nodeId}=await fontSession.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.oto-offcut-content .tsugi-track-title span'});
      const {fonts}=await fontSession.send('CSS.getPlatformFontsForNode',{nodeId});
      assert.ok(fonts.some(face=>face.isCustomFont&&/^Outfit(?:-|$)/.test(face.postScriptName)&&face.glyphCount>0),'OFFCUT must paint the reference face, not a platform fallback: '+JSON.stringify(fonts));
    } finally {await fontSession.detach();}
    assert.deepEqual(await running.locator('.oto-offcut-track-title').allTextContents(),tracks.map(track=>track.title),'Offcut displays the actual running order');
    assert.equal(await running.locator('[aria-current="true"]').count(),1);
    const find=expanded.getByRole('button',{name:'Find track',exact:true});
    const findInput=running.getByRole('searchbox',{name:'Find a track in the running order'});
    await find.click();
    await findInput.waitFor({state:'visible'});
    assert.ok(await findInput.evaluate(node=>document.activeElement===node),'reference Find track focuses the real queue filter');
    await findInput.fill(tracks[1].title);
    assert.deepEqual(await running.locator('.oto-offcut-track-title').allTextContents(),tracks.filter(track=>track.title.toLocaleLowerCase().includes(tracks[1].title.toLocaleLowerCase())).map(track=>track.title));
    await findInput.fill('no matching fixture track');
    await running.getByText('No matching tracks',{exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await findInput.waitFor({state:'hidden'});
    assert.ok(await find.evaluate(node=>document.activeElement===node),'closing the finder restores its trigger');
    assert.deepEqual(await running.locator('.oto-offcut-track-title').allTextContents(),tracks.map(track=>track.title),'closing the finder restores actual queue order');
    await stage.getByRole('button',{name:'Queue',exact:true}).click();
    const offcutQueue=stage.getByRole('region',{name:'Queue controls',exact:true});
    await offcutQueue.getByRole('button',{name:'Shuffle',exact:true}).waitFor();
    await offcutQueue.getByRole('button',{name:'Repeat',exact:true}).waitFor();
    await offcutQueue.getByRole('button',{name:'Close queue',exact:true}).click();
    await offcutQueue.waitFor({state:'hidden'});
    const spectrum=stage.locator('canvas[data-ui="tsugi-pixel-matrix"][data-placement="transport"][data-mode="frequency"]');
    await spectrum.waitFor();
    assert.equal(await stage.locator('canvas[data-ui="tsugi-pixel-matrix"]').count(),1,'one measured spectrum, no duplicate background matrix');
    const seekTheme=stage.locator('.tsugi-theme-seeker[data-seek-style="wave"]');
    await seekTheme.locator('.tsugi-theme-seek-played path').waitFor();
    assert.equal(await seekTheme.getByRole('slider',{name:'Seek position',exact:true}).count(),1,
      'the selected Wave retains one continuous range under the unboxed transport');
    const hasSpectrum=()=>{const canvas=document.querySelector('.oto-player canvas[data-placement="transport"]');if(!canvas?.width||!canvas.height)return false;const ctx=canvas.getContext('2d');const pixels=ctx?.getImageData(0,0,canvas.width,Math.max(1,Math.floor(canvas.height*.65))).data;return !!pixels?.some((v,i)=>i%4===3&&v>0);};
    await stage.getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(hasSpectrum);
    await stage.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    await page.waitForFunction(()=>{const canvas=document.querySelector('.oto-player canvas[data-placement="transport"]');const pixels=canvas?.getContext('2d')?.getImageData(0,0,canvas.width,Math.max(1,Math.floor(canvas.height*.65))).data;return !!pixels&&!pixels.some((v,i)=>i%4===3&&v>0);});
    for(const [width,height] of [[1440,900],[1024,600],[440,900],[390,844]]){
      await page.setViewportSize({width,height});
      const box=await stage.evaluate(node=>{
        const r=s=>node.querySelector(s).getBoundingClientRect().toJSON();
        const style=getComputedStyle(node.querySelector('.oto-offcut-track'));
        const title=getComputedStyle(node.querySelector('.tsugi-track-title'));
        const ruler=getComputedStyle(node.querySelector('.tsugi-theme-seeker'));
        const marker=getComputedStyle(node.querySelector('.oto-offcut-state > span:first-child'),'::before');
        return {art:r('.oto-reference-cover'),content:r('.oto-offcut-content'),caption:r('.oto-offcut-caption'),footer:r('.oto-offcut-footer'),footnote:r('.oto-offcut-footnote'),transport:r('.oto-transport'),matrix:r('.oto-transport-matrix'),width:node.scrollWidth,flat:style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderTopWidth==='0px',font:title.fontFamily,weight:title.fontWeight,artRadius:getComputedStyle(node.querySelector('.oto-reference-cover')).borderRadius,marker:marker.content,ruler:ruler.height};
      });
      assert.ok(Math.abs(box.art.width-box.art.height)<=1&&box.width<=width+1&&box.footer.bottom<=height+1&&box.transport.right<=width+1,'Offcut square artwork and fixed transport fit the viewport: '+JSON.stringify(box));
      assert.ok(box.flat&&box.font.includes('Outfit')&&box.weight==='850'&&box.artRadius==='0px','Offcut preserves the HTML type stack, weight, square sleeve and unframed rows: '+JSON.stringify(box));
      assert.ok(box.marker==='none'||box.marker==='normal','no decorative playback slash');
      assert.ok(box.ruler==='24px'&&box.caption.y>=box.art.bottom&&Math.abs(box.caption.x-box.art.x)<=1&&box.footnote.y>=box.transport.bottom,'reference sleeve caption, approved Wave hit area and lower footer');
      assert.ok(Math.abs((box.transport.x+box.transport.width/2)-width/2)<=2,'the three central playback buttons are centered on the window: '+JSON.stringify(box));
      const masthead=await expanded.locator('.oto-offcut-masthead').evaluate(node=>{
        const r=node.getBoundingClientRect(),s=getComputedStyle(node);
        return {height:r.height,rule:s.borderBottomWidth};
      });
      assert.equal(masthead.rule,'0px','Listening Room masthead has no separator');
      assert.equal(await stage.locator('.oto-offcut-footnote').evaluate(node=>getComputedStyle(node).borderTopWidth),
        '0px','Listening Room transport has no lower separator');
      if(width===1440&&height===900){
        // Measured from the original HTML with identical three-track fixture
        // at 1440x864, plus the 36px native window strip. The reference sleeve
        // is 564px, title 82.8px/.97, footer starts at 853px.
        const type=await stage.locator('.oto-offcut-content .tsugi-track-title').evaluate(node=>{
          const s=getComputedStyle(node),r=node.getBoundingClientRect();return {size:parseFloat(s.fontSize),lh:parseFloat(s.lineHeight),stretch:s.fontStretch,y:r.y};
        });
        assert.ok(Math.abs(box.art.width-564)<=2&&Math.abs(box.art.x-48.234)<=1&&Math.abs(box.art.y-144)<=1,'exact OFFCUT source sleeve geometry: '+JSON.stringify(box.art));
        assert.ok(Math.abs(type.size-82.8)<.2&&Math.abs(type.lh-80.316)<.2&&type.stretch==='100%'&&Math.abs(type.y-188)<=2,'exact OFFCUT compact headline: '+JSON.stringify(type));
        assert.ok(Math.abs(box.footnote.y-853)<=2,'exact source footer rhythm: '+JSON.stringify(box.footnote));
      }
      assert.ok(Math.abs(masthead.height-(width===1440?76:width===1024?56:64))<=1,'reference masthead height: '+JSON.stringify(masthead));
      assert.ok(box.matrix.width>0&&box.matrix.height>0&&Math.abs(box.matrix.bottom-box.transport.bottom)<=1,'spectrum sits behind the transport');
      if(width>760)assert.ok(Math.abs(box.art.y-box.content.y)<=1&&box.art.right+15<=box.content.x,'wide artwork and editorial column share the top line');
      else assert.ok(box.content.y>=box.art.bottom-1,'compact Offcut stacks content below the sleeve');
      await assertTransportIdentity(stage,'Offcut '+width+'x'+height,['previous','toggle','next']);
      await capture('51-reference-offcut-'+width+'x'+height);
    }
    await stage.getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    assert.ok(await activeAudio.evaluate((media,request)=>media===document.querySelector('[data-ui="tsugi-audio-engine"]')&&media.dataset.audioRequest===request,audioRequest),'Offcut and spectrum changes retain the active audio element and request');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    await choosePlayerSetting(matrixPicker, previousMatrix);
    await offcutSettings.getByRole('button',{name:'Close',exact:true}).click();
    await chooseLayout('default');
    await titleSpacing();
    console.log('PASS: approved Gallery, Junction, Nocturne and Offcut responsive compositions, pixel timeline and measured transport spectrum; unchanged active Eclipse audio session.');
    // Actual player, through the real appearance settings. Pause during the
    // visual samples so an offline fixture cannot run to EOF on slow runners.
    const paletteCases=[
      ['sumi','Default','coral','Coral'],['mocha','Mocha','blue','Royal blue'],
      ['matte','Matte black','soft-red','Soft red'],['aio-dark','Ink','lavender','Lavender'],
      ['nightfall','Nightfall','rose','Rose'],['carbon','Carbon','amber','Amber'],
    ];
    const savedPalette=await page.evaluate(()=>[document.documentElement.dataset.tsugiTheme,document.documentElement.dataset.tsugiAccent]);
    const themeLabel=paletteCases.find(item=>item[0]===savedPalette[0])?.[1];
    const accentLabel=paletteCases.find(item=>item[2]===savedPalette[1])?.[3];
    assert.ok(themeLabel&&accentLabel,'fixture starts with a supported palette and accent');
    const applyPlayerPalette=async (theme,label,accent,accentName)=>{
      await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
      await accentSettings.locator('.tsugi-global-palettes').getByRole('button',{name:label,exact:true}).click();
      await accentSettings.locator('.tsugi-accent-options').getByRole('button',{name:accentName,exact:true}).click();
      await page.waitForFunction(([theme,accent])=>document.documentElement.dataset.tsugiTheme===theme&&document.documentElement.dataset.tsugiAccent===accent,[theme,accent]);
      await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
      await accentSettings.waitFor({state:'hidden'});
    };
    await stage.getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    const palettePosition=await page.locator('[data-ui="tsugi-audio-engine"]').evaluate(media=>media.currentTime);
    await page.setViewportSize({width:1440,height:900});
    for(const entry of paletteCases){
      await applyPlayerPalette(...entry);
      await assertTransportIdentity(stage,'Gallery '+entry[0]);
      const ink=await stage.locator('.oto-transport').evaluate(node=>{
        const styles=getComputedStyle(node), root=getComputedStyle(document.documentElement);
        return ['ink','muted','accent'].every(role=>styles.getPropertyValue('--transport-'+role).trim()===root.getPropertyValue('--tsugi-'+role).trim());
      });
      assert.ok(ink,entry[0]+': transport uses actual selected palette');
      await capture('u8-gallery-'+entry[0]);
    }
    await applyPlayerPalette(savedPalette[0],themeLabel,savedPalette[1],accentLabel);
    assert.ok(await page.locator('[data-ui="tsugi-audio-engine"]').evaluate((media,expected)=>media.dataset.audioRequest===expected.request&&media.paused&&Math.abs(media.currentTime-expected.position)<.2,{request:audioRequest,position:palettePosition}),'all six palette changes preserve the paused audio session and clock');
    await page.setViewportSize({width:440,height:900});
    await stage.getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    console.log('PASS: actual Gallery transport across six real palette selections without playback restart.');
    const identityToggle=stage.locator('[data-transport-action="toggle"]');
    const identityToggleNode=await identityToggle.elementHandle();
    await page.emulateMedia({reducedMotion:'reduce'});
    await identityToggle.press('Enter');
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    await stage.getByRole('button', { name: 'Play', exact: true }).waitFor();
    assert.equal(await identityToggle.locator('svg').getAttribute('data-paused'),'true');
    assert.ok(await identityToggleNode.evaluate(node=>node.isConnected),'same play/pause button across state change');
    assert.equal(await identityToggle.locator('.tsugi-transport-play').evaluate(node=>getComputedStyle(node).transitionDuration),'0s');
    await identityToggle.press('Enter');
    await stage.getByRole('button', { name: 'Pause', exact: true }).waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await identityToggleNode.dispose();
    const identityRepeat=stage.locator('[data-transport-action="repeat"]');
    const identityRepeatBefore=await identityRepeat.locator('svg').getAttribute('data-repeat-one');
    const identityPressedBefore=await identityRepeat.getAttribute('aria-pressed');
    await identityRepeat.click(); await identityRepeat.click(); await identityRepeat.click();
    assert.equal(await identityRepeat.getAttribute('aria-pressed'),identityPressedBefore,'repeat cycles back to original state');
    assert.equal(await identityRepeat.locator('svg').getAttribute('data-repeat-one'),identityRepeatBefore);
    const identityShuffle=stage.locator('[data-transport-action="shuffle"]');
    const identityShuffleBefore=await identityShuffle.getAttribute('aria-pressed');
    await identityShuffle.click();
    assert.notEqual(await identityShuffle.getAttribute('aria-pressed'),identityShuffleBefore);
    await identityShuffle.click();
    assert.equal(await identityShuffle.getAttribute('aria-pressed'),identityShuffleBefore);
    await stage.getByRole('button', { name: 'Queue', exact: true }).click();
    const queue = stage.getByRole('region', { name: 'Playback queue', exact: true });
    await queue.waitFor();
    const queueBounds = await queue.boundingBox();
    assert.ok(queueBounds.x >= 0 && queueBounds.x + queueBounds.width <= 440 && queueBounds.y >= 36 && queueBounds.y + queueBounds.height <= 900, 'Narrow queue remains inside the viewport');
    await queue.getByRole('button', { name: 'Close queue', exact: true }).click();
    await stage.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await stage.getByRole('button', { name: /An original line/ }).waitFor();
    const lyricScroll=stage.locator('[data-ui="lyric-scroll"]');
    const details=stage.getByRole('button',{name:'Lyrics details',exact:true});
    assert.equal(await details.getAttribute('aria-expanded'),'false');
    assert.equal(await stage.locator('.oto-lyrics-control-content').isVisible(),false,'details are collapsed on entry');
    await details.click();
    await stage.getByRole('button',{name:'Pause lyric following',exact:true}).click();
    await lyricScroll.focus();
    await lyricScroll.press('End');
    await page.waitForFunction(()=>document.querySelector('[data-ui="lyric-scroll"]').scrollTop>0);
    const browsedTop=await lyricScroll.evaluate(node=>node.scrollTop);
    await lyricScroll.press('Escape');
    await stage.getByRole('region',{name:'Track lyrics',exact:true}).waitFor({state:'hidden'});
    assert.ok(await stage.getByRole('button',{name:'Lyrics',exact:true}).evaluate(node=>node===document.activeElement),'closing lyrics focus restores its trigger without minimizing');
    await stage.getByRole('button',{name:'Lyrics',exact:true}).click();
    assert.equal(await details.getAttribute('aria-expanded'),'false');
    await details.click();
    await stage.getByRole('button',{name:'Return to current line',exact:true}).waitFor();
    await page.waitForFunction(top=>Math.abs(document.querySelector('[data-ui="lyric-scroll"]')?.scrollTop-top)<2,browsedTop);
    await stage.getByRole('button',{name:'Return to current line',exact:true}).click();
    assert.equal(await lyricScroll.getAttribute('data-following'),'true','reopening restores browsing and explicit follow resumes current position');
    await details.click();
    assert.equal(await stage.locator('.oto-lyrics-control-content').isVisible(),false,'closed details do not remain in the artwork area');
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),accentRequest,'lyric panel operations keep the active stream');
    console.log('PASS: lyric focus browsing position, explicit follow and Escape focus restoration.');
    for (const [width, height, name] of [[2048, 1124, '56-lyrics-title-desktop'], [1440, 680, '57-lyrics-title-short'], [440, 900, '58-lyrics-title-narrow']]) {
      await page.setViewportSize({ width, height });
      const ink = await titleSpacing('.oto-lyrics-track h2');
      const view=stage.locator('.oto-lyrics-focus');
      const focusGeometry=await stage.evaluate(node=>{
        const r=s=>node.querySelector(s).getBoundingClientRect().toJSON();
        const style=getComputedStyle(node.querySelector('.oto-lyrics-focus'));
        const line=node.querySelector('.oto-lyric-line[aria-current="true"]');
        const other=[...node.querySelectorAll('.oto-lyric-line:not([aria-current])')].find(row=>!row.matches(':hover,:focus-visible'));
        return {art:r('.oto-reference-cover'),meta:r('.oto-lyrics-track'),desk:r('.oto-lyrics-focus'),scroll:r('[data-ui="lyric-scroll"]'),flat:style.backgroundColor==='rgba(0, 0, 0, 0)'&&style.borderTopWidth==='0px',active:line?{filter:getComputedStyle(line).filter,opacity:getComputedStyle(line).opacity}:null,inactive:other?{filter:getComputedStyle(other).filter,opacity:getComputedStyle(other).opacity}:null,stamp:getComputedStyle(node.querySelector('.oto-lyric-time')).display};
      });
      assert.ok(focusGeometry.flat&&Math.abs(focusGeometry.art.width-focusGeometry.art.height)<1&&focusGeometry.meta.y>=focusGeometry.art.bottom,'reference square sleeve and metadata beneath it');
      if(width>620)assert.ok(focusGeometry.desk.x>=focusGeometry.art.right+16,'desktop lyrics sit to the right of artwork');
      else assert.ok(focusGeometry.desk.y>=focusGeometry.meta.bottom,'narrow lyrics sit below artwork and metadata');
      assert.ok(Math.abs(focusGeometry.art.x+focusGeometry.art.width/2-focusGeometry.meta.x-focusGeometry.meta.width/2)<=2,'metadata centered under sleeve');
      assert.equal(focusGeometry.stamp,'none','timestamps do not clutter the transcript');
      assert.ok(await stage.evaluate(node=>{
        const controls=node.querySelector('.oto-lyrics-controls')?.getBoundingClientRect(),art=node.querySelector('.oto-lyrics-sleeve > .oto-reference-art')?.getBoundingClientRect();
        const badges=node.querySelector('[data-ui="lyric-audio-badges"]')?.getBoundingClientRect(),artist=node.querySelector('.oto-lyrics-track .oto-reference-artist')?.getBoundingClientRect();
        return controls&&art&&badges&&artist&&controls.bottom<=art.top+1&&badges.top>=artist.bottom-1;
      }),'lyric controls sit above the sleeve and genuine source metadata below the artist');
      assert.ok(await view.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'lyric view remains horizontally contained');
      const bounds = await stage.locator('.oto-lyrics-track').boundingBox();
      assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width,'Lyrics title stays inside the viewport');
      assert.ok(await expanded.evaluate(node=>node.scrollWidth<=innerWidth+1),'Lyrics mode has no horizontal overflow');
      await page.waitForFunction(()=>{
        const view=document.querySelector('.oto-lyrics-focus [data-ui="lyric-scroll"]');
        const line=view?.querySelector('[aria-current="true"]');
        const other=[...(view?.querySelectorAll('.oto-lyric-line[data-lyric-distance="1"]')||[])].find(row=>!row.matches(':hover,:focus-visible'));
        return line&&other&&getComputedStyle(line).filter==='none'&&getComputedStyle(line).opacity==='1'&&getComputedStyle(other).filter==='blur(0.9px)'&&Math.abs(Number(getComputedStyle(other).opacity)-.52)<.02;
      });
      if (width > 760) assert.ok(bounds.y + bounds.height <= height, 'Desktop lyrics title and artist remain visible');
      await capture(name);
      console.log('LYRICS TITLE', width, height, JSON.stringify(ink));
    }
    await stage.getByRole('button', { name: /A second original line/ }).click();
    await page.waitForFunction(() => document.querySelector('[data-ui="tsugi-audio-engine"]').currentTime >= 12);
    await stage.getByRole('button', { name: 'Close lyrics', exact: true }).click();
    await page.setViewportSize({ width: 2048, height: 1124 });
    await page.waitForFunction(()=>!document.querySelector('[data-ui="music-artwork-retained"]:not([hidden])'));
    await page.locator('[data-ui="tsugi-album-backdrop"] img').evaluate(async image=>{
      await image.decode();
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
    });
    const oldProjection = await page.locator('[data-ui="tsugi-album-backdrop"] img').evaluate(image=>getComputedStyle(image).filter);
    await page.evaluate(()=>{
      window.__tsugiArtworkFades=[];
      const animate=Element.prototype.animate;
      Element.prototype.animate=function(frames,options){
        if(this instanceof HTMLCanvasElement && this.dataset.ui==='music-artwork-retained') {
          window.__tsugiArtworkFades.push({projection:this.parentElement?.dataset.ui==='tsugi-album-backdrop',
            duration:options.duration,filter:getComputedStyle(this).filter,width:this.width,height:this.height,
            pointerEvents:getComputedStyle(this).pointerEvents});
        }
        return animate.call(this,frames,options);
      };
    });
    const nextSleeve=stage.locator('.oto-gallery-neighbor[data-offset="1"]');
    await nextSleeve.waitFor();
    assert.equal(await nextSleeve.getAttribute('data-queue-index'),'1');
    await nextSleeve.click();
    await stage.getByRole('heading', { name: tracks[1].title, exact: true }).waitFor();
    assert.equal(await stage.locator('.oto-gallery-neighbor[data-offset="-1"]').getAttribute('data-queue-index'),'0','Cover Flow advances through the actual queue');
    await page.waitForFunction(()=>window.__tsugiArtworkFades.some(fade=>fade.projection));
    const fades=await page.evaluate(()=>window.__tsugiArtworkFades);
    assert.ok(fades.some(fade=>fade.projection&&fade.duration===280&&fade.filter===oldProjection),'projection transitions retain the exact approved blur');
    assert.ok(fades.every(fade=>fade.width>0&&fade.width<=768&&fade.height>0&&fade.height<=768&&fade.pointerEvents==='none'),'artwork transitions retain bounded noninteractive textures');
    await page.waitForFunction(()=>!document.querySelector('[data-ui="music-artwork-retained"]:not([hidden])'));
    assert.equal(await page.locator('[data-ui="tsugi-album-backdrop"] img').count(),1,'crossfade adds no duplicate artwork image');
    console.log('PASS: decoded artwork crossfade and bounded projection texture cleanup.');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    await artworkToggle.check();
    await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
    // Gallery can load this image before opt-in. Assert the displayed fallback
    // and its actual pixel access, not whether toggling causes another HTTP request.
    const restrictedProjection=await page.waitForFunction(url=>{
      const img=document.querySelector('[data-ui="tsugi-album-backdrop"] img');
      return img?.currentSrc===url && img.complete && img.naturalWidth>0 && img.crossOrigin===null ? img : null;
    },restrictedArt);
    try {
      const pixelAccess=await restrictedProjection.evaluate(image=>{
        const canvas=document.createElement('canvas');
        canvas.width=canvas.height=1;
        const context=canvas.getContext('2d');
        if(!context) throw new Error('Artwork pixel access requires a 2D context');
        context.drawImage(image,0,0,1,1);
        try {
          context.getImageData(0,0,1,1);
          return 'readable';
        } catch(error) {
          return error.name;
        }
      });
      assert.equal(pixelAccess,'SecurityError','visible restricted artwork decodes but its pixels cannot be sampled');
    } finally { await restrictedProjection.dispose(); }
    assert.equal(await expanded.getAttribute('data-music-artwork-accent'),null,'restricted artwork keeps the chosen palette');
    const activeAccents=await expanded.evaluate(node=>[node,document.documentElement].map(element=>getComputedStyle(element).getPropertyValue('--tsugi-accent').trim()));
    assert.deepEqual(activeAccents,[globalAccent,globalAccent],'player and app retain the active global accent when artwork pixels cannot be read');
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    await artworkToggle.uncheck();
    await accentSettings.getByRole('button',{name:'Close',exact:true}).click();
    const shortTitle = await titleSpacing();
    assert.equal(shortTitle.lines, 1, 'Short sans-serif title remains one line');
    await capture('54-player-single-line-title');
    await stage.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await stage.getByRole('button', { name: /An original line/ }).waitFor();
    await titleSpacing('.oto-lyrics-track h2');
    await capture('59-lyrics-title-single-line');
    const lyricTitle = stage.locator('.oto-lyrics-track h2');
    // The normal heading must remain readable when title text changes.
    await lyricTitle.evaluate((node,title) => { node.firstChild.textContent = title; }, tracks[2].title);
    const translated = await titleSpacing('.oto-lyrics-track h2');
    assert.ok(translated.lines > 1 && !translated.clipped, 'Long changed title wraps rather than overflowing');
    await lyricTitle.evaluate((node, title) => { node.firstChild.textContent = title; }, tracks[1].title);
    await titleSpacing('.oto-lyrics-track h2');
    await stage.getByRole('button', { name: 'Close lyrics', exact: true }).click();
    await page.emulateMedia({reducedMotion:'reduce'});
    const beforeReducedArtwork=await page.evaluate(()=>window.__tsugiArtworkFades.length);
    await stage.getByRole('button', { name: 'Next track', exact: true }).click();
    await stage.getByRole('heading', { name: tracks[2].title, exact: true }).waitFor();
    await page.locator('[data-ui="tsugi-album-backdrop"] img').evaluate(image=>image.decode());
    assert.equal(await page.evaluate(()=>window.__tsugiArtworkFades.length),beforeReducedArtwork,'reduced motion bypasses artwork crossfades');
    assert.equal(await page.locator('[data-ui="music-artwork-retained"]:not([hidden])').count(),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const deepTitle = await titleSpacing();
    assert.ok(deepTitle.lines >= 2, 'Deep-descender fixture exercises multiple title lines');
    await capture('55-player-deep-descender-title');
    await stage.getByRole('button', { name: 'Lyrics', exact: true }).click();
    await stage.getByRole('button', { name: /An original line/ }).waitFor();
    await titleSpacing('.oto-lyrics-track h2');
    await capture('60-lyrics-title-deep-descender');
    await stage.getByRole('button', { name: 'Close lyrics', exact: true }).click();
    console.log('PASS: lyrics title ink clears its source and artist on desktop, short and narrow windows; Gallery uses the same bundled Outfit face as the playlist.');
    // The imported Studio overlay uses the same editable source-owned queue.
    await stage.getByRole('button',{name:'Queue',exact:true}).click();
    const nativeQueue=stage.getByRole('region',{name:'Playback queue',exact:true});
    await nativeQueue.locator('.tsugi-queue-track').filter({hasText:tracks[0].title}).click();
    await stage.getByRole('heading',{name:tracks[0].title,exact:true}).waitFor();
    await page.waitForFunction(()=>{const media=document.querySelector('[data-ui="tsugi-audio-engine"]');return media&&!media.paused&&media.readyState>=2;});
    await nativeQueue.getByRole('button',{name:'Close queue',exact:true}).click();
    await expanded.getByRole('button',{name:'Player settings',exact:true}).click();
    const settings=expanded.getByRole('dialog',{name:'Player settings',exact:true});
    const template={schemaVersion:4,formFactor:'desktop',name:'Original queue stage',layers:[
      {id:'title',kind:'songTitle',visible:true,transform:{x:.5,y:.12,width:.7,height:.1}},
      {id:'queue',kind:'queue',visible:true,transform:{x:.5,y:.5,width:.18,height:.12}},
      ...['shuffle','previous','playPause','next','repeat'].map((kind,i)=>({
        id:'transport-'+kind,kind,visible:true,transform:{x:.22+i*.14,y:.72,width:.12,height:.16},
      })),
    ]};
    await settings.locator('input[accept=".eclipseplayer,application/json"]').setInputFiles({name:'original-queue.eclipseplayer',mimeType:'application/json',buffer:Buffer.from(JSON.stringify(template))});
    const studio=expanded.locator('[data-ui="tsugi-studio-viewport"]');
    await studio.waitFor();
    assert.equal(await expanded.locator('[data-ui="tsugi-album-backdrop"]').count(), 0, 'Imported Eclipse Studio layouts retain their own background');
    const studioTransport = studio.locator('button[data-transport-action]');
    assert.equal(await studioTransport.count(),5,'Studio renders all five custom transport actions');
    const studioMetrics=await studioTransport.evaluateAll(buttons=>buttons.map(button=>({
      action:button.dataset.transportAction,
      glyph:!!button.querySelector('svg.tsugi-transport-glyph'),
      bg:getComputedStyle(button).backgroundColor,
      shadow:getComputedStyle(button).boxShadow,
    })));
    assert.deepEqual(studioMetrics.map(item=>item.action),['shuffle','previous','toggle','next','repeat']);
    assert.ok(studioMetrics.every(item=>item.glyph&&item.bg==='rgba(0, 0, 0, 0)'&&item.shadow==='none'),'Studio controls use the unboxed TSUGI glyphs');
    const studioPlaybackRequest=await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request');
    const studioToggle=studio.locator('[data-transport-action="toggle"]');
    await studioToggle.press('Enter');
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    await studioToggle.press('Enter');
    await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]').paused);
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),studioPlaybackRequest,'Studio keyboard transport keeps the playback session');
    await capture('u8-studio-transport-wide');
    await studio.getByRole('button',{name:'Queue',exact:true}).click();
    const studioQueue=studio.getByRole('complementary',{name:'Playback queue',exact:true});
    const request=await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request');
    await studioQueue.locator('li').filter({hasText:tracks[2].title}).getByRole('button',{name:'Move earlier',exact:true}).click();
    assert.deepEqual(await studioQueue.locator('.tsugi-queue-track strong').allTextContents(),[tracks[0].title,tracks[2].title,tracks[1].title]);
    await studioQueue.locator('li').filter({hasText:tracks[1].title}).getByRole('button',{name:'Remove from queue',exact:true}).click();
    assert.deepEqual(await studioQueue.locator('.tsugi-queue-track strong').allTextContents(),[tracks[0].title,tracks[2].title]);
    await page.setViewportSize({width:440,height:900});
    const studioBounds=await studioQueue.boundingBox();
    assert.ok(studioBounds.x>=0&&studioBounds.x+studioBounds.width<=440&&studioBounds.y>=0&&studioBounds.y+studioBounds.height<=900,'Studio queue remains inside narrow viewport');
    assert.ok(await studioQueue.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Studio queue controls fit without horizontal overflow');
    await capture('61-studio-shared-queue-narrow');
    await studioQueue.getByRole('button',{name:'Clear upcoming',exact:true}).click();
    assert.deepEqual(await studioQueue.locator('.tsugi-queue-track strong').allTextContents(),[tracks[0].title]);
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),request,'queue edits preserve active playback');
    await studioQueue.getByRole('button',{name:'Close queue',exact:true}).click();
    await expanded.getByRole('button', { name: 'Minimise player', exact: true }).click();
    await music.getByRole('region', { name: 'Music player', exact: true }).waitFor();
    await assertTransportIdentity(music.getByRole('region', {name:'Music player',exact:true}), 'mini player');
    for (const [width,height] of [[440,900],[1000,760],[1440,900],[2048,1124]]) {
      await page.setViewportSize({width,height});
      await assertMusicRailPlayerSeam(page, 'restored mini player at ' + width + 'px');
    }
    console.log('PASS: Music rail stays on the shared window baseline across dock switches, minimising and viewport changes.');
    await page.setViewportSize({width:440,height:900});
    const dockToggle=music.getByRole('button',{name:'Toggle listening panel',exact:true});
    if(await dockToggle.getAttribute('aria-expanded')!=='true')await dockToggle.click();
    await dock.waitFor();
    const discover=music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Discover',exact:true});
    const elsewhere=await discover.getAttribute('aria-current')==='page'
      ?music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Search',exact:true}):discover;
    await elsewhere.click();
    await dock.waitFor({state:'detached'});
    assert.equal(await page.locator('[data-ui="tsugi-audio-engine"]').getAttribute('data-audio-request'),request,'compact navigation closes the panel without re-opening audio');
    assert.equal(await music.locator('.tsugi-music-workspace').evaluate(node=>getComputedStyle(node).visibility),'visible','the selected navigation destination is visible');
    await capture('62-dock-narrow-navigation');
    assert.deepEqual(errors, [], 'Player layout changes raise no browser errors');
    console.log('PASS: narrow player scrolls safely; audio waveform, pause/play, queue, lyric seeking and minimise remain functional.');
  } catch (error) {
    const mediaState = await page.evaluate(()=>{
      const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
      const ranges=source=>Array.from({length:source.length},(_,i)=>[source.start(i),source.end(i)]);
      return media ? { position:media.currentTime,duration:media.duration,paused:media.paused,seeking:media.seeking,readyState:media.readyState,seekable:ranges(media.seekable),buffered:ranges(media.buffered),input:window.__u8SeekInputs??[],error:media.error?.code } : null;
    }).catch(()=>null);
    console.error('Music player layout fixture failed', { mediaState, mediaRequests:mediaRequests.slice(-12), errors });
    await capture('player-layout-failure').catch(() => {});
    throw error;
  } finally {
    try { await page.close(); } finally {
      mediaServer.closeAllConnections();
      await new Promise(resolve=>mediaServer.close(resolve));
    }
  }
}
