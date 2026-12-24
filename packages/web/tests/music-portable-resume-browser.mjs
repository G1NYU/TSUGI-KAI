import assert from 'node:assert/strict';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

/** Isolated temporary browser profile; OPFS files never touch the user's library. */
export async function verifyMusicPortableResumeBrowser({ browser, origin, installDesktopFixture }) {
  const page = await browser.newPage({ viewport:{width:1440,height:950}, locale:'en-GB', acceptDownloads:true });
  page.setDefaultTimeout(25000);
  try {
    const fixtureOrigin='http://aiostreams.localhost';
    await page.route('**/*', async route=>{
      const url=route.request().url();
      if (!url.startsWith(fixtureOrigin+'/')) return route.abort();
      const response=await route.fetch({url:origin+url.slice(fixtureOrigin.length)});
      return route.fulfill({response});
    });
    await page.addInitScript({ content:`(${installDesktopFixture.toString()})();(${function setup() {
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','false');
      const bridge=window.aiostreamsApp;
      bridge.musicFloating=true;
      bridge.musicTaskbar=true;
      const send=bridge.send.bind(bridge);
      bridge.send=message=>{
        if(message.type==='music-taskbar-state') {
          window.__taskbarMusic=message.state;
          return;
        }
        send(message);
      };
      window.__sinkChanges = [];
      navigator.mediaDevices.enumerateDevices = async () => window.__sinkLost ? [] : [
        {kind:'audiooutput',deviceId:'fixture-headphones',label:'Fixture headphones'},
      ];
      HTMLMediaElement.prototype.setSinkId = async id => {
        window.__sinkChanges.push(id);
        if (window.__sinkLost) throw new DOMException('Unavailable','NotFoundError');
      };
      window.showDirectoryPicker = async () => {
        const root = await navigator.storage.getDirectory();
        const folder = await root.getDirectoryHandle('Portable fixture', {create:true});
        const recordings = await folder.getDirectoryHandle('Recordings', {create:true});
        for (const [name, seconds] of [['Long set.wav', 1260], ['Ordinary song.wav', 5]]) {
          const samples=seconds*8000;
          const wav=new Uint8Array(44+samples);
          const header=new DataView(wav.buffer);
          for (const [at, text] of [[0,'RIFF'],[8,'WAVE'],[12,'fmt '],[36,'data']]) {
            for(let i=0;i<text.length;i++) wav[at+i]=text.charCodeAt(i);
          }
          header.setUint32(4,wav.length-8,true); header.setUint32(16,16,true);
          header.setUint16(20,1,true); header.setUint16(22,1,true);
          header.setUint32(24,8000,true); header.setUint32(28,8000,true);
          header.setUint16(32,1,true); header.setUint16(34,8,true);
          header.setUint32(40,samples,true);
          for(let i=44;i<wav.length;i++) wav[i]=128+Math.round(10*Math.sin(i/9));
          const writer=await (await recordings.getFileHandle(name,{create:true})).createWritable();
          await writer.write(wav); await writer.close();
        }
        return folder;
      };
    }.toString()})();` });
    await page.goto(fixtureOrigin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const library=music.locator('[data-ui="tsugi-library"]');
    await music.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Local music',exact:true}).click();
    await library.getByRole('button',{name:'Choose folder',exact:true}).first().click();
    const row=(title)=>library.locator('.tsugi-collection-row').filter({hasText:title}).first();
    await row('Long set').waitFor();
    await library.getByRole('button',{name:'Import playlist',exact:true}).click();
    const dialog=page.getByRole('dialog',{name:'Import playlist',exact:true});
    await dialog.getByLabel('Match M3U/M3U8 paths relative to my remembered music folder').waitFor();
    await dialog.locator('input[type=file]').setInputFiles({name:'Portable recordings.m3u8',mimeType:'audio/x-mpegurl',
      buffer:Buffer.from('#EXTM3U\nRecordings/Long set.wav\nhttps://not-opened.invalid/secret.mp3\nRecordings/Ordinary song.wav\n')});
    await library.getByRole('heading',{name:'Portable recordings',exact:true}).waitFor();
    assert.equal(await library.locator('.tsugi-collection-row').count(),2);
    await page.setViewportSize({width:440,height:900});
    const exportButton=library.getByRole('button',{name:'Export relative M3U8',exact:true});
    const [download]=await Promise.all([page.waitForEvent('download'),exportButton.click()]);
    let portable='';
    for await (const chunk of await download.createReadStream()) portable+=chunk.toString();
    assert.equal(download.suggestedFilename(),'Portable recordings.m3u8');
    assert.match(portable,/\.\/Recordings\/Long set\.wav/);
    assert.doesNotMatch(portable,/https:|secret\.mp3|folder:/);
    await page.setViewportSize({width:1440,height:950});

    const media=page.locator('[data-ui="tsugi-audio-engine"]');
    const activate=(title)=>row(title).locator('.tsugi-collection-play').click();
    const state=()=>media.evaluate(a=>({request:a.dataset.audioRequest,position:a.currentTime}));
    const waitForPlayback=(min, max, prior)=>page.waitForFunction(({min,max,prior})=>{
      const a=document.querySelector('[data-ui="tsugi-audio-engine"]');
      return a && !a.paused && a.dataset.audioRequest!==prior && a.currentTime>min && a.currentTime<max;
    },{min,max,prior});
    await activate('Long set');
    await waitForPlayback(.1,10);
    const long=await state();
    await media.evaluate(a=>{a.currentTime=85;});
    await waitForPlayback(85.5,92);
    await page.waitForFunction(()=>window.__taskbarMusic?.progress>=672&&
      window.__taskbarMusic?.progress<=730&&!window.__taskbarMusic.paused);
    const taskbar=await page.evaluate(()=>window.__taskbarMusic);
    assert.deepEqual(Object.keys(taskbar).sort(),['epoch','loading','next','paused','progress','volumePercent']);
    assert.ok(Number.isInteger(taskbar.volumePercent)&&taskbar.volumePercent>=0&&taskbar.volumePercent<=100);
    await activate('Ordinary song');
    await waitForPlayback(.1,4,long.request);
    const song=await state();
    await activate('Long set');
    await waitForPlayback(84,92,song.request);
    const resumed=await state();
    assert.ok(resumed.position>=84);
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-long-audio-resume-v1')),null);
    const tools=music.getByRole('navigation',{name:'Music tools'});
    await tools.getByRole('button',{name:'Music settings',exact:true}).click();
    const settings=music.getByRole('dialog',{name:'Music settings',exact:true});
    const output=settings.getByRole('combobox',{name:'Output device',exact:true});
    await choosePlayerSetting(output,'fixture-headphones');
    assert.ok(!(await media.count()) || await media.evaluate(audio=>audio.paused),'selecting an output does not surprise-play');
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    const transport=music.locator('[data-transport-action="toggle"]').first();
    await transport.click();
    await page.waitForFunction(()=>window.__sinkChanges.includes('fixture-headphones')&&
      !document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    await page.evaluate(()=>{
      window.__sinkLost=true;
      navigator.mediaDevices.dispatchEvent(new Event('devicechange'));
    });
    await page.waitForFunction(()=>document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    await transport.click();
    await music.getByText('The selected audio output is unavailable. Reconnect it or choose System default in Music settings.',{exact:true}).first().waitFor();
    assert.equal(await media.evaluate(audio=>audio.paused),true,'a lost selected output cannot fall back to speakers');
    await tools.getByRole('button',{name:'Music settings',exact:true}).click();
    await choosePlayerSetting(output,'system');
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    assert.ok(!(await media.count()) || await media.evaluate(audio=>audio.paused),'choosing system default requires explicit Play');
    await transport.click();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="tsugi-audio-engine"]')?.paused);
    const priorDrop=await state();
    await music.evaluate(async target=>{
      const root=await navigator.storage.getDirectory();
      const folder=await root.getDirectoryHandle('Portable fixture');
      const recordings=await folder.getDirectoryHandle('Recordings');
      const track=await (await recordings.getFileHandle('Ordinary song.wav')).getFile();
      const items=new DataTransfer();
      items.items.add(new File([track],'Dropped queue track.wav',{type:'audio/wav'}));
      items.items.add(new File(['not audio'],'Ignored.txt',{type:'text/plain'}));
      target.dispatchEvent(new DragEvent('drop',{dataTransfer:items,bubbles:true,cancelable:true}));
    });
    const mini=music.locator('[data-ui="mini-queue"]');
    await mini.locator('summary').click();
    await mini.getByText('Dropped queue track',{exact:true}).first().waitFor();
    assert.equal(await mini.getByText('Ignored',{exact:true}).count(),0);
    assert.equal((await state()).request,priorDrop.request,'dropping audio does not restart the playing track');
    console.log('PASS: relative playlist round trip, local WAV resume, explicit output binding/loss/recovery, taskbar progress, and drop audio into Up Next.');
  } finally { await page.close(); }
}
