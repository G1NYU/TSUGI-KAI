/* eslint-disable lingui/no-unlocalized-strings -- public provider URL fields and index search grammar */
/** Explicit catalogue lookups, never inferred provider IDs or playback URLs. */
export function animeLookupTitle(value: string) {
  const title = value.trim().replace(/\s+/gu, ' ');
  return /[\p{L}\p{N}]/u.test(title) && !/[\x00-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069]/u.test(title)
    ? [...title].slice(0, 100).join('') : '';
}

export function myAnimeListSearchUrl(title: string) {
  const url = new URL('https://myanimelist.net/anime.php');
  url.searchParams.set('q', animeLookupTitle(title));
  url.searchParams.set('cat', 'anime');
  return url.href;
}

const quoted = (value: string) => '"' + value.replace(/["\\]/gu, '\\$&') + '"';

function musicBrainzSearch(type: 'recording' | 'release_group', query: string) {
  const url = new URL('https://musicbrainz.org/search');
  url.searchParams.set('query', query);
  url.searchParams.set('type', type);
  url.searchParams.set('method', 'advanced');
  return url.href;
}

export function musicBrainzRecordingSearchUrl(title: string, artist: string) {
  const cleanTitle = animeLookupTitle(title);
  const cleanArtist = animeLookupTitle(artist);
  return musicBrainzSearch('recording', 'recording:' + quoted(cleanTitle) + (cleanArtist ? ' AND artist:' + quoted(cleanArtist) : ''));
}

export function musicBrainzSoundtrackSearchUrl(series: string) {
  return musicBrainzSearch('release_group', 'releasegroup:' + quoted(animeLookupTitle(series)) + ' AND secondarytype:soundtrack');
}
