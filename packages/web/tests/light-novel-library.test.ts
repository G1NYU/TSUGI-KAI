import { describe, expect, it } from 'vitest';
import {
  LIGHT_NOVEL_STORAGE, decodeLightNovels, lightNovelProgressInput, lightNovelRows,
  loadLightNovels, writeLightNovel, type LightNovelFields,
} from '../src/app/read/light-novel-library';

function memoryStorage() {
  const values = new Map<string, string>();
  return { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
}
const id = (n: number) => n.toString(16).padStart(32, '0');
const fields = (patch: Partial<LightNovelFields> = {}): LightNovelFields => ({
  title: 'Novel fixture', edition: '', status: 'planned', volume: null, chapter: null, bookId: null, ...patch,
});

describe('device-local light novel shelf', () => {
  it('stores chapter and volume progress separately, including zero and blank values', () => {
    const store = memoryStorage();
    const saved = writeLightNovel(store, loadLightNovels(store), {
      kind: 'save', id: id(1), now: 1, replacing: false, entry: fields({ volume: 0, chapter: 43 }),
    });
    const updated = writeLightNovel(store, saved, {
      kind: 'save', id: id(1), now: 2, replacing: true, entry: fields({ status: 'reading', volume: 2, chapter: null }),
    });
    expect(saved.entries[0]).toMatchObject({ volume: 0, chapter: 43 });
    expect(updated.entries[0]).toMatchObject({ status: 'reading', volume: 2, chapter: null });
    expect(loadLightNovels(store)).toEqual(updated);
    expect(lightNovelProgressInput('')).toBeNull();
    expect(lightNovelProgressInput('0')).toBe(0);
    for (const value of ['-2', '1.5', 'Infinity', '1e3', '1000001']) expect(() => lightNovelProgressInput(value)).toThrow('novel-fields');
  });

  it('distinguishes editions and rejects normalized duplicates and duplicate ebook links', () => {
    const store = memoryStorage();
    const first = writeLightNovel(store, loadLightNovels(store), {
      kind: 'save', id: id(1), now: 1, replacing: false, entry: fields({ title: 'Tale  A', edition: 'EN', bookId: id(44) }),
    });
    expect(() => writeLightNovel(store, first, {
      kind: 'save', id: id(2), now: 2, replacing: false, entry: fields({ title: 'Ｔale A', edition: 'en' }),
    })).toThrow('novel-duplicate');
    expect(() => writeLightNovel(store, first, {
      kind: 'save', id: id(2), now: 2, replacing: false, entry: fields({ title: 'Tale A', edition: 'JP', bookId: id(44) }),
    })).toThrow('novel-book-in-use');
    const second = writeLightNovel(store, first, {
      kind: 'save', id: id(2), now: 2, replacing: false, entry: fields({ title: 'Tale A', edition: 'JP' }),
    });
    expect(second.entries).toHaveLength(2);
    expect(lightNovelRows(second.entries, 'jp', 'all', 'title').map(row => row.id)).toEqual([id(2)]);
    expect(lightNovelRows(second.entries, '', 'reading', 'title')).toEqual([]);
    expect(lightNovelRows(second.entries, '', 'planned', 'recent').map(row => row.id)).toEqual([id(2), id(1)]);
  });

  it('retains existing manual editions and deduplicates catalogue entries only by provider ID', () => {
    const store = memoryStorage();
    const before = writeLightNovel(store, loadLightNovels(store), {
      kind: 'save', id: id(1), now: 1, replacing: false, entry: fields(),
    });
    const prior = loadLightNovels(store);
    expect(prior).toEqual(before);
    expect('catalogue' in prior.entries[0]).toBe(false);
    const catalogue = { provider: 'mangabaka', id: 501 } as const;
    const saved = writeLightNovel(store, prior, {
      kind: 'save', id: id(2), now: 2, replacing: false, entry: fields({ catalogue }),
    });
    expect(() => writeLightNovel(store, saved, {
      kind: 'save', id: id(3), now: 3, replacing: false, entry: fields({ catalogue, title: 'An alias', edition: 'EN' }),
    })).toThrow('novel-catalogue-duplicate');
    const distinct = writeLightNovel(store, saved, {
      kind: 'save', id: id(3), now: 3, replacing: false, entry: fields({ catalogue: { provider: 'mangabaka', id: 502 } }),
    });
    expect(distinct.entries).toHaveLength(3);
    expect(() => writeLightNovel(store, distinct, {
      kind: 'save', id: id(2), now: 4, replacing: true, entry: fields(),
    })).toThrow('novel-changed');
    const updated = writeLightNovel(store, distinct, {
      kind: 'save', id: id(2), now: 4, replacing: true,
      entry: fields({ catalogue, status: 'reading', volume: 2, chapter: 14, bookId: id(44) }),
    });
    expect(updated.entries[1]).toMatchObject({ catalogue, status: 'reading', volume: 2, chapter: 14, bookId: id(44) });
    expect(loadLightNovels(store)).toEqual(updated);
  });

  it('does not silently replace invalid data or overwrite a stale shelf snapshot', () => {
    const store = memoryStorage();
    const empty = loadLightNovels(store);
    const saved = writeLightNovel(store, empty, {
      kind: 'save', id: id(1), now: 1, replacing: false, entry: fields({ bookId: id(44) }),
    });
    expect(() => writeLightNovel(store, empty, { kind: 'remove', id: id(1) })).toThrow('novel-changed');
    expect(writeLightNovel(store, saved, { kind: 'remove', id: id(1) }).entries).toEqual([]);
    const broken = '{"version":1,"entries":[{"title":"broken"}]}';
    store.setItem(LIGHT_NOVEL_STORAGE, broken);
    expect(() => loadLightNovels(store)).toThrow('novel-storage');
    expect(store.getItem(LIGHT_NOVEL_STORAGE)).toBe(broken);
    expect(() => decodeLightNovels('{"version":2,"entries":[]}')).toThrow('novel-storage');
  });
});
