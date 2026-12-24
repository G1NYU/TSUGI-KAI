import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchTrackLyrics, lyricAt, lyricSeekTime, lyricRecordingKey, LyricTimingStore, parseSyncedLyrics, selectTrackLyrics, isVideoRecording, stableMediaDuration } from '../src/lib/music/lyrics';
import { parseYouTubeMusicResults, parseYouTubeMusicHome } from '../src/lib/music/youtube-music';
import { catalogTrack } from '../src/lib/music/eclipse';
import { savedTrack } from '../src/lib/music/library';
import { makeRecentPlay } from '../src/lib/music/history';
import { YOUTUBE_MUSIC_ID } from '../src/lib/music/connections';
import { lyricFollowTop, lyricBrowseTop, plainLyricScrollTop } from '../src/lib/music/lyric-follow';
import { decoderAudioBadges, providerAudioBadges } from '../src/lib/music/audio-format';

afterEach(() => vi.unstubAllGlobals());

describe('LRCLIB lyrics opt-in', () => {
  it('parses timestamps and highlights the current line', () => {
    const lines = parseSyncedLyrics('[00:02.30] First line\n[00:04.20] Second\n[ar:Artist]\n');
    expect(lines).toEqual([{at:2.3,text:'First line'},{at:4.2,text:'Second'}]);
    expect(parseSyncedLyrics('[00:02.30][00:14.20]Chorus')).toEqual([
      { at: 2.3, text: 'Chorus' }, { at: 14.2, text: 'Chorus' },
    ]);
    expect(lyricAt(lines, 1)).toBe(-1);
    expect(lyricAt(lines, 3)).toBe(0);
    expect(lyricAt(lines, 5)).toBe(1);
  });

  it('requests only public song metadata and accepts strict song matches', async () => {
    const calls: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
      calls.push(url);
      expect(opts.credentials).toBe('omit');
      return new Response(JSON.stringify([
        {trackName:'Wrong Song',artistName:'Artist',syncedLyrics:'[00:01.00] wrong'},
        {id:1,trackName:'Track',artistName:'Artist',albumName:'Album',duration:180,syncedLyrics:'[00:01.00] Right'},
      ]));
    }));
    const result = await fetchTrackLyrics({id:'secret-track-id',title:'Track',artist:'Artist',duration:120}, undefined, 180, 'private-source-id');
    expect(result?.synced[0].text).toBe('Right');
    expect(result?.timingReason).toBeNull();
    expect(calls[0]).toContain('lrclib.net/api/search');
    expect(calls[0]).not.toContain('secret-track-id');
    expect(calls[0]).not.toContain('private-source-id');
  });

  it('uses exact provider plain lyrics only for canonical YouTube tracks, never fabricating timings',async()=>{
    const track={id:'abcdefghijk',title:'Original song',artist:'Original artist',recordingType:'song' as const};
    vi.stubGlobal('fetch',vi.fn(async()=>new Response('[]')));
    const native=vi.fn(async(id:string)=>({videoId:id,plain:['Provider original line','Next line'],attribution:'Original source credit',synced:[{at:1,text:'Ignored'}]}));
    const exact=await fetchTrackLyrics(track,undefined,180,YOUTUBE_MUSIC_ID,native);
    expect(exact).toMatchObject({plain:['Provider original line','Next line'],synced:[],provider:'youtube-music',timingReason:'unconfirmed',attribution:'Original source credit'});
    expect(native).toHaveBeenCalledWith(track.id,undefined);
    expect(await fetchTrackLyrics(track,undefined,180,'independent-source',native)).toBeNull();
    expect(native).toHaveBeenCalledTimes(1);
    expect(await fetchTrackLyrics(track,undefined,180,YOUTUBE_MUSIC_ID,async()=>({videoId:'abcdefghijl',plain:['Wrong recording']}))).toBeNull();
  });
  it('offers real timestamps only when the full timed transcript agrees with the exact video lyrics', async () => {
    const track = { id: 'abcdefghijk', title: 'Track', artist: 'Artist', recordingType: 'video' as const };
    const row = { id: 1, trackName: 'Track', artistName: 'Artist', duration: 180, syncedLyrics: '[00:02]First line\n[00:10]Last line' };
    vi.stubGlobal('fetch', vi.fn(async () => Response.json([row])));
    const lookup = (plain: string[]) => fetchTrackLyrics(track, undefined, 180, YOUTUBE_MUSIC_ID,
      async () => ({ videoId: track.id, plain }));
    expect(await lookup(['First LINE', 'Last line'])).toMatchObject({
      timingReason: 'video', synced: [{ at: 2, text: 'First line' }, { at: 10, text: 'Last line' }],
    });
    expect((await lookup(['First LINE!', 'Last line.']))?.synced).toHaveLength(2);
    expect((await lookup(['First line', 'Different last line']))?.synced).toEqual([]);
    expect((await lookup(['Last line', 'First line']))?.synced).toEqual([]);
  });
  it('retains a verified LRCLIB timing without unnecessary native requests',async()=>{
    const track={id:'abcdefghijk',title:'Original song',artist:'Original artist',album:'Album',recordingType:'song' as const};
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify([{id:1,trackName:track.title,artistName:track.artist,albumName:track.album,duration:180,syncedLyrics:'[00:02.00]Original line'}]))));
    const native=vi.fn(async()=>({videoId:track.id,plain:['Unused fallback']}));
    const lyrics=await fetchTrackLyrics(track,undefined,180,YOUTUBE_MUSIC_ID,native);
    expect(lyrics?.timingReason).toBeNull();
    expect(lyrics?.synced).toHaveLength(1);
    expect(native).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('checks the exact LRCLIB album when its generic search only finds plain text', async () => {
    const track = { id: 'opaque-addon-track', title: 'Track', artist: 'Artist', album: 'Original album' };
    const plain = { id: 1, trackName: track.title, artistName: track.artist, albumName: track.album, duration: 180, plainLyrics: 'Words' };
    const timed = { ...plain, id: 2, syncedLyrics: '[00:18]Original words' };
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      const request = new URL(url);
      if (!request.searchParams.has('album_name')) return Response.json([plain]);
      expect(request.searchParams.get('album_name')).toBe(track.album);
      return Response.json([timed]);
    }));
    expect(await fetchTrackLyrics(track, undefined, 180, 'third-party-addon')).toMatchObject({
      timingReason: null, synced: [{ at: 18, text: 'Original words' }],
    });
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls.every(([url]) => !String(url).includes(track.id))).toBe(true);
    vi.mocked(fetch).mockImplementationOnce(async () => Response.json([plain]))
      .mockImplementationOnce(async () => new Response(null, { status: 503 }));
    expect(await fetchTrackLyrics(track, undefined, 180, 'third-party-addon')).toMatchObject({ plain: ['Words'], synced: [] });
  });
  it('prefers real timestamps over a plain candidate when both match the recording duration', () => {
    const track = { id:'matching-record', title:'Track', artist:'Artist', album:'Album' };
    const exact = { id:1, trackName:'Track', artistName:'Artist', albumName:'Album', duration:180, plainLyrics:'Fixture text' };
    const timed = { ...exact, id:2, duration:181, syncedLyrics:'[00:02]Fixture text' };
    expect(selectTrackLyrics([exact,timed],track,180)?.synced).toEqual([{at:2,text:'Fixture text'}]);
    expect(selectTrackLyrics([exact,{...timed,duration:190}],track,180)?.synced).toEqual([]);
  });
  it('bounds optional plain-text scroll without inventing timestamps', () => {
    expect(plainLyricScrollTop(0,240,400,1200)).toBe(0);
    expect(plainLyricScrollTop(120,240,400,1200)).toBe(400);
    expect(plainLyricScrollTop(300,240,400,1200)).toBe(800);
    expect(plainLyricScrollTop(-3,240,400,1200)).toBe(0);
    expect(plainLyricScrollTop(50,0,400,1200)).toBe(0);
    expect(plainLyricScrollTop(50,240,400,350)).toBe(0);
    expect(plainLyricScrollTop(NaN,240,400,1200)).toBe(0);
  });
  it('does not present mismatched recording timestamps as synchronized', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify([
      {trackName:'Track',artistName:'Artist',duration:190,plainLyrics:'Not our version'},
    ]))));
    const result = await fetchTrackLyrics({id:'a',title:'Track',artist:'Artist',duration:180}, undefined, 180);
    expect(result?.timingReason).not.toBeNull();
    expect(result?.synced).toEqual([]);
  });
});

describe('Unison exact-video lyrics fallback', () => {
  const track = { id: 'abcdefghijk', title: 'Track', artist: 'Artist', recordingType: 'video' as const };
  const entry = { id: 21, videoId: track.id, format: 'lrc', syncType: 'linesync',
    lyrics: '[00:10.00]Unison first line', submitter: { keyId: 'original-key', displayName: 'Original curator' } };
  const stub = (row: unknown, status = 200) => vi.stubGlobal('fetch', vi.fn(async (url: string) =>
    url.startsWith('https://unison.betterlyrics.org/') ? Response.json({ success: true, data: row }, { status }) : Response.json([])));

  it('uses the exact video ID only and attributes live timing to Unison', async () => {
    stub(entry);
    const native = vi.fn();
    const result = await fetchTrackLyrics(track, undefined, 180, YOUTUBE_MUSIC_ID, native);
    expect(result).toMatchObject({ provider: 'unison', timingReason: null, synced: [{ at: 10, text: 'Unison first line' }],
      unisonCredit: { songURL: 'https://unison.betterlyrics.org/song/abcdefghijk',
        contributorURL: 'https://unison.betterlyrics.org/curator/original-key', contributor: 'Original curator' } });
    expect(fetch).toHaveBeenLastCalledWith('https://unison.betterlyrics.org/lyrics?v=abcdefghijk',
      expect.objectContaining({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }));
    expect(native).not.toHaveBeenCalled();
  });

  it.each([{ videoId: 'abcdefghijl' }, { submitter: null }, { submitter: { keyId: '../other', displayName: 'Curator' } },
    { lyrics: '[03:01]Beyond runtime' }, { lyrics: '[offset:2000]\n[00:10]Unknown offset' }, { format: 'plain' }, { hidden: true }])(
    'retains native plain lyrics if Unison returns unusable data (%o)', async patch => {
      stub({ ...entry, ...patch });
      const native = vi.fn(async () => ({ videoId: track.id, plain: ['Original plain lyric'] }));
      expect(await fetchTrackLyrics(track, undefined, 180, YOUTUBE_MUSIC_ID, native)).toMatchObject({
        provider: 'youtube-music', synced: [], plain: ['Original plain lyric'] });
    });

  it('does not send other provider IDs or query Unison before decoder metadata', async () => {
    stub(entry);
    await fetchTrackLyrics(track, undefined, 180, 'third-party-addon');
    await fetchTrackLyrics(track, undefined, 0, YOUTUBE_MUSIC_ID);
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).startsWith('https://lrclib.net/'))).toBe(true);
  });

  const eclipse = { ...track, id: 'secret-track-id', recordingType: 'song' as const, isrc: 'zz-tst-26-00001' };
  const isrcEntry = { ...entry, isrc: 'ZZTST2600001', duration: 180, matchedBy: 'isrc' };
  const eclipseLookup = (duration = 180, selected = eclipse) => fetchTrackLyrics(selected, undefined, duration, 'private-addon-id');

  it('uses the public recording code to recover real timings when Eclipse has only plain lyrics', async () => {
    vi.stubGlobal('fetch', vi.fn(async (url: string) => url.startsWith('https://unison.betterlyrics.org/')
      ? Response.json({ success: true, data: isrcEntry })
      : Response.json([{ id: 1, trackName: eclipse.title, artistName: eclipse.artist, duration: 180, plainLyrics: 'Words without timing' }])));
    expect(await eclipseLookup()).toMatchObject({ provider: 'unison', timingReason: null, synced: [{ at: 10, text: 'Unison first line' }],
      unisonCredit: { songURL: 'https://unison.betterlyrics.org/song/abcdefghijk' } });
    expect(fetch).toHaveBeenLastCalledWith('https://unison.betterlyrics.org/lyrics?isrc=ZZTST2600001',
      expect.objectContaining({ credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' }));
    expect(vi.mocked(fetch).mock.calls.every(([url]) => !String(url).includes('secret-track-id') && !String(url).includes('private-addon-id'))).toBe(true);
  });

  it.each([{ isrc: 'ZZTST2600002' }, { matchedBy: 'linked_video' }, { matchedBy: undefined }, { duration: 184 }])(
    'rejects a fuzzy or different-duration recording (%o)', async patch => {
      stub({ ...isrcEntry, ...patch });
      expect(await eclipseLookup()).toBeNull();
    });

  it('keeps exact ISRC timestamps manual if the provider cannot confirm duration', async () => {
    stub({ ...isrcEntry, duration: undefined });
    expect(await eclipseLookup()).toMatchObject({ provider: 'unison', timingReason: 'unconfirmed', synced: [{ at: 10, text: 'Unison first line' }] });
  });

  it('lets Unison continue when LRCLIB times out', async () => {
    const timeout = AbortSignal.timeout.bind(AbortSignal);
    const clocks = vi.spyOn(AbortSignal, 'timeout').mockImplementation(ms =>
      ms === 4000 ? AbortSignal.abort(new DOMException('Timed out', 'TimeoutError')) : timeout(ms));
    try {
      vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
        opts.signal?.throwIfAborted();
        expect(url).toBe('https://unison.betterlyrics.org/lyrics?isrc=ZZTST2600001');
        return Response.json({ success: true, data: isrcEntry });
      }));
      expect(await eclipseLookup()).toMatchObject({ provider: 'unison', timingReason: null });
      expect(fetch).toHaveBeenCalledTimes(2);
    } finally { clocks.mockRestore(); }
  });

  it('does not send an unvalidated code, use ISRC for a video, or trust catalogue duration', async () => {
    stub(isrcEntry);
    await eclipseLookup(180, { ...eclipse, isrc: 'https://private.example/code' });
    await fetchTrackLyrics({ ...eclipse, recordingType: 'video' }, undefined, 180, 'private-addon-id');
    await eclipseLookup(0, { ...eclipse, duration: 180 });
    expect(vi.mocked(fetch).mock.calls.every(([url]) => String(url).startsWith('https://lrclib.net/'))).toBe(true);
  });

  it('keeps the existing fallback on a miss or rate limit', async () => {
    for (const status of [404, 429]) {
      stub(entry, status);
      const native = vi.fn(async () => ({ videoId: track.id, plain: ['Original plain lyric'] }));
      expect(await fetchTrackLyrics(track, undefined, 180, YOUTUBE_MUSIC_ID, native)).toMatchObject({ provider: 'youtube-music' });
    }
  });

  it('cancels the optional lookup on track change without entering native fallback', async () => {
    const controller = new AbortController();
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
      if (url.startsWith('https://lrclib.net/')) return Response.json([]);
      controller.abort();
      opts.signal?.throwIfAborted();
      return Response.json({ success: true, data: entry });
    }));
    const native = vi.fn();
    await expect(fetchTrackLyrics(track, controller.signal, 180, YOUTUBE_MUSIC_ID, native)).rejects.toMatchObject({ name: 'AbortError' });
    expect(native).not.toHaveBeenCalled();
  });
});

describe('Recording-aware lyric timing', () => {
  const track = { id:'original-song', title:'Original song', artist:'Original artist', album:'Original album', duration:180 };
  const record = (patch: Record<string, unknown> = {}) => ({ id:1,trackName:track.title,artistName:track.artist,
    albumName:track.album,duration:180,syncedLyrics:'[00:10.00]Original opening\n[00:20.00]Original second line',...patch });

  it('ranks actual decoded duration ahead of catalog duration and response order', () => {
    const lyrics = selectTrackLyrics([record(), record({id:2,duration:210,syncedLyrics:'[00:12.00]Longer original edit'})], track, 210);
    expect(lyrics?.recording.id).toBe(2);
    expect(lyrics?.timingReason).toBeNull();
    expect(lyrics?.synced[0].at).toBe(12);
  });
  it('never substitutes a catalog estimate while decoder duration is unknown', () => {
    expect(selectTrackLyrics([record()],track,0)?.timingReason).toBe('unconfirmed');
    expect(selectTrackLyrics([record()],track)?.timingReason).toBe('unconfirmed');
    expect(stableMediaDuration(0,0)).toBe(0);
    expect(stableMediaDuration(0,Number.NaN)).toBe(0);
    expect(stableMediaDuration(0,180.013)).toBe(180.013);
  });
  it('ignores tiny decoder jitter without rounding recording matching or hiding material changes', () => {
    const known=stableMediaDuration(0,182.013);
    expect(stableMediaDuration(known,182.016)).toBe(known);
    expect(stableMediaDuration(known,0)).toBe(known);
    expect(stableMediaDuration(known,184)).toBe(184);
    expect(selectTrackLyrics([record()],track,known)?.timingReason).toBe('duration');
  });
  it('uses the declared album to distinguish equal-length recordings', () => {
    const lyrics = selectTrackLyrics([record({id:2,albumName:'Other release',syncedLyrics:'[00:08.00]Other edit'}),record()],track,180);
    expect(lyrics?.recording.id).toBe(1);
    expect(lyrics?.timingReason).toBeNull();
    expect(selectTrackLyrics([record({albumName:'Other release'})],track,180)?.timingReason).toBe('album');
  });
  it('requires duration within two seconds and never guesses an offset from total length', () => {
    expect(selectTrackLyrics([record()],track,182)?.timingReason).toBeNull();
    const mismatch = selectTrackLyrics([record()],track,187);
    expect(mismatch?.timingReason).toBe('duration');
    expect(mismatch?.synced[0].at).toBe(10);
    expect(selectTrackLyrics([record()],track,0)?.timingReason).toBe('unconfirmed');
    expect(selectTrackLyrics([record({duration:undefined})],track,180)?.timingReason).toBe('unconfirmed');
  });
  it('does not treat copied video-length metadata as proof of synchronized video lyrics', () => {
    const video = { ...track, recordingType:'video' as const, duration:188 };
    const lyrics = selectTrackLyrics([record(), record({id:2,duration:188})],video,188);
    expect(lyrics?.recording.id).toBe(2);
    expect(lyrics?.timingReason).toBe('video');
    expect(lyrics?.plain).toEqual(['Original opening','Original second line']);
  });
  it('keeps restored YouTube records without a song/video identity unconfirmed', () => {
    const restored={...track,id:'abcdefghijk'};
    expect(selectTrackLyrics([record()],restored,180,YOUTUBE_MUSIC_ID)?.timingReason).toBe('unconfirmed');
    expect(selectTrackLyrics([record()],{...restored,recordingType:'song'},180,YOUTUBE_MUSIC_ID)?.timingReason).toBeNull();
    expect(selectTrackLyrics([record()],restored,180,'independent-source')?.timingReason).toBeNull();
  });
  it('marks conflicting near-duration timelines as ambiguous, but identical releases agree', () => {
    const withoutAlbum = {...track,album:undefined};
    expect(selectTrackLyrics([record(),record({id:2,albumName:'Compilation'})],withoutAlbum,180)?.timingReason).toBeNull();
    expect(selectTrackLyrics([record(),record({id:2,syncedLyrics:'[00:14.00]Different original timing'})],withoutAlbum,180)?.timingReason).toBe('ambiguous');
  });
  const acrossRecording = [12, 24, 36, 48, 62, 74, 86, 100, 131, 143, 155, 167];
  const timingFixture = (shift = 0, skip = -1, punctuation = '') => acrossRecording.flatMap((time, index) => {
    if(index===skip)return [];
    const at=time+shift;
    return ['['+String(Math.floor(at/60)).padStart(2,'0')+':'+(at%60).toFixed(2).padStart(5,'0')+']Distinct fixture lyric '+index+punctuation];
  }).join('\n');

  it('auto-syncs slightly different lyric transcriptions only when unique lines agree throughout the track', () => {
    const original = record({syncedLyrics:timingFixture()});
    const nearCopy = record({id:2,duration:179.7,syncedLyrics:timingFixture(.7,3,'!')});
    expect(selectTrackLyrics([nearCopy,original],track,180)?.timingReason).toBeNull();
    expect(selectTrackLyrics([nearCopy,original],track,180)?.recording.id).toBe(1);
    expect(selectTrackLyrics([nearCopy,original],track,179.7)?.timingReason).toBeNull();
  });

  it('keeps equally long edits manual when matching words are shifted or only cover one passage', () => {
    const original = record({syncedLyrics:timingFixture()});
    const shifted = record({id:2,syncedLyrics:timingFixture(4)});
    const onlyOpening = record({id:3,syncedLyrics:timingFixture().split('\n').slice(0,5).join('\n')});
    const chorusOnly = record({id:4,syncedLyrics:timingFixture().replace(/Distinct fixture lyric \d+/g,'Distinct fixture lyric 1')});
    for (const alternate of [shifted,onlyOpening,chorusOnly]) {
      expect(selectTrackLyrics([original,alternate],track,180)?.timingReason).toBe('ambiguous');
    }
  });
  it('keeps unknown identity, unsupported embedded offsets and impossible timelines unconfirmed', () => {
    expect(selectTrackLyrics([record({id:undefined})],track,180)?.timingReason).toBe('unconfirmed');
    expect(selectTrackLyrics([record({syncedLyrics:'[offset:500]\n[00:10.00]Original line'})],track,180)?.timingReason).toBe('unconfirmed');
    expect(selectTrackLyrics([record({syncedLyrics:'[03:10.00]Beyond this recording'})],track,180)?.timingReason).toBe('unconfirmed');
    expect(parseSyncedLyrics('[00:75.00]Invalid seconds\n[01:15.00]Original valid line')).toEqual([{at:75,text:'Original valid line'}]);
  });
  it('requires exact title and artist identity even for matching durations', () => {
    expect(selectTrackLyrics([record({trackName:'Original song (live)'})],track)).toBeNull();
    expect(selectTrackLyrics([record({artistName:'Another artist'})],track)).toBeNull();
    expect(selectTrackLyrics([record({instrumental:true})],track)).toBeNull();
  });
  it('uses one offset for highlighting, displayed timestamps and line seek', () => {
    const lines = parseSyncedLyrics(record().syncedLyrics);
    expect(lyricAt(lines,12,3)).toBe(-1);
    expect(lyricAt(lines,13,3)).toBe(0);
    expect(lyricSeekTime(lines[0],3,180)).toBe(13);
    expect(lyricAt(lines,7,-3)).toBe(0);
    expect(lyricSeekTime(lines[0],-3,180)).toBe(7);
    expect(lyricSeekTime(lines[0],-20,180)).toBe(0);
    expect(lyricSeekTime(lines[1],3,21)).toBe(21);
    expect(lyricAt(lines,Number.NaN,0)).toBe(-1);
  });
  it('isolates and resets bounded session corrections by source, track, duration and lyric identity', () => {
    const lyrics = selectTrackLyrics([record()],track)!;
    const store = new LyricTimingStore(2), key = lyricRecordingKey('source-a',track,180,lyrics);
    store.set(key,3);
    expect(store.get(key)).toBe(3);
    for(const other of [lyricRecordingKey('source-b',track,180,lyrics),lyricRecordingKey('source-a',{...track,id:'different'},180,lyrics),
      lyricRecordingKey('source-a',track,181,lyrics),lyricRecordingKey('source-a',track,180,{...lyrics,identity:'changed lyrics'})]) expect(store.get(other)).toBeUndefined();
    store.reset(key);expect(store.get(key)).toBeUndefined();
    store.set(key,0);expect(store.get(key)).toBe(0);
    store.set('bad',Number.NaN);store.set('bad',121);expect(store.get('bad')).toBeUndefined();
    store.set('second',1);store.set('third',2);expect(store.get(key)).toBeUndefined();
  });
  it('retains YouTube video identity through shelves, saved tracks and recent playback', () => {
    const row = { musicResponsiveListItemRenderer: { playlistItemData:{videoId:'abcdefghijk'},
      flexColumns:[{musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:track.title}]}}},
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Video'},{text:' · '},{text:track.artist},{text:' · '},{text:'3:08'}]}}}],
    } };
    const video = parseYouTubeMusicResults([row]).tracks[0];
    expect(video.recordingType).toBe('video');expect(video.duration).toBe(188);
    expect(savedTrack(video).recordingType).toBe('video');
    expect(makeRecentPlay('source',video).track.recordingType).toBe('video');
    const home = parseYouTubeMusicHome({musicCarouselShelfRenderer:{title:{runs:[{text:'Original shelf'}]},contents:[row]}});
    expect(catalogTrack(home[0].items[0]).recordingType).toBe('video');
    expect(isVideoRecording({...track,id:'abcdefghijk',artworkURL:'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg?sqp=synthetic&rs=synthetic'})).toBe(true);
    expect(isVideoRecording({...track,id:'abcdefghijk',artworkURL:'https://i.ytimg.com.example.test/vi/abcdefghijk/hqdefault.jpg'})).toBe(false);
  });
});

describe('lyric-only scrolling', () => {
  it('positions an active row within the lyric viewport and clamps the boundaries', () => {
    expect(lyricFollowTop(0, 40, 300, 1500)).toBe(0);
    expect(lyricFollowTop(420, 40, 300, 1500)).toBe(320);
    expect(lyricFollowTop(1480, 20, 300, 1500)).toBe(1200);
    expect(lyricFollowTop(50, 20, 300, 200)).toBe(0);
    expect(lyricFollowTop(NaN, 20, 300, 1500)).toBe(0);
    expect(lyricFollowTop(100, 20, 0, 1500)).toBe(0);
    expect(lyricFollowTop(-1, 20, 300, 1500)).toBe(0);
  });
  it('owns navigation keys without changing audio or swallowing unrelated keys', () => {
    expect(lyricBrowseTop('ArrowDown', 100, 300, 1500)).toBe(148);
    expect(lyricBrowseTop('ArrowUp', 100, 300, 1500)).toBe(52);
    expect(lyricBrowseTop('PageDown', 100, 300, 1500)).toBe(355);
    expect(lyricBrowseTop('PageUp', 400, 300, 1500)).toBe(145);
    expect(lyricBrowseTop('Home', 100, 300, 1500)).toBe(0);
    expect(lyricBrowseTop('End', 100, 300, 1500)).toBe(1200);
    expect(lyricBrowseTop('ArrowDown', 1190, 300, 1500)).toBe(1200);
    expect(lyricBrowseTop('ArrowLeft', 100, 300, 1500)).toBeUndefined();
    expect(lyricBrowseTop(' ', 100, 300, 1500)).toBeUndefined();
    expect(lyricBrowseTop('End', 100, 0, 1500)).toBeUndefined();
  });
});


describe('Current recording audio badges', () => {
  const labels = (items: ReturnType<typeof decoderAudioBadges>) => items.map(item => item.label);
  it('displays decoded codecs, numeric parameters and only supported lossless claims', () => {
    expect(labels(decoderAudioBadges({codec:'aac',sampleRate:44100,bitrate:128000,channels:2}))).toEqual(['AAC','44.1 kHz','128 kbps','Stereo']);
    expect(labels(decoderAudioBadges({codec:'opus',sampleRate:48000}))).toEqual(['Opus','48 kHz']);
    expect(labels(decoderAudioBadges({codec:'eac3',sampleRate:48000,channels:6}))).toEqual(['Dolby Digital Plus','48 kHz','6 ch']);
    expect(labels(decoderAudioBadges({codec:'flac',sampleRate:96000}))).toEqual(['FLAC','Lossless','96 kHz']);
    expect(labels(decoderAudioBadges({codec:'pcm_s24le',sampleRate:96000}))).toEqual(['PCM','Hi-Res','24-bit','96 kHz']);
    expect(labels(decoderAudioBadges({codec:'__proto__',sampleRate:NaN,bitrate:Infinity,channels:99}))).toEqual([]);
  });
  it('distinguishes explicit provider format/quality claims from decoded metadata', () => {
    expect(labels(providerAudioBadges('FLAC','24-bit / 96 kHz'))).toEqual(['FLAC','Hi-Res','24-bit','96 kHz']);
    expect(labels(providerAudioBadges('aac','Hi-Res Lossless 128 kbps'))).toEqual(['AAC','128 kbps']);
    expect(labels(providerAudioBadges('eac3','Dolby Atmos'))).toEqual(['Dolby Digital Plus','Dolby Atmos']);
    expect(labels(providerAudioBadges('audio/wav'))).toEqual(['WAV']);
    expect(providerAudioBadges('hls','high')).toEqual([]);
    expect(providerAudioBadges('FLAC','24-bit 96 kHz').every(item=>item.origin==='provider')).toBe(true);
    expect(decoderAudioBadges({codec:'aac'}).every(item=>item.origin==='decoder')).toBe(true);
  });
});
