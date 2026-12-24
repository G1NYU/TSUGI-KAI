import assert from 'node:assert/strict';

/** A rendered icon-only action must stay flat at rest, hover and keyboard focus.
 * The caller selects the actual hero controls, never text CTAs or slide pips. */
export async function assertFlatHeroIcons(controls, label) {
  const count=await controls.count();
  assert.ok(count>0,label+' has rendered hero icon actions');
  for(const control of await controls.all()){
    await control.waitFor({state:'visible'});
    const paint=()=>control.evaluate(node=>{
      const css=getComputedStyle(node);
      return {background:css.backgroundColor,image:css.backgroundImage,shadow:css.boxShadow,blur:css.backdropFilter,border:css.borderTopWidth};
    });
    const expected={background:'rgba(0, 0, 0, 0)',image:'none',shadow:'none',blur:'none',border:'0px'};
    assert.deepEqual(await paint(),expected,label+' resting glyph');
    if(await control.isEnabled()){
      await control.hover();
      assert.deepEqual(await paint(),expected,label+' hovered glyph');
      await control.focus();
      assert.deepEqual(await paint(),expected,label+' focused glyph');
      await control.evaluate(node=>node.blur());
    }
  }
  console.log('FLAT_HERO '+label+' '+count);
}

export async function assertFlatDetailBack(control,label){
  await assertFlatHeroIcons(control,label);
  const proof=await control.evaluate(node=>{
    const rect=node.getBoundingClientRect(),svg=node.querySelector('svg');
    return {shape:svg?.querySelector('path')?.getAttribute('d'),text:node.textContent.trim(),label:node.getAttribute('aria-label'),
      width:rect.width,height:rect.height,left:rect.left,top:rect.top,right:rect.right,
      reachable:node.contains(document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2)),viewport:innerWidth};
  });
  assert.ok(proof.shape==='m15 5-7 7 7 7'&&!proof.text&&proof.label&&proof.width>=43.99&&proof.height>=43.99&&proof.left>=0&&proof.right<=proof.viewport+1&&proof.reachable,label+' stemless and accessible: '+JSON.stringify(proof));
  console.log('DETAIL_BACK '+label+' '+JSON.stringify(proof));
}
