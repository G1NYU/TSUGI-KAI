import assert from 'node:assert/strict';
import { join } from 'node:path';

// Tiny three-second locally generated test media, not an actual show.
const mp4 = Buffer.from('AAAAIGZ0eXBpc29tAAACAGlzb21pc28yYXZjMW1wNDEAAARSbW9vdgAAAGxtdmhkAAAAAAAAAAAAAAAAAAAD6AAAC7gAAQAAAQAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAgAAA310cmFrAAAAXHRraGQAAAADAAAAAAAAAAAAAAABAAAAAAAAC7gAAAAAAAAAAAAAAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAABAAAAAAAAAAAAAAAAAABAAAAAACAAAAASAAAAAAAkZWR0cwAAABxlbHN0AAAAAAAAAAEAAAu4AAAQAAABAAAAAAL1bWRpYQAAACBtZGhkAAAAAAAAAAAAAAAAAABAAAAAwABVxAAAAAAALWhkbHIAAAAAAAAAAHZpZGUAAAAAAAAAAAAAAABWaWRlb0hhbmRsZXIAAAACoG1pbmYAAAAUdm1oZAAAAAEAAAAAAAAAAAAAACRkaW5mAAAAHGRyZWYAAAAAAAAAAQAAAAx1cmwgAAAAAQAAAmBzdGJsAAAAwHN0c2QAAAAAAAAAAQAAALBhdmMxAAAAAAAAAAEAAAAAAAAAAAAAAAAAAAAAACAAEgBIAAAASAAAAAAAAAABFUxhdmM2MS4xOS4xMDEgbGlieDI2NAAAAAAAAAAAAAAAGP//AAAANmF2Y0MBZAAK/+EAGWdkAAqs2Ul+IwEQAAADABAAAAMBAPEiWWABAAZo6+PLIsD9+PgAAAAAEHBhc3AAAAABAAAAAQAAABRidHJ0AAAAAAAACtUAAAAAAAAAGHN0dHMAAAAAAAAAAQAAABgAAAgAAAAAFHN0c3MAAAAAAAAAAQAAAAEAAADIY3R0cwAAAAAAAAAXAAAAAQAAEAAAAAABAAAoAAAAAAEAABAAAAAAAQAAAAAAAAABAAAIAAAAAAEAACgAAAAAAQAAEAAAAAABAAAAAAAAAAEAAAgAAAAAAQAAKAAAAAABAAAQAAAAAAEAAAAAAAAAAQAACAAAAAABAAAoAAAAAAEAABAAAAAAAQAAAAAAAAABAAAIAAAAAAEAACgAAAAAAQAAEAAAAAABAAAAAAAAAAEAAAgAAAAAAQAAIAAAAAACAAAIAAAAABxzdHNjAAAAAAAAAAEAAAABAAAAGAAAAAEAAAB0c3RzegAAAAAAAAAAAAAAGAAAAs4AAAANAAAADAAAAAwAAAAMAAAAEwAAAA4AAAAMAAAADAAAABMAAAAOAAAADAAAAAwAAAATAAAADgAAAAwAAAAMAAAAEwAAAA4AAAAMAAAADAAAABMAAAAOAAAADAAAABRzdGNvAAAAAAAAAAEAAASCAAAAYXVkdGEAAABZbWV0YQAAAAAAAAAhaGRscgAAAAAAAAAAbWRpcmFwcGwAAAAAAAAAAAAAAAAsaWxzdAAAACSpdG9vAAAAHGRhdGEAAAABAAAAAExhdmY2MS43LjEwMwAAAAhmcmVlAAAEGG1kYXQAAAKtBgX//6ncRem95tlIt5Ys2CDZI+7veDI2NCAtIGNvcmUgMTY0IHIzMTA4IDMxZTE5ZjkgLSBILjI2NC9NUEVHLTQgQVZDIGNvZGVjIC0gQ29weWxlZnQgMjAwMy0yMDIzIC0gaHR0cDovL3d3dy52aWRlb2xhbi5vcmcveDI2NC5odG1sIC0gb3B0aW9uczogY2FiYWM9MSByZWY9MyBkZWJsb2NrPTE6MDowIGFuYWx5c2U9MHgzOjB4MTEzIG1lPWhleCBzdWJtZT03IHBzeT0xIHBzeV9yZD0xLjAwOjAuMDAgbWl4ZWRfcmVmPTEgbWVfcmFuZ2U9MTYgY2hyb21hX21lPTEgdHJlbGxpcz0xIDh4OGRjdD0xIGNxbT0wIGRlYWR6b25lPTIxLDExIGZhc3RfcHNraXA9MSBjaHJvbWFfcXBfb2Zmc2V0PS0yIHRocmVhZHM9MSBsb29rYWhlYWRfdGhyZWFkcz0xIHNsaWNlZF90aHJlYWRzPTAgbnI9MCBkZWNpbWF0ZT0xIGludGVybGFjZWQ9MCBibHVyYXlfY29tcGF0PTAgY29uc3RyYWluZWRfaW50cmE9MCBiZnJhbWVzPTMgYl9weXJhbWlkPTIgYl9hZGFwdD0xIGJfYmlhcz0wIGRpcmVjdD0xIHdlaWdodGI9MSBvcGVuX2dvcD0wIHdlaWdodHA9MiBrZXlpbnQ9MjUwIGtleWludF9taW49OCBzY2VuZWN1dD00MCBpbnRyYV9yZWZyZXNoPTAgcmNfbG9va2FoZWFkPTQwIHJjPWNyZiBtYnRyZWU9MSBjcmY9MjMuMCBxY29tcD0wLjYwIHFwbWluPTAgcXBtYXg9NjkgcXBzdGVwPTQgaXBfcmF0aW89MS40MCBhcT0xOjEuMDAAgAAAABlliIQAEv/+6Mn8yy1XSfPnlzQWnG7BwL+BAAAACUGaJGxBL/61wAAAAAhBnkJ4h/9EQQAAAAgBnmF0Q79GwAAAAAgBnmNqQ79GwQAAAA9BmmhJqEFomUwIJf/+tcEAAAAKQZ6GRREsP/9EQQAAAAgBnqV0Q79GwQAAAAgBnqdqQ79GwAAAAA9BmqxJqEFsmUwIJf/+tcAAAAAKQZ7KRRUsP/9EQQAAAAgBnul0Q79GwAAAAAgBnutqQ79GwAAAAA9BmvBJqEFsmUwII//+tcEAAAAKQZ8ORRUsP/9EQQAAAAgBny10Q79GwQAAAAgBny9qQ79GwAAAAA9BmzRJqEFsmUwIIf/+q4AAAAAKQZ9SRRUsP/9EQQAAAAgBn3F0Q79GwAAAAAgBn3NqQ79GwAAAAA9Bm3dJqEFsmUwId//+q4EAAAAKQZ+VRRUsO/9GwAAAAAgBn7ZqQ79GwQ==', 'base64');
const ogg = Buffer.from('T2dnUwACAAAAAAAAAACHoAJ6AAAAAF3X+6ABHgF2b3JiaXMAAAAAAUAfAAAAAAAAgFcAAAAAAACZAU9nZ1MAAAAAAAAAAAAAh6ACegEAAAAVfRJRCz////////////+1A3ZvcmJpcwwAAABMYXZmNjEuNy4xMDMBAAAAHwAAAGVuY29kZXI9TGF2YzYxLjE5LjEwMSBsaWJ2b3JiaXMBBXZvcmJpcxJCQ1YBAAABAAxSFCElGVNKYwiVUlIpBR1jUFtHHWPUOUYhZBBTiEkZpXtPKpVYSsgRUlgpRR1TTFNJlVKWKUUdYxRTSCFT1jFloXMUS4ZJCSVsTa50FkvomWOWMUYdY85aSp1j1jFFHWNSUkmhcxg6ZiVkFDpGxehifDA6laJCKL7H3lLpLYWKW4q91xpT6y2EGEtpwQhhc+211dxKasUYY4wxxsXiUyiC0JBVAAABAABABAFCQ1YBAAoAAMJQDEVRgNCQVQBABgCAABRFcRTHcRxHkiTLAkJDVgEAQAAAAgAAKI7hKJIjSZJkWZZlWZameZaouaov+64u667t6roOhIasBADIAAAYhiGH3knMkFOQSSYpVcw5CKH1DjnlFGTSUsaYYoxRzpBTDDEFMYbQKYUQ1E45pQwiCENInWTOIEs96OBi5zgQGrIiAIgCAACMQYwhxpBzDEoGIXKOScggRM45KZ2UTEoorbSWSQktldYi55yUTkompbQWUsuklNZCKwUAAAQ4AAAEWAiFhqwIAKIAABCDkFJIKcSUYk4xh5RSjinHkFLMOcWYcowx6CBUzDHIHIRIKcUYc0455iBkDCrmHIQMMgEAAAEOAAABFkKhISsCgDgBAIMkaZqlaaJoaZooeqaoqqIoqqrleabpmaaqeqKpqqaquq6pqq5seZ5peqaoqp4pqqqpqq5rqqrriqpqy6ar2rbpqrbsyrJuu7Ks256qyrapurJuqq5tu7Js664s27rkearqmabreqbpuqrr2rLqurLtmabriqor26bryrLryratyrKua6bpuqKr2q6purLtyq5tu7Ks+6br6rbqyrquyrLu27au+7KtC7vourauyq6uq7Ks67It67Zs20LJ81TVM03X9UzTdVXXtW3VdW1bM03XNV1XlkXVdWXVlXVddWVb90zTdU1XlWXTVWVZlWXddmVXl0XXtW1Vln1ddWVfl23d92VZ133TdXVblWXbV2VZ92Vd94VZt33dU1VbN11X103X1X1b131htm3fF11X11XZ1oVVlnXf1n1lmHWdMLqurqu27OuqLOu+ruvGMOu6MKy6bfyurQvDq+vGseu+rty+j2rbvvDqtjG8um4cu7Abv+37xrGpqm2brqvrpivrumzrvm/runGMrqvrqiz7uurKvm/ruvDrvi8Mo+vquirLurDasq/Lui4Mu64bw2rbwu7aunDMsi4Mt+8rx68LQ9W2heHVdaOr28ZvC8PSN3a+AACAAQcAgAATykChISsCgDgBAAYhCBVjECrGIIQQUgohpFQxBiFjDkrGHJQQSkkhlNIqxiBkjknIHJMQSmiplNBKKKWlUEpLoZTWUmotptRaDKG0FEpprZTSWmopttRSbBVjEDLnpGSOSSiltFZKaSlzTErGoKQOQiqlpNJKSa1lzknJoKPSOUippNJSSam1UEproZTWSkqxpdJKba3FGkppLaTSWkmptdRSba21WiPGIGSMQcmck1JKSamU0lrmnJQOOiqZg5JKKamVklKsmJPSQSglg4xKSaW1kkoroZTWSkqxhVJaa63VmFJLNZSSWkmpxVBKa621GlMrNYVQUgultBZKaa21VmtqLbZQQmuhpBZLKjG1FmNtrcUYSmmtpBJbKanFFluNrbVYU0s1lpJibK3V2EotOdZaa0ot1tJSjK21mFtMucVYaw0ltBZKaa2U0lpKrcXWWq2hlNZKKrGVklpsrdXYWow1lNJiKSm1kEpsrbVYW2w1ppZibLHVWFKLMcZYc0u11ZRai621WEsrNcYYa2415VIAAMCAAwBAgAlloNCQlQBAFAAAYAxjjEFoFHLMOSmNUs45JyVzDkIIKWXOQQghpc45CKW01DkHoZSUQikppRRbKCWl1losAACgwAEAIMAGTYnFAQoNWQkARAEAIMYoxRiExiClGIPQGKMUYxAqpRhzDkKlFGPOQcgYc85BKRljzkEnJYQQQimlhBBCKKWUAgAAChwAAAJs0JRYHKDQkBUBQBQAAGAMYgwxhiB0UjopEYRMSielkRJaCylllkqKJcbMWomtxNhICa2F1jJrJcbSYkatxFhiKgAA7MABAOzAQig0ZCUAkAcAQBijFGPOOWcQYsw5CCE0CDHmHIQQKsaccw5CCBVjzjkHIYTOOecghBBC55xzEEIIoYMQQgillNJBCCGEUkrpIIQQQimldBBCCKGUUgoAACpwAAAIsFFkc4KRoEJDVgIAeQAAgDFKOSclpUYpxiCkFFujFGMQUmqtYgxCSq3FWDEGIaXWYuwgpNRajLV2EFJqLcZaQ0qtxVhrziGl1mKsNdfUWoy15tx7ai3GWnPOuQAA3AUHALADG0U2JxgJKjRkJQCQBwBAIKQUY4w5h5RijDHnnENKMcaYc84pxhhzzjnnFGOMOeecc4wx55xzzjnGmHPOOeecc84556CDkDnnnHPQQeicc845CCF0zjnnHIQQCgAAKnAAAAiwUWRzgpGgQkNWAgDhAACAMZRSSimllFJKqKOUUkoppZRSAiGllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimllFJKKaWUUkoppZRSSimVUkoppZRSSimllFJKKaUAIN8KBwD/BxtnWEk6KxwNLjRkJQAQDgAAGMMYhIw5JyWlhjEIpXROSkklNYxBKKVzElJKKYPQWmqlpNJSShmElGILIZWUWgqltFZrKam1lFIoKcUaS0qppdYy5ySkklpLrbaYOQelpNZaaq3FEEJKsbXWUmuxdVJSSa211lptLaSUWmstxtZibCWlllprqcXWWkyptRZbSy3G1mJLrcXYYosxxhoLAOBucACASLBxhpWks8LR4EJDVgIAIQEABDJKOeecgxBCCCFSijHnoIMQQgghREox5pyDEEIIIYSMMecghBBCCKGUkDHmHIQQQgghhFI65yCEUEoJpZRSSucchBBCCKWUUkoJIYQQQiillFJKKSGEEEoppZRSSiklhBBCKKWUUkoppYQQQiillFJKKaWUEEIopZRSSimllBJCCKGUUkoppZRSQgillFJKKaWUUkooIYRSSimllFJKCSWUUkoppZRSSikhlFJKKaWUUkoppQAAgAMHAIAAI+gko8oibDThwgMQAAAAAgACTACBAYKCUQgChBEIAAAAAAAIAPgAAEgKgIiIaOYMDhASFBYYGhweICIkAAAAAAAAAAAAAAAABE9nZ1MAAAAfAAAAAAAAh6ACegIAAAC08OLzIAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAABPZ2dTAAAAPwAAAAAAAIegAnoDAAAAk67WHiABAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAT2dnUwAEwF0AAAAAAACHoAJ6BAAAAErVSiIfAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAAA=', 'base64');

export async function verifySharedAnimeHeader({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');`});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click();
    const hub=music.getByRole('region',{name:'Anime Music',exact:true});
    const tabs=hub.getByRole('tablist');
    const header=hub.locator('.navbar');
    const viewPosition=()=>header.evaluate(node=>{
      const rect=el=>el.getBoundingClientRect();
      const bounds=rect(node),controls=rect(node.querySelector('.tabs'));
      const crumb=rect(node.querySelector('.locator')),actions=rect(node.querySelector('.top-actions'));
      const intersects=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
      return {x:controls.left-bounds.left,y:controls.top-bounds.top,w:controls.width,h:controls.height,
        centered:Math.abs(controls.left+controls.width/2-(bounds.left+bounds.width/2))<2,
        clear:!intersects(controls,crumb)&&!intersects(controls,actions)&&!intersects(crumb,actions)};
    });
    for(const [width,height] of [[2048,1124],[1024,840],[900,850],[850,850],[768,850],[480,320],[390,850]]){
      await page.setViewportSize({width,height});
      const musicPosition=await viewPosition();
      assert.ok(musicPosition.centered&&musicPosition.clear,'Music header pill fits at '+width+': '+JSON.stringify(musicPosition));
      if(screenshotDir&&width===2048)await page.screenshot({path:join(screenshotDir,'anime-header-music-2048.png'),animations:'disabled'});
      await tabs.getByRole('tab',{name:'Music',exact:true}).focus();
      await page.keyboard.press('ArrowRight');
      await page.waitForFunction(()=>document.activeElement?.id==='oto-tab-video');
      assert.deepEqual(await viewPosition(),musicPosition,'exact same header slot after opening Videos at '+width);
      assert.equal(await header.evaluate(node => getComputedStyle(node).borderBottomColor),
        'rgba(0, 0, 0, 0)', 'Videos header has no divider at '+width);
      const toolbar=hub.locator('.screening-toolbar');
      assert.equal(await toolbar.getByRole('searchbox',{name:'Search Videos'}).isVisible(),false);
      await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
      await toolbar.getByRole('searchbox',{name:'Search Videos'}).waitFor();
      assert.equal(await toolbar.getByRole('button',{name:'Search',exact:true}).count(),1);
      const shell=await toolbar.evaluate(node=>{
        const search=node.querySelector('.screening-search');
        const bound=search.getBoundingClientRect();
        const controls=[...search.querySelectorAll('input,button')].map(e=>e.getBoundingClientRect());
        const program=node.parentElement.querySelector('.program .headingline');
        const contains=(a,b)=>a.left<=b.left+.75&&b.right<=a.right+.75&&a.top<=b.top+.75&&b.bottom<=a.bottom+.75;
        return {single:controls.length===4&&controls.every(r=>contains(bound,r)),
          programSource:!!program?.querySelector('.provider-bar .dots-choice'),
          submitRadius:getComputedStyle(search.querySelector('[type=submit]')).borderRadius,
          shellWidth:bound.width,toolbarWidth:node.getBoundingClientRect().width};
      });
      assert.ok(shell.single&&shell.programSource&&shell.submitRadius==='50%','Search and source controls stay grouped at '+width+': '+JSON.stringify(shell));
      if(width===2048)assert.ok(shell.shellWidth<shell.toolbarWidth/2,'desktop search is compact, not a full row');
      if(screenshotDir&&(width===2048||width===390))await page.screenshot({path:join(screenshotDir,'anime-header-videos-'+width+'.png'),animations:'disabled'});
      await page.keyboard.press('Escape');
      await toolbar.getByRole('searchbox',{name:'Search Videos'}).waitFor({state:'hidden'});
      await tabs.getByRole('tab',{name:'Videos',exact:true}).focus();
      await page.keyboard.press('ArrowLeft');
      await page.waitForFunction(()=>document.activeElement?.id==='oto-tab-music');
    }
    await page.setViewportSize({width:2048,height:1124});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await tabs.getByRole('tab',{name:'Videos',exact:true}).click();
    const runningFilters=hub.getByRole('group',{name:'Video filters'});
    const marker=runningFilters.locator('.tsugi-selection-glide');
    const filterEnding=runningFilters.getByRole('button',{name:'Endings',exact:true});
    await marker.waitFor();
    assert.equal(await marker.evaluate(node=>{
      const css=getComputedStyle(node);
      const probe=document.createElement('span');
      probe.style.color='var(--tsugi-accent)';
      node.parentElement.append(probe);
      const accent=getComputedStyle(probe).color;
      probe.remove();
      return css.borderColor===accent&&css.borderWidth==='1px'&&parseFloat(css.height)>30;
    }),true,'Running order uses the shared all-edge selection rim');
    const idleFill=await filterEnding.evaluate(el=>getComputedStyle(el).backgroundColor);
    await filterEnding.hover();
    await page.waitForFunction(idle=>getComputedStyle([...document.querySelectorAll('.program .filter')].find(el=>el.textContent==='Endings')).backgroundColor!==idle,idleFill);
    const glide=await page.context().newCDPSession(page);
    try{
      await glide.send('Animation.enable');
      await glide.send('Animation.setPlaybackRate',{playbackRate:.1});
      await filterEnding.click();
      assert.equal(await filterEnding.getAttribute('aria-pressed'),'true');
      await page.waitForFunction(()=>{
        const host=document.querySelector('.program .filters'),marker=host?.querySelector('.tsugi-selection-glide');
        return !!marker&&marker.getAnimations().some(animation=>animation.transitionProperty==='transform'&&animation.playState==='running');
      });
    }finally{
      await glide.send('Animation.setPlaybackRate',{playbackRate:1});
      await glide.detach();
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await filterEnding.focus();
    await page.keyboard.press('Home');
    await page.waitForFunction(()=>{
      const all=document.activeElement,marker=document.querySelector('.program .tsugi-selection-glide');
      return all?.textContent==='All'&&all.getAttribute('aria-pressed')==='true'&&!!marker&&
        marker.getAnimations().length===0&&Math.abs(marker.getBoundingClientRect().left-all.getBoundingClientRect().left-1)<=1;
    });
    await page.emulateMedia({reducedMotion:'no-preference'});
    await filterEnding.hover();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-running-order-hover.png'),animations:'disabled'});
  }finally{await page.close();}
}

export async function verifyAnimeTvVersionBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'no-preference' });
  page.setDefaultTimeout(13_000);
  const title = 'Exact Fixture Opening', artist = 'Fixture Performer', series = 'Fixture Season';
  const uid = 'Opening1-FixtureSeason', stem = 'FixtureSeason-OP01';
  const videoUrl = 'https://openings.moe/video/' + stem + '.mp4', audioUrl = 'https://a.animethemes.moe/Fixture-OP1.ogg';
  const clip = { uid, source: series, song: { title, artist }, type: 'OP', file: stem, mime: ['video/mp4'], path: 'video' };
  const ending = { ...clip, uid: 'Ending1-FixtureSeason', type: 'ED', song: { ...clip.song, title: 'Fixture Ending' } };
  const catalogue = { anime: [{ id: 8, slug: 'fixture_season', name: series, year: 2026,
    animethemes: [{ id: 1, slug: 'OP1', type: 'OP', sequence: 1, song: { title, artists: [{ name: artist }] },
      animethemeentries: [{ version: 1, videos: [{ audio: { link: audioUrl } }] }] }] }],
    meta: { last_page: 1 } };
  const graphql = { data: { search: { anime: { data: [{ id: 8, slug: 'fixture_season', title: { romaji: series },
    themes: [{ id: 1, slug: 'OP1', type: 'OP', sequence: 1, group: null,
      song: { title: { romaji: title }, staff: [{ role: 'Performance', artist: { name: { main: artist } } }] },
      entries: [{ version: 1, spoiler: false, nsfw: false, videos: { nodes: [{ audio: { link: audioUrl } }] } }],
    }] }] } } } };
  let apiFails = true, mediaFails = false;
  const calls = [];
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');
      const originalSend=window.aiostreamsApp.send.bind(window.aiostreamsApp);
      window.aiostreamsApp.send=message=>{
        if(message.type==='fullscreen'){(window.__readerFixture.fullscreenMessages??=[]).push(message.value);return;}
        originalSend(message);
      };
    ` });
    await page.route('**/*', route => {
      const url = new URL(route.request().url()), headers = { 'access-control-allow-origin': '*' };
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'api.animethemes.moe') return route.fulfill({ headers, json: catalogue });
      if (url.hostname === 'rs.animethemes.moe' && url.pathname === '/graphql') {
        calls.push('animethemes');
        assert.equal(route.request().method(), 'POST');
        assert.deepEqual(route.request().postDataJSON().variables, { title: series });
        return apiFails ? route.fulfill({ status: 503, headers }) : route.fulfill({ headers, json: graphql });
      }
      if (url.pathname === '/api/list.php' && url.hostname === 'openings.moe') {
        calls.push('openings-list');
        return route.fulfill({ headers, json: [clip, ending] });
      }
      if (url.pathname === '/api/details.php' && url.hostname === 'openings.moe') {
        calls.push('openings-detail');
        assert.equal(url.searchParams.get('uid'), uid);
        assert.equal(url.searchParams.get('strict'), '1');
        return route.fulfill({ headers, json: { data: clip } });
      }
      if (url.href === videoUrl) {
        calls.push('video');
        return route.fulfill({ contentType: 'video/mp4', body: mp4 });
      }
      if (url.href === audioUrl) {
        calls.push('audio');
        return mediaFails ? route.fulfill({ status: 503, headers }) : route.fulfill({ contentType: 'audio/ogg', body: ogg });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const hub=music.getByRole('region',{name:'Anime Music',exact:true});
    const tabs=hub.getByRole('tablist');
    const emptyDiscover=music.getByRole('region',{name:'Featured music',exact:true});
    await emptyDiscover.getByRole('heading',{name:'Start listening',exact:true}).waitFor();
    assert.equal(await emptyDiscover.getByRole('button',{name:'Connect a music source',exact:true}).isEnabled(),true);
    assert.equal(await emptyDiscover.locator('.oto-discover-hero-art').count(),0,'unconnected Discover stays actionable and does not animate fake art');

    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click();
    const row=hub.getByRole('listitem').filter({hasText:title});
    await row.getByRole('button',{name:new RegExp(title)}).first().click();
    assert.deepEqual(calls,[],'browsing and selecting a theme never resolves media');
    apiFails=false;
    await hub.getByRole('button',{name:'Play theme audio',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.oto-anime-music audio')?.currentTime>.15);
    assert.deepEqual(calls.slice(0,2),['animethemes','audio']);
    const saveButton=hub.locator('.deck .icon-button');
    await saveButton.click();assert.equal(await saveButton.getAttribute('aria-pressed'),'true');
    await hub.getByRole('button',{name:'Find video',exact:true}).click();
    await tabs.getByRole('tab',{name:'Videos',exact:true}).waitFor();
    assert.equal(await tabs.getByRole('tab',{name:'Videos',exact:true}).getAttribute('aria-selected'),'true');
    const player=hub.locator('.screening');
    await player.getByRole('button',{name:'Play clip',exact:true}).waitFor();
    assert.equal(await hub.locator('audio').count(),0,'Videos unmounts the audio desk');
    await player.getByRole('button',{name:'Play clip',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.oto-anime-music video')?.currentTime>.15);
    for (const [width,height] of [[2560,1405],[2048,1124],[1920,850]]) {
      await page.setViewportSize({width,height});
      const bounds=await player.evaluate(node=>{
        const stage=node.querySelector('.stage'),video=stage.querySelector('video');
        const panel=node.getBoundingClientRect(),frame=stage.getBoundingClientRect(),picture=video.getBoundingClientRect();
        const queue=node.parentElement.querySelector('.program')?.getBoundingClientRect();
        const css=getComputedStyle(video);
        return {stageFillsPanel:Math.abs(frame.width-node.clientWidth)<=1,
          videoFillsStage:Math.abs(frame.width-picture.width)<=1&&Math.abs(frame.height-picture.height)<=1,
          position:css.objectPosition,fit:css.objectFit,frameHeight:frame.height,
          separate:!!queue&&queue.left-panel.right>=15,
          cleanFrame:!stage.querySelector('.stage-label'),
          captionBelow:node.querySelector('.screening-credit-kicker').getBoundingClientRect().top>frame.bottom};
      });
      assert.ok(bounds.stageFillsPanel&&bounds.videoFillsStage&&bounds.separate&&bounds.cleanFrame&&bounds.captionBelow,
        'Wide-screen video stays centered inside its full-width stage, separate from the running order: '+JSON.stringify(bounds));
      assert.equal(bounds.position,'50% 50%');
      assert.equal(bounds.fit,'contain','do not crop or stretch the actual opening');
      if(width===2560)assert.ok(bounds.frameHeight>=685,'use more of the available vertical space on a large desktop');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`anime-screening-playing-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    assert.ok(calls.includes('openings-detail'),'audio-only AnimeThemes result falls back to video, never audio in Videos');
    const link=player.getByRole('link',{name:'Open source · Openings.moe',exact:true});
    assert.equal(await link.getAttribute('href'),'https://openings.moe/?uid='+uid+'&strict=1');
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-recent-music-v1')??'[]').length),0);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const mute=player.getByRole('button',{name:'Mute video',exact:true});
    await mute.hover();
    await mute.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
    assert.notEqual(await mute.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
    const cdp=await page.context().newCDPSession(page);
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate',{playbackRate:.1});
    await player.getByRole('button',{name:'Mute video',exact:true}).click();
    assert.equal(await player.locator('video').evaluate(video=>video.muted),true);
    const glyph=player.getByRole('button',{name:'Unmute video',exact:true}).locator('.oto-cinematic-switch-glyph');
    assert.equal(await glyph.getAttribute('data-engaged'),'true');
    assert.equal(await glyph.locator('svg').count(),2,'glyph transitions without replacing the button or its accessible label');
    try{
      await page.waitForFunction(()=>{
        const el=document.querySelector('.screening button[aria-label="Unmute video"] .oto-cinematic-switch-glyph > span:last-child');
        const alpha=Number(el&&getComputedStyle(el).opacity);
        return alpha>.02&&alpha<.98;
      });
    }finally{
      await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
      await cdp.detach();
    }

    await page.waitForFunction(()=>parseFloat(getComputedStyle(document.querySelector('.screening button[aria-label="Unmute video"] .oto-cinematic-switch-glyph > span:last-child')).opacity)>.95);
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.deepEqual(await glyph.locator('span').evaluateAll(nodes=>nodes.map(el=>[getComputedStyle(el).opacity,getComputedStyle(el).transform])),[['0','none'],['1','none']]);

    await player.getByRole('slider',{name:'Video volume',exact:true}).fill('0.39');
    assert.ok(await player.locator('video').evaluate(video=>Math.abs(video.volume-.39)<.01));
    await player.getByRole('button',{name:'Theater mode',exact:true}).click();
    assert.equal(await player.getByRole('button',{name:'Theater mode',exact:true}).getAttribute('aria-pressed'),'true');
    await player.getByRole('button',{name:'Theater mode',exact:true}).click();
    await player.getByRole('button',{name:'Enter fullscreen',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.screening')?.dataset.nativeFull==='true');
    assert.ok(await page.evaluate(()=>window.__readerFixture.fullscreenMessages.includes(true)));
    await page.keyboard.press('Escape');
    await player.getByRole('button',{name:'Enter fullscreen',exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>window.__readerFixture.fullscreenMessages.includes(false)));
    await player.getByRole('button',{name:'Save video',exact:true}).click();
    const videoFilter=hub.getByRole('group',{name:'Video filters'});
    await videoFilter.getByRole('button',{name:'Saved',exact:true}).click();
    assert.equal(await hub.getByRole('list',{name:'Theme videos',exact:true}).getByRole('listitem').count(),1);
    await hub.getByRole('button',{name:/Play through ·/}).click();
    await page.getByRole('menuitem',{name:'AnimeThemes',exact:true}).click();
    await player.getByRole('heading',{name:'No matching clip',exact:true}).waitFor();
    assert.equal(await player.locator('video,audio').count(),0);
    assert.equal(await hub.locator('select').count(),0);
    await player.getByRole('button',{name:'Try Openings.moe',exact:true}).click();
    await player.getByRole('button',{name:'Play clip',exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-screening-desktop.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:850});
    await page.waitForFunction(()=>{const el=document.querySelector('.screening');return el&&el.scrollWidth<=el.clientWidth+1;});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-screening-compact.png'),animations:'disabled'});
    const touch=await page.context().newCDPSession(page);
    await touch.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
    assert.ok(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches));
    const transportRects=await player.locator('.transport button').evaluateAll(nodes=>nodes.map(el=>{
      const r=el.getBoundingClientRect();return [r.x,r.y,r.width,r.height];
    }));
    assert.ok(transportRects.every((r,i)=>r[2]>=44&&r[3]>=44&&transportRects.every((s,j)=>
      i===j||r[0]+r[2]<=s[0]||s[0]+s[2]<=r[0]||r[1]+r[3]<=s[1]||s[1]+s[3]<=r[1]
    )),'coarse pointer video controls have independent 44px targets');
    await touch.send('Emulation.setTouchEmulationEnabled',{enabled:false});
    await touch.detach();

    await tabs.getByRole('tab',{name:'Music',exact:true}).click();
    assert.equal(await hub.locator('video').count(),0,'leaving Videos unmounts the clip');
    assert.equal(await saveButton.getAttribute('aria-pressed'),'true','video saving does not alter theme bookmarks');
    // Simulate a media-start failure on the primary route, not a metadata miss.
    mediaFails=true; await hub.getByRole('button',{name:'Play theme audio',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.oto-anime-music audio')?.src.includes('openings.moe'));
    assert.ok(calls.filter(call=>call==='audio').length>=2);
    console.log('PASS: inline TV audio and video; manual selection, strict fallback, real media clock, volume, theater/fullscreen, compact layout and separate saves.');
  } finally { await page.close(); }
  await verifySharedAnimeHeader({browser,origin,installDesktopFixture,screenshotDir});
  await verifyThemeVideoOwnership({browser,origin,installDesktopFixture,screenshotDir});
  console.log('PASS: Anime Music and Videos share the header in seven compact, desktop and wide layouts.');
}

export async function verifyAnimeThemeDiscoveryBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(13_000);
  const uid = 'Opening1-ShingekiNoKyojin(AttackOnTitan)';
  const untagged = { uid, source: 'Shingeki no Kyojin (Attack on Titan)' };
  const aot = { mal_id: 16498, title: 'Shingeki no Kyojin', title_english: 'Attack on Titan',
    theme: { openings: ['1: "Guren no Yumiya (紅蓮の弓矢)" by Linked Horizon', '2: "Jiyuu no Tsubasa" by Linked Horizon'], endings: [] } };
  const onePiece = { mal_id: 21, title: 'One Piece',
    theme: { openings: ['1: "We Are! (ウィーアー!)" by Hiroshi Kitadani (きただにひろし) (eps 1-47,1000)', '2: "Believe" by Folder5'], endings: [] } };
  const requests = [];
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');` });
    await page.route('**/*', route => {
      const url = new URL(route.request().url()), headers = { 'access-control-allow-origin': '*' };
      if (url.origin === origin) return route.continue();
      if (url.hostname === 'api.animethemes.moe' || url.hostname === 'rs.animethemes.moe') return route.fulfill({ status: 503, headers });
      if (url.hostname === 'api.tenrai.org') {
        if (url.pathname === '/v1/anime') {
          requests.push(url);
          const value = url.searchParams.get('theme_title') ?? url.searchParams.get('theme_artist') ?? url.searchParams.get('q');
          return route.fulfill({ headers, json: { data: [value === 'Attack on Titan' ? aot : onePiece] } });
        }
        if (url.pathname === '/v1/top/anime') return route.fulfill({ headers, json: { data: [] } });
        if (url.pathname === '/v1/anime/21/full') return route.fulfill({ headers, json: { data: onePiece } });
        if (url.pathname === '/v1/anime/16498/full') return route.fulfill({ headers, json: { data: aot } });
      }
      if (url.hostname === 'openings.moe') {
        if (url.pathname === '/api/list.php') return route.fulfill({ headers, json: [untagged] });
        if (url.pathname === '/api/details.php') {
          assert.equal(url.searchParams.get('uid'), uid);
          assert.equal(url.searchParams.get('strict'), '1');
          return route.fulfill({ headers, json: { data: { ...untagged, type: 'OP', file: 'ShingekiNoKyojin-OP01-NCOLD', mime: ['video/mp4'], path: 'video' } } });
        }
        if (url.pathname === '/video/ShingekiNoKyojin-OP01-NCOLD.mp4')
          return route.fulfill({ contentType: 'video/mp4', body: mp4 });
      }
      return route.abort();
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music=page.locator('[data-page="music"]');
    const hub=music.getByRole('region',{name:'Anime Music',exact:true});
    const tabs=hub.getByRole('tablist');
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click();
    const submit=hub.locator('form').getByRole('button',{name:'Search',exact:true});
    const choose=async name=>{await hub.getByRole('button',{name:/Search by ·/}).click();await page.getByRole('menuitem',{name,exact:true}).click();};
    const search=hub.getByRole('searchbox',{name:'Search Music'});
    const results=hub.getByRole('list',{name:'Theme songs',exact:true});
    await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
    await choose('Song');await search.fill('we are');
    assert.equal(requests.length,0,'typing does not send catalogue queries');
    await submit.click();
    await results.getByText('We Are! (ウィーアー!)',{exact:true}).waitFor();
    assert.equal(await results.getByRole('listitem').count(),1);
    assert.equal(requests[0].searchParams.get('theme_title'),'we are');
    const more=results.getByRole('button',{name:'More actions for We Are! (ウィーアー!)'});
    await more.click();await page.getByRole('menuitem',{name:'Find video',exact:true}).click();
    const player=hub.locator('.screening');
    await hub.getByRole('button',{name:/Play through ·/}).click();
    await page.getByRole('menuitem',{name:'Openings.moe',exact:true}).click();
    await player.getByRole('heading',{name:'No matching clip on Openings.moe',exact:true}).waitFor();
    assert.equal(await player.getByRole('link',{name:'Official upload',exact:true}).getAttribute('href'),'https://www.youtube.com/watch?v=YoeP9w5UIlg');
    assert.equal(await player.locator('video,audio,iframe').count(),0,'publisher link does not override a forced source');
    const regular=new URL(await player.getByRole('link',{name:'Search YouTube',exact:true}).getAttribute('href'));
    assert.equal(regular.origin,'https://www.youtube.com');
    assert.match(regular.searchParams.get('search_query'),/One Piece We Are!/);
    await hub.getByRole('button',{name:/Play through ·/}).click();
    await page.getByRole('menuitem',{name:'YouTube',exact:true}).click();
    await player.getByRole('heading',{name:'Watch on YouTube',exact:true}).waitFor();
    assert.equal(await player.locator('video,audio,iframe').count(),0,'regular YouTube is an explicit link, never an autoplay embed');
    await hub.getByRole('button',{name:/Play through ·/}).click();
    await page.getByRole('menuitem',{name:'Openings.moe',exact:true}).click();
    const videoSearch=hub.getByRole('searchbox',{name:'Search Videos'});
    await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
    await videoSearch.fill('guren no yumiya');await submit.click();
    await player.getByRole('button',{name:'Play clip',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('.screening video')?.currentTime>.15);
    await player.getByText(/Matched by series and theme number/).waitFor();
    await tabs.getByRole('tab',{name:'Music',exact:true}).click();
    await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
    assert.equal(await search.inputValue(),'we are','search input state is independent of Videos');
    await choose('Artist');await search.fill('Hiroshi Kitadani');
    const artistLookup=page.waitForRequest(request=>new URL(request.url()).searchParams.get('theme_artist')==='Hiroshi Kitadani');
    await submit.click();await artistLookup;
    await results.getByText('We Are! (ウィーアー!)',{exact:true}).waitFor();
    assert.ok(requests.some(url=>url.searchParams.get('theme_artist')==='Hiroshi Kitadani'));
    await page.setViewportSize({width:390,height:850});
    assert.ok(await hub.evaluate(el=>el.scrollWidth<=el.clientWidth+1));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-theme-discovery-compact.png'),animations:'disabled'});
    console.log('PASS: song and artist discovery, forced source without publisher substitution, independent search and untagged AoT playback.');
  } finally { await page.close(); }
}

export async function verifyThemeVideoOwnership({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const title='Guren no Yumiya',uid='Opening1-ShingekiNoKyojin(AttackOnTitan)';
  const credit={uid,source:'Shingeki no Kyojin (Attack on Titan)'};
  const source='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${source}',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='openings.moe'){
        if(url.pathname==='/api/list.php')return route.fulfill({headers,json:[credit]});
        if(url.pathname==='/api/details.php'&&url.searchParams.get('uid')===uid)return route.fulfill({headers,json:{data:{...credit,type:'OP',file:'Fixture-OP01',mime:['video/mp4'],path:'video'}}});
        if(url.pathname==='/video/Fixture-OP01.mp4')return route.fulfill({contentType:'video/mp4',body:mp4});
      }
      if(url.hostname==='s4.anilist.co')return route.fulfill({contentType:'image/gif',body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64')});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]'),hub=music.locator('[data-ui="anime-music"]');
    const mini=music.getByRole('region',{name:'Music player',exact:true});
    const feature=music.getByRole('region',{name:'Featured music',exact:true});
    const video=hub.getByRole('figure',{name:'Theme video player',exact:true});
    const tabs=hub.getByRole('tablist');
    const native=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load'||msg.type==='music-audio-control'));
    await feature.getByRole('button',{name:'Feature Native fixture track',exact:true}).click();
    await feature.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const [audio]= (await native()).filter(msg=>msg.type==='music-audio-load');
    assert.ok(audio?.request);
    const audioTitle=await mini.locator('.tsugi-mini-title').textContent();
    const onlyAudioLoad=async()=>assert.deepEqual((await native()).filter(msg=>msg.type==='music-audio-load').map(msg=>msg.request),[audio.request]);
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click();
    await tabs.getByRole('tab',{name:'Videos',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const program=hub.getByRole('complementary',{name:'Running order',exact:true});
    await program.getByRole('button',{name:/Play through ·/}).click();
    await page.getByRole('menuitem',{name:'Openings.moe',exact:true}).click();
    const row=program.getByRole('listitem').filter({hasText:title}).first();
    await row.locator('.row').click();
    await video.getByRole('button',{name:'Play clip',exact:true}).waitFor();
    await row.locator('.program-duration').filter({hasText:'00:03'}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'theme-ownership-idle.png'),animations:'disabled'});
    const playVideo=async()=>{
      await video.locator('video').evaluate(el=>{el.loop=true;});
      await video.getByRole('button',{name:'Play video',exact:true}).click();
      await video.getByRole('button',{name:'Pause video',exact:true}).waitFor();
      await mini.waitFor({state:'hidden'});
    };
    await playVideo();
    assert.ok((await native()).some(msg=>msg.request===audio.request&&msg.action==='pause'&&msg.value===1));
    await onlyAudioLoad();
    const palette=page.getByRole('dialog',{name:'My Library',exact:true});
    await video.focus();
    for(const shortcut of ['Control+k','Meta+k']){
      await page.keyboard.press(shortcut);
      await palette.waitFor();
      assert.equal(await video.locator('video').evaluate(el=>el.paused),false,shortcut+' opens search without changing video playback');
      await page.keyboard.press('Escape');
      await palette.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.matches('.screening'));
    }
    await page.keyboard.press('k');
    await video.getByRole('button',{name:'Play video',exact:true}).waitFor();
    assert.equal(await video.locator('video').evaluate(el=>el.paused),true,'bare K pauses the screen without opening search');
    await page.keyboard.press('Space');
    await video.getByRole('button',{name:'Pause video',exact:true}).waitFor();
    assert.equal(await video.locator('video').evaluate(el=>el.paused),false,'bare Space resumes the screen');
    await page.keyboard.press('k');
    await video.getByRole('button',{name:'Play video',exact:true}).waitFor();
    await mini.waitFor({state:'hidden'});
    await video.getByRole('button',{name:'Stop video',exact:true}).waitFor();
    for(const width of [1440,768,480]){
      await page.setViewportSize({width,height:940});
      const geometry=await row.evaluate(el=>{
        const main=el.querySelector('.row').getBoundingClientRect(),more=el.querySelector('.row-menu-trigger').getBoundingClientRect();
        const credit=el.querySelector('.program-credit').getBoundingClientRect(),meta=el.querySelector('.program-meta').getBoundingClientRect();
        return {height:Math.round(main.height),menuHeight:Math.round(more.height),menuWidth:Math.round(more.width),
          inside:main.left>=0&&main.right<=more.left+.75&&more.right<=innerWidth+.75&&credit.right<=meta.left+.75};
      });
      assert.deepEqual(geometry,{height:50,menuHeight:44,menuWidth:44,inside:true},'running order columns at '+width);
      if(screenshotDir){
        await program.scrollIntoViewIfNeeded();
        await page.screenshot({path:join(screenshotDir,'theme-ownership-paused-'+width+'.png'),animations:'disabled'});
      }
    }
    await video.getByRole('button',{name:'Stop video',exact:true}).click();
    await mini.getByRole('button',{name:'Play',exact:true}).waitFor();
    assert.equal(await mini.locator('.tsugi-mini-title').textContent(),audioTitle);
    await onlyAudioLoad();
    await mini.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    assert.ok((await native()).some(msg=>msg.request===audio.request&&msg.action==='pause'&&msg.value===0));
    await playVideo();
    await tabs.getByRole('tab',{name:'Music',exact:true}).click();
    await mini.getByRole('button',{name:'Play',exact:true}).waitFor();
    assert.equal(await hub.locator('video').count(),0);
    assert.equal(await mini.locator('.tsugi-mini-title').textContent(),audioTitle);
    await onlyAudioLoad();
    console.log('PASS: Theme Videos releases the unchanged paused audio queue on Stop/leave without playback overlap or a second load; Running order geometry fits 1440/768/480.');
  }finally{await page.close();}
}
