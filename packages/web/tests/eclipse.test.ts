import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  addonEndpoint, loadAddon, loadStore, manifestUrlFor, parseManifest,
  parseStoreRegistry, desktopStoreSuggestions, parseStream, parseTracks, resolveTrack, safeHttpsUrl, searchAddon, isEclipseTrackUnavailable,
  parseCatalogItems, catalogTrack, loadCatalog, loadDetail, parseDetail, parseSearchResults, safeCatalogueLinks, tagOwnedEclipseDetail,
} from '../src/lib/music/eclipse';

import { providerFor } from '../src/lib/music/providers';
import { addonHlsRequest } from '../src/lib/music/eclipse-hls';
import { parseYouTubeMusicDetail, parseYouTubeMusicResults, youtubeMusicProvider } from '../src/lib/music/youtube-music';
import { YouTubeMetadataCache } from '../src/lib/music/youtube-metadata-cache';
import { youtubeMusicConnection, type MusicConnection } from '../src/lib/music/connections';
import { musicMoodGroups, musicMoodShelves } from '../src/lib/music/mood-discovery';

afterEach(() => vi.unstubAllGlobals());

describe('Eclipse stream preparation', () => {
  const manifest = 'https://provider.example/private-fixture/manifest.json';
  const track = { id: 'song', title: 'Track', artist: 'Artist' };
  const preparing = (seconds: string) => new Response(null, {
    status: 503, headers: { 'Retry-After': seconds },
  });
  const ready = () => Response.json({ url: 'https://media.example/song.flac' });

  afterEach(() => vi.useRealTimers());

  it('retries the same stream after the advertised wait, then plays its resolved URL', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(preparing('1')).mockResolvedValueOnce(ready());
    vi.stubGlobal('fetch', fetch);
    const result = resolveTrack(manifest, track).catch(error => error);
    await vi.advanceTimersByTimeAsync(999);
    expect(fetch).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1);
    expect(await result).toMatchObject({ url: 'https://media.example/song.flac' });
    expect(fetch.mock.calls.map(([url]) => url)).toEqual(Array(2).fill(addonEndpoint(manifest, 'stream/song')));
    expect(fetch.mock.calls[1][1]).toMatchObject({ credentials: 'omit', redirect: 'error' });
  });

  it('cancels the wait when playback is superseded', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => preparing('2'));
    vi.stubGlobal('fetch', fetch);
    const controller = new AbortController();
    const result = resolveTrack(manifest, track, controller.signal).catch(error => error);
    await vi.advanceTimersByTimeAsync(1000);
    controller.abort();
    await vi.advanceTimersByTimeAsync(3000);
    expect(await result).toMatchObject({ name: 'AbortError' });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('stops after three retries without treating preparation as a missing track', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockImplementation(async () => preparing('1'));
    vi.stubGlobal('fetch', fetch);
    const result = resolveTrack(manifest, track).catch(error => error);
    await vi.advanceTimersByTimeAsync(3000);
    const error = await result;
    expect(error).toMatchObject({ message: 'Request failed (HTTP 503).' });
    expect(isEclipseTrackUnavailable(error)).toBe(false);
    expect(fetch).toHaveBeenCalledTimes(4);
  });

  it('aborts an in-flight retry when the 30-second budget expires', async () => {
    vi.useFakeTimers();
    const fetch = vi.fn().mockResolvedValueOnce(preparing('1')).mockImplementationOnce(
      async (_url: string, init: RequestInit) => new Promise((_resolve, reject) => {
        init.signal?.addEventListener('abort', () => reject(init.signal?.reason), { once: true });
      }),
    );
    vi.stubGlobal('fetch', fetch);
    const result = resolveTrack(manifest, track).catch(error => error);
    await vi.advanceTimersByTimeAsync(30_000);
    expect(await result).toMatchObject({ message: 'Request failed (HTTP 503).' });
    expect(fetch).toHaveBeenCalledTimes(2);
  });

  it.each([[401, '1'], [403, '1'], [429, '1'], [503, ''], [503, 'invalid'], [503, '60']])(
    'does not retry HTTP %s with Retry-After %j', async (status, wait) => {
      const fetch = vi.fn().mockResolvedValue(new Response(null, {
        status: Number(status), headers: { 'Retry-After': String(wait) },
      }));
      vi.stubGlobal('fetch', fetch);
      const error = await resolveTrack(manifest, track).catch(reason => reason);
      expect(error).toMatchObject({ message: `Request failed (HTTP ${status}).` });
      expect(isEclipseTrackUnavailable(error)).toBe(false);
      expect(fetch).toHaveBeenCalledTimes(1);
    },
  );

  it('does not retry search even on a preparation-shaped response', async () => {
    const fetch = vi.fn().mockResolvedValue(preparing('1'));
    vi.stubGlobal('fetch', fetch);
    await expect(searchAddon(manifest, 'Track')).rejects.toThrow('HTTP 503');
    expect(fetch).toHaveBeenCalledTimes(1);
  });
});

describe('Eclipse public addon compatibility', () => {
  it('filters duplicate and unsafe registry entries', () => {
    expect(parseStoreRegistry({ addons: [
      { id: 'one', name: 'SoundCloud', setupUrl: 'https://sc.eclipsemusic.app/' },
      { id: 'one', name: 'Duplicate', setupUrl: 'https://ignore.example/' },
      { id: 'two', name: 'Grid', manifestUrl: 'https://provider.example/manifest.json' },
      { id: 'bad', name: 'Code', setupUrl: 'javascript:alert(1)' },
    ] }).map(({ id }) => id)).toEqual(['one', 'two']);
    expect(() => parseStoreRegistry({})).toThrow('invalid registry');
  });

  it('does not recommend known desktop-incompatible community sources, but keeps the full registry available', () => {
    const ids = [
      'com.eclipse.community.ytmusic',
      'com.eclipse.community.soundcloud.eclipse',
      'com.eclipse.community.soundcloud',
      'com.eclipse.community.ytmusic.ricky',
      'com.eclipse.community.ultramax',
      'com.eclipse.community.internetarchive',
      'private.custom.addon',
    ];
    const all = parseStoreRegistry({ addons: ids.map(id => ({
      id, name: id, setupUrl: 'https://addons.example/setup',
    })) });
    expect(all.map(({ id }) => id)).toEqual(ids);
    expect(desktopStoreSuggestions(all).map(({ id }) => id)).toEqual([
      'com.eclipse.community.ultramax',
      'com.eclipse.community.internetarchive',
      'private.custom.addon',
    ]);
  });

  it('preserves personal URL paths while rejecting unsafe schemes', () => {
    expect(safeHttpsUrl('https://user:pass@example.com/')).toBeUndefined();
    expect(manifestUrlFor('https://source.example/fake-secret/'))
      .toBe('https://source.example/fake-secret/manifest.json');
    expect(addonEndpoint('https://source.example/fake-secret/manifest.json', 'stream/a%2Fb'))
      .toBe('https://source.example/fake-secret/stream/a%2Fb');
    expect(() => manifestUrlFor('file:///etc/passwd')).toThrow('HTTPS');
    expect(() => manifestUrlFor('http://remote.example/')).toThrow('HTTPS');
  });

  it('supports YouTube base URLs plus UltraMax and Tido manifest shapes with fake tokens', () => {
    const youtube = 'https://youtube.example/u/fake-profile';
    const deezer = 'https://deezer.example/' + 'a'.repeat(192) + '/manifest.json';
    const tidal = 'https://tidal.example/0123456789abcdef0123456789abcdef/manifest.json';
    for (const [input, expected] of [
      [youtube, youtube + '/manifest.json'], [deezer, deezer], [tidal, tidal],
    ]) {
      expect(manifestUrlFor(input)).toBe(expected);
      expect(addonEndpoint(input, 'search')).toBe(expected.replace(/manifest\.json$/, 'search'));
    }
  });

  it('accepts Tido optional resources but not a store-only manifest', () => {
    expect(parseManifest({
      id: 'com.example.tido', name: 'Tido', version: '1.44.3',
      resources: ['search', 'stream', 'settings', 'isrc', 'resolve', 'notifications'],
    }).resources).toContain('stream');
    expect(() => parseManifest({ id: 'store', name: 'Store', version: '1', resources: ['addon-store'] }))
      .toThrow('both music search and streaming');
  });

  it('explains why a protected playback-only manifest cannot be connected', () => {
    const manifest = { id: 'protected-fixture', name: 'Protected fixture', version: '1',
      resources: ['stream', 'metadata', 'resolve'], drmSystems: ['widevine', 'fairplay'] };
    expect(() => parseManifest(manifest))
      .toThrow('This addon advertises protected playback but does not offer music search.');
    expect(() => parseManifest({ ...manifest, drmSystems: [] }))
      .toThrow('both music search and streaming');
    expect(parseManifest({ ...manifest, resources: ['search', ...manifest.resources] }).resources)
      .toContain('search');
  });

  it('parses tracks and rejects non-HTTP media and malformed results', () => {
    expect(parseTracks({ albums: [{ id: 'a' }] })).toEqual([]);
    expect(parseTracks({ tracks: [
      { id: 'one', title: 'Track', artist: 'Artist', artworkURL: 'data:text/html,bad' },
    ] })[0].artworkURL).toBeUndefined();
    expect(() => parseTracks({ tracks: {} })).toThrow('invalid search results');
    expect(parseTracks({ tracks: [
      { id: 'song', title: 'Track', artist: 'Artist', recordingType: 'song' },
      { id: 'video', title: 'Track', artist: 'Artist', recordingType: 'video' },
      { id: 'unknown', title: 'Track', artist: 'Artist', recordingType: 'untrusted' },
    ] }).map(track => track.recordingType)).toEqual(['song', 'video', undefined]);
  });

  it('recognizes explicit HLS and direct manifest URLs but still rejects DASH and unknown adaptive formats', async () => {
    expect(parseStream({ url: 'https://audio.example/a.flac' }).url).toBe('https://audio.example/a.flac');
    expect(parseStream({ url: 'https://audio.example/a.m3u8', manifest: 'hls' }).manifest).toBe('hls');
    expect(parseStream({ url: 'https://audio.example/stream', format: 'application/vnd.apple.mpegurl' }).manifest).toBe('hls');
    expect(parseStream({ url: 'https://audio.example/stream', manifest: 'HLS' }).manifest).toBe('hls');
    expect(() => parseStream({ url: 'https://audio.example/a.mpd', manifest: 'hls' })).toThrow('unsupported adaptive');
    expect(() => parseStream({ url: 'https://audio.example/a.m3u8', manifest: 'unknown' })).toThrow('unsupported adaptive');
    expect(() => parseStream({ url: 'https://audio.example/a', format: 'application/dash+xml' })).toThrow('unsupported adaptive');
    expect(() => parseStream({ url: 'http://audio.example/a.m3u8' })).toThrow('secure playable');
    await expect(resolveTrack('https://provider.example/fake/manifest.json',
      { id: 'a', title: 'Track', artist: 'Artist', streamURL: 'https://audio.example/a.m3u8' }
    )).resolves.toMatchObject({ manifest: 'hls' });
  });

  it('keeps HLS resource loading on the issued HTTPS origin, with abort and only valid byte-range headers', () => {
    const root = 'https://audio.example/manifest.m3u8';
    const controller = new AbortController();
    const request = addonHlsRequest(root, 'https://audio.example/a.ts', {
      credentials: 'include', redirect: 'follow', signal: controller.signal,
      headers: { Range: 'bytes=0-23', Authorization: 'synthetic', Cookie: 'synthetic' },
    });
    expect(request.credentials).toBe('omit');
    expect(request.redirect).toBe('error');
    expect(request.referrerPolicy).toBe('no-referrer');
    expect(request.cache).toBe('no-store');
    expect([...request.headers]).toEqual([['range', 'bytes=0-23']]);
    controller.abort();
    expect(request.signal.aborted).toBe(true);
    for (const target of ['http://audio.example/a.ts', 'https://outside.example/a.ts',
      'https://audio.example:444/a.ts', 'https://user:password@audio.example/a.ts',
      'https://audio.example/a.ts#fragment', 'file:///tmp/test']) {
      expect(() => addonHlsRequest(root, target)).toThrow('Unsupported addon HLS resource');
    }
    expect(() => addonHlsRequest(root, 'https://audio.example/a.ts', {headers:{Range:'bytes=1-2,4-5'}})).toThrow('byte range');
  });

  it('uses the documented endpoints without sending session cookies', async () => {
    const requests: { url: string; credentials?: RequestCredentials }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
      requests.push({ url, credentials: opts.credentials });
      if (url.endsWith('registry.json')) return new Response(JSON.stringify({
        addons: [{ id: 'one', name: 'Test', setupUrl: 'https://test.example/' }],
      }));
      if (url.endsWith('manifest.json')) return new Response(JSON.stringify({
        id: 'source', name: 'Source', version: '1', resources: ['search', 'stream'],
      }));
      if (url.includes('/search?')) return new Response(JSON.stringify({
        tracks: [{ id: 'track/one', title: 'One', artist: 'Artist' }],
      }));
      return new Response(JSON.stringify({ url: 'https://audio.example/track.mp3' }));
    }));
    expect((await loadStore())[0].id).toBe('one');
    const manifest = 'https://source.example/fake-token/manifest.json';
    expect((await loadAddon(manifest)).name).toBe('Source');
    const tracks = await searchAddon(manifest, 'My song');
    expect(tracks[0].id).toBe('track/one');
    expect((await resolveTrack(manifest, tracks[0])).url).toBe('https://audio.example/track.mp3');
    expect(requests.map(({ url }) => url)).toContain('https://source.example/fake-token/search?q=My+song');
    expect(requests.every(({ credentials }) => credentials === 'omit')).toBe(true);
  });
  it('preserves query-based access settings for addon search and stream endpoints', () => {
    const manifest = 'https://provider.example/private/manifest.json?key=synthetic-token';
    expect(addonEndpoint(manifest, 'search'))
      .toBe('https://provider.example/private/search?key=synthetic-token');
    expect(addonEndpoint(manifest, 'stream/track'))
      .toBe('https://provider.example/private/stream/track?key=synthetic-token');
  });

  it('reports fetch failures without exposing a personalized addon URL', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => {
      throw new TypeError('Failed to fetch from a private addon URL');
    }));
    await expect(loadAddon('https://provider.example/private/manifest.json'))
      .rejects.toThrow('Cannot reach the addon.');
  });

  it('accepts named catalog shelves and safely rejects malformed entries', () => {
    const manifest = parseManifest({
      id: 'my.catalog', name: 'My Catalog', version: '1.0',
      resources: ['search', 'stream', 'catalog'],
      catalogs: [
        { id: 'hits', type: 'track', name: 'Top Hits' },
        { id: 'albums', type: 'album', name: 'Albums' },
        { id: 'hits', type: 'track', name: 'Duplicate' },
        { id: 'bad', type: 'html', name: 'Unsafe' },
      ],
    });
    expect(manifest.catalogs?.map((row) => row.id)).toEqual(['hits', 'albums']);
    expect(parseCatalogItems({
      items: [
        { id: 'song', type: 'track', title: 'Song', artist: 'Artist', durationMs: 180000 },
        { id: 'album', type: 'album', title: 'Album' },
      ],
    }, 'track')).toHaveLength(1);
    expect(catalogTrack(parseCatalogItems({items: [{id:'song',type:'track',title:'Song',artist:'Artist',durationMs:180000}]}, 'track')[0]).duration).toBe(180);
  });

  it('keeps catalog requests scoped to source-owned ids and tokenized URLs', async () => {
    const requests: string[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string) => {
      requests.push(url);
      if (url.includes('/catalog/')) return new Response(JSON.stringify({
        items: [{ id: 't-1', type: 'track', title: 'Track', artist: 'A', durationMs: 125000 }],
      }));
      return new Response(JSON.stringify({
        id: 'album/1', title: 'Album', tracks: [{ id: 't-1', title: 'Track', artist: 'A' }],
      }));
    }));
    const base = 'https://provider.test/private/manifest.json?quality=flac';
    const catalog = {id:'top/mixes',type:'track' as const,name:'Top'};
    const items = await loadCatalog(base, catalog, 120);
    expect(items[0].id).toBe('t-1');
    const result = await loadDetail(base, { id: 'album/1', type: 'album', title: 'Album' });
    expect(result.tracks[0].id).toBe('t-1');
    expect(requests[0]).toBe('https://provider.test/private/catalog/top%2Fmixes?quality=flac&skip=100');
    expect(requests[1]).toBe('https://provider.test/private/album/album%2F1?quality=flac');
  });

  it('parses all four Eclipse search result groups and artist details', () => {
    const result = parseSearchResults({
      tracks: [{ id: 'one', title: 'Track', artist: 'Artist' }],
      albums: [{ id: 'album', title: 'Album', artist: 'Artist' }],
      artists: [{ id: 'artist', name: 'Artist' }],
      playlists: [{ id: 'playlist', title: 'Playlist', creator: 'A' }],
    });
    expect(result.tracks).toHaveLength(1);
    expect(result.albums[0].type).toBe('album');
    expect(result.artists[0].title).toBe('Artist');
    expect(result.playlists[0].artist).toBe('A');
    const detail = parseDetail({
      id:'artist',name:'Artist',
      topTracks:[{id:'one',title:'Song',artist:'Artist'}],
      albums:[{id:'album',title:'Album',artist:'Artist'}],
    }, 'artist');
    expect(detail.tracks).toHaveLength(1);
    expect(detail.albums).toHaveLength(1);
  });

});

describe('unified music provider boundary', () => {
  it('keeps the native paging capability optional without loading the desktop UI bridge', () => {
    const source = youtubeMusicConnection();
    vi.stubGlobal('window', undefined);
    expect(providerFor(source).openCollection).toBeUndefined();
    vi.stubGlobal('window', { aiostreamsApp: { youtubeMusicPaging: false } });
    expect(providerFor(source).openRadio).toBeUndefined();
    vi.stubGlobal('window', { aiostreamsApp: { youtubeMusicPaging: true } });
    expect(providerFor(source).openCollection).toBeTypeOf('function');
    expect(providerFor(source).openRadio).toBeTypeOf('function');
  });

  const connection: MusicConnection = {
    id: 'legacy',
    url: 'https://provider.test/profile/manifest.json?config=synthetic',
    manifest: { id: 'test', name: 'Test', version: '1', resources: ['search', 'stream', 'catalog'] },
  };
  it('routes search, catalogs, details and playback through the bound provider', async () => {
    const requests: { url: string; signal?: AbortSignal | null }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
      requests.push({ url, signal: opts.signal });
      const path = new URL(url).pathname;
      if (path.endsWith('/manifest.json')) return new Response(JSON.stringify({
        ...connection.manifest, catalogs: [{ id: 'hits', type: 'track', name: 'Hits' }],
      }));
      if (path.endsWith('/search')) return new Response(JSON.stringify({ tracks: [
        { id: 'track/1', title: 'Song', artist: 'Artist' },
      ] }));
      if (path.endsWith('/catalog/hits')) return new Response(JSON.stringify({ items: [
        { id: 'track/1', type: 'track', title: 'Song', artist: 'Artist' },
      ] }));
      if (path.endsWith('/album/a')) return new Response(JSON.stringify({
        id: 'a', title: 'Album', tracks: [{ id: 'track/1', title: 'Song', artist: 'Artist' }],
      }));
      return new Response(JSON.stringify({ url: 'https://audio.example/song.flac' }));
    }));
    const provider = providerFor(connection);
    const signal = new AbortController().signal;
    expect(provider.kind).toBe('eclipse');
    const result = await provider.search('Artist & Song', signal);
    expect(result.tracks[0].id).toBe('track/1');
    const catalogs = await provider.catalogs(signal);
    expect(catalogs[0].id).toBe('hits');
    expect((await provider.catalog(catalogs[0], 0, signal))[0].id).toBe('track/1');
    expect((await provider.detail({ id: 'a', type: 'album', title: 'Album' }, signal)).title).toBe('Album');
    expect((await provider.resolve(result.tracks[0], signal)).url).toBe('https://audio.example/song.flac');
    expect(requests).toHaveLength(5);
    expect(requests.every(({ url, signal: requestSignal }) =>
      new URL(url).origin === 'https://provider.test' &&
      new URL(url).searchParams.get('config') === 'synthetic' && requestSignal === signal)).toBe(true);
    expect(new URL(requests[0].url).searchParams.get('q')).toBe('Artist & Song');
    expect(new URL(requests[4].url).pathname).toBe('/profile/stream/track%2F1');
  });
  it('returns no catalog shelves when a provider does not advertise catalogs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({
      ...connection.manifest, resources: ['search', 'stream'],
      catalogs: [{ id: 'hits', type: 'track', name: 'Hits' }],
    }))));
    expect(await providerFor(connection).catalogs()).toEqual([]);
  });
  it('fails closed on an unregistered provider and never calls the network', () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    expect(() => providerFor({ ...connection, kind: 'unknown' } as unknown as MusicConnection))
      .toThrow('Unsupported music provider.');
    expect(fetch).not.toHaveBeenCalled();
  });
});

describe('YouTube Music provider', () => {
  function row(title: string, id: string, artist = 'Artist') {
    return { musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: id },
      flexColumns: [
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: title }] } } },
        { musicResponsiveListItemFlexColumnRenderer: { text: { runs: [
          { text: artist, navigationEndpoint: { browseEndpoint: { browseId: 'UCartist' } } },
          { text: ' • ' }, { text: '3:09' },
        ] } } },
      ],
    } };
  }
  const fixture = { contents: [row('Song', 'abcDEF_1234'), row('Duplicate', 'abcDEF_1234'),
    row('Bad', 'invalid'), { musicTwoRowItemRenderer: {
      title: { runs: [{ text: 'Album' }] },
      navigationEndpoint: { browseEndpoint: { browseId: 'MPREalbum' } },
    } }] };
  it('parses music rows and collection identities without duplicate or unsafe IDs', () => {
    const data = parseYouTubeMusicResults(fixture);
    expect(data.tracks).toHaveLength(1);
    expect(data.tracks[0]).toMatchObject({ title: 'Song', artist: 'Artist', duration: 189, artistLinks:[{provider:'youtube-music',kind:'artist',id:'UCartist',title:'Artist'}] });
    expect(data.albums[0]).toMatchObject({ id: 'MPREalbum', title: 'Album' });
  });
  it('keeps playlist members separate from adjacent suggestions and nested rows, including cached detail', async () => {
    const item = { id: 'VLfixture', type: 'playlist' as const, title: 'Playlist' };
    const first = row('First', 'abcdefghijk');
    const second = row('Second', 'abcdefghijl');
    const suggested = row('Suggested', 'abcdefghijm');
    const shelf = { musicPlaylistShelfRenderer: { contents: [first, second, first, { menu: suggested }] } };
    const response = { contents: { sectionListRenderer: { contents: [
      { musicShelfRenderer: { contents: [suggested] } }, shelf,
    ] } } };
    const expected = ['abcdefghijk', 'abcdefghijl'];
    expect(parseYouTubeMusicDetail(response, item).tracks.map(track => track.id)).toEqual(expected);
    const request = vi.fn(async () => response);
    const provider = youtubeMusicProvider(request, new YouTubeMetadataCache());
    expect((await provider.detail(item)).tracks.map(track => track.id)).toEqual(expected);
    expect((await provider.detail(item)).tracks.map(track => track.id)).toEqual(expected);
    expect(request).toHaveBeenCalledTimes(1);
    expect(parseYouTubeMusicDetail({ contents: [shelf, shelf] }, item).tracks).toEqual([]);
    expect(parseYouTubeMusicDetail({ contents: [
      { musicPlaylistShelfRenderer: { contents: [] } }, { musicShelfRenderer: { contents: [suggested] } },
    ] }, item).tracks).toEqual([]);
    expect(parseYouTubeMusicDetail([first, second], item).tracks.map(track => track.id)).toEqual(expected);
  });
  it('uses a fresh native scope per collection and appends only direct unique rows', async () => {
    const item = {id:'VLfixture',type:'playlist' as const,title:'Playlist'};
    const a = row('First','abcdefghijk'), b = row('Second','abcdefghijl');
    const request = vi.fn(async (operation:string, _value:string) => operation === 'page-open'
      ? {contents:[{musicPlaylistShelfRenderer:{contents:[a]}}],more:true}
      : operation === 'page-next' ? {rows:[a,b,{menu:row('Stray','abcdefghijm')}],more:true} : {closed:true});
    const provider = youtubeMusicProvider(request, new YouTubeMetadataCache(), true);
    const session = await provider.openCollection!(item);
    const handle = request.mock.calls[0][1].split('\n')[0];
    expect(request.mock.calls[0]).toEqual(['page-open',handle+'\ncollection\nVLfixture',expect.any(AbortSignal)]);
    expect(session.first.tracks.map(track=>track.id)).toEqual(['abcdefghijk']);
    expect(request).toHaveBeenCalledTimes(1);
    expect((await session.next()).tracks.map(track=>track.id)).toEqual(['abcdefghijl']);
    expect(request.mock.calls[1][1]).toBe(handle);
    expect(await session.next()).toEqual({tracks:[],more:false});
    expect(request.mock.calls.at(-1)?.slice(0,2)).toEqual(['page-stop',handle]);
    const reopened = await provider.openCollection!(item);
    expect(request.mock.calls.at(-1)?.[1].split('\n')[0]).not.toBe(handle);
    reopened.close();
  });
  it('does not apply an aborted page or follow a raw renderer token', async () => {
    const item = {id:'VLfixture',type:'playlist' as const,title:'Playlist'};
    let resolveNext: (value:unknown)=>void = ()=>{};
    const request=vi.fn((operation:string, _value:string):Promise<unknown>=>{
      if(operation==='page-open')return Promise.resolve({contents:[{musicPlaylistShelfRenderer:{contents:[row('First','abcdefghijk')]}}],more:true});
      if(operation==='page-next')return new Promise(resolve=>{resolveNext=resolve;});
      return Promise.resolve({closed:true});
    });
    const controller=new AbortController();
    const session=await youtubeMusicProvider(request,undefined,true).openCollection!(item,controller.signal);
    const pending=session.next();
    controller.abort();
    resolveNext({rows:[row('Late','abcdefghijl')],more:true});
    await expect(pending).rejects.toMatchObject({name:'AbortError'});
    expect(await session.next()).toEqual({tracks:[],more:false});
  });
  it('opens radio against the exact seed and excludes it across all pages',async()=>{
    const track={id:'abcdefghijk',title:'Seed',artist:'Artist'};
    const radioRow=(id:string)=>({playlistPanelVideoRenderer:{videoId:id,title:{runs:[{text:'Song '+id}]},longBylineText:{runs:[{text:'Artist'}]}}});
    const request=vi.fn(async(operation:string,_value:string)=>{
      if(operation==='page-open')return {more:true,contents:{singleColumnMusicWatchNextResultsRenderer:{tabbedRenderer:{watchNextTabbedResultsRenderer:{tabs:[{tabRenderer:{content:{musicQueueRenderer:{content:{playlistPanelRenderer:{contents:[radioRow(track.id),radioRow('abcdefghijl')]}}}}}}]}}}}};
      if(operation==='page-next')return {more:false,rows:[radioRow('abcdefghijl'),radioRow(track.id),radioRow('abcdefghijm')]};
      return {closed:true};
    });
    const session=await youtubeMusicProvider(request,undefined,true).openRadio!(track);
    expect(session.first.map(item=>item.id)).toEqual(['abcdefghijl']);
    expect((await session.next()).tracks.map(item=>item.id)).toEqual(['abcdefghijm']);
    expect(session.more).toBe(false);
  });
  it('routes search, album detail and audio through the native transport', async () => {
    const request = vi.fn(async (operation: string) => operation === 'audio'
      ? { url: 'https://a.googlevideo.com/audio', format: 'audio/mp4' } : fixture);
    const provider = youtubeMusicProvider(request);
    const search = await provider.search('Artist');
    expect((await provider.detail(search.albums[0])).tracks).toHaveLength(1);
    expect((await provider.resolve(search.tracks[0])).url).toBe('https://a.googlevideo.com/audio');
    expect(request.mock.calls.map(call => call[0])).toEqual(['search', 'browse', 'audio']);
  });
  it('refuses arbitrary track URLs and invalid identifiers', async () => {
    const request = vi.fn(async () => ({ url: 'https://googlevideo.com.evil.test/file' }));
    const provider = youtubeMusicProvider(request);
    await expect(provider.resolve({ id: 'abcDEF_1234', title: 'Song', artist: 'Artist' })).rejects.toThrow('playable audio');
    await expect(provider.resolve({ id: '../bad', title: 'Song', artist: 'Artist' })).rejects.toThrow('Invalid');
    expect(request).toHaveBeenCalledTimes(1);
  });
});

describe('catalogue navigation identities', () => {
  it('keeps distinct artist identities with identical names and rejects ambiguous albums', () => {
    const link = (text:string,browseId:string) => ({text,navigationEndpoint:{browseEndpoint:{browseId}}});
    const decode = (extra: ReturnType<typeof link>[]) => parseYouTubeMusicResults({musicResponsiveListItemRenderer:{
      playlistItemData:{videoId:'abcdefghijk'},
      flexColumns:[
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[{text:'Song'}]}}},
        {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[
          link('Same name','UCfirst'),link('Same name','UCsecond'),link('Same name','UCfirst'),
          link('Invalid','https://invalid.test'),link('Album','MPREalbum'),...extra,
        ]}}},
      ],
    }}).tracks[0];
    const track = decode([]);
    expect(track.artistLinks?.map(link=>link.id)).toEqual(['UCfirst','UCsecond']);
    expect(track.albumLink).toEqual({provider:'youtube-music',kind:'album',id:'MPREalbum',title:'Album'});
    expect(decode([link('Other album','MPREother')]).albumLink).toBeUndefined();
    expect(track.id).toBe('abcdefghijk');
  });
});

describe('structured YouTube Music artist and album detail',()=>{
  const text=(...values:string[])=>({runs:values.map(text=>({text}))});
  const link=(text:string,browseId:string)=>({text,navigationEndpoint:{browseEndpoint:{browseId}}});
  const tile=(title:string,id:string,subtitle:{runs:ReturnType<typeof link>[]|{text:string}[]}={runs:[]})=>({musicTwoRowItemRenderer:{
    title:{runs:[link(title,id)]},subtitle,
  }});
  const song=(title:string,id:string,album='MPRErelease')=>({musicResponsiveListItemRenderer:{
    playlistItemData:{videoId:id},flexColumns:[
      {musicResponsiveListItemFlexColumnRenderer:{text:text(title)}},
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[link('Artist','UCartist')]}}},
      {musicResponsiveListItemFlexColumnRenderer:{text:text('1M plays')}},
      {musicResponsiveListItemFlexColumnRenderer:{text:{runs:[link('Release',album)]}}},
    ],fixedColumns:[{musicResponsiveListItemFixedColumnRenderer:{text:text('3:30')}}],
  }});
  const carousel=(title:string,contents:unknown[],more=false)=>({musicCarouselShelfRenderer:{
    header:{musicCarouselShelfBasicHeaderRenderer:{title:text(title),...(more?{moreContentButton:{buttonRenderer:{}}}:{})}},contents,
  }});
  const list=(contents:unknown[])=>({sectionListRenderer:{contents}});
  const tabs=(contents:unknown[])=>[{tabRenderer:{content:list(contents)}}];
  const artistItem={id:'UCartist',type:'artist' as const,title:'Cached artist'};
  const albumItem={id:'MPRErelease',type:'album' as const,title:'Cached album'};
  it('keeps later-column identities and separates artist top songs, discography, featured playlists and similar artists',async()=>{
    const first=song('First','abcdefghijk');
    expect(parseYouTubeMusicResults([first]).tracks[0]).toMatchObject({album:'Release',albumLink:{id:'MPRErelease'},duration:210});
    const response={header:{musicImmersiveHeaderRenderer:{title:text('Artist'),monthlyListenerCount:text('1M monthly audience')}},
      contents:{singleColumnBrowseResultsRenderer:{tabs:tabs([
        {musicShelfRenderer:{title:{runs:[link('Top songs','VLtopsongs')]},contents:[first]}},
        carousel('Albums',[tile('Release','MPRErelease',text('2022'))],true),
        carousel('Singles & EPs',[tile('Single','MPREsingle',text('Single',' • ','2024'))],true),
        carousel('Videos',[song('Unrelated video','abcdefghijl')]),
        carousel('Recommended albums',[tile('Not their album','MPRErecommend')]),
        carousel('Featured on',[tile('Featured playlist','VLfeatured')]),
        carousel('Fans might also like',[tile('Similar artist','UCsimilar')]),
        {musicDescriptionShelfRenderer:{description:text('Artist biography')}},
      ])}}};
    const detail=parseYouTubeMusicDetail(response,artistItem);
    expect(detail).toMatchObject({title:'Artist',audience:'1M monthly audience',description:'Artist biography',songsPreview:true,songsCollection:{id:'VLtopsongs',type:'playlist',title:'Top songs'}});
    expect(detail.tracks.map(track=>track.id)).toEqual(['abcdefghijk']);
    expect(detail.albums.map(item=>[item.id,item.year,item.releaseKind])).toEqual([['MPRErelease','2022','album'],['MPREsingle','2024','single']]);
    expect(detail.releaseSections?.map(section=>[section.title,section.moreAvailable])).toEqual([['Albums',true],['Singles & EPs',true]]);
    expect(detail.relatedArtists?.map(item=>item.id)).toEqual(['UCsimilar']);
    expect(detail.featuredPlaylists?.map(item=>item.id)).toEqual(['VLfeatured']);
    const request=vi.fn(async()=>response);
    const provider=youtubeMusicProvider(request);
    expect(await provider.detail(artistItem)).toEqual(detail);
    await expect(provider.detail({...artistItem,type:'album'})).rejects.toThrow('Invalid YouTube Music collection.');
    expect(request).toHaveBeenCalledTimes(1);
  });
  it('uses the owned album shelf in provider order, preserves duplicate occurrences and ignores recommendation tracks',()=>{
    const header={musicResponsiveHeaderRenderer:{title:text('Release'),subtitle:text('Album',' • ','2022'),
      straplineTextOne:{runs:[link('Artist','UCartist')]},description:{musicDescriptionShelfRenderer:{description:text('Album notes')}}}};
    const first=song('First','abcdefghijk'),second=song('Second','abcdefghijl');
    const response={contents:{twoColumnBrowseResultsRenderer:{tabs:tabs([header]),secondaryContents:list([
      {musicShelfRenderer:{contents:[first,second,first]}},
      carousel('Releases for you',[tile('Recommendation','MPRErecommend'),song('Unrelated','abcdefghijm')]),
      carousel('Other versions',[tile('Deluxe','MPREdeluxe')]),
    ])}}};
    const detail=parseYouTubeMusicDetail(response,albumItem);
    expect(detail).toMatchObject({title:'Release',artist:'Artist',artistLinks:[{id:'UCartist'}],year:'2022',releaseKind:'album',description:'Album notes'});
    expect(detail.tracks.map(track=>track.id)).toEqual(['abcdefghijk','abcdefghijl','abcdefghijk']);
    expect(detail.tracks.every(track=>track.album==='Release'&&track.albumLink?.id==='MPRErelease')).toBe(true);
    expect(detail.relatedReleases?.map(item=>item.id)).toEqual(['MPRErecommend']);
    expect(detail.otherVersions?.map(item=>item.id)).toEqual(['MPREdeluxe']);
    expect(detail.albums).toEqual([]);
  });
  it('does not silently treat an ambiguous owned shelf or unknown artist carousel as playable catalogue content',()=>{
    const shelf={musicShelfRenderer:{contents:[song('Song','abcdefghijk')]}};
    const album={contents:{twoColumnBrowseResultsRenderer:{tabs:tabs([]),secondaryContents:list([shelf,shelf])}}};
    expect(parseYouTubeMusicDetail(album,albumItem).tracks).toEqual([]);
    const artist={contents:{singleColumnBrowseResultsRenderer:{tabs:tabs([carousel('Popular music nearby',[tile('Other album','MPREother'),song('Other song','abcdefghijk')])])}}};
    const detail=parseYouTubeMusicDetail(artist,artistItem);
    expect(detail.tracks).toEqual([]);
    expect(detail.albums).toEqual([]);
  });
});

describe('native artist discography sessions',()=>{
  const artist={id:'UCfixture',type:'artist' as const,title:'Artist'};
  const row=(id:string,title:string)=>({musicTwoRowItemRenderer:{title:{runs:[{text:title}]},
    navigationEndpoint:{browseEndpoint:{browseId:id}},subtitle:{runs:[{text:'2022'}]}}});
  it('loads unique release pages using only a typed section and opaque native handle',async()=>{
    const first=row('MPREfirst','First'),second=row('MPREsecond','Second');
    const request=vi.fn(async (operation:string,_value:string)=>{
      if(operation==='page-open')return {rows:[first,{menu:second}],more:true};
      if(operation==='page-next')return {rows:[first,second,row('UCstray','Stray')],more:false};
      return {closed:true};
    });
    const provider=youtubeMusicProvider(request,undefined,false,true);
    const session=await provider.openDiscography!(artist,'albums');
    const value=request.mock.calls[0][1],scope=value.split('\n')[0];
    expect(value).toBe(scope+'\ndiscography-albums\nUCfixture');
    expect(session.first.map(item=>[item.id,item.releaseKind])).toEqual([['MPREfirst','album']]);
    expect(await session.next()).toMatchObject({items:[{id:'MPREsecond',releaseKind:'album'}],more:false,limited:false});
    expect(request.mock.calls[1].slice(0,2)).toEqual(['page-next',scope]);
    expect(request.mock.calls.at(-1)?.slice(0,2)).toEqual(['page-stop',scope]);
    expect(youtubeMusicProvider(request).openDiscography).toBeUndefined();
    await expect(provider.openDiscography!({...artist,id:'MPREwrong'},'albums')).rejects.toThrow('Invalid artist discography.');
  });
  it('revokes an in-flight scope and exposes the native page limit',async()=>{
    let resolveNext:((value:unknown)=>void)|undefined;
    const request=vi.fn((operation:string,_value:string):Promise<unknown>=>{
      if(operation==='page-open')return Promise.resolve({rows:[row('MPREfirst','First')],more:true});
      if(operation==='page-next')return new Promise(resolve=>{resolveNext=resolve;});
      return Promise.resolve({closed:true});
    });
    const controller=new AbortController();
    const provider=youtubeMusicProvider(request,undefined,false,true);
    const session=await provider.openDiscography!(artist,'singles',controller.signal);
    const pending=session.next();
    controller.abort();
    resolveNext?.({rows:[row('MPRElate','Late')],more:false});
    await expect(pending).rejects.toMatchObject({name:'AbortError'});
    const limited=await youtubeMusicProvider(async operation=>operation==='page-open'?{rows:[row('MPREfirst','First')],more:false,limited:true}:{closed:true},undefined,false,true).openDiscography!(artist,'albums');
    expect(limited.more).toBe(false);
    expect(limited.limited).toBe(true);
  });
});


describe('Eclipse contextual catalogue ownership', () => {
  const sourceId = 'c41b1bb5-fb2c-4c28-9c2d-7fb87029d8f6';
  const scope = { provider: 'eclipse' as const, sourceId };
  it('uses the addon’s stated release year and converts only valid duration milliseconds', () => {
    const row = { id: 'release:1', title: 'Release', year: 2024, tracks: [
      { id: 'one', title: 'First', artist: 'Artist', durationMs: 200500 },
      { id: 'two', title: 'Second', artist: 'Artist', duration: 0, durationMs: 200500 },
      { id: 'three', title: 'Other', artist: 'Artist', durationMs: -1 },
    ] };
    const detail = parseDetail(row, 'album');
    expect(detail.year).toBe('2024');
    expect(detail.tracks.map(track => track.duration)).toEqual([200.5, 0, undefined]);
    expect(parseDetail({ ...row, year: 'soon' }, 'album').year).toBeUndefined();
  });

  it('only carries the exact artist or album supplied by the owning detail endpoint', () => {
    const album = { id: 'public-album:12', type: 'album' as const, title: 'Release' };
    const detail = parseDetail({ ...album, tracks: [
      { id: 'a', title: 'Song', artist: 'Artist', albumLink: { ...scope, id: 'forged', title: 'Ignore it', kind: 'album' } },
      { id: 'b', title: 'Different edition track', artist: 'Artist', album: 'Different edition' },
    ] }, 'album');
    expect(detail.tracks[0].albumLink).toBeUndefined();
    const linked = tagOwnedEclipseDetail(detail, album, sourceId);
    expect(linked.tracks[0].albumLink).toEqual({ ...scope, id: album.id, kind: 'album', title: 'Release' });
    expect(linked.tracks[1].albumLink).toBeUndefined();
    expect(tagOwnedEclipseDetail(detail, { ...album, id: 'wrong-detail' }, sourceId)).toBe(detail);
    expect(safeCatalogueLinks(linked.tracks[0])).toEqual({});
    expect(safeCatalogueLinks(linked.tracks[0], { ...scope, sourceId: 'aa997ea0-2936-40bd-884d-3af8a0e064dc' })).toEqual({});
    expect(safeCatalogueLinks({ albumLink: { ...linked.tracks[0].albumLink, id: '../other' } }, scope)).toEqual({});
    const artist = { id: 'artist_42', type: 'artist' as const, title: 'Artist' };
    const top = parseDetail({ ...artist, topTracks: [
      { id: 'a', title: 'Song', artist: 'ARTIST' }, { id: 'b', title: 'Other', artist: 'Artist and another singer' },
    ] }, 'artist');
    expect(tagOwnedEclipseDetail(top, artist, sourceId).tracks.map(track => track.artistLinks?.[0]?.id)).toEqual([artist.id, undefined]);
  });
});


describe('provider moods and genres', () => {
  it('keeps bounded, unambiguous directory tokens and only parses the selected page', () => {
    const token = 'ggMPOg1uXzVuc0dnZlhpV3Ba';
    const chill = { title: 'Chill', token };
    expect(musicMoodGroups({ groups: [{ title: 'Moods', items: [chill, chill, { title: 'Other page', token: 'https://other.invalid' }] }] }))
      .toEqual([{ title: 'Moods', items: [chill] }]);
    expect(musicMoodGroups({ groups: Array(21).fill({ title: 'Moods', items: [chill] }) })).toEqual([]);
    const gridRenderer = {
      header: { gridHeaderRenderer: { title: { runs: [{ text: 'Mood highlights' }] } } },
      items: [{ musicTwoRowItemRenderer: { title: { runs: [{ text: 'Exact playlist', navigationEndpoint: { browseEndpoint: { browseId: 'VLmoodFixture' } } }] } } }],
    };
    expect(musicMoodShelves({ gridRenderer })).toEqual([]);
    const content = { sectionListRenderer: { contents: [{ gridRenderer }] } };
    expect(musicMoodShelves({ contents: { singleColumnBrowseResultsRenderer: { tabs: [{ tabRenderer: { content } }] } } }))
      .toMatchObject([{ definition: { name: 'Mood highlights', type: 'playlist' }, items: [{ id: 'VLmoodFixture', title: 'Exact playlist' }] }]);
  });
});
