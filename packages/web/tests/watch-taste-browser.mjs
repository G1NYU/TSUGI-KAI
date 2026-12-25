import { assertDropdownDesign } from './dropdown-design-browser.mjs';
import { assertNestedSelectionRail } from './nested-selection-rail-browser.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchTasteBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',timezoneId:'Europe/Brussels',reducedMotion:'reduce'});
  page.setDefaultTimeout(15_000);
  const remote=[];
  try{
    const art=await Promise.all(['watch/watch-anime.webp','watch/watch-movies.webp','shared/hero-train.webp','watch/desk-aio.webp','watch/chooser-anime.webp','watch/desk-movies.webp','watch/chooser-hero.webp','watch/watch-hero.webp']
      .map(path=>readFile(new URL('../public/design/'+path,import.meta.url))));
    await page.clock.install({time:new Date('2026-12-19T20:32:00Z')});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.continue();
      remote.push(url);
      if(url.startsWith('https://image.tmdb.org/t/p/w500/taste-'))
        return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:art[Number(/taste-(\d)/.exec(url)?.[1]??0)]});
      if(url==='https://api.mangadex.org/statistics/chapter/12345678-1234-4234-8234-123456789012')
        return route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({result:'ok',statistics:{
          '12345678-1234-4234-8234-123456789012':{comments:{threadId:1069290,repliesCount:12}},
        }})});
      if(url.includes('/anime/90')||url.includes('/anime?genres=10')){
        const anime=(id,title,poster)=>({mal_id:id,type:'TV',rating:'PG-13 - Teens 13 or older',title,genres:[{name:'Fantasy'}],
          images:{webp:{large_image_url:'https://image.tmdb.org/t/p/w500/taste-'+poster+'.webp'}}});
        return route.fulfill({contentType:'application/json',headers:{'access-control-allow-origin':'*'},body:JSON.stringify({
          data:url.includes('/anime/90')?anime(90,'Anime watched',0):[anime(90,'Anime watched',0),anime(91,'The Skybound Atlas',0),anime(92,'Night Market Signals',2),anime(93,'Draw the Horizon',1)]})});
      }
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      const mark=(mediaType,itemId,title,completed=true,updatedAt=Date.now())=>({updatedAt,progress:{
        itemId,mediaType,title,videoId:itemId,episodeTitle:null,positionMs:completed?120000:1000,durationMs:120000,completed}});
      host.mediaPlanner=true;
      host.communityThreads=['welcome'];
      host.communityMediaThreads=true;
      host.traktHype=true;
      host.traktTracking=false;
      f.traktAccount={connected:false,enabled:false,busy:false,name:null,queued:0,needsReview:false,problem:null,device:null};
      f.traktCommands=[];
      f.traktApprove=false;
      f.traktRequests=[];
      f.communityRequests=[];f.githubExportRequests=[];
      localStorage.setItem('aiostreams-desktop-music-remember-v1','true');
      localStorage.setItem('tsugi-recent-music-v1',JSON.stringify([{sourceId:'test-source',playedAt:Date.now()-65*60000,track:{id:'track-1',title:'Night Platform',artist:'Signal Drift'}}]));
      localStorage.setItem('tsugi-watch-artwork-v2:1',JSON.stringify(Object.fromEntries([
        ['movie','tt41',1],['series','tt61',2],['anime','mal:90',0],['movie','tt43',2],
        ['series','tt10',3],['movie','tt11',4],['series','tt12',5],['movie','tt13',6],['series','tt14',7],
      ].map(([kind,id,art])=>[JSON.stringify([kind,id,id]),['https://image.tmdb.org/t/p/w500/taste-'+art+'.webp']]))));
      f.profiles[0].name='Alex';
      f.profiles[0].collections={favorites:[],queue:[]};
      f.profiles[0].history=[
        mark('movie','tt41','Dusk on the Coast',true,Date.now()-135*60000),
        mark('series','tt61','The City After Dark',true,Date.now()-28*3600000),
        mark('anime','mal:90','The Last Train Home',true,Date.now()-80*60000),
        mark('movie','tt43','A film still in progress',false,Date.now()-28*60000),
      ];
      for (const [i,hours] of [74,79,98,110,129,137,142].entries()) {
        f.profiles[0].history.push(mark(i%2?'movie':'series','tt1'+i,'Earlier watch '+i,true,Date.now()-hours*3600000));
      }
      f.tasteRequests=[]; f.plannerRequests=0; f.mediaQuestions=[]; f.hypeRequests=[];
      f.finishAnother=()=>f.profiles[0].history.unshift(mark('movie','tt42','More recent film'));
      host.send=message=>{
        if(message.type==='github-progress-export'){
          const {repository,payload}=message.export;
          f.githubExportRequests.push({repository,backup:JSON.parse(payload)});
          const opened=f.githubExportRequests.length>1;
          return queueMicrotask(()=>f.emitPlayer({type:'github-progress-export-result',request:message.request,
            file:opened?'tsugi-manga-progress-fixture.json':null,error:opened?null:'github-backup-not-private'}));
        }
        if(message.type==='open-community'){
          f.communityRequests.push(message.key);
          return queueMicrotask(()=>f.emitPlayer({type:'open-community-result',request:message.request,opened:f.communityRequests.length>1}));
        }
        if(message.type==='media-planner-request' && message.query.kind==='media-question') {
          const {key,...data}=message.query;
          f.mediaQuestions.push(data);
          f.finishQuestion=(answer)=>f.emitPlayer({type:'media-planner-result',request:message.request,data:{status:'answered',answer:answer ?? (message.query.prompt==='Who directed Inception?'?'Christopher Nolan directed Inception.':'An original score is composed for the film.')}});
          return;
        }
        if(message.type==='media-planner-request') f.plannerRequests++;
        if(message.type==='read-request'&&message.action?.kind==='history') {
          return queueMicrotask(()=>f.emitPlayer({type:'read-result',request:message.request,error:null,data:{
            nodes:[{manga:{title:'To the Night Market'},name:'Chapter 8',isRead:true,mangaDexChapterId:'12345678-1234-4234-8234-123456789012',lastReadAt:Date.now()-115*60000}],
          }}));
        }
        const request=message.action?.action;
        if(message.type==='stremio-request'&&request?.kind==='trakt'){
          const {command,enabled}=request.action;
          const state=f.traktAccount;
          f.traktCommands.push(command);
          if(command==='begin')state.device={userCode:'ABCD-123',verificationUrl:'https://auth.trakt.tv/activate',secondsRemaining:600,pollAfterSeconds:1};
          if(command==='poll'&&f.traktApprove){state.connected=true;state.name='Fixture viewer';state.device=null;}
          if(command==='cancel')state.device=null;
          if(command==='enable')state.enabled=enabled;
          if(command==='disconnect'){state.connected=false;state.enabled=false;state.name=null;}
          return queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,data:{...state,profileId:message.action.profileId}}));
        }
        if(message.type==='stremio-request'&&request?.kind==='trakt-themes'){
          f.traktRequests.push(request.itemId);
          return queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,data:{
            profileId:message.action.profileId,itemId:request.itemId,mediaType:request.mediaType,
            themes:request.itemId==='tt41'?{good:['The cast makes the quiet scenes work.'],bad:['The opening stretches the setup.'],commentCount:24}:null,
          }}));
        }
        if(message.type==='stremio-request'&&request?.kind==='tmdb-reviews'){
          f.hypeRequests.push(request.itemId);
          const failure=request.itemId==='tt61'&&f.hypeRequests.filter(id=>id==='tt61').length===1;
          return queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:failure?'tmdb-network':null,data:{
            profileId:message.action.profileId,itemId:request.itemId,mediaType:request.mediaType,reviews:request.itemId==='tt41'
              ?[{id:'511111111111111111111111',author:'CinemaFan',rating:8,createdAt:'2026-12-19T13:00:00Z',content:'SPOILER BODY'}]:[],
          }}));
        }
        if(message.type==='stremio-request'&&(request?.kind==='tmdb-title'||request?.kind==='mal-anime-list')){
          const tag=(mediaType,id,name,imdbId,poster=0)=>({id:'tmdb:'+(mediaType==='series'?'tv':'movie')+':'+id,tmdbId:id,mediaType,name,imdbId,description:'A night train leaves the coast and a traveler tries to find their way home.',
            poster:'https://image.tmdb.org/t/p/w500/taste-'+poster+'.webp',releaseInfo:'2025'});
          if(request.kind==='tmdb-title'&&document.querySelector('[data-ui="watch-taste"]:not([hidden])')) f.tasteRequests.push(request.itemId);
          const item=request.itemId==='tt61'?{...tag('series',61,'Series watched','tt61',2),related:[tag('series',62,'Room at the Edge','tt62',2),tag('series',63,'Found in the Static','tt63',0),tag('series',64,'The Glass Station','tt64',1)]}
            :['tt44','tmdb:movie:44'].includes(request.itemId)?tag('movie',44,'The Amber Hour','tt44',1)
            :request.itemId==='tt42'?{...tag('movie',42,'More recent film','tt42',1),related:[tag('movie',45,'Cloud Harbour','tt45',1)]}
            :{...tag('movie',41,'Movie watched','tt41',1),related:[tag('movie',43,'A film still in progress','tt43'),tag('movie',44,'The Amber Hour','tt44',1),tag('movie',46,'Another Tide','tt46',2),tag('movie',47,'Echoes Through Glass','tt47',0)]};
          queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,error:null,data:{
            profileId:message.action.profileId,...(request.kind==='mal-anime-list'?{entries:[],matches:[]}:{item}),
          }}));
          return;
        }
        return send(message);
      };
    }.toString()+')();'});
    await page.goto(origin);
    if (await page.locator('[data-page="direct-watch"] [data-ui="watch-profile-picker"]').count()===0) {
      await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    }
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').locator('[data-profile-id="1"]').click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    const nav=watch.getByRole('navigation',{name:'Watch navigation'});
    await nav.getByRole('button',{name:'Your Taste',exact:true}).press('Enter');
    const taste=watch.locator('[data-ui="watch-taste"]');
    const greeting=taste.locator('.tsugi-taste-hero-masthead > h3');
    await watch.getByRole('heading',{name:'Good evening, Alex',exact:true}).waitFor();
    assert.equal(await taste.locator('.tsugi-taste-topline').getByRole('button',{name:/^(Daily|Hype)$/}).count(),0);
    assert.equal(await taste.getByRole('navigation',{name:'Journal sections'}).count(),0);
    const clock=taste.locator('.tsugi-taste-clock');
    const clockTime=clock.locator('.sr-only');
    assert.match(await clock.innerText(),/Saturday,? 19 December/);
    assert.equal(await clockTime.textContent(),'21:32');
    const weekRegion=taste.getByRole('region',{name:'This week',exact:true});
    const timeline=weekRegion.getByRole('group',{name:'Activity by day'});
    const showStats=weekRegion.locator('summary').filter({hasText:'Technical stats'});
    const stats=weekRegion.getByRole('region',{name:'Technical stats'});
    const statsCounts=stats.locator('.tsugi-taste-technical-counts dd');
    const statsBreakdown=stats.locator('.tsugi-taste-technical-breakdown dd');
    const journalLink=nav.getByRole('button',{name:'Your Taste',exact:true});
    assert.equal(await journalLink.locator('svg[data-tsugi-icon="Journal"]').count(),1);
    assert.equal(await watch.locator('.tsugi-watch-heading-copy > p').count(),0);

    const mediaLibrary=taste.getByRole('region',{name:'Media library',exact:true});
    const tabs=mediaLibrary.getByRole('group',{name:'Library views'});
    const watchFilters=mediaLibrary.getByRole('group',{name:'Filter media'});
    const feature=taste.getByRole('region',{name:'Daily watch journal'});
    const command=taste.getByRole('region',{name:'TSUGI Command'});
    const query=command.getByRole('searchbox',{name:'Search or ask'});
    const wave=taste.getByRole('button',{name:'Open TSUGI Command',exact:true});
    const crtTime=command.locator('.tsugi-taste-crt-top time');
    assert.equal(await command.locator('.tsugi-taste-crt-neck,.tsugi-taste-crt-base').count(),0,'CRT casing has no external stand or feet');
    assert.match(await crtTime.textContent(),/^\d{2}:\d{2}:\d{2} UTC$/);
    assert.equal((await crtTime.getAttribute('datetime')).slice(11,19),(await crtTime.textContent()).slice(0,8),'CRT clock is actual UTC time');
    assert.equal(await wave.getAttribute('data-signal-state'),'standby');
    await feature.getByRole('heading',{name:'A film still in progress',exact:true}).waitFor();
    if(screenshotDir) {
      for(const [width,height] of [[2560,1440],[2048,1124],[1440,900],[440,900],[390,850]]){
        await page.setViewportSize({width,height});
        await taste.evaluate(el=>el.closest('main').scrollTo({top:0,behavior:'instant'}));
        await page.evaluate(()=>document.fonts.ready);
        await taste.locator('.tsugi-taste-hero-art img').first().evaluate(img=>img.decode());
        const caseBottomDelta=await command.evaluate(el=>Math.abs(el.getBoundingClientRect().bottom-el.querySelector('.tsugi-taste-crt-case').getBoundingClientRect().bottom));
        assert.ok(caseBottomDelta<=1,'CRT section ends at its casing at '+width+'px');
        const prompt=await command.locator('.tsugi-taste-command-form').evaluate(form=>Array.from(form.children).map(el=>{const style=getComputedStyle(el),rect=el.getBoundingClientRect();return {tag:el.tagName,center:rect.y+rect.height/2,height:rect.height,alignment:style.alignItems,appearance:style.appearance};}));
        const [scope,search,submit]=prompt;
        assert.ok(prompt.every(control=>control.height>=44),'CRT control height '+JSON.stringify(prompt));
        assert.ok(Math.abs(search.center-submit.center)<=1&& (width<=440||Math.abs(scope.center-search.center)<=1),'CRT prompt controls align '+JSON.stringify(prompt));
        if(scope.appearance==='base-select')assert.equal(scope.alignment,'center','native custom picker label is centered in its field');
        console.log('TASTE_PROMPT_ALIGNMENT',width,JSON.stringify(prompt));
        await page.screenshot({path:join(screenshotDir,'taste-crt-idle-'+width+'.png'),animations:'disabled'});
      }
      await page.setViewportSize({width:1440,height:900});
    }
    if(process.env.TASTE_CRT_VISUAL_ONLY==='1')return;

    await showStats.press('Enter');
    assert.deepEqual(await statsCounts.allTextContents(),['11','10','1']);
    assert.deepEqual(await statsBreakdown.allTextContents(),['5','5','1']);
    await showStats.press('Enter');
    const surfaces=await taste.evaluate(el=>['.tsugi-taste-command','.tsugi-taste-journal','.tsugi-taste-media']
      .map(selector=>getComputedStyle(el.querySelector(selector)).backgroundImage));
    assert.deepEqual(surfaces,['none','none','none'],'the three working areas do not gain panel wrappers');
    const progress=await feature.getByRole('progressbar',{name:'Watch progress'}).evaluate(el=>({value:el.value,max:el.max}));
    assert.ok(progress.value>0&&progress.value<progress.max,'featured progress comes from the actual saved playback record');
    assert.equal(await feature.getByText('Bitrate',{exact:true}).count(),0,'no inert diagnostics are advertised');
    const mission=taste.getByRole('region',{name:'Mission Brief',exact:true});
    const missionTitle=mission.getByRole('combobox',{name:'Briefing title',exact:true});
    assert.ok(await mission.getByRole('button',{name:/Build mood mix/}).isEnabled(),'Mood Mix works without an AI key');
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[],'opening Mission Brief sends nothing');
    for(const width of [2560,2048,390]) {
      await page.setViewportSize({width,height:width===2560?1440:width===2048?1124:850});
      await page.emulateMedia({reducedMotion:width===390?'reduce':'no-preference'});
      await missionTitle.click();
      const menu=page.getByRole('listbox');
      const viewport=menu.locator('.UI-Select__viewport');
      await viewport.waitFor();
      await assertDropdownDesign(menu,'.UI-Select__item');
      const max=await viewport.evaluate(el=>el.scrollHeight-el.clientHeight);
      assert.ok(max>24,'the populated briefing picker must actually scroll');
      await viewport.evaluate(el=>{el.scrollTop=0;});
      await viewport.hover();
      await page.mouse.wheel(0,Math.ceil(max/2));
      await page.waitForFunction(()=>document.querySelector('[role=listbox] .UI-Select__viewport')?.scrollTop>0);
      for(const [name,position] of [['top',0],['middle',Math.round(max/2)],['bottom',max]]) {
        await viewport.evaluate((el,top)=>{el.scrollTop=top;},position);
        await page.waitForFunction(({position,max})=>{
          const el=document.querySelector('[role=listbox] .UI-Select__viewport');
          if(!el)return false;
          const style=getComputedStyle(el),fadeTop=parseFloat(style.getPropertyValue('--tsugi-fade-start')),fadeBottom=parseFloat(style.getPropertyValue('--tsugi-fade-end'));
          return style.maskImage!=='none'&&Math.abs(fadeTop-Math.min(76,position))<2&&Math.abs(fadeBottom-Math.min(76,max-position))<2;
        },{position,max});
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-scroll-fade-'+name+'-'+width+'.png')});
      }
      await page.keyboard.press('End');
      await page.waitForFunction(()=>getComputedStyle(document.querySelector('[role=listbox] .UI-Select__viewport')).maskImage==='none');
      await page.keyboard.press('Escape');
      await menu.waitFor({state:'hidden'});
      await page.waitForFunction(()=>document.activeElement?.matches('.tsugi-taste-mission-select'));
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize({width:1440,height:900});
    console.log('PASS: Briefing title shows the reference fade at top, middle and bottom, with keyboard readability and focus restoration.');

    await command.getByRole('searchbox').fill('What are the critics saying?');
    await query.press('Enter');
    await command.getByRole('status').getByText(/Add an AI key in AI settings/).waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.plannerRequests),0);
    await query.fill('');
    await feature.getByRole('button',{name:'Dusk on the Coast',exact:true}).press('Enter');
    await feature.getByRole('heading',{name:'Dusk on the Coast',exact:true}).waitFor();
    const libraryMedia=mediaLibrary.locator('.tsugi-taste-library-grid button');
    await watchFilters.getByRole('button',{name:'Series',exact:true}).focus();
    await page.keyboard.press('ArrowRight');
    assert.equal(await watchFilters.getByRole('button',{name:'Anime',exact:true}).getAttribute('aria-pressed'),'true');
    assert.deepEqual(await libraryMedia.locator('strong').allTextContents(),['The Last Train Home']);
    await watchFilters.getByRole('button',{name:'All',exact:true}).click();
    await tabs.getByRole('button',{name:'Taste Builder',exact:true}).click();
    const builder = taste.getByRole('region',{name:'Taste Builder',exact:true});
    const activity = taste.getByRole('region',{name:'Activity',exact:true});
    const filter = name => mediaLibrary.getByRole('group',{name:'Filter suggestions'}).getByRole('button',{name,exact:true});
    await builder.getByRole('button',{name:'The Skybound Atlas',exact:true}).waitFor();
    const settings = taste.locator('[data-ui="media-planner-key-menu"]');
    const keyToggle = settings.locator('summary');
    await keyToggle.press('Enter');
    const provider = settings.getByLabel('AI provider');
    assert.equal(await provider.inputValue(),'none');
    await provider.selectOption('gemini');
    const input = settings.getByLabel('API key',{exact:true});
    await input.fill('AQ.fake-browser-credential');
    await settings.getByRole('button',{name:'Use for this session'}).press('Enter');
    await settings.getByText('Key ready for this session on this device. It isn’t saved or synced.').waitFor();
    assert.equal(await input.inputValue(),'');
    assert.equal(await page.evaluate(()=>JSON.stringify(localStorage).includes('AQ.fake-browser-credential')),false);
    assert.equal(await page.evaluate(()=>window.__stremioFixture.plannerRequests),0);
    await keyToggle.press('Enter');
    const scope=command.getByRole('combobox',{name:'Search in'});
    // The supplied terminal commands remain local, and normal media titles stay searchable.
    await scope.selectOption('terminal');
    const runLocal=async value=>{await query.fill(value);await query.press('Enter');};
    const log=command.getByRole('log',{name:'Terminal output'});
    await runLocal('help');await log.getByText('Available commands',{exact:true}).waitFor();
    await runLocal('whoami');await log.getByText('Active profile: Alex',{exact:true}).waitFor();
    await runLocal('status');await log.getByText('AI provider configured for this session.',{exact:true}).waitFor();
    await runLocal('scan');await log.getByText('Simulated port scan · No network access',{exact:true}).waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    await runLocal('matrix');
    const rain=command.locator('.tsugi-taste-crt-matrix');
    await rain.locator('xpath=self::*[@data-running]').waitFor();
    await page.waitForFunction(()=>{const canvas=document.querySelector('.tsugi-taste-crt-matrix');return canvas?.getContext('2d')?.getImageData(0,0,canvas.width,canvas.height).data.some((value,index)=>index%4===1&&value>100);});
    assert.ok(await rain.isVisible());
    if(screenshotDir){await taste.evaluate(el=>el.closest('main').scrollTo(0,0));await page.screenshot({path:join(screenshotDir,'taste-crt-matrix.png'),animations:'allow'});}
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await rain.isVisible(),false,'reduced motion disables Matrix rendering');
    await runLocal('matrix');await log.getByText('Matrix effect off',{exact:true}).waitFor();
    await runLocal('clear');assert.equal(await log.count(),0);
    await scope.selectOption('library');
    await runLocal('/help');await log.getByText('Available commands',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[],'local commands never call an AI provider');
    await query.fill('Matrix');await query.press('Enter');
    const matrixTitle=page.getByRole('dialog',{name:'My Library',exact:true});await matrixTitle.waitFor();
    assert.equal(await matrixTitle.getByRole('searchbox',{name:'Search My Library'}).inputValue(),'Matrix');
    await page.keyboard.press('Escape');await matrixTitle.waitFor({state:'hidden'});
    await query.fill('Inception');
    await query.press('Enter');
    const titleSearch=page.getByRole('dialog',{name:'My Library',exact:true});
    await titleSearch.waitFor();
    assert.equal(await titleSearch.getByRole('searchbox',{name:'Search My Library'}).inputValue(),'Inception');
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[],'a plain title is never sent to AI');
    await page.keyboard.press('Escape');
    await titleSearch.waitFor({state:'hidden'});
    await page.emulateMedia({reducedMotion:'no-preference'});
    if(screenshotDir){await page.setViewportSize({width:2560,height:1440});await taste.evaluate(el=>el.closest('main').scrollTo(0,0));await page.waitForTimeout(500);await page.screenshot({path:join(screenshotDir,'taste-crt-live-2560.png'),animations:'allow'});await page.setViewportSize({width:1440,height:900});}
    await query.fill('Who directed Inception?');
    await command.getByRole('button',{name:'Ask AI',exact:true}).waitFor();
    await query.press('Enter');
    await wave.locator('xpath=self::*[@data-signal-state="asking"]').waitFor();
    const terminalAnswer=command.locator('.tsugi-taste-answer');
    const answerText=terminalAnswer.locator('.tsugi-taste-answer-text');
    const screen=command.locator('[data-ui="taste-crt-screen"]');
    await terminalAnswer.locator('xpath=self::*[@data-answer-state="processing"]').waitFor();
    assert.equal(await answerText.count(),0,'the terminal does not invent an answer while waiting');
    assert.equal(await terminalAnswer.getByRole('status').textContent(),'Asking…');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-crt-processing.png'),animations:'allow'});
    const pendingPower=command.getByRole('button',{name:'Monitor power'});
    const requestCount=await page.evaluate(()=>window.__stremioFixture.mediaQuestions.length);
    await pendingPower.press('Enter');
    assert.equal(await screen.locator('.tsugi-taste-crt-content').evaluate(el=>el.inert),true,'power-off during pending answers disables all hidden controls');
    assert.ok(await pendingPower.evaluate(el=>document.activeElement===el),'power-off keeps keyboard focus on the visible hardware control');
    await page.evaluate(()=>window.__stremioFixture.finishQuestion());
    await terminalAnswer.locator('xpath=self::*[@data-answer-state="complete"]').waitFor({state:'attached'});
    await pendingPower.press('Enter');
    await page.waitForFunction(()=>document.activeElement?.matches('.tsugi-taste-command-form input'));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.mediaQuestions.length),requestCount,'powering back on does not submit a second AI request');
    await terminalAnswer.locator('xpath=self::*[@data-answer-state="complete"]').waitFor();
    await command.getByRole('status').getByText('Christopher Nolan directed Inception.',{exact:true}).waitFor();
    assert.equal(await command.getByRole('button',{name:'Expand answer'}).count(),0,'a short answer has no disclosure');
    assert.ok(await answerText.evaluate(el=>el.closest('[data-ui="taste-crt-screen"]')!==null),'answer appears inside the real CRT glass');
    assert.equal(await command.locator('[class*="receipt"],[class*="printer"]').count(),0,'no receipt printer remains');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-crt-inception.png'),animations:'disabled'});
    const power=command.getByRole('button',{name:'Monitor power'});
    const brightness=command.getByRole('button',{name:'Adjust monitor brightness'});
    const contrast=command.getByRole('button',{name:'Adjust monitor contrast'});
    for(const [control,variable] of [[brightness,'--taste-crt-brightness'],[contrast,'--taste-crt-contrast']]){
      const previous=await screen.evaluate((el,v)=>el.style.getPropertyValue(v),variable);
      await control.press('Enter');
      assert.notEqual(await screen.evaluate((el,v)=>el.style.getPropertyValue(v),variable),previous,'hardware dial changes actual CRT filter');
    }
    await power.press('Enter');
    assert.equal(await power.getAttribute('aria-pressed'),'false');
    assert.equal(await screen.locator('.tsugi-taste-crt-content').evaluate(el=>el.inert),true,'powered-off glass cannot submit or focus hidden controls');
    await power.press('Enter');
    assert.equal(await power.getAttribute('aria-pressed'),'true');
    assert.equal(await screen.locator('.tsugi-taste-crt-content').evaluate(el=>el.inert),false);
    await page.waitForFunction(()=>document.activeElement?.matches('.tsugi-taste-command-form input'));
    assert.ok(await query.evaluate(el=>getComputedStyle(el).outlineColor==='rgb(51, 255, 102)'),'CRT keyboard focus is phosphor green');
    await command.getByRole('status').getByText('Christopher Nolan directed Inception.',{exact:true}).waitFor();
    await page.emulateMedia({reducedMotion:'reduce'});
    await scope.selectOption('movie');
    await query.fill('What is an original score?');
    await query.press('Enter');
    await wave.locator('xpath=self::*[@data-signal-state="asking"]').waitFor();
    await page.evaluate(()=>window.__stremioFixture.finishQuestion());
    await command.getByRole('status').getByText('An original score is composed for the film.').waitFor();
    assert.equal(await wave.getAttribute('data-signal-state'),'answer');
    assert.equal(await answerText.evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion presents the full answer immediately');
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[
      {provider:'gemini',kind:'media-question',domain:'media',prompt:'Who directed Inception?'},
      {provider:'gemini',kind:'media-question',domain:'movies',prompt:'What is an original score?'},
    ]);
    const summary='The ending is deliberately ambiguous.';
    const longAnswer=summary+'\n\nThe final shot withholds the one detail that could settle the question. The cut matters because the character no longer waits for proof.';
    const disclosure=command.getByRole('button',{name:/^(Expand|Collapse) answer$/});
    const answerBody=command.getByRole('status').locator('p');
    for(const [index,category] of ['library','movie','series','anime','music','manga','books','light-novels'].entries()){
      const width=index%2===0?2048:440;
      await page.setViewportSize({width,height:width===2560?1440:width===1707?960:width===2048?1124:900});
      await scope.selectOption(category);
      await query.fill('Can you explain the ending?');
      await query.press('Enter');
      await wave.locator('xpath=self::*[@data-signal-state="asking"]').waitFor();
      await page.evaluate(answer=>window.__stremioFixture.finishQuestion(answer),longAnswer);
      await disclosure.waitFor();
      assert.equal(await answerBody.textContent(),summary,category+' starts with the short preview');
      assert.equal(await disclosure.getAttribute('aria-expanded'),'false');
      assert.equal(await disclosure.getAttribute('aria-controls'),await answerBody.getAttribute('id'));
      assert.ok(await answerText.evaluate(el=>el.clientWidth<=el.parentElement.clientWidth&&el.scrollWidth<=el.clientWidth+1),'the terminal answer fits both desktop and compact command lanes');
      const measured=await disclosure.boundingBox();
      assert.ok(measured&&measured.height>=44&&measured.x>=0&&measured.x+measured.width<=width);
      const requests=await page.evaluate(()=>window.__stremioFixture.mediaQuestions.length);
      const panelTop=await command.boundingBox();
      if(index===0||index===1){
        await command.scrollIntoViewIfNeeded();
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-answer-collapsed-'+width+'.png'),animations:'disabled'});
        await disclosure.press('Enter');
      }else await disclosure.click();
      assert.equal(await disclosure.getAttribute('aria-expanded'),'true');
      assert.equal(await answerBody.textContent(),longAnswer,'expand reveals the original answer without reformatting');
      assert.equal(await page.evaluate(()=>window.__stremioFixture.mediaQuestions.length),requests,'expand does not ask the provider again');
      if(index===0||index===1){
        assert.ok(await disclosure.evaluate(el=>el.matches(':focus-visible')),'keyboard focus stays visible on the disclosure');
        assert.ok(await disclosure.evaluate(el=>{
          const style=getComputedStyle(el);
          return style.outlineStyle!=='none'&&style.outlineColor===style.color;
        }),'the focus indicator uses the answer accent');
        await command.scrollIntoViewIfNeeded();
        assert.equal(await disclosure.evaluate(el=>el.getBoundingClientRect().bottom<=window.innerHeight),true,'the expanded control remains reachable in the normal scroll area');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'taste-answer-expanded-'+width+'.png'),animations:'disabled'});
        await disclosure.press('Space');
        assert.equal(await answerBody.textContent(),summary);
        assert.equal(await disclosure.getAttribute('aria-expanded'),'false');
      }
      assert.equal((await command.boundingBox()).x,panelTop.x,'the result does not shift command gutters');
    }
    const grapheme='e\u0301';
    const unbroken=grapheme.repeat(90);
    await query.fill('Can you explain this title?');
    await query.press('Enter');
    await wave.locator('xpath=self::*[@data-signal-state="asking"]').waitFor();
    await page.evaluate(answer=>window.__stremioFixture.finishQuestion(answer),unbroken);
    await disclosure.waitFor();
    assert.equal(await answerBody.textContent(),grapheme.repeat(60)+'…','a long unbroken answer is not split inside a grapheme');
    assert.equal(await disclosure.getAttribute('aria-expanded'),'false','a new answer resets the disclosure');
    await page.setViewportSize({width:1440,height:900});
    await scope.selectOption('books');
    await query.fill('The Night Market');
    await command.getByRole('button',{name:'Search',exact:true}).press('Enter');
    const library=page.getByRole('dialog',{name:'My Library',exact:true});
    assert.equal(await library.getByRole('combobox',{name:'Library section'}).inputValue(),'book');
    assert.equal(await library.getByRole('searchbox',{name:'Search My Library'}).inputValue(),'The Night Market');
    await page.keyboard.press('Escape');
    await library.waitFor({state:'hidden'});
    await query.fill('');
    await scope.selectOption('library');
    await keyToggle.press('Enter');
    await settings.getByRole('button',{name:'Clear key',exact:true}).click();
    await provider.selectOption('nvidia');
    await input.waitFor();
    await provider.selectOption('none');
    await keyToggle.press('Enter');
    assert.equal(await activity.getByText('Night Platform',{exact:true}).count(),0,'Device history is initially private');
    await activity.getByRole('button',{name:'Include Read & Listen'}).press('Enter');
    await activity.getByText('Night Platform',{exact:true}).waitFor();
    await activity.getByText('To the Night Market',{exact:true}).waitFor();
    await activity.getByRole('button',{name:'Listen',exact:true}).click();
    assert.equal(await activity.getByText('The Last Train Home',{exact:true}).count(),0);
    await activity.getByRole('button',{name:'Read',exact:true}).click();
    assert.equal(await activity.getByText('To the Night Market',{exact:true}).count(),1);
    assert.equal(await activity.getByText('Night Platform',{exact:true}).count(),0);
    await activity.getByRole('button',{name:'All',exact:true}).click();
    const todaySummary=await timeline.getByRole('button',{pressed:true}).getAttribute('aria-label');
    await timeline.getByRole('button',{pressed:true}).press('ArrowLeft');
    await activity.getByText('The City After Dark',{exact:true}).waitFor();
    assert.match(await clock.innerText(),/Saturday,? 19 December/,'chart selection does not change the live date');
    assert.notEqual(await timeline.getByRole('button',{pressed:true}).getAttribute('aria-label'),todaySummary);
    assert.deepEqual(await libraryMedia.locator('strong').allTextContents(),['The City After Dark']);
    await timeline.getByRole('button',{pressed:true}).press('End');
    await activity.getByText('The Last Train Home',{exact:true}).waitFor();
    await page.waitForFunction(()=>document.activeElement?.matches('.tsugi-taste-timeline-days button[aria-pressed="true"]'));
    await mediaLibrary.getByRole('button',{name:'Show all days',exact:true}).press('Enter');

    await tabs.getByRole('button',{name:'Taste Builder',exact:true}).click();
    assert.equal(await tabs.getByRole('button',{name:'Taste Builder',exact:true}).evaluate(node=>document.activeElement===node),true);
    await filter('Series').click();
    await builder.getByRole('button',{name:'Room at the Edge',exact:true}).waitFor();
    await filter('Movies').click();
    await builder.getByRole('button',{name:'The Amber Hour',exact:true}).waitFor();
    await builder.getByRole('button',{name:'Next pick'}).press('Enter');
    await builder.getByRole('button',{name:'Another Tide',exact:true}).waitFor();
    await builder.getByRole('button',{name:'Dismiss',exact:true}).press('Enter');
    assert.equal(await builder.getByRole('button',{name:'Another Tide',exact:true}).count(),0);
    await builder.getByRole('button',{name:'Restore dismissed',exact:true}).press('Enter');
    await builder.getByRole('button',{name:'Another Tide',exact:true}).waitFor();
    await builder.getByRole('button',{name:'Next pick'}).press('Enter');
    await builder.getByRole('button',{name:'Echoes Through Glass',exact:true}).waitFor();
    await builder.getByRole('button',{name:'Next pick'}).press('Enter');
    await builder.getByRole('button',{name:'The Amber Hour',exact:true}).waitFor();
    await page.emulateMedia({reducedMotion:'no-preference'});
    const morph=builder.locator('.tsugi-taste-morph'), originalWidth=(await morph.boundingBox()).width;
    await builder.getByRole('button',{name:'Save',exact:true}).press('Enter');
    await builder.getByRole('button',{name:'Saved',exact:true}).waitFor();
    assert.ok(Math.abs((await morph.boundingBox()).width-originalWidth)<=1,'Save morph does not move adjacent actions');
    assert.equal(await morph.getAttribute('aria-pressed'),'true');
    if(screenshotDir)await morph.screenshot({path:join(screenshotDir,'watch-taste-save-morph.png'),animations:'disabled'});
    await page.emulateMedia({reducedMotion:'reduce'});
    await builder.getByRole('button',{name:'Saved',exact:true}).press('Enter');
    await builder.getByRole('button',{name:'Save',exact:true}).waitFor();

    await filter('Series').click();
    await filter('Movies').click();
    assert.equal(await builder.getByRole('button',{name:'A film still in progress',exact:true}).count(),0);
    assert.deepEqual((await page.evaluate(()=>window.__stremioFixture.tasteRequests)).sort(),['tt41','tt61']);
    for(const width of [2560,2048,1707,1440,440]){
      await page.setViewportSize({width,height:width===2560?1440:width===1707?960:width===2048?1124:900});
      await tabs.getByRole('button',{name:'Library',exact:true}).click();
      const boundsForRails=await mediaLibrary.locator('.tsugi-taste-library-controls').evaluate(rail=>{
        const [left,right]=[...rail.querySelectorAll('[data-selection-glide]')];
        const stats=el=>{const box=el.getBoundingClientRect(),css=getComputedStyle(el);return {left:box.left,right:box.right,y:box.y,
          radius:css.borderRadius,bg:css.backgroundColor,max:el.scrollWidth-el.clientWidth};};
        const box=rail.getBoundingClientRect();
        return {left:stats(left),right:stats(right),leftEdge:box.left,rightEdge:box.right};
      });
      for(const rail of await mediaLibrary.locator('.tsugi-taste-library-controls > [data-selection-glide]').all())await assertNestedSelectionRail(rail,{painted:false});
      assert.equal(boundsForRails.left.radius,boundsForRails.right.radius,'both unboxed groups use the same geometry');
      assert.equal(boundsForRails.left.bg,boundsForRails.right.bg);
      assert.ok(boundsForRails.left.max<=1&&boundsForRails.right.max<=1);
      if(width>=1440)assert.ok(Math.abs(boundsForRails.left.y-boundsForRails.right.y)<2 && boundsForRails.right.left>=boundsForRails.left.right
        && Math.abs(boundsForRails.right.right-boundsForRails.rightEdge)<2 && Math.abs(boundsForRails.left.left-boundsForRails.leftEdge)<2);
      const dashboardOverflow=await taste.evaluate(el=>{
        const edge=el.getBoundingClientRect().right;
        const bleed=el.querySelector('.tsugi-taste-hero[data-taste-bleed]');
        const bleedEdge=bleed?.getBoundingClientRect().right??edge;
        const over=[...el.querySelectorAll('*')].filter(n=>{
          const box=n.getBoundingClientRect();
          return box.width>0&&box.right>edge+1&&!(n.closest('details:not([open])')&&!n.closest('summary'))&&!(bleed?.contains(n)&&box.right<=innerWidth+1);
        }).slice(0,12).map(n=>({tag:n.tagName,cls:String(n.className),right:Math.round(n.getBoundingClientRect().right)}));
        return {extra:el.scrollWidth-el.clientWidth,allowed:Math.max(0,bleedEdge-edge),bleedEdge,viewport:innerWidth,over};
      });
      // The approved full-bleed hero deliberately reaches the window edge.
      // No other part of the journal may escape its content gutter.
      assert.ok(dashboardOverflow.extra<=dashboardOverflow.allowed+1&&dashboardOverflow.bleedEdge<=dashboardOverflow.viewport+1&&dashboardOverflow.over.length===0,'whole dashboard has no horizontal clipping '+JSON.stringify({width,...dashboardOverflow}));
      const shelf=await mediaLibrary.boundingBox();
      const journalBoxForLayout=await weekRegion.boundingBox();
      const timelineBox=await timeline.boundingBox();
      assert.ok(journalBoxForLayout&&timelineBox&&shelf.y>journalBoxForLayout.y&&timelineBox.width>0);
      assert.ok(await timeline.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'the seven days fit the assigned area');
      const clockBox=await clock.boundingBox();
      assert.ok(clockBox.x>=0 && clockBox.x+clockBox.width<=width,'clock fits above the hero');
      assert.equal(await mediaLibrary.locator('.tsugi-taste-library-card:visible').count(),width===440?6:9);
      assert.equal(await taste.evaluate(el=>parseFloat(getComputedStyle(el).paddingBottom)),12,'no music dock means no reserved footer strip');
      const heading=greeting;
      const pane=watch.locator('[data-watch-layout="rail"]');
      const [content,header,journalBox]=await Promise.all([
        pane.locator(':scope > .tsugi-watch-content').boundingBox(),
        taste.locator('.tsugi-taste-hero-masthead').boundingBox(),
        taste.boundingBox(),
      ]);
      assert.ok(content&&header&&journalBox,'Taste and Watch content are visible');
      assert.ok(header.x>=content.x-1&&header.x+header.width<=content.x+content.width+1,'hero masthead fits the Watch content gutter');
      assert.ok(Math.abs(journalBox.x-content.x)<=1&&Math.abs(journalBox.width-content.width)<=1,'Taste journal fills the Watch workspace');
      const heroArt=taste.locator('.tsugi-taste-hero-art img').first();
      await heroArt.evaluate(img=>img.decode());
      assert.equal(await heroArt.evaluate(el=>getComputedStyle(el).filter),'none');
      assert.equal(await heroArt.evaluate(img=>new URL(img.currentSrc).pathname),await page.locator('html').getAttribute('data-edition')==='kai'?'/design/gradients/appearance.webp':'/design/watch/watch-taste-waterfront.webp');
      assert.ok(await taste.locator('.tsugi-taste-featured-backdrop').evaluate(async el=>{if(!(el instanceof HTMLImageElement))return false;await el.decode();return el.naturalWidth>0;}));
      assert.equal(await taste.getByRole('region',{name:'TSUGI Community',exact:true}).count(),0);
      assert.equal(await taste.getByRole('button',{name:'Open community welcome',exact:true}).count(),0);
      assert.equal(await activity.locator('.tsugi-taste-row > svg').count(),0);
      await taste.evaluate(el=>el.closest('main').scrollTo({top:0,behavior:'instant'}));
      const headingBox=await heading.boundingBox(), nativeControls=page.locator('button[data-name="close"]:visible');
      const controls=await nativeControls.count()?await nativeControls.first().boundingBox():null;
      assert.ok(headingBox?.height,'Taste title remains visible');
      const type=await heading.evaluate(el=>({font:getComputedStyle(el).fontFamily,size:parseFloat(getComputedStyle(el).fontSize),loaded:document.fonts.check('700 36px Outfit')}));
      assert.ok(type.font.startsWith('Outfit')&&type.loaded&&type.size>=(width>=1440?42:25),'Taste uses the larger, loaded Outfit display type');
      assert.ok(controls&&controls.x>=0&&controls.x+controls.width<=width&&headingBox.y>=controls.y+controls.height,JSON.stringify({headingBox,closeButton:controls,width}));
      const spacing = await command.evaluate(el=>{
        const search=el.querySelector('input').getBoundingClientRect();
        const panel=el.getBoundingClientRect(), casing=el.querySelector('.tsugi-taste-crt-case').getBoundingClientRect(), glass=el.querySelector('[data-ui="taste-crt-screen"]').getBoundingClientRect();
        const form=el.querySelector('form').getBoundingClientRect(), avatar=el.querySelector('.tsugi-taste-core').getBoundingClientRect();
        const heroNode=el.closest('.tsugi-taste-hero'),hero=heroNode.getBoundingClientRect(),heroStyle=getComputedStyle(heroNode),featured=el.closest('.tsugi-taste-hero').querySelector('.tsugi-taste-hero-copy').getBoundingClientRect();
        const contains=r=>r.left>=glass.left&&r.right<=glass.right+1&&r.top>=glass.top&&r.bottom<=glass.bottom+1;
        return { searchInset:Math.round(search.left-glass.left),formInset:Math.round(form.left-glass.left),
          rightInset:Math.round(glass.right-form.right),centerDelta:Math.abs((panel.left+panel.right-hero.left-hero.right-parseFloat(heroStyle.paddingLeft)+parseFloat(heroStyle.paddingRight))/2),
          searchInside:contains(form)&&contains(search),avatarInside:contains(avatar),beforeFeature:panel.bottom<=featured.top+1,caseBottomDelta:Math.abs(panel.bottom-casing.bottom),avatarToSearch:form.top-avatar.bottom };
      });
      assert.ok(spacing.searchInside&&spacing.avatarInside&&spacing.beforeFeature&&spacing.caseBottomDelta<=1&&spacing.centerDelta<=3&&Math.abs(spacing.formInset-spacing.rightInset)<=2&&spacing.avatarToSearch>=0,JSON.stringify(spacing));
      console.log('Taste layout',width,{workspaceLeft:content.x,workspaceRight:width-content.x-content.width,closeClearance:controls ? Math.round(headingBox.y-controls.y-controls.height) : null,...spacing});
      await taste.evaluate(el=>el.closest('main').scrollTo({top:0,behavior:'instant'}));
      if(screenshotDir){
        await page.screenshot({path:join(screenshotDir,'watch-your-taste-'+width+'.png'),animations:'disabled'});
        if([2560,2048,1707,440].includes(width)){
          await showStats.press('Enter');
          await stats.scrollIntoViewIfNeeded();
          await page.screenshot({path:join(screenshotDir,'watch-taste-technical-'+width+'.png'),animations:'disabled'});
          await showStats.press('Enter');
        }
        if([2560,2048,1707,440].includes(width)){
          const fullHeight=await taste.evaluate(el=>{
            const main=el.closest('main');
            return Math.ceil(main.scrollHeight+innerHeight-main.clientHeight+1);
          });
          await page.setViewportSize({width,height:fullHeight});
          await taste.evaluate(el=>el.closest('main').scrollTo(0,0));
          await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
          const tail=await wave.boundingBox();
          assert.ok(tail&&tail.y+tail.height<=fullHeight,'full-view capture includes the core in the command deck');
          assert.ok(tail.y < (await timeline.boundingBox()).y,'core precedes the activity timeline');
          await page.screenshot({path:join(screenshotDir,'watch-your-taste-full-'+width+'.png'),fullPage:true,animations:'disabled'});
          await page.setViewportSize({width,height:width===2560?1440:width===1707?960:width===2048?1124:900});
        }
      }
      if(width===2560 || width===440){
        const filters=mediaLibrary.getByRole('group',{name:'Filter media'});
        await filters.getByRole('button',{name:'Anime',exact:true}).press('Enter');
        assert.equal(await libraryMedia.count(),1,'anime fixture leaves an incomplete shelf row');
        const grid=await mediaLibrary.locator('.tsugi-taste-library-grid').boundingBox();
        const card=await libraryMedia.first().boundingBox();
        assert.ok(grid&&card&&Math.abs(grid.x-card.x)<=1&&card.width<grid.width,
          'a single result keeps its thumbnail column rather than stretching at '+width);
        await filters.getByRole('button',{name:'All',exact:true}).press('Enter');
      }
      if(width===2048){
        await page.emulateMedia({reducedMotion:'no-preference'});
        await wave.scrollIntoViewIfNeeded();
        await wave.press('Enter');
        assert.equal(await query.evaluate(input=>document.activeElement===input),true,'the core opens the real command field');
        const a=feature.getByRole('button',{name:'A film still in progress',exact:true});
        await a.press('Enter');
        const title=feature.getByRole('heading',{name:'A film still in progress',exact:true});
        const motionSample=async time=>title.evaluate((element,at)=>{
          const anim=element.getAnimations().find(animation=>'animationName' in animation&&animation.animationName==='desk-headline-in');
          if(!anim)return null;
          anim.pause();anim.currentTime=at;
          const {clipPath,opacity}=getComputedStyle(element);
          return {clipPath,opacity:Number(opacity),size:[element.offsetWidth,element.offsetHeight]};
        },time);
        const first=await motionSample(45),mid=await motionSample(155),end=await motionSample(510);
        assert.ok(first&&mid&&end,'selected real title has a short reveal');
        assert.deepEqual(first.size,end.size,'headline entrance preserves its laid-out size');
        assert.ok([first,mid,end].every(sample=>sample.clipPath==='none'),'headline entrance never masks the glyphs');
        assert.ok(first.opacity<mid.opacity&&mid.opacity<end.opacity&&end.opacity===1,'headline fades to full opacity');
        if(screenshotDir){
          await motionSample(155);
          await feature.screenshot({path:join(screenshotDir,'watch-taste-headline-mid.png'),animations:'allow'});
          await motionSample(450);
          await feature.screenshot({path:join(screenshotDir,'watch-taste-headline-final.png'),animations:'allow'});
        }
        await page.emulateMedia({reducedMotion:'reduce'});
        await feature.getByRole('button',{name:'Dusk on the Coast',exact:true}).press('Enter');
        assert.equal(await feature.getByRole('heading',{name:'Dusk on the Coast',exact:true}).evaluate(el=>el.getAnimations().length),0);
      }
      await keyToggle.click();
      await provider.selectOption('gemini');
      await input.scrollIntoViewIfNeeded();
      const bounds=await input.boundingBox();
      const bezelSettings=await settings.locator(':scope > div').boundingBox();
      const peer=await provider.boundingBox();
      assert.ok(bounds&&bezelSettings&&peer&&bounds.height>=44&&Math.abs(bounds.x-peer.x)<=1&&Math.abs(bounds.width-peer.width)<=1&&bounds.x>=bezelSettings.x-1&&bounds.x+bounds.width<=bezelSettings.x+bezelSettings.width+1&&bounds.x+bounds.width<=width+1,'CRT settings fields align within the expanded bezel and have usable targets');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-taste-ai-settings-'+width+'.png'),animations:'disabled'});
      await provider.selectOption('none');
      await keyToggle.click();
      await tabs.getByRole('button',{name:'Taste Builder',exact:true}).click();
      const art=builder.locator('.tsugi-taste-pick-art img').first();
      await art.evaluate(img=>img.decode());
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-taste-builder-'+width+'.png'),animations:'disabled'});
    }
    await taste.getByRole('button',{name:'The Amber Hour',exact:true}).press('Enter');
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    await taste.getByRole('button',{name:'The Amber Hour',exact:true}).waitFor();
    await nav.getByRole('button',{name:'Queue',exact:true}).click();
    await page.evaluate(()=>window.__stremioFixture.finishAnother());
    await nav.getByRole('button',{name:'Your Taste',exact:true}).click();
    await tabs.getByRole('button',{name:'Taste Builder',exact:true}).click();
    await filter('Movies').click();
    await taste.getByRole('button',{name:'Cloud Harbour',exact:true}).waitFor();
    await taste.getByText('Because you watched More recent film',{exact:true}).waitFor();
    assert.equal(await taste.getByRole('button',{name:'The Amber Hour',exact:true}).count(),0);
    assert.notEqual(await page.evaluate(()=>window.__stremioFixture.tasteRequests.indexOf('tt42')),-1);
    assert.ok(!remote.some(url=>url.includes('nvidia.com')||url.includes('googleapis.com')));
    await page.setViewportSize({width:1440,height:900});
    await taste.getByRole('button',{name:'Explore Hype',exact:true}).press('Enter');
    const hype=taste.getByRole('region',{name:'Hype',exact:true});
    const community=hype.getByRole('region',{name:'Community',exact:true});
    await page.waitForFunction(()=>document.activeElement?.classList.contains('tsugi-hype'));
    assert.equal(await hype.getByText('A film still in progress',{exact:true}).count(),0);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.hypeRequests),[]);
    assert.ok(!remote.some(url=>url.includes('api.mangadex.org')));
    await hype.getByRole('button',{name:/Dusk on the Coast/}).click();
    assert.equal(await community.getByRole('button',{name:'TSUGI Community',exact:true}).count(),0);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.communityRequests),[]);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.traktRequests),[]);
    const brief=community.getByRole('region',{name:'Trakt community brief',exact:true});
    await brief.getByRole('button',{name:'Show Trakt brief',exact:true}).press('Enter');
    await brief.getByText('Based on 24 Trakt comments',{exact:true}).waitFor();
    await brief.getByText('The cast makes the quiet scenes work.',{exact:true}).waitFor();
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.traktRequests),['tt41']);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.traktCommands),[],'public Hype works without account tracking');
    await community.getByRole('button',{name:'Show community reviews'}).press('Enter');
    await page.mouse.move(190,25);
    const review=community.getByText('Review by CinemaFan',{exact:true});
    await review.waitFor();
    assert.equal(await community.getByRole('link').count(),0,'No out-of-app discussion links');
    assert.equal(await community.getByText('SPOILER BODY').count(),0);
    for(const width of [1440,440]){
      await page.setViewportSize({width,height:900});
      await hype.evaluate(el=>el.scrollIntoView({block:'start'}));
      const heading=hype, title=hype.getByRole('heading',{name:'Dusk on the Coast',exact:true});
      const headingBounds=await heading.boundingBox(), titleBounds=await title.boundingBox();
      assert.ok(headingBounds&&titleBounds&&titleBounds.x-headingBounds.x>=12 && titleBounds.x-headingBounds.x<=28,'Hype title sits within its own panel gutter');
      assert.ok(await hype.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Hype has no horizontal clipping');
      assert.ok(await hype.locator('.tsugi-hype-hero').evaluate(el=>{
        const art=el.querySelector('.tsugi-hype-scene')?.getBoundingClientRect();
        const lineup=el.querySelector('section')?.getBoundingClientRect();
        return art && lineup && art.bottom>lineup.bottom;
      }),'Artwork extends beyond title lineup');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-hype-'+width+'.png'),animations:'disabled'});
    }
    await page.emulateMedia({reducedMotion:'reduce'});
    await wave.scrollIntoViewIfNeeded();
    assert.equal(await wave.locator('[data-core-fallback] path').first().evaluate(el=>getComputedStyle(el).animationName),'none','reduced motion stops the current point-cloud portrait');
    const chooseRecent=hype.getByRole('combobox',{name:'Recently finished title'});
    const chooseHypeTitle=async name=>{
      await chooseRecent.click();
      const list=page.getByRole('listbox');
      await list.waitFor();
      await assertDropdownDesign(list,'.UI-Select__item');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-hype-scroll-picker-440.png')});
      await list.getByRole('option',{name,exact:true}).click();
    };
    await chooseHypeTitle('The City After Dark · Series');
    await community.getByText(/cover the entire series/).waitFor();
    assert.equal(await community.getByText('Review by CinemaFan',{exact:true}).count(),0);
    await community.getByRole('button',{name:'Show community reviews'}).click();
    await community.getByRole('button',{name:'Try again'}).click();
    await community.getByText('No community reviews for this title on TMDB.').waitFor();
    await chooseHypeTitle('To the Night Market · Chapter 8');
    await community.getByRole('button',{name:'Check chapter reply count'}).click();
    assert.equal(await community.getByRole('link').count(),0);
    await community.getByText('12 replies on MangaDex').waitFor();
    assert.equal(await community.getByRole('button',{name:'TSUGI Community',exact:true}).count(),0);
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.communityRequests),[],'Taste does not open Giscus, even when chapter reply counts are available');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-hype-chapter-440.png'),animations:'disabled'});
    assert.equal(await page.evaluate(()=>window.__stremioFixture.plannerRequests),0,'Hype never sends community or history data to AI');
    await weekRegion.getByRole('heading',{name:'Activity'}).scrollIntoViewIfNeeded();
    await watch.getByRole('button',{name:'App settings',exact:true}).click();
    const app=page.getByRole('dialog',{name:'App settings',exact:true});
    const github=app.getByRole('region',{name:'GitHub',exact:true});
    await github.getByRole('button',{name:'Open GitHub sign-in',exact:true}).press('Enter');
    await page.waitForFunction(()=>window.__stremioFixture.communityRequests.includes('welcome'));
    await github.getByText('Export manga progress to a private repository',{exact:true}).click();
    const send=github.getByRole('button',{name:'Export manga progress',exact:true});
    const tokenField=github.getByLabel('Fine-grained GitHub token',{exact:true});
    assert.equal(await send.isDisabled(),true);
    await github.getByLabel('Private repository (owner/name)',{exact:true}).fill('example/backup');
    for(let i=0;i<2;i++){
      await tokenField.fill('github_pat_only_a_browser_fixture_never_a_live_token');
      await github.getByRole('checkbox').check();
      await send.press('Enter');
      if(i===0)await github.getByRole('alert').getByText(/eligible private repository/).waitFor();
      else await github.getByRole('status').getByText(/Saved tsugi-manga-progress-fixture.json/).waitFor();
      assert.equal(await tokenField.inputValue(),'');
      assert.equal(await send.isDisabled(),true);
    }
    const sends=await page.evaluate(()=>window.__stremioFixture.githubExportRequests);
    assert.equal(sends.length,2);
    assert.equal(sends[1].repository,'example/backup');
    assert.equal(sends[1].backup.format,'tsugi-manga-progress');
    assert.equal(sends[1].backup.version,2);
    assert.deepEqual(sends[1].backup.categories,[]);
    assert.ok(!JSON.stringify(sends).includes('github_pat_'));
    for(const width of [1440,440]){
      await page.setViewportSize({width,height:900});
      const box=await tokenField.boundingBox();
      assert.ok(box && box.width>100 && box.x>=0 && box.x+box.width<=width,'GitHub fields fit both widths');
    }
    await page.keyboard.press('Escape');
    await app.waitFor({state:'hidden'});
    const palette = await taste.evaluate(el=>{
      const root=document.documentElement, previous=root.dataset.tsugiTone;
      const read=el.querySelector('.tsugi-taste-timeline-labels [data-kind="read"]');
      const color=read=>getComputedStyle(read).getPropertyValue('--taste-blue').trim();
      const dark=color(read);
      root.dataset.tsugiTone='light';
      const light=color(read);
      if(previous===undefined)delete root.dataset.tsugiTone;
      else root.dataset.tsugiTone=previous;
      return [dark,light];
    });
    assert.deepEqual(palette,['#9eb4dc','#355484'],'journal category text has separate light and dark accents');
    assert.ok((await page.evaluate(()=>window.__stremioFixture.profiles[0].collections.queue)).length===0,'Taste never changes Queue');
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>{window.aiostreamsApp.traktTracking=true;});
    await watch.getByRole('button',{name:'Open workspace settings',exact:true}).click();
    const watchSettings=watch.getByRole('navigation',{name:'Watch settings',exact:true});
    await watchSettings.getByRole('button',{name:'Trakt',exact:true}).press('Enter');
    const tracker=watch.locator('[data-ui="watch-trakt"]');
    await tracker.getByRole('button',{name:'Connect Trakt',exact:true}).press('Enter');
    await tracker.getByText('ABCD-123',{exact:true}).waitFor();
    assert.equal(await tracker.getByRole('link',{name:'Open Trakt authorization'}).getAttribute('href'),'https://auth.trakt.tv/activate');
    const code=tracker.getByLabel('Trakt activation code',{exact:true});
    assert.ok(await code.evaluate(el=>Number.parseFloat(getComputedStyle(el).fontSize)>=24));

    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-trakt-sign-in-1440.png'),animations:'disabled'});
    await page.evaluate(()=>{window.__stremioFixture.traktApprove=true;});
    await tracker.getByText('Fixture viewer',{exact:true}).waitFor();
    const enable=tracker.getByRole('checkbox',{name:'Track future completions',exact:true});
    assert.equal(await enable.isChecked(),false);
    await enable.check();
    await page.waitForFunction(()=>window.__stremioFixture.traktAccount.enabled);
    await page.setViewportSize({width:440,height:900});
    const toggle=await enable.boundingBox();
    assert.ok(toggle&&toggle.x>=0&&toggle.x+toggle.width<=440);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-trakt-connected-440.png'),animations:'disabled'});
    await page.evaluate(()=>{window.__stremioFixture.traktAccount.problem='reconnect';});
    await tracker.getByRole('alert').getByText('Trakt needs a new authorization. Disconnect and connect again.').waitFor();
    await tracker.getByRole('button',{name:'Disconnect',exact:true}).click();
    assert.equal((await page.evaluate(()=>window.__stremioFixture.traktCommands)).includes('disconnect'),false);
    await tracker.getByRole('button',{name:'Confirm disconnect',exact:true}).click();
    await tracker.getByRole('button',{name:'Connect Trakt',exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__stremioFixture.traktAccount.enabled),false);

    await journalLink.press('Enter');
    await missionTitle.waitFor();
    await keyToggle.press('Enter');
    await provider.selectOption('gemini');
    await input.fill('AQ.fake-browser-credential');
    await settings.getByRole('button',{name:'Use for this session'}).press('Enter');
    await keyToggle.press('Enter');
    const chosen=async name=>{await missionTitle.click();await page.getByRole('listbox').getByRole('option',{name,exact:true}).click();};
    const sent=()=>page.evaluate(()=>window.__stremioFixture.mediaQuestions);
    const beforeMission=(await sent()).length;
    await chosen('Dusk on the Coast');
    assert.equal((await sent()).length,beforeMission,'switching the briefing title never calls AI');
    assert.equal(await mission.getByRole('button',{name:/Run debrief/}).count(),0);
    const moodButton=mission.getByRole('button',{name:/Build mood mix/});
    assert.ok(await moodButton.isEnabled());
    await mission.locator('.tsugi-taste-mission-art img').evaluate(img=>img.decode());
    for (const width of [2560,2048,1707,440]) {
      await page.setViewportSize({width,height:width===2560?1440:width===1707?960:width===2048?1124:900});
      const box=await mission.boundingBox(), title=await mission.getByRole('heading',{name:'Mission Brief'}).boundingBox(), field=await missionTitle.boundingBox();
      assert.ok(box&&title&&field&&box.x>=0&&box.x+box.width<=width&&Math.abs(field.x-title.x)<=1&&field.y>title.y+title.height);
      assert.ok(await mission.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'Mission Brief fits its panel');
      const libraryBox=await taste.getByRole('region',{name:'Media library',exact:true}).boundingBox();
      assert.ok(libraryBox&&box.y>=libraryBox.y+libraryBox.height,'Mission Brief follows the active library without a parallel card rail');
      await mission.scrollIntoViewIfNeeded();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-taste-mission-'+width+'.png'),animations:'disabled'});
    }
    await moodButton.press('Enter');
    const moodDialog=page.getByRole('dialog',{name:'Mood Mix',exact:true});
    await moodDialog.getByRole('alert').getByText('Connect an Eclipse music source in Music settings to find more tracks.').waitFor();
    assert.equal(await watch.isVisible(),true,'opening Mood Mix does not leave Taste');
    assert.equal((await sent()).length,beforeMission,'no model is needed when no source can search');
    await moodDialog.getByRole('button',{name:'Close',exact:true}).press('Enter');
    await moodDialog.waitFor({state:'hidden'});
    await chosen('Dusk on the Coast');
    await mission.getByRole('button',{name:/Find a follow-up/}).press('Enter');
    await builder.getByText('Because you watched Dusk on the Coast',{exact:true}).waitFor();
    assert.equal((await sent()).length,beforeMission,'catalogue follow-ups do not call AI');
    await query.fill('Find anime like The Last Train Home');
    await command.getByRole('button',{name:'Search',exact:true}).press('Enter');
    await builder.getByText('Because you watched The Last Train Home',{exact:true}).waitFor();
    await query.fill('What did I leave unfinished?');
    await command.getByRole('button',{name:'Search',exact:true}).press('Enter');
    await watch.getByRole('heading',{name:'Continue watching',exact:true}).waitFor();
    await page.evaluate(()=>{window.__stremioFixture.profiles[0].history=[];});
    await journalLink.press('Enter');
    await feature.getByRole('heading',{name:'Your viewing journal',exact:true}).waitFor();
    assert.equal(await feature.getByRole('group',{name:'Select a featured title'}).count(),0);
    await mediaLibrary.getByText('No watched titles in this view yet.').waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-your-taste-empty-440.png'),animations:'disabled'});
    const statsDisclosure = weekRegion.locator(".tsugi-taste-stats-disclosure");
    if ((await statsDisclosure.getAttribute("open")) === null) await statsDisclosure.locator("summary").click();
    await statsCounts.filter({hasText:/^0$/}).first().waitFor();
    assert.deepEqual(await statsCounts.allTextContents(),['0','0','0']);
    const setLocalTime=async iso=>{
      await page.clock.setSystemTime(new Date(iso));
      await page.evaluate(()=>document.dispatchEvent(new Event('visibilitychange')));
    };
    await page.emulateMedia({reducedMotion:'no-preference'});
    for (const [iso,phrase] of [['2026-12-19T04:00:00Z','Good morning'],['2026-12-19T11:00:00Z','Good afternoon'],['2026-12-19T17:00:00Z','Good evening'],['2026-12-19T21:00:00Z','Good night']]) {
      await setLocalTime(iso);
      await watch.getByRole('heading',{name:phrase+', Alex',exact:true}).waitFor();
    }
    await setLocalTime('2026-12-19T22:59:59Z');
    await page.waitForFunction(()=>document.querySelector('.tsugi-taste-clock .sr-only')?.textContent==='23:59');
    await page.clock.runFor(1000);
    await page.waitForFunction(()=>document.querySelector('.tsugi-taste-clock .sr-only')?.textContent==='00:00');
    assert.match(await clock.innerText(),/Sunday,? 20 December/);
    assert.ok(await clock.locator('[data-flap="old-top"]').count(),'clock animates changed digits at midnight');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal(await clock.locator('[data-flap="old-top"]').first().evaluate(el=>getComputedStyle(el).display),'none');
    await query.fill('Make a late-night mix');
    await command.getByRole('button',{name:'Search',exact:true}).press('Enter');
    const mix=page.getByRole('dialog',{name:'Make me a mix',exact:true});
    await mix.waitFor();
    assert.equal(await mix.getByLabel('What do you want to hear?').inputValue(),'late-night');

  }catch(error){
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'watch-hype-verifier-failure.png')}).catch(()=>{});
    console.log('Watch Taste verifier state:',(await page.locator('body').innerText()).slice(0,1000));
    throw error;
  }finally{await page.close();}
}
