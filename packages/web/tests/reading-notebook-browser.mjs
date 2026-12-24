import assert from 'node:assert/strict';
import { assertContextMenuDesign } from './context-menu-design-browser.mjs';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyReadingNotebookBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:390,height:820},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(22000);
  const outside=[];
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})();(${(function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      window.aiostreamsApp.novelSources=true;
      window.__stremioFixture.profiles[0].sources=[{sourceId:102,enabled:true,manifest:{id:'fixture.102',name:'Fixture stream',version:'1.0.0',resources:['stream'],configurable:false,configurationRequired:false,p2p:false,adult:false,catalogs:[]}}];
      window.__stremioFixture.profiles[0].history=[{updatedAt:1760000000000,progress:{mediaType:'series',itemId:'tt10001',videoId:'tt10001:2:7',title:'Resume exact episode',episodeTitle:'Seventh episode',positionMs:35000,durationMs:120000,completed:false}}];
      const current={id:'a'.repeat(32),title:'Resume exact novel',edition:'Original novel',status:'reading',volume:1,chapter:4,bookId:null,updatedAt:100};
      const source={sourceKey:'fixture:removed',sourceOrigin:'https://fiction.example',digest:'f'.repeat(64),name:'Removed fixture source'};
      Object.defineProperty(navigator,'clipboard',{value:{writeText:async text=>{window.__copiedNovelPassage=text;}}});
      localStorage.setItem('tsugi-light-novels-v1',JSON.stringify({version:1,entries:[current]}));
      localStorage.setItem('tsugi-lnreader-shelf-links-v1',JSON.stringify([[current.id,{sourceKey:source.sourceKey,novel:{name:'Same title',path:'/novel/1'},chapter:'/novel/1/chapter-4',chapterName:'Exact chapter 4',paragraph:1}]]));
      window.__resumeOfflineSource=source;
    }).toString()})();`});
    await page.route('**/*',r=>{if(new URL(r.request().url()).origin===origin)return r.continue();outside.push(new URL(r.request().url()).hostname);return r.abort();});
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    await page.evaluate(async()=>{
      const source=window.__resumeOfflineSource;
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('tsugi-lnreader-offline-v1',1);
        req.onupgradeneeded=()=>{req.result.createObjectStore('chapters',{keyPath:'id'});req.result.createObjectStore('text');};
        req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      try{
        const tx=db.transaction(['chapters','text'],'readwrite');
        const done=new Promise((resolve,reject)=>{tx.oncomplete=resolve;tx.onerror=tx.onabort=()=>reject(tx.error);});
        for(const [edition,name,paragraph] of [['1','Exact chapter 4',12],['2','Wrong edition chapter',2]]){
          const novel={name:'Same title',path:'/novel/'+edition},chapter={name,path:novel.path+'/chapter-4'};
          const id=JSON.stringify([source.sourceKey,source.digest,source.sourceOrigin+novel.path,source.sourceOrigin+chapter.path]);
          const text=Array.from({length:36},(_,index)=>`${name} §${index}. ${'Independent fixture paragraph. '.repeat(22)}`);
          tx.objectStore('chapters').put({id,source,novel,chapter,bytes:32000,savedAt:150,paragraph});
          tx.objectStore('text').put(text,id);
        }
        await done;
      }finally{db.close();}
    });
    const landing=page.locator('[data-page="desktop-landing"]');
    const dialog=page.getByRole('dialog',{name:'Up next',exact:true});
    await landing.getByRole('heading',{name:'Home',exact:true}).waitFor();
    const open=()=>landing.locator('.tsugi-world-toolbar').getByRole('button',{name:'Up next',exact:true}).click();
    await open();
    const novel=dialog.locator('article').filter({has:page.getByRole('heading',{name:'Resume exact novel',exact:true})});
    await novel.getByRole('button',{name:'Read offline',exact:true}).click();
    const reader=page.locator('.tsugi-lnreader-reading');
    await reader.getByRole('heading',{name:'Exact chapter 4',exact:true}).waitFor();
    await page.waitForFunction(()=>{
      const p=document.querySelector('.tsugi-lnreader-reading [data-paragraph="12"]');
      const earlier=document.querySelector('.tsugi-lnreader-reading [data-paragraph="1"]');
      const top=document.querySelector('.novel-desk-scroll')?.getBoundingClientRect().top??0;
      return p&&earlier&&p.getBoundingClientRect().top>=top-10&&p.getBoundingClientRect().top<top+280&&earlier.getBoundingClientRect().bottom<top;
    });
    assert.ok(!outside.includes('fiction.example'),'no reads from the disconnected novel provider');
    const select=(from=0,to=18)=>reader.locator('[data-paragraph="12"]').evaluate((node,[start,end])=>{
      const range=document.createRange();range.setStart(node.firstChild,start);range.setEnd(node.firstChild,end);
      const selection=getSelection();selection.removeAllRanges();selection.addRange(range);
      const rect=range.getClientRects()[0], scroller=node.closest('.novel-desk-scroll');
      if(rect&&scroller){
        const box=scroller.getBoundingClientRect();
        if(rect.top<box.top+25||rect.bottom>box.bottom-100)scroller.scrollTop+=rect.top-box.top-110;
      }
      return range.toString();
    },[from,to]);
    const notes=page.getByRole('dialog',{name:'Reading notes',exact:true});
    const desk=page.locator('[data-ui="reader-desk"]');
    const openNotes=async()=>{
      const contents=desk.locator('.rd-topbar').getByRole('button',{name:'Contents',exact:true});
      if(await contents.getAttribute('aria-expanded')!=='true')await contents.click();
      const sidebar=desk.getByRole('complementary',{name:'Book navigation',exact:true});
      await sidebar.getByRole('button',{name:'Notes and highlights',exact:true}).click();
      await sidebar.getByRole('button',{name:'Open notebook',exact:true}).click();
    };
    const notebookGeometry=async (minWidth,minHeight)=>{
      const geometry=await notes.evaluate(el=>{
        const bounds=el.getBoundingClientRect();
        const field=el.querySelector('h2');
        const done=el.querySelector('header button');
        const backdrop=getComputedStyle(el,'::backdrop');
        const background=getComputedStyle(el).backgroundColor;
        const color=getComputedStyle(field).color;
        const luminance=rgb=>{
          const values=rgb.match(/[\d.]+/g).slice(0,3).map(v=>{
            const n=Number(v)/255;return n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
          });
          return values[0]*.2126+values[1]*.7152+values[2]*.0722;
        };
        const sorted=[luminance(background),luminance(color)].sort((a,b)=>a-b);
        return {width:bounds.width,height:bounds.height,left:bounds.left,right:innerWidth-bounds.right,top:bounds.top,bottom:innerHeight-bounds.bottom,
          themeOpaqueness:background.startsWith('rgb('),contrast:(sorted[1]+.05)/(sorted[0]+.05),
          backdrop:backdrop.backgroundColor,backdropAlpha:Number(backdrop.backgroundColor.match(/[,/]\s*([\d.]+)\)$/)?.[1]),heading:parseFloat(getComputedStyle(field).fontSize),
          target:done.getBoundingClientRect().height,overflow:el.scrollWidth>el.clientWidth+1};
      });
      assert.ok(geometry.width>=minWidth&&geometry.height>=minHeight,JSON.stringify(geometry));
      assert.ok(geometry.left>=10&&geometry.right>=10&&geometry.top>=10&&geometry.bottom>=10&&!geometry.overflow,JSON.stringify(geometry));
      assert.ok(geometry.themeOpaqueness&&geometry.contrast>=4.5&&geometry.backdropAlpha>=.65,JSON.stringify(geometry));
      assert.ok(geometry.heading>=20&&geometry.target>=42,JSON.stringify(geometry));
    };
    await openNotes();
    await notes.getByRole('heading',{name:'No notes or highlights yet',exact:true}).waitFor();
    await notes.getByText('Exact chapter 4',{exact:true}).waitFor();
    await notebookGeometry(340,172);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-notebook-empty-390.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await notes.waitFor({state:'hidden'});
    await page.waitForFunction(()=>document.activeElement?.textContent?.trim()==='Open notebook');
    await desk.locator('.rd-topbar').getByRole('button',{name:'Contents',exact:true}).click();
    const chapterText=desk.getByRole('region',{name:'Chapter text',exact:true});
    const passageMenu=page.getByRole('menu',{name:'Passage actions',exact:true});
    const dragPassage=async (paragraph,from,to)=>{
      const {start,end,text}=await reader.locator(`[data-paragraph="${paragraph}"]`).evaluate((node,[from,to])=>{
        const range=document.createRange();
        range.setStart(node.firstChild,from);range.setEnd(node.firstChild,to);
        const rect=range.getBoundingClientRect();
        return {start:{x:rect.left+.25,y:rect.top+rect.height/2},end:{x:rect.right-.25,y:rect.top+rect.height/2},text:range.toString()};
      },[from,to]);
      await page.mouse.move(start.x,start.y);
      await page.mouse.down();
      await page.mouse.move(end.x,end.y,{steps:10});
      await page.mouse.up();
      assert.equal(await page.evaluate(()=>getSelection().toString()),text,'a real mouse drag selects chapter prose');
      await passageMenu.waitFor({timeout:3500});
      assert.ok(await passageMenu.evaluate(node=>{
        const side=node.dataset.side,r=node.getBoundingClientRect();
        const approach=getComputedStyle(node).getPropertyValue('--tsugi-menu-in-y').trim();
        return ['top','bottom'].includes(side)&&approach===(side==='top'?'3px':'-3px')&&r.top>=0&&r.bottom<=innerHeight+1;
      }),'passage menu stays inside the window and enters from the side facing its anchor');
      return text;
    };
    const dragged=await dragPassage(12,0,15);
    await passageMenu.getByRole('menuitem',{name:'Highlight passage'}).click();
    await page.waitForFunction(text=>[...(CSS.highlights.get('tsugi-reading-note')??[])].some(range=>range.toString()===text),dragged);

    const toolbarBookmark=desk.getByRole('button',{name:'Bookmark current position',exact:true});
    const bookmarks=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-novel-position-marks-v1')??'[]').filter(row=>!row.kind).map(row=>row.paragraph));
    for (const paragraph of [17,20]) {
      await reader.locator(`[data-paragraph="${paragraph}"]`).evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
      await toolbarBookmark.click();
      await page.getByText(`Paragraph ${paragraph+1} bookmarked. Find it in Marks.`,{exact:true}).waitFor();
    }
    assert.deepEqual(await bookmarks(),[17,20],'bookmarking a second position must not remove the earlier one');
    await reader.locator('[data-paragraph="12"]').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    const openPassage=async (from,to)=>{
      await chapterText.focus();
      const text=await select(from,to);
      await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      await page.keyboard.press('Shift+F10');
      await passageMenu.waitFor();
      assert.ok(await passageMenu.evaluate(node=>{const box=node.getBoundingClientRect();return box.left>=0&&box.right<=innerWidth&&box.top>=0&&box.bottom<=innerHeight;}));
      return text;
    };
    const highlight=await openPassage(55,80);
    await assertContextMenuDesign(passageMenu,{compact:true});
    assert.deepEqual(await passageMenu.getByRole('menuitem',{name:'Highlight passage'}).evaluate(el=>{
      const css=getComputedStyle(el);return [css.outlineWidth,css.outlineOffset];
    }),['1px','-1px'],'keyboard focus stays inside the passage menu item and clear of the menu frame');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-passage-menu-390.png'),animations:'disabled'});
    assert.equal(await passageMenu.getByRole('menuitem',{name:'Highlight passage'}).evaluate(el=>el===document.activeElement),true);
    await page.keyboard.press('Enter');
    await page.waitForFunction(text=>[...(CSS.highlights.get('tsugi-reading-note')??[])].some(range=>range.toString()===text),highlight);
    const copied=await openPassage(55,80);
    await passageMenu.getByRole('menuitem',{name:'Copy text',exact:true}).click();
    assert.equal(await page.evaluate(()=>window.__copiedNovelPassage),copied,'copy preserves the selected text when focusing the menu');
    const bookmark=await openPassage(108,134);
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByText('Passage bookmarked.',{exact:true}).waitFor();
    await openPassage(98,620);
    assert.equal(await passageMenu.getByRole('menuitem',{name:'Save resume line'}).isDisabled(),true,'oversized selections must not be silently truncated');
    await page.keyboard.press('Escape');
    await passageMenu.waitFor({state:'hidden'});
    const line=await select(384,410);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const point=await page.evaluate(()=>{
      const line=getSelection().getRangeAt(0).getClientRects()[0];
      return {x:line.left+line.width/2,y:line.top+line.height/2};
    });
    await page.mouse.click(point.x,point.y,{button:'right'});
    await passageMenu.getByRole('menuitem',{name:'Save resume line'}).click();
    await page.getByText('Resume line saved. This chapter reopens here until you clear it in Marks.',{exact:true}).waitFor();
    await openPassage(0,18);
    await passageMenu.getByRole('menuitem',{name:'Add note'}).click();
    const noteField=notes.getByRole('textbox',{name:'Note (optional)',exact:true});
    await page.waitForFunction(()=>document.activeElement?.tagName==='TEXTAREA'&&document.activeElement.closest('dialog')?.open);
    await notebookGeometry(340,295);
    await noteField.fill('Keep this passage');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-notebook-composer-390.png'),animations:'disabled'});
    await notes.getByRole('button',{name:'Save',exact:true}).click();
    await notes.getByText('Keep this passage',{exact:true}).waitFor();
    await notes.getByRole('button',{name:'Go to passage',exact:true}).first().waitFor();
    assert.equal(await notes.evaluate(el=>el.scrollWidth>el.clientWidth+1),false);
    const exported=page.waitForEvent('download');
    await notes.getByRole('button',{name:'Export notes for this title',exact:true}).click();
    assert.equal((await exported).suggestedFilename(),'tsugi-reading-notes.json');
    await notes.getByRole('button',{name:'Done',exact:true}).click();
    await page.waitForFunction(()=>CSS.highlights.has('tsugi-reading-note'));
    await desk.getByRole('slider',{name:'Jump to chapter progress'}).press('End');
    await page.waitForFunction(()=>Number(document.querySelector('.rd-footer-position input[type=range]')?.value)>=98);
    await page.waitForFunction(async()=>{
      const db=await new Promise((resolve,reject)=>{
        const req=indexedDB.open('tsugi-lnreader-offline-v1');req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
      });
      try{
        const rows=await new Promise((resolve,reject)=>{
          const req=db.transaction('chapters').objectStore('chapters').getAll();req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);
        });
        return rows.some(row=>row.chapter.name==='Exact chapter 4'&&row.paragraph>25);
      }finally{db.close();}
    });
    await page.reload({waitUntil:'domcontentloaded'});
    await open();
    await novel.getByRole('button',{name:'Read offline',exact:true}).click();
    await reader.getByRole('heading',{name:'Exact chapter 4',exact:true}).waitFor();
    await page.waitForFunction(text=>{
      const range=[...(CSS.highlights.get('tsugi-novel-passage-target')??[])][0];
      const top=document.querySelector('.novel-desk-scroll')?.getBoundingClientRect().top??0;
      const line=range?.getClientRects()[0];
      return range?.toString()===text&&line&&line.top>=top&&line.top<top+80;
    },line);
    const contents=desk.locator('.rd-topbar').getByRole('button',{name:'Contents',exact:true});
    if(await contents.getAttribute('aria-expanded')!=='true')await contents.click();
    const sidebar=desk.getByRole('complementary',{name:'Book navigation',exact:true});
    await sidebar.getByRole('button',{name:'Marks',exact:true}).click();
    assert.deepEqual(await bookmarks(),[17,20],'both toolbar bookmarks survive a reload');
    await sidebar.getByRole('button',{name:/Paragraph 21/}).click();
    await page.waitForFunction(()=>{
      const p=document.querySelector('[data-paragraph="20"]')?.getBoundingClientRect();
      const top=document.querySelector('.novel-desk-scroll')?.getBoundingClientRect().top??0;
      return p&&p.top>=top&&p.top<top+80;
    });
    if(await contents.getAttribute('aria-expanded')!=='true')await contents.click();
    await sidebar.getByRole('button',{name:'Marks',exact:true}).click();
    await sidebar.getByRole('button',{name:/Passage:/}).filter({hasText:bookmark}).click();
    await page.waitForFunction(text=>[...(CSS.highlights.get('tsugi-novel-passage-target')??[])].some(range=>range.toString()===text),bookmark);
    await openNotes();
    const originalNote=notes.getByRole('listitem').filter({hasText:'Keep this passage'});
    await originalNote.getByRole('button',{name:'Edit',exact:true}).click();
    await notes.getByRole('textbox',{name:'Note (optional)',exact:true}).fill('Revised on reload');
    await notes.getByRole('button',{name:'Save',exact:true}).click();
    await notes.getByText('Revised on reload',{exact:true}).waitFor();
    await page.setViewportSize({width:1440,height:910});
    await notebookGeometry(560,260);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-notebook-saved-1440.png'),animations:'disabled'});
    const revised=notes.getByRole('listitem').filter({hasText:'Revised on reload'});
    await revised.getByRole('button',{name:'Remove',exact:true}).click();
    const cancel=revised.getByRole('button',{name:'Cancel',exact:true});
    await cancel.waitFor();
    assert.equal(await cancel.evaluate(el=>el===document.activeElement),true,'focus moves to the safe choice before removal');
    await cancel.click();
    assert.equal(await revised.count(),1);
    await revised.getByRole('button',{name:'Remove',exact:true}).click();
    await revised.getByRole('button',{name:'Confirm removal',exact:true}).click();
    await revised.waitFor({state:'detached'});
    await notes.getByRole('listitem').filter({hasText:highlight}).getByRole('button',{name:'Go to passage',exact:true}).click();
    await notes.waitFor({state:'hidden'});
    await reader.locator('[data-paragraph="12"]').evaluate(node=>node.scrollIntoView({block:'start',behavior:'instant'}));
    const widePassage=await dragPassage(12,21,51);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-mouse-selection-1440.png'),animations:'disabled'});
    await passageMenu.getByRole('menuitem',{name:'Bookmark passage'}).click();
    await page.getByText('Passage bookmarked.',{exact:true}).waitFor();
    if(await contents.getAttribute('aria-expanded')!=='true')await contents.click();
    await sidebar.getByRole('button',{name:'Marks',exact:true}).click();
    await sidebar.getByRole('button',{name:/Passage:/}).filter({hasText:widePassage}).click();
    await page.waitForFunction(text=>[...(CSS.highlights.get('tsugi-novel-passage-target')??[])].some(range=>range.toString()===text),widePassage);
    await sidebar.getByRole('button',{name:'Remove bookmark for paragraph 18',exact:true}).click();
    assert.deepEqual(await bookmarks(),[20],'removing one paragraph bookmark leaves the others intact');
    assert.ok(!outside.includes('fiction.example'));
    console.log('PASS: real mouse selection at 390/1440px, multiple paragraph bookmarks, exact passage jumps, resume pin and notebook controls offline.');
  }finally{await page.close();}
}
