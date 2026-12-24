import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchHomeLauncherOrderBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(12000);
  const art=await readFile(new URL('../public/design/shared/hero-neon.webp',import.meta.url));
  const launchers=['discover-collections','streaming-services','genre-collections'];
  const defaults=['resume','streaming-services','next','discover-collections','genre-collections','movie','series'];
  try {
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      return url.hostname==='image.tmdb.org'?route.fulfill({contentType:'image/webp',body:art}):route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      localStorage.setItem('tsugi.landscape.local-only','true');
      localStorage.setItem('tsugi-watch-appearance-v1:1',JSON.stringify({addons:false}));
      const f=window.__stremioFixture;
      f.boardFixture=true;
      f.homePerfFixture=true;
      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:'nuvio'};
      f.profiles[0].history=[{updatedAt:Date.now(),progress:{mediaType:'movie',itemId:'tt90008',videoId:'tt90008',
        title:'Fixture franchise sequel',episodeTitle:null,positionMs:45000,durationMs:120000,completed:false}}];
    }.toString()+')();'});
    await page.goto(origin);
    const enterWatch=page.locator('.tsugi-world-card[data-world="video"]');
    await enterWatch.click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/Default/}).click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const homeAppearance=watchHomeAppearance(watch);
    const custom=homeAppearance.layout;
    const control=id=>custom.locator('[data-home-section-control="'+id+'"]');
    const group=id=>board.locator('[data-collection-group="'+id+'"]');
    const rowSequence=()=>board.locator('[data-collection-group],[data-home-resume],[data-home-spotlight]').evaluateAll(nodes=>
      nodes.map(node=>node.dataset.collectionGroup??node.dataset.homeSpotlight??'resume'));
    const controlSequence=()=>custom.locator('[data-home-section-control]').evaluateAll(nodes=>nodes.map(node=>node.dataset.homeSectionControl));
    const visibleOrder=order=>order.filter(id=>id!=='next');
    const openCustomize=homeAppearance.open;
    const nextToggle=control('next').getByRole('checkbox');
    await board.locator('[data-home-resume] [data-ui="wide-card"]').first().waitFor();
    // A row participates in ordering before its offscreen posters mount.
    await board.locator('[data-home-spotlight="series"] [data-ui="media-row-title"]').waitFor();
    assert.deepEqual(await rowSequence(),visibleOrder(defaults));
    const score=board.locator('[data-ui="hero"] [data-ui="provider-rating"][data-rating-provider="tmdb"]');
    const assertScore=async()=>{
      await score.waitFor();
      assert.match(await score.textContent(),/[0-9]\.([0-9])\/10/);
      const ink=await score.evaluate(node=>{
        const dot=document.createElement('span');
        dot.style.color='var(--tsugi-accent)';
        node.parentElement.append(dot);
        const colors={numeric:getComputedStyle(node).color,accent:getComputedStyle(dot).color,
          unit:getComputedStyle(node.closest('.tsugi-watch-featured-meta')).color};
        dot.remove();
        return colors;
      });
      assert.equal(ink.numeric,ink.accent);
      assert.notEqual(ink.numeric,ink.unit,'only the hero score receives the theme accent');
    };
    await assertScore();
    if(screenshotDir){
      await page.screenshot({path:join(screenshotDir,'watch-hero-score-2048.png'),animations:'disabled'});
      await group('streaming-services').scrollIntoViewIfNeeded();
      await page.screenshot({path:join(screenshotDir,'watch-default-rows-2048.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:950});
    const directPin=group('streaming-services').getByRole('button',{name:'Pin Streaming Services',exact:true});
    assert.equal(await directPin.getAttribute('aria-pressed'),'true');
    await directPin.click();
    assert.equal(await directPin.getAttribute('aria-pressed'),'false');
    assert.equal(await directPin.locator('[data-morph-current="true"]').textContent(),'Pin');
    assert.deepEqual(await rowSequence(),visibleOrder(defaults),'a shelf stays visible and in place after direct Unpin');
    await directPin.press('Space');
    assert.equal(await directPin.getAttribute('aria-pressed'),'true');
    assert.ok(await directPin.evaluate(node=>document.activeElement===node),'active pin toggle retains keyboard focus');
    const pinFace=directPin.locator('[data-morph-current="true"]');
    for (const [width,height,pref] of [[2560,1440,'no-preference'],[390,720,'reduce']]) {
      await page.setViewportSize({width,height});
      await page.emulateMedia({reducedMotion:pref});
      await directPin.scrollIntoViewIfNeeded();
      const bounds=()=>directPin.evaluate(node=>[node.offsetWidth,node.offsetHeight,node.getBoundingClientRect().right]);
      const before=await bounds();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-pin-start-'+width+'.png')});
      await directPin.press('Space');
      await pinFace.filter({hasText:/^Pin$/}).waitFor();
      const overlapping=await directPin.evaluate(async node=>{
        const labels=[...node.querySelectorAll('[data-morph-current]')];
        await new Promise(requestAnimationFrame);
        await new Promise(requestAnimationFrame);
        return labels.flatMap(label=>label.getAnimations().map(anim=>anim.transitionProperty));
      });
      if(pref==='no-preference')assert.ok(overlapping.includes('translate'),'normal motion swaps the label inside the fixed button');
      else assert.deepEqual(overlapping,[],'reduced motion presents the final label immediately');
      assert.deepEqual(await bounds(),before,'pin text changes cannot shift the button or its neighbors');
      assert.ok(await directPin.evaluate(node=>node===document.activeElement),'morph leaves keyboard focus on the same button');
      if(pref==='no-preference'&&screenshotDir){
        await pinFace.evaluate(node=>node.getAnimations().forEach(anim=>{anim.pause();anim.currentTime=70;}));
        await page.screenshot({path:join(screenshotDir,'watch-pin-mid-'+width+'.png')});
        await pinFace.evaluate(node=>node.getAnimations().forEach(anim=>anim.finish()));
      }
      await directPin.press('Space');
      await pinFace.filter({hasText:/^Pinned$/}).waitFor();
      assert.deepEqual(await bounds(),before,'interrupting the label swap keeps its geometry');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-pin-end-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:950});
    await page.emulateMedia({reducedMotion:'reduce'});
    await openCustomize();
    assert.deepEqual(await controlSequence(),defaults);
    assert.equal(await nextToggle.isChecked(),false,'Next episodes starts opted out');
    const assertToggleAxis=async()=>{
      const hero=await custom.getByRole('checkbox',{name:'Cinematic hero',exact:true}).boundingBox();
      const section=await control('movie').getByRole('checkbox').boundingBox();
      assert.ok(hero&&section&&Math.abs(hero.x-section.x)<2,'the drag grip leaves all Home toggles on the same axis');
    };
    await assertToggleAxis();

    // The full pointer gesture previews order without altering Home until drop.
    // Escape leaves both the layout and the pin state intact.
    const grip=control(launchers[0]).locator('[data-ui="watch-home-reorder-grip"]');
    const target=control(launchers[2]);
    await page.emulateMedia({reducedMotion:'no-preference'});
    const dragPastTarget=async()=>{
      // Keep the drop away from the dialog edge where native drag auto-scrolls.
      await target.evaluate(row=>row.scrollIntoView({block:'center',behavior:'instant'}));
      await grip.hover();
      const bounds=await target.boundingBox();
      assert.ok(bounds);
      const x=bounds.x+bounds.width/3,y=bounds.y+bounds.height*.75;
      assert.ok(await target.evaluate((row,point)=>row.contains(document.elementFromPoint(point.x,point.y)),{x,y}));
      await page.mouse.down();
      await page.mouse.move(x,y,{steps:10});
      await page.mouse.move(x+2,y);
      await target.locator('xpath=self::*[@data-drop-edge="after"]').waitFor();
    };
    await dragPastTarget();
    assert.equal(await control(launchers[0]).getAttribute('data-dragging'),'true');
    assert.deepEqual(await controlSequence(),defaults,'hover only previews the insertion');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-home-row-drag-1440.png')});
    await page.keyboard.press('Escape');
    await page.mouse.up();
    await custom.locator('[data-dragging]').waitFor({state:'hidden'});
    await openCustomize();
    assert.deepEqual(await controlSequence(),defaults,'cancel retains the saved order');

    // Confirm a cross-row drop; then use the existing keyboard control to
    // restore defaults without resetting any preferences.
    await page.emulateMedia({reducedMotion:'reduce'});
    await dragPastTarget();
    await page.mouse.up();
    assert.deepEqual(await controlSequence(),['resume','streaming-services','next',launchers[2],launchers[0],'movie','series']);
    assert.deepEqual(await rowSequence(),visibleOrder(await controlSequence()));
    const putBack=control(launchers[0]).getByRole('button',{name:/Move .+ up/});
    await putBack.press('Enter');
    assert.deepEqual(await controlSequence(),defaults);


    // Every shortcut can cross the personal sections and both popular shelves
    // without first unpinning; keyboard focus follows it through all moves.
    for(const id of launchers){
      const before=await controlSequence();
      const direction=control(id).getByRole('button',{name:/Move .+ down/});
      const pin=group(id).locator('[data-morph-current="true"]').filter({hasText:/^Pinned$/});
      await pin.waitFor();
      for(let index=before.indexOf(id);index<before.length-1;index++){
        assert.ok(await direction.isEnabled(),'pinned '+id+' can move below '+before[index+1]);
        await direction.press('Enter');
      }
      const order=[...before.filter(section=>section!==id),id];
      assert.deepEqual(await controlSequence(),order);
      assert.deepEqual(await rowSequence(),visibleOrder(order));
      assert.ok(await pin.isVisible());
      await page.waitForFunction(id=>document.activeElement?.closest('[data-home-section-control]')?.getAttribute('data-home-section-control')===id&&
        document.activeElement?.getAttribute('data-home-section-move')==='-1',id);
      await control(id).getByRole('button',{name:/^Unpin /}).click();
      assert.equal(await pin.count(),0);
      assert.deepEqual(await rowSequence(),visibleOrder(order),'unpin does not jump the row');
      await control(id).getByRole('button',{name:/^Pin /}).click();
      await pin.waitFor();
      assert.deepEqual(await rowSequence(),visibleOrder(order),'repin does not jump the row');
    }

    // Move one back from the bottom across both feed rows, then verify Home
    // and Customize rehydrate the same order after a full app reload.
    const expected=['resume','next','movie','series',...launchers];
    assert.deepEqual(await controlSequence(),expected);
    const discoverUp=control(launchers[0]).getByRole('button',{name:/Move .+ up/});
    await discoverUp.press('Enter');
    await discoverUp.press('Enter');
    const persisted=['resume','next',launchers[0],'movie','series',...launchers.slice(1)];
    assert.deepEqual(await controlSequence(),persisted);
    assert.deepEqual(await rowSequence(),visibleOrder(persisted));
    await homeAppearance.close();
    await directPin.press('Enter');
    await homeAppearance.open();
    assert.equal(await directPin.getAttribute('aria-pressed'),'false');
    await control('streaming-services').getByRole('button',{name:'Pin Streaming Services',exact:true}).waitFor();
    assert.deepEqual(await rowSequence(),visibleOrder(persisted),'pin state never overrides custom row order');
    await page.reload();
    await enterWatch.or(board).first().waitFor();
    if(await enterWatch.isVisible())await enterWatch.click();
    await board.locator('[data-home-resume] [data-ui="wide-card"]').first().waitFor();
    // A row participates in ordering before its offscreen posters mount.
    await board.locator('[data-home-spotlight="series"] [data-ui="media-row-title"]').waitFor();
    assert.deepEqual(await rowSequence(),visibleOrder(persisted));
    assert.equal(await directPin.getAttribute('aria-pressed'),'false','inline pin state survives app reload');
    await openCustomize();
    assert.deepEqual(await controlSequence(),persisted);
    await control('streaming-services').getByRole('button',{name:'Pin Streaming Services',exact:true}).click();
    assert.equal(await directPin.getAttribute('aria-pressed'),'true','Customize shares the same pin state');
    await page.setViewportSize({width:390,height:900});
    await assertToggleAxis();
    await custom.getByRole('button',{name:'Restore default layout'}).click();
    assert.deepEqual(await controlSequence(),defaults);
    assert.deepEqual(await rowSequence(),visibleOrder(defaults));
    assert.equal(await nextToggle.isChecked(),false,'reset restores the opt-in default');
    await homeAppearance.close();
    await assertScore();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-hero-score-390.png'),animations:'disabled'});
    await group('streaming-services').scrollIntoViewIfNeeded();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-default-rows-390.png'),animations:'disabled'});
    await openCustomize();
    assert.ok(await custom.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'compact Customization controls fit');
    console.log('PASS: inline and Customize pin actions stay synchronized, preserve visibility and row order, keep keyboard focus, survive restart, and reset at 390px.');
  }finally{await page.close();}
}
