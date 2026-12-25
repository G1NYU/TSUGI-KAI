import assert from 'node:assert/strict';
import { join } from 'node:path';

async function subtitleContrast(page, home) {
  const subtitle = home.locator('.titlebar p');
  const { color, clip } = await subtitle.evaluate(node => {
    const range = document.createRange();
    range.selectNodeContents(node);
    const {x,y,width,height} = range.getBoundingClientRect();
    return {color:getComputedStyle(node).color, clip:{x:Math.floor(x),y:Math.floor(y),width:Math.ceil(width),height:Math.ceil(height)}};
  });
  const clean = await page.addStyleTag({content:'.tsugi-home-desk .titlebar p{visibility:hidden}'});
  try {
    const image = (await page.screenshot({clip})).toString('base64');
    return await page.evaluate(async ({color,image}) => {
      const screenshot = new Image();
      screenshot.src = 'data:image/png;base64,' + image;
      await screenshot.decode();
      const canvas = document.createElement('canvas');
      canvas.width = screenshot.width;
      canvas.height = screenshot.height;
      const context = canvas.getContext('2d');
      context.drawImage(screenshot,0,0);
      const data = context.getImageData(0,0,canvas.width,canvas.height).data;
      const linear = value => { const s = value / 255; return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4; };
      const luminance = (r,g,b) => .2126 * linear(r) + .7152 * linear(g) + .0722 * linear(b);
      const foreground = luminance(...color.match(/[\d.]+/g).slice(0,3).map(Number));
      let lowest = Infinity;
      for (let offset=0;offset<data.length;offset+=4) {
        const background = luminance(data[offset],data[offset+1],data[offset+2]);
        lowest = Math.min(lowest,(Math.max(background,foreground)+.05)/(Math.min(background,foreground)+.05));
      }
      return lowest;
    },{color,image});
  } finally { await clean.evaluate(node => node.remove()); }
}

export async function verifyHomeBackgroundBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  for (const [width, height] of [[2560, 1440], [440, 800], [320, 700]]) {
    const page = await browser.newPage({ viewport: { width, height }, locale: 'en-GB', reducedMotion: 'reduce' });
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    try {
      await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
      await page.addInitScript({ content: '(' + installDesktopFixture.toString() + ')();(' + function () {
        localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
        localStorage.setItem('tsugi-startup-area-v1', '"welcome"');
      }.toString() + ')();' });
      await page.goto(origin);
      const home = page.locator('[data-page="desktop-landing"][data-view="home"]');
      const trigger = home.getByRole('button', { name: 'App settings', exact: true });
      const settings = page.getByRole('dialog', { name: 'App settings', exact: true });
      const field = settings.getByRole('region', { name: 'Home background', exact: true });
      const choose = field.getByRole('button', { name: 'Choose image' });
      const reset = field.getByRole('button', { name: 'Restore default background' });
      const file = field.locator('input[type=file]');
      const status = field.getByRole('status');
      const photo = async name => screenshotDir && page.screenshot({path: join(screenshotDir, 'home-wallpaper-' + name + '-' + width + '.png')});
      const geometry = () => home.evaluate(el => {
        const get = selector => el.querySelector(selector).getBoundingClientRect();
        const header = get('.mast .identity'), title = get('.titlebar h1'), dock = get('.tsugi-hub-dock');
        return [header.left, title.left, dock.y, dock.width, (dock.left + dock.right) / 2, document.documentElement.scrollWidth];
      });
      const openSetting = async () => {
        await trigger.press('Enter');
        await settings.getByRole('searchbox').fill('Home background');
        await settings.getByRole('button', { name: 'Home background', exact: true }).click();
        await choose.scrollIntoViewIfNeeded();
      };
      const waitWallpaper = value => home.and(page.locator('[data-desk-wallpaper="' + value + '"]')).waitFor();
      const imageBytes = async (w,h) => Buffer.from((await page.evaluate(([w,h]) => {
        const canvas = document.createElement('canvas');
        canvas.width=w; canvas.height=h;
        const ctx=canvas.getContext('2d');
        const grad=ctx.createLinearGradient(0,0,w,h);
        grad.addColorStop(0,'#fff'); grad.addColorStop(.4,'#ffeaba'); grad.addColorStop(.71,'#a24d5f'); grad.addColorStop(1,'#293b75');
        ctx.fillStyle=grad; ctx.fillRect(0,0,w,h);
        ctx.strokeStyle='#fc9a72'; ctx.lineWidth=w*.017;
        for(let i=0;i<5;i++){ctx.beginPath();ctx.arc(w*.69,h*.55,w*(.09+i*.036),0,Math.PI*2);ctx.stroke();}
        return canvas.toDataURL('image/jpeg',.89).split(',')[1];
      },[w,h])), 'base64');
      await waitWallpaper('ocean');
      assert.equal(await home.locator('.mast').evaluate(el=>getComputedStyle(el).borderBottomWidth),'0px','the Home masthead has no separator');
      const tools = home.getByRole('navigation', { name: 'App utilities' }).getByRole('button');
      assert.equal(await tools.count(), 4);
      assert.ok(await tools.evaluateAll(buttons => buttons.every(button => {
        const { backgroundImage, backgroundColor } = getComputedStyle(button);
        const box = button.getBoundingClientRect();
        const chrome = document.querySelector('[data-ui="window-controls"]').getBoundingClientRect();
        return backgroundImage === 'none' && backgroundColor === 'rgba(0, 0, 0, 0)' &&
          box.top >= chrome.bottom && box.height >= 44 && box.left >= 0 && box.right <= innerWidth;
      })), 'Home utilities are flat at rest, comfortably sized and below the window controls');
      await trigger.hover();
      assert.notEqual(await trigger.evaluate(node => getComputedStyle(node).backgroundColor), 'rgba(0, 0, 0, 0)');
      await page.mouse.move(0, 0);
      await trigger.press('Shift+Tab');
      await page.keyboard.press('Tab');
      assert.ok(await trigger.evaluate(node => node.matches(':focus-visible') && getComputedStyle(node).outlineStyle === 'solid'));
      await trigger.blur();
      await photo('default');
      const baseline = await geometry();
      await openSetting();
      const placement = await settings.evaluate(node => {
        const box = el => el.getBoundingClientRect();
        const title=box(node.querySelector('h2')), close=box(node.querySelector('.tsugi-app-settings-close'));
        const search=box(node.querySelector('input[type=search]')), dialog=box(node);
        return { titleGap:search.top-title.bottom, closeClearance:dialog.right-close.right, closeWidth:close.width, border:search.left-dialog.left };
      });
      assert.ok(placement.titleGap >= 0 && placement.closeClearance >= 8 && placement.closeWidth >= 40 && placement.border >= 8,JSON.stringify(placement));
      const firstBlue = await imageBytes(2560,1440);
      const chosen = page.waitForEvent('filechooser');
      await choose.press('Enter');
      await (await chosen).setFiles({ name:'wallpaper.jpg', mimeType:'image/jpeg', buffer:firstBlue });
      await waitWallpaper('custom');
      await status.filter({hasText:'Home background updated.'}).waitFor();
      assert.equal(await choose.evaluate(el=>document.activeElement===el),true);
      const customImage = await home.evaluate(node => getComputedStyle(node,'::before').backgroundImage);
      assert.match(customImage,/blob:/);
      assert.doesNotMatch(customImage,/home-ocean\.jpg/);
      const rejected = async (name,mimeType,buffer,message) => {
        await file.setInputFiles({name,mimeType,buffer});
        await status.filter({hasText:message}).waitFor();
        assert.equal(await home.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),customImage);
      };
      if (width === 2560) {
        await rejected('too-big.jpg','image/jpeg',Buffer.alloc(10*1024*1024+1),/no larger than 10 MB/);
        await rejected('wrong.jpg','image/jpeg',Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),/Choose a valid JPG/);
        await rejected('too-wide.jpg','image/jpeg',await imageBytes(4097,320),/4096 pixels/);
      }
      await photo('settings');
      await settings.getByRole('button',{name:'Close',exact:true}).press('Enter');
      await settings.waitFor({state:'hidden'});
      assert.deepEqual(await geometry(),baseline,'original title, dock and gutters stay fixed');
      const size = await home.evaluate(node=>getComputedStyle(node,'::before').backgroundSize);
      assert.match(size,/cover/);
      await photo('custom');
      await page.reload();
      await waitWallpaper('custom');
      await page.emulateMedia({forcedColors:'active'});
      assert.equal(await home.evaluate(node=>getComputedStyle(node,'::before').backgroundImage),'none');
      await page.emulateMedia({forcedColors:'none'});
      await openSetting();
      await reset.press('Enter');
      await waitWallpaper('ocean');
      await status.filter({hasText:'Default Home background restored.'}).waitFor();
      assert.equal(await choose.evaluate(el=>document.activeElement===el),true);
      await page.reload();
      await waitWallpaper('ocean');
      await page.evaluate(() => localStorage.setItem('aiokai-desktop-player-theme-v1','"dune"'));
      await page.reload();
      await page.locator(':root[data-tsugi-theme="dune"][data-tsugi-tone="dark"]').waitFor();
      const verifyBlackSubtitle = async locale => {
        await page.locator('#splash').waitFor({state:'hidden'});
        await waitWallpaper('ocean');
        await page.evaluate(() => document.fonts.ready);
        const contrast = await subtitleContrast(page,home);
        assert.ok(contrast>=4.5, 'Dead black Home subtitle is legible over the ocean ('+locale+'): '+contrast.toFixed(2));
        console.log('Dead black Home subtitle at '+page.viewportSize().width+'px ('+locale+'): '+contrast.toFixed(2)+':1');
      };
      await verifyBlackSubtitle('en-GB');
      await photo('dead-black');
      if (width === 440) {
        await page.setViewportSize({width:390,height:620});
        await page.evaluate(() => localStorage.setItem('tsugi-app-language-v1','"fr"'));
        await page.reload();
        await page.waitForFunction(() => document.documentElement.lang === 'fr');
        await verifyBlackSubtitle('fr');
        if (screenshotDir) await page.screenshot({path:join(screenshotDir,'home-wallpaper-dead-black-fr-390.png')});
        await page.evaluate(()=>localStorage.setItem('tsugi-app-language-v1','"en-GB"'));
        await page.reload();
        await page.waitForFunction(()=>document.documentElement.lang==='en-GB');
        await page.locator('#splash').waitFor({state:'hidden'});
        await openSetting();
        await file.setInputFiles({name:'bright-wallpaper.jpg',mimeType:'image/jpeg',buffer:firstBlue});
        await waitWallpaper('custom');
        await status.filter({hasText:'Home background updated.'}).waitFor();
        await settings.getByRole('button',{name:'Close',exact:true}).press('Enter');
        await settings.waitFor({state:'hidden'});
        // The translated Home dock label must remain fully readable inside the
        // same moving lens, rather than clipping longer names with an ellipsis.
        for (const [locale, text] of [['fr','Films et séries'],['es','Películas y series'],['ru','Фильмы и сериалы'],['pt','Filmes e séries'],['id','Film dan serial'],['ja','映画・テレビ'],['ko','영화 및 TV']]) {
          await page.evaluate(locale=>localStorage.setItem('tsugi-app-language-v1',JSON.stringify(locale)),locale);
          await page.reload();
          await page.waitForFunction(locale=>document.documentElement.lang===locale,locale);
          await page.locator('#splash').waitFor({state:'hidden'});
          await waitWallpaper('custom');
          await page.evaluate(()=>document.fonts.ready);
          const label=home.locator('.tsugi-hub-dock-button[data-world=video] .tsugi-hub-dock-label');
          assert.equal(await label.textContent(),process.env.TSUGI_EDITION==='kai'?'AIOStreams':text);
          for (const button of await home.locator('.tsugi-hub-dock-button').all()) {
            await button.focus();
            await button.and(home.locator('[data-preview="true"]')).waitFor();
            const geometry=await button.locator('.tsugi-hub-dock-label').evaluate(node=>{
              const range=document.createRange();range.selectNodeContents(node);
              const lens=node.closest('.tsugi-hub-dock').querySelector('.tsugi-hub-dock-lens').getBoundingClientRect();
              return {text:node.textContent,fits:node.scrollWidth<=node.clientWidth&&node.scrollHeight<=node.clientHeight,
                lines:[...range.getClientRects()].map(r=>({left:r.left-lens.left,right:lens.right-r.right,bottom:lens.bottom-r.bottom}))};
            });
            assert.ok(geometry.fits&&geometry.lines.length<=2&&geometry.lines.every(line=>line.left>=8&&line.right>=8&&line.bottom>=3),locale+' dock label fits the glass lens '+JSON.stringify(geometry));
          }
          await label.locator('..').focus();
          if(screenshotDir)await page.screenshot({path:join(screenshotDir,'home-wallpaper-light-dock-'+locale+'-390.png')});
        }
      }
      assert.deepEqual(errors,[]);
      console.log('Home background at '+width+'px:',placement,'Home geometry:',baseline);
    } finally { await page.close(); }
  }
}
