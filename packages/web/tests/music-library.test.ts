import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ImportedPlaylistMatches, IMPORTED_MATCH_KEY, pendingImportedQueue, resolvedImportedEntry,
  firstPlayableImportedEntry, commitImportedSelection, importedCandidateOrder, importedLookahead } from '../src/lib/music/imported-playlist';
import { makeRecentPlay } from '../src/lib/music/history';
import { safeCatalogueLinks } from '../src/lib/music/eclipse';
import { YOUTUBE_MUSIC_ID } from '../src/lib/music/connections';
import { musicQueueSnapshot } from '../src/lib/music/queue-persistence';
import { enqueueTracks } from '../src/lib/music/queue';
import {
  createMusicPlaylist, addToMusicPlaylist, importMusicPlaylist,
  exportMusicPlaylist, saveMusicLibrary, readMusicLibrary, savedTrack,
  findLocalPlaylistMatch, saveMusicCollection, saveMusicTracks, sameMusicCollection,
  findMusicPlaylistMemberships, editMusicPlaylistDetails, musicPlaylistCoverArt, musicPlaylistCoverChoices, recentlyAddedMusicCollections,
  importMusicPlaylists, importSpotifyPlaylists, spotifyTrackUrl, findImportedTrackMatch, isTransferredTrack,
} from '../src/lib/music/library';

import {
  scanMusicFolder, type MusicFolderHandle, type MusicFileHandle,
} from '../src/lib/music/remembered-folder';

const data = new Map<string,string>();
beforeEach(() => {
  data.clear();
  vi.stubGlobal('localStorage', {
    getItem: (key:string) => data.get(key) ?? null,
    setItem: (key:string, value:string) => { data.set(key, value); },
    removeItem: (key:string) => { data.delete(key); },
  });
  vi.stubGlobal('crypto', { randomUUID: () => '11111111-2222-4333-8444-555555555555' });
});

afterEach(() => vi.unstubAllGlobals());

describe('independent Tsugi playlists', () => {
  it('round-trips optional playlist presentation on-device and through individual exports', () => {
    const original = createMusicPlaylist('Evening');
    const changed = editMusicPlaylistDetails(original, '  Late nights  ', { description: 'First line\r\nSecond line', folder: 'Listening' });
    expect(changed).toMatchObject({ id: original.id, name: 'Late nights', description: 'First line\nSecond line', folder: 'Listening' });
    expect(changed?.tracks).toBe(original.tracks);
    expect(saveMusicLibrary([changed!])).toBe(true);
    expect(readMusicLibrary()[0]).toMatchObject({ name: changed!.name, id: changed!.id, description: changed!.description, folder: changed!.folder });
    expect(importMusicPlaylist('playlist.json', exportMusicPlaylist(changed!))).toMatchObject({
      name: changed!.name, description: changed!.description, folder: changed!.folder,
    });
    expect(editMusicPlaylistDetails(changed!, 'Late nights', { description: '', folder: '' }))
      .toMatchObject({ description: undefined, folder: undefined });
    expect(editMusicPlaylistDetails(original, '  ', {})).toBeNull();
    expect(editMusicPlaylistDetails(original, 'Evening', { folder: 'https://token.example' })).toBeNull();
    expect(editMusicPlaylistDetails({ ...original, collection: { type: 'album', id: 'album', sourceId: 'native' } }, 'Different', {})).toBeNull();
  });

  it('selects playlist artwork from an exact, present provider-owned track only', () => {
    const otherSource = '11111111-2222-4333-8444-555555555555';
    const first = { id: 'same-id', sourceId: YOUTUBE_MUSIC_ID, title: 'First', artist: 'Artist', artworkURL: 'https://art.example/first' };
    const second = { ...first, title: 'Second', sourceId: otherSource, artworkURL: 'https://art.example/second' };
    const list = { ...createMusicPlaylist('Evening'), tracks: [first, first, second] };
    expect(musicPlaylistCoverChoices(list.tracks)).toEqual([first, second]);
    const coverTrack = { id: second.id, sourceId: second.sourceId };
    const changed = editMusicPlaylistDetails(list, 'Evening', { coverTrack })!;
    expect(changed.coverTrack).toEqual(coverTrack);
    expect(musicPlaylistCoverArt(changed.tracks, changed.coverTrack)).toBe(second.artworkURL);
    expect(importMusicPlaylist('cover.json', exportMusicPlaylist(changed)).coverTrack).toEqual(coverTrack);
    expect(editMusicPlaylistDetails(list, 'Evening', { coverTrack: { ...coverTrack, id: 'absent' } })).toBeNull();
    expect(saveMusicLibrary([{ ...changed, tracks: [first] }])).toBe(true);
    expect(readMusicLibrary()[0].coverTrack).toBeUndefined();
  });

  it('persists scoped Eclipse navigation locally without including addon-specific links in transfer', () => {
    const sourceId = 'c41b1bb5-fb2c-4c28-9c2d-7fb87029d8f6';
    const albumLink = { provider: 'eclipse' as const, sourceId, kind: 'album' as const, id: 'public-album:1', title: 'Album' };
    const track = { id: 'any-track', title: 'Title', artist: 'Artist', sourceId, albumLink };
    const list = { ...createMusicPlaylist('Owned links'), tracks: [track] };
    expect(saveMusicLibrary([list])).toBe(true);
    expect(readMusicLibrary()[0].tracks[0].albumLink).toEqual(albumLink);
    expect(exportMusicPlaylist(list)).not.toContain('public-album:1');
    expect(importMusicPlaylist('legacy.json', JSON.stringify({ format: 'tsugi-playlist', version: 1, name: list.name, tracks: [track] })).tracks[0].albumLink).toBeUndefined();
    expect(savedTrack(track, YOUTUBE_MUSIC_ID).albumLink).toBeUndefined();
    expect(musicQueueSnapshot({ version: 1, queue: [{ ...track, queueSourceId: sourceId }], index: 0 }, new Set([sourceId])).queue[0].albumLink).toEqual(albumLink);
  });

  it('sorts recently added collections by real local timestamps without dating old entries', () => {
    const now = Date.now();
    const base = createMusicPlaylist('Created here');
    expect(base.addedAt).toBeGreaterThanOrEqual(now);
    const lists = [
      { ...base, id: 'legacy', addedAt: undefined },
      { ...base, id: 'older', addedAt: now - 60 },
      { ...base, id: 'newer', addedAt: now - 20 },
      { ...base, id: 'same-time', addedAt: now - 20 },
      { ...base, id: 'future', addedAt: now + 500 },
      { ...base, id: 'tsugi-saved-tracks', addedAt: now - 10 },
    ];
    expect(saveMusicLibrary(lists)).toBe(true);
    expect(recentlyAddedMusicCollections(readMusicLibrary(), now).map(list => list.id)).toEqual(['same-time', 'newer', 'older']);
    expect(JSON.parse(exportMusicPlaylist(base)).addedAt).toBeUndefined();
  });

  it('creates, saves and reloads collections without stream credentials', () => {
    const list = createMusicPlaylist('Evening');
    const song = savedTrack({
      id:'a',title:'Track',artist:'Artist',streamURL:'https://private.example/token',
    });
    const updated = addToMusicPlaylist(list,song);
    saveMusicLibrary([updated]);
    expect(readMusicLibrary()[0].tracks).toHaveLength(1);
    expect([...data.values()].join('')).not.toContain('private.example');
    expect(addToMusicPlaylist(updated,song).tracks).toHaveLength(1);
  });
  it('retains artistless tracks with a provider identity, but rejects ambiguous imports', () => {
    const sourceId = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
    const song = savedTrack({ id: 'abcdefghijk', title: 'Track without artist', artist: '' }, sourceId);
    const list = addToMusicPlaylist(createMusicPlaylist('Saved'), song);
    expect(list.tracks).toHaveLength(1);
    expect(addToMusicPlaylist(list, song).tracks).toHaveLength(1);
    saveMusicLibrary([list]);
    expect(readMusicLibrary()[0].tracks[0]).toMatchObject({ id: song.id, artist: '', sourceId });
    expect(importMusicPlaylist('test.json', exportMusicPlaylist(list)).tracks).toHaveLength(1);
    expect(addToMusicPlaylist(list, { id: 'ambiguous', title: 'Ambiguous', artist: '' }).tracks).toHaveLength(1);
  });
  it('persists ordered provider collections independently from individual saves', () => {
    const sourceId = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
    const identity = { sourceId, id:'album-1', type:'album' as const };
    const tracks = [{id:'b',title:'Second',artist:'Artist',streamURL:'https://private.example/token'}, {id:'a',title:'First',artist:''}];
    const lists = saveMusicCollection([],identity,'Album',tracks)!;
    expect(lists[0].tracks.map(track=>track.id)).toEqual(['b','a']);
    expect(lists[0].tracks[0].album).toBe('Album');
    expect(saveMusicCollection(lists,identity,'Album',tracks)).toBe(lists);
    saveMusicLibrary(lists);
    const restored=readMusicLibrary();
    expect(sameMusicCollection(restored[0].collection,identity)).toBe(true);
    expect(JSON.stringify(restored)).not.toContain('private.example');
    const bulk=saveMusicTracks(restored,'saved','Saved tracks',tracks,sourceId)!;
    expect(bulk).toHaveLength(2);
    expect(saveMusicTracks(bulk,'saved','Saved tracks',tracks,sourceId)![1].tracks).toHaveLength(2);
    expect(saveMusicCollection([],identity,'Album',Array(1001).fill(tracks[0]))).toBeNull();
    expect(saveMusicTracks([],'saved','Saved tracks',Array.from({length:1001},(_,i)=>({...tracks[0],id:String(i)})),sourceId)).toBeNull();
  });
  it('reports a blocked storage write without pretending the library was saved', () => {
    vi.stubGlobal('localStorage', { setItem: () => { throw new Error('quota'); }, getItem: () => null });
    expect(saveMusicLibrary([createMusicPlaylist('Test')])).toBe(false);
  });
  it('exports and imports Tsugi playlists without stream URLs', () => {
    const list = addToMusicPlaylist(createMusicPlaylist('Test'),
      savedTrack({id:'s',title:'Song',artist:'Singer'}));
    const imported = importMusicPlaylist('test.json',exportMusicPlaylist(list));
    expect(imported.name).toBe('Test');
    expect(imported.tracks[0].title).toBe('Song');
    expect(imported.tracks[0]).not.toHaveProperty('streamURL');
  });
  it('imports M3U metadata without storing paths or URLs', () => {
    const list = importMusicPlaylist('tracks.m3u',
      '#EXTM3U\n#EXTINF:210,Artist - Song\nhttps://secret.example/stream?access=abc\n');
    expect(list.tracks[0].title).toBe('Song');
    expect(JSON.stringify(list)).not.toContain('secret.example');
  });
  it('does not convert a URL without EXTINF into stored metadata', () => {
    const list = importMusicPlaylist('remote.m3u',
      '#EXTM3U\nhttps://private.example/secret-token/song.mp3?code=abc\n');
    expect(list.tracks).toHaveLength(0);
    expect(JSON.stringify(list)).not.toContain('secret-token');
  });
  it('matches M3U metadata to an unambiguous opened local audio file', () => {
    const saved = importMusicPlaylist('mix.m3u',
      '#EXTM3U\n#EXTINF:250,Artist - Song\nSong.mp3\n').tracks[0];
    const file = { id:'local:1', title:'Artist - Song', artist:'Local file' };
    expect(findLocalPlaylistMatch(saved,[file])?.id).toBe('local:1');
    expect(findLocalPlaylistMatch(saved,[file,file])).toBeNull();
  });
  it('rejects invalid formats and overlarge imports', () => {
    expect(() => importMusicPlaylist('list.txt','invalid')).toThrow();
    expect(() => importMusicPlaylist('list.json','{}')).toThrow();
    expect(() => importMusicPlaylist('list.m3u','X'.repeat(1024*1024+1))).toThrow();
  });
});

describe('remembered music folders', () => {
  function file(name: string): MusicFileHandle {
    return { kind: 'file', name, getFile: vi.fn(async () => { throw new Error('scan must not read audio'); }) };
  }
  function directory(name: string, children: (MusicFileHandle | MusicFolderHandle)[]): MusicFolderHandle {
    return {
      kind: 'directory', name,
      async *values() { yield* children; },
      queryPermission: async () => 'granted',
      requestPermission: async () => 'granted',
    };
  }
  it('scans nested audio and ignores non-audio without opening file contents', async () => {
    const track = file('A.FLAC');
    const result = await scanMusicFolder(directory('Music', [file('ignore.txt'), directory('Album', [track]), file('B.mp3')]));
    expect(result.entries.map(entry => entry.path)).toEqual(['Album/A.FLAC', 'B.mp3']);
    expect(result.entries[0].id).toBe('folder:Album/A.FLAC');
    expect(track.getFile).not.toHaveBeenCalled();
    expect(result.truncated).toBe(false);
  });
  it('caps the number of indexed files', async () => {
    const result = await scanMusicFolder(directory('Music', [file('1.mp3'), file('2.mp3'), file('3.mp3')]), 2);
    expect(result.entries).toHaveLength(2);
    expect(result.truncated).toBe(true);
  });
});

describe('Spotify account-data playlist transfer',()=>{
  const song=(id:string,title:string,artist='Fixture artist')=>({track:{trackUri:'spotify:track:'+id,trackName:title,artistName:artist,albumName:'Fixture album',token:'ignore',streamURL:'https://private.example/token'}});
  const first=song('0123456789ABCDEFGHIJKL','First');
  const second=song('ABCDEFGHIJKL0123456789','Second');
  it('imports multiple playlists, preserving order and repeated entries, and reports unsupported items',()=>{
    const input={playlists:[{name:'One',items:[second,{episode:{name:'Podcast'}},first,second]},{name:'Two',items:[first]}],email:'not imported'};
    const result=importMusicPlaylists('Playlist1.json',JSON.stringify(input));
    expect(result.spotify).toBe(true);
    expect(result.skipped).toBe(1);
    expect(result.playlists.map(list=>list.name)).toEqual(['One','Two']);
    expect(result.playlists[0].tracks.map(track=>track.title)).toEqual(['Second','First','Second']);
    expect(result.playlists[0].tracks[0].sourceId).toBeUndefined();
    expect(spotifyTrackUrl(result.playlists[0].tracks[0])).toBe('https://open.spotify.com/track/ABCDEFGHIJKL0123456789');
    expect(saveMusicLibrary(result.playlists)).toBe(true);
    const persisted=JSON.stringify(readMusicLibrary());
    expect(persisted).not.toContain('private.example');
    expect(persisted).not.toContain('not imported');
  });
  it('rejects forged identities, unrelated data, and partial oversized playlists',()=>{
    expect(()=>importSpotifyPlaylists({playlists:[{name:'Unsafe',items:[{track:{...first.track,trackUri:'https://evil.example/track'}}]}]})).toThrow();
    expect(()=>importSpotifyPlaylists({tracks:[first]})).toThrow();
    expect(()=>importSpotifyPlaylists({playlists:[{name:'Huge',items:Array(1001).fill(first)}]})).toThrow();
  });
  it('matches exact Unicode title and artist or verified ISRC without forwarding Spotify IDs to playback',()=>{
    const saved={id:'spotify:track:0123456789ABCDEFGHIJKL',title:'\u591c\u66f2',artist:'\u5468\u6770\u502b',album:'Original'};
    const wrong={id:'wrong',title:'\u591c\u66f2 Remix',artist:'\u5468\u6770\u502b'};
    const match={id:'source-id',title:'\u591c\u66f2',artist:'\u5468\u6770\u502b',album:'Original'};
    expect(findImportedTrackMatch(saved,[wrong,match])).toBe(match);
    expect(findImportedTrackMatch(saved,[wrong])).toBeNull();
    expect(findImportedTrackMatch({...saved,isrc:'ABC123'},[{...wrong,isrc:'ABC123'}])?.id).toBe('wrong');
  });
});

describe('flat playlist migration',()=>{
  const uri='spotify:track:0123456789ABCDEFGHIJKL';
  const url='https://open.spotify.com/track/0123456789ABCDEFGHIJKL?si=discard';
  const row={'Track URI':uri,'Track Name':'Say "Hi", then leave','Artist Name(s)':'A, B','Album Name':'Album','Track Duration (ms)':'210000',ISRC:'USABC1234567','Track Preview URL':'https://private.example/token'};
  it('imports real export columns, quoted multiline CSV and BOM while preserving duplicates',()=>{
    const csv='\uFEFF"Track URI","Track Name","Artist Name(s)","Album Name","Track Duration (ms)","ISRC","Track Preview URL"\r\n'+
      `"${uri}","Say ""Hi"",\nthen leave","A, B","Album","210000","USABC1234567","https://private.example/token"\r\n`;
    const result=importMusicPlaylists('Mixtape.csv',csv+csv.slice(csv.indexOf('\r\n')+2));
    expect(result.playlists[0].name).toBe('Mixtape');
    expect(result.playlists[0].tracks.map(track=>track.title)).toEqual(['Say "Hi",\nthen leave','Say "Hi",\nthen leave']);
    expect(result.playlists[0].tracks[0]).toMatchObject({id:uri,artist:'A, B',album:'Album',duration:210,isrc:'USABC1234567'});
    expect(JSON.stringify(result)).not.toContain('private.example');
  });
  it('accepts flat JSON arrays and converter wrappers; canonicalizes Spotify links',()=>{
    for(const input of [[row],{tracks:[row]},{data:[{...row,'Track URI':url}]}]){
      const result=importMusicPlaylists('converted.json',JSON.stringify(input));
      expect(result.playlists[0].tracks[0].id).toBe(uri);
      expect(result.spotify).toBe(true);
      expect(JSON.stringify(result)).not.toContain('discard');
    }
  });
  it('normalizes escaped artist names in tab CSV and converted JSON for provider matching',()=>{
    const artist='A\\, B';
    const csv='Track URI\tTrack Name\tArtist Name(s)\n'+uri+'\tSong\t'+artist+'\n';
    for(const [filename,body] of [['mix.csv',csv],['converted.json',JSON.stringify([{'Track URI':uri,'Track Name':'Song','Artist Name(s)':artist}])]]){
      const result=importMusicPlaylists(filename,body);
      expect(result.skipped).toBe(0);
      const track=result.playlists[0].tracks[0];
      expect(track.artist).toBe('A, B');
      expect(track.id).toBe(uri);
      expect(findImportedTrackMatch(track,[{id:'provider-track',title:'Song',artist:'A, B'}])?.id).toBe('provider-track');
    }
  });
  it('preserves metadata-only tracks without assigning fake Spotify IDs',()=>{
    const result=importMusicPlaylists('list.csv','Title;Artist;Album\nSecond;Singer;Album\nFirst;Singer;Album\nSecond;Singer;Album');
    const list=result.playlists[0];
    expect(result.spotify).toBe(false);
    expect(result.transfer).toBe(true);
    expect(list.tracks.map(track=>track.title)).toEqual(['Second','First','Second']);
    expect(list.tracks.every(isTransferredTrack)).toBe(true);
    expect(list.tracks.every(track=>spotifyTrackUrl(track)===null&&!track.sourceId)).toBe(true);
    expect(saveMusicLibrary([list])).toBe(true);
    expect(readMusicLibrary()[0].tracks.every(isTransferredTrack)).toBe(true);
    expect(findImportedTrackMatch(list.tracks[0],[{id:'actual-provider-id',title:'Second',artist:'Singer'}])?.id).toBe('actual-provider-id');
  });
  it('skips unsupported rows, rejects malformed, unrelated or oversized inputs',()=>{
    const result=importMusicPlaylists('list.json',JSON.stringify([row,{...row,'Track URI':'spotify:episode:0123456789ABCDEFGHIJKL'},{...row,'Track URI':'https://evil.example/track/0123456789ABCDEFGHIJKL'},{...row,'Artist Name(s)':''}]));
    expect(result.skipped).toBe(3);
    expect(result.playlists[0].tracks).toHaveLength(1);
    expect(()=>importMusicPlaylists('bad.csv','Title,Artist\n"Unclosed,Artist')).toThrow();
    expect(()=>importMusicPlaylists('history.json',JSON.stringify([{trackName:'Song',artistName:'Artist',msPlayed:123}]))).toThrow();
    expect(()=>importMusicPlaylists('huge.json',JSON.stringify(Array(1001).fill(row)))).toThrow();
    expect(()=>importMusicPlaylists('unrelated.json',JSON.stringify([{name:'Unknown'}]))).toThrow();
    expect(()=>importMusicPlaylists('bad.json',JSON.stringify({format:'other',tracks:[row]}))).toThrow();
  });
});

describe('imported playlist lazy playback', () => {
  const source = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const other = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
  const input = (i: number) => ({ id: 'imported-track:12345678-1234-1234-1234-' + String(i).padStart(12, '0'), title: `Song ${i}`, artist: 'Artist' });
  const match = (i: number) => ({ id: `provider-${i}`, title: `Song ${i}`, artist: 'Artist' });
  const signal = () => new AbortController().signal;
  const configured = (remember = true) => {
    const cache = new ImportedPlaylistMatches();
    cache.configure(remember, [source, other]);
    return cache;
  };

  it('starts a 1,000-track shuffled queue after just one match, leaving later entries pending', async () => {
    const tracks = Array.from({ length: 1000 }, (_, i) => input(i)).reverse();
    const pending = pendingImportedQueue(source, tracks);
    const search = vi.fn(async () => match(999));
    const result = await firstPlayableImportedEntry(pending, importedCandidateOrder(pending.length, 0), search, signal());
    const committed = commitImportedSelection(pending, result)!;
    expect(search).toHaveBeenCalledTimes(1);
    expect(committed.index).toBe(0);
    expect(committed.queue).toHaveLength(1000);
    expect(committed.queue[0].id).toBe('provider-999');
    expect(committed.queue[0].pendingMatch).toBeUndefined();
    expect(committed.queue.slice(1).map(entry => entry.id)).toEqual(tracks.slice(1).map(entry => entry.id));
    expect(importedLookahead(committed.queue, 0)).toEqual(pending.slice(1, 4));
    expect(pending[0].pendingMatch).toBe(true);
  });

  it('skips confirmed misses, preserves duplicate occurrences and never searches resolved tracks', async () => {
    const entries = pendingImportedQueue(source, [input(1), input(2), input(2), input(3)]);
    const resolve = vi.fn(async (entry: typeof entries[number]) => entry.id === input(1).id ? null : match(2));
    const result = await firstPlayableImportedEntry(entries, [0, 1, 2, 3], resolve, signal());
    const committed = commitImportedSelection(entries, result)!;
    expect(result.skipped).toEqual([0]);
    expect(resolve).toHaveBeenCalledTimes(2);
    expect(committed.index).toBe(0);
    expect(committed.queue.map(entry => entry.id)).toEqual([match(2).id, input(2).id, input(3).id]);
    const next = await firstPlayableImportedEntry(committed.queue, [0], resolve, signal());
    expect(next.entry).toBe(committed.queue[0]);
    expect(resolve).toHaveBeenCalledTimes(2);
  });

  it('keeps source identity and Play next priority when resolving pending entries', () => {
    const pending = pendingImportedQueue(other, [input(1)]);
    const queued = enqueueTracks(pendingImportedQueue(source, [input(0)]), 0, pending, 'next');
    expect(queued[1].playNext).toBe(true);
    expect(resolvedImportedEntry(queued[1], match(1))).toEqual({ ...match(1), queueSourceId: other, playNext: true });
    expect(importedCandidateOrder(5, 3, 2, true)).toEqual([3, 4, 0, 1]);
    expect(importedCandidateOrder(5, 1, 2, true, -1)).toEqual([1, 0, 4, 3]);
    expect(importedCandidateOrder(5, 3, 2, false)).toEqual([3, 4]);
  });

  it('remembers stable provider matches across sessions, scopes them to the source and strips URLs', async () => {
    const entry = pendingImportedQueue(source, [input(1)])[0];
    const first = configured();
    const search = vi.fn(async () => ({ tracks: [{ ...match(1), artworkURL: 'https://example.test/cover?token=private' }] }));
    expect((await first.resolve(entry, search, signal()))?.id).toBe(match(1).id);
    const stored = data.get(IMPORTED_MATCH_KEY)!;
    expect(stored).toContain(match(1).id);
    expect(stored).not.toContain('https://');
    expect(stored).not.toContain('private');
    const second = configured();
    expect((await second.resolve(entry, search, signal()))?.id).toBe(match(1).id);
    expect(search).toHaveBeenCalledTimes(1);
    await second.resolve({ ...entry, queueSourceId: other }, search, signal());
    expect(search).toHaveBeenCalledTimes(2);
    second.forgetTrack(source, match(1).id);
    await second.resolve(entry, search, signal());
    expect(search).toHaveBeenCalledTimes(3);
    second.removeSource(source);
    expect(JSON.parse(data.get(IMPORTED_MATCH_KEY)!).every((record: { input: { queueSourceId: string } }) => record.input.queueSourceId !== source)).toBe(true);
    expect(await second.resolve(entry, search, signal())).toBeNull();
  });

  it('does not persist direct audio URLs, misses or matches when remembering sources is disabled', async () => {
    const entry = pendingImportedQueue(source, [input(1)])[0];
    const cache = configured();
    const direct = { ...match(1), streamURL: 'https://example.test/audio?token=secret' };
    await cache.resolve(entry, async () => ({ tracks: [direct] }), signal());
    expect(data.get(IMPORTED_MATCH_KEY)).not.toContain('secret');
    expect(JSON.parse(data.get(IMPORTED_MATCH_KEY)!)).toEqual([]);
    const miss = vi.fn(async () => ({ tracks: [] }));
    const missing = pendingImportedQueue(source, [input(2)])[0];
    expect(await cache.resolve(missing, miss, signal())).toBeNull();
    expect(await cache.resolve(missing, miss, signal())).toBeNull();
    expect(miss).toHaveBeenCalledTimes(1);
    expect(JSON.parse(data.get(IMPORTED_MATCH_KEY)!)).toEqual([]);
    const session = configured(false);
    await session.resolve(entry, async () => ({ tracks: [match(1)] }), signal());
    expect(data.has(IMPORTED_MATCH_KEY)).toBe(false);
  });

  it('cancels a pending search without caching the abandoned response', async () => {
    const cache = configured();
    const entry = pendingImportedQueue(source, [input(1)])[0];
    const controller = new AbortController();
    let finish!: (value: { tracks: ReturnType<typeof match>[] }) => void;
    const work = cache.resolve(entry, () => new Promise(resolve => { finish = resolve; }), controller.signal);
    await Promise.resolve();
    controller.abort();
    await expect(work).rejects.toMatchObject({ name: 'AbortError' });
    finish({ tracks: [match(1)] });
    const retry = vi.fn(async () => ({ tracks: [match(1)] }));
    expect((await cache.resolve(entry, retry, signal()))?.id).toBe(match(1).id);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('does not cache provider failures or remove unconfirmed queue rows', async () => {
    const cache = configured();
    const pending = pendingImportedQueue(source, [input(1), input(2)]);
    const search = vi.fn(async () => { throw new Error('Provider offline'); });
    await expect(firstPlayableImportedEntry(pending, [0, 1], (entry, active) => cache.resolve(entry, search, active), signal())).rejects.toThrow('Provider offline');
    expect(pending).toHaveLength(2);
    expect(search).toHaveBeenCalledTimes(1);
    const retry = vi.fn(async () => ({ tracks: [match(1)] }));
    expect((await cache.resolve(pending[0], retry, signal()))?.id).toBe(match(1).id);
    expect(retry).toHaveBeenCalledTimes(1);
  });

  it('restores pending queue metadata safely and rejects an unresolved current occurrence', () => {
    const pending = pendingImportedQueue(source, [input(1), input(2)]);
    const active = resolvedImportedEntry(pending[0], match(1));
    const queue = [active, { ...pending[1], artworkURL: 'https://example.test/secret' }];
    const sources = new Set([source]);
    const saved = musicQueueSnapshot({ version: 2, queue, index: 0, position: 15 }, sources);
    expect(saved.version).toBe(2);
    expect(saved.index).toBe(0);
    expect(saved.queue[1].pendingMatch).toBe(true);
    expect(saved.queue[1].id).toBe(input(2).id);
    expect(JSON.stringify(saved)).not.toContain('https://');
    expect(musicQueueSnapshot(saved, sources)).toEqual(saved);
    expect(musicQueueSnapshot({ ...saved, index: 1 }, sources).index).toBe(-1);
    expect(musicQueueSnapshot({ ...saved, version: 1 }, sources).queue).toEqual([saved.queue[0]]);
    expect(musicQueueSnapshot({ version: 2, queue: [{ ...active, pendingMatch: true }] }, sources).queue).toEqual([]);
  });
});


describe('persistent public catalogue identities', () => {
  const artist = { provider:'youtube-music', kind:'artist', id:'UCartistFixture', title:'Artist' } as const;
  const album = { provider:'youtube-music', kind:'album', id:'MPREalbumFixture', title:'Album' } as const;
  const track = { id:'abcdefghijk', title:'Song', artist:'Artist', artistLinks:[artist], albumLink:album };
  it('round-trips saved tracks, exported playlists, queue snapshots and recent metadata without URLs', () => {
    const song = savedTrack(track,YOUTUBE_MUSIC_ID);
    const list = addToMusicPlaylist(createMusicPlaylist('Catalogue'),song);
    expect(saveMusicLibrary([list])).toBe(true);
    expect(readMusicLibrary()[0].tracks[0]).toMatchObject({artistLinks:[artist],albumLink:album});
    expect(importMusicPlaylist('catalogue.json',exportMusicPlaylist(list)).tracks[0]).toMatchObject({artistLinks:[artist],albumLink:album});
    const snapshot = musicQueueSnapshot({version:1,queue:[{...track,queueSourceId:YOUTUBE_MUSIC_ID}],index:0},new Set([YOUTUBE_MUSIC_ID]));
    expect(snapshot.queue[0]).toMatchObject({artistLinks:[artist],albumLink:album});
    expect(musicQueueSnapshot(snapshot,new Set([YOUTUBE_MUSIC_ID]))).toEqual(snapshot);
    expect(makeRecentPlay(YOUTUBE_MUSIC_ID,track).track).toMatchObject({artistLinks:[artist],albumLink:album});
  });
  it('rejects malformed, cross-provider and credential-like links without dropping the track', () => {
    const malformed = {artistLinks:[artist,artist,{...artist,id:'https://example.test/secret'},{...artist,id:'UCother',title:'bearer secret'}],
      albumLink:{...album,id:'UCwrong'}};
    expect(safeCatalogueLinks(malformed)).toEqual({artistLinks:[artist]});
    const other = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
    expect(savedTrack(track,other).artistLinks).toBeUndefined();
    expect(makeRecentPlay(other,track).track.albumLink).toBeUndefined();
    expect(musicQueueSnapshot({version:1,queue:[{...track,queueSourceId:other}]},new Set([other])).queue[0].artistLinks).toBeUndefined();
    expect(savedTrack({...track,id:'imported-track:example'},YOUTUBE_MUSIC_ID).albumLink).toBeUndefined();
  });
});

describe('Find in playlists uses the original recording', () => {
  it('counts exact occurrences without confusing providers or saved albums', () => {
    const sourceId = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
    const track = { id: 'abcdefghijk', title: 'Same title', artist: 'Same artist', sourceId };
    const exact = { id: 'actual-list', name: 'Actual list', tracks: [track, track] };
    const other = { id: 'other-list', name: 'Other provider', tracks: [{ ...track, sourceId: 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2' }] };
    const savedAlbum = { ...exact, id: 'album-list', collection: { sourceId, id: 'MPREfixture', type: 'album' as const } };
    expect(findMusicPlaylistMemberships([exact, other, savedAlbum], track.id, sourceId)).toEqual([
      { id: 'actual-list', name: 'Actual list', count: 2 },
    ]);
  });
});
