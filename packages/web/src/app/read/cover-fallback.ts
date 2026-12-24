import { lookupLibraryCover, selectSeriesArtwork, trustedLibraryCover } from './series-artwork';
import { storage, storedMap } from '../../lib/storage';

type Title = { title: string; author?: string | null; artist?: string | null; inLibrary: boolean };
const ENABLED = 'tsugi-library-cover-fallback-v1';
const cache = storedMap<string>('tsugi-library-cover-cache-v1', 250);
const misses = new Map<string, number>();
const pending = new Map<string, Promise<string | undefined>>();
let tail: Promise<unknown> = Promise.resolve();
let lastRequest = 0;

export function readCoverFallback(): boolean { return storage.get<boolean>(ENABLED) === true; }
export function saveCoverFallback(enabled: boolean): void { storage.set(ENABLED, enabled); }
export function mayLookUpCover(enabled: boolean, inLibrary: boolean, missing: boolean): boolean {
  return enabled && inLibrary && missing;
}
function normalized(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().replace(/[\p{P}\p{Z}\s]/gu, '');
}
function authorKey(value: string): string {
  return value.normalize('NFKC').toLocaleLowerCase().split(/[\p{P}\p{Z}\s]+/u).filter(Boolean).sort().join(' ');
}
export function selectFallbackCover(payload: unknown, title: string, author?: string | null) {
  return selectSeriesArtwork(payload, 'mal', {title, author})[0]?.url;
}

/** Queue only visible saved titles that have no usable source image. No auth,
 * source URLs, IDs or reading activity are sent to the public metadata API. */
export function lookupMissingCover(manga: Title, signal: AbortSignal): Promise<string | undefined> {
  if (!manga.inLibrary || signal.aborted || !readCoverFallback() || !manga.title.trim() || manga.title.length > 200) return Promise.resolve(undefined);
  const key = 'manga:' + JSON.stringify([normalized(manga.title), authorKey(manga.author || ''), ...(manga.artist ? [authorKey(manga.artist)] : [])]);
  const saved = trustedLibraryCover(cache.get(key));
  if (saved) return Promise.resolve(saved);
  if ((misses.get(key) ?? 0) > Date.now()) return Promise.resolve(undefined);
  const existing = pending.get(key);
  if (existing) return existing;
  if (pending.size >= 16) return Promise.resolve(undefined);
  const task = tail.then(async () => {
    if (signal.aborted || !readCoverFallback()) return undefined;
    const delay = Math.max(0, lastRequest + 1200 - Date.now());
    if (delay) await new Promise(resolve => setTimeout(resolve, delay));
    if (signal.aborted || !readCoverFallback()) return undefined;
    lastRequest = Date.now();
    try {
      const url = await lookupLibraryCover(manga, signal);
      if (signal.aborted || !readCoverFallback()) return undefined;
      if (url) cache.set(key, url);
      else misses.set(key, Date.now() + 3600000);
      return url;
    } catch {
      if (!signal.aborted) misses.set(key, Date.now() + 300000);
      return undefined;
    } finally {
      while (misses.size > 250) misses.delete(misses.keys().next().value!);
    }
  });
  pending.set(key, task);
  tail = task.catch(() => undefined);
  void task.finally(() => pending.delete(key));
  return task;
}
