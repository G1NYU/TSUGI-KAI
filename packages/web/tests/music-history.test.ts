import { recordingAlbumCover } from '../src/lib/music/youtube-music';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  makeRecentPlay, mergeRecentPlays, readRecentPlays, storeRecentPlays,
} from '../src/lib/music/history';

const saved = new Map<string, string>();
beforeEach(() => {
  saved.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => saved.get(key) ?? null,
    setItem: (key: string, value: string) => { saved.set(key, value); },
    removeItem: (key: string) => { saved.delete(key); },
  });
});

afterEach(() => vi.unstubAllGlobals());

describe('Tsugi recent listening', () => {
  it('deduplicates source-scoped tracks and keeps newest first', () => {
    const first = makeRecentPlay('one', { id: 'song', title: 'One', artist: 'A' });
    const another = makeRecentPlay('two', { id: 'song', title: 'One', artist: 'A' });
    expect(mergeRecentPlays(mergeRecentPlays([first], another), first)).toEqual([first, another]);
  });
  it('never persists a resolved stream URL', () => {
    const item = makeRecentPlay('one', {
      id: 'song', title: 'One', artist: 'A', streamURL: 'https://secret.test/token',
    });
    saved.set('aiostreams-desktop-music-remember-v1', 'true');
    storeRecentPlays([item], true);
    expect(JSON.stringify([...saved.values()])).not.toContain('secret.test');
    expect(readRecentPlays()).toEqual([item]);
  });
  it('preserves a valid optional played-at timestamp without importing arbitrary fields', () => {
    saved.set('aiostreams-desktop-music-remember-v1', 'true');
    const item=makeRecentPlay('one',{id:'song',title:'One',artist:'A'},1760000000000);
    storeRecentPlays([item],true);
    expect(readRecentPlays()).toEqual([item]);
    expect(makeRecentPlay('one',item.track,NaN).playedAt).toBeUndefined();
  });
  it('removes recorded history when source persistence is disabled', () => {
    saved.set('aiostreams-desktop-music-remember-v1', 'true');
    storeRecentPlays([makeRecentPlay('one', { id:'a', title:'A', artist:'B' })], true);
    storeRecentPlays([], false);
    expect(readRecentPlays()).toEqual([]);
  });
  it('ignores malformed saved entries', () => {
    saved.set('aiostreams-desktop-music-remember-v1', 'true');
    saved.set('tsugi-recent-music-v1', JSON.stringify([{ sourceId:'x', track: {title:123} }]));
    expect(readRecentPlays()).toEqual([]);
  });
});

describe('YouTube recording album covers', () => {
  const id = 'abcdefghijk';
  const cover = 'https://lh3.googleusercontent.com/album';
  const row = (videoId: string, album: string) => ({ playlistPanelVideoRenderer: {
    videoId, longBylineText: { runs: [{ navigationEndpoint: { browseEndpoint: { browseId: album } } }] },
  } });
  const queue = (contents: unknown[]) => ({ contents: { singleColumnMusicWatchNextResultsRenderer: {
    tabbedRenderer: { watchNextTabbedResultsRenderer: { tabs: [{ tabRenderer: { content: {
      musicQueueRenderer: { content: { playlistPanelRenderer: { contents } } },
    } } }] } },
  } } });
  it('loads the selected recording’s linked album header and preserves the cover on replay', async () => {
    const request = vi.fn().mockResolvedValueOnce(queue([row('neighbor001', 'MPREother'), row(id, 'MPREours')]))
      .mockResolvedValueOnce({ header: { musicDetailHeaderRenderer: { thumbnail: {
        croppedSquareThumbnailRenderer: { thumbnail: { thumbnails: [{ url: cover }] } },
      } } } });
    const signal = new AbortController().signal;
    expect(await recordingAlbumCover(request, id, signal)).toBe(cover);
    expect(request.mock.calls).toEqual([['radio', id, signal], ['browse', 'MPREours', signal]]);
    const play = makeRecentPlay('yt', { id, title: 'Name', artist: 'Artist' });
    saved.set('aiostreams-desktop-music-remember-v1', 'true');
    storeRecentPlays(mergeRecentPlays([{ ...play, albumCover: cover }], play), true);
    expect(readRecentPlays()[0]).toMatchObject({ albumCover: cover, track: { id } });
  });
  it('keeps the original art when no unique album belongs to the exact recording', async () => {
    for (const rows of [[row('neighbor001', 'MPREother')], [row(id, 'MPREone'), row(id, 'MPREtwo')]]) {
      const request = vi.fn().mockResolvedValue(queue(rows));
      expect(await recordingAlbumCover(request, id, new AbortController().signal)).toBeUndefined();
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
});
