import React from 'react';
import { isReactiveMatrix, paintDotWave, paintReactiveMatrix, paintTransportSpectrum } from '@/lib/music/pixel-patterns';
import { isArtVisualMode, paintArtVisual } from '@/lib/music/art-visuals';
import { visualInk } from '@/lib/music/visual-ink';
import { nativeMotionLevel, pcmMotionLevel } from '@/lib/music/player-visuals';

import type { MatrixMode } from '@/lib/music/player-layout';
export type { MatrixMode } from '@/lib/music/player-layout';

/** Local PCM waveform or a time history of measured native RMS levels.
 * The native envelope is not a fabricated spectrum or reconstructed PCM.
 * No reactive mode is synthesized for unsupported streams. */
export function PixelMatrix({ mode, accent, paused, analyser, nativeMeter, visualColors, placement = 'stage' }: {
  mode: Exclude<MatrixMode, 'off'>; accent: string; paused: boolean; analyser?: AnalyserNode | null;
  placement?: 'stage' | 'transport' | 'band';
  visualColors?:readonly string[];
  nativeMeter?: React.RefObject<{level:number;at:number} | null>;
}) {
  const ref = React.useRef<HTMLCanvasElement>(null);
  React.useEffect(() => {
    const canvas = ref.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    const reduced = window.matchMedia('(prefers-reduced-motion: reduce)');
    const bins = analyser ? new Uint8Array(analyser.frequencyBinCount) : null;
    const pcm = analyser ? new Uint8Array(analyser.fftSize) : null;
    const history = new Float32Array(84);
    let sampleAt = -1;
    let frame = 0, last = -Infinity, width = 0, height = 0;
    let ink: string | CanvasGradient = accent;
    const paint = (time: number) => {
      ctx.clearRect(0, 0, width, height);
      const moving = !paused && !reduced.matches;
      const local = !!(analyser && analyser.context.state === 'running');
      const sample = nativeMeter?.current;
      const now = performance.now();
      const valid = moving && sample != null && Number.isFinite(sample.level) && Number.isFinite(sample.at) && now >= sample.at && now - sample.at < 650;
      const nativeLevel = valid ? nativeMotionLevel(sample, now) : 0;
      if (valid && sample && sample.at !== sampleAt) {
        history.copyWithin(0, 1); history[history.length - 1] = nativeLevel; sampleAt = sample.at;
      }
      if (!valid && !local) history.fill(0);
      if (local && moving && bins && pcm && analyser) {
        analyser.getByteFrequencyData(bins);
        analyser.getByteTimeDomainData(pcm);
      } else { bins?.fill(0); pcm?.fill(128); }
      ctx.fillStyle = ink;
      if (mode === 'wave' || isReactiveMatrix(mode) || isArtVisualMode(mode)) {
        const level = !moving ? 0 : local && pcm ? pcmMotionLevel(pcm) : nativeLevel;
        const signal = {level, bins: local ? bins : null, pcm: local ? pcm : null,
          sampleRate: local ? analyser?.context.sampleRate : undefined, history};
        if (isArtVisualMode(mode)) paintArtVisual(ctx,mode,width,height,signal,visualColors);
        else if (mode === 'wave') paintDotWave(ctx,width,height,signal);
        else if (placement === 'transport' && mode === 'frequency') paintTransportSpectrum(ctx,width,height,signal);
        else paintReactiveMatrix(ctx, mode, width, height, signal,visualColors);
      } else {
        const immersive = mode === 'immersive';
        const step = Math.max(immersive ? 17 : 30, Math.ceil(Math.sqrt(width * height / 3000)));
        const columns = Math.ceil(width / step), rows = Math.ceil(height / step);
        const phase = moving ? time / 640 : 0;
        for (let x = 0; x < columns; x++) {
          const energy = local && bins ? bins[Math.min(bins.length - 1, Math.floor(x / columns * bins.length * .65))] / 255 : nativeLevel;
          for (let y = immersive ? 0 : Math.floor(rows * .72); y < rows; y++) {
            const nx = x / columns, ny = y / rows;
            const wave = .5 + .5 * Math.sin(nx * 13 + ny * 9 + phase + 1.5 * Math.sin(ny * 6 - phase * .72));
            // Retain a traveling field even with steady RMS/FFT samples.
            // Audio controls intensity; phase supplies visible spatial motion.
            const strength = Math.min(1, wave * wave * (.65 + energy * .75));
            ctx.globalAlpha = immersive ? .13 + .75 * strength : .045 + .17 * strength;
            const size = immersive ? 2 + 5 * strength : 2;
            const drift = immersive && moving ? 2.4 * Math.sin(phase + nx * 8 + ny * 5) : 0;
            ctx.fillRect(x * step + drift, y * step - drift, size, size);
          }
        }
      }
      ctx.globalAlpha = 1;
    };
    const loop = (time: number) => {
      if (time - last >= 1000 / 24) { paint(time); last = time; }
      frame = requestAnimationFrame(loop);
    };
    const sync = () => {
      cancelAnimationFrame(frame); frame = 0;
      if (document.hidden) return;
      if (paused || reduced.matches) paint(0);
      else { last = -Infinity; frame = requestAnimationFrame(loop); }
    };
    const resize = () => {
      const rect = canvas.getBoundingClientRect();
      width = Math.max(1, Math.round(rect.width)); height = Math.max(1, Math.round(rect.height));
      const dpr = Math.min(window.devicePixelRatio || 1, 1.5);
      canvas.width = Math.round(width * dpr); canvas.height = Math.round(height * dpr);
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      // The canvas transform changes only on a resize, not every audio frame.
      ink = visualColors?.length ? visualInk(ctx,width,visualColors,mode==='rings'?[width/2,height*.48]:undefined) : accent;
      paint(0);
    };
    const observer = new ResizeObserver(resize);
    observer.observe(canvas); resize(); sync();
    document.addEventListener('visibilitychange', sync); reduced.addEventListener('change', sync);
    return () => {
      cancelAnimationFrame(frame); observer.disconnect();
      document.removeEventListener('visibilitychange', sync); reduced.removeEventListener('change', sync);
    };
  }, [mode, accent, paused, analyser, nativeMeter, placement, visualColors]);
  return <canvas ref={ref} className={placement === 'transport' ? 'oto-transport-matrix' : placement === 'band' ? 'oto-art-visualizer' : 'tsugi-matrix'} data-ui="tsugi-pixel-matrix" data-mode={mode} data-placement={placement} aria-hidden="true" />;
}
