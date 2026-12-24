import assert from 'node:assert/strict';
import { join } from 'node:path';
import { assertMusicRailPlayerSeam } from './music-player-seam.mjs';

// Sample the actual painted dock, not just its declared backdrop-filter.
// The underlay is a test-only target below the production surface, with two
// broad color bands and fine stripes that a working frost layer must resolve
// differently. Crop out controls for the pixel measurements.
export async function assertPaintedFrost(page, player, label) {
  const selector='[data-mini-frost-probe]';
  const probe=page.locator(selector);
  const geometry=await player.evaluate(node=>{
    const b=node.getBoundingClientRect();
    const probe=document.createElement('div');
    probe.setAttribute('data-mini-frost-probe','');
    probe.style.cssText=`pointer-events:none;position:fixed;z-index:20;left:${b.left-30}px;top:${b.top-30}px;width:${b.width+60}px;height:${b.height+60}px;background:repeating-linear-gradient(90deg,transparent 0 3px,#fff 3px 6px),linear-gradient(var(--probe-direction,90deg),#ff3080 49.9%,#20bbee 50.1%);`;
    node.before(probe);
    return {x:Math.floor(b.left+b.width*.28),y:Math.ceil(b.top)+4,width:Math.floor(b.width*.44),height:4};
  });
  const controlSelector='.tsugi-oto .oto-mini-player[data-player-material="glass"]::before';
  const sample=async reversed=>{
    await probe.evaluate((node,flip)=>node.style.setProperty('--probe-direction',flip?'270deg':'90deg'),reversed);
    const png=await page.screenshot({clip:geometry,animations:'disabled',scale:'css'});
    return page.evaluate(async encoded=>{
      const img=new Image();
      img.src='data:image/png;base64,'+encoded;
      await img.decode();
      const canvas=document.createElement('canvas');
      canvas.width=img.width;
      canvas.height=img.height;
      const ctx=canvas.getContext('2d',{willReadFrequently:true});
      ctx.drawImage(img,0,0);
      const data=ctx.getImageData(0,0,img.width,img.height).data;
      const strip = Array.from({length:img.width},(_,x)=>{
        const channels=[0,0,0];
        for(let y=0;y<img.height;y++) for(let c=0;c<3;c++)
          channels[c]+=data[(y*img.width+x)*4+c]/img.height;
        return channels;
      });
      const mean=(a,b)=>a.reduce((total,x)=>total+b(x),0)/a.length;
      const left=strip.slice(0,24),right=strip.slice(-24);
      const hueBias=mean(left,p=>p[0]-p[2])-mean(right,p=>p[0]-p[2]);
      const edgeEnergy=left.slice(1).reduce((sum,p,i)=>sum+p.reduce((delta,v,c)=>delta+Math.abs(v-left[i][c]),0),0)/(3*(left.length-1));
      return {hueBias,edgeEnergy};
    },png.toString('base64'));
  };
  const samplePair=async()=>{
    // The mini-player also paints its own album art on top of the frost.
    // Reversing the probe's colors cancels that fixed foreground contribution.
    const forward=await sample(false);
    const reverse=await sample(true);
    return {
      colorResponse:(forward.hueBias-reverse.hueBias)/2,
      edgeEnergy:Math.max(forward.edgeEnergy,reverse.edgeEnergy),
    };
  };
  const sampleWithPaint=async declarations=>{
    const override=await page.addStyleTag({content:`${controlSelector}{${declarations}}`});
    try{return await samplePair();}finally{await override.evaluate(node=>node.remove());}
  };
  try {
    const painted=await samplePair();
    const unfiltered=await sampleWithPaint('backdrop-filter:none!important');
    const opaque=await sampleWithPaint('backdrop-filter:none!important;background:#202020!important');
    const measurements=JSON.stringify({painted,unfiltered,opaque});
    // The uniform fallback must not respond to the reversed colors.
    // Calibrate against the same dock without blur, not an absolute RGB cutoff.
    assert.ok(unfiltered.colorResponse>30 && Math.abs(opaque.colorResponse)<unfiltered.colorResponse*.15,
      label+': probe hue travels through the unfiltered surface, not the opaque control: '+measurements);
    assert.ok(painted.colorResponse>unfiltered.colorResponse*.5,
      label+': actual frost preserves at least half the broad hue signal: '+measurements);
    assert.ok(unfiltered.edgeEnergy>8 && painted.edgeEnergy<unfiltered.edgeEnergy*.25,
      label+': rendered frost filters fine edges, not just a tinted box: '+measurements);
    console.log('PASS: painted Music dock frost',label,{painted,unfiltered,opaque});
  }finally{await probe.evaluate(node=>node.remove());}
}

export async function verifyMusicMiniFrost({page,music,nav,screenshotDir}) {
  const player=music.getByRole('region',{name:'Music player',exact:true});
  const capture=async (name)=>{if(screenshotDir)await page.screenshot({path:join(screenshotDir,name+'.png'),animations:'disabled'});};
  const surface=()=>player.evaluate(node=>{
    const css=getComputedStyle(node),frost=getComputedStyle(node,'::before');
    const expand=getComputedStyle(node.querySelector('.oto-mini-expand'));
    // Convert resolved color(srgb … / alpha) to an 8-bit alpha channel
    // without coupling the test to computed serialization.
    const ctx=document.createElement('canvas').getContext('2d',{willReadFrequently:true});
    ctx.fillStyle=frost.backgroundColor;
    ctx.fillRect(0,0,1,1);
    return {alpha:ctx.getImageData(0,0,1,1).data[3]/255,
      backdrop:frost.backdropFilter,reflection:frost.backgroundImage,bg:css.backgroundColor,
      rootBlur:css.backdropFilter,expandBlur:expand.backdropFilter,
      expandBounds:node.querySelector('.oto-mini-expand').getBoundingClientRect().toJSON(),
      bounds:node.getBoundingClientRect().toJSON()};
  });
  const assertGlass=async(label)=>{
    const actual=await surface();
    assert.ok(actual.alpha>=.22 && actual.alpha<=.32 && actual.reflection.startsWith('linear-gradient'),
      label+': use the same legible transmissive frost with a soft reflection: '+JSON.stringify(actual));
    assert.match(actual.backdrop,/blur\(([1-9]\d+)px\)/,label+': frost samples surrounding pixels');
    assert.equal(actual.bg,'rgba(0, 0, 0, 0)',label+': no opaque box on the parent');
    assert.equal(actual.rootBlur,'none',label+': just one filter; do not capture the queue inside a filtered containing block');
    assert.equal(actual.expandBlur,'none',label+': no glass-on-glass on the Expand player control');
    assert.ok(actual.expandBounds.right<=actual.bounds.right-8 && actual.bounds.left>=0 && actual.bounds.right<=page.viewportSize().width+.5,
      label+': expand clearance and dock remain within the window');
    return actual;
  };
  const navTo=async(name,view)=>{
    await nav.getByRole('button',{name,exact:true}).click();
    assert.equal(await music.getAttribute('data-music-view'),view);
    await player.getByRole('button',{name:'Pause',exact:true}).waitFor();
  };
  const nativeLoads=()=>page.evaluate(()=>window.__readerFixture.nativeMessages.filter(msg=>msg.type==='music-audio-load').length);
  const session=await nativeLoads();
  const cdp=await page.context().newCDPSession(page);
  const preference=(transparency,colors)=>cdp.send('Emulation.setEmulatedMedia',{features:[
    {name:'prefers-reduced-motion',value:'reduce'},
    {name:'prefers-reduced-transparency',value:transparency},
    {name:'forced-colors',value:colors},
  ]});
  try {
    for(const width of [2048,440]) {
      await page.setViewportSize({width,height:width===2048?1124:850});
      await navTo('Discover','discover');
      await page.evaluate(()=>window.scrollTo(0,0));
      const actual=await assertGlass(`Discover, ${width}px`);
      await assertMusicRailPlayerSeam(page,'Frosted mini-player at '+width+'px');
      await capture('music-mini-frost-discover-'+width);
      const artwork=await player.evaluate(node=>{
        const bounds=node.getBoundingClientRect();
        const covers=[...node.closest('main').querySelectorAll('.tsugi-catalog-lane img')];
        const cover=covers.find(image=>{
          const rect=image.getBoundingClientRect();
          return image.complete && image.naturalWidth && rect.width>20 &&
            rect.left<bounds.right-20 && rect.right>bounds.left+20;
        });
        if(!cover)return false;
        window.scrollBy(0,cover.getBoundingClientRect().top-bounds.top-18);
        return true;
      });
      if(artwork)await capture('music-mini-frost-over-artwork-'+width);
      await page.evaluate(()=>window.scrollTo(0,0));
      await assertPaintedFrost(page,player,width+'px');

      await preference('reduce','none');
      assert.ok(await page.evaluate(()=>matchMedia('(prefers-reduced-transparency:reduce)').matches));
      const reduced=await surface();
      assert.equal(reduced.alpha,1);
      assert.equal(reduced.backdrop,'none');
      assert.equal(reduced.reflection,'none');
      assert.deepEqual(reduced.bounds,actual.bounds,'the accessibility fallback never changes the dock geometry');
      await capture('music-mini-frost-reduced-transparency-'+width);

      await preference('no-preference','active');
      assert.ok(await page.evaluate(()=>matchMedia('(forced-colors:active)').matches));
      const forced=await surface();
      assert.equal(forced.alpha,1);
      assert.equal(forced.backdrop,'none');
      assert.equal(forced.reflection,'none');
      await preference('no-preference','none');
    }
    await page.setViewportSize({width:2048,height:1124});
    for(const [name,view] of [['Listen','listen'],['Radio & Sets','ink'],['Anime Music','anime-music'],['Library','library']]){
      await navTo(name,view);
      await assertGlass(name);
      if(view==='listen'||view==='ink')await capture('music-mini-frost-'+view+'-2048');
    }
    const expand=player.getByRole('button',{name:'Expand player',exact:true});
    await expand.hover();
    await assertGlass('hovered expand');
    await expand.press('Tab');
    await expand.focus();
    assert.ok(await expand.evaluate(node=>node.matches(':focus-visible')));
    await expand.press('Enter');
    const full=music.getByRole('dialog',{name:'Now playing',exact:true});
    await full.waitFor();
    await page.keyboard.press('Escape');
    await full.waitFor({state:'hidden'});
    assert.ok(await expand.evaluate(node=>document.activeElement===node),'closing the player restores focus to the original action');
    await player.getByRole('button',{name:'Pause',exact:true}).click();
    await player.getByRole('button',{name:'Play',exact:true}).click();
    await player.getByRole('button',{name:'Pause',exact:true}).waitFor();
    assert.equal(await nativeLoads(),session,'same playback session through artwork and accessibility changes, navigation, full player and pause/resume');
  } finally {
    await cdp.send('Emulation.setEmulatedMedia',{features:[{name:'prefers-reduced-motion',value:'reduce'}]});
    await cdp.detach();
    await page.setViewportSize({width:1440,height:940});
  }
}
