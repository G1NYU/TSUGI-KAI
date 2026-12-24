import { afterEach, describe, expect, it, vi } from 'vitest';
import { bookEngineAppearance, clearSpecificBookPreferences, EPUB_DEFAULTS, normalizeBookReaderPreferences, PDF_DEFAULTS, readEffectiveBookPreferences, saveBookReaderPreferences, saveSpecificBookPreferences } from '../src/app/read/book-reader-preferences';

afterEach(() => vi.unstubAllGlobals());

describe('ebook reading defaults', () => {
  it('keeps preferences from an older EPUB-only installation', () => {
    const saved = { font: 22, tone:'paper', flow:'scrolled', family:'sans', line: 1.8, measure:'wide' };
    const preferences = normalizeBookReaderPreferences(saved);
    expect(preferences.epub).toEqual({ ...EPUB_DEFAULTS, ...saved });
    expect(preferences.pdf).toEqual(PDF_DEFAULTS);
  });
  it('restricts malformed values and does not send EPUB formatting to the PDF renderer', () => {
    const preferences = normalizeBookReaderPreferences({font:-100,family:'<style>',alignment:'unset',pageMargin:10000,paragraphSpacing:-5,pdf:{zoom:Infinity,rotation:13,tone:'<script>'}});
    expect(preferences).toEqual({epub:EPUB_DEFAULTS,pdf:PDF_DEFAULTS});
    expect(bookEngineAppearance('pdf', preferences)).toEqual({tone:'app',pdfFit:'width',pdfZoom:100,pdfRotation:0});
    expect(bookEngineAppearance('epub', preferences)).toEqual(EPUB_DEFAULTS);
  });
  it('retains mode-specific display values', () => {
    const preferences = normalizeBookReaderPreferences({
      tone:'paper',family:'publisher',alignment:'justify',
      pdf:{fit:'custom',zoom:175,rotation:270,tone:'light'},
    });
    expect(bookEngineAppearance('pdf', preferences)).toEqual({tone:'light',pdfFit:'custom',pdfZoom:175,pdfRotation:270});
    expect(bookEngineAppearance('epub', preferences)).toMatchObject({tone:'paper',family:'publisher',alignment:'justify'});
  });
  it('uses the app by default without overwriting existing explicit reader tones', () => {
    expect(normalizeBookReaderPreferences(null)).toMatchObject({epub:{tone:'app'},pdf:{tone:'app'}});
    expect(normalizeBookReaderPreferences({tone:'dark',pdf:{tone:'warm'}})).toMatchObject({epub:{tone:'dark'},pdf:{tone:'warm'}});
  });
  it('normalizes and bounds the remembered custom EPUB width', () => {
    const epub = (customWidth: unknown, measure = 'custom') => normalizeBookReaderPreferences({ measure, customWidth }).epub;
    expect(epub(903)).toMatchObject({ measure:'custom', customWidth:900 });
    expect(epub(920, 'narrow')).toMatchObject({ measure:'narrow', customWidth:920 });
    for (const invalid of [NaN, Infinity, '800', 319, 1201, undefined]) {
      expect(epub(invalid)).toMatchObject({ measure:'custom', customWidth:640 });
    }
    expect(epub(320).customWidth).toBe(320);
    expect(epub(1200).customWidth).toBe(1200);
  });
  it('bounds the saved EPUB spread and auto-scroll preferences without changing PDF props', () => {
    const preferences=normalizeBookReaderPreferences({columns:2,scrollSpeed:60.4});
    expect(preferences.epub).toMatchObject({columns:2,scrollSpeed:60});
    expect(normalizeBookReaderPreferences({columns:'2',scrollSpeed:101}).epub).toMatchObject({columns:1,scrollSpeed:35});
    expect(bookEngineAppearance('pdf',preferences)).not.toHaveProperty('columns');
    expect(bookEngineAppearance('pdf',preferences)).not.toHaveProperty('scrollSpeed');
  });
  it('keeps advanced typography opt-in and validates values before crossing the reader bridge', () => {
    expect(normalizeBookReaderPreferences({fontWeight:'600',letterSpacing:3,indentParagraphs:1,dropCap:[]}).epub)
      .toMatchObject({fontWeight:null,letterSpacing:null,indentParagraphs:false,dropCap:false});
    expect(bookEngineAppearance('epub',normalizeBookReaderPreferences({fontWeight:500,letterSpacing:1.1,indentParagraphs:true,dropCap:true})))
      .toMatchObject({fontWeight:500,letterSpacing:1.1,indentParagraphs:true,dropCap:true});
  });
  it('keeps a custom EPUB width scoped to one book if requested', () => {
    const saved = new Map<string,string>();
    vi.stubGlobal('localStorage', {
      getItem: (key:string) => saved.get(key) ?? null,
      setItem: (key:string, value:string) => { saved.set(key,value); },
    });
    const defaults = normalizeBookReaderPreferences({ measure:'custom', customWidth:800 });
    saveBookReaderPreferences(defaults);
    saveSpecificBookPreferences('width-one', 'epub', { ...defaults, epub:{ ...defaults.epub, customWidth:540 } });
    expect(readEffectiveBookPreferences('width-one','epub')).toMatchObject({override:true,value:{epub:{measure:'custom',customWidth:540}}});
    expect(readEffectiveBookPreferences('width-two','epub')).toMatchObject({override:false,value:{epub:{measure:'custom',customWidth:800}}});
    clearSpecificBookPreferences('width-one');
    expect(readEffectiveBookPreferences('width-one','epub')).toMatchObject({override:false,value:{epub:{measure:'custom',customWidth:800}}});
  });
  it('keeps book-only changes private to that copy and inherits the latest defaults when reset', () => {
    const saved = new Map<string,string>();
    vi.stubGlobal('localStorage', {
      getItem: (key:string) => saved.get(key) ?? null,
      setItem: (key:string, value:string) => { saved.set(key,value); },
    });
    const first = normalizeBookReaderPreferences({font:20, pageMargin:24, paragraphSpacing:0.6, pdf:{rotation:90}});
    saveBookReaderPreferences(first);
    saveSpecificBookPreferences('a','pdf',{...first,pdf:{...first.pdf,rotation:270}});
    expect(readEffectiveBookPreferences('a','pdf')).toMatchObject({override:true,value:{pdf:{rotation:270}}});
    expect(readEffectiveBookPreferences('b','pdf')).toMatchObject({override:false,value:{pdf:{rotation:90}}});
    expect(readEffectiveBookPreferences('a','epub')).toMatchObject({override:false,value:{epub:{pageMargin:24}}});
    saveBookReaderPreferences({...first,pdf:{...first.pdf,rotation:180}});
    clearSpecificBookPreferences('a');
    expect(readEffectiveBookPreferences('a','pdf')).toMatchObject({override:false,value:{pdf:{rotation:180}}});
  });

});
