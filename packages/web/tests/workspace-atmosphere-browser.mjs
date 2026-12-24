import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

/** Actual TSUGI routes: the field is shared, art is sampled from an existing
 * decoded hero, the rail stays exactly theme-coloured, and utility widgets
 * keep one working surface with no new glass/interaction wrappers. */
export async function verifyWorkspaceAtmosphereBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  for(const [width,height] of [[2560,1440],[390,844]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(18000);
    try{
      await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();'+`
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"welcome"');
        localStorage.setItem('tsugi.vault.intro','seen');
        localStorage.setItem('tsugi.landscape.local-only','true');
        window.__readerFixture.installed=true;
        window.__stremioFixture.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      `});
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const screen=key=>page.locator(`[data-page="${key}"]:visible`);
      const railFor=key=>screen(key).locator('[data-ui="tsugi-desktop-rail"]:visible').first();
      const navigate=async (rail,name)=>rail.getByRole('navigation',{name:'Media sections'}).getByRole('button',{name,exact:true}).click();
      await screen('desktop-landing').getByRole('button',{name:'Music',exact:true}).first().click();
      let railColor;
      for(const [key,dest] of [['music','Read'],['read','Vault'],['vault','Movies & TV'],['direct-watch',null]]){
        const root=screen(key);
        if(key==='direct-watch'){
          await root.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).click();
          const hub=root.locator('[data-ui="watch-hub-picker"]');
          await hub.locator('[data-watch-destination="standalone"]').click();
          await hub.getByRole('button',{name:'Continue',exact:true}).click();
        }
        const rail=railFor(key);
        await rail.waitFor();
        const paint=await root.evaluate(node=>{
          const style=getComputedStyle(node),rail=getComputedStyle(node.querySelector('.tsugi-desktop-rail'));
          return {field:style.backgroundImage,rail:rail.backgroundColor,railImage:rail.backgroundImage,filter:style.backdropFilter};
        });
        assert.match(paint.field,/radial-gradient/,key+' shared ambient field');
        assert.equal(paint.filter,'none',key+' no scrolling backdrop filter');
        assert.equal(paint.railImage,'none',key+' original solid sidebar retained');
        if(railColor===undefined)railColor=paint.rail;
        else assert.equal(paint.rail,railColor,key+' rail uses same theme surface');
        if(key==='read'||key==='vault'){
          await page.waitForFunction(key=>document.querySelector(`[data-page="${key}"]`)?.dataset.workspaceLight==='artwork',key);
          const light=await root.evaluate(node=>{
            const tint=node.style.getPropertyValue('--tsugi-workspace-art-light'),field=getComputedStyle(node).backgroundImage;
            node.style.removeProperty('--tsugi-workspace-art-light');
            const unlit=getComputedStyle(node).backgroundImage;
            node.style.setProperty('--tsugi-workspace-art-light',tint);
            return {tint,field,unlit};
          });
          assert.match(light.tint,/^hsl\(/,key+' already-decoded artwork supplies restrained light');
          assert.notEqual(light.field,light.unlit,key+' the image tint actually changes the painted field');
        }
        if(key==='vault'){
          const stats=root.locator('.tsugi-dashboard-metrics');
          const metrics=await stats.evaluate(el=>({bg:getComputedStyle(el).backgroundImage,
            columns:getComputedStyle(el).gridTemplateColumns.split(' ').length,
            items:[...el.children].map(node=>({background:getComputedStyle(node).backgroundColor,overflow:node.scrollWidth-node.clientWidth,
              font:parseFloat(getComputedStyle(node.querySelector('strong')).fontSize)}))}));
          assert.match(metrics.bg,/linear-gradient/,'one elevated instrument surface');
          assert.equal(metrics.columns,width===390?2:4);
          assert.ok(metrics.items.every(item=>item.background==='rgba(0, 0, 0, 0)'&&item.overflow<=1));
          assert.ok(metrics.items[0].font>=(width===390?19:30),'prominent numeric hierarchy');
          console.log('Ambient vault metrics',width,JSON.stringify(metrics));
        }
        if(key==='direct-watch'&&width===2560){
          // A neutral top fade keeps the native 40px chrome strip from
          // turning into a hard visible line when ambient light is added.
          const strip=await page.screenshot({clip:{x:Math.floor(width/2),y:38,width:1,height:5}});
          const pixels=await page.evaluate(async data=>{
            const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
            const canvas=document.createElement('canvas');canvas.width=1;canvas.height=5;
            const ctx=canvas.getContext('2d');ctx.drawImage(image,0,0);
            return [0,4].map(y=>Array.from(ctx.getImageData(0,y,1,1).data));
          },strip.toString('base64'));
          assert.ok(pixels[0].every((v,i)=>Math.abs(v-pixels[1][i])<=2),'no native top-chrome line: '+JSON.stringify(pixels));
        }
        await page.mouse.move(width-2,height-2);
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`ambient-${key}-${width}.png`),animations:'disabled'});
        // Dead black must still be truly black, and theme changes must not
        // change the rail or artwork geometry. Use the actual theme event.
        const theme=async id=>page.evaluate(id=>{
          localStorage.setItem('aiokai-desktop-player-theme-v1',JSON.stringify(id));
          window.dispatchEvent(new CustomEvent('tsugi-theme-change',{detail:id}));
        },id);
        await theme('dune');
        await page.locator(':root[data-tsugi-theme="dune"]').waitFor({state:'attached'});
        const black=await root.evaluate(node=>[getComputedStyle(node).getPropertyValue('--tsugi-workspace-light-strength').trim(),getComputedStyle(node).getPropertyValue('--tsugi-workspace-neutral-strength').trim()]);
        assert.deepEqual(black,['0%','0%'],key+' preserves Dead black');
        await theme('sumi');
        await page.locator(':root[data-tsugi-theme="sumi"]').waitFor({state:'attached'});
        if(dest)await navigate(rail,dest);
      }
      console.log('PASS ambient scene',width);
    }finally{await page.close();}
  }
}
