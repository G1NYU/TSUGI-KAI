import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// A labelled, deterministic TVmaze-shaped fixture. This checks calendar layout
// and interactions without claiming a particular title airs on the test date.
export async function verifyReleaseCalendarBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},deviceScaleFactor:1,locale:'en-BE'});
  page.setDefaultTimeout(18000);
  page.on('pageerror',error=>console.log('CALENDAR_PAGE_ERROR',error.message));
  try{
    const pictures=await Promise.all(['watch/desk-movies','watch/desk-aio','watch/desk-anime','shared/hero-train','shared/hero-neon','launch/world-video','stories/night-train','launch/personalization-autumn','launch/personalization-room','watch/watch-taste-waterfront']
      .map(asset=>readFile(new URL('../public/design/'+asset+'.webp',import.meta.url))));
    const codes=['US','GB','FR','KR','JP','web'];
    const scheduleRequests=[];
    let emptyCountry;
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='static.tvmaze.com'||url.hostname==='image.tmdb.org'){
        const hash=[...url.pathname].reduce((sum,c)=>sum+c.charCodeAt(0),0);
        return route.fulfill({contentType:'image/webp',body:pictures[hash%pictures.length],headers:{'access-control-allow-origin':'*'}});
      }
      if(url.hostname==='api.tvmaze.com'){
        const date=url.searchParams.get('date')||'2026-12-23';
        const code=url.searchParams.get('country')||'web', idx=codes.indexOf(code);
        if(url.pathname.startsWith('/schedule'))scheduleRequests.push(`${code}:${date}`);
        if(idx<0||!url.pathname.startsWith('/schedule'))return route.fulfill({json:[],headers:{'access-control-allow-origin':'*'}});
        if(code===emptyCountry)return route.fulfill({json:[],headers:{'access-control-allow-origin':'*'}});
        const names=[
          ['After the rain','The night shift','An open door','Beyond the station','Signal fire','The winding road','The good hour','City lights'],
          ['Westward','House on the coast','The long weekend','Silver street','Northern skies','Winter garden','Open waters','Crossing'],
          ['First light','Lakeside','Lost and found','The second mile','Paper planes','Quiet harbor','The outpost','The northern line'],
          ['The last train','Salt and stone','Blue coastline','Southern horizon','Starlight road','The good neighbor','Edge of summer','Night watch'],
          ['Spring rain','Second bell','The quiet street','A late letter','Mountain road','Morning market','A narrow lane','Summer cloud'],
          ['Distant signal','Waves','The midnight diner','Neon city','The lighthouse','The bridge','Echo chamber','Between worlds'],
        ][idx];
        const region={US:'America/New_York',GB:'Europe/London',FR:'Europe/Paris',KR:'Asia/Seoul',JP:'Asia/Tokyo',web:'UTC'}[code];
        const rows=names.map((name,i)=>{
          const id=71000+idx*100+i;
          const show={id,name,type:code==='JP'?'Animation':'Scripted',genres:code==='JP'?['Anime']:['Drama'],externals:{imdb:'tt'+id},image:{medium:'https://static.tvmaze.com/uploads/images/medium_portrait/1/'+id+'.jpg'},premiered:'2025-01-01',
            ...(code==='web'?{webChannel:{name:'Demo streaming',country:{timezone:region}}}:{network:{name:'Demo '+code,country:{code,timezone:region}}})};
          return {id:id+100000,name:'Fixture episode '+String(i+1),season:2,number:i+1,airdate:date,airtime:'20:00',airstamp:date+'T20:00:00+00:00',runtime:48,...(code==='web'?{_embedded:{show}}:{show})};
        });
        if(code==='US'){const original=rows[0];rows.push({...original,id:original.id+700000,number:12,name:'Fixture encore'});}
        if(code==='JP')rows.push({...rows[0],id:830003,show:{...rows[0].show,id:830003,name:'Unmapped Japan fixture',externals:{imdb:null}}});
        return route.fulfill({json:rows,headers:{'access-control-allow-origin':'*'}});
      }
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')(false);('+function(){
      const f=window.__stremioFixture;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"welcome"');
      f.boardFixture=true; f.homeProviderFixture=true;
      const item={id:'tt9876543',mediaType:'series',name:'Saved calendar series',poster:'https://image.tmdb.org/t/p/w500/release-fixture.jpg'};
      const weekend={id:'tt9876544',mediaType:'series',name:'Weekend series fixture with an unusually long title for a season premiere',poster:'https://image.tmdb.org/t/p/w500/weekend-fixture.jpg'};
      const anime={id:'kitsu:9876545',mediaType:'series',name:'Followed anime fixture',poster:'https://image.tmdb.org/t/p/w500/anime-fixture.jpg'};
      f.profiles[0].collections={favorites:[item,weekend],queue:[item]};
      localStorage.setItem('tsugi-watch-following-v1:1',JSON.stringify([{...anime,scope:'anime'}]));
      const date=offset=>{const day=new Date();day.setDate(day.getDate()+offset);return day.toISOString().slice(0,10);};
      const release=date(1),past=date(-1);
      const meta=(title,videos)=>({name:title.name,description:null,poster:title.poster,videos});
      f.releaseCalendarMetadata={
        [item.id]:meta(item,[
          {id:item.id+':1:1',name:'Earlier episode',season:1,episode:1,released:past},
          {id:item.id+':1:2',name:'Upcoming episode',season:1,episode:2,released:release},
          {id:item.id+':1:3',name:'Undated episode',season:1,episode:3},
          {id:item.id+':1:4',name:'Double premiere',season:1,episode:4,released:release}
        ]),
        [weekend.id]:meta(weekend,[{id:weekend.id+':3:8',name:'Finale',season:3,episode:8,released:date(3)}]),
        [anime.id]:meta(anime,[{id:anime.id+':12',name:'New chapter',season:1,episode:12,released:date(2)}])
      };

      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:null};
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{
        id:'fixture.combined',name:'Connected movie and series addon',version:'1.0.0',resources:['catalog','stream'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,
        catalogs:[{id:'films',name:'Addon catalogue',mediaType:'movie',extras:[]}],
      }}];
      f.profiles.push({...structuredClone(f.profiles[0]),profileId:2,name:'Calendar empty profile',collections:{favorites:[],queue:[]}});
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] button[data-profile-id="1"]').click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.getByRole('navigation',{name:'Watch navigation',exact:true}).getByRole('button',{name:'Release calendar',exact:true}).click();
    const cal=watch.locator('[data-ui="series-discovery"][data-calendar]');
    const usa=cal.locator('[data-feed="broadcast-us"]');
    const gb=cal.locator('[data-feed="broadcast-gb"]');
    const korea=cal.locator('[data-feed="broadcast-kr"]');
    const japan=cal.locator('[data-feed="broadcast-jp"]');
    await cal.locator('[data-feed="streaming-tomorrow"] [data-ui="release-calendar-card"]').first().waitFor({state:'attached'});
    assert.deepEqual(await cal.locator('[data-feed]').evaluateAll(nodes=>nodes.map(el=>el.dataset.feed)),['broadcast-us','broadcast-kr','broadcast-jp','broadcast-gb','streaming-today','streaming-tomorrow']);
    const personal=cal.locator('[data-ui="personal-airing-calendar"]');
    await personal.getByText('My upcoming episodes',{exact:true}).waitFor();
    await personal.getByText('Weekend series fixture with an unusually long title for a season premiere',{exact:true}).waitFor();
    await personal.getByText('Followed anime fixture',{exact:true}).waitFor();
    await personal.getByText('S01E04 · Double premiere',{exact:true}).waitFor();
    assert.equal(await personal.locator('[data-ui="release-calendar-card"]').count(),4,'favorites plus queue must not duplicate a title or display past/undated episodes and followed anime is included');
    assert.deepEqual(await personal.locator('.tsugi-release-card-title strong').allTextContents(),['Saved calendar series','Saved calendar series','Followed anime fixture','Weekend series fixture with an unusually long title for a season premiere'],'chronological agenda groups multiple same-day episodes then later dates');
    assert.equal(await personal.getByRole('heading',{name:'My upcoming episodes',level:2}).count(),1);
    assert.ok(await personal.evaluate(el=>{const heading=el.querySelector('h2'),today=el.parentElement.querySelector(':scope > header.tsugi-release-day h2');return heading.getBoundingClientRect().top<today.getBoundingClientRect().top&&parseFloat(getComputedStyle(heading).fontSize)>=parseFloat(getComputedStyle(today).fontSize); }),'personal releases come first and have equal heading hierarchy');

    assert.match(await personal.innerText(),/Saved calendar series/);
    assert.match(await personal.innerText(),/S01E02 · Upcoming episode/);
    assert.ok(await personal.locator('time').first().getAttribute('datetime'));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(c=>c.kind==='profile-request'&&c.action.itemId==='tt9876543'&&c.action.kind==='browse-metadata').length),1,'one passive metadata read for the saved series');
    const actualRequests=[...new Set(scheduleRequests)];
    assert.deepEqual(actualRequests.map(request=>request.split(':')[0]),['US','KR','JP','GB','web','web'],'calendar requests each displayed country, then both global streaming dates');
    assert.notEqual(actualRequests.at(-2),actualRequests.at(-1),'the two streaming feeds cover distinct dates');
    assert.equal(await cal.locator('.tsugi-release-region img').count(),4,'only genuine regional feeds show flags');
    for(const [row,label,code] of [[korea,'South Korea','KR'],[japan,'Japan','JP']]){
      assert.equal(await row.locator('.tsugi-release-region h3').innerText(),label);
      const flag=row.locator('.tsugi-release-region img');
      assert.equal(await flag.getAttribute('src'),`/reader-marks/languages/${code}.svg`);
      await flag.evaluate(img=>img.decode());
      assert.ok(await flag.evaluate(img=>img.naturalWidth>0),'regional flag asset decodes');
      assert.match(await row.locator('[data-ui="release-calendar-card"]').first().innerText(),new RegExp(`Demo ${code}`));
    }

    assert.equal(await cal.locator('[data-feed="broadcast-fr"]').count(),0,'France is removed from the calendar');
    assert.equal(await japan.locator('[data-ui="release-calendar-card"]').count(),8,'all mapped anime in the Japan schedule are shown');
    assert.equal(await japan.getByText('Unmapped Japan fixture',{exact:true}).count(),0,'unmapped titles cannot acquire fabricated playback IDs');
    const calendarSearch=watch.locator('.tsugi-release-toolbar').getByRole('button',{name:'Search movies & series',exact:true});
    await calendarSearch.click();
    const dialog=page.getByRole('dialog',{name:'Search titles',exact:true});
    await dialog.waitFor();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
    assert.ok(await calendarSearch.evaluate(el=>el===document.activeElement),'calendar search reuses the shared, focus-restoring dialog');
    const first=usa.locator('[data-ui="release-calendar-card"]').first();
    assert.match(await first.innerText(),/Demo US/);
    assert.match(await first.innerText(),/S02E01/);
    assert.match(await first.innerText(),/48 min/);
    assert.match(await first.innerText(),/Fixture episode 1/);
    assert.equal(await first.locator('.tsugi-release-clock time').count(),1);
    const encore=usa.locator('[data-ui="release-calendar-card"]').last();
    assert.match(await encore.innerText(),/S02E12/,'another scheduled episode of the same mapped series remains visible');
    assert.match(await encore.innerText(),/Fixture encore/);
    const queue=first.getByRole('button',{name:'Add After the rain to queue'});
    await queue.press('Enter');
    await first.getByRole('button',{name:'Remove After the rain from queue'}).waitFor();
    await encore.getByRole('button',{name:'Remove After the rain from queue'}).waitFor({state:'attached'});
    await first.getByRole('button',{name:'Remove After the rain from queue'}).click();
    await queue.waitFor();
    const next=usa.locator('[data-ui="media-row-nav"]').getByRole('button',{name:'Next',exact:true});
    const slide=usa.locator('[data-ui="media-row-item"]').first();
    const prior=(await slide.boundingBox()).x, gbPrior=(await gb.locator('[data-ui="media-row-item"]').first().boundingBox()).x;
    await next.click();
    await page.waitForFunction(x=>document.querySelector('[data-feed="broadcast-us"] [data-ui="media-row-item"]').getBoundingClientRect().x<x-50,prior);
    assert.ok(Math.abs((await gb.locator('[data-ui="media-row-item"]').first().boundingBox()).x-gbPrior)<2,'each regional carousel moves independently');
    await usa.locator('[data-ui="media-row-nav"]').getByRole('button',{name:'Previous',exact:true}).click();
    await page.waitForFunction(x=>Math.abs(document.querySelector('[data-feed="broadcast-us"] [data-ui="media-row-item"]').getBoundingClientRect().x-x)<2,prior);
    for(const width of [2560,2300,2048,1341,390]){
      await page.setViewportSize({width,height:width===2560?1440:width===2300?1294:width===2048?1124:width===1341?736:850});
      if(width===390){const collapse=watch.getByRole('button',{name:'Collapse sidebar',exact:true});if(await collapse.isVisible())await collapse.click();}
      await cal.evaluate(el=>{
        for(let node=el;node;node=node.parentElement){if(node.scrollHeight>node.clientHeight)node.scrollTop=0;}
      });
      await page.mouse.move(0,0);
      await page.evaluate(()=>document.activeElement?.blur());
      await page.evaluate(()=>document.fonts.ready);
      const geometry=await cal.evaluate(node=>{
        const bounds=el=>el.getBoundingClientRect();
        const card=node.querySelector('[data-ui="release-calendar-card"]');
        const c=bounds(card),art=bounds(card.querySelector('.tsugi-watch-calendar-art'));
        const header=bounds(node.closest('.tsugi-watch-hub').querySelector(':scope > header'));
        const board=bounds(node), row=bounds(node.querySelector('[data-feed="broadcast-us"]'));
        return {screen:innerWidth,overflow:document.documentElement.scrollWidth-innerWidth,headerLeft:header.left,boardLeft:board.left,boardRight:board.right,width:board.width,cardWidth:c.width,cardHeight:c.height,posterRatio:art.width/art.height,cardRatio:c.width/c.height,count:row.width/c.width,cardLeft:c.left};
      });
      assert.ok(geometry.overflow<=1&&geometry.cardRatio>1&&Math.abs(geometry.posterRatio-2/3)<0.02,'landscape cards fit viewport with portrait artwork: '+JSON.stringify(geometry));
      assert.ok(Math.abs(geometry.headerLeft-geometry.boardLeft)<=4,'calendar aligns to Watch gutter: '+JSON.stringify(geometry));
      if(width>=2048)assert.ok(geometry.count>=4.5&&geometry.count<=6.5&&geometry.width>1500&&geometry.cardWidth<=416,'desktop fits more compact cards in the normal content width: '+JSON.stringify(geometry));
      if(width===1341)assert.ok(geometry.count>=3.9&&geometry.count<=4.6&&geometry.cardHeight<=112,'reference-size shelf fits four compact cards: '+JSON.stringify(geometry));
      if(width===390)assert.ok(await queue.evaluate(el=>{const r=el.getBoundingClientRect();return el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'compact arrow must not obscure queue button');
      for(const [kind,card] of [['personal',personal.locator('[data-ui="release-calendar-card"]').first()],['personal-long-title',personal.locator('[data-ui="release-calendar-card"]').last()],['regional',first]]){
        const actions=await card.evaluate(el=>{
          const rect=node=>node.getBoundingClientRect();
          const queueButton=el.querySelector('.tsugi-release-queue'),viewButton=el.querySelector('.tsugi-release-card-open');
          const c=rect(el),view=rect(el.querySelector('.tsugi-release-view')),q=rect(queueButton),meta=rect(el.querySelector('.tsugi-release-card-meta'));
          const hit=(node,r)=>r.left<0||r.top<0||r.right>innerWidth||r.bottom>innerHeight||node.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));
          return {width:innerWidth,gap:q.left-view.right,centerError:Math.abs((q.top+q.bottom-view.top-view.bottom)/2),heightError:Math.abs(q.height-view.height),queueSize:q.width,viewHeight:view.height,edgeRight:c.right-q.right,edgeBottom:c.bottom-q.bottom,metaGap:Math.min(q.top,view.top)-meta.bottom,titleGap:rect(el.querySelector('.tsugi-release-episode')).top-rect(el.querySelector('.tsugi-release-card-title strong')).bottom,titleHeight:rect(el.querySelector('.tsugi-release-card-title strong')).height,detailHeight:rect(el.querySelector('.tsugi-release-episode')).height,metaHeight:meta.height,queueHit:hit(queueButton,q),viewHit:hit(viewButton,view),inactiveFlat:queueButton.getAttribute('aria-pressed')==='true'||getComputedStyle(queueButton).backgroundColor==='rgba(0, 0, 0, 0)'};
        });
        assert.ok(actions.gap>=7.5&&actions.centerError<=1&&actions.heightError<=1&&actions.queueSize>=29.5&&actions.viewHeight>=29.5&&actions.edgeRight>=8&&actions.edgeBottom>=8&&actions.metaGap>=1&&actions.titleGap>=1&&actions.detailHeight>=12&&actions.metaHeight>=18&&actions.queueHit&&actions.viewHit&&actions.inactiveFlat,
          'calendar action controls share one aligned row, with clear metadata and eight-pixel separation: '+kind+' '+JSON.stringify(actions));
        console.log('RELEASE_CALENDAR_ACTIONS',kind,JSON.stringify(actions));
      }
      console.log('RELEASE_CALENDAR',JSON.stringify(geometry));
      if(screenshotDir){
        await page.locator('img:visible').evaluateAll(imgs=>Promise.allSettled(imgs.filter(img=>{const r=img.getBoundingClientRect();return r.bottom>0&&r.top<innerHeight&&r.right>0&&r.left<innerWidth}).map(img=>img.decode())));
        await page.screenshot({path:join(screenshotDir,'release-calendar-fixture-'+width+'.png'),animations:'disabled'});
        if(width===2048||width===390){
          await japan.scrollIntoViewIfNeeded();
          await japan.locator('img').evaluateAll(imgs=>Promise.allSettled(imgs.map(img=>img.decode())));
          await page.screenshot({path:join(screenshotDir,'release-calendar-japan-'+width+'.png'),animations:'disabled'});
        }
        if(width===2560||width===390){
          await personal.scrollIntoViewIfNeeded();
          await personal.locator('img').evaluateAll(imgs=>Promise.allSettled(imgs.map(img=>img.decode())));
          await page.screenshot({path:join(screenshotDir,'release-calendar-personal-'+width+'.png'),animations:'disabled'});
        }
      }
    }
    // The following day is a new cache key. Japan still renders its real
    // flag and heading when TVmaze has no IMDb-mapped schedule entries.
    emptyCountry='JP';
    const nextDate=new Date();nextDate.setDate(nextDate.getDate()+1);
    await page.clock.setFixedTime(nextDate);
    await watch.locator('.tsugi-release-toolbar [data-ui="watch-catalogue-refresh"]').click();
    await japan.getByText('No mapped series in this schedule.',{exact:true}).waitFor();
    assert.equal(await japan.locator('.tsugi-release-region h3').innerText(),'Japan');
    assert.equal(await japan.locator('[data-ui="release-calendar-card"]').count(),0);
    await korea.locator('[data-ui="release-calendar-card"]').first().waitFor({state:'attached'});
    await personal.locator('[data-ui="release-calendar-card"]').first().waitFor({state:'attached'});
    assert.match(await personal.innerText(),/S01E02 · Upcoming episode/);
    await page.evaluate(()=>{
      for(const fixture of Object.values(window.__stremioFixture.releaseCalendarMetadata))for(const video of fixture.videos)video.released='1900-01-01';
    });
    await watch.locator('.tsugi-release-toolbar [data-ui="watch-catalogue-refresh"]').click();
    await personal.getByText('No upcoming episode dates were provided for your series.',{exact:true}).waitFor();
    assert.equal(await personal.locator('[data-ui="release-calendar-card"]').count(),0,'refresh removes entries without upcoming dates');
    await page.evaluate(()=>{
      const fixture=window.__stremioFixture.releaseCalendarMetadata.tt9876543;
      const tomorrow=new Date();tomorrow.setDate(tomorrow.getDate()+1);
      fixture.videos[1].released=tomorrow.toISOString().slice(0,10);
    });
    await watch.locator('.tsugi-release-toolbar [data-ui="watch-catalogue-refresh"]').click();
    await personal.locator('[data-ui="release-calendar-card"]').first().waitFor({state:'attached'});
    await watch.getByRole('button',{name:'Switch profile',exact:true}).click();
    await watch.locator('[data-ui="watch-profile-picker"] button[data-profile-id="2"]').click();
    await watch.locator('[data-ui="watch-hub-picker"] [data-watch-destination="standalone"]').click();
    await watch.locator('[data-ui="watch-hub-picker"]').getByRole('button',{name:'Continue',exact:true}).click();
    await watch.getByRole('navigation',{name:'Watch navigation',exact:true}).getByRole('button',{name:'Release calendar',exact:true}).click();
    await personal.getByText('Save or follow a series to see its upcoming episodes here.',{exact:true}).waitFor();
    assert.equal(await personal.locator('[data-ui="release-calendar-card"]').count(),0,'calendar rows do not leak across profiles');
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.filter(c=>c.kind==='profile-request'&&c.profileId===2&&c.action.itemId==='tt9876543').length),0);
  }catch(error){console.log('CALENDAR_PAGE',await page.locator('body').innerText().catch(()=>''));if(screenshotDir)await page.screenshot({path:join(screenshotDir,'calendar-debug.png')}).catch(()=>{});throw error;}finally{await page.close();}
}
