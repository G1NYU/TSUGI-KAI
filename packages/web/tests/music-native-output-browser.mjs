import assert from 'node:assert/strict';
import { join } from 'node:path';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

export async function verifyNativeMusicOutputBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(15_000);
  const title='Native fixture track';
  const exactOutput='wasapi/{12345678-9abc-4def-8123-456789abcdef}';
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${function setup(output) {
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([
        {id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'},
      ]));
      localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify([{
        id:'gapless-fixture',name:'Compatible recordings',tracks:[
          {id:'abcdefghijk',sourceId:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',title:'Gapless opener',artist:'Fixture artist'},
          {id:'lmnopqrstuv',sourceId:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',title:'Gapless next track',artist:'Fixture artist'},
        ],
      }]));
      const bridge=window.aiostreamsApp;
      const listeners=new Set();
      const send=bridge.send.bind(bridge);
      const subscribe=bridge.subscribe.bind(bridge);
      bridge.nativeMusicOutputs=true;
      bridge.nativeMusicGapless=true;
      bridge.subscribe=listener=>{
        const stop=subscribe(listener);
        listeners.add(listener);
        return ()=>{listeners.delete(listener);stop();};
      };
      const emit=message=>queueMicrotask(()=>listeners.forEach(listener=>listener(message)));
      const fixture=window.__exactMusic={controls:[],prefetch:[]};
      bridge.send=message=>{
        if(message.type==='music-audio-outputs') {
          return emit({type:message.type,request:message.request,devices:[{id:output,label:'Fixture USB Audio'}],error:null});
        }
        if(message.type==='music-audio-prefetch') fixture.prefetch.push(message);
        if(message.type==='music-audio-control') {
          fixture.controls.push(message);
          if(message.action==='stop-fade') {
            return emit({type:'music-audio-state',request:message.request,status:'stopped',position:0,duration:180,error:null});
          }
        }
        send(message);
      };
      fixture.position=(request,position)=>emit({type:'music-audio-state',request,status:'playing',position,duration:180,error:null});
      fixture.transition=(request,epoch)=>emit({type:'music-audio-gapless-transition',request,epoch});
      fixture.unplug=()=>{
        const request=window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').at(-1)?.request;
        emit({type:'music-audio-state',request,status:'output-unavailable',position:34,duration:180,error:null});
      };
    }.toString()})(${JSON.stringify(exactOutput)});`});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const settings=music.getByRole('dialog',{name:'Music settings',exact:true});
    const nav=music.getByRole('navigation',{name:'Music tools'});
    const open=()=>nav.getByRole('button',{name:'Music settings',exact:true}).click();
    const close=()=>settings.getByRole('button',{name:'Close',exact:true}).click();
    const native=settings.getByRole('region',{name:'Native audio playback',exact:true});
    const device=native.getByRole('combobox',{name:'Windows output device',exact:true});
    await open();
    await device.waitFor();
    assert.equal(await device.getAttribute('data-value'),'system');
    await choosePlayerSetting(device,exactOutput);
    const mode=native.getByRole('combobox',{name:'Windows output mode',exact:true});
    assert.equal(await mode.getAttribute('data-value'),'wasapi-shared');
    await choosePlayerSetting(mode,'wasapi-exclusive');
    for(const [width,height] of [[2560,1440],[440,850]]){
      await page.setViewportSize({width,height});
      await device.scrollIntoViewIfNeeded();
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,'music-native-output-'+width+'.png'),animations:'disabled'});
      const layout=await native.evaluate(section=>({panel:section.getBoundingClientRect().right,viewport:innerWidth,scroll:section.scrollWidth,client:section.clientWidth}));
      assert.ok(layout.panel<=layout.viewport+1&&layout.scroll<=layout.client+1,`Native output fits at ${width}`);
    }
    await page.setViewportSize({width:1280,height:900});
    await close();
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('textbox',{name:'Search music',exact:true}).fill(title);
    await music.getByRole('button',{name:'Search',exact:true}).last().click();
    const result=music.locator('[data-ui="music-track-row"]').filter({hasText:title});
    const source=page.getByRole('listbox').getByRole('option',{name:'YouTube Music',exact:true});
    await result.or(source).first().waitFor();
    if (await source.isVisible()) await source.click();
    await result.click();
    const loads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load'));
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-load'));
    assert.deepEqual((await loads()).at(-1).output,{mode:'wasapi-exclusive',device:exactOutput});
    await page.evaluate(()=>window.__exactMusic.unplug());
    await music.getByText('Windows couldn’t use the selected output. Reconnect it or choose another device, then press Play.',{exact:true}).first().waitFor();
    assert.equal((await loads()).length,1,'unplug does not attempt another output or re-play');
    await open();
    await choosePlayerSetting(device,'system');
    await close();
    assert.equal((await loads()).length,1,'selecting default after unplug never surprise-resumes');
    const transport=music.locator('[data-transport-action="toggle"]').first();
    await transport.click();
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===2);
    const second=(await loads()).at(-1);
    assert.deepEqual(second.output,{mode:'default'});
    await page.waitForFunction(request=>window.__exactMusic.controls.some(m=>m.request===request&&m.action==='seek'&&m.value===34),second.request);
    const queue=music.locator('[data-ui="mini-queue"]');
    await queue.locator('summary').click();
    await queue.getByRole('button',{name:'Stop playback',exact:true}).click();
    await page.waitForFunction(request=>window.__exactMusic.controls.some(m=>m.request===request&&m.action==='stop-fade'),second.request);
    await music.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.equal((await loads()).length,2,'Stop does not auto-advance');
    await queue.locator('summary').click();
    await open();
    await native.getByRole('checkbox',{name:'Gapless native playback',exact:true}).check();
    await close();
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Library',exact:true}).click();
    await music.locator('.tsugi-library-overview').getByRole('button',{name:/Compatible recordings/}).first().click();
    await music.getByRole('button',{name:'Play all',exact:true}).click();
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length===3);
    const gapless=(await loads()).at(-1).request;
    await page.evaluate(request=>window.__exactMusic.position(request,5),gapless);
    await page.waitForFunction(request=>window.__exactMusic.prefetch.some(m=>m.request===request&&m.gaplessEpoch>0),gapless);
    const offer=await page.evaluate(request=>window.__exactMusic.prefetch.filter(m=>m.request===request&&m.gaplessEpoch>0).at(-1),gapless);
    assert.ok(offer.url.endsWith('v=lmnopqrstuv'));
    await page.evaluate(({request,gaplessEpoch})=>window.__exactMusic.transition(request,gaplessEpoch),offer);
    await music.locator('.tsugi-mini-title').filter({hasText:'Gapless next track'}).waitFor();
    assert.equal((await loads()).length,3,'a gapless handoff never loads a second decoder from the renderer');
    console.log('PASS: the accepted gapless epoch advances the real queue without a second renderer load.');
    console.log('PASS: exact WASAPI bridge routing, fail-closed output loss, explicit resume at 34 seconds, and Stop without auto-advance.');
  } finally { await page.close(); }
}
