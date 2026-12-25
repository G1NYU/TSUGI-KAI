import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyKaiProfileGlassDock({browser,origin,installDesktopFixture,screenshotDir}) {
  if(screenshotDir)await mkdir(screenshotDir,{recursive:true});
  for(const [width,height] of [[2048,1124],[440,850],[360,720]]){
    const page=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,locale:'en-GB',reducedMotion:'no-preference'});
    page.setDefaultTimeout(45000);
    const base=origin+'/glass-profile-api',profile={Id:'profile-one',Name:'Original viewer',HasPassword:true,Policy:{},Configuration:{}},second={...profile,Id:'profile-two',Name:'Second viewer'};
    let multi=false,quickRequests=0;
    const imageProfile={...profile,Id:'profile-three',Name:'Configured image',PrimaryImageTag:'available'};const failedProfile={...profile,Id:'profile-four',Name:'Image fallback',PrimaryImageTag:'missing'};let four=false;
    const photo=async name=>screenshotDir&&page.screenshot({path:join(screenshotDir,`kai-profile-${name}-${width}.png`),animations:'disabled'});
    try{
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/glass-profile-api',put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');put('aiostreams-web-servers',[{base,name:'Original fixture server',logo:null,lastUsed:1}]);put('aiostreams-web-server',base);
        localStorage.removeItem('jellyfin_credentials');put('aiostreams-web-picked-user:'+base,'profile-one');
        if(sessionStorage.getItem('kai-shared-profile-test')){
          put('aiostreams-web-servers',[{base,name:'Original fixture server',logo:null,lastUsed:1},{base:base+'-other',name:'Second server',logo:null,lastUsed:0}]);
          put('jellyfin_credentials',{Servers:[{Id:'glass-profile-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'profile-one',DateLastAccessed:1,LastConnectionMode:2}]});
          localStorage.removeItem('aiostreams-web-picked-user:'+base);put('aiostreams-web-left-user:'+base,'profile-one');
        }
      }.toString()})();`});
      await page.routeWebSocket(u=>u.pathname.startsWith('/glass-profile-api/'),()=>{});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname;
        if(url.origin===origin&&!path.startsWith('/glass-profile-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        const json=data=>route.fulfill({json:data});
        if(path.endsWith('/System/Info/Public'))return json({ServerName:'Original fixture server',Id:'glass-profile-server',aiostreams:{features:{}}});
        if(path.endsWith('/AIOStreams/Users'))return json([{user:profile,avatar:null,needs:'pin'}]);
        if(path.endsWith('/Users/Public'))return json(four?[profile,second,imageProfile,failedProfile]:multi?[profile,second]:[profile]);
        if(path.includes('/Users/profile-three/Images/Primary'))return route.fulfill({contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="256" height="256"><rect width="256" height="256" fill="#334457"/><circle cx="128" cy="128" r="75" fill="#abc0d0"/></svg>'});
        if(path.includes('/Users/profile-four/Images/Primary'))return route.fulfill({status:404});
        if(path.endsWith('/QuickConnect/Enabled'))return json(true);
        if(path.endsWith('/QuickConnect/Initiate')){quickRequests++;return json({Code:'654321',Secret:'fixture-code-only',Authenticated:false});}
        if(path.endsWith('/QuickConnect/Connect'))return json({Code:'654321',Authenticated:false});
        if(path.endsWith('/Users/Me'))return route.fulfill({status:401,json:{}});
        return json({});
      });
      const entry=page.locator('[data-page="sign-in"][data-name="user-picker"]:visible'),panel=entry.locator('.tsugi-profile-desk-panel');
      const picker=entry.locator('[data-ui=user-picker]'),profiles=picker.locator('[data-ui=user-picker-user]');
      const dock=entry.locator('[data-ui=sign-in-links] .tsugi-hub-dock[data-action-dock]');
      const actions=['Other profile','Quick Connect','Change server','Music','Reader'];
      const ready=async()=>{
        await entry.getByRole('heading',{name:"Who's watching?",exact:true}).waitFor();
        assert.equal(await entry.locator('.tsugi-profile-mast').evaluate(node=>getComputedStyle(node).borderBottomWidth),'0px','no separator line beneath the Kai profile header');
        await dock.waitFor();
        await dock.getByRole('button',{name:'Quick Connect',exact:true}).waitFor();
        await page.evaluate(()=>document.fonts.ready);
        await page.waitForTimeout(850);
      };
      const measure=async(expected=actions)=>{
        const info=await entry.evaluate(el=>{
          const panel=el.querySelector('.tsugi-profile-desk-panel'),dock=el.querySelector('[data-action-dock]'),tray=getComputedStyle(dock,'::before'),lens=dock.querySelector('.tsugi-hub-dock-lens'),p=getComputedStyle(panel);
          const box=n=>{const r=n.getBoundingClientRect();return {x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom};};
          const textBounds=node=>{const range=document.createRange();range.selectNodeContents(node);const r=range.getBoundingClientRect();return {x:r.x,right:r.right,y:r.y,bottom:r.bottom};};
          const buttons=[...dock.querySelectorAll('button')].map(button=>{const label=button.querySelector('.tsugi-hub-dock-label'),glyph=button.querySelector('.tsugi-hub-dock-glyph svg');return {box:box(button),name:button.getAttribute('aria-label'),opacity:getComputedStyle(label).opacity,label:box(label),glyph:box(glyph),text:textBounds(label),scroll:label.scrollHeight,client:label.clientHeight}});
          return {panel:box(panel),surface:p.backgroundColor,gradient:p.backgroundImage,blur:p.backdropFilter,border:p.borderTopWidth,shadow:p.boxShadow,wallpaper:getComputedStyle(el,'::before').filter,dock:box(dock),tray:tray.backgroundImage,trayBlur:tray.backdropFilter,lens:box(lens),lensRadius:getComputedStyle(lens).borderRadius,buttons,viewport:innerWidth,scroll:document.documentElement.scrollWidth};
        });
        assert.ok(info.scroll<=width+1&&info.panel.x>=0&&info.panel.right<=width+1&&info.lens.x>=0&&info.lens.right<=width+1,JSON.stringify(info));
        assert.equal(info.surface,'rgba(0, 0, 0, 0)');assert.equal(info.gradient,'none');assert.equal(info.blur,'none');assert.equal(info.border,'0px');assert.equal(info.shadow,'none');assert.ok(info.wallpaper.includes('blur(8px)'));
        assert.ok(info.trayBlur.includes('blur(18px)')&&info.tray.includes('linear-gradient'));
        assert.deepEqual(info.buttons.map(b=>b.name),expected);
        for(const b of info.buttons){assert.ok(b.box.w>=44&&b.box.h>=44&&b.box.x>=0&&b.box.right<=width+1&&Number(b.opacity)===1&&b.label.x>=0&&b.label.right<=width+1&&b.scroll<=b.client+1&&b.text.x>=b.label.x-.5&&b.text.right<=b.label.right+.5&&b.text.y-b.glyph.bottom>=4,JSON.stringify(b));}
        for(let i=1;i<info.buttons.length;i++)assert.ok(info.buttons[i].text.x-info.buttons[i-1].text.right>=6,'dock action glyph gap '+JSON.stringify(info.buttons));
        return info;
      };
      await page.goto(origin+'/#/',{waitUntil:'domcontentloaded'});await ready();
      const single=await measure();assert.equal(await profiles.count(),1);
      const cardStyles=async()=>profiles.evaluateAll(buttons=>buttons.map(button=>{
        const r=button.getBoundingClientRect(),style=getComputedStyle(button),name=button.querySelector('.tsugi-profile-card-title'),subtitle=button.querySelector('.tsugi-profile-card-subtitle'),nr=name.getBoundingClientRect(),cr=button.querySelector('.tsugi-profile-card-copy').getBoundingClientRect(),range=document.createRange();range.selectNodeContents(name);const text=range.getBoundingClientRect();return {name:name.textContent,subtitle:subtitle?.textContent,box:{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom},copy:{x:cr.x,right:cr.right,y:cr.y,bottom:cr.bottom},label:{x:nr.x,right:nr.right,y:nr.y,bottom:nr.bottom},glyph:{x:text.x,right:text.right,y:text.y,bottom:text.bottom},scale:style.scale,opacity:style.opacity,filter:style.filter,radius:style.borderRadius,background:style.backgroundImage,transition:style.transitionDuration,outline:style.outlineStyle,outlineWidth:style.outlineWidth,images:button.querySelectorAll('.tsugi-profile-card-image').length,avatars:button.querySelectorAll('[data-ui=avatar]').length,hit:button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2)),scroll:name.scrollHeight,client:name.clientHeight};}));
      const cardsFit=cards=>{for(const c of cards){
        assert.ok(c.box.w>=110&&c.box.h/c.box.w>1.17&&c.box.h/c.box.w<1.23&&c.box.x>=0&&c.box.right<=width+1&&c.box.bottom<=height+1&&c.copy.bottom<=c.box.bottom+.5&&c.glyph.x>=c.label.x-.5&&c.glyph.right<=c.label.right+.5&&c.glyph.bottom<=c.label.bottom+.5&&c.scroll<=c.client+1&&c.hit,JSON.stringify(c));
        assert.equal(c.radius,'12px');assert.equal(c.avatars,0);assert.match(c.background,/radial-gradient/);assert.match(c.background,/linear-gradient/);
      }};
      const resting=await cardStyles();cardsFit(resting);assert.equal(resting[0].images,0);assert.equal(resting[0].name,profile.Name);assert.match(resting[0].transition,/0.5s/);
      // The now-unpainted layout wrapper must actually expose the wallpaper.
      const withWallpaper=await page.screenshot({animations:'disabled'});
      const without=await page.addStyleTag({content:'[data-name=user-picker].tsugi-profile-desk::before{background:none!important}'});
      await page.waitForTimeout(80);const withoutWallpaper=await page.screenshot({animations:'disabled'});
      await without.evaluate(node=>node.remove());
      const transmission=await page.evaluate(async({a,b,panel})=>{
        const load=async data=>{const i=new Image();i.src='data:image/png;base64,'+data;await i.decode();const c=document.createElement('canvas');c.width=i.width;c.height=i.height;const ctx=c.getContext('2d');ctx.drawImage(i,0,0);return ctx.getImageData(0,0,c.width,c.height);};
        const [x,y]=await Promise.all([load(a),load(b)]);let total=0,count=0;
        for(let i=12;i<28;i+=3)for(let j=40;j<panel.h-40;j+=8){for(const px of [panel.x+i,panel.right-i]){const k=(Math.round(panel.y+j)*x.width+Math.round(px))*4;total+=Math.abs(x.data[k]-y.data[k])+Math.abs(x.data[k+1]-y.data[k+1])+Math.abs(x.data[k+2]-y.data[k+2]);count+=3;}}
        return {mean:total/count,count};
      },{a:withWallpaper.toString('base64'),b:withoutWallpaper.toString('base64'),panel:single.panel});
      assert.ok(transmission.mean>=3,'wallpaper visible through unpainted wrapper '+JSON.stringify(transmission));
      await photo('single');
      // Local media sections need no AIO credentials. Each button opens its real hub.
      await dock.getByRole('button',{name:'Reader',exact:true}).press('Enter');
      await page.locator('[data-page=read]:visible,[data-page=read-setup]:visible,[data-page=books]:visible').first().waitFor();
      await photo('reader-access');
      await page.reload({waitUntil:'domcontentloaded'});await ready();
      await dock.getByRole('button',{name:'Music',exact:true}).press('Enter');
      await page.locator('[data-page=music]:visible').waitFor();
      await photo('music-access');
      await page.reload({waitUntil:'domcontentloaded'});await ready();
      const quick=dock.getByRole('button',{name:'Quick Connect',exact:true});
      await quick.hover();await page.waitForTimeout(850);assert.equal(await quick.getAttribute('data-preview'),'true');
      const tracking=await quick.evaluate(button=>{const b=button.getBoundingClientRect(),l=button.parentElement.querySelector('.tsugi-hub-dock-lens').getBoundingClientRect();return Math.abs(b.x+b.width/2-l.x-l.width/2)});
      assert.ok(tracking<=1,'shared floating lens follows hovered action');await photo('hover');
      await page.emulateMedia({reducedMotion:'reduce'});assert.equal(await dock.locator('.tsugi-hub-dock-lens').evaluate(el=>getComputedStyle(el).transitionDuration),'0s');
      await page.emulateMedia({forcedColors:'active'});
      assert.equal(await panel.evaluate(el=>getComputedStyle(el).backdropFilter),'none');
      assert.equal(await dock.locator('.tsugi-hub-dock-lens').evaluate(el=>getComputedStyle(el).backdropFilter),'none');
      await page.emulateMedia({forcedColors:'none'});
      await dock.getByRole('button',{name:'Other profile',exact:true}).press('Enter');
      const form=page.locator('[data-page=sign-in][data-name=sign-in]:visible');await form.locator('input').first().waitFor();
      await form.getByRole('button',{name:'Back',exact:true}).click();await ready();
      await dock.getByRole('button',{name:'Quick Connect',exact:true}).press('Enter');
      await page.locator('[data-ui=quick-connect-code]').getByText('654321',{exact:true}).waitFor();assert.ok(quickRequests>=1);
      await page.getByRole('button',{name:'Back',exact:true}).click();await ready();
      await profiles.first().press('Enter');await form.getByRole('heading',{name:'Original viewer',exact:true}).waitFor();await form.locator('input[type=password]').waitFor();await form.getByRole('button',{name:'Back',exact:true}).click();await ready();
      await page.emulateMedia({reducedMotion:'no-preference'});multi=true;await page.reload({waitUntil:'domcontentloaded'});await ready();
      assert.equal(await profiles.count(),2);assert.equal(await picker.getAttribute('data-profile-cards'),'true');
      await page.mouse.move(5,120);await page.waitForTimeout(550);
      const pair=await cardStyles();cardsFit(pair);assert.deepEqual(pair.map(p=>p.name),['Original viewer','Second viewer']);assert.notEqual(pair[0].background,pair[1].background);assert.ok(pair.every(p=>p.images===0));
      assert.ok(pair[1].glyph.x-pair[0].glyph.right>=8,'profile names have distinct glyph space');
      await photo('multiple');
      await profiles.first().hover();await page.waitForTimeout(550);
      let revealed=await cardStyles();assert.equal(revealed[0].scale,'1.05');assert.equal(revealed[0].opacity,'1');assert.equal(revealed[0].filter,'none');assert.equal(revealed[1].scale,'0.97');assert.equal(revealed[1].opacity,'0.6');assert.equal(revealed[1].filter,'blur(2px)');await photo('reveal');
      await page.mouse.down();await page.waitForTimeout(550);revealed=await cardStyles();assert.equal(revealed[0].scale,'0.98');await page.mouse.move(5,120);await page.mouse.up();
      await page.keyboard.press('Tab');await profiles.nth(1).focus();await page.waitForTimeout(550);
      revealed=await cardStyles();assert.equal(revealed[1].scale,'1.05');assert.equal(revealed[1].outline,'solid');assert.equal(revealed[1].outlineWidth,'2px');assert.equal(revealed[0].filter,'blur(2px)');await photo('keyboard');
      await page.emulateMedia({reducedMotion:'reduce'});revealed=await cardStyles();assert.ok(revealed.every(c=>c.scale==='1'&&c.opacity==='1'&&c.filter==='none'&&c.transition==='0s'));
      await page.emulateMedia({forcedColors:'active'});revealed=await cardStyles();assert.ok(revealed.every(c=>c.filter==='none'&&c.opacity==='1'));assert.equal(revealed[1].outline,'solid');
      await page.emulateMedia({forcedColors:'none',reducedMotion:'reduce'});
      await profiles.nth(1).press('Enter');await form.getByRole('heading',{name:'Second viewer',exact:true}).waitFor();await form.locator('input[type=password]').waitFor();await form.getByRole('button',{name:'Back',exact:true}).click();await ready();
      if(width===2048){
        four=true;await page.reload({waitUntil:'domcontentloaded'});await ready();
        assert.equal(await profiles.count(),4);
        await profiles.nth(2).locator('.tsugi-profile-card-image').waitFor();
        await profiles.nth(2).locator('.tsugi-profile-card-image').evaluate(img=>img.decode());
        await profiles.nth(3).locator('.tsugi-profile-card-image').waitFor({state:'detached'});
        const grid=await cardStyles();cardsFit(grid);assert.deepEqual(grid.map(c=>c.images),[0,0,1,0]);
        assert.equal(new Set(await profiles.evaluateAll(nodes=>nodes.map(node=>node.dataset.profileTone))).size,4,'the four default gradient tones remain distinct even for colliding profile hashes');
        await photo('four');
      }
      await dock.getByRole('button',{name:'Change server',exact:true}).press('Enter');await page.locator('[data-page=sign-in][data-name=servers]:visible').waitFor();
      // The exact multi-server picker from the annotation (one known profile,
      // one signed-out server) is separate from signed-out public-user selection.
      await page.evaluate(()=>sessionStorage.setItem('kai-shared-profile-test','true'));
      await page.reload({waitUntil:'domcontentloaded'});
      await entry.getByRole('heading',{name:"Who's watching?",exact:true}).waitFor();await dock.waitFor();
      await picker.locator('[data-ui=user-picker-server-tile]').waitFor();await page.waitForTimeout(650);
      const shared=await measure(['Manage servers','Music','Reader']);
      await photo('shared-server-picker');
      await dock.getByRole('button',{name:'Reader',exact:true}).press('Enter');
      await page.locator('[data-page=read]:visible,[data-page=read-setup]:visible,[data-page=books]:visible').first().waitFor();
      console.log('PASS Kai glass profile chooser',width,JSON.stringify({single,transmission,resting,pair,revealed,shared}));
    }finally{await page.close();}
  }
}
