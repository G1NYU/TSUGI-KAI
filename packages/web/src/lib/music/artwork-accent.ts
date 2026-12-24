import type { PlayerPalette } from './player-theme';

export type ArtworkAccent = Pick<PlayerPalette, 'accent' | 'accentText'>;

/** Sample a dominant, non-neutral hue from bounded RGBA pixels. Transparent,
 * nearly black/white and grey pixels carry no useful accent information. */
export function artworkHue(pixels: Uint8ClampedArray): number | null {
  if (!pixels.length || pixels.length % 4 !== 0 || pixels.length > 32 * 32 * 4) return null;
  const bins = Array.from({ length: 12 }, () => ({ weight: 0, x: 0, y: 0 }));
  for (let i = 0; i < pixels.length; i += 4) {
    const [r, g, b, alpha] = [pixels[i], pixels[i + 1], pixels[i + 2], pixels[i + 3]];
    const max = Math.max(r, g, b), min = Math.min(r, g, b), delta = max - min;
    if (alpha < 200 || delta < 24 || max < 40 || min > 220) continue;
    const hue = 60 * (max === r ? (g - b) / delta : max === g ? 2 + (b - r) / delta : 4 + (r - g) / delta);
    const radians = hue * Math.PI / 180;
    const bin = bins[(Math.round(hue / 30) + 12) % 12];
    const weight = delta * alpha / 255;
    bin.weight += weight;
    bin.x += weight * Math.cos(radians);
    bin.y += weight * Math.sin(radians);
  }
  const dominant = bins.reduce((best, bin) => bin.weight > best.weight ? bin : best);
  return dominant.weight ? (Math.atan2(dominant.y, dominant.x) * 180 / Math.PI + 360) % 360 : null;
}

function luminance(value: string): number | null {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  const rgb = /^rgb\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})\s*\)$/.exec(value);
  const channels = hex ? [0, 2, 4].map(i => parseInt(hex[1].slice(i, i + 2), 16)) : rgb ? rgb.slice(1).map(Number) : null;
  if (!channels || channels.some(n => n > 255)) return null;
  const linear = channels.map(v => { const n = v / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; });
  return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
}
const contrast = (a: number, b: number) => (Math.max(a, b) + .05) / (Math.min(a, b) + .05);

function hueColor(hue: number, light: number): string {
  const a = .42 * Math.min(light, 1 - light);
  const channel = (n: number) => {
    const k = (n + hue / 30) % 12;
    return Math.round(255 * (light - a * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  };
  return '#' + channel(0) + channel(8) + channel(4);
}

/** Keep all theme surfaces and text unchanged. Only adopt a muted artwork hue
 * when both accent text and ink on accent meet 4.5:1 on the actual palette. */
export function deriveArtworkAccent(palette: PlayerPalette, hue: number | null): ArtworkAccent | null {
  if (hue === null || !Number.isFinite(hue) || hue < 0 || hue >= 360) return null;
  const backgrounds = [palette.canvas, palette.surface, palette.panel].map(luminance);
  if (backgrounds.some(value => value === null)) return null;
  const preferred = (backgrounds[0] ?? 0) < .18 ? 72 : 32;
  const steps = Array.from({ length: 69 }, (_, i) => i + 18).sort((a, b) => Math.abs(a - preferred) - Math.abs(b - preferred));
  for (const step of steps) {
    const accent = hueColor(hue, step / 100);
    const light = luminance(accent);
    if (light === null || backgrounds.some(bg => contrast(bg!, light) < 4.5)) continue;
    const accentText = ['#101214', '#FFFFFF'].find(ink => contrast(luminance(ink)!, light) >= 4.5);
    if (accentText) return { accent, accentText };
  }
  return null;
}

/** Read the image already rendered by MusicArtwork. No fetch, URL rewrite,
 * native bridge here: an unreadable canvas simply keeps the theme. */
export function sampleArtworkHue(image: HTMLImageElement): number | null {
  if (!image.complete || !image.naturalWidth || !image.naturalHeight) return null;
  try {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 24;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(image, 0, 0, 24, 24);
    return artworkHue(ctx.getImageData(0, 0, 24, 24).data);
  } catch {
    return null;
  }
}

export function artworkAccentVariables(accent: ArtworkAccent | null) {
  return accent ? {
    '--tsugi-accent': accent.accent,
    '--tsugi-on-accent': accent.accentText,
    '--brand': accent.accent,
    '--tsugi-row-active': 'color-mix(in srgb, var(--tsugi-surface) 86%, ' + accent.accent + ')',
  } : {};
}
