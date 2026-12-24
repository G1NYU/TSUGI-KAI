import { describe, expect, it, vi } from 'vitest';
import { artworkHue, deriveArtworkAccent, artworkAccentVariables } from '../src/lib/music/artwork-accent';
import { PLAYER_PALETTES } from '../src/lib/music/player-theme';
import { paintReactiveMatrix, REACTIVE_MATRIX_MODES, isReactiveMatrix, type MatrixSignal, type ReactiveMatrixMode } from '../src/lib/music/pixel-patterns';
import { ART_VISUAL_MODES, paintArtVisual, visualEnvelope } from '../src/lib/music/art-visuals';
import { SPECTRUM_SHAPES, usesMeasuredSpectrum } from '../src/lib/music/spectrum-shapes';
import { visualInk } from '../src/lib/music/visual-ink';
import { mascotImageInfo, nativeMotionLevel, pcmMotionLevel, parsePlayerVisuals, parseSeekColor, parseTransportTheme, seekColorInk, MAX_MASCOT_BYTES, readPlayerVisuals, savePlayerVisuals, FROSTED_ROLLOUT_KEY, PLAYER_VISUALS_KEY } from '../src/lib/music/player-visuals';

describe('Music-only artwork accent', () => {
  const ratio = (a: string, b: string) => {
    const lum = (hex: string) => [0,2,4].map(i => parseInt(hex.slice(1+i,3+i),16)/255)
      .map(c => c <= .04045 ? c/12.92 : ((c+.055)/1.055)**2.4)
      .reduce((sum,c,i) => sum+c*[.2126,.7152,.0722][i],0);
    const x=lum(a),y=lum(b);
    return (Math.max(x,y)+.05)/(Math.min(x,y)+.05);
  };
  it('ignores neutral, transparent and malformed pixels', () => {
    expect(artworkHue(new Uint8ClampedArray([120,120,120,255,255,0,0,0]))).toBeNull();
    expect(artworkHue(new Uint8ClampedArray([255,0,0]))).toBeNull();
    expect(artworkHue(new Uint8ClampedArray(4100))).toBeNull();
  });
  it('selects the dominant hue without averaging complementary colours into grey', () => {
    const hue=artworkHue(new Uint8ClampedArray([220,40,50,255,230,50,40,255,30,190,40,255]));
    expect(hue !== null && (hue<15 || hue>345)).toBe(true);
  });
  it('uses a contrast-safe accent on every saved dark palette and a light palette', () => {
    const light={...PLAYER_PALETTES.sumi,canvas:'#FAFAFA',surface:'#F4F4F4',panel:'#EEEEEE'};
    for(const palette of [...Object.values(PLAYER_PALETTES),light]) {
      const before={...palette};
      for(let hue=0;hue<360;hue+=15) {
        const accent=deriveArtworkAccent(palette,hue);
        expect(accent).not.toBeNull();
        if(!accent)continue;
        for(const background of [palette.canvas,palette.surface,palette.panel])expect(ratio(accent.accent,background)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(accent.accent,accent.accentText)).toBeGreaterThanOrEqual(4.5);
      }
      expect(palette).toEqual(before);
    }
  });
  it('falls back for impossible/unknown palettes and returns only scoped variables', () => {
    expect(deriveArtworkAccent({...PLAYER_PALETTES.sumi,canvas:'#000000',panel:'#777777',surface:'#FFFFFF'},200)).toBeNull();
    expect(deriveArtworkAccent({...PLAYER_PALETTES.sumi,canvas:'transparent'},200)).toBeNull();
    expect(deriveArtworkAccent(PLAYER_PALETTES.sumi,null)).toBeNull();
    expect(artworkAccentVariables(null)).toEqual({});
    expect(Object.keys(artworkAccentVariables({accent:'#AABBCC',accentText:'#101214'})).sort()).toEqual(['--brand','--tsugi-accent','--tsugi-on-accent','--tsugi-row-active']);
  });
});

describe('measured music visuals', () => {
  it('defaults to Kinetic Soundwave with measured motion and preserves explicit choices', () => {
    expect(parsePlayerVisuals(null)).toEqual({seekMotion:true,seekTheme:'kinetic-soundwave',mascot:'off'});
    expect(parsePlayerVisuals({seekMotion:true,mascot:'builtin'})).toEqual({seekMotion:true,seekTheme:'kinetic-soundwave',mascot:'builtin'});
    expect(parsePlayerVisuals({seekMotion:false,mascot:'custom'})).toEqual({seekMotion:false,seekTheme:'kinetic-soundwave',mascot:'custom'});
    expect(parsePlayerVisuals({seekMotion:'false',mascot:'remote'})).toEqual({seekMotion:false,seekTheme:'kinetic-soundwave',mascot:'off'});
    for(const theme of ['pixel','wave','wave-line','regular','dots','ferric','glass','splice','kinetic-soundwave','heatmap-energy-ribbon','frosted'])expect(parsePlayerVisuals({seekTheme:theme}).seekTheme).toBe(theme);
    expect(parsePlayerVisuals({seekTheme:'phantom',seekMotion:false,seekColor:'#Aa22FF',transportTheme:'inkline',mascot:'builtin'})).toEqual({
      seekTheme:'wave-line',seekMotion:false,seekColor:'#aa22ff',transportTheme:'inkline',mascot:'builtin',
    });
    expect(parsePlayerVisuals({seekTheme:'url(https://example.test/)'}).seekTheme).toBe('kinetic-soundwave');
    expect(parsePlayerVisuals({seekColor:'#Aa22FF'}).seekColor).toBe('#aa22ff');
    for (const invalid of ['#fff', '#11223344', '#abcdef ', '#112233\n', 'rgb(0,0,0)', 'var(--tsugi-accent)', 'url(https://example.test/)', [], null]) {
      expect(parseSeekColor(invalid)).toBeUndefined();
      expect(parsePlayerVisuals({seekColor:invalid})).not.toHaveProperty('seekColor');
    }
    expect(seekColorInk('#000000')).toBe('#ffffff');
    expect(seekColorInk('#ffffff')).toBe('#000000');
    expect(seekColorInk('#757575')).toBe('#ffffff');
    expect(seekColorInk('#767676')).toBe('#000000');
  });

  it('keeps transport themes independent from saved seek styles and ignores unknown values', () => {
    for (const transportTheme of ['classic', 'trace', 'mercury', 'keys', 'halo', 'split', 'rocker', 'clutch', 'float', 'prism', 'inkline', 'frosted']) {
      expect(parseTransportTheme(transportTheme)).toBe(transportTheme);
      expect(parsePlayerVisuals({ transportTheme, seekTheme: 'splice', seekColor: '#22AACD' })).toMatchObject({
        transportTheme, seekTheme: 'splice', seekColor: '#22aacd',
      });
    }
    for (const invalid of [undefined, 'Mercury', 'url(https://example.test/)', '__proto__', null, ['keys']]) {
      expect(parseTransportTheme(invalid)).toBe('inkline');
      expect(parsePlayerVisuals({ transportTheme: invalid })).not.toHaveProperty('transportTheme');
    }
  });

  it('preserves independent Frosted Glass preferences and rejects unknown materials', () => {
    expect(parsePlayerVisuals({surfaceTheme:'frosted',volumeTheme:'frosted',transportTheme:'frosted',seekTheme:'frosted'}))
      .toEqual({surfaceTheme:'frosted',volumeTheme:'frosted',transportTheme:'frosted',seekTheme:'frosted',seekMotion:true,mascot:'off'});
    expect(parsePlayerVisuals({surfaceTheme:'untrusted',volumeTheme:'standard',seekTheme:'regular'}))
      .toEqual({seekTheme:'regular',seekMotion:true,mascot:'off'});
  });

  it('enables Frosted Glass exactly once for clean and existing profiles, preserving later choices', () => {
    for(const raw of [null,{transportTheme:'classic',seekTheme:'splice',seekColor:'#22aacc',seekMotion:false,mascot:'builtin'}]){
      const values=new Map<string,string>();
      vi.stubGlobal('localStorage',{
        getItem:(key:string)=>values.get(key)??null,
        setItem:(key:string,value:string)=>values.set(key,value),
        removeItem:(key:string)=>values.delete(key),
      });
      try{
        if(raw) values.set(PLAYER_VISUALS_KEY,JSON.stringify(raw));
        values.set('unrelated','kept');
        const prefs=readPlayerVisuals();
        expect(prefs).toMatchObject({surfaceTheme:'frosted',volumeTheme:'frosted',transportTheme:'frosted',seekTheme:'frosted',seekMotion:raw?false:true,mascot:raw?'builtin':'off'});
        expect(prefs.seekColor).toBeUndefined();
        expect(values.get(FROSTED_ROLLOUT_KEY)).toBe('true');
        expect(values.get('unrelated')).toBe('kept');
        expect(savePlayerVisuals({...prefs,surfaceTheme:undefined,volumeTheme:undefined,transportTheme:'classic',seekTheme:'regular'})).toBe(true);
        expect(readPlayerVisuals()).toMatchObject({transportTheme:'classic',seekTheme:'regular',mascot:raw?'builtin':'off'});
        expect(readPlayerVisuals().surfaceTheme).toBeUndefined();
        expect(readPlayerVisuals().volumeTheme).toBeUndefined();
      }finally{vi.unstubAllGlobals();}
    }
  });

  it('does not mark a rollout complete if preference storage rejects the write', () => {
    const values=new Map<string,string>();
    vi.stubGlobal('localStorage',{
      getItem:(key:string)=>values.get(key)??null,
      setItem:(key:string,value:string)=>{if(key===PLAYER_VISUALS_KEY)throw new Error('storage blocked');else values.set(key,value);},
      removeItem:(key:string)=>values.delete(key),
    });
    try{
      expect(readPlayerVisuals().surfaceTheme).toBe('frosted');
      expect(values.has(FROSTED_ROLLOUT_KEY)).toBe(false);
      expect(savePlayerVisuals(readPlayerVisuals())).toBe(false);
    }finally{vi.unstubAllGlobals();}
  });
  it('rejects stale, future and malformed native samples and bounds valid RMS', () => {
    expect(nativeMotionLevel({level:.8,at:100},749)).toBe(.8);
    expect(nativeMotionLevel({level:.8,at:100},750)).toBe(0);
    expect(nativeMotionLevel({level:.8,at:100},99)).toBe(0);
    expect(nativeMotionLevel({level:NaN,at:100},100)).toBe(0);
    expect(nativeMotionLevel({level:4,at:100},100)).toBe(1);
    expect(nativeMotionLevel({level:-1,at:100},100)).toBe(0);
    expect(nativeMotionLevel(null,100)).toBe(0);
  });
  it('measures actual PCM RMS; silence cannot invent motion', () => {
    expect(pcmMotionLevel(new Uint8Array(16).fill(128))).toBe(0);
    expect(pcmMotionLevel(Uint8Array.of(64,192,64,192))).toBe(.5);
    expect(pcmMotionLevel(Uint8Array.of(0,128))).toBeCloseTo(Math.SQRT1_2);
    expect(pcmMotionLevel(new Uint8Array())).toBe(0);
  });
});

describe('bounded mascot raster headers', () => {
  const png = Uint8Array.from(Buffer.from('iVBORw0KGgoAAAANSUhEUgAAABAAAAAYCAIAAAB8wupbAAAAHUlEQVR4nGOsqF3FQApgIkn1qIZRDaMaRjWQrAEA4jkBz8UryC4AAAAASUVORK5CYII=','base64'));
  const gif = Uint8Array.from(Buffer.from('R0lGODlhDAAMAIEAAHZcqAAAAAAAAAAAACH/C05FVFNDQVBFMi4wAwEAAAAh+QQACgAAACwAAAAADAAMAAAIFgABCBxIsKDBgwgTKlzIsKHDhxARBgQAIfkEAQoAAQAsAAAAAAwADACBeMa8AAAAAAAAAAAACBYAAQgcSLCgwYMIEypcyLChw4cQEQYEADs=','base64'));
  it('recognizes PNG and GIF dimensions from bytes rather than the file name', () => {
    expect(mascotImageInfo(png)).toEqual({type:'image/png',width:16,height:24});
    expect(mascotImageInfo(gif)).toEqual({type:'image/gif',width:12,height:12});
  });
  it('recognizes extended and lossless WebP dimensions with bounded chunks', () => {
    const webp = new Uint8Array(30);
    webp.set(Buffer.from('RIFF'),0); webp.set(Buffer.from('WEBPVP8X'),8);
    const view = new DataView(webp.buffer);
    view.setUint32(4,22,true);view.setUint32(16,10,true);webp[24]=31;webp[27]=47;
    expect(mascotImageInfo(webp)).toEqual({type:'image/webp',width:32,height:48});
    webp.set(Buffer.from('VP8L'),12);view.setUint32(16,10,true);webp[20]=47;
    view.setUint32(21, (47<<14)|31,true);
    expect(mascotImageInfo(webp)).toEqual({type:'image/webp',width:32,height:48});
    view.setUint32(4,99,true);
    expect(mascotImageInfo(webp)).toBeNull();
  });
  it('rejects oversized, zero-sized and spoofed images before decoding', () => {
    const huge = png.slice();new DataView(huge.buffer).setUint32(16,100000);
    expect(mascotImageInfo(huge)).toBeNull();
    const zero = gif.slice();zero[6]=zero[7]=0;
    expect(mascotImageInfo(zero)).toBeNull();
    expect(mascotImageInfo(new Uint8Array(MAX_MASCOT_BYTES+1))).toBeNull();
    expect(mascotImageInfo(Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'))).toBeNull();
    expect(mascotImageInfo(png.slice(0,20))).toBeNull();
  });
});


describe('activity-driven matrix patterns', () => {
  const history=Float32Array.from({length:84},(_,i)=>(i%12)/12);
  const bins=Uint8Array.from({length:1024},(_,i)=>(i*31)%256);
  const pcm=Uint8Array.from({length:2048},(_,i)=>128+Math.round(92*Math.sin(i/15)));
  const render=(mode:ReactiveMatrixMode,width:number,height:number,signal:MatrixSignal)=>{
    const dots:number[][]=[];
    const stops:Array<[number,string]>=[];
    let tx=0,ty=0,sx=1,sy=1,saved=false;
    const context={
      globalAlpha:1,fillStyle:'#ceac80' as string | CanvasGradient | CanvasPattern,
      save(){expect(saved).toBe(false);saved=true;},
      restore(){expect(saved).toBe(true);saved=false;tx=0;ty=0;sx=1;sy=1;this.globalAlpha=1;this.fillStyle='#ceac80';},
      translate(x:number,y:number){tx+=x*sx;ty+=y*sy;},
      scale(x:number,y:number){sx*=x;sy*=y;},
      createRadialGradient(x0:number,y0:number,r0:number,x1:number,y1:number,r1:number):CanvasGradient{
        expect([x0,y0,r0,x1,y1,r1]).toEqual([0,0,0,0,0,1.55]);
        return {addColorStop(offset:number,color:string){expect(offset>=0&&offset<=1).toBe(true);stops.push([offset,color]);}};
      },
      fillRect(x:number,y:number,w:number,h:number){
        x=x*sx+tx;y=y*sy+ty;w*=sx;h*=sy;
        expect(x>=0&&y>=0&&x+w<=width&&y+h<=height).toBe(true);
        expect(context.globalAlpha>=0&&context.globalAlpha<=1).toBe(true);
        dots.push([x,y,w,h,context.globalAlpha]);
      }
    };
    paintReactiveMatrix(context,mode,width,height,signal);
    expect(dots.length).toBeLessThanOrEqual(1500);
    expect(context.globalAlpha).toBe(1);
    expect(saved).toBe(false);
    expect(context.fillStyle).toBe('#ceac80');
    if(mode==='halo'){
      expect(dots).toHaveLength(1);
      expect(dots[0].slice(0,4)).toEqual([0,0,width,height]);
      expect(stops).toHaveLength(4);
      expect(stops.map(stop=>stop[0])).toEqual(stops.map(stop=>stop[0]).sort((a,b)=>a-b));
    }
    return {dots,stops};
  };
  it('uses only measured data, renders distinct local and native patterns, and remains bounded',()=>{
    for(const mode of REACTIVE_MATRIX_MODES){
      expect(isReactiveMatrix(mode)).toBe(true);
      for(const [width,height] of [[320,180],[720,480],[1440,900],[2560,1440],[24,24]]){
        const input={bins,pcm,sampleRate:48000,history};
        const idle=render(mode,width,height,{...input,level:0});
        expect(render(mode,width,height,{...input,level:NaN})).toEqual(idle);
        expect(render(mode,width,height,{level:0,bins:null,history})).toEqual(idle);
        const local=render(mode,width,height,{...input,level:.6});
        const native=render(mode,width,height,{level:.6,bins:null,history});
        expect(local).not.toEqual(idle);expect(native).not.toEqual(idle);
        if(mode==='halo')expect(local).toEqual(native);else expect(local).not.toEqual(native);
      }
    }
    expect(isReactiveMatrix('invalid')).toBe(false);
  });
  it('fills the entire stage with one feathered halo that expands with measured level',()=>{
    for(const [width,height] of [[320,180],[1440,900],[3440,1440]]){
      const quiet=render('halo',width,height,{level:0,history});
      const loud=render('halo',width,height,{level:1,history});
      expect(loud.stops[2][0]).toBeGreaterThan(quiet.stops[2][0]);
      expect(loud.dots[0][4]).toBeGreaterThan(quiet.dots[0][4]);
      expect(loud.dots[0].slice(0,4)).toEqual([0,0,width,height]);
    }
  });
  it('distinguishes actual spectral bands, signed PCM and native level history',()=>{
    const bass=new Uint8Array(1024),treble=new Uint8Array(1024);
    bass[4]=255;treble[410]=255;
    expect(render('frequency',720,480,{level:.5,history,bins:bass,sampleRate:48000})).not.toEqual(render('frequency',720,480,{level:.5,history,bins:treble,sampleRate:48000}));
    expect(render('frequency',720,480,{level:.5,history})).toEqual(render('frequency',720,480,{level:.5,history,bins:treble,sampleRate:0}));
    for(const mode of ART_VISUAL_MODES) {
      expect(visualEnvelope(mode,{level:0,history,pcm},32)).toEqual(Array(32).fill(0));
      expect(visualEnvelope(mode,{level:.5,history},32).every(value=>Number.isFinite(value)&&value>=0&&value<=1)).toBe(true);
      expect(visualEnvelope(mode,{level:.5,history},32)).not.toEqual(visualEnvelope(mode,{level:.5,history:new Float32Array(history.length)},32));
      expect(visualEnvelope(mode,{level:.5,history:new Float32Array(0)},32)).toEqual(Array(32).fill(0));
    }
    expect(visualEnvelope('ribbon',{level:.5,history,pcm},32)).not.toEqual(visualEnvelope('ribbon',{level:.5,history,pcm:new Uint8Array(pcm.length).fill(128)},32));
  });
});

const history=Float32Array.from([.01,.14,.23,.55,.92,.16,.12,.63,.36,.19,.04]);
const sample={level:.7,history};
function inspect(width:number,height:number){
  const paths:string[]=[];
  const strokes:unknown[]=[];
  const gradients:Array<{kind:string;stops:Array<[number,string]>}>=[];
  function gradient(kind:string){
    const stops:Array<[number,string]>=[];
    gradients.push({kind,stops});
    return {addColorStop(offset:number,color:string){stops.push([offset,color]);}};
  }
  function path(kind:string,values: number[]){
    expect(values.every(Number.isFinite)).toBe(true);
    paths.push(JSON.stringify([kind,...values]));
  }
  let saved=0;
  const context={
    strokeStyle:'#112233' as string | CanvasGradient,fillStyle:'#112233' as string | CanvasGradient,globalAlpha:1,
    createConicGradient(){return gradient('angular');},
    createLinearGradient(){return gradient('linear');},
    createRadialGradient(){return gradient('radial');},
    save(){saved++;},restore(){saved--;},
    translate(){},scale(){},
    beginPath(){paths.push('begin');},closePath(){paths.push('close');},
    moveTo(x:number,y:number){path('move',[x,y]);},
    lineTo(x:number,y:number){path('line',[x,y]);},
    quadraticCurveTo(...values:number[]){path('curve',values);},
    arc(...values:number[]){path('arc',values);},
    stroke(){strokes.push(this.strokeStyle);paths.push('stroke');},
    fill(rule:string){strokes.push(this.fillStyle);paths.push('fill:'+rule);},
    fillRect(x:number,y:number,w:number,h:number){
      expect(x>=-1&&y>=-1&&x+w<=width+1&&y+h<=height+1).toBe(true);
      strokes.push(this.fillStyle);path('rect',[x,y,w,h]);
    },
  };
  return {paths,strokes,gradients,ctx:context as unknown as CanvasRenderingContext2D,saved:()=>saved};
}
function render(mode:typeof SPECTRUM_SHAPES[number], width:number, height:number, signal:MatrixSignal, colors?:readonly string[]){
  const result=inspect(width,height);
  paintArtVisual(result.ctx,mode,width,height,signal,colors);
  expect(result.saved()).toBe(0);
  expect(result.paths.length).toBeLessThan(1800);
  return result;
}

describe('reference-led measured visualizer presets',()=>{
  it('paints twelve distinct, bounded geometries from live or native samples, and one deterministic quiet state',()=>{
    for(const [width,height] of [[176,88],[1440,108],[390,40]]){
      const drawings=SPECTRUM_SHAPES.map(mode=>{
        const active=render(mode,width,height,sample).paths;
        const quiet=render(mode,width,height,{level:0,history}).paths;
        expect(active).not.toEqual(quiet);
        expect(quiet).toEqual(render(mode,width,height,{level:NaN,history:new Float32Array(0)}).paths);
        return active.join(';');
      });
      expect(new Set(drawings).size).toBe(12);
    }
  });
  it('retains the sign of browser PCM, and uses measured spectral bands only on spectral shapes',()=>{
    const positive=new Uint8Array(512).fill(210),negative=new Uint8Array(512).fill(45);
    for(const mode of ['wave-smooth','wave-steps','wave-staircase','wave-pixels'] as const){
      expect(render(mode,400,100,{...sample,pcm:positive}).paths).not.toEqual(render(mode,400,100,{...sample,pcm:negative}).paths);
    }
    const bass=new Uint8Array(1024),treble=new Uint8Array(1024);
    bass[4]=255;treble[410]=255;
    for(const mode of SPECTRUM_SHAPES.filter(usesMeasuredSpectrum)){
      expect(render(mode,400,100,{...sample,bins:bass,sampleRate:48000}).paths)
        .not.toEqual(render(mode,400,100,{...sample,bins:treble,sampleRate:48000}).paths);
    }
  });
  it('paints exact custom solid and gradient colors on all twelve modes and closes angular seams',()=>{
    for(const mode of SPECTRUM_SHAPES){
      const solid=render(mode,440,88,sample,['#22AACC']);
      expect(new Set(solid.strokes)).toEqual(new Set(['#22AACC']));
      expect(solid.gradients).toHaveLength(0);
      const gradient=render(mode,440,88,sample,['#22AACC','#E15C42']);
      expect(gradient.gradients).toEqual([mode.startsWith('radial-')
        ?{kind:'angular',stops:[[0,'#22AACC'],[.5,'#E15C42'],[1,'#22AACC']]}
        :{kind:'linear',stops:[[0,'#22AACC'],[1,'#E15C42']]}]);
      expect(gradient.paths).toEqual(solid.paths);
    }
    const fallback=inspect(440,88);
    Object.defineProperty(fallback.ctx,'createConicGradient',{value:undefined});
    visualInk(fallback.ctx,440,['#22AACC','#E15C42'],[220,44]);
    expect(fallback.gradients[0].kind).toBe('linear');
  });
  it('applies both selected colors to the original broad halo without altering its geometry',()=>{
    const plain=inspect(440,88),custom=inspect(440,88);
    paintReactiveMatrix(plain.ctx,'halo',440,88,sample);
    paintReactiveMatrix(custom.ctx,'halo',440,88,sample,['#22AACC','#E15C42']);
    expect(custom.paths).toEqual(plain.paths);
    expect(custom.gradients[0].stops.map(([,color])=>color)).toEqual(['transparent','transparent','#22AACC','#E15C42','transparent']);
  });
});

describe('Listening mascot slots', () => {
  it('keeps the existing image slot and accepts three more without changing defaults', () => {
    for (const mascot of ['custom', 'custom-2', 'custom-3', 'custom-4', 'builtin']) {
      expect(parsePlayerVisuals({ mascot }).mascot).toBe(mascot);
    }
    expect(parsePlayerVisuals({ mascot: 'custom-5' }).mascot).toBe('off');
    expect(parsePlayerVisuals({ mascot: '__proto__' }).mascot).toBe('off');
  });
});
