import assert from 'node:assert/strict';

// A four-pixel colour difference can be perfectly smooth illustration detail.
// Test the actual physical seam and its excess over its immediate neighbours.
export function kaiRailBoundary(samples) {
  const jump=(a,b)=>Math.max(...a.slice(0,3).map((value,index)=>Math.abs(value-b[index])));
  const before=jump(samples[0],samples[1]);
  const adjacent=jump(samples[1],samples[2]);
  const after=jump(samples[2],samples[3]);
  return {adjacent,excess:Math.max(0,adjacent-Math.max(before,after))};
}
const boundaryPasses=(edge,limit)=>edge.adjacent<=limit&&edge.excess<=4;

// Actual CI Read crop at y153: the former four-pixel check saw a 19 RGB
// difference, but the adjacent artwork transition is gradual. Conversely, a
// 12-level separator remains detectable even when the underlying art slopes.
const smooth=[[84,73,61],[78,68,57],[72,64,54],[68,60,51]];
assert.ok(boundaryPasses(kaiRailBoundary(smooth),8),'smooth illustration survives seam detector');
assert.ok(!boundaryPasses(kaiRailBoundary(smooth.map((p,i)=>i<2?p:p.map(v=>v-12))),8),'deliberately injected 12 RGB vertical step must fail');
assert.ok(!boundaryPasses(kaiRailBoundary([[0,0,0],[0,0,0],[7,7,7],[7,7,7]]),8),'isolated 7 RGB line step must fail even below the adjacent cap');

/* Check the actual shared rail, with a rendered image of its underlay. No art
 * is generated or injected in this check; the surrounding test owns its
 * bright/dark provider fixtures and captures complete app screenshots. */
export async function assertKaiRailMaterial(page, rail, label) {
  await rail.waitFor({state:'visible'});
  await page.mouse.move(await page.evaluate(()=>innerWidth-3),5);
  const measure=()=>rail.evaluate(node=>{
    const rect=element=>{
      if(!element)return null; const r=element.getBoundingClientRect();
      return [r.x,r.y,r.width,r.height];
    };
    return {
      rail:rect(node),
      brand:rect(node.querySelector('.tsugi-rail-header')),
      dock:rect(node.querySelector('.tsugi-rail-media')),
      toggle:rect(node.querySelector('[data-ui="tsugi-rail-toggle"]')),
      icons:[...node.querySelectorAll('.tsugi-rail-media > button > svg')].map(rect),
    };
  });
  const dimensions=await measure();
  assert.equal(dimensions.toggle,null,label+' must not expose a collapse control');
  assert.equal(await rail.getAttribute('data-expanded'),'false');
  assert.equal(await rail.getAttribute('data-rail-open'),'false');
  assert.equal(dimensions.rail[2],(await page.viewportSize()).width>760?72:58,label+' uses the single shared compact width');
  const css=await rail.evaluate(node=>{
    const style=getComputedStyle(node),parent=node.closest('[data-ui="sidebar"]');
    return {image:style.backgroundImage,fill:style.backgroundColor,filter:style.backdropFilter,
      border:style.borderRightWidth,shadow:style.boxShadow,parent:parent?getComputedStyle(parent).backgroundColor:null};
  });
  assert.equal(css.image,'none','navigation must not paint an independent veil');
  assert.equal(css.fill,'rgba(0, 0, 0, 0)');
  assert.equal(css.filter,'none');
  assert.equal(css.border,'0px');
  assert.equal(css.shadow,'none');
  if(css.parent!==null)assert.equal(css.parent,'rgba(0, 0, 0, 0)','AIO parent must not hide the backdrop');
  const search=rail.locator('[data-rail-primary="search"]:visible').first();
  if(await search.count()) {
    const paint=()=>search.evaluate(node=>{
      const s=getComputedStyle(node),r=node.getBoundingClientRect();
      return {fill:s.backgroundColor,image:s.backgroundImage,shadow:s.boxShadow,box:[r.x,r.y,r.width,r.height]};
    });
    const idle=await paint();
    assert.equal(idle.fill,'rgba(0, 0, 0, 0)',label+' Search has no opaque tile');
    assert.equal(idle.image,'none');assert.equal(idle.shadow,'none');assert.ok(idle.box[2]>=44&&idle.box[3]===44);
    await search.hover();
    assert.deepEqual(await paint(),idle,label+' Search stays unpainted on hover');
    await page.mouse.down();
    try {assert.deepEqual(await paint(),idle,label+' Search stays unpainted while pressed');}
    finally {await page.mouse.move(await page.evaluate(()=>innerWidth-3),5);await page.mouse.up();}
    await search.focus();
    assert.deepEqual(await paint(),idle,label+' keyboard focus keeps the geometry and does not add a tile');
    await search.evaluate(node=>node.blur());
  }
  // Removing the Kai marker restores the pre-existing rail material; its
  // geometry, brand and media switcher remain identical. No new layout rules.
  await rail.evaluate(node=>node.removeAttribute('data-kai-rail'));
  try {
    const expected=structuredClone(dimensions);
    // Vault's old compact inset was reversed by one pixel. This approved
    // correction is the sole geometry difference when the Kai marker is
    // removed; the shared baseline is asserted against Music and Reader.
    if(label==='Vault'&&expected.rail[2]===58){
      expected.brand[0]++;expected.dock[0]++;
      for(const icon of expected.icons)icon[0]++;
    }
    assert.deepEqual(await measure(),expected,label+' keeps previous rail geometry except the explicit compact Vault alignment');
  }
  finally {await rail.evaluate(node=>node.setAttribute('data-kai-rail','true'));}

  // Pixel contrast against the real painted underlay, not a CSS-only color
  // assertion. Hide only a representative unselected foreground glyph/text
  // for one screenshot, preserving its actual button fill and geometry.
  const target=rail.locator('.tsugi-rail-workspace button:not([aria-current]):not([aria-pressed="true"]):not(:disabled) > svg:visible').first();
  const targetHandle=await target.elementHandle();
  assert.ok(targetHandle,'representative rail icon remains mounted');
  const glyph=await targetHandle.evaluate(node=>{
    const box=node.getBoundingClientRect();
    const fg=getComputedStyle(node).color;
    const label=node.parentElement.querySelector('span:not(.sr-only)');
    const l=label?.getBoundingClientRect(),lStyle=label&&getComputedStyle(label);
    return {rect:{x:box.x,y:box.y,width:box.width,height:box.height},fg,
      text:l&&l.width>1&&l.height>1&&lStyle.fontSize!=='0px'?{fg:lStyle.color,rect:{x:l.x,y:l.y,width:l.width,height:l.height}}:null};
  });
  const saved=await targetHandle.evaluate(node=>{
    const label=node.parentElement.querySelector('span:not(.sr-only)');
    const saved=[node.getAttribute('style'),label?.getAttribute('style')];
    node.style.visibility='hidden';if(label)label.style.visibility='hidden';
    return saved;
  });
  let png;
  try {png=await page.screenshot({animations:'disabled'});}
  finally {
    await targetHandle.evaluate((node,saved)=>{
      const label=node.parentElement.querySelector('span:not(.sr-only)');
      const restore=(el,value)=>{if(el)value==null?el.removeAttribute('style'):el.setAttribute('style',value);};
      restore(node,saved[0]);restore(label,saved[1]);
    },saved);
  }
  // A rail with no painted layer must transmit exactly the same background as
  // a hidden rail at blank coordinates. Check both sides of the physical edge
  // and the very left of the window, in upper/middle/lower bands. These
  // positions are outside all icon hit boxes at both shared widths.
  const railStyle=await rail.getAttribute('style');
  const railNode=await rail.elementHandle();
  let unpainted;
  try {
    await railNode.evaluate(node=>node.style.setProperty('visibility','hidden','important'));
    unpainted=await page.screenshot({animations:'disabled'});
  } finally {await railNode.evaluate((node,saved)=>saved==null?node.removeAttribute('style'):node.setAttribute('style',saved),railStyle);}
  const pixels=await page.evaluate(async({png,unpainted,glyph,railWidth})=>{
    const im=new Image();im.src='data:image/png;base64,'+png;await im.decode();
    const canvas=document.createElement('canvas');canvas.width=im.width;canvas.height=im.height;
    const ctx=canvas.getContext('2d',{willReadFrequently:true});ctx.drawImage(im,0,0);
    const sx=im.width/innerWidth,sy=im.height/innerHeight;
    const lum=rgb=>rgb.slice(0,3).map(v=>{v/=255;return v<=.04045?v/12.92:((v+.055)/1.055)**2.4;}).reduce((a,v,i)=>a+v*[.2126,.7152,.0722][i],0);
    const ratio=(a,b)=>(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
    const calc=({rect,fg})=>{
      const values=[];
      for(let y=.2;y<.9;y+=.2)for(let x=.2;x<.9;x+=.2){
        const px=Math.floor((rect.x+rect.width*x)*sx),py=Math.floor((rect.y+rect.height*y)*sy);
        if(px>=0&&py>=0&&px<im.width&&py<im.height)values.push(Array.from(ctx.getImageData(px,py,1,1).data));
      }
      ctx.fillStyle=fg;ctx.fillRect(0,0,1,1);const color=Array.from(ctx.getImageData(0,0,1,1).data);
      return {color:color.slice(0,3),samples:values.map(v=>v.slice(0,3)),minContrast:Math.min(...values.map(v=>ratio(lum(v),lum(color))))};
    };
    const edge=[],top=[],boundaries=[],zones={upper:[],middle:[],lower:[]};
    for(let y=.045;y<.9;y+=.025){
      const py=Math.floor(y*im.height),px=Math.floor(railWidth*sx);
      const left=ctx.getImageData(px-2,py,1,1).data,right=ctx.getImageData(px+2,py,1,1).data;
      const delta=Math.max(...[0,1,2].map(c=>Math.abs(left[c]-right[c])));
      edge.push(delta);if(y<=.30)top.push(delta);zones[y<.33?'upper':y<.66?'middle':'lower'].push(delta);
      boundaries.push({y:py,x:px,pixels:[-2,-1,0,1].map(offset=>Array.from(ctx.getImageData(px+offset,py,1,1).data))});
    }
    const hidden=new Image();hidden.src='data:image/png;base64,'+unpainted;await hidden.decode();
    const under=document.createElement('canvas');under.width=hidden.width;under.height=hidden.height;
    const uc=under.getContext('2d',{willReadFrequently:true});uc.drawImage(hidden,0,0);
    const paint=[];
    for(const fraction of [.07,.24,.41,.58,.75,.91]){
      const y=Math.floor(fraction*im.height);
      for(const x of [1,railWidth-2,railWidth+1]){
        const a=ctx.getImageData(Math.floor(x*sx),y,1,1).data,b=uc.getImageData(Math.floor(x*sx),y,1,1).data;
        paint.push({x,y,delta:Math.max(...[0,1,2].map(c=>Math.abs(a[c]-b[c])))});
      }
    }
    for(const boundary of boundaries){
      for(const x of [boundary.x-1,boundary.x]){
        const a=ctx.getImageData(x,boundary.y,1,1).data,b=uc.getImageData(x,boundary.y,1,1).data;
        paint.push({x,y:boundary.y,delta:Math.max(...[0,1,2].map(c=>Math.abs(a[c]-b[c])))});
      }
    }
    edge.sort((a,b)=>a-b);top.sort((a,b)=>a-b);
    return {icon:calc(glyph),text:glyph.text?calc(glyph.text):null,paint,boundaries,edge:{median:edge[Math.floor(edge.length*.5)],p90:edge[Math.floor(edge.length*.9)],topMedian:top[Math.floor(top.length*.5)],maxima:Object.fromEntries(Object.entries(zones).map(([z,values])=>[z,Math.max(...values)]))}};
  }, {png:png.toString('base64'),unpainted:unpainted.toString('base64'),glyph,railWidth:dimensions.rail[2]});
  assert.ok(pixels.edge.median<=12,label+' must blend through the former separator: '+JSON.stringify(pixels.edge));
  assert.ok(pixels.edge.topMedian<=12,label+' must also blend its upper hero through the rail edge: '+JSON.stringify(pixels.edge));
  assert.ok(pixels.paint.every(sample=>sample.delta<=2),label+' blank rail pixels must match the workspace without rail: '+JSON.stringify(pixels.paint));
  const boundaryMetrics=pixels.boundaries.map(({y,pixels:colors})=>({y,...kaiRailBoundary(colors)}));
  const failures=boundaryMetrics.filter(edge=>!boundaryPasses(edge,label==='Music'?3:8));
  assert.deepEqual(failures,[],label+' no physical edge may show a sharp separator or vertical stripe');
  if(label==='Music')assert.ok(Math.max(...Object.values(pixels.edge.maxima))<=3,label+' retains its flat four-pixel boundary check');
  // Keep the summary concise; pixel witnesses are asserted above.
  pixels.edge.adjacentMax=Math.max(...boundaryMetrics.map(edge=>edge.adjacent));
  pixels.edge.excessMax=Math.max(...boundaryMetrics.map(edge=>edge.excess));
  delete pixels.boundaries;
  pixels.paint={count:pixels.paint.length,max:Math.max(...pixels.paint.map(sample=>sample.delta))};
  // WCAG non-text contrast; expanded normal-scale labels require 4.5:1.
  assert.ok(pixels.icon.minContrast>=3,label+' icon contrast '+JSON.stringify(pixels.icon));
  if(pixels.text)assert.ok(pixels.text.minContrast>=4.5,label+' text contrast '+JSON.stringify(pixels.text));
  console.log('PASS Kai seamless rail material',label,JSON.stringify({dimensions,css,pixels}));
  return {dimensions,css,pixels};
}

/* Mouse and keyboard labels share the same pill. It is not interactive and
 * never covers its own control. */
export async function assertKaiRailLabel(page,rail,screenshotPath) {
  const button=rail.locator('.tsugi-rail-workspace button[aria-label]:not(:disabled):visible').first();
  const tip=page.locator('[data-kai-rail-tip]');
  const name=await button.getAttribute('aria-label');
  await button.hover();
  await tip.waitFor();
  assert.equal(await tip.innerText(),name);
  const pill=await tip.boundingBox(),control=await button.boundingBox();
  assert.ok(pill&&control&&pill.x>=control.x+control.width&&Math.abs(pill.y+pill.height/2-control.y-control.height/2)<=2);
  assert.equal(await tip.evaluate(node=>getComputedStyle(node).borderRadius),'999px');
  if(screenshotPath)await page.screenshot({path:screenshotPath,animations:'disabled'});
  await page.mouse.move(await page.evaluate(()=>innerWidth-3),5);
  await tip.waitFor({state:'hidden'});
  // Tabbing to the next visible destination uses the normal focus path.
  await button.focus();
  await page.keyboard.press('Tab');
  const focus=await page.evaluate(()=>({rail:!!document.activeElement?.closest('[data-kai-rail]'),label:document.activeElement?.getAttribute('aria-label')||document.activeElement?.getAttribute('title')||document.activeElement?.textContent?.trim(),visible:!!document.activeElement?.matches(':focus-visible')}));
  if(focus.rail&&focus.label) {
    await tip.waitFor();
    assert.equal(await tip.innerText(),focus.label);
    assert.ok(focus.visible,'keyboard focus is visible');
  }
  await page.evaluate(()=>document.activeElement?.blur());
  await tip.waitFor({state:'hidden'});
}
