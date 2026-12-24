import assert from 'node:assert/strict';
import { assertDropdownDesign } from './dropdown-design-browser.mjs';

export const animeMoreLabels=['Seasonal','Schedule','Followed anime','My library','Settings'];

export async function chooseAnimeSection(nav,label) {
  const trigger=nav.locator('[data-ui=anime-more]');
  await trigger.click();
  const menu=nav.page().locator('[data-ui=anime-more-menu]');
  await menu.getByRole('menuitem',{name:label,exact:true}).click();
  await menu.waitFor({state:'hidden'});
  assert.equal(await trigger.getAttribute('aria-current'),'page');
  assert.equal((await trigger.innerText()).trim(),label);
}

export async function assertAnimeMoreMenu(nav) {
  const trigger=nav.locator('[data-ui=anime-more]');
  const choices=nav.locator('[data-tabs-value]');
  assert.deepEqual(await choices.evaluateAll(nodes=>nodes.map(node=>node.getAttribute('aria-label'))),['Overview','Discover']);
  assert.ok(await trigger.evaluate(node=>{const b=node.getBoundingClientRect();return b.height>=(innerWidth<=760?44:40)&&b.left>=0&&b.right<=innerWidth;}));
  await trigger.focus();
  await trigger.press('Enter');
  const menu=nav.page().locator('[data-ui=anime-more-menu]');
  await menu.waitFor();
  assert.deepEqual((await menu.getByRole('menuitem').allTextContents()).map(s=>s.trim()),animeMoreLabels);
  await assertDropdownDesign(menu,'.UI-DropdownMenu__item');
  const current=menu.locator('[aria-current=page]');
  if(await current.count()) {
    await current.evaluate(async row=>{
      const sample=document.createElement('span');
      sample.style.backgroundColor='var(--tsugi-picker-selected)';
      row.parentElement.append(sample);
      const selected=getComputedStyle(sample).backgroundColor;
      sample.remove();
      await Promise.allSettled(row.getAnimations().map(animation=>animation.finished));
      if(getComputedStyle(row).backgroundColor!==selected)throw new Error('Current Anime option must use the shared selected color');
    });
    assert.equal(await current.locator('svg').count(),1,'Active destination has its checkmark');
  }
  assert.ok(await menu.evaluate(node=>{const b=node.getBoundingClientRect();return b.left>=11&&b.right<=innerWidth-11&&b.top>=11&&b.bottom<=innerHeight-11;}),'More menu remains at least 12px inside the viewport');
  const first=menu.getByRole('menuitem',{name:'Seasonal',exact:true});
  await first.focus();
  await nav.page().waitForFunction(()=>document.activeElement?.textContent?.trim()==='Seasonal');
  await nav.page().keyboard.press('End');
  await nav.page().waitForFunction(()=>document.activeElement?.textContent?.trim()==='Settings');
  await nav.page().keyboard.press('Escape');
  await menu.waitFor({state:'hidden'});
  await nav.page().waitForFunction(()=>document.activeElement?.matches('[data-ui=anime-more]'));
}
