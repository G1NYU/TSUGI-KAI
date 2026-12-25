import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertMusicRailPlayerSeam } from './music-player-seam.mjs';
import { verifyMusicMiniFrost } from './music-mini-frost-browser.mjs';

async function verifyDisconnectedDiscover({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})(false);localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1','[]');`});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const feature=music.getByRole('region',{name:'Featured music',exact:true});
    const connect=feature.getByRole('button',{name:'Connect a music source',exact:true});
    const library=feature.getByRole('button',{name:'Open library',exact:true});
    const mix=feature.getByRole('button',{name:'Make me a mix',exact:true});
    await feature.getByRole('heading',{name:'Start listening',exact:true}).waitFor();
    assert.equal(await feature.getAttribute('data-start-state'),'true');
    assert.equal(await feature.locator('.oto-discover-hero-art').count(),0);
    for(const action of [connect,library,mix])assert.equal(await action.count(),1,'each empty-state action appears exactly once');
    for(const [width,height] of [[2048,1124],[440,850]]) {
      await page.setViewportSize({width,height});
      await page.evaluate(()=>document.fonts.ready);
      const geometry=await feature.evaluate(node=>{
        const box=element=>{const r=element.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};};
        const copy=node.querySelector('.oto-discover-hero-copy');
        const rows=[...node.querySelectorAll('.oto-discover-start-row')].map(row=>{
          const text=row.querySelector('.oto-discover-start-copy');
          return {row:box(row),text:box(text),overflow:text.scrollWidth>text.clientWidth+1,icon:box(row.firstElementChild),button:box(row.querySelector('button'))};
        });
        const title=node.querySelector('h2'),heading=box(title);
        const range=document.createRange();range.selectNodeContents(title);
        return {hero:box(node),copy:box(copy),heading,titleBounds:box(range),rows,
          viewWidth:innerWidth,viewHeight:innerHeight,overflow:document.documentElement.scrollWidth>innerWidth};
      });
      const {copy,heading,titleBounds,rows,hero}=geometry;
      await page.mouse.click(width-16,100);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-music-disconnected-'+width+'.png'),animations:'disabled'});
      assert.ok(!geometry.overflow&&copy.left>=hero.left&&copy.right<=hero.right&&copy.right<=width,JSON.stringify(geometry));
      assert.ok(titleBounds.top>=copy.top&&titleBounds.bottom<=rows[0].row.top-8&&titleBounds.left>=copy.left-1&&titleBounds.right<=copy.right+1,'title ink remains inside its uncropped stage and clears the first action '+JSON.stringify(geometry));
      assert.ok(rows.every(row=>!row.overflow&&row.button.height>=44&&row.button.right<=copy.right+1&&row.icon.left>=copy.left-1),JSON.stringify(geometry));
      assert.ok(rows[0].row.top-heading.bottom<75&&rows.every((row,index)=>index===0||row.row.top-rows[index-1].row.bottom<=24),'the setup controls are deliberately grouped '+JSON.stringify(geometry));
      assert.equal(rows.length,3);
      assert.ok(rows.every(row=>Math.abs(row.text.left-rows[0].text.left)<1),'all descriptions share the same alignment');
      if(width>1000) {
        assert.ok(copy.width<=800&&Math.abs((copy.left+copy.right)/2-(hero.left+hero.right)/2)<1,'setup occupies one centred stage instead of two widely separated columns');
        assert.ok(rows.every(row=>Math.abs((row.button.top+row.button.bottom)/2-(row.row.top+row.row.bottom)/2)<1));
        assert.ok(rows.every(row=>Math.abs(row.button.right-rows[0].button.right)<1&&Math.abs(row.button.width-rows[0].button.width)<1),'actions share width and terminate at one shared edge');
      }else {
        assert.ok(rows.every(row=>row.button.top>=row.text.bottom&&Math.abs(row.button.left-row.text.left)<1),'compact actions tuck below their own descriptions');
        assert.ok(rows.at(-1).button.bottom<=height,'all setup actions fit within the compact view');
      }
      await connect.hover();
      assert.ok(await connect.evaluate(el=>{const r=el.getBoundingClientRect();return el.matches(':hover')&&el.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2));}),'source action remains hit-testable on hover');
      await page.keyboard.press('Tab');await connect.focus();assert.ok(await connect.evaluate(el=>el.matches(':focus-visible')&&getComputedStyle(el).outlineWidth==='2px'),'keyboard focus stays visible');
      await connect.press('Enter');
      const sources=music.getByRole('dialog',{name:'Music sources',exact:true});await sources.waitFor();
      await page.keyboard.press('Escape');await sources.waitFor({state:'hidden'});
      await library.click();assert.equal(await music.getAttribute('data-music-view'),'library');
      await music.getByRole('navigation',{name:'Music sections'}).getByRole('button',{name:'Discover',exact:true}).click();
      await connect.waitFor();
      await mix.click();const dialog=page.getByRole('dialog',{name:'Make me a mix',exact:true});await dialog.waitFor();
      await page.keyboard.press('Escape');await dialog.waitFor({state:'hidden'});
      await connect.waitFor();
      console.log('Disconnected Music Discover '+width+'px geometry '+JSON.stringify(geometry));
    }
  } finally {await page.close();}
}

export async function verifyMusicDiscoverEntryBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  await verifyDisconnectedDiscover({browser,origin,installDesktopFixture,screenshotDir});
  const page=await browser.newPage({viewport:{width:1440,height:940},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(13_000);
  const yt='eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const artRequests=[];
  const trackTitle='大きく長いタイトル — A very long song title · Live from the end of the world';
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})(false,${JSON.stringify(trackTitle)},true);localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>{
      const url=new URL(route.request().url());
      if(url.origin===origin)return route.continue();
      if(url.hostname.endsWith('.ytimg.com')||url.hostname.endsWith('.googleusercontent.com')){artRequests.push(url.href);return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><defs><linearGradient id="a"><stop stop-color="#24174f"/><stop offset="1" stop-color="#a66750"/></linearGradient></defs><rect width="640" height="640" fill="url(#a)"/><circle cx="406" cy="275" r="155" fill="#cca17b"/><path d="M0 640V510L640 262V640Z" fill="#231c42"/></svg>'});}
      return route.abort();
    });
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const feature=music.getByRole('region',{name:'Featured music',exact:true});
    const nav=music.getByRole('navigation',{name:'Music sections'});
    await feature.getByRole('heading',{name:trackTitle,exact:true}).waitFor();
    assert.equal(await feature.getAttribute('data-spotlight'),'editorial');
    const initialRequest=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
    const entry=music.locator('.oto-discover-entry');
    const banner=feature.locator('img.oto-discover-banner-img');
    await banner.evaluate(img=>img.decode());
    assert.match(await banner.getAttribute('src'),/lh3\.googleusercontent\.com\/tsugi-fixture=/,'the hero uses the actual catalogue response art, not a local sample');
    assert.ok(artRequests.some(url=>url.includes('tsugi-fixture')),'the catalogue artwork reached the image loader');
    assert.ok(await page.evaluate(()=>window.__readerFixture.musicMetadataRequests.some(message=>message.operation==='home')),'the connected provider was called for Home');
    await verifyCinematicThemeMaterials({page,music,nav,screenshotDir});
    for (const [width,height] of [[2048,1124],[440,850]]) {
      await page.setViewportSize({width,height});
      const chrome=await music.evaluate(node=>{
        const art=node.querySelector('.oto-discover-hero-art').getBoundingClientRect();
        const header=node.querySelector('.oto-workspace-titlebar');
        const bar=header.getBoundingClientRect();
        const back=header.querySelector('.tsugi-workspace-back');
        const breadcrumb=node.querySelector('.oto-breadcrumb').getBoundingClientRect();
        const close=document.querySelector('[data-ui="window-controls"] button[data-name="close"]');
        const box=close.getBoundingClientRect();
        return {artTop:art.top,artEnd:art.right,barEnd:bar.bottom,crumb:breadcrumb.top,closeEnd:box.right,
          hit:close.contains(document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)),
          fill:getComputedStyle(header,'::before').backgroundImage,shadow:getComputedStyle(header).boxShadow,
          text:header.textContent.trim(),backVisible:!!back?.getClientRects().length};
      });
      assert.ok(Math.abs(chrome.artTop)<=1&&chrome.artEnd>=width-1,JSON.stringify(chrome));
      assert.ok(chrome.crumb>=chrome.barEnd&&chrome.hit&&chrome.closeEnd<width,JSON.stringify(chrome));
      assert.equal(chrome.shadow,'none','no shared titlebar separator');
      assert.equal(chrome.text,'','no duplicate Music label');
      assert.equal(chrome.backVisible,true,'the existing Music Back button remains');
      assert.match(chrome.fill,/linear-gradient/,'art remains visible beneath caption controls');
      if(screenshotDir) await page.screenshot({path:join(screenshotDir,'titlebar-music-discover-'+width+'.png'),animations:'disabled'});
    }
    await page.setViewportSize({width:1440,height:940});
    const header=music.locator('.oto-topbar[data-discover-available]');
    assert.equal(await header.getByRole('button',{name:/Search|Discover|Library/}).count(),0,'the sidebar owns Search, Discover and Library');
    assert.equal(await header.getByRole('button',{name:'Open saved tracks',exact:true}).count(),0,'Discover does not duplicate the Saved tracks route');
    const savedTracks=nav.getByRole('button',{name:'Saved tracks',exact:true});
    await savedTracks.press('Enter');
    assert.equal(await music.getAttribute('data-music-view'),'library');
    assert.equal(await header.getByRole('button',{name:'Open saved tracks',exact:true}).count(),0,'Library also leaves Saved tracks in its sidebar');
    await music.getByRole('heading',{name:'Saved tracks',exact:true}).waitFor();
    const libraryChrome=await music.evaluate(node=>{
      const art=node.querySelector('.oto-workspace-backdrop img');
      const bar=node.querySelector('.oto-workspace-titlebar');
      return {hasArt:!!art,kaiChrome:bar.hasAttribute('data-kai-chrome'),artTop:art?.parentElement.getBoundingClientRect().top,fill:getComputedStyle(bar,'::before').backgroundImage,shadow:getComputedStyle(bar).boxShadow};
    });
    assert.equal(libraryChrome.shadow,'none','the library also has no titlebar line');
    if(libraryChrome.hasArt) {
      assert.ok(Math.abs(libraryChrome.artTop)<=1,'the active album wash continues to the top outside Discover');
      assert.match(libraryChrome.fill,/linear-gradient/);
    } else if(libraryChrome.kaiChrome) {
      assert.match(libraryChrome.fill,/linear-gradient.*(?:0\.48|48%).*rgba\(0, 0, 0, 0\)/,'Kai preserves its approved translucent titlebar even with no artwork');
    } else assert.equal(libraryChrome.fill,'none','regular TSUGI uses ordinary solid chrome without art');
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'music-library-saved-no-shortcut.png'),animations:'disabled'});
    await nav.getByRole('button',{name:'Discover',exact:true}).press('Enter');
    await feature.getByRole('heading',{name:trackTitle,exact:true}).waitFor();
    assert.equal(await entry.locator('.discover-tile').count(),0,'Discover does not duplicate sidebar routes');
    await entry.getByRole('button',{name:'More actions for Fixture playlist'}).press('Enter');
    await page.getByRole('menu',{name:'Actions for Fixture playlist'}).waitFor();
    await page.keyboard.press('Escape');
    await page.getByRole('menu',{name:'Actions for Fixture playlist'}).waitFor({state:'hidden'});

    await nav.getByRole('button',{name:'Library',exact:true}).press('Enter');
    assert.equal(await music.getAttribute('data-music-view'),'library');
    assert.equal(await nav.getByRole('button',{name:'Library',exact:true}).getAttribute('aria-current'),'page');
    await nav.getByRole('button',{name:'Discover',exact:true}).press('Enter');
    await feature.getByRole('heading',{name:trackTitle,exact:true}).waitFor();
    assert.equal(await nav.getByRole('button',{name:'Discover',exact:true}).getAttribute('aria-current'),'page');
    const catalogue=entry.getByRole('button',{name:/Browse catalogue/});
    await catalogue.press('Shift+Tab');
    await catalogue.focus();
    assert.ok(await catalogue.evaluate(button=>button.matches(':focus-visible')&&getComputedStyle(button).outlineWidth==='2px'),'the quieter rail still has a visible keyboard focus ring');
    await catalogue.press('Enter');
    assert.ok(await music.locator('.tsugi-catalog-lane').first().evaluate(node=>node===document.activeElement));
    const firstLane=music.locator('.tsugi-catalog-lane').first();
    await firstLane.getByRole('button',{name:trackTitle}).click({button:'right'});
    const trackMenu=page.getByRole('menu',{name:`Actions for ${trackTitle}`});
    await trackMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).waitFor();
    await trackMenu.getByRole('menuitem',{name:'Play next',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    await feature.getByRole('button',{name:'Feature Fixture playlist',exact:true}).click();
    await feature.getByRole('heading',{name:'Fixture playlist',exact:true}).waitFor();
    await feature.getByRole('button',{name:`Feature ${trackTitle}`,exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),initialRequest);
    if(screenshotDir) {
      await feature.evaluate(node=>window.scrollTo(0,0));await page.screenshot({path:join(screenshotDir,'TSUGI Music Discover in app.png'),animations:'disabled'});
    }
    const assertDiscoverEdges=async(gutter)=>{
      const edges=await music.evaluate(node=>{
        const area=node.querySelector('.tsugi-discovery-workspace').getBoundingClientRect();
        const rail=node.querySelector('.tsugi-desktop-rail').getBoundingClientRect();
        const hero=node.querySelector('.oto-discover-editorial').getBoundingClientRect();
        const source=node.querySelector('.oto-source-status');
        const left=selector=>node.querySelector(selector).getBoundingClientRect().left;
        const right=selector=>node.querySelector(selector).getBoundingClientRect().right;
        return {area:[area.left,area.right],railRight:rail.right,hero:[hero.left,hero.right],
          kaiArt:document.documentElement.dataset.edition==='kai'&&node.querySelector('.oto-discover-editorial').dataset.artwork==='true',
          left:['.oto-breadcrumb','.oto-discover-hero-copy','.oto-discover-row-head h3',
            '.oto-discover-pick-grid','.oto-source-status > span'].map(left),
          right:['.oto-topbar[data-discover-available]','.oto-discover-pick-grid','.oto-source-status'].map(right),
          divider:getComputedStyle(source).borderBlockEndWidth};
      });
      assert.ok(edges.left.every(x=>Math.abs(x-edges.area[0])<1)&&edges.right.every(x=>Math.abs(x-edges.area[1])<1),
        'hero, collections and source use the same content gutter as the lower shelves: '+JSON.stringify(edges));
      assert.equal(edges.divider,'0px','no divider separates Browsing from the next shelf');
      assert.ok(Math.abs(edges.area[0]-edges.railRight-gutter)<1&&Math.abs(edges.hero[1]-edges.area[1]-gutter)<1,
        'the content frame gives the rail and far edge equal space: '+JSON.stringify(edges));
      assert.ok(Math.abs(edges.hero[0]-(edges.kaiArt?0:edges.railRight))<1,edges.kaiArt?'Kai hero art reaches through the translucent rail to the window edge':'regular hero art still reaches the rail');
    };
    for(const [width,gutter] of [[2048,40],[1600,40],[1599,32]]){
      await page.setViewportSize({width,height:1124});
      await assertDiscoverEdges(gutter);
    }
    await page.setViewportSize({width:1440,height:940});
    const featuredCollection=entry.locator('.oto-discover-pick-target').first();
    assert.equal(await featuredCollection.locator('.oto-discover-pick-copy small').textContent(),'Playlist');
    assert.equal(await entry.locator('.oto-discover-pick-target .oto-discover-pick-arrow, .oto-discover-pick-target > svg').count(),0,
      'featured cards are still semantic buttons but no longer show an open arrow');
    assert.ok(await entry.getByRole('button',{name:'Browse catalogue'}).locator('svg').isVisible(),'the unmarked catalogue link keeps its arrow');
    await page.setViewportSize({width:768,height:900});
    await assertDiscoverEdges(22);
    assert.ok(await entry.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'collection heading and catalogue link fit beside the rail');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'discover-aligned-shelf-768.png'),animations:'disabled'});
    await page.setViewportSize({width:390,height:900});
    await assertDiscoverEdges(12);
    assert.ok(await entry.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'the entry tiles fit at 390px with the real rail');
    assert.ok(await header.evaluate(node=>{const box=node.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth;}));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'TSUGI Music Discover compact.png'),animations:'disabled'});
    await page.setViewportSize({width:1440,height:940});
    await nav.getByRole('button',{name:'Anime Music',exact:true}).click();
    await music.getByRole('region',{name:'Anime Music',exact:true}).waitFor();
    await nav.getByRole('button',{name:'Discover',exact:true}).click();
    await feature.evaluate(node=>{window.__initialDiscoverHero=node;});
    await feature.getByRole('button',{name:'Play',exact:true}).click();
    await page.waitForFunction(()=>document.querySelector('[aria-label="Featured music"]')?.dataset.spotlight==='playing');
    const assertFrame=async(label,selection)=>{
      assert.equal(await feature.getAttribute('data-spotlight'),selection,label);
      assert.ok(await feature.evaluate(node=>node===window.__initialDiscoverHero),'playing/pausing keeps the actual redesigned hero mounted');
      assert.equal(await music.locator('.oto-feature').count(),0,'the legacy layout never returns');
      assert.equal(await music.locator('.tsugi-music-section-header').isVisible(),false,'the old Discover heading stays hidden');
      const state=await feature.evaluate(node=>{
        const art=node.querySelector('.oto-discover-hero-art');
        const css=getComputedStyle(node), artCss=art&&getComputedStyle(art);
        return {base:css.backgroundColor,mask:artCss?.maskImage,full:node.scrollWidth<=node.clientWidth+1};
      });
      assert.equal(state.base,'rgba(0, 0, 0, 0)','no opaque canvas draws a hard line over the current album atmosphere');
      assert.match(state.mask,/linear-gradient.*rgba\(0, 0, 0, 0\)/,'the active art fades into the same underlying surface');
      assert.ok(state.full,label+' fits the workspace');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`discover-${label}-${page.viewportSize().width}.png`),animations:'disabled'});
    };
    await verifyDiscoverPagination({page,feature,trackTitle,screenshotDir});
    await page.setViewportSize({width:1440,height:940});
    await page.emulateMedia({reducedMotion:'reduce'});
    await assertFrame('playing','playing');
    await assertMusicRailPlayerSeam(page,'Discover playing at 1440px');
    await verifyRailSlideDuringPlayback({page,music,screenshotDir});
    const original=await feature.locator('.oto-discover-playing-art').evaluate(node=>getComputedStyle(node).filter);
    const projected=music.locator('.oto-workspace-backdrop .oto-workspace-art');
    await projected.waitFor();
    assert.match(original,/blur\(40px\)/,'the existing playing hero blur is unchanged');
    assert.match(await projected.evaluate(node=>getComputedStyle(node).filter),/blur\(44px\)/,'the expanded album-art projection is unchanged');
    const player=music.getByRole('region',{name:'Music player',exact:true});
    const pause=()=>player.getByRole('button',{name:'Pause',exact:true}).click();
    const resume=()=>player.getByRole('button',{name:'Play',exact:true}).click();
    await pause();
    await player.getByRole('button',{name:'Play',exact:true}).waitFor();
    await assertFrame('paused','playing');
    assert.equal(await feature.getAttribute('data-playback-paused'),'true');
    await resume();
    await player.getByRole('button',{name:'Pause',exact:true}).waitFor();
    await assertFrame('resumed','playing');
    await feature.getByRole('button',{name:'Feature Fixture playlist',exact:true}).click();
    await assertFrame('browse-during-playback','editorial');
    await pause();
    await assertFrame('browse-while-paused','editorial');
    await feature.getByRole('heading',{name:'Fixture playlist',exact:true}).waitFor();
    await resume();
    await assertFrame('browse-after-resume','editorial');
    await feature.getByRole('button',{name:'Now playing slide',exact:true}).click();
    assert.equal(await feature.getAttribute('data-spotlight'),'playing');
    assert.equal(await feature.locator('.oto-discover-playing-art').evaluate(node=>getComputedStyle(node).filter),original);
    assert.ok(await feature.locator('.oto-discover-playing-cover img').count(),'the playing hero retains its separate sharp album sleeve');
    const assertPlayingLayout=async(width,height,label)=>{
      await page.setViewportSize({width,height});
      await feature.evaluate(node=>{
        window.scrollTo(0,0);
        for(let parent=node.parentElement;parent;parent=parent.parentElement){if(parent.scrollTop)parent.scrollTop=0;}
      });
      await assertFrame(label,'playing');
      await assertMusicRailPlayerSeam(page,label);
      const geometry=await feature.evaluate((hero,checkAbovePlayer)=>{
        const within=(a,b)=>a.left>=b.left-.5&&a.right<=b.right+.5&&a.top>=b.top-.5&&a.bottom<=b.bottom+.5;
        const overlaps=(a,b)=>a.left<b.right&&a.right>b.left&&a.top<b.bottom&&a.bottom>b.top;
        const frame=hero.getBoundingClientRect();
        const cover=hero.querySelector('.oto-discover-playing-cover')?.getBoundingClientRect();
        const actions=[...hero.querySelectorAll('.oto-discover-hero-actions button')].map(button=>button.getBoundingClientRect());
        const dots=[...hero.querySelectorAll('.oto-discover-feature-dots button')].map(button=>button.getBoundingClientRect());
        const viewport=document.documentElement.clientWidth;
        const player=hero.closest('[data-page="music"]').querySelector('.oto-mini-player')?.getBoundingClientRect();
        const abovePlayer=!checkAbovePlayer||(!!player&&[cover,...actions,...dots].every(box=>box&&box.bottom<=player.top+.5));
        return {viewport,left:frame.left,right:frame.right,hasControls:actions.length>0&&dots.length>0,
          abovePlayer,withinFrame:!!cover&&[cover,...actions,...dots].every(box=>within(box,frame)),
          separate:!!cover&&[...actions,...dots].every(box=>!overlaps(box,cover))&&actions.every(action=>dots.every(dot=>!overlaps(action,dot)))};
      },width===768);
      assert.ok(geometry.abovePlayer&&geometry.left>=-.5&&geometry.right<=geometry.viewport+.5&&geometry.hasControls&&geometry.withinFrame&&geometry.separate,
        label+' has a full-width hero and separate usable controls: '+JSON.stringify(geometry));
    };
    await assertPlayingLayout(390,900,'compact-playing');
    await page.evaluate(()=>document.documentElement.dir='rtl');
    await assertMusicRailPlayerSeam(page,'Compact right-to-left labels keep the player clear of the rail');
    await page.evaluate(()=>document.documentElement.dir='ltr');
    await pause();
    await assertPlayingLayout(320,520,'compact-paused');
    await assertPlayingLayout(768,610,'mid-width-paused');
    await resume();
    await assertPlayingLayout(768,610,'mid-width-resumed');
    await feature.getByRole('button',{name:'Feature Fixture playlist',exact:true}).click();
    await feature.getByRole('heading',{name:'Fixture playlist',exact:true}).waitFor();
    await feature.getByRole('button',{name:'Now playing slide',exact:true}).click();
    await assertPlayingLayout(2560,1440,'wide-resumed');
    await page.setViewportSize({width:1440,height:940});
    await firstLane.getByRole('button',{name:trackTitle}).click({button:'right'});
    await trackMenu.getByRole('menuitem',{name:'Add to queue',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),initialRequest+1);
    await verifyMusicMiniFrost({page,music,nav,screenshotDir});
    await verifyFullDiscoverCarousel({browser,origin,installDesktopFixture,screenshotDir,yt,trackTitle});
    console.log('PASS: the compact Discover catalogue entry, real source actions, responsive editorial feature, full compact carousel, and unchanged now-playing album projection and audio ownership.');
  }catch(error){if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-discover-entry-failure.png')}).catch(()=>{});throw error;}finally{await page.close();}
}

// Exercise the exact reported state (Music Discover with playback active),
// including reversing a half-finished slide before the rail has settled.
async function verifyRailSlideDuringPlayback({page,music,screenshotDir}) {
  const previous=page.viewportSize();
  const rail=music.locator('.tsugi-desktop-rail');
  const toggle=rail.locator('[data-ui="tsugi-rail-toggle"]');
  const cdp=await page.context().newCDPSession(page);
  const loadCount=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
  const painted=()=>rail.evaluate(node=>{
    const bounds=node.getBoundingClientRect();
    const glyphs=[...node.querySelectorAll('.tsugi-rail-media button svg')].map(icon=>icon.getBoundingClientRect());
    return {width:bounds.width,separate:glyphs.every((a,i)=>glyphs.slice(i+1).every(b=>a.right<=b.left+1||b.right<=a.left+1||a.bottom<=b.top+1||b.bottom<=a.top+1)),contained:glyphs.every(a=>a.left>=bounds.left-1&&a.right<=bounds.right+1)};
  });
  if(await rail.getAttribute('data-kai-rail')==='true') {
    // Kai has a permanent icon-only rail. Its approved edition deliberately
    // omits the expanded preference rather than running the legacy slide.
    assert.equal(await toggle.count(),0,'Kai never exposes the regular expansion toggle');
    try {
      for(const width of [2048,768,440]) {
        await page.setViewportSize({width,height:width===2048?1124:850});
        const state=await painted();
        assert.ok(state.width>0&&state.separate&&state.contained,'fixed Kai rail keeps its glyphs separated: '+JSON.stringify(state));
        assert.equal(await rail.getAttribute('data-expanded'),'false');
        assert.equal(await rail.evaluate(node=>getComputedStyle(node).transitionDuration),'0s','fixed Kai rail has no width animation');
        await assertMusicRailPlayerSeam(page,'Kai fixed rail at '+width+'px');
      }
    } finally {await cdp.detach();await page.setViewportSize(previous);}
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),loadCount,'Kai rail responsiveness never reloads audio');
    return;
  }
  const atFraction=fraction=>rail.evaluate((node,fraction)=>{
    const animations=node.parentElement.getAnimations({subtree:true}).filter(animation=>
      animation instanceof CSSTransition && Number(animation.effect.getTiming().duration)===300 &&
      ['width','padding-inline-start','padding-left','grid-template-columns','left','inline-size'].includes(animation.transitionProperty));
    for(const animation of animations)animation.currentTime=Number(animation.effect.getComputedTiming().activeDuration)*fraction;
    return node.getAnimations().filter(animation=>animation.transitionProperty==='width').length;
  },fraction);
  try {
    await page.setViewportSize({width:2048,height:1124});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await cdp.send('Animation.enable');
    await cdp.send('Animation.setPlaybackRate',{playbackRate:0});
    const before=await painted();
    await toggle.focus();await page.keyboard.press('Enter');
    await toggle.evaluate(node=>{if(node.getAttribute('aria-expanded')!=='true')throw Error('Sidebar did not expand');});
    assert.equal(await atFraction(0),1,'the sidebar has one direct width transition');
    const start=await painted();
    assert.ok(Math.abs(before.width-start.width)<=2&&start.separate&&start.contained,'playing Discover transitions without icon overlap');
    await atFraction(.5);
    const middle=await painted();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-sidebar-playing-mid-slide.png'),animations:'allow'});
    await page.keyboard.press('Enter');
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    await atFraction(0);
    const reverse=await painted();
    assert.ok(middle.separate&&middle.contained&&reverse.separate&&reverse.contained&&Math.abs(middle.width-reverse.width)<=2,'rapid sidebar reversal preserves width and separated controls '+JSON.stringify({middle,reverse}));
    await atFraction(1);
  } finally {
    await cdp.send('Animation.setPlaybackRate',{playbackRate:1});
    await cdp.detach();
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.setViewportSize(previous);
  }
  assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),loadCount,'sidebar motion and reversal never reload audio');
  await music.getByRole('region',{name:'Music player',exact:true}).getByRole('button',{name:'Pause',exact:true}).waitFor();
  await assertMusicRailPlayerSeam(page,'Discover playing after sidebar reversal');
}

async function verifyDiscoverPagination({page,feature,trackTitle,screenshotDir}) {
  const selector=feature.getByRole('group',{name:'Featured music slides',exact:true});
  const now=selector.getByRole('button',{name:'Now playing slide',exact:true});
  const short=selector.getByRole('button',{name:'Feature Mix',exact:true});
  const long=selector.getByRole('button',{name:`Feature ${trackTitle}`,exact:true});
  await page.evaluate(()=>document.fonts.ready);
  const geometry=()=>feature.evaluate(hero=>{
    const nav=hero.querySelector('.oto-discover-feature-dots'),head=hero.querySelector('h2');
    const shelf=hero.parentElement.querySelector('.oto-discover-entry');
    const rect=node=>node.getBoundingClientRect();
    const frame=rect(hero),content=rect(shelf),dots=rect(nav),letterStyle=getComputedStyle(nav.querySelector('i'));
    const controls=[...nav.querySelectorAll('button')].map(rect);
    const obstacles=[...hero.querySelectorAll('.oto-discover-hero-actions,.oto-discover-playing-cover,.oto-discover-playing-badges')].map(rect);
    const hits=controls.map(box=>document.elementFromPoint(box.x+box.width/2,box.y+box.height/2)?.closest('button'));
    const actionOverlap=obstacles.some(box=>controls.some(hit=>hit.left<box.right&&hit.right>box.left&&hit.top<box.bottom&&hit.bottom>box.top));
    const text=rect(head),style=getComputedStyle(head),line=Number.parseFloat(style.lineHeight),descent=Number.parseFloat(style.paddingBottom);
    return {centerDelta:(dots.left+dots.right-content.left-content.right)/2,
      baseline:dots.bottom-frame.top,shelfGap:content.top-dots.bottom,frame:frame.height,grid:getComputedStyle(hero).gridTemplateRows,
      titleLines:Math.round((text.height-descent)/line),
      inside:controls.every(box=>box.left>=content.left-.5&&box.right<=content.right+.5&&box.bottom<=frame.bottom+.5),
      hitAreas:controls.every(box=>box.width>=43.99&&box.height>=43.99),
      collision:actionOverlap, hittable:hits.every(button=>button&&nav.contains(button)),
      noMotion:letterStyle.transitionDuration.split(',').every(duration=>Number.parseFloat(duration)===0)};
  });
  const resetScroll=()=>feature.evaluate(node=>{
    window.scrollTo(0,0);
    for(let parent=node.parentElement;parent;parent=parent.parentElement){if(parent.scrollTop)parent.scrollTop=0;}
  });
  for (const [width,height,reduce] of [[2048,1124,false],[768,610,false],[390,900,true]]) {
    await page.setViewportSize({width,height});
    await page.emulateMedia({reducedMotion:reduce?'reduce':'no-preference'});
    // Responsive sidebar width now animates across viewport changes. Wait for
    // its actual finite transition before comparing the three slide baselines.
    await feature.evaluate(async node=>{
      await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
      const animations=[];for(let el=node;el;el=el.parentElement) animations.push(...el.getAnimations());
      await Promise.all(animations.filter(a=>Number.isFinite(a.effect?.getComputedTiming().endTime)).map(a=>a.finished.catch(()=>{})));
    });
    await now.press('Enter');
    await feature.locator('.oto-discover-playing-cover img').evaluate(img=>img.decode());
    await resetScroll();
    const playing=await geometry();
    if(width===768) {
      const actionGeometry=await feature.locator('.oto-discover-hero-actions').evaluate(node=>{
        const buttons=[...node.querySelectorAll('button')];
        return buttons.map(button=>{
          const rect=button.getBoundingClientRect(),icon=button.querySelector('svg');
          const glyph=icon?.getBoundingClientRect();
          return {height:rect.height,label:button.getAttribute('aria-label')||button.innerText.trim(),
            hit:button.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)),
            centered:!button.classList.contains('oto-discover-catalogue-action')||!!glyph&&Math.abs(glyph.x+glyph.width/2-rect.x-rect.width/2)<=.1};
        });
      });
      assert.ok(actionGeometry.every(item=>item.height>=44&&item.label&&item.hit&&item.centered),'short-window actions stay labeled, aligned and reachable: '+JSON.stringify(actionGeometry));
    }

    await short.press('Enter');
    await feature.getByRole('heading',{name:'Mix',exact:true}).waitFor();
    await resetScroll();
    const featuredShort=await geometry();
    await long.press('Enter');
    await feature.getByRole('heading',{name:trackTitle,exact:true}).waitFor();
    await resetScroll();
    const featuredLong=await geometry();
    for(const state of [playing,featuredShort,featuredLong]){
      assert.ok(Math.abs(state.centerDelta)<=.5&&state.shelfGap>=10&&state.inside&&state.hitAreas&&!state.collision,
        `${width}px centered unobstructed slide selector above collections: ${JSON.stringify(state)}`);
      assert.equal(state.noMotion,reduce,'only the existing selector artwork moves under normal motion');
      assert.ok(Math.abs(state.baseline-playing.baseline)<=.5,`${width}px stable selector baseline: ${JSON.stringify({playing,featuredShort,featuredLong})}`);
    }
    assert.ok(featuredShort.titleLines===1&&featuredLong.titleLines===2,`${width}px title wrapping coverage: ${JSON.stringify({featuredShort,featuredLong})}`);
    assert.ok([playing,featuredShort,featuredLong].every(state=>state.hittable),`${width}px dot targets reachable without an overlapping shell`);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`discover-centered-selector-long-${width}.png`),animations:'disabled'});
    await long.press('Home');
    assert.equal(await now.getAttribute('aria-pressed'),'true');
    assert.ok(await now.evaluate(button=>document.activeElement===button&&button.matches(':focus-visible')&&getComputedStyle(button).outlineWidth==='2px'),'Home selects Now Playing and preserves the visible focus ring');
    if(screenshotDir) {
      await resetScroll();
      await page.screenshot({path:join(screenshotDir,`discover-centered-selector-playing-${width}.png`),animations:'disabled'});
    }
    console.log(`PASS: ${width}px Music Discover shared selector ${JSON.stringify({playing,featuredShort,featuredLong})}`);
  }
}

export async function verifyFullDiscoverCarousel({browser,origin,installDesktopFixture,screenshotDir,yt,trackTitle}) {
  const cases=[
    {touch:false,width:320,art:true},{touch:true,width:390,art:true},{touch:true,width:390,art:false},{touch:false,width:480,art:true},
    {touch:false,width:1920,art:true},{touch:false,width:2560,art:true},
  ];
  for (const {touch,width,art} of cases) {
    const wide=width>=1920,title=wide?'Short title':trackTitle;
    const page=await browser.newPage({viewport:{width,height:wide?980:640},locale:'en-GB',hasTouch:touch,reducedMotion:'reduce'});
    const label='discover-seven-slides-'+width+(art?'-art':'-no-art');
    page.setDefaultTimeout(13_000);
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})(false,${JSON.stringify(title)},true);localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi.landscape.local-only','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(url.origin===origin)return route.continue();
        if(url.hostname==='lh3.googleusercontent.com')return art
          ?route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="640" height="640"><rect width="640" height="640" fill="#40516d"/><circle cx="365" cy="320" r="220" fill="#ddb89b"/></svg>'})
          :route.fulfill({status:404});
        return route.abort();
      });
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      assert.equal(await page.evaluate(()=>matchMedia('(pointer:coarse)').matches),touch);
      const music=page.locator('[data-page="music"]');
      const hero=music.getByRole('region',{name:'Featured music',exact:true});
      const dots=hero.getByRole('group',{name:'Featured music slides',exact:true});
      const player=music.getByRole('region',{name:'Music player',exact:true});
      // A new isolated renderer can spend several seconds hydrating the full
      // fixture while the main playback regression still owns its browser tab.
      // Wait for this actual provider title, not a shorter loading placeholder.
      await hero.getByRole('heading',{name:title,exact:true}).waitFor({timeout:30000});
      const initialHeight=await hero.evaluate(node=>node.getBoundingClientRect().height);
      if(width===480){
        const cards=music.locator('.oto-discover-pick-grid > .oto-discover-pick');
        assert.equal(await cards.count(),3);
        const dimensions=await cards.evaluateAll(tiles=>[
          tiles[0].getBoundingClientRect().width,tiles[2].getBoundingClientRect().width,
          tiles[0].parentElement.getBoundingClientRect().width,
        ]);
        assert.ok(dimensions[0]<dimensions[2]&&Math.abs(dimensions[1]-dimensions[2])<1,
          'the third collection fills the second row in the two-column layout');
      }
      assert.equal(await dots.getByRole('button').count(),6);
      await hero.getByRole('button',{name:'Play',exact:true}).click();
      const now=dots.getByRole('button',{name:'Now playing slide',exact:true});
      await now.waitFor();
      await page.waitForFunction(expected=>document.querySelector('[data-ui="discover-editorial-hero"]')?.dataset.artwork===String(expected),art);
      assert.equal(await dots.getByRole('button').count(),7);
      await player.getByRole('button',{name:'Pause',exact:true}).click();
      await player.getByRole('button',{name:'Play',exact:true}).waitFor();
      assert.equal(await hero.getAttribute('data-playback-paused'),'true');
      const checkGeometry=async()=>{
        const geometry=await hero.evaluate((node,wide)=>{
          const frame=node.getBoundingClientRect();
          const controls=[...node.querySelectorAll('.oto-discover-feature-dots button')].map(button=>button.getBoundingClientRect());
          const actions=[...node.querySelectorAll('.oto-discover-hero-actions button')].map(button=>button.getBoundingClientRect());
          const cover=node.querySelector('.oto-discover-playing-cover')?.getBoundingClientRect();
          const areas=[...controls,...actions,...(cover?[cover]:[])];
          const within=areas.every(box=>box.left>=frame.left-.5&&box.right<=frame.right+.5&&box.top>=frame.top-.5&&box.bottom<=frame.bottom+.5);
          const collision=(a,b)=>a.left<b.right-.5&&a.right>b.left+.5&&a.top<b.bottom-.5&&a.bottom>b.top+.5;
          const workspace=node.closest('[data-page="music"]');
          const headerBottom=workspace.querySelector('.oto-topbar[data-discover-available]').getBoundingClientRect().bottom;
          return {buttons:controls.length,viewport:frame.left>=-.5&&frame.right<=document.documentElement.clientWidth+.5,
            within,separate:areas.every((box,i)=>areas.slice(i+1).every(other=>!collision(box,other))),
            headerClear:!wide||!cover||cover.top>=headerBottom+18,
            tilesClear:!wide||workspace.querySelector('.oto-discover-entry').getBoundingClientRect().top>=frame.bottom+11.5};
        },wide);
        assert.deepEqual(geometry,{buttons:7,viewport:true,within:true,separate:true,headerClear:true,tilesClear:true},label);
      };
      await checkGeometry();
      if(wide)assert.equal(await hero.evaluate(node=>node.getBoundingClientRect().height),initialHeight,'short-title playback does not shift the shelf');
      const before=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
      await now.press('ArrowRight');
      assert.equal(await hero.getAttribute('data-spotlight'),'editorial');
      await checkGeometry();
      if(touch)await now.tap();else await now.click();
      assert.equal(await hero.getAttribute('data-spotlight'),'playing');
      await player.getByRole('button',{name:'Play',exact:true}).click();
      await player.getByRole('button',{name:'Pause',exact:true}).waitFor();
      assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length),before);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,label+'.png'),animations:'disabled'});
      console.log('PASS: '+label);
    }catch(error){if(screenshotDir)await page.screenshot({path:join(screenshotDir,label+'-failure.png')}).catch(()=>{});throw error;}
    finally{await page.close();}
  }
}

async function verifyCinematicThemeMaterials({page,music,nav,screenshotDir}) {
  const settings=page.getByRole('dialog',{name:'App settings',exact:true});
  const choose=async(themeName,accentName,theme,accent)=>{
    await music.getByRole('button',{name:'App settings',exact:true}).click();
    await settings.locator('.tsugi-global-palettes').getByRole('button',{name:themeName,exact:true}).click();
    await settings.locator('.tsugi-accent-options').getByRole('button',{name:accentName,exact:true}).click();
    await page.waitForFunction(([theme,accent])=>document.documentElement.dataset.tsugiTheme===theme && document.documentElement.dataset.tsugiAccent===accent,[theme,accent]);
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await settings.waitFor({state:'hidden'});
  };
  const homePill=async(palette)=>{
    await music.getByRole('button',{name:'All media',exact:true}).click();
    const home=page.locator('[data-page="desktop-landing"]');
    const button=home.getByRole('button',{name:'Open Up next',exact:true});
    await button.waitFor();
    await page.mouse.move(1,1);
    const material=await button.evaluate(node=>{
      const css=getComputedStyle(node);
      return [css.backgroundImage,css.backgroundColor,css.borderTopColor,css.boxShadow,css.backdropFilter,css.borderRadius];
    });
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`reference-home-pill-${palette}-${page.viewportSize().width}.png`),animations:'disabled'});
    await home.getByRole('navigation',{name:'Media sections',exact:true}).getByRole('button',{name:'Music',exact:true}).click();
    await music.locator('.oto-discover-entry').waitFor();
    await page.mouse.move(1,1);
    return material;
  };
  const check=async(mode,palette,reference)=>{
    const anime=mode==='anime';
    const entry=music.locator(anime?'.oto-anime-music .discovery':'.oto-discover-entry');
    if(anime) await entry.locator('.discover-tile').last().waitFor();
    else await entry.getByRole('button',{name:'Browse catalogue',exact:true}).waitFor();
    const animeSearch=music.locator('#oto-anime-search');
    if(anime){
      assert.equal(await animeSearch.isVisible(),false,'Anime search is tucked away until needed');
      await music.getByRole('button',{name:'Find anime themes',exact:true}).click();
      await animeSearch.waitFor();
    }
    const state=await music.evaluate((root,anime)=>{
      const get=selector=>getComputedStyle(root.querySelector(selector));
      const scope=anime?'.oto-anime-music':'.oto-discover-entry';
      const probe=document.createElement('span');root.append(probe);
      const resolve=(property,value)=>{probe.style.setProperty(property,value);return getComputedStyle(probe).getPropertyValue(property);};
      const finish=css=>[css.backgroundImage,css.backgroundColor,css.borderTopColor,css.boxShadow,css.backdropFilter,css.borderRadius];
      const box=selector=>root.querySelector(selector).getBoundingClientRect();
      const hub=anime?box(scope):null;
      const values={
        tiles:[...root.querySelectorAll(`${scope} .discover-tile`)].map(node=>{
          const surface=getComputedStyle(node),icon=getComputedStyle(node.querySelector('.tile-icon'));
          return {tone:node.dataset.tone,finish:finish(surface),material:surface.backgroundImage,frost:surface.backdropFilter,
            label:getComputedStyle(node.querySelector('strong')).color,icon:icon.color,iconFill:icon.backgroundColor,
            iconBorder:icon.borderInlineStartWidth,divider:surface.borderInlineStartWidth,caption:getComputedStyle(node.querySelector('small')).color};
        }),
        shortcuts:anime?[]:[...root.querySelectorAll('.oto-discover-top-actions button,.oto-discover-hero-actions .oto-discover-secondary')]
          .map(node=>finish(getComputedStyle(node))),
        ink:resolve('color','var(--tsugi-ink)'),muted:resolve('color','var(--tsugi-muted)'),
        panel:resolve('background-color','var(--tsugi-panel)'),
        glass:resolve('background-color','color-mix(in srgb,var(--tsugi-panel) 84%,transparent)'),
        actualGlass:anime?get('.oto-anime-music .tabs').backgroundColor:null,
        primary:get(anime?'.oto-anime-music .feature-primary':'.oto-discover-primary').backgroundColor,
        primaryText:get(anime?'.oto-anime-music .feature-primary':'.oto-discover-primary').color,
        primaryGradient:get(anime?'.oto-anime-music .feature-primary':'.oto-discover-primary').backgroundImage,
        primaryRadius:get(anime?'.oto-anime-music .feature-primary':'.oto-discover-primary').borderRadius,
        accentSolid:resolve('background-color','var(--tsugi-accent-solid,var(--tsugi-accent))'),
        onAccent:resolve('color','var(--tsugi-on-accent-solid,var(--tsugi-on-accent))'),
        silkRim:resolve('border-top-color','color-mix(in srgb,var(--tsugi-accent) 42%,transparent)'),
        desk:anime?get('.oto-anime-music .deck').backgroundColor:null,
        gutters:anime?['.feature-inner .feature-copy','.discovery .discovery-grid','#oto-anime-workspace .searchbar']
          .map(selector=>box(`${scope} ${selector}`).left-hub.left):null,
        rightGutter:anime?hub.right-box(`${scope} .discovery .discovery-grid`).right:null,
        divider:anime?getComputedStyle(root.querySelector(`${scope} .searchbar`),'::after').backgroundImage:null,
        selectionRim:anime?(()=>{
          const line=get('.ledger .tsugi-selection-glide');
          return [line.borderWidth,line.borderStyle,line.borderColor];
        })():null,
        accent:resolve('color','var(--tsugi-accent)'),
      };
      probe.remove();return values;
    },anime);
    assert.equal(state.tiles.length,anime?4:0,`${mode}: only Anime Music keeps its category tiles`);
    if(anime){
      assert.deepEqual(state.tiles.map(tile=>tile.tone),['violet','coral','gold','teal']);
      assert.deepEqual(state.tiles.map(tile=>tile.material),[
        'linear-gradient(117deg, rgb(34, 33, 73), rgb(76, 54, 90))',
        'linear-gradient(117deg, rgb(62, 37, 36), rgb(113, 60, 54))',
        'linear-gradient(117deg, rgb(51, 40, 33), rgb(106, 75, 41))',
        'linear-gradient(117deg, rgb(23, 41, 55), rgb(39, 77, 81))',
      ],'Anime Music retains its four approved category fills');
      assert.deepEqual(state.tiles.map(tile=>tile.icon),['rgb(213, 185, 244)','rgb(255, 210, 189)','rgb(250, 220, 158)','rgb(178, 226, 233)']);
      assert.ok(state.tiles.every(tile=>tile.label==='rgb(255, 251, 246)'&&tile.frost==='none'));
    }
    if(!anime){
      assert.equal(state.shortcuts.length,1);
      for(const finish of state.shortcuts)assert.deepEqual(finish,reference,'the secondary hero action matches the Home pill');
    }
    if(anime)assert.equal(state.actualGlass,state.glass,`${mode}: sliding pill uses palette glass`);
    assert.equal(state.primary,state.accentSolid,`${mode}: hero action uses the approved theme-accent Silk fill`);
    assert.equal(state.primaryText,state.onAccent,`${mode}: hero action uses the matching readable foreground`);
    assert.match(state.primaryGradient,/linear-gradient/);
    assert.equal(state.primaryRadius,'11px',`${mode}: hero action uses the shared Silk radius`);
    if(anime){
      assert.equal(state.desk,state.panel,'Anime Music Listening Desk uses the active panel, not prototype brown');
      assert.ok(state.gutters.every(gutter=>gutter>=14&&gutter<=61),'Anime Music spans the workspace with only the normal inset, including at 2560px');
      assert.ok(Math.abs(state.gutters[0]-state.rightGutter)<1,'anime hero and discovery share aligned left and right insets');
      assert.equal(state.divider,'none','the outlined Anime Music search field does not add a second decorative rule');
      assert.deepEqual(state.selectionRim,['1px','solid',state.silkRim],'filter selection uses a single subtle theme-accent rim');
    }
    if(anime)await animeSearch.getByRole('searchbox').press('Escape');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,`music-${mode}-${palette}-${(page.viewportSize()).width}.png`),animations:'disabled'});
    return anime?state.tiles[0].material:JSON.stringify(state.shortcuts[0]);
  };
  const initial=await check('discover','default',await homePill('default'));
  let animeMaterial;
  for(const [themeName,accentName,theme,accent,width] of [['Deep Tide','Mint','deep-tide','mint',2560],['Ink','Royal blue','aio-dark','blue',760]]) {
    await choose(themeName,accentName,theme,accent);
    await page.setViewportSize({width,height:940});
    const tinted=await check('discover',theme,await homePill(theme));
    assert.notEqual(tinted,initial,`${theme}: changing palette changes the shared shortcuts`);
    await nav.getByRole('button',{name:'Anime Music',exact:true}).click();
    const categoryMaterial=await check('anime',theme);
    if(animeMaterial)assert.equal(categoryMaterial,animeMaterial,'changing the palette does not strip category colors');
    animeMaterial=categoryMaterial;
    await nav.getByRole('button',{name:'Discover',exact:true}).click();
    await page.setViewportSize({width:1440,height:940});
  }
  await choose('Default','Coral','sumi','coral');
}
