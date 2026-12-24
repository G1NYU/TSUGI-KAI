// Shared desktop geometry through real navigation and controlled native data.
// This checks rendered browser behavior, not native Windows dragging/resizing.
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { join } from 'node:path';

export async function assertSettingsGlyph(control, scope, label) {
  const icon = control.locator(':scope > svg');
  await icon.waitFor({ state: 'visible' });
  assert.equal(await icon.count(), 1, `${label}: one settings glyph`);
  assert.equal(await icon.getAttribute('aria-hidden'), 'true', `${label}: uses the control label`);
  assert.equal(await icon.getAttribute('data-settings-scope'), scope, `${label}: settings scope`);
  const redesigned = await icon.getAttribute('data-tsugi-icon');
  if(redesigned){
    const expected=scope==='app'?'Settings':'SlidersHorizontal';
    assert.equal(redesigned,expected,`${label}: shared ${expected} sidebar icon`);
    assert.equal(await icon.getAttribute('stroke-width'),'1.75',`${label}: shared icon stroke`);
    const paths=await icon.locator('path').evaluateAll(nodes=>nodes.map(node=>node.getAttribute('d')));
    if(scope==='app'){
      assert.match(paths[0]??'',/^M9\.671 4\.136a/,`${label}: redesigned gear outline`);
      assert.equal(await icon.locator('circle[cx="12"][cy="12"][r="3"]').count(),1,`${label}: gear hub`);
    }else{
      assert.ok(['M10 5H3','M21 12h-9','M21 19h-5'].every(path=>paths.includes(path)),`${label}: three sliders`);
    }
  }else{
    const path = await icon.locator('path').getAttribute('d');
    assert.match(path ?? '', scope === 'app' ? /^M8\.85 6\.54L/ : /^M4 6h16M4 12h16M4 18h16/, `${label}: ${scope === 'app' ? 'gear' : 'sliders'} shape`);
  }
}
const primarySearchWidths = new Map();
export async function assertPrimarySearchLine(search, area) {
  assert.equal(await search.count(), 1, `${area}: one search control`);
  const geometry=await search.evaluate(node=>{
    const rect=node.getBoundingClientRect(),style=getComputedStyle(node),icon=node.querySelector(':scope > svg')?.getBoundingClientRect();
    const rail=node.closest('.tsugi-desktop-rail'),workspace=rail.querySelector('.tsugi-rail-workspace').getBoundingClientRect();
    return {viewport:innerWidth,expanded:rail.dataset.expanded,rail:rail.getBoundingClientRect().width,width:rect.width,height:rect.height,
      workspace:workspace.width,radius:style.borderRadius,padding:parseFloat(style.paddingInlineStart),gap:parseFloat(style.gap),
      iconWidth:icon?.width,iconHeight:icon?.height};
  });
  const compact=geometry.viewport<=760;
  const collapsed=geometry.expanded==='false';
  assert.ok(Math.abs(geometry.height-(collapsed?44:compact?40:48))<=1&&Math.abs(geometry.width-geometry.workspace)<=1&&
    geometry.radius==='9px'&&geometry.padding===(collapsed||compact?0:12)&&geometry.gap===(collapsed||compact?0:12)&&
    geometry.iconWidth===23&&geometry.iconHeight===23,
    `${area}: shared Search geometry must be exact: ${JSON.stringify(geometry)}`);
  const key=geometry.viewport+':'+geometry.rail;
  const previous=primarySearchWidths.get(key);
  if(previous!==undefined)assert.ok(Math.abs(geometry.width-previous)<=1,`${area}: equivalent rails use the same search width`);
  else primarySearchWidths.set(key,geometry.width);
  assert.ok(await search.evaluate(node => {
    const label = node.querySelector(':scope > span');
    const hint = node.querySelector(':scope > kbd');
    if (!label || !hint || label.textContent.trim() !== 'Search' || hint.textContent.trim() !== 'Ctrl K') return false;
    const collapsed=node.closest('.tsugi-desktop-rail')?.dataset.expanded==='false';
    if (collapsed) return getComputedStyle(label).display === 'none' && getComputedStyle(hint).display === 'none';
    if(innerWidth<=760)return getComputedStyle(hint).display==='none'&&label.getBoundingClientRect().width>0;
    const range = document.createRange();
    range.selectNodeContents(hint);
    const labelRange = document.createRange();
    labelRange.selectNodeContents(label);
    const a = label.getBoundingClientRect(), b = hint.getBoundingClientRect(), c = node.getBoundingClientRect();
    return getComputedStyle(hint).whiteSpace === 'nowrap' && range.getClientRects().length === 1 && labelRange.getClientRects().length === 1 &&
      Math.abs(a.top + a.height / 2 - b.top - b.height / 2) <= 2 &&
      a.right <= b.left + 1 && b.right <= c.right + 1 && a.left >= c.left - 1;
  }), `${area}: reference search label fits beside the single-line shortcut; compact rail stays icon-only`);
}

export async function assertUnframedGroups(groups, label, minimum = 1) {
  const sample = await groups.evaluateAll(nodes => nodes.map(node => {
    const style = getComputedStyle(node);
    return { background: style.backgroundColor, image: style.backgroundImage, height: node.getBoundingClientRect().height };
  }));
  assert.ok(sample.length >= minimum && sample.every(row => row.height > 0), `${label}: real content groups are rendered`);
  assert.ok(sample.every(row => ['transparent', 'rgba(0, 0, 0, 0)'].includes(row.background) && row.image === 'none'), `${label}: no broad background panel surrounds the content: ${JSON.stringify(sample)}`);
}

async function assertSettingsPanels(sections, name, minimum=1) {
  const layouts=await sections.evaluateAll(nodes=>nodes.map(node=>{
    const style=getComputedStyle(node);
    return {image:style.backgroundImage,rim:style.borderTopWidth,overflow:node.scrollWidth-node.clientWidth};
  }));
  assert.ok(layouts.length>=minimum&&layouts.every(item=>item.image.startsWith('linear-gradient')&&item.rim==='1px'&&item.overflow<=1),
    name+': one bounded surface per task without clipped controls: '+JSON.stringify(layouts));
}

async function assertOffcutRenderedFace(page, selector, weight) {
  const title=page.locator(selector);
  assert.equal(await title.count(),1,selector+': one visible heading');
  const actual=await title.evaluate(async (node,expectedWeight)=>{
    await document.fonts.load(`${expectedWeight} 32px "Outfit"`,node.textContent);
    await document.fonts.ready;
    const style=getComputedStyle(node);
    return {family:style.fontFamily,weight:Number(style.fontWeight),stretch:style.fontStretch};
  },weight);
  assert.ok(actual.family.includes('Outfit')&&actual.weight===weight&&actual.stretch==='100%',selector+': approved OFFCUT type role: '+JSON.stringify(actual));
  const session=await page.context().newCDPSession(page);
  try {
    await session.send('DOM.enable');await session.send('CSS.enable');
    const {root}=await session.send('DOM.getDocument');
    const {nodeId}=await session.send('DOM.querySelector',{nodeId:root.nodeId,selector});
    const {fonts}=await session.send('CSS.getPlatformFontsForNode',{nodeId});
    assert.ok(fonts.some(font=>font.isCustomFont&&/^Outfit(?:-|Thin_|$)/.test(font.postScriptName)&&font.glyphCount>0),selector+': actual bundled Outfit face: '+JSON.stringify(fonts));
  } finally {await session.detach();}
}

async function assertEditorialLibrary(page) {
  const overview=page.locator('.tsugi-library-intro');
  await overview.waitFor();
  await page.evaluate(()=>document.fonts.ready);
  const metrics=await overview.evaluate(node=>{
    const title=node.querySelector('h2'),style=getComputedStyle(title),wrapper=getComputedStyle(node);
    const description=title.nextElementSibling.getBoundingClientRect(),head=title.getBoundingClientRect();
    const counts=[...node.querySelectorAll('.tsugi-library-metrics > span')].map(e=>e.getBoundingClientRect().toJSON());
    return {family:style.fontFamily,weight:style.fontWeight,head:head.toJSON(),description:description.toJSON(),
      wrapper:wrapper.backgroundColor,radius:wrapper.borderTopLeftRadius,image:wrapper.backgroundImage,
      counts,scrollWidth:node.scrollWidth,clientWidth:node.clientWidth};
  });
  await assertOffcutRenderedFace(page,'.tsugi-library-intro h2',650);
  assert.ok(metrics.family.includes('Outfit')&&metrics.weight==='650','Library overview uses the approved OFFCUT type role');
  assert.equal(metrics.wrapper,'rgba(0, 0, 0, 0)');
  assert.equal(metrics.radius,'0px');
  assert.equal(metrics.image,'none');
  assert.ok(metrics.description.top>=metrics.head.bottom+6&&metrics.scrollWidth<=metrics.clientWidth+1,'Library title and description are aligned and contained');
  assert.equal(metrics.counts.length,3);
  assert.ok(metrics.counts.every(box=>Math.abs(box.y-metrics.counts[0].y)<=1&&Math.abs(box.width-metrics.counts[0].width)<=1),'Library statistics align in equal columns');
  await assertFitsViewport(page,'Library');
}
async function assertFitsViewport(page, label) {
  const size = await page.evaluate(() => ({ width: document.documentElement.clientWidth, scroll: document.documentElement.scrollWidth, viewport:innerWidth, desktop:document.documentElement.dataset.host==='desktop' }));
  if(size.desktop) assert.equal(size.viewport-size.width,0,`${label}: no reserved right-edge desktop scrollbar gutter`);
  assert.ok(size.scroll <= size.width + 1, `${label}: document does not overflow horizontally: ${JSON.stringify(size)}`);
}

async function assertVaultHeading(page) {
  await page.evaluate(() => document.fonts.ready);
  await page.waitForFunction(() => {
    const heading = document.querySelector('#kura-hero-title');
    if (!heading) return false;
    const style = getComputedStyle(heading), context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const ink = context.measureText(heading.textContent);
    return parseFloat(style.lineHeight) >= ink.actualBoundingBoxAscent + ink.actualBoundingBoxDescent + parseFloat(style.fontSize) * .09;
  });
  const geometry = await page.locator('.kura-hero').evaluate(hero => {
    const heading = hero.querySelector('#kura-hero-title'), label = hero.querySelector('.kura-eyebrow'), description = hero.querySelector('.kura-hero-description');
    const style = getComputedStyle(heading), box = heading.getBoundingClientRect();
    const context = document.createElement('canvas').getContext('2d');
    context.font = `${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
    const metric = context.measureText(heading.textContent);
    const leading = parseFloat(style.lineHeight), fontSize = parseFloat(style.fontSize);
    const baseline = (leading - metric.fontBoundingBoxAscent - metric.fontBoundingBoxDescent) / 2 + metric.fontBoundingBoxAscent;
    const lines = Math.round(box.height / leading);
    const inkTop = box.top + baseline - metric.actualBoundingBoxAscent;
    const inkBottom = box.top + (lines - 1) * leading + baseline + metric.actualBoundingBoxDescent;
    return { width: innerWidth, fontSize, leading, lines, inkHeight: metric.actualBoundingBoxAscent + metric.actualBoundingBoxDescent,
      labelGap: inkTop - label.getBoundingClientRect().bottom, descriptionGap: description.getBoundingClientRect().top - inkBottom,
      heroTop: hero.getBoundingClientRect().top, heroBottom: hero.getBoundingClientRect().bottom, inkTop, inkBottom };
  });
  assert.ok(geometry.labelGap >= 12, `Vault label clears brush strokes: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.descriptionGap >= 10, `Vault description clears deep descenders: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.leading >= geometry.inkHeight + geometry.fontSize * .09, `Vault title lines have visible ink separation: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.inkTop > geometry.heroTop && geometry.inkBottom < geometry.heroBottom, 'Vault brush strokes stay inside their hero');
  await assertFitsViewport(page, 'Vault heading');
}

async function assertRailGeometry(page, scope, area) {
  const rail = scope.locator('[data-ui="tsugi-desktop-rail"]');
  await rail.waitFor({ state: 'visible' });
  await page.waitForFunction(node => !node.disabled, await rail.locator('.tsugi-rail-brand').elementHandle());
  const geometry = await rail.evaluate(node => {
    const box = node.getBoundingClientRect();
    const brand = node.querySelector('.tsugi-rail-brand').getBoundingClientRect();
    const mark = node.querySelector('.tsugi-rail-signature .tsugi-brand-wordmark').getBoundingClientRect();
    const stripHeight = parseFloat(getComputedStyle(node).getPropertyValue('--tsugi-window-strip'));
    // The global Back action can legitimately sit over the rail's center.
    // Probe the painted edge on either side as well as the center.
    const topHits=[.2,.5,.8].map(part=>document.elementFromPoint(box.left+box.width*part,8));
    return {
      top: box.top, left: box.left, right: box.right, bottom: box.bottom,
      brandTop: brand.top, brandBottom: brand.bottom,
      brandClearance: mark.top - box.top - stripHeight,
      minimumBrandClearance: node.dataset.expanded==='false' ? 16 : 22,
      background: getComputedStyle(node).backgroundColor,
      canvas: getComputedStyle(document.documentElement).backgroundColor,
      coversTop: topHits.some(hit=>hit&&node.contains(hit)), height: innerHeight,
    };
  });
  assert.ok(Math.abs(geometry.top) <= 1 && Math.abs(geometry.left) <= 1 && geometry.coversTop, `${area}: the painted rail reaches the window's top edge: ${JSON.stringify(geometry)}`);
  assert.ok(!['transparent', 'rgba(0, 0, 0, 0)', geometry.canvas].includes(geometry.background), `${area}: rail retains its own tonal surface`);
  assert.ok(geometry.brandTop >= 40 && geometry.brandBottom <= geometry.bottom, `${area}: the interactive brand stays below the window drag strip: ${JSON.stringify(geometry)}`);
  assert.ok(geometry.brandClearance >= geometry.minimumBrandClearance - 1, `${area}: the visible branding has breathing room below the title strip: ${JSON.stringify(geometry)}`);
  assert.ok(await rail.evaluate(node=>{const s=getComputedStyle(node),p=getComputedStyle(node,'::before'),b=node.getBoundingClientRect();return s.borderRadius==='0px'&&p.content==='none'&&(node.dataset.expanded==='false'?Math.abs(b.width-(innerWidth<=760?58:72))<=1:Math.abs(b.width-(innerWidth<=760?Math.min(221,innerWidth*.52):innerWidth<=1300?232:270))<=1);}),`${area}: a single square edge-to-edge sidebar and responsive rail width`);
  assert.ok(geometry.bottom <= geometry.height + 1, `${area}: rail remains within the viewport`);

  assert.deepEqual(await rail.evaluate(node=>{const css=getComputedStyle(node);return [css.borderInlineEndWidth,css.boxShadow];}),['0px','none'],area+': the solid rail does not draw an edge line');
  const strip = scope.locator('[data-ui="tsugi-workspace-titlebar"],[data-ui="music-workspace-topbar"]');
  await strip.waitFor({state:'visible'});
  assert.ok(await strip.evaluate(node=>{
    const rect=node.getBoundingClientRect(), style=getComputedStyle(node);
    const shortcuts=node.querySelector('.tsugi-workspace-shortcuts');
    const native=document.querySelector('[data-ui="window-controls"]')?.getBoundingClientRect();
    const tools=shortcuts?.getBoundingClientRect();
    return rect.y===0&&Math.abs(rect.height-36)<=1&&style.boxShadow==='none'&&style.pointerEvents==='none'&&tools&&(!native||tools.right<=native.left+1);
  }),area+': divider-free title strip, drag area and native control clearance');
  const paint=await strip.evaluate(node=>{
    const css=getComputedStyle(node,'::before');
    return {start:parseFloat(css.left),fill:css.backgroundColor,image:css.backgroundImage,canvas:getComputedStyle(document.documentElement).getPropertyValue('--tsugi-canvas').trim()};
  });
  assert.ok(Math.abs(paint.start-geometry.right)<=1,area+': titlebar paint meets the rail without covering its top: '+JSON.stringify(paint));
  if(paint.image==='none')assert.equal(paint.fill,rgbPaletteColor(paint.canvas),area+': solid chrome uses the active canvas colour');
  else assert.match(paint.image,/linear-gradient/,area+': artwork uses the caption scrim');

  const local = rail.locator('.tsugi-rail-local > button:not([data-rail-primary]):visible,.tsugi-rail-footer > button:visible');
  await page.mouse.move(Math.max(100, (page.viewportSize()?.width??1000)-12), 21);
  const localPaint = await local.evaluateAll(async nodes=>{
    await Promise.all(nodes.flatMap(node=>node.getAnimations().map(anim=>anim.finished.catch(()=>{}))));
    return nodes.map(node=>{
      const s=getComputedStyle(node);
      const tile=node.closest('.tsugi-rail-workspace')?.querySelector('.tsugi-rail-selection-glide');
      const bg=node.hasAttribute('data-rail-glide-current')&&tile?.getClientRects().length?getComputedStyle(tile).backgroundColor:s.backgroundColor;
      const transparent = ['transparent','rgba(0, 0, 0, 0)'].includes(bg);
      const route = node.parentElement.matches('.tsugi-rail-local');
      const selected = node.matches('[aria-current="page"],[aria-pressed="true"]');
      const ok = route&&selected ? !transparent&&s.borderRadius==='10px'&&s.backgroundImage==='none'
        : transparent&&s.backgroundImage==='none'&&s.boxShadow==='none';
      return {ok,label:node.getAttribute('aria-label')||node.title||node.textContent,radius:s.borderRadius,bg:s.backgroundColor,selected,route};
    });
  });
  assert.ok(localPaint.length>0&&localPaint.every(row=>row.ok),`${area}: local routes share the selected tile without boxing idle items: ${JSON.stringify(localPaint.filter(row=>!row.ok))}`);
  const primary = rail.locator('[data-rail-primary="search"]');
  if(await primary.count()){
    assert.equal(await primary.count(),1,`${area}: one primary search entry`);
    assert.equal(await primary.getAttribute('aria-keyshortcuts'),'Control+k Meta+k');
    await assertPrimarySearchLine(primary, area);
    assert.ok(await primary.evaluate(node=>{const h=node.getBoundingClientRect().height;return h>=40&&h<=50;}),`${area}: compact search control height`);
    assert.ok(await primary.evaluate(node=>{const s=getComputedStyle(node);return s.backgroundColor!=='transparent'&&s.backgroundColor!=='rgba(0, 0, 0, 0)';}),`${area}: search has its own surface`);
  }
  assert.ok(await rail.locator('.tsugi-rail-label').count()>=2,`${area}: navigation has meaningful groups`);
  assert.ok(await rail.locator('.tsugi-rail-label').evaluateAll(nodes=>innerWidth<=760||nodes.filter(node=>node.getClientRects().length).every(node=>{const s=getComputedStyle(node);return s.textTransform==='none'&&parseFloat(s.fontSize)>=11&&Number(s.fontWeight)===500;})),`${area}: expanded rail group labels retain readable sentence-case medium typography`);
  const media = rail.getByRole('navigation',{name:'Media sections',exact:true});
  assert.equal(await rail.locator('.tsugi-rail-bottom > .tsugi-rail-label').count(),0,area+': no duplicate visible dock caption');
  assert.equal(await media.count(),1,area+': the icon-only dock retains its accessible name');
  assert.ok(await rail.evaluate(node=>{
    const box=node.getBoundingClientRect();
    const word=node.querySelector('.tsugi-rail-signature .tsugi-brand-wordmark').getBoundingClientRect();
    const brand=node.querySelector('.tsugi-rail-brand').getBoundingClientRect();
    const compact=node.dataset.expanded==='false';
    const clearMark=!node.querySelector('[data-ui="tsugi-pictorial-mark"]')&&word.top>=40&&
      Math.abs(word.width-(compact?40:66))<=1&&word.left>=brand.left&&word.right<=box.right&&
      (!compact||Math.abs(word.left+word.width/2-brand.left-brand.width/2)<=2);
    const nav=node.querySelector('.tsugi-rail-media'),style=getComputedStyle(nav);
    const buttons=[...nav.querySelectorAll('button')],sizes=buttons.map(button=>button.getBoundingClientRect());
    return clearMark&&
      style.display==='grid'&&style.gridTemplateColumns.split(' ').length===(compact?1:4)&&
      buttons.every((button,i)=>!button.querySelector('span')&&!!button.getAttribute('aria-label')&&
        Math.abs(sizes[i].height-(compact?40:34))<=1&&Math.abs(sizes[i].width-sizes[0].width)<=1);
  }),area+': shared wordmark without the pictorial mark and identical icon-only media controls');
  const buttons = media.getByRole('button');
  assert.equal(await media.locator('[aria-current="page"]').getAttribute('aria-label'), area, `${area}: current media remains clear`);
  for (const button of await buttons.all()) {
    await button.scrollIntoViewIfNeeded();
    await button.hover();
    const state = await button.evaluate(node => {
      const parent = node.parentElement.getBoundingClientRect(), box = node.getBoundingClientRect();
      const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
      return {
        name: node.getAttribute('aria-label'),
        insets: [box.left - parent.left, parent.right - box.right, box.top - parent.top, parent.bottom - box.bottom],
        background: getComputedStyle(node).backgroundColor, parentBackground: getComputedStyle(node.parentElement).backgroundColor,
        hit: !!hit && node.contains(hit),
      };
    });
    assert.ok(state.insets.every(inset => inset >= 3), `${area}/${state.name}: active and hovered controls stay inset on every side: ${JSON.stringify(state)}`);
    assert.ok(state.hit, `${area}/${state.name}: media controls are not covered by another surface`);
    assert.ok(!['transparent', 'rgba(0, 0, 0, 0)', state.parentBackground].includes(state.background), `${area}/${state.name}: hover or selection remains visible`);
  }
  await assertFitsViewport(page, area);
  return rail;
}

async function assertWindowStrip(page, label) {
  await page.locator('[data-ui="window-controls"]').waitFor({ state: 'visible' });
  const before = await page.evaluate(() => window.__sharedLayoutWindowMessages.length);
  await page.mouse.click(20, 20);
  await page.mouse.dblclick(20, 20);
  await page.mouse.click(20, 2);
  const messages = await page.evaluate(before => window.__sharedLayoutWindowMessages.slice(before), before);
  assert.deepEqual(messages.map(message => message.type), ['window-drag', 'window-drag', 'window-maximize', 'window-resize'], `${label}: the painted rail preserves drag, double-click maximize and top-edge resize bridge actions`);
  assert.equal(messages.at(-1).edge, 'n', `${label}: the top edge requests north resizing`);
}

async function assertMasthead(page, navigation, label) {
  await navigation.waitFor({ state: 'visible' });
  await assertSettingsGlyph(navigation.getByRole('button', { name: 'App settings', exact: true }), 'app', label);
  const controls = await navigation.locator('.tsugi-category-link').evaluateAll(nodes => nodes.map(node => {
    const box = node.getBoundingClientRect();
    const hit = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return { name: node.getAttribute('aria-label'), left: box.left, right: box.right, top: box.top, bottom: box.bottom, height: box.height, hit: !!hit && node.contains(hit) };
  }));
  assert.deepEqual(controls.map(row => row.name).sort(), ['All media', 'App settings', 'Movies & TV', 'Music', 'Read', 'Tsugi updates', 'Vault'].sort(), `${label}: all media, updates and settings remain available`);
  assert.ok(controls.every(row => Math.abs(row.height - 48) <= 1), `${label}: brand, destinations and settings have equal control heights: ${JSON.stringify(controls)}`);
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  assert.ok(controls.every(row => row.left >= 0 && row.right <= width + 1 && row.top >= 40 && row.hit), `${label}: every control fits, stays below the drag strip and can be hit`);
  for (let index = 0; index < controls.length; index++) {
    for (const other of controls.slice(index + 1)) {
      const row = controls[index];
      const overlapX = Math.min(row.right, other.right) - Math.max(row.left, other.left);
      const overlapY = Math.min(row.bottom, other.bottom) - Math.max(row.top, other.top);
      assert.ok(overlapX <= 1 || overlapY <= 1, `${label}: navigation controls do not overlap`);
    }
  }
  await assertFitsViewport(page, label);
}

// Exercise the real appearance controls instead of injecting styles. One
// representative pairing per built-in palette covers every accent choice;
// compare the same settings dialog and rail across actual media transitions.
const paletteAuditCases = [
  ['sumi', 'Default', '#0c0d10', 'coral', 'Coral', '#f17960'],
  ['mocha', 'Mocha', '#11111b', 'blue', 'Royal blue', '#4169e1'],
  ['matte', 'Matte black', '#08090b', 'soft-red', 'Soft red', '#c44b51'],
  ['aio-dark', 'Ink', '#090d10', 'lavender', 'Lavender', '#b4befe'],
  ['nightfall', 'Nightfall', '#0c0b10', 'rose', 'Rose', '#e9a0a8'],
  ['carbon', 'Carbon', '#0b0e0f', 'amber', 'Amber', '#e4ba87'],
  ['redwood', 'Redwood', '#201411', 'iris', 'Iris', '#b395fb'],
  ['mulberry', 'Mulberry', '#1d121c', 'citrus', 'Citrus', '#f0d36e'],
  ['moss', 'Leather Brown', '#0b0500', 'chartreuse', 'Emerald', '#0f7657'],
  ['deep-tide', 'Deep Tide', '#102021', 'mint', 'Mint', '#7cdeb5'],
  ['blue-hour', 'Blue Hour', '#151d33', 'cyan', 'Cyan', '#77d8ea'],
  ['dune', 'Dead black', '#000000', 'apricot', 'White', '#ffffff'],
  ['matte', 'Matte black', '#08090b', 'crimson', 'Crimson', '#ae1627'],
  ['moss', 'Leather Brown', '#0b0500', 'graphite', 'Graphite', '#28292e'],
];
const rgbPaletteColor = hex => 'rgb(' + [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)).join(', ') + ')';

async function verifySharedPaletteBrowser(page, screenshotDir) {
  await page.setViewportSize({ width: 1440, height: 900 });
  const settings = page.getByRole('dialog', { name: 'App settings', exact: true });
  const appearance = settings.locator('.tsugi-global-appearance');
  const openSettings = async rail => {
    await rail.getByRole('button', { name: 'App settings', exact: true }).click();
    await settings.waitFor({ state: 'visible' });
  };
  const closeSettings = async () => {
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    await settings.waitFor({ state: 'hidden' });
  };
  const choose = async ([theme, themeLabel, canvas, accent, accentLabel, accentColor]) => {
    const paletteButton = appearance.locator('.tsugi-global-palettes').getByRole('button', { name: themeLabel, exact: true });
    const accentButton = appearance.locator('.tsugi-accent-options').getByRole('button', { name: accentLabel, exact: true });
    const previousAccent = await page.evaluate(() => document.documentElement.dataset.tsugiAccent);
    await paletteButton.click();
    await page.waitForFunction(theme => document.documentElement.dataset.tsugiTheme === theme, theme);
    assert.equal(await page.evaluate(() => document.documentElement.dataset.tsugiAccent), previousAccent, theme + ': palette preserves selected accent');
    await accentButton.click();
    await page.waitForFunction(({ theme, accent }) => document.documentElement.dataset.tsugiTheme === theme && document.documentElement.dataset.tsugiAccent === accent, { theme, accent });
    assert.equal(await paletteButton.getAttribute('aria-pressed'), 'true');
    assert.equal(await accentButton.getAttribute('aria-pressed'), 'true');
    assert.ok(await paletteButton.evaluate(node=>{
      const swatch=node.querySelector('.tsugi-global-swatch'), colors=[...swatch.querySelectorAll('i')];
      return colors.length===2&&swatch.getBoundingClientRect().width>=54&&colors.every(color=>color.getBoundingClientRect().width>=16)&&!!swatch.querySelector('.tsugi-palette-check');
    }),theme+': actual palette preview and check');
    assert.ok(await accentButton.evaluate(node=>{const swatch=node.querySelector('i');return getComputedStyle(swatch).borderRadius==='50%'&&swatch.getBoundingClientRect().width>=32&&swatch.textContent==='✓';}),theme+': colored circular Avara swatch and check');
    const actual = await settings.evaluate(node => {
      const root = getComputedStyle(document.documentElement), dialog = getComputedStyle(node);
      return { canvas: root.getPropertyValue('--tsugi-canvas').trim().toLowerCase(), accent: root.getPropertyValue('--tsugi-accent').trim().toLowerCase(), fill: root.getPropertyValue('--tsugi-accent-solid').trim().toLowerCase(), background: dialog.backgroundColor, family: dialog.fontFamily };
    });
    assert.equal(actual.canvas, canvas, theme + ': root canvas');
    assert.equal(actual.fill, accentColor, theme + ': root accent fill');
    assert.equal(await accentButton.locator('i').evaluate(dot=>getComputedStyle(dot).backgroundColor), rgbPaletteColor(accentColor), theme + ': swatch matches fill');
    if(accent==='graphite') {
      assert.notEqual(actual.accent, actual.fill, theme + ': graphite foreground is lifted on dark surfaces');
      assert.notEqual(actual.accent, '#f3e6d0', theme + ': graphite foreground retains a silver tone');
    } else if (accent === 'crimson') {
      const [red, green, blue] = actual.accent.slice(1).match(/.{2}/g).map(x => parseInt(x, 16));
      assert.ok(red > green + 100 && green > blue, theme + ': readable crimson stays red rather than pink');
    } else if (accent === 'blue') {
      const [red,green,blue] = actual.accent.slice(1).match(/.{2}/g).map(x => parseInt(x, 16));
      assert.ok(blue > green + 70 && green > red + 25, theme + ': readable blue remains royal, not grey or pastel');
      assert.notEqual(actual.accent, actual.fill, theme + ': royal blue text and fills use separate contrast values');
    } else if (accent === 'soft-red') {
      const [red,green,blue] = actual.accent.slice(1).match(/.{2}/g).map(x => parseInt(x, 16));
      assert.ok(red > blue + 90 && blue > green, theme + ': the text is red without Coral’s orange cast');
      assert.notEqual(actual.accent, actual.fill, theme + ': Soft red text is lightened separately');
    } else if (accent === 'chartreuse') {
      const [red,green,blue] = actual.accent.slice(1).match(/.{2}/g).map(x => parseInt(x, 16));
      const chroma=green-red, emeraldHue=(blue-red)/chroma;
      assert.ok(chroma>=50 && emeraldHue>.6 && emeraldHue<.8, theme + ': the readable accent stays emerald rather than lime or grey');
      assert.notEqual(actual.accent, actual.fill, theme + ': Emerald text is lightened separately');
    } else assert.equal(actual.accent, accentColor, theme + ': root accent');
    const period=await page.locator('.tsugi-rail-signature .tsugi-brand-wordmark').first().evaluate(node=>getComputedStyle(node,'::before').backgroundImage);
    assert.ok(period.includes(rgbPaletteColor(actual.accent)),theme+': shared wordmark period uses the active accent');
    assert.equal(actual.background, rgbPaletteColor(canvas), theme + ': actual settings material');
    const railPaint = await rail.evaluate(node=>{
      const root=getComputedStyle(document.documentElement);
      const style=getComputedStyle(node);
      return {color:style.backgroundColor,image:style.backgroundImage,surface:root.getPropertyValue('--tsugi-surface').trim()};
    });
    const expectedRail = theme==='nightfall' ? '#110f16' : railPaint.surface;
    assert.equal(railPaint.color,rgbPaletteColor(expectedRail),theme+': sidebar paints the theme surface');
    assert.equal(railPaint.image,'none',theme+': no overlay replaces the sidebar color');
    assert.match(actual.family, /^Onest(?:,|$)/, theme + ': consistent settings typography');
    await assertSettingsPanels(settings.locator(':scope > .tsugi-intro-content > :is(.tsugi-app-general,.tsugi-global-appearance,.tsugi-app-about)'), theme+': settings panels',3);
    await assertFitsViewport(page, theme + ': settings');
  };
  const signature = () => settings.evaluate(node => {
    const field = node.querySelector('.tsugi-app-general select');
    const style = getComputedStyle(field), dialog = getComputedStyle(node);
    return { background: dialog.backgroundColor, foreground: dialog.color, family: style.fontFamily, fieldBackground: style.backgroundColor, fieldForeground: style.color, fieldBorder: style.borderTopColor, fieldRadius: style.borderTopLeftRadius, fieldHeight: field.getBoundingClientRect().height, appearance: style.appearance };
  });
  let rail = await assertRailGeometry(page, page.locator('[data-page="music"]'), 'Music');
  await openSettings(rail);
  const saved = await page.evaluate(() => ({ theme: document.documentElement.dataset.tsugiTheme, accent: document.documentElement.dataset.tsugiAccent }));
  let sampleIndex = 0;
  const sidebarColors = new Map();
  for (const entry of paletteAuditCases) {
    await choose(entry);
    sidebarColors.set(entry[0],await rail.evaluate(node=>getComputedStyle(node).backgroundColor));
    await appearance.scrollIntoViewIfNeeded();
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'appearance-' + entry[0] + (sampleIndex++ >= 12 ? '-' + entry[3] : '') + '.png'), animations: 'disabled' });
  }
  assert.equal(new Set(sidebarColors.values()).size,sidebarColors.size,'each theme has its own painted sidebar color');
  // Keep a non-default palette through real media transitions. The same
  // global dialog and equivalent rail controls must not acquire local styles.
  const cassette = paletteAuditCases.find(entry => entry[0] === 'moss');
  assert.ok(cassette, 'Leather Brown palette is available');
  const alternate = [...cassette.slice(0, 3), ...paletteAuditCases[0].slice(3)];
  await choose(alternate);
  const reference = await signature();
  assert.ok(await page.evaluate(async () => (await document.fonts.load('500 14px Onest', 'App settings')).some(face => face.family === 'Onest' && face.status === 'loaded')), 'the settings Onest face is actually loaded');
  await closeSettings();
  const railReference = await rail.evaluate(node => getComputedStyle(node).backgroundColor);
  const chromeSignature=rail=>rail.evaluate(node=>{
    const outer=node.getBoundingClientRect(),brand=node.querySelector('.tsugi-rail-signature .tsugi-brand-wordmark').getBoundingClientRect();
    const nav=node.querySelector('.tsugi-rail-media'),button=nav.querySelector('button'),icon=button.querySelector('svg');
    const ns=getComputedStyle(nav),bs=getComputedStyle(button),is=getComputedStyle(icon);
    return {wordmark:[Math.round(brand.left-outer.left),Math.round(brand.top-outer.top),Math.round(brand.width),Math.round(brand.height)],
      nav:[ns.display,ns.gridTemplateColumns.split(' ').length,ns.gap,ns.padding],
      button:[bs.height,bs.padding,bs.borderRadius,bs.justifyContent,is.width,is.height]};
  });
  const railChromeReference=await chromeSignature(rail);
  for (const [area, route] of [['Read', 'read'], ['Vault', 'vault'], ['Music', 'music']]) {
    await rail.getByRole('button', { name: area, exact: true }).click();
    rail = await assertRailGeometry(page, page.locator('[data-page="' + route + '"]'), area);
    assert.equal(await rail.evaluate(node => getComputedStyle(node).backgroundColor), railReference, area + ': shared rail material');
    assert.deepEqual(await chromeSignature(rail),railChromeReference,area+': same media switcher and wordmark geometry as Music');
    await openSettings(rail);
    assert.deepEqual(await signature(), reference, area + ': equivalent settings field and dialog styling');
    assert.deepEqual(await page.evaluate(() => [document.documentElement.dataset.tsugiTheme, document.documentElement.dataset.tsugiAccent]), [alternate[0], alternate[3]], area + ': palette and accent survive navigation');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'appearance-shared-' + route + '.png'), animations: 'disabled' });
    await closeSettings();
  }
  await page.setViewportSize({ width: 390, height: 844 });
  rail = await assertRailGeometry(page, page.locator('[data-page="music"]'), 'Music');
  await openSettings(rail);
  await appearance.scrollIntoViewIfNeeded();
  assert.ok(await settings.evaluate(node => {const body=node.querySelector('[data-ui="app-settings-content"]');return node.scrollWidth<=node.clientWidth+1&&body.scrollWidth<=body.clientWidth+1;}), 'narrow alternate-theme settings do not overflow horizontally');
  const compactSettings = await settings.evaluate(node => {
    const title=node.querySelector('.tsugi-onboarding-title h2');
    const accents=[...node.querySelectorAll('.tsugi-accent-options button')].map(button=>button.getBoundingClientRect().height);
    const palette=[...node.querySelectorAll('.tsugi-global-palettes button')].map(button=>button.getBoundingClientRect().height);
    return {font:getComputedStyle(title).fontFamily,accents,palette};
  });
  assert.ok(!compactSettings.font.includes('Cambria')&&compactSettings.accents.length>0&&compactSettings.accents.every(height=>height>=40)&&compactSettings.palette.length>0&&compactSettings.palette.every(height=>height>=64),'shared settings typography and compact controls: '+JSON.stringify(compactSettings));
  if (screenshotDir) await page.screenshot({ path: join(screenshotDir, 'appearance-shared-narrow.png'), animations: 'disabled' });
  const savedTheme = paletteAuditCases.find(entry => entry[0] === saved.theme);
  const savedAccent = paletteAuditCases.find(entry => entry[3] === saved.accent);
  assert.ok(savedTheme && savedAccent, 'fixture has supported saved palette and accent');
  await choose([...savedTheme.slice(0, 3), ...savedAccent.slice(3)]);
  await closeSettings();
  console.log('PASS: all twelve palettes paint their sidebar color; fourteen accents, shared rail across Read, Vault and Music, loaded Onest and narrow settings verified.');
}

export async function verifySharedLayoutBrowser({ browser, origin, installDesktopFixture, screenshotDir }) {
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-GB', reducedMotion: 'reduce' });
  page.setDefaultTimeout(20_000);
  const errors = [];
  page.on('pageerror', error => errors.push(error.message));
  try {
    await page.addInitScript({ content: `(${installDesktopFixture.toString()})();
      localStorage.setItem('tsugi-onboarding-complete-v1', 'true');
      localStorage.setItem('tsugi-startup-area-v1', JSON.stringify('welcome'));
      localStorage.setItem('tsugi.landscape.local-only', 'true');
      const host = window.aiostreamsApp, send = host.send.bind(host);
      window.__sharedLayoutWindowMessages = [];
      host.send = message => {
        if (['window-drag', 'window-maximize', 'window-resize'].includes(message.type)) window.__sharedLayoutWindowMessages.push({ type: message.type, ...(message.edge ? { edge: message.edge } : {}) });
        return send(message);
      };` });
    await page.route('**/*', route => route.request().url().startsWith(origin + '/') ? route.continue() : route.abort());
    await page.goto(origin, { waitUntil: 'domcontentloaded' });
    const landing = page.locator('[data-page="desktop-landing"]');
    await landing.locator('.tsugi-world-card[data-world="read"]').click();
    const read = page.locator('[data-page="read"]');
    let rail = await assertRailGeometry(page, read, 'Read');
    await assertWindowStrip(page, 'Wide rail');
    await assertSettingsGlyph(rail.getByRole('button', { name: 'Settings', exact: true }), 'workspace', 'Reader rail');
    await assertSettingsGlyph(rail.getByRole('button', { name: 'App settings', exact: true }), 'app', 'Reader rail');
    await assertSettingsGlyph(read.getByRole('button', { name: 'Open Reader settings', exact: true }), 'workspace', 'Reader titlebar');
    await assertUnframedGroups(read.locator('.tsugi-reading-list-header:visible,.yomi-section-heading:visible'), 'Reader library headings');
    await rail.getByRole('button', { name: 'Books', exact: true }).click();
    const books = page.locator('[data-page="books"]');
    await books.locator('.tsugi-reading-list-header').waitFor();
    await books.locator('[data-ui="tsugi-workspace-titlebar"]').waitFor({state:'visible'});
    await assertUnframedGroups(books.locator('.tsugi-reading-list-header'), 'Books library controls');
    await assertPrimarySearchLine(books.locator('[data-rail-primary="search"]'), 'Books');
    await books.getByRole('button', { name: 'Manga', exact: true }).click();
    await read.waitFor({ state: 'visible' });
    await rail.getByRole('button', { name: 'App settings', exact: true }).click();
    const settings = page.getByRole('dialog', { name: 'App settings', exact: true });
    await assertSettingsPanels(settings.locator(':scope > .tsugi-intro-content > :is(.tsugi-app-general,.tsugi-global-appearance,.tsugi-app-about)'), 'App Settings sections',3);
    const selectStyles=await settings.locator('.tsugi-app-general select:not([multiple],[size])').evaluateAll(nodes=>nodes.map(node=>{const s=getComputedStyle(node);return {appearance:s.appearance,image:s.backgroundImage,size:s.backgroundSize,position:s.backgroundPositionX,padding:s.paddingInlineEnd,border:parseFloat(s.borderTopWidth),height:node.getBoundingClientRect().height,font:s.fontFamily};}));
    assert.ok(selectStyles.length>=3&&selectStyles.every(s=>['base-select','none'].includes(s.appearance)&&(s.image.match(/radial-gradient/g)??[]).length===3&&s.size==='3px 4px, 3px 4px, 3px 4px, 100% 100%'&&s.position==='calc(100% - 12px), calc(100% - 17px), calc(100% - 22px), 50%'&&s.padding==='35px'&&s.border===1&&s.height>=44&&/^Onest(?:,|$)/.test(s.font)),'global settings selects have the shared three-dot cue without losing their field treatment: '+JSON.stringify(selectStyles));
    const startupSelect = settings.getByRole('combobox', {name:'Open on startup', exact:true});
    const startupValue = await startupSelect.inputValue();
    const nextKey = await startupSelect.evaluate(node => node.selectedIndex === node.options.length - 1 ? 'ArrowUp' : 'ArrowDown');
    await startupSelect.press(nextKey);
    if(await startupSelect.evaluate(el=>CSS.supports('selector(:open)')&&el.matches(':open'))){
      await page.keyboard.press(nextKey==='ArrowDown'?'End':'Home');
      await page.keyboard.press('Enter');
    }
    assert.notEqual(await startupSelect.inputValue(), startupValue, 'keyboard arrow keys still select the native option');
    await startupSelect.selectOption(startupValue);
    await startupSelect.evaluate(node => node.setAttribute('dir','rtl'));
    assert.equal(await startupSelect.evaluate(node=>getComputedStyle(node).backgroundPositionX),'12px, 17px, 22px, 50%','the three dots remain inset from inline end in RTL');
    await startupSelect.evaluate(node => node.removeAttribute('dir'));
    await page.emulateMedia({forcedColors:'active'});
    assert.deepEqual(await startupSelect.evaluate(node=>{ const style=getComputedStyle(node); return [style.appearance, style.backgroundImage]; }), ['auto','none'], 'forced colors restore the native selector affordance');
    await page.emulateMedia({forcedColors:'none'});
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, '44-app-settings-section-geometry.png'), animations: 'disabled' });
    await settings.getByRole('button', { name: 'Close', exact: true }).click();
    await rail.getByRole('button', { name: 'Music', exact: true }).click();
    const music = page.locator('[data-page="music"]');
    rail = await assertRailGeometry(page, music, 'Music');
    assert.equal(await music.getByRole('button', { name: 'Open player settings', exact: true }).count(),0,'Music has no duplicate titlebar settings shortcut');
    assert.equal(await rail.getByRole('button',{name:'Music settings',exact:true}).count(),1,'one sidebar Music settings entry');
    await assertSettingsGlyph(rail.getByRole('button', { name: 'App settings', exact: true }), 'app', 'Music rail');

    // Real collection content makes the formerly broad shelf/header backgrounds
    // observable while preserving the row-level reading and interaction cues.
    const musicSourceTrigger=music.getByRole('button', { name: 'Music sources', exact: true });
    const musicViewBeforeSources=await music.getAttribute('data-music-view');
    await musicSourceTrigger.click();
    const sourceDialog=music.getByRole('dialog', { name: 'Music sources', exact: true });
    const closeSources=sourceDialog.getByRole('button', { name: 'Close', exact: true });
    await closeSources.waitFor();
    await page.waitForFunction(()=>document.activeElement?.closest('[aria-modal="true"]')?.classList.contains('tsugi-source-sheet'));
    await closeSources.focus();
    await page.keyboard.press('Shift+Tab');
    assert.ok(await sourceDialog.evaluate(node=>node.contains(document.activeElement)),'reverse Tab stays in the source drawer');
    await page.keyboard.press('Tab');
    assert.ok(await closeSources.evaluate(node=>node===document.activeElement),'Tab wraps to the first modal control');
    await page.keyboard.press('Control+k');
    assert.equal(await music.getAttribute('data-music-view'),musicViewBeforeSources,'Ctrl+K cannot activate search behind the source drawer');
    assert.ok(await sourceDialog.evaluate(node=>node.contains(document.activeElement)),'shortcut leaves modal focus intact');
    await page.keyboard.press('Escape');
    await sourceDialog.waitFor({state:'hidden'});
    assert.ok(await musicSourceTrigger.evaluate(node=>node===document.activeElement),'Escape restores drawer trigger focus');
    await musicSourceTrigger.click();
    await assertSettingsPanels(sourceDialog.locator('.tsugi-source-section'), 'Music source section wrappers');
    const connectYouTube=sourceDialog.getByRole('button', { name: 'Connect YouTube Music', exact: true });
    await connectYouTube.locator('[data-provider-mark="youtube-music"] svg path').waitFor({state:'attached'});
    await connectYouTube.click();
    await music.getByRole('button', { name: 'Discover', exact: true }).click();
    const shelf = music.locator('.tsugi-catalog-lane').filter({ hasText: 'Fixture recommendations' });
    await shelf.filter({hasText:'Native fixture track'}).waitFor();
    await shelf.filter({hasText:'Fixture playlist'}).waitFor();
    await assertUnframedGroups(shelf, 'Music catalogue shelves', 2);
    const featured=music.getByRole('region',{name:'Featured music',exact:true});
    await featured.getByRole('heading',{name:'Native fixture track',exact:true}).waitFor();
    assert.ok(await featured.evaluate(node=>{
      const copy=node.querySelector('.oto-discover-hero-copy');
      const [kicker,title,byline]=[...copy.children].map(element=>element.getBoundingClientRect());
      const rect=node.getBoundingClientRect();
      return kicker.bottom<title.top&&title.bottom<byline.top&&title.left>=rect.left&&title.right<=rect.right+1;
    }),'cinematic Discover title clears its kicker and byline without changing the approved typography');

    await page.keyboard.press('Control+k');
    const palette = page.getByRole('dialog', { name: 'My Library', exact: true });
    await palette.getByRole('searchbox', { name: 'Search My Library', exact: true }).waitFor();
    const providerSearch = palette.getByRole('button', { name: 'Search music providers', exact: true });
    await page.keyboard.press('ArrowDown');
    assert.ok(await providerSearch.evaluate(button => button === document.activeElement), 'Keyboard can choose provider search from the global palette');
    await page.keyboard.press('Enter');
    await palette.waitFor({ state: 'hidden' });
    const musicSearch = music.getByRole('textbox', { name: 'Search music', exact: true });
    // The route renders before its keyboard handoff. Wait for the focused
    // field, then type through it without a locator action supplying focus.
    await musicSearch.and(music.locator('input[data-music-nav-key="search-field"]:focus')).waitFor();
    await page.keyboard.type('Native fixture track');
    assert.equal(await musicSearch.inputValue(), 'Native fixture track', 'Provider search keeps focus through keyboard input');
    await page.keyboard.press('Enter');
    await music.getByRole('button', { name: /Fixture playlist/ }).click();
    const collection = page.getByRole('region', { name: 'Music collection', exact: true });
    await collection.getByRole('heading', { name: 'Fixture playlist', exact: true }).waitFor();
    await assertUnframedGroups(collection.locator('.tsugi-music-detail-hero'), 'Collection artwork header');
    await assertOffcutRenderedFace(page,'.tsugi-music-detail-hero h1',700);
    assert.ok(await collection.locator('.tsugi-music-detail-hero h1').evaluate(node=>{
      const r=node.getBoundingClientRect();return node.scrollWidth<=node.clientWidth+1&&r.right<=innerWidth+1;
    }),'Collection uses the bold editorial title without clipping');
    assert.ok(await collection.locator('.oto-reference-collection-actions > button').evaluateAll(nodes=>nodes.length>=3&&nodes.every(node=>{
      const s=getComputedStyle(node);return s.backgroundColor==='rgba(0, 0, 0, 0)'&&s.borderTopLeftRadius==='0px'&&s.borderTopWidth==='0px';
    })),'Collection actions are unboxed, not pills');
    if(screenshotDir)await page.screenshot({path:join(screenshotDir,'offcut-collection-desktop.png'),animations:'disabled'});
    const rows = collection.locator('.tsugi-music-detail-track');
    await rows.nth(2).waitFor();
    await assertUnframedGroups(collection.locator('.tsugi-library-section-head'), 'Collection Tracks heading');
    await page.mouse.move(1430, 8);
    // The maintainer's 2026-12-02 tracklist refinement replaced edge-to-edge
    // borders with 1px inset hairlines and spacing; still require flat rows.
    const tones = await rows.evaluateAll(nodes => nodes.slice(0, 3).map((node,index) => {
      const style = getComputedStyle(node), rule=getComputedStyle(node,'::after');
      const rect=node.getBoundingClientRect(),next=nodes[index+1]?.getBoundingClientRect();
      return { background:style.backgroundColor, border:parseFloat(style.borderBottomWidth), height:rect.height,
        gap:next?next.top-rect.bottom:null, rule:rule.content, thickness:parseFloat(rule.height), start:parseFloat(rule.insetInlineStart),
        end:parseFloat(rule.insetInlineEnd), pointer:rule.pointerEvents, radius:parseFloat(style.borderRadius) };
    }));
    assert.equal(tones.length,3,'measure three actual playlist tracks');
    assert.ok(tones.every(tone => tone.background==='rgba(0, 0, 0, 0)' && tone.border===0 && tone.height>=59 && (tone.gap===null||tone.gap>=3.5) &&
      tone.rule!=='none' && tone.thickness===1 && tone.start>=12 && tone.end>=8 && tone.pointer==='none' && tone.radius<=12),
      'Music keeps flat, relaxed rows with quiet inset separating rules: '+JSON.stringify(tones));
    assert.equal(await rows.last().evaluate(node=>getComputedStyle(node,'::after').content),'none','no trailing track separator');
    await collection.getByRole('textbox', { name: 'Find collection tracks', exact: true }).fill('Collection track 12');
    await rows.nth(1).waitFor({ state: 'detached' });
    assert.equal(await rows.count(), 1, 'Unframed Tracks search still filters its actual collection');
    await collection.getByRole('button', { name: 'Save collection to library', exact: true }).click();
    await collection.getByRole('button', { name: 'Saved to library', exact: true }).waitFor();
    await collection.getByRole('button', { name: 'Back to music', exact: true }).click();
    await rail.getByRole('button', { name: 'Library', exact: true }).click();
    const overview = music.locator('.tsugi-library-overview');
    await overview.waitFor();
    await assertEditorialLibrary(page);
    await assertUnframedGroups(overview.locator('.tsugi-library-section-head'), 'Library Playlists and Recently played headings', 2);
    await assertUnframedGroups(overview.locator('.tsugi-library-card-grid'), 'Library artwork shelves');
    await assertUnframedGroups(music.locator('.tsugi-hub-inspector'), 'Library source and collection information');
    // Secondary navigation shares the desktop rail's theme-led selection.
    // Verify real visible groups; the layout may omit a group at a breakpoint.
    const assertQuietTabs=async (scope,selector,label)=>{
      const tabs=scope.locator(selector);
      await tabs.evaluateAll(async nodes=>{await Promise.all(nodes.flatMap(node=>node.getAnimations().map(a=>a.finished.catch(()=>{}))));});
      const states=await tabs.evaluateAll(nodes=>nodes.map(node=>{const s=getComputedStyle(node),active=node.getAttribute('data-tabs-active')==='true',indicator=node.parentElement.querySelector('[data-tabs-indicator]');return {active,bg:s.backgroundColor,shadow:s.boxShadow,height:node.getBoundingClientRect().height,indicator:!!indicator&&parseFloat(getComputedStyle(indicator).borderRadius)>=100};}));
      assert.ok(states.length>0&&states.filter(s=>s.active).length===1&&states.every(s=>s.bg==='rgba(0, 0, 0, 0)'&&s.shadow==='none'&&s.height>=36&&s.active===s.indicator),label+' BeUI navigation: '+JSON.stringify(states));
    };
    await assertQuietTabs(music,'.oto-library-tabs [data-tabs-value]:visible','Music library');
    if (screenshotDir) await page.screenshot({ path: join(screenshotDir, '45-library-overview-unframed.png'), animations: 'disabled' });

    // Distinguish the shared filled sidebar tile from secondary tabs.
    // The Search surface and bottom media switcher remain separate.
    const assertMusicSelection=async name=>{
      const selected=rail.getByRole('button',{name,exact:true});
      await selected.waitFor({state:'visible'});
      assert.equal(await selected.getAttribute('aria-current'),'page',name+': selected navigation retains semantics');
      // Chromium serializes in-flight color interpolation as oklab; wait for
      // the actual selected color to settle before checking exact parity.
      await selected.evaluate(async node=>{
        await new Promise(resolve=>requestAnimationFrame(resolve));
        const active=node.getAnimations({subtree:true}).filter(animation=>animation.playState==='running');
        await Promise.all(active.map(animation=>animation.finished.catch(()=>{})));
      });
      const styles=await selected.evaluate(node=>{
        const s=getComputedStyle(node),probe=document.createElement('span');
        probe.style.color='var(--tsugi-accent)';probe.style.backgroundColor='var(--tsugi-rail-tile-fill)';node.append(probe);
        const accent=getComputedStyle(probe).color,fill=getComputedStyle(probe).backgroundColor;probe.remove();
        const glide=node.closest('.tsugi-rail-workspace')?.querySelector('.tsugi-rail-selection-glide');
        const background=node.hasAttribute('data-rail-glide-current')&&glide?.getClientRects().length?getComputedStyle(glide).backgroundColor:s.backgroundColor;
        return {background,fill,radius:s.borderRadius,image:s.backgroundImage,shadow:s.boxShadow,
          ink:s.color,accent,weight:Number(s.fontWeight),icon:node.querySelector(':scope > svg')?getComputedStyle(node.querySelector(':scope > svg')).color:s.color};
      });
      assert.ok(styles.background===styles.fill&&styles.radius==='10px'&&styles.image==='none'&&styles.shadow==='none'&&
        styles.ink===styles.accent&&styles.icon===styles.ink&&styles.weight===650,
        name+': shared accent tile '+JSON.stringify(styles));
    };
    await assertMusicSelection('Library');
    await rail.getByRole('button',{name:'Expand sidebar',exact:true}).click();
    await rail.getByRole('button',{name:'Songs',exact:true}).click();
    await assertMusicSelection('Songs');
    await rail.getByRole('button',{name:'Library',exact:true}).click();
    await assertMusicSelection('Library');
    await rail.getByRole('button',{name:'Collapse sidebar',exact:true}).click();

    await rail.getByRole('button', { name: 'Vault', exact: true }).click();
    const vault = page.locator('[data-page="vault"]');
    rail = await assertRailGeometry(page, vault, 'Vault');
    const assertVaultBaseline=async()=>assert.ok(await vault.locator('.tsugi-vault-workspace').evaluate(node=>{
      const metrics=node.querySelector('.tsugi-dashboard-metrics').getBoundingClientRect();
      const save=node.querySelector('.kura-destination-panel').getBoundingClientRect();
      const commands=node.querySelector('.kura-controls').getBoundingClientRect();
      return commands.bottom<=metrics.top&&commands.bottom<=save.top&&
        (innerWidth>900?Math.abs(metrics.top-save.top)<=1:save.top>=metrics.bottom);
    }),'Vault Save to aligns with metrics at wide widths, stacks at compact widths');
    await assertVaultBaseline();
    // Three short filters use TSUGI's one shared sliding marker, not the
    // BeUI overflow component reserved for long navigation rows.
    const vaultFilters=vault.getByRole('group',{name:'Download type',exact:true});
    const assertVaultFilters=async name=>{
      const button=vaultFilters.getByRole('button',{name,exact:true});
      await button.and(vaultFilters.locator('[aria-pressed="true"]')).waitFor();
      const paint=await vaultFilters.evaluate(group=>{
        const buttons=[...group.querySelectorAll(':scope > button')];
        const selected=buttons.filter(b=>b.getAttribute('aria-pressed')==='true');
        const marker=group.querySelector('.tsugi-selection-glide[data-ready]:not([hidden])');
        if(selected.length!==1||!marker)return null;
        const target=selected[0].getBoundingClientRect(),box=marker.getBoundingClientRect();
        return {count:buttons.length,markerColor:getComputedStyle(marker).backgroundColor,
          insets:[box.left-target.left,target.right-box.right,box.top-target.top,target.bottom-box.bottom],
          rows:buttons.map(b=>{const style=getComputedStyle(b);return {background:style.backgroundColor,shadow:style.boxShadow,height:b.getBoundingClientRect().height};})};
      });
      assert.ok(paint&&paint.count===3&&paint.markerColor!=='rgba(0, 0, 0, 0)'&&paint.insets.every(inset=>Math.abs(inset-1)<=1)&&
        paint.rows.every(row=>row.background==='rgba(0, 0, 0, 0)'&&row.shadow==='none'&&row.height>=36),
        'Vault short filters retain one aligned selection marker and flat buttons: '+JSON.stringify(paint));
    };
    await assertVaultFilters('All');
    await vaultFilters.getByRole('button',{name:'All',exact:true}).press('ArrowRight');
    await assertVaultFilters('Music');
    await vaultFilters.getByRole('button',{name:'Music',exact:true}).press('Home');
    await assertVaultFilters('All');
    const vaultAppSettings = vault.getByRole('button', { name: 'Open app settings', exact: true });
    await assertSettingsGlyph(vaultAppSettings, 'app', 'Vault titlebar');
    await vaultAppSettings.click();
    await settings.waitFor({state:'visible'});
    await settings.getByRole('button',{name:'Close',exact:true}).click();
    await settings.waitFor({state:'hidden'});
    for (const [width, height] of [[2048, 1124], [1440, 900], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await assertVaultHeading(page);
      await assertVaultBaseline();
      const vaultCommands = await vault.evaluate(node => {
        const buttons=[...node.querySelectorAll('.kura-add-controls > button,.tsugi-vault-queue-heading .tsugi-vault-icon-action')].filter(button=>button.getClientRects().length);
        return buttons.map(button=>({text:button.textContent,height:button.getBoundingClientRect().height,width:button.getBoundingClientRect().width,scroll:button.scrollWidth,client:button.clientWidth}));
      });
      assert.ok(vaultCommands.length>=3&&vaultCommands.every(button=>button.height>=(width<=440?44:36)&&button.width>=40&&button.scroll<=button.client+1),'Vault command labels and targets fit at '+width+': '+JSON.stringify(vaultCommands));
      if (screenshotDir) await page.screenshot({ path: join(screenshotDir, `46-vault-heading-${width}.png`), animations: 'disabled' });
    }
    console.log('PASS: Vault brush title clears its label, adjacent line ink and description at 2048, 1440 and 390px.');
    rail = await assertRailGeometry(page, vault, 'Vault');
    await assertWindowStrip(page, 'Narrow rail');
    await rail.getByRole('button', { name: 'Read', exact: true }).click();
    rail = await assertRailGeometry(page, read, 'Read');
    await assertSettingsGlyph(rail.getByRole('button', { name: 'Settings', exact: true }), 'workspace', 'Compact Reader rail');
    await assertSettingsGlyph(rail.getByRole('button', { name: 'App settings', exact: true }), 'app', 'Compact Reader rail');
    await rail.getByRole('button', { name: 'Music', exact: true }).click();
    rail = await assertRailGeometry(page, music, 'Music');
    await assertEditorialLibrary(page);
    // Exercise Read before the later intentionally disabled reader fixture.
    await verifySharedPaletteBrowser(page, screenshotDir);
    rail = await assertRailGeometry(page, music, 'Music');
    await rail.getByRole('button', { name: 'All media', exact: true }).click();
    await landing.waitFor({ state: 'visible' });
    await landing.locator('.tsugi-world-card[data-world="video"]').click();
    await page.locator('.tsugi-video-entry').getByRole('textbox', { name: /Server address/ }).waitFor();
    const entry = page.locator('.tsugi-server-desk');
    const entryNavigation = entry.locator('.tsugi-profile-mast');
    for (const width of [390,1440]) {
      await page.setViewportSize({width,height:900});
      await entryNavigation.getByRole('button',{name:'All media',exact:true}).waitFor();
      await assertSettingsGlyph(entryNavigation.getByRole('button',{name:'App settings',exact:true}),'app','AIO entry');
      assert.ok(await entryNavigation.getByRole('button',{name:'Tsugi updates',exact:true}).isVisible());
      assert.ok(await entry.getByRole('navigation',{name:'Media sections',exact:true}).getByRole('button',{name:'Music',exact:true}).isVisible());
      assert.equal(await page.locator('.tsugi-entry-media-nav:visible').count(),0);
      await assertFitsViewport(page,'AIO entry '+width);
    }
    await entryNavigation.getByRole('button', { name: 'App settings', exact: true }).click();
    await settings.getByRole('button', { name: 'Close', exact: true }).click();

    // The same masthead also serves Read before its optional native setup.
    await page.goto(`${origin}/?readerSetup=1`, { waitUntil: 'domcontentloaded' });
    await landing.locator('.tsugi-world-card[data-world="read"]').click();
    const setup = page.locator('[data-page="read-setup"]');
    const setupNavigation = setup.getByRole('navigation', { name: 'Media sections', exact: true });
    await assertMasthead(page, setupNavigation, 'Read setup');
    await page.setViewportSize({ width: 390, height: 844 });
    await assertMasthead(page, setupNavigation, 'Narrow Read setup');
    await setupNavigation.getByRole('button', { name: 'Music', exact: true }).click();
    await music.waitFor({ state: 'visible' });
    assert.deepEqual(errors, [], 'Shared layout transitions have no runtime errors');
    console.log('PASS: shared square rails reach the top edge without an outer gap, preserve window drag/maximize/resize bridge actions and active media states; masthead controls align at wide/narrow widths; Music, Read, Books and App settings headings and artwork groups have no broad background panels.');
  } catch (error) {
    if (screenshotDir) {
      await mkdir(screenshotDir, { recursive: true });
      await page.screenshot({ path: join(screenshotDir, 'shared-layout-failure.png'), animations: 'disabled' }).catch(() => {});
    }
    throw error;
  } finally { await page.close(); }
}
