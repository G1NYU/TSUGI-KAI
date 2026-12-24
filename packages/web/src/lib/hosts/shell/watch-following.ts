import { readAnimeScheduleFollows } from './anime-schedule';
import type { WatchCollectionItem } from './stremio';
import { publicPresenceArtwork } from '../../presence-artwork';

export type WatchFollowScope = 'anime' | 'watch';
export type WatchFollow = Omit<WatchCollectionItem, 'name'> & { scope: WatchFollowScope; name?: string };
const limit = 512;

function storeKey(profileId: number) {
  if (!Number.isSafeInteger(profileId) || profileId < 1 || profileId > 0xffffffff) throw new Error('watch-follow-profile');
  return 'tsugi-watch-following-v1:' + profileId;
}

const validMal = (id: string) => /^mal:[1-9]\d{0,9}$/.test(id) && Number(id.slice(4)) <= 2147483647;
const validType = (type: string) => /^(?:movie|series|anime(?:\.[a-z0-9._-]{1,34})?)$/.test(type);
const clean = (value: unknown, length: number) =>
  typeof value === 'string' && value.trim() === value && value.length > 0 && value.length <= length && ![...value].some(char=>char.charCodeAt(0)<32||char.charCodeAt(0)===127);

export function watchFollowScope(item: Pick<WatchCollectionItem,'id'|'mediaType'>, anime: boolean): WatchFollowScope | undefined {
  if (!validType(item.mediaType)) return;
  return anime || item.mediaType.startsWith('anime') || /^(?:mal|kitsu|anilist):[1-9]\d{0,9}$/.test(item.id) ? 'anime' : 'watch';
}

export function watchFollowKey(item: Pick<WatchCollectionItem,'id'|'mediaType'>) {
  // A MAL ID identifies one anime across feeds, even when the previous
  // schedule-only store did not record the media type.
  return validMal(item.id) ? item.id : JSON.stringify([item.mediaType,item.id]);
}

function validate(value: unknown): WatchFollow {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) throw new Error('watch-follow-row');
  const { id, mediaType, scope, name, poster, background } = value as WatchFollow;
  if (!clean(id,512) || typeof mediaType !== 'string' || !validType(mediaType) ||
      (scope !== 'anime' && scope !== 'watch') || (scope === 'watch' && watchFollowScope({id,mediaType},false) !== 'watch') ||
      (name === undefined ? scope !== 'anime' || !validMal(id) : !clean(name,512))) {
    throw new Error('watch-follow-row');
  }
  return { id,mediaType,scope,name,poster:publicPresenceArtwork('video',poster),background:publicPresenceArtwork('video',background) };
}

export function readWatchFollowing(storage: Pick<Storage,'getItem'>, profileId: number): WatchFollow[] {
  const saved = storage.getItem(storeKey(profileId));
  if (saved === null) {
    // Migrate on the first successful follow/unfollow, without touching the old list.
    return [...readAnimeScheduleFollows(storage,profileId)].map(id => ({scope:'anime',id,mediaType:'series'}));
  }
  if (saved.length > 1_600_000) throw new Error('watch-follow-size');
  const parsed: unknown = JSON.parse(saved);
  if (!Array.isArray(parsed) || parsed.length > limit) throw new Error('watch-follow-size');
  const rows = parsed.map(validate);
  if (new Set(rows.map(watchFollowKey)).size !== rows.length) throw new Error('watch-follow-duplicate');
  return rows;
}

export function toggleWatchFollowing(storage: Pick<Storage,'getItem'|'setItem'>, profileId: number, entry: WatchFollow) {
  const row = validate(entry);
  const key = watchFollowKey(row);
  const current = readWatchFollowing(storage,profileId);
  const enabled = !current.some(existing => watchFollowKey(existing) === key);
  if (enabled && current.length >= limit) throw new Error('watch-follow-limit');
  const rows = enabled ? [row,...current] : current.filter(existing => watchFollowKey(existing) !== key);
  storage.setItem(storeKey(profileId),JSON.stringify(rows));
  return {rows,enabled};
}
