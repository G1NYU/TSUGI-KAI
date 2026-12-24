import { describe, expect, it } from 'vitest';
import { tasteHistory, tasteJournalDays, unseenTasteTitles } from '../src/lib/hosts/shell/watch-taste';
import type { WatchHistoryEntry } from '../src/lib/hosts/shell/stremio';

function viewed(id: string, mediaType: string, updatedAt: number, title: string, completed = true, importedStremio = false, videoId = id): WatchHistoryEntry {
  return { progress: { itemId: id, mediaType, videoId, title, episodeTitle: null, positionMs: completed ? 60000 : 1000, durationMs: 60000, completed }, updatedAt, importedStremio };
}

describe('watch taste', () => {
  it('uses the newest two distinct completed local seeds of each kind', () => {
    const shelves = tasteHistory([
      viewed('tt3', 'movie', 100, 'Unfinished', false), viewed('tt7', 'movie', 98, 'Imported', true, true),
      viewed('tt10', 'movie', 90, 'One'), viewed('tt11', 'movie', 80, 'Two'), viewed('tt12', 'movie', 70, 'Three'),
      viewed('tt40', 'series', 110, 'Matched anime'), viewed('tt52', 'series', 75, 'Series'),
      viewed('kitsu:15', 'anime', 73, 'Kitsu work', true, false, 'kitsu:15:3'),
      viewed('kitsu:15', 'anime', 72, 'Kitsu work', true, false, 'kitsu:15:2'),
      viewed('mal:9', 'movie', 71, 'Anime film'), viewed('private:id', 'series', 200, 'Private'),
    ], [{ itemId: 'tt40', malId: 40, mediaType: 'series', name: 'Matched anime', sourceId: 1 }]);
    expect(shelves.anime.seeds.map(row => [row.id, row.malId])).toEqual([['tt40', 40], ['kitsu:15', undefined]]);
    expect(shelves.series.seeds.map(row => row.id)).toEqual(['tt52']);
    expect(shelves.movie.seeds.map(row => row.id)).toEqual(['tt10', 'tt11']);
    expect(shelves.movie.ids.has('tt3')).toBe(true);
    expect(shelves.movie.ids.has('tt7')).toBe(true);
  });

  it('omits watched title aliases, duplicate picks, invalid art and mismatched types', () => {
    const shelf = tasteHistory([viewed('tt11', 'movie', 5, 'Watched'), viewed('tmdb:17', 'movie', 2, 'The Écho')], []).movie;
    const good = { id: 'tmdb:movie:71', mediaType: 'movie', name: 'New One', poster: 'https://image.tmdb.org/t/p/w500/a.jpg', imdbId: 'tt71' };
    const filtered = unseenTasteTitles('movie', [
      { ...good, id: 'tmdb:movie:1', imdbId: 'tt11' },
      { ...good, id: 'tmdb:movie:17' },
      { ...good, id: 'tmdb:movie:19', name: 'THE E\u0301CHO!' },
      { ...good, id: 'tmdb:movie:21', poster: undefined },
      { ...good, mediaType: 'series' },
      good,
      { ...good, id: 'tmdb:movie:72', name: 'Alias of new one' },
    ], shelf);
    expect(filtered).toEqual([good]);
  });

  it('does not classify unmatched anime as regular movies or invent another catalogue identity', () => {
    const shelves = tasteHistory([viewed('anilist:1', 'movie', 1, 'Known anime with no verified genre lookup')], []);
    expect(shelves.anime.ids.has('anilist:1')).toBe(true);
    expect(shelves.anime.seeds).toEqual([]);
    expect(shelves.movie.seeds).toEqual([]);
  });
});

it('groups only local clock-dated Watch updates and never counts imports as activity', () => {
  const now = new Date(2026, 11, 19, 9);
  const yesterday = +new Date(2026, 11, 18, 19);
  const days = tasteJournalDays([
    viewed('tt2', 'series', yesterday, 'Yesterday'),
    viewed('mal:9', 'anime', +now - 1000, 'Today'),
    viewed('tt3', 'movie', +now - 1000, 'Remote sync', true, true),
    viewed('tt4', 'movie', +new Date(2026, 11, 20, 1), 'Outside window'),
    viewed('tt5', 'movie', +new Date(2026, 11, 12, 19), 'Outside window'),
  ], now);
  expect(days.map(day=>day.entries.map(({entry})=>entry.progress.title))).toEqual([[],[],[],[],[],['Yesterday'],['Today']]);
});

it('accepts opaque configured server identities only in the AIO scope, not the public/native lookup scope',()=>{
  const completed=viewed('server-item-1','anime.series',100,'Completed anime');
  const unfinished=viewed('server-item-2','anime.series',101,'Unfinished anime',false);
  expect(tasteHistory([completed,unfinished],[]).anime.seeds).toEqual([]);
  const server=tasteHistory([completed,unfinished],[],true).anime;
  expect(server.seeds.map(item=>item.id)).toEqual(['server-item-1']);
  const candidate={id:'server-item-3',name:'New anime',mediaType:'anime.series',poster:'https://fixture.invalid/poster'};
  expect(unseenTasteTitles('anime',[candidate],server)).toEqual([]);
  expect(unseenTasteTitles('anime',[candidate,{...candidate,id:'server-item-1'},{...candidate,id:'server-item-4',mediaType:'movie'}],server,true)).toEqual([candidate]);
});
