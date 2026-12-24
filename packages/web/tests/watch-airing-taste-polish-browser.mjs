import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyAiringTastePolish({browser,origin,installDesktopFixture,screenshotDir,baseline=false}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',timezoneId:'Europe/Brussels',reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  const art=await Promise.all(['watch/chooser-anime.webp','watch/desk-anime.webp','watch/watch-anime.webp','watch/watch-taste-waterfront.webp'].map(path=>readFile(new URL('../public/design/'+path,import.meta.url))));
  const proofArt=process.env.TSUGI_AIRING_ART_DIR?await Promise.all([0,1,2].map(i=>readFile(join(process.env.TSUGI_AIRING_ART_DIR,i+'.webp')))):art;
  const titles=['Chibi Godzilla Raids Again Season 4','Chikyuu Daisuki! Kik-kun','Mazenchu'];
  const rows=titles.map((title,i)=>({mal_id:56000+i,title,type:'TV',year:2026,season:'fall',airing:true,rating:'PG-13 - Teens 13 or older',score:8.1,broadcast:{day:'Wednesdays',time:['07:05','07:30','09:50'][i],timezone:'Asia/Tokyo'},images:{webp:{large_image_url:'https://cdn.myanimelist.net/images/anime/7/'+i+'.webp'}}}));
  const snap=async(name)=>{if(screenshotDir)await page.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled'});};
  try {
    await page.clock.install({time:new Date('2026-12-23T08:25:00Z')});
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();
      localStorage.setItem('tsugi-startup-area-v1','"video"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"anime"');
      const f=window.__stremioFixture;f.profiles[0].name='Alex';window.aiostreamsApp.mediaPlanner=true;
      f.profiles[0].collections={favorites:[],queue:[]};
      f.profiles[0].history=[{updatedAt:Date.now()-22*3600000,progress:{itemId:'tt41',mediaType:'movie',title:'A film still in progress',videoId:'tt41',episodeTitle:null,positionMs:3000,durationMs:120000,completed:false}},{updatedAt:Date.now()-24*3600000,progress:{itemId:'mal:56000',mediaType:'series',title:'Chibi Godzilla Raids Again Season 4',videoId:'mal:56000:1:2',episodeTitle:'Episode 2',positionMs:90000,durationMs:120000,completed:false}}];
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify({[JSON.stringify(['movie','tt41','tt41'])]:['https://image.tmdb.org/t/p/w500/taste-3.webp'],[JSON.stringify(['series','mal:56000','mal:56000:1:2'])]:['https://image.tmdb.org/t/p/w500/taste-0.webp']}));
    `});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url()),headers={'access-control-allow-origin':'*'};
      if(url.origin===origin)return route.continue();
      if(url.hostname==='api.tenrai.org')return route.fulfill({headers,json:{data:rows,pagination:{has_next_page:false}}});
      if(url.hostname==='cdn.myanimelist.net'||url.hostname==='image.tmdb.org'){const images=url.hostname==='cdn.myanimelist.net'?proofArt:art;return route.fulfill({headers,contentType:'image/webp',body:images[Number(/(\d)\.webp/.exec(url.pathname)?.[1]??0)%images.length]});}
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const airing=page.locator('[data-ui="anime-schedule-preview"]');
    await airing.getByRole('button',{name:titles[0],exact:true}).waitFor();
    await airing.locator('.tsugi-anime-air-art img').first().waitFor();
    for(const width of [2560,440]){
      await page.setViewportSize({width,height:width===2560?1440:850});
      await airing.scrollIntoViewIfNeeded();
      const resume=page.locator('[data-ui="anime-continue"] .tsugi-anime-resume-row').first();
      await resume.waitFor();
      await resume.scrollIntoViewIfNeeded();
      if(!baseline)await resume.locator('.tsugi-anime-air-strip :is(img,canvas)').waitFor();
      const resumePaint=await resume.evaluate(row=>{
        const art=row.querySelector('.tsugi-anime-resume-art').getBoundingClientRect();
        const strip=row.querySelector('.tsugi-anime-air-strip');
        const progress=row.querySelector('progress');
        return {ratio:art.width/art.height,grayscale:strip&&getComputedStyle(strip).filter,progress:progress?.value, painted: [strip,row.querySelector('.tsugi-anime-resume-art')].every(node=>{const art=node?.querySelector('img,canvas');return art instanceof HTMLImageElement?art.complete&&art.naturalWidth>0:art instanceof HTMLCanvasElement&&art.width>0&&art.height>0;})};
      });
      if(!baseline)assert.ok(Math.abs(resumePaint.ratio-16/9)<.02&&resumePaint.grayscale==='grayscale(1)'&&resumePaint.progress===75&&resumePaint.painted,'Anime Continue Watching retains color thumbnail, monochrome strip and progress');
      const bounds=await airing.locator('.tsugi-anime-air-row').evaluateAll(nodes=>nodes.map(row=>{
        const art=row.querySelector('.tsugi-anime-air-art'),r=art.getBoundingClientRect(),box=row.getBoundingClientRect();
        const strip=row.querySelector('.tsugi-anime-air-strip');
        return {width:r.width,height:r.height,rowWidth:box.width,rowHeight:box.height,strip:strip?getComputedStyle(strip).filter:null};
      }));
      assert.ok(bounds.every(x=>Math.abs(x.width/x.height-16/9)<.02),'landscape poster ratio is preserved');
      assert.ok(bounds.every(x=>Math.abs(x.width-Math.min(88,Math.max(64,width*.06)))<1),'original artwork width is preserved');
      assert.ok(bounds.every(x=>baseline?x.strip===null:x.strip==='grayscale(1)'),JSON.stringify(bounds));
      await airing.getByRole('button',{name:titles[0],exact:true}).focus();
      assert.ok(await airing.getByRole('button',{name:titles[0],exact:true}).evaluate(el=>el===document.activeElement));
      await airing.getByRole('button',{name:titles[0],exact:true}).evaluate(el=>el.blur());
      if(width===2560)await page.evaluate(()=>document.querySelector('.tsugi-anime-air-zone')?.closest('.tsugi-watch-panel')?.scrollTo(0,0));
      await snap('airing-'+width);
    }
    await page.setViewportSize({width:2560,height:1440});
    await airing.getByRole('button',{name:titles[0],exact:true}).press('Enter');
    await page.getByRole('button',{name:'Close title',exact:true}).click();
    await page.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Your Taste',exact:true}).click();
    const taste=page.locator('[data-ui="watch-taste"]');
    const timeline=taste.getByRole('group',{name:'Activity by day'});
    const form=taste.locator('.tsugi-taste-command-form');
    await form.getByRole('combobox',{name:'Search in'}).waitFor();
    for(const width of [2560,440]){
      await page.setViewportSize({width,height:width===2560?1440:850});
      await form.scrollIntoViewIfNeeded();
      const geometry=await form.evaluate(el=>{
        const [select,input,button]=el.querySelectorAll(':scope > select,:scope > input,:scope > button');
        const b=node=>node.getBoundingClientRect();
        const css=getComputedStyle(select);
        return {paddingTop:css.paddingTop,paddingBottom:css.paddingBottom,align:css.textAlign,vertical:css.alignItems,horizontal:css.justifyContent,select:b(select).height,input:b(input).height,button:b(button).height,overflow:el.scrollWidth-el.clientWidth};
      });
      console.log('Taste search',width,geometry);
      if(!baseline){assert.equal(geometry.paddingTop,geometry.paddingBottom);assert.equal(geometry.align,'start');assert.equal(geometry.vertical,'center');assert.equal(geometry.horizontal,'flex-start');assert.ok(geometry.overflow<=1);}
      assert.equal(await timeline.getByRole('button').count(),7);
      assert.ok(await timeline.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'day lanes fit');
      const settings=taste.locator('[data-ui="media-planner-key-menu"]');
      await settings.locator('summary').click();
      await settings.getByRole('combobox',{name:'AI provider'}).waitFor();
      const plannerFits=await settings.evaluate(el=>{const edge=el.getBoundingClientRect();return [...el.querySelectorAll('p,label,select,input')].every(node=>{const b=node.getBoundingClientRect();return b.left>=edge.left-1&&b.right<=edge.right+1;});});
      assert.ok(plannerFits,'expanded AI provider controls fit content at '+width);
      await settings.locator('summary').click();

      await timeline.getByRole('button',{pressed:true}).press('ArrowLeft');
      assert.ok(await timeline.getByRole('button',{pressed:true}).evaluate(el=>el===document.activeElement));
      await timeline.getByRole('button',{pressed:true}).press('End');
      await timeline.getByRole('button',{pressed:true}).evaluate(el=>el.blur());
      await form.scrollIntoViewIfNeeded();
      if(!baseline && width===2560){
        const hero=taste.locator('.tsugi-taste-hero[data-taste-bleed]');
        const box=await hero.boundingBox();
        assert.ok(box && box.y+box.height>4 && box.y+box.height<1440-4,'hero handoff visible');
        const clip={x:Math.floor(box.x+box.width-24),y:Math.floor(box.y+box.height-2),width:1,height:5};
        const strip=await page.screenshot({clip});
        const pixels=await page.evaluate(async data=>{
          const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
          const canvas=document.createElement('canvas');canvas.width=1;canvas.height=5;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
          return [0,4].map(y=>Array.from(ctx.getImageData(0,y,1,1).data));
        },strip.toString('base64'));
        assert.ok(pixels[0].every((v,i)=>Math.abs(v-pixels[1][i])<=4),'Taste canvas blends at hero bottom: '+JSON.stringify(pixels));
        console.log('Taste ambient handoff',JSON.stringify(pixels));
      }
      await snap('taste-'+width);
      if(!baseline){
        assert.ok(await timeline.locator('[data-available=false]').count()>0,'unknown local activity remains distinguishable from zero');
        const selectedDate=timeline.getByRole('button',{pressed:true}).locator('.tsugi-taste-timeline-date');
        const dateStyle=await selectedDate.evaluate(el=>({shadow:getComputedStyle(el).boxShadow,border:getComputedStyle(el).borderBottomWidth,bg:getComputedStyle(el).backgroundColor}));
        assert.equal(dateStyle.shadow,'none','selected day has no bottom hard line');
        assert.equal(dateStyle.border,'0px');
        assert.notEqual(dateStyle.bg,'rgba(0, 0, 0, 0)','selection uses color difference');
        assert.ok(await timeline.locator('.tsugi-taste-timeline-cell').evaluateAll(cells=>cells.every(cell=>getComputedStyle(cell).borderBottomWidth==='0px')),'activity lanes are separated by tonal surfaces, not hard lines');
      }
    }
    if(!baseline && process.env.TSUGI_VERIFY_TYPOGRAPHY==='1'){
      // Exercise the real hero's CSS with multilingual title samples, without altering saved data.
      const headline=taste.locator('.tsugi-taste-hero-copy h2');
      const cdp=await page.context().newCDPSession(page);
      await cdp.send('DOM.enable');await cdp.send('CSS.enable');
      const {root}=await cdp.send('DOM.getDocument');
      const {nodeId}=await cdp.send('DOM.querySelector',{nodeId:root.nodeId,selector:'.tsugi-taste-hero-copy h2'});
      assert.ok(nodeId,'real Taste hero heading exists');
      console.log('Taste typography roles',await taste.evaluate(el=>[...el.querySelectorAll('.tsugi-taste-hero-copy h2,.tsugi-taste-hero-masthead h3')].map(n=>({text:n.textContent,computed:getComputedStyle(n).fontFamily,size:getComputedStyle(n).fontSize,weight:getComputedStyle(n).fontWeight,display:getComputedStyle(n).getPropertyValue('--tsugi-display'),desk:getComputedStyle(n).getPropertyValue('--desk-display')}))));

      for(const width of [2560,440]){
        await page.setViewportSize({width,height:width===2560?1440:850});
        for(const [sample,lang] of [['L’été à Paris','fr'],['Вечерний поезд','ru'],['東京リベンジャーズ','ja'],['하늘과 바다','ko']]){
          await headline.evaluate((el,{sample,lang})=>{el.textContent=sample;el.lang=lang;},{sample,lang});
          await page.evaluate(()=>document.fonts.ready);
          const {fonts}=await cdp.send('CSS.getPlatformFontsForNode',{nodeId});
          assert.ok(fonts.some(font=>font.glyphCount>0),sample+' rendered actual glyphs');
          if(lang==='fr')assert.ok(fonts.some(font=>/Outfit/i.test(font.familyName)),sample+' renders Outfit');
          assert.ok(fonts.every(font=>!/LastResort/i.test(font.familyName)),sample+' has no missing glyph fallback');
          const boxes=await headline.evaluate(el=>{const r=document.createRange();r.selectNodeContents(el);const b=el.getBoundingClientRect();return [...r.getClientRects()].map(x=>({left:x.left-b.left,right:b.right-x.right}));});
          assert.ok(boxes.every(box=>box.left>=-2&&box.right>=-2),sample+' fits hero '+JSON.stringify(boxes));
          console.log('Actual hero glyphs',width,lang,fonts.map(f=>[f.familyName,f.glyphCount]));
        }
      }
      await cdp.detach();
    }
    console.log('PASS: Airing aspect and width, title navigation, Taste controls, seven-day navigation and compact layout.');
  }finally{await page.close();}
}
