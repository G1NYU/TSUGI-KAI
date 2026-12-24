import { canFetchNovelURL, readSourceChapter, type InstalledNovelSource, type SourceChapter, type SourceNovel } from './lnreader-actions';

type IdentitySource = Pick<InstalledNovelSource, 'sourceKey' | 'sourceOrigin' | 'digest' | 'name'>;
export type NovelDownload = {
  id: string;
  source: IdentitySource;
  novel: Pick<SourceNovel, 'path' | 'name'>;
  chapter: SourceChapter;
  bytes: number;
  savedAt: number;
  paragraph?: number;
};
export const MAX_NOVEL_DOWNLOADS = 128;
const MAX_CHAPTER_BYTES = 512 * 1024;
const MAX_BOOKMARKS = 1000;
const MAX_BOOKMARK_CHARS = 512 * 1024;
const BOOKMARKS = 'tsugi-lnreader-chapter-bookmarks-v1';
const dbName = 'tsugi-lnreader-offline-v1';
const cards = 'chapters';
const bodies = 'text';

function fail(code = 'novel-download-storage'): never { throw new Error(code); }
function chapterIdentity(source: IdentitySource, novel: Pick<SourceNovel, 'path'>, chapter: Pick<SourceChapter, 'path'>) {
  const novelURL = canFetchNovelURL(novel.path, source.sourceOrigin);
  const chapterURL = canFetchNovelURL(chapter.path, source.sourceOrigin);
  if (!novelURL || !chapterURL) return fail();
  return [novelURL, chapterURL];
}
export function novelChapterKey(source: IdentitySource, novel: Pick<SourceNovel, 'path'>, chapter: Pick<SourceChapter, 'path'>) {
  return JSON.stringify([source.sourceKey, source.digest, ...chapterIdentity(source, novel, chapter)]);
}
export function novelBookmarkKey(source: IdentitySource, novel: Pick<SourceNovel, 'path'>, chapter: Pick<SourceChapter, 'path'>) {
  return JSON.stringify([source.sourceKey, ...chapterIdentity(source, novel, chapter)]);
}
export function readNovelChapterBookmarks(storage: Pick<Storage, 'getItem'> = localStorage): string[] {
  const value = storage.getItem(BOOKMARKS);
  if (!value) return [];
  if (value.length > MAX_BOOKMARK_CHARS) return fail();
  const raw: unknown = JSON.parse(value);
  if (!Array.isArray(raw) || raw.length > MAX_BOOKMARKS || raw.some(id => typeof id !== 'string' || id.length > 5100)) return fail();
  return [...new Set(raw)];
}
export function toggleNovelChapterBookmark(id: string, storage: Pick<Storage, 'getItem' | 'setItem'> = localStorage) {
  if (id.length > 5100) return fail();
  const previous = readNovelChapterBookmarks(storage);
  const value = previous.includes(id) ? previous.filter(key => key !== id) : [...previous, id];
  const serialized = JSON.stringify(value);
  if (value.length > MAX_BOOKMARKS || serialized.length > MAX_BOOKMARK_CHARS) return fail();
  storage.setItem(BOOKMARKS, serialized);
  return value;
}
function checkedBlocks(value: unknown) {
  const blocks = readSourceChapter(value);
  if (blocks.reduce((sum, block) => sum + block.length, 0) > MAX_CHAPTER_BYTES) return fail('novel-download-size');
  const bytes = new TextEncoder().encode(JSON.stringify(blocks)).length;
  if (bytes > MAX_CHAPTER_BYTES) return fail('novel-download-size');
  return { blocks, bytes };
}
function openStorage() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    const req = indexedDB.open(dbName, 1);
    let blocked = false;
    req.onupgradeneeded = () => {
      req.result.createObjectStore(cards, { keyPath:'id' });
      req.result.createObjectStore(bodies);
    };
    req.onsuccess = () => {
      if (blocked) { req.result.close(); return; }
      req.result.onversionchange = () => req.result.close();
      resolve(req.result);
    };
    req.onerror = () => reject(new Error('novel-download-storage'));
    req.onblocked = () => { blocked = true; reject(new Error('novel-download-storage')); };
  });
}
async function transaction<T>(tables: string[], mode: IDBTransactionMode, work: (tx: IDBTransaction) => () => T, signal?: AbortSignal): Promise<T> {
  const db = await openStorage();
  try {
    signal?.throwIfAborted();
    return await new Promise((resolve, reject) => {
      const tx = db.transaction(tables, mode);
      const abort = () => { try { tx.abort(); } catch { /* Already completed. */ } };
      signal?.addEventListener('abort', abort, { once:true });
      const clear = () => signal?.removeEventListener('abort', abort);
      tx.onabort = () => { clear(); reject(new Error('novel-download-storage')); };
      try {
        const getResult = work(tx);
        tx.oncomplete = () => {
          clear();
          try { resolve(getResult()); } catch (reason) { reject(reason); }
        };
      } catch (reason) { clear(); abort(); reject(reason); }
    });
  } finally { db.close(); }
}
export async function listNovelDownloads() {
  return transaction([cards], 'readonly', tx => {
    const request = tx.objectStore(cards).getAll(undefined, MAX_NOVEL_DOWNLOADS);
    return () => (request.result as NovelDownload[]).filter(row => {
      try {
        return row.id === novelChapterKey(row.source, row.novel, row.chapter) && /^[a-f0-9]{64}$/u.test(row.source.digest) &&
          [row.source.name, row.novel.name, row.chapter.name].every(name => typeof name === 'string' && name.length > 0 && name.length <= 280) &&
          Number.isSafeInteger(row.bytes) && row.bytes > 0 && row.bytes <= MAX_CHAPTER_BYTES && Number.isSafeInteger(row.savedAt) && row.savedAt >= 0;
      } catch { return false; }
    }).sort((a,b) => b.savedAt - a.savedAt);
  });
}
export async function savedNovelChapter(id: string) {
  return transaction([bodies], 'readonly', tx => {
    const request = tx.objectStore(bodies).get(id);
    return () => request.result === undefined ? undefined : checkedBlocks(request.result).blocks;
  });
}

export function novelDownloadResumeAt(value:unknown, blocks:number) {
  return typeof value==='number' && Number.isSafeInteger(value) && value>=0 && value<3200
    ? Math.max(0,Math.min(value,blocks-1)) : 0;
}

export async function readDownloadedNovelChapter(id:string) {
  return transaction([cards,bodies], 'readonly', tx=>{
    const meta=tx.objectStore(cards).get(id), text=tx.objectStore(bodies).get(id);
    return ()=>{
      const row=meta.result as NovelDownload|undefined;
      if(!row || row.id!==id || !Number.isSafeInteger(row.savedAt) || text.result===undefined)return;
      const {blocks}=checkedBlocks(text.result);
      return {blocks, savedAt:row.savedAt, at:novelDownloadResumeAt(row.paragraph,blocks.length)};
    };
  });
}

export async function saveNovelDownloadPosition(id:string,savedAt:number,paragraph:number) {
  if(!Number.isSafeInteger(paragraph)||paragraph<0||paragraph>=3200)return;
  await transaction([cards], 'readwrite', tx=>{
    const table=tx.objectStore(cards), request=table.get(id);
    request.onsuccess=()=>{
      const row=request.result as NovelDownload|undefined;
      // A late position write cannot recreate a deleted chapter or update a
      // replacement copy with the same exact edition ID.
      if(row?.id===id&&row.savedAt===savedAt&&row.paragraph!==paragraph)table.put({...row,paragraph});
    };
    return ()=>undefined;
  });
}
export async function storeNovelDownload(source: IdentitySource, novel: SourceNovel, chapter: SourceChapter, value: unknown, signal: AbortSignal) {
  // Only an explicit user download calls this store. Save plain text and
  // bounded metadata, never HTML, artwork, executable code or credentials.
  if (/^🔒\s*/u.test(chapter.name)) return fail('novel-download-locked');
  const id = novelChapterKey(source, novel, chapter);
  const { blocks, bytes } = checkedBlocks(value);
  const row: NovelDownload = { id, source:{ sourceKey:source.sourceKey, sourceOrigin:source.sourceOrigin, digest:source.digest, name:source.name },
    novel:{ path:novel.path, name:novel.name }, chapter:{ path:chapter.path, name:chapter.name }, bytes, savedAt:Date.now() };
  let created = false;
  const saved = await transaction([cards, bodies], 'readwrite', tx => {
    const table = tx.objectStore(cards);
    const old = table.get(id);
    const count = table.count();
    count.onsuccess = () => {
      if (signal.aborted) { tx.abort(); return; }
      // Another Reader window may have finished this exact chapter meanwhile.
      // Preserve its progress and offline copy instead of replacing both.
      if (old.result !== undefined) return;
      if (count.result >= MAX_NOVEL_DOWNLOADS) { tx.abort(); return; }
      created = true;
      table.put(row); tx.objectStore(bodies).put(blocks, id);
    };
    return () => (old.result ?? row) as NovelDownload;
  }, signal);
  return { saved, created };
}
export async function removeNovelDownload(id: string) {
  await transaction([cards, bodies], 'readwrite', tx => {
    tx.objectStore(cards).delete(id); tx.objectStore(bodies).delete(id);
    return () => undefined;
  });
}
