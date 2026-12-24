import { storage } from '../storage';
import type { MusicPlaylist, SavedMusicTrack } from './library';
import type { RecentMusicPlay } from './history';
import { LOCAL_QUEUE_SOURCE } from './queue-persistence';

export const SMART_RULES = ['liked', 'recent', 'unplayed', 'local'] as const;
export type SmartRule = (typeof SMART_RULES)[number];
export type SmartPlaylist = { id: string; name: string; rules: SmartRule[] };
export type SmartTrack = { key: string; track: SavedMusicTrack; liked: boolean; local: boolean; available: boolean };
export type SmartActivity = Record<string, { firstSeen?: number; played?: true }>;

const PLAYLIST_KEY = 'tsugi-smart-playlists-v1';
const ACTIVITY_KEY = 'tsugi-smart-library-activity-v1';
const MAX_PLAYLISTS = 50;
const MAX_ACTIVITY = 10000;
const RECENT_WINDOW = 30 * 24 * 60 * 60 * 1000;

function decodePlaylists(value: unknown): SmartPlaylist[] {
  if (!Array.isArray(value)) return [];
  const ids = new Set<string>();
  return value.slice(0, MAX_PLAYLISTS).flatMap(item => {
    const id = typeof item?.id === 'string' ? item.id.slice(0, 100) : '';
    const name = typeof item?.name === 'string' ? item.name.trim().slice(0, 80) : '';
    const rules = Array.isArray(item?.rules) ? SMART_RULES.filter(rule => item.rules.includes(rule)) : [];
    if (!id || ids.has(id) || !name || !rules.length) return [];
    ids.add(id);
    return [{ id, name, rules }];
  });
}

export function readSmartPlaylists(): SmartPlaylist[] {
  return decodePlaylists(storage.get<unknown>(PLAYLIST_KEY));
}

export function saveSmartPlaylists(playlists: SmartPlaylist[]): SmartPlaylist[] | null {
  const clean = decodePlaylists(playlists);
  storage.set(PLAYLIST_KEY, clean);
  return JSON.stringify(readSmartPlaylists()) === JSON.stringify(clean) ? clean : null;
}

export function readSmartActivity(): SmartActivity {
  const value = storage.get<unknown>(ACTIVITY_KEY);
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).slice(0, MAX_ACTIVITY).flatMap(([key, activity]) => {
    if (key.length > 420 || !activity || typeof activity !== 'object') return [];
    const firstSeen = typeof activity.firstSeen === 'number' && Number.isSafeInteger(activity.firstSeen) && activity.firstSeen > 0 ? activity.firstSeen : undefined;
    const played = activity.played === true ? true : undefined;
    return firstSeen || played ? [[key, { firstSeen, played }]] : [];
  }));
}

export const smartTrackKey = (sourceId: string | undefined, id: string) => JSON.stringify([sourceId ?? '', id]);

export function smartLibraryTracks(playlists: MusicPlaylist[], localTracks: SavedMusicTrack[], connected: ReadonlySet<string>): SmartTrack[] {
  const localIds = new Set(localTracks.map(track => track.id));
  const results = new Map<string, SmartTrack>();
  function add(track: SavedMusicTrack, liked: boolean, local = false) {
    const sourceId = local || (!track.sourceId && /^(?:local|folder|vault-audio):/.test(track.id)) ? LOCAL_QUEUE_SOURCE : track.sourceId;
    const key = smartTrackKey(sourceId, track.id);
    const previous = results.get(key);
    if (previous) { previous.liked ||= liked; return; }
    const isLocal = sourceId === LOCAL_QUEUE_SOURCE;
    results.set(key, {
      key, track: { ...track, sourceId }, liked, local: isLocal,
      available: isLocal ? localIds.has(track.id) : !!sourceId && connected.has(sourceId),
    });
  }
  localTracks.forEach(track => add(track, false, true));
  playlists.forEach(list => list.tracks.forEach(track => add(track, list.id === 'tsugi-saved-tracks')));
  return [...results.values()];
}

/** First observed date for local library entries; listened records are provider-owned. */
export function updateSmartActivity(current: SmartActivity, tracks: readonly SmartTrack[], recent: readonly RecentMusicPlay[], now: number): SmartActivity {
  let next = current;
  function record(key: string, value: (previous: SmartActivity[string] | undefined) => SmartActivity[string] | undefined) {
    if (key.length > 420) return;
    const previous = next[key];
    const changed = value(previous);
    if (!changed || changed === previous) return;
    if (next === current) next = { ...current };
    next[key] = changed;
  }
  tracks.forEach(({ key }) => record(key, previous => previous?.firstSeen ? previous : { ...previous, firstSeen: now }));
  recent.forEach(({ sourceId, track }) => record(smartTrackKey(sourceId, track.id), previous => previous?.played ? previous : { ...previous, played: true }));
  if (next === current) return current;
  const entries = Object.entries(next);
  if (entries.length <= MAX_ACTIVITY) return next;
  const live = new Set(tracks.map(track => track.key));
  entries.sort(([a, x], [b, y]) => Number(live.has(b)) - Number(live.has(a)) || (y.firstSeen ?? 0) - (x.firstSeen ?? 0));
  return Object.fromEntries(entries.slice(0, MAX_ACTIVITY));
}

export function storeSmartActivity(activity: SmartActivity): void { storage.set(ACTIVITY_KEY, activity); }

export function previewSmartPlaylist(tracks: readonly SmartTrack[], rules: readonly SmartRule[], activity: SmartActivity, now: number): SmartTrack[] {
  if (!rules.length) return [];
  return tracks.filter(entry => rules.every(rule => {
    switch (rule) {
      case 'liked': return entry.liked;
      case 'local': return entry.local;
      case 'unplayed': return !activity[entry.key]?.played;
      case 'recent': {
        const firstSeen = activity[entry.key]?.firstSeen;
        return firstSeen !== undefined && firstSeen <= now && now - firstSeen < RECENT_WINDOW;
      }
    }
  }));
}

export function smartPlayableSnapshot(tracks: readonly SmartTrack[]): SavedMusicTrack[] {
  return tracks.filter(entry => entry.available).map(entry => ({ ...entry.track }));
}

export function clearSmartPlayHistory(current: SmartActivity): SmartActivity {
  const entries = Object.entries(current);
  if (!entries.some(([, entry]) => entry.played)) return current;
  return Object.fromEntries(entries.flatMap(([key, { firstSeen }]) => firstSeen ? [[key, { firstSeen }]] : []));
}
