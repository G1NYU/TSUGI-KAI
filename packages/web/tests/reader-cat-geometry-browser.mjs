import assert from 'node:assert/strict';

/** Read the real rendered gutter, not merely the SVG viewBox. */
export async function assertReadingCatFits(cat) {
  await cat.waitFor({state:'visible'});
  assert.equal(await cat.getAttribute('data-mascot-pose'),'seated','Reader and Music use the same seated cat');
  assert.equal(await cat.locator('[data-mascot-character="tsugi-ink-cat"]').count(),1,'one shared character appears in Reader');
  assert.equal(await cat.locator('.book .page').count(),1,'the page-turn prop remains exclusive to Reader');
  const geometry=await cat.evaluate(async svg=>{
    await new Promise(requestAnimationFrame);
    const gutter=svg.parentElement;
    const rect=node=>node.getBoundingClientRect().toJSON();
    const css=getComputedStyle(gutter);
    const artworkWidth=gutter.clientWidth-parseFloat(css.paddingLeft)-parseFloat(css.paddingRight);
    return {artworkWidth,svg:rect(svg),gutter:rect(gutter),reading:rect(gutter.previousElementSibling),
      inert:getComputedStyle(gutter).pointerEvents==='none'&&gutter.getAttribute('aria-hidden')==='true'&&svg.getAttribute('focusable')==='false'};
  });
  const {svg,gutter,reading}=geometry;
  assert.ok(svg.width>1&&svg.height>1&&svg.left>=gutter.left&&svg.right<=gutter.right&&
    svg.top>=gutter.top-.5&&svg.bottom<=gutter.bottom+.5,'Reader cat art stays inside its gutter: '+JSON.stringify(geometry));
  assert.ok(Math.abs(svg.width-geometry.artworkWidth)<.5,'Shared mascot artwork uses the gutter rather than a toolbar icon size: '+JSON.stringify(geometry));
  assert.ok(reading.right<=gutter.left+.5&&geometry.inert,'Reader cat does not overlap reading content or accept pointer or focus input');
}
