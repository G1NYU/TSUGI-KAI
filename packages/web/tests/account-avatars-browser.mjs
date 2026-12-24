import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyAccountAvatarsBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})(); (${installStremioFixture.toString()})(false);
      localStorage.setItem('tsugi-onboarding-complete-v1','true');
      localStorage.setItem('tsugi-startup-area-v1','"auto"');
      localStorage.setItem('tsugi-remembered-watch-profile-v1','1');
      localStorage.setItem('tsugi-streaming-destination-v1','"home"');
      localStorage.setItem('tsugi.landscape.local-only','true');
      const f=window.__stremioFixture;
      f.boardFixture=true;
      for(const [index,name] of ['Family','Evening movies','Kids','Animation','Documentaries'].entries()){
        f.profiles.push({...f.profiles[0],profileId:index+2,name,sources:[],history:[]});
      }
    `});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin);
    const watch=page.locator('[data-page="direct-watch"]');
    await watch.getByRole('button',{name:'Manage Watch profile',exact:true}).click();
    const profiles=watch.locator('[data-ui="stremio-profile-management"]');
    await profiles.waitFor();
    assert.equal(await profiles.getByRole('combobox',{name:'Active addon profile'}).inputValue(),'1');
    const before=process.env.TSUGI_AVATARS_BASELINE==='1';
    for (const [width,height] of [[2560,1440],[440,900]]) {
      await page.setViewportSize({width,height});
      const controls=profiles.getByRole('combobox',{name:'Active addon profile'});
      await controls.scrollIntoViewIfNeeded();
      if(!before){
        const stack=profiles.locator('[data-ui="account-avatar-circles"]');
        assert.equal(await stack.locator('[data-ui="account-avatar-circle"]').count(),4);
        await stack.getByText('+2',{exact:true}).waitFor();
        const sizes=await stack.locator('[data-ui="account-avatar-circle"]').evaluateAll(nodes=>nodes.map(node=>{
          const {left,right,top,bottom}=node.getBoundingClientRect();
          return {left,right,top,bottom};
        }));
        assert.ok(sizes[1].left<sizes[0].right,'the circles visibly overlap');
        assert.ok(sizes.every(box=>box.left>=0&&box.right<=width&&box.top>=0&&box.bottom<=height),JSON.stringify(sizes));
      }
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`accounts-${width}${before?'-before':''}.png`),animations:'disabled'});}
    }
    const picker=profiles.getByRole('combobox',{name:'Active addon profile'});
    if(!before){
      await picker.focus();
      await picker.press('ArrowDown');
      await picker.press('Enter');
      await page.waitForFunction(()=>window.__stremioFixture.active===2);
      assert.equal(await picker.inputValue(),'2');
      assert.equal(await profiles.locator('[data-ui="account-avatar-circle"]').first().getAttribute('title'),'Family');
    }
    console.log('PASS: Watch Accounts layout, avatar overlap/count, and keyboard profile switching.');
  }finally{await page.close();}
  if(process.env.TSUGI_AVATARS_BASELINE!=='1'){
    const connected=await browser.newPage({viewport:{width:2560,height:1440},locale:'en-GB',reducedMotion:'reduce'});
    try {
      const base=origin+'/__tsugi_accounts_fixture';
      const user={Id:'fixture-account',Name:'Original Account'};
      const guest={Id:'fixture-guest',Name:'Guest profile'};
      await connected.addInitScript(installDesktopFixture);
      await connected.addInitScript(({base,user})=>{
        const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
        put('aiostreams-web-servers',[{base,name:'Account fixture server',logo:null,lastUsed:1}]);
        put('aiostreams-web-server',base);
        put('jellyfin_credentials',{Servers:[{Id:'account-fixture',ManualAddress:base,AccessToken:'synthetic-fixture-only',UserId:user.Id,DateLastAccessed:1,LastConnectionMode:2}]});
        put('aiostreams-web-picked-user:'+base,user.Id);
        put('tsugi-startup-area-v1','video');
      },{base,user});
      await connected.routeWebSocket(url=>url.pathname.startsWith('/__tsugi_accounts_fixture/'),()=>{});
      await connected.route('**/*',route=>{
        const url=new URL(route.request().url());
        if(!url.href.startsWith(base+'/'))return url.origin===origin?route.continue():route.abort();
        const path=url.href.slice(base.length).split('?')[0];
        if(path==='/Users/Me')return route.fulfill({json:user});
        if(path==='/System/Info/Public')return route.fulfill({json:{Id:'account-fixture',ServerName:'Account fixture server',aiostreams:{features:{users:1}}}});
        if(path==='/AIOStreams/Users')return route.fulfill({json:[{user:guest,avatar:null,needs:null},{user,avatar:null,needs:null}]});
        if(path==='/QuickConnect/Enabled')return route.fulfill({json:false});
        return route.fulfill({json:{Items:[],TotalRecordCount:0,StartIndex:0}});
      });
      await connected.goto(origin+'/#/settings?tab=account');
      const account=connected.locator('[data-ui="settings-panel"][data-name="account"]');
      const avatars=account.locator('[data-ui="account-avatar-circle"]');
      await avatars.nth(1).waitFor();
      assert.equal(await avatars.count(),2);
      assert.equal(await avatars.first().getAttribute('title'),'Original Account');
      assert.equal(await avatars.last().getAttribute('title'),'Guest profile');
      assert.ok(await account.getByRole('button',{name:'Switch',exact:true}).isEnabled());
      for(const width of [2560,440]){
        await connected.setViewportSize({width,height:width===440?900:1440});
        const shapes=await avatars.evaluateAll(nodes=>nodes.map(node=>{const r=node.getBoundingClientRect();return [r.left,r.right,r.top,r.bottom];}));
        assert.ok(shapes.every(([left,right,top,bottom])=>left>=0&&right<=width&&top>=0&&bottom<=(width===440?900:1440)));
        if(screenshotDir)await connected.screenshot({path:join(screenshotDir,`connected-accounts-${width}.png`),animations:'disabled'});
      }
      console.log('PASS: Connected Account settings use real profile data, active first, without changing sign-in/switch controls.');
    }finally{await connected.close();}
  }
}
