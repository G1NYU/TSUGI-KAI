import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { readFile } from 'node:fs/promises';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

export async function verifyEclipseContinuousBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const sources = ['A', 'B'].map((letter, i) => ({
    id: '958ac1a0-f2ab-4e8d-a3a1-a51eefa1000' + (i + 1), kind: 'eclipse',
    url: 'https://continuous-' + letter.toLowerCase() + '.test/manifest.json',
    manifest: { id: 'fixture.' + letter, name: 'Continuous ' + letter, version: '1', resources: ['search', 'stream'] },
  }));
  const connected = [sources[0], { id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/' }, sources[1]];
  const artworkURL = 'https://continuous-a.test/cover.webp';
  const cover = await readFile(new URL('../public/design/stories/night-train.webp',import.meta.url));
  const seed = { id: 'seed-a', title: 'CORS audio fixture', artist: 'Tsugi', duration: 120, artworkURL };
  const related = { id: 'related-a', title: 'New radio fixture', artist: 'Another artist', duration: 120, isrc: 'GBABC2100002' };
  const alt = { ...related, id: 'related-b' };
  const encore = { id: 'encore-b', title: 'Encore radio fixture', artist: 'Another artist', duration: 12, artworkURL };
  const mulan={id:'mulan-a',title:"I'll Make a Man Out of You",artist:'Donny Osmond',duration:12};
  const reflection={id:'reflection-a',title:'Reflection',artist:'Lea Salonga',album:'Mulan (Original Soundtrack)',duration:12};
  const aladdin={id:'aladdin-a',title:'A Whole New World',artist:'Brad Kane',album:'Aladdin (Original Motion Picture Soundtrack)',duration:12};
  const aiyou={id:'eve-aiyou',title:'AIYOU',artist:'Eve',album:'AIYOU',isrc:'JPTEST2200001',duration:12};
  const encoreEve={id:'eve-avant',title:'Avant',artist:'Eve',album:'Kaizin',duration:12};
  const rock=[{id:'rock-1',title:'Empty Stage',artist:'Distant Shore',duration:12},
    {id:'rock-2',title:'Night Stage',artist:'Paper Walls',duration:12}];
  const chainSeed={...aiyou,id:'chain-seed',title:'Radio test seed'};
  const chain=[chainSeed,...Array.from({length:15},(_,i)=>({id:'chain-'+(i+1),title:'Fresh song '+(i+1),
    artist:'Radio artist '+(i+1),album:'Radio album',duration:12}))];
  const wav = Buffer.alloc(44 + 16000 * 12);
  wav.write('RIFF', 0); wav.writeUInt32LE(wav.length - 8, 4); wav.write('WAVEfmt ', 8);
  wav.writeUInt32LE(16, 16); wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24);
  wav.writeUInt32LE(16000, 28); wav.writeUInt16LE(2, 32); wav.writeUInt16LE(16, 34);
  wav.write('data', 36); wav.writeUInt32LE(wav.length - 44, 40);
  for (const width of [2048, 480]) {
    const page = await browser.newPage({ viewport: { width, height: width===2048?1124:820 }, locale: 'en-GB', reducedMotion:'reduce' });
    page.setDefaultTimeout(25_000);
    const errors = [], streams = [], searches = [];
    let encoreAttempts = 0;
    let releaseSlowTail;
    const slowTail=new Promise(resolve=>{releaseSlowTail=resolve;});
    let slowTailStarted=false;
    let releaseSlowSuggestion;
    let suggestionBlocked = false, finishSlowSuggestion;
    const settledSuggestion = new Promise(resolve => { finishSlowSuggestion = resolve; });
    const slowSuggestion = new Promise(resolve => { releaseSlowSuggestion = resolve; });
    try {
      page.on('pageerror', error => errors.push(error.message));
      await page.addInitScript({ content: `(${installDesktopFixture.toString()})(false,undefined,true);window.__readerFixture.eclipseRadioFixture=true;window.__readerFixture.eclipseSlowTailFixture=${width===480};localStorage.setItem('tsugi-audio-badge-packs-v1',JSON.stringify({active:${JSON.stringify(width===2048?'alloy':'original')},custom:[]}));localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify(${JSON.stringify(connected)}));` });
      await page.route('**/*', async route => {
        const url = new URL(route.request().url()), headers = { 'access-control-allow-origin': '*', 'cache-control':'no-store' };
        if (url.origin === origin) return route.continue();
        if (url.origin === 'https://protected-addon.test' && url.pathname === '/fixture-token/manifest.json') {
          return route.fulfill({ headers,json:{id:'fixture.protected',name:'Protected fixture',version:'1',
            resources:['stream','metadata','resolve'],drmSystems:['widevine','fairplay']} });
        }
        const i = sources.findIndex(source => new URL(source.url).origin === url.origin);
        if (i < 0) return route.abort();
        if (url.href===artworkURL) return route.fulfill({headers,contentType:'image/webp',body:cover});
        if (url.pathname === '/manifest.json') return route.fulfill({ headers,json:sources[i].manifest });
        if (url.pathname === '/search') {
          const q=url.searchParams.get('q'); searches.push([i,q]);
          const soundtrackAndRock=new Map([
            ['mulan',[mulan]], ['Mulan soundtrack',[mulan,rock[0],reflection]],
            ['Disney soundtrack',[mulan,rock[0],aladdin]], ['A Whole New World Aladdin',[aladdin]],
            ['Part of Your World The Little Mermaid',[]], ['guitar rock',rock], ['radio test seed',[chainSeed]],
            ['aiyou',[aiyou,{...aiyou,id:'eve-duplicate'}, {...aiyou,id:'cover',artist:'Someone else',isrc:undefined}]],
            ['Eve AIYOU',[aiyou,{...aiyou,id:'eve-other'}]], ['Eve',[aiyou,encoreEve]],
          ]);
          const radioMatch=chain.find(row=>q===row.artist+' '+row.title && row!==chainSeed);
          const tracks = i===0 ? (radioMatch?[radioMatch]:soundtrackAndRock.get(q) ?? (q==='Another artist New radio fixture' ? [related] : [seed]))
            : q==='Another artist New radio fixture' ? [alt] : q==='Another artist' ? [alt,encore] : [];
          if(width===480&&i===0&&q==='Tail artist Slow unrelated match'){
            slowTailStarted=true;
            await slowTail;
            return route.fulfill({headers,json:{tracks:[]}}).catch(()=>{});
          }
          if (i === 0 && q === 'Another artist New radio fixture' && !suggestionBlocked) {
            suggestionBlocked = true;
            await slowSuggestion;
            try {
              await route.fulfill({headers,json:{tracks}});
            } finally { finishSlowSuggestion(); }
            return;
          }
          return route.fulfill({headers,json:{tracks}});
        }
        if (url.pathname.startsWith('/stream/')) {
          const id=url.pathname.split('/').at(-1);
          streams.push(id);
          if (id===related.id) return route.fulfill({headers,status:404});
          if (id===encore.id && ++encoreAttempts===1) return route.fulfill({
            status:503,
            headers:{...headers,'retry-after':'1','access-control-expose-headers':'Retry-After'},
            json:{notice:{id:'prepare-encore',message:'Preparing the fixture track'}},
          });
          return route.fulfill({headers,json:{url:url.origin+'/'+id+'.wav',format:'wav',quality:'128 kbps'}});
        }
        if (url.pathname.endsWith('.wav')) return route.fulfill({headers,contentType:'audio/wav',body:wav});
        return route.abort();
      });
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const music=page.locator('[data-page="music"]');
      const rail=music.getByRole('navigation',{name:'Music sections'});
      const mini=music.locator('.tsugi-mini-player');
      const queue=music.locator('[data-ui="mini-queue"]');
      const audio=page.locator('[data-ui="tsugi-audio-engine"]');
      // A readable but incompatible manifest must not replace any working source.
      await music.getByRole('button',{name:'Music sources',exact:true}).click();
      const sourceSettings=page.getByRole('dialog',{name:'Music sources'});
      await sourceSettings.getByRole('textbox',{name:'Eclipse addon manifest URL'}).fill('https://protected-addon.test/fixture-token/manifest.json');
      await sourceSettings.getByRole('button',{name:'Connect',exact:true}).click();
      const notice=sourceSettings.getByRole('alert').filter({hasText:'This addon advertises protected playback'});
      await notice.waitFor();
      assert.ok(!(await notice.textContent()).includes('fixture-token'),'the source alert never repeats the private URL');
      const remembered=await page.evaluate(()=>JSON.parse(localStorage.getItem('aiostreams-desktop-music-sources-v1')));
      assert.deepEqual(remembered.map(source=>source.id),connected.map(source=>source.id));
      await sourceSettings.getByRole('button',{name:'Close',exact:true}).click();
      const playing=title=>page.waitForFunction(title=>{
        const el=document.querySelector('[data-ui="tsugi-audio-engine"]');
        return el&&!el.paused&&el.currentTime>.1&&!el.error&&document.querySelector('.tsugi-mini-title')?.textContent===title;
      },title);
      await rail.getByRole('button',{name:'Search',exact:true}).click();
      await music.getByRole('textbox',{name:'Search music',exact:true}).fill('seed');
      await music.getByRole('button',{name:'Search',exact:true}).last().click();
      await page.getByRole('listbox').getByRole('option',{name:'Continuous A',exact:true}).click();
      await music.locator('[data-ui="music-track-row"]').filter({hasText:seed.title}).first().click();
      await playing(seed.title);
      const shuffle=mini.getByRole('button',{name:'Shuffle',exact:true});
      await shuffle.click();
      assert.equal(await shuffle.getAttribute('aria-pressed'),'true');
      await queue.locator('summary').click();
      const autoMix=queue.getByRole('button',{name:'Automix',exact:true});
      assert.equal(await autoMix.getAttribute('aria-pressed'),'false');
      assert.equal(await autoMix.getAttribute('data-automix-state'),'off');
      const inactiveColor = await autoMix.evaluate(node => getComputedStyle(node).backgroundColor);
      assert.deepEqual(await queue.locator('.tsugi-queue-track strong').allTextContents(),[seed.title]);
      if (width === 2048) {
        // A slow recommendation must not restart playback after opting out.
        const initialRequest=await audio.getAttribute('data-audio-request');
        await autoMix.click();
        assert.equal(await queue.locator('[data-auto-mix="true"]').count(),0,'no recommendation is queued before the lookup returns');
        for (let tries=0; tries<150 && !suggestionBlocked; tries++) {
          await page.waitForTimeout(20);
        }
        assert.equal(suggestionBlocked,true,'Eclipse should be waiting for the controlled related-track lookup');
        await audio.evaluate(media=>{media.currentTime=media.duration-.15;});
        await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.ended===true);
        await autoMix.click();
        assert.equal(await autoMix.getAttribute('aria-pressed'),'false');
        releaseSlowSuggestion();
        await settledSuggestion;
        await page.evaluate(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
        assert.equal(await audio.getAttribute('data-audio-request'),initialRequest,'late suggestions must not start audio after opt-out');
        assert.equal(await audio.evaluate(media=>media.ended&&media.paused),true);
        assert.equal(await queue.locator('[data-auto-mix="true"]').count(),0);
        await queue.locator('summary').click();
        await music.locator('[data-ui="music-track-row"]').filter({hasText:seed.title}).first().click();
        await page.waitForFunction(old=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.dataset.audioRequest!==old,initialRequest);
        await playing(seed.title);
        await queue.locator('summary').click();
      }
      const firstSession=await audio.getAttribute('data-audio-request');
      await autoMix.click();
      if(width===480){
        await queue.locator('summary').click();
        await mini.getByRole('button',{name:'Next track',exact:true}).press('Enter');
        assert.equal(await audio.getAttribute('data-audio-request'),firstSession,'the standalone song keeps playing while AutoMix looks up the next track');
        await playing(seed.title);
        for(let tries=0;tries<150&&!slowTailStarted;tries++)await page.waitForTimeout(20);
        assert.equal(slowTailStarted,true);
        await page.evaluate(()=>new Promise(requestAnimationFrame));
        assert.equal(await page.getByText('Finding your next track…',{exact:true}).count(),0,'Next does not show a loading popup during an outstanding lookup');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'eclipse-single-next-wait-480.png'),animations:'disabled'});
        releaseSlowSuggestion();
        await playing(alt.title);
        releaseSlowTail();
        assert.deepEqual(streams.slice(-2),[related.id,alt.id],'one Next click advances before the unrelated slow lookup completes, with no duplicate resolve');
        await page.getByText('Finding your next track…',{exact:true}).waitFor({state:'hidden'});
      } else {
        await queue.locator('[data-auto-mix="true"] .tsugi-queue-track').getByText(related.title,{exact:true}).waitFor();
        assert.equal(await audio.getAttribute('data-audio-request'),firstSession,'prefill must not reload the currently audible song');
        assert.equal(await autoMix.getAttribute('aria-pressed'),'true');
        assert.equal(await autoMix.getAttribute('data-automix-state'),'on');
        await autoMix.evaluate(node => Promise.all(node.getAnimations().map(animation => animation.finished.catch(() => {}))));
        assert.notEqual(await autoMix.evaluate(node => getComputedStyle(node).backgroundColor), inactiveColor, 'active AutoMix is visibly tinted');
        await queue.getByText('Related songs join Up Next. Audio stays on Eclipse.',{exact:true}).waitFor();
        assert.equal(await queue.getByText(related.title,{exact:true}).count(),1,'queued tracks are not duplicated in the recommendations immediately below');

        assert.ok(!(await autoMix.innerText()).includes('Standby'),'shuffle does not suspend Eclipse AutoMix');
        assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth <= innerWidth+1),true);
        if(screenshotDir) await page.screenshot({path:join(screenshotDir,`eclipse-automix-${width}.png`),animations:'disabled'});
        if (width === 2048) {
          const queued=queue.locator('[data-auto-mix="true"]');
          await queued.getByRole('button',{name:'Remove from queue',exact:true}).click();
          await queued.waitFor({state:'detached'});
          await page.evaluate(async()=>{await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
          assert.equal(await queued.count(),0,'a dismissed suggestion is not immediately reinserted');
          await queue.locator('summary').click();
          await music.locator('[data-ui="music-track-row"]').filter({hasText:seed.title}).first().click();
          await page.waitForFunction(old=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.dataset.audioRequest!==old,firstSession);
          await playing(seed.title);
          await queue.locator('summary').click();
          await queued.getByText(related.title,{exact:true}).waitFor();
        }
        await queue.locator('summary').click();
        await mini.getByRole('button',{name:'Next track',exact:true}).click();
        await playing(alt.title);
        assert.deepEqual(streams.slice(-2),[related.id,alt.id],'the original addon is tried first and then an exact Eclipse match');
      }
      await queue.locator('summary').click();
      await queue.locator('[data-auto-mix="true"] .tsugi-queue-track').getByText(encore.title,{exact:true}).waitFor();
      await queue.locator('summary').click();
      await audio.evaluate(media=>{media.currentTime=media.duration-.15;});
      await playing(encore.title);
      assert.deepEqual(streams.slice(-2),[encore.id,encore.id],'natural end retries the same preparing track, then plays it');
      assert.ok(await page.evaluate(()=>window.__readerFixture.musicMetadataRequests.some(m=>m.operation==='radio'&&m.value==='eclSeed1234')),'test used cross-artist metadata suggestions');
      assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),0,'never load YouTube audio');
      await rail.getByRole('button',{name:'Discover',exact:true}).click();
      const hero=music.getByRole('region',{name:'Featured music',exact:true});
      await hero.getByRole('heading',{name:encore.title,exact:true}).waitFor();
      const heroMix=hero.getByRole('button',{name:'Automix',exact:true});
      const library=hero.getByRole('button',{name:'Open library',exact:true});
      await heroMix.waitFor();
      assert.equal(await heroMix.getAttribute('aria-pressed'),'true');
      assert.equal(await heroMix.getAttribute('data-surface-finish'),'glass-pill');
      assert.ok(await heroMix.getAttribute('aria-description'),'the description is still available without inline copy');
      assert.equal(await music.locator('.tsugi-discovery-workspace').getByText('Related songs join Up Next. Audio stays on Eclipse.',{exact:true}).count(),0);
      assert.equal(await music.getByRole('region',{name:'Listening suggestions',exact:true}).getByRole('button',{name:'Automix',exact:true}).count(),0);
      const mixPill=await heroMix.boundingBox(), libraryPill=await library.boundingBox();
      assert.equal(mixPill.height,libraryPill.height,'AutoMix uses the same pill dimensions as its neighbors');
      const material=node=>{const style=getComputedStyle(node);return {background:style.backgroundColor,radius:style.borderRadius};};
      const activeMaterial=await heroMix.evaluate(material);
      const neutralMaterial=await library.evaluate(material);
      assert.equal(activeMaterial.radius,neutralMaterial.radius,'AutoMix retains the same pill shape');
      assert.notEqual(activeMaterial.background,neutralMaterial.background,'On colors the whole pill, not just its label');
      if(width===2048) assert.ok(mixPill.x>libraryPill.x+libraryPill.width&&mixPill.y===libraryPill.y,'AutoMix sits beside the Library action');
      const currentRequest=await audio.getAttribute('data-audio-request');
      await heroMix.press('Tab');
      await heroMix.focus();
      assert.ok(await heroMix.evaluate(node=>node.matches(':focus-visible')));
      await heroMix.press('Space');
      assert.equal(await heroMix.getAttribute('aria-pressed'),'false');
      await page.waitForFunction(([selector,background])=>getComputedStyle(document.querySelector(selector)).backgroundColor===background,['.oto-discover-automix',neutralMaterial.background]);
      await heroMix.press('Space');
      assert.equal(await heroMix.getAttribute('aria-pressed'),'true');
      assert.equal(await audio.getAttribute('data-audio-request'),currentRequest,'moving or toggling AutoMix never reloads the track');
      await heroMix.evaluate(node=>node.blur());
      const badge=hero.locator('[data-ui="discover-audio-badges"]');
      await badge.getByText('128 kbps',{exact:true}).waitFor();
      assert.equal(await badge.getAttribute('data-audio-pack'),width===2048?'alloy':'original','the Discover hero honors the existing audio badge pack preference');
      assert.equal(await badge.locator('.oto-audio-origin').count(),0,'no visible provider note under the Discover badges');
      assert.equal(await badge.getByText('Provider-reported',{exact:true}).count(),0);
      assert.equal(await badge.getAttribute('aria-label'),'Contains provider-reported audio details');
      await hero.locator('.oto-discover-playing-cover img').evaluate(image=>image.decode());
      const measureHero=()=>hero.evaluate(node=>{
        const box=s=>node.querySelector(s)?.getBoundingClientRect();
        const art=box('.oto-discover-playing-cover'), copy=box('.oto-discover-hero-copy');
        const badge=box('[data-ui="discover-audio-badges"]'),dots=box('.oto-discover-feature-dots');
        const bounds=node.getBoundingClientRect();
        return {artBottom:art.bottom,copyBottom:copy.bottom,artWidth:art.width,artHeight:art.height,
          badgeTop:badge.top,badgeBottom:badge.bottom,
          right:Math.max(art.right,copy.right,badge.right,dots?.right??0),bottom:bounds.bottom,heroRight:bounds.right,
          dotsOffset:dots?Math.abs((dots.left+dots.right-bounds.left-bounds.right)/2):null,
          dotsClear:!dots||dots.bottom<=badge.top||badge.bottom<=dots.top||dots.right<=badge.left||badge.right<=dots.left};
      });
      const geometry=await measureHero();
      assert.ok(Math.abs(geometry.artWidth-geometry.artHeight)<1 && Math.abs(geometry.artBottom-geometry.copyBottom)<1,JSON.stringify(geometry));
      assert.ok(geometry.badgeTop-geometry.artBottom>=(width===2048?17.5:11.5) && geometry.right<=geometry.heroRight+1 && geometry.badgeBottom<=geometry.bottom && geometry.dotsClear,JSON.stringify(geometry));
      if(width===2048) assert.ok(geometry.artWidth>286 && (geometry.dotsOffset===null||geometry.dotsOffset<1),JSON.stringify(geometry));
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,`discover-real-audio-badges-${width}.png`),animations:'disabled'});
      if(width===2048){
        assert.ok(geometry.dotsOffset!==null,'the playing fixture must include carousel controls');
        for(const narrow of [1440,1024,520,360]){
          await page.setViewportSize({width:narrow,height:920});
          const geometry=await measureHero();
          assert.ok(Math.abs(geometry.artWidth-geometry.artHeight)<1 && geometry.dotsOffset<1 &&
            geometry.dotsClear && geometry.badgeTop-geometry.artBottom>=(narrow>520?17.5:11.5) &&
            geometry.right<=geometry.heroRight+1 && geometry.badgeBottom<=geometry.bottom,
            narrow+': '+JSON.stringify(geometry));
        }
        await page.setViewportSize({width,height:1124});
        const request=await audio.getAttribute('data-audio-request');
        await openWorkspacePlayerSettings(music);
        const settings=music.getByRole('dialog',{name:'Music settings',exact:true});
        await choosePlayerSetting(settings.getByRole('combobox',{name:'Audio badge pack',exact:true}),'tape');
        await page.keyboard.press('Escape');
        await settings.waitFor({state:'hidden'});
        assert.equal(await badge.getAttribute('data-audio-pack'),'tape','changing the active pack updates the live hero');
        assert.equal(await audio.getAttribute('data-audio-request'),request,'badge theme changes do not reload audio');
        if(screenshotDir) await page.screenshot({path:join(screenshotDir,'discover-real-audio-badges-tape-2048.png'),animations:'disabled'});
        const dots=hero.getByRole('group',{name:'Featured music slides'});
        await dots.getByRole('button',{name:'Now playing slide'}).focus();
        await page.keyboard.press('ArrowRight');
        assert.equal(await hero.getAttribute('data-spotlight'),'editorial','moving the dots preserves keyboard slide selection');
        assert.equal(await badge.count(),0,'editorial slides do not display the playing track badge');
        assert.equal(await audio.getAttribute('data-audio-request'),request,'changing slides does not reload audio');
      }

      if(width===480){
        await page.evaluate(()=>{window.__readerFixture.eclipseRadioFixture=false;});
        await rail.getByRole('button',{name:'Search',exact:true}).click();
        await music.locator('[data-ui="music-track-row"]').filter({hasText:seed.title}).first().click();
        await playing(seed.title);
        const request=await audio.getAttribute('data-audio-request');
        const next=mini.getByRole('button',{name:'Next track',exact:true});
        await next.press('Enter');
        await page.getByText('Up Next is empty. Add a track or turn on AutoMix.',{exact:true}).waitFor();
        await queue.locator('summary').click();
        await autoMix.click();
        await queue.locator('summary').click();
        await next.press('Enter');
        await page.getByText('AutoMix couldn’t find another track on this source.',{exact:true}).waitFor();
        assert.equal(await audio.getAttribute('data-audio-request'),request,'a no-match result does not reload or stop the current song');
        assert.equal(await audio.evaluate(media=>media.paused),false);
        const select=async (term,title)=>{
          await music.getByRole('textbox',{name:'Search music',exact:true}).fill(term);
          await music.getByRole('textbox',{name:'Search music',exact:true}).press('Enter');
          await music.locator('[data-ui="music-track-row"]').filter({hasText:title}).first().click();
          await playing(title);
        };
        await queue.locator('summary').click();
        await autoMix.click();
        await queue.locator('summary').click();
        await select('guitar rock',rock[0].title);
        await next.press('Enter');
        await playing(rock[1].title);
        // Replay the search set and verify the same queue advances on natural end.
        await music.locator('[data-ui="music-track-row"]').filter({hasText:rock[0].title}).first().click();
        await playing(rock[0].title);
        await audio.evaluate(media=>{media.currentTime=media.duration-.15;});
        await playing(rock[1].title);
        await select('mulan',mulan.title);
        await next.press('Enter');
        await playing(reflection.title);
        await queue.locator('summary').click();
        assert.equal(await autoMix.getAttribute('aria-pressed'),'false','same soundtrack continuation does not switch AutoMix on');
        await queue.locator('summary').click();
        await music.locator('[data-ui="music-track-row"]').filter({hasText:mulan.title}).first().click();
        await playing(mulan.title);
        await queue.locator('summary').click();
        await autoMix.click();
        await queue.locator('summary').click();
        await next.press('Enter');
        await playing(aladdin.title);
        await select('aiyou',aiyou.title);
        await next.press('Enter');
        await playing(encoreEve.title);
        assert.equal(streams.includes('eve-duplicate')||streams.includes('cover'),false,'Next does not replay a duplicate ISRC or switch to a same-title cover');
        // One click per actual playback, with multiple fresh radio batches.
        await page.evaluate(rows=>{window.__readerFixture.eclipseRadioChain=rows;},chain);
        await select('radio test seed',chainSeed.title);
        const distinct=new Set([chainSeed.title]);
        for(let i=1;i<=15;i++){
          const request=await audio.getAttribute('data-audio-request');
          await next.press('Enter');
          await page.waitForFunction(([request,titles])=>{
            const media=document.querySelector('[data-ui="tsugi-audio-engine"]');
            const title=document.querySelector('.tsugi-mini-title')?.textContent;
            return !media?.paused&&media?.currentTime>.1&&!media?.error&&media?.dataset.audioRequest!==request&&titles.includes(title);
          },[request,chain.map(row=>row.title).filter(title=>!distinct.has(title))]);
          distinct.add(await mini.locator('.tsugi-mini-title').textContent());
        }
        assert.equal(distinct.size,16);
        assert.ok(await page.evaluate(()=>window.__readerFixture.musicMetadataRequests.filter(m=>m.operation==='radio'&&m.value.startsWith('chain')).length>=3),
          'Up Next refills from successive metadata batches');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'eclipse-fifteen-skips-480.png'),animations:'disabled'});
        assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),0);
      }
      assert.deepEqual(errors,[]);
    } catch (error) {
      console.error({width,streams,searches,errors,bridge:await page.evaluate(()=>window.__readerFixture?.musicMetadataRequests),queue:await page.locator('[data-ui="mini-queue"]').innerText().catch(()=>null)});
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,`debug-eclipse-${width}.png`)}).catch(()=>{});
      throw error;
    } finally { releaseSlowSuggestion(); releaseSlowTail(); await page.close(); }
  }
  console.log('PASS: Eclipse radio prefill, Shuffle + Next, exact alternate-addon fallback, natural end, and no YouTube audio at both widths.');
}
