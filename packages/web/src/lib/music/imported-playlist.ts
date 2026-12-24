/* eslint-disable lingui/no-unlocalized-strings -- local cache schema and internal errors */
import { storage } from '../storage';
import type { EclipseTrack, EclipseSearchResults } from './eclipse';
import { findImportedTrackMatch, isTransferredTrack, type SavedMusicTrack } from './library';
import type { QueueEntry } from './queue';
import { musicQueueSnapshot, type PersistedQueueTrack } from './queue-persistence';

export const IMPORTED_MATCH_KEY = 'tsugi-imported-matches-v1';
const MAX_MATCHES = 1000;
const MATCH_TTL = 7 * 24 * 60 * 60 * 1000;
const MISS_TTL = 90_000;
const DIRECT_TTL = 30_000;
const SEARCH_TIMEOUT = 75_000;
export type MusicQueueEntry = QueueEntry<EclipseTrack>;
type Search = (query: string, signal: AbortSignal) => Promise<Pick<EclipseSearchResults, 'tracks'>>;
type StoredMatch = { input: PersistedQueueTrack; match: PersistedQueueTrack; expires: number };
type CachedMatch = { sourceId: string; track: EclipseTrack | null; expires: number; stored?: StoredMatch };

function checkActive(signal: AbortSignal): void {
  if (signal.aborted) throw new DOMException('', 'AbortError');
}

function matchKey(entry: MusicQueueEntry): string {
  return JSON.stringify([entry.queueSourceId, entry.id, entry.title, entry.artist, entry.album || '', entry.isrc || '']);
}

/** An imported ID identifies metadata, not a playable provider track. */
export function pendingImportedQueue(sourceId: string, entries: readonly SavedMusicTrack[]): MusicQueueEntry[] {
  return entries.filter(isTransferredTrack).map(({ id, title, artist, album, duration, isrc, artworkURL, recordingType }) => ({
    id, title, artist, album, duration, isrc, artworkURL, recordingType, queueSourceId: sourceId, pendingMatch: true,
  }));
}

export function resolvedImportedEntry(entry: MusicQueueEntry, match: EclipseTrack): MusicQueueEntry {
  return { ...match, queueSourceId: entry.queueSourceId, ...(entry.playNext ? { playNext: true as const } : {}) };
}

function projected(value: unknown, sources: ReadonlySet<string>): PersistedQueueTrack | undefined {
  return musicQueueSnapshot({ version: 2, queue: [value] }, sources).queue[0];
}

/** A bounded, source-owned cache. Only stable provider metadata may reach disk.
 * Direct stream URLs get a short, runtime-only lifetime; misses are never persisted. */
export class ImportedPlaylistMatches {
  private entries = new Map<string, CachedMatch>();
  private sources = new Set<string>();
  private remember = false;
  private loaded = false;

  constructor(private readonly now = Date.now) {}

  configure(remember: boolean, sourceIds: readonly string[]): void {
    this.remember = remember;
    this.sources = new Set(sourceIds);
    for (const [key, record] of this.entries) {
      if (!this.sources.has(record.sourceId) || record.expires <= this.now()) this.entries.delete(key);
    }
    if (remember && !this.loaded) {
      this.loaded = true;
      const raw = storage.get<unknown>(IMPORTED_MATCH_KEY);
      if (Array.isArray(raw)) for (const candidate of raw.slice(-MAX_MATCHES)) {
        if (!candidate || typeof candidate !== 'object') continue;
        const input = projected(candidate.input, this.sources);
        const match = projected(candidate.match, this.sources);
        const expires = candidate.expires;
        if (!input?.pendingMatch || !match || match.pendingMatch || input.queueSourceId !== match.queueSourceId ||
          typeof expires !== 'number' || !Number.isFinite(expires) || expires <= this.now() || expires > this.now() + MATCH_TTL ||
          !findImportedTrackMatch(input, [match])) continue;
        const key = matchKey(input);
        if (this.entries.has(key)) continue;
        const track: EclipseTrack = { id: match.id, title: match.title, artist: match.artist,
          album: match.album, duration: match.duration, isrc: match.isrc, recordingType: match.recordingType };
        this.put(key, { sourceId: input.queueSourceId, track, expires, stored: { input, match, expires } });
      }
    }
    this.persist();
  }

  removeSource(sourceId: string): void {
    this.sources.delete(sourceId);
    for (const [key, record] of this.entries) if (record.sourceId === sourceId) this.entries.delete(key);
    this.persist();
  }

  /** A provider playback failure may indicate a stale ID. A later playlist play can rematch it. */
  forgetTrack(sourceId: string, id: string): void {
    let changed = false;
    for (const [key, record] of this.entries) if (record.sourceId === sourceId && record.track?.id === id) {
      this.entries.delete(key); changed = true;
    }
    if (changed) this.persist();
  }

  private put(key: string, record: CachedMatch): void {
    this.entries.delete(key);
    this.entries.set(key, record);
    while (this.entries.size > MAX_MATCHES) {
      const oldest = this.entries.keys().next().value;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  private persist(): void {
    if (!this.remember) { storage.remove(IMPORTED_MATCH_KEY); return; }
    const saved = [...this.entries.values()].flatMap(record =>
      record.stored && record.expires > this.now() && this.sources.has(record.sourceId) ? [record.stored] : []);
    storage.set(IMPORTED_MATCH_KEY, saved);
  }

  async resolve(entry: MusicQueueEntry, search: Search, signal: AbortSignal): Promise<EclipseTrack | null> {
    checkActive(signal);
    if (!entry.pendingMatch || !isTransferredTrack(entry) || !this.sources.has(entry.queueSourceId)) return null;
    const key = matchKey(entry);
    const cached = this.entries.get(key);
    if (cached && cached.expires > this.now()) {
      this.put(key, cached);
      return cached.track ? { ...cached.track } : null;
    }
    if (cached) this.entries.delete(key);
    const query = (entry.artist + ' ' + entry.title).trim();
    if (!entry.artist.trim() || !entry.title.trim() || query.length > 512 || /[\x00-\x1f\x7f]|:\/\//.test(query)) return null;
    const controller = new AbortController();
    let rejectCancelled!: (reason: unknown) => void;
    const cancelled = new Promise<never>((_, reject) => { rejectCancelled = reject; });
    const abort = () => { controller.abort(); rejectCancelled(new DOMException('', 'AbortError')); };
    const timer = setTimeout(() => { controller.abort(); rejectCancelled(new Error('Music matching timed out.')); }, SEARCH_TIMEOUT);
    signal.addEventListener('abort', abort, { once: true });
    try {
      if (signal.aborted) abort();
      const result = await Promise.race([Promise.resolve().then(() => {
        checkActive(controller.signal);
        return search(query, controller.signal);
      }), cancelled]);
      checkActive(signal);
      if (!this.sources.has(entry.queueSourceId)) return null;
      const match = findImportedTrackMatch(entry, result.tracks);
      const expires = this.now() + (match ? match.streamURL ? DIRECT_TTL : MATCH_TTL : MISS_TTL);
      const record: CachedMatch = { sourceId: entry.queueSourceId, track: match ? { ...match } : null, expires };
      if (match && !match.streamURL) {
        const input = projected(entry, this.sources);
        const safeMatch = projected(resolvedImportedEntry(entry, match), this.sources);
        if (input?.pendingMatch && matchKey(input) === key && safeMatch && !safeMatch.pendingMatch &&
          findImportedTrackMatch(input, [safeMatch])) record.stored = { input, match: safeMatch, expires };
      }
      this.put(key, record);
      if (record.stored) this.persist();
      return match;
    } finally {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
    }
  }
}

/** Walk in the requested queue order, optionally wrapping once. A failed next
 * selection must not loop back to the currently playing track indefinitely. */
export function importedCandidateOrder(length: number, start: number, current = -1,
  wrap = false, direction: 1 | -1 = 1): number[] {
  if (start < 0 || start >= length) return [];
  const indexes: number[] = [];
  for (let i = 0; i < length; i++) {
    let at = start + i * direction;
    if (at < 0 || at >= length) {
      if (!wrap) break;
      at = (at + length) % length;
    }
    if (at === current && at !== start) break;
    indexes.push(at);
  }
  return indexes;
}

export type ImportedSelection = { entry: MusicQueueEntry | null; index: number; skipped: number[] };

/** Resolve only as far as the first available recording, not the entire playlist. */
export async function firstPlayableImportedEntry(queue: readonly MusicQueueEntry[], indexes: readonly number[],
  resolve: (entry: MusicQueueEntry, signal: AbortSignal) => Promise<EclipseTrack | null>, signal: AbortSignal,
  onProgress: (done: number, total: number) => void = () => {}): Promise<ImportedSelection> {
  const skipped: number[] = [];
  for (const at of indexes) {
    checkActive(signal);
    const entry = queue[at];
    if (!entry) continue;
    if (!entry.pendingMatch) return { entry, index: at, skipped };
    const match = await resolve(entry, signal);
    checkActive(signal);
    onProgress(skipped.length + 1, indexes.length);
    if (match) return { entry: resolvedImportedEntry(entry, match), index: at, skipped };
    skipped.push(at);
  }
  return { entry: null, index: -1, skipped };
}

/** Remove only confirmed missing occurrences, preserve all other ordering and duplicates. */
export function commitImportedSelection(queue: readonly MusicQueueEntry[], selection: ImportedSelection):
  { queue: MusicQueueEntry[]; index: number } | null {
  if (!selection.entry || selection.index < 0 || selection.index >= queue.length) return null;
  const missing = new Set(selection.skipped);
  const selected = selection.entry;
  let index = -1;
  const entries = queue.flatMap((entry, at) => {
    if (missing.has(at)) return [];
    if (at === selection.index) { index = at - selection.skipped.filter(skipped => skipped < at).length; return [selected]; }
    return [entry];
  });
  return index < 0 ? null : { queue: entries, index };
}

/** A small deterministic lookahead prevents a 1,000-track import from saturating the provider. */
export function importedLookahead(queue: readonly MusicQueueEntry[], index: number): MusicQueueEntry[] {
  return index < 0 ? [] : queue.slice(index + 1, index + 4).filter(entry => entry.pendingMatch);
}
