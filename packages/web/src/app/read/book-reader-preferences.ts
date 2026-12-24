import { storage, storedMap } from '../../lib/storage';

export type EbookTone = 'app' | 'dark' | 'warm' | 'paper' | 'light';
export type EpubPreferences = {
  font: number;
  tone: EbookTone;
  flow: 'paginated' | 'scrolled';
  columns: 1 | 2;
  scrollSpeed: number;
  fontWeight: 400|500|600|null;
  letterSpacing: number|null;
  indentParagraphs: boolean;
  dropCap: boolean;
  family: 'serif' | 'sans' | 'publisher';
  line: number;
  measure: 'narrow' | 'balanced' | 'wide' | 'custom';
  customWidth: number;
  alignment: 'publisher' | 'start' | 'justify';
  paragraphSpacing: number | null;
  pageMargin: number | null;
};
export type PdfPreferences = {
  fit: 'width' | 'page' | 'actual' | 'custom';
  zoom: number;
  rotation: 0 | 90 | 180 | 270;
  tone: EbookTone;
};
export type BookReaderPreferences = { epub: EpubPreferences; pdf: PdfPreferences };

export const BOOK_READER_PREFS_KEY = 'tsugi-ebook-appearance-v1';
export const EPUB_CUSTOM_WIDTH = { min: 320, max: 1200, step: 20, default: 640 } as const;
type BookOverride = { format: 'epub'; value: EpubPreferences } | { format: 'pdf'; value: PdfPreferences };
const bookOverrides = storedMap<BookOverride>('tsugi-ebook-overrides-v1', 400);
export const EPUB_DEFAULTS: Readonly<EpubPreferences> = {
  font: 18, tone: 'app', flow: 'paginated', columns: 1, scrollSpeed: 35, fontWeight:null, letterSpacing:null, indentParagraphs:false, dropCap:false, family: 'serif', line: 1.65,
  measure: 'balanced', customWidth: EPUB_CUSTOM_WIDTH.default, alignment: 'publisher', paragraphSpacing: null, pageMargin: null,
};
export const PDF_DEFAULTS: Readonly<PdfPreferences> = { fit: 'width', zoom: 100, rotation: 0, tone: 'app' };
const record = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : {};
const isNumber = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && n >= min && n <= max;
const tone = (value: unknown): EbookTone => value === 'dark' || value === 'warm' || value === 'paper' || value === 'light' ? value : 'app';

export function normalizeBookReaderPreferences(input: unknown): BookReaderPreferences {
  // Existing installs store the six EPUB controls at the top level, and the
  // same key remains backward-compatible for an older app opening this store.
  const epub = record(input), pdf = record(epub.pdf);
  return {
    epub: {
      font: isNumber(epub.font, 12, 42) ? epub.font : EPUB_DEFAULTS.font,
      tone: tone(epub.tone),
      flow: epub.flow === 'scrolled' ? 'scrolled' : 'paginated',
      columns: epub.columns===2?2:1,
      scrollSpeed: isNumber(epub.scrollSpeed,10,100)?Math.round(epub.scrollSpeed):EPUB_DEFAULTS.scrollSpeed,
      fontWeight: epub.fontWeight===400||epub.fontWeight===500||epub.fontWeight===600?epub.fontWeight:null,
      letterSpacing: isNumber(epub.letterSpacing,-.5,2)?Math.round(epub.letterSpacing*10)/10:null,
      indentParagraphs: epub.indentParagraphs===true,
      dropCap: epub.dropCap===true,
      family: epub.family === 'sans' || epub.family === 'publisher' ? epub.family : 'serif',
      line: isNumber(epub.line, 1.35, 2.15) ? epub.line : EPUB_DEFAULTS.line,
      measure: epub.measure === 'narrow' || epub.measure === 'wide' || epub.measure === 'custom' ? epub.measure : 'balanced',
      customWidth: isNumber(epub.customWidth, EPUB_CUSTOM_WIDTH.min, EPUB_CUSTOM_WIDTH.max)
        ? Math.round(epub.customWidth / EPUB_CUSTOM_WIDTH.step) * EPUB_CUSTOM_WIDTH.step : EPUB_CUSTOM_WIDTH.default,
      alignment: epub.alignment === 'start' || epub.alignment === 'justify' ? epub.alignment : 'publisher',
      paragraphSpacing: isNumber(epub.paragraphSpacing, 0, 1.5) ? epub.paragraphSpacing : null,
      pageMargin: isNumber(epub.pageMargin, 0, 64) ? Math.round(epub.pageMargin) : null,
    },
    pdf: {
      fit: pdf.fit === 'page' || pdf.fit === 'actual' || pdf.fit === 'custom' ? pdf.fit : 'width',
      zoom: isNumber(pdf.zoom, 50, 200) ? pdf.zoom : PDF_DEFAULTS.zoom,
      rotation: pdf.rotation === 90 || pdf.rotation === 180 || pdf.rotation === 270 ? pdf.rotation : 0,
      tone: tone(pdf.tone),
    },
  };
}

export function readBookReaderPreferences() {
  return normalizeBookReaderPreferences(storage.get(BOOK_READER_PREFS_KEY));
}
export function saveBookReaderPreferences(value: BookReaderPreferences) {
  storage.set(BOOK_READER_PREFS_KEY, { ...value.epub, pdf: value.pdf });
}
export function readEffectiveBookPreferences(id: string, format: BookOverride['format']): { value: BookReaderPreferences; override: boolean } {
  const defaults = readBookReaderPreferences();
  const saved = bookOverrides.get(id);
  if (!saved || saved.format !== format || !saved.value || typeof saved.value !== 'object') {
    return { value: defaults, override: false };
  }
  const normalized = normalizeBookReaderPreferences(saved.format === 'epub' ? saved.value : { pdf: saved.value });
  return { value: { ...defaults, [format]: normalized[format] }, override: true };
}

export function saveSpecificBookPreferences(id: string, format: BookOverride['format'], value: BookReaderPreferences) {
  bookOverrides.set(id, format === 'epub' ? { format, value: value.epub } : { format, value: value.pdf });
}

export function clearSpecificBookPreferences(id: string) {
  if (bookOverrides.get(id)) bookOverrides.set(id, undefined);
}

export function bookEngineAppearance(format: 'epub' | 'pdf', value: BookReaderPreferences) {
  return format === 'pdf'
    ? { tone: value.pdf.tone, pdfFit: value.pdf.fit, pdfZoom: value.pdf.zoom, pdfRotation: value.pdf.rotation }
    : { ...value.epub };
}
