/* eslint-disable lingui/no-unlocalized-strings -- storage schema and provider identifiers */
import { createMusicPlaylist, isTransferredTrack, type MusicPlaylist, type SavedMusicTrack } from './library';
import { safeCatalogueLinks, type MusicCatalogueLinks } from './eclipse';
import { nativeMusicSourceId, YOUTUBE_MUSIC_ID } from './connections';

export const MUSIC_QUEUE_KEY = 'tsugi-music-queue-v1';
export const LOCAL_QUEUE_SOURCE = 'tsugi-local';
const MAX_ENTRIES = 1000;
const MAX_SECONDS = 86400;
export type PersistedQueueTrack = MusicCatalogueLinks & {
  queueSourceId: string; id: string; title: string; artist: string;
  album?: string; duration?: number; isrc?: string; recordingType?: 'song' | 'video'; playNext?: true; pendingMatch?: true; eclipseOnly?: true; searchContinuation?: true;
};
export type MusicQueueSnapshot = {
  version: 1 | 2; queue: PersistedQueueTrack[]; index: number; position: number;
  shuffle: boolean; repeat: 'off' | 'all' | 'one';
};
const object = (value: unknown): Record<string, unknown> =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
const text = (value: unknown, limit: number): string | undefined =>
  typeof value === 'string' && value.length <= limit && !/[\x00-\x1f\x7f]|:\/\/|(?:^|\s)(?:blob:|data:|bearer\s)/i.test(value) ? value : undefined;
const seconds = (value: unknown): number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.min(MAX_SECONDS, value) : 0;

function project(value: unknown, sources: ReadonlySet<string>, allowPending: boolean): PersistedQueueTrack | null {
  const row = object(value);
  const source = row.queueSourceId;
  const id = row.id;
  if (typeof source !== 'string' || typeof id !== 'string') return null;
  // Only permanent content-addressed Vault copies survive a local session.
  if (source === LOCAL_QUEUE_SOURCE ? !/^vault-audio:[a-f0-9]{64}$/.test(id) :
    !sources.has(source) || !/^[a-f\d-]{32,40}$/i.test(source) || !/^[A-Za-z0-9_.:-]{1,350}$/.test(id)) return null;
  const title = text(row.title, 220);
  const artist = text(row.artist, 220);
  if (!title?.trim() || artist === undefined) return null;
  const track: PersistedQueueTrack = { queueSourceId: source, id, title, artist,
    ...(row.pendingMatch === true ? {}
      : source === YOUTUBE_MUSIC_ID && /^[\w-]{11}$/.test(id) ? safeCatalogueLinks(row)
      : safeCatalogueLinks(row, { provider: 'eclipse', sourceId: source })) };
  if (row.pendingMatch === true) {
    if (!allowPending || source === LOCAL_QUEUE_SOURCE || !isTransferredTrack(track)) return null;
    track.pendingMatch = true;
  }
  const album = text(row.album, 220), isrc = text(row.isrc, 40);
  if (album) track.album = album;
  if (isrc && /^[A-Za-z0-9-]+$/.test(isrc)) track.isrc = isrc;
  if (seconds(row.duration) > 0) track.duration = seconds(row.duration);
  if (row.recordingType === 'song' || row.recordingType === 'video') track.recordingType = row.recordingType;
  if (row.playNext === true) track.playNext = true;
  if (row.eclipseOnly === true && !track.pendingMatch && source !== LOCAL_QUEUE_SOURCE && !nativeMusicSourceId(source)) track.eclipseOnly = true;
  if (row.searchContinuation === true && !track.pendingMatch && source !== LOCAL_QUEUE_SOURCE && !nativeMusicSourceId(source)) track.searchContinuation = true;
  // Never copy artwork, stream URLs, provider manifests, or extra fields.
  return track;
}

/** Project an untrusted snapshot or live queue to device-local metadata only.
 * Filtering preserves order and remaps the exact selected occurrence, even for duplicates. */
export function musicQueueSnapshot(value: unknown, sources: ReadonlySet<string>): MusicQueueSnapshot {
  const raw = object(value);
  const queue: PersistedQueueTrack[] = [];
  let index = -1;
  const knownVersion = raw.version === 1 || raw.version === 2;
  if (knownVersion && Array.isArray(raw.queue)) {
    raw.queue.slice(0, MAX_ENTRIES).forEach((value, at) => {
      const track = project(value, sources, raw.version === 2);
      if (!track) return;
      if (at === raw.index && !track.pendingMatch) index = queue.length;
      queue.push(track);
    });
  }
  let position = index < 0 ? 0 : seconds(raw.position);
  const duration = queue[index]?.duration;
  if (duration && position >= duration - 0.25) position = 0;
  // Older builds must never interpret a metadata-only ID as a playback ID.
  return { version: queue.some(track => track.pendingMatch) ? 2 : 1, queue, index, position, shuffle: knownVersion && raw.shuffle === true,
    repeat: knownVersion && (raw.repeat === 'all' || raw.repeat === 'one') ? raw.repeat : 'off' };
}

/** Create a separate Library snapshot. Never silently omit an occurrence or
 * reinterpret a metadata-only imported ID as a playback ID. */
export function playlistFromMusicQueue(name: string, rows: readonly unknown[], sources: ReadonlySet<string>): MusicPlaylist | null {
  if (!name.trim() || name.trim().length > 80 || rows.length < 1 || rows.length > MAX_ENTRIES) return null;
  const tracks: SavedMusicTrack[] = [];
  for (const row of rows) {
    const safe = project(row, sources, true);
    if (!safe) return null;
    const { queueSourceId, pendingMatch, playNext, eclipseOnly, searchContinuation, ...track } = safe;
    // Priority and fallback policy belong to the live queue.
    void playNext;
    void eclipseOnly;
    void searchContinuation;
    const sourceId = queueSourceId === LOCAL_QUEUE_SOURCE || pendingMatch ? undefined : queueSourceId;
    tracks.push({ ...track, sourceId });
  }
  return { ...createMusicPlaylist(name), tracks };
}
