import { storage } from '../storage';

export type FollowedArtist = { sourceId: string; artistId: string; title: string };
const KEY = 'tsugi-followed-music-artists-v1';
const MAX_FOLLOWS = 500;

function readFollow(value: unknown): FollowedArtist | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return;
  const row = value as Partial<FollowedArtist>;
  if (typeof row.sourceId !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(row.sourceId)
      || typeof row.artistId !== 'string' || !/^[A-Za-z0-9_.:-]{1,250}$/.test(row.artistId)
      || /^(?:file|blob|data):/i.test(row.artistId) || row.artistId === '.' || row.artistId === '..'
      || typeof row.title !== 'string' || !row.title.trim() || row.title.length > 200
      || /[\u0000-\u001f\u007f]|:\/\//.test(row.title)) return;
  return { sourceId: row.sourceId, artistId: row.artistId, title: row.title.trim() };
}

export function sameFollowedArtist(a: FollowedArtist, b: FollowedArtist): boolean {
  return a.sourceId === b.sourceId && a.artistId === b.artistId;
}

export function readFollowedArtists(): FollowedArtist[] {
  const values = storage.get<unknown>(KEY);
  if (!Array.isArray(values)) return [];
  const unique = new Map<string, FollowedArtist>();
  for (const raw of values.slice(0, MAX_FOLLOWS)) {
    const row = readFollow(raw);
    if (!row) continue;
    const key = row.sourceId + '/' + row.artistId;
    if (!unique.has(key)) unique.set(key, row);
  }
  return [...unique.values()];
}

/** Local navigation preference, never a provider-account subscription. Keep
 * provider-issued identity and a display label only; no tracks or artwork. */
export function writeArtistFollowing(artist: FollowedArtist, following: boolean): FollowedArtist[] | null {
  const safe = readFollow(artist);
  if (!safe) return null;
  const latest = readFollowedArtists();
  const exists = latest.some(row => sameFollowedArtist(row, safe));
  if (following === exists) return latest;
  if (following && latest.length >= MAX_FOLLOWS) return null;
  const next = following ? [...latest, safe] : latest.filter(row => !sameFollowedArtist(row, safe));
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
    return next;
  } catch { return null; }
}
