import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

function installPad() {
  const pad=()=>({mapping:'standard',connected:true,index:0,id:'Synthetic Xbox layout',axes:[0,0,0,0],buttons:Array.from({length:16},()=>({pressed:false,value:0,touched:false}))});
  const first=pad(), second={...pad(),index:1};
  const slots=[first,second];
  Object.defineProperty(navigator,'getGamepads',{configurable:true,value:()=>slots});
  const frames=(n=3)=>new Promise(resolve=>{
    const tick=()=>n--<=0?resolve():requestAnimationFrame(tick);
    tick();
  });
  const button=(index,pressed)=>Object.assign(first.buttons[index],{pressed,value:Number(pressed),touched:pressed});
  window.__testPads={
    async press(index){button(index,true);await frames();button(index,false);await frames();},
    async stick(x,y){first.axes[0]=x;first.axes[1]=y;await frames();first.axes[0]=0;first.axes[1]=0;await frames();},
    async holdFor(index,duration){button(index,true);await new Promise(resolve=>setTimeout(resolve,duration));button(index,false);await frames();},
    async blurWhileHeld(index){
      button(index,true);await frames();
      window.dispatchEvent(new Event('blur'));await frames();
      button(index,false);await frames();
    },
    async disconnectWhileHeld(index){
      button(index,true);await frames();
      slots[0]=null;
      window.dispatchEvent(new Event('gamepaddisconnected'));
      await frames();
      button(index,false);slots[0]=first;
      window.dispatchEvent(new Event('gamepadconnected'));
      await frames();
    },
  };
}

export async function verifyWatchControllerBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const art=await readFile(new URL('../public/design/shared/hero-train.webp',import.meta.url));
  for (const [width,height] of [[390,690],[2048,1124]]) {
    let capture;
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:width===390?'reduce':'no-preference'});
    try {
      page.setDefaultTimeout(13_000);
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${installPad.toString()})();
        localStorage.setItem('tsugi-onboarding-complete-v1','true');
        localStorage.setItem('tsugi-startup-area-v1','"auto"');
        localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
        localStorage.setItem('tsugi-streaming-destination-v1','"home"');
        localStorage.setItem('tsugi.landscape.local-only','true');
        const f=window.__stremioFixture;f.boardFixture=true;f.paletteOverflowFixture=true;
        f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
        f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture streaming source',version:'1.0.0',resources:['stream'],catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult:false}}];`});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin)return route.continue();
        if(['image.tmdb.org','images.metahub.space'].includes(url.hostname))return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:art});
        return route.abort();
      });
      const pad=index=>page.evaluate(index=>window.__testPads.press(index),index);
      const focused=element=>element.evaluate(node=>document.activeElement===node);
      capture=async name=>{
        if(!screenshotDir)return;
        await page.evaluate(()=>document.fonts.ready);
        await page.screenshot({path:join(screenshotDir,`${name}-${width}.png`),animations:'disabled'});
      };
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await page.bringToFront();
      const watch=page.locator('[data-page="direct-watch"]');
      const trigger=watch.locator('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]');
      await trigger.waitFor();
      await watch.getByRole('button',{name:'App settings',exact:true}).focus();
      await pad(0);
      const settings=page.getByRole('dialog',{name:'App settings',exact:true});
      const enter=settings.getByRole('button',{name:'Controller settings',exact:true});
      await enter.focus();
      await pad(0);
      const guide=page.getByRole('dialog',{name:'Controller settings',exact:true});
      await guide.getByRole('heading',{name:'Xbox-layout controller',exact:true}).waitFor();
      assert.ok(await guide.locator('.tsugi-controller-figure').evaluate(el=>el.getBoundingClientRect().width>0));
      assert.ok(await guide.locator('[data-ui="controller-settings"]').evaluate(el=>el.scrollWidth<=el.clientWidth+1),'mapping list contains its content');
      await guide.evaluate(dialog=>Promise.all(dialog.getAnimations({subtree:true}).filter(animation=>Number.isFinite(animation.effect?.getTiming().iterations)).map(animation=>animation.finished.catch(()=>{}))));
      const guideBack=await guide.getByRole('button',{name:'Back to app settings',exact:true}).boundingBox();
      const guideTitle=await guide.getByRole('heading',{name:'Controller settings',exact:true}).boundingBox();
      const headerGap=guideBack&&guideTitle?guideTitle.x-guideBack.x-guideBack.width:NaN;
      assert.ok(guideBack&&guideBack.height>=44&&guideBack.height<=52,'Back is a single-line 44px target without stealing the compact header');
      assert.ok(headerGap>=10&&headerGap<=24,`Back and title share a deliberate gap: ${headerGap}px`);
      const mappingAxes=await guide.locator('dd').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().left));
      assert.ok(Math.max(...mappingAxes)-Math.min(...mappingAxes)<=1,'every action shares the same text axis');
      await guide.locator('[data-ui="app-settings-content"]').evaluate(el=>el.scrollTo({top:0}));
      await capture('controller-settings');
      await pad(1);
      await settings.waitFor();
      assert.equal(await focused(enter),true,'B goes back inside settings and restores the opener');
      await pad(1);
      await settings.waitFor({state:'hidden'});
      await trigger.focus(); // Starting point of this flow: the home rail Search action.
      const dialog=page.getByRole('dialog',{name:'Search titles',exact:true});
      const keyboard=dialog.getByRole('region',{name:'On-screen keyboard',exact:true});
      const input=dialog.getByRole('searchbox');
      const key=value=>keyboard.locator(`[data-controller-key="${value}"]`);
      await pad(9); // Menu, through navigator.getGamepads(), not a keyboard simulation.
      await keyboard.waitFor();
      assert.equal(await focused(key('A')),true,'controller search starts on the first key');
      assert.equal(await keyboard.locator('[data-controller-key]').count(),36);
      await dialog.evaluate(async element=>{
        // Measure the usable layout, not the scaled entrance frame.
        await Promise.allSettled(element.getAnimations({subtree:true})
          .filter(animation=>Number.isFinite(animation.effect?.getComputedTiming().endTime))
          .map(animation=>animation.finished));
      });
      const measured=await keyboard.evaluate(root=>{
        const buttons=[...root.querySelectorAll('button')].map(button=>button.getBoundingClientRect());
        const a=root.querySelector('[data-controller-key="A"]');
        const b=root.querySelector('[data-controller-key="B"]');
        const bounds=root.getBoundingClientRect();
        const dialog=root.closest('dialog');
        const field=dialog.querySelector('.tsugi-watch-search-field').getBoundingClientRect();
        const close=dialog.querySelector('.tsugi-watch-search-close').getBoundingClientRect();
        const frame=dialog.getBoundingClientRect();
        return {inline:bounds.width,overflow:root.scrollWidth-root.clientWidth,minimumWidth:Math.min(...buttons.map(box=>box.width)),minimumHeight:Math.min(...buttons.map(box=>box.height)),gap:b.getBoundingClientRect().left-a.getBoundingClientRect().right,ring:getComputedStyle(a).outlineWidth,
          fieldAxis:Math.abs(field.left-bounds.left),fieldGap:bounds.top-field.bottom,closeClearance:frame.right-close.right};
      });
      assert.ok(measured.inline>0&&measured.overflow<=1&&measured.minimumWidth>=43.75&&measured.minimumHeight>=43.75&&measured.gap>=7.75&&parseFloat(measured.ring)>=2,JSON.stringify(measured));
      assert.ok(measured.fieldAxis<=1&&measured.fieldGap>=4&&measured.closeClearance>=12,JSON.stringify(measured));
      await capture('watch-controller-keyboard');
      await pad(15);
      assert.equal(await focused(key('B')),true,'D-pad moves across on-screen keys');
      await page.evaluate(()=>window.__testPads.stick(-0.9,0));
      assert.equal(await focused(key('A')),true,'left stick moves back');
      await page.evaluate(()=>window.__testPads.disconnectWhileHeld(0));
      assert.equal(await input.inputValue(),'','unplugging held A with another pad attached never types a key');
      await page.evaluate(()=>window.__testPads.blurWhileHeld(0));
      assert.equal(await input.inputValue(),'','blur drops a held A before releasing focus');
      await pad(0);
      assert.equal(await input.inputValue(),'A','reconnected A types the focused key');
      assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='tmdb-search'&&c.action.query==='A')),false,'draft does not fetch until Done');
      await pad(1);
      await keyboard.waitFor({state:'hidden'});
      assert.equal(await input.inputValue(),'','B exits the keyboard without submitting its draft');
      await pad(1);
      await dialog.waitFor({state:'hidden'});
      assert.equal(await focused(trigger),true,'second B exits modal and returns focus');

      await pad(0);
      await keyboard.waitFor();
      await page.evaluate(()=>window.__testPads.holdFor(15,480));
      assert.equal(await focused(key('C')),true,'directional hold advances after its repeat delay');
      const characters='ABCDEFGHIJKLMNOPQRSTUVWXYZ1234567890';
      const columns=width===390?6:9;
      const currentKey=()=>page.evaluate(()=>document.activeElement?.dataset.controllerKey);
      const goKey=async target=>{
        for(let turn=0;turn<16;turn++){
          const current=await currentKey();
          if(current===target)return;
          if(!current){await pad(12);continue;}
          const a=characters.indexOf(current),b=characters.indexOf(target);
          const ay=Math.floor(a/columns),by=Math.floor(b/columns);
          await pad(ay===by?(a>b?14:15):ay>by?12:13);
        }
        assert.fail(`could not reach ${target}; focused ${await currentKey()}`);
      };
      const goAction=async label=>{
        await goKey('0');
        await pad(13);
        const target=keyboard.getByRole('button',{name:label,exact:true});
        for(let i=0;i<4;i++){if(await focused(target))return;await pad(14);}
        assert.fail('could not reach keyboard action '+label);
      };
      for(const value of 'FAMILY GUY'){
        if(value===' ')await goAction('Space');else await goKey(value);
        await pad(0);
      }
      assert.equal(await input.inputValue(),'FAMILY GUY');
      await goAction('Backspace');
      await pad(0);
      assert.equal(await input.inputValue(),'FAMILY GU','Backspace is a real controller action');
      await goKey('Y');
      await pad(0);
      await goAction('Done');
      await pad(0);
      await keyboard.waitFor({state:'hidden'});
      const results=dialog.locator('[data-ui="watch-search-results"]');
      await results.getByRole('button',{name:'Family Guy',exact:true}).waitFor();
      assert.equal(await focused(input),true,'Done returns to the search field ready to enter results');
      await pad(13);
      const family=results.getByRole('button',{name:'Family Guy',exact:true});
      assert.equal(await focused(family),true,'D-pad Down enters the real results');
      await capture('watch-controller-match');
      await pad(3);
      const itemMenu=dialog.locator('[data-ui="watch-card-menu"][data-state="open"]');
      await itemMenu.waitFor();
      await pad(1);
      await itemMenu.waitFor({state:'hidden'});
      await page.waitForFunction(node=>document.activeElement===node,await family.elementHandle());
      assert.equal(await dialog.evaluate(node=>node.open),true,'B closes the item menu first');
      await pad(0);
      await dialog.waitFor({state:'hidden'});
      const detail=watch.locator('[data-ui="watch-item-details"]');
      await detail.getByRole('heading',{name:'Family Guy',exact:true}).waitFor();
      await pad(1);
      await detail.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.matches('[data-ui="watch-rail-search"] [data-ui="watch-search-trigger"]'));
      if(width===2048){
        // Reopening retains the submitted query. Search the real results and
        // select a supported stream using controller actions.
        await pad(0);await keyboard.waitFor();await goAction('Done');await pad(0);
        const movie=results.getByRole('button',{name:'Family Guy Presents: Blue Harvest',exact:true});
        await movie.waitFor();
        await pad(13);await pad(13);
        assert.equal(await focused(movie),true);
        await pad(0);
        const streamTrigger=detail.locator('[data-ui="watch-play-title"]');
        await streamTrigger.waitFor();await streamTrigger.focus();await pad(0);
        const source=page.getByRole('dialog',{name:'Choose your stream',exact:true}).getByRole('button',{name:'Play',exact:true}).first();
        await source.waitFor();await source.focus();await pad(0);
        const player=watch.locator('[data-ui="direct-watch-player"]');
        await player.locator('[data-ui="player-controls"]:not([data-loading])').waitFor();
        const calls=()=>page.evaluate(()=>window.__stremioFixture.mediaCalls.length);
        const pauseStart=await calls();
        await pad(2);
        await page.waitForFunction(begin=>window.__stremioFixture.mediaCalls.slice(begin).some(call=>call.type==='player-set'&&call.paused===true),pauseStart);
        await capture('watch-controller-paused');
        const resumeStart=await calls();
        await pad(2);
        await page.waitForFunction(begin=>window.__stremioFixture.mediaCalls.slice(begin).some(call=>call.type==='player-set'&&call.paused===false),resumeStart);
        const seekStart=await calls();
        await pad(5);
        await page.waitForFunction(begin=>window.__stremioFixture.mediaCalls.slice(begin).some(call=>call.type==='player-seek'&&call.positionMs>0),seekStart);
        await pad(1);
        await player.waitFor({state:'detached'});
        await pad(1);
        await detail.waitFor({state:'hidden'});
      }
      await trigger.click();
      await dialog.waitFor();
      assert.equal(await keyboard.count(),0,'mouse search does not show the controller keyboard');
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'hidden'});

      assert.deepEqual(errors,[]);
      console.log(`PASS: ${width}px real Watch controller keyboard, D-pad and stick, menu, reconnect, submission, focus return and controller guide; ${JSON.stringify(measured)}`);
    } catch (error) {
      console.error('Controller failure state',await page.evaluate(()=>({
        host:document.documentElement.dataset.host,
        input:document.documentElement.hasAttribute('data-gamepad-input'),
        focus:document.activeElement?.outerHTML.slice(0,250),
        openDialogs:[...document.querySelectorAll('dialog[open],[role="dialog"][data-state="open"]')].map(element=>element.getAttribute('aria-label')||element.getAttribute('aria-labelledby')),
      })).catch(()=>null));
      await capture?.('controller-failure').catch(()=>undefined);
      throw error;
    } finally { await page.close(); }
  }
}
