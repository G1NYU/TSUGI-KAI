import assert from 'node:assert/strict';

/** The active rim belongs to the tab, not the inspector divider. */
export async function assertReaderDeskSettingsSpacing(inspector) {
  const tabs=inspector.getByRole('navigation',{name:'Settings categories'});
  const geometry=await tabs.evaluate(node=>{
    const rect=element=>element.getBoundingClientRect();
    const nav=rect(node), heading=rect(node.previousElementSibling.querySelector('h2'));
    const first=rect(node.firstElementChild), active=rect(node.querySelector('[aria-pressed="true"]'));
    const divider=parseFloat(getComputedStyle(node).borderBlockEndWidth);
    return {
      viewport:innerWidth, height:active.height,
      top:active.top-nav.top, bottom:nav.bottom-divider-active.bottom,
      titleAxis:Math.abs(first.left-heading.left),
      bodyGap:rect(node.nextElementSibling).top-active.bottom,
    };
  });
  assert.ok(geometry.top>=6&&geometry.bottom>=8&&geometry.bodyGap>=9&&geometry.titleAxis<=1,
    `Reading settings tabs need breathing room above the divider and alignment with the heading: ${JSON.stringify(geometry)}`);
  if(geometry.viewport<=440)assert.ok(geometry.height>=44,'compact reading settings tab stays a 44px target');
  console.log(`Reader settings tabs: ${JSON.stringify(geometry)}`);
}
