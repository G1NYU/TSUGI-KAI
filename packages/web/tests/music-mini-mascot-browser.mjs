import { openWorkspacePlayerSettings } from './music-settings-entry-browser.mjs';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { choosePlayerSetting } from './player-setting-choice-browser.mjs';

const fixtureArtwork = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><linearGradient id="a"><stop stop-color="#29214b"/><stop offset="1" stop-color="#ad6742"/></linearGradient></defs><rect width="640" height="640" fill="url(#a)"/><circle cx="426" cy="219" r="115" fill="#edb46e"/><path d="M0 640V510L640 262V640Z" fill="#2b2838"/></svg>';

export async function verifyMusicMiniMascotBrowser({browser,origin,installDesktopFixture,screenshotDir,baseline=false}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const title='Where the Lanterns Drift';
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})(false,${JSON.stringify(title)},true);
      localStorage.setItem('tsugi-startup-area-v1','"music"');
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('tsugi-player-visuals-v1','{"seekMotion":true,"seekTheme":"wave","mascot":"builtin"}');
      localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname.endsWith('.ytimg.com')||url.hostname.endsWith('.googleusercontent.com'))return route.fulfill({contentType:'image/svg+xml',body:fixtureArtwork});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const nav=music.getByRole('navigation',{name:'Music sections'});
    const feature=music.getByRole('region',{name:'Featured music',exact:true});
    const mini=music.locator('.oto-mini-player');
    await feature.getByRole('heading',{name:title,exact:true}).waitFor();
    await feature.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const totalLoads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    const loads=await totalLoads();
    assert.equal(loads,1);
    const miniElement=await mini.elementHandle();
    for(const [width,height] of [[2048,1124],[390,900]]) {
      await page.setViewportSize({width,height});
      for(const view of ['Discover','Search']) {
        await nav.getByRole('button',{name:view,exact:true}).click();
        if(view==='Discover') await feature.getByRole('heading',{name:title,exact:true}).waitFor();
        else {
          const field=music.getByRole('textbox',{name:'Search music',exact:true});
          await field.fill('lanterns');
          await music.locator('.tsugi-music-search form').getByRole('button',{name:'Search',exact:true}).click();
          await music.locator('.tsugi-search-track-list').waitFor();
        }
        await mini.locator('svg[data-mascot-pose="seated"]').waitFor();
        assert.ok(await mini.evaluate((node,initial)=>node===initial,miniElement),'the paired routes reuse one dock');
        const metrics=await mini.evaluate(node=>{
          const art=node.querySelector('.tsugi-mini-art-trigger');
          const metadata=node.querySelector('.tsugi-mini-title').parentElement;
          const cat=node.querySelector('[data-mascot-character="tsugi-ink-cat"]');
          const paws=cat.querySelector('[data-mascot-paws]');
          const time=node.querySelector('.oto-timeline > span:first-child');
          const text=document.createRange();text.selectNodeContents(time);
          const catBox=cat.getBoundingClientRect(), artBox=art.getBoundingClientRect(), textBox=text.getBoundingClientRect();
          const stage=node.getBoundingClientRect();
          const centerX=box=>(box.left+box.right)/2;
          const paintedArt=art.querySelector('img')?.getBoundingClientRect()??artBox;
          return {
            catGap:Math.round((catBox.left-metadata.getBoundingClientRect().right)*100)/100,
            catCoverGap:Math.round((catBox.left-paintedArt.right)*100)/100,
            catHeight:Math.round(catBox.height*100)/100,
            pawsDelta:Math.round((paws.getBoundingClientRect().bottom-paintedArt.bottom)*100)/100,
            artworkWidth:paintedArt.width,artworkHeight:paintedArt.height,
            artButtonWidth:artBox.width,artButtonHeight:artBox.height,
            elapsedDelta:Math.round((centerX(textBox)-centerX(paintedArt))*100)/100,
            time:time.textContent,
            decorative:cat.closest('[aria-hidden="true"]')?.getAttribute('aria-hidden')==='true',
            outsideArt:!art.contains(cat),
            dockFits:stage.left>=0 && stage.right<=innerWidth+1 && stage.bottom<=innerHeight+1,
            frost:getComputedStyle(node,'::before').backdropFilter,
          };
        });
        console.log('Mini mascot '+view+' '+width+'px:',JSON.stringify(metrics));
        assert.match(metrics.time,/^\d+:\d\d$/);
        assert.ok(metrics.decorative&&metrics.dockFits&&metrics.frost.includes('blur('));
        if(!baseline) {
          assert.ok(metrics.outsideArt&&metrics.catCoverGap>=8&&metrics.catGap>=4&&metrics.catHeight>=27,JSON.stringify(metrics));
          assert.ok(Math.abs(metrics.pawsDelta)<=1&&Math.abs(metrics.elapsedDelta)<=1,JSON.stringify(metrics));
          assert.equal(metrics.artworkWidth,metrics.artworkHeight);
          assert.equal(metrics.artworkWidth,metrics.artButtonWidth);
          assert.equal(metrics.artworkHeight,metrics.artButtonHeight);
          assert.ok(metrics.artButtonWidth>=44,JSON.stringify(metrics));
        }
        if(screenshotDir) {
          await mkdir(screenshotDir,{recursive:true});
          const name=`mini-cat-${baseline?'before':'after'}-${view.toLowerCase()}-${width}`;
          await mini.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled'});
          if (width===2048) await page.screenshot({path:join(screenshotDir,name+'-viewport.png'),animations:'disabled'});
        }
      }
    }
    await miniElement.dispose();
    await mini.getByRole('button',{name:'Pause',exact:true}).click();
    await mini.getByRole('button',{name:'Play',exact:true}).click();
    await mini.getByRole('button',{name:'Pause',exact:true}).waitFor();
    const seek=mini.getByRole('slider',{name:'Seek position',exact:true});
    await seek.press('End');
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(
      msg=>msg.type==='music-audio-control'&&msg.action==='seek'&&msg.value===180));
    assert.equal(await totalLoads(),loads,'moving/pausing/resuming/seeking between both routes does not reload the audio');
    if (!baseline) {
      await page.setViewportSize({width:2048,height:1124});
      await openWorkspacePlayerSettings(music);
      const settings=music.getByRole('dialog',{name:'Music settings',exact:true});
      const mascot=settings.getByRole('combobox',{name:'Listening mascot',exact:true});
      await choosePlayerSetting(mascot,'off');
      assert.equal(await mini.locator('[data-mini-companion]').count(),0,'opt-out does not leave a placeholder');
      assert.equal(await mini.locator('.tsugi-mini-track > span').count(),2,'art and copy fill the original metadata lane');
      const png=await page.evaluate(()=>{
        const canvas=document.createElement('canvas');canvas.width=12;canvas.height=12;
        const ctx=canvas.getContext('2d');ctx.fillStyle='#885c50';ctx.fillRect(0,0,12,12);
        return canvas.toDataURL('image/png').split(',')[1];
      });
      const asset=settings.locator('input[accept="image/png,image/webp,image/gif"]');
      await asset.setInputFiles({name:'original-mascot.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
      const custom=mini.locator('[data-mini-companion] img');
      await custom.waitFor();
      assert.ok(await custom.evaluate(async image=>{await image.decode();return image.naturalWidth===12&&image.src===image.dataset.staticArt&&!image.closest('button');}),'saved custom picture is retained in the same decorative spot, without covering artwork');
      await settings.getByRole('button',{name:'Close',exact:true}).click();
      assert.equal(await totalLoads(),loads,'mascot preference changes preserve playback');
    }
    assert.deepEqual(errors,[]);
    console.log('PASS: Music mini dock alignment, shared art and controls across Discover and Search'+(baseline?' (baseline capture).':', including opt-out and custom image.'));
  } finally { await page.close(); }
}
