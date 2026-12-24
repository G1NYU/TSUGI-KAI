import type { MatrixSignal } from './pixel-patterns';
import { listenSpectrum } from './listen-signal';
import { DEFAULT_ART_VISUAL_COLORS } from './art-visual-palette';
import { SPECTRUM_SHAPES, isSpectrumShape, paintSpectrumShape, smoothPath, usesMeasuredSpectrum } from './spectrum-shapes';
import { visualInk } from './visual-ink';

export const ART_VISUAL_MODES = ['ribbon','spectrum-blocks','flow','pulse-field',...SPECTRUM_SHAPES] as const;
export type ArtVisualMode = typeof ART_VISUAL_MODES[number];
export const isArtVisualMode = (mode: unknown): mode is ArtVisualMode => ART_VISUAL_MODES.some(value => value === mode);
const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;

/** Geometry only: native meters contribute chronological RMS, not synthetic
 * FFT or stereo channels. For browser audio, local PCM contributes an envelope;
 * spectral designs use measured logarithmic frequency bands. */
export function visualEnvelope(mode: ArtVisualMode, signal: MatrixSignal, count: number): number[] {
  const size = Math.max(2, Math.min(160, Math.floor(count) || 2));
  if (unit(signal.level) <= .012) return Array<number>(size).fill(0);
  let samples: ArrayLike<number> = signal.history;
  if (usesMeasuredSpectrum(mode) && signal.bins?.length && (signal.sampleRate ?? 0) > 160) {
    samples = listenSpectrum(signal.bins, signal.sampleRate ?? 0, signal.level).bands;
  } else if (signal.pcm?.length) {
    const pcm = signal.pcm;
    return Array.from({length:size}, (_,i) => {
      const start = Math.floor(i * pcm.length / size);
      const end = Math.min(pcm.length, Math.max(start + 1, Math.floor((i + 1) * pcm.length / size)));
      let peak = 0;
      for(let j=start;j<end;j++) peak = Math.max(peak, Math.abs(pcm[j] - 128));
      return unit(peak / 128);
    });
  }
  return Array.from({length:size},(_,i) => {
    if (!samples.length) return 0;
    const at = i / (size - 1) * (samples.length - 1);
    const lo = Math.floor(at), hi = Math.min(samples.length - 1, lo + 1);
    return unit(samples[lo] * (1 - (at-lo)) + samples[hi] * (at-lo));
  });
}

/** Inspired by the approved reference; independent implementation. Color
 * encodes horizontal position, and all animated height comes from real audio. */
export function paintArtVisual(ctx: CanvasRenderingContext2D, mode: ArtVisualMode, width: number, height: number, signal: MatrixSignal, colors?:readonly string[]) {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width<24 || height<16) return;
  if(isSpectrumShape(mode)){
    ctx.save();
    paintSpectrumShape(ctx,mode,width,height,signal,count=>visualEnvelope(mode,signal,count),colors);
    ctx.restore();
    return;
  }
  const count = mode==='ribbon'||mode==='flow' ? 64 : Math.max(16,Math.min(120,Math.floor(width/8)));
  const values=visualEnvelope(mode,signal,count);
  const x0=width*.025, span=width*.95, center=height*.5, amplitude=height*.44;
  ctx.save();
  ctx.strokeStyle=ctx.fillStyle=visualInk(ctx,width,colors?.length?colors:DEFAULT_ART_VISUAL_COLORS);
  ctx.lineWidth=1.2;
  if(mode==='ribbon' || mode==='flow') {
    // Smooth overlapping contours of a measured magnitude envelope. The
    // mirrored contour is an artistic representation, not separate channels.
    const edge=(i:number)=>Math.min(1,.35+i/4,.35+(count-1-i)/4);
    const points=(factor:number)=>values.map((v,i)=>({
      x:x0+span*i/(count-1),
      y:center-factor*Math.sqrt(v)*amplitude*edge(i),
    }));
    if(mode==='ribbon') {
      for(let layer=1;layer<=9;layer++) {
        const factor=layer/9;
        ctx.globalAlpha=.16+.64*factor;
        for(const side of [-1,1]) {
          ctx.beginPath();smoothPath(ctx,points(side*factor));ctx.stroke();
        }
      }
    } else {
      for(const [factor,alpha] of [[1,.28],[.68,.46],[.34,.72]]) {
        const upper=points(factor),lower=points(-factor).reverse();
        ctx.beginPath();smoothPath(ctx,upper);
        for(const point of lower) ctx.lineTo(point.x,point.y);
        ctx.closePath();ctx.globalAlpha=alpha;ctx.fill();
        ctx.globalAlpha=.65;ctx.beginPath();smoothPath(ctx,upper);ctx.stroke();
      }
    }
  } else {
    const step=span/count;
    values.forEach((value,i)=>{
      const x=x0+(i+.5)*step,extent=Math.sqrt(value)*amplitude;
      if(mode==='spectrum-blocks') {
        const rows=Math.max(1,Math.floor(amplitude/4)),lit=Math.min(rows,Math.round(extent/4));
        for(let row=0;row<Math.max(1,lit);row++) {
          ctx.globalAlpha=lit ? .35+.5*(1-row/rows) : .13;
          const bar=Math.max(1,step-1.6);
          ctx.fillRect(x-bar/2,center-2-row*4,bar,2.4);
          if(row>0)ctx.fillRect(x-bar/2,center+row*4,bar,2.4);
        }
      } else {
        const reach=Math.max(.6,extent);
        ctx.globalAlpha=value>.01 ? .25+.65*Math.sqrt(value) : .13;
        ctx.beginPath();ctx.moveTo(x,center-reach);ctx.lineTo(x+Math.max(1,step*.26),center);
        ctx.lineTo(x,center+reach);ctx.lineTo(x-Math.max(1,step*.26),center);
        ctx.closePath();ctx.fill();
      }
    });
  }
  ctx.restore();
}
