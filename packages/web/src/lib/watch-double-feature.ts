import { isWatchMovie } from './hosts/shell/watch-identities';
import type { TmdbTitle, WatchCollectionItem, WatchHistoryEntry } from './hosts/shell/stremio';

const genreIds = {
  action: 28, adventure: 12, animation: 16, comedy: 35, crime: 80, documentary: 99,
  drama: 18, family: 10751, fantasy: 14, history: 36, horror: 27, music: 10402,
  mystery: 9648, romance: 10749, 'science fiction': 878, thriller: 53, war: 10752, western: 37,
} as const;
type Genre = keyof typeof genreIds;
const countries = {
  korean: 'KR', japanese: 'JP', chinese: 'CN', taiwanese: 'TW', thai: 'TH',
  indian: 'IN', french: 'FR', italian: 'IT', spanish: 'ES', german: 'DE',
  british: 'GB', american: 'US', mexican: 'MX', brazilian: 'BR', australian: 'AU',
} as const;
type Country = keyof typeof countries;
const amounts: Record<string, number> = {one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8};
const genreMatcher = new RegExp(`\\b(${Object.keys(genreIds).join('|')}|sci[- ]fi)(?:s|ies)?\\b`, 'i');
const countryMatcher = new RegExp(`\\b(${Object.keys(countries).join('|')})\\b`, 'i');
export function doubleFeatureFilters(prompt: string) {
  const match = prompt.toLowerCase();
  const genreWord = match.replace(/\bcomedies\b/g, 'comedy').replace(/\bdocumentaries\b/g, 'documentary').replace(/\bmysteries\b/g, 'mystery').match(genreMatcher)?.[1];
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Canonical catalogue filter key, not display copy.
  const genre = (genreWord?.startsWith('sci') ? 'science fiction' : genreWord) as Genre | undefined;
  const country = match.match(countryMatcher)?.[1] as Country | undefined;
  const time = match.match(/\b(under|less than|up to|no more than|at most|within|max(?:imum)?(?: of)?)\s+(\d{1,3}(?:\.\d)?|one|two|three|four|five|six|seven|eight)\s*(hours?|hrs?|h|minutes?|mins?|m)\b/);
  const minutes = time ? Math.floor((amounts[time[2]] ?? Number(time[2])) * (/^h/.test(time[3]) ? 60 : 1)) : 240;
  return {genre, genreId: genre ? genreIds[genre] : undefined, originCountry: country ? countries[country] : undefined,
    minutes, exclusive: time?.[1] === 'under' || time?.[1] === 'less than'};
}
const movieId = (id: string) => id.replace(/^tmdb:(?=[1-9]\d{0,9}$)/, 'tmdb:movie:');
const namedYear = (title: string, year: string) => JSON.stringify([title.normalize('NFKC').trim().toLowerCase(), year]);
export type TimedFilm = TmdbTitle & {runtime: number};
export function doubleFeatureCandidates(
  titles: readonly TmdbTitle[], filters: ReturnType<typeof doubleFeatureFilters>,
  history: readonly WatchHistoryEntry[], queue: readonly WatchCollectionItem[],
) {
  const watched = history.filter(row => isWatchMovie(row.progress.mediaType));
  const unavailable = new Set([
    ...watched.flatMap(({progress}) => [progress.itemId, progress.videoId]),
    ...queue.filter(item => isWatchMovie(item.mediaType)).map(item => item.id),
  ].map(movieId));
  const watchedByYear = new Set(watched.flatMap(({progress}) => {
    const named = progress.title.match(/^(.+?)\s+\(([12]\d{3})\)$/);
    return named ? [namedYear(named[1], named[2])] : [];
  }));
  const films = titles.filter((film): film is TimedFilm => {
    const identities = [film.id, ...(film.imdbId ? [film.imdbId] : []), ...(film.identities ?? [])].map(movieId);
    const year = film.releaseInfo?.match(/^[12]\d{3}(?=\D|$)/)?.[0];
    if (film.mediaType !== 'movie' || !Number.isInteger(film.runtime) || !film.runtime || film.runtime < 1 ||
      identities.some(id => unavailable.has(id)) || (year && watchedByYear.has(namedYear(film.name, year)))
      || (filters.originCountry && !film.productionCountries?.includes(filters.originCountry))
      || (filters.genre && !film.genres?.some(genre => genre.toLowerCase() === filters.genre))) return false;
    identities.forEach(id => unavailable.add(id));
    return true;
  });
  const pairs: [string, string][] = [];
  films.forEach((film, left) => {
    films.slice(left + 1).forEach(second => {
      const total = film.runtime + second.runtime;
      if (filters.exclusive ? total < filters.minutes : total <= filters.minutes) pairs.push([film.id, second.id]);
    });
  });
  return {films, pairs};
}
