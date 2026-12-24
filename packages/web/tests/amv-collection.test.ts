import { describe, expect, it, vi } from 'vitest';
import {
  addWatchAmv, amvAnimeFilters, amvFacets, AmvCollectionError, filterWatchAmvs, parseAmvCollection,
  readWatchAmvs, removeWatchAmv, youtubeAmvUrl, type AmvDraft,
} from '../src/lib/amv-collection';

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: vi.fn((key: string) => values.get(key) ?? null),
    setItem: vi.fn((key: string, value: string) => { values.set(key, value); }),
  };
}
const draft: AmvDraft = {
  url: 'https://youtu.be/abcd1234XYZ?si=discard&list=discard#t=10',
  title: ' Field Note ',
  creator: 'Aoi',
  anime: 'Café Story',
};

describe('local AMV collection', () => {
  it('saves only exact video identity and labels before opening the original link', () => {
    const store = memoryStorage();
    const [item] = addWatchAmv(store, 1, draft);
    expect(item).toEqual({ id: 'abcd1234XYZ', title: 'Field Note', creator: 'Aoi', anime: 'Café Story' });
    expect(youtubeAmvUrl(item.id)).toBe('https://www.youtube.com/watch?v=abcd1234XYZ');
    expect(store.setItem.mock.calls[0][1]).not.toMatch(/discard|youtu\.be|#t/);
    expect(readWatchAmvs(store, 1)).toEqual([item]);
    expect(readWatchAmvs(store, 2)).toEqual([]);
    expect(readWatchAmvs(store)).toEqual([]);
  });

  it.each([
    'https://youtube.com.evil.example/watch?v=abcd1234XYZ',
    'https://youtube.com@evil.example/watch?v=abcd1234XYZ',
    'https://fake@youtube.com/watch?v=abcd1234XYZ',
    'https://youtu.be/abcd1234XYZ/different',
    'https://www.youtube.com/watch?v=abcd1234XYZ&v=abcd1234XY2',
    'https://www.youtube.com/playlist?list=PLabcde',
    'http://www.youtube.com/watch?v=abcd1234XYZ',
    'https://www.youtube.com:444/watch?v=abcd1234XYZ',
    'javascript:alert(1)',
    'data:text/html,Hello',
  ])('refuses non-video, unsafe or ambiguous URLs: %s', url => {
    const store = memoryStorage();
    expect(() => addWatchAmv(store, 1, { ...draft, url })).toThrow(new AmvCollectionError('link'));
    expect(store.setItem).not.toHaveBeenCalled();
  });

  it('deduplicates across URL forms and preserves profile isolation when removing', () => {
    const store = memoryStorage();
    addWatchAmv(store, 1, draft);
    expect(() => addWatchAmv(store, 1, { ...draft, url: 'https://www.youtube.com/shorts/abcd1234XYZ' }))
      .toThrow(new AmvCollectionError('duplicate'));
    addWatchAmv(store, 2, draft);
    expect(removeWatchAmv(store, 1, 'abcd1234XYZ')).toEqual([]);
    expect(readWatchAmvs(store, 2)).toHaveLength(1);
    expect(() => readWatchAmvs(store, 0)).toThrow(new AmvCollectionError('storage'));
  });

  it('accepts UTF-8 titles and groups normalized labels without changing originals', () => {
    const store = memoryStorage();
    addWatchAmv(store, 1, draft);
    const second = { ...draft, url: 'https://youtu.be/abcd1234XY2', title: '春', creator: 'Akira', anime: 'CAFÉ STORY' };
    const rows = addWatchAmv(store, 1, second);
    expect(amvAnimeFilters(rows)).toEqual([{ key: 'café story', label: 'CAFÉ STORY' }]);
    expect(filterWatchAmvs(rows, 'Aoi Café', 'café story').map(item => item.id)).toEqual(['abcd1234XYZ']);
    expect(filterWatchAmvs(rows, '春').map(item => item.id)).toEqual(['abcd1234XY2']);
    expect(filterWatchAmvs(rows, 'Akira', 'other')).toEqual([]);
  });

  it('validates creator and bounds, never overwriting malformed stored metadata', () => {
    const store = memoryStorage();
    expect(() => addWatchAmv(store, 1, { ...draft, creator: '\u202ea' })).toThrow(new AmvCollectionError('labels'));
    expect(() => addWatchAmv(store, 1, { ...draft, title: 'x'.repeat(181) })).toThrow(new AmvCollectionError('labels'));
    const raw = JSON.stringify({ version: 1, rows: [{ id: 'javascript:alert(1)', title: 'Bad', creator: 'Bad', anime: '' }] });
    store.setItem('tsugi-watch-amvs-v1:profile-1', raw);
    expect(() => readWatchAmvs(store, 1)).toThrow(new AmvCollectionError('storage'));
    expect(() => addWatchAmv(store, 1, draft)).toThrow(new AmvCollectionError('storage'));
    expect(() => removeWatchAmv(store, 1, 'abcd1234XYZ')).toThrow(new AmvCollectionError('storage'));
    expect(store.setItem).toHaveBeenCalledTimes(1);
    expect(() => parseAmvCollection('x'.repeat(512 * 1024 + 1))).toThrow(new AmvCollectionError('storage'));
    expect(() => youtubeAmvUrl('a'.repeat(10))).toThrow(new AmvCollectionError('link'));
  });

  it('reports an unconfirmed storage write', () => {
    const store = { getItem: () => null, setItem: vi.fn() };
    expect(() => addWatchAmv(store, 1, draft)).toThrow(new AmvCollectionError('storage'));
    expect(store.setItem).toHaveBeenCalledOnce();
  });
});

describe('AMV archive editorial groupings', () => {
  it('keeps existing saves readable while adding optional, searchable soundtrack labels', () => {
    const store = memoryStorage();
    addWatchAmv(store, 1, draft);
    const rows = addWatchAmv(store, 1, {
      ...draft, url: 'https://youtu.be/abcd1234XY2', title: 'Afterimage', song: '  Haru / ＡＩ  ',
    });
    expect(readWatchAmvs(store, 1)).toEqual(rows);
    expect(rows[1]).not.toHaveProperty('song');
    expect(rows[0].song).toBe('Haru / ＡＩ');
    expect(filterWatchAmvs(rows, 'haru ai')).toEqual([rows[0]]);
    expect(() => addWatchAmv(store, 1, { ...draft, song: 'x'.repeat(181) })).toThrow(new AmvCollectionError('labels'));
  });

  it('groups actual labels by identically normalized, scoped counts', () => {
    const store = memoryStorage();
    addWatchAmv(store, 1, { ...draft, song: 'Comet' });
    addWatchAmv(store, 1, { ...draft, url: 'https://youtu.be/abcd1234XY2', creator: 'AOI', song: 'ＣＯＭＥＴ' });
    const rows = addWatchAmv(store, 1, { ...draft, url: 'https://youtu.be/abcd1234XY3', creator: 'Mika', song: 'Another song' });
    expect(amvFacets(rows, 'song')).toEqual([
      { key: 'comet', label: 'ＣＯＭＥＴ', count: 2 },
      { key: 'another song', label: 'Another song', count: 1 },
    ]);
    expect(amvFacets(rows, 'creator')).toEqual([
      { key: 'aoi', label: 'AOI', count: 2 }, { key: 'mika', label: 'Mika', count: 1 },
    ]);
    expect(filterWatchAmvs(rows, '', undefined, { field: 'song', key: 'comet', label: 'Comet' }))
      .toEqual(rows.slice(1));
  });
});
