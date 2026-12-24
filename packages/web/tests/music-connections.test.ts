import { afterEach, describe, expect, it, vi } from 'vitest';
import { readMusicSources, remembersMusicSources, saveMusicSources, youtubeMusicConnection, soundcloudMusicConnection, SOUNDCLOUD_MUSIC_ID } from '../src/lib/music/connections';

import { parseYouTubeMusicHome, parseYouTubeMusicRadio, parseYouTubeMusicSearch, youtubeMusicProvider, nativeCrossfadeIndex, nativeCrossfadeSeconds, matchesNativeCrossfadeOffer, type NativeCrossfadeIntent } from '../src/lib/music/youtube-music';
import { parseSoundCloudTracks, publicSoundCloudId, nativeSoundCloudTarget, soundcloudMusicProvider } from '../src/lib/music/soundcloud';
import { providerFor } from '../src/lib/music/providers';
import { YouTubeMetadataCache } from '../src/lib/music/youtube-metadata-cache';

const values = new Map<string, string>();
vi.stubGlobal('localStorage', {
  getItem(key: string) { return values.get(key) ?? null; },
  setItem(key: string, value: string) { values.set(key, value); },
  removeItem(key: string) { values.delete(key); },
});

const example = {
  id: 'testing',
  url: 'https://example.test/fictional-secret/manifest.json',
  manifest: {
    id: 'test.provider', name: 'Test source', version: '1.0',
    resources: ['search', 'stream'],
  },
};

afterEach(() => {
  values.clear();
});

describe('native crossfade intent', () => {
  const source = 'youtube';
  const a = { id: 'abcdefghijk', queueSourceId: source };
  const b = { id: 'abcdefghijl', queueSourceId: source };
  const c = { id: 'abcdefghijm', queueSourceId: source, playNext: true };
  const url = 'https://www.youtube.com/watch?v=abcdefghijl';
  it('only arms the distinct next same-source queue entry', () => {
    expect(nativeCrossfadeIndex([a,b], 0, false, 'off', source, a.id)).toBe(1);
    expect(nativeCrossfadeIndex([a,c,b], 0, false, 'off', source, a.id)).toBe(1);
    expect(nativeCrossfadeIndex([a,b], 0, false, 'all', source, a.id)).toBe(1);
    expect(nativeCrossfadeIndex([a,b], 1, false, 'all', source, b.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,b], 0, true, 'off', source, a.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,b], 0, false, 'one', source, a.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,a], 0, false, 'off', source, a.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,{...b,queueSourceId:'other'}], 0, false, 'off', source, a.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,b], 0, false, 'off', source, b.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,{...b,id:'invalid'}], 0, false, 'off', source, a.id)).toBe(-1);
    expect(nativeCrossfadeIndex([a,b], -1, false, 'off', source, a.id)).toBe(-1);
  });
  it('accepts only closed durations and the exact still-armed offer', () => {
    expect([0,1,2,3,4,5,8,9,NaN,Infinity].map(nativeCrossfadeSeconds)).toEqual([0,0,0,3,0,5,8,0,0,0]);
    const intent: NativeCrossfadeIntent = {request:'old',url,seconds:3,epoch:1};
    const offer = {request:'old',url,seconds:3,epoch:1};
    expect(matchesNativeCrossfadeOffer(intent,offer)).toBe(true);
    expect(matchesNativeCrossfadeOffer(intent,{...offer,epoch:2})).toBe(false);
    expect(matchesNativeCrossfadeOffer(intent,{...offer,request:'stale'})).toBe(false);
    expect(matchesNativeCrossfadeOffer(intent,{...offer,url:'https://www.youtube.com/watch?v=abcdefghijm'})).toBe(false);
    expect(matchesNativeCrossfadeOffer(intent,{...offer,seconds:5})).toBe(false);
    expect(matchesNativeCrossfadeOffer({...intent,seconds:0,epoch:0},offer)).toBe(false);
    expect(matchesNativeCrossfadeOffer(null,offer)).toBe(false);
  });
});

describe('remembered music sources', () => {
  it('does not store private sources without explicit consent', () => {
    saveMusicSources(false, [example]);
    expect(readMusicSources()).toEqual([]);
    expect(values.size).toBe(0);
  });

  it('restores opted-in sources, then forgets them when unchecked', () => {
    saveMusicSources(true, [example]);
    expect(remembersMusicSources()).toBe(true);
    expect(readMusicSources()).toEqual([example]);
    saveMusicSources(false, [example]);
    expect(remembersMusicSources()).toBe(false);
    expect(readMusicSources()).toEqual([]);
  });

  it('ignores malformed saved data and duplicates', () => {
    saveMusicSources(true, [example, example]);
    expect(readMusicSources()).toEqual([example]);
    values.set('aiostreams-desktop-music-sources-v1', JSON.stringify([{ url: 'javascript:bad' }]));
    expect(readMusicSources()).toEqual([]);
  });
});

describe('provider discriminator migration', () => {
  it('keeps existing stored source IDs and explicit Eclipse provider kinds', () => {
    saveMusicSources(true, [{ ...example, kind: 'eclipse' }]);
    expect(readMusicSources()).toEqual([{ ...example, kind: 'eclipse' }]);
  });
  it('rejects unknown provider kinds instead of guessing an addon transport', () => {
    values.set('aiostreams-desktop-music-remember-v1', 'true');
    values.set('aiostreams-desktop-music-sources-v1', JSON.stringify([
      { ...example, kind: 'future-provider' },
    ]));
    expect(readMusicSources()).toEqual([]);
  });
});

describe('built-in YouTube Music connection', () => {
  it('restores fixed provider metadata and ignores stored endpoint overrides', () => {
    const source = youtubeMusicConnection();
    saveMusicSources(true, [{ ...source, url: 'https://untrusted.example/' }, example]);
    expect(readMusicSources()).toEqual([source, example]);
  });
});

describe('YouTube Music native playback target', () => {
  const track = { id: 'abcdefghijk', title: 'Fixture', artist: 'Fixture' };
  const url = 'https://www.youtube.com/watch?v=abcdefghijk';

  it('accepts the exact native target and preserves direct media on other platforms', async () => {
    const request = vi.fn(async () => ({ url }));
    await expect(youtubeMusicProvider(request).resolve(track)).resolves.toMatchObject({ url });
    expect(request).toHaveBeenCalledWith('audio', track.id, undefined);
    const direct = 'https://media.googlevideo.com/audio';
    await expect(youtubeMusicProvider(async () => ({ url: direct })).resolve(track))
      .resolves.toMatchObject({ url: direct });
  });

  it('rejects mismatched video IDs and unrelated destinations', async () => {
    for (const invalid of [url + '&list=extra', 'https://www.youtube.com/watch?v=zyxwvutsrqp', 'https://example.test/audio']) {
      await expect(youtubeMusicProvider(async () => ({ url: invalid })).resolve(track)).rejects.toThrow();
    }
  });
});

describe('YouTube Music home catalogues', () => {
  const row = (title: string, navigationEndpoint: object) => ({
    musicTwoRowItemRenderer: {
      title: { runs: [{ text: title }] }, navigationEndpoint,
      subtitle: { runs: [{ text: 'Fixture artist' }] },
      thumbnailRenderer: {
        musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: 'https://example.test/cover.jpg' }] } },
      },
    },
  });
  const home = {
    contents: {
      sectionListRenderer: {
        contents: [
          { musicCarouselShelfRenderer: {
            header: { musicCarouselShelfBasicHeaderRenderer: { title: { runs: [{ text: 'From the provider' }] } } },
            contents: [
              row('Track', { watchEndpoint: { videoId: 'abcdefghijk' } }),
              row('Track duplicate', { watchEndpoint: { videoId: 'abcdefghijk' } }),
              row('Album', { browseEndpoint: { browseId: 'MPREfixture' } }),
              row('Invalid', { watchEndpoint: { videoId: 'short' } }),
            ],
          } },
          { musicShelfRenderer: {
            title: { runs: [{ text: 'Unsupported' }] },
            contents: [row('Invalid', { browseEndpoint: { browseId: 'FEmusic_library' } })],
          } },
        ],
      },
    },
  };

  it('keeps real shelf titles, artwork and validated identities; separates mixed collections', () => {
    const shelves = parseYouTubeMusicHome(home);
    expect(shelves.map(shelf => shelf.definition)).toEqual([
      { id: 'home:0:track', name: 'From the provider', type: 'track' },
      { id: 'home:0:album', name: 'From the provider', type: 'album' },
    ]);
    expect(shelves[0]?.items).toMatchObject([{ id: 'abcdefghijk', title: 'Track', artworkURL: 'https://example.test/cover.jpg' }]);
    expect(shelves[1]?.items).toMatchObject([{ id: 'MPREfixture', title: 'Album' }]);
    expect(parseYouTubeMusicHome(null)).toEqual([]);
  });

  it('loads one home response per discovery refresh and exposes only its own catalogues', async () => {
    const request = vi.fn(async () => home);
    const provider = youtubeMusicProvider(request);
    const signal = new AbortController().signal;
    const definitions = await provider.catalogs(signal);
    expect(request).toHaveBeenCalledWith('home', '', signal);
    const first = definitions[0]!;
    expect(await provider.catalog(first, 0, signal)).toHaveLength(1);
    expect(await provider.catalog(first, 30, signal)).toEqual([]);
    expect(await provider.catalog({ ...first, id: 'unknown' })).toEqual([]);
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('built-in public SoundCloud source', () => {
  const track = { id: '123456789', title: 'Fixture song', artist: 'Fixture artist', duration: 42.5 };
  it('restores the canonical source without trusting stored endpoints', () => {
    const source = soundcloudMusicConnection();
    saveMusicSources(true, [{ ...source, url: 'https://private.test/token' }, { ...source, id: 'forged' }, example]);
    expect(readMusicSources()).toEqual([source, example]);
    expect(source.id).toBe(SOUNDCLOUD_MUSIC_ID);
    expect(providerFor(source).kind).toBe('soundcloud');
  });
  it('validates the complete decimal identity without a private token or arbitrary URL', async () => {
    expect(publicSoundCloudId('18446744073709551615')).toBe(true);
    for (const id of ['', '0', '01', '1\n', '1/2', '123?secret_token=x', '18446744073709551616']) {
      expect(publicSoundCloudId(id)).toBe(false);
      expect(() => nativeSoundCloudTarget(id)).toThrow();
    }
    const request = vi.fn();
    await expect(soundcloudMusicProvider(request).resolve(track)).resolves.toEqual({ url: 'https://api.soundcloud.com/tracks/123456789' });
    expect(request).not.toHaveBeenCalled();
  });
  it('projects only public display metadata and deduplicates partial rows', () => {
    const safe = { ...track, artworkURL: 'https://i1.sndcdn.com/artworks-fixture-t500x500.jpg' };
    const result = parseSoundCloudTracks([
      { ...safe, streamURL: 'https://private.test/secret', http_headers: { Authorization: 'private' } },
      safe, { ...track, id: '456', artworkURL: 'https://i1.sndcdn.com/private.jpg?token=secret' },
      { ...track, id: '789?secret=1' }, { ...track, id: '222', title: 'https://private.test/secret' },
    ]);
    expect(result.tracks).toEqual([safe, { ...track, id: '456', artworkURL: undefined }]);
    expect(result.albums).toEqual([]);
    expect(JSON.stringify(result)).not.toMatch(/private|secret|streamURL|Authorization/);
    expect(() => parseSoundCloudTracks(Array(21).fill(track))).toThrow();
  });
  it('delivers incremental results, honors cancellation and does not invent catalogues', async () => {
    const abort = new AbortController();
    const partial = vi.fn();
    const request = vi.fn(async (_query: string, signal?: AbortSignal, onRows?: (rows: unknown[]) => void) => {
      expect(signal).toBe(abort.signal);
      onRows?.([track]);
      return [track, { ...track, id: '456' }];
    });
    const provider = soundcloudMusicProvider(request);
    const result = await provider.search(' fixture ', abort.signal, partial);
    expect(partial).toHaveBeenCalledWith(parseSoundCloudTracks([track]));
    expect(result.tracks).toHaveLength(2);
    expect(request).toHaveBeenCalledTimes(1);
    expect(await provider.catalogs()).toEqual([]);
    abort.abort();
    await expect(provider.search('fixture', abort.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('YouTube Music radio',()=>{
  const text=(s:string)=>({runs:[{text:s}]});
  const track=(id:string,title:string)=>({videoId:id,title:text(title),longBylineText:text('Fixture artist'),lengthText:text('3:45'),
    navigationEndpoint:{watchEndpoint:{videoId:id,watchEndpointMusicSupportedConfigs:{watchEndpointMusicConfig:{musicVideoType:'MUSIC_VIDEO_TYPE_ATV'}}}},
    thumbnail:{thumbnails:[{url:'https://lh3.googleusercontent.com/fixture=w120-h120',width:120,height:120}]}});
  const row=(id:string,title:string)=>({playlistPanelVideoRenderer:track(id,title)});
  const radio=(rows:unknown[])=>({contents:{singleColumnMusicWatchNextResultsRenderer:{tabbedRenderer:{watchNextTabbedResultsRenderer:{tabs:[{tabRenderer:{content:{musicQueueRenderer:{content:{playlistPanelRenderer:{contents:rows}}}}}}]}}}}});
  const data=radio([
    row('abcdefghijk','Seed'),row('abcdefghijl','First'),row('abcdefghijl','Duplicate'),
    {playlistPanelVideoWrapperRenderer:{primaryRenderer:row('abcdefghijm','Wrapped primary'),counterpart:[{counterpartRenderer:row('abcdefghijn','Not primary')}]}},
    {playlistPanelVideoRenderer:{...track('abcdefghijo','Unavailable'),unplayableText:text('Unavailable')}},
    {playlistPanelVideoRenderer:{...track('abcdefghijp','Wrong endpoint'),navigationEndpoint:{watchEndpoint:{videoId:'abcdefghijq'}}}},
    row('invalid','Invalid'),{menuRenderer:row('abcdefghijr','Unrelated menu')},
  ]);
  it('accepts only actual playable primary queue rows and preserves identity',()=>{
    expect(parseYouTubeMusicRadio(data).map(t=>[t.id,t.title])).toEqual([['abcdefghijk','Seed'],['abcdefghijl','First'],['abcdefghijm','Wrapped primary']]);
    expect(parseYouTubeMusicRadio(data)[1]).toMatchObject({duration:225,recordingType:'song',artist:'Fixture artist'});
    expect(parseYouTubeMusicRadio({playlistPanelRenderer:{contents:[row('abcdefghijl','Wrong path')]}})).toEqual([]);
  });
  it('sends an exact validated video seed through the native radio operation',async()=>{
    const request=vi.fn(async()=>data);
    const provider=youtubeMusicProvider(request);
    const signal=new AbortController().signal;
    await expect(provider.radio!({id:'abcdefghijk',title:'Seed',artist:'Fixture artist'},signal)).resolves.toHaveLength(3);
    expect(request).toHaveBeenCalledWith('radio','abcdefghijk',signal);
    await expect(provider.radio!({id:'https://example.test',title:'Bad',artist:''},signal)).rejects.toThrow();
    expect(request).toHaveBeenCalledTimes(1);
  });
});


describe('anonymous YouTube metadata session cache', () => {
  const song = (title: string, artwork = 'https://lh3.googleusercontent.com/fixture=w120-h120') => ({
    musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: 'abcdefghijk' },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } }],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [{ url: artwork }] } } },
      raw_private: 'PRIVATE_FIXTURE', streamURL: 'https://example.test/secret',
    },
  });
  const result = (title: string) => [song(title)];
  it('reuses decoded results across provider instances, expires search and refreshes explicitly', async () => {
    let time = 0;
    let count = 0;
    const cache = new YouTubeMetadataCache(32, 1024 * 1024, 256 * 1024, () => time);
    const request = vi.fn(async () => result('Version ' + ++count));
    const a = youtubeMusicProvider(request, cache);
    const b = youtubeMusicProvider(request, cache);
    const first = await a.search(' query ');
    first.tracks[0].title = 'mutated';
    expect((await b.search('query')).tracks[0].title).toBe('Version 1');
    expect(JSON.stringify(await b.search('query'))).not.toContain('PRIVATE_FIXTURE');
    expect(request).toHaveBeenCalledTimes(1);
    expect((await b.search('query', undefined, undefined, true)).tracks[0].title).toBe('Version 2');
    time = 30_001;
    expect((await a.search('query')).tracks[0].title).toBe('Version 3');
    expect((await a.search('Query')).tracks[0].title).toBe('Version 4');
    expect(request).toHaveBeenCalledTimes(4);
  });
  it('shares a flight without sharing cancellation or mutable result objects', async () => {
    const cache = new YouTubeMetadataCache();
    let finish!: (value: unknown) => void;
    let inner: AbortSignal | undefined;
    const request = vi.fn((_operation, _value, signal) => {
      inner = signal;
      return new Promise<unknown>(resolve => { finish = resolve; });
    });
    const abort = new AbortController();
    const a = youtubeMusicProvider(request, cache).search('fixture', abort.signal);
    const b = youtubeMusicProvider(request, cache).search('fixture');
    const c = youtubeMusicProvider(request, cache).search('fixture');
    await Promise.resolve();
    expect(request).toHaveBeenCalledTimes(1);
    abort.abort();
    await expect(a).rejects.toMatchObject({name:'AbortError'});
    expect(inner?.aborted).toBe(false);
    finish(result('Shared'));
    const [one, two] = await Promise.all([b,c]);
    one.tracks[0].title = 'changed';
    expect(two.tracks[0].title).toBe('Shared');
  });
  it('abandons empty, failed, unsafe, cancelled and superseded responses', async () => {
    const cache = new YouTubeMetadataCache();
    const request = vi.fn()
      .mockResolvedValueOnce([])
      .mockRejectedValueOnce(Error('temporary'))
      .mockResolvedValueOnce([song('Uncacheable','https://example.test/artwork?token=private')])
      .mockResolvedValueOnce(result('Fresh'));
    const p = youtubeMusicProvider(request, cache);
    await expect(p.search('q')).resolves.toMatchObject({tracks:[]});
    await expect(p.search('q')).rejects.toThrow('temporary');
    await expect(p.search('q')).resolves.toMatchObject({tracks:[{title:'Uncacheable'}]});
    await expect(p.search('q')).resolves.toMatchObject({tracks:[{title:'Fresh'}]});
    expect(request).toHaveBeenCalledTimes(4);
    let resolveOld!: (value: unknown) => void;
    let resolveNew!: (value: unknown) => void;
    const delayed = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveOld = resolve; }))
      .mockImplementationOnce(() => new Promise(resolve => { resolveNew = resolve; }));
    const provider = youtubeMusicProvider(delayed, cache);
    const old = provider.search('different');
    await Promise.resolve();
    const fresh = provider.search('different', undefined, undefined, true);
    await Promise.resolve();
    resolveNew(result('New')); await fresh;
    resolveOld(result('Old')); await old;
    expect((await provider.search('different')).tracks[0].title).toBe('New');
    const abort = new AbortController();
    let resolveCancelled!: (value: unknown) => void;
    const cancelled = vi.fn()
      .mockImplementationOnce(() => new Promise(resolve => { resolveCancelled = resolve; }))
      .mockResolvedValueOnce(result('After cancellation'));
    const c = youtubeMusicProvider(cancelled, cache);
    const abandoned = c.search('cancel', abort.signal);
    await Promise.resolve();
    abort.abort();
    await expect(abandoned).rejects.toMatchObject({name:'AbortError'});
    resolveCancelled(result('Abandoned')); await Promise.resolve();
    expect((await c.search('cancel')).tracks[0].title).toBe('After cancellation');
    cache.clear();
    expect(cancelled).toHaveBeenCalledTimes(2);
  });
  it('bounds cache count and bytes, and never caches playback or radio', async () => {
    const cache = new YouTubeMetadataCache(1, 2000, 1000);
    const request = vi.fn(async (operation: string) => operation === 'audio'
      ? {url:'https://www.youtube.com/watch?v=abcdefghijk'} : result('Song'));
    const p = youtubeMusicProvider(request, cache);
    await p.search('a'); await p.search('b'); await p.search('a');
    expect(request.mock.calls.filter(call => call[0] === 'search')).toHaveLength(3);
    const track = {id:'abcdefghijk', title:'Song', artist:'Artist'};
    await p.resolve(track); await p.resolve(track);
    await p.radio!(track); await p.radio!(track);
    expect(request.mock.calls.filter(call => call[0] === 'audio')).toHaveLength(2);
    expect(request.mock.calls.filter(call => call[0] === 'radio')).toHaveLength(2);
    const tiny = youtubeMusicProvider(request, new YouTubeMetadataCache(4, 200, 80));
    await tiny.search('too-large'); await tiny.search('too-large');
    expect(request.mock.calls.filter(call => call[0] === 'search')).toHaveLength(5);
  });
  it('caches collection data rather than the caller-provided title and artwork', async () => {
    const cache = new YouTubeMetadataCache();
    const request = vi.fn(async () => result('Song'));
    const a = youtubeMusicProvider(request, cache);
    const item = {id:'MPREfixture', type:'album' as const, title:'First label'};
    const first = await a.detail(item);
    const second = await youtubeMusicProvider(request, cache).detail({...item,title:'Second label'});
    expect(first.tracks[0].album).toBe('First label');
    expect(second.tracks[0].album).toBe('Second label');
    expect(request).toHaveBeenCalledTimes(1);
    cache.clear();
    await a.detail(item);
    expect(request).toHaveBeenCalledTimes(2);
  });
});


describe('typed YouTube Music search and provider-promoted result', () => {
  const row = (id: string, title: string, label?: string) => ({
    musicResponsiveListItemRenderer: {
      playlistItemData:{videoId:id},
      flexColumns:[
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:title}]}}},
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:label?[{text:label+' • Fixture artist'}]:[]}}},
      ],
    },
  });
  const collection = (id: string, title: string) => ({
    musicTwoRowItemRenderer:{title:{runs:[{text:title}]},navigationEndpoint:{browseEndpoint:{browseId:id}}},
  });
  const card = {title:{runs:[{text:'Promoted song'}]},subtitle:{runs:[{text:'Song • Fixture artist'}]},
    onTap:{watchEndpoint:{videoId:'abcdefghijk'}}};
  const fixture = (top: object = card) => ({contents:{tabbedSearchResultsRenderer:{tabs:[{tabRenderer:{content:{sectionListRenderer:{contents:[
    {musicCardShelfRenderer:top},
    {musicShelfRenderer:{contents:[row('abcdefghijk','Promoted song','Song'),row('abcdefghijl','Music video','Video'),
      row('abcdefghijm','Unlabeled'),collection('MPREfixture','Album'),collection('UCfixture','Artist'),collection('VLfixture','Playlist')]}},
  ]}}}}]}}});
  it('promotes only the exact direct provider card and does not duplicate its track', () => {
    const result = parseYouTubeMusicSearch(fixture());
    expect(result.topResult).toEqual({type:'track',id:'abcdefghijk'});
    expect(result.tracks.map(track=>track.id)).toEqual(['abcdefghijk','abcdefghijl','abcdefghijm']);
    expect(result.tracks[0].recordingType).toBe('song');
    const artist = {title:{runs:[{text:'Artist'}]},onTap:{browseEndpoint:{browseId:'UCfixture'}}};
    expect(parseYouTubeMusicSearch(fixture(artist)).topResult).toEqual({type:'artist',id:'UCfixture'});
    const conflict = {...card,title:{runs:[{text:'Promoted song',navigationEndpoint:{watchEndpoint:{videoId:'abcdefghijl'}}}]}};
    expect(parseYouTubeMusicSearch(fixture(conflict)).topResult).toBeUndefined();
    const nested = parseYouTubeMusicSearch({contents:{unrelatedMenu:{musicCardShelfRenderer:{
      ...card,title:{runs:[{text:'Nested',navigationEndpoint:{watchEndpoint:{videoId:'abcdefghijk'}}}]}}}}});
    expect(nested.topResult).toBeUndefined();
    expect(nested.tracks).toEqual([]);
    const conflictingType = {...card,subtitle:{runs:[{text:'Video'}]}};
    expect(parseYouTubeMusicSearch(fixture(conflictingType)).tracks[0].recordingType).toBe('video');
    expect(parseYouTubeMusicSearch(fixture({...card,onTap:{watchEndpoint:{videoId:'invalid'}}})).topResult).toBeUndefined();
  });
  it('preserves typed identities and excludes contradictory rows from each filter', () => {
    expect(parseYouTubeMusicSearch(fixture(),'songs').tracks.map(t=>[t.id,t.recordingType])).toEqual([['abcdefghijk','song'],['abcdefghijm','song']]);
    expect(parseYouTubeMusicSearch(fixture(),'videos').tracks.map(t=>[t.id,t.recordingType])).toEqual([['abcdefghijl','video'],['abcdefghijm','video']]);
    for (const [filter,id] of [['albums','MPREfixture'],['artists','UCfixture'],['playlists','VLfixture']] as const) {
      const result = parseYouTubeMusicSearch(fixture(),filter);
      expect(result[filter].map(item=>item.id)).toEqual([id]);
      expect(result.tracks).toEqual([]);
      expect(result.topResult).toBeUndefined();
    }
  });
  it('uses the native typed operation and isolates cached filters from the mixed query', async () => {
    const request = vi.fn(async () => fixture());
    const cache = new YouTubeMetadataCache();
    const provider = youtubeMusicProvider(request,cache);
    await provider.search('fixture');
    await provider.search('fixture',undefined,undefined,false,'songs');
    await provider.search('fixture',undefined,undefined,false,'videos');
    await provider.search('fixture',undefined,undefined,false,'songs');
    expect(request.mock.calls.map(call=>call.slice(0,2))).toEqual([['search','fixture'],['search-by','songs\nfixture'],['search-by','videos\nfixture']]);
    await expect(provider.search('fixture',undefined,undefined,false,'anything' as 'songs')).rejects.toThrow('Invalid YouTube');
    expect(request).toHaveBeenCalledTimes(3);
  });
});
