import { describe, expect, it } from 'vitest';
import {
  NOVEL_READER_DEFAULTS, NOVEL_READER_PREFS_KEY, normalizeNovelReaderPreferences,
  readNovelReaderPreferences, writeNovelReaderPreferences,
} from '../src/app/read/novel-reader-preferences';

function memoryStorage(initial: Record<string, string> = {}) {
  const values = new Map(Object.entries(initial));
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
}

describe('Light Novel chapter reading defaults', () => {
  it('preserves warm dark as an explicit paper preference', () => {
    const storage = memoryStorage();
    writeNovelReaderPreferences(storage, { ...NOVEL_READER_DEFAULTS, paper:'warm' });
    expect(readNovelReaderPreferences(storage).paper).toBe('warm');
  });
  it('preserves the original sliders without changing the app paper or key behavior', () => {
    const storage = memoryStorage({
      'tsugi-lnreader-font-v1': '23', 'tsugi-lnreader-measure-v1': '72', 'tsugi-lnreader-spacing-v1': '1.8',
    });
    expect(readNovelReaderPreferences(storage)).toEqual({ ...NOVEL_READER_DEFAULTS, fontSize: 23, lineWidth: 72, lineHeight: 1.8 });
    expect(storage.getItem(NOVEL_READER_PREFS_KEY)).toBeNull();
  });

  it('validates number ranges, choices and booleans independently', () => {
    expect(normalizeNovelReaderPreferences({
      fontSize: 400, lineWidth: 13, lineHeight: 1.74, paragraphGap: Infinity,
      paper: 'url(no)', font: 'missing', chapterKeys: 'false',
    })).toEqual({ ...NOVEL_READER_DEFAULTS, fontSize: 34, lineWidth: 36, lineHeight: 1.7 });
  });

  it('validates uploaded font references and clamps new typography controls', () => {
    const font = 'upload-' + 'a'.repeat(64);
    expect(normalizeNovelReaderPreferences({
      font, paper: 'mist', paragraphGap: -1, letterSpacing: 0.075, wordSpacing: 9,
      indent: 2.45, inset: -10, showProgress: true,
    })).toEqual({
      ...NOVEL_READER_DEFAULTS, font, paper: 'mist', paragraphGap: 0, letterSpacing: 0.08,
      wordSpacing: 0.32, indent: 2.5, inset: 0, showProgress: true,
    });
    expect(normalizeNovelReaderPreferences({ font: 'upload-foo; background: red', showProgress: 'true' }))
      .toEqual(NOVEL_READER_DEFAULTS);
    expect(normalizeNovelReaderPreferences({ font: 'mono', showProgress: true }))
      .toEqual({ ...NOVEL_READER_DEFAULTS, showProgress: true });
  });

  it('reloads and resets only the Light Novel chapter preferences', () => {
    const storage = memoryStorage({ 'tsugi-lnreader-shelf-links-v1': 'keep', 'tsugi-lnreader-font-v1': '32', book: 'keep' });
    const updated = { ...NOVEL_READER_DEFAULTS, fontSize: 34, paper: 'paper', chapterKeys: false } as const;
    writeNovelReaderPreferences(storage, updated);
    expect(readNovelReaderPreferences(storage)).toEqual(updated);
    writeNovelReaderPreferences(storage, { ...NOVEL_READER_DEFAULTS });
    expect(readNovelReaderPreferences(storage)).toEqual(NOVEL_READER_DEFAULTS);
    expect(storage.getItem('tsugi-lnreader-shelf-links-v1')).toBe('keep');
    expect(storage.getItem('book')).toBe('keep');
  });

  it('keeps only safe color, brightness and typography values for Desk profiles', () => {
    expect(normalizeNovelReaderPreferences({
      paper:'custom',customBg:'#393044',customFg:'url(https://example.test/)',weight:600,brightness:64,dropCap:true,align:'center',
    })).toEqual({
      ...NOVEL_READER_DEFAULTS,paper:'custom',customBg:'#393044',weight:600,brightness:65,dropCap:true,align:'center',
    });
  });
});
