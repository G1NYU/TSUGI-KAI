import assert from 'node:assert/strict';
import { join } from 'node:path';
import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';
import { assertSettingsGlyph } from './shared-layout-browser.mjs';

/** Verify a material inside the original glyph, not a bubble behind it. */
export async function assertClassicTransportGlass(bank) {
  await bank.waitFor();
  const paint=await bank.evaluate(node=>Array.from(node.querySelectorAll('[data-transport-action]')).map(button=>{
    const glyph=button.querySelector('svg.tsugi-transport-glyph');
    const gradient=glyph?.querySelector('linearGradient');
    const rim=glyph?.querySelector('linearGradient[id$="-rim"]');
    const stops=[...gradient?.querySelectorAll('stop')??[]].map(stop=>({opacity:getComputedStyle(stop).stopOpacity,color:getComputedStyle(stop).stopColor}));
    const path=glyph?.querySelector('g path');
    const css=getComputedStyle(button),bounds=button.getBoundingClientRect();
    const reference=path&&['fill','stroke'].map(attr=>getComputedStyle(path)[attr]).find(value=>value.startsWith('url('));
    const rimStops=[...rim?.querySelectorAll('stop')??[]].map(stop=>Number(getComputedStyle(stop).stopOpacity));
    return {rimStops,action:button.dataset.transportAction,material:glyph?.dataset.transportMaterial,id:gradient?.id,paint:reference,stops,
      background:css.backgroundColor,image:css.backgroundImage,shadow:css.boxShadow,box:[bounds.width,bounds.height]};
  }));
  assert.equal(paint.length,5,JSON.stringify(paint));
  assert.equal(new Set(paint.map(p=>p.id)).size,5,'local SVG paint servers have unique IDs');
  assert.ok(paint.every(p=>p.material==='glass'&&p.paint?.includes(p.id)&&p.stops.length===4&&Number(p.stops[1].opacity)<=.1&&Number(p.stops[2].opacity)<=.1&&p.rimStops.length===3&&p.rimStops.every(opacity=>opacity>=.6)&&
    p.background==='rgba(0, 0, 0, 0)'&&p.image==='none'&&p.shadow==='none'&&p.box.every(size=>size>0)),JSON.stringify(paint));
}
// Sample the rendered center of a pause blade against two underlying colors.
export async function assertClearCore(bank) {
  const button=bank.locator('[data-transport-action="toggle"]');
  const glyph=button.locator('svg[data-paused="false"]');
  await glyph.waitFor();
  const original=await button.getAttribute('style');
  const pixels=[];
  try {
    for(const color of ['rgb(20,30,40)','rgb(140,90,50)']){
      await button.evaluate((node,color)=>node.style.setProperty('background-color',color,'important'),color);
      const png=await glyph.screenshot();
      pixels.push(await glyph.evaluate(async (_,data)=>{
        const img=new Image();
        img.src='data:image/png;base64,'+data;
        await img.decode();
        const canvas=document.createElement('canvas');
        canvas.width=img.width;canvas.height=img.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(img,0,0);
        return Array.from(ctx.getImageData(Math.round(img.width*8/24),Math.floor(img.height/2),1,1).data).slice(0,3);
      },png.toString('base64')));
    }
  }finally {
    await button.evaluate((node,original)=>original===null?node.removeAttribute('style'):node.setAttribute('style',original),original);
  }
  assert.ok(pixels[1][0]-pixels[0][0]>=90,'at least 75% of the background red-channel difference passes through the rendered glass: '+JSON.stringify(pixels));
  console.log('Clear glass pixel transmission',pixels);
}

export async function verifyClassicTransportGlassBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(15000);
  try{
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')(false,"Classic fixture track");'+`
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));
      localStorage.setItem('tsugi-player-visuals-v1',JSON.stringify({transportTheme:'classic',seekTheme:'glass'}));
    `});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='lh3.googleusercontent.com')return route.fulfill({contentType:'image/svg+xml',headers:{'access-control-allow-origin':'*'},body:'<svg xmlns="http://www.w3.org/2000/svg" width="544" height="544"><rect width="544" height="544" fill="#353c45"/><circle cx="340" cy="210" r="115" fill="#d2bbb2"/></svg>'});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const settingsButton=music.getByRole('button',{name:'Music settings',exact:true});
    await assertSettingsGlyph(settingsButton,'workspace','Music settings rail');
    await assertSettingsGlyph(music.getByRole('button',{name:'App settings',exact:true}),'app','App settings stays gear');
    const hero=music.getByRole('region',{name:'Featured music',exact:true});
    await hero.getByRole('button',{name:'Play',exact:true}).click();
    const mini=music.getByRole('region',{name:'Music player',exact:true});
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const bank=mini.locator('[data-transport-theme="classic"]');
    await assertClassicTransportGlass(bank);
    await assertClearCore(bank);
    await mini.getByRole('button',{name:'Pause',exact:true}).press('Enter');
    await mini.getByRole('button',{name:'Play',exact:true}).waitFor();
    await mini.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const loads=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    for(const size of [{width:2560,height:1440},{width:440,height:820}]){
      await page.setViewportSize(size);
      const sheet=await openWorkspacePlayerSettings(music);
      const preview=sheet.locator('[data-transport-preview][data-transport-theme="classic"]');
      await assertClassicTransportGlass(preview);
      await preview.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'classic-settings-'+size.width+'.png'),animations:'disabled'});
      await choosePlayerSetting(sheet.getByRole('combobox',{name:'Transport theme',exact:true}),'inkline');
      await sheet.locator('[data-transport-preview][data-transport-theme="inkline"]').waitFor();
      assert.equal(await sheet.locator('[data-transport-preview] [data-transport-material="glass"]').count(),0);
      await choosePlayerSetting(sheet.getByRole('combobox',{name:'Transport theme',exact:true}),'classic');
      await assertClassicTransportGlass(preview);
      await sheet.getByRole('button',{name:'Close',exact:true}).click();
      await sheet.waitFor({state:'hidden'});
      await assertClassicTransportGlass(bank);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'classic-mini-'+size.width+'.png'),animations:'disabled'});
    }
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),loads,'theme choice does not restart playback');
    await page.setViewportSize({width:2560,height:1440});
    await mini.getByRole('button',{name:'Expand player',exact:true}).click();
    const expanded=music.getByRole('dialog',{name:'Now playing',exact:true});
    const full=expanded.locator('[data-transport-theme="classic"]');
    await assertClassicTransportGlass(full);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'classic-expanded-2560.png'),animations:'disabled'});
    console.log('PASS Classic glass: actual settings, mini and expanded player, clear SVG core and optical rim, original flat controls, play/pause, theme isolation and compact width.');
  }finally{await page.close();}
}
