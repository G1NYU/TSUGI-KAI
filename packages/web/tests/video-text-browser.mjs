import assert from 'node:assert/strict';
import { join } from 'node:path';
import { installStremioFixture } from './stremio-addons-browser.mjs';

export async function verifyVideoTextBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  async function visit(width, mode) {
    const page = await browser.newPage({ viewport: { width, height: width === 2560 ? 1440 : 900 },
      locale: 'en-GB', reducedMotion: mode === 'reduce' ? 'reduce' : 'no-preference', forcedColors: mode === 'forced' ? 'active' : 'none' });
    page.setDefaultTimeout(10000);
    try {
      const clips = [];
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.route('**/*', route => {
        const url = new URL(route.request().url());
        if (url.origin !== origin) return route.abort();
        if (url.pathname.includes('/title-motion/')) {
          clips.push(url.pathname);
          if (mode === 'error') return route.abort();
        }
        return route.continue();
      });
      await page.addInitScript({ content: '('+installDesktopFixture.toString()+')();('+installStremioFixture.toString()+')();('+function (mode) {
        localStorage.removeItem('tsugi-onboarding-complete-v1');
        if (mode === 'still') localStorage.setItem('tsugi-home-personalization-v1', JSON.stringify({ stillArtwork: true }));
      }.toString()+')('+JSON.stringify(mode)+');' });
      await page.goto(origin);
      const home = page.locator('[data-page="desktop-landing"]');
      const watch = page.locator('[data-ui="watch-hub-picker"]');
      const welcomeTitle = home.getByRole('heading', { name: 'Make yourself at home.', exact: true });
      const streamingTitle = watch.getByRole('heading', { name: 'Streaming hubs', exact: true });
      const check = async (heading, scene) => {
        await heading.waitFor();
        await page.evaluate(() => document.fonts.ready);
        const selector = scene === 'welcome' ? '#home-welcome-title' : '[data-ui="watch-hub-picker"] h1';
        const video = heading.locator('video');
        const ready = () => page.waitForFunction(selector => {
          const video = document.querySelector(selector)?.querySelector('video');
          return video && !video.paused && video.currentTime > .25 && Number(getComputedStyle(video).opacity) > .76;
        }, selector);
        if (mode === 'still' && scene === 'welcome') {
          assert.equal(await video.count(), 0, 'Keep welcome artwork still skips the video');
          assert.deepEqual(clips, []);
          return;
        }
        if (mode === 'reduce' || mode === 'forced' || mode === 'error') {
          if (mode === 'error') await page.waitForFunction(selector => !!document.querySelector(selector+' video')?.error, selector);
          assert.equal(await video.getAttribute('data-playing'), null);
          if (mode !== 'error') {
            assert.equal(await video.getAttribute('src'), null, 'disabled effects do not fetch video');
            assert.equal(await video.evaluate(node => getComputedStyle(node).display), 'none');
          }
          return;
        }
        await ready();
        if (mode === 'still') return; // Local still-art preference is for Welcome only.
        await heading.evaluate(node => new Promise(resolve => {
          let previous, stable = 0;
          function read() {
            const { x, y, width, height } = node.getBoundingClientRect();
            const next = [x, y, width, height];
            stable = next.every((value,index)=>Math.abs(value-(previous?.[index]??Infinity))<.01) ? stable + 1 : 0;
            previous = next;
            if(stable>=5) resolve();
            else requestAnimationFrame(read);
          }
          read();
        }));
        const position = await heading.boundingBox();
        const canvas = await heading.evaluate(node => ({ width: innerWidth, height: innerHeight,
          scroll: document.documentElement.scrollWidth,
          actions: node.closest('section').querySelector(node.id === 'home-welcome-title' ? '.actions' : '.tsugi-watch-chooser-footer').getBoundingClientRect().toJSON() }));
        assert.ok(canvas.scroll <= canvas.width && canvas.actions.top > position.y + position.height && canvas.actions.bottom <= canvas.height);
        assert.equal(await video.evaluate(node => node.muted && !node.loop && node.duration < 5 && !node.controls), true);
        const clip = { x: Math.floor(position.x)-4, y: Math.floor(position.y)-4,
          width: Math.ceil(position.width)+8,height: Math.ceil(position.height)+8 };
        const frame = async time => {
          await video.evaluate(async (node, t) => {
            node.currentTime = t;
            await node.play();
            await new Promise(resolve => {
              const presented = (_now, meta) => {
                if (meta.mediaTime >= t) resolve();
                else node.requestVideoFrameCallback(presented);
              };
              node.requestVideoFrameCallback(presented);
            });
            node.pause();
            await new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)));
          }, time);
          return page.screenshot({clip});
        };
        const first = await frame(.43);
        if (screenshotDir) await page.screenshot({ path: join(screenshotDir, scene+'-'+width+'.png') });
        const last = await frame(2.85);
        await video.evaluate(node => { node.style.visibility = 'hidden'; });
        const plain = await page.screenshot({clip});
        const pixels = await page.evaluate(async buffers => {
          const [original, start, end] = await Promise.all(buffers.map(async encoded => {
            const img = new Image();
            img.src = 'data:image/png;base64,' + encoded;
            await img.decode();
            const c = document.createElement('canvas');
            c.width = img.width; c.height = img.height;
            const ctx = c.getContext('2d');
            ctx.drawImage(img, 0, 0);
            return ctx.getImageData(0, 0, c.width, c.height);
          }));
          let changed = 0, moving = 0, outside = 0;
          const distance = (a,b,i) => Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2]);
          const nearInk = (x,y) => {
            for(let yy=Math.max(0,y-2);yy<=Math.min(original.height-1,y+2);yy++){
              for(let xx=Math.max(0,x-2);xx<=Math.min(original.width-1,x+2);xx++){
                const i = (yy*original.width+xx)*4;
                if(Math.min(original.data[i],original.data[i+1],original.data[i+2])>145)return true;
              }
            }
            return false;
          };
          for(let y=0;y<original.height;y++)for(let x=0;x<original.width;x++){
            const i = (y*original.width+x)*4;
            if (distance(start.data, end.data, i)>14) moving++;
            if (distance(start.data, original.data, i)<=14) continue;
            changed++;
            if(!nearInk(x,y))outside++;
          }
          return { changed, moving, outside };
        }, [plain,first,last].map(png=>png.toString('base64')));
        assert.ok(pixels.changed>300 && pixels.moving>250 && pixels.outside<=pixels.changed*.012,
          scene+' '+width+' renders changing film frames inside the existing ink: '+JSON.stringify(pixels));
        assert.deepEqual(await heading.boundingBox(),position,'the film neither shifts nor resizes the heading');
        await video.evaluate(node => { node.style.visibility = ''; });
        if(scene === 'streaming') {
          // Pause while the actual heading has scrolled out of view, then finish the one-shot on return.
          await video.evaluate(node => {
            const spacer = document.createElement('div');
            spacer.id = 'video-text-test-spacer';
            spacer.style.height = '200vh'; document.body.append(spacer);
            void node.play();
            scrollTo(0,innerHeight);
          });
          await page.waitForFunction(selector=>document.querySelector(selector+' video')?.paused&&
            !document.querySelector(selector+' video')?.hasAttribute('data-playing'),selector);
          await page.evaluate(()=>{scrollTo(0,0); document.getElementById('video-text-test-spacer').remove();});
          await page.waitForFunction(selector=>document.querySelector(selector+' video')?.ended&&
            !document.querySelector(selector+' video')?.hasAttribute('data-playing'),selector);
        }
        console.log('Video Text '+scene+' '+width+': '+JSON.stringify(pixels));
      };
      await check(welcomeTitle,'welcome');
      await home.getByRole('button',{name:'Explore first',exact:true}).press('Enter');
      const dock = home.getByRole('navigation',{name:'Media sections'});
      assert.ok(await dock.getByRole('button').first().evaluate(button=>button === document.activeElement));
      await dock.getByRole('button',{name:'Movies & TV',exact:true}).press('Enter');
      await page.locator('[data-ui="watch-profile-picker"]').getByRole('button',{name:/^Default/}).click();
      await check(streamingTitle,'streaming');
      if (mode === 'reduce' || mode === 'forced') assert.deepEqual(clips, []);
      await watch.getByRole('button',{name:'Continue',exact:true}).press('Enter');
      await watch.waitFor({state:'hidden'});
      assert.deepEqual(errors, []);
    } finally { await page.close(); }
  }

  for (const width of [2560,440]) await visit(width,'normal');
  for (const mode of ['reduce','forced','still','error']) await visit(440,mode);
}
