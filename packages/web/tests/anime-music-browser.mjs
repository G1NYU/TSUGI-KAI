import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { verifyCinematicPillMotion, verifyCinematicTileAndMenuMotion } from './cinematic-motion-browser.mjs';

export async function verifyAnimeMusicShowcaseBrowser({ browser,origin,installDesktopFixture,screenshotDir }) {
  const page=await browser.newPage({viewport:{width:2560,height:1400},locale:'en-GB',reducedMotion:'no-preference'});
  page.setDefaultTimeout(12_000);
  const art=Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64');
  try{
    await page.clock.install();
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname==='s4.anilist.co')return route.fulfill({contentType:'image/gif',body:art});
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const hub=music.getByRole('region',{name:'Anime Music',exact:true});
    await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Anime Music',exact:true}).click();
    const hero=hub.locator('.feature'),input=hub.getByRole('searchbox',{name:'Search Music'});
    assert.equal(await hub.locator('.searchbar .hint').count(),0,'no visible slash badge beside Search');
    assert.equal(await input.isVisible(),false,'the specialist field is not inline at rest');
    await hub.getByRole('button',{name:'Find anime themes',exact:true}).focus();
    await page.keyboard.press('/');
    await page.waitForFunction(()=>document.activeElement?.id==='anime-theme-query');
    assert.equal(await input.getAttribute('aria-keyshortcuts'),'/','the shortcut stays available without adding visual chrome');
    await input.evaluate(node=>node.blur());
    await hero.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    const catalogueFilters=hub.getByRole('group',{name:'Music filters'});
    const rim=catalogueFilters.locator('.tsugi-selection-glide');
    await rim.waitFor();
    assert.ok(await rim.evaluate(el=>{
      const style=getComputedStyle(el),active=el.parentElement.querySelector('button[aria-pressed=true]');
      const a=el.getBoundingClientRect(),b=active.getBoundingClientRect();
      return style.borderWidth==='1px'&&style.borderRadius==='12px'&&style.backgroundImage.startsWith('linear-gradient(')&&active?.textContent==='All'&&
        Math.abs(a.width-b.width+2)<=1&&Math.abs(a.height-b.height+2)<=1&&Math.abs(a.top-b.top-1)<=1;
    }),'one rounded Silk plate spans the selected catalogue filter');
    const selected=async(title,id)=>{
      await hero.getByRole('heading',{name:title,exact:true}).waitFor();
      assert.match(await hub.locator('.hero-art img').getAttribute('src'),new RegExp('/banner/'+id+'-'),'the automatically selected title and exact banner stay in sync');
      assert.equal(await hero.getByRole('button',{name:'Feature '+title,exact:true}).getAttribute('aria-pressed'),'true');
      assert.ok(await hub.evaluate(node=>{
        const rect=selector=>node.querySelector(selector).getBoundingClientRect();
        return rect('.feature-copy').top>=Math.max(rect('.navbar').bottom,rect('.tabs').bottom)+6
          && rect('.feature-actions').bottom<=rect('.feature').bottom;
      }),`${title}: the hero copy clears the header and its actions stay inside the hero`);
    };
    const tick=()=>page.clock.fastForward(6_150);
    await selected('One Piece',21);
    const paint=()=>input.evaluate(node=>{
      const input=getComputedStyle(node),entry=getComputedStyle(node.closest('[data-tsugi-search-entry]'));
      const shell=getComputedStyle(node.closest('[data-tsugi-search]'));
      return {inputBackground:input.backgroundColor,inputOutline:input.outlineStyle,inputRadius:input.borderRadius,
        fieldBackground:entry.backgroundColor,entryOutline:entry.outlineStyle,
        fieldOutline:shell.outlineStyle,fieldWidth:shell.outlineWidth,fieldOffset:shell.outlineOffset};
    });
    const assertNoCatalogueSearchRule=async()=>{
      assert.ok(await input.evaluate(node=>{
        const search=node.closest('.searchbar');
        if(!search) return false;
        const rule=getComputedStyle(search,'::after');
        return rule.content==='none'||rule.content==='normal';
      }),'the search pill has no extra decorative line below it');
    };
    const resting=await paint();
    await assertNoCatalogueSearchRule();
    assert.equal(resting.inputBackground,'rgba(0, 0, 0, 0)','no desktop fill is painted inside the search field');
    assert.equal(resting.inputRadius,'0px','no inner rounded rectangle');
    await input.click();
    assert.equal((await paint()).fieldOutline,'none','pointer focus does not add a rim');
    await page.keyboard.press('Tab');
    await page.keyboard.press('Shift+Tab');
    assert.ok(await input.evaluate(node=>node===document.activeElement),'Tab returns to the catalogue search');
    await input.fill('Dragon Ball');
    const focused=await paint();
    assert.equal(focused.inputBackground,resting.inputBackground);
    assert.equal(focused.fieldBackground,resting.fieldBackground);
    assert.equal(focused.inputOutline,'none','there is no inner input ring');
    assert.equal(focused.entryOutline,'none','there is no intermediate wrapper ring');
    assert.equal(focused.fieldOutline,'solid');
    assert.equal(focused.fieldWidth,'2px','the complete search pill retains one visible focus ring');
    assert.equal(focused.fieldOffset,'-2px','the keyboard ring is inset');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-music-single-search-field.png'),animations:'disabled'});
    const queue=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    // Filling the search can scroll to the catalogue on headless Chromium.
    // Bring the banner back into view without changing which control has focus.
    await hero.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    await hero.evaluate(node=>new Promise(resolve=>{
      const observer=new IntersectionObserver(([entry])=>{
        if(entry.intersectionRatio>=.2){observer.disconnect();resolve();}
      },{threshold:[.2]});
      observer.observe(node);
    }));
    await page.mouse.move(18,180);
    await tick();await selected('Attack on Titan',16498);
    assert.equal(await input.inputValue(),'Dragon Ball','rotation does not replace the search');
    assert.ok(await input.evaluate(node=>node===document.activeElement),'rotation does not move focus out of the catalogue');
    await tick();await selected('Cowboy Bebop',1);
    await tick();await selected('One Piece',21);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),queue,'rotation does not load or replace audio');

    await hero.getByRole('button',{name:'Browse themes',exact:true}).hover();
    await tick();await selected('One Piece',21);
    await page.mouse.move(18,180);
    const one=hero.getByRole('button',{name:'Feature One Piece',exact:true});
    await one.focus();
    await tick();await selected('One Piece',21);
    await page.keyboard.press('ArrowRight');await selected('Attack on Titan',16498);
    const pause=hero.getByRole('button',{name:'Pause featured rotation',exact:true});
    await pause.click();assert.equal(await pause.getAttribute('aria-pressed'),'true');
    await pause.evaluate(node=>node.blur());await page.mouse.move(18,180);
    await tick();await selected('Attack on Titan',16498);
    await pause.click();assert.equal(await pause.getAttribute('aria-pressed'),'false');
    await pause.evaluate(node=>node.blur());await page.mouse.move(18,180);
    await tick();await selected('Cowboy Bebop',1);

    await page.evaluate(()=>{
      Object.defineProperty(document,'hidden',{configurable:true,value:true});
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick();await selected('Cowboy Bebop',1);
    await page.evaluate(()=>{
      Reflect.deleteProperty(document,'hidden');
      document.dispatchEvent(new Event('visibilitychange'));
    });
    await tick();await selected('One Piece',21);

    await hub.getByRole('tab',{name:'Videos',exact:true}).click();
    assert.equal(await hub.getByRole('searchbox',{name:'Search Videos'}).isVisible(),false,'the search disclosure closes on tab change');
    await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
    await hub.getByRole('searchbox',{name:'Search Videos'}).waitFor();
    await page.keyboard.press('Escape');
    await hub.getByRole('searchbox',{name:'Search Videos'}).waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-anime-theme-search'));
    assert.equal(await hero.count(),0,'Videos does not run or display the Music hero');
    await tick();
    await hub.getByRole('tab',{name:'Music',exact:true}).click();
    await selected('One Piece',21);
    await page.emulateMedia({reducedMotion:'reduce'});
    await pause.waitFor({state:'hidden'});
    await tick();await selected('One Piece',21);
    await hero.getByRole('button',{name:'Feature Cowboy Bebop',exact:true}).click();await selected('Cowboy Bebop',1);
    await page.setViewportSize({width:390,height:850});
    for (const [title,id] of [['One Piece',21],['Attack on Titan',16498],['Cowboy Bebop',1]]) {
      await hero.getByRole('button',{name:'Feature '+title,exact:true}).click();
      await selected(title,id);
    }
    if(!await input.isVisible())await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();
    await input.waitFor();
    await assertNoCatalogueSearchRule();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-music-single-search-field-390.png'),animations:'disabled'});
    console.log('PASS: one theme-search surface and focus ring; animated banner rotation, pause, keyboard, reduced motion and unchanged search/audio.');
  }finally{await page.close();}
}

export async function verifyAnimeMusicBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(45_000);
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const theme = (id, type, title, sequence = 1) => ({ id, type, sequence, song: { title, artists: [{ name: 'Theme artist' }] } });
  const calls = [];
  let charts = 0, browse = 0, shouldFail = false;
  let useMalFallback=false, slowCollidingSearch=false;
  const malCalls=[];
  let releaseFirstBrowse;
  const firstBrowse = new Promise(resolve => { releaseFirstBrowse = resolve; });
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));if (!localStorage.getItem('tsugi-independent-playlists-v1')) localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify([{id:'tsugi-saved-tracks',name:'Saved tracks',tracks:[{id:'fake1',sourceId:'${yt}',title:'To All Tha Dreamers',artist:"SOUL'd OUT"},{id:'fake2',sourceId:'${yt}',title:'Unrelated recording',artist:'Other'}]}]));` });
    await page.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin === origin) return route.continue();
      const headers = { 'access-control-allow-origin': '*' };
      if (url.hostname === 's4.anilist.co' || url.hostname.endsWith('.mzstatic.com') || url.origin === 'https://images.animethemes.moe' || url.hostname === 'cdn.myanimelist.net') {
        return route.fulfill({ contentType:'image/gif', body:Buffer.from('R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7','base64') });
      }
      if (url.origin === 'https://itunes.apple.com') {
        charts++;
        assert.equal(url.pathname, '/jp/rss/topsongs/limit=10/genre=29/json');
        if (shouldFail) return route.fulfill({ status:503, headers });
        const rows = ['After the rain','Blue overture','Motion picture','Quiet ending','A fifth song'].map((title,i) => {
          const id = String(116 + i);
          return { id:{label:`https://music.apple.com/jp/album/song/987?i=${id}`,attributes:{'im:id':id}},
            'im:name':{label:title}, 'im:image':[{label:'https://is1-ssl.mzstatic.com/image/thumb/Music/fixture.jpg/170x170bb.png'}], 'im:artist':{label:'Chart artist'}, category:{attributes:{'im:id':'29'}} };
        });
        return route.fulfill({ headers, json:{feed:{entry:rows}} });
      }
      if(url.origin==='https://api.tenrai.org'&&useMalFallback){
        malCalls.push(url.pathname);
        assert.equal(url.searchParams.get('sfw'),'true');
        const row=id=>({mal_id:id,title:'MAL series '+id,title_english:id===52991?'Verified fallback season':'Companion anime '+id,year:2023,season:'fall',
          images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/anime/1015/'+id+'l.jpg'}},
          theme:{openings:[`1: "MAL opening ${id}" by Theme artist (eps 1-12)`,`2: "Another MAL opening ${id}" by Theme artist`],endings:[`"MAL ending ${id}" by Ending artist`]}});
        if(url.pathname==='/v1/top/anime'){
          assert.equal(url.searchParams.get('filter'),'bypopularity');
          const second=url.searchParams.get('page')==='2';
          return route.fulfill({headers,json:{data:(second?[20583]:[52991,5114,16498]).map(mal_id=>({mal_id})),pagination:{has_next_page:!second}}});
        }
        if(url.pathname==='/v1/seasons/now'){
          const second=url.searchParams.get('page')==='2';
          return route.fulfill({headers,json:{data:second?[{mal_id:61002}]:[{mal_id:61000,status:'Not yet aired'},{mal_id:61001,status:'Currently Airing'}],pagination:{has_next_page:!second}}});
        }
        const id=Number(url.pathname.split('/')[3]);
        if(!id){
          if(slowCollidingSearch){
            assert.equal(url.searchParams.get('q'),'New season anime');
            await new Promise(resolve=>setTimeout(resolve,2_450));
          }
          return route.fulfill({headers,json:{data:[{mal_id:slowCollidingSearch?6:52991}],pagination:{has_next_page:false}}});
        }
        if(slowCollidingSearch)await new Promise(resolve=>setTimeout(resolve,3_850));
        const included=url.searchParams.get('ids')?.split(',').map(Number).map(row);
        return route.fulfill({headers,json:{data:row(id),...(included?{included}:{})}});
      }
      if (url.origin !== 'https://api.animethemes.moe') return route.abort();
      assert.equal(url.pathname, '/anime/');
      assert.equal(url.searchParams.get('include'), 'animethemes.song.artists,images');
      const q = url.searchParams.get('q');
      if (!q) {
        browse++;
        if (shouldFail) return route.fulfill({ status:403, headers });
        if (browse === 1) await firstBrowse;
        assert.equal(url.searchParams.get('sort'), '-year,-id');
        const nextPage = url.searchParams.get('page[number]') === '2';
        return route.fulfill({ headers, json:{ anime: [
          { id: nextPage ? 7 : 6, name: nextPage ? 'Following series' : 'New season anime', year:2026, season:'Fall', images:[{facet:'Large Cover',link:'https://images.animethemes.moe/image/test.jpg'}],
            animethemes: nextPage
              ? [theme(19,'OP','Another opening'),theme(20,'ED','Another ending')]
              : [theme(3,'OP','The start of something'),theme(4,'OP','Signals at dawn',2),theme(5,'OP','An outer orbit',3),theme(6,'ED','Closing credits'),theme(7,'ED','Leave the lights on',2),theme(8,'ED','Fin',3)] },
        ], meta:{last_page:2} } });
      }
      calls.push(q);
      if (q === 'Blocked test' || slowCollidingSearch && q === 'New season anime') return route.fulfill({ status:403, headers });
      if (q === 'New season anime') return route.fulfill({ headers, json:{ anime:[
        {id:17,name:'New season anime',year:2013,season:'Spring',animethemes:[theme(12,'OP','Another edition’s song')]},
        {id:6,name:'New season anime',year:2026,season:'Fall',animethemes:[theme(3,'OP','The start of something')]},
      ],meta:{last_page:1}} });
      return route.fulfill({ headers, json: { anime: [
        { id:10, name:'Twin Anime', year:2020, season:'Spring', animethemes:[theme(1,'OP','First opening'), theme(2,'ED','First ending')] },
        { id:11, name:'Twin Anime', year:2024, season:'Fall', animethemes:[theme(1,'OP','Second opening')] },
      ], meta: { last_page:1 } } });
    });
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const rail = music.getByRole('navigation', { name:'Music sections' });
    const hub = music.getByRole('region',{name:'Anime Music',exact:true});
    const enter = () => rail.getByRole('button',{name:'Anime Music',exact:true}).click();
    const search = hub.getByRole('searchbox',{name:'Search Music'});
    const submit = hub.locator('form').getByRole('button',{name:'Search',exact:true});
    const list = hub.getByRole('list',{name:'Theme songs',exact:true});
    const findRow=(title)=>list.getByRole('listitem').filter({has:page.getByText(title,{exact:true})});
    const musicFilter=(name)=>hub.getByRole('group',{name:'Music filters'}).getByRole('button',{name,exact:true});
    const save=async(title)=>{await findRow(title).getByRole('button',{name:'More actions for '+title,exact:true}).click();
      await page.getByRole('menuitem',{name:'Save theme',exact:true}).click();};
    const chooseSeries=async()=>{if(!await search.isVisible())await hub.getByRole('button',{name:'Find anime themes',exact:true}).click();await hub.getByRole('button',{name:/Search by ·/}).click();await page.getByRole('menuitem',{name:'Series',exact:true}).click();};
    await rail.getByRole('button',{name:'Anime Music',exact:true}).waitFor();
    assert.deepEqual([browse,charts,calls.length],[0,0,0]);
    await enter();
    await hub.getByRole('heading',{name:'One Piece',exact:true}).waitFor();
    await hub.getByRole('button',{name:'Feature Attack on Titan',exact:true}).click();
    await hub.getByRole('heading',{name:'Attack on Titan',exact:true}).waitFor();
    assert.match(await hub.locator('.hero-art img').getAttribute('src'),/banner\/16498-/);
    await hub.getByRole('button',{name:'Feature One Piece',exact:true}).click();
    assert.equal(await hub.locator('select').count(),0,'search and context choices use dots, not native arrow selects');
    await hub.getByRole('button',{name:'Find anime themes'}).click();
    await search.focus();
    assert.equal(await page.evaluate(()=>document.activeElement?.id),'anime-theme-query');

    await findRow('Tank!').waitFor();
    await save('Tank!');
    await musicFilter('Saved').click();
    await findRow('Tank!').waitFor();
    await findRow('To All Tha Dreamers').waitFor();
    assert.equal(await findRow('Unrelated recording').count(),0);
    await musicFilter('All').click();
    releaseFirstBrowse();
    await findRow('The start of something').waitFor();
    const pill=hub.getByRole('tablist');
    await verifyCinematicPillMotion(page,pill,pill.getByRole('tab',{name:'Videos',exact:true}),
      pill.getByRole('tab',{name:'Music',exact:true}),'aria-selected',screenshotDir&&join(screenshotDir,'anime-music-10pct-glide.png'));
    const themeMenu=page.getByRole('menu',{name:'Actions for Signals at dawn'});
    await verifyCinematicTileAndMenuMotion(page,{tile:hub.locator('.discover-tile').first(),
      more:findRow('Signals at dawn').getByRole('button',{name:'More actions for Signals at dawn',exact:true}),menu:themeMenu,screenshotDir,tag:'anime-music'});
    const starterRow=findRow('Signals at dawn').locator('.row');
    await page.mouse.move(0,0);
    const beforeHover=await starterRow.evaluate(el=>getComputedStyle(el).backgroundColor);
    await starterRow.hover();
    assert.notEqual(await starterRow.evaluate(el=>getComputedStyle(el).backgroundColor),beforeHover,'a nonselected ledger row responds to hover');
    await hub.getByRole('button',{name:'Feature One Piece',exact:true}).focus();
    await page.keyboard.press('ArrowRight');
    await hub.getByRole('heading',{name:'Attack on Titan',exact:true}).waitFor();
    await page.keyboard.press('Home');
    await hub.getByRole('heading',{name:'One Piece',exact:true}).waitFor();

    assert.match(await hub.locator('.hero-art img').getAttribute('src'),/s4\.anilist\.co.*banner\/21-/);

    await hub.getByRole('button',{name:'Openings Explore opening themes'}).click();
    await findRow('The start of something').waitFor();
    assert.equal(await findRow('Closing credits').count(),0);
    await hub.getByRole('button',{name:'Endings Explore ending themes'}).click();
    await findRow('Closing credits').waitFor();
    assert.equal(await findRow('The start of something').count(),0);
    await save('Closing credits');
    await musicFilter('Saved').click();
    await findRow('Closing credits').waitFor();
    await findRow('Closing credits').getByRole('button',{name:'More actions for Closing credits'}).click();
    await page.getByRole('menuitem',{name:'Remove from saved',exact:true}).click();
    assert.equal(await findRow('Closing credits').count(),0);
    await musicFilter('All').click();
    await hub.getByRole('button',{name:'Popular songs',exact:true}).click();
    const chart=hub.getByRole('region',{name:'Popular anime songs'});
    await chart.getByRole('link',{name:'1. After the rain',exact:true}).waitFor();
    assert.equal(await chart.getByRole('link',{name:'1. After the rain',exact:true}).getAttribute('href'),'https://music.apple.com/jp/album/song/987?i=116');
    await chart.getByRole('button',{name:'More actions for After the rain'}).click();
    assert.equal(await page.getByRole('menuitem',{name:/browse|look up anime/i}).count(),0);
    await page.keyboard.press('Escape');
    await hub.getByRole('button',{name:'Popular songs',exact:true}).click();
    await hub.getByRole('button',{name:'Next series',exact:true}).click();
    await findRow('Another opening').waitFor();
    await hub.getByRole('button',{name:'Previous series',exact:true}).click();
    await findRow('The start of something').waitFor();

    if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
    for(const width of [2048,1440,1024,768,390]){
      await page.setViewportSize({width,height:900});
      await hub.evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      const layout=await hub.evaluate(el=>{
        const art=el.querySelector('.hero-art').getBoundingClientRect(),hero=el.querySelector('.feature').getBoundingClientRect();
        const discover=el.querySelector('.discovery').getBoundingClientRect();
        const tiles=[...el.querySelectorAll('.discover-tile')].map(node=>node.getBoundingClientRect());
        const a=el.querySelector('.series-grid').getBoundingClientRect(), b=el.querySelector('.catalogue-heading').getBoundingClientRect();
        return {fits:el.scrollWidth<=el.clientWidth+1, art:art.top<=hero.top+2&&Math.abs(art.bottom-hero.bottom)<2,artBounds:[art.top,art.bottom,hero.top,hero.bottom],
          empty:tiles.some(t=>t.width<80||t.right>innerWidth),order:hero.bottom<=discover.top+1&&a.bottom<=b.top};
      });
      assert.ok(layout.fits&&layout.art&&!layout.empty&&layout.order,`approved hero/sections fit at ${width}: ${JSON.stringify(layout)}`);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`anime-music-cinematic-${width}.png`),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:900});
    await chooseSeries();await search.fill('Twin Anime');await submit.click();
    const editions=hub.getByRole('group',{name:'Anime results',exact:true});
    await editions.getByRole('button',{name:/Twin Anime · 2024/}).click();
    await findRow('Second opening').waitFor();
    assert.equal(await findRow('First opening').count(),0);
    await editions.getByRole('button',{name:/Twin Anime · 2020/}).click();
    await musicFilter('Endings').click();
    assert.equal(await findRow('First opening').count(),0);
    await save('First ending');
    await page.reload({waitUntil:'domcontentloaded'});
    await enter();await musicFilter('Saved').click();
    const more=findRow('First ending').getByRole('button',{name:'More actions for First ending'});
    await more.focus();await page.keyboard.press('Enter');
    const menu=page.getByRole('menu',{name:'Actions for First ending'});
    await menu.waitFor();await page.keyboard.press('Escape');await menu.waitFor({state:'hidden'});
    assert.ok(await more.evaluate(el=>el===document.activeElement));
    await more.click();await menu.getByRole('menuitem',{name:'Find full recording',exact:true}).click();
    await hub.getByRole('region',{name:'Full recording search'}).getByRole('button',{name:'Search',exact:true}).click();
    await music.getByRole('heading',{name:'Search music',exact:true}).waitFor();
    assert.equal(await music.getByRole('textbox',{name:'Search music',exact:true}).inputValue(),'Theme artist First ending');
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load').length),0);
    await enter();await chooseSeries();await search.fill('Blocked test');await submit.click();
    await hub.getByText('Theme lookup is unavailable. Saved themes aren’t affected.',{exact:false}).first().waitFor();
    await musicFilter('Saved').click();await findRow('First ending').waitFor();

    shouldFail=true;useMalFallback=true;
    await page.reload({waitUntil:'domcontentloaded'});await enter();
    await findRow('MAL opening 52991').waitFor();
    assert.match(await findRow('MAL opening 52991').locator('img').getAttribute('src'),/52991l\.jpg$/);
    const before=browse;
    await hub.getByRole('button',{name:'Next series',exact:true}).click();await findRow('MAL opening 20583').waitFor();
    assert.equal(browse,before,'MAL pagination does not switch back to AnimeThemes');
    await hub.getByRole('button',{name:'Browse newer series',exact:true}).click();await findRow('MAL opening 61001').waitFor();
    assert.equal(await findRow('MAL opening 61000').count(),0,'unreleased series are not shown');
    await hub.getByRole('button',{name:'Next series',exact:true}).click();await findRow('MAL opening 61002').waitFor();
    assert.ok(malCalls.includes('/v1/seasons/now'));
    console.log('PASS: cinematic Anime Music layout, source art, contextual menus, exact editions, keyless browse and pagination, chart, and saved themes.');
  } catch(error) {
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'anime-music-failure.png')}).catch(()=>undefined);
    throw error;
  } finally {releaseFirstBrowse?.();await page.close();}
}
