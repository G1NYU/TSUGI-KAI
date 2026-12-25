import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';
import { assertNestedSelectionRail } from './nested-selection-rail-browser.mjs';

// Real Kai page surfaces with an isolated, synthetic signed-in provider.
export async function verifyKaiPageFiltersBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: {width:2048,height:1124}, locale:'en-GB', timezoneId:'UTC', reducedMotion:'no-preference' });
  page.setDefaultTimeout(18_000);
  const errors = [];
  page.on('pageerror',error=>errors.push(error.message));
  const prefix='/__kai_page_filters';
  const base=origin+prefix;
  const userId='cabba900112233445566778899001122';
  const user={Id:userId,Name:'Filter acceptance profile',Configuration:{},Policy:{EnableUserPreferenceAccess:true}};
  const channelsView={Id:'filter-live',Name:'Live TV',CollectionType:'livetv',aiostreams:{groups:true,guide:true}};
  const now=Date.now()-60_000;
  const entries=['Original local viewing','Original imported viewing'].map((Name,i)=>{
    const Id='filter-history-'+i;
    return {userId,itemKey:Id,kind:'movie',played:true,playCount:1,positionMs:0,durationMs:3_600_000, favorite:false,
      lastPlayedAt:now-i*60_000,sortAt:now-i*60_000,origin:i===0?'local':'tracker',tracker:null,
      item:{Id,Name,Type:'Movie',MediaType:'Video',ProductionYear:2024,RunTimeTicks:36_000_000_000,UserData:{Played:true,PlayCount:1,IsFavorite:false}}};
  });
  const result=Items=>({Items,StartIndex:0,TotalRecordCount:Items.length});
  const requests=[];
  let stockMode=false;
  const capture=async name=>{
    if(!screenshotDir)return;
    await mkdir(screenshotDir,{recursive:true});
    await page.mouse.move(8,8);
    await page.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled',timeout:10_000});
  };
  const pageBody=()=>page.locator('[data-ui=page-body]:visible:not([inert] *)');
  const checkRail=async(rail,label)=>{
    await assertNestedSelectionRail(rail,{painted:false,exactCenter:true});
    const measurement=await rail.evaluate(el=>{
      const css=getComputedStyle(el),b=el.getBoundingClientRect();
      const marker=el.querySelector('.tsugi-selection-glide'),mc=getComputedStyle(marker);
      const active=el.querySelector('button[aria-selected=true]');
      const activeColor=getComputedStyle(active).color;
      const probe=document.createElement('span');
      probe.style.color='var(--tsugi-ink)';
      el.append(probe);
      const ink=getComputedStyle(probe).color;
      probe.remove();
      const canvas=document.createElement('canvas');
      canvas.width=canvas.height=1;
      const context=canvas.getContext('2d',{willReadFrequently:true});
      const rgb=color=>{context.clearRect(0,0,1,1);context.fillStyle=color;context.fillRect(0,0,1,1);return [...context.getImageData(0,0,1,1).data].slice(0,3)};
      const luminance=color=>rgb(color).map(x=>x/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0);
      const tones=[luminance(activeColor),luminance(mc.backgroundColor)].sort((a,b)=>a-b);
      const contrast=(tones[1]+.05)/(tones[0]+.05);
      const buttons=[...el.querySelectorAll(':scope>button')].map(node=>{
        const r=node.getBoundingClientRect(),s=getComputedStyle(node);
        return {name:node.textContent.trim(),x:r.x,width:r.width,height:r.height,radius:s.borderRadius,background:s.backgroundColor,selected:node.getAttribute('aria-selected')};
      });
      return {bg:css.backgroundColor,image:css.backgroundImage,shadow:css.boxShadow,backdrop:css.backdropFilter,
        border:css.borderTopWidth,width:b.width,right:b.right,buttons,activeColor,ink,contrast,marker:mc.backgroundColor,markerImage:mc.backgroundImage,
        markerShadow:mc.boxShadow,markerRadius:mc.borderRadius,selectedCount:buttons.filter(x=>x.selected==='true').length};
    });
    assert.equal(measurement.bg,'rgba(0, 0, 0, 0)');
    assert.equal(measurement.image,'none');
    assert.equal(measurement.shadow,'none');
    assert.equal(measurement.backdrop,'none');
    assert.equal(measurement.border,'0px');
    assert.equal(measurement.selectedCount,1);
    assert.ok(measurement.activeColor===measurement.ink&&measurement.contrast>=4.5,'selected label uses readable theme ink over actual selected marker');
    assert.ok(measurement.buttons.every(b=>b.height>=24&&b.width>20&&parseFloat(b.radius)>0),'existing individual pills retain dimensions and rounding');
    assert.ok(measurement.right<=page.viewportSize().width+.5,'filter rail does not overflow');
    assert.ok(measurement.marker!=='rgba(0, 0, 0, 0)'||measurement.markerImage!=='none'||measurement.markerShadow!=='none','moving individual selected marker is still painted');
    console.log('AIO individual filters '+label,JSON.stringify(measurement));
    return measurement;
  };
  const checkSort=async(label,expected='Descending')=>{
    const sort=pageBody().locator('[data-ui=sort-picker]');
    const picker=sort.getByRole('combobox',{name:'Sort by'});
    const direction=sort.getByRole('button',{name:expected,exact:true});
    await picker.waitFor();
    await direction.waitFor();
    // Entry transitions can uniformly scale the parent page. Measure the
    // settled CSS controls; keep a subpixel allowance for layout rounding.
    await page.waitForFunction(root=>{
      for(let node=root;node;node=node.parentElement){
        if(node.getAnimations().some(animation=>animation.playState==='running'&&Number.isFinite(animation.effect?.getComputedTiming().endTime)))return false;
      }
      const a=root.querySelector('[role=combobox]').getBoundingClientRect();
      const b=root.querySelector('[data-name=sort-order]').getBoundingClientRect();
      return Math.abs(a.height-40)<=.15&&Math.abs(b.height-a.height)<=.1;
    },await sort.elementHandle());
    const geometry=await sort.evaluate(root=>{
      const selectNode=root.querySelector('[role=combobox]');
      const directionNode=root.querySelector('[data-name=sort-order]');
      const select=selectNode.getBoundingClientRect();
      const direction=directionNode.getBoundingClientRect();
      const selectCss=getComputedStyle(selectNode),directionCss=getComputedStyle(directionNode);
      const glyph=root.querySelector('[data-name=sort-order] svg').getBoundingClientRect();
      return {selectHeight:select.height,directionHeight:direction.height,directionWidth:direction.width,
        selectCssHeight:selectCss.height,directionCssHeight:directionCss.height,directionCssWidth:directionCss.width,
        centerError:Math.abs(select.top+select.height/2-direction.top-direction.height/2),
        gap:direction.left-select.right,glyphWidth:glyph.width,glyphHeight:glyph.height};
    });
    console.log('Shared SortPicker '+label,JSON.stringify(geometry));
    assert.ok(geometry.selectCssHeight==='40px'&&geometry.directionCssHeight==='40px'&&geometry.directionCssWidth==='40px'&&
      Math.abs(geometry.selectHeight-40)<=.5&&Math.abs(geometry.directionHeight-geometry.selectHeight)<=.1&&
      Math.abs(geometry.directionWidth-geometry.directionHeight)<=.1&&geometry.centerError<=.5&&
      geometry.gap>=3&&geometry.gap<=8&&geometry.glyphWidth<=20.5&&geometry.glyphHeight<=20.5,
      'sort companion matches select exactly while keeping original glyph');
    return {sort,picker,direction};
  };
  const verifySortInteraction=async(label)=>{
    const {picker,direction}=await checkSort(label+' default');
    await direction.click();
    await checkSort(label+' flipped','Ascending');
    await page.waitForFunction(()=>location.hash.includes('sort=added-asc'));
    await picker.click();
    await page.getByRole('option',{name:'Name',exact:true}).click();
    await checkSort(label+' name','Ascending');
    await page.waitForFunction(()=>location.hash.includes('sort=name'));
    await picker.click();
    await page.getByRole('option',{name:'Date added',exact:true}).click();
    await checkSort(label+' restored');
  };
  const interact=async(next)=>{
    const style=()=>next.evaluate(el=>{const s=getComputedStyle(el);return {background:s.backgroundColor,filter:s.filter,scale:s.scale,transform:s.transform,outline:s.outlineColor};});
    await page.mouse.move(8,8);
    const rest=await style();
    await next.hover();
    await page.waitForTimeout(180);
    const hover=await style();
    assert.notDeepEqual(hover,rest,'idle pill hover feedback remains active');
    await page.mouse.down();
    await page.waitForTimeout(120);
    const press=await style();
    assert.notDeepEqual(press,hover,'idle pill press feedback remains active');
    assert.ok(parseFloat(press.scale)<.99,'actual pointer press uses the small shared transform feedback');
    await page.mouse.up();
    await page.waitForFunction(el=>el.getAttribute('aria-selected')==='true',await next.elementHandle());
  };
  try {
    await page.addInitScript({content:`(${installDesktopFixture.toString()})();(${installStremioFixture.toString()})(false);`});
    await page.addInitScript(({base,userId})=>{
      const put=(key,value)=>localStorage.setItem(key,JSON.stringify(value));
      put('aiostreams-web-servers',[{base,name:'Filter fixture',logo:null,lastUsed:1}]);
      put('aiostreams-web-server',base);
      put('jellyfin_credentials',{Servers:[{Id:'filter-fixture',ManualAddress:base,AccessToken:location.hash.startsWith('#/discover/filter-films')?'stock-fixture-token':'fixture-token',UserId:userId,DateLastAccessed:1,LastConnectionMode:2}]});
      put(`aiostreams-web-picked-user:${base}`,userId);
      put('tsugi-onboarding-complete-v1',true);
      put('tsugi-startup-area-v1','video');
      put('tsugi-streaming-destination-v1','server');
      put('aiostreams-web-interface-desktop-navigation','sidebar');
    },{base,userId});
    await page.routeWebSocket(u=>u.pathname.startsWith(prefix+'/'),()=>{});
    await page.route('**/*',async route=>{
      const u=new URL(route.request().url());
      if(!u.href.startsWith(base+'/'))return u.origin===origin?route.continue():route.abort();
      const path=u.pathname.slice(prefix.length),params=u.searchParams;
      requests.push({path,source:params.get('source'),types:params.get('IncludeItemTypes'),sortBy:params.get('SortBy'),sortOrder:params.get('SortOrder')});
      let json;
      if(path==='/Users/Me')json=user;
      else if(path==='/System/Info/Public')json=stockMode?{Id:'filter-fixture',ServerName:'Stock library fixture'}:{Id:'filter-fixture',ServerName:'Filter fixture',aiostreams:{features:{history:1,users:1}}};
      else if(path==='/UserViews')json=result([channelsView,{Id:'filter-films',Name:'Original film catalogue',CollectionType:'movies'}]);
      else if(path==='/AIOStreams/Users')json=[{user,avatar:null,needs:null}];
      else if(path==='/AIOStreams/Activity')json={users:[{user,avatar:null,hidden:false,locked:false,historyOf:userId,counts:{played:2,movies:2,episodes:0,inProgress:0,favorites:0,lastAt:now}}],sessions:[]};
      else if(path==='/AIOStreams/History')json={items:params.get('source')==='local'?entries.slice(0,1):entries,cursor:null};
      else if(path==='/LiveTv/Channels'||path==='/Items'||path==='/Genres')json=result([]);
      else if(path.startsWith('/DisplayPreferences/'))json={CustomPrefs:{}};
      else if(path==='/Sessions')json=[];
      else if(path.startsWith('/Sessions/')||path==='/Users/Configuration')return route.fulfill({status:204});
      else json=result([]);
      return route.fulfill({json,headers:{'cache-control':'no-store'}});
    });
    for(const width of [2048,440]){
      await page.setViewportSize({width,height:width===2048?1124:780});
      await page.goto(origin+'/#/favourites',{waitUntil:'domcontentloaded'});
      await pageBody().getByRole('heading',{name:'Favourites',exact:true}).waitFor();
      if(await page.locator('html').getAttribute('data-edition')!=='kai'){
        console.log('SKIP Kai-only page-filter treatment in regular TSUGI edition');
        return;
      }
      const favourites=pageBody().locator('[data-ui=pill-tabs][data-name=kind]');
      await pageBody().getByRole('heading',{name:'Favourites',exact:true}).waitFor();
      await pageBody().getByText('Nothing marked as a favourite yet.',{exact:true}).waitFor();
      await favourites.getByRole('tab',{name:'Channels',exact:true}).waitFor();
      await checkRail(favourites,'favourites '+width+' all');
      await verifySortInteraction('favourites '+width);
      // Deliberate CSS cascade witness: the screenshot is a normal renderer
      // state; separately exercise the existing art-glass attribute selector.
      const glassWitness=await favourites.evaluate(rail=>{
        const html=document.documentElement;
        const attrs=['data-art-wash','data-art-glass'].map(name=>[name,html.getAttribute(name)]);
        const modes=['frosted','liquid'].map(mode=>{
          html.setAttribute('data-art-wash','');
          html.setAttribute('data-art-glass',mode);
          const css=getComputedStyle(rail);
          return {mode,bg:css.backgroundColor,image:css.backgroundImage,border:css.borderTopWidth,shadow:css.boxShadow,blur:css.backdropFilter};
        });
        for(const [name,value] of attrs) value===null?html.removeAttribute(name):html.setAttribute(name,value);
        return modes;
      });
      assert.ok(glassWitness.every(o=>o.bg==='rgba(0, 0, 0, 0)'&&o.image==='none'&&o.border==='0px'&&o.shadow==='none'&&o.blur==='none'),'artwork wash/glass cascade cannot repaint opted-in backing rail');
      console.log('Art wash cascade witness',JSON.stringify(glassWitness));
      await capture('kai-aio-favourites-unframed-'+width);
      await interact(favourites.getByRole('tab',{name:'Movies',exact:true}));
      await checkRail(favourites,'favourites '+width+' movies');
      await page.waitForFunction(()=>location.hash.includes('kind=Movie'));
      await favourites.getByRole('tab',{name:'Channels',exact:true}).click();
      await pageBody().getByText('No favourite channels yet.',{exact:true}).waitFor();
      await checkRail(favourites,'favourites '+width+' channels');
      await page.goto(origin+'/#/history',{waitUntil:'domcontentloaded'});
      const history=pageBody().locator('[data-ui=pill-tabs][data-name=source]');
      await pageBody().getByRole('heading',{name:'Activity',exact:true}).waitFor();
      await pageBody().getByText('Original imported viewing',{exact:true}).waitFor();
      await checkRail(history,'activity '+width+' everything');
      await capture('kai-aio-activity-unframed-'+width);
      await interact(history.getByRole('tab',{name:'Played here',exact:true}));
      await pageBody().getByText('Original imported viewing',{exact:true}).waitFor({state:'hidden'});
      await pageBody().getByText('Original local viewing',{exact:true}).waitFor();
      await checkRail(history,'activity '+width+' played here');
      await capture('kai-aio-activity-played-here-'+width);
      // The separate, intentional view switch still has its own rail.
      const view=pageBody().locator('[data-ui=history-view]');
      assert.notEqual(await view.evaluate(el=>getComputedStyle(el).backgroundColor),'rgba(0, 0, 0, 0)');
      await history.getByRole('tab',{name:'Everything',exact:true}).click();
      await pageBody().getByText('Original imported viewing',{exact:true}).waitFor();
    }
    assert.ok(requests.some(r=>r.path==='/AIOStreams/History'&&r.source==='local'),'Played here requests the provider local-only history');
    assert.ok(requests.some(r=>r.path==='/Items'&&r.sortBy==='DateCreated,SortName'&&r.sortOrder==='Ascending')&&
      requests.some(r=>r.path==='/Items'&&r.sortBy==='SortName'&&r.sortOrder==='Ascending'),'sort direction and selected key update the actual provider query');
    // Discover's library SortPicker is exposed by stock Jellyfin-compatible
    // sessions, not AIO's pre-sorted catalogues. Exercise that real route too.
    stockMode=true;
    for(const width of [2048,440]){
      await page.setViewportSize({width,height:width===2048?1124:780});
      await page.goto(origin+'/#/discover/filter-films',{waitUntil:'domcontentloaded'});
      await page.reload({waitUntil:'domcontentloaded'});
      await pageBody().getByRole('heading',{name:'Original film catalogue',exact:true}).waitFor();
      const {direction}=await checkSort('stock discover '+width,'Ascending');
      await direction.click();
      await checkSort('stock discover '+width+' flipped');
      await capture('kai-discover-library-sort-'+width);
    }
    assert.ok(requests.some(r=>r.path==='/LiveTv/Channels'),'channel favourites retains actual provider request');
    assert.deepEqual(errors,[]);
    console.log('PASS: Kai AIO unframed page filters, individual hover/press, selected marker, real filtering at 2048 and 440.');
  } catch(error) {
    await capture('kai-aio-page-filters-debug').catch(()=>{});
    console.error('Kai AIO filters diagnostics',page.url(),requests.slice(-12),errors);
    throw error;
  } finally {await page.close();}
}
