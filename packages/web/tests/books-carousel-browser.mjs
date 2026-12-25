import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { pdfFixture } from './ebook-fixtures.mjs';

export async function verifyBooksCarouselBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'no-preference'});
  page.setDefaultTimeout(45000);
  const errors=[],outside=[];
  page.on('pageerror',error=>errors.push(String(error)));
  const frameOrigin=origin.replace('127.0.0.1','localhost');
  const books=page.locator('[data-page="books"]'),shelf=books.locator('[data-ui="book-carousel"]'),scene=shelf.locator('.cue-book-scene');
  const selected=()=>shelf.locator('.cue-book-wrapper[data-selected="true"]');
  const title=()=>shelf.locator('.cue-book-heading h3').innerText();
  const settled=()=>books.locator('[data-ui="book-carousel"][data-motion="settled"]').waitFor();
  const screenshot=async name=>{if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await shelf.evaluate(node=>node.scrollIntoView({block:'center',behavior:'instant'}));await page.screenshot({path:join(screenshotDir,'books-carousel-'+name+'.png'),animations:'disabled'});}};
  const seed=async count=>page.evaluate(async({count,pdf})=>{
    const db=await new Promise((resolve,reject)=>{const r=indexedDB.open('tsugi-local-books-v1',1);r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});
    const covers=[];
    for(const [index,color] of ['#633c47','#344b65','#825735','#3a5059','#3a384f','#574b38','#4d3b35'].entries()){
      const canvas=document.createElement('canvas');canvas.width=240;canvas.height=360;
      const ctx=canvas.getContext('2d');ctx.fillStyle=color;ctx.fillRect(0,0,240,360);
      ctx.strokeStyle='#e2d5be';ctx.lineWidth=1.5;ctx.strokeRect(16,16,208,328);
      ctx.fillStyle='#efe6d6';ctx.font='20px serif';ctx.textAlign='center';ctx.fillText('Library',120,82);ctx.fillText('Volume '+(index+1),120,108);
      ctx.beginPath();ctx.arc(120,196,60,0,Math.PI*2);ctx.stroke();ctx.beginPath();ctx.moveTo(58,290);ctx.lineTo(120,132);ctx.lineTo(182,290);ctx.stroke();
      covers.push(await new Promise(resolve=>canvas.toBlob(resolve,'image/png')));
    }
    try{
      const now=Date.now(),tx=db.transaction(['books','files'],'readwrite'),rows=tx.objectStore('books'),files=tx.objectStore('files');rows.clear();files.clear();
      for(let i=0;i<count;i++){
        const id=(i+1).toString(16).padStart(32,'0'),title=i===2?'The very long title of a collected edition and the northern mountain story':`Volume ${String(i+1).padStart(2,'0')}`;
        rows.put({id,title,name:title+'.pdf',format:'pdf',size:pdf.length,addedAt:now-i,cover:covers[i%covers.length]});
        files.put(new Blob([new Uint8Array(pdf)],{type:'application/pdf'}),id);
      }
      await new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error);});
    }finally{db.close();}
  },{count,pdf:[...pdfFixture()]});
  const refresh=async()=>{await books.getByRole('button',{name:'Refresh library',exact:true}).click();await shelf.waitFor();await settled();};
  const geometry=()=>scene.evaluate(node=>{
    const front=node.querySelector('.cue-book-wrapper[data-selected=true] .cue-book-front'),wrapper=front.closest('button');
    const scene=node.getBoundingClientRect(),face=front.getBoundingClientRect(),bound=wrapper.getBoundingClientRect();
    const page=wrapper.querySelector('.cue-book-page').getBoundingClientRect(),hinge=wrapper.querySelector('.cue-book-hinge').getBoundingClientRect();
    return {scene:scene.toJSON(),face:face.toJSON(),bound:bound.toJSON(),page:page.toJSON(),hinge:hinge.toJSON(),turn:parseFloat(wrapper.style.getPropertyValue('--cue-turn')),swing:parseFloat(wrapper.style.getPropertyValue('--cue-swing')),transform:wrapper.style.transform,willChange:getComputedStyle(wrapper).willChange};
  });
  const composition=()=>scene.evaluate(node=>{
    const rect=node.getBoundingClientRect();
    const wrappers=[...node.querySelectorAll('.cue-book-wrapper')];
    const faces=wrappers.flatMap(wrapper=>{
      // At rest each book shows either its front or spine; side pages can
      // occupy additional projected width. Measure actual transformed faces.
      return [...wrapper.querySelectorAll('.cue-book-front,.cue-book-spine,.cue-book-pages-right,.cue-book-back')].map(face=>face.getBoundingClientRect()).filter(face=>face.width>1&&face.height>1);
    });
    const left=Math.min(...faces.map(face=>face.left)),right=Math.max(...faces.map(face=>face.right));
    const top=Math.min(...faces.map(face=>face.top)),bottom=Math.max(...faces.map(face=>face.bottom));
    const controls=node.parentElement.querySelector('.cue-book-controls');
    const bar=controls.getBoundingClientRect(),buttons=[...controls.querySelectorAll('button')].map(button=>button.getBoundingClientRect()).filter(button=>button.width>0&&button.height>0).map(button=>button.toJSON());
    return {scene:rect.toJSON(),left,right,top,bottom,offset:(left+right-rect.left-rect.right)/2,count:wrappers.length,bar:bar.toJSON(),buttons};
  });
  const checkToolbar=async()=>{
    const c=await composition();
    assert.ok(c.bar.bottom<=c.scene.top+.5,'toolbar is entirely above the shelf');
    for(const button of c.buttons)assert.ok(button.width>=44&&button.height>=44&&button.left>=c.scene.left-1&&button.right<=c.scene.right+1&&button.bottom<=c.scene.top+1,'toolbar target fits without clipping: '+JSON.stringify(button));
    return c;
  };
  const checkCentered=async label=>{
    const c=await checkToolbar();
    assert.equal(c.count,13,'all 13 fitting books remain mounted');
    assert.ok(c.left>=c.scene.left-1&&c.right<=c.scene.right+1,'all 13 fitting books are inside viewport: '+JSON.stringify(c));
    assert.ok(c.top>=c.scene.top-1&&c.bottom<=c.scene.bottom+1,'every projected book fits vertically: '+JSON.stringify(c));
    assert.ok(Math.abs(c.offset)<=32,'whole collection optically centered: '+JSON.stringify(c));
    console.log('Cue composition '+label,JSON.stringify({left:c.left,right:c.right,offset:c.offset,scene:c.scene}));
  };
  const checkSpread=async()=>{
    const g=await geometry();
    for(const leaf of [g.page,g.hinge])assert.ok(leaf.left>=g.scene.left-1&&leaf.right<=g.scene.right+1&&leaf.top>=g.scene.top-1&&leaf.bottom<=g.scene.bottom+2,'spread fits at either shelf end: '+JSON.stringify(g));
    const c=await checkToolbar();
    if(c.scene.width<=760){
      const actions=await shelf.locator('.cue-book-actions button').evaluateAll(nodes=>nodes.map(node=>node.getBoundingClientRect().y));
      assert.ok(Math.max(...actions)-Math.min(...actions)<=1,'compact open controls use one row');
    }
  };
  const clickSelected=async()=>selected().locator('.cue-book-front').click();
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();if(window.top===window){localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('tsugi-startup-area-v1','"read"');if(!sessionStorage.getItem('cue-fixture-started')){localStorage.removeItem('tsugi-book-shelf-layout-v1');sessionStorage.setItem('cue-fixture-started','true');}window.__readerFixture.installed=true;}`});
    await page.route('**/*',route=>{const url=new URL(route.request().url());if(url.origin===origin||url.origin===frameOrigin&&url.pathname.startsWith('/tsugi-books/'))return route.continue();outside.push(url.href);return route.abort();});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.locator('[data-page="read"]').getByRole('button',{name:'Books',exact:true}).click();
    await books.getByText('Your library is empty',{exact:true}).waitFor();
    assert.equal(await shelf.count(),0,'empty collection mounts no 3D scene');
    await seed(1);await refresh();
    assert.equal(await books.getByRole('button',{name:'Carousel view',exact:true}).getAttribute('aria-pressed'),'true');
    assert.equal(await title(),'Volume 01');
    assert.equal(await shelf.getByRole('button',{name:'Previous book',exact:true}).isDisabled(),true);
    assert.equal(await shelf.getByRole('button',{name:'Next book',exact:true}).isDisabled(),true);
    assert.equal(await shelf.locator('.cue-book-wrapper').count(),1);
    await seed(13);await refresh();
    await shelf.locator('.cue-book-wrapper').nth(3).waitFor({state:'attached'});
    if(screenshotDir){
      await mkdir(screenshotDir,{recursive:true});
      await books.locator('.tsugi-books-content').evaluate(node=>node.scrollTo({top:0,behavior:'instant'}));
      await page.screenshot({path:join(screenshotDir,'books-carousel-library-top.png'),animations:'disabled'});
    }
    await scene.scrollIntoViewIfNeeded();await settled();
    const initial=await geometry();
    assert.equal(await scene.evaluate(node=>getComputedStyle(node).backgroundColor),'rgba(0, 0, 0, 0)');
    assert.equal(await scene.evaluate(node=>getComputedStyle(node).backgroundImage),'none','continuous shelf background has no colored separator band');
    assert.equal(initial.turn,0);assert.equal(initial.swing,0);
    assert.ok(initial.face.width>=240&&initial.face.height>=300&&initial.face.left>=initial.scene.left&&initial.face.right<=initial.scene.right&&initial.face.top>=initial.scene.top&&initial.face.bottom<=initial.scene.bottom+1,'full cover has nonzero actual rendered geometry');
    const heading=await shelf.locator('.cue-book-heading h3').boundingBox();
    assert.ok(heading&&heading.y+heading.height<=initial.scene.top,'selected title is in the top toolbar');
    await checkCentered('first');
    assert.equal(initial.willChange,'auto','no persistent transform layer hint at rest');
    console.log('Cue desktop closed geometry',JSON.stringify({scene:initial.scene,face:initial.face,heading}));
    await screenshot('desktop-closed');
    await clickSelected();await settled();await checkSpread();await screenshot('desktop-first-open');
    await shelf.getByRole('button',{name:'Close book',exact:true}).click();await settled();
    await selected().focus();await selected().press('End');await shelf.getByText('Book 13 of 13',{exact:true}).waitFor();await settled();await checkCentered('last');await screenshot('desktop-last');
    await clickSelected();await settled();await checkSpread();await screenshot('desktop-last-open');
    await shelf.getByRole('button',{name:'Close book',exact:true}).click();await settled();
    await selected().focus();await selected().press('Home');await shelf.getByText('Book 1 of 13',{exact:true}).waitFor();await settled();
    await selected().locator('.cue-book-front img[data-cover-origin=embedded]').waitFor();
    // Real wheel events morph a spine into a centered cover, then settle.
    const box=await scene.boundingBox();await page.mouse.move(box.x+box.width*.5,box.y+box.height*.52);
    await page.mouse.wheel(0,120);
    await shelf.getByText('Book 2 of 13',{exact:true}).waitFor();await settled();
    assert.equal(await title(),'Volume 02');assert.equal((await geometry()).turn,0);
    const beforeOutside=await title();await page.mouse.move(70,80);await page.mouse.wheel(0,120);await page.waitForTimeout(250);assert.equal(await title(),beforeOutside,'page wheel outside shelf never browses books');
    await scene.scrollIntoViewIfNeeded();
    await selected().focus();await page.keyboard.press('ArrowRight');await shelf.getByText('Book 3 of 13',{exact:true}).waitFor();await settled();
    assert.match(await title(),/very long title/);
    await screenshot('desktop-keyboard-focus');
    assert.equal(await selected().evaluate(el=>document.activeElement===el),true);
    await selected().press('Home');await shelf.getByText('Book 1 of 13',{exact:true}).waitFor();await settled();
    // Hit the actual transformed spine (not the invisible full-width wrapper).
    const second=shelf.locator('.cue-book-wrapper').nth(1);
    await second.locator('.cue-book-spine').click();
    await shelf.getByText('Book 2 of 13',{exact:true}).waitFor();await settled();
    // Drag scoped to shelf: crossing a book boundary must not open it.
    const dragBox=await scene.boundingBox();await page.mouse.move(dragBox.x+dragBox.width*.5,dragBox.y+dragBox.height*.55);
    await page.mouse.down();await page.mouse.move(dragBox.x+dragBox.width*.5-140,dragBox.y+dragBox.height*.55,{steps:10});await page.mouse.up();
    await settled();assert.equal(await shelf.getAttribute('data-opened'),'false');
    assert.match(await title(),/very long title/);
    await checkCentered('selected third');await screenshot('desktop-middle');
    // RTL reverses browse direction without corrupting the selected cover.
    await page.evaluate(()=>document.documentElement.dir='rtl');
    await selected().focus();await page.keyboard.press('ArrowLeft');await shelf.getByText('Book 4 of 13',{exact:true}).waitFor();await settled();
    assert.equal(await title(),'Volume 04');
    const mirrored=await geometry();assert.equal(mirrored.turn,0);assert.ok(mirrored.face.width>=240&&mirrored.face.left>=mirrored.scene.left&&mirrored.face.right<=mirrored.scene.right);
    await page.evaluate(()=>document.documentElement.dir='ltr');
    // Open using the actual center cover. The rise phase has no hinge swing.
    await page.evaluate(()=>{
      window.__cueFrames=[];
      const sample=()=>{
        const root=document.querySelector('[data-ui=book-carousel]'),el=root?.querySelector('.cue-book-wrapper[data-selected=true]');
        if(el?.dataset.open==='true')window.__cueFrames.push({swing:parseFloat(el.style.getPropertyValue('--cue-swing')),transform:el.style.transform});
        if(window.__cueFrames.length<180&&!(window.__cueFrames.length>0&&root?.dataset.opened==='true'&&root?.dataset.motion==='settled'))requestAnimationFrame(sample);
      };
      requestAnimationFrame(sample);
    });
    await clickSelected();
    await books.locator('[data-ui=book-carousel][data-opened=true]').waitFor();
    await shelf.getByRole('button',{name:'Read book',exact:true}).waitFor();
    await settled();
    const opened=await geometry();
    assert.equal(opened.swing,-140);assert.notEqual(opened.transform,initial.transform);
    const phases=await page.evaluate(()=>window.__cueFrames);
    assert.ok(phases.some(phase=>phase.swing===0)&&phases.some(phase=>phase.swing<0),'actual frame samples show rise before hinge swing');
    console.log('Cue sampled phases',JSON.stringify({total:phases.length,riseOnly:phases.filter(phase=>phase.swing===0).length,hingeSwing:phases.filter(phase=>phase.swing<0).length}));
    assert.ok(opened.page.top>=opened.scene.top&&opened.page.bottom<=opened.scene.bottom+2,'rise stays within scene');
    await checkSpread();await screenshot('desktop-open');
    await page.setViewportSize({width:440,height:850});await scene.scrollIntoViewIfNeeded();
    await shelf.getByRole('button',{name:'Close book',exact:true}).waitFor();
    const compact=await geometry();
    for(const leaf of [compact.page,compact.hinge]){
      assert.ok(leaf.top>=compact.scene.top-1&&leaf.bottom<=compact.scene.bottom+2&&leaf.left>=compact.scene.left-1&&leaf.right<=compact.scene.right+1,'both spread leaves fit inside the compact scene: '+JSON.stringify(compact));
    }
    console.log('Cue compact spread geometry',JSON.stringify({scene:compact.scene,page:compact.page,hinge:compact.hinge}));
    await shelf.locator('.cue-book-actions').scrollIntoViewIfNeeded();
    await screenshot('compact-open');
    for(const name of ['Read book','Book details','Close book']){
      const button=shelf.getByRole('button',{name,exact:true});
      const b=await button.boundingBox();assert.ok(b.width>=44&&b.height>=44&&b.x>=0&&b.x+b.width<=440&&b.y>=0&&b.y+b.height<=850,'compact '+name+' action fits: '+JSON.stringify(b));
    }
    assert.ok(await books.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'compact shelf no horizontal page overflow');
    await shelf.getByRole('button',{name:'Close book',exact:true}).click();await settled();
    const compactClosed=await geometry(),compactTitle=await shelf.locator('.cue-book-heading h3').boundingBox();
    assert.ok(compactTitle&&compactClosed.face.width>100&&compactTitle.y+compactTitle.height<=compactClosed.face.top+1,'compact heading clears the front jacket: '+JSON.stringify({compactTitle,compactClosed}));
    assert.ok(compactClosed.face.bottom<=compactClosed.scene.bottom+1,'compact base fully visible');
    await checkToolbar();await screenshot('compact-closed');
    // Compact boundary opens remain entirely on-screen. Return to Volume 04.
    for(const [key,book] of [['Home','Book 1 of 13'],['End','Book 13 of 13']]){
      await selected().focus();await selected().press(key);await shelf.getByText(book,{exact:true}).waitFor();await settled();
      await checkToolbar();await clickSelected();await settled();await checkSpread();
      await screenshot(key==='Home'?'compact-first-open':'compact-last-open');
      await shelf.getByRole('button',{name:'Close book',exact:true}).click();await settled();
    }
    await selected().focus();await selected().press('Home');await shelf.getByText('Book 1 of 13',{exact:true}).waitFor();await settled();
    for(const book of [2,3,4]){await selected().focus();await selected().press('ArrowRight');await shelf.getByText('Book '+book+' of 13',{exact:true}).waitFor();await settled();}
    // Context actions remain accessible on the transformed book.
    await selected().focus();await selected().press('Shift+F10');
    const menu=page.getByRole('menu');
    const chooser=page.waitForEvent('filechooser');
    await menu.getByRole('menuitem',{name:'Choose local cover',exact:true}).click();
    const png=await page.evaluate(()=>{const canvas=document.createElement('canvas');canvas.width=160;canvas.height=240;const ctx=canvas.getContext('2d');ctx.fillStyle='#755544';ctx.fillRect(0,0,160,240);return canvas.toDataURL('image/png').split(',')[1];});
    await (await chooser).setFiles({name:'cue-cover.png',mimeType:'image/png',buffer:Buffer.from(png,'base64')});
    await selected().locator('.cue-book-front img[data-cover-origin=custom]').waitFor();
    assert.equal(await title(),'Volume 04','cover update retains selected book identity');
    await selected().focus();await selected().press('Shift+F10');
    await menu.getByRole('menuitem',{name:'Remove custom cover',exact:true}).click();
    await selected().locator('.cue-book-front img[data-cover-origin=embedded]').waitFor();
    await selected().focus();await selected().press('Shift+F10');
    await menu.getByRole('menuitem',{name:'Book details',exact:true}).click();
    await books.locator('.book-detail-page').getByRole('heading',{name:'Volume 04',exact:true}).waitFor();
    await books.locator('.book-detail-page').getByRole('button',{name:'Back',exact:true}).click();
    await shelf.waitFor();
    // Reduced motion jumps immediately; in this state verify real reader route.
    await page.emulateMedia({reducedMotion:'reduce'});
    await shelf.getByRole('button',{name:'Open book',exact:true}).click();
    await shelf.getByRole('button',{name:'Read book',exact:true}).click();
    const reader=books.locator('[data-ui="tsugi-book-reader"]');
    await reader.waitFor();await reader.frameLocator('iframe').locator('canvas').first().waitFor({timeout:30000});
    await books.getByRole('button',{name:'Back to books',exact:true}).click();
    await shelf.waitFor();
    // Filtering and alternate view preserve actual Books data.
    const search=books.getByRole('textbox',{name:'Search books',exact:true});
    await search.fill('Volume 09');await shelf.getByText('Book 1 of 1',{exact:true}).waitFor();
    assert.equal(await title(),'Volume 09');
    await search.fill('does not exist');await books.getByText('No books match your filters.',{exact:true}).waitFor();assert.equal(await shelf.count(),0);
    await search.fill('');await shelf.waitFor();
    await books.getByRole('combobox',{name:'Book format',exact:true}).selectOption('epub');
    await books.getByText('No books match your filters.',{exact:true}).waitFor();assert.equal(await shelf.count(),0);
    await books.getByRole('combobox',{name:'Book format',exact:true}).selectOption('all');await shelf.waitFor();
    await books.getByRole('combobox',{name:'Book sort',exact:true}).selectOption('title');await selected().focus();await selected().press('Home');
    await shelf.getByText('Book 1 of 13',{exact:true}).waitFor();assert.match(await title(),/very long title/);
    await books.getByRole('combobox',{name:'Book sort',exact:true}).selectOption('recent');
    await books.getByRole('button',{name:'Grid view',exact:true}).click();
    assert.equal(await books.locator('.tsugi-manga-card').count(),13);
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-book-shelf-layout-v1')),'grid');
    await page.reload({waitUntil:'domcontentloaded'});
    await page.locator('[data-page="read"]').getByRole('button',{name:'Books',exact:true}).click();
    await books.locator('.tsugi-manga-card').first().waitFor();
    assert.equal(await books.getByRole('button',{name:'Grid view',exact:true}).getAttribute('aria-pressed'),'true');
    await books.getByRole('button',{name:'Carousel view',exact:true}).click();await shelf.waitFor();
    assert.equal(await page.evaluate(()=>localStorage.getItem('tsugi-book-shelf-layout-v1')),'carousel');
    // Large library should mount only nearby real books, not 1000 faces.
    await seed(1000);await refresh();await shelf.getByText(/Book \d+ of 1000/).waitFor();await selected().focus();await selected().press('End');
    await shelf.getByText('Book 1000 of 1000',{exact:true}).waitFor();await settled();
    assert.ok(await shelf.locator('.cue-book-wrapper').count()<=12,'bounded compact DOM window');
    await checkToolbar();
    await page.setViewportSize({width:2048,height:1124});await scene.scrollIntoViewIfNeeded();
    for(const [key,label] of [['Home','Book 1 of 1000'],['End','Book 1000 of 1000']]){
      await selected().focus();await selected().press(key);await shelf.getByText(label,{exact:true}).waitFor();await settled();
      const c=await checkToolbar();
      assert.ok(c.count<=28,'bounded desktop DOM window');
      assert.ok(c.left<=c.scene.left+70&&c.right>=c.scene.right-70,'large finite shelf fills the viewport at both boundaries: '+JSON.stringify(c));
    }
    assert.equal(await title(),'Volume 1000');
    // No remote demo cover/font traffic; data comes only from actual library.
    assert.equal(outside.some(url=>/cdn\.21st\.dev|fonts\.googleapis\.com|fonts\.gstatic\.com/.test(url)),false);
    assert.deepEqual(errors,[]);
    console.log('PASS: Cue Books actual 3D shelf; 0/1/13/1000 titles, scoped wheel/drag, spine hit, keyboard & RTL, rise/swing, reduced motion, actual PDF reader, grid preference, desktop + compact.');
  }finally{await page.close();}
}
