// The regular Books landing and the approved Manga landing use the same
// full-bleed geometry even before a selected cover resolves or after failure.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assertPendingReaderArt } from './reader-resume-browser.mjs';

const longTitle='A. Example Author - Volume 01 - The collected stories of a very long winter and the journey beyond the northern mountains';
const readyCover='https://covers.openlibrary.org/b/id/91501-M.jpg?default=false';
const badCover='https://covers.openlibrary.org/b/id/91502-M.jpg?default=false';
const jacket='<svg xmlns="http://www.w3.org/2000/svg" width="300" height="450" viewBox="0 0 300 450"><rect width="300" height="450" fill="#59384a"/><circle cx="224" cy="127" r="52" fill="#d2a181"/><path d="M0 335 117 204 300 359V450H0" fill="#2c2533"/><path d="M0 384 181 256 300 363V450H0" fill="#85586a"/><text x="30" y="58" font-family="serif" font-size="29" fill="#f3e5d6">The reading</text><text x="30" y="92" font-family="serif" font-size="29" fill="#f3e5d6">room</text><text x="31" y="418" font-family="sans-serif" font-size="13" fill="#f3e5d6">BOOK FIXTURE</text></svg>';

export async function verifyBooksHeroBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20000);
  const errors=[],external=[];
  page.on('pageerror',error=>errors.push(error.message));
  let releaseCover,notifyCover;
  const gate=new Promise(resolve=>{releaseCover=resolve;});
  const started=new Promise(resolve=>{notifyCover=resolve;});
  const widths=[2560,2048,440];
  const setWidth=async width=>{
    const height=width===2560?1440:width===2048?1124:850;
    await page.setViewportSize({width,height});
    await page.mouse.move(width-2,height-2);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    await page.getByRole('tooltip').waitFor({state:'hidden',timeout:8000});
  };
  const measure=hero=>hero.evaluate(node=>{
    const area=node.closest('.tsugi-reading-content'), surface=area.getBoundingClientRect(), box=node.getBoundingClientRect();
    const header=node.querySelector('.tsugi-reading-hero-header'), heading=header.querySelector('h1'), copy=node.querySelector('.tsugi-spotlight-copy');
    const art=node.querySelector(':scope > .tsugi-spotlight-backdrop'), backdrop=art.getBoundingClientRect(), mainTitle=copy.querySelector('h2');
    const windowStrip=node.closest('.yomi-workspace').querySelector('.tsugi-workspace-titlebar')?.getBoundingClientRect();
    const search=header.querySelector('.tsugi-reading-global'), settings=header.querySelector('.tsugi-books-header-tools > button');
    const button=copy.querySelector('button').getBoundingClientRect();
    const material=search&&getComputedStyle(search), cover=node.querySelector('.tsugi-spotlight-source-cover')?.getBoundingClientRect();
    return {
      left:box.left-surface.left,right:surface.right-box.right,top:backdrop.top,
      height:parseFloat(getComputedStyle(node).minHeight),
      headerTop:header.getBoundingClientRect().top,headingLeft:heading.getBoundingClientRect().left-surface.left,
      copyLeft:copy.getBoundingClientRect().left-surface.left,copyTitleFont:getComputedStyle(mainTitle).fontFamily,titleLineHeight:getComputedStyle(mainTitle).lineHeight,
      chrome:windowStrip?.bottom??0,overflow:area.scrollWidth-area.clientWidth,
      search:search?.getBoundingClientRect().toJSON(),settings:settings?.getBoundingClientRect().toJSON(),action:button.toJSON(),
      rightEdge:box.right,leftEdge:box.left,bottom:box.bottom,
      headerBottom:header.getBoundingClientRect().bottom,copyTop:copy.getBoundingClientRect().top,titleTop:mainTitle.getBoundingClientRect().top,coverTop:cover?.top,
      searchMaterial:material&&[material.backgroundColor,material.borderTopColor,material.backdropFilter],
    };
  });
  const manga=page.locator('[data-page="read"]'),books=page.locator('[data-page="books"]');
  const hero=books.locator('[data-read-hero="books"]'),backdrop=hero.locator('[data-ui="book-spotlight-backdrop"]');
  const search=hero.getByRole('textbox',{name:'Search books',exact:true});
  const settings=hero.getByRole('button',{name:'Reading settings',exact:true});
  const reference=new Map();
  try {
    if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
    // This verifier exercises the existing grid-card workflow; the dedicated
    // carousel verifier exercises the new default, layout switch and persistence.
    await page.addInitScript(()=>{if(window.top===window)localStorage.setItem('tsugi-book-shelf-layout-v1','grid');});
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${(function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"read"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      window.__readerFixture.installed=true;
      window.__bookHeroFrames=[];
      const sample=()=>{
        const screen=document.querySelector('[data-page="books"][data-read-view="books"]');
        if(screen?.getClientRects().length){
          const hero=screen.querySelector('[data-ui="landscape-spotlight"]');
          if(hero){
            const art=hero.querySelector('.tsugi-spotlight-backdrop');
            const style=getComputedStyle(hero), bounds=screen.querySelector('.tsugi-reading-content').getBoundingClientRect(), a=art?.getBoundingClientRect();
            const sample=[hero.dataset.readHero,style.borderTopWidth,style.borderTopLeftRadius,style.overflow,!!hero.querySelector('.tsugi-reading-hero-header'),a?Math.round(a.top-bounds.top):null,a?Math.round(a.left-bounds.left):null,a?Math.round(bounds.right-a.right):null];
            const samples=window.__bookHeroFrames;
            if(samples.length<1200&&JSON.stringify(samples.at(-1))!==JSON.stringify(sample))samples.push(sample);
          }
        }
        requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    }).toString()})();`});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/'))return route.continue();
      external.push(url);
      return route.abort();
    });
    await page.route(readyCover,async route=>{notifyCover();await gate;return route.fulfill({contentType:'image/svg+xml',body:jacket});});
    await page.route(badCover,route=>route.fulfill({status:404,body:'Cover not available'}));
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const mangaHero=manga.locator('[data-read-hero="library"]');
    await mangaHero.waitFor();
    for(const width of widths){
      await setWidth(width);
      reference.set(width,await measure(mangaHero));
    }
    await setWidth(2560);
    await manga.getByRole('button',{name:'Books',exact:true}).click();
    await hero.getByRole('heading',{name:'Your Library.',exact:true}).waitFor();
    await books.getByText('Your library is empty',{exact:true}).waitFor();
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);
      const current=await measure(hero),target=reference.get(width);
      assert.equal(current.height,target.height,'same minimum hero height as Manga');
      assert.equal(current.headerTop,target.headerTop,'Books header clears titlebar just like Manga');
      assert.equal(current.headingLeft,target.headingLeft,'Books heading shares Manga gutter');
      assert.equal(current.copyLeft,target.copyLeft,'Books content shares Manga gutter');
      assert.equal(current.copyTitleFont,target.copyTitleFont,'Books uses Manga headline typography');
      assert.ok(current.headerTop>=current.chrome+10&&current.overflow<=1&&current.search.width>=100&&current.settings.height>=44,
        'header and workspace fit '+JSON.stringify(current));
      assert.ok(current.search.left>=current.leftEdge-1&&current.search.right<=current.rightEdge+1&&current.settings.right<=current.rightEdge+1);
      if(width>=2048){
        const gap=current.settings.left-current.search.right;
        assert.ok(Math.abs(current.search.top-current.settings.top)<=1&&Math.abs(current.search.height-current.settings.height)<=1&&
          Math.abs(current.search.width-350)<=1&&gap>=8&&gap<=16&&Math.abs(current.search.top-current.headerTop)<=1,
          'wide Books header keeps its 350px search and settings on one 48px row: '+JSON.stringify(current));
      }
      assert.ok(target.search&&target.settings,'Manga must expose the same actual header controls');
      assert.ok(Math.abs(current.search.width-target.search.width)<=1&&Math.abs(current.search.height-target.search.height)<=1&&
        Math.abs(current.settings.height-target.settings.height)<=1,'Manga and Books use the same search and button geometry');
      assert.deepEqual(current.searchMaterial,target.searchMaterial,'Manga and Books use the same matte search material');
      assert.ok(current.action.height>=44&&Math.abs(current.action.left-current.leftEdge)<1,'Books import aligns with the hero copy edge');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-empty-'+width+'.png'),animations:'disabled'});
    }
    assert.equal(await backdrop.locator('img').count(),0,'empty local library never requests unrelated artwork');
    await settings.press('Enter');
    await books.getByRole('heading',{name:'Book reading defaults'}).waitFor();
    await page.keyboard.press('Escape');
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Reading settings'&&document.activeElement.closest('[data-read-hero="books"]'));
    await setWidth(2560);
    await books.getByRole('button',{name:'Manga',exact:true}).click();
    await mangaHero.waitFor();
    await page.evaluate(async(longTitle)=>{
      const db=await new Promise((resolve,reject)=>{
        const request=indexedDB.open('tsugi-local-books-v1',1);
        request.onsuccess=()=>resolve(request.result);request.onerror=()=>reject(request.error);
      });
      try{
        const tx=db.transaction('books','readwrite'), store=tx.objectStore('books');
        for(const [index,title,coverId] of [[1,longTitle,91501],[2,'Unillustrated edition',91502]]){
          const id=String(index).padStart(32,'0');
          store.put({id,name:title+'.pdf',title,format:'pdf',size:128,addedAt:4-index,
            lastReadAt:4-index,position:1,fraction:.4,
            metadata:{source:'openlibrary',workId:'OL'+coverId+'W',title,authors:['Book fixture'],coverId}});
        }
        await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
      }finally{db.close();}
    },longTitle);
    await manga.getByRole('button',{name:'Books',exact:true}).click();
    // Refresh also handles an already mounted Books surface on desktop.
    await books.getByRole('button',{name:'Refresh library',exact:true}).click();
    await hero.getByRole('heading',{name:longTitle,exact:true}).waitFor();
    await started;
    await backdrop.locator('img').waitFor();
    assert.equal(await backdrop.getAttribute('data-artwork-kind'),'fallback');
    assert.equal(await backdrop.locator('img').evaluate(img=>getComputedStyle(img).opacity),'0');
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-before-art-'+width+'.png'),animations:'disabled'});
    }
    const before=await measure(hero);
    releaseCover();
    await hero.locator('[data-ui="book-spotlight-backdrop"][data-artwork-kind="cover"]').waitFor();
    await hero.locator('.tsugi-spotlight-source-cover img').waitFor();
    const after=await measure(hero);
    assert.deepEqual([after.left,after.right,after.top,after.headerTop,after.copyLeft],[before.left,before.right,before.top,before.headerTop,before.copyLeft],'late artwork never changes hero geometry');
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);
      const background=backdrop.locator('img'),cover=hero.locator('.tsugi-spotlight-source-cover img');
      assert.deepEqual(await background.evaluate(img=>[getComputedStyle(img).filter,getComputedStyle(img).scale,getComputedStyle(img).opacity]),
        ['brightness(0.75) blur(4px)','1.04','1'],'Books reuses Manga’s soft cover projection');
      assert.equal(await cover.evaluate(img=>getComputedStyle(img).filter),'none','the physical jacket remains sharp');
      assert.equal(await cover.evaluate(img=>img.currentSrc),await background.evaluate(img=>img.currentSrc));
      const current=await measure(hero);
      assert.ok(current.overflow<=1&&current.search.width>=100&&current.action.height>=44,'loaded cover and controls fit');
      assert.ok(current.copyTop>=current.headerBottom+8&&current.titleTop>=current.copyTop&&current.coverTop>=current.headerBottom+8&&current.action.bottom<=current.bottom,
        'the complete long filename, cover and primary action stay below the header and within the hero: '+JSON.stringify(current));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-ready-'+width+'.png'),animations:'disabled'});
    }
    await search.fill('not on the shelf');
    await books.getByText('No books match your filters.',{exact:true}).waitFor();
    await search.fill('');
    await hero.getByRole('button',{name:'Next featured title',exact:true}).press('Enter');
    await hero.getByRole('heading',{name:'Unillustrated edition',exact:true}).waitFor();
    await backdrop.locator('img').waitFor({state:'detached'});
    assert.equal(await backdrop.getAttribute('data-artwork-kind'),'fallback');
    assert.equal(await hero.locator('.tsugi-spotlight-source-cover img').count(),0,'failed cover never retains previous title’s artwork');
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-failed-art-'+width+'.png'),animations:'disabled'});
    }
    // The retired Custard key now selects Dead black. The app still allows a
    // real bright imported Studio palette, so exercise that exact appearance
    // path rather than inventing a built-in light-theme preference.
    await page.evaluate(()=>{
      localStorage.setItem('tsugi-desktop-player-stage-v1',JSON.stringify({id:'imported', imported:{
        schemaVersion:4,formFactor:'desktop',background:{type:'solidColor',color:{hue:.1,saturation:.025,brightness:.96,alpha:1}},
        layers:[{id:'seek',kind:'progressBar',visible:true,transform:{x:.5,y:.7,width:.8,height:.02}}],
      }}));
      localStorage.setItem('tsugi-global-import-colors-v1','true');
      window.dispatchEvent(new Event('tsugi-eclipse-appearance-change'));
    });
    await page.waitForFunction(()=>document.documentElement.dataset.tsugiEclipse==='on');
    const lightContrast=async()=>{
      const colors=await hero.locator('.tsugi-spotlight-copy').evaluate(node=>{
        const color=getComputedStyle(document.documentElement).getPropertyValue('--tsugi-canvas');
        return {canvas:color,text:[...node.querySelectorAll('h2,p')].map(el=>getComputedStyle(el).color)};
      });
      const luminosity=value=>{
        const rgb=value.match(/\d+(?:\.\d+)?/g).slice(0,3).map(Number);
        return rgb.map(channel=>channel/255).map(channel=>channel<=.04045?channel/12.92:((channel+.055)/1.055)**2.4)
          .reduce((sum,channel,index)=>sum+channel*[.2126,.7152,.0722][index],0);
      };
      const canvas=luminosity(colors.canvas);
      assert.ok(canvas>.8,'real bright imported canvas');
      assert.ok(colors.text.every(color=>(canvas+.05)/(luminosity(color)+.05)>=4.5),'imported canvas text is readable: '+JSON.stringify(colors));
    };
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);await lightContrast();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-light-fallback-'+width+'.png'),animations:'disabled'});
    }
    await hero.getByRole('button',{name:'Next featured title',exact:true}).press('Enter');
    await hero.getByRole('heading',{name:longTitle,exact:true}).waitFor();
    await hero.locator('[data-ui="book-spotlight-backdrop"][data-artwork-kind="cover"]').waitFor();
    for(const width of widths){
      await setWidth(width);await assertPendingReaderArt(backdrop,width);await lightContrast();
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-hero-light-ready-'+width+'.png'),animations:'disabled'});
    }
    const samples=await page.evaluate(()=>window.__bookHeroFrames);
    assert.ok(samples.length>0&&samples.every(sample=>JSON.stringify(sample)===JSON.stringify(['books','0px','0px','visible',true,0,0,0])),
      'every sampled Books hero frame uses the stable shared layout: '+JSON.stringify(samples));
    assert.deepEqual(errors,[]);
    const unsolicited=external.filter(url=>url.includes('openlibrary.org/search.json'));
    assert.deepEqual(unsolicited,[],'no automatic metadata searches or filename disclosure');
    // Restore the default dark theme for the context and cover evidence.
    await page.evaluate(()=>{
      localStorage.setItem('tsugi-global-import-colors-v1','false');
      window.dispatchEvent(new Event('tsugi-eclipse-appearance-change'));
    });
    await page.waitForFunction(()=>document.documentElement.dataset.tsugiEclipse!=='on');
    await page.route('https://openlibrary.org/search.json?*',route=>{
      assert.equal(new URL(route.request().url()).searchParams.get('q'),'A selected book');
      return route.fulfill({json:{docs:[{key:'/works/OL91501W',title:'A selected book',author_name:['Original fixture'],cover_i:91501}]},headers:{'access-control-allow-origin':'*'}});
    });
    await page.route('https://openlibrary.org/works/OL91501W.json',route=>route.fulfill({json:{key:'/works/OL91501W',description:'Selected catalogue description.'},headers:{'access-control-allow-origin':'*'}}));
    const card=books.locator('.tsugi-manga-card').filter({hasText:longTitle});
    await setWidth(2048);
    await card.click({button:'right'});
    let menu=page.getByRole('menu');
    for(const label of ['Resume reading','Book details','Find cover and metadata','Choose local cover','Remove from library'])await menu.getByRole('menuitem',{name:label,exact:true}).waitFor();
    const supportsDiscord=await page.evaluate(()=>!!window.aiostreamsApp?.stremioAddons);
    assert.equal(await menu.getByRole('menuitem',{name:'Share to Discord',exact:true}).count(),supportsDiscord?1:0,'legacy webhook sharing remains edition/capability-gated');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-context-menu-2048.png'),animations:'disabled'});
    await menu.getByRole('menuitem',{name:'Find cover and metadata',exact:true}).click();
    const details=books.locator('.book-detail-page'),lookup=details.locator('.book-detail-lookup');
    await lookup.locator('input').waitFor();
    assert.equal(await lookup.getAttribute('open'),'');
    await lookup.locator('input').fill('A selected book');
    await lookup.getByRole('button',{name:'Find metadata',exact:true}).click();
    await lookup.getByRole('button',{name:'Use metadata',exact:true}).click();
    await details.getByRole('heading',{name:'A selected book',exact:true}).waitFor();
    await details.getByText('Selected catalogue description.',{exact:true}).waitFor();
    const storage=async()=>await page.evaluate(async()=>{
      const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('tsugi-local-books-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
      try{return await new Promise((resolve,reject)=>{const r=db.transaction('books').objectStore('books').get('1'.padStart(32,'0'));r.onsuccess=()=>{const {name,title,position,fraction,metadata,customCover}=r.result;resolve({name,title,position,fraction,metadata,custom:customCover?.type??null});};r.onerror=()=>reject(r.error);});}finally{db.close();}
    });
    let persisted=await storage();
    assert.equal(persisted.title,longTitle);assert.equal(persisted.position,1);assert.equal(persisted.fraction,.4);
    assert.equal(persisted.metadata.title,'A selected book');
    const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=160;canvas.height=240;const ctx=canvas.getContext('2d');ctx.fillStyle='#755544';ctx.fillRect(0,0,160,240);return canvas.toDataURL('image/png').split(',')[1];});
    const chooser=page.waitForEvent('filechooser');
    await details.getByRole('button',{name:'Choose local cover',exact:true}).click();
    await (await chooser).setFiles({name:'cover.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await details.locator('.book-detail-plate [data-cover-origin=custom]').waitFor();
    persisted=await storage();assert.equal(persisted.custom,'image/jpeg');assert.equal(persisted.title,longTitle);assert.equal(persisted.fraction,.4);
    for(const width of widths){await setWidth(width);if(screenshotDir)await page.screenshot({path:join(screenshotDir,'books-cover-selected-'+width+'.png'),animations:'disabled'});}
    await details.getByRole('button',{name:'Back',exact:true}).click();
    await hero.getByRole('heading',{name:'A selected book',exact:true}).waitFor();
    await hero.locator('.tsugi-spotlight-source-cover [data-cover-origin=custom]').waitFor();
    const changedCard=books.locator('.tsugi-manga-card').filter({hasText:'A selected book'});
    await changedCard.click({button:'right'});
    menu=page.getByRole('menu');
    await menu.getByRole('menuitem',{name:'Remove custom cover',exact:true}).click();
    await hero.locator('.tsugi-spotlight-source-cover [data-cover-origin=metadata]').waitFor();
    persisted=await storage();assert.equal(persisted.custom,null);assert.equal(persisted.fraction,.4);assert.equal(persisted.metadata.title,'A selected book');

    console.log('PASS: Books shares Manga header, gutter, typography, and full-bleed hero geometry at 2560/440 before data, while artwork is held, after decode, and after cover failure; bright imported appearance has readable text; search and settings keyboard behavior retained.');
  }finally{releaseCover();await page.close();}
}
