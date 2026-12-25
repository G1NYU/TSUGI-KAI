import assert from 'node:assert/strict';
import { mkdir,readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

// Intentionally bright white/cream synthetic art, rather than a favorable dark
// screenshot. The renderer uses the real detail route and ordinary artwork path.
const bright='<svg xmlns="http://www.w3.org/2000/svg" width="1920" height="1080"><rect width="1920" height="1080" fill="#fff"/><path d="M0 0H560L1920 720V1080H1600Z" fill="#fff5df"/><circle cx="1450" cy="250" r="220" fill="#ffd9bc"/><path d="M920 0H1080L1720 1080H1560Z" fill="#f3e6cf"/></svg>';

export async function verifyKaiDetailReadability({browser,origin,installDesktopFixture,screenshotDir}) {
  const poster=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
  for(const [width,height] of [[2048,1124],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(45000);
    const base=origin+'/contrast-api';
    const user={Id:'contrast-user',Name:'Fixture',Configuration:{},Policy:{EnableUserPreferenceAccess:true}};
    const overview='A traveler ventures across a brilliant coastal landscape to discover the source of a mysterious light. Along the way they learn how seemingly ordinary acts of courage change the course of a community. New companions reveal hidden stories of the ocean, creating a vivid journey through an uncertain world. This original synthetic synopsis is deliberately long enough to check every line and the existing expanded description control.';
    const item={Id:'bright-title',Name:'Bright artwork fixture',Type:'Movie',MediaType:'Video',Overview:overview,ProductionYear:2026,Genres:['Adventure','Drama'],ImageTags:{Primary:'fixture'},BackdropImageTags:['white-backdrop'],RunTimeTicks:1200000000,MediaSources:[],UserData:{Played:false,IsFavorite:false}};
    const nodes=Items=>({Items,TotalRecordCount:Items.length,StartIndex:0});
    try{
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/contrast-api',put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');put('aiostreams-web-servers',[{base,name:'Fixture',logo:null,lastUsed:1}]);put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'contrast-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'contrast-user',DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,'contrast-user');
      }.toString()})();`});
      await page.routeWebSocket(u=>u.pathname.startsWith('/contrast-api/'),()=>{});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
        if(url.origin===origin&&!path.startsWith('/contrast-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        const json=data=>route.fulfill({json:data});
        if(path.endsWith('/System/Info/Public'))return json({ServerName:'Fixture',Id:'contrast-server',aiostreams:{features:{}}});
        if(path.endsWith('/Users/Me'))return json(user);
        if(path.includes('/DisplayPreferences/'))return method==='POST'?route.fulfill({status:204}):json({CustomPrefs:{saved:'1',artBackground:'1'}});
        if(path.includes('/Images/'))return path.includes('/Backdrop')?route.fulfill({contentType:'image/svg+xml',body:bright}):route.fulfill({contentType:'image/webp',body:poster});
        if(path.endsWith('/Items'))return json(nodes([item]));
        if(path.includes('/Items/'))return json(path.endsWith('/'+item.Id)?item:{});
        if(path.endsWith('/UserViews')||path.endsWith('/Genres')||path.endsWith('/Resume'))return json(nodes([]));
        return json({});
      });
      await page.goto(origin+'/#/',{waitUntil:'domcontentloaded'});
      await page.locator('[data-page="home"]:not([inert])').waitFor();
      await page.evaluate(id=>location.hash='/item/'+id,item.Id);
      const detail=page.locator('[data-page="item"]:not([inert]) [data-ui="item-page"]');
      const synopsis=detail.locator('[data-ui="item-heading"] [data-ui="overview"]');
      await synopsis.waitFor();
      await page.waitForFunction(()=>{const art=document.querySelector('[data-page=item]:not([inert]) [data-ui=item-backdrop-image]');return art?.complete&&art.naturalWidth===1920&&parseFloat(getComputedStyle(art).opacity)>.95;});
      await page.evaluate(()=>document.fonts.ready);
      await synopsis.scrollIntoViewIfNeeded();
      const before=await synopsis.evaluate(el=>{
        const rect=r=>({x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom});
        const r=el.getBoundingClientRect(),p=el.querySelector('p'),pr=p.getBoundingClientRect();
        const lines=[];const walk=document.createTreeWalker(p,NodeFilter.SHOW_TEXT);
        while(walk.nextNode()){const node=walk.currentNode;if(!node.textContent.trim())continue;const range=document.createRange();range.selectNodeContents(node);for(const box of range.getClientRects()){if(box.y<pr.bottom&&box.bottom>pr.y)lines.push(rect(box));}}
        const pseudo=getComputedStyle(el,'::before'),style=getComputedStyle(p),hero=el.closest('[data-kai-item-hero]'),art=hero.querySelector('[data-ui=item-backdrop]'),shade=getComputedStyle(art.querySelector('[data-ui=item-backdrop-shade][data-name=side]'));
        return {rect:rect(r),lines,paragraph:rect(pr),color:style.color,pseudo:pseudo.content,gradient:shade.backgroundImage,shadeOpacity:shade.opacity,pointer:getComputedStyle(art).pointerEvents,panel:getComputedStyle(el).backgroundColor,art:rect(art.getBoundingClientRect()),scroll:document.documentElement.scrollWidth,window:innerWidth};
      });
      assert.ok(before.lines.length>0&&before.gradient.includes('radial-gradient')&&Number(before.shadeOpacity)>0&&before.pointer==='none'&&before.pseudo==='none',JSON.stringify(before));
      assert.equal(before.panel,'rgba(0, 0, 0, 0)','no new synopsis panel/background');
      assert.ok(before.rect.x>=0&&before.rect.right<=width+1&&before.scroll<=width+1,JSON.stringify(before));
      assert.ok(before.art.w>=width-2,'continuous hero must cover viewport width');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-detail-bright-${width}.png`),animations:'disabled'});
      // Hide just the text in a witness frame; measure actual rendered pixels
      // beneath every visible line, not merely CSS color declarations.
      const transparent=await page.addStyleTag({content:'[data-ui=item-heading] [data-ui=overview], [data-ui=item-heading] [data-ui=overview] :is(p,button){color:transparent!important;text-shadow:none!important}'});
      const frame=await page.screenshot({animations:'disabled'});
      const contrast=await page.evaluate(async({data,before})=>{
        const img=new Image();img.src='data:image/png;base64,'+data;await img.decode();
        const canvas=document.createElement('canvas');canvas.width=img.width;canvas.height=img.height;
        const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(img,0,0);
        const luminance=rgb=>rgb.map((v,i)=>{const a=v/255;return (a<=.04045?a/12.92:((a+.055)/1.055)**2.4)*[.2126,.7152,.0722][i]}).reduce((a,b)=>a+b,0);
        const fg=luminance(before.color.match(/\d+/g).slice(0,3).map(Number));let min=Infinity,count=0;
        const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
        for(const line of before.lines){
          const x0=Math.max(0,Math.ceil(line.x),Math.ceil(before.paragraph.x));const x1=Math.min(canvas.width,Math.floor(line.right),Math.floor(before.paragraph.right));
          const y0=Math.max(0,Math.ceil(line.y),Math.ceil(before.paragraph.y));const y1=Math.min(canvas.height,Math.floor(line.bottom),Math.floor(before.paragraph.bottom));
          for(let y=y0;y<y1;y+=2)for(let x=x0;x<x1;x+=2){const p=(y*canvas.width+x)*4;const bg=luminance([pixels[p],pixels[p+1],pixels[p+2]]);min=Math.min(min,(Math.max(fg,bg)+.05)/(Math.min(fg,bg)+.05));count++;}
        }
        return {min,count};
      },{data:frame.toString('base64'),before});
      await transparent.evaluate(node=>node.remove());
      assert.ok(contrast.count>100&&contrast.min>=4.5,'actual text contrast '+JSON.stringify(contrast));
      const more=synopsis.locator('[data-ui=overview-more]');
      if(await more.count()){await more.click();await page.locator('[data-ui=overview-text]').filter({hasText:overview}).waitFor();await page.keyboard.press('Escape');}
      console.log('PASS Kai detail readability',width,JSON.stringify({contrast,rect:before.rect,hero:before.art,color:before.color}));
    }finally{await page.close();}
  }
}
