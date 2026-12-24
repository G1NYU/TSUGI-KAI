import { isEclipseCatalogueId, safeCatalogueLinks, type EclipseCatalogItem, type EclipseTrack } from './eclipse';
import { exactDiscoveryTrack } from './metadata-discovery';
import type { MusicProvider } from './providers';

const display = (text: string) => text.trim().normalize('NFC').replace(/\s+/gu, ' ');
const identity = (text: string) => display(text).toLowerCase();
const publicLabel = (label: unknown): label is string => typeof label === 'string' &&
  !!label.trim() && label.length <= 160 && !/[\x00-\x1f\x7f]|:\/\/|(?:^|\s)(?:blob:|data:|bearer\s)/i.test(label);

export function recommendationArtistName(track: EclipseTrack): string | undefined {
  return publicLabel(track.artist) ? display(track.artist) : undefined;
}

export type RecommendationArtist = { item: EclipseCatalogItem; metadata: boolean };
/** Artist navigation only. Cross-provider fallback requires the exact recording
 * and its provider-issued artist link, not a foreign artist-name search. */
export async function resolveRecommendationArtist(
  track: EclipseTrack,
  owner: Pick<MusicProvider, 'search'>,
  metadata: Pick<MusicProvider, 'search'> | undefined,
  signal: AbortSignal,
): Promise<RecommendationArtist | undefined> {
  const name = recommendationArtistName(track);
  if (!name || signal.aborted) return;
  const exactName = identity(name);
  try {
    const result = await owner.search(name, signal, undefined, false, 'artists');
    if (signal.aborted) return;
    const matches = new Map(result.artists.filter(item => item.type === 'artist' &&
      isEclipseCatalogueId(item.id) && publicLabel(item.title) && identity(item.title) === exactName)
      .map(item => [item.id, item]));
    if (matches.size === 1) return { item: matches.values().next().value!, metadata: false };
  } catch { /* The owning provider might only publish tracks. */ }
  if (!metadata || !publicLabel(track.title) || signal.aborted) return;
  try {
    const result = await metadata.search(display(track.title) + ' ' + name, signal, undefined, false, 'songs');
    if (signal.aborted) return;
    const match = exactDiscoveryTrack(track, result.tracks);
    const links = safeCatalogueLinks(match).artistLinks?.filter(link => identity(link.title) === exactName);
    if (links?.length === 1) {
      const { id, title } = links[0];
      return { item: { id, title, type: 'artist' }, metadata: true };
    }
  } catch { /* Keep the original track and navigation untouched. */ }
}

export function recommendationAlbumName(track: EclipseTrack): string | undefined {
  return publicLabel(track.album) && recommendationArtistName(track) ? display(track.album) : undefined;
}

export type RecommendationAlbum = { item: EclipseCatalogItem; metadata: boolean };

/** Album navigation requires a unique release from the owning catalogue.
 * A metadata fallback must link the exact recording to the named release. */
export async function resolveRecommendationAlbum(
  track: EclipseTrack,
  owner: Pick<MusicProvider, 'search'>,
  metadata: Pick<MusicProvider, 'search'> | undefined,
  signal: AbortSignal,
): Promise<RecommendationAlbum | undefined> {
  const name = recommendationAlbumName(track), artist = recommendationArtistName(track);
  if (!name || !artist || signal.aborted) return;
  const exactName = identity(name), exactArtist = identity(artist);
  try {
    const result = await owner.search(name + ' ' + artist, signal, undefined, false, 'albums');
    if (signal.aborted) return;
    const matches = new Map(result.albums.filter(item => item.type === 'album' &&
      isEclipseCatalogueId(item.id) && publicLabel(item.title) && identity(item.title) === exactName &&
      publicLabel(item.artist) && identity(item.artist) === exactArtist)
      .map(item => [item.id, item]));
    if (matches.size === 1) return { item: matches.values().next().value!, metadata: false };
    if (matches.size > 1) return;
  } catch { /* The owning provider might only publish tracks. */ }
  if (!metadata || !publicLabel(track.title) || signal.aborted) return;
  try {
    const result = await metadata.search(display(track.title) + ' ' + artist, signal, undefined, false, 'songs');
    if (signal.aborted) return;
    const match = exactDiscoveryTrack(track, result.tracks);
    const link = safeCatalogueLinks(match).albumLink;
    if (match && publicLabel(match.artist) && identity(match.artist) === exactArtist &&
        link && identity(link.title) === exactName &&
        (!match.album || identity(match.album) === exactName)) {
      return { item: { id: link.id, title: link.title, artist, type: 'album' }, metadata: true };
    }
  } catch { /* Keep the original track and navigation untouched. */ }
}
