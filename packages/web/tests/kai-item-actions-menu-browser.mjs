// The actual detail route, with an isolated synthetic AIO server and no external links opened.
import assert from 'node:assert/strict';
import { mkdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyKaiItemActionsMenu({browser,origin,installDesktopFixture,screenshotDir}) {
  const artwork=await readFile(new URL('../public/design/anime/art-train.webp',import.meta.url));
  for (const [width,height] of [[2048,1124],[440,850]]) {
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:'no-preference'});
    page.setDefaultTimeout(15000);
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    const user={Id:'actions-user',Name:'Fixture',Configuration:{},Policy:{EnableUserPreferenceAccess:true,EnableContentDownloading:true}};
    const base=origin+'/actions-api';
    const shared={MediaType:'Video',Overview:'An original fixture of a coastal expedition.',ProductionYear:2026,Genres:['Action','Anime'],ImageTags:{Primary:'fixture'},BackdropImageTags:['fixture'],RunTimeTicks:1200000000,MediaSources:[],RemoteTrailers:[{Name:'Fixture trailer',Url:'https://fixture.invalid/trailer.mp4'}],ExternalUrls:[{Name:'IMDb',Url:'https://example.invalid/imdb'},{Name:'AniList',Url:'https://example.invalid/anilist'},{Name:'MyAnimeList',Url:'https://example.invalid/mal'}]};
    const series={...shared,Id:'series-fixture',Name:'Series action fixture',Type:'Series',UserData:{Played:false,IsFavorite:false}};
    const movie={...shared,Id:'movie-fixture',Name:'Movie action fixture',Type:'Movie',UserData:{Played:false,IsFavorite:false}};
    const season={...shared,Id:'season-fixture',Name:'Season 1',Type:'Season',SeriesId:series.Id,IndexNumber:1,ExternalUrls:[{Name:'AniList',Url:'https://example.invalid/season-anilist'}],UserData:{}};
    const episode={...shared,Id:'episode-fixture',Name:'Episode 1',Type:'Episode',SeriesId:series.Id,SeriesName:series.Name,SeasonId:season.Id,ParentIndexNumber:1,IndexNumber:1,UserData:{}};
    const items=[series,movie,season,episode],nodes=Items=>({Items,TotalRecordCount:Items.length,StartIndex:0});
    const writes=[];
    try {
      await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);(${function(){
        const base=location.origin+'/actions-api', put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('tsugi-onboarding-complete-v1',true);put('tsugi-watch-first-version-mode','off');put('tsugi-startup-area-v1','video');put('tsugi-streaming-destination-v1','home');put('aiostreams-web-servers',[{base,name:'Fixture',logo:null,lastUsed:1}]);put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'actions-server',ManualAddress:base,AccessToken:'fixture-token',UserId:'actions-user',DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,'actions-user');
      }.toString()})();`});
      await page.routeWebSocket(url=>url.pathname.startsWith('/actions-api/'),()=>{});
      await page.route('**/*',route=>{
        const url=new URL(route.request().url()),path=url.pathname,method=route.request().method();
        if(url.origin===origin&&!path.startsWith('/actions-api/'))return route.continue();
        if(!url.href.startsWith(base+'/'))return route.abort();
        const json=data=>route.fulfill({json:data,headers:{'cache-control':'no-store'}});
        if(path.endsWith('/System/Info/Public'))return json({ServerName:'Fixture',Id:'actions-server',aiostreams:{features:{dropped:1}}});
        if(path.endsWith('/Users/Me'))return json(user);
        if(path.endsWith('/Sessions'))return json([{Id:'device-fixture',DeviceId:'different-device',Name:'Synthetic other device',SupportsRemoteControl:true,PlayableMediaTypes:['Video']}]);
        if(path.includes('/DisplayPreferences/'))return method==='POST'?route.fulfill({status:204}):json({CustomPrefs:{}});
        if(path.includes('/Images/'))return route.fulfill({contentType:'image/webp',body:artwork});
        if(path.endsWith('/NextUp'))return json(nodes([episode]));
        if(path.endsWith('/Seasons'))return json(nodes([season]));
        if(path.endsWith('/Episodes'))return json(nodes([episode]));
        if(path.includes('/UserFavoriteItems/')||path.includes('/UserPlayedItems/')){
          const item=items.find(i=>path.endsWith('/'+i.Id));
          const field=path.includes('/UserFavoriteItems/')?'IsFavorite':'Played';
          item.UserData[field]=method==='POST';writes.push([item.Id,field,item.UserData[field]]);
          return json(item.UserData);
        }
        if(path.endsWith('/UserData')&&method==='POST'){
          const item=items.find(i=>path.includes('/'+i.Id+'/'));
          Object.assign(item.UserData,route.request().postDataJSON());writes.push([item.Id,'Rating',item.UserData.Rating]);
          return json(item.UserData);
        }
        if(path.endsWith('/Items')){const ids=url.searchParams.get('Ids');return json(nodes(ids?items.filter(i=>ids.split(',').includes(i.Id)):[series,movie]));}
        if(path.includes('/Items/'))return json(items.find(i=>path.endsWith('/'+i.Id))??{});
        if(path.endsWith('/UserViews')||path.endsWith('/Genres')||path.endsWith('/Resume'))return json(nodes([]));
        return json({});
      });
      await page.goto(origin+'/#/');
      await page.locator('[data-page="home"]:not([inert])').waitFor();
      for(const item of [series,movie]){
        await page.evaluate(id=>location.hash='/item/'+id,item.Id);
        const detail=page.locator('[data-page="item"]:not([inert]) [data-ui="item-page"]');
        await detail.locator('[data-ui="item-title"]').filter({hasText:item.Name}).waitFor();
        const actions=detail.locator('[data-ui="item-actions"]');
        const play=actions.locator('[data-name="play"]'),trailer=actions.locator('[data-name="trailer"]'),more=actions.locator('[data-name="more"]');
        await play.waitFor();await trailer.waitFor();await more.waitFor();
        assert.equal(await actions.locator('[data-ui="item-action"]').count(),3,'only primary actions and one dropdown');
        assert.equal(await detail.locator('[data-ui="external-link"]').count(),0);
        await more.focus();await more.press('Enter');
        const menu=page.locator('[data-ui="item-actions-menu"]');await menu.waitFor();
        await menu.getByRole('button',{name:'Play on another device'}).waitFor();
        for(const label of ['Watch together','Mark watched','Add favourite','Rate','Download',...(item.Type==='Series'?['Random episode','Drop show']:['Add to playlist'])]) await menu.getByRole('button',{name:label,exact:true}).waitFor();
        for(const name of ['IMDb','AniList','MyAnimeList'])assert.equal(await menu.getByRole('link',{name,exact:true}).count(),1);
        assert.equal(await menu.getByRole('link',{name:'AniList'}).getAttribute('href'),item.Type==='Series'?'https://example.invalid/season-anilist':'https://example.invalid/anilist');
        await menu.getByText('External links',{exact:true}).waitFor();
        await menu.evaluate(async node=>{await Promise.allSettled(node.getAnimations().map(animation=>animation.finished));});
        const geometry=await menu.evaluate(node=>{const r=node.getBoundingClientRect();const s=getComputedStyle(node);const rows=[...node.querySelectorAll('.tsugi-item-menu-row')].filter(button=>button.getClientRects().length).map(button=>{const b=button.getBoundingClientRect();return {x:b.x,width:b.width,height:b.height};});return {x:r.x,y:r.y,width:r.width,height:r.height,scrollHeight:node.scrollHeight,clientHeight:node.clientHeight,background:s.backgroundColor,rows};});
        assert.ok(geometry.x>=0&&geometry.y>=0&&geometry.x+geometry.width<=width+1&&geometry.y+geometry.height<=height+1,'anchored sheet stays inside viewport');
        assert.ok(geometry.rows.every(r=>r.height>=35&&r.x>=geometry.x&&r.x+r.width<=geometry.x+geometry.width),'aligned full-width action rows '+JSON.stringify(geometry));
        assert.ok(/^rgb\(/.test(geometry.background),'opaque menu surface over backdrop');
        if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-detail-menu-${item.Type.toLowerCase()}-${width}.png`)});}
        await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});
        assert.equal(await more.evaluate(el=>document.activeElement===el),true,'Escape returns focus to trigger');
        await more.click();await menu.waitFor();
        await menu.getByRole('button',{name:'Add favourite'}).click();
        await menu.getByRole('button',{name:'Remove favourite'}).waitFor();
        assert.ok(writes.some(row=>row[0]===item.Id&&row[1]==='IsFavorite'&&row[2]===true),'favourite action remains real');
        await menu.getByRole('button',{name:'Mark watched'}).click();
        await menu.getByRole('button',{name:'Mark unwatched'}).waitFor();
        await menu.getByRole('button',{name:'Rate',exact:true}).click();
        const rating=page.locator('[data-ui="rating-picker"]');await rating.waitFor();
        await rating.getByRole('slider').focus();await page.keyboard.press('ArrowRight');await page.keyboard.press('Enter');
        await rating.waitFor({state:'detached'});
        assert.ok(writes.some(row=>row[0]===item.Id&&row[1]==='Rating'),'nested rating works');
        if(!(await menu.isVisible()))await more.click();
        if(item.Type==='Series'){
          const download=menu.getByRole('button',{name:'Download',exact:true});
          await download.click();
          const options=menu.locator('[data-ui="item-download-options"]');await options.waitFor();
          for(const label of ['Season 1','Unwatched in Season 1','The whole show','Everything unwatched'])await options.getByRole('button',{name:label,exact:true}).waitFor();
          assert.equal(await download.getAttribute('aria-expanded'),'true');
          await download.click();await options.waitFor({state:'hidden'});
          assert.equal(await download.getAttribute('aria-expanded'),'false');
          await download.click();await options.waitFor();
          await options.getByRole('button',{name:'The whole show',exact:true}).click();
          const versions=page.locator('[data-ui="dialog"][data-name="versions"][data-state="open"]');
          await versions.waitFor();
          await page.keyboard.press('Escape');await versions.waitFor({state:'detached'});
        }
        if(await menu.isVisible()){await page.keyboard.press('Escape');await menu.waitFor({state:'detached'});}
        await more.click();await menu.waitFor();
        const outside=await detail.evaluate(el=>{
          for(const y of [100,160,240,340,440])for(const x of [innerWidth-24,innerWidth/2,120,24]){
            const hit=document.elementFromPoint(x,y);
            if(hit&&el.contains(hit)&&!hit.closest('button,a,input,[role=button]'))return {x,y};
          }
        });
        assert.ok(outside,'hit-tested background point outside the option sheet');
        await page.mouse.click(outside.x,outside.y);await menu.waitFor({state:'detached'});
        console.log('PASS Kai details menu',width,item.Type,JSON.stringify(geometry));
      }
      assert.deepEqual(errors,[]);
    }catch(error){console.log('Kai detail menu failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000),focus:document.activeElement?.outerHTML?.slice(0,300)})));if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-detail-menu-fail-${width}.png`)});throw error;}
    finally{await page.close();}
  }
}
