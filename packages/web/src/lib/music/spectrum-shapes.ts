import { DEFAULT_ART_VISUAL_COLORS } from './art-visual-palette';
import { visualInk } from './visual-ink';
import type { MatrixSignal } from './pixel-patterns';

export const SPECTRUM_SHAPES = [
  'spectrum-smooth', 'spectrum-steps', 'spectrum-angular', 'wave-steps',
  'wave-smooth', 'wave-staircase', 'wave-pixels', 'spectrum-pixels',
  'radial-bars', 'radial-steps', 'radial-pixels', 'radial-fluid',
] as const;
export type SpectrumShape = typeof SPECTRUM_SHAPES[number];
export const isSpectrumShape = (mode: unknown): mode is SpectrumShape => SPECTRUM_SHAPES.some(value => value === mode);
export const usesMeasuredSpectrum = (mode: string) => mode === 'spectrum-blocks' || mode.startsWith('spectrum-') || mode.startsWith('radial-');
const defaults: Partial<Record<SpectrumShape, readonly string[]>> = {
  'spectrum-smooth': ['#9b95f4'],
  'wave-smooth': ['#ed7bc4', '#8476ec', '#ed7bc4'],
  'wave-staircase': ['#b778dc', '#54bde7'],
  'wave-pixels': ['#a889ef', '#df85d6', '#a889ef'],
  'spectrum-pixels': ['#53d4b0'],
  'radial-bars': ['#f889b2'],
  'radial-fluid': ['#e889cd', '#8982ef', '#70d7de', '#8982ef', '#e889cd'],
};
const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
const TAU = Math.PI * 2;
type Point = {x:number;y:number};

export function smoothPath(ctx: CanvasRenderingContext2D, points: readonly Point[]) {
  if (points.length < 2) return;
  ctx.moveTo(points[0].x, points[0].y);
  for (let i=1;i<points.length-1;i++) {
    const p=points[i], next=points[i+1];
    ctx.quadraticCurveTo(p.x, p.y, (p.x+next.x)/2, (p.y+next.y)/2);
  }
  const last=points[points.length-1];
  ctx.lineTo(last.x,last.y);
}

/** Preserve the sign of browser PCM. Native RMS has no sign, so it remains
 * chronological and is drawn as a one-sided or mirrored level envelope. */
function waveform(signal: MatrixSignal, count: number, history: readonly number[]) {
  if (unit(signal.level) <= .012) return Array<number>(count).fill(0);
  const pcm = signal.pcm;
  if (!pcm?.length) return history;
  return Array.from({length:count}, (_, index) => {
    const at=Math.min(pcm.length-1,Math.floor(index*pcm.length/count));
    return (pcm[at]-128)/128;
  });
}

/** Dimensions and operations are bounded by the fixed sample count. Every
 * changing coordinate comes from the existing local analyser or native RMS. */
export function paintSpectrumShape(ctx: CanvasRenderingContext2D, mode: SpectrumShape, width: number, height: number,
  signal: MatrixSignal, envelope: (count:number)=>number[], colors?: readonly string[]) {
  const hues = colors?.length ? colors : defaults[mode] ?? DEFAULT_ART_VISUAL_COLORS;
  const radial=mode.startsWith('radial-');
  const cx=width/2, cy=height/2;
  const accent=visualInk(ctx,width,hues,radial?[cx,cy]:undefined);
  ctx.strokeStyle=ctx.fillStyle=accent;
  ctx.lineWidth=Math.max(1,Math.min(2.2,height*.023));
  ctx.lineJoin='round';
  ctx.lineCap=mode==='wave-smooth' || mode==='spectrum-smooth' ? 'round' : 'butt';
  const active=unit(signal.level)>.012;
  const left=width*.045, span=width*.91, bottom=height*.91, mid=height*.49;
  if (radial) {
    const size=Math.min(width,height);
    const inner=size*.245, reach=size*.205;
    const count=Math.max(24,Math.min(mode==='radial-fluid'?64:48,Math.floor(size/2)));
    const values=envelope(count);
    const angle=(index:number)=>index/count*TAU-Math.PI/2;
    const point=(a:number,r:number)=>({x:cx+Math.cos(a)*r,y:cy+Math.sin(a)*r});
    if (mode==='radial-bars') {
      const strip=Math.min(4,TAU*inner/count*.7);
      ctx.lineWidth=Math.max(1,strip);
      for(let i=0;i<count;i++){
        const a=angle(i),p=point(a,inner),q=point(a,inner+Math.max(1,Math.sqrt(values[i])*reach));
        ctx.globalAlpha=active?.9:.2;
        ctx.beginPath();ctx.moveTo(p.x,p.y);ctx.lineTo(q.x,q.y);ctx.stroke();
      }
    } else if(mode==='radial-pixels') {
      const band=Math.max(3, Math.min(9, Math.round(size/12)));
      const step=reach/band, dot=Math.max(1,step*.54);
      for(let i=0;i<count;i++){
        const lit=Math.round(Math.sqrt(values[i])*band);
        for(let bandIndex=0;bandIndex<=lit;bandIndex++){
          const p=point(angle(i),inner+bandIndex*step);
          ctx.globalAlpha=active ? .45+.45*bandIndex/Math.max(1,lit) : .22;
          ctx.fillRect(p.x-dot/2,p.y-dot/2,dot,dot);
        }
      }
    } else {
      const radii=values.map(value=>inner+size*.033+Math.sqrt(value)*reach*(mode==='radial-fluid'?.82:1));
      const traceBoundary=()=>{
        ctx.beginPath();
        if(mode==='radial-fluid'){
          // Closing quadratic segments smooth the seam without a timed phase.
          const pts=radii.map((r,i)=>point(angle(i),r));
          const last=pts[pts.length-1], first=pts[0];
          ctx.moveTo((last.x+first.x)/2,(last.y+first.y)/2);
          pts.forEach((p,i)=>{
            const q=pts[(i+1)%count];ctx.quadraticCurveTo(p.x,p.y,(p.x+q.x)/2,(p.y+q.y)/2);
          });
        }else{
          radii.forEach((r,i)=>{
            const a=angle(i), begin=point(a,r);
            if(i===0)ctx.moveTo(begin.x,begin.y);else ctx.lineTo(begin.x,begin.y);
            ctx.arc(cx,cy,r,a,angle(i+1));
          });
        }
        ctx.closePath();
      };
      traceBoundary();
      ctx.moveTo(cx+inner,cy);ctx.arc(cx,cy,inner,0,TAU);
      ctx.globalAlpha=active?(mode==='radial-fluid'?.69:.36):.14;
      ctx.fill('evenodd');
      traceBoundary();
      ctx.globalAlpha=active?.92:.28;
      if(mode==='radial-fluid'&&active){ctx.shadowBlur=Math.min(14,size*.13);ctx.shadowColor=hues[Math.floor(hues.length/2)];}
      ctx.stroke();
    }
    return;
  }

  if(mode==='wave-pixels' || mode==='spectrum-pixels') {
    const centered=mode==='wave-pixels';
    const cols=Math.max(18,Math.min(72,Math.round(width/(centered?8:7))));
    const rowCount=Math.max(3,Math.min(22,Math.round(height/(centered?11:6))));
    const values=envelope(cols), sampled=centered?waveform(signal,cols,values):values;
    const stepX=span/cols, stepY=(centered?height*.32:height*.78)/rowCount;
    const dot=Math.max(1,Math.min(stepX,stepY)*.63);
    for(let i=0;i<cols;i++){
      const extent=Math.sqrt(values[i]);
      const rows=Math.round(extent*rowCount);
      const x=left+(i+.5)*stepX-dot/2;
      if(rows===0){
        ctx.globalAlpha=.16;ctx.fillRect(x,(centered?mid:bottom)-dot/2,dot,dot);continue;
      }
      const center=mid-(signal.pcm?.length?sampled[i]*height*.07:0);
      for(let row=centered?-rows:0;row<=(centered?rows:rows-1);row++){
        ctx.globalAlpha=.48+.42*(1-Math.abs(row)/(rows+1));
        ctx.fillRect(x,(centered?center:bottom)-row*stepY-dot/2,dot,dot);
      }
    }
    return;
  }

  const wave=mode.startsWith('wave-'), stepped=mode==='spectrum-steps'||mode==='wave-steps'||mode==='wave-staircase';
  const count=stepped?28:mode==='spectrum-angular'?25:62, envelopeValues=envelope(count);
  const values=wave?waveform(signal,count,envelopeValues):envelopeValues.map(value=>Math.sqrt(value));
  // With RMS, below-baseline staircase positions are an inverted magnitude
  // (not a fabricated sign). The stepped/smooth wave use the upper envelope.
  const baseline=wave?mid:bottom;
  const direction=mode==='wave-staircase'&&!signal.pcm?.length?-1:1;
  const scale=wave?height*(mode==='wave-staircase'?.42:.43):height*.78;
  const points=values.map((value,i)=>({x:left+span*i/(count-1),y:baseline-direction*value*scale}));
  const trace=()=>{
    ctx.beginPath();
    if(mode==='wave-smooth'||mode==='spectrum-smooth'){smoothPath(ctx,points);return;}
    ctx.moveTo(points[0].x,points[0].y);
    for(let i=1;i<points.length;i++){
      const p=points[i];
      if(stepped)ctx.lineTo(p.x,points[i-1].y);
      ctx.lineTo(p.x,p.y);
    }
  };
  if(!wave){
    trace();ctx.lineTo(left+span,bottom);ctx.lineTo(left,bottom);ctx.closePath();
    ctx.globalAlpha=active?.37:.12;ctx.fill();
  }
  trace();ctx.globalAlpha=active?.93:.25;ctx.stroke();
}
