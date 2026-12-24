import assert from 'node:assert/strict';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchTasteInstrument({browser,origin,installDesktopFixture,screenshotDir,deliver,baseline,variant}){
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',timezoneId:'Europe/Brussels',reducedMotion:'reduce'});
  page.setDefaultTimeout(15_000);
  const remote=[];
  try{
    const art=await Promise.all(['watch/watch-anime.webp','watch/watch-movies.webp','shared/hero-train.webp','watch/desk-aio.webp','watch/chooser-anime.webp','watch/desk-movies.webp','watch/chooser-hero.webp','watch/watch-hero.webp']
      .map(path=>readFile(new URL('../public/design/'+path,import.meta.url))));
    await page.clock.install({time:new Date('2026-12-19T20:32:00Z')});
    await page.route('**/*',deliver);
    page.on('pageerror',e=>console.log('Page error:',e.message));
    page.on('crash',()=>console.log('Page crashed.'));
    await page.route('**/*',async route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.fallback();
      remote.push(url);
      if(url.startsWith('https://taste-mix.test/')) {
        const path=new URL(url).pathname;
        const headers={'access-control-allow-origin':'*'};
        if(path==='/search')return route.fulfill({headers,json:{tracks:[
          {id:'dune-beginnings',title:'Beginnings Are Such Delicate Times',artist:'Hans Zimmer',album:'Dune: Part Two (Original Motion Picture Soundtrack)',duration:491,type:'track'},
          {id:'dune-water',title:'Water of Life',artist:'Hans Zimmer',album:'Dune: Part Two (Original Motion Picture Soundtrack)',duration:196,type:'track'},
        ]}});
        return route.abort();
      }
      if (url.startsWith('https://image.tmdb.org/t/p/w500/taste-')) {
        const index=Number(/taste-(\d)/.exec(url)?.[1]??0);
        const sample=await readFile(join(screenshotDir,(['hailmary','dune','gentlemen','rookie','aoashi'][index]??'')+'.jpg')).catch(()=>null);
        return route.fulfill({contentType:sample?'image/jpeg':'image/webp',headers:{'access-control-allow-origin':'*'},body:sample??art[index]});
      }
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
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(variant){
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      const mark=(mediaType,itemId,title,completed=true,updatedAt=Date.now())=>({updatedAt,progress:{
        itemId,mediaType,title,videoId:itemId,episodeTitle:null,positionMs:completed?120000:1000,durationMs:120000,completed}});
      host.mediaPlanner=true;
      window.__tasteDraws=0;
      const draw=WebGL2RenderingContext.prototype.drawArrays;
      WebGL2RenderingContext.prototype.drawArrays=function(mode,...args){
        if(mode===this.POINTS&&this.canvas.closest('.tsugi-taste-core')) window.__tasteDraws++;
        return draw.call(this,mode,...args);
      };
      if(variant==='dither-release') {
        const proto=WebGL2RenderingContext.prototype;
        const locate=proto.getUniformLocation, write=proto.uniform1f;
        const motionUniforms=new WeakMap();
        window.__tasteMotion={pulse:1,pull:0};
        proto.getUniformLocation=function(program,name){
          const location=locate.call(this,program,name);
          if(location&&['pulse','pull'].includes(name)&&this.canvas.closest('.tsugi-taste-core'))motionUniforms.set(location,name);
          return location;
        };
        proto.uniform1f=function(location,value){
          const name=location&&motionUniforms.get(location);
          if(name)window.__tasteMotion[name]=value;
          return write.call(this,location,value);
        };
      }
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
        ['movie','tt15239678',1],['series','tt13210838',2],['anime','mal:90',4],['movie','tt15239678',1],
        ['movie','tt12042730',0],['series','tt10',3],['movie','tt11',4],['series','tt12',5],['movie','tt13',6],['series','tt14',7],
      ].map(([kind,id,art])=>[JSON.stringify([kind,id,id]),['https://image.tmdb.org/t/p/w500/taste-'+art+'.webp']]))));
      f.profiles[0].name='Alex';
      f.profiles[0].collections={favorites:[],queue:[]};
      f.profiles[0].history=[
        mark('movie','tt12042730','Project Hail Mary',true,Date.now()-135*60000),
        mark('series','tt13210838','The Gentlemen',true,Date.now()-28*3600000),
        mark('anime','mal:90','Aoashi',true,Date.now()-80*60000),
        mark('movie','tt15239678','Dune: Part Two',false,Date.now()-28*60000),
      ];
      for (const [i,hours] of [74,79,98,110,129,137,142].entries()) {
        f.profiles[0].history.push(mark(i%2?'movie':'series','tt1'+i,'Earlier watch '+i,true,Date.now()-hours*3600000));
      }
      if(variant==='mood') localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{
        kind:'eclipse',id:'9150590c-5814-494c-b86e-57103968f9fc',url:'https://taste-mix.test/manifest.json',
        manifest:{id:'taste-mix-fixture',name:'Taste mix fixture',version:'1',resources:['search','stream']},
      }]));
      if(variant==='empty') f.profiles[0].history=[];
      if(variant==='long') f.profiles[0].history[3].progress.title='Reborn as a Space Mercenary: I Woke Up Piloting the Strongest Starship!';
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
          f.finishQuestion=(answer,status='answered')=>f.emitPlayer({type:'media-planner-result',request:message.request,data:{status,answer:answer ?? (message.query.prompt==='Who directed Inception?'?'Christopher Nolan directed Inception.':'An original score is composed for the film.')}});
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
    }.toString()+')('+JSON.stringify(variant??null)+');'});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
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
    if(variant==='dither-release') {
      const hero=taste.locator('.tsugi-taste-hero[data-taste-bleed]');
      const header=hero.locator('.tsugi-taste-hero-masthead');
      const clock=header.locator('time.tsugi-taste-clock');
      const artwork=hero.locator('.tsugi-taste-hero-art');
      await artwork.waitFor();
      for(const [width,height] of [[2560,1440],[2048,1124],[440,900]]) {
        await page.setViewportSize({width,height});
        const [date,heroBox,art,greeting]=await Promise.all([
          clock.boundingBox(),hero.boundingBox(),artwork.boundingBox(),header.getByRole('heading').boundingBox(),
        ]);
        assert.ok(date&&heroBox&&art&&greeting,'the masthead and artwork are present at '+width);
        const hostBounds=await watch.evaluate(el=>({
          strip:parseFloat(getComputedStyle(el).borderTopWidth),
          client:el.clientWidth,
          rail:el.querySelector('.tsugi-watch-shared-rail')?.getBoundingClientRect().right ?? 0,
        }));
        assert.ok(Math.abs(art.y)<=1&&hostBounds.strip===0&&Math.abs(art.x-hostBounds.rail)<=2&&
          Math.abs(art.x+art.width-hostBounds.client)<=2,'artwork reaches the window top, rail and right edge '+JSON.stringify({width,art,hostBounds}));
        assert.ok(date.y>=art.y&&date.y+date.height<=art.y+art.height&&
          greeting.x>=art.x+12&&date.x+date.width<=art.x+art.width-12,'masthead stays clear of the bleed edges '+width);
        assert.ok(date.x>=greeting.x+greeting.width||date.y>=greeting.y+greeting.height,
          'Taste clock does not overlap the greeting at '+width);
        const headline=await hero.locator('.tsugi-taste-hero-copy h2').boundingBox();
        assert.ok(headline&&headline.x>=art.x+12&&headline.x+headline.width<=art.x+art.width-12,'headline has clear edges');
        await page.screenshot({path:join(screenshotDir,'TSUGI-Taste-Bleed-'+width+'.png'),animations:'disabled'});
        const whiteArtwork=await page.addStyleTag({content:`
          .tsugi-taste-hero-art { background:white; }
          .tsugi-taste-hero-art img, .tsugi-taste-hero-masthead, .tsugi-taste-hero-copy { visibility:hidden; }
        `});
        const whiteShot=await page.screenshot();
        await whiteArtwork.evaluate(el=>el.remove());
        const shotContrast=(png,boxes)=>page.evaluate(async ({png,boxes})=>{
          const img=new Image(); img.src='data:image/png;base64,'+png; await img.decode();
          const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
          const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);
          const luminance=rgb=>[.2126,.7152,.0722].reduce((sum,w,i)=>{
            const s=rgb[i]/255;
            return sum+w*(s<=.04045?s/12.92:((s+.055)/1.055)**2.4);
          },0);
          return boxes.map(({x,y,width,height})=>Math.min(...[.15,.5,.85].map(part=>{
            const bg=ctx.getImageData(Math.round(x+width*part),Math.round(y+height/2),1,1).data;
            return (luminance([246,243,237])+.05)/(luminance(bg)+.05);
          })));
        },{png:png.toString('base64'),boxes});
        const contrast=await shotContrast(whiteShot,[greeting,date,headline]);
        assert.ok(contrast.every(value=>value>=4.5),'hero text contrast on white artwork '+JSON.stringify({width,contrast}));
        const label=await clock.locator(':scope > span').first().boundingBox();
        assert.ok(label&&label.width&&label.x>=date.x+6&&label.x+label.width<=date.x+date.width-6,
          'the date fits inside the clock backing at '+width);
        const unshaded=await page.addStyleTag({content:`
          .tsugi-taste-hero-art { background:white; }
          .tsugi-taste-hero[data-taste-bleed] .tsugi-taste-hero-art::after { display:none; }
          .tsugi-taste-hero-art img, .tsugi-taste-clock > * { visibility:hidden; }
        `});
        const swatch=await page.screenshot({clip:{x:Math.floor(label.x+label.width/2),y:Math.floor(label.y+label.height/2),width:1,height:1}});
        await unshaded.evaluate(el=>el.remove());
        const [standaloneContrast]=await shotContrast(swatch,[{x:0,y:0,width:0,height:0}]);
        assert.ok(standaloneContrast>=7,'the date backing works without the hero scrim: '+standaloneContrast);
        console.log('Taste date contrast without artwork scrim:',width,standaloneContrast.toFixed(2));

      }
      await page.setViewportSize({width:2560,height:1440});
    }
    await taste.waitFor();
    if(variant==='hero-spacing') {
      const hero=taste.locator('.tsugi-taste-hero');
      const headline=hero.getByRole('heading',{name:'Dune: Part Two',exact:true});
      await headline.waitFor();
      await page.emulateMedia({reducedMotion:'no-preference'});
      for(const [width,height] of [[2560,1440],[2048,1152],[440,900]]) {
        await page.setViewportSize({width,height});
        await page.evaluate(()=>document.fonts.ready);
        await headline.evaluate(el=>Promise.all(el.getAnimations().map(anim=>anim.finished)));
        await headline.scrollIntoViewIfNeeded();
        if(width===2048) {
          const motion=await headline.evaluate(el=>{
            const animation=el.getAnimations().find(anim=>anim.animationName==='desk-headline-in');
            animation.pause();
            animation.currentTime=102;
            const {clipPath,opacity}=getComputedStyle(el);
            animation.finish();
            return {clipPath,opacity:Number(opacity)};
          });
          assert.equal(motion.clipPath,'none','headline glyphs must stay unmasked during entry');
          assert.ok(motion.opacity>0&&motion.opacity<1,'entrance remains animated');
        }
        const layout=await headline.evaluate(el=>{
          const rect=node=>node.getBoundingClientRect();
          const hero=el.closest('.tsugi-taste-hero');
          const copy=el.parentElement;
          const root=hero.closest('.tsugi-taste-desk');
          const command=root.querySelector('.tsugi-taste-command-deck');
          const journal=root.querySelector('.tsugi-taste-journal');
          const library=root.querySelector('.tsugi-taste-collection');
          const artwork=hero.querySelector('.tsugi-taste-hero-art');
          const input=command.querySelector('.tsugi-taste-command-form');
          const settings=command.querySelector('.tsugi-taste-command-head');
          const frame=rect(hero), type=rect(el);
          const range=document.createRange();
          range.selectNodeContents(el);
          const lines=[...range.getClientRects()];
          const {clipPath,fontSize}=getComputedStyle(el);
          return {
            mask:clipPath,font:parseFloat(fontSize),
            heroGap:rect(command).top-rect(hero.querySelector('.tsugi-taste-hero-masthead')).bottom,activityGap:rect(journal).top-frame.bottom,
            libraryGap:rect(library).top-rect(journal).bottom,
            eyebrowGap:type.top-rect(copy.querySelector('.tsugi-taste-eyebrow')).bottom,
            typeInside:lines.every(line=>line.left>=frame.left+8 && line.right<=frame.right-8 && line.top>=frame.top+8 && line.bottom<=frame.bottom-8),
            settingsToSearch:rect(settings).top-rect(input).bottom,
            leftEdges:[rect(hero.querySelector('.tsugi-taste-hero-masthead h3')).left,rect(journal).left,rect(library).left], monitorBeforeFeature:rect(command).bottom<=rect(copy).top+1,
            fullWidth:document.documentElement.scrollWidth,
            hasArt:!!artwork,
          };
        });
        console.log('Taste typography',width,layout);
        for(const name of ['Activity','Media library']) {
          const label=taste.getByRole('heading',{name,level:2,exact:true});
          const style=await label.evaluate(el=>{
            const {fontFamily,fontSize}=getComputedStyle(el);
            return {fontFamily,size:parseFloat(fontSize),fits:el.scrollWidth<=el.clientWidth+1};
          });
          assert.match(style.fontFamily,/monospace/,name+' uses the instrument face');
          assert.ok(style.size>=16 && style.size<=22 && style.fits, name+' is small, readable and unclipped');
        }
        assert.equal(layout.mask,'none','headline animation must not leave the glyphs masked');
        assert.ok(layout.typeInside && layout.hasArt && layout.fullWidth<=width+1,JSON.stringify(layout));
        assert.ok(layout.font>=(width===440?28:40)&&layout.monitorBeforeFeature,'the featured title follows the monitor centerpiece');
        assert.ok(layout.eyebrowGap>=8 && layout.settingsToSearch>=0,'keep breathing room around titles and bezel');
        assert.ok(Math.max(...layout.leftEdges)-Math.min(...layout.leftEdges)<=1,'section headings share a left edge');
        assert.ok(layout.heroGap>=8 && layout.activityGap>=0 && layout.libraryGap>=22,
          'the command deck is tight without crowding adjacent sections');
        await hero.locator('.tsugi-taste-hero-queue button').nth(1).hover();
        await hero.getByRole('button',{name:'Resume watching',exact:true}).focus();
        assert.ok(await hero.getByRole('button',{name:'Resume watching',exact:true}).evaluate(el=>el===document.activeElement));
        await page.evaluate(()=>document.activeElement?.blur());
        await page.screenshot({path:join(screenshotDir,'Taste-Type-'+width+'.png')});
      }
      return;
    }
    if(variant==='mood') {
      const queued=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')||'{}').queue??[]);
      const tracksBefore=await queued();
      await taste.getByRole('button',{name:/Build mood mix/}).press('Enter');
      const mood=page.getByRole('dialog',{name:'Mood Mix'});
      await mood.getByText('Beginnings Are Such Delicate Times',{exact:true}).waitFor();
      await mood.getByText('Water of Life',{exact:true}).waitFor();
      assert.deepEqual(await queued(),tracksBefore);
      await page.screenshot({path:join(screenshotDir,'Taste-Mix-Preview.png')});
      await mood.getByRole('button',{name:'Add to Up Next'}).press('Enter');
      await mood.waitFor({state:'hidden'});
      await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')||'{}').queue?.length===2);
      assert.deepEqual((await queued()).map(row=>row.id),['dune-beginnings','dune-water']);
      assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[]);
      assert.equal(remote.some(url=>url.includes('taste-mix.test/stream/')),false);
      console.log('PASS Taste Mood Mix: selected-title fixture returns soundtrack, preview leaves queue alone, Add to Up Next enqueues without starting playback.');
      return;
    }
    if(variant==='empty'||variant==='long') {
      await page.setViewportSize({width:440,height:900});
      const name=variant==='empty'?'Your viewing journal':'Reborn as a Space Mercenary: I Woke Up Piloting the Strongest Starship!';
      const headline=taste.getByRole('heading',{name,exact:true});
      await headline.waitFor();
      const bounds=await headline.boundingBox();
      assert.ok(bounds && bounds.x>=0 && bounds.x+bounds.width<=441,'headline fits compact width');
      const chart=taste.getByRole('group',{name:'Activity by day'});
      await chart.getByRole('button',{name:/Saturday/,pressed:true}).waitFor();
      assert.ok(await chart.evaluate(el=>el.scrollWidth<=el.clientWidth+1),'timeline fits compact width');
      const labels=await chart.getByRole('button',{pressed:true}).getAttribute('aria-label');
      if(variant==='empty') {
        assert.match(labels,/Watch 0/);
        assert.equal(await taste.locator('.tsugi-taste-hero-art').count(),0);
        await taste.getByText('No recorded updates for this day.',{exact:true}).waitFor();
      } else {
        assert.equal(await headline.getAttribute('data-long-title'),'true');
        await page.emulateMedia({forcedColors:'active'});
        assert.ok(await taste.locator('.tsugi-taste-core-stage > svg').isVisible());
        await page.emulateMedia({forcedColors:'none'});
        await page.evaluate(()=>document.documentElement.dataset.tsugiTone='light');
      }
      await page.screenshot({path:join(screenshotDir,'Taste-Stress-'+variant+'.png')});
      console.log('PASS actual Taste renderer stress:',variant, JSON.stringify(bounds));
      return;
    }
    await taste.getByRole('heading',{name:'Dune: Part Two',exact:true}).waitFor();
    const top=()=>taste.evaluate(el=>{
      for(let node=el;node;node=node.parentElement) if(node.scrollTop) node.scrollTo({top:0,behavior:'instant'});
      window.scrollTo(0,0);
    });
    if(baseline) {
      await page.screenshot({path:join(screenshotDir,'taste-baseline.png'),fullPage:true});
      return;
    }
    const command=taste.getByRole('region',{name:'TSUGI Command'});
    const query=command.getByRole('searchbox',{name:'Search or ask'});
    if (variant==='dither-release') {
      assert.equal(await command.getByRole('heading',{name:'TSUGI Command',exact:true}).count(),0);
      for (const [width,height] of [[2560,1440],[2048,1124],[440,900]]) {
        await page.setViewportSize({width,height});
        const [form,stage,settings]=await Promise.all([
          command.locator('form').boundingBox(),
          taste.locator('.tsugi-taste-core-stage').boundingBox(),
          command.locator('summary').boundingBox(),
        ]);
        assert.ok(form&&stage&&settings,'Taste controls remain present');
        assert.ok(settings.y>=form.y+form.height,'AI settings lives in the bezel below the screen at '+width);
        const activityBar=await taste.locator('.tsugi-taste-timeline-cell i').first().boundingBox();
        const activityCell=await taste.locator('.tsugi-taste-timeline-cell').first().boundingBox();
        assert.ok(activityBar&&activityBar.height>=34&&activityCell&&activityCell.height>=38,'activity track and count lane retain usable geometry at '+width);
        const glass=await command.locator('[data-ui="taste-crt-screen"]').boundingBox();
        assert.ok(glass&&form.y>=stage.y+stage.height&&[form,stage].every(r=>r.x>=glass.x&&r.x+r.width<=glass.x+glass.width+1&&r.y>=glass.y&&r.y+r.height<=glass.y+glass.height+1),'Search and avatar stay inside the CRT glass at '+width);
      }
      await page.setViewportSize({width:2560,height:1440});
      await top();
      await page.screenshot({path:join(screenshotDir,'TSUGI-Taste-Command-Desktop.png'),animations:'disabled'});
    }
    const core=taste.getByRole('button',{name:'Open TSUGI Command',exact:true});
    assert.equal(await command.getByText('Example commands',{exact:true}).count(),0);
    assert.equal(await taste.locator('.tsugi-taste-core-caption').count(),0);
    assert.equal(await command.getByText(/^Questions go to your AI provider/).isVisible(),false);
    assert.equal(await core.locator('[data-core-fallback] path').count(),3,'reduced or unavailable graphics retain the point-cloud portrait');
    const timeline=taste.getByRole('group',{name:'Activity by day'});
    const journal=taste.getByRole('region',{name:'This week',exact:true});
    const library=taste.getByRole('region',{name:'Media library',exact:true});
    const getState=async value=>await page.waitForFunction(v=>document.querySelector('.tsugi-taste-core')?.dataset.signalState===v,value);
    const captureSignal=async (state,suffix=state)=>{
      await getState(state);
      await core.scrollIntoViewIfNeeded();
      await core.locator('xpath=self::*[@data-core-webgl]').waitFor();
      const stage=core.locator('.tsugi-taste-core-stage');
      const surface=await stage.evaluate(el=>({
        background:getComputedStyle(el).backgroundImage,
        shadow:getComputedStyle(el).boxShadow,
        decoration:getComputedStyle(el,'::before').content,
      }));
      assert.deepEqual(surface,{background:'none',shadow:'none',decoration:'none'});
      const shot=await stage.screenshot({path:join(screenshotDir,'Taste-Signal-'+suffix+'.png')});
      const colors=await page.evaluate(async data=>{
        const image=new Image();image.src='data:image/png;base64,'+data;await image.decode();
        const canvas=document.createElement('canvas');
        canvas.width=image.width;canvas.height=image.height;
        const ctx=canvas.getContext('2d');
        ctx.drawImage(image,0,0);
        const rgba=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        let phosphor=0,other=0;
        for(let i=0;i<rgba.length;i+=4) {
          const r=rgba[i],g=rgba[i+1],b=rgba[i+2];
          if (g>r+15&&g>b+14&&g>89) phosphor++;
          if (r>g+18&&r>b+14 || b>r+16&&b>=g+5&&b>89) other++;
        }
        return {phosphor,other};
      },shot.toString('base64'));
      assert.ok(colors.phosphor>130 && colors.phosphor>colors.other*4,JSON.stringify(colors));
      console.log('Taste particle portrait',state,colors);
    };


    // Check keyboard, capability boundaries and a genuine bridge-backed command flow.
    await core.evaluate(el=>el.addEventListener('click',()=>{
      window.__tastePressReduced=el.getAnimations().some(animation=>animation.id==='tsugi-click-feedback');
    },{once:true}));
    await core.press('Enter');
    assert.ok(await query.evaluate(el=>el===document.activeElement));
    assert.equal(await page.evaluate(()=>window.__tastePressReduced),false,'reduced motion skips click feedback');
    await query.fill('Who directed Inception?');
    await query.press('Enter');
    await command.getByText(/Add an AI key in AI settings/).waitFor();
    await getState('standby');
    if(variant==='signal-colors') {
      await page.setViewportSize({width:2048,height:1152});
      await page.emulateMedia({reducedMotion:'no-preference'});
      await captureSignal('standby');
      assert.equal(await core.getAttribute('aria-description'),'Standby');
    }
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[]);

    const settings=taste.locator('[data-ui="media-planner-key-menu"]');
    await settings.locator('summary').press('Enter');
    await settings.getByText(/^Questions go to your AI provider/).waitFor();
    await settings.getByLabel('AI provider').selectOption('gemini');
    await settings.getByLabel('API key',{exact:true}).fill('not-a-real-preview-credential');
    await settings.getByRole('button',{name:'Use for this session'}).press('Enter');
    await settings.getByRole('button',{name:'Clear key',exact:true}).waitFor();
    await settings.locator('summary').press('Enter');
    if(variant==='signal-colors') {
      await captureSignal('ready');
      assert.equal(await core.getAttribute('aria-description'),'Ready');
      const closeUp=await page.addStyleTag({content:'.tsugi-taste-desk .tsugi-taste-core-stage{block-size:390px}'});
      await captureSignal('ready','detail');
      await closeUp.evaluate(el=>el.remove());

      await page.setViewportSize({width:440,height:900});
      await captureSignal('ready','ready-440');
      assert.ok(await page.evaluate(()=>window.__tasteDraws>0),'the avatar renders WebGL points');
      await page.waitForTimeout(800); // Let the bounded seat/resize transition settle before testing idle.
      const stillDraws=await page.evaluate(()=>window.__tasteDraws);
      await page.waitForTimeout(300);
      assert.equal(await page.evaluate(()=>window.__tasteDraws),stillDraws,'idle avatar has no render loop');
      await core.locator('.tsugi-taste-core-stage > canvas').evaluate(el=>el.dispatchEvent(new Event('webglcontextlost',{cancelable:true})));
      const fallback=core.locator('[data-core-fallback]');
      await fallback.waitFor();
      await page.emulateMedia({reducedMotion:'reduce'});
      await fallback.waitFor();
      assert.equal(await fallback.evaluate(el=>getComputedStyle(el).color),'rgb(118, 255, 154)');
      assert.equal(await core.locator('.tsugi-taste-core-stage > canvas').isVisible(),false);
      const bounds=await fallback.boundingBox();
      assert.ok(bounds.width<=440&&bounds.height>=100);
      await fallback.screenshot({path:join(screenshotDir,'Taste-Portrait-Reduced-440.png')});
      await page.emulateMedia({forcedColors:'active'});
      assert.ok(await fallback.evaluate(el=>{
        const probe=document.createElement('span');
        probe.style.color='ButtonText';
        document.body.append(probe);
        const matches=getComputedStyle(el).color===getComputedStyle(probe).color;
        probe.remove();
        return matches;
      }),'forced colors use the system button foreground');
      console.log('PASS phosphor-green WebGL portrait states, no stage shadow and compact static portrait');
      return;
    }
    await query.fill('Inception');
    await query.press('Enter');
    const librarySearch=page.getByRole('dialog',{name:'My Library',exact:true});
    await librarySearch.getByRole('searchbox',{name:'Search My Library'}).waitFor();
    assert.equal(await librarySearch.getByRole('searchbox',{name:'Search My Library'}).inputValue(),'Inception');
    await getState('ready');
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions),[]);
    await page.keyboard.press('Escape');
    await librarySearch.waitFor({state:'hidden'});

    await page.emulateMedia({reducedMotion:'no-preference'});
    await core.scrollIntoViewIfNeeded();
    if(variant==='dither-release') {
      await captureSignal('ready');
      const stage=core.locator('.tsugi-taste-core-stage');
      const tint=stage.locator('.tsugi-taste-dither[data-tint-ready][data-tint-running]');
      await tint.waitFor();
      const colors=await tint.evaluate(node=>{
        const animation=node.getAnimations({subtree:true}).find(item=>item.animationName==='taste-dither-tint');
        if(!animation)return null;
        const bitmap=()=>node.querySelector('canvas').toDataURL();
        const original=bitmap();
        const sample=time=>{
          animation.currentTime=time;
          return getComputedStyle(node,'::after').backgroundPosition;
        };
        animation.pause();
        const start=sample(0), midpoint=sample(5500);
        animation.play();
        return {start,midpoint,sameBitmap:original===bitmap(),mask:getComputedStyle(node,'::after').maskImage};
      });
      assert.ok(colors&&colors.start!==colors.midpoint&&colors.sameBitmap&&colors.mask.startsWith('url("data:image/png'),
        'the rear tint travels over the unchanged particle pattern');
      for(const width of [2560,440]){
        await page.setViewportSize({width,height:width===2560?1440:900});
        await stage.scrollIntoViewIfNeeded();
        const box=await stage.boundingBox();
        assert.ok(box);
        const x=box.x+box.width/2+box.height*.12,y=box.y+box.height*.42;
        await page.mouse.move(x,y);
        await page.waitForFunction(()=>window.__tasteMotion.pull>.85);
        await page.mouse.click(x,y);
        assert.ok(await query.evaluate(el=>el===document.activeElement),'mascot click still focuses search');
        await page.waitForFunction(()=>window.__tasteMotion.pulse>0&&window.__tasteMotion.pulse<.9);
        if(width===2560){
          await page.clock.runFor(140);
          await stage.screenshot({path:join(screenshotDir,'TSUGI-Taste-Click-Ripple.png')});
        }
        await page.mouse.move(2,2);
        await page.waitForFunction(()=>window.__tasteMotion.pulse===1&&window.__tasteMotion.pull===0);
        const draws=await page.evaluate(()=>window.__tasteDraws);
        await page.clock.runFor(220);
        assert.equal(await page.evaluate(()=>window.__tasteDraws),draws,'pointer motion does not introduce an idle loop');
      }
      await page.setViewportSize({width:2560,height:1440});
      console.log('PASS real avatar hover and click ripple, focus, and idle at desktop and compact widths');
    }
    if(variant!=='shared-motion'&&variant!=='dither-release') {
      await core.locator('.tsugi-taste-core-stage > canvas').waitFor();
      await page.waitForFunction(()=>document.querySelector('.tsugi-taste-core')?.hasAttribute('data-core-webgl'));
    }
    await core.evaluate(el=>{
      el.addEventListener('click',()=>{window.__tastePress=el.getAnimations().some(animation=>animation.id==='tsugi-click-feedback');},{once:true});
      const status=el.closest('.tsugi-taste-command-deck').querySelector('.tsugi-taste-command-form [data-tsugi-morph-text]');
      const observer=new MutationObserver(records=>{
        if(records.some(record=>record.attributeName==='data-morphing')){
          window.__tasteDidMorph=true;
          observer.disconnect();
        }
      });
      observer.observe(status,{attributes:true});
    });
    await core.click();
    assert.equal(await page.evaluate(()=>window.__tastePress),true,'app click playback leaves the action functional');
    assert.ok(await query.evaluate(el=>el===document.activeElement));
    const ask=async ()=>{
      await query.fill('Who directed Inception?');
      await query.press('Enter');
      await getState('asking');
      await page.waitForFunction(()=>typeof window.__stremioFixture.finishQuestion==='function');
    };
    const finish=async response=>page.evaluate(({answer,status})=>{
      const fixture=window.__stremioFixture;
      fixture.finishQuestion(answer,status);
      delete fixture.finishQuestion;
    },response);
    await ask();
    await page.waitForFunction(()=>window.__tasteDidMorph===true);
    assert.equal(await command.locator('button[type=submit] .tsugi-morph-value').textContent(),'Asking…');
    if(variant==='dither-release') {
      const field=core.locator('[data-taste-dither]');
      await page.waitForFunction(()=>document.querySelector('[data-taste-dither]')?.width < 300);
      const first=await field.evaluate(canvas=>canvas.toDataURL());
      await page.waitForFunction(previous=>document.querySelector('[data-taste-dither]').toDataURL()!==previous,first);
      assert.equal(await core.getAttribute('aria-description'),'Asking…');
      assert.equal(await core.locator('.tsugi-morph-value').textContent(),'Asking…');
      await page.screenshot({path:join(screenshotDir,'TSUGI-Taste-Dither-Desktop.png')});
      await page.clock.runFor(1500);
      const settled=await field.evaluate(canvas=>canvas.toDataURL());
      await page.clock.runFor(250);
      assert.equal(await field.evaluate(canvas=>canvas.toDataURL()),settled,'Dither stops after its bounded animation');
      await finish({answer:'Christopher Nolan directed Inception.',status:'answered'});
      await getState('answer');
      assert.equal(await core.getAttribute('aria-description'),'Answer ready');
      assert.equal(await core.locator('.tsugi-morph-value').textContent(),'Answer ready');
      await page.setViewportSize({width:440,height:900});
      await core.scrollIntoViewIfNeeded();
      await page.screenshot({path:join(screenshotDir,'TSUGI-Taste-Dither-Compact.png')});
      await page.emulateMedia({reducedMotion:'reduce'});
      assert.equal(await field.isVisible(),false,'reduced motion hides the decorative field');
      assert.equal(await core.locator('[data-tint-running]').count(),0,'reduced motion also stops the color drift');
      const reducedDraws=await page.evaluate(()=>window.__tasteDraws);
      await core.hover();
      await core.click();
      await page.clock.runFor(250);
      assert.equal(await page.evaluate(()=>window.__tasteDraws),reducedDraws,'reduced motion prevents pointer and click animation');
      await core.press('Enter');
      assert.ok(await query.evaluate(el=>document.activeElement===el),'the instrument remains keyboard-operable');
      console.log('PASS Taste Dither motion and bounded render lifetime, status morph, compact layout and reduced motion');
      return;
    }
    if(variant==='shared-motion') {
      await finish({answer:'Christopher Nolan directed Inception.',status:'answered'});
      await getState('answer');
      await command.locator('[data-tsugi-morph-text]:not([data-morphing])').waitFor();
      assert.equal(await command.locator('button[type=submit] .tsugi-morph-value').textContent(),'Ask AI');
      assert.equal(await command.locator('.tsugi-morph-visual').isVisible(),false,'the effect unwinds when the text settles');
      await core.locator('[data-core-fallback] > circle').first().waitFor();
      await page.screenshot({path:join(screenshotDir,'shared-motion-taste.png')});
      console.log('PASS real Taste core: mouse activation, keyboard/reduced motion, live text morph and cleanup');
      return;
    }
    const frames=await page.evaluate(()=>window.__tasteDraws);
    await page.waitForFunction(count=>window.__tasteDraws>count,frames);
    await page.waitForTimeout(330);
    await page.screenshot({path:join(screenshotDir,'Taste-Actual-Processing.png')});
    await finish({answer:'Christopher Nolan directed Inception.',status:'answered'});
    await command.getByText('Christopher Nolan directed Inception.',{exact:true}).waitFor();
    await getState('answer');
    assert.equal(await command.getByRole('button',{name:'Expand answer'}).count(),0);
    await journal.getByRole('button',{name:'Include Read & Listen'}).press('Enter');
    await journal.getByText('To the Night Market',{exact:true}).waitFor();
    await timeline.getByRole('button',{pressed:true}).focus();
    await page.keyboard.press('ArrowLeft');
    await timeline.getByRole('button',{name:/Friday/,pressed:true}).waitFor();
    assert.match(await timeline.getByRole('button',{pressed:true}).getAttribute('aria-label'),/Friday/);
    await journal.getByText('The Gentlemen',{exact:true}).waitFor();
    assert.deepEqual(await library.locator('.tsugi-taste-library-card strong').allTextContents(),['The Gentlemen']);
    await page.keyboard.press('End');
    assert.match(await timeline.getByRole('button',{pressed:true}).getAttribute('aria-label'),/Saturday.*Watch 3.*Read 1.*Listen 1/);
    await library.getByRole('button',{name:'Show all days'}).press('Enter');
    assert.ok(await library.locator('.tsugi-taste-library-card').count()>3);
    await top();
    await page.screenshot({path:join(screenshotDir,'Taste-Actual-2560.png')});
    await timeline.getByRole('button',{name:/Saturday/}).press('Enter');
    assert.equal(await library.locator('.tsugi-taste-library-card').count(),3);
    await library.locator('.tsugi-taste-library-card img').last().evaluate(img=>img.decode());
    await journal.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
    await page.screenshot({path:join(screenshotDir,'Taste-Actual-Timeline.png')});

    await taste.getByRole('region',{name:'Mission Brief',exact:true}).getByRole('button',{name:/Build mood mix/}).press('Enter');
    const mood=page.getByRole('dialog',{name:'Mood Mix',exact:true});
    await mood.waitFor();
    await mood.getByRole('button',{name:'Close',exact:true}).press('Enter');
    await mood.waitFor({state:'hidden'});

    await ask();
    await finish({answer:'',status:'out-of-scope'});
    await command.getByText('Ask about the selected media category.',{exact:true}).waitFor();
    await getState('ready');
    assert.equal(await command.getByText(/AI answer · Not checked/).count(),0);
    const long='The score starts quietly.\n\n'+Array.from({length:28},(_,i)=>(i+1)+'. Piano and strings.').join('\n\n');
    await page.setViewportSize({width:440,height:900});
    await top();
    await page.screenshot({path:join(screenshotDir,'Taste-Compact-Opening.png')});
    await ask();
    await finish({answer:long,status:'answered'});
    await command.getByRole('button',{name:'Expand answer'}).press('Enter');
    const collapse=command.getByRole('button',{name:'Collapse answer'});
    await collapse.waitFor();
    await page.waitForTimeout(100);
    const geometry=await collapse.evaluate(el=>({bottom:el.getBoundingClientRect().bottom,width:document.documentElement.scrollWidth}));
    assert.ok(geometry.bottom<=901&&geometry.width<=441,JSON.stringify(geometry));
    assert.equal(await command.locator('[data-expanded] p, p[data-expanded]').textContent(),long);
    await collapse.press('Enter');
    assert.ok(await command.getByRole('button',{name:'Expand answer'}).evaluate(el=>el===document.activeElement));
    await page.screenshot({path:join(screenshotDir,'Taste-Actual-440.png')});
    await page.emulateMedia({reducedMotion:'reduce'});
    await core.locator('.tsugi-taste-core-stage > svg').waitFor();
    assert.equal(await core.locator('.tsugi-taste-core-stage > canvas').isVisible(),false);
    await core.press('Enter');
    assert.ok(await query.evaluate(el=>el===document.activeElement));
    await page.emulateMedia({reducedMotion:'no-preference'});
    await core.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>document.querySelector('.tsugi-taste-core')?.hasAttribute('data-core-webgl'));
    await ask();
    await library.evaluate(el=>el.scrollIntoView({block:'end',behavior:'instant'}));
    await page.waitForFunction(()=>document.querySelector('.tsugi-taste-core').getBoundingClientRect().bottom<0);
    await page.waitForTimeout(200);
    const hiddenDrawCount=await page.evaluate(()=>window.__tasteDraws);
    await page.waitForTimeout(450);
    assert.equal(await page.evaluate(()=>window.__tasteDraws),hiddenDrawCount,'no core draws offscreen while a question is pending');
    await finish({answer:'Christopher Nolan directed Inception.',status:'answered'});
    await getState('answer');
    assert.deepEqual(await page.evaluate(()=>window.__stremioFixture.mediaQuestions.at(-1)),{
      provider:'gemini',kind:'media-question',domain:'media',prompt:'Who directed Inception?',
    });
    await taste.getByRole('button',{name:'Resume watching',exact:true}).waitFor();
    if(process.env.TASTE_MOTION_CAPTURE==='1') {
      await page.setViewportSize({width:1920,height:1080});
      await command.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      const fpsDir=join(screenshotDir,'motion-frames');
      await mkdir(fpsDir,{recursive:true});
      const cdp=await page.context().newCDPSession(page);
      const frames=[];
      const chunks=[];
      cdp.on('Page.screencastFrame',({data,metadata,sessionId})=>{
        const file=join(fpsDir,String(frames.length).padStart(4,'0')+'.jpg');
        frames.push({file,at:metadata.timestamp});
        chunks.push(writeFile(file,Buffer.from(data,'base64')));
        void cdp.send('Page.screencastFrameAck',{sessionId}).catch(()=>undefined);
      });
      // Keep time deterministic for the screen but do not mock animations.
      await cdp.send('Page.startScreencast',{format:'jpeg',quality:82,maxWidth:1680,maxHeight:945,everyNthFrame:1});
      await query.fill('Who directed Inception?');
      await command.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      await page.waitForTimeout(600);
      await query.press('Enter');
      await getState('asking');
      await page.waitForTimeout(1200);
      await finish({answer:'Christopher Nolan directed Inception.',status:'answered'});
      await getState('answer');
      await page.waitForTimeout(1000);
      await timeline.getByRole('button',{name:/Friday/}).click();
      await library.getByRole('button',{name:/The Gentlemen/}).waitFor();
      await journal.evaluate(el=>el.scrollIntoView({block:'start',behavior:'instant'}));
      await page.waitForTimeout(1300);
      await cdp.send('Page.stopScreencast');
      await Promise.all(chunks);
      await writeFile(join(fpsDir,'index.json'),JSON.stringify(frames));
      console.log('Captured real renderer frames:',frames.length);
    }
    await timeline.getByRole('button',{name:/Saturday/}).press('Enter');
    await taste.getByRole('heading',{name:'Dune: Part Two',exact:true}).waitFor();
    await taste.getByRole('button',{name:'Resume watching',exact:true}).press('Enter');
    await taste.waitFor({state:'hidden'});
    const streams=page.getByRole('dialog',{name:'Choose your stream'});
    await streams.waitFor();
    await streams.getByText('Dune: Part Two',{exact:true}).first().waitFor();
    const recorded=await page.evaluate(()=>window.__stremioFixture.streamQuery?.videoId);
    if(recorded!==undefined)assert.equal(recorded,'tt15239678');
    console.log('PASS exact-title Resume leaves Taste through Watch’s existing resume route');
    console.log('PASS actual Taste renderer: hardware fallback, Enter/focus, bridge privacy and provider success/error, selected day/media timeline, empty/missing states, Mood Mix handoff and compact long answer.');
  } finally { await page.close(); }
}
