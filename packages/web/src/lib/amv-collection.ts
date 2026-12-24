import { storyVideoId } from '../app/read/story-state';

const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const MAX_ENTRIES = 256;
const MAX_BYTES = 512 * 1024;
export const AMV_FIELDS = { url: 2048, title: 180, creator: 120, anime: 120, song: 180 } as const;

export type WatchAmv = { id: string; title: string; creator: string; anime: string; song?: string };
export type AmvDraft = Omit<WatchAmv, 'id'> & { url: string };
export type AmvFailure = 'link' | 'labels' | 'duplicate' | 'limit' | 'storage';
type Store = Pick<Storage, 'getItem' | 'setItem'>;

export class AmvCollectionError extends Error {
  constructor(public readonly reason: AmvFailure) {
    super(reason);
    this.name = 'AmvCollectionError';
  }
}

function amvStorageKey(profileId?: number): string {
  if (profileId === undefined) return 'tsugi-watch-amvs-v1:local';
  if (!Number.isSafeInteger(profileId) || profileId < 1) throw new AmvCollectionError('storage');
  return 'tsugi-watch-amvs-v1:profile-' + profileId;
}

export function youtubeAmvUrl(id: string): string {
  if (!VIDEO_ID.test(id)) throw new AmvCollectionError('link');
  // Never preserve routing, playlist, credential or tracking parameters.
  return 'https://www.youtube.com/watch?v=' + id;
}

function readLabels(value: Record<string, unknown>, error: AmvFailure): Omit<WatchAmv, 'id'> {
  const clean = (key: 'title' | 'creator' | 'anime' | 'song', required: boolean): string => {
    const raw = value[key];
    if (key === 'song' && raw === undefined) return '';
    if (typeof raw !== 'string' || raw.length > AMV_FIELDS[key] || CONTROL.test(raw) || (required && !raw.trim()))
      throw new AmvCollectionError(error);
    return raw.trim();
  };
  const song = clean('song', false);
  return {
    title: clean('title', true), creator: clean('creator', true), anime: clean('anime', false),
    ...(song ? { song } : {}),
  };
}

function object(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new AmvCollectionError('storage');
  return value as Record<string, unknown>;
}

export function parseAmvCollection(raw: string | null): WatchAmv[] {
  if (raw === null) return [];
  if (raw.length > MAX_BYTES || new TextEncoder().encode(raw).length > MAX_BYTES)
    throw new AmvCollectionError('storage');
  try {
    const root = object(JSON.parse(raw));
    if (root.version !== 1 || !Array.isArray(root.rows) || root.rows.length > MAX_ENTRIES)
      throw new AmvCollectionError('storage');
    const seen = new Set<string>();
    return root.rows.map((value: unknown) => {
      const row = object(value);
      if (typeof row.id !== 'string' || !VIDEO_ID.test(row.id) || seen.has(row.id)) throw new AmvCollectionError('storage');
      seen.add(row.id);
      return { id: row.id, ...readLabels(row, 'storage') };
    });
  } catch {
    // Do not silently drop malformed entries and later overwrite the list.
    throw new AmvCollectionError('storage');
  }
}

export function readWatchAmvs(store: Store, profileId?: number): WatchAmv[] {
  try {
    return parseAmvCollection(store.getItem(amvStorageKey(profileId)));
  } catch {
    throw new AmvCollectionError('storage');
  }
}

function writeWatchAmvs(store: Store, profileId: number | undefined, rows: WatchAmv[]): WatchAmv[] {
  try {
    const key = amvStorageKey(profileId);
    const raw = JSON.stringify({ version: 1, rows });
    if (new TextEncoder().encode(raw).length > MAX_BYTES) throw new AmvCollectionError('limit');
    store.setItem(key, raw);
    if (store.getItem(key) !== raw) throw new AmvCollectionError('storage');
    return rows;
  } catch (reason) {
    if (reason instanceof AmvCollectionError) throw reason;
    throw new AmvCollectionError('storage');
  }
}

export function addWatchAmv(store: Store, profileId: number | undefined, draft: AmvDraft): WatchAmv[] {
  const id = storyVideoId(draft.url);
  if (!id) throw new AmvCollectionError('link');
  const label = readLabels(draft, 'labels');
  const entries = readWatchAmvs(store, profileId);
  if (entries.some(item => item.id === id)) throw new AmvCollectionError('duplicate');
  if (entries.length >= MAX_ENTRIES) throw new AmvCollectionError('limit');
  return writeWatchAmvs(store, profileId, [{ id, ...label }, ...entries]);
}

export function removeWatchAmv(store: Store, profileId: number | undefined, id: string): WatchAmv[] {
  const entries = readWatchAmvs(store, profileId);
  if (!entries.some(item => item.id === id)) return entries;
  return writeWatchAmvs(store, profileId, entries.filter(item => item.id !== id));
}

const normalize = (value: string) => value.trim().normalize('NFKC').toLowerCase();
export type AmvFacetField = 'anime' | 'creator' | 'song';
export type AmvFacet = { key: string; label: string; count: number };
export type AmvScope = { field: AmvFacetField; key: string; label: string };

export function amvFacets(rows: readonly WatchAmv[], field: AmvFacetField): AmvFacet[] {
  const values = new Map<string, AmvFacet>();
  for (const row of rows) {
    const label = row[field];
    if (!label) continue;
    const key = normalize(label);
    const existing = values.get(key);
    if (existing) existing.count += 1;
    else values.set(key, { key, label, count: 1 });
  }
  return [...values.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label));
}

export function amvAnimeFilters(rows: readonly WatchAmv[]): { key: string; label: string }[] {
  return amvFacets(rows, 'anime').map(({ key, label }) => ({ key, label }))
    .sort((a, b) => a.label.localeCompare(b.label));
}

export function filterWatchAmvs(rows: readonly WatchAmv[], query: string, anime?: string, scope?: AmvScope): WatchAmv[] {
  const words = normalize(query).split(/\s+/).filter(Boolean);
  return rows.filter(row => (!anime || normalize(row.anime) === anime)
    && (!scope || normalize(row[scope.field] ?? '') === scope.key)
    && words.every(word => [row.title, row.creator, row.anime, row.song ?? ''].some(value => normalize(value).includes(word))));
}
