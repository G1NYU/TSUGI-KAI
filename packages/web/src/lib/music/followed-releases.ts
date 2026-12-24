import { isEclipseCatalogueId, type EclipseCatalogItem } from './eclipse';
import { YOUTUBE_MUSIC_ID } from './connections';
import type { FollowedArtist } from './followed-artists';

export type FollowedRelease = { artist: FollowedArtist; album: EclipseCatalogItem; year: number };
export type FollowedReleasesResult = { items: FollowedRelease[]; checked: number; failed: number; next?: number };

export async function loadFollowedReleases(artists: FollowedArtist[], advance: number,
  getAlbums: (artist: FollowedArtist, signal: AbortSignal) => Promise<EclipseCatalogItem[]>,
  signal: AbortSignal): Promise<FollowedReleasesResult> {
  const offset = Number.isSafeInteger(advance) && advance >= 0 ? Math.min(artists.length, advance) : 0;
  const batch = artists.slice(offset, offset + 8);
  const items = new Map<string, FollowedRelease>();
  let failed = 0;
  for (const artist of batch) {
    signal.throwIfAborted();
    try {
      const albums = await getAlbums(artist, signal);
      signal.throwIfAborted();
      const dated = albums.flatMap(album => album.type === 'album' &&
        (artist.sourceId === YOUTUBE_MUSIC_ID ? /^MPRE[\w-]{1,175}$/.test(album.id) : isEclipseCatalogueId(album.id)) &&
        album.year && /^(?:19|20)\d{2}$/.test(album.year) ? [{ artist, album, year: +album.year }] : []);
      for (const row of dated.sort((a, b) => b.year - a.year).slice(0, 4)) {
        const key = row.artist.sourceId + '/' + row.album.id;
        if (!items.has(key)) items.set(key, row);
      }
    } catch (error) {
      if (signal.aborted) throw error;
      failed++;
    }
  }
  return { items: [...items.values()].sort((a, b) => b.year - a.year),
    checked: batch.length, failed, next: offset + batch.length < artists.length ? offset + batch.length : undefined };
}
