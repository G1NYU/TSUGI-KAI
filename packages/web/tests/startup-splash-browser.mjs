import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';

export async function verifyStartupSplashBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const logo=await readFile(new URL('../src/assets/design/tsugi-pictorial-mark.svg',import.meta.url),'utf8');
  for(const platform of ['windows','android']){
    const page=await browser.newPage({viewport:{width:1440,height:900},reducedMotion:'reduce'});
    try {
      await page.addInitScript({content:
        `(${installDesktopFixture.toString()})();Object.defineProperty(window.aiostreamsApp,'platform',{value:${JSON.stringify(platform)}});`});
      await page.route('**/*.js',route=>route.abort());
      await page.goto(origin,{waitUntil:'domcontentloaded'});
      const splash=page.locator('#splash');
      await splash.waitFor();
      const mark=splash.locator('.splash-tsugi'),upstream=splash.locator('.splash-upstream');
      if(platform==='windows'){
        const visiblePaths=await mark.locator('svg path').evaluateAll(paths=>paths.map(path=>path.getAttribute('d')));
        assert.deepEqual(visiblePaths,[...logo.matchAll(/<path d="([^"]+)"/g)].map(match=>match[1]),
          'the first Windows HTML paint uses only the approved pictorial mark, before app JS');
        assert.equal(await mark.isVisible(),true);
        assert.equal(await upstream.isVisible(),false);
        assert.ok(await splash.evaluate(node=>{
          const rect=node.getBoundingClientRect();
          return rect.left===0&&rect.top===0&&rect.right===innerWidth&&rect.bottom===innerHeight;
        }), 'the cold splash paints the whole window without a light scrollbar strip');
        if(screenshotDir)await page.screenshot({path:join(screenshotDir,'tsugi-windows-first-paint.png')});
      }else{
        assert.equal(await mark.isVisible(),false,'the desktop mark does not leak into Android');
        assert.equal(await upstream.isVisible(),true);
      }
    }finally{await page.close();}
  }
}
