import { novelFontId } from './novel-reader-fonts';

export type NovelReaderPreferences = {
  fontSize: number;
  lineWidth: number;
  lineHeight: number;
  paragraphGap: number;
  font: 'app' | 'serif' | 'sans' | `upload-${string}`;
  paper: 'app' | 'dark' | 'warm' | 'paper' | 'light' | 'mist' | 'custom';
  letterSpacing: number;
  wordSpacing: number;
  indent: number;
  inset: number;
  showProgress: boolean;
  align: 'start' | 'justify' | 'center';
  chapterKeys: boolean;
  weight: 400 | 500 | 600;
  brightness: number;
  dropCap: boolean;
  customBg: string;
  customFg: string;
};

export const NOVEL_READER_PREFS_KEY = 'tsugi-lnreader-appearance-v1';
export const NOVEL_READER_DEFAULTS: Readonly<NovelReaderPreferences> = {
  fontSize: 19, lineWidth: 68, lineHeight: 1.7, paragraphGap: 1.1,
  font: 'app', paper: 'app', align:'start', chapterKeys: true,
  letterSpacing: 0, wordSpacing: 0, indent: 0, inset: 0, showProgress: false,
  weight:400,brightness:100,dropCap:false,customBg:'#26322d',customFg:'#e8e4d6',
};

const hexColor=(value:unknown,fallback:string)=>typeof value==='string'&&/^#[a-f0-9]{6}$/iu.test(value)?value:fallback;

const bounded = (value: unknown, min: number, max: number, fallback: number, step = 1) =>
  typeof value === 'number' && Number.isFinite(value)
    ? Math.max(min, Math.min(max, Math.round(value / step) / (1 / step)))
    : fallback;

export function normalizeNovelReaderPreferences(input: unknown): NovelReaderPreferences {
  const value: Partial<NovelReaderPreferences> = input && typeof input === 'object' && !Array.isArray(input) ? input : {};
  const defaults = NOVEL_READER_DEFAULTS;
  return {
    fontSize: bounded(value.fontSize, 14, 34, defaults.fontSize),
    lineWidth: bounded(value.lineWidth, 36, 90, defaults.lineWidth),
    lineHeight: bounded(value.lineHeight, 1.2, 2.2, defaults.lineHeight, 0.1),
    paragraphGap: bounded(value.paragraphGap, 0, 1.8, defaults.paragraphGap, 0.1),
    font: value.font === 'serif' || value.font === 'sans' || novelFontId(value.font) ? value.font! : defaults.font,
    paper: value.paper === 'dark' || value.paper === 'warm' || value.paper === 'paper' || value.paper === 'light' || value.paper === 'mist' || value.paper === 'custom' ? value.paper : defaults.paper,
    letterSpacing: bounded(value.letterSpacing, 0, 0.12, defaults.letterSpacing, 0.01),
    wordSpacing: bounded(value.wordSpacing, 0, 0.32, defaults.wordSpacing, 0.02),
    indent: bounded(value.indent, 0, 3, defaults.indent, 0.1),
    inset: bounded(value.inset, 0, 48, defaults.inset),
    showProgress: typeof value.showProgress === 'boolean' ? value.showProgress : defaults.showProgress,
    align: value.align === 'justify' || value.align === 'center' ? value.align : defaults.align,
    chapterKeys: typeof value.chapterKeys === 'boolean' ? value.chapterKeys : defaults.chapterKeys,
    weight: value.weight===500||value.weight===600?value.weight:defaults.weight,
    brightness: bounded(value.brightness,50,110,defaults.brightness,5),
    dropCap: typeof value.dropCap==='boolean'?value.dropCap:defaults.dropCap,
    customBg:hexColor(value.customBg,defaults.customBg),
    customFg:hexColor(value.customFg,defaults.customFg),
  };
}

export function readNovelReaderPreferences(storage: Pick<Storage, 'getItem'>): NovelReaderPreferences {
  try {
    const saved = storage.getItem(NOVEL_READER_PREFS_KEY);
    if (saved !== null) return normalizeNovelReaderPreferences(JSON.parse(saved));
    // Keep the three original in-chapter sliders for existing profiles.
    const read = (key: string) => {
      const value = storage.getItem(key);
      return value?.trim() ? Number(value) : undefined;
    };
    return normalizeNovelReaderPreferences({
      fontSize: read('tsugi-lnreader-font-v1'),
      lineWidth: read('tsugi-lnreader-measure-v1'),
      lineHeight: read('tsugi-lnreader-spacing-v1'),
    });
  } catch {
    return { ...NOVEL_READER_DEFAULTS };
  }
}

export function writeNovelReaderPreferences(storage: Pick<Storage, 'setItem'>, value: NovelReaderPreferences) {
  try { storage.setItem(NOVEL_READER_PREFS_KEY, JSON.stringify(value)); }
  catch { /* The current session can still use the chosen settings. */ }
}
