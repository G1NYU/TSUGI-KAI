import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchTasteAnswerBreakBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(10_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    await page.addInitScript({content:
      '('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
        const fixture=window.__stremioFixture, host=window.aiostreamsApp, send=host.send.bind(host);
        host.mediaPlanner=true;
        host.send=message=>{
          if(message.type==='media-planner-request'){
            fixture.answerQuestion=answer=>fixture.emitPlayer({type:'media-planner-result',request:message.request,data:{status:'answered',answer}});
            return;
          }
          return send(message);
        };
      }.toString()+')();'});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] [data-profile-id="1"]').click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Your Taste',exact:true}).press('Enter');
    const settings=watch.locator('[data-ui="media-planner-key-menu"]').first();
    await settings.locator('summary').press('Enter');
    await settings.getByRole('combobox',{name:'AI provider'}).selectOption('gemini');
    await settings.getByLabel('API key',{exact:true}).fill('not-a-real-credential');
    await settings.getByRole('button',{name:'Use for this session',exact:true}).press('Enter');
    await settings.getByRole('button',{name:'Clear key',exact:true}).waitFor();
    await settings.locator('summary').press('Enter');

    const command=watch.getByRole('region',{name:'TSUGI Command'});
    const query=command.getByRole('searchbox',{name:'Search or ask'});
    const result=command.getByRole('status').locator('p');
    const ask=async answer=>{
      await query.fill('Can you explain this film?');
      await query.press('Enter');
      await page.waitForFunction(()=>typeof window.__stremioFixture.answerQuestion==='function');
      await page.evaluate(text=>{
        window.__stremioFixture.answerQuestion(text);
        delete window.__stremioFixture.answerQuestion;
      },answer);
    };
    await ask(' \n \t ');
    await command.getByText('The AI provider could not answer. Check your key or try again.',{exact:true}).waitFor();
    assert.equal(await command.getByText(/AI answer · Not checked/).count(),0,'blank responses do not render an answer');
    await ask('The film follows two strangers.');
    await result.getByText('The film follows two strangers.',{exact:true}).waitFor();
    assert.equal(await command.getByRole('button',{name:'Expand answer'}).count(),0);
    const summary='The score starts quietly.';
    const tail='最後の場面では音楽が止まります。 The final cue falls silent.';
    const longAnswer=summary+'\n\n'+Array.from({length:28},(_,index)=>
      (index+1)+'. Piano and strings.').join('\n\n')+'\n\n'+'LongCatalogueTitle'.repeat(12)+'\n\n'+tail;
    assert.ok(new TextEncoder().encode(longAnswer).length<=1600,'fixture respects the bridge response ceiling');
    const measurements=[];
    for(const [width,height] of [[440,900],[2560,1440]]){
      await page.setViewportSize({width,height});
      await ask(longAnswer);
      const disclosure=command.getByRole('button',{name:'Expand answer',exact:true});
      await disclosure.waitFor();
      assert.equal(await result.textContent(),summary);
      await disclosure.press('Enter');
      const collapse=command.getByRole('button',{name:'Collapse answer',exact:true});
      assert.equal(await collapse.getAttribute('aria-expanded'),'true');
      assert.equal(await result.textContent(),longAnswer,'stressed text remains complete and unchanged');
      const geometry=await result.evaluate(el=>{
        const c=el.closest('.tsugi-taste-command'), r=el.getBoundingClientRect();
        const button=el.closest('.tsugi-taste-answer').querySelector('button').getBoundingClientRect();
        return {height:r.height, scrollHeight:el.scrollHeight, clientHeight:el.clientHeight,
          widthOverflow:el.scrollWidth-el.clientWidth, panelOverflow:c.scrollWidth-c.clientWidth,
          actionHeight:button.height, actionGap:button.top-r.bottom, actionBottom:button.bottom, viewportHeight:innerHeight};
      });
      measurements.push({width,...geometry});
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-answer-break-'+width+'.png'),animations:'disabled'});
      if(geometry.scrollHeight>geometry.clientHeight){
        await collapse.press('Shift+Tab');
        assert.equal(await result.evaluate(el=>el===document.activeElement),true,'expanded prose can receive keyboard focus');
        await result.press('End');
        await page.waitForFunction(()=>[...document.querySelectorAll('.tsugi-taste-answer p')].some(el=>
          el===document.activeElement && el.scrollTop+el.clientHeight>=el.scrollHeight-1));
        await result.press('Tab');
        assert.equal(await collapse.evaluate(el=>el===document.activeElement),true,'keyboard can leave the answer and reach Collapse');
      }
      await collapse.press('Space');
      assert.equal(await result.textContent(),summary);
      assert.equal(await disclosure.evaluate(el=>el===document.activeElement),true,'collapse preserves the disclosure focus');
    }
    console.log(JSON.stringify({tasteAnswerStress:measurements}));
    assert.ok(measurements.every(m=>m.height<=Math.min(384,m.viewportHeight*.45)+1 &&
      m.scrollHeight>m.clientHeight && m.widthOverflow<=1 && m.panelOverflow<=1 && m.actionHeight>=44 && m.actionGap>=0 && m.actionBottom<=m.viewportHeight-7),
      'a worst-case expanded answer scrolls vertically instead of launching the disclosure out of view');
    assert.deepEqual(errors,[]);
  } finally {await page.close();}
}
