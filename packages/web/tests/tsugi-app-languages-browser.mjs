import assert from 'node:assert/strict';
import { join } from 'node:path';

const locales = [
  ['es','Ajustes de la aplicación','Idioma de la aplicación','Música','Descubrir','Cerrar'],
  ['ko','앱 설정','앱 언어','음악','둘러보기','닫기'],
  ['ja','アプリ設定','アプリの言語','音楽','見つける','閉じる'],
  ['ru','Настройки приложения','Язык приложения','Музыка','Обзор','Закрыть'],
  ['pt','Definições da aplicação','Idioma da aplicação','Música','Descobrir','Fechar'],
  ['id','Pengaturan aplikasi','Bahasa aplikasi','Musik','Jelajahi','Tutup'],
  ['fr','Paramètres de l’application','Langue de l’application','Musique','Découvrir','Fermer'],
];

export async function verifyTsugiAppLanguagesBrowser({browser,origin,installDesktopFixture,screenshotDir}) {
  const page=await browser.newPage({viewport:{width:2048,height:1124},locale:'en-GB',reducedMotion:'reduce'});
  page.setDefaultTimeout(15_000);
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  try {
    await page.addInitScript({content:
      `(${installDesktopFixture.toString()})();localStorage.setItem('tsugi-startup-area-v1','"music"');localStorage.setItem('tsugi-onboarding-complete-v1','true');localStorage.setItem('aiostreams-desktop-music-remember-v1','true');localStorage.setItem('aiostreams-desktop-music-sources-v1',JSON.stringify([{id:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',kind:'youtube-music',url:'https://music.youtube.com/'}]));`});
    await page.route('**/*',route=>new URL(route.request().url()).origin===origin ? route.continue() : route.abort());
    await page.goto(origin,{waitUntil:'domcontentloaded'});
    const music=page.locator('[data-page="music"]');
    const settings=page.locator('.tsugi-app-settings-dialog');
    await music.getByRole('button',{name:'Play',exact:true}).first().click();
    const audioChanges = () => page.evaluate(()=>window.__readerFixture.nativeMessages.filter(m=>m.type==='music-audio-load'||m.type==='music-audio-control').length);
    await page.waitForFunction(()=>window.__readerFixture.nativeMessages.some(m=>m.type==='music-audio-load'));
    const before=await audioChanges();
    await music.getByRole('button',{name:'App settings',exact:true}).click();
    let picker=settings.getByRole('combobox',{name:'App language',exact:true});
    await picker.waitFor();
    const options=await picker.evaluate(node=>[...node.options].map(row=>row.value));
    for(const [language,heading,label,,discover,close] of locales) {
      assert.ok(options.includes(language),language+' is offered in the production language picker: '+options.join(', '));
      await picker.focus();
      await picker.selectOption(language);
      await page.waitForFunction(value=>document.documentElement.lang===value,language);
      await settings.getByRole('heading',{name:heading,exact:true}).waitFor();
      picker=settings.getByRole('combobox',{name:label,exact:true});
      assert.equal(await picker.inputValue(),language);
      assert.equal(await picker.evaluate(node=>document.activeElement===node),true,'live language switch keeps keyboard focus');
      const [dialogBox,selectBox,closeBox]=await Promise.all([
        settings.boundingBox(),picker.boundingBox(),settings.getByRole('button',{name:close,exact:true}).boundingBox(),
      ]);
      assert.ok(dialogBox&&selectBox&&closeBox&&selectBox.x>=dialogBox.x&&
        selectBox.x+selectBox.width<=dialogBox.x+dialogBox.width&&closeBox.x+closeBox.width<=dialogBox.x+dialogBox.width);
      assert.ok(await music.getByRole('button',{name:discover,exact:true}).count(),'Music navigation also translates');
      if(screenshotDir)await settings.screenshot({path:join(screenshotDir,'TSUGI-language-'+language+'.png'),animations:'disabled'});
      await page.setViewportSize({width:440,height:900});
      if(screenshotDir&&['fr','ja','ko'].includes(language))await settings.screenshot({path:join(screenshotDir,'TSUGI-language-'+language+'-compact.png'),animations:'disabled'});
      const [compact,field]=await Promise.all([settings.boundingBox(),picker.boundingBox()]);
      assert.ok(compact&&field&&field.x>=compact.x&&field.x+field.width<=compact.x+compact.width,'compact selector fits '+language);
      await page.setViewportSize({width:2048,height:1124});
      assert.equal(await audioChanges(),before,'switching languages does not restart audio');
    }
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>document.documentElement.lang==='fr');
    await music.getByRole('button',{name:'Paramètres de l’application',exact:true}).click();
    await settings.getByRole('combobox',{name:'Langue de l’application',exact:true}).selectOption('auto');
    await page.waitForFunction(()=>document.documentElement.lang==='en-GB');
    await settings.getByRole('heading',{name:'App settings',exact:true}).waitFor();
    assert.deepEqual(errors,[]);
    console.log('PASS: All seven desktop languages are selectable, change global and Music labels live, fit wide and compact, persist and reset to System.');
  } finally {await page.close();}
}
