import { assertFlatDetailBack } from './flat-hero-icon-check.mjs';
import { novelCardMenu } from './light-novel-browser.mjs';
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { epubFixture } from './ebook-fixtures.mjs';
import { verifyNovelReadingWorkspaceBrowser } from './novel-reading-workspace-browser.mjs';

export async function verifyLightNovelExtensionsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  await verifyNovelReadingWorkspaceBrowser({browser,origin,installDesktopFixture,screenshotDir});
  const page=await browser.newPage({viewport:{width:1440,height:900},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(30_000);
  const base='https://raw.githubusercontent.com/LNReader/lnreader-plugins';
  const revision='8b9f745b35eaac6c5592c87a0097bd197a3a7544';
  const secondBase='https://raw.githubusercontent.com/OtherReader/fiction-sources';
  const secondRevision='a'.repeat(40);
  const companionRevision='b'.repeat(40);
  const tagRepo=secondBase+'/refs/tags/v3/.dist/plugins.min.json';
  const novelSourcery='https://raw.githubusercontent.com/NovelSourcery/extensions/repo/index.pb';
  const packagePath='/.js/src/plugins/english/publicfixture.js';
  const alternatePackage='/.js/src/plugins/english/alternatefixture.js';
  const manifest=[{id:'publicfixture',name:'Fixture Fiction',lang:'English',site:'https://fiction.example.org/',version:'1.0.0',url:base+'/plugins/v3.0.0'+packagePath}];
  const program=`
    const { fetchText, fetchApi } = require('@libs/fetch');
    const dayjs = require('dayjs');
    const { load } = require('cheerio');
    module.exports.default = {
      id:'publicfixture',site:'https://fiction.example.org/',version:'1.0.0',
      filters:{sort:{value:'popular'}},
      popularNovels: async(page,options)=>{
        if(options.showLatestNovels!==false || options.filters.sort.value!=='popular')throw Error('missing defaults');
        return JSON.parse(await fetchText('/popular?page='+page));
      },
      searchNovels: async term=>{
        const response=await fetch(new URL('/search?q='+encodeURIComponent(term),'https://fiction.example.org/'));
        return response.status===404?[]:response.json();
      },
      parseNovel: async path=>{
        const response=await fetchApi(path);
        if(!response.url.endsWith('/chapter-index'))throw Error('wrong canonical page URL');
        const $=load(await response.text());
        return {name:$('h1').text(),summary:$('.summary').text(),totalPages:2,
          chapters:$('ol a').map((_,a)=>({name:$(a).text(),path:$(a).attr('href')})).get()};
      },
      parsePage: async (path,number)=>JSON.parse(await fetchText(path+'?page='+number)),
      parseChapter: async path=>{
        if(dayjs('2026-01-02').format('YYYY-MM-DD')!=='2026-01-02')throw Error('date parser incompatible');
        const text=atob(await (await fetch(path)).text());
        if(typeof process !== 'undefined' || typeof window !== 'undefined' || typeof XMLHttpRequest !== 'undefined') throw Error('unexpected guest privilege');
        return load(text).root().html();
      }
    };
  `;
  const network=[],errs=[];
  let compareNovelSourcery=false;
  page.on('pageerror',reason=>errs.push(reason.message));
  try{
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${function(){
      if(window.top!==window)return;
      localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('read'));
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      window.__readerFixture.installed=true;
      const original=window.aiostreamsApp;
      let serial=0,active='';
      const listeners=new Set();
      const decode=()=>JSON.parse(localStorage.getItem('test-native-novel-approvals')||'{}');
      const expire=items=>localStorage.setItem('test-native-novel-approvals',JSON.stringify(items));
      const novels=[
        {name:'Pride and Prejudice',author:'Jane Austen',path:'/novel/1342',cover:'/cover/1342'},
        {name:'Pride and Prejudice',author:'Jane Austen',path:'/novel/42671',cover:'/cover/42671'},
      ];
      window.aiostreamsApp={
        ...original,novelSources:true,
        subscribe(fn){listeners.add(fn);const stop=original.subscribe(fn);return()=>{listeners.delete(fn);stop();};},
        send(msg){
          const a=msg.action;
          if(msg.type!=='read-request'||!a?.kind?.startsWith('novel-'))return original.send(msg);
          window.__readerFixture.nativeMessages.push(msg);
          queueMicrotask(()=>{
            let data,error;
            if(a.kind==='novel-approve'){
              if(!['https://fiction.example.org','https://alternate.example.org'].includes(a.origin))error='bad origin';
              else{const permissions=decode();permissions[a.digest]=a.origin;expire(permissions);data={approved:true};}
            }else if(a.kind==='novel-revoke'){
              const permissions=decode();delete permissions[a.digest];expire(permissions);data={revoked:true};
            }else if(a.kind==='novel-begin'){
              if(decode()[a.digest]){active='novel-'+ ++serial;data={session:active};}else error='approval unavailable';
            }else if(a.kind==='novel-end'){active='';data={closed:true};}
            else if(a.kind==='novel-get'){
              const url=new URL(a.url);
              if(a.session!==active||url.origin!=='https://fiction.example.org')error='outside approved source';
              else if(a.image){
                const png=atob('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=');
                data={mime:'image/png',data:btoa(png.padEnd(url.pathname.endsWith('/42671')?2_056_853:png.length,'\0'))};
              }
              else if(url.pathname==='/search'&&url.searchParams.get('q')==='Moved')error='lnreader-site-moved';
              else if(url.pathname==='/search'&&url.searchParams.get('q')==='No result'){data={text:'',status:404,url:url.href};}
              else if(url.pathname==='/search'&&url.searchParams.get('q')==='Blocked'){data={text:'<title>Just a moment...</title><form id="challenge-form"></form>'};}
              else if(url.pathname==='/search'||url.pathname==='/popular'){data={text:JSON.stringify(novels)};}
              else if(url.pathname.startsWith('/novel/')){
                const id=url.pathname.split('/').at(-1);
                if(url.searchParams.get('page')==='2') {
                  data={text:JSON.stringify({chapters:[{name:'Chapter 363',path:'https://fiction.example.org/chapters/'+id+'/363'},
                    {name:'Chapter 364',path:'/chapters/'+id+'/364'}]})};
                  listeners.forEach(fn=>fn({type:'read-result',request:msg.request,data,error}));
                  return;
                }
                const chapterList=Array.from({length:363},(_,i)=>'<li><a href="/chapters/'+id+'/'+(i+1)+ '">'+(i===6?'🔒 ':'')+'Chapter '+(i+1)+'</a></li>').join('');
                // Real public title pages are much larger than the original
                // two-row JSON fixture. Model their chapter and markup sizes.
                data={status:200,url:url.href+'/chapter-index',text:'<body><h1>Pride and Prejudice</h1><p class="summary">Edition '+id+'</p><ol>'+chapterList+
                  '</ol><div data-decoration="'+('metadata-'.repeat(67000))+'"></div></body>'};
              }else if(url.pathname.startsWith('/chapters/')){
                const parts=url.pathname.split('/');
                data={text:btoa('<body><p>Edition '+parts[2]+' chapter '+parts[3]+'</p><script>window.__unsafeNovel=true</script><img src="https://unsafe.example.org/image"><p>A quiet opening paragraph.</p>'+Array.from({length:40},(_,i)=>'<p>Reading paragraph '+i+'</p>').join('')+'<script src="/cdn-cgi/challenge-platform/not-content.js"></script></body>')};
              }else error='unavailable';
            }
            listeners.forEach(fn=>fn({type:'read-result',request:msg.request,data,error}));
          });
        }
      };
    }.toString()})();`});
    await page.route('**/*',route=>{
      const url=route.request().url();
      if(url.startsWith(origin+'/')||url.startsWith(origin.replace('127.0.0.1','localhost')+'/tsugi-books/'))return route.continue();
      network.push(url);
      const headers={'access-control-allow-origin':'*'};
      if(url==='https://api.github.com/repos/LNReader/lnreader-plugins/git/ref/heads/plugins/v3.0.0')
        return route.fulfill({headers,json:{ref:'refs/heads/plugins/v3.0.0',object:{type:'commit',sha:revision}}});
      if(url===base+'/'+revision+'/.dist/plugins.min.json')return route.fulfill({headers,json:compareNovelSourcery?[
        ...manifest,{id:'alternatefixture',name:'LNReader alternative',lang:'English',site:'https://alternate.example.org/',
          version:'1.0.0',url:base+'/plugins/v3.0.0'+alternatePackage},
      ]:manifest});
      if(url===base+'/'+revision+packagePath)return route.fulfill({headers,contentType:'text/plain',body:program});
      if(url===base+'/'+revision+alternatePackage)return route.fulfill({headers,contentType:'text/plain',
        body:program.replaceAll('fiction.example.org','alternate.example.org').replaceAll('publicfixture','alternatefixture')});
      if(url==='https://api.github.com/repos/NovelSourcery/extensions/git/ref/heads/repo')
        return route.fulfill({headers,json:{ref:'refs/heads/repo',object:{type:'commit',sha:companionRevision}}});
      if(url===`https://raw.githubusercontent.com/NovelSourcery/extensions/${companionRevision}/index.json`)
        return route.fulfill({headers,json:{extensionList:{extensions:[{isNovel:true,contentWarning:'CONTENT_WARNING_SAFE',resources:{jarUrl:'https://example.org/ignore.jar'},
          sources:['https://fiction.example.org/list','https://alternate.example.org/','https://missing.example.org/'].map(homeUrl=>({homeUrl}))}]}}});
      if(url==='https://api.github.com/repos/OtherReader/fiction-sources/git/ref/tags/v3')
        return route.fulfill({headers,json:{ref:'refs/tags/v3',object:{type:'commit',sha:secondRevision}}});
      if(url===secondBase+'/'+secondRevision+'/.dist/plugins.min.json')return route.fulfill({headers,json:[
        {...manifest[0],name:'Second Fixture Fiction',url:secondBase+'/refs/tags/v3'+packagePath},
      ]});
      if(url===secondBase+'/'+secondRevision+packagePath)return route.fulfill({headers,contentType:'text/plain',body:program});
      return route.abort();
    });
    const read=page.locator('[data-page="read"]'),books=page.locator('[data-page="books"]');
    const shelf=books.locator('[data-ui="tsugi-light-novels"]');
    const picker=shelf.locator('[data-ui="lnreader-extensions"]');
    async function enter() {
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      await read.getByRole('button',{name:'Light Novels',exact:true}).click();
      await shelf.waitFor();
      assert.equal(await books.getByRole('heading',{name:'Books',exact:true}).count(),0,'Light Novels opens independently from the manga rail');
    }
    await enter();
    const novelNav=shelf.getByRole('navigation',{name:'Light Novels views'});
    await books.getByRole('navigation',{name:'Reading sections',exact:true}).getByRole('button',{name:'Browse sources',exact:true}).click();
    assert.equal(await novelNav.getByRole('button',{name:'Sources',exact:true}).getAttribute('aria-current'),'page','sidebar and in-pane actions use the same source destination');
    await picker.getByText('No installed sources yet.',{exact:true}).waitFor();
    assert.equal(await picker.getByRole('button',{name:/^(Find|Browse) extensions$/}).count(),1,'empty Sources shows one clear setup action');
    await novelNav.getByRole('button',{name:'Reading settings',exact:true}).click();
    const defaults=shelf.locator('[data-ui="novel-reader-settings"]');
    await defaults.getByRole('radio',{name:'Sepia',exact:true}).check();
    await defaults.getByLabel('Typeface',{exact:true}).selectOption('serif');
    await defaults.getByRole('slider',{name:'Text size',exact:true}).press('End');
    await defaults.getByRole('checkbox',{name:'Use left and right arrows to change chapters'}).uncheck();
    const preview=shelf.locator('.tsugi-novel-setting-preview .tsugi-lnreader-copy');
    assert.equal(await preview.evaluate(node=>getComputedStyle(node).backgroundColor),'rgb(245, 239, 220)');
    const upload=defaults.getByLabel('Upload font',{exact:true});
    assert.deepEqual(await upload.evaluate(node=>{const style=getComputedStyle(node.closest('label'));return [style.backgroundColor,style.borderRadius];}),['rgb(245, 245, 245)','999px']);
    await upload.setInputFiles({name:'invalid.woff2',mimeType:'font/woff2',buffer:Buffer.from('bad font payload without font data')});
    await defaults.getByRole('alert').filter({hasText:'Choose a valid TTF, OTF, or WOFF2 font.'}).waitFor();
    assert.equal(await defaults.getByLabel('Typeface',{exact:true}).inputValue(),'serif');
    const font=await readFile(new URL('../src/assets/design/interface-regular.woff2',import.meta.url));
    await upload.setInputFiles({name:'Fixture Face.woff2',mimeType:'font/woff2',buffer:font});
    await preview.locator('xpath=self::*[starts-with(@data-novel-font,"upload-")]').waitFor();
    const fontChoice=await defaults.getByLabel('Typeface',{exact:true}).inputValue();
    const customFamily='TsugiNovel-'+fontChoice.slice('upload-'.length);
    const fontPainted=async target=>target.evaluate((node,family)=>getComputedStyle(node).fontFamily.includes(family)&&
      Array.from(document.fonts).some(face=>face.family===family&&face.status==='loaded'),customFamily);
    assert.ok(await fontPainted(preview),'imported font loads and is applied in the preview');
    await defaults.getByText('Fine typography and margins',{exact:true}).press('Enter');
    await defaults.getByRole('slider',{name:'Letter spacing',exact:true}).press('End');
    await defaults.getByRole('slider',{name:'Word spacing',exact:true}).press('End');
    await defaults.getByRole('slider',{name:'First-line indent',exact:true}).press('End');
    await defaults.getByRole('slider',{name:'Extra side margins',exact:true}).press('End');
    await defaults.getByRole('checkbox',{name:'Show chapter progress',exact:true}).check();
    const typography=await preview.locator('p').first().evaluate(node=>{
      const css=getComputedStyle(node);
      return [css.letterSpacing,css.wordSpacing,css.textIndent];
    });
    assert.deepEqual(typography,['4.08px','10.88px','102px'],'fine typography paints the real preview');
    if(screenshotDir) {await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'light-novel-settings-1440.png')});}
    for(const width of [1024,768,390]){
      await page.setViewportSize({width,height:900});
      assert.ok(await defaults.evaluate(node=>node.scrollWidth<=node.clientWidth+1),'settings fit at '+width);
      if(screenshotDir&&width===390)await page.screenshot({path:join(screenshotDir,'light-novel-settings-shelf-390.png')});
    }
    await page.setViewportSize({width:1440,height:900});
    await novelNav.getByRole('button',{name:'Your shelf',exact:true}).click();
    await shelf.getByRole('button',{name:'Add light novel',exact:true}).click();
    const form=shelf.getByRole('form',{name:'Add light novel',exact:true});
    await form.getByLabel('Novel title',{exact:true}).fill('Pride and Prejudice');
    await form.getByLabel('Volumes read',{exact:true}).fill('3');
    await form.getByLabel('Chapters read',{exact:true}).fill('19');
    await form.getByLabel('Choose local ebook',{exact:true}).setInputFiles({name:'Existing edition.epub',mimeType:'application/epub+zip',buffer:epubFixture()});
    await shelf.getByRole('status').filter({hasText:'Local ebook added'}).waitFor();
    await form.getByRole('button',{name:'Save light novel',exact:true}).click();
    const list=shelf.getByRole('list',{name:'Saved light novels'}),card=list.getByRole('listitem').filter({hasText:'Pride and Prejudice'});
    await (await novelCardMenu(page,card)).getByRole('menuitem',{name:'Open local edition',exact:true}).waitFor();
    await page.keyboard.press('Escape');
    const rawRow=await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-light-novels-v1')).entries[0]);
    assert.ok(rawRow.bookId);
    await card.getByRole('button',{name:'Find sources for Pride and Prejudice',exact:true}).click();
    await picker.getByRole('button',{name:'Load repository',exact:true}).click();
    const available=picker.getByRole('list',{name:'Available novel extensions'});
    await available.getByRole('button',{name:'Install Fixture Fiction',exact:true}).waitFor();
    assert.ok(!network.some(url=>url.endsWith(packagePath)),'a manifest listing never downloads an unselected extension');
    await available.getByRole('button',{name:'Install Fixture Fiction',exact:true}).click();
    const installed=picker.getByRole('list',{name:'Installed novel extensions'});
    const browseNow=installed.getByRole('button',{name:'Browse',exact:true});
    await browseNow.waitFor();
    await picker.getByText('LNReader/lnreader-plugins',{exact:true}).waitFor();
    assert.equal(await picker.getByRole('searchbox',{name:'Filter available novel extensions'}).count(),0,'no inert extension filters once the repository is exhausted');
    await page.waitForFunction(()=>document.activeElement?.hasAttribute('data-browse-installed'));
    const health = installed.locator('[data-ui="source-health-label"]');
    await health.filter({hasText:'Not checked'}).waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.action?.url==='https://fiction.example.org/popular?page=1').length),0,'install does not check the source');
    await installed.getByRole('button',{name:'Check source',exact:true}).click();
    await health.filter({hasText:'Online'}).waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.action?.url==='https://fiction.example.org/popular?page=1').length),1,'one bounded catalogue operation verifies the source');
    await browseNow.focus();
    if(screenshotDir) {await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'light-novel-extensions-1440.png')});}
    await page.setViewportSize({width:390,height:700});
    assert.ok(await picker.evaluate(el=>el.clientWidth+1>=el.scrollWidth),'extensions fit a compact window');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-extensions-390.png')});
    await page.setViewportSize({width:1440,height:900});
    await page.keyboard.press('Enter');
    const search=picker.getByRole('form',{name:'Search installed novel sources'});
    const box=search.getByRole('searchbox',{name:'Novel title or author',exact:true});
    const editions=picker.getByRole('list',{name:'Matching source editions'});
    for(const width of [2048,440]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      const layout=await search.evaluate(form=>{
        const field=form.querySelector('[data-tsugi-search]');
        const workspace=form.closest('[data-ui="lnreader-extensions"]');
        const title=workspace.querySelector('.tsugi-novel-workspace-heading');
        const submit=form.querySelector('button[type="submit"]');
        const f=field.getBoundingClientRect(), a=submit.getBoundingClientRect();
        const section=workspace.getBoundingClientRect(), heading=title.getBoundingClientRect();
        const close=[...document.querySelectorAll('button[data-name="close"]')].find(button=>button.getClientRects().length)?.getBoundingClientRect();
        return {
          frames:form.querySelectorAll('[data-tsugi-search]').length,
          icons:field.querySelectorAll('svg').length,
          headingGap:f.top-heading.bottom,
          gutterDelta:f.left-heading.left,
          fieldHeight:f.height,
          buttonHeight:a.height,
          centerDelta:Math.abs(f.top+f.height/2-a.top-a.height/2),
          rightClearance:innerWidth-section.right,
          closeClearance:close ? heading.top-close.bottom : null,
          maxWidth:form.getBoundingClientRect().width,
          fits:a.right<=section.right+1 && f.right<=a.left,
        };
      });
      assert.equal(layout.frames,1,'novel search has one frame, never a search nested inside another');
      assert.equal(layout.icons,1,'the shared compact search renders a single icon');
      assert.ok(layout.fits&&Math.abs(layout.gutterDelta)<=1&&layout.headingGap>=0&&layout.headingGap<=32,JSON.stringify(layout));
      assert.ok(layout.fieldHeight>=44&&layout.buttonHeight>=44&&layout.centerDelta<=1&&layout.maxWidth<=576&&layout.rightClearance>=0,JSON.stringify(layout));
      if(layout.closeClearance!==null)assert.ok(layout.closeClearance>=8,JSON.stringify(layout));
      await box.focus();
      assert.equal(await box.evaluate(el=>el===document.activeElement),true);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-source-search-'+width+'.png')});
    }
    await page.setViewportSize({width:1440,height:900});
    await box.fill('');
    await search.getByRole('button',{name:'Browse',exact:true}).click();
    await editions.waitFor();
    await box.fill('Moved');
    await search.getByRole('button',{name:'Search',exact:true}).click();
    await picker.getByText('This source has moved to another site.',{exact:false}).waitFor();
    await box.fill('Blocked');
    await box.press('Enter');
    await picker.getByText('This site did not allow the request.',{exact:false}).waitFor();
    await picker.locator('[data-health="limited"]').filter({hasText:'Limited'}).waitFor();
    assert.equal(await picker.getByRole('button',{name:'More results',exact:true}).count(),0,'no result navigation on the first-page error');
    await box.fill('No result');
    await search.getByRole('button',{name:'Search',exact:true}).click();
    await picker.getByText('No titles matched.',{exact:true}).waitFor();
    await box.fill('Pride and Prejudice');
    await search.getByRole('button',{name:'Search',exact:true}).click();
    const edition2=editions.locator('[data-source-edition="/novel/42671"]');
    await edition2.getByRole('button',{name:'View chapters for Pride and Prejudice',exact:true}).waitFor();
    assert.equal(await editions.getByRole('listitem').count(),2);
    assert.equal(await editions.getByText('/novel/42671',{exact:true}).count(),0,'internal provider paths stay out of the catalogue');
    await edition2.getByText('Listing 2',{exact:false}).waitFor();
    const cover=edition2.locator('.tsugi-novel-cover img');
    await cover.waitFor();
    assert.equal(await cover.evaluate(async img=>(await (await fetch(img.src)).arrayBuffer()).byteLength),2_056_853);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-source-grid-1440.png')});
    await page.setViewportSize({width:390,height:700});
    assert.ok(await editions.evaluate(el=>el.clientWidth+1>=el.scrollWidth),'source grid fits a compact window');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-source-grid-390.png')});
    await page.setViewportSize({width:1440,height:900});
    const artworkLookups=()=>network.filter(url=>url.includes('api.mangabaka.org')||url.includes('openlibrary.org/search.json'));
    const beforeEditionArt=artworkLookups();
    await edition2.getByRole('button',{name:'View chapters for Pride and Prejudice',exact:true}).click();
    await picker.getByText('Edition 42671',{exact:true}).waitFor();
    await assertFlatDetailBack(picker.getByRole('button',{name:'Back to results',exact:true}),'Light novel detail');
    await picker.getByRole('button',{name:'Back to results',exact:true}).click();
    assert.equal(await box.inputValue(),'Pride and Prejudice');
    await page.waitForFunction(()=>document.activeElement?.closest('[data-source-edition]')?.getAttribute('data-source-edition')==='/novel/42671');
    await page.keyboard.press('Enter');
    await picker.getByText('Edition 42671',{exact:true}).waitFor();
    assert.equal(await picker.getByRole('button',{name:'Chapter 7, locked by source',exact:true}).isDisabled(),true);
    assert.ok(!await page.evaluate(()=>window.__readerFixture.nativeMessages.some(msg=>msg.action?.url?.endsWith('/42671/7'))));
    await picker.getByRole('button',{name:'Chapter 363',exact:true}).waitFor();
    const chapterFilter=picker.getByRole('searchbox',{name:'Find a chapter',exact:true});
    await chapterFilter.fill('Chapter 363');
    assert.equal(await picker.getByRole('list',{name:'Source chapters',exact:true}).getByRole('listitem').count(),1);
    await chapterFilter.fill('');
    await picker.locator('.reader-edition-hero [data-ui="series-backdrop"][data-artwork-provider="source"] img').waitFor();
    assert.deepEqual(artworkLookups(),beforeEditionArt,'working novel source cover is reused without a title lookup');
    const back=picker.getByRole('button',{name:'Back to results',exact:true});
    const startReading=picker.getByRole('button',{name:'Start reading',exact:true});
    await page.emulateMedia({reducedMotion:'no-preference'});
    await startReading.hover();
    const startBox=await startReading.boundingBox();
    await page.mouse.move(startBox.x+startBox.width*.8,startBox.y+startBox.height*.65);
    await page.waitForFunction(button=>parseFloat(getComputedStyle(button.querySelector('span')).translate)>0,await startReading.elementHandle());
    assert.deepEqual(await startReading.boundingBox(),startBox,'magnetic content neither translates nor resizes the button hit target');
    assert.ok(await startReading.evaluate(button=>button.hasAttribute('data-magnetic')&&parseFloat(button.style.getPropertyValue('--magnet-x'))<=3));
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-edition-magnetic.png'),animations:'disabled'});
    await page.mouse.move(2,2);
    assert.equal(await startReading.evaluate(button=>button.style.getPropertyValue('--magnet-x')),'0px');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.mouse.move(startBox.x+startBox.width*.8,startBox.y+startBox.height*.65);
    assert.equal(await startReading.evaluate(button=>getComputedStyle(button.querySelector('span')).translate),'none','reduced motion keeps the label still');
    for(const width of [1440,1024,768,390]){
      await page.setViewportSize({width,height:900});
      const geometry=await back.evaluate(button=>({button:button.getBoundingClientRect().width,container:button.parentElement.clientWidth}));
      assert.ok(geometry.button<geometry.container*0.75,'detail navigation does not stretch across the edition at '+width);
      assert.ok(await startReading.evaluate(button=>button.classList.contains('tsugi-series-primary')),'reading is the primary edition action as in Manga');
      assert.ok(await picker.evaluate(el=>el.clientWidth+1>=el.scrollWidth),'edition fits at '+width);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-edition-'+width+'.png')});
    }
    await page.setViewportSize({width:1440,height:900});
    await picker.getByRole('button',{name:'Link this edition',exact:true}).click();
    await picker.getByRole('button',{name:'Chapter 2',exact:true}).click();
    await picker.getByText('Edition 42671 chapter 2',{exact:true}).waitFor();
    const copy=picker.locator('.tsugi-lnreader-copy');
    const chapterHeading=picker.getByRole('heading',{name:'Chapter 2',exact:true});
    assert.equal(await copy.getAttribute('data-novel-paper'),'paper');
    assert.equal(await copy.getAttribute('data-novel-font'),fontChoice);
    assert.ok(await fontPainted(copy),'the chapter uses the actual imported face');
    assert.equal(await copy.evaluate(node=>getComputedStyle(node).fontSize),'34px');
    assert.equal(await copy.locator('[data-paragraph="1"]').evaluate(node=>getComputedStyle(node).textIndent),'102px');
    const progress=picker.getByRole('slider',{name:'Jump to chapter progress',exact:true});
    await progress.waitFor();
    const firstProgress=Number(await progress.inputValue());
    await chapterHeading.press('ArrowRight');
    await chapterHeading.waitFor();
    await page.setViewportSize({width:390,height:420});
    const trigger=picker.getByRole('button',{name:'Reading settings for this chapter',exact:true});
    if(await trigger.getAttribute('aria-expanded')!=='true')await trigger.click();
    const readingSettings=picker.getByRole('complementary',{name:'Reader settings',exact:true});
    await readingSettings.waitFor();
    assert.ok(await readingSettings.evaluate(node=>{const b=node.getBoundingClientRect();return b.width+8<=innerWidth&&b.height+8<=innerHeight;}));
    if(screenshotDir) await page.screenshot({path:join(screenshotDir,'light-novel-settings-390.png')});
    await readingSettings.getByRole('radio',{name:'Dark',exact:true}).check();
    await readingSettings.getByRole('slider',{name:'Text size',exact:true}).press('ArrowLeft');
    await readingSettings.getByRole('button',{name:'Close settings',exact:true}).click();
    await readingSettings.waitFor({state:'hidden'});
    assert.equal(await copy.getAttribute('data-novel-paper'),'dark');
    assert.equal(await copy.evaluate(node=>getComputedStyle(node).fontSize),'33px');
    await page.setViewportSize({width:1440,height:900});
    await picker.getByRole('button',{name:'Find in chapter',exact:true}).click();
    const find=picker.getByRole('form',{name:'Find in this chapter',exact:true});
    await find.getByRole('searchbox',{name:'Find chapter text',exact:true}).fill('paragraph 11');
    await find.getByRole('button',{name:'Next match',exact:true}).click();
    await picker.locator('[data-novel-search-current]').filter({hasText:'Reading paragraph 11'}).waitFor();
    await find.getByRole('button',{name:'Close search',exact:true}).click();
    await picker.getByRole('button',{name:'Chapter list',exact:true}).click();
    await picker.getByRole('button',{name:'Resume chapter',exact:true}).waitFor();
    await chapterFilter.fill('Chapter 363');
    await picker.getByRole('button',{name:'Jump to current',exact:true}).click();
    assert.equal(await chapterFilter.inputValue(),'');
    const resumeRow=picker.getByRole('button',{name:'Chapter 2',exact:true});
    assert.equal(await resumeRow.getAttribute('aria-current'),'location');
    for(const width of [2048,390]) {
      await page.setViewportSize({width,height:width===2048?1124:780});
      await resumeRow.scrollIntoViewIfNeeded();
      const colors=await resumeRow.evaluate(open=>{
        const item=open.closest('li'), other=item.nextElementSibling;
        const checkbox=item.querySelector('input'), actions=item.querySelector('.tsugi-novel-chapter-actions');
        const rect=item.getBoundingClientRect();
        const probe=item.ownerDocument.createElement('span');
        probe.style.backgroundColor='var(--tsugi-row-active)';
        item.append(probe);
        const expected=getComputedStyle(probe).backgroundColor;
        probe.remove();
        return {
          row:getComputedStyle(item).backgroundColor,
          sibling:getComputedStyle(other).backgroundColor, expected,
          children:[checkbox,open,actions].map(node=>getComputedStyle(node).backgroundColor),
          inset:getComputedStyle(item,'::before').insetInlineStart,
          shadow:getComputedStyle(open).boxShadow,
          fit:checkbox.getBoundingClientRect().left>=rect.left&&actions.getBoundingClientRect().right<=rect.right,
        };
      });
      assert.equal(colors.row,colors.expected,'active paint belongs to the entire list item, including selection and actions');
      assert.notEqual(colors.sibling,colors.row,'a non-current row does not inherit the active paint');
      assert.deepEqual(colors.children.slice(1),['rgba(0, 0, 0, 0)','rgba(0, 0, 0, 0)'],'no inner rectangles cut the highlight');
      assert.equal(colors.inset,'0px');
      assert.equal(colors.shadow,'none');
      assert.equal(colors.fit,true,'checkbox and action rail stay within the highlight at '+width);
      if(screenshotDir) {
        await picker.locator('.tsugi-novel-subheading').evaluate(el=>el.scrollIntoView({block:'start'}));
        await page.screenshot({path:join(screenshotDir,'light-novel-current-row-'+width+'.png'),animations:'disabled'});
      }
    }
    await page.setViewportSize({width:1440,height:900});
    await resumeRow.click();
    await picker.getByRole('heading',{name:'Chapter 2',exact:true}).waitFor();
    assert.equal(await picker.locator('article script').count(),0);
    assert.ok(!network.some(url=>url.startsWith('https://unsafe.example.org')||url.includes('/cdn-cgi/')));
    assert.ok(await page.evaluate(()=>window.__readerFixture.nativeMessages.some(msg=>msg.action?.url==='https://fiction.example.org/popular?page=1')));
    assert.equal(await page.evaluate(()=>window.__unsafeNovel),undefined);
    if(screenshotDir) {await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,'light-novel-extension-reader-1440.png')});}
    await page.setViewportSize({width:390,height:650});
    assert.ok(await picker.evaluate(el=>el.clientWidth+1>=el.scrollWidth));
    const readingTools=picker.locator('.rd-footer');
    assert.ok(await readingTools.evaluate(el=>el.getBoundingClientRect().height<=88),'compact controls leave space for the chapter text');
    await readingTools.getByRole('button',{name:'Next chapter',exact:true}).waitFor();
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-extension-reader-390.png')});
    await picker.locator('[data-paragraph="24"]').evaluate(el=>el.scrollIntoView({block:'start'}));
    await page.waitForFunction(start=>Number(document.querySelector('.rd-footer-position input[type=range]')?.value)>start,firstProgress);
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-lnreader-shelf-links-v1'))[0]?.[1].paragraph>=18);
    // Two scroll events in the same frame can occur during hands-free
    // reading. The last event is still throttled when the app is closed.
    const savedParagraph=await picker.evaluate(node=>{
      let scroller=node.querySelector('article').parentElement;
      while(scroller&&!/(auto|scroll)/.test(getComputedStyle(scroller).overflowY))scroller=scroller.parentElement;
      scroller??=window;
      const current=()=>JSON.parse(localStorage.getItem('tsugi-lnreader-shelf-links-v1'))[0][1].paragraph;
      const move=at=>{
        node.querySelector('[data-paragraph="'+at+'"]').scrollIntoView({block:'start',behavior:'instant'});
        scroller.dispatchEvent(new Event('scroll'));
      };
      move(28);
      const prior=current();
      move(34);
      if(current()!==prior||prior>=32)throw Error('expected a pending paragraph update before pagehide');
      window.dispatchEvent(new Event('pagehide'));
      return current();
    });
    assert.ok(savedParagraph>=32,'pagehide persists the last throttled paragraph without waiting for its timer');
    await enter();
    await card.getByText('Chapters read: 19',{exact:true}).waitFor();
    assert.equal(await card.count(),1);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-light-novels-v1')).entries[0].bookId),rawRow.bookId);
    const shelfHero=shelf.locator('.tsugi-landscape-spotlight[data-artwork-mode="featured"]');
    const pageArt=shelfHero.locator('[data-ui="series-backdrop"][data-artwork-kind="cover"] img');
    const bookJacket=shelfHero.locator('.tsugi-spotlight-source-cover img');
    await pageArt.waitFor();
    await bookJacket.waitFor();
    const readerViewport=page.viewportSize();
    for(const width of [2560,440]) {
      await page.setViewportSize({width,height:width===2560?1440:820});
      assert.equal(await pageArt.evaluate(img=>getComputedStyle(img).filter),'brightness(0.75) blur(4px)','the oversized source-cover backdrop is softened on the Light Novel shelf');
      assert.equal(await bookJacket.evaluate(img=>getComputedStyle(img).filter),'none','the source jacket stays sharp');
      const geometry=await shelfHero.evaluate(node=>{
        const art=node.querySelector('.tsugi-spotlight-backdrop').getBoundingClientRect();
        const content=node.closest('.tsugi-reading-content');
        const surface=content.getBoundingClientRect();
        const nav=node.querySelector('.tsugi-novel-destinations');
        const bounds=nav.getBoundingClientRect(),title=node.querySelector('h1').getBoundingClientRect();
        const native=document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
        const buttons=[...nav.querySelectorAll('button')].map(button=>{const box=button.getBoundingClientRect();return {size:box.height,right:box.right,fit:box.left>=bounds.left&&box.right<=bounds.right+1&&box.top>=bounds.top&&box.bottom<=bounds.bottom+1};});
        const active=nav.querySelector('button[aria-current="page"]');
        const marker=nav.querySelector('.tsugi-selection-glide[data-ready]:not([hidden])');
        const activeFill=getComputedStyle(marker??active).backgroundColor;
        return {activeFill,top:art.top,edgeGap:[art.left-surface.left,surface.right-art.right],titleGap:bounds.top-title.bottom,
          clearance:title.top-native.bottom,tint:getComputedStyle(nav).backgroundColor,buttons,unusedEnd:bounds.right-Math.max(...buttons.map(button=>button.right)),overflow:content.scrollWidth-content.clientWidth};
      });
      assert.ok(Math.abs(geometry.top)<=1&&geometry.edgeGap.every(gap=>Math.abs(gap)<=1)&&geometry.overflow<=1,
        'light novel artwork fills the canvas under the titlebar: '+JSON.stringify(geometry));
      assert.ok(geometry.buttons.length>=4&&geometry.buttons.every(button=>button.size>=44&&button.fit)
        &&geometry.titleGap>=8&&geometry.clearance>=8&&geometry.tint==='rgba(0, 0, 0, 0)'&&geometry.activeFill!=='rgba(0, 0, 0, 0)',
        'the unboxed controls retain a visible selection, clickable targets and titlebar clearance: '+JSON.stringify(geometry));
      if(width>760)assert.ok(geometry.unusedEnd>=0&&geometry.unusedEnd<=6,'desktop bar ends just after the last control: '+JSON.stringify(geometry));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'reader-light-novel-shelf-art-'+width+'.png'),animations:'disabled'});
    }
    if(readerViewport)await page.setViewportSize(readerViewport);
    await shelf.getByRole('button',{name:'Resume reading Pride and Prejudice',exact:true}).click();
    await picker.getByRole('heading',{name:'Chapter 2',exact:true}).waitFor();
    assert.equal(await copy.getAttribute('data-novel-paper'),'dark');
    assert.equal(await copy.evaluate(node=>getComputedStyle(node).fontSize),'33px');
    assert.ok(await fontPainted(copy),'a reload reads the persisted font bytes before restoring a chapter position');
    await page.waitForFunction(at=>{
      const row=document.querySelector('[data-paragraph="'+at+'"]');
      const box=row?.getBoundingClientRect();return box&&box.top>=0&&box.top<innerHeight;
    },savedParagraph);
    assert.ok(await page.evaluate(()=>!!JSON.parse(localStorage.getItem('tsugi-lnreader-shelf-links-v1'))[0]?.[1].chapter));
    await picker.getByRole('button',{name:'Chapter list',exact:true}).click();
    await picker.getByRole('button',{name:'Resume chapter',exact:true}).waitFor();
    await chapterFilter.fill('Chapter 363');
    await picker.getByRole('button',{name:'Chapter 363',exact:true}).click();
    await picker.getByRole('heading',{name:'Chapter 363',exact:true}).waitFor();
    await picker.getByRole('button',{name:'Chapter list',exact:true}).click();
    await picker.getByRole('button',{name:'Chapter 363',exact:true}).and(picker.locator('[aria-current="location"]:focus')).waitFor();
    assert.equal(await chapterFilter.inputValue(),'Chapter 363','return retains a matching chapter filter');
    await picker.getByRole('button',{name:'Chapter 363',exact:true}).click();
    await picker.getByRole('heading',{name:'Chapter 363',exact:true}).waitFor();
    await picker.getByRole('button',{name:'Next chapter',exact:true}).click();
    await picker.getByRole('heading',{name:'Chapter 364',exact:true}).waitFor();
    await picker.getByText('Edition 42671 chapter 364',{exact:true}).waitFor();
    await picker.getByRole('button',{name:'Chapter list',exact:true}).click();
    await picker.getByRole('button',{name:'Chapter 364',exact:true}).and(picker.locator('[aria-current="location"]:focus')).waitFor();
    assert.equal(await chapterFilter.inputValue(),'','return clears a filter that hides the newly current chapter');
    assert.ok(await page.evaluate(()=>window.__readerFixture.nativeMessages.some(msg=>msg.action?.url==='https://fiction.example.org/novel/42671?page=2')));
    await novelNav.getByRole('button',{name:'Extensions',exact:true}).click();
    const repoUrl=picker.getByLabel('Repository URL',{exact:true});
    if(await repoUrl.isHidden()) await picker.getByRole('button',{name:'Extension repository',exact:true}).click();
    await repoUrl.fill(tagRepo);
    await picker.getByRole('button',{name:'Load repository',exact:true}).click();
    await available.getByRole('button',{name:'Install Second Fixture Fiction',exact:true}).waitFor();
    assert.equal(await installed.getByText('Fixture Fiction',{exact:true}).count(),1,'switching repositories keeps installed editions');
    assert.ok(!network.some(url=>url.startsWith(secondBase)&&url.endsWith(packagePath)),'preview never downloads a bundle');
    const approveCount=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.action?.kind==='novel-approve').length);
    const beforeDuplicate=await approveCount();
    await available.getByRole('button',{name:'Install Second Fixture Fiction',exact:true}).click();
    await picker.getByRole('alert').filter({hasText:'This exact extension is already installed from another repository.'}).waitFor();
    assert.equal(await approveCount(),beforeDuplicate,'identical bundle does not replace the first repository’s native approval');
    await picker.getByRole('button',{name:'Extension repository',exact:true}).click();
    const savedRepos=picker.getByLabel('Saved repositories',{exact:true});
    await savedRepos.waitFor();
    assert.equal(await savedRepos.locator('option').count(),3,'two loaded repositories plus the manual-entry option');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-repository-switch-390.png')});
    await savedRepos.selectOption(base+'/plugins/v3.0.0/.dist/plugins.min.json');
    assert.equal(await repoUrl.inputValue(),base+'/plugins/v3.0.0/.dist/plugins.min.json');
    await repoUrl.fill(novelSourcery);
    await picker.getByRole('button',{name:'Load repository',exact:true}).click();
    const alt=picker.getByRole('button',{name:'Find matching LNReader extensions',exact:true});
    await alt.waitFor();
    assert.ok(!network.some(url=>url.includes('/NovelSourcery/')),'preview only starts on explicit action');
    compareNovelSourcery=true;
    await alt.click();
    await picker.getByRole('status').filter({hasText:'LNReader matches: 2. Ambiguous: 0. No match: 1.'}).waitFor();
    const altInstall=available.getByRole('button',{name:'Install LNReader alternative',exact:true});
    await altInstall.waitFor();
    assert.ok(!network.some(url=>url.endsWith(alternatePackage)||url.endsWith('.jar')||url.endsWith('.apk')||url===novelSourcery));
    await altInstall.click();
    await installed.getByText('LNReader alternative',{exact:true}).waitFor();
    assert.ok(network.includes(base+'/'+revision+alternatePackage),'ordinary exact-revision LNReader install, not JVM loading');
    await enter();
    await novelNav.getByRole('button',{name:'Extensions',exact:true}).click();
    assert.equal(await repoUrl.inputValue(),tagRepo,'last successful repository persists, not an incompatible input');
    assert.equal(await savedRepos.locator('option').count(),3);
    await novelNav.getByRole('button',{name:'Reading settings',exact:true}).click();
    await defaults.getByRole('button',{name:'Remove selected font',exact:true}).click();
    await defaults.getByRole('button',{name:'Remove selected font',exact:true}).waitFor({state:'hidden'});
    assert.equal(await defaults.getByLabel('Typeface',{exact:true}).inputValue(),'app','removal switches back to the app face');
    assert.equal(await defaults.getByLabel('Typeface',{exact:true}).locator('option').filter({hasText:'Fixture Face'}).count(),0);
    await defaults.getByRole('button',{name:'Reset Light Novel settings',exact:true}).click();
    assert.equal(await defaults.getByRole('checkbox',{name:'Show chapter progress',exact:true}).isChecked(),false);
    assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-light-novels-v1')).entries[0].bookId),rawRow.bookId);
    await novelNav.getByRole('button',{name:'Your shelf',exact:true}).click();
    await shelf.getByRole('button',{name:'Resume reading Pride and Prejudice',exact:true}).click();
    await picker.getByRole('heading',{name:'Chapter 364',exact:true}).waitFor();
    await picker.getByRole('button',{name:'All media',exact:true}).evaluate(node=>{
      node.closest('.tsugi-reader-desk').querySelector('[data-paragraph="12"]').scrollIntoView({block:'start',behavior:'instant'});
      node.click();
    });
    await page.locator('[data-page="desktop-landing"]').waitFor();
    const exitLink=await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-lnreader-shelf-links-v1'))[0][1]);
    assert.match(exitLink.chapter,/\/42671\/364$/,'Home preserves the exact linked chapter');
    assert.ok(Math.abs(exitLink.paragraph-12)<=1,'Home captures the linked chapter position before the next scroll event');
    await page.evaluate(()=>new Promise((resolve,reject)=>{
      const open=indexedDB.open('tsugi-lnreader-sources-v1',1);
      open.onerror=()=>reject(open.error);
      open.onsuccess=()=>{
        const db=open.result, transaction=db.transaction('novelExtensions','readwrite');
        transaction.oncomplete=()=>{db.close();resolve();};
        transaction.onerror=transaction.onabort=()=>{db.close();reject(transaction.error);};
        const sources=transaction.objectStore('novelExtensions'), first=sources.getAll(undefined,1);
        first.onsuccess=()=>{
          for(let index=1;index<=6;index++)sources.put({...first.result[0],sourceKey:'filter-fixture-'+index,name:'Fixture source '+index});
        };
      };
    }));
    await page.locator('[data-page="desktop-landing"] .tsugi-world-card[data-world="read"]').click();
    await shelf.waitFor();
    assert.equal(await picker.locator('.tsugi-reader-desk:visible').count(),0,'returning through All media opens the shelf, not a stale reader');
    await novelNav.getByRole('button',{name:'Sources',exact:true}).click();
    assert.deepEqual(await page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-lnreader-shelf-links-v1'))[0][1]),exitLink,
      'opening sources after re-entry leaves the saved chapter and paragraph intact');
    const sourceList=picker.getByRole('list',{name:'Installed novel sources'});
    const filterBox=picker.getByRole('searchbox',{name:'Filter installed sources'});
    await filterBox.waitFor();
    assert.equal(await sourceList.getByRole('listitem').count(),8);
    const beforeFilter=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.action?.kind==='novel-get').length);
    await filterBox.fill('Fixture source 4');
    assert.equal(await sourceList.getByRole('listitem').count(),1);
    await sourceList.getByRole('button',{name:/Fixture source 4/}).waitFor();
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.action?.kind==='novel-get').length),beforeFilter,'filtering names never searches provider titles');
    await filterBox.fill('');
    for(const width of [2048,440]){
      await page.setViewportSize({width,height:width===2048?1124:900});
      const field=await box.boundingBox(), filter=await filterBox.boundingBox(), heading=await picker.getByRole('heading',{name:'Installed sources',exact:true}).boundingBox();
      assert.ok(field&&filter&&heading&&Math.abs(field.x-filter.x)<=1&&Math.abs(heading.x-field.x)<=40&&filter.x+filter.width<=width,'title search and source filter align and fit');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'light-novel-installed-sources-'+width+'.png')});
    }
    assert.deepEqual(errs,[]);
    console.log('PASS: Novel install, exact edition and chapter resume, guest fetch, tagged repository switching, original install preservation, and Tsundoku notice.');
  }finally{await page.close();}
}
