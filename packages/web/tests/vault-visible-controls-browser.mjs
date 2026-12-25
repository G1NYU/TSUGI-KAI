import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { assertContextMenuDesign } from './context-menu-design-browser.mjs';

function installVaultControlsFixture(){
  if(window.top!==window)return;
  localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('vault'));
  localStorage.setItem('tsugi-onboarding-complete-v1','true');
  localStorage.setItem('tsugi.vault.intro','seen');
  localStorage.setItem('tsugi.landscape.local-only','true');
  const app=window.aiostreamsApp,native=window.__readerFixture;
  const fixture=window.__vaultControlsFixture={clipboard:'',reads:0,clipboardDenied:false,clipboardHold:false,commands:[]};
  Object.defineProperty(navigator,'clipboard',{value:{readText:async()=>{
    fixture.reads++;
    if(fixture.clipboardHold) await new Promise(resolve=>{fixture.releaseClipboard=resolve;});
    if(fixture.clipboardDenied)throw new DOMException('Denied','NotAllowedError');
    return fixture.clipboard;
  }},configurable:true});
  native.vaultJobs=[
    {id:'vault-book-done',vault_title:'Quiet Archive.epub',vault_direct:true,state:'done',bytes:12345,total:12345},
    {id:'vault-audio-running',vault_title:'Night Signal.m4a',vault_direct:false,state:'downloading',bytes:2048,total:46000},
    {id:'vault-audio-waiting',vault_title:'Morning Signal.m4a',vault_direct:false,state:'queued',bytes:0,total:null},
    {id:'vault-audio-paused',vault_title:'Field Recording.flac',vault_direct:true,state:'paused',bytes:9072,total:12000},
  ];
  const send=app.send.bind(app),subscribe=app.subscribe.bind(app),listeners=new Set();
  app.subscribe=listener=>{
    listeners.add(listener);
    const stop=subscribe(listener);
    return ()=>{listeners.delete(listener);stop();};
  };
  const emit=()=>queueMicrotask(()=>{
    const state={type:'download-state',folder:'Test downloads',jobs:native.vaultJobs.map(row=>({...row})),vault_rate_mib:0,aria2_available:true};
    for(const listener of listeners)listener(state);
  });
  fixture.complete=id=>{
    const row=native.vaultJobs.find(job=>job.id===id);
    if(row){row.state='done';row.bytes=row.total??4096;row.total=row.bytes;emit();}
  };
  fixture.emit=emit;
  native.emptyVaultFixture=()=>{native.vaultJobs=[];emit();};
  native.setVaultArchiveCount=count=>{
    native.vaultJobs=native.vaultJobs.filter(row=>!row.id.startsWith('vault-archive-'));
    native.vaultJobs.push(...Array.from({length:count},(_,index)=>({
      id:'vault-archive-'+index,vault_title:'Archive track '+index+'.m4a',vault_direct:true,state:'done',bytes:4096,total:4096,
    })));
    emit();
  };
  app.send=message=>{
    if(message.type==='download-control'){
      fixture.commands.push(message);
      const row=native.vaultJobs.find(row=>row.id===message.id);
      if(row&&['pause','resume'].includes(message.action))row.state=message.action==='pause'?'paused':'queued';
      emit();return;
    }
    if(message.type==='download-remove'){
      fixture.commands.push(message);
      native.vaultJobs=native.vaultJobs.filter(row=>row.id!==message.id);
      emit();return;
    }
    if(message.type==='download-add')fixture.commands.push(message);
    return send(message);
  };
}

export async function verifyVaultVisibleControlsBrowser({browser,origin,installDesktopFixture,screenshotDir,kaiSearchOnly=false}){
  const page=await browser.newPage({viewport:{width:1440,height:950},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try{
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installVaultControlsFixture.toString()+')();'});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const vault=page.locator('[data-page="vault"]'), controls=vault.getByRole('group',{name:'Vault controls'});
    const intake=vault.locator('#kura-link-capture'), search=vault.getByRole('searchbox',{name:'Search downloads'});
    const checkTransfer=async running=>{
      await running.getByRole('progressbar',{name:'Download progress for Night Signal.m4a',exact:true}).waitFor();
      assert.ok(await running.locator('.tsugi-task-progress').evaluate(node=>{
      const progress=node.querySelector('progress'),track=progress.getBoundingClientRect();
      const capsule=node.querySelector('.tsugi-progress-pill'),pill=capsule.getBoundingClientRect();
      const position=Math.max(0,progress.position),offset=track.width*position;
      const expected=position<.14?Math.min(offset,track.width-pill.width):Math.max(0,offset-pill.width);
      const start=getComputedStyle(node).direction==='rtl'?track.right-pill.right:pill.left-track.left;
      return track.height===10&&pill.height===28&&track.top-pill.bottom===6
        &&pill.left>=track.left-1&&pill.right<=track.right+1&&Math.abs(start-expected)<=1
        &&capsule.dataset.align===(position<.14?'leading':'trailing');
    }),'Vault status capsule fits its actual transfer bar');
    };
    if(kaiSearchOnly){
      await search.waitFor();
      assert.equal(await page.locator('html').getAttribute('data-edition'),'kai');
      for(const width of [2048,440]){
        await page.setViewportSize({width,height:width===2048?1124:850});
        const material=await search.evaluate(node=>{const style=getComputedStyle(node.closest('[data-tsugi-search]'));return [style.backgroundColor,style.borderTopColor,style.backdropFilter];});
        assert.deepEqual(material,['rgba(255, 255, 255, 0.03)','rgba(255, 255, 255, 0.05)','none']);
        await search.fill('Night Signal');await vault.locator('[data-vault-job-id="vault-audio-running"]').waitFor();
        assert.equal(await vault.locator('[data-vault-job-id="vault-book-done"]').count(),0);
        const running=vault.locator('[data-vault-job-id="vault-audio-running"]');
        await checkTransfer(running);
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-vault-glass-search-${width}.png`),animations:'disabled'});
        if(screenshotDir){await running.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,`kai-vault-transfer-${width}.png`),animations:'disabled'});}
        await search.fill('no matching download');await vault.getByText('No downloads match your search in this view.',{exact:true}).waitFor();
        await vault.getByRole('button',{name:'Clear search',exact:true}).click();assert.equal(await search.inputValue(),'');assert.ok(await search.evaluate(node=>document.activeElement===node));
        console.log('Kai Vault actual filter glass and focus',JSON.stringify({width,material}));
      }
      return;
    }
    const counts=()=>page.evaluate(()=>window.__vaultControlsFixture);
    const row=id=>vault.locator('[data-vault-job-id="'+id+'"]');
    const shell=vault.locator('[data-ui="tsugi-desktop-rail"]');
    const rail=vault.locator('[data-ui="kura-download-navigation"]');
    const railCounts=rail.locator('[data-count-badge="compact"]');
    await shell.getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await railCounts.first().waitFor({state:'visible'});
    await page.waitForFunction(()=>document.querySelector('[data-ui="kura-download-navigation"] [data-count-badge]')?.textContent==='4');
    assert.deepEqual(await railCounts.allTextContents(),['4','1','2','1']);
    const compactCounts=await railCounts.evaluateAll(nodes=>nodes.map(el=>{
      const {height,width}=el.getBoundingClientRect();
      return [height,width,getComputedStyle(el).borderRadius];
    }));
    assert.deepEqual(compactCounts,Array.from({length:4},()=>[22,22,'11px']));
    await shell.getByRole('button',{name:'Collapse sidebar',exact:true}).click();
    await railCounts.first().waitFor({state:'hidden'});
    const railAdd=vault.locator('[data-ui="tsugi-desktop-rail"]').getByRole('button',{name:'Add links',exact:true});
    const heroAdd=vault.locator('[data-ui="kura-hero"]').getByRole('button',{name:'Add links',exact:true});
    assert.equal(await railAdd.getAttribute('data-surface-finish'),'glass-pill','persistent shortcut uses the quiet surface');
    assert.match(await railAdd.evaluate(el=>getComputedStyle(el).backgroundImage),/^linear-gradient\(168deg,/, 'the separate rail shortcut retains its icon treatment');
    assert.deepEqual(await heroAdd.evaluate(el=>{const s=getComputedStyle(el);return [s.borderRadius,s.backgroundImage.startsWith('linear-gradient(')];}),['11px',true],'hero action uses the Silk primary material');
    assert.match(await heroAdd.getAttribute('class'),/\btsugi-series-primary\b/,'hero action keeps the primary treatment');
    const toolbar=vault.getByRole('group',{name:'Vault controls'});
    const flat=await toolbar.locator('.kura-control-group > button').evaluateAll(nodes=>nodes.map(node=>{
      const s=getComputedStyle(node);return {label:node.textContent.trim(),background:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow};
    }));
    assert.equal(flat.length,7,'all original toolbar commands are present');
    assert.ok(flat.every(c=>c.background==='rgba(0, 0, 0, 0)'&&c.image==='none'&&c.shadow==='none'),'originally flat Vault controls stay flat: '+JSON.stringify(flat));
    const hero=vault.locator('[data-ui="kura-hero"]');
    const title=vault.getByRole('heading',{name:'Vault',exact:true,level:1});
    const live=row('vault-audio-running');
    await live.waitFor();
    await vault.locator('.kura-hero-art > img.tsugi-design-illustration').evaluate(img=>img.decode());
    for(const width of [2560,2048,1440,390]){
      await page.setViewportSize({width,height:width===2560?1440:1000});
      await page.mouse.move(width-2,2);
      await page.evaluate(async()=>{ await document.fonts.ready; window.scrollTo(0,0); });
      const measured=await vault.evaluate(el=>{
        const measure=(selector)=>el.querySelector(selector).getBoundingClientRect();
        const art=el.querySelector('.kura-hero-art');
        const titlebar=el.querySelector('.tsugi-workspace-titlebar');
        const close=document.querySelector('[data-ui="window-controls"] button[data-name="close"]');
        const closeBox=close.getBoundingClientRect();
        const hero=el.querySelector('.kura-hero');
        const row=el.querySelector('[data-vault-job-id]');
        const lists=[...el.querySelectorAll('.tsugi-dashboard-list')];
        const destination=el.querySelector('.kura-destination-panel');
        const groups=lists.map(list=>{
          const h=list.querySelector('h3'), badge=list.querySelector('header [data-count-badge]');
          const tile=list.querySelector('.kura-file-icon');
          const box=n=>n?.getBoundingClientRect();
          return {edge:box(h).left,tile:box(tile)?.left,right:box(badge).right,
            size:getComputedStyle(h).fontSize,line:getComputedStyle(h).lineHeight,
            badgeWidth:box(badge).width,badgeHeight:box(badge).height};
        });
        const commandSizes=['.kura-archive-toggle','.kura-search-downloads label','.kura-search-downloads > button'].map(selector=>measure(selector).height);
        return {destinationLine:getComputedStyle(destination).borderBlockStartWidth,groups,commandSizes,pageWidth:innerWidth,scrollWidth:document.documentElement.scrollWidth,
          artTop:art.getBoundingClientRect().top,artEnd:art.getBoundingClientRect().right,titlebarDivider:getComputedStyle(titlebar).boxShadow,titlebarText:titlebar.textContent.trim(),
          closeHit:close.contains(document.elementFromPoint(closeBox.x+closeBox.width/2,closeBox.y+closeBox.height/2)),
          x:measure('#kura-hero-title').left,controlsX:measure('.kura-controls').left,
          heroHeight:hero.clientHeight,mask:getComputedStyle(art).maskImage,
          queueBeforeComposer:measure("#kura-transfers").top<measure("#kura-link-capture").top,
          creditsClear:measure("[data-ui=landscape-artwork-controls]").top>=measure(".kura-hero-actions").bottom,
          rowSurface:getComputedStyle(row).backgroundColor,tile:measure('.kura-file-icon').width};
      });
      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await page.screenshot({path:join(screenshotDir,'vault-cohesion-after-'+width+'.png'),animations:'disabled'});
        if(width===1440){
          await live.screenshot({path:join(screenshotDir,'vault-transfer-after.png'),animations:'disabled'});
        }
      }
      assert.ok(Math.abs(measured.artTop)<=1&&Math.abs(measured.artEnd-width)<=1&&measured.closeHit,JSON.stringify(measured));
      if(width===2560||width===390){
        // A full-width box can still paint an empty rim: sample the actual last pixel column.
        const edge=await page.screenshot({clip:{x:width-1,y:112,width:1,height:84},animations:'disabled'});
        const variation=await page.evaluate(async data=>{
          const image=new Image();
          image.src='data:image/png;base64,'+data;
          await image.decode();
          const canvas=document.createElement('canvas');
          canvas.width=image.width; canvas.height=image.height;
          const ctx=canvas.getContext('2d');
          ctx.drawImage(image,0,0);
          const pixels=ctx.getImageData(0,0,canvas.width,canvas.height).data;
          return Math.max(...pixels.filter((_,i)=>i%4===2))-Math.min(...pixels.filter((_,i)=>i%4===2));
        },edge.toString('base64'));
        assert.ok(variation>=12,'Vault paints artwork, not a flat strip, at the rightmost pixel at '+width+'px (variation: '+variation+')');
      }
      assert.equal(measured.titlebarDivider,'none','Vault has no caption separator');
      assert.equal(measured.titlebarText,'','Vault has no duplicate titlebar label');
      assert.equal(await title.count(),1,'one Vault title names the workspace');
      assert.equal(await hero.getByRole('heading',{name:'Vault'}).count(),1);
      assert.ok(Math.abs(measured.x-measured.controlsX)<=1&&measured.scrollWidth<=width+1,JSON.stringify(measured));
      assert.match(measured.mask,/gradient/,'art fades before the download controls');
      // Sample an idle row, not the mouse location after a screenshot scroll.
      assert.equal(measured.rowSurface,'rgba(0, 0, 0, 0)','transfer queue should not paint one card per row');
      assert.equal(measured.tile,42,'file tiles align to one square');
      assert.ok(measured.queueBeforeComposer,'transfers should be reachable before the link form');
      assert.ok(measured.creditsClear,'artwork credits do not cover the hero actions');
      assert.equal(measured.destinationLine,'0px','the toolbar divider is enough above the destination');
      assert.ok(measured.groups.length>1,'exercise several queue groups');
      const [reference]=measured.groups;
      assert.deepEqual([reference.badgeWidth,reference.badgeHeight],[22,22],'Queue groups use the same compact count as the rail');
      for(const group of measured.groups){
        assert.ok(Math.abs(group.edge-measured.controlsX)<=1&&Math.abs(group.edge-group.tile)<=1,JSON.stringify(group));
        assert.deepEqual([group.size,group.line,group.badgeWidth,group.badgeHeight],[reference.size,reference.line,reference.badgeWidth,reference.badgeHeight]);
        assert.ok(Math.abs(group.right-reference.right)<=1,JSON.stringify(group));
      }
      assert.ok(measured.commandSizes.every(size=>Math.abs(size-44)<=.5),JSON.stringify(measured.commandSizes));
    }
    await page.setViewportSize({width:390,height:900});
    await railAdd.hover();
    const addAlignment=await railAdd.evaluate(button=>{
      const sidebar=button.closest('.tsugi-desktop-rail').getBoundingClientRect();
      const bounds=button.getBoundingClientRect();
      const icon=button.querySelector('svg').getBoundingClientRect();
      const active=button.parentElement.querySelector('[aria-pressed="true"]').getBoundingClientRect();
      const center=rect=>(rect.left+rect.right)/2;
      return {inlineStart:bounds.left-sidebar.left,inlineEnd:sidebar.right-bounds.right,
        iconOffset:center(icon)-center(bounds),routeOffset:center(active)-center(bounds),width:bounds.width,height:bounds.height};
    });
    assert.ok(Math.abs(addAlignment.inlineStart-addAlignment.inlineEnd)<=1&&Math.abs(addAlignment.iconOffset)<=.5&&
      Math.abs(addAlignment.routeOffset)<=.5&&addAlignment.width>=44&&addAlignment.height>=44,
      'compact Add links has balanced gutters, a centered icon and the same axis as the active tile: '+JSON.stringify(addAlignment));
    await railAdd.press('Enter');
    assert.ok(await intake.locator('input:not([type="checkbox"]),textarea').first().evaluate(field=>document.activeElement===field),'compact shortcut still focuses the link field');
    const addRow=controls.getByRole('group',{name:'Add downloads'});
    const commands=await addRow.getByRole('button').evaluateAll(nodes=>nodes.map(button=>{
      const icon=button.querySelector('svg').getBoundingClientRect();
      const bounds=button.getBoundingClientRect();
      const style=getComputedStyle(button);
      return {y:icon.top,centered:Math.abs((icon.left+icon.right-bounds.left-bounds.right)/2)<=1,
        width:bounds.width,height:bounds.height,clipped:button.scrollWidth>button.clientWidth+1,
        surface:style.backgroundImage,fill:style.backgroundColor};
    }));
    assert.equal(commands.length,3);
    const [firstCommand]=commands;
    assert.ok(commands.every(item=>item.centered&&!item.clipped&&item.height>=44&&Math.abs(item.width-firstCommand.width)<=1&&Math.abs(item.y-firstCommand.y)<=1),
      'compact add commands align their icons and preserve labels: '+JSON.stringify(commands));
    assert.ok(commands.every(item=>item.surface===firstCommand.surface&&item.fill===firstCommand.fill),
      'the three toolbar shortcuts use one material: '+JSON.stringify(commands));
    await page.setViewportSize({width:1440,height:950});
    await page.evaluate(()=>window.scrollTo(0,0));
    await hero.getByRole('button',{name:'View transfers',exact:true}).press('Enter');
    assert.equal(await vault.locator('#kura-transfers').evaluate(el=>el===document.activeElement),true,'hero can jump to the transfer list by keyboard');
    await heroAdd.press('Enter');
    await page.waitForFunction(()=>document.activeElement?.type==='url');
    await page.emulateMedia({forcedColors:'active',reducedMotion:'reduce'});
    assert.equal(await hero.locator('.kura-hero-art').evaluate(el=>getComputedStyle(el).visibility),'hidden','forced colors prioritises legible controls over decoration');
    await page.emulateMedia({forcedColors:'none',reducedMotion:'reduce'});


    const base=await counts();
    assert.equal(base.reads,0);
    await controls.getByRole('button',{name:'New download',exact:true}).click();
    const single=intake.getByRole('textbox',{name:'Download link',exact:true});
    await page.waitForFunction(()=>document.activeElement?.type==='url');
    assert.equal((await counts()).reads,0,'opening the composer does not read the clipboard');
    const batchMode=intake.locator('button:has([data-tsugi-action-morph])');
    await batchMode.getByText('Batch links',{exact:true}).waitFor();
    const dimensions=()=>batchMode.evaluate(node=>[node.offsetWidth,node.offsetHeight]);
    const size=await dimensions();
    await batchMode.press('Space');
    assert.equal(await batchMode.getAttribute('aria-label'),'Single link');
    assert.equal(await batchMode.locator('[data-morph-current="true"]').textContent(),'Single link');
    assert.deepEqual(await dimensions(),size,'Vault mode labels share one fixed-width slot');
    await batchMode.press('Space');
    assert.equal(await batchMode.getAttribute('aria-label'),'Batch links');
    assert.deepEqual(await dimensions(),size);

    await page.evaluate(()=>Object.assign(window.__vaultControlsFixture,{
      clipboard:'https://youtu.be/abcdefghijk https://example.test/quiet.epub',clipboardHold:true,
    }));
    const paste=controls.locator('[data-ui="vault-paste-links"]');
    await paste.press('Enter');
    assert.equal(await paste.getAttribute('aria-busy'),'true');
    assert.equal(await paste.getAttribute('aria-label'),'Loading…');
    assert.ok(await paste.evaluate(button=>document.activeElement===button),'clipboard feedback keeps keyboard focus');
    await paste.press('Enter');
    assert.equal((await counts()).reads,1,'repeated Enter does not read the clipboard twice');
    await page.evaluate(()=>{window.__vaultControlsFixture.clipboardHold=false;window.__vaultControlsFixture.releaseClipboard();});
    const batch=intake.getByRole('textbox',{name:'Download links (one per line)',exact:true});
    await batch.waitFor();
    assert.equal(await batch.inputValue(),'https://youtu.be/abcdefghijk\nhttps://example.test/quiet.epub');
    assert.equal((await counts()).reads,1);
    assert.deepEqual((await counts()).commands,[],'pasting does not submit a download');
    await intake.getByRole('button',{name:'Single link',exact:true}).click();

    await controls.getByRole('button',{name:'Batch download',exact:true}).click();
    await batch.waitFor();
    await intake.getByRole('button',{name:'Single link',exact:true}).click();
    await page.evaluate(()=>{window.__vaultControlsFixture.clipboardDenied=true;});
    await controls.getByRole('button',{name:'Paste links',exact:true}).click();
    await intake.getByRole('alert').getByText(/Paste into the download field instead/).waitFor();
    assert.equal(await single.inputValue(),'');

    await search.fill('nIGHT signal');
    await row('vault-audio-running').waitFor();
    await checkTransfer(row('vault-audio-running'));
    assert.equal(await row('vault-audio-waiting').count(),0);
    assert.equal(await row('vault-book-done').count(),0);
    assert.ok((await search.boundingBox()).width>=80,'filtering out the completed archive keeps the query input usable');
    const kinds=vault.getByRole('group',{name:'Download type',exact:true});
    const selectedFilterPill=kinds.locator('.tsugi-selection-glide');
    await selectedFilterPill.waitFor({state:'visible'});
    assert.match(await selectedFilterPill.evaluate(el=>getComputedStyle(el).backgroundImage),/^linear-gradient\(/, 'Vault selection uses the shared raised Silk Segment finish');

    const musicFilter=kinds.getByRole('button',{name:'Music',exact:true});
    await musicFilter.click();
    for(const width of [2560,440]){
      await page.setViewportSize({width,height:width===2560?1440:900});
      // Three domains: extreme input, real no-match state, and focus recovery.
      await search.fill('x'.repeat(200));
      await vault.getByText('No downloads match your search in this view.',{exact:true}).waitFor();
      assert.equal(await vault.locator('[data-ui="vault-empty-art"]').count(),0,'filters do not make a populated queue look empty');
      const clear=vault.getByRole('button',{name:'Clear search',exact:true});
      await clear.scrollIntoViewIfNeeded();
      const bounds=await clear.boundingBox(), field=await search.boundingBox();
      assert.ok(bounds?.height>=44&&bounds.x>=0&&bounds.x+bounds.width<=width,'recovery action fits and preserves its target size');
      assert.ok(field?.width>=80&&field.x>=0&&field.x+field.width<=width,'the long query stays inside the search control');
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,'vault-search-recovery-'+width+'.png'),animations:'disabled'});
      await clear.press('Enter');
      assert.equal(await search.inputValue(),'');
      await page.waitForFunction(()=>document.activeElement?.getAttribute('aria-label')==='Search downloads');
      assert.equal(await musicFilter.getAttribute('aria-pressed'),'true','clearing the query keeps the current media filter');
      assert.equal(await row('vault-book-done').count(),0);
      await row('vault-audio-running').waitFor();
    }
    await page.setViewportSize({width:1440,height:950});
    await kinds.getByRole('button',{name:'All',exact:true}).click();
    await row('vault-book-done').waitFor();
    // Enable only the existing share action after entering Vault. Do not start
    // Watch profile onboarding or send to an actual Discord destination.
    await page.evaluate(()=>{window.aiostreamsApp.stremioAddons=true;});
    await search.fill('Quiet Archive');
    await row('vault-book-done').click({button:'right'});
    const transferMenu=page.getByRole('menu',{name:'Actions for Completed media',exact:true});
    await assertContextMenuDesign(transferMenu);
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'vault-transfer-context-menu.png'),animations:'disabled'});
    await page.keyboard.press('Escape');
    await transferMenu.waitFor({state:'hidden'});
    await page.evaluate(()=>{window.aiostreamsApp.stremioAddons=false;});
    await search.fill('');

    const archive=page.locator('#kura-completed-downloads');
    const toggle=page.locator('[aria-controls="kura-completed-downloads"]');
    assert.equal(await toggle.getAttribute('aria-expanded'),'true','small archives start open');
    const geometry=control=>control.evaluate(node=>{
      const r=node.getBoundingClientRect();
      return {x:r.x,width:r.width,height:r.height};
    });
    const archiveSize=await geometry(toggle);
    assert.ok(archiveSize.height>=40,'desktop archive action is at least 40px tall: '+JSON.stringify(archiveSize));
    await toggle.focus();
    await toggle.press('Enter');
    await archive.waitFor({state:'hidden'});
    assert.deepEqual(await geometry(toggle),archiveSize,'open and closed labels reserve the same slot');
    assert.equal(await toggle.getAttribute('aria-expanded'),'false');
    assert.equal(await row('vault-audio-running').isVisible(),true,'active transfer is outside the archive');
    await toggle.press('Space');
    await row('vault-book-done').waitFor();
    assert.equal(await toggle.evaluate(el=>document.activeElement===el),true);
    await page.emulateMedia({reducedMotion:'no-preference'});
    await toggle.evaluate(element=>{
      element.addEventListener('click',()=>{
        const rect=element.getBoundingClientRect();
        window.__vaultTapFeedback={animated:element.getAnimations().some(animation=>animation.id==='tsugi-click-feedback'),
          bounds:{x:rect.x,width:rect.width,height:rect.height}};
      },{once:true});
      const label=element.querySelector('[data-tsugi-morph-text]');
      const observer=new MutationObserver(entries=>{
        if(entries.some(entry=>entry.attributeName==='data-morphing')){
          window.__vaultLabelMorphed=true;
          observer.disconnect();
        }
      });
      observer.observe(label,{attributes:true});
    });
    await toggle.click();
    await archive.waitFor({state:'hidden'});
    assert.deepEqual(await page.evaluate(()=>window.__vaultTapFeedback),{animated:true,bounds:archiveSize},'the click effect does not move the hit area');
    await page.waitForFunction(()=>window.__vaultLabelMorphed===true);
    assert.equal(await toggle.getAttribute('aria-label'),'Show completed');
    await toggle.locator('[data-tsugi-morph-text]:not([data-morphing])').waitFor();
    assert.deepEqual(await geometry(toggle),archiveSize,'click and text motion restore the original hit area');
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.reload({waitUntil:'domcontentloaded'});
    await row('vault-book-done').waitFor();

    await page.evaluate(()=>window.__readerFixture.setVaultArchiveCount(1200));
    await vault.getByRole('button',{name:'Show completed',exact:true}).waitFor();
    assert.equal(await archive.locator('[data-vault-job-id]').count(),0,'large archives are not mounted while collapsed');
    assert.equal(await row('vault-audio-running').isVisible(),true);
    await toggle.click();
    await row('vault-archive-28').waitFor();
    assert.equal(await archive.locator('[data-vault-job-id]').count(),30);
    const archivePages=vault.getByRole('group',{name:'Completed download pages'});
    await archivePages.getByRole('button',{name:'Next',exact:true}).click();
    await row('vault-archive-29').waitFor();
    assert.equal(await row('vault-book-done').count(),0);
    await archivePages.getByRole('button',{name:'Previous',exact:true}).click();
    await row('vault-book-done').waitFor();
    await toggle.click();
    await search.fill('Archive track 1199.m4a');
    await row('vault-archive-1199').waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true','search opens matches even when the archive was collapsed');
    await search.fill('');
    await archive.waitFor({state:'hidden'});
    const completed=vault.getByRole('navigation',{name:'Download views'}).getByRole('button',{name:'Completed',exact:true});
    await completed.click();
    await row('vault-book-done').waitFor();
    assert.equal(await toggle.getAttribute('aria-expanded'),'true','choosing Completed opens the archive directly');
    await page.evaluate(()=>window.__readerFixture.setVaultArchiveCount(0));
    await vault.getByRole('navigation',{name:'Download views'}).getByRole('button',{name:'All downloads',exact:true}).click();
    if(await toggle.getAttribute('aria-expanded')==='false')await toggle.click();
    await row('vault-book-done').waitFor();
    assert.deepEqual((await counts()).commands,[],'archive visibility, paging and search do not alter the queue');
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      const header=vault.locator('#kura-transfers > header');
      assert.ok((await geometry(toggle)).height>=(width===390?44:40),'archive toggle uses the correct target size at '+width);
      assert.equal(await header.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Downloads heading and archive controls fit at '+width);
      assert.equal(await search.evaluate(el=>el.getBoundingClientRect().width>80),true);
      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await header.screenshot({path:join(screenshotDir,'vault-archive-header-'+width+'.png'),animations:'disabled'});
      }
    }
    await page.setViewportSize({width:1440,height:950});

    const settings=controls.getByRole('button',{name:'Open transfer settings',exact:true});
    const settingsPanel=vault.locator('.tsugi-vault-transfer-settings');
    for(const width of [2048,390]){
      await page.setViewportSize({width,height:width===2048?1124:850});
      await settings.press('Enter');
      await settingsPanel.locator('summary').waitFor();
      assert.equal(await settingsPanel.evaluate(el=>el.open&&el.querySelector('summary')===document.activeElement),true);
      const focus=await settingsPanel.locator('summary').evaluate(node=>{
        const style=getComputedStyle(node),probe=document.createElement('span');
        probe.style.color='var(--tsugi-accent)'; node.append(probe);
        const accent=getComputedStyle(probe).color;
        probe.remove();
        const frame=node.getBoundingClientRect(),icon=node.querySelector('svg').getBoundingClientRect();
        return [node.matches(':focus-visible'),style.outlineColor===accent,style.outlineWidth,style.outlineOffset,icon.left-frame.left>=6];
      });
      assert.deepEqual(focus,[true,true,'2px','-2px',true],'Transfer settings uses the accent inset keyboard ring at '+width);
      const measured=await settingsPanel.evaluate(node=>{
        const boxes=[...node.querySelectorAll('select')].map(select=>select.getBoundingClientRect().toJSON());
        return {boxes,unclipped:node.scrollWidth<=node.clientWidth+1};
      });
      assert.equal(measured.boxes.length,2,'both transfer settings are available');
      assert.ok(measured.unclipped&&Math.abs(measured.boxes[0].left-measured.boxes[1].left)<=1
        &&Math.abs(measured.boxes[0].right-measured.boxes[1].right)<=1,
        'the two controls share both edges without horizontal overflow: '+JSON.stringify(measured));
      if(screenshotDir)await settingsPanel.screenshot({path:join(screenshotDir,'vault-transfer-settings-'+width+'.png'),animations:'disabled'});
      await settingsPanel.locator('summary').press('Enter');
      assert.equal(await settingsPanel.evaluate(el=>el.open),false,'keyboard collapses transfer settings');
    }
    await page.setViewportSize({width:1440,height:950});

    await controls.getByRole('button',{name:'Pause all',exact:true}).click();
    await page.waitForFunction(()=>window.__vaultControlsFixture.commands.length===2);
    assert.deepEqual((await counts()).commands.map(q=>[q.id,q.action]),[
      ['vault-audio-running','pause'],['vault-audio-waiting','pause'],
    ]);
    await controls.getByRole('button',{name:'Resume all',exact:true}).click();
    await page.waitForFunction(()=>window.__vaultControlsFixture.commands.length===5);
    assert.deepEqual((await counts()).commands.slice(2).map(q=>[q.id,q.action]),[
      ['vault-audio-running','resume'],['vault-audio-waiting','resume'],['vault-audio-paused','resume'],
    ]);

    const clear=controls.getByRole('button',{name:'Clear completed',exact:true});
    const dialog=vault.getByRole('dialog',{name:'Clear completed downloads?'});
    for(const width of [2048,390]){
      await page.setViewportSize({width,height:width===2048?1124:850});
      await clear.press('Enter');
      await dialog.getByText('Your downloaded files will stay on this PC.').waitFor();
      const geometry=await dialog.evaluate(node=>{
        const bounds=node.getBoundingClientRect();
        const title=node.querySelector('header').getBoundingClientRect();
        const description=node.querySelector('.kura-import-description').getBoundingClientRect();
        return {width:bounds.width,windowWidth:innerWidth,gutter:title.left-bounds.left,
          gap:description.top-title.bottom,x:Math.abs(description.left-title.left),unclipped:node.scrollWidth<=node.clientWidth+1};
      });
      assert.ok(geometry.unclipped&&geometry.width<=geometry.windowWidth-24&&geometry.gutter>=20
        &&geometry.gap>=12&&geometry.gap<=16&&geometry.x<=1,
        'confirmation header and description share the gutter and a single readable gap: '+JSON.stringify(geometry));
      const keep=await dialog.getByRole('button',{name:'Keep entries',exact:true}).evaluate(el=>{
        const style=getComputedStyle(el);
        const swatch=document.createElement('span');
        swatch.style.color='var(--tsugi-accent)';
        el.parentElement.append(swatch);
        const accent=getComputedStyle(swatch).color;
        swatch.remove();
        return {focused:document.activeElement===el,offset:style.outlineOffset,tinted:style.outlineColor===accent};
      });
      assert.deepEqual(keep,{focused:true,offset:'-2px',tinted:true},'keyboard focus is an inset theme cue, not the global white ring');
      if(screenshotDir)await dialog.screenshot({path:join(screenshotDir,'vault-clear-confirmation-'+width+'.png'),animations:'disabled'});
      await page.keyboard.press('Escape');
      await dialog.waitFor({state:'detached'});
      const trigger=await clear.elementHandle();
      await page.waitForFunction(button=>document.activeElement===button,trigger);
      await trigger?.dispose();
      assert.equal((await counts()).commands.length,5,'closing confirmation does not alter the queue');
    }
    await page.setViewportSize({width:1440,height:950});
    await clear.click();
    await dialog.getByRole('button',{name:'Remove entries'}).click();
    await row('vault-book-done').waitFor({state:'detached'});
    assert.deepEqual((await counts()).commands.at(-1),{type:'download-remove',id:'vault-book-done',files:false});
    assert.equal(await row('vault-audio-running').count(),1);
    for(const width of [2048,1440,900,760,390]){
      await page.setViewportSize({width,height:900});
      assert.equal(await controls.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Vault controls fit at '+width);
      assert.equal(await search.evaluate(el=>el.getBoundingClientRect().width>80),true);
      const geometry=await controls.evaluate(el=>{
        const area=el.closest('.tsugi-vault-workspace');
        const rect=el.getBoundingClientRect();
        const metrics=area.querySelector('.tsugi-dashboard-metrics').getBoundingClientRect();
        const inspector=area.querySelector('.kura-destination-panel').getBoundingClientRect();
        const sharedTop=rect.bottom<=metrics.top&&rect.bottom<=inspector.top;
        const aligned=Math.abs(metrics.top-inspector.top)<=1&&Math.abs(rect.right-inspector.right)<=1;
        return {sharedTop,aligned,stacked:inspector.top>=metrics.bottom};
      });
      assert.equal(geometry.sharedTop,true,'Vault controls should precede both columns at '+width);
      assert.equal(width>900?geometry.aligned:geometry.stacked,true,'Vault metrics and Save to alignment at '+width);

      if(screenshotDir){
        await mkdir(screenshotDir,{recursive:true});
        await controls.scrollIntoViewIfNeeded();
        await controls.screenshot({path:join(screenshotDir,'vault-controls-'+width+'.png'),animations:'disabled'});
      }
    }
    assert.equal(await vault.locator('[data-ui="vault-empty-art"]').count(),0);
    await page.evaluate(()=>window.__readerFixture.emptyVaultFixture());
    const empty=vault.locator('.tsugi-vault-empty');
    await empty.getByRole('heading',{name:'No downloads yet',exact:true}).waitFor();
    const art=empty.locator('[data-ui="vault-empty-art"]');
    await art.scrollIntoViewIfNeeded();
    assert.match(await art.getAttribute('src'),/vault-empty-file-room[.]/);
    assert.equal(await art.evaluate(img=>img.decode().then(()=>img.naturalWidth)),240);
    const add=empty.getByRole('button',{name:'Add your first link',exact:true});
    const glass=await add.evaluate(node=>{const style=getComputedStyle(node);return [style.backgroundImage,style.backdropFilter,style.borderTopLeftRadius];});
    assert.match(glass[0],/^linear-gradient/);
    assert.match(glass[1],/blur\(9px\)/);
    assert.equal(glass[2],'11px');
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      assert.equal(await empty.evaluate(el=>el.scrollWidth<=el.clientWidth+1),true,'Vault empty state fits at '+width);
      assert.ok((await geometry(add)).height>=44);
      if(screenshotDir)await empty.screenshot({path:join(screenshotDir,'vault-empty-'+width+'.png'),animations:'disabled'});
    }
    await add.press('Enter');
    await page.waitForFunction(()=>document.activeElement?.type==='url');
    assert.deepEqual(errors,[]);
  }finally{await page.close();}
  await verifyVaultCompletionDrawBrowser({browser,origin,installDesktopFixture,screenshotDir});
}

export async function verifyVaultCompletionDrawBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  for(const [width,height,reducedMotion] of [[2048,1124,'no-preference'],[390,850,'reduce']]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion});
    const errors=[];
    page.on('pageerror',error=>errors.push(error.message));
    try{
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installVaultControlsFixture.toString()+')();'});
      await page.addInitScript(()=>{
        window.__vaultCheckDraws=[];
        const animate=Element.prototype.animate;
        Element.prototype.animate=function(keyframes,options){
          const animation=animate.call(this,keyframes,options);
          if(this.parentElement?.classList.contains('kura-completion-check'))
            window.__vaultCheckDraws.push({animation,options,keyframes,id:this.closest('[data-vault-job-id]')?.dataset.vaultJobId});
          return animation;
        };
      });
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const restored=page.locator('[data-vault-job-id="vault-book-done"] .kura-completion-check');
      await restored.waitFor();
      assert.equal(await restored.getAttribute('aria-hidden'),'true','the mark is decorative; the text remains the accessible status');
      assert.equal(await page.evaluate(()=>window.__vaultCheckDraws.length),0,'opening Vault never animates restored completions');
      const row=page.locator('[data-vault-job-id="vault-audio-running"]');
      await row.getByText('Downloading',{exact:true}).waitFor();
      const startedAt=await page.evaluate(()=>{
        const startedAt=performance.now();
        window.__vaultControlsFixture.complete('vault-audio-running');
        return startedAt;
      });
      await row.getByText('Complete',{exact:true}).waitFor();
      const check=row.locator('.kura-completion-check');
      await check.waitFor();
      const draws=await page.evaluate(()=>window.__vaultCheckDraws.map(({id,options,keyframes})=>({id,options,keyframes})));
      assert.deepEqual(draws,reducedMotion==='reduce'?[]:[{
        id:'vault-audio-running',options:{duration:240,easing:'ease-out'},keyframes:[{strokeDashoffset:'1'},{strokeDashoffset:'0'}],
      }]);
      await page.evaluate(async()=>{for(const draw of window.__vaultCheckDraws)await draw.animation.finished;});
      assert.equal(await check.locator('path').evaluate(path=>getComputedStyle(path).strokeDashoffset),'0px','the complete icon is fully drawn');
      await page.evaluate(()=>window.__vaultControlsFixture.emit());
      const archive=page.locator('[aria-controls="kura-completed-downloads"]');
      await archive.press('Enter');
      await row.waitFor({state:'detached'});
      // Prove the same completion isn't claimed twice even if the archive
      // remount appears inside the original eligible interval.
      await page.evaluate(at=>Object.defineProperty(performance,'now',{configurable:true,value:()=>at+100}),startedAt);
      try{
        await archive.press('Enter');
        await check.waitFor();
        assert.equal(await page.evaluate(()=>window.__vaultCheckDraws.length),draws.length,'snapshots and reopening the archive do not replay completion');
      }finally{await page.evaluate(()=>Reflect.deleteProperty(performance,'now'));}
      const archiveRows=page.locator('.kura-archive-rows [data-vault-job-id]');
      assert.equal(await archiveRows.count(),2);
      const hasRule=element=>element.evaluate(node=>getComputedStyle(node,'::after').content!=='none');
      assert.ok(await hasRule(archiveRows.first()),'a rule still separates adjacent completed transfers');
      assert.equal(await hasRule(archiveRows.last()),false,'the last transfer does not double up the next section divider');
      await page.getByRole('searchbox',{name:'Search downloads'}).fill('Night Signal');
      const geometry=await page.locator('.kura-page').evaluate(node=>{
        const border=(selector,edge)=>parseFloat(getComputedStyle(node.querySelector(selector)).getPropertyValue('border-block-'+edge+'-width'));
        const box=selector=>node.querySelector(selector).getBoundingClientRect();
        return {
          rules:[border('.kura-local-folder','start'),border('.kura-local-folder','end'),border('.tsugi-vault-composer','end'),
            border('.kura-bandwidth-panel','start'),border('.kura-services-panel','start')],
          sectionRule:border('.tsugi-vault-composer','start'),
          folderGap:box('.kura-local-folder').top-box('.tsugi-vault-intake input[type="url"]').bottom,
        };
      });
      assert.deepEqual(geometry.rules,[0,0,0,0,0],'the five marked form and inspector dividers are gone');
      assert.ok(geometry.sectionRule===1&&geometry.folderGap>=12,'intake stays separated and the folder still has breathing room');
      await check.waitFor();
      assert.equal(await hasRule(row),false,'a lone search result has no trailing divider');
      if(screenshotDir&&width===2048){
        await mkdir(screenshotDir,{recursive:true});
        await row.evaluate(node=>node.closest('.kura-archive-page').scrollIntoView({block:'start',behavior:'instant'}));
        await page.screenshot({path:join(screenshotDir,'vault-transfer-complete-'+width+'.png'),animations:'disabled'});
      }
      assert.deepEqual(errors,[]);
    }finally{await page.close();}
  }
}

export async function verifyVaultFolderBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  for(const [width,height] of [[2048,1124],[440,850]]){
    const page=await browser.newPage({viewport:{width,height},locale:'en-GB',reducedMotion:width===2048?'no-preference':'reduce'});
    try{
      await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installVaultControlsFixture.toString()+')();'});
      await page.route('**/*',route=>new URL(route.request().url()).origin===origin?route.continue():route.abort());
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const vault=page.locator('[data-page="vault"]'),deck=vault.locator('[data-ui="glass-folder-deck"]');
      const pending=deck.locator('[data-folder="queued"]'), done=deck.locator('[data-folder="done"]');
      await pending.waitFor();
      // The exit splash temporarily fixes and clips #root; scroll/focus before
      // its removal may be lost even after the underlying DOM is visible.
      await page.locator('#splash').waitFor({state:'detached'});
      await page.locator('#root:not([data-arriving])').waitFor({state:'attached'});
      assert.equal(await deck.locator('[data-folder="active"]').getAttribute('data-count'),'1');
      assert.equal(await pending.getAttribute('data-count'),'2');
      assert.equal(await done.getAttribute('data-count'),'1');
      assert.equal(await pending.locator('.gf-files').getAttribute('inert'),'');
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await deck.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,`kai-vault-folders-closed-${width}.png`)});}
      if(width===2048){
        await pending.locator('.gf-hit').hover();
        assert.equal(await pending.locator('.gf-front').evaluate(node=>getComputedStyle(node).getPropertyValue('--gf-hinge').trim()),'-11deg');
      }
      await pending.locator('.gf-hit').focus();await pending.locator('.gf-hit').press('Enter');
      assert.equal(await pending.locator('.gf-hit').getAttribute('aria-expanded'),'true');
      assert.equal(await pending.locator('.gf-files').getAttribute('inert'),null);
      // Bring the opened folder (including its fan) into the middle of the
      // compact scrollport. A partially visible root can satisfy Playwright's
      // scrollIntoViewIfNeeded while Chromium is still snapping the deck.
      if(width===440) await pending.evaluate(node=>node.scrollIntoView({block:'center',inline:'center',behavior:'instant'}));
      else await pending.scrollIntoViewIfNeeded();
      await pending.evaluate(async node=>{await Promise.allSettled(node.getAnimations({subtree:true}).map(animation=>animation.finished));});
      const geometry=await pending.evaluate(node=>{
        const rect=el=>{const b=el.getBoundingClientRect();return {left:b.left,right:b.right,top:b.top,bottom:b.bottom,width:b.width,height:b.height};};
        return {root:rect(node),title:rect(node.querySelector('.gf-label')),titleFits:node.querySelector('.gf-title').scrollWidth<=node.querySelector('.gf-title').clientWidth+1,titleFont:parseFloat(getComputedStyle(node.querySelector('.gf-title')).fontSize)*Number(getComputedStyle(node).getPropertyValue('--gf-scale')),metaFont:parseFloat(getComputedStyle(node.querySelector('.gf-meta')).fontSize)*Number(getComputedStyle(node).getPropertyValue('--gf-scale')),key:rect(node.querySelector('.gf-key')),files:[...node.querySelectorAll('.gf-sheet')].map(rect),label:node.querySelector('.gf-meta')?.textContent};
      });
      assert.equal(geometry.label,'2 files');
      assert.ok(geometry.key.width>=44&&geometry.key.height>=44);
      assert.ok(geometry.root.width<=(width===2048?241:226)&&geometry.root.width>=205,'folder is deliberately smaller '+JSON.stringify(geometry.root));
      assert.ok(geometry.titleFont>=13&&geometry.metaFont>=12&&geometry.titleFits,'scaled text remains readable without truncating the group title');
      assert.ok(geometry.title.right<=geometry.key.left-2,'label has clearance from the key');
      assert.ok(geometry.files.every(file=>file.left>=-1&&file.right<=width+1),'fan fits viewport '+JSON.stringify(geometry));
      const hinge=await pending.locator('.gf-front').evaluate(node=>({angle:getComputedStyle(node).getPropertyValue('--gf-hinge').trim(),clip:getComputedStyle(node).clipPath,blur:getComputedStyle(node).backdropFilter}));
      assert.equal(hinge.angle,'-24deg');assert.match(hinge.clip,/path/);assert.match(hinge.blur,/blur\(22px\)/);
      if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await page.screenshot({path:join(screenshotDir,`kai-vault-folders-${width}.png`)});}
      const wanted=pending.locator('[data-file="vault-audio-paused"]');
      if(width===2048){await wanted.focus();await wanted.press('Enter');}
      else {
        // Poll the real hit-test after scroll snapping/layout settles, rather
        // than mistaking a transient clipped frame for an unreachable button.
        const target=await wanted.elementHandle();
        const point=await page.waitForFunction(el=>{
          const b=el.getBoundingClientRect();
          for(let y=b.top+8;y<b.bottom-8;y+=8)for(let x=b.left+8;x<b.right-8;x+=8){
            const hit=document.elementFromPoint(x,y);if(hit&&el.contains(hit))return {x,y};
          }
          return null;
        },target,{timeout:5000});
        const hit=await point.jsonValue();
        assert.ok(hit,'popped file has exposed pointer target');await page.mouse.click(hit.x,hit.y);
      }
      const actual=vault.locator('[data-vault-job-id="vault-audio-paused"]');
      assert.ok(await actual.evaluate(el=>document.activeElement===el),'the actual transfer receives focus');
      await actual.getByRole('button',{name:'Resume',exact:true}).waitFor();
      await done.locator('.gf-hit').focus();await done.locator('.gf-hit').press('Enter');
      const selected=done.locator('[data-file="vault-book-done"]');await selected.focus();await selected.press('Enter');
      await vault.locator('[data-vault-job-id="vault-book-done"]').waitFor();
      assert.equal(await vault.locator('[data-vault-job-id="vault-audio-paused"]').count(),0);
      await page.evaluate(()=>window.__readerFixture.setVaultArchiveCount(51));
      await page.waitForFunction(()=>document.querySelector('[data-folder="done"]')?.dataset.count==='52');
      assert.equal(await done.locator('[data-file]').count(),4,'fan caps preview, not actual archive');
      await done.locator('.gf-key').click();
      await vault.getByText('1–30 of 52 completed',{exact:true}).waitFor();
      await vault.getByRole('button',{name:'Next',exact:true}).click();
      await vault.getByText('31–52 of 52 completed',{exact:true}).waitFor();
      await page.evaluate(()=>window.__readerFixture.emptyVaultFixture());
      const empty=deck.locator('[data-folder="empty"]');await empty.waitFor();
      assert.equal(await empty.locator('[data-file]').count(),0);
      {
        const emptyGeometry=await empty.evaluate(el=>{
          const center=node=>{const b=node.getBoundingClientRect();return b.x+b.width/2;};
          return {folder:center(el),deck:center(el.closest('.gf-deck')),guidance:center(el.closest('[data-page="vault"]').querySelector('.gf-empty-guidance'))};
        });
        assert.ok(Math.abs(emptyGeometry.folder-emptyGeometry.deck)<=2&&Math.abs(emptyGeometry.guidance-emptyGeometry.deck)<=2,'centered empty composition '+JSON.stringify(emptyGeometry));
      }
      if(screenshotDir){await empty.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,`kai-vault-folder-empty-${width}.png`)});}
      await empty.locator('.gf-key').click();
      await vault.locator('#kura-link-capture').waitFor();
      console.log('PASS actual Kai Vault folder controls',width,hinge,geometry);
    }catch(error){
      console.log('Vault folder failure',width,await page.evaluate(()=>({hash:location.hash,text:document.body.innerText.slice(0,2000),folders:[...document.querySelectorAll('[data-folder]')].map(node=>node.dataset.folder)})));
      if(screenshotDir)await page.screenshot({path:join(screenshotDir,`kai-vault-folders-failure-${width}.png`)});
      throw error;
    }finally{await page.close();}
  }
}
