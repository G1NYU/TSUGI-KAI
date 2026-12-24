import assert from 'node:assert/strict';
import { assertFrostedHandles } from './frosted-player-browser.mjs';
import { assertClassicTransportGlass, assertClearCore } from './classic-transport-glass-browser.mjs';
import { join } from 'node:path';

export async function verifyMusicVolumeFaderBrowser({browser,origin,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:440,height:234},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(12_000);
  const title='Floating fixture track';
  const cover='https://i.ytimg.com/vi/fixture/sleeve.svg';
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.addInitScript(({title,cover})=>{
      let observer, pinned=true;
      const snapshot={available:true,loading:false,paused:false,position:23,duration:183,volume:.7,title,artist:'Original artist',catalogueArtist:'Original artist',catalogueAlbum:'Original album',artwork:cover,epoch:7};
      window.__faderCommands=[];
      window.__floatingPlaying=()=>observer?.({pinned,snapshot:{...snapshot}});
      window.__floatingVariant=patch=>observer?.({pinned,snapshot:{...snapshot,...patch}});
      window.__floatingIdle=()=>observer?.({pinned,snapshot:{...snapshot,available:false,title:'',artist:'',catalogueArtist:undefined,catalogueAlbum:undefined,artwork:null}});
      window.__tsugiFloatingMusic={
        send(message){
          window.__faderCommands.push(message);
          if(message.type==='control'){
            if(message.command.action==='volume')snapshot.volume=message.command.value;
            if(message.command.action==='toggle')snapshot.paused=!snapshot.paused;
          }
          if(message.type==='pin')pinned=message.value;
          if(message.type==='ready'||message.type==='control'||message.type==='pin')queueMicrotask(window.__floatingPlaying);
        },
        subscribe(listener){observer=listener;return()=>{observer=undefined;};},
      };
    },{title,cover});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url===cover)return route.fulfill({
        contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},
        body:'<svg xmlns="http://www.w3.org/2000/svg" width="72" height="72" viewBox="0 0 72 72"><rect width="72" height="72" fill="#222e49"/><circle cx="50" cy="25" r="13" fill="#efb186"/><path d="M0 64L28 36l19 13 13-7 12 16v14H0z" fill="#486780"/></svg>'
      });
      return url.startsWith(origin+'/')?route.continue():route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const panel=page.getByRole('main',{name:'Floating Music player',exact:true});
    const header=panel.locator('.tsugi-floating-header');
    const close=panel.getByRole('button',{name:'Close floating player',exact:true});
    const pin=panel.getByRole('button',{name:'Always on top',exact:true});
    const photo=async name=>screenshotDir && page.screenshot({path:join(screenshotDir,'floating-music-'+name+'.png'),animations:'disabled',omitBackground:true});
    await panel.getByRole('heading',{name:title,exact:true}).waitFor();
    await panel.locator('img').evaluate(img=>img.decode());
    for(const [width,height] of [[440,234],[340,228]]){
      await page.setViewportSize({width,height});
      const geometry=await panel.evaluate(el=>{
        const get=selector=>el.querySelector(selector).getBoundingClientRect();
        const head=get('header'), art=get('.tsugi-floating-art'), title=get('h1'), controls=get('.tsugi-floating-window-controls');
        const end=get('.tsugi-floating-window-controls button:last-child'), vol=get('[data-ui="music-volume-quiet"]');
        return {headTop:head.top, artLeft:art.left, titleLeft:title.left, titleRight:title.right, controlsLeft:controls.left,
          right:innerWidth-end.right, centerDelta:Math.abs(art.top+art.height/2-end.top-end.height/2), closeWidth:end.width, closeHeight:end.height, volumeBottom:vol.bottom,
          scrolls:el.scrollWidth>el.clientWidth+1||el.scrollHeight>el.clientHeight+1};
      });
      assert.ok(geometry.headTop<=13 && geometry.artLeft===geometry.right&&geometry.centerDelta<=1,'same gutters and no extra title strip: '+JSON.stringify(geometry));
      assert.ok(geometry.titleLeft>geometry.artLeft&&geometry.titleRight<=geometry.controlsLeft-4);
      assert.ok(geometry.closeWidth>=34&&geometry.closeHeight>=36&&geometry.volumeBottom<=height-5&&!geometry.scrolls,JSON.stringify(geometry));
      console.log('Floating window at '+width+'px:',geometry);
      const png=await page.screenshot({omitBackground:true});
      const cornerPixels=await page.evaluate(async data=>{
        const img=new Image();
        img.src='data:image/png;base64,'+data;
        await img.decode();
        const canvas=document.createElement('canvas');
        canvas.width=img.width;canvas.height=img.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        const w=img.width-1,h=img.height-1;
        return [[0,0],[w,0],[0,h],[w,h],[Math.floor(w/2),Math.floor(h/2)]]
          .map(([x,y])=>ctx.getImageData(x,y,1,1).data[3]);
      },png.toString('base64'));
      assert.deepEqual(cornerPixels,[0,0,0,0,255],'the renderer has four genuinely clipped corners at '+width);
      await photo('playing-'+width);
    }
    await close.focus();
    await page.keyboard.press('Tab');
    await pin.hover();
    await pin.press('Enter');
    await page.waitForFunction(()=>document.querySelector('[aria-label="Always on top"]')?.getAttribute('aria-pressed')==='false');
    await panel.getByRole('button',{name:'Pause',exact:true}).click();
    await panel.getByRole('button',{name:'Play',exact:true}).waitFor();
    await photo('paused-340');
    await panel.getByRole('button',{name:'Play',exact:true}).press('Enter');
    await panel.getByRole('button',{name:'Pause',exact:true}).waitFor();
    await header.locator('h1').click();
    await page.mouse.click(100,2);
    await page.mouse.click(4,2);
    await page.mouse.click(336,2);
    await panel.getByRole('button',{name:'Minimise player',exact:true}).press('Enter');
    await panel.getByRole('button',{name:'Go to artist: Original artist',exact:true}).click();
    await panel.getByRole('button',{name:'Go to album: Original album',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.__faderCommands.filter(m=>['pin','drag','resize','minimize'].includes(m.type))),[
      {type:'pin',value:false},{type:'drag'},{type:'resize',edge:'n'},{type:'resize',edge:'nw'},{type:'resize',edge:'ne'},{type:'minimize'}
    ]);
    const slider=panel.getByRole('slider',{name:'Volume',exact:true});
    const paint=await slider.evaluate(node=>{
      const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
      const mute=node.closest('[data-ui="tsugi-volume"]').querySelector('button').getBoundingClientRect();
      return {style:node.dataset.ui, width:rect.width,height:rect.height,bg:style.backgroundImage,
        right:innerWidth-rect.right,muteWidth:mute.width,muteHeight:mute.height};
    });
    assert.equal(paint.style,'music-volume-quiet');
    assert.equal(paint.bg,'none','no synthesizer marks on the floating slider');
    assert.ok(paint.width===46&&paint.height>=36&&paint.right===13&&paint.muteWidth>=30&&paint.muteHeight>=36);
    // Chromium exposes the input's metrics for native range pseudos. Measure the painted rail and dot instead.
    const sliderPng=await slider.screenshot();
    const ink=await page.evaluate(async data=>{
      const img=new Image();
      img.src='data:image/png;base64,'+data;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;canvas.height=img.height;
      const ctx=canvas.getContext('2d');
      ctx.drawImage(img,0,0);
      const {data:pixels}=ctx.getImageData(0,0,img.width,img.height);
      const column=x=>Array.from({length:img.height},(_,y)=>pixels[(y*img.width+x)*4]>pixels[x*4]+24).filter(Boolean).length;
      return {rail:column(5),thumb:Math.max(...Array.from({length:img.width},(_,x)=>column(x)))};
    },sliderPng.toString('base64'));
    assert.equal(ink.rail,2,'two painted pixels on the rail');
    assert.ok(ink.thumb>=5&&ink.thumb<=7,JSON.stringify(ink));
    for(const theme of ['classic','trace','mercury','keys','halo','split','rocker','clutch','float','prism','inkline']){
      await page.evaluate(transportTheme=>window.__floatingVariant({transportTheme,...(transportTheme==='classic'?{seekTheme:'glass'}:{})}),theme);
      const bank=panel.locator('.oto-transport[data-transport-theme="'+theme+'"]');
      await bank.waitFor();
      if(theme==='classic'){await assertClassicTransportGlass(bank);await assertClearCore(bank);await panel.locator('[data-seek-style="glass"]').waitFor();await photo('classic-glass');}
      else assert.equal(await bank.locator('[data-transport-material="glass"]').count(),0);
      assert.equal(await bank.getByRole('button').count(),5);
      assert.ok(await bank.evaluate(node=>[...node.querySelectorAll('button')].every(button=>{
        const box=button.getBoundingClientRect();
        return box.width>0&&box.left>=0&&box.right<=innerWidth&&box.bottom<=innerHeight;
      })),theme+' transport stays in the compact window');
    }
    await page.evaluate(()=>window.__floatingVariant({surfaceTheme:'frosted',volumeTheme:'frosted',transportTheme:'frosted',seekTheme:'frosted',sourceLabel:'Local fixture · lossless'}));
    for(const [width,height] of [[440,234],[340,228]]){
      await page.setViewportSize({width,height});
      await panel.locator('[data-transport-theme="frosted"]').waitFor();
      await panel.locator('[data-seek-style="frosted"]').waitFor();
      const frost=panel.getByRole('slider',{name:'Volume',exact:true});
      assert.equal(await frost.getAttribute('data-volume-theme'),'frosted');
      assert.equal(await panel.getAttribute('data-player-surface'),'frosted');
      await panel.getByText('Local fixture · lossless',{exact:true}).waitFor();
      await assertFrostedHandles(panel,width===340);
      assert.ok(await panel.evaluate(node=>node.scrollWidth<=node.clientWidth+1&&node.scrollHeight<=node.clientHeight+1),'frosted detached window fits '+width);
      await photo('frosted-'+width);
    }
    await page.evaluate(()=>window.__floatingVariant({surfaceTheme:undefined,volumeTheme:undefined,transportTheme:'classic',seekTheme:'regular'}));
    await panel.locator('[data-transport-theme="classic"]').waitFor();
    assert.equal(await panel.getAttribute('data-player-surface'),null);
    await page.evaluate(()=>window.__floatingVariant({title:'A long track title that must not slide underneath the window controls at the minimum size',loading:true}));
    await panel.getByRole('status').waitFor();
    assert.ok(await panel.getByRole('heading').evaluate(h=>h.scrollWidth>h.clientWidth));
    assert.ok(await panel.getByRole('button',{name:'Pause',exact:true}).isDisabled());
    await page.evaluate(()=>window.__floatingPlaying());
    await panel.getByRole('heading',{name:title,exact:true}).waitFor();
    await photo('discreet-volume');
    await slider.press('ArrowLeft');
    await page.waitForFunction(()=>window.__faderCommands.some(m=>m.epoch===7&&m.command?.action==='volume'&&m.command.value===.69));
    await panel.getByRole('button',{name:'Mute',exact:true}).click();
    await panel.getByRole('button',{name:'Unmute',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>window.__faderCommands.filter(m=>m.command?.action==='volume').map(m=>m.command.value)),[.69,0,.69]);
    const sliderBox=await slider.boundingBox();
    await slider.click({position:{x:sliderBox.width/2,y:sliderBox.height/2}});
    await page.waitForFunction(()=>window.__faderCommands.some(m=>m.epoch===7&&m.command?.action==='volume'&&Math.abs(m.command.value-.5)<.03));
    assert.deepEqual(await page.evaluate(()=>window.__faderCommands.filter(m=>m.command?.action.startsWith('open-')).map(m=>m.command.action)),['open-artist','open-album']);
    await page.evaluate(()=>window.__floatingIdle());
    await panel.getByRole('heading',{name:'Nothing playing',exact:true}).waitFor();
    assert.ok(await panel.getByRole('button',{name:'Play',exact:true}).isDisabled());
    assert.ok(await slider.isDisabled());
    assert.match(await panel.locator('.oto-timeline').innerText(),/^0:00\s+0:00$/);
    await photo('idle-340');
    await page.setViewportSize({width:440,height:234});
    await photo('idle-440');
    await page.emulateMedia({forcedColors:'active'});
    await close.press('Shift+Tab');
    await page.keyboard.press('Tab');
    assert.ok(await close.evaluate(el=>document.activeElement===el&&getComputedStyle(el).outlineStyle==='solid'&&getComputedStyle(el).outlineWidth==='2px'));
    await close.press('Escape');
    await close.press('Enter');
    assert.equal(await page.evaluate(()=>window.__faderCommands.filter(m=>m.type==='close').length),2);
    assert.equal(await page.locator('audio,video,[data-page="music"]').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS: integrated floating header, window intents and shared audio controls; no second player.',paint);
  }finally{await page.close();}
}
