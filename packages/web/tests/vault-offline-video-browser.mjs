import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

// The renderer and native bridge messages are real. Windows file I/O and decoder
// replies are controlled fixtures; the browser is not a native playback test.
function installVaultVideoFixture() {
  if (window.top !== window) return;
  localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('vault'));
  localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
  localStorage.setItem('tsugi.vault.intro', 'seen');
  const app = window.aiostreamsApp;
  const messages = [], listeners = new Set();
  const state = window.__vaultVideoFixture = {
    messages, refuse: false, blockRemoval: false,
    jobs: JSON.parse(localStorage.getItem('test-native-offline-jobs') || '[]'),
  };
  const emit = message => queueMicrotask(() => { for (const listener of listeners) listener(message); });
  const publish = () => {
    localStorage.setItem('test-native-offline-jobs', JSON.stringify(state.jobs));
    emit({type:'download-state', folder:'Test downloads', jobs: state.jobs.map(row => ({...row})),
      vault_rate_mib: 0, aria2_available: true, persistence_error: state.blockRemoval ? 'write' : undefined});
  };
  state.complete = () => {
    state.jobs[0].state='done';
    state.jobs[0].bytes=state.jobs[0].total=1048576;
    publish();
  };
  state.position = positionMs => emit({ type: 'player-state', positionMs });
  state.recoverRemoval = () => { state.blockRemoval = false; publish(); };
  const subscribe = app.subscribe.bind(app), send = app.send.bind(app);
  app.vaultVideo = true;
  app.subscribe = listener => {
    listeners.add(listener);
    const stop = subscribe(listener);
    return () => { listeners.delete(listener); stop(); };
  };
  app.send = message => {
    messages.push(message);
    if (message.type === 'download-list') { publish(); return; }
    if (message.type === 'download-add') {
      state.jobs.push(...message.jobs.map(job => ({id:job.id, vault_title:job.title, vault_direct:true,
        state:'queued', bytes:0, total:null, error:null})));
      publish(); return;
    }
    if (message.type === 'download-remove') {
      if (!state.blockRemoval) state.jobs = state.jobs.filter(job => job.id !== message.id);
      publish(); return;
    }
    if (message.type === 'vault-video-open') {
      const accepted = !state.refuse && state.jobs.some(job => job.id === message.id && job.state === 'done');
      emit({type:'vault-video-opened', request:message.request, accepted});
      if (accepted) {
        emit({type:'player-event',name:'start'});
        emit({type:'player-state',positionMs:message.startMs,durationMs:60_000,paused:false,volume:0.6,maxVolume:1,muted:false,speed:1});
        emit({type:'player-event',name:'loaded'});
        emit({type:'player-event',name:'restart'});
      }
      return;
    }
    if (message.type === 'player-set' && typeof message.paused === 'boolean') {
      emit({type:'player-state',paused:message.paused}); return;
    }
    return send(message);
  };
}

export async function verifyVaultVideoBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const [width,height] of [[2048,1124],[390,900]]) {
    const page = await browser.newPage({ viewport: {width, height}, locale:'en-GB', reducedMotion:'reduce' });
    page.setDefaultTimeout(20_000);
    const errors = [], mediaRequests = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.addInitScript({ content: '('+installDesktopFixture.toString()+')();('+installVaultVideoFixture.toString()+')();' });
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.hostname === 'media.example.org') mediaRequests.push(url.href);
        return url.origin === origin ? route.continue() : route.abort();
      });
      if (screenshotDir) await mkdir(screenshotDir, {recursive:true});
      await page.goto(origin, {waitUntil:'domcontentloaded'});
      const vault = page.locator('[data-page="vault"]');
      const intake = vault.locator('#kura-link-capture');
      const link = intake.getByRole('textbox',{name:'Download link'});
      const download = intake.getByRole('button',{name:'Download',exact:true});
      const consent = intake.getByRole('checkbox',{name:'I have permission to save this video for offline viewing.'});
      const readMessages = type => page.evaluate(type => window.__vaultVideoFixture.messages.filter(message => message.type===type),type);
      const screenshot = async (label, locator) => {
        if (screenshotDir) await locator.screenshot({path:join(screenshotDir,'offline-vault-'+label+'-'+width+'.png'),animations:'disabled'});
      };
      await link.fill('https://media.example.org/stream.m3u8');
      await download.click();
      await intake.getByRole('alert').filter({hasText:/signed video links/}).waitFor();
      assert.equal((await readMessages('download-add')).length,0);
      await link.fill('https://media.example.org/one.mp4');
      await consent.waitFor();
      assert.equal(await download.isEnabled(),false,'affirmation is required');
      await consent.check();
      await link.fill('https://media.example.org/Original%20scene.mp4');
      assert.equal(await consent.isChecked(),false,'changing the file clears the affirmation');
      assert.equal(await download.isEnabled(),false);
      await consent.focus();
      await page.keyboard.press('Space');
      assert.equal(await consent.isChecked(),true);
      assert.equal(await consent.evaluate(element=>{
        const probe=document.createElement('span');
        probe.style.color='var(--tsugi-accent)';
        element.parentElement.append(probe);
        const focus=getComputedStyle(element);
        const matches=focus.outlineStyle==='solid'&&focus.outlineWidth==='1px'&&focus.outlineColor===getComputedStyle(probe).color;
        probe.remove();
        return matches;
      }),true,'keyboard focus uses the theme accent rather than a white outline');
      const layout = await intake.evaluate(element => {
        const consent = element.querySelector('.kura-video-permission').getBoundingClientRect();
        const field = element.querySelector('input[type="url"]').getBoundingClientRect();
        return {height:consent.height,leftDifference:Math.abs(consent.left-field.left),right:consent.right,viewport:innerWidth};
      });
      assert.ok(layout.height>=44 && layout.leftDifference<=1 && layout.right<=layout.viewport, JSON.stringify(layout));
      await screenshot('intake',intake);
      if (screenshotDir) await page.screenshot({path:join(screenshotDir,'offline-vault-viewport-'+width+'.png'),animations:'disabled'});
      await download.click();
      const [add] = await readMessages('download-add');
      const [job] = add.jobs;
      assert.deepEqual(job.files, [{url:'https://media.example.org/Original%20scene.mp4',path:'Vault/'+job.id+'/Original scene.mp4',kind:'vault'}]);
      const row = vault.locator('[data-vault-job-id="'+job.id+'"]');
      await row.waitFor();
      assert.equal(await row.getByRole('button',{name:'Play offline'}).count(),0,'queued files cannot play');
      await page.evaluate(()=>window.__vaultVideoFixture.complete());
      const play=()=>row.getByRole('button',{name:/^(Play|Resume) offline$/});
      await play().waitFor();
      assert.equal(await row.getByRole('button',{name:'Open in Music'}).count(),0);
      const positions=await row.locator('.tsugi-vault-actions button').evaluateAll(buttons=>buttons.map(button=>{
        const {x,y,width,height}=button.getBoundingClientRect();
        return {x,y,width,height};
      }));
      assert.equal(positions.length,3);
      assert.ok(positions.every((button,index)=>button.x>=0&&button.x+button.width<=width&&
        Math.abs(button.y-positions[0].y)<1&&(index===0||button.x>=positions[index-1].x+positions[index-1].width)),JSON.stringify(positions));
      console.log('Vault offline layout '+width+'px:',JSON.stringify({permission:layout,actions:positions}));
      await screenshot('completed',row);
      await play().click();
      const player=page.locator('[data-ui="vault-local-video"]');
      await player.waitFor();
      await page.waitForFunction(()=>window.__vaultVideoFixture.messages.some(message=>message.type==='vault-video-open'));
      const [opened]=await readMessages('vault-video-open');
      assert.deepEqual(Object.keys(opened).sort(),['id','request','startMs','type']);
      assert.deepEqual([opened.id,opened.startMs],[job.id,0]);
      const pause=player.getByRole('button',{name:'Pause',exact:true});
      await pause.waitFor();
      await screenshot('player',player);
      await pause.click();
      const playButton=player.getByRole('button',{name:'Play',exact:true});
      await playButton.click();
      await page.evaluate(()=>window.__vaultVideoFixture.position(22_500));
      await player.getByRole('button',{name:'Back',exact:true}).click();
      await player.waitFor({state:'detached'});
      await page.waitForFunction(id=>JSON.parse(localStorage.getItem('tsugi-vault-video-progress-v1')||'{}')[id]===22_500,job.id);
      assert.ok(await play().evaluate(element=>element===document.activeElement),'closing restores keyboard focus');
      await page.reload({waitUntil:'domcontentloaded'});
      await play().waitFor();
      assert.equal(await play().textContent().then(text=>text.trim()),'Resume offline');
      await play().click();
      await page.waitForFunction(id=>window.__vaultVideoFixture.messages.some(message=>message.type==='vault-video-open'&&message.id===id&&message.startMs===22_500),job.id);
      await pause.waitFor();
      await player.getByRole('button',{name:'Back',exact:true}).click();
      await player.waitFor({state:'detached'});
      await page.evaluate(()=>window.__vaultVideoFixture.refuse=true);
      await play().click();
      await player.getByRole('alert').filter({hasText:/original folder/}).waitFor();
      await player.getByRole('button',{name:'Back to Vault'}).click();

      const remove=row.getByRole('button',{name:'Remove from list'});
      await remove.click();
      const dialog=page.getByRole('dialog',{name:'Clear completed downloads?'});
      await dialog.getByText('Your downloaded files will stay on this PC.',{exact:false}).waitFor();
      await screenshot('remove-review',dialog);
      await dialog.getByRole('button',{name:'Keep entries'}).click();
      await dialog.waitFor({state:'hidden'});
      assert.equal((await readMessages('download-remove')).length,0);
      await page.evaluate(()=>window.__vaultVideoFixture.blockRemoval=true);
      await remove.click();
      await dialog.getByRole('button',{name:'Remove entries',exact:true}).click();
      await dialog.waitFor({state:'hidden'});
      assert.ok(await row.isVisible());
      const position=()=>page.evaluate(id=>JSON.parse(localStorage.getItem('tsugi-vault-video-progress-v1')||'{}')[id],job.id);
      assert.equal(await position(),22_500,'failed history write retains the viewing position');
      await page.evaluate(()=>window.__vaultVideoFixture.recoverRemoval());
      await remove.click();
      await dialog.getByRole('button',{name:'Remove entries',exact:true}).click();
      await row.waitFor({state:'detached'});
      assert.deepEqual(await readMessages('download-remove'),Array.from({length:2},()=>({type:'download-remove',id:job.id,files:false})));
      assert.equal(await position(),22_500,'removing only the row does not erase the file checkpoint');
      assert.deepEqual(mediaRequests,[],'the renderer never contacts the download origin for a local file');
      assert.deepEqual(errors,[]);
    } catch (error) {
      if (screenshotDir && !page.isClosed()) await page.screenshot({path:join(screenshotDir,'offline-vault-failed-'+width+'.png')}).catch(()=>undefined);
      throw new Error('Vault offline flow at '+width+'px; renderer errors: '+JSON.stringify(errors),{cause:error});
    } finally { await page.close(); }
  }
  console.log('PASS: Vault public MP4 consent, local queue, exact native handoff, play/pause, offline reopen/resume, refusal, history-only removal and wide/compact layout.');
}
