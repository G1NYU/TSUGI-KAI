import { watchHomeAppearance } from './watch-home-appearance-test.mjs';
import assert from 'node:assert/strict';
import { readFile,writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyWatchProviderCataloguesBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},deviceScaleFactor:2,locale:'en-BE'});
  page.setDefaultTimeout(12000);
  try{
    const pictures=await Promise.all(['watch/desk-movies','watch/desk-aio','watch/desk-anime','shared/hero-train','shared/hero-neon','launch/world-video','stories/night-train']
      .map(asset=>readFile(new URL('../public/design/'+asset+'.webp',import.meta.url))));
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='image.tmdb.org'){
        const hash=[...url.pathname].reduce((sum,c)=>sum+c.charCodeAt(0),0);
        return route.fulfill({contentType:'image/webp',body:pictures[hash%pictures.length]});
      }
      return route.abort();
    });
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function(){
      const f=window.__stremioFixture;
      f.boardFixture=true; f.homeProviderFixture=true;
      localStorage.removeItem('tsugi-watch-appearance-v1:1');
      localStorage.setItem('tsugi.landscape.local-only','true');
      f.profiles[0].watchSetup={tmdbConnected:true,accountProvider:null};
      f.profiles[0].history=[
        {progress:{mediaType:'series',itemId:'tt90002',videoId:'tt90002:1:1',title:'Fixture anime series',
          episodeTitle:'Episode one',positionMs:1080000,durationMs:1200000,completed:false},updatedAt:Date.now()},
      ];
      f.directNextFixture='exact';
      f.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{
        id:'fixture.combined',name:'Connected movie and series addon',version:'1.0.0',resources:['catalog','stream'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,
        catalogs:[{id:'films',name:'Addon catalogue that must stay off Home',mediaType:'movie',extras:[]}],
      }},{sourceId:103,enabled:true,manifest:{id:'fixture.103',name:'Episode artwork source',version:'1.0.0',resources:['meta'],
        configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
    }.toString()+')();'});
    await page.goto(origin);
    await page.getByRole('button',{name:'Movies & TV',exact:true}).first().click();
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.locator('[data-ui="watch-profile-picker"] button[data-profile-id="1"]').click();
    const picker=watch.locator('[data-ui="watch-hub-picker"]');
    await picker.locator('[data-watch-destination="standalone"]').click();
    await picker.getByRole('button',{name:'Continue',exact:true}).click();
    const board=watch.locator('[data-ui="watch-catalogue-board"]');
    const homeAppearance=watchHomeAppearance(watch);
    const group=id=>board.locator('[data-collection-group="'+id+'"]');
    const card=name=>board.locator('[data-collection-tile]').and(board.getByRole('button',{name,exact:true}));
    const detail=watch.locator('[data-ui="watch-item-details"]');
    const opened=board.locator('[data-ui="watch-home-collection-panel"]');
    const assertOpenCatalogueSpacing=async()=>{
      const {top,bottom,inset}=await opened.evaluate(panel=>{
        const style=getComputedStyle(panel);
        const bounds=panel.getBoundingClientRect();
        return {top:style.borderBlockStartWidth,bottom:style.borderBlockEndWidth,
          inset:panel.querySelector('.tsugi-home-collection-panel-header').getBoundingClientRect().top-bounds.top};
      });
      assert.deepEqual([top,bottom],['0px','0px'],'the expanded shelf uses whitespace, not decorative top and bottom rules');
      assert.ok(inset>=15,'the catalogue heading still clears the preceding tiles');
    };
    const calls=(kinds)=>page.evaluate(list=>window.__stremioFixture.calls.filter(call=>list.includes(call.action?.kind)).map(call=>call.action),kinds);
    const capture=async (name,anchor)=>{
      if(!screenshotDir)return;
      await anchor.evaluate(el=>el.scrollIntoView({block:'start'}));
      await page.evaluate(()=>document.fonts.ready);
      await page.locator('img:visible').evaluateAll(imgs=>Promise.allSettled(imgs.filter(img=>{
        const rect=img.getBoundingClientRect();return rect.bottom>0&&rect.top<innerHeight&&rect.right>0&&rect.left<innerWidth;
      }).map(img=>img.decode())));
      await page.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled'});
    };
    const close=()=>opened.getByRole('button',{name:'Close catalogue'}).click();
    const discover=group('discover-collections'), services=group('streaming-services'), genres=group('genre-collections');
    await discover.waitFor();
    const resume=board.locator('[data-home-resume]'),next=board.locator('[data-ui="watch-next-episode-shelf"]');
    await resume.waitFor();
    assert.ok(await resume.evaluate(node=>node.nextElementSibling?.getAttribute('data-collection-group')==='streaming-services'),
      'Streaming Services sits directly below Continue watching by default');
    assert.equal(await next.count(),0,'Next episodes is not shown on a fresh layout with eligible history');
    await homeAppearance.open();
    const nextToggle=homeAppearance.layout.getByRole('checkbox',{name:'Next episodes',exact:true});
    assert.equal(await nextToggle.isChecked(),false);
    await nextToggle.check();
    await homeAppearance.close();
    await next.getByText('S1 E2 · Episode two',{exact:true}).waitFor();
    assert.ok(await next.evaluate(node=>node.previousElementSibling?.getAttribute('data-collection-group')==='streaming-services'),
      'opting into Next episodes does not separate Continue watching and Streaming Services');
    await homeAppearance.open();
    await homeAppearance.layout.getByRole('button',{name:'Restore default layout',exact:true}).click();
    assert.equal(await nextToggle.isChecked(),false,'restore removes the opt-in');
    await homeAppearance.close();
    await next.waitFor({state:'detached'});
    assert.equal(await discover.locator('.tsugi-collection-cover-label strong').first().textContent(),'New Movies');
    assert.equal(await discover.locator('img').count(),0,'Discover uses live labels over CSS gradients, not flattened covers');
    assert.equal(await services.locator('.tsugi-collection-cover-label').count(),0,'service originals are not double-labelled');
    const retitledGenres=['comedy','crime','documentary','drama'];
    assert.deepEqual(await genres.locator('.tsugi-collection-cover-label').evaluateAll(nodes=>nodes.map(node=>node.closest('button').dataset.collectionTile)),
      retitledGenres,'only text-free replacements receive a live genre title');
    const originals=await board.locator('[data-collection-tile] img').evaluateAll(imgs=>Promise.all(imgs.map(async img=>{
      const raw=new Image();
      raw.src=img.src;
      await raw.decode();
      return {id:img.closest('button').dataset.collectionTile,kind:img.closest('button').dataset.collectionArt,width:raw.naturalWidth,url:raw.src};
    })));
    assert.equal(originals.length,22,'all twelve provider marks and ten genre covers decode from their packaged source');
    assert.ok(originals.every(asset=>asset.kind==='service'
      ? asset.id==='mgm-plus'?asset.url.endsWith('/mgm-plus.png')&&asset.width>=512:asset.url.endsWith('/'+asset.id+'.svg')
      :asset.width>=(retitledGenres.includes(asset.id)?768:1280)));

    assert.deepEqual(await board.locator('[data-collection-group]').evaluateAll(nodes=>nodes.map(node=>node.dataset.collectionGroup)),
      ['streaming-services','discover-collections','genre-collections']);
    assert.equal(await discover.getByText('Pinned',{exact:true}).isVisible(),true);
    assert.deepEqual(await calls(['tmdb-discovery-catalog','tmdb-provider-catalog','browse-catalog','catalog']),[]);
    assert.deepEqual(await discover.getByRole('button',{expanded:false}).evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),
      ['New Movies','New Series','Trending Movies','Trending TV','Top Movies','Top Series']);
    const measurePins=async(width,dir)=>{
      const alignment=await board.locator('[data-collection-group]').evaluateAll((rows,dir)=>rows.map(row=>{
        const pin=row.querySelector('.tsugi-home-collection-pin').getBoundingClientRect();
        const heading=row.querySelector('.tsugi-home-collection-heading h3').getBoundingClientRect();
        const lane=row.querySelector('.tsugi-home-collection-viewport').getBoundingClientRect();
        const region=row.getBoundingClientRect();
        return {id:row.getAttribute('data-collection-group'),
          endOffset:dir==='rtl'?pin.left-lane.left:lane.right-pin.right,
          titleGap:dir==='rtl'?heading.left-pin.right:pin.left-heading.right,
          outside:pin.left<region.left-.25||pin.right>region.right+.25};
      }),dir);
      assert.equal(alignment.length,3);
      assert.ok(alignment.every(row=>Math.abs(row.endOffset)<=.25&&row.titleGap>=12&&!row.outside),
        width+'px '+dir+': all pin buttons align to the visible card lane end without crowding titles: '+JSON.stringify(alignment));
      if(screenshotDir)await writeFile(join(screenshotDir,'collection-pin-axis-'+width+'-'+dir+'.json'),JSON.stringify(alignment));
    };
    const measurePinDirections=async(width)=>{
      await measurePins(width,'ltr');
      // Use the real logical CSS in RTL without changing labels or profile state.
      await page.evaluate(()=>document.documentElement.dir='rtl');
      try{await measurePins(width,'rtl');}
      finally{await page.evaluate(()=>document.documentElement.dir='ltr');}
    };
    const measure=async(width)=>{
      await page.mouse.move(2,2);
      await board.locator('[data-collection-tile] img').evaluateAll(imgs=>Promise.allSettled(imgs.flatMap(img=>img.getAnimations().map(anim=>anim.finished))));
      const rows=await board.locator('[data-collection-group]').evaluateAll(nodes=>nodes.map(row=>{
        const boxes=[...row.querySelectorAll('[data-collection-tile]')].map(button=>{
          const rect=button.getBoundingClientRect(),img=button.querySelector('img'),art=img?.getBoundingClientRect();
          const label=button.querySelector('.tsugi-collection-cover-label strong');
          const centered=art&&Math.abs((art.left+art.right-rect.left-rect.right)/2)<=.25
            &&Math.abs((art.top+art.bottom-rect.top-rect.bottom)/2)<=.25;
          const mode=button.dataset.collectionArt;
          return {tile:button.dataset.collectionTile,top:rect.top,bottom:rect.bottom,height:rect.height,width:rect.width,left:rect.left,right:rect.right,
            artwork:mode==='discover'?!!label&&getComputedStyle(button).backgroundImage.startsWith('radial-gradient')
              &&label.scrollWidth<=label.clientWidth+1&&label.scrollHeight<=rect.height
              :mode==='service'?!!img&&centered&&art.width<=240.25&&getComputedStyle(img).objectFit==='contain'
              :!!img&&Math.max(Math.abs(art.top-rect.top),Math.abs(art.bottom-rect.bottom))<=.25,
            sharp:!img||getComputedStyle(img).filter==='none',art:art?{width:art.width,height:art.height,left:art.left,top:art.top,centered}:null};
        });
        const spread=key=>Math.max(...boxes.map(box=>box[key]))-Math.min(...boxes.map(box=>box[key]));
        return {id:row.dataset.collectionGroup,boxes,topSpread:spread('top'),bottomSpread:spread('bottom'),heightSpread:spread('height')};
      }));
      assert.equal(rows.length,3);
      for(const row of rows){
        assert.ok(row.topSpread<=.25&&row.bottomSpread<=.25&&row.heightSpread<=.25,
          width+'px '+row.id+': matching card edges to a quarter of a pixel');
        const failures=row.boxes.filter(box=>Math.abs(box.width/box.height-290/164)>=.025||!box.sharp||!box.artwork);
        assert.deepEqual(failures,[],width+'px '+row.id+': sharp, balanced artwork and fit text within the shared card geometry');
      }
      const heights=rows.flatMap(row=>row.boxes.map(box=>box.height));
      assert.ok(Math.max(...heights)-Math.min(...heights)<=.25,'all three rows use the same card height');
      console.log('Catalogue card alignment at '+width+'px: '+JSON.stringify(rows.map(row=>({id:row.id,cards:row.boxes.length,top:row.topSpread,bottom:row.bottomSpread,height:row.boxes[0].height}))));
      if(screenshotDir)await writeFile(join(screenshotDir,'collection-edges-'+width+'.json'),JSON.stringify(rows));
    };
    const getPaint=node=>{
      const image=node.querySelector('.tsugi-collection-cover');
      const light=node.querySelector('.tsugi-magic-card-light');
      const style=getComputedStyle(light), ring=getComputedStyle(light,'::after');
      const identity=node.querySelector('.tsugi-collection-cover-label strong');
      const art=image??node.querySelector('.tsugi-collection-service-mark');
      const rect=element=>{
        const {x,y,width,height}=element.getBoundingClientRect();return [x,y,width,height];
      };
      return {duration:Math.max(...style.transitionDuration.split(', ').map(Number.parseFloat)),
        opacity:style.display==='none'?0:Number(style.opacity),spotlight:style.backgroundImage,ring:ring.backgroundImage,mask:ring.maskComposite,
        button:rect(node),identity:identity?rect(identity):null,art:art?rect(art):null};
    };
    // Sample horizontally above the carousel arrows so they cannot mask a tile.
    const directionsToTest=[['left',-1,-.65],['right',1,-.65],['top',0,-1],['bottom',0,1]];
    const placement=async tile=>{
      await tile.evaluate(node=>{node.closest('[data-collection-group]').scrollIntoView({block:'center',behavior:'instant'});});
      const row=tile.locator('xpath=ancestor::section[@data-collection-group]');
      // Focus can reveal a later slide flush against the trailing arrow. Move
      // the actual carousel until all of the hover samples clear the controls.
      for(let attempt=0;attempt<14;attempt++){
        const placement=await tile.evaluate(async (node,samples)=>{
          let stable=0,last;
          for(let frame=0;frame<60&&stable<4;frame++){
            await new Promise(resolve=>requestAnimationFrame(resolve));
            const now=node.getBoundingClientRect();
            stable=last&&Math.abs(now.x-last.x)<.05&&Math.abs(now.y-last.y)<.05?stable+1:0;
            last=now;
          }
          if(stable<4)throw new Error('collection rail did not settle before measuring motion');
          const card=node.getBoundingClientRect(),clip=node.closest('.tsugi-home-collection-viewport').getBoundingClientRect();
          const hittable=samples.every(([,x,y])=>document.elementFromPoint(card.left+card.width*(.5+x*.34),card.top+card.height*(.5+y*.34))?.closest('[data-collection-tile]')===node);
          return {hittable,dir:card.left+card.width/2<clip.left+clip.width/2?'previous':'next'};
        },directionsToTest);
        if(placement.hittable)return;
        await row.locator('button[data-dir="'+placement.dir+'"]').click();
        await page.mouse.move(2,2);
      }
      throw new Error('collection hover sample is obscured: '+await tile.getAttribute('data-collection-tile'));
    };
    const equalGeometry=(before,after,label)=>{
      for(const field of ['button','identity','art']){
        if(!before[field])continue;
        before[field].forEach((value,i)=>assert.ok(Math.abs(value-after[field][i])<=.5,label+' fixed '+field+' geometry'));
      }
    };
    const waitPaint=(id,x,y,animate=true)=>page.waitForFunction(([id,x,y,animate])=>{
      const node=document.querySelector('[data-collection-tile="'+id+'"]');
      if(!node)return false;
      const light=node.querySelector('.tsugi-magic-card-light'), style=getComputedStyle(light);
      if(!animate)return style.display==='none'||Number(style.opacity)<.005;
      if(Number(style.opacity)<.995)return false;
      const coords=style.backgroundImage.match(/ at ([0-9.]+)px ([0-9.]+)px/);
      if(!coords||!getComputedStyle(light,'::after').backgroundImage.includes(coords[0]))return false;
      const {width,height}=node.getBoundingClientRect();
      return Math.abs(Number(coords[1])-width*(.5+x*.34))<=1 &&
        Math.abs(Number(coords[2])-height*(.5+y*.34))<=1;
    },[id,x,y,animate]);
    const verifyCardFeedback=async(width,mode='normal')=>{
      const animate=mode==='normal';
      const evidence=[];
      for(const id of ['new-movies','netflix','action',...(animate?['comedy','crime','documentary','drama']:[])]){
        const tile=board.locator('[data-collection-tile="'+id+'"]');
        await page.mouse.move(2,2);
        await tile.evaluate(node=>{if(document.activeElement instanceof HTMLElement)document.activeElement.blur();});
        await placement(tile);
        const before=await tile.evaluate(getPaint);
        const [left,top,w,h]=before.button;
        const clip={x:left,y:top,width:w,height:h};
        if(!animate)assert.equal(before.duration,0,id+' no transition in '+mode);
        if(screenshotDir&&animate)await page.screenshot({clip,path:join(screenshotDir,'magic-card-'+width+'-'+id+'-rest.png'),animations:'disabled'});
        const directions=[];
        for(const [name,x,y] of directionsToTest){
          const p=[left+w*(.5+x*.34),top+h*(.5+y*.34)];
          const hit=await page.evaluate(([x,y])=>document.elementFromPoint(x,y)?.closest('[data-collection-tile]')?.getAttribute('data-collection-tile'),p);
          assert.equal(hit,id,width+'px '+id+' '+name+' is hittable');
          await page.mouse.move(...p);
          await waitPaint(id,animate?x:0,animate?y:0,animate);
          const paint=await tile.evaluate(getPaint);
          equalGeometry(before,paint,id+' '+width+'px '+name);
          assert.equal(paint.duration,animate?.155:0,id+' appropriate motion duration while pointed ('+mode+')');
          if(animate){
            assert.match(paint.spotlight,/^radial-gradient/);
            assert.match(paint.ring,/^radial-gradient/);
            assert.match(paint.mask,/exclude/,'the border gradient is clipped to the ring');
          }
          directions.push({name,opacity:paint.opacity,spotlight:paint.spotlight});
          if(screenshotDir&&animate&&['left','right'].includes(name))await page.screenshot({clip,path:join(screenshotDir,'magic-card-'+width+'-'+id+'-'+name+'.png'),animations:'disabled'});
        }
        await page.mouse.down();
        await waitPaint(id,0,0,false);
        await page.mouse.move(left+w/2,top+h+3);
        await page.mouse.up();
        assert.equal(await tile.getAttribute('aria-expanded'),'false',id+' artwork motion and canceled click do not change selection');
        equalGeometry(before,await tile.evaluate(getPaint),id+' press/leave is not a horizontal carousel drag');
        if(animate&&id==='new-movies'){
          await page.keyboard.press('Tab');
          await tile.focus();
          assert.equal(await tile.evaluate(node=>node.matches(':focus-visible')),true,'keyboard focus stays visible');
          await page.mouse.move(left+w*.77,top+h*.47);
          await waitPaint(id,0,0,false);
          equalGeometry(before,await tile.evaluate(getPaint),id+' keyboard focus has stationary artwork');
          await tile.evaluate(node=>node.blur());
        }
        evidence.push({id,directions});
      }
      console.log('Collection pointer motion '+width+'px '+mode+': '+JSON.stringify(evidence));
      if(screenshotDir)await writeFile(join(screenshotDir,'magic-card-'+width+'-'+mode+'.json'),JSON.stringify(evidence));
    };
    const verifyDragAndCoalescing=async()=>{
      const tile=card('Netflix');
      await placement(tile);
      const before=await tile.boundingBox();
      await page.mouse.move(before.x+before.width*.84,before.y+before.height*.5);
      await waitPaint('netflix',1,0);
      const writes=await tile.evaluate(async node=>{
        let writes=0;
        const observer=new MutationObserver(records=>{writes+=records.length;});
        observer.observe(node,{attributeFilter:['style']});
        const r=node.getBoundingClientRect();
        for(let i=0;i<60;i++)node.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,pointerType:'mouse',isPrimary:true,
          clientX:r.left+r.width*(.7-i*.005),clientY:r.top+r.height*.5,pointerId:1}));
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        observer.disconnect();
        return writes;
      });
      assert.equal(writes,1,'60 queued pointer samples update the spotlight once');
      await page.mouse.down();
      await waitPaint('netflix',0,0,false);
      await page.mouse.move(before.x+before.width*.22,before.y+before.height*.52,{steps:10});
      await waitPaint('netflix',0,0,false);
      await page.mouse.up();
      await page.waitForFunction(left=>document.querySelector('[data-collection-tile="netflix"]').getBoundingClientRect().left<left-10,before.x);
      assert.equal(await tile.getAttribute('aria-expanded'),'false','Embla horizontal drag does not activate the catalogue');
      await tile.focus();
      await tile.evaluate(node=>node.blur());
      await placement(tile);
      await page.mouse.move(2,2);
      const box=await tile.boundingBox();
      const session=await page.context().newCDPSession(page);
      try{
        await session.send('Emulation.setTouchEmulationEnabled',{enabled:true,maxTouchPoints:1});
        await session.send('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[{x:box.x+box.width*.68,y:box.y+box.height*.52}]});
        await waitPaint('netflix',0,0,false);
        await session.send('Input.dispatchTouchEvent',{type:'touchCancel',touchPoints:[]});
      }finally{
        await session.send('Emulation.setTouchEmulationEnabled',{enabled:false});
        await session.detach();
      }
      console.log('PASS: pointer burst coalesced; real Embla drag and touch remain stationary inside the tile.');
    };
    await discover.evaluate(node=>node.scrollIntoView({block:'start'}));
    await measure(2048);
    await measurePinDirections(2048);
    await verifyCardFeedback(2048);
    await page.emulateMedia({reducedMotion:'reduce'});
    await verifyCardFeedback(2048,'reduced');
    await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
    await verifyCardFeedback(2048,'forced-colors');
    await page.emulateMedia({forcedColors:'none'});
    await capture('collection-launchers-desktop',discover);
    await page.setViewportSize({width:390,height:900});
    await discover.evaluate(node=>node.scrollIntoView({block:'start'}));
    await measure(390);
    await measurePinDirections(390);
    await verifyCardFeedback(390);
    await page.emulateMedia({reducedMotion:'reduce'});
    await verifyCardFeedback(390,'reduced');
    await page.emulateMedia({reducedMotion:'no-preference',forcedColors:'active'});
    await verifyCardFeedback(390,'forced-colors');
    await page.emulateMedia({forcedColors:'none'});
    await verifyDragAndCoalescing();
    await capture('collection-launchers-compact',discover);
    await page.setViewportSize({width:2048,height:1124});
    if(process.env.TSUGI_WATCH_COLLECTION_MOTION_ONLY==='1')return;
    await capture('genre-covers-strip-free',genres);
    // Open the end of the carousel, where Documentary and Drama live.
    const fantasy=card('Fantasy');
    await fantasy.focus();
    await page.waitForFunction(()=>{const img=document.querySelector('[data-collection-tile="fantasy"]');const clip=img?.closest('.tsugi-home-collection-viewport');return !!clip&&img.getBoundingClientRect().right<=clip.getBoundingClientRect().right+2;});
    await capture('genre-covers-strip-free-end',genres);

    const hero=board.locator('[data-ui="hero"]'),heroTitle=hero.getByRole('heading',{level:2});
    await hero.locator('[data-hero-title-state=text]').waitFor();
    const beforeTitle=await heroTitle.innerText();
    await hero.getByRole('button',{name:'Next featured title'}).press('Enter');
    await hero.locator('[data-hero-title-state=text]').waitFor();
    assert.notEqual(await heroTitle.innerText(),beforeTitle);
    assert.equal(await heroTitle.evaluate(node=>getComputedStyle(node).animationName),'tsugi-home-hero-title-in');
    await card('New Movies').press('Enter');
    await opened.getByRole('button',{name:'new movie 1',exact:true}).waitFor();
    assert.deepEqual((await calls(['tmdb-discovery-catalog'])).map(({collection,mediaType})=>[collection,mediaType]),[['new','movie']]);
    await opened.getByRole('heading',{name:'New Movies',exact:true}).press('Escape');
    await opened.waitFor({state:'detached'});
    await page.waitForFunction(()=>document.activeElement?.dataset.collectionTile==='new-movies');
    const closedNetflix=await card('Netflix').boundingBox();
    await card('Netflix').click();
    const netflixMovie=opened.getByRole('button',{name:'Fixture franchise sequel',exact:true});
    await netflixMovie.waitFor();
    await assertOpenCatalogueSpacing();
    assert.equal(await card('Netflix').getAttribute('aria-expanded'),'true');
    assert.ok(await card('Netflix').locator('img').evaluate(img=>img.complete&&img.naturalWidth>0
      &&img.currentSrc.endsWith('/netflix.svg')&&getComputedStyle(img).scale==='none'),'selected service keeps its sharp, unscaled vector mark');
    const openNetflix=await card('Netflix').boundingBox();
    assert.ok(Math.abs(closedNetflix.width-openNetflix.width)<=.25&&Math.abs(closedNetflix.height-openNetflix.height)<=.25,
      'opening results cannot enlarge the service cards');
    await netflixMovie.scrollIntoViewIfNeeded();
    await page.waitForFunction(()=>{
      const artwork=document.querySelector('[data-ui="watch-home-collection-panel"] button[aria-label="Fixture franchise sequel"] [data-ui="artwork"]');
      if(!artwork||Number(getComputedStyle(artwork).opacity)===0)return false;
      if(artwork instanceof HTMLImageElement)return artwork.complete&&artwork.naturalWidth>0;
      if(artwork instanceof HTMLCanvasElement)return !!artwork.getContext('2d')?.getImageData(1,1,1,1).data[3];
      return false;
    });
    await capture('streaming-service-selected-desktop',services);
    await opened.getByRole('button',{name:'Spotlight series fixture',exact:true}).waitFor();
    assert.equal(await opened.locator('header small, .tsugi-home-collection-panel-header small').innerText(),'Availability by JustWatch via TMDB');
    assert.deepEqual(new Set((await calls(['tmdb-provider-catalog'])).map(row=>[row.provider,row.mediaType,row.region].join(':'))),new Set(['netflix:movie:BE','netflix:series:BE']));
    await opened.getByRole('button',{name:'Movies',exact:true}).click();
    await opened.getByRole('button',{name:'Fixture franchise sequel',exact:true}).waitFor();
    assert.equal(await opened.getByRole('button',{name:'Spotlight series fixture',exact:true}).count(),0);
    await opened.getByRole('button',{name:'Fixture franchise sequel',exact:true}).click();
    await detail.getByRole('button',{name:'Close title',exact:true}).click();
    await opened.getByRole('button',{name:'Fixture franchise sequel',exact:true}).waitFor();
    await capture('collection-catalogue-opened',opened);
    await close();
    await page.evaluate(()=>{window.__stremioFixture.collectionDelay={provider:'prime-video',region:'BE'};});
    await card('Prime Video').press('Enter');
    await opened.getByRole('status').filter({hasText:'Loading catalogue'}).waitFor();
    await card('HBO Max').press('Enter');
    await opened.getByRole('heading',{name:'HBO Max',exact:true}).waitFor();
    await page.waitForFunction(()=>window.__stremioFixture.collectionDelayArrived===true);
    assert.equal(await opened.getAttribute('data-open-collection'),'hbo-max','late Prime Video reply cannot overwrite HBO Max');
    await opened.getByRole('button',{name:'Festival film BE',exact:true}).waitFor();
    assert.equal(await opened.getByRole('button',{name:'Prime Video exclusive fixture',exact:true}).count(),0);
    await close();

    await page.evaluate(()=>{window.__stremioFixture.collectionFail='comedy';});
    await card('Comedy').press('Enter');
    await opened.getByRole('status').filter({hasText:'Catalogue unavailable.'}).waitFor();
    await page.evaluate(()=>{window.__stremioFixture.collectionFail=null;});
    await opened.getByRole('button',{name:'Retry',exact:true}).click();
    await opened.getByRole('button',{name:'comedy movie 1',exact:true}).waitFor();
    await close();
    const initialService=await card('Netflix').boundingBox();
    await services.getByRole('button',{name:'Next collections',exact:true}).click();
    await page.waitForFunction(left=>document.querySelector('[data-collection-tile="netflix"]').getBoundingClientRect().left<left-10,initialService.x);
    assert.equal(await card('Shudder').count(),1);
    await genres.scrollIntoViewIfNeeded();
    assert.equal(await card('Fantasy').count(),1);
    const appearance=watch.locator('.watch-tools').getByRole('button',{name:'Appearance',exact:true});
    await appearance.click();
    const appearancePanel=watch.locator('.watch-panel');
    assert.equal(await appearancePanel.getByRole('switch',{name:'Show Stremio catalogues'}).getAttribute('aria-checked'),'false');
    await appearancePanel.getByRole('group',{name:'Row card style'}).getByRole('button',{name:'TV',exact:true}).click();
    await page.keyboard.press('Escape');
    await card('Netflix').press('Enter');
    await opened.getByRole('button',{name:'Fixture franchise sequel',exact:true}).waitFor();
    assert.ok(await opened.locator('[data-ui="poster-card"]').first().evaluate(node=>{
      const artwork=node.querySelector('[data-ui="poster-card-image"]'),caption=node.querySelector('[data-ui="poster-card-text"]');
      return !!artwork&&!!caption&&!artwork.contains(caption)&&caption.getBoundingClientRect().top>=artwork.getBoundingClientRect().bottom-.5;
    }),'TV card title sits below artwork in the opened catalogue');
    await close();
    await page.setViewportSize({width:390,height:900});
    await discover.evaluate(node=>node.scrollIntoView({block:'start'}));
    await measure(390);
    await capture('collection-launchers-compact',discover);
    const geometry=await discover.evaluate(node=>({right:node.getBoundingClientRect().right,width:innerWidth,scroll:document.documentElement.scrollWidth}));
    assert.ok(geometry.right<=geometry.width+1&&geometry.scroll<=geometry.width+1,'compact collection stays inside canvas');
    await homeAppearance.open();
    const custom=homeAppearance.layout;
    const region=custom.getByRole('combobox',{name:'Catalogue region'});
    assert.equal(await region.locator('option[value=""]').textContent(),'Automatic');
    await region.selectOption('US');
    await custom.getByRole('checkbox',{name:'Genres',exact:true}).uncheck();
    await genres.waitFor({state:'detached'});
    await custom.getByRole('checkbox',{name:'Genres',exact:true}).check();
    await custom.getByRole('button',{name:'Unpin Genres',exact:true}).click();
    assert.equal(await genres.locator('[data-morph-current="true"]').filter({hasText:/^Pinned$/}).count(),0);
    await custom.getByRole('button',{name:'Pin Genres',exact:true}).click();
    await homeAppearance.close();
    await card('Netflix').press('Enter');
    await opened.getByRole('button',{name:'Festival film US',exact:true}).waitFor();
    assert.equal(await opened.locator('.tsugi-home-collection-panel-header small').innerText(),'Availability by JustWatch via TMDB');
    await assertOpenCatalogueSpacing();
    assert.equal(await opened.getByRole('button',{name:'Festival film BE',exact:true}).count(),0);
    await close();
    assert.deepEqual(await calls(['browse-catalog','catalog']),[]);
    console.log('PASS: three illustrated rows load only the clicked catalogue; provider region, Discover, genres, retry, keyboard close, pin/visibility and 390px verified.');
  }finally{await page.close();}
}
