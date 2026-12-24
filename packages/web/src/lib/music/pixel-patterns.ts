import { listenSpectrum } from './listen-signal';

/** Audio-driven matrix shapes; a native level history is temporal, not FFT. */
export const REACTIVE_MATRIX_MODES = ['columns', 'rings', 'terrain', 'frequency', 'halo'] as const;
export type ReactiveMatrixMode = typeof REACTIVE_MATRIX_MODES[number];
export function isReactiveMatrix(mode: unknown): mode is ReactiveMatrixMode {
  return REACTIVE_MATRIX_MODES.some(value => value === mode);
}
const unit = (value: number) => Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
export type MatrixSignal = { level: number; bins?: Uint8Array | null; pcm?: Uint8Array | null; sampleRate?: number; history: Float32Array };
/** The only motion input is the measured amplitude or measured sample data.
 * No clock-driven oscillators or reconstructed native frequency bins. */
export function paintReactiveMatrix(ctx: Pick<CanvasRenderingContext2D, 'fillRect' | 'globalAlpha' | 'fillStyle' | 'save' | 'restore' | 'translate' | 'scale' | 'createRadialGradient'>,
  mode: ReactiveMatrixMode, width: number, height: number, signal: MatrixSignal, colors?: readonly string[]): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 24 || height < 24) return;
  const level = unit(signal.level);
  const active = level > .012;
  const sample = (position: number) => {
    const data = signal.bins?.length ? signal.bins : signal.history;
    if (!active || !data.length) return 0;
    const extent = signal.bins?.length ? .65 : 1;
    const index = Math.min(data.length - 1, Math.max(0, Math.floor(position * extent * data.length)));
    return unit(data[index] / (signal.bins?.length ? 255 : 1));
  };
  const dot = (x: number, y: number, size: number, alpha: number) => {
    if (x - size / 2 < 0 || y - size / 2 < 0 || x + size / 2 > width || y + size / 2 > height) return;
    ctx.globalAlpha = unit(alpha);
    ctx.fillRect(x - size / 2, y - size / 2, size, size);
  };
  if (mode === 'columns') {
    const count = Math.max(12, Math.min(100, Math.floor(width / 13)));
    const step = Math.min(9, height * .017);
    const bottom = height * .86;
    for (let x = 0; x < count; x++) {
      const p = x / (count - 1), value = sample(p);
      const filled = Math.round(Math.sqrt(value) * 14);
      const xpos = width * (.05 + .9 * p);
      for (let y = 0; y < 15; y++) {
        const lit = y < filled;
        dot(xpos, bottom - y * step, Math.min(4, step * .62), lit ? .24 + .48 * (1 - y / 15) : y === 0 ? .13 : .045);
      }
    }
  } else if (mode === 'rings') {
    const maxRadius = Math.min(width * .44, height * .43);
    for (let ring = 0; ring < 6; ring++) {
      const p = ring / 5;
      const radius = maxRadius * (.25 + .70 * p + (active ? level * .08 : 0));
      const count = Math.max(12, Math.min(110, Math.round(radius * .65)));
      const measured = sample(p);
      const alpha = active ? .12 + .52 * Math.sqrt(measured) : .065;
      for (let i = 0; i < count; i++) {
        const angle = 2 * Math.PI * i / count;
        dot(width / 2 + radius * Math.cos(angle), height * .48 + radius * Math.sin(angle), 2 + 2 * (active ? level : 0), alpha);
      }
    }
  } else if (mode === 'frequency') {
    const count = Math.max(12, Math.min(64, Math.floor(width / 18)));
    const span = width * .88, step = span / count;
    const barWidth = step * .64, bottom = height * .86;
    const nyquist = (signal.sampleRate ?? 0) / 2;
    const fft = signal.bins;
    const hasSpectrum = !!fft?.length && Number.isFinite(nyquist) && nyquist > 80;
    for (let x = 0; x < count; x++) {
      let value = 0;
      if (active && hasSpectrum && fft) {
        const high = Math.min(16000, nyquist), low = Math.min(35, high / 8);
        const start = Math.min(fft.length - 1, Math.floor(low * (high / low) ** (x / count) / nyquist * fft.length));
        const end = Math.min(fft.length, Math.max(start + 1, Math.ceil(low * (high / low) ** ((x + 1) / count) / nyquist * fft.length)));
        for (let i = start; i < end; i++) value = Math.max(value, fft[i] / 255);
      } else if (active && !hasSpectrum) {
        // Native RMS samples are time history, never frequency bands.
        value = unit(signal.history[Math.floor(x / (count - 1) * (signal.history.length - 1))]);
      }
      const barHeight = Math.max(1, Math.sqrt(value) * height * .31);
      ctx.globalAlpha = .12 + .58 * value;
      ctx.fillRect(width * .06 + x * step + (step - barWidth) / 2, bottom - barHeight, barWidth, barHeight);
    }
  } else if (mode === 'halo') {
    // A broad, feathered elliptical halo covers the entire player, even on
    // ultrawide screens. The normalized radial gradient avoids per-pixel blur
    // work, sharp ring outlines and clock-driven motion.
    const strength = active ? Math.sqrt(level) : 0;
    const accent = colors?.[0] ?? (typeof ctx.fillStyle === 'string' ? ctx.fillStyle : '#ceac80');
    const peak = (.70 + .24 * strength) / 1.55;
    ctx.save();
    ctx.translate(width / 2, height / 2);
    ctx.scale(width / 2, height / 2);
    const halo = ctx.createRadialGradient(0, 0, 0, 0, 0, 1.55);
    halo.addColorStop(0, 'transparent');
    halo.addColorStop(.08, 'transparent');
    if (colors && colors.length > 1) {
      halo.addColorStop(Math.max(.12, peak - .20), accent);
      halo.addColorStop(peak, colors[colors.length - 1]);
    } else halo.addColorStop(peak, accent);
    halo.addColorStop(1, 'transparent');
    ctx.fillStyle = halo;
    ctx.globalAlpha = .075 + .43 * strength;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
  } else {
    const count = Math.max(12, Math.min(96, Math.floor(width / 12)));
    for (let row = 0; row < 7; row++) {
      const depth = row / 6;
      for (let x = 0; x < count; x++) {
        const p = x / (count - 1);
        const value = sample(p);
        const span = .54 + .40 * depth;
        const lift = Math.sqrt(value) * height * .12 * (.35 + .65 * depth);
        const y = height * (.55 + .31 * depth) - lift;
        dot(width * (.5 + (p - .5) * span), y, 1.8 + depth * 2.2, active ? .12 + .44 * value * (.4 + .6 * depth) : .08);
      }
    }
  }
  ctx.globalAlpha = 1;
}

/** The transport's two wings are a real FFT spectrum or chronological RMS
 * history, separated by a quiet center for the physical playback glyphs. */
export function paintTransportSpectrum(ctx: Pick<CanvasRenderingContext2D,'fillRect'|'globalAlpha'>,
  width: number, height: number, signal: MatrixSignal): void {
  if (!Number.isFinite(width) || !Number.isFinite(height) || width < 24 || height < 16) return;
  const level = unit(signal.level);
  const local = !!signal.bins?.length && Number.isFinite(signal.sampleRate) && (signal.sampleRate ?? 0) > 160;
  const bands = local && signal.bins ? listenSpectrum(signal.bins, signal.sampleRate ?? 0, level).bands : signal.history;
  const columns = Math.max(12, Math.min(80, Math.floor(width / 9)));
  const gap = Math.min(width * .36, 216);
  const wing = (width - gap) / 2;
  const step = wing / Math.ceil(columns / 2);
  const rows = Math.max(3, Math.floor((height - 6) / 4));
  for (let x = 0; x < columns; x++) {
    const fraction = x / (columns - 1);
    // Each column is a measured frequency band (or measured time sample).
    // Only the geometry is stylized; no invented peaks or oscillators.
    const measured = bands.length ? unit(bands[Math.round(fraction * (bands.length - 1))]) : 0;
    const filled = level > .012 ? Math.round(Math.sqrt(measured) * rows) : 0;
    const left = x < Math.ceil(columns / 2);
    const at = left ? x : x - Math.ceil(columns / 2);
    const px = (left ? 0 : wing + gap) + at * step;
    const edge = Math.min(1, .2 + Math.min(fraction, 1 - fraction) * 5);
    for (let row = 0; row < Math.max(1,filled); row++) {
      ctx.globalAlpha = filled ? (.24 + .52 * (row + 1) / Math.max(1,filled)) * edge : .075 * edge;
      ctx.fillRect(px, height - 4 - row * 4, Math.max(1,step - 2), 2);
    }
  }
  ctx.globalAlpha = 1;
}

/** The classic ribbon retains its lower-stage placement; the same painter
 * centers it in the static picker so the full dot pattern is legible. */
export function paintDotWave(ctx: Pick<CanvasRenderingContext2D,'fillRect'|'globalAlpha'>,
  width:number,height:number,signal:MatrixSignal,preview=false) {
  const pos=height*(preview?.52:.82), amplitude=height*(preview?.37:.16);
  const cols=Math.max(32,Math.min(140,Math.floor(width/12)));
  const active=unit(signal.level)>.012;
  for(let x=0;x<cols;x++){
    const fraction=x/(cols-1), xpos=fraction*(width-18)+9;
    if(!active){ctx.globalAlpha=.12;ctx.fillRect(xpos,pos,3,3);continue;}
    const pcm=signal.pcm,history=signal.history;
    const value=pcm?.length?(pcm[Math.floor(fraction*(pcm.length-1))]-128)/128:history[Math.floor(fraction*(history.length-1))]??0;
    const dots=Math.ceil(unit(Math.abs(value))*13), offset=pcm?.length?value*amplitude*.75:0;
    const closest=Math.max(1,Math.min(4,amplitude/13*.76));
    for(let k=-dots;k<=dots;k++){
      ctx.globalAlpha=.17+.64*(1-Math.abs(k)/(dots+1));
      ctx.fillRect(xpos,pos+offset+k*amplitude/13,closest,closest);
    }
  }
  ctx.globalAlpha=1;
}
