import { describe, expect, it } from 'vitest';
import { doubleFeatureCandidates, doubleFeatureFilters } from '../src/lib/watch-double-feature';
import type { TmdbTitle, WatchCollectionItem, WatchHistoryEntry } from '../src/lib/hosts/shell/stremio';

const movie = (tmdbId: number, runtime: number | undefined, rest: Partial<TmdbTitle> = {}): TmdbTitle => ({
  tmdbId, id: `tmdb:movie:${tmdbId}`, imdbId: `tt${tmdbId}`, name: `Film ${tmdbId}`, mediaType: 'movie',
  runtime, productionCountries: ['KR'], genres: ['Thriller'], ...rest,
});
const history = (itemId: string): WatchHistoryEntry => ({
  updatedAt: 1, progress: {itemId, videoId: itemId, mediaType: 'movie', title: 'Film', episodeTitle: null,
    positionMs: 1200, durationMs: 120000, completed: false},
});

describe('Watch double features', () => {
  it('interprets the requested catalogue filters and strict runtime cutoff', () => {
    expect(doubleFeatureFilters("Two Korean thrillers under four hours, nothing I've seen")).toEqual({
      genre: 'thriller', genreId: 53, originCountry: 'KR', minutes: 240, exclusive: true,
    });
    expect(doubleFeatureFilters('British comedies up to 3.5 hours')).toMatchObject({
      genreId: 35, originCountry: 'GB', minutes: 210, exclusive: false,
    });
    expect(doubleFeatureFilters('Japanese sci-fi max 220 min')).toMatchObject({
      genreId: 878, originCountry: 'JP', minutes: 220, exclusive: false,
    });
  });
  it('rejects unknown runtime, wrong country or genre, duplicate identity, watched films and already queued titles', () => {
    const filters = doubleFeatureFilters('Korean thrillers under four hours');
    const queue: WatchCollectionItem[] = [movie(7, 99)];
    const {films, pairs} = doubleFeatureCandidates([
      movie(1, 100), movie(2, 120), movie(3, undefined), movie(4, 90, {productionCountries: ['US']}),
      movie(5, 90, {genres: ['Comedy']}), movie(6, 90), movie(7, 90),
      movie(8, 90, {imdbId: 'tt1'}), movie(9, 90, {mediaType: 'series'}),
    ], filters, [history('tt6')], queue);
    expect(films.map(film => film.id)).toEqual(['tmdb:movie:1', 'tmdb:movie:2']);
    expect(pairs).toEqual([['tmdb:movie:1', 'tmdb:movie:2']]);
    expect(queue).toHaveLength(1);
  });
  it('excludes canonical and legacy aliases without guessing a title’s release year', () => {
    const titles = [
      movie(10, 90), movie(11, 90, {imdbId: undefined, identities: ['tt101']}),
      movie(12, 90, {name: 'After Dark', releaseInfo: '2021-11-18'}),
      movie(13, 90, {name: 'After Dark', releaseInfo: '2000-09-10'}), movie(14, 90),
    ];
    const rows = [
      history('tmdb:10'),
      {...history('old-catalogue:77'), progress: {...history('old-catalogue:77').progress, videoId: 'tt101'}},
      {...history('old-catalogue:78'), progress: {...history('old-catalogue:78').progress, title: 'After Dark (2021)'}},
    ];
    expect(doubleFeatureCandidates(titles, doubleFeatureFilters('thrillers'), rows, []).pairs)
      .toEqual([['tmdb:movie:13', 'tmdb:movie:14']]);
  });
  it('does not silently relax the exact runtime budget', () => {
    const titles = [movie(1, 110), movie(2, 130)];
    expect(doubleFeatureCandidates(titles, doubleFeatureFilters('under four hours'), [], []).pairs).toEqual([]);
    expect(doubleFeatureCandidates(titles, doubleFeatureFilters('up to four hours'), [], []).pairs).toHaveLength(1);
    expect(doubleFeatureCandidates(titles, doubleFeatureFilters('under 0 hours'), [], []).pairs).toEqual([]);
  });
});
