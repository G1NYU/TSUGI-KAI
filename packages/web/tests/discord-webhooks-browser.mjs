// Real settings UI with a deterministic native bridge; no Discord traffic.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

function installWebhookFixture(){
  if(window.top!==window)return;
  const host=window.aiostreamsApp,send=host.send.bind(host),stremio=window.__stremioFixture;
  const f=window.__webhookFixture={states:{},posted:0,next:'sent',hold:false,pending:null};
  host.send=message=>{
    const outer=message.action;
    if(message.type!=='stremio-request'||outer?.kind!=='profile-request'||outer.action?.kind!=='discord-webhook')return send(message);
    const id=outer.profileId,a=outer.action.action;
    const reply=(data,error=null)=>queueMicrotask(()=>stremio.emitPlayer({type:'stremio-result',request:message.request,data:data===null?null:{...data,profileId:id},error}));
    if(id!==stremio.active)return reply(null,'profile-changed');
    const state=f.states[id]??(f.states[id]={privateMode:true,destinations:[],sequence:0});
    const status=()=>({privateMode:state.privateMode,destinations:state.destinations.map(({url,...row})=>row)});
    const row=state.destinations.find(d=>d.destinationId===a.destinationId);
    switch(a.kind){
      case 'status':return reply(status());
      case 'add':state.destinations.push({destinationId:++state.sequence,label:a.label,url:a.url,enabled:false,configured:true});return reply(status());
      case 'replace':Object.assign(row,{label:a.label,url:a.url,enabled:false});return reply(status());
      case 'set-enabled':row.enabled=a.enabled;return reply(status());
      case 'set-private-mode':state.privateMode=a.privateMode;return reply(status());
      case 'remove':state.destinations=state.destinations.filter(d=>d!==row);return reply(status());
      case 'preview':return reply({preview:{username:'TSUGI',allowed_mentions:{parse:[]},embeds:[{title:'TSUGI / Connection test',description:'This Discord destination is connected. No media activity was shared.',color:0xF17960}]}});
      case 'test':
        if(state.privateMode||!row?.enabled||a.confirm!==true)return reply(null,'discord-webhook-private');
        if(f.hold){f.pending=reply;return;}
        f.posted++;
        return reply({state:f.next,...(f.next==='rate-limited'?{retryAfterSeconds:1}:{})});
      case 'cancel':
        if(f.pending){f.pending({state:'cancelled'});f.pending=null;return reply({state:'cancelled'});}
        return reply({state:'idle'});
      default:return reply(null,'unsupported');
    }
  };
}
export async function verifyDiscordWebhooksBrowser({browser,origin,installDesktopFixture,screenshotDir}){
  const page=await browser.newPage({viewport:{width:1440,height:1000},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(20_000);
  const errors=[];page.on('pageerror',error=>errors.push(error.message));
  const section=page.locator('[data-ui="discord-webhook-settings"]'),manager=section.locator('[data-ui="discord-webhook-manager"]');
  const dialog=page.getByRole('dialog',{name:'App settings',exact:true});
  const rows=manager.locator('[data-ui="discord-webhook-destination"]');
  const button=(name,scope=manager)=>scope.getByRole('button',{name,exact:true});
  const token='fixture_'+ 'a'.repeat(45);
  const url='https://discord.com/api/webhooks/12345678901234567/'+token;
  async function add(label,endpoint){
    await button('Add destination').click();
    const editor=manager.locator('[data-ui="discord-webhook-editor"]');
    await editor.getByRole('textbox',{name:'Destination name',exact:true}).fill(label);
    const password=editor.locator('input[type="password"]');
    await password.fill(endpoint);
    await button('Save destination',editor).click();
    await editor.waitFor({state:'hidden'});
  }
  async function open(){
    await page.locator('[data-page="desktop-landing"] .tsugi-world-toolbar').getByRole('button',{name:'App settings',exact:true}).click();
    await section.getByRole('button',{name:'Manage destinations',exact:true}).click();await manager.waitFor();
  }
  try{
    await page.addInitScript({content:'('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+installWebhookFixture.toString()+')();'});
    await page.route('**/*',route=>route.request().url().startsWith(origin+'/')?route.continue():route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});await open();
    const privacy=manager.getByRole('checkbox',{name:'Webhook Private mode',exact:true});
    assert.equal(await privacy.isChecked(),true);
    await add('Film club',url);await add('Music club',url.replace('12345678901234567','22345678901234567'));
    assert.equal(await rows.count(),2);
    const film=rows.filter({hasText:'Film club'}),enabled=film.getByRole('checkbox',{name:'Enable Film club',exact:true});
    assert.equal(await enabled.isChecked(),false);
    assert.equal(await button('Preview test',film).isEnabled(),false);
    assert.equal(await page.evaluate(token=>document.body.innerText.includes(token)||JSON.stringify(localStorage).includes(token),token),false);
    await enabled.check();assert.equal(await button('Preview test',film).isEnabled(),false);
    await privacy.uncheck();await button('Preview test',film).click();
    const preview=manager.locator('[data-ui="discord-webhook-preview"]');await preview.waitFor();
    assert.equal(await page.evaluate(()=>window.__webhookFixture.posted),0);
    await preview.getByText('TSUGI / Connection test',{exact:true}).waitFor();
    if(screenshotDir){await mkdir(screenshotDir,{recursive:true});await preview.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'discord-webhooks-preview.png'),animations:'disabled'});}
    await button('Send test',preview).click();await manager.getByText('Connection test delivered to Discord.',{exact:true}).waitFor();
    assert.equal(await page.evaluate(()=>window.__webhookFixture.posted),1);
    await page.evaluate(()=>{window.__webhookFixture.next='rate-limited';});
    await button('Preview test',film).click();await button('Send test',preview).click();
    await manager.getByRole('alert').filter({hasText:'Discord asked you to wait'}).waitFor();
    await page.waitForFunction(()=>!document.querySelector('[data-ui="discord-webhook-destination"] button').disabled);
    await page.evaluate(()=>{window.__webhookFixture.hold=true;});
    await button('Preview test',film).click();await button('Send test',preview).click();
    await button('Cancel pending delivery').click();
    await page.waitForFunction(()=>window.__webhookFixture.pending===null);
    await page.waitForFunction(()=>!document.querySelector('[data-ui="discord-webhook-destination"] button').disabled);
    await button('Replace URL',film).click();
    const editor=manager.locator('[data-ui="discord-webhook-editor"]');
    await editor.locator('input[type="password"]').fill(url.replace(token,'replacement_'+ 'b'.repeat(45)));
    await button('Save destination',editor).click();await editor.waitFor({state:'hidden'});
    assert.equal(await enabled.isChecked(),false);
    await button('Remove',film).click();await button('Confirm removal').click();await film.waitFor({state:'hidden'});
    assert.equal(await rows.count(),1);
    await page.setViewportSize({width:840,height:900});
    assert.equal(await manager.evaluate(node=>node.scrollWidth<=node.clientWidth+2),true);
    if(screenshotDir){await manager.scrollIntoViewIfNeeded();await page.screenshot({path:join(screenshotDir,'discord-webhooks-compact.png'),animations:'disabled'});}
    await dialog.getByRole('button',{name:'Close',exact:true}).click();
    await page.evaluate(()=>{const s=window.__stremioFixture;s.profiles.push({profileId:2,name:'Second',sources:[],history:[]});s.active=2;});
    await open();await manager.getByText('Active profile: Second',{exact:true}).waitFor();
    assert.equal(await rows.count(),0);assert.equal(await privacy.isChecked(),true);
    assert.deepEqual(errors,[]);
    console.log('PASS: personal Discord webhook settings, profile isolation, explicit preview/test, masked credentials, cancellation, throttling, replacement, removal and compact layout.');
  }finally{await page.close();}
}
