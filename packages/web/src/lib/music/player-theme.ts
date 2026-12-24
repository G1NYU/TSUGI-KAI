import { storage } from '../storage';

export type PlayerPalette = {
  foreground: string;
  surface: string;
  canvas: string;
  panel: string;
  border: string;
  accent: string;
  accentText: string;
  muted: string;
};

/** Mocha uses official Catppuccin tokens; Matte deliberately uses neutral blacks. */
export const PLAYER_PALETTES = {
  sumi: {
    foreground: '#EFEEE8', surface: '#17191E', canvas: '#0C0D10',
    panel: '#202228', border: '#2B2D34', accent: '#F17960',
    accentText: '#0C0D10', muted: '#969AA5',
  },
  mocha: {
    foreground: '#CDD6F4', surface: '#181825', canvas: '#11111B',
    panel: '#1E1E2E', border: '#313244', accent: '#B4BEFE',
    accentText: '#11111B', muted: '#A6ADC8',
  },
  matte: {
    foreground: '#E8E8EB', surface: '#101114', canvas: '#08090B',
    panel: '#17181D', border: '#303136', accent: '#D5D5DC',
    accentText: '#101114', muted: '#A4A5B0',
  },
  'aio-dark': {
    foreground: '#E8EDF0', surface: '#101418', canvas: '#090D10',
    panel: '#181E22', border: '#343D42', accent: '#D5D5DC',
    accentText: '#0E1518', muted: '#9BAFB8',
  },
  nightfall: {
    foreground: '#EBE8F0', surface: '#14121A', canvas: '#0C0B10',
    panel: '#1C1923', border: '#3A3542', accent: '#C4B9D7',
    accentText: '#16121C', muted: '#AEA5BE',
  },
  carbon: {
    foreground: '#E0E6E8', surface: '#121516', canvas: '#0B0E0F',
    panel: '#1B2022', border: '#3A4447', accent: '#D5D5DC',
    accentText: '#0E1516', muted: '#9FADAF',
  },
  redwood: {
    foreground: '#F4E7DF', surface: '#2C1E1A', canvas: '#201411',
    panel: '#342421', border: '#54403A', accent: '#EFAB92',
    accentText: '#201411', muted: '#C2A098',
  },
  mulberry: {
    foreground: '#F4E6F0', surface: '#2B1B29', canvas: '#1D121C',
    panel: '#352333', border: '#533C50', accent: '#E4A1CC',
    accentText: '#1D121C', muted: '#C1A3BC',
  },
  // The retired Moss key keeps existing settings and backups on this preset.
  moss: {
    foreground: '#F3E6D0', surface: '#180D06', canvas: '#0B0500',
    panel: '#21140B', border: '#4B3020', accent: '#D6B784',
    accentText: '#0B0500', muted: '#BBA88F',
  },
  'deep-tide': {
    foreground: '#E7F1EC', surface: '#182B2C', canvas: '#102021',
    panel: '#213535', border: '#345153', accent: '#86D8CB',
    accentText: '#102021', muted: '#A2BCB9',
  },
  'blue-hour': {
    foreground: '#E9EDF7', surface: '#202943', canvas: '#151D33',
    panel: '#25304A', border: '#3F4C69', accent: '#A4B8F4',
    accentText: '#151D33', muted: '#AAB7D5',
  },
  // Keep the former Custard/Dune ID so saved preferences and backups select Dead black.
  dune: {
    foreground: '#F5F5F5', surface: '#0A0A0A', canvas: '#000000',
    panel: '#151515', border: '#2A2A2A', accent: '#FFFFFF',
    accentText: '#000000', muted: '#A0A0A0',
  },
} satisfies Record<string, PlayerPalette>;

export type PlayerThemeId = keyof typeof PLAYER_PALETTES;

/** Keep the existing key: migrating it would reset current users' choices. */
const KEY = 'aiokai-desktop-player-theme-v1';
export const DEFAULT_PLAYER_THEME: PlayerThemeId = 'sumi';

export function isPlayerTheme(value: unknown): value is PlayerThemeId {
  return typeof value === 'string' &&
    Object.prototype.hasOwnProperty.call(PLAYER_PALETTES, value);
}

export function readPlayerTheme(): PlayerThemeId {
  try {
    const value = storage.get<unknown>(KEY);
    return isPlayerTheme(value) ? value : DEFAULT_PLAYER_THEME;
  } catch {
    return DEFAULT_PLAYER_THEME;
  }
}

export function savePlayerTheme(theme: PlayerThemeId): void {
  if (!isPlayerTheme(theme)) return;
  try { storage.set(KEY, theme); storage.set('tsugi-global-import-colors-v1', false); } catch { /* Device storage may be blocked. */ }
}

/** Accent and canvas are independent saved preferences. Presets are deliberately
 *  constrained to validated, opaque hex colors and contrast-adjusted ink. */
export const PLAYER_ACCENTS = {
  coral: '#F17960',
  'soft-red': '#C44B51',
  blue: '#4169E1',
  lavender: '#B4BEFE',
  amber: '#E4BA87',
  rose: '#E9A0A8',
  // Keep the Apricot ID so existing profiles and backups select White.
  apricot: '#FFFFFF',
  citrus: '#F0D36E',
  // Keep the old Lime ID so saved preferences and backups select Emerald.
  chartreuse: '#0F7657',
  mint: '#7CDEB5',
  cyan: '#77D8EA',
  iris: '#B395FB',
  crimson: '#AE1627',
  graphite: '#28292E',
  smoke: '#44454A',
} as const;
export type PlayerAccentPresetId = keyof typeof PLAYER_ACCENTS;
export type PlayerAccentId = PlayerAccentPresetId | `#${string}`;
const ACCENT_KEY = 'tsugi-global-accent-v1';
export function isPlayerAccent(value: unknown): value is PlayerAccentPresetId {
  return typeof value === 'string' && Object.prototype.hasOwnProperty.call(PLAYER_ACCENTS, value);
}
/** Silver was retired. Keep old preferences files importable without
 * treating it as a new red selection or writing over the saved value on read. */
export function portablePlayerAccent(value: unknown): PlayerAccentId | undefined {
  if(value === 'silver') return 'coral';
  if(isPlayerAccent(value)) return value;
  if(typeof value==='string' && /^#[0-9a-f]{6}$/i.test(value)) return value.toUpperCase() as `#${string}`;
  return undefined;
}
export function readPlayerAccent(): PlayerAccentId {
  try {
    const value = storage.get<unknown>(ACCENT_KEY);
    return portablePlayerAccent(value) ?? 'coral';
  } catch { return 'coral'; }
}
export function savePlayerAccent(value: PlayerAccentId): void {
  const validated=portablePlayerAccent(value);
  if (validated) storage.set(ACCENT_KEY, validated);
}
/** Presets and custom opaque HEX colors share a single portable preference. */
export function playerAccentColor(id: PlayerAccentId): string {
  const validated=portablePlayerAccent(id) ?? 'coral';
  return isPlayerAccent(validated) ? PLAYER_ACCENTS[validated] : validated;
}
function luminance(value: string): number | undefined {
  const hex = /^#([0-9a-f]{6})$/i.exec(value);
  const rgb = /^rgb\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})\s*\)$/.exec(value);
  const channels = hex ? [0,2,4].map(i => parseInt(hex[1].slice(i,i+2),16)) : rgb ? rgb.slice(1).map(Number) : null;
  if (!channels || channels.some(n => n > 255)) return undefined;
  const linear = channels.map(v => { const n = v / 255; return n <= .04045 ? n / 12.92 : ((n + .055) / 1.055) ** 2.4; });
  return linear[0] * .2126 + linear[1] * .7152 + linear[2] * .0722;
}
function contrast(a: number, b: number) {
  return (Math.max(a, b) + .05) / (Math.min(a, b) + .05);
}

function graphiteForeground(palette: PlayerPalette) {
  const backgrounds = [palette.canvas, palette.surface, palette.panel].map(color => luminance(color) ?? 0);
  const readable = (color: string) => {
    const light = luminance(color) ?? 0;
    return backgrounds.every(background => contrast(background, light) >= 4.5);
  };
  if (readable(PLAYER_ACCENTS.graphite)) return PLAYER_ACCENTS.graphite;
  // Preserve a cool silver hue on dark surfaces rather than falling back to pale theme text.
  for (let red = 41; red <= 182; red++) {
    const tone = '#' + [red, red + 1, red + 6].map(channel => channel.toString(16).padStart(2, '0')).join('');
    if (readable(tone)) return tone;
  }
  return palette.foreground;
}

function crimsonForeground(palette: PlayerPalette) {
  const backgrounds = [palette.canvas, palette.surface, palette.panel].map(color => luminance(color) ?? 0);
  const readable = (color: string) => {
    const light = luminance(color) ?? 0;
    return backgrounds.every(background => contrast(background, light) >= 4.5);
  };
  if (readable(PLAYER_ACCENTS.crimson)) return PLAYER_ACCENTS.crimson;
  // Lift only as far as legibility requires. Keep blue below green to
  // preserve a saturated red rather than the old magenta-pink cast.
  for (let green = 50; green <= 164; green++) {
    const tone = '#ff' + [green, green - 6].map(channel => channel.toString(16).padStart(2, '0')).join('');
    if (readable(tone)) return tone;
  }
  return palette.foreground;
}

/** Paint is exact for swatches and fills. On a dark canvas, tint text and
 * small controls only as much as the three built-in surfaces require. */
function tintedForeground(palette: PlayerPalette, id: 'blue' | 'soft-red' | 'chartreuse' | 'smoke') {
  const backgrounds = [palette.canvas, palette.surface, palette.panel].map(color => luminance(color) ?? 0);
  const readable = (color: string) => backgrounds.every(bg => contrast(bg, luminance(color) ?? 0) >= 4.5);
  const candidate = PLAYER_ACCENTS[id];
  if (readable(candidate)) return candidate;
  if (backgrounds.some(bg => bg > .18)) return palette.foreground;
  const channels = [1,3,5].map(at => Number.parseInt(candidate.slice(at, at + 2), 16));
  for (let step = 1; step <= 60; step++) {
    const tint = '#' + channels.map(channel => Math.round(channel + (255 - channel) * step / 100).toString(16).padStart(2, '0')).join('');
    if (readable(tint)) return tint;
  }
  return palette.foreground;
}

export function accentInk(color: string) {
  return contrast(luminance(color) ?? 0, 0) >= 4.5 ? '#000000' : '#FFFFFF';
}

function customAccentForeground(palette: PlayerPalette, color: string) {
  const backgrounds=[palette.canvas,palette.surface,palette.panel].map(luminance);
  if(backgrounds.some(value=>value===undefined)) return palette.foreground;
  const readable=(value:string)=>backgrounds.every(bg=>contrast(bg!,luminance(value)??0)>=4.5);
  if(readable(color))return color;
  const channels=[1,3,5].map(at=>parseInt(color.slice(at,at+2),16));
  for(let step=1;step<=100;step++){
    for(const target of [0,255]){
      const tint='#'+channels.map(c=>Math.round(c+(target-c)*step/100).toString(16).padStart(2,'0')).join('');
      if(readable(tint))return tint;
    }
  }
  return palette.foreground;
}

export function withPlayerAccent(palette: PlayerPalette, id: PlayerAccentId): PlayerPalette {
  if(!isPlayerAccent(id)) {
    const accent=customAccentForeground(palette,playerAccentColor(id));
    return {...palette,accent,accentText:accentInk(accent)};
  }
  const canvas = luminance(palette.canvas) ?? 0;
  const candidate = PLAYER_ACCENTS[id];
  const light = luminance(candidate) ?? 1;
  const ratio = contrast(canvas, light);
  const readableAcrossLightSurfaces = (ink: number) => [palette.canvas, palette.surface, palette.panel]
    .every(color => contrast(luminance(color) ?? 0, ink) >= 4.5);
  // Imported light layouts must remain readable. Fall back to the derived
  // contrasting text rather than painting a pale control on a pale canvas.
  const accent = id === 'graphite' ? graphiteForeground(palette) : id === 'crimson' ? crimsonForeground(palette)
    : id === 'blue' || id === 'soft-red' || id === 'chartreuse' || id === 'smoke' ? tintedForeground(palette, id)
    : canvas > .5 && !readableAcrossLightSurfaces(light)
      ? (readableAcrossLightSurfaces(luminance(palette.accent) ?? 1) ? palette.accent : palette.foreground)
    : ratio >= 3 ? candidate : palette.foreground;
  const accentLight = luminance(accent) ?? 1;
  const accentText = id === 'graphite' || id === 'crimson' || id === 'soft-red' || id === 'chartreuse' || id === 'smoke'
    ? (contrast(accentLight, 0) >= 4.5 ? '#000000' : '#FFFFFF')
    : (accentLight > .179 ? '#101214' : '#FFFFFF');
  return { ...palette, accent, accentText };
}
