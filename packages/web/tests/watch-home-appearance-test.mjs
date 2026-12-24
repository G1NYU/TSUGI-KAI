export function watchHomeAppearance(watch) {
  const appearance=watch.locator('.watch-tools').getByRole('button',{name:'Appearance',exact:true});
  const dialog=watch.locator('dialog.watch-panel');
  const layout=dialog.locator('[data-ui="watch-home-customization"]');
  async function close(){
    await dialog.getByRole('button',{name:'Close settings',exact:true}).click();
    await dialog.waitFor({state:'hidden'});
  }
  async function open(){
    if(!await dialog.isVisible())await appearance.click();
    const tab=dialog.getByRole('group',{name:'Appearance sections',exact:true}).getByRole('button',{name:'Home layout',exact:true});
    if(await tab.getAttribute('aria-pressed')!=='true')await tab.click();
    await layout.waitFor();
  }
  return {appearance,dialog,layout,open,close,async refresh(){
    await open();
    await layout.getByRole('button',{name:'Refresh catalogues',exact:true}).click();
    await close();
  },async filter(name){
    await open();
    await layout.getByRole('group',{name:'Titles on Home',exact:true}).getByRole('button',{name,exact:true}).click();
    await close();
  }};
}
