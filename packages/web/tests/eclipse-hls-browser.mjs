// Real browser MSE playback using an original generated AAC tone. No provider
// account, real music, private addon URL or external network request is used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { gunzipSync } from 'node:zlib';
import { createHash } from 'node:crypto';

function fixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('music'));
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi-matrix-mode-v1', JSON.stringify('off'));
  localStorage.setItem('tsugi-player-visuals-v1', JSON.stringify({seekMotion:false,mascot:'off'}));
  const requests = window.__eclipseHlsFixture = [];
  const original = window.fetch;
  window.fetch = function(input, init) {
    if (input instanceof Request && input.url.startsWith('https://tsugi-hls.example/')) {
      requests.push({path:new URL(input.url).pathname, credentials:input.credentials, redirect:input.redirect, referrerPolicy:input.referrerPolicy});
    }
    return original.call(this, input, init);
  };
}

export async function verifyEclipseHlsBrowser({browser,origin,installDesktopFixture}) {
  const page = await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB'});
  page.setDefaultTimeout(40_000);
  const errors = [], requests = [];
  const addon = 'https://tsugi-hls-addon.example', media = 'https://tsugi-hls.example';
  const tracks = [
    {id:'one',title:'HLS first fixture',artist:'Tsugi',duration:12},
    {id:'two',title:'HLS second fixture',artist:'Tsugi',duration:12},
    {id:'unsafe',title:'HLS unsafe fixture',artist:'Tsugi',duration:12},
    {id:'denied',title:'HLS denied fixture',artist:'Tsugi',duration:12},
  ];
  try {
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+fixture.toString()+')();'});
    // Original 1-second 440Hz tone padded to 12 seconds, mono AAC/44.1kHz
    // generated offline with FFmpeg (lavfi sine, apad=whole_dur=12, AAC 16k,
    // MPEG-TS). Keep CI independent of installed media tools or the network.
    const tone = gunzipSync(readFileSync(new URL('./fixtures/eclipse-hls-tone.ts.gz',import.meta.url)));
    assert.equal(createHash('sha256').update(tone).digest('hex'),'fa54492ed7d6b3ace5d60116ff46347a05314e228f3fbd5daf9d51eeebe8be5d');
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      const headers={'access-control-allow-origin':'*','cache-control':'no-store'};
      if(url.origin===addon){
        if(url.pathname==='/manifest.json')return route.fulfill({headers,json:{id:'tsugi.hls-fixture',name:'HLS fixture',version:'1',resources:['search','stream']}});
        if(url.pathname==='/search')return route.fulfill({headers,json:{tracks}});
        if(url.pathname.startsWith('/stream/'))return route.fulfill({headers,json:{url:media+'/'+url.pathname.split('/').at(-1)+'.m3u8',manifest:'hls',format:'aac'}});
      }
      if(url.origin===media){
        requests.push(url.pathname);
        if(url.pathname==='/denied.m3u8')return route.fulfill({headers,status:403});
        if(url.pathname.endsWith('.m3u8')){
          const segment=url.pathname==='/unsafe.m3u8'?'https://tsugi-hls-outside.example/tone.ts':url.pathname.replace('.m3u8','.ts').slice(1);
          return route.fulfill({headers,contentType:'application/vnd.apple.mpegurl',body:'#EXTM3U\n#EXT-X-VERSION:3\n#EXT-X-TARGETDURATION:12\n#EXT-X-MEDIA-SEQUENCE:0\n#EXTINF:12.0,\n'+segment+'\n#EXT-X-ENDLIST\n'});
        }
        if(url.pathname==='/one.ts'||url.pathname==='/two.ts')return route.fulfill({headers,contentType:'video/mp2t',body:tone});
      }
      if(url.origin==='https://tsugi-hls-outside.example')requests.push('outside');
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    if (!(await page.evaluate(()=>typeof MediaSource!=='undefined'&&MediaSource.isTypeSupported('audio/mp4; codecs="mp4a.40.2"')))) {
      console.log('SKIP: integrated HLS AAC playback requires a Chromium build with AAC Media Source support; native WebView2 acceptance remains open.');
      return;
    }
    const music=page.locator('[data-page="music"]');
    await music.waitFor({state:'visible'});
    await music.getByRole('button',{name:'Music sources',exact:true}).click();
    const settings=music.getByRole('dialog',{name:'Music sources',exact:true});
    await settings.getByRole('textbox',{name:'Eclipse addon manifest URL'}).fill(addon+'/manifest.json');
    await settings.getByRole('button',{name:'Connect',exact:true}).click();
    await settings.waitFor({state:'hidden'});
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill('fixture');
    await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
    const row=title=>music.locator('[data-ui="music-track-row"]').filter({hasText:title});
    const audio=page.locator('[data-ui="tsugi-audio-engine"]');
    const play=async title=>{
      const previous=await audio.count()?await audio.getAttribute('data-audio-request'):null;
      await row(title).click();
      await page.waitForFunction(old=>{
        const el=document.querySelector('[data-ui="tsugi-audio-engine"]');
        return el?.dataset.audioMode==='hls'&&el.dataset.audioRequest!==old&&!el.paused&&el.currentTime>.1&&!el.error;
      },previous);
      assert.equal(await audio.evaluate(el=>el.currentSrc.startsWith('https://tsugi-hls.example/')),false,'manifest is never loaded as an ordinary audio src');
    };
    await play('HLS first fixture');
    assert.ok(requests.includes('/one.m3u8')&&requests.includes('/one.ts'));
    await music.getByRole('region',{name:'Music player',exact:true}).getByRole('button',{name:'Pause',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    await music.getByRole('region',{name:'Music player',exact:true}).getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused===false);
    await play('HLS second fixture');
    assert.ok(requests.includes('/two.m3u8')&&requests.includes('/two.ts'));
    await row('HLS unsafe fixture').click();
    await music.getByText('The addon HLS stream could not be played. Check its availability and desktop compatibility.',{exact:true}).first().waitFor();
    assert.equal(requests.includes('outside'),false,'a foreign segment is not requested');
    const deniedRequest=page.waitForRequest(request=>request.url()===media+'/denied.m3u8');
    await row('HLS denied fixture').click();
    await deniedRequest;
    await music.getByText('The addon HLS stream could not be played. Check its availability and desktop compatibility.',{exact:true}).first().waitFor();
    assert.equal(requests.filter(path=>path==='/denied.m3u8').length,1,'provider refusal is not automatically retried');
    const observed=await page.evaluate(()=>window.__eclipseHlsFixture);
    assert.ok(observed.length>=4&&observed.every(r=>r.credentials==='omit'&&r.redirect==='error'&&r.referrerPolicy==='no-referrer'));
    assert.deepEqual(errors,[]);
    console.log('PASS: real addon HLS audio, pause/resume, replacement, same-origin segments, no credentials or refusal retry.');
  }finally{await page.close();}
}
