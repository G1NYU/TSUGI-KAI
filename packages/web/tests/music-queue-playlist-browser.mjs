import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertContextMenuDesign } from './context-menu-design-browser.mjs';

export async function verifyQueuePlaylistBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  const page = await browser.newPage({ viewport: { width: 900, height: 900 }, locale: 'en-GB' });
  page.setDefaultTimeout(20_000);
  const title = 'Native fixture track';
  const yt = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const sc = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
  const mixed = { id: 'resolved-mixed-playlist', name: 'Two providers', tracks: [
    { id: 'abcdefghijk', sourceId: yt, title, artist: 'Fixture artist' },
    { id: '123456789', sourceId: sc, title: 'SoundCloud next track', artist: 'Fixture artist' },
  ] };
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1',JSON.stringify('music'));localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'${yt}',kind:'youtube-music',url:'https://music.youtube.com/'},{id:'${sc}',kind:'soundcloud',url:'https://soundcloud.com/'}]));window.aiostreamsApp.soundcloudMusic=true;localStorage.setItem('tsugi-independent-playlists-v1',JSON.stringify([${JSON.stringify(mixed)}]));` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const music = page.locator('[data-page="music"]');
    const sections = music.getByRole('navigation', { name: 'Music sections' });
    await sections.getByRole('button', { name: 'Search', exact: true }).click();
    await music.getByRole('textbox', { name: 'Search music', exact: true }).fill(title);
    await music.getByRole('button', { name: 'Search', exact: true }).last().click();
    await page.getByRole('listbox').getByRole('option', { name: 'YouTube Music', exact: true }).click();
    await music.locator('[data-ui="music-track-row"]').filter({ hasText: title }).click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message => message.type === 'music-audio-load'));
    const searchTrack = music.locator('.tsugi-search-track-line').filter({ hasText: title });
    for (const action of ['Add to queue', 'Play next']) {
      await searchTrack.getByRole('button', { name: 'Queue actions', exact: true }).click();
      await page.getByRole('menuitem', { name: action, exact: true }).click();
    }
    const queue = music.locator('[data-ui="mini-queue"]');
    await queue.locator('summary').click();
    const save = queue.getByRole('button', { name: 'Save queue as playlist', exact: true });
    await save.click();
    const name = queue.getByRole('textbox', { name: 'Playlist name', exact: true });
    assert.ok(await name.evaluate(input => input === document.activeElement));
    await name.press('Escape');
    await name.waitFor({ state: 'detached' });
    assert.ok(await save.evaluate(button => button === document.activeElement));
    await page.setViewportSize({ width: 440, height: 900 });
    await save.click();
    assert.ok(await name.evaluate(input => {
      const bounds = input.getBoundingClientRect();
      return bounds.left >= 0 && bounds.right <= innerWidth && bounds.width > 0;
    }), 'the queue name editor fits at compact width');
    await name.fill('Three queue occurrences');
    const before = await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue);
    await name.press('Enter');
    const savedNotice=page.getByText('Queue saved as a playlist.',{exact:true});
    await savedNotice.waitFor();
    const noticeMotion=()=>savedNotice.evaluate(node=>{
      const css=getComputedStyle(node.closest('[data-sonner-toast]'));
      return {properties:css.transitionProperty.split(',').map(p=>p.trim()).sort(),duration:css.transitionDuration};
    });
    assert.deepEqual((await noticeMotion()).properties,['opacity','transform'],'a real toast animates only paint/compositor properties');
    await page.emulateMedia({reducedMotion:'reduce'});
    assert.equal((await noticeMotion()).duration,'0s','the announcement remains visible, without motion');
    await page.emulateMedia({reducedMotion:'no-preference'});
    const state = await page.evaluate(() => ({
      loads: window.__readerFixture.nativeMessages.filter(message => message.type === 'music-audio-load').length,
      queue: JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue,
      playlist: JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1')).find(list => list.name === 'Three queue occurrences'),
    }));
    assert.equal(state.loads, 1, 'saving the queue never restarts audio');
    assert.deepEqual(state.queue, before, 'saving does not reorder or consume next priority');
    assert.deepEqual(state.playlist.tracks.map(track => [track.id, track.sourceId]), before.map(track => [track.id, track.queueSourceId]));
    assert.equal(before.filter(track => track.title === title).length, 3, 'all duplicate occurrences are retained');
    assert.ok(state.playlist.tracks.every(track => !('playNext' in track) && !('queueSourceId' in track)));
    // Edit the live queue, not the saved copy: two equivalent duplicate tracks
    // are distinguishable by the next-priority field on the removed occurrence.
    await page.setViewportSize({width:2048,height:1124});
    await page.evaluate(()=>{
      const animate=Element.prototype.animate;
      window.__musicQueueCollapses=0;
      Element.prototype.animate=function(frames, options){
        if (options?.id!=='music-queue-collapse') return animate.call(this,frames,options);
        window.__musicQueueCollapses++;
        if (this.dataset.current==='true') {
          window.__musicQueueStartTop=this.getBoundingClientRect().top+parseFloat(frames[0].translate.split(' ')[1]);
        }
        const animation=animate.call(this,frames,options);
        if (window.__holdMusicQueueCollapse) {
          animation.pause();
          animation.currentTime=45;
        }
        return animation;
      };
    });
    const readQueue=()=>page.evaluate(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue);
    const removeQueueEntry=queue.getByRole('button',{name:'Remove from queue',exact:true});
    const undo=queue.getByRole('button',{name:'Undo',exact:true});
    const initialRequest=await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length);
    assert.ok(before[1].playNext&&before[1].id===before[2].id,'fixture has exact duplicate occurrences with different queue priority');
    await queue.locator('summary').click();
    await searchTrack.getByRole('button', { name: 'Queue actions', exact: true }).click();
    await page.getByRole('menuitem', { name: 'Add to queue', exact: true }).click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===4);
    await queue.locator('summary').click();
    await page.evaluate(()=>{window.__holdMusicQueueCollapse=true;});
    await removeQueueEntry.last().click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===3);
    const currentRow=queue.locator('li[data-current="true"]');
    const interruptedTop=await currentRow.evaluate(row=>{
      const animation=row.getAnimations().find(animation=>animation.id==='music-queue-collapse');
      if (animation?.currentTime!==45) throw new Error('Current row must be partway through its first shift');
      return row.getBoundingClientRect().top;
    });
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-queue-mid-shift-2048.png')});
    await page.evaluate(()=>{window.__holdMusicQueueCollapse=false;window.__musicQueueStartTop=null;});
    await removeQueueEntry.first().click();
    const restartedTop=await page.evaluate(()=>window.__musicQueueStartTop);
    assert.ok(typeof restartedTop==='number'&&Math.abs(interruptedTop-restartedTop)<1,
      `a second removal starts from the painted position: ${interruptedTop}px before, ${restartedTop}px after`);
    console.log(`Queue interrupted at ${interruptedTop.toFixed(2)}px; restarted at ${restartedTop.toFixed(2)}px.`);
    await undo.waitFor();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===2);
    assert.deepEqual(await readQueue(),[before[0],before[2]],'remove commits exactly the chosen upcoming occurrence');
    assert.ok(await page.evaluate(()=>window.__musicQueueCollapses>0),'pointer removal animates the remaining row into the vacated slot');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-queue-undo-2048.png'),animations:'disabled'});
    await undo.click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===3);
    assert.deepEqual(await readQueue(),before,'Undo restores ordering and next priority without altering the playing row');
    await page.setViewportSize({width:440,height:900});
    await page.emulateMedia({reducedMotion:'reduce'});
    const priorMotion=await page.evaluate(()=>window.__musicQueueCollapses);
    await removeQueueEntry.first().click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===2);
    assert.equal(await page.evaluate(()=>window.__musicQueueCollapses),priorMotion,'reduced-motion pointer removal does not animate');
    await undo.click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===3);
    await removeQueueEntry.first().focus();
    await page.keyboard.press('Enter');
    await undo.waitFor();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===2);
    assert.ok(await queue.locator('.tsugi-queue-track').last().evaluate(button=>button===document.activeElement),
      'keyboard removal moves focus to the next surviving row');
    assert.deepEqual(await queue.locator('.tsugi-queue-track').last().evaluate(button=>{
      const css=getComputedStyle(button);
      const sample=document.createElement('span');sample.style.color='var(--tsugi-accent)';button.append(sample);
      const expected=getComputedStyle(sample).color;sample.remove();
      return [css.outlineWidth,css.outlineOffset,css.outlineColor===expected];
    }),['1px','-1px',true],'queue focus uses one accent inset rather than a white frame');
    assert.equal(await page.evaluate(()=>window.__musicQueueCollapses),priorMotion,'reduced-motion removal does not animate');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-queue-undo-440.png'),animations:'disabled'});
    await undo.focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===3);
    assert.deepEqual(await readQueue(),before);
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length),initialRequest,
      'remove and Undo never restart playback');
    await queue.getByRole('button', {name:'Clear upcoming',exact:true}).click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===1);
    await undo.click();
    await page.waitForFunction(()=>JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue.length===3);
    assert.deepEqual(await readQueue(),before,'Undo clear restores the exact upcoming queue');
    const stopAfter=queue.getByRole('button',{name:'Stop after this track',exact:true});
    await stopAfter.click();
    assert.equal(await stopAfter.getAttribute('aria-pressed'),'true');
    await page.evaluate(()=>{
      const fixture=window.__readerFixture;
      const request=fixture.nativeMessages.filter(message=>message.type==='music-audio-load').at(-1).request;
      fixture.emitNativeMusicEnd(request);
    });
    await page.waitForFunction(()=>[...document.querySelectorAll('[data-ui="mini-queue"] button[aria-pressed="false"]')].some(button=>button.textContent?.includes('Stop after this track')));
    assert.equal(await stopAfter.getAttribute('aria-pressed'),'false');
    assert.deepEqual(await readQueue(),before,'natural end stops without clearing Up Next');
    assert.equal(await page.evaluate(()=>window.__readerFixture.nativeMessages.filter(message=>message.type==='music-audio-load').length),initialRequest,'natural end does not load the next track');
    await page.emulateMedia({reducedMotion:'no-preference'});
    await queue.locator('summary').click();
    await page.setViewportSize({ width: 900, height: 900 });
    await sections.getByRole('button', { name: 'Library', exact: true }).click();
    await music.getByRole('region', { name: 'Recently added collections', exact: true })
      .getByRole('button', { name: /Three queue occurrences/ }).click();
    const library = music.locator('[data-ui="tsugi-library"]');
    const removeOccurrence = library.getByRole('button', { name: 'Remove track from playlist', exact: true });
    assert.equal(await removeOccurrence.count(), 3);
    await library.getByRole('combobox', { name: 'Sort tracks', exact: true }).selectOption('title');
    await removeOccurrence.nth(1).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1'))
      .find(list => list.name === 'Three queue occurrences').tracks.length === 2);
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue), before,
      'removing one saved occurrence does not remove another duplicate or change the live queue');
    await music.getByRole('button', { name: 'Open saved collection: Two providers', exact: true }).click();
    await music.getByRole('button', { name: 'Play all', exact: true }).click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.filter(message =>
      message.type === 'music-audio-load' && message.url.includes('youtube.com')).length === 2);
    const player = music.getByRole('region', { name: 'Music player', exact: true });
    await player.getByRole('button', { name: 'Next track', exact: true }).click();
    await page.waitForFunction(() => window.__readerFixture.nativeMessages.some(message =>
      message.type === 'music-audio-load' && message.url === 'https://api.soundcloud.com/tracks/123456789'));
    await library.getByRole('combobox', { name: 'Sort tracks', exact: true }).selectOption('original');
    const beforeMove = await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue);
    await library.getByRole('button', { name: title, exact: true }).click({ button: 'right' });
    const trackMenu=page.getByRole('menu',{name:'Actions for '+title,exact:true});
    await assertContextMenuDesign(trackMenu,{motion:true});
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'music-context-menu-900.png'),animations:'disabled'});
    await trackMenu.getByRole('menuitem', { name: 'Move later in playlist', exact: true }).click();
    await page.waitForFunction(() => JSON.parse(localStorage.getItem('tsugi-independent-playlists-v1'))
      .find(list => list.name === 'Two providers').tracks[0].title === 'SoundCloud next track');
    assert.deepEqual(await page.evaluate(() => JSON.parse(localStorage.getItem('tsugi-music-queue-v1')).queue), beforeMove,
      'editing a saved playlist does not reorder the playing queue');
    assert.deepEqual(errors, []);
    console.log('PASS: save queue as playlist preserves duplicate occurrences, priority, source and active playback, with keyboard focus restored.');
  } finally { await page.close(); }
}
