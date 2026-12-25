import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyKaiPlaylistDrawerBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const base=origin+'/playlist-api',userId='playlist-user';
  for(const [width,height] of [[2048,1124],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'reduce'});
    page.setDefaultTimeout(25_000);
    const created=[],errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/playlist-api',put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');put('aiostreams-web-servers',[{base,name:'Fixture',lastUsed:1}]);put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'playlist-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'playlist-user',DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,'playlist-user');
      }.toString()})();`});
      await page.routeWebSocket(url=>url.pathname.startsWith('/playlist-api/'),()=>{});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
        if(url.origin===origin&&!path.startsWith('/playlist-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        if(path.endsWith('/System/Info/Public'))return route.fulfill({json:{Id:'playlist-server',ServerName:'Fixture',aiostreams:{features:{}}}});
        if(path.endsWith('/Users/Me'))return route.fulfill({json:{Id:userId,Name:'Fixture',Configuration:{},Policy:{EnableContentDownloading:true}}});
        if(path.includes('/DisplayPreferences/'))return route.fulfill({json:{CustomPrefs:{}}});
        if(path.endsWith('/Sessions'))return route.fulfill({json:[]});
        if(path.endsWith('/Playlists')&&method==='POST'){
          const payload=route.request().postDataJSON();
          created.push(payload);
          return route.fulfill({json:{Id:'created-playlist'}});
        }
        if(path.endsWith('/Items')&&url.searchParams.get('IncludeItemTypes')==='Playlist')return route.fulfill({json:{Items:created.map(item=>({Id:'created-playlist',Name:item.Name,Type:'Playlist',ChildCount:0})),TotalRecordCount:created.length,StartIndex:0}});
        return route.fulfill({json:{Items:[],TotalRecordCount:0,StartIndex:0}});
      });
      await page.goto(origin+'/#/history');
      const opener=page.locator('[data-ui="tsugi-desktop-rail"][data-area="video"] button[data-name="playlists"]');
      if(width===2048){
        await opener.waitFor();await opener.click();
      }else{
        await page.locator('[data-ui="mobile-nav"]').getByRole('button',{name:'Account',exact:true}).click();
        await page.locator('[data-ui="account-menu"] [data-name="playlists"]').click();
      }
      const drawer=page.locator('[data-ui="dialog"][data-name="playlists"]');
      const header=drawer.locator('[data-ui="playlists-header"]'),input=drawer.locator('[data-ui="playlist-name"]'),submit=drawer.getByRole('button',{name:'Create',exact:true}),close=drawer.getByRole('button',{name:'Close',exact:true});
      const empty=drawer.locator('[data-ui="playlists-empty"]');
      await empty.waitFor();await page.evaluate(()=>document.fonts.ready);
      assert.ok(await submit.isDisabled(),'empty name cannot submit');
      const geometry=await drawer.evaluate(node=>{
        const bounds=el=>{const r=el.getBoundingClientRect();return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height,cy:r.y+r.height/2};};
        const header=node.querySelector('[data-ui="playlists-header"]'),title=header.querySelector('.tsugi-playlists-kicker');
        return {drawer:bounds(node),header:bounds(header),title:bounds(title),close:bounds(node.querySelector('.tsugi-playlists-close')),input:bounds(node.querySelector('[data-ui="playlist-name"]')),create:bounds(node.querySelector('[data-ui="playlist-name-form"] button[type="submit"]')),empty:bounds(node.querySelector('[data-ui="playlists-empty"]')),scrollWidth:node.scrollWidth,clientWidth:node.clientWidth};
      });
      const {drawer:frame,title,close:cross,input:field,create,empty:copy}=geometry;
      assert.ok(Math.abs(title.left-field.left)<=1&&Math.abs(create.right-cross.right)<=1&&Math.abs(copy.left+8-field.left)<=1,'shared title/form/empty text edges '+JSON.stringify(geometry));
      assert.ok(Math.abs(title.cy-cross.cy)<=1,'title and close align on same row '+JSON.stringify(geometry));
      assert.ok(field.height===44&&create.height===44&&cross.height===44&&cross.width===44,'equal 44px geometry '+JSON.stringify(geometry));
      assert.ok(Math.abs(field.cy-create.cy)<=1&&create.left-field.right>=8-1&&field.top-cross.bottom>=11,'field/button balance and close clearance '+JSON.stringify(geometry));
      assert.ok(copy.top-field.bottom>=15&&frame.left>=0&&frame.right<=width+1&&geometry.scrollWidth<=geometry.clientWidth+1,'compact drawer no overflow '+JSON.stringify(geometry));
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-playlists-drawer-${width}.png`)});}
      if(width===2048){
        // Keep the pointer-open visual proof separate from the keyboard focus witness.
        await close.click();await drawer.waitFor({state:'hidden'});
        await opener.focus();await opener.press('Enter');await empty.waitFor();
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'kai-playlists-drawer-keyboard-2048.png')});
      }
      await input.focus();await input.fill('   ');assert.ok(await submit.isDisabled());
      await input.fill('  Fixture watchlist  ');assert.ok(await submit.isEnabled());
      await input.press('Tab');assert.ok(await submit.evaluate(el=>document.activeElement===el),'create follows field in keyboard order');
      await submit.press('Enter');
      await drawer.locator('[data-ui="playlists-header"]').getByText('Fixture watchlist',{exact:true}).waitFor();
      assert.equal(created.length,1);assert.equal(created[0].Name,'Fixture watchlist');assert.equal(created[0].UserId,userId);assert.deepEqual(created[0].Ids,[]);
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-playlists-created-${width}.png`)});
      await page.keyboard.press('Escape');
      await drawer.locator('[data-ui="playlists-entry"]').getByText('Fixture watchlist',{exact:true}).waitFor();
      await close.focus();await close.press('Enter');await drawer.waitFor({state:'hidden'});
      assert.deepEqual(errors,[]);
      console.log('PASS Kai playlists drawer',width,JSON.stringify(geometry));
    }catch(error){
      console.log('Kai playlists drawer failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000),focus:document.activeElement?.outerHTML?.slice(0,250)})));
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-playlists-drawer-failure-${width}.png`)});}
      throw error;
    }finally{await page.close();}
  }
}
