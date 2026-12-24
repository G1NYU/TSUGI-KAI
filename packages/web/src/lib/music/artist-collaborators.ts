import { safeCatalogueLinks, type EclipseCatalogItem, type EclipseTrack } from './eclipse';

/** Derive only explicit co-credits from a provider-owned artist's loaded
 * tracks. Similar artists and equal display names are not evidence. */
export function creditedYouTubeCollaborators(tracks: readonly EclipseTrack[], artistId: string): EclipseCatalogItem[] {
  if (!/^UC[\w-]{1,175}$/.test(artistId)) return [];
  const artists = new Map<string, EclipseCatalogItem>();
  for (const track of tracks) {
    const credits = safeCatalogueLinks(track).artistLinks;
    if (!credits?.some(credit => credit.id === artistId)) continue;
    for (const credit of credits) {
      if (credit.id === artistId || artists.has(credit.id)) continue;
      artists.set(credit.id, { id: credit.id, type: 'artist', title: credit.title });
      if (artists.size === 24) return [...artists.values()];
    }
  }
  return [...artists.values()];
}
