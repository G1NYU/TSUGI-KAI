import { describe, expect, it } from 'vitest';
import {
  READER_AUDIO_KEY, changeReaderAudio, effectiveReaderAudio,
  persistReaderAudio, readReaderAudio, resetReaderEditionAudio, splitReaderSpeech,
  readNarrationFollow, readerSpeechParts, saveNarrationFollow,
  readNarrationVolume, saveNarrationVolume,
} from '../src/app/read/reader-desk-audio-model';

const edition = 'a'.repeat(64);
const other = 'b'.repeat(64);
function storage() {
  const map = new Map<string, string>();
  return { getItem: (key: string) => map.get(key) ?? null, setItem: (key: string, value: string) => map.set(key, value), map };
}

describe('Reader narration settings', () => {
  it('retains existing voice/rate/pitch preferences and validates ranges', () => {
    const saved = storage();
    saved.setItem(READER_AUDIO_KEY, JSON.stringify({ voice: 'pocket:jane', rate: 1.4, pitch: .9 }));
    expect(readReaderAudio(saved).defaults).toEqual({ voice: 'pocket:jane', rate: 1.4, pitch: .9 });
    saved.setItem(READER_AUDIO_KEY, JSON.stringify({ voice: 'x'.repeat(350), rate: 99, pitch: 'wrong' }));
    expect(readReaderAudio(saved).defaults).toEqual({ voice: '', rate: 2, pitch: 1 });
  });

  it('remembers only changed settings for an exact title and inherits future global choices', () => {
    const saved = storage();
    let settings = changeReaderAudio(readReaderAudio(saved), { voice: 'pocket:anna' }, edition);
    persistReaderAudio(saved, settings, edition);
    settings = changeReaderAudio(readReaderAudio(saved), { rate: 1, pitch: .8, voice: 'pocket:george' });
    persistReaderAudio(saved, settings);
    settings = readReaderAudio(saved);
    expect(effectiveReaderAudio(settings, edition)).toEqual({ voice: 'pocket:anna', rate: 1, pitch: .8 });
    expect(effectiveReaderAudio(settings, other)).toEqual({ voice: 'pocket:george', rate: 1, pitch: .8 });
    settings = resetReaderEditionAudio(settings, edition);
    persistReaderAudio(saved, settings, edition);
    expect(effectiveReaderAudio(readReaderAudio(saved), edition)).toEqual({ voice: 'pocket:george', rate: 1, pitch: .8 });
  });

  it('bounds local preferences and never preserves malformed edition overrides', () => {
    const saved = storage();
    let settings = changeReaderAudio(readReaderAudio(saved), { voice: 'pocket:charles' }, edition);
    persistReaderAudio(saved, settings, edition);
    const key = [...saved.map.keys()].find(key => key !== READER_AUDIO_KEY)!;
    saved.setItem(key, JSON.stringify([[edition, { voice: null, rate: 100, pitch: 1.2 }], [other, { pitch: -1 }], ['not-an-edition', { voice: 'kokoro:af_heart' }]]));
    settings = readReaderAudio(saved);
    expect([...settings.editions]).toEqual([[edition, { pitch: 1.2 }]]);
    expect(effectiveReaderAudio(settings, edition)).toEqual({ voice: '', rate: 1, pitch: 1.2 });
  });

  it('retains explicit Pocket voice preferences across editions', () => {
    const saved = storage();
    saved.setItem(READER_AUDIO_KEY, JSON.stringify({ voice: 'pocket:eve', rate: 1.2 }));
    const settings = changeReaderAudio(readReaderAudio(saved), { voice: 'pocket:michael' }, edition);
    persistReaderAudio(saved, settings, edition);
    const read = readReaderAudio(saved);
    expect(effectiveReaderAudio(read, edition)).toEqual({ voice: 'pocket:michael', rate: 1.2, pitch: 1 });
    expect(read.defaults.voice).toBe('pocket:eve');
  });

  it('discards legacy system voices while preserving the saved reading speed', () => {
    const saved = storage();
    saved.setItem(READER_AUDIO_KEY, JSON.stringify({ voice: 'Microsoft desktop voice', rate: .8 }));
    saved.setItem('tsugi-reader-desk-edition-audio-v1', JSON.stringify([[edition, { voice: 'Microsoft desktop voice', rate: 1.4 }]]));
    const settings = readReaderAudio(saved);
    expect(settings.defaults).toEqual({ voice: '', rate: .8, pitch: 1 });
    expect(settings.editions.get(edition)).toEqual({ rate: 1.4 });
  });

  it('discards Kokoro choices without resetting reading speeds or another edition', () => {
    const saved = storage();
    saved.setItem(READER_AUDIO_KEY, JSON.stringify({ voice: 'kokoro:am_michael', rate: .8 }));
    saved.setItem('tsugi-reader-desk-edition-audio-v1', JSON.stringify([
      [edition, { voice: 'kokoro:af_heart', rate: 1.4 }], [other, { voice: 'pocket:michael', rate: 1.2 }],
    ]));
    const settings = readReaderAudio(saved);
    expect(settings.defaults).toEqual({ voice: '', rate: .8, pitch: 1 });
    expect(settings.editions.get(edition)).toEqual({ rate: 1.4 });
    expect(settings.editions.get(other)).toEqual({ voice: 'pocket:michael', rate: 1.2 });
  });

  it('keeps narration follow on by default and stores the global opt-out without changing the voice', () => {
    const saved=storage();
    expect(readNarrationFollow(saved)).toBe(true);
    saveNarrationFollow(saved,false);
    expect(readNarrationFollow(saved)).toBe(false);
    expect(readReaderAudio(saved).defaults.voice).toBe('');
    saveNarrationFollow(saved,true);
    expect(readNarrationFollow(saved)).toBe(true);
  });

  it('keeps narration volume independent of the title voice and preserves mute on disk', () => {
    const saved=storage();
    expect(readNarrationVolume(saved)).toBe(1);
    saveNarrationVolume(saved, .32);
    expect(readNarrationVolume(saved)).toBe(.32);
    saveNarrationVolume(saved, 0);
    expect(readNarrationVolume(saved)).toBe(0);
    saveNarrationVolume(saved, -15);
    expect(readNarrationVolume(saved)).toBe(0);
    saveNarrationVolume(saved, Number.POSITIVE_INFINITY);
    expect(readNarrationVolume(saved)).toBe(1);
    expect(saved.getItem(READER_AUDIO_KEY)).toBeNull();
  });

  it('can start at the visible part of a paragraph without renumbering follow targets', () => {
    const paragraphs=['A paragraph before the visible page.','Start here 𠮷 — then keep going.', 'The next paragraph.'];
    const glyph=paragraphs[1].indexOf('𠮷');
    const parts=[...readerSpeechParts(paragraphs,1,3,glyph+1)];
    expect(parts).toEqual([
      {index:1,offset:glyph,text:'𠮷 — then keep going.'},
      {index:2,offset:0,text:'The next paragraph.'},
    ]);
  });

  it('locates each spoken clip in its original paragraph, including whitespace and repeated words', () => {
    const word='lights repeat 𠮷 brightly.   ';
    const text='  '+word.repeat(36)+'끝. ';
    const parts=[...readerSpeechParts(['Skip this paragraph',text,'','Last'],1,4)];
    expect(parts[0]).toMatchObject({index:1,offset:2});
    for(const [i,part] of parts.entries()){
      const source=part.index===1?text:'Last';
      expect(source.slice(part.offset,part.offset+part.text.length)).toBe(part.text);
      if(i>0&&part.index===1)expect(part.offset).toBeGreaterThan(parts[i-1].offset);
    }
    expect(parts.filter(part=>part.index===1).length).toBeGreaterThan(2);
    expect(parts.at(-1)).toEqual({index:3,offset:0,text:'Last'});
  });

  it('skips decorative separators without losing dialogue, numerals, or original navigation anchors', () => {
    expect([...readerSpeechParts(['—', '  “Yes!”', '***', '❖ ❖ ❖', '...', '42', '“끝.”'], 0, 7)]).toEqual([
      { index: 1, offset: 2, text: '“Yes!”' },
      { index: 5, offset: 0, text: '42' },
      { index: 6, offset: 0, text: '“끝.”' },
    ]);
  });

  it('chunks long speech without dividing a supplementary character', () => {
    const text = 'x'.repeat(439) + '𠮷' + 'x'.repeat(70);
    const parts = splitReaderSpeech(text);
    expect(parts[0]).toHaveLength(439);
    expect(parts[1].startsWith('𠮷')).toBe(true);
    expect(parts.join('')).toBe(text);
  });
});
