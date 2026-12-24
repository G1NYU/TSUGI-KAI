/* Adapted from RE-Harbor's Refract identity helper and playback hint:
 * https://github.com/G1NYU/RE-Harbor/blob/b81ee522fbb931be0c1d3b63691c7bcb37b030ef/src/lib/refract/identity.ts
 * https://github.com/G1NYU/RE-Harbor/blob/b81ee522fbb931be0c1d3b63691c7bcb37b030ef/src/views/player/hooks/use-resume-autosave.ts
 *
 * MIT License
 * Copyright (c) 2026 Harbor
 * Permission is hereby granted, free of charge, to any person obtaining a copy
 * of this software and associated documentation files (the "Software"), to deal
 * in the Software without restriction, including without limitation the rights
 * to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
 * copies of the Software, and to permit persons to whom the Software is
 * furnished to do so, subject to the following conditions:
 * The above copyright notice and this permission notice shall be included in all
 * copies or substantial portions of the Software.
 * THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
 * IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
 * FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
 * AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
 * LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
 * OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
 * SOFTWARE.
 */
import type { AddonMetadata, CatalogPage, RefractWatchHint, WatchPlayback } from './stremio';
import { isWatchMovie } from './watch-identities';

type Kind = 'movie' | 'episode';
type External = { type: 'imdb' | 'tmdb' | 'tvdb'; id: string; externalId: string };
const entryId = /^(?:kitsu|mal|anilist|anidb):/;
const maxNumber = 0xffffffff;
const numberValid = (n: unknown, min: number): n is number =>
  typeof n === 'number' && Number.isInteger(n) && n >= min && n <= maxNumber;

/** Harbor's exact-ID contract; Stremio's untyped TMDB IDs are allowed only
 * with the explicit movie/episode kind. Never search by the display title. */
export function parseRefractHistoryId(raw: string, kind: Kind): External | null {
  const imdb = /^(?:imdb:)?(tt[0-9]{1,12})$/.exec(raw);
  if (imdb) return { type: 'imdb', id: imdb[1], externalId: imdb[1] };
  const tmdb = /^tmdb:(?:(movie|tv):)?([1-9][0-9]{0,9})$/.exec(raw);
  const media = kind === 'movie' ? 'movie' : 'tv';
  if (tmdb && (!tmdb[1] || tmdb[1] === media) && numberValid(Number(tmdb[2]), 1))
    return { type: 'tmdb', id: tmdb[2], externalId: 'tmdb:' + media + ':' + tmdb[2] };
  const tvdb = /^tvdb:([1-9][0-9]{0,9})$/.exec(raw);
  if (tvdb && kind === 'episode' && numberValid(Number(tvdb[1]), 1))
    return { type: 'tvdb', id: tvdb[1], externalId: 'tvdb:' + tvdb[1] };
  return null;
}

// Native anime numbering is not interchangeable with IMDb season/episode numbering.
// Same helper as RE-Harbor, with TSUGI's native u32 bounds.
export function refractMappedEpisodes(
  episodes: Array<{ imdbSeason?: number; imdbEpisode?: number }>,
): Array<{ season: number; episode: number }> | undefined {
  const mapped = episodes.map(({ imdbSeason, imdbEpisode }) => ({
    season: imdbSeason,
    episode: imdbEpisode,
  }));
  if (!mapped.length || mapped.some(({ season, episode }) =>
    !numberValid(season, 0) || !numberValid(episode, 1))) return undefined;
  return mapped.map(({ season, episode }) => ({ season: season!, episode: episode! }));
}

export function refractTitleIds(item: CatalogPage['items'][number], metadata: AddonMetadata | null, enriched?: Pick<CatalogPage['items'][number], 'id' | 'imdbId' | 'identities'> | null): string[] {
  const valid = (id: string | undefined): id is string => typeof id === 'string' &&
      !!(parseRefractHistoryId(id, 'movie') || parseRefractHistoryId(id, 'episode'));
  const ids = [item.id, item.imdbId, ...(item.identities ?? []), metadata?.id, ...(metadata?.identities ?? [])].filter(valid);
  // A late enrichment response may belong to a previous title. Only extend
  // aliases if the returned title shares an already verified identifier.
  if (enriched) {
    const more = [enriched.id, enriched.imdbId, ...(enriched.identities ?? [])].filter(valid);
    const same = (a: string, b: string) => (['movie','episode'] as const).some(kind => {
      const first = parseRefractHistoryId(a, kind), second = parseRefractHistoryId(b, kind);
      return first !== null && second !== null && first.externalId === second.externalId;
    });
    if (more.some(a => ids.some(b => same(a,b)))) ids.push(...more);
  }
  return [...new Set(ids)].slice(0, 16);
}

/** Keep the player-selected local item/video untouched. Just as Harbor passes
 * RefractHint to recordRefractWatch, capture a separate exact external identity
 * for each current episode, never reusing the previous episode's hint. */
export function refractPlaybackHint(playback: Pick<WatchPlayback, 'mediaType' | 'itemId' | 'videoId' | 'videos' | 'routes' | 'refractTitleIds' | 'anime'>): RefractWatchHint | undefined {
  const kind: Kind = isWatchMovie(playback.mediaType) || (playback.mediaType === 'anime' && playback.itemId === playback.videoId) ? 'movie' : 'episode';
  const primary = parseRefractHistoryId(playback.itemId, kind);
  const aliases = [playback.itemId, ...(playback.refractTitleIds ?? [])]
    .map(id => parseRefractHistoryId(id, kind)).filter((id): id is External => id !== null);
  const accepted: External[] = [];
  for (const type of ['imdb', 'tmdb', 'tvdb'] as const) {
    const group = aliases.filter(id => id.type === type);
    if (primary?.type === type) accepted.push(primary);
    else if (group.length && group.every(id => id.id === group[0].id)) accepted.push(group[0]);
  }
  const exact = (raw: string) => {
    const id = parseRefractHistoryId(raw, kind);
    return id && accepted.some(a => a.externalId === id.externalId) ? id : null;
  };
  if (kind === 'movie') {
    const id = exact(playback.videoId);
    if (id) return { externalId: id.externalId };
    if (playback.videoId === playback.itemId && accepted.length) return { externalId: accepted[0].externalId };
    return undefined;
  }
  const selected = playback.videos.find(video => video.id === playback.videoId);
  const nativeNumbering = entryId.test(playback.itemId) || entryId.test(playback.videoId);
  const exactEpisode = (raw: string): RefractWatchHint | undefined => {
    const match = /^(.*):([0-9]+):([0-9]+)$/.exec(raw);
    if (!match) return undefined;
    // A selected canonical video from the current anime metadata may name a
    // different IMDb season entry than the parent catalogue title. Only the
    // actual selected row may establish this identity, never an arbitrary route.
    const selectedAnime = !!selected && raw === selected.id &&
      (playback.anime || nativeNumbering || playback.mediaType.startsWith('anime'));
    const id = exact(match[1]) ?? (selectedAnime ? parseRefractHistoryId(match[1], kind) : null);
    const season = Number(match[2]), episode = Number(match[3]);
    if (!id || !numberValid(season, 0) || !numberValid(episode, 1)) return undefined;
    return { externalId: id.externalId, season, episode };
  };
  // An exact canonical video ID from the selected metadata is stronger than
  // a local entry-relative number, including when item and video namespaces differ.
  const direct = exactEpisode(playback.videoId);
  if (direct) return direct;
  if (!selected) return undefined;
  const mapped = refractMappedEpisodes([selected]);
  const imdb = accepted.find(id => id.type === 'imdb');
  if (mapped && imdb) return { externalId: imdb.externalId, ...mapped[0] };
  // Harbor requires explicit mapped coordinates for native anime numbering.
  // Leave unsupported entries to the native AniZip resolver, never assume S1.
  if (nativeNumbering || playback.mediaType.startsWith('anime') || playback.anime) return undefined;
  if (!numberValid(selected.season, 0) || !numberValid(selected.episode, 1) ||
      playback.videos.filter(v => v.season === selected.season && v.episode === selected.episode).length !== 1) return undefined;
  for (const route of [...(playback.routes ?? []), ...(selected.routes ?? [])]) {
    const candidate = exactEpisode(route.videoId);
    if (candidate?.season === selected.season && candidate.episode === selected.episode) return candidate;
  }
  // With normal provider numbering use the selected title's namespace first.
  const id = primary ?? imdb;
  return id ? { externalId: id.externalId, season: selected.season, episode: selected.episode } : undefined;
}
