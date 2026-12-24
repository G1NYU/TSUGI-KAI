import assert from 'node:assert/strict';
import { join } from 'node:path';

const fixtureOrigin = 'http://aiostreams.localhost';
const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
const art = 'https://artwork.fixture.invalid/library-fixture-art.svg';
const playlist = { id:'layout-collection', name:'Library geometry', tracks:[
  { id: 'abcdefghijk', sourceId: yt, title: 'Geometry track', artist:'North Star', album:'Night Signal', artworkURL:art },
  ...Array.from({ length:12 }, (_,i) => ({
    id: 'fixture' + String(1000+i), sourceId:yt, title:'Track ' + (i+1), artist:'Artist ' + String(i+1).padStart(2,'0'), album:'Night Signal', artworkURL:art,
  })),
]};
const following = [{ sourceId:yt, artistId:'UCfixtureNav', title:'Next Artist' }];
const near = (a,b,px=2)=>Math.abs(a-b)<=px;
const right = a=>a.x+a.width;
const centerY = a=>a.y+a.height/2;
function inside(child,parent) {
  return child.x>=parent.x-1&&right(child)<=right(parent)+1&&child.y>=parent.y-1&&child.y+child.height<=parent.y+parent.height+1;
}

export async function verifyMusicLibraryLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', err=>errors.push(err.message));
  try {
    await page.addInitScript({ content:`(${installDesktopFixture.toString()})();Object.defineProperty(window,'showDirectoryPicker',{configurable:true,value:()=>{window.__folderPickerCalls=(window.__folderPickerCalls??0)+1;return Promise.reject(new DOMException('Cancel fixture','AbortError'));}});localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'}]));localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify(${JSON.stringify([playlist])}));localStorage.setItem('tsugi-followed-music-artists-v1',JSON.stringify(${JSON.stringify(following)}));` });
    await page.route('**/*', async route=>{
      const url = route.request().url();
      if(url===art) return route.fulfill({ contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="420" height="420" viewBox="0 0 42 42"><rect width="42" height="42" fill="#24354c"/><circle cx="24" cy="21" r="13" fill="#d58e61"/><path d="M0 33l20-13 22 17v5H0Z" fill="#427584"/></svg>' });
      if(!url.startsWith(fixtureOrigin+'/')) return route.abort();
      const response=await route.fetch({ url:origin+url.slice(fixtureOrigin.length) });
      return route.fulfill({ response });
    });
    await page.goto(fixtureOrigin, { waitUntil:'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name:'Music sections' });
    const library = music.locator('[data-ui="tsugi-library"]');
    await sections.getByRole('button', { name:'Library', exact:true }).click();
    const inspector = library.locator('.tsugi-library-inspector');
    const panels = inspector.locator('.tsugi-dashboard-panel');
    const manage = library.getByRole('button', { name:'Manage music sources', exact:true });
    const remember = library.getByRole('button', { name:'Remember music folder', exact:true });
    const folderHead = library.locator('.tsugi-library-folder-header');
    await manage.waitFor();
    const savedListCount=library.getByRole('button',{name:'Library geometry 13',exact:true}).locator('[data-count-badge]');
    await savedListCount.waitFor();
    for(const width of [2048,480]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      const badge=await savedListCount.evaluate(el=>{
        // The row may still be easing after hover/focus. Measure the badge's
        // actual layout box, independent of the enclosing button's scale.
        const {offsetHeight:height,offsetWidth:width}=el;
        const style=getComputedStyle(el);
        const contents = new Range();
        contents.selectNodeContents(el);
        const outer = el.getBoundingClientRect(), ink = contents.getBoundingClientRect();
        // Font metrics are not ink boundaries; the 1px inward bias centers the numeral ink.
        return {height,width,round:style.borderRadius,number:el.textContent,
          horizontalBias:Math.abs(ink.left+ink.width/2-(outer.left+outer.width/2)),
          verticalBias:ink.top+ink.height/2-(outer.top+outer.height/2),
          leadingInset:style.paddingBlockStart};
      });
      const { horizontalBias, verticalBias, ...geometry } = badge;
      assert.deepEqual(geometry,{height:22,width:22,round:'11px',number:'13',leadingInset:'2px'},
        'Saved playlist keeps the shared compact count outline and numeral inset at '+width);
      assert.ok(horizontalBias<0.6 && verticalBias>0 && verticalBias<2,
        'Count stays horizontally centred, with its numeral baseline optically corrected at '+width);

    }
    await page.setViewportSize({width:1440,height:900});
    assert.equal(await library.getByRole('textbox',{name:'Find tracks',exact:true}).count(),0,'Overview must not duplicate global search');
    const searchTrigger=library.getByRole('button',{name:'Search library',exact:true});
    const librarySearch=library.getByRole('dialog',{name:'Search music library',exact:true});
    await searchTrigger.focus();
    await page.keyboard.press('Enter');
    await librarySearch.waitFor();
    const input=librarySearch.getByRole('searchbox',{name:'Search saved music',exact:true});
    assert.ok(await input.evaluate(node=>document.activeElement===node),'Library search autofocuses');
    if(await page.locator('html').getAttribute('data-edition')==='kai'){
      const material=await input.evaluate(node=>{const style=getComputedStyle(node.parentElement),shell=getComputedStyle(node.closest('dialog'));return {fill:style.backgroundColor,rim:style.borderTopColor,blur:style.backdropFilter,shellFill:shell.backgroundColor,shellBlur:shell.backdropFilter,ghost:!!node.parentElement.querySelector('.tsugi-spotlight-placeholder')};});
      assert.deepEqual(material,{fill:'rgba(255, 255, 255, 0.03)',rim:'rgba(255, 255, 255, 0.05)',blur:'none',shellFill:'rgba(14, 14, 18, 0.55)',shellBlur:'blur(24px) saturate(1.8)',ghost:true});
      await input.fill('Temporary');await librarySearch.getByRole('button',{name:'Clear search',exact:true}).click();
      assert.equal(await input.inputValue(),'');assert.ok(await input.evaluate(node=>document.activeElement===node));
      console.log('Kai Music Library glass and exact shared Spotlight clear',JSON.stringify(material));
    }

    await page.setViewportSize({width:2560,height:1440});
    const fieldGeometry=await librarySearch.evaluate(modal=>{
      const wrap=modal.querySelector('.tsugi-library-search-controls');
      const field=wrap.querySelector('.tsugi-spotlight-field').getBoundingClientRect();
      const close=wrap.querySelector('.tsugi-spotlight-close').getBoundingClientRect();
      return {field:field.width,gap:close.left-field.right,centerDiff:Math.abs(close.top+close.height/2-field.top-field.height/2),row:wrap.clientWidth};
    });
    assert.ok(fieldGeometry.field>fieldGeometry.row-60&&fieldGeometry.gap>=6&&fieldGeometry.gap<=12&&fieldGeometry.centerDiff<=1,'Spotlight field fills row up to close button: '+JSON.stringify(fieldGeometry));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-music-library-idle-2560.png'),animations:'disabled'});
    await input.fill('NoRtH sIgNaL');
    const track=librarySearch.getByRole('button',{name:/Geometry track/});
    await track.waitFor();
    assert.equal(await librarySearch.getByRole('region',{name:'Tracks',exact:true}).getByRole('button').count(),1);
    await page.keyboard.press('ArrowDown');
    assert.ok(await track.evaluate(node=>document.activeElement===node),'ArrowDown moves into saved track results');
    await page.keyboard.press('ArrowUp');
    await input.fill('nothing in this library');
    await librarySearch.getByText('No saved music matched.',{exact:true}).waitFor();
    await input.fill('Library geometry');
    const list=librarySearch.getByRole('button',{name:/Library geometry/});
    await list.waitFor();
    await page.setViewportSize({width:390,height:800});
    assert.ok(await librarySearch.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'Music library search fits compact desktop width');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'spotlight-music-library-results-390.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await librarySearch.waitFor({state:'detached'});
    assert.ok(await searchTrigger.evaluate(node=>document.activeElement===node),'Closing search restores focus to its entry');
    await page.setViewportSize({width:1440,height:900});
    await searchTrigger.click();
    await input.fill('Library geometry');
    await list.waitFor();
    await input.press('ArrowDown');
    await page.keyboard.press('Enter');
    await librarySearch.waitFor({state:'detached'});
    await library.locator('[data-library-view="layout-collection"]').waitFor();
    await library.getByRole('button',{name:'Overview',exact:true}).click();
    await remember.waitFor();
    const playlistName = library.getByRole('textbox',{name:'Playlist name',exact:true});
    const startPlaylist = library.getByRole('button',{name:'New playlist',exact:true});
    for (const width of [2048,480]) {
      await page.setViewportSize({width,height:width===2048?1124:900});
      await startPlaylist.focus();
      await startPlaylist.press('Enter');
      await playlistName.scrollIntoViewIfNeeded();
      const ring=await playlistName.evaluate(input=>{
        const style=getComputedStyle(input), rect=input.getBoundingClientRect();
        const clip=input.closest('.tsugi-library-sidebar');
        return {focused:document.activeElement===input && input.matches(':focus-visible'),
          width:parseFloat(style.outlineWidth),offset:parseFloat(style.outlineOffset),
          visible:style.outlineStyle!=='none',
          leftClearance:rect.left-clip.getBoundingClientRect().left,
          clippedBy:getComputedStyle(clip).overflowX};
      });
      assert.ok(ring.focused && ring.visible && ring.width>=2,'Playlist entry retains visible keyboard focus');
      if (screenshotDir) await playlistName.locator('..').screenshot({path:join(screenshotDir,'playlist-focus-'+width+'.png')});
      assert.ok(ring.width+ring.offset<=0,`The focus ring stays inside the field at ${width}px: ${JSON.stringify(ring)}`);
    }
    for(const width of [1440,768,480]) {
      await page.setViewportSize({ width, height:900 });
      // The playlist-focus step above can leave the scrolling workspace in
      // motion. Measure all boxes in one frame, after responsive layout has
      // settled, so differences in protocol-call timing aren't geometry bugs.
      const nodes=await Promise.all([panels.nth(0),panels.nth(1),manage,remember,folderHead,library].map(locator=>locator.elementHandle()));
      const [left,rightPanel,button,folder,folderBox,libraryBox]=await page.evaluate(async elements=>{
        await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
        return elements.map(el=>{const r=el.getBoundingClientRect();return {x:r.x,y:r.y,width:r.width,height:r.height};});
      },nodes);
      await Promise.all(nodes.map(node=>node.dispose()));
      assert.ok([left,rightPanel,button,folder,folderBox,libraryBox].every(Boolean));
      assert.ok(inside(button,rightPanel),'Manage stays inside heading/panel '+width);
      assert.ok(inside(folder,folderBox),'Folder stays inside heading '+width);
      assert.ok(inside(left,libraryBox)&&inside(rightPanel,libraryBox),'Panel overflows Library '+width+': '+JSON.stringify({left,rightPanel,libraryBox}));
      assert.ok(button.width<rightPanel.width-16&&folder.width<folderBox.width-16,'Full-width action reverted '+width);
      assert.ok(rightPanel.x>=right(left)-1 || rightPanel.y>=left.y+left.height-1,'Panels overlap '+width);
      if(width===1440) {
        assert.ok(near(left.y,rightPanel.y)&&near(left.width,rightPanel.width)&&rightPanel.x>right(left),'Even two-column panels required');
        const [sourceHeading,folderLabel] = await Promise.all([panels.nth(1).locator('h3').boundingBox(),folderHead.locator('h3').boundingBox()]);
        assert.ok(Math.abs(centerY(sourceHeading)-centerY(button))<=3,'Source action should remain inline');
        assert.ok(Math.abs(centerY(folderLabel)-centerY(folder))<=14,'Folder action should remain inline');
        await inspector.scrollIntoViewIfNeeded();
        if (screenshotDir) await page.screenshot({path:join(screenshotDir,'library-tools-desktop.png')});
      }
      if(width===480) assert.ok(rightPanel.y>=left.y+left.height,'Compact inspector should stack');
    }
    await page.setViewportSize({ width:1440,height:900 });
    await remember.click();
    assert.equal(await page.evaluate(()=>window.__folderPickerCalls),1,'Existing folder picker handler not called');
    await manage.focus();
    await page.keyboard.press('Enter');
    const dialog = music.getByRole('dialog',{ name:'Music sources', exact:true });
    await dialog.waitFor();
    await dialog.getByRole('button',{ name:'Close', exact:true }).click();
    await dialog.waitFor({state:'detached'});
    await sections.getByRole('button',{ name:'Artists', exact:true }).click();
    const named = library.locator('[data-music-nav-key="library-group:North Star"]');
    const artistImage = named.locator('img');
    await artistImage.waitFor();
    assert.equal(await named.locator('small').textContent(),'1 track','Artist captions use a singular track count when appropriate');
    await page.waitForFunction(()=>document.querySelector('[data-music-nav-key="library-group:North Star"] img')?.naturalWidth>0);
    const followed = library.locator('[data-music-nav-key^="followed-artist:"]');
    assert.equal(await followed.locator('.tsugi-library-artist-avatar span').textContent(),'NA');
    for(const width of [1440,768,480]) {
      await page.setViewportSize({ width,height:900 });
      for(const card of [named,followed]) {
        const portrait=card.locator('.tsugi-library-artist-avatar');
        const [img,cardBox]=await Promise.all([portrait.boundingBox(),card.boundingBox()]);
        assert.ok(near(img.width,img.height)&&img.width<=149&&cardBox.width<=169,'Sparse avatar expanded '+width);
        assert.equal(await portrait.evaluate(node=>getComputedStyle(node).borderRadius),'50%');
        assert.equal(await card.evaluate(node=>getComputedStyle(node).textAlign),'center');
      }
      await followed.scrollIntoViewIfNeeded();
      // The pill is allowed to travel; verify its settled placement before
      // capturing the actual selected tab in the artist layout.
      await page.waitForFunction(()=>{
        const group=document.querySelector('[data-ui="tsugi-library"] [data-ui="beui-navigation"]');
        const active=group?.querySelector('[data-tabs-active=true]');
        const marker=group?.querySelector('[data-tabs-indicator]');
        if(!active||!marker)return false;
        const a=active.getBoundingClientRect(),b=marker.getBoundingClientRect();
        return Math.abs(a.x-b.x)<=.1&&Math.abs(a.y-b.y)<=.1&&Math.abs(a.width-b.width)<=.1&&Math.abs(a.height-b.height)<=.1;
      });
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'library-artists-'+width+'.png')});
    }
    const fullGrid = library.locator('.tsugi-library-main > .tsugi-library-artist-grid');
    let caughtOrphan = false;
    for(const width of [1440,1360,1280,1200,1100,1024,940,860]) {
      await page.setViewportSize({ width, height:900 });
      const { columns, rows } = await fullGrid.evaluate(node=>{
        const columns = getComputedStyle(node).gridTemplateColumns.trim().split(/\s+/u).length;
        const rows = new Map();
        for(const child of node.children) {
          const y = Math.round(child.getBoundingClientRect().top);
          rows.set(y,(rows.get(y)??0)+1);
        }
        return { columns, rows:[...rows.values()] };
      });
      assert.equal(rows.reduce((sum,n)=>sum+n,0),13,'All saved artists must remain visible');
      if(columns>=3 && columns<13 && 13%columns===1) {
        await page.waitForFunction(()=>document.querySelector('.tsugi-library-main > .tsugi-library-artist-grid')?.dataset.balanceFinalRow==='true');
        const finalRows = await fullGrid.evaluate(node=>[...Array.from(node.children).reduce((map,child)=>{
          const y=Math.round(child.getBoundingClientRect().top);
          return map.set(y,(map.get(y)??0)+1);
        },new Map()).values()]);
        assert.deepEqual(finalRows.slice(-2),[columns-1,2], 'A last singleton should become a pair at ' + width);
        caughtOrphan = true;
        await fullGrid.locator(':scope > button').last().scrollIntoViewIfNeeded();
        if (screenshotDir) await page.screenshot({path:join(screenshotDir,'library-artists-balanced.png')});
        break;
      }
    }
    assert.ok(caughtOrphan,'Fixture should exercise a real orphan-width band');
    const filter = library.getByRole('textbox',{name:'Find tracks',exact:true});
    await filter.fill('No match in collection');
    await named.waitFor({state:'detached'});
    await library.getByRole('button',{name:'Clear filters',exact:true}).click();
    await named.waitFor();
    await named.click({button:'right'});
    const actions = page.getByRole('menu', { name:'Actions for North Star' });
    await actions.waitFor();
    await page.keyboard.press('Escape');
    await actions.waitFor({state:'detached'});
    await named.click();
    await library.getByRole('heading', { name:'North Star', exact:true }).waitFor();
    // Artist detail suppresses the sidebar shortcuts, and they stay hidden on a collapsed rail.
    await sections.getByRole('button',{name:'Library',exact:true}).click();
    await library.getByRole('navigation',{name:'Music collection'}).getByRole('button',{name:'Albums',exact:true}).click();
    const album = library.locator('[data-music-nav-key="library-group:Night Signal"] .tsugi-library-cover');
    await album.waitFor();
    assert.notEqual(await album.evaluate(node=>getComputedStyle(node).borderRadius),'50%','Album art must not adopt artist format');
    await sections.getByRole('button',{name:'Library',exact:true}).click();
    await startPlaylist.press('Enter');
    await playlistName.fill('Playlist focus fixture');
    await playlistName.press('Enter');
    await library.getByRole('heading',{name:'Playlist focus fixture',exact:true}).waitFor();
    console.log('PASS: Music Library playlist focus stays inside the field on desktop and compact widths, with keyboard creation preserved.');
    assert.deepEqual(errors,[]);
    console.log('PASS Library layout, compact inline controls, narrow stacking, loaded artwork and fallback, artist/context navigation, album shape, 1440/768/480.');
  } finally { await page.close(); }
}
