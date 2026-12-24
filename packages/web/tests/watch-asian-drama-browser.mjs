import { assertFlatHeroIcons } from './flat-hero-icon-check.mjs';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { verifyWatchBrowseHero } from './watch-browse-hero-check.mjs';

export async function verifyAsianDramaBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB'});
  page.setDefaultTimeout(15_000);
  try{
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    const artworks = await Promise.all(['hero-neon','hero-train'].map(file=>readFile(new URL('../public/design/shared/'+file+'.webp',import.meta.url))));
    await page.route(/https:\/\/image\.tmdb\.org\/t\/p\/w(?:500|1280)\/drama-fixture-[0-9]+\.webp$/,route=>{
      const url=route.request().url();
      const id=Number(url.match(/-(\d+)\.webp$/)?.[1]??0);
      if(id===778&&url.includes('/w1280/'))return route.fulfill({status:404});
      return route.fulfill({contentType:'image/webp',headers:{'access-control-allow-origin':'*'},body:artworks[id%artworks.length]});
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture,host=window.aiostreamsApp,send=host.send.bind(host);
      f.boardFixture=true;f.dramaCalls=[];
      localStorage.setItem('tsugi.landscape.local-only','true');
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Drama stream fixture',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      const history=(itemId,videoId,title,episodeTitle,completed=false)=>({updatedAt:Date.now(),progress:{mediaType:'series',itemId,videoId,title,episodeTitle,positionMs:completed?100000:38000,durationMs:100000,completed}});
      f.profiles[0].history=[
        history('tmdb:tv:90062','tt90062:1:1','Spotlight series three','The first episode'),
        history('tmdb:tv:90062','tt90062:1:2','Spotlight series three','The completed episode',true),
        history('tmdb:tv:11111','tt11111:1:1','Spotlight series three','Not this show'),
      ];
      host.send=message=>{
        const scoped=message.action,action=scoped?.action;
        if(message.type!=='stremio-request'||scoped?.kind!=='profile-request'||action?.kind!=='tmdb-asian-drama')return send(message);
        const {originCountry,page,featured}=action,profileId=scoped.profileId;
        f.dramaCalls.push({profileId,originCountry,page,featured});
        const entry=(id,name,originalName,originalLanguage,country=originCountry,year='2026',genreIds=[18,35])=>({id:'tmdb:tv:'+id,mediaType:'series',originCountry:country,name,originalName,originalLanguage,genreIds,description:'A family mystery unfolds across three generations after a quiet town loses one of its own.',poster:'https://image.tmdb.org/t/p/w500/drama-fixture-'+id+'.webp',background:'https://image.tmdb.org/t/p/w1280/drama-fixture-'+id+'.webp',releaseInfo:year+'-03-15'});
        const titles=(base,language,names)=>names.map((name,index)=>entry(base+index,name,undefined,language,originCountry,String(2026-index),[18,[35,9648,80,10765][index%4]]));
        const data=(items,nextPage=null)=>({profileId,originCountry,page,items:featured?items.slice(0,1):items,nextPage:featured?null:nextPage});
        const respond=(data,error=null)=>queueMicrotask(()=>f.emitPlayer({type:'stremio-result',request:message.request,data,error}));
        if(originCountry==='JP'){
          const sendJapan=()=>respond(data(titles(778,'ja',['Late Japanese drama','Silent Town','Last Train','Still Water','Blue Hour'])));
          if(f.japanReleased)return sendJapan();
          const releaseEarlier=f.releaseDrama;
          f.releaseDrama=()=>{f.japanReleased=true;releaseEarlier?.();sendJapan();};
          return;
        }
        if(originCountry==='TH'&&!f.allowThai)return respond(null,'tmdb-auth');
        if(originCountry==='TH')return respond(data(titles(350,'th',['A Summer in Bangkok','Night Garden','The Old House','Our Season','After the Rain'])));
        if(originCountry==='IN')return respond(data([entry(90021,'An Indian drama','தமிழ் நாடகம்','ta','IN','2024',[18,9648]),...titles(850,'hi',['The Village','A Second Story','Delhi Letters','A Clear Day'])]));
        if(originCountry==='HK')return respond(data([entry(770,'Hong Kong drama','原題','zh')]));
        if(originCountry==='CN'){
          const current=titles(650,'zh',['The Long Season','In the Valley','Hidden Valley','Meet Me Here','Winter Light']).map(item=>({...item,poster:undefined,background:undefined}));
          return respond(data(featured?current:[entry(642,'Archive favourite',undefined,'zh','CN','2002'),...current]));
        }
        if(originCountry==='KR'&&page===1)return respond(data([
          entry(90062,'Spotlight series three','드라마','ko'),
          entry(177,'Spotlight series three','原題','ja'),
          ...titles(250,'ko',['Season of Change','The Missing Door','As We Were']),
          entry(788,'Wrong country','原題','ko','TW'),
        ],2));
        if(originCountry==='KR'&&page===2)return respond(data([entry(90062,'Duplicate page title','드라마','ko'),entry(179,'Second page drama','제목','ko')]));
        return respond(data([]));
      };
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default 1 addon/}).click();
    const hub=watch.locator('[data-ui="watch-hub-picker"]');
    await hub.locator('[data-watch-destination="standalone"]').click();
    await hub.getByRole('button',{name:'Continue',exact:true}).click();
    await watch.getByRole('navigation',{name:'Watch navigation'}).getByRole('button',{name:'Asian Drama',exact:true}).click();
    const collection=watch.locator('[data-ui="watch-asian-drama"]');
    const grid=collection.locator('[data-ui="watch-asian-drama-grid"]');
    const card=grid.locator('[data-tmdb-id="tmdb:tv:90062"]').getByRole('button',{name:'Spotlight series three',exact:true});
    const region=collection.getByRole('group',{name:'Production region'});
    const filter=collection.getByRole('searchbox',{name:'Filter loaded titles'});
    const hero=collection.locator('.tsugi-drama-hero');
    const library=collection.locator('section[aria-labelledby="tsugi-drama-library"]');
    await card.waitFor();
    const dramaTitle=collection.getByRole('heading',{name:'Asian Drama',exact:true});
    const japanHeading=collection.locator('#tsugi-drama-JP');
    await page.evaluate(()=>document.fonts.ready);
    assert.ok(await dramaTitle.evaluate(el=>el.classList.contains('sr-only')&&el.getBoundingClientRect().width<=1),'the duplicate visible hero heading is removed without losing the accessible name');
    assert.ok(await japanHeading.evaluate(el=>getComputedStyle(el).fontFamily.split(',')[0].replace(/["']/g,'')==='Outfit'&&document.fonts.check('400 28px Outfit')),'country headings use the bundled Outfit face');
    assert.equal(await collection.getByText(/Featured screening|Five screening rooms|The program|Your screening room/).count(),0,'catalogue does not label its visual treatment');
    assert.equal(await collection.locator('.tsugi-drama-mast p').count(),0);
    if(screenshotDir)await page.waitForFunction(()=>{const art=document.querySelector('.tsugi-drama-hero-art img');return art?.complete&&art.naturalWidth>0&&Number(getComputedStyle(art).opacity)>.98;});
    await verifyWatchBrowseHero({page,artSelector:'.tsugi-drama-hero-art',screenshotDir,tag:'asian-drama'});
    await assertFlatHeroIcons(hero.locator('.tsugi-drama-bookmark'),'Asian Drama');
    await page.setViewportSize({width:1440,height:900});
    const stage = collection.locator('.tsugi-drama-premiere');
    const stageHeight = (await stage.boundingBox()).height;
    assert.equal(await stage.locator('.tsugi-selection-glide').count(),1,'the featured country uses the shared selection marker');
    await region.getByRole('button',{name:'South Korea',exact:true}).press('ArrowRight');
    await hero.getByRole('heading',{name:'The Long Season'}).waitFor();
    await collection.locator('section[aria-labelledby="tsugi-drama-CN"]').getByRole('button',{name:'Details for Archive favourite'}).waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.dramaCalls.some(call=>call.originCountry==='CN'&&call.featured&&call.page===1)),
      'the current lead comes from the separate recent-popularity feed, not the top archive card');
    assert.equal(await region.getByRole('button',{name:'China',pressed:true}).evaluate(el=>el===document.activeElement),true);

    await region.getByRole('button',{name:'Japan',exact:true}).click();
    await page.waitForFunction(()=>window.__stremioFixture.releaseDrama);
    await hero.getByRole('status').filter({hasText:'Loading dramas…'}).waitFor();
    assert.ok(Math.abs((await stage.boundingBox()).height-stageHeight)<=1,'loading a country leaves the stage the same height');
    await region.getByRole('button',{name:'India',exact:true}).click();
    await hero.getByRole('heading',{name:'An Indian drama'}).waitFor();
    await page.evaluate(()=>window.__stremioFixture.releaseDrama());
    assert.equal(await hero.getByRole('heading',{name:'Late Japanese drama'}).count(),0,'late region results cannot replace the current hero');
    assert.ok(Math.abs((await stage.boundingBox()).height-stageHeight)<=1,'changing featured titles does not shift country shelves');
    const spotlight=code=>collection.locator('section[aria-labelledby="tsugi-drama-'+code+'"] .tsugi-drama-spotlight');
    for(const code of ['KR','JP']){
      const art=spotlight(code).locator('.tsugi-drama-spotlight-image');
      await art.scrollIntoViewIfNeeded();
      await page.waitForFunction(region=>document.querySelector('section[aria-labelledby="tsugi-drama-'+region+'"] .tsugi-drama-spotlight-image')?.naturalWidth===1672,code);
    }
    const leadSave=spotlight('KR').getByRole('button',{name:'Save Spotlight series three to drama watchlist',exact:true});
    await leadSave.press('Enter');
    const leadRemove=spotlight('KR').getByRole('button',{name:'Remove Spotlight series three from drama watchlist',pressed:true,exact:true});
    await leadRemove.waitFor();
    await library.getByRole('button',{name:'Spotlight series three',exact:true}).waitFor();
    assert.equal(await watch.locator('[data-ui="watch-item-details"]').count(),0,'bookmark does not also open title details');
    await leadRemove.click();
    await leadSave.waitFor();
    await collection.getByRole('button',{name:'Browse dramas from India'}).click();
    assert.equal(await collection.locator('.tsugi-drama-filters').getByRole('combobox',{name:'Country'}).inputValue(),'IN');
    await grid.getByText('Original language: Tamil',{exact:true}).waitFor();
    await collection.getByRole('combobox',{name:'Genre'}).selectOption('9648');
    await collection.getByRole('combobox',{name:'Year'}).selectOption('2024');
    await filter.fill('தமிழ்');
    assert.equal(await grid.locator('[data-tmdb-id]').count(),1);
    await grid.getByRole('button',{name:'An Indian drama',exact:true}).click();
    const details=watch.locator('[data-ui="watch-item-details"]');
    await details.waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='tmdb-identity'&&c.action.itemId==='tmdb:tv:90021'));
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    assert.equal(await filter.inputValue(),'தமிழ்');

    await collection.getByRole('button',{name:'Reset filters',exact:true}).click();
    await collection.getByRole('button',{name:'Browse dramas from South Korea'}).click();
    assert.equal(await grid.getByRole('button',{name:'Spotlight series three',exact:true}).count(),2,'same title may have two canonical series IDs');
    assert.equal(await grid.getByRole('button',{name:'Wrong country',exact:true}).count(),0);
    assert.ok(await grid.getByText('Original language: Japanese',{exact:true}).isVisible(),'original language stays distinct from the South Korea production filter');
    await collection.getByRole('button',{name:'Load more dramas',exact:true}).click();
    await grid.getByRole('button',{name:'Second page drama',exact:true}).waitFor();
    assert.equal(await grid.getByRole('button',{name:'Duplicate page title',exact:true}).count(),0);
    await filter.fill('드라마');
    assert.equal(await grid.locator('[data-tmdb-id]').count(),1,'filter matches original-language titles');
    await grid.getByRole('button',{name:'Save Spotlight series three to drama watchlist',exact:true}).click();
    await library.getByRole('button',{name:'Spotlight series three',exact:true}).waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='watch-collection-set'&&c.action.collection==='queue'&&c.action.item.id==='tmdb:tv:90062'&&c.action.enabled)));
    const libraryViews=library.getByRole('group',{name:'Drama library views',exact:true});
    const completed=libraryViews.getByRole('button',{name:'Completed episodes',exact:true});
    await libraryViews.locator('.tsugi-selection-glide').waitFor();
    await libraryViews.getByRole('button',{name:'Watchlist',exact:true}).press('End');
    assert.equal(await completed.getAttribute('aria-pressed'),'true');
    assert.ok(await completed.evaluate(el=>document.activeElement===el),'Drama library keeps keyboard focus on its gliding selection');

    await library.getByText('The completed episode',{exact:true}).waitFor();
    assert.equal(await library.getByText('Not this show',{exact:true}).count(),0,'history never matches by name');
    await card.click();
    const episode=details.locator('[data-video-id="tt90062:1:1"]');
    await episode.waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.calls.some(c=>c.kind==='profile-request'&&c.profileId===1&&['tmdb-identity','tmdb-title'].includes(c.action.kind)&&c.action.itemId==='tmdb:tv:90062'));
    assert.equal(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.action?.kind==='begin-stream-options')),false,'opening a title never offers an invented stream');
    await episode.click();
    const streams=page.locator('[data-ui="watch-stream-groups"]');
    await streams.getByRole('button',{name:'Play',exact:true}).first().waitFor();
    assert.ok(await page.evaluate(()=>window.__stremioFixture.calls.some(c=>c.kind==='profile-request'&&c.profileId===1&&c.action.kind==='begin-stream-options'&&c.action.videoId==='tt90062:1:1')));
    await page.keyboard.press('Escape');
    await streams.waitFor({state:'detached'});
    await watch.getByRole('button',{name:'Close title',exact:true}).click();
    assert.equal(await filter.inputValue(),'드라마');
    await page.waitForFunction(()=>document.activeElement?.closest('[data-tmdb-id]')?.getAttribute('data-tmdb-id')==='tmdb:tv:90062');

    await collection.locator('.tsugi-drama-filters').getByRole('combobox',{name:'Country'}).selectOption('HK');
    await filter.fill('');
    await grid.getByRole('button',{name:'Hong Kong drama',exact:true}).waitFor();
    assert.equal(await collection.locator('.tsugi-drama-filters').getByRole('combobox',{name:'Country'}).locator('option[value="TW"]').textContent(),'Taiwan');
    await region.getByRole('button',{name:'Thailand',exact:true}).click();
    await hero.getByRole('button',{name:'Open TMDB settings',exact:true}).click();
    await watch.locator('[data-watch-pane="tmdb"]').waitFor();
    await page.evaluate(()=>{window.__stremioFixture.allowThai=true;});
    await watch.getByRole('button',{name:'Back to streaming hub',exact:true}).click();
    await hero.getByRole('heading',{name:'Spotlight series three',exact:true}).waitFor();
    await region.getByRole('button',{name:'Thailand',exact:true}).click();
    await hero.getByRole('heading',{name:'A Summer in Bangkok',exact:true}).waitFor();
    await region.getByRole('button',{name:'South Korea',exact:true}).click();
    await hero.getByRole('heading',{name:'Spotlight series three',exact:true}).waitFor();
    const sectionNav=collection.getByRole('navigation',{name:'Drama page sections'});
    const countryJump = sectionNav.getByRole('combobox',{name:'Jump to country shelf'});
    await countryJump.selectOption('all');
    await page.waitForFunction(()=>document.activeElement?.id==='tsugi-drama-KR');
    await countryJump.selectOption('IN');
    await page.waitForFunction(()=>document.activeElement?.id==='tsugi-drama-IN');
    assert.ok((await page.evaluate(()=>window.__stremioFixture.dramaCalls)).every(call=>call.profileId===1));
    for(const width of [2560,2048,1440,1024,768,440,390,360]){
      await page.setViewportSize({width,height:width===2560?1440:900});
      await watch.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
      await sectionNav.getByRole('button',{name:'Featured',exact:true}).click();
      const stageBox = await stage.boundingBox();
      const featuredLayout=await collection.evaluate(el=>{
        const box=selector=>el.querySelector(selector).getBoundingClientRect();
        const stage=el.querySelector('.tsugi-drama-premiere');
        const panel=box('.tsugi-drama-hero');
        const copy=box('.tsugi-drama-hero h2');
        const nav=el.querySelector('.tsugi-drama-jump');
        const featured=box('.tsugi-drama-jump button');
        const list=box('.tsugi-drama-mast > .tsugi-drama-button');
        const resume=stage.nextElementSibling;
        const firstCountry=resume.nextElementSibling;
        return {
          navInside:nav.getBoundingClientRect().bottom<=copy.top&&nav.getBoundingClientRect().top>=panel.top,
          navPaint:getComputedStyle(nav).backgroundColor,
          listAligned:Math.abs((featured.top+featured.bottom-list.top-list.bottom)/2)<=1&&featured.right<list.left&&list.right<=innerWidth,
          resumeGap:resume.getBoundingClientRect().top-stage.getBoundingClientRect().bottom,
          firstCountryGap:firstCountry.getBoundingClientRect().top-resume.getBoundingClientRect().bottom,
          countryAlign:Math.abs(box('.tsugi-drama-program').left-copy.left),
          height:[...el.querySelectorAll('.tsugi-drama-actions>button,.tsugi-drama-mast :is(button,select)')].map(button=>button.getBoundingClientRect().height)
        };
      });
      assert.ok(featuredLayout.listAligned,'My drama list aligns with the hero shortcuts at '+width);
      assert.ok(featuredLayout.navInside&&featuredLayout.navPaint==='rgba(0, 0, 0, 0)','shortcuts sit inside Featured without an opaque horizontal bar '+width);
      assert.ok(featuredLayout.resumeGap<=22&&featuredLayout.firstCountryGap<=26&&featuredLayout.countryAlign<=1,'the hero, resume and first shelf share tight aligned spacing at '+width+' '+JSON.stringify(featuredLayout));
      assert.ok(featuredLayout.height.every(height=>height===44),'Featured actions and shortcuts use equal 44px targets at '+width);

      const singleResume=await collection.locator('.tsugi-drama-resume').evaluate(button=>{
        const art=button.querySelector('.tsugi-drama-resume-art').getBoundingClientRect();
        const text=button.children[1].getBoundingClientRect();
        return {height:button.getBoundingClientRect().height,art:art.height,text:text.height};
      });
      assert.ok(singleResume.art<=54.5&&singleResume.height<=Math.max(64,singleResume.art+8,singleResume.text+8)+1,
        'single resume keeps a compact thumbnail without clipping wrapped labels at '+width+' '+JSON.stringify(singleResume));
      const bounds = await region.getByRole('button').evaluateAll(buttons=>buttons.map(button=>button.getBoundingClientRect().toJSON()));
      assert.ok(bounds.every(({height,width,x,y})=>height>=44&&width>=44&&x>=stageBox.x&&y>=stageBox.y),'country controls keep useful hit targets at '+width);
      assert.ok(new Set(bounds.map(({y})=>Math.round(y))).size===(width<=440?2:1),'country controls use the intended full-width rows at '+width);
      if(screenshotDir){
        await page.waitForFunction(()=>{const art=document.querySelector('.tsugi-drama-hero-art img');return art?.complete&&art.naturalWidth>0&&Number(getComputedStyle(art).opacity)>.98;});
        await page.screenshot({path:join(screenshotDir,'watch-asian-drama-'+width+'.png'),animations:'disabled'});
      }
      const shelfGeometry=await collection.locator('.tsugi-drama-country-grid').evaluateAll(grids=>grids.map(grid=>{
        const cards=[...grid.querySelectorAll('article')].map(card=>{
          const art=card.querySelector('.tsugi-drama-landscape,[data-ui="poster-card-image"]').getBoundingClientRect();
          const bookmark=card.querySelector('.tsugi-drama-bookmark').getBoundingClientRect();
          return {art:art.height, y:art.y, fits:Math.abs(bookmark.top-art.top-5)<=1&&Math.abs(art.right-bookmark.right-5)<=1&&bookmark.bottom<=art.bottom, side:bookmark.width, height:bookmark.height};
        });
        return {aligned:cards.every(card=>Math.abs(card.art-cards[0].art)<=1&&Math.abs(card.y-cards[0].y)<=1),sameBookmarks:cards.every(card=>card.fits&&card.side>=44&&card.height>=44&&Math.abs(card.side-cards[0].side)<=1&&Math.abs(card.height-cards[0].height)<=1)};
      }));
      assert.equal(shelfGeometry.length,5,'all screening rooms loaded for layout checks');
      assert.ok(shelfGeometry.every(row=>row.sameBookmarks),'all country bookmarks match and sit inside their artwork at '+width);
      if(width>900)assert.ok(shelfGeometry.every(row=>row.aligned),'feature sits on the same desktop artwork baseline as its posters at '+width);
      if(screenshotDir&&[2048,390].includes(width)){
        const bounds=spotlight('KR').locator('..');
        await spotlight('KR').scrollIntoViewIfNeeded();
        await page.waitForFunction(()=>{
          const grid=document.querySelector('section[aria-labelledby="tsugi-drama-KR"] .tsugi-drama-country-grid');
          const arts=[...grid.querySelectorAll('.tsugi-drama-spotlight-image,[data-ui="poster-card-image"] [data-ui="artwork"]')];
          return arts.length===5&&arts.every(art=>art instanceof HTMLCanvasElement||(art.complete&&art.naturalWidth>0&&Number(getComputedStyle(art).opacity)>.98));
        });
        await bounds.screenshot({path:join(screenshotDir,'watch-asian-drama-screenings-'+width+'.png'),animations:'disabled'});
      }
      const anchored=await collection.evaluate(el=>{
        const scroll=el.closest('[data-page="direct-watch"]'),navigation=el.querySelector('.tsugi-drama-jump');
        const stage=el.querySelector('.tsugi-drama-premiere');
        const previous=scroll.scrollTop, offset=()=>navigation.getBoundingClientRect().top-stage.getBoundingClientRect().top;
        const initial=offset();
        scroll.scrollTop=850;
        const after=offset(), offscreen=navigation.getBoundingClientRect().bottom<0;
        scroll.scrollTop=previous;
        return {initial,after,offscreen,width:el.clientWidth,available:el.parentElement.clientWidth};
      });
      assert.ok(Math.abs(anchored.initial-anchored.after)<2&&anchored.offscreen,'hero shortcuts scroll away with the featured artwork at '+width+' '+JSON.stringify(anchored));
      if(width>=1440)assert.ok(anchored.width>=anchored.available-2,'catalogue uses the available Watch width at '+width);
      const navFits=await sectionNav.evaluate(el=>el.clientWidth+1>=el.scrollWidth);
      assert.ok(navFits, 'all page shortcuts visible without horizontal scrolling at '+width);
      assert.ok(await sectionNav.getByRole('combobox',{name:'Jump to country shelf'}).evaluate(el=>{
        const measure=document.createElement('canvas').getContext('2d');
        const style=getComputedStyle(el);
        measure.font=style.font;
        const textWidth=measure.measureText(el.selectedOptions[0].textContent).width;
        return textWidth<=el.clientWidth-parseFloat(style.paddingInlineStart)-parseFloat(style.paddingInlineEnd)+1;
      }),'country jump label fits beside its chevron at '+width);
      const dimensions=await collection.evaluate(node=>{
        const area=node.closest('[data-page="direct-watch"]');
        const fits=element=>element.scrollWidth<=element.clientWidth+1;
        return {viewport:fits(area),sections:[...node.querySelectorAll('.tsugi-drama-section,.tsugi-drama-program')].every(fits)};
      });
      assert.ok(dimensions.viewport&&dimensions.sections,'Asian Drama viewport and body sections have no horizontal overflow at '+width+' ('+JSON.stringify(dimensions)+')');
      assert.ok(await region.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'screening-room programme fits at '+width);
    }
    await region.getByRole('button',{name:'China',exact:true}).click();
    await hero.getByRole('heading',{name:'The Long Season',exact:true}).waitFor();
    assert.equal(await hero.locator('.tsugi-drama-hero-art').count(),0,'missing art leaves no blank image area');
    await page.emulateMedia({reducedMotion:'reduce', forcedColors:'active'});
    await region.getByRole('button',{name:'South Korea',exact:true}).press('End');
    const activeCountry=region.getByRole('button',{name:'India',pressed:true,exact:true});
    await activeCountry.waitFor();
    assert.ok(await activeCountry.evaluate(el=>el===document.activeElement&&getComputedStyle(el).borderTopWidth==='1px'),'forced colors keeps a visible region selection and keyboard focus');
    await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'none'});
    await page.setViewportSize({width:390,height:900});
    await watch.evaluate(el=>el.scrollTo({top:0,behavior:'instant'}));
    await sectionNav.getByRole('button',{name:'Explore all',exact:true}).click();
    const exploreHeading=collection.locator('#tsugi-drama-explore');
    assert.equal(await exploreHeading.evaluate(el=>document.activeElement===el),true);
    assert.ok(await exploreHeading.evaluate(el=>el.getBoundingClientRect().top>=document.querySelector('.tsugi-drama-jump').getBoundingClientRect().bottom-1),'sticky shortcuts do not cover the focused Explore heading');
    assert.ok(await collection.locator('.tsugi-drama-filters').evaluate(el=>{
      const search=el.querySelector('.tsugi-drama-search[data-tsugi-search="compact"]');
      const [country,genre,year,sort]=[...el.querySelectorAll('select')].map(control=>control.getBoundingClientRect());
      const frame=search.getBoundingClientRect();
      const input=search.querySelector('input').getBoundingClientRect();
      return Math.abs(frame.left-country.left)<2&&Math.abs(frame.right-genre.right)<2
        && input.left>frame.left&&input.right<frame.right&&input.width>0
        && Math.abs(country.width-genre.width)<2&&Math.abs(country.x-year.x)<2&&Math.abs(genre.x-sort.x)<2;
    }),'compact search spans the same two-column grid as the filters');
    if(screenshotDir){
      await page.screenshot({path:join(screenshotDir,'watch-asian-drama-explore-390.png'),animations:'disabled'});
    }
    console.log('PASS: Asian Drama screening rooms, India, TMDB filters, Watch queue, history, exact stream route, settings recovery and compact layouts.');
    const externalVideoRequests=[];
    page.on('request',req=>{if(/(^|\.)(youtube\.com|youtu\.be)$/.test(new URL(req.url()).hostname)) externalVideoRequests.push(req.url());});
    const nav=watch.getByRole('navigation',{name:'Watch navigation'});
    await watch.getByRole('button',{name:'App settings',exact:true}).click();
    const appSettings=page.getByRole('dialog',{name:'App settings',exact:true});
    await appSettings.locator('[data-ui="amv-opt-in"]').getByRole('checkbox',{name:/Show AMVs/}).check();
    await appSettings.getByRole('button',{name:'Close',exact:true}).click();
    await nav.getByRole('button',{name:'AMVs',exact:true}).click();
    const amv=watch.locator('[data-ui="watch-amv-library"]');
    await amv.getByText('No AMVs saved yet.',{exact:true}).waitFor();
    await amv.getByRole('button',{name:'Add video',exact:true}).click();
    await amv.getByLabel('YouTube video link').fill('https://youtu.be/abcdefghijk?si=discard-this');
    await amv.getByLabel('Video title').fill('Fixture video');
    await amv.getByLabel('Creator').fill('Fixture editor');
    await amv.getByLabel('Anime (optional)').fill('Fixture Anime');
    await amv.getByRole('button',{name:'Save video',exact:true}).click();
    const link=amv.getByRole('link',{name:'Open on YouTube: Fixture video',exact:true});
    await link.waitFor();
    assert.equal(await link.getAttribute('href'),'https://www.youtube.com/watch?v=abcdefghijk');
    assert.ok(await amv.evaluate(el=>el.clientWidth+1>=el.scrollWidth),'AMV fits the compact Watch workspace');
    await page.evaluate(()=>{window.__stremioFixture.profiles[0].history=[];});
    await nav.getByRole('button',{name:'Asian Drama',exact:true}).click();
    await collection.waitFor();
    await collection.locator('.tsugi-drama-hero-art img').waitFor();
    const emptyResume=collection.locator('section[aria-labelledby="tsugi-drama-continue"]');
    assert.equal(await emptyResume.locator(':scope > *').count(),1,'empty resume leaves only the header, not a placeholder row');
    assert.ok((await emptyResume.boundingBox()).height<=44,'the empty Continue Watching section uses one row');
    await emptyResume.getByRole('button',{name:'Viewing history'}).click();
    assert.equal(await library.locator('#tsugi-drama-library').evaluate(el=>document.activeElement===el),true);
    await nav.getByRole('button',{name:'AMVs',exact:true}).click();
    await link.waitFor();
    assert.deepEqual(externalVideoRequests, [], 'browsing/saving AMVs does not contact YouTube');
    console.log('PASS: the Watch AMV destination saves and reopens an attributed canonical source without network playback.');
  }finally{await page.close();}
}
