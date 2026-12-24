import { describe, expect, it, vi } from 'vitest';
import { novelBookmarkKey, novelChapterKey, novelDownloadResumeAt, readNovelChapterBookmarks, storeNovelDownload, toggleNovelChapterBookmark } from '../src/app/read/novel-chapter-storage';

vi.mock('../src/app/read/lnreader-native',()=>({ novelNative:vi.fn() }));

const source = { sourceKey:'test/reader:fiction', name:'Fixture Fiction', sourceOrigin:'https://fiction.example.org', digest:'a'.repeat(64) };
const novel = { name:'Same named title', path:'/titles/a' };
const chapter = { name:'Chapter one', path:'/chapters/a/1' };

describe('saved chapter identity', () => {
  it('uses exact canonical edition, chapter and revision, independently of display names', () => {
    const key = novelChapterKey(source, novel, chapter);
    expect(novelChapterKey(source, { path:`${source.sourceOrigin}${novel.path}` }, chapter)).toBe(key);
    expect(novelChapterKey(source, { ...novel, path:'/titles/b' }, chapter)).not.toBe(key);
    expect(novelChapterKey(source, novel, { ...chapter, path:'/chapters/a/2' })).not.toBe(key);
    expect(novelChapterKey({ ...source, digest:'b'.repeat(64) }, novel, chapter)).not.toBe(key);
    expect(novelChapterKey({ ...source, sourceKey:'test/other:fiction' }, novel, chapter)).not.toBe(key);
    expect(() => novelChapterKey(source, novel, { path:'https://different.example.org/chapter' })).toThrow();
  });
  it('keeps bookmarks tied to the same edition across a source update', () => {
    const store = new Map<string,string>();
    const storage = { getItem:(key:string) => store.get(key) ?? null, setItem:(key:string,value:string) => void store.set(key,value) };
    const key = novelBookmarkKey(source, novel, chapter);
    expect(novelBookmarkKey({ ...source, digest:'b'.repeat(64) }, novel, chapter)).toBe(key);
    expect(novelBookmarkKey(source, {path:'/titles/b'}, chapter)).not.toBe(key);
    expect(toggleNovelChapterBookmark(key, storage)).toEqual([key]);
    expect(readNovelChapterBookmarks(storage)).toEqual([key]);
    expect(toggleNovelChapterBookmark(key, storage)).toEqual([]);
  });
  it('rejects locked chapters, oversized text and non-text blocks before opening storage', async () => {
    const signal = new AbortController().signal;
    await expect(storeNovelDownload(source, novel, {...chapter, name:'🔒 Opening'}, ['text'], signal)).rejects.toThrow('novel-download-locked');
    await expect(storeNovelDownload(source, novel, chapter, ['本'.repeat(200_000)], signal)).rejects.toThrow('novel-download-size');
    await expect(storeNovelDownload(source, novel, chapter, [{html:'text'}], signal)).rejects.toThrow('lnreader-empty-chapter');
  });
  it('keeps older downloads readable and clamps a saved position to the exact local copy',()=>{
    for(const bad of [undefined,null,Infinity,-1,3200,2.4,'18'])expect(novelDownloadResumeAt(bad,30)).toBe(0);
    expect(novelDownloadResumeAt(18,30)).toBe(18);
    expect(novelDownloadResumeAt(18,7)).toBe(6);
    expect(novelDownloadResumeAt(18,0)).toBe(0);
  });
});
