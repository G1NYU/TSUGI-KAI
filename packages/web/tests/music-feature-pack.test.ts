import { creditedYouTubeCollaborators } from '../src/lib/music/artist-collaborators';
import { matchMusicBrainz, musicBrainzRecordingCredits, musicBrainzGroupEditions, musicBrainzArtistAppearances, musicBrainzCoverCandidate, musicBrainzSearchQuery } from '../src/lib/music/musicbrainz';
import { initialMusicNavigation, pushMusicRoute, stepMusicRoute } from '../src/lib/music/navigation';
import { paintTransportSpectrum } from '../src/lib/music/pixel-patterns';
import { INK_RADIO_SOURCE, INK_STATIONS, inkRecordedTracks, inkStation, inkStationTrack } from '../src/lib/music/ink';
import { galleryQueueWindow } from '../src/lib/music/gallery';
import { listenSpectrum, LISTEN_COLUMNS } from '../src/lib/music/listen-signal';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BUNDLED_AUDIO_BADGE_PACKS, ORIGINAL_AUDIO_BADGE_PACK, MAX_AUDIO_BADGE_PACK_BYTES, parseAudioBadgePack, decodeAudioBadgePack, publicAudioBadgePackUrl, fetchAudioBadgePack, audioBadgeInk, colorPressAccent, stockAudioBadgeAccent, normalizeAudioBadgePreferences, addAudioBadgePack, activeAudioBadgePack, removeAudioBadgePack, isLightAudioBadgeSurface } from '../src/lib/music/audio-badge-pack';
import { fetchTrendingRecordings, parseTrendingRecordings } from '../src/lib/music/discovery';
import { loadDiscoveryShelves, exactDiscoveryTrack, matchDiscoveryTracks, metadataSnapshotItem } from '../src/lib/music/metadata-discovery';
import type { EclipseCatalogDefinition, EclipseCatalogItem, EclipseTrack } from '../src/lib/music/eclipse';
import { DEFAULT_PLAYER_THEME, isPlayerTheme, PLAYER_PALETTES, PLAYER_ACCENTS, isPlayerAccent, withPlayerAccent, readPlayerTheme, savePlayerTheme, readPlayerAccent, savePlayerAccent, playerAccentColor, portablePlayerAccent, accentInk } from '../src/lib/music/player-theme';
import { NOCTURNE_STAGE } from '../src/lib/music/nocturne-stage';
import { JUNCTION_STAGE } from '../src/lib/music/junction-stage';
import { artworkCandidates, expandedArtwork, artworkAcceptable, artworkPixelTarget, ArtworkChoiceCache } from '../src/lib/music/artwork';
import { nativeYouTubeTarget, nextNativeYouTubeTarget, parseYouTubeMusicResults } from '../src/lib/music/youtube-music';
import {queueTracks,enqueueTracks,nextQueueIndex,eclipseAutoMixNextIndex,withoutUpcomingAutoMix,consumeQueuePriority,moveUpcoming,removeUpcoming,clearUpcoming} from '../src/lib/music/queue';
import {eclipseAutoMixTracks,eclipseSearchQueue,hasAnimeCredit,fetchEclipseRecommendations,fetchMusicSuggestions,radioContinuation} from '../src/lib/music/suggestions';
import { LOCAL_QUEUE_SOURCE, musicQueueSnapshot, playlistFromMusicQueue } from '../src/lib/music/queue-persistence';
import { playerShortcut } from '../src/lib/music/player-shortcuts';
import { floatingArtwork, floatingPalette, floatingCommandAllowed, finiteRange } from '../src/lib/music/floating-player';

afterEach(() => vi.unstubAllGlobals());

describe('Tsugi music theme pack', () => {
  it('accepts only opaque hexadecimal custom accents, preserves their paint and adapts ink for every palette',()=>{
    const ratio=(a:string,b:string)=>{const l=(hex:string)=>hex.slice(1).match(/.{2}/g)!.map(x=>parseInt(x,16)/255).map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4).reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)+.05;return Math.max(l(a),l(b))/Math.min(l(a),l(b));};
    const data=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>data.set(key,value)});
    expect(portablePlayerAccent('#12abef')).toBe('#12ABEF');
    for(const invalid of ['#ff0','#ff00ff80','url(https://evil.test)','rgba(1,2,3,1)','__proto__'])expect(portablePlayerAccent(invalid)).toBeUndefined();
    for(const color of ['#000000','#FFFFFF','#12ABEF','#AE1627','#FFB500'] as const){
      savePlayerAccent(color);expect(readPlayerAccent()).toBe(color);expect(playerAccentColor(readPlayerAccent())).toBe(color);
      expect(ratio(color,accentInk(color))).toBeGreaterThanOrEqual(4.5);
      for(const palette of Object.values(PLAYER_PALETTES)){
        const applied=withPlayerAccent(palette,color);
        expect(applied.canvas).toBe(palette.canvas);
        for(const background of [palette.canvas,palette.surface,palette.panel])expect(ratio(applied.accent,background)).toBeGreaterThanOrEqual(4.5);
        expect(ratio(applied.accent,applied.accentText)).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
  it('only accepts bundled, validated theme names', () => {
    expect(DEFAULT_PLAYER_THEME).toBe('sumi');
    expect(Object.keys(PLAYER_PALETTES).sort()).toEqual(['aio-dark', 'blue-hour', 'carbon', 'deep-tide', 'dune', 'matte', 'mocha', 'moss', 'mulberry', 'nightfall', 'redwood', 'sumi']);
    expect(Object.keys(PLAYER_ACCENTS).sort()).toEqual(['amber', 'apricot', 'blue', 'chartreuse', 'citrus', 'coral', 'crimson', 'cyan', 'graphite', 'iris', 'lavender', 'mint', 'rose', 'smoke', 'soft-red']);
    expect(isPlayerTheme('sumi')).toBe(true);
    expect(isPlayerTheme('mocha')).toBe(true);
    expect(isPlayerTheme('matte')).toBe(true);
    expect(isPlayerTheme('nightfall')).toBe(true);
    expect(isPlayerTheme('__proto__')).toBe(false);
    expect(isPlayerTheme('https://elsewhere.test/skin.css')).toBe(false);
  });

  it('keeps saved Moss profiles on the Leather Brown replacement', () => {
    const key = 'aiokai-desktop-player-theme-v1';
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: (at: string) => at === key ? JSON.stringify('moss') : null, setItem });
    expect(readPlayerTheme()).toBe('moss');
    expect(PLAYER_PALETTES[readPlayerTheme()].canvas).toBe('#0B0500');
    expect(setItem).not.toHaveBeenCalled();
  });

  it('maintains contrast across all 180 palette and accent combinations', () => {
    const luminance = (hex: string) => {
      const rgb = [1,3,5].map((at) => parseInt(hex.slice(at, at + 2), 16) / 255)
        .map((x) => x <= 0.04045 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4);
      return 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2];
    };
    const contrast = (a: string, b: string) => {
      const x = luminance(a), y = luminance(b);
      return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05);
    };
    for (const [theme, palette] of Object.entries(PLAYER_PALETTES)) {
      expect(contrast(palette.foreground, palette.canvas), theme).toBeGreaterThan(7);
      for (const background of [palette.canvas, palette.surface, palette.panel]) {
        expect(contrast(palette.muted, background), theme).toBeGreaterThanOrEqual(4.5);
        for (const accent of Object.keys(PLAYER_ACCENTS).filter(isPlayerAccent)) {
          const applied = withPlayerAccent(palette, accent);
          expect(contrast(applied.accent, background), theme + '/' + accent).toBeGreaterThanOrEqual(4.5);
          expect(contrast(applied.accentText, applied.accent), theme + '/' + accent).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it('keeps graphite near-black while deriving a readable neutral foreground', () => {
    expect(PLAYER_ACCENTS.graphite).toBe('#28292E');
    expect(withPlayerAccent(PLAYER_PALETTES.moss, 'graphite').accent).not.toBe(PLAYER_PALETTES.moss.foreground);
    expect(withPlayerAccent({ ...PLAYER_PALETTES.moss, canvas: '#FFFFFF', surface: '#F6F6F6', panel: '#EEEEEE' }, 'graphite').accent).toBe(PLAYER_ACCENTS.graphite);
  });

  it('uses the Emerald accent for saved Lime preferences without rewriting them', () => {
    const key = 'tsugi-global-accent-v1';
    const setItem = vi.fn();
    vi.stubGlobal('localStorage', { getItem: (at: string) => at === key ? JSON.stringify('chartreuse') : null, setItem });
    expect(readPlayerAccent()).toBe('chartreuse');
    expect(setItem).not.toHaveBeenCalled();
    expect(playerAccentColor(readPlayerAccent())).toBe('#0F7657');
    for (const palette of Object.values(PLAYER_PALETTES)) {
      const tone = withPlayerAccent(palette, 'chartreuse').accent;
      expect(tone).not.toBe(PLAYER_ACCENTS.chartreuse);
      expect(tone).not.toBe(withPlayerAccent(palette, 'mint').accent);
    }
    const light = { ...PLAYER_PALETTES.moss, canvas: '#FFFFFF', surface: '#F6F6F6', panel: '#EEEEEE' };
    expect(withPlayerAccent(light, 'chartreuse').accent).toBe(PLAYER_ACCENTS.chartreuse);
  });

  it('keeps Soft red distinct from Coral, Crimson and Rose at picker size', () => {
    expect(PLAYER_ACCENTS['soft-red']).toBe('#C44B51');
    expect(PLAYER_ACCENTS.coral).toBe('#F17960');
    expect(PLAYER_ACCENTS.rose).toBe('#E9A0A8');
    expect(PLAYER_ACCENTS.blue).toBe('#4169E1');
    for (const palette of Object.values(PLAYER_PALETTES)) {
      const tone=withPlayerAccent(palette,'soft-red').accent;
      expect(tone).not.toBe(withPlayerAccent(palette,'coral').accent);
      expect(tone).not.toBe(withPlayerAccent(palette,'crimson').accent);
      expect(tone).not.toBe(withPlayerAccent(palette,'rose').accent);
    }
  });

  it('uses a deep red Crimson swatch and a readable red foreground without a pink cast', () => {
    expect(PLAYER_ACCENTS.crimson).toBe('#AE1627');
    for (const palette of Object.values(PLAYER_PALETTES)) {
      const color=withPlayerAccent(palette, 'crimson').accent;
      const [red, green, blue] = color.slice(1).match(/.{2}/g)!.map(x => parseInt(x, 16));
      expect(red).toBeGreaterThan(green + 100);
      if (color!==PLAYER_ACCENTS.crimson) expect(green).toBeGreaterThan(blue);
    }
    const light = { ...PLAYER_PALETTES.moss, canvas: '#FFFFFF', surface: '#F6F6F6', panel: '#EEEEEE' };
    expect(withPlayerAccent(light, 'crimson').accent).toBe(PLAYER_ACCENTS.crimson);
  });

  it('keeps Dead black truly black, all accents legible, and white independent', () => {
    const black=PLAYER_PALETTES.dune;
    expect(black.canvas).toBe('#000000');
    const relative=(hex: string)=>hex.slice(1).match(/.{2}/g)!.map(x=>parseInt(x,16)/255)
      .map(x=>x<=.04045?x/12.92:((x+.055)/1.055)**2.4)
      .reduce((sum,x,i)=>sum+x*[.2126,.7152,.0722][i],0)+.05;
    const ratio=(a: string,b: string)=>Math.max(relative(a),relative(b))/Math.min(relative(a),relative(b));
    expect(PLAYER_ACCENTS.apricot).toBe('#FFFFFF');
    expect(withPlayerAccent(PLAYER_PALETTES.matte,'apricot').accent).toBe('#FFFFFF');
    expect(withPlayerAccent(black,'apricot').accent).toBe('#FFFFFF');
    for(const id of Object.keys(PLAYER_ACCENTS)) {
      if(!isPlayerAccent(id)) throw Error('invalid accent');
      const colors=withPlayerAccent(black,id);
      for(const background of [black.canvas,black.surface,black.panel]) {
        for(const ink of [black.foreground,black.muted,colors.accent]) expect(ratio(ink,background),id).toBeGreaterThanOrEqual(4.5);
      }
      expect(ratio(colors.accent,colors.accentText),id).toBeGreaterThanOrEqual(4.5);
    }
  });

  it('keeps new presets independent while reading old saved preferences', () => {
    const saved = new Map([
      ['aiokai-desktop-player-theme-v1', JSON.stringify('mocha')],
      ['tsugi-global-accent-v1', JSON.stringify('blue')],
    ]);
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => saved.get(key) ?? null,
      setItem: (key: string, value: string) => saved.set(key, value),
    });
    expect(readPlayerTheme()).toBe('mocha');
    expect(readPlayerAccent()).toBe('blue');
    savePlayerTheme('deep-tide');
    expect(readPlayerTheme()).toBe('deep-tide');
    expect(readPlayerAccent()).toBe('blue');
    savePlayerAccent('mint');
    expect(readPlayerAccent()).toBe('mint');
    expect(readPlayerTheme()).toBe('deep-tide');
    for (const id of ['crimson', 'graphite'] as const) {
      savePlayerAccent(id);
      expect(readPlayerAccent()).toBe(id);
      expect(readPlayerTheme()).toBe('deep-tide');
    }
  });

  it('ships a rich Junction stage with real lyrics, queue and player transport', () => {
    expect(JUNCTION_STAGE.layers.length).toBeGreaterThanOrEqual(25);
    for (const kind of ['lyricsInline', 'queue', 'volumeKnob', 'shuffle', 'repeat', 'text', 'favorite']) {
      expect(JUNCTION_STAGE.layers.some((layer) => layer.kind === kind)).toBe(true);
    }
    expect(JUNCTION_STAGE.layers.every((layer) => layer.x >= 0 && layer.x <= 1)).toBe(true);
  });

  it('ships a complete Nocturne stage with real player controls', () => {
    expect(NOCTURNE_STAGE.layers).toHaveLength(12);
    expect(NOCTURNE_STAGE.layers.some((layer) => layer.kind === 'playPause')).toBe(true);
    expect(NOCTURNE_STAGE.layers.some((layer) => layer.kind === 'progressBar')).toBe(true);
    expect(NOCTURNE_STAGE.layers.every((layer) => layer.x >= 0 && layer.x <= 1)).toBe(true);
  });
});

describe('ListenBrainz provider-independent discovery', () => {
  const mock = {
    payload: { recordings: [
      { artist_name: 'Artist', track_name: 'First', listen_count: 21, release_name: 'Album' },
      { artist_name: 'Artist', track_name: 'First', listen_count: 12 },
      { artist_name: 'Someone', track_name: 'Second', listen_count: 7 },
      { artist_name: '', track_name: 'Not valid' },
    ] },
  };

  it('parses charts, deduplicates recordings and never injects streams', () => {
    const parsed = parseTrendingRecordings(mock);
    expect(parsed).toHaveLength(2);
    expect(parsed[0]).toMatchObject({ title: 'First', artist: 'Artist', listens: 21 });
    expect(parsed[0]).not.toHaveProperty('streamURL');
    expect(() => parseTrendingRecordings({})).toThrow('unexpected chart');
  });

  it('fetches public metadata without cookies or personal addon configuration', async () => {
    const calls: { url: string; credentials?: RequestCredentials }[] = [];
    vi.stubGlobal('fetch', vi.fn(async (url: string, opts: RequestInit) => {
      calls.push({url, credentials: opts.credentials});
      return new Response(JSON.stringify(mock));
    }));
    expect((await fetchTrendingRecordings())[0].artist).toBe('Artist');
    expect(calls[0].url).toContain('api.listenbrainz.org/1/stats/sitewide/recordings');
    expect(calls[0].credentials).toBe('omit');
    expect(calls[0].url).not.toContain('manifest');
  });

  it('handles empty charts and API failures without untrusted URLs', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => new Response(null, {status: 204})));
    expect(await fetchTrendingRecordings()).toEqual([]);
    vi.stubGlobal('fetch', vi.fn(async () => { throw new Error('private data included'); }));
    await expect(fetchTrendingRecordings()).rejects.toThrow('currently unreachable');
  });
});

describe('Independent accents and expanded album artwork', () => {
  it('keeps canvas independent of the selected accent', () => {
    for (const palette of Object.values(PLAYER_PALETTES)) {
      for (const id of Object.keys(PLAYER_ACCENTS)) {
        if (!isPlayerAccent(id)) throw new Error('invalid preset');
        const result = withPlayerAccent(palette, id);
        expect(result.canvas).toBe(palette.canvas);
        expect(result.surface).toBe(palette.surface);
        expect(result.panel).toBe(palette.panel);
        if (id === 'graphite' || id === 'crimson' || id === 'blue' || id === 'chartreuse' || id === 'smoke') expect(result.accent).not.toBe(PLAYER_ACCENTS[id]);
        else if (id !== 'soft-red') expect(result.accent).toBe(PLAYER_ACCENTS[id]);
      }
    }
    expect(isPlayerAccent('__proto__')).toBe(false);
    expect(withPlayerAccent({ ...PLAYER_PALETTES.sumi, canvas: 'rgb(245 245 245)', foreground: 'rgb(20 20 26)' }, 'soft-red').accent).toBe('rgb(20 20 26)');
  });
  it('requests larger exact Google album artwork while preserving its aspect and options', () => {
    expect(expandedArtwork('https://lh3.googleusercontent.com/album=w120-h120-l90-rj')).toBe('https://lh3.googleusercontent.com/album=w1024-h1024-l90-rj');
    expect(expandedArtwork('https://lh3.googleusercontent.com/album=w120-h60')).toBe('https://lh3.googleusercontent.com/album=w1024-h512');
    expect(expandedArtwork('https://lh3.googleusercontent.com/album=s200-c')).toBe('https://lh3.googleusercontent.com/album=s1024-c');
    expect(expandedArtwork('https://yt3.googleusercontent.com/album=w120-h120-p-l90-rj')).toBe('https://yt3.googleusercontent.com/album=w1024-h1024-p-l90-rj');
    for (const url of ['https://lh3.googleusercontent.com/album=w1200-h1200', 'https://lh3.googleusercontent.com/album=w120-h120?sig=test', 'https://lh3.googleusercontent.com.example.test/album=w120-h120', 'blob:local', 'https://i.ytimg.com/vi/abcdefghijk/default.jpg']) expect(expandedArtwork(url)).toBe(url);
  });
  it('tries an intermediate exact-image size before the small thumbnail', () => {
    const source = 'https://lh3.googleusercontent.com/album=w120-h120';
    expect(artworkCandidates(source)).toEqual([
      'https://lh3.googleusercontent.com/album=w1024-h1024',
      'https://lh3.googleusercontent.com/album=w544-h544', source,
    ]);
    expect(artworkCandidates('blob:local')).toEqual(['blob:local']);
    expect(artworkCandidates('https://lh3.googleusercontent.com/album=w120-h120?sig=test')).toEqual(['https://lh3.googleusercontent.com/album=w120-h120?sig=test']);
  });
  it('uses same-video variants and rejects tiny successful placeholder responses', () => {
    const original = 'https://i.ytimg.com/vi/abcdefghijk/default.jpg';
    const variants = artworkCandidates(original);
    expect(variants[0]).toBe('https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg');
    expect(variants.at(-1)).toBe(original);
    expect(artworkCandidates(original+'?sig=private')).toEqual([original+'?sig=private']);
    expect(artworkAcceptable(variants[0],original,120,90,1024)).toBe(false);
    expect(artworkAcceptable(variants[0],original,256,256,1024)).toBe(false);
    expect(artworkAcceptable(variants[0],original,1280,720,1024)).toBe(true);
    expect(artworkAcceptable(original,original,120,90,1024)).toBe(true);
  });
  it('upgrades only the known public YouTube thumbnail transform and preserves the original fallback', () => {
    const source = 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg?sqp=synthetic_resize&rs=synthetic_signature';
    expect(artworkCandidates(source,160)).toEqual([source]);
    expect(artworkCandidates(source)).toEqual([
      'https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg',
      'https://i.ytimg.com/vi/abcdefghijk/sddefault.jpg',
      'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg', source,
    ]);
    const resizedMax = source.replace('hqdefault', 'maxresdefault');
    expect(artworkCandidates(resizedMax)).toEqual(['https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg', resizedMax]);
    for (const unknown of [source + '&sig=private', source + '&rs=duplicate', source.replace('sqp=', 'sig='),
      source.replace('i.ytimg.com', 'i.ytimg.com.example.test'), source.replace('/vi/', '/private/'), source + '#fragment',
      source.replace('https://', 'http://'), source.replace('i.ytimg.com', 'user:password@i.ytimg.com')]) {
      expect(artworkCandidates(unknown)).toEqual([unknown]);
    }
  });
  it('sizes expanded artwork for its rendered crop and display density with a bounded request', () => {
    expect(artworkPixelTarget(1024,550,550,1)).toBe(1024);
    expect(artworkPixelTarget(1024,550,550,2)).toBe(1152);
    expect(artworkPixelTarget(1024,550,550,2,1280,720)).toBe(2048);
    expect(artworkPixelTarget(1024,4000,3000,4)).toBe(2048);
    expect(artworkPixelTarget(1024,0,0,Number.NaN)).toBe(1024);
  });
  it('caches variant choice by resolution, expires it and bounds memory', () => {
    const cache = new ArtworkChoiceCache(2,100);
    const source = 'https://lh3.googleusercontent.com/album=w120-h120';
    const large = expandedArtwork(source);
    cache.remember(source,1024,large,1024,1024,0);
    expect(cache.get(source,1024,10)).toBe(large);
    expect(cache.get(source,384,10)).toBeUndefined();
    cache.remember(source,384,expandedArtwork(source,384),384,384,10);
    cache.remember(source,160,expandedArtwork(source,160),160,160,10);
    expect(cache.get(source,1024,11)).toBeUndefined();
    expect(cache.get(source,384,110)).toBeUndefined();
    cache.remember('blob:local',1024,'blob:local',1024,1024,0);
    expect(cache.get('blob:local',1024,1)).toBeUndefined();
  });
  it('does not promote a small fallback above higher-resolution choices on the next opening', () => {
    const cache = new ArtworkChoiceCache();
    const source = 'https://lh3.googleusercontent.com/album=w120-h120';
    cache.remember(source,1024,source,120,120,0);
    expect(cache.get(source,1024,1)).toBeUndefined();
    cache.remember(source,1024,expandedArtwork(source,544),544,544,0);
    expect(cache.get(source,1024,1)).toBeUndefined();
    cache.remember(source,1024,expandedArtwork(source),256,256,0);
    expect(cache.get(source,1024,1)).toBeUndefined();
  });
  it('selects the largest declared YouTube Music thumbnail, not the last one', () => {
    const large = 'https://lh3.googleusercontent.com/art=w544-h544';
    const result = parseYouTubeMusicResults({ musicResponsiveListItemRenderer: {
      playlistItemData: { videoId: 'abcdefghijk' },
      flexColumns: [{ musicResponsiveListItemFlexColumnRenderer: { text: { runs: [{ text: 'Fixture song' }] } } }],
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [
        { url: large, width: 544, height: 544 }, { url: 'https://lh3.googleusercontent.com/art=w60-h60', width: 60, height: 60 },
      ] } } },
    } });
    expect(result.tracks[0]?.artworkURL).toBe(large);
  });
  it('preserves the selected provider video thumbnail for same-video resolution upgrades', () => {
    const source = 'https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg?sqp=synthetic_resize&rs=synthetic_signature';
    const result = parseYouTubeMusicResults({ musicCardShelfRenderer: {
      title: { runs: [{ text: 'Original video fixture' }] },
      navigationEndpoint: { watchEndpoint: { videoId: 'abcdefghijk' } },
      thumbnail: { musicThumbnailRenderer: { thumbnail: { thumbnails: [
        { url: source, width: 400, height: 225 }, { url: 'https://i.ytimg.com/vi/abcdefghijk/default.jpg', width: 120, height: 90 },
      ] } } },
    } });
    expect(result.tracks[0]?.artworkURL).toBe(source);
    expect(artworkCandidates(result.tracks[0].artworkURL!)[0]).toBe('https://i.ytimg.com/vi/abcdefghijk/maxresdefault.jpg');
  });
});


describe('Windows native playback admission', () => {
  it('only predicts a valid deterministic next track', () => {
    const queue = [{id:'abcdefghijk'},{id:'abcdefghijl'}];
    expect(nextNativeYouTubeTarget(queue,0,false,'off')).toBe(nativeYouTubeTarget(queue[1].id));
    expect(nextNativeYouTubeTarget(queue,1,false,'all')).toBe(nativeYouTubeTarget(queue[0].id));
    expect(nextNativeYouTubeTarget(queue,1,false,'off')).toBeNull();
    expect(nextNativeYouTubeTarget(queue,0,true,'off')).toBeNull();
    expect(nextNativeYouTubeTarget(queue,0,false,'one')).toBeNull();
    expect(nextNativeYouTubeTarget([{id:'abcdefghijk'},{id:'invalid'}],0,false,'off')).toBeNull();
  });
  it('constructs only canonical public targets for the native resolver', () => {
    expect(nativeYouTubeTarget('abcdefghijk')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    for (const id of ['abc','abcdefghij/','abcdefghijk&list=x','https://example.test']) expect(()=>nativeYouTubeTarget(id)).toThrow();
  });
});

describe('Source-owned listening queue',()=>{
  const base=queueTracks('youtube',[{id:'abcdefghijk'},{id:'abcdefghijl'}]);
  const other=queueTracks('soundcloud',[{id:'abcdefghijk'},{id:'abcdefghilm'}]);
  it('appends distinct source identities without replacing the active track',()=>{
    const added=enqueueTracks(base,0,other,'append');
    expect(added[0]).toBe(base[0]);
    expect(added.map(t=>[t.queueSourceId,t.id])).toEqual([['youtube','abcdefghijk'],['youtube','abcdefghijl'],['soundcloud','abcdefghijk'],['soundcloud','abcdefghilm']]);
    expect(base).toHaveLength(2);
    expect(enqueueTracks(Array(1000).fill(base[0]),0,other,'append')).toHaveLength(1000);
  });
  it('inserts Play next immediately and prioritizes it over shuffle once',()=>{
    const added=enqueueTracks(base,0,other,'next');
    expect(nextQueueIndex(added,0,true,'off',()=>0.99)).toBe(1);
    expect(nextQueueIndex(added,0,false,'off')).toBe(1);
    expect(consumeQueuePriority(added,1)[1].playNext).toBeUndefined();
    expect(added[1].playNext).toBe(true);
    expect(nextQueueIndex(base,1,false,'off')).toBe(-1);
    expect(nextQueueIndex(base,1,false,'all')).toBe(0);
  });
  it('keeps an idle queue editable and protects active and played entries',()=>{
    const idle=enqueueTracks([],-1,other,'append');
    expect(nextQueueIndex(idle,-1,true,'off')).toBe(0);
    expect(moveUpcoming(idle,-1,0,1).map(t=>t.id)).toEqual(['abcdefghilm','abcdefghijk']);
    expect(removeUpcoming(idle,-1,0)).toHaveLength(1);
    expect(clearUpcoming(idle,-1)).toEqual([]);
    expect(moveUpcoming(base,0,0,1)).toBe(base);
    expect(removeUpcoming(base,0,0)).toBe(base);
    expect(clearUpcoming(base,0)).toEqual([base[0]]);
  });
  it('never prefetches another provider even when its ID looks like YouTube',()=>{
    expect(nextNativeYouTubeTarget(base,0,false,'off','youtube')).toBe(nativeYouTubeTarget(base[1].id));
    expect(nextNativeYouTubeTarget([base[0],other[1]],0,false,'off','youtube')).toBeNull();
  });
});

describe('MusicBrainz artist identity', () => {
  const name = 'Fixture artist';
  const id = '056e4f3e-d505-4dad-8ec1-d04f521cbb56';
  const lookup = { kind: 'artist' as const, name };
  it('only accepts an exact unique name on a complete artist response', () => {
    expect(musicBrainzSearchQuery(lookup)).toBe('artist:"Fixture artist"');
    const exact = { id, name };
    expect(matchMusicBrainz(lookup, { count: 1, offset: 0, artists: [exact] })).toEqual({ kind: 'artist', id, title: name });
    expect(matchMusicBrainz(lookup, { count: 2, offset: 0, artists: [exact] })).toBeUndefined();
    expect(matchMusicBrainz(lookup, { count: 2, offset: 0,
      artists: [exact, { name, id: 'aa997ea0-2936-40bd-884d-3af8a0e064dc' }] })).toBeUndefined();
    expect(matchMusicBrainz(lookup, { count: 1, offset: 0, artists: [{ id, name: name + ' tribute' }] })).toBeUndefined();
  });
});

describe('Verified artist collaborations', () => {
  const credit = (id: string, title: string) => ({ kind: 'artist' as const, provider: 'youtube-music' as const, id, title });
  const primary = credit('UCartist', 'Shared label');
  const sameName = credit('UCcollab', 'Shared label');
  const unrelated = credit('UCrecommendation', 'A different credit');
  const track = { id: '0123456789a', title: 'Recording', artist: 'Shared label' };
  it('only uses explicit co-credit identities on the loaded tracks', () => {
    const rows = [
      { ...track, artistLinks: [sameName, unrelated] },
      { ...track, artistLinks: [primary, sameName, { ...unrelated, id: 'https://private.test' }] },
      { ...track, artistLinks: [sameName, primary] },
      track,
    ];
    expect(creditedYouTubeCollaborators(rows, primary.id)).toEqual([{ id: sameName.id, title: sameName.title, type: 'artist' }]);
    expect(creditedYouTubeCollaborators(rows, 'Shared label')).toEqual([]);
  });
});

describe('MN8 playlist from the active queue', () => {
  const youtube = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const soundcloud = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
  const sources = new Set([youtube, soundcloud]);
  const remote = { queueSourceId: youtube, id: 'abcdefghijk', title: 'Transient music', artist: 'Fixture artist',
    artworkURL: 'https://private.test/image?token=hidden', streamUrl: 'https://private.test/stream?token=hidden', playNext: true };
  it('keeps duplicates, queue order and original providers without retaining artwork or playback secrets', () => {
    const queue = [remote, { ...remote, queueSourceId: soundcloud }, remote];
    const playlist = playlistFromMusicQueue('Listening set', queue, sources)!;
    expect(playlist.tracks.map(track => [track.id, track.sourceId])).toEqual(queue.map(row => [row.id, row.queueSourceId]));
    expect(playlist.name).toBe('Listening set');
    expect(JSON.stringify(playlist)).not.toMatch(/hidden|playNext|queueSourceId/);
    expect(remote.playNext).toBe(true);
  });

  it('keeps metadata-only imports and permanent local audio without unsafe fallbacks', () => {
    const pending = { queueSourceId: youtube, id: 'spotify:track:0123456789abcdefghijkL', title: 'Unmatched track', artist: 'Fixture artist', pendingMatch: true };
    const local = { queueSourceId: LOCAL_QUEUE_SOURCE, id: 'vault-audio:' + '3'.repeat(64), title: 'Saved audio', artist: '' };
    const playlist = playlistFromMusicQueue('Portable queue', [pending, local], sources);
    expect(playlist?.tracks.map(track => [track.id, track.sourceId])).toEqual([[pending.id, undefined], [local.id, undefined]]);
    expect(playlistFromMusicQueue('Listening set', [remote, { ...local, id: 'blob:file-session' }], sources)).toBeNull();
    expect(playlistFromMusicQueue('Listening set', [remote], new Set())).toBeNull();
    expect(playlistFromMusicQueue('Listening set', Array(1001).fill(remote), sources)).toBeNull();
  });
});

describe('Same-source listening suggestions and opt-in radio continuation',()=>{
  const seed={id:'seed',title:'Seed',artist:'Fixture Artist'};
  const a={id:'a',title:'First',artist:'  fixture   artist '};
  const b={id:'b',title:'Second',artist:'Another artist'};
  const empty={albums:[],artists:[],playlists:[]};
  it('only treats exact same-artist search results as manual suggestions, deduping the seed',async()=>{
    const search=vi.fn(async()=>({...empty,tracks:[seed,a,a,b]}));
    await expect(fetchMusicSuggestions({search},seed)).resolves.toEqual({kind:'artist',tracks:[a]});
    expect(search).toHaveBeenCalledWith(seed.artist,undefined);
    await expect(fetchMusicSuggestions({search},{...seed,artist:''})).resolves.toEqual({kind:'artist',tracks:[]});
    expect(search).toHaveBeenCalledTimes(1);
  });
  it('uses the provider radio instead of pretending search results are related',async()=>{
    const radio=vi.fn(async()=>[seed,a,b,b]);
    const search=vi.fn(async()=>({...empty,tracks:[]}));
    const signal=new AbortController().signal;
    await expect(fetchMusicSuggestions({search,radio},seed,signal)).resolves.toEqual({kind:'radio',tracks:[a,b]});
    expect(radio).toHaveBeenCalledWith(seed,signal);
    expect(search).not.toHaveBeenCalled();
    const abort=new AbortController();abort.abort();
    await expect(fetchMusicSuggestions({search,radio},seed,abort.signal)).rejects.toMatchObject({name:'AbortError'});
  });
  it('matches metadata radio identities back to the original Eclipse source in order',async()=>{
    const nativeSeed={...seed,id:'foreign-seed'};
    const nativeOther={...b,id:'foreign-other',duration:180};
    const addonOther={...b,id:'addon-other',duration:180};
    const nativeA={...a,id:'foreign-a'};
    const metadata={search:vi.fn(async()=>({...empty,tracks:[nativeSeed]})),
      radio:vi.fn(async()=>[nativeSeed,nativeOther,nativeOther,nativeA])};
    const addon={search:vi.fn(async(query:string)=>({...empty,tracks:query.includes(b.title)?
      [{...addonOther,id:'wrong-version',duration:500},addonOther]:[a]}))};
    const signal=new AbortController().signal;
    await expect(fetchEclipseRecommendations(addon,seed,metadata,signal)).resolves.toEqual({kind:'related',tracks:[addonOther,a]});
    expect(metadata.search).toHaveBeenCalledWith('Fixture Artist Seed',expect.any(AbortSignal));
    expect(metadata.radio).toHaveBeenCalledWith(nativeSeed,expect.any(AbortSignal));
    expect(addon.search).toHaveBeenCalledTimes(2);
  });
  it('exposes an exact Eclipse recording before an unrelated slow match finishes',async()=>{
    const nativeSeed={...seed,id:'foreign-seed'};
    const ready={...a,id:'eclipse-ready'};
    const slow={...b,id:'foreign-slow'};
    let releaseSlow!: ()=>void;
    const slowSearch=new Promise<void>(resolve=>{releaseSlow=resolve;});
    let releaseFirst!: (tracks:typeof ready[])=>void;
    const first=new Promise<typeof ready[]>(resolve=>{releaseFirst=resolve;});
    const metadata={search:vi.fn(async()=>({...empty,tracks:[nativeSeed]})),
      radio:vi.fn(async()=>[slow,{...a,id:'foreign-ready'}])};
    const addon={search:vi.fn(async(query:string)=>{
      if(query.includes(b.title)){await slowSearch;return {...empty,tracks:[]};}
      return {...empty,tracks:[ready]};
    })};
    const result=fetchEclipseRecommendations(addon,seed,metadata,undefined,undefined,releaseFirst);
    try { await expect(first).resolves.toEqual([ready]); }
    finally { releaseSlow(); }
    await expect(result).resolves.toEqual({kind:'related',tracks:[ready]});
  });
  it('keeps one selected recording and leaves same-title covers out of an exact song search queue',()=>{
    const chosen={id:'eve-2',title:'AIYOU',artist:'Eve',isrc:'JPTEST2200001'};
    const earlier={...chosen,id:'eve-1',title:'Aiyou (Single)'};
    const cover={id:'cover',title:'AIYOU',artist:'Another artist'};
    const next={id:'next',title:'Avant',artist:'Eve'};
    for(const query of ['aiyou','aiyou eve','eve aiyou']){
      expect(eclipseSearchQueue(chosen,[earlier,chosen,cover,next],query)).toEqual([chosen,next]);
    }
    expect(eclipseSearchQueue(chosen,[earlier,chosen,cover,next],'japanese rock')).toEqual([chosen,next]);
  });
  it('skips live takes, demos and alternate mixes of a song but keeps distinct sequels',()=>{
    const track={id:'studio',title:'Smells Like Teen Spirit',artist:'Nirvana'};
    const variants=['1992/Live at Reading','Devonshire Mix','Rehearsal Demo','Del Mar ’91',
      'Broadcast Rarities) (Re-Mastered Radio Recording'].map((suffix,i)=>({...track,id:'variant-'+i,title:track.title+' ('+suffix+')'}));
    const next={...track,id:'next',title:'Breed (Live in Amsterdam)'};
    const anotherVersion={...next,id:'next-remaster',title:'Breed (Remastered)'};
    const sequel={...track,id:'sequel',title:'Breed (Part II)'};
    const karaoke={...track,id:'karaoke',title:'Come As You Are (Karaoke)'};
    const cover={...track,id:'fan-cover',title:'Come As You Are (Cover)',artist:'Fan account'};
    const legitimate={...track,id:'legitimate',title:'Come As You Are'};
    const rows=[track,...variants,next,anotherVersion,sequel,karaoke,cover,legitimate];
    expect(eclipseSearchQueue(track,rows,'Nirvana Smells Like Teen Spirit')).toEqual([track,next,sequel,legitimate]);
    expect(eclipseAutoMixTracks(queueTracks('addon',[track]),0,'addon',track.id,rows).map(row=>row.id)).toEqual([next.id,sequel.id,legitimate.id]);
    const opening={id:'full',title:'KICK BACK',artist:'Kenshi Yonezu'};
    const tv={...opening,id:'short',title:'KICK BACK -ANIME edit'};
    const other={...opening,id:'different',title:'Peace Sign'};
    expect(eclipseSearchQueue(opening,[opening,tv,other],'KICK BACK')).toEqual([opening,other]);
  });
  it('keeps Mulan on the same soundtrack with AutoMix off and picks other Disney films with it on', async()=>{
    const mulan={id:'mulan',title:"I'll Make a Man Out of You",artist:'Donny Osmond'};
    const reflection={id:'reflection',title:'Reflection',artist:'Lea Salonga',album:'Mulan Original Soundtrack'};
    const aladdin={id:'aladdin',title:'A Whole New World (From "Aladdin" / Soundtrack Version)',artist:'Brad Kane',album:'Disney Hits'};
    const karaoke={...aladdin,id:'karaoke',title:'A Whole New World (Karaoke)'};
    const addon={search:vi.fn(async(query:string)=>({...empty,
      tracks:query==='Mulan soundtrack'?[mulan,a,reflection]:[mulan,a,karaoke,aladdin],
    }))};
    await expect(fetchEclipseRecommendations(addon,mulan,undefined,undefined,undefined,undefined,'same'))
      .resolves.toEqual({kind:'soundtrack',tracks:[reflection]});
    expect(addon.search).toHaveBeenCalledTimes(1);
    addon.search.mockClear();
    await expect(fetchEclipseRecommendations(addon,mulan,undefined,undefined,undefined,undefined,'related'))
      .resolves.toEqual({kind:'soundtrack',tracks:[aladdin]});
    expect(addon.search).not.toHaveBeenCalledWith('Mulan soundtrack',expect.any(AbortSignal));
  });
  it('uses the mixed-artist radio before the seed album and filters variants and played songs',async()=>{
    const rock={...seed,album:'Feedback Hall'};
    const sameAlbum={...a,album:rock.album};
    const variant={...seed,id:'live-seed',title:'Seed (Live)'};
    const fresh={...b,id:'fresh',album:'Single',duration:178};
    const heard={id:'played',title:'Already played',artist:'Another group'};
    const metadata={search:vi.fn(async()=>({...empty,tracks:[{...rock,id:'radio-seed'}]})),
      radio:vi.fn(async()=>[variant,heard,sameAlbum,{...fresh,id:'foreign',album:'Different release',duration:180}])};
    const addon={search:vi.fn(async(query:string)=>({...empty,tracks:query.includes(b.title)?[fresh]:[sameAlbum]}))};
    const publish=vi.fn();
    const result=await fetchEclipseRecommendations(addon,rock,metadata,undefined,undefined,publish,'related',{excluded:track=>track.title===heard.title});
    expect(result).toEqual({kind:'related',tracks:[fresh,sameAlbum]});
    expect(publish.mock.calls[0]?.[0]).toEqual([fresh]);
    expect(addon.search).not.toHaveBeenCalledWith('Fixture Artist Feedback Hall',expect.any(AbortSignal));
    expect(addon.search).not.toHaveBeenCalledWith('Another group Already played',expect.any(AbortSignal));
    const queue=queueTracks('addon',[rock,fresh]);
    expect(eclipseAutoMixTracks(queue,1,'addon',fresh.id,[variant,{...fresh,id:'cover',title:'Second (Cover)'},sameAlbum]))
      .toEqual([{...sameAlbum,queueSourceId:'addon',autoMix:true}]);
  });
  it('uses matching anime credits to find diverse tracks, not tagged covers of the selected song',async()=>{
    const tagged={...seed,id:'cover',artist:'Cover artist',title:'Seed (Cover) [From the anime "Fixture"] [Originally Performed by Fixture Artist]'};
    expect(hasAnimeCredit(seed,[tagged])).toBe(true);
    expect(hasAnimeCredit(seed,[{...tagged,title:tagged.title.replace('Fixture Artist','Other artist')}])).toBe(false);
    const song={...b,duration:185};
    const addon={search:vi.fn(async(_query:string)=>({...empty,tracks:[seed,tagged,song]}))};
    const result=await fetchEclipseRecommendations(addon,seed,undefined,undefined,undefined,undefined,'related',{anime:true});
    expect(result).toEqual({kind:'related',tracks:[song]});
    expect(addon.search.mock.calls.map(args=>args[0])).toEqual(['anime openings','anime songs']);
  });
  it('skips ambiguous or conflicting radio matches without guessing across providers',async()=>{
    const nativeSeed={...seed,id:'foreign-seed'};
    const nativeOther={...b,id:'foreign-other',duration:180,album:'Studio',recordingType:'song' as const};
    const nativeA={...a,id:'foreign-a'};
    const metadata={search:vi.fn(async()=>({...empty,tracks:[nativeSeed]})),
      radio:vi.fn(async()=>[nativeOther,nativeA])};
    const addon={search:vi.fn(async(query:string)=>({...empty,tracks:query.includes(b.title)?
      [{...nativeOther,id:'ambiguous-1'},{...nativeOther,id:'ambiguous-2'},
        {...nativeOther,id:'different-album',album:'Live'},
        {...nativeOther,id:'different-kind',recordingType:'video' as const}]:[a]}))};
    await expect(fetchEclipseRecommendations(addon,seed,metadata)).resolves.toEqual({kind:'related',tracks:[a]});
    const ambiguousMetadata={...metadata,search:vi.fn(async()=>({...empty,tracks:[nativeSeed,{...nativeSeed,id:'another-seed'}]}))};
    const fallback={search:vi.fn(async()=>({...empty,tracks:[a]}))};
    metadata.radio.mockClear();
    await expect(fetchEclipseRecommendations(fallback,seed,ambiguousMetadata)).resolves.toEqual({kind:'artist',tracks:[a]});
    expect(metadata.radio).not.toHaveBeenCalled();
  });
  it('uses the artist page anchored by the seed, not the first artist with the same name',async()=>{
    const sameName = (id:string) => ({id,title:seed.artist,type:'artist' as const});
    const wrong={...a,id:'wrong-artist-song'};
    const search=vi.fn(async()=>({...empty,tracks:[wrong],artists:[sameName('wrong'),sameName('right')]}));
    const detail=vi.fn(async(item:ReturnType<typeof sameName>)=>({
      id:item.id,title:item.title,albums:[],tracks:item.id==='right'?[seed,a,b]:[wrong],
    }));
    await expect(fetchEclipseRecommendations({search,detail},seed,undefined)).resolves.toEqual({kind:'artist',tracks:[a]});
    await expect(fetchEclipseRecommendations({search,detail},{...seed,id:'unproven'},undefined))
      .resolves.toEqual({kind:'artist',tracks:[]});
    const trustedSeed={...seed,artistLinks:[{
      provider:'eclipse' as const,kind:'artist' as const,sourceId:'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',id:'right',title:seed.artist,
    }]};
    search.mockClear();
    await expect(fetchEclipseRecommendations({search,detail},trustedSeed,undefined,undefined,trustedSeed.artistLinks[0].sourceId))
      .resolves.toEqual({kind:'artist',tracks:[a]});
    expect(search).not.toHaveBeenCalled();
    await expect(fetchEclipseRecommendations({search,detail},{...trustedSeed,id:'foreign'},undefined,undefined,'different-addon'))
      .resolves.toEqual({kind:'artist',tracks:[]});
    expect(search).toHaveBeenCalledTimes(1);
  });
  it('preserves archive aliases only when both prove the seed and return the same recordings',async()=>{
    const exact={...a,artist:seed.artist};
    const otherCase={...a,id:'other-case',artist:seed.artist.toUpperCase()};
    const search=vi.fn(async()=>({...empty,tracks:[seed,exact,otherCase],artists:[
      {id:'exact',type:'artist' as const,title:seed.artist},
      {id:'upper',type:'artist' as const,title:seed.artist.toUpperCase()},
    ]}));
    const detail=vi.fn(async(item:{id:string;title:string})=>({id:item.id,title:item.title,albums:[],tracks:[seed,exact]}));
    await expect(fetchEclipseRecommendations({search,detail},seed,undefined)).resolves.toEqual({kind:'artist',tracks:[exact]});
    await expect(fetchEclipseRecommendations({search,detail},{...seed,id:'unproven'},undefined))
      .resolves.toEqual({kind:'artist',tracks:[]});
    detail.mockImplementation(async item=>({id:item.id,title:item.title,albums:[],tracks:item.id==='upper'?[seed,otherCase]:[seed,exact]}));
    await expect(fetchEclipseRecommendations({search,detail},seed,undefined)).resolves.toEqual({kind:'artist',tracks:[]});
  });
  it('uses verified same-source search when an artist page only has a preview',async()=>{
    const track={id:'a-lot',title:'a lot',artist:'21 Savage'};
    const other={id:'redrum',title:'redrum',artist:'21 Savage'};
    const artists=[{id:'artist-21',title:'21 Savage',type:'artist' as const}];
    const search=vi.fn(async()=>({...empty,tracks:[track,{...track,id:'duplicate'},other,
      {...other,id:'cover',title:'redrum (karaoke)'},{...other,id:'impostor',artist:'Another artist'}],artists}));
    const detail=vi.fn(async()=>({id:'artist-21',title:'21 Savage',tracks:[],albums:[]}));
    await expect(fetchEclipseRecommendations({search,detail},track,undefined)).resolves.toEqual({kind:'artist',tracks:[other]});
    await expect(fetchEclipseRecommendations({search,detail},{...track,id:'unproven'},undefined))
      .resolves.toEqual({kind:'artist',tracks:[]});
  });
  it('falls back to other tracks from the verified artist and exact album',async()=>{
    const track={...seed,album:'Record'};
    const other={...a,album:'Record'};
    const search=vi.fn(async(query:string)=>({...empty,tracks:query===seed.artist
      ? [track] : [track,other,{...other,id:'different',album:'Another record'},{...other,id:'wrong',artist:b.artist}]}));
    await expect(fetchEclipseRecommendations({search},track,undefined)).resolves.toEqual({kind:'artist',tracks:[other]});
  });
  it('avoids replaying the same recording under different addon IDs without changing manual queues',()=>{
    const first={...a,isrc:'AB1234567890'};
    const repeatTitle={...first,id:'alternate-title-id',artist:'Fixture Artist'};
    const repeatIsrc={...first,id:'alternate-isrc-id',title:'Alternate spelling'};
    const fresh={...b,id:'fresh'};
    const duplicateFresh={...fresh,id:'fresh-copy'};
    const options={automatic:true,enabled:true,shuffle:false,repeat:'off' as const,distinctRecordings:true};
    const queue=queueTracks('addon',[first,seed]);
    expect(radioContinuation(queue,1,'addon',seed.id,[repeatTitle,repeatIsrc,fresh,duplicateFresh],options)).toEqual(queueTracks('addon',[fresh]));
    expect(radioContinuation(queue,1,'addon',seed.id,[repeatTitle],{...options,distinctRecordings:false})).toEqual(queueTracks('addon',[repeatTitle]));
  });
  it('never sends metadata requests without opt-in and falls back when radio cannot be matched',async()=>{
    const addon={search:vi.fn(async()=>({...empty,tracks:[seed,a,b]}))};
    await expect(fetchEclipseRecommendations(addon,seed,undefined)).resolves.toEqual({kind:'artist',tracks:[a]});
    const metadata={search:vi.fn(async()=>({...empty,tracks:[b]})),radio:vi.fn(async()=>[b])};
    await expect(fetchEclipseRecommendations(addon,seed,metadata)).resolves.toEqual({kind:'artist',tracks:[a]});
    expect(metadata.radio).not.toHaveBeenCalled();
    const aborted=new AbortController();aborted.abort();
    await expect(fetchEclipseRecommendations(addon,seed,metadata,aborted.signal)).rejects.toMatchObject({name:'AbortError'});
  });
  it('never extends a user queue except on an opted-in natural tail completion',()=>{
    const queue=queueTracks('yt',[a,seed]), options={automatic:true,enabled:true,shuffle:false,repeat:'off' as const};
    expect(radioContinuation(queue,1,'yt',seed.id,[seed,a,b,b],options)).toEqual(queueTracks('yt',[b]));
    expect(radioContinuation(queue,0,'yt',a.id,[b],options)).toEqual([]);
    expect(radioContinuation(queue,1,'other',seed.id,[b],options)).toEqual([]);
    expect(radioContinuation(queue,1,'yt','old-seed',[b],options)).toEqual([]);
    for(const override of [{automatic:false},{enabled:false},{shuffle:true},{repeat:'one' as const},{repeat:'all' as const}]) {
      expect(radioContinuation(queue,1,'yt',seed.id,[b],{...options,...override})).toEqual([]);
    }
    const mixed=[...queueTracks('other',[b]),...queue];
    expect(radioContinuation(mixed,2,'yt',seed.id,[b],options)).toEqual(queueTracks('yt',[b]));
    expect(radioContinuation(queue,1,'yt',seed.id,Array.from({length:20},(_,i)=>({...b,id:'new'+i})),options)).toHaveLength(8);
    expect(radioContinuation([...Array(998).fill(queue[0]),queue[1]],998,'yt',seed.id,[b,a],options)).toHaveLength(1);
  });
});

describe('device-local music queue restoration', () => {
  const source = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
  const other = 'f9cf487e-67c9-4e29-a626-6db1cd1e1ec2';
  const sources = new Set([source, other]);
  const track = { queueSourceId: source, id: 'song', title: 'Track', artist: 'Artist', duration: 120,
    streamURL: 'https://private.example/stream?token=secret', artworkURL: 'https://private.example/artwork' };
  const local = { ...track, queueSourceId: LOCAL_QUEUE_SOURCE, id: 'local:temporary' };
  const vault = { ...track, queueSourceId: LOCAL_QUEUE_SOURCE, id: 'vault-audio:' + 'a'.repeat(64) };
  it('restores exact duplicate occurrence, source ownership, priority and position without URLs', () => {
    const saved = musicQueueSnapshot({ version: 1, queue: [local, track, { ...track, queueSourceId: other, playNext: true }, vault, track],
      index: 4, position: 23.5, shuffle: true, repeat: 'all' }, sources);
    expect(saved.queue.map(row => row.queueSourceId)).toEqual([source, other, LOCAL_QUEUE_SOURCE, source]);
    expect(saved.index).toBe(3);
    expect(saved.position).toBe(23.5);
    expect(saved.shuffle).toBe(true);
    expect(saved.repeat).toBe('all');
    expect(saved.queue[1].playNext).toBe(true);
    expect(saved.queue[2].id).toBe(vault.id);
    expect(JSON.stringify(saved)).not.toContain('https://');
    expect(musicQueueSnapshot(saved, sources)).toEqual(saved);
  });
  it('keeps Eclipse-only mix policy through queue restore without turning tracks into disposable AutoMix', () => {
    const eclipseId = 'c0d20151-c3bb-45d0-889d-2f3dd33ec1b8';
    const connected = new Set([source, eclipseId]);
    const entry = { ...track, queueSourceId: eclipseId, eclipseOnly: true };
    const saved = musicQueueSnapshot({ version: 1, queue: [entry, { ...entry, queueSourceId: source }], index: 0 }, connected);
    expect(saved.queue[0]).toMatchObject({ queueSourceId: eclipseId, eclipseOnly: true });
    expect(saved.queue[1].eclipseOnly).toBeUndefined();
    expect(musicQueueSnapshot(saved, connected)).toEqual(saved);
    expect(withoutUpcomingAutoMix(saved.queue, -1)).toEqual(saved.queue);
    expect(playlistFromMusicQueue('Mix', saved.queue, connected)?.tracks[0]).not.toHaveProperty('eclipseOnly');
  });
  it('filters disconnected, transient and malformed identities and resets an excluded current item', () => {
    const saved = musicQueueSnapshot({ version: 1, queue: [track, local, { ...track, queueSourceId: other },
      { ...track, id: 'https://secret.example' }, { ...track, title: 'bearer secret' }], index: 1, position: 20 }, new Set([source]));
    expect(saved.queue).toHaveLength(1);
    expect(saved.index).toBe(-1);
    expect(saved.position).toBe(0);
    expect(saved.repeat).toBe('off');
    expect(musicQueueSnapshot({ version: 3, queue: [track] }, sources).queue).toEqual([]);
  });
  it('bounds queues and treats invalid or completed positions as the beginning', () => {
    const raw = { version: 1, queue: Array(1001).fill(track), index: 0 };
    expect(musicQueueSnapshot(raw, sources).queue).toHaveLength(1000);
    for (const position of [NaN, Infinity, -5, 120]) expect(musicQueueSnapshot({ ...raw, position }, sources).position).toBe(0);
  });
});

describe('expanded Music player keyboard commands', () => {
  const key = (key: string, extra: Partial<KeyboardEvent> = {}) => ({
    key, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false, repeat: false,
    isComposing: false, defaultPrevented: false, ...extra,
  });
  it('maps transport, seeking, volume and explicit track changes', () => {
    expect(playerShortcut(key(' '), false, false)).toBe('toggle');
    expect(playerShortcut(key('ArrowLeft'), false, false)).toBe('seek-back');
    expect(playerShortcut(key('ArrowRight'), false, false)).toBe('seek-forward');
    expect(playerShortcut(key('ArrowDown'), false, false)).toBe('volume-down');
    expect(playerShortcut(key('ArrowUp'), false, false)).toBe('volume-up');
    expect(playerShortcut(key('ArrowLeft', { shiftKey: true }), false, false)).toBe('previous');
    expect(playerShortcut(key('ArrowRight', { shiftKey: true }), false, false)).toBe('next');
    expect(playerShortcut(key('ArrowUp', { shiftKey: true }), false, false)).toBeNull();
    expect(playerShortcut(key('Escape'), false, false)).toBeNull();
  });
  it('preserves input, focused button Space, IME and system shortcuts', () => {
    expect(playerShortcut(key('ArrowLeft'), true, false)).toBeNull();
    expect(playerShortcut(key(' '), false, true)).toBeNull();
    expect(playerShortcut(key('ArrowLeft'), false, true)).toBe('seek-back');
    for (const extra of [{ ctrlKey: true }, { metaKey: true }, { altKey: true }, { isComposing: true }, { defaultPrevented: true }]) {
      expect(playerShortcut(key('ArrowRight', extra), false, false)).toBeNull();
    }
  });
  it('repeats continuous adjustments but not discrete playback or track changes', () => {
    expect(playerShortcut(key('ArrowRight', { repeat: true }), false, false)).toBe('seek-forward');
    expect(playerShortcut(key(' ', { repeat: true }), false, false)).toBeNull();
    expect(playerShortcut(key('ArrowRight', { repeat: true, shiftKey: true }), false, false)).toBeNull();
  });
});

describe('Floating player command isolation', () => {
  const snapshot = { epoch: 9, available: true, title: 'Track', artist: 'Artist', artwork: null,
    paused: false, loading: false, duration: 180, position: 15, volume: .7, shuffle: false,
    repeat: 'off' as const, palette: floatingPalette(PLAYER_PALETTES.sumi) };
  it('only accepts current, playable transport commands with bounded inputs', () => {
    expect(floatingCommandAllowed(9, {action:'toggle'}, snapshot)).toBe(true);
    expect(floatingCommandAllowed(8, {action:'next'}, snapshot)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'next'}, {...snapshot,loading:true})).toBe(false);
    expect(floatingCommandAllowed(9, {action:'next'}, {...snapshot,available:false})).toBe(false);
    expect(floatingCommandAllowed(9, {action:'seek',value:180}, snapshot)).toBe(true);
    expect(floatingCommandAllowed(9, {action:'seek',value:181}, snapshot)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'volume',value:NaN}, snapshot)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'volume',value:1.1}, snapshot)).toBe(false);
    expect(finiteRange(Infinity,180)).toBe(0);
  });
  it('only opens advertised catalogue routes for the current playable track', () => {
    const linked = { ...snapshot, catalogueArtist: 'Artist' };
    expect(floatingCommandAllowed(9, {action:'open-artist'}, snapshot)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'open-artist'}, linked)).toBe(true);
    expect(floatingCommandAllowed(9, {action:'open-album'}, linked)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'open-album'}, {...linked,catalogueAlbum:'Album'})).toBe(true);
    expect(floatingCommandAllowed(8, {action:'open-artist'}, linked)).toBe(false);
    expect(floatingCommandAllowed(9, {action:'open-artist'}, {...linked,loading:true})).toBe(false);
  });
  it('keeps credential-bearing and private artwork outside the detached surface', () => {
    expect(floatingArtwork('https://i.ytimg.com/vi/abcdefghijk/hqdefault.jpg')).not.toBeNull();
    for(const url of ['file:///C:/private.png','https://private.example/art','https://user:pass@i.ytimg.com/art','https://i.ytimg.com/art?token=secret','blob:opaque']) expect(floatingArtwork(url)).toBeNull();
    expect(floatingPalette({...PLAYER_PALETTES.sumi, accent:'rgb(11, 22, 33)'}).accent).toBe('#0b1621');
    expect(floatingPalette({...PLAYER_PALETTES.sumi, accent:'url(private)'}).accent).toBe(PLAYER_PALETTES.sumi.accent);
  });
});


describe('Provider-independent discovery fallback', () => {
  const definition: EclipseCatalogDefinition = { id: 'shelf', type: 'track', name: 'Fixture shelf' };
  const item: EclipseCatalogItem = { id: 'metadata-id', type: 'track', title: 'Song', artist: 'Artist' };
  const target: EclipseTrack = { id: 'metadata-id', title: 'Song', artist: 'Artist', album: 'Release', duration: 180, recordingType: 'song' };
  const actual: EclipseTrack = { ...target, id: 'addon-id' };
  const reader = (catalogs: EclipseCatalogDefinition[], items: EclipseCatalogItem[]) => ({
    catalogs: vi.fn(async () => catalogs), catalog: vi.fn(async () => items),
  });

  it('prefers populated source shelves and never fetches metadata unnecessarily', async () => {
    const metadata = reader([definition], [item]);
    const primary = reader([definition], [{ ...item, id: 'addon-id' }]);
    expect(await loadDiscoveryShelves(primary, metadata)).toEqual([
      { catalog: definition, items: [{ ...item, id: 'addon-id' }], unavailable: false, metadata: false },
    ]);
    expect(metadata.catalogs).not.toHaveBeenCalled();
  });

  it('fills search-only and empty catalogues, without changing source IDs', async () => {
    for (const primary of [reader([], []), reader([definition], [])]) {
      const metadata = reader([definition], [item]);
      expect(await loadDiscoveryShelves(primary, metadata, undefined, true)).toEqual([
        { catalog: definition, items: [item], unavailable: false, metadata: true },
      ]);
      expect(metadata.catalogs).toHaveBeenCalledWith(undefined, true);
    }
  });

  it('keeps shelf errors, handles missing metadata and never hides manifest failure', async () => {
    const metadata = reader([definition], [item]);
    const failed = { ...reader([definition], []), catalog: vi.fn(async () => { throw Error('catalog'); }) };
    expect((await loadDiscoveryShelves(failed, metadata)).map(row => [row.metadata, row.unavailable])).toEqual([[false, true], [true, false]]);
    const broken = { ...reader([], []), catalogs: vi.fn(async () => { throw Error('manifest'); }) };
    expect(await loadDiscoveryShelves(reader([], []), broken)).toEqual([]);
    const untouched = reader([definition], [item]);
    await expect(loadDiscoveryShelves(broken, untouched)).rejects.toThrow('manifest');
    expect(untouched.catalogs).not.toHaveBeenCalled();
    const cancelled = new AbortController();
    await expect(loadDiscoveryShelves(reader([], []), {
      ...metadata, catalogs: async () => { cancelled.abort(); return [definition]; },
    }, cancelled.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });

  it('returns only unambiguous addon-owned recordings, not metadata IDs or conflicting versions', () => {
    expect(exactDiscoveryTrack(target, [actual])).toBe(actual);
    expect(exactDiscoveryTrack(target, [actual, actual])).toBe(actual);
    expect(exactDiscoveryTrack(target, [actual, { ...actual, id: 'other' }])).toBeNull();
    for (const mismatch of [{ duration: 210 }, { album: 'Different release' }, { artist: 'Other artist' }, { recordingType: 'video' as const }, { id: '' }]) {
      expect(exactDiscoveryTrack(target, [{ ...actual, ...mismatch }])).toBeNull();
    }
    const known = { ...actual, isrc: 'AB1234567890', title: 'Alternate spelling' };
    expect(exactDiscoveryTrack({ ...target, isrc: 'ab1234567890' }, [known])).toBe(known);
    expect(exactDiscoveryTrack({ ...target, isrc: 'AB1234567890' }, [{ ...actual, isrc: 'XX1234567890' }])).toBeNull();
  });
});

describe('Matched metadata collections', () => {
  const song = (id: string, title: string): EclipseTrack => ({ id, title, artist: 'Fixture artist', duration: 180 });
  const targets = [song('meta1', 'First'), song('meta2', 'Second'), song('meta3', 'Missing'), song('meta1', 'First'), song('meta4', 'Ambiguous')];
  const signal = () => new AbortController().signal;
  it('preserves order and duplicates, limits concurrent searches and skips unknown recordings', async () => {
    let active = 0, peak = 0;
    const search = vi.fn(async (query: string) => {
      active++; peak = Math.max(peak, active);
      await Promise.resolve();
      const title = query.slice('Fixture artist '.length);
      active--;
      return { tracks: title === 'Missing' ? [] : title === 'Ambiguous'
        ? [song('a', title), song('b', title)] : [song('addon-' + title, title)], albums: [], artists: [], playlists: [] };
    });
    const progress = vi.fn();
    const matches = await matchDiscoveryTracks({ search }, targets, signal(), progress);
    expect(matches.map(track => track?.id ?? null)).toEqual(['addon-First', 'addon-Second', null, 'addon-First', null]);
    expect(peak).toBe(2);
    expect(search).toHaveBeenCalledTimes(4);
    expect(progress.mock.calls).toEqual([[1,5],[2,5],[3,5],[4,5],[5,5]]);
  });

  it('cancels pending lookups on navigation and rejects the whole batch on a transport error', async () => {
    const controller = new AbortController();
    const aborted = vi.fn();
    const pending = (inner?: AbortSignal): Promise<never> => new Promise((_resolve, reject) => {
      inner?.addEventListener('abort', () => { aborted(); reject(new DOMException('', 'AbortError')); }, { once: true });
    });
    const search = vi.fn((_query: string, inner?: AbortSignal) => pending(inner));
    const batch = matchDiscoveryTracks({ search }, targets, controller.signal);
    controller.abort();
    await expect(batch).rejects.toMatchObject({ name: 'AbortError' });
    expect(aborted).toHaveBeenCalledTimes(2);
    expect(search).toHaveBeenCalledTimes(2);
    const failed = { search: vi.fn((query: string, inner?: AbortSignal) =>
      query.endsWith('First') ? Promise.reject(new Error('Fixture network failure')) : pending(inner)) };
    await expect(matchDiscoveryTracks(failed, targets, signal())).rejects.toThrow('Fixture network failure');
    expect(aborted).toHaveBeenCalledTimes(3);
    await expect(matchDiscoveryTracks({ search }, Array(1001).fill(targets[0]), signal())).rejects.toThrow('matching limit');
  });

  it('uses a library-only snapshot namespace, not the metadata collection as an addon endpoint', () => {
    const item: EclipseCatalogItem = { id: 'MPREfixture', type: 'album', title: 'Release' };
    expect(metadataSnapshotItem(item)).toEqual({ ...item, id: 'tsugi:metadata:youtube-music:MPREfixture' });
    expect(item.id).toBe('MPREfixture');
  });
});

describe('LISTEN measured spectrum',()=>{
  it('uses the measured peak bin in Hertz, not a fixed visual number',()=>{
    const bins=new Uint8Array(1024);
    bins[12]=225;
    const result=listenSpectrum(bins,48000,.4);
    expect(result.peakHz).toBe(281);
    expect(result.bands).toHaveLength(LISTEN_COLUMNS);
    expect(Math.max(...result.bands)).toBeCloseTo(225/255);
    bins[12]=0;bins[80]=240;
    expect(listenSpectrum(bins,48000,.4).peakHz).toBe(1875);
  });
  it('shows no frequency for silence, invalid sampling rates or missing FFT',()=>{
    for(const result of [listenSpectrum(new Uint8Array(1024).fill(200),48000,0),
      listenSpectrum(new Uint8Array(1024),48000,.4),listenSpectrum(new Uint8Array(0),48000,.4),
      listenSpectrum(new Uint8Array(1024).fill(200),NaN,.4)]){
      expect(result.peakHz).toBeNull();
      expect(result.bands.every(value=>value===0)).toBe(true);
    }
  });
});

describe('Gallery Cover Flow',()=>{
  it('uses only real neighboring queue entries and preserves their source and exact index',()=>{
    const entries=Array.from({length:6},(_,index)=>({id:String(index),queueSourceId:index%2?'addon':'youtube-music'}));
    expect(galleryQueueWindow(entries,0)).toEqual([
      {item:entries[1],index:1,offset:1},{item:entries[2],index:2,offset:2},
    ]);
    expect(galleryQueueWindow(entries,3)).toEqual([
      {item:entries[1],index:1,offset:-2},{item:entries[2],index:2,offset:-1},
      {item:entries[4],index:4,offset:1},{item:entries[5],index:5,offset:2},
    ]);
    expect(galleryQueueWindow(entries,5).map(entry=>entry.index)).toEqual([3,4]);
    expect(galleryQueueWindow([entries[0]],0)).toEqual([]);
    for(const invalid of [-1,6,NaN,.5])expect(galleryQueueWindow(entries,invalid)).toEqual([]);
  });
});


describe('INK programme discovery', () => {
  it('lists deep house and electronic stations first without retaining broken entries', () => {
    expect(INK_STATIONS.map(s=>s.id)).toEqual(['dinamo-deep','ibiza-global','kexp','phonkio']);
    expect(inkStation('groove-salad')).toBeUndefined();
    expect(inkStation('drone-zone')).toBeUndefined();
  });
  it('only exposes fixed HTTPS public broadcasts and projects safe station metadata', () => {
    expect(new Set(INK_STATIONS.map(s=>s.id)).size).toBe(INK_STATIONS.length);
    for(const station of INK_STATIONS){
      expect(new URL(station.url).protocol).toBe('https:');
      expect(inkStation(station.id)).toBe(station);
      expect(inkStationTrack(station)).toEqual({id:station.id,title:station.name,artist:station.network});
      expect(musicQueueSnapshot({version:1,queue:[{...inkStationTrack(station),queueSourceId:INK_RADIO_SOURCE}],index:0,position:30},new Set([INK_RADIO_SOURCE])).queue).toEqual([]);
    }
    expect(inkStation('https://untrusted.example')).toBeUndefined();
  });
  it('preserves provider track identities, removes duplicates and avoids unrelated studio tracks', () => {
    const session={id:'a',title:'KEXP live performance',artist:'Fixture',duration:900};
    const dj={id:'b',title:'Boiler Room DJ set',artist:'Fixture',duration:3600};
    const studio={id:'c',title:'Studio album',artist:'Fixture',duration:180};
    const short={id:'d',title:'DJ set preview',artist:'Fixture',duration:30};
    expect(inkRecordedTracks('sessions',[session,session,studio])).toEqual([session]);
    expect(inkRecordedTracks('sets',[dj,short,studio,dj])).toEqual([dj]);
    expect(inkRecordedTracks('sets',Array.from({length:20},(_,i)=>({...dj,id:String(i)})))).toHaveLength(16);
  });
});

describe('Offcut transport spectrum',()=>{
  function paint(signal:Parameters<typeof paintTransportSpectrum>[3],width=600,height=64){
    const rectangles:Array<{x:number;y:number;width:number;height:number;alpha:number}>=[];
    const context={globalAlpha:1,fillRect(x:number,y:number,width:number,height:number){rectangles.push({x,y,width,height,alpha:this.globalAlpha});}};
    paintTransportSpectrum(context,width,height,signal);
    expect(context.globalAlpha).toBe(1);
    return rectangles;
  }
  it('uses only measured frequency or native level samples, with a quiet paused baseline',()=>{
    const history=new Float32Array(84);
    const quiet=paint({level:0,history});
    expect(quiet.every(row=>row.y===60&&row.alpha<=.075)).toBe(true);
    const bins=new Uint8Array(1024);
    bins[9]=220;
    const fft=paint({level:.3,bins,sampleRate:48000,history});
    expect(fft.some(row=>row.y<56)).toBe(true);
    history.fill(.6,20,45);
    const native=paint({level:.6,history});
    expect(native.some(row=>row.y<56)).toBe(true);
    expect(native).not.toEqual(fft);
    for(const width of [24,180,360,600,1280]){
      const wing=(width-Math.min(width*.36,216))/2;
      for(const row of paint({level:.8,history},width)){
        expect(row.x).toBeGreaterThanOrEqual(0);
        expect(row.x+row.width).toBeLessThanOrEqual(width+1);
        expect(row.x+row.width<=wing+1||row.x>=width-wing-1).toBe(true);
        expect(row.y).toBeGreaterThanOrEqual(0);
      }
    }
  });
});

describe('Community audio badge themes',()=>{
  const alloy=()=>structuredClone(BUNDLED_AUDIO_BADGE_PACKS.find(p=>p.id==='alloy')!);
  it('keeps every Color Press example distinct and gives each unlisted detail a stable tint',()=>{
    const pack=BUNDLED_AUDIO_BADGE_PACKS.find(item=>item.id==='color-press')!;
    const named=Object.entries(pack.badgeColors!);
    expect(named).toHaveLength(35);
    expect(new Set(named.map(([label])=>colorPressAccent(pack,label))).size).toBe(35);
    const details=['24-bit','123.7 kHz','912 kbps','11 ch'];
    expect(new Set(details.map(label=>colorPressAccent(pack,label))).size).toBe(details.length);
    expect(colorPressAccent(pack,'123.7 kHz')).toBe(colorPressAccent(pack,'123.7 kHz'));
    expect(parseAudioBadgePack({...pack,badgeColors:{ABC:'#ffffff',DEF:'#FFFFFF'}})).toBeNull();
    expect(parseAudioBadgePack({...pack,badgeColors:{AAC:'#191919'}})).not.toBeNull();
    expect(audioBadgeInk('#191919')).toBe('#fffdf7');
    expect(audioBadgeInk('#dac29e')).toBe('#000000');
    for (const stock of BUNDLED_AUDIO_BADGE_PACKS) {
      expect(new Set(named.map(([label])=>stockAudioBadgeAccent(stock,label))).size).toBe(35);
    }
    expect(stockAudioBadgeAccent({...alloy(),id:'custom-alloy'},'AAC')).toBeUndefined();
    expect(parseAudioBadgePack({...pack,badgeColors:{'style<script>':'#ffffff'}})).toBeNull();
    expect(parseAudioBadgePack({...alloy(),badgeColors:pack.badgeColors})).toBeNull();
  });

  const custom=()=>({...alloy(),id:'fixture-alloy',name:'Fixture Alloy'});
  it('ships the ten approved styles and preserves the original default',()=>{
    expect(BUNDLED_AUDIO_BADGE_PACKS.map(p=>p.id)).toEqual(['original','reference','alloy','split','vfd','tape','capsule','cutline','paper','nocturne','color-press']);
    for(const pack of BUNDLED_AUDIO_BADGE_PACKS)expect(parseAudioBadgePack(pack)).toEqual(pack);
    expect(activeAudioBadgePack(normalizeAudioBadgePreferences(null))).toEqual(ORIGINAL_AUDIO_BADGE_PACK);
    expect(isLightAudioBadgeSurface('#eeeeee')).toBe(true);
    expect(isLightAudioBadgeSurface('#101214')).toBe(false);
  });
  it('rejects executable data, untrusted geometry, malformed colors, unsupported versions and oversized files',()=>{
    const pack=custom();
    for(const value of [
      {...pack,css:'body{display:none}'},{...pack,style:'url(https://evil.test/x)'},
      {...pack,svg:'<svg onload="alert(1)"/>'},{...pack,schemaVersion:2},
      {...pack,id:'__proto__'},{...pack,name:'\u202eSpoof'}, {...pack,colors:{...pack.colors,codec:{...pack.colors.codec,accent:'url(https://evil.test/x)'}}},
      {...pack,colors:{...pack.colors,extra:{}}},
    ])expect(parseAudioBadgePack(value)).toBeNull();
    expect(decodeAudioBadgePack(' '.repeat(MAX_AUDIO_BADGE_PACK_BYTES+1))).toBeNull();
    expect(decodeAudioBadgePack(JSON.stringify(pack))).toEqual(pack);
  });
  it('retains a bounded local collection, prevents built-in collisions and restores the original',()=>{
    const prefs=normalizeAudioBadgePreferences(undefined);
    const imported=addAudioBadgePack(prefs,custom())!;
    expect(activeAudioBadgePack(imported).id).toBe('fixture-alloy');
    expect(normalizeAudioBadgePreferences(JSON.parse(JSON.stringify(imported)))).toEqual(imported);
    expect(addAudioBadgePack(imported,{...alloy(),name:'Impersonation'})).toBeNull();
    expect(addAudioBadgePack(imported,alloy())?.active).toBe('alloy');
    expect(addAudioBadgePack(imported,{...custom(),style:'original'})).toBeNull();
    expect(normalizeAudioBadgePreferences({active:'missing',custom:[{...custom(),colors:{}},alloy()]})).toEqual(prefs);
    expect(removeAudioBadgePack(imported,'fixture-alloy')).toEqual(prefs);
    const full={active:'original',custom:Array.from({length:24},(_,i)=>({...custom(),id:'fixture-'+i}))};
    expect(addAudioBadgePack(full,custom())).toBeNull();
  });
  it('only accepts public raw GitHub JSON URLs and sends no credentials or redirects',async()=>{
    const url='https://raw.githubusercontent.com/G1NYU/TSUGI-Audio-Badges/main/packs/alloy.json';
    for(const input of ['http://raw.githubusercontent.com/a/b/main/c.json','https://raw.githubusercontent.com.evil.test/a/b/main/c.json','https://token@raw.githubusercontent.com/a/b/main/c.json','https://raw.githubusercontent.com/a/b/main/c.json?token=abc','https://raw.githubusercontent.com/a/b/main/c.svg','file:///c.json','https://127.0.0.1/a.json'])expect(publicAudioBadgePackUrl(input)).toBeUndefined();
    expect(publicAudioBadgePackUrl(url)).toBe(url);
    const fetcher=vi.fn(async()=>new Response(JSON.stringify(alloy())));
    vi.stubGlobal('fetch',fetcher);
    await expect(fetchAudioBadgePack(url,new AbortController().signal)).resolves.toEqual(alloy());
    expect(fetcher).toHaveBeenCalledWith(url,expect.objectContaining({credentials:'omit',redirect:'error',referrerPolicy:'no-referrer',cache:'no-store'}));
    await expect(fetchAudioBadgePack('https://localhost/a.json',new AbortController().signal)).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    vi.stubGlobal('fetch',vi.fn(async()=>new Response('x'.repeat(MAX_AUDIO_BADGE_PACK_BYTES+1))));
    await expect(fetchAudioBadgePack(url,new AbortController().signal)).rejects.toThrow();
  });
});


describe('Music workspace navigation history', () => {
  it('restores root routes and scroll, retains forward visits, and discards a replaced branch', () => {
    let nav=initialMusicNavigation();
    const discover=nav.visits[nav.cursor];
    const search={...discover.route,tab:'search' as const};
    nav=pushMusicRoute(nav,{...discover,scroll:240},search);
    const album={...search,collection:{id:'MPREfixture',type:'album' as const,title:'Album'}};
    nav=pushMusicRoute(nav,{...nav.visits[nav.cursor],scroll:86},album);
    nav=stepMusicRoute(nav,nav.visits[nav.cursor],-1);
    expect(nav.visits[nav.cursor]).toMatchObject({route:search,scroll:86});
    nav=stepMusicRoute(nav,nav.visits[nav.cursor],1);
    expect(nav.visits[nav.cursor].route).toEqual(album);
    nav=stepMusicRoute(nav,nav.visits[nav.cursor],-1);
    nav=pushMusicRoute(nav,nav.visits[nav.cursor],{...search,tab:'library',libraryView:'recent'});
    expect(nav.visits.map(v=>v.route.tab)).toEqual(['discover','search','library']);
    expect(stepMusicRoute(nav,nav.visits[nav.cursor],1)).toBe(nav);
    expect(pushMusicRoute(nav,nav.visits[nav.cursor],nav.visits[nav.cursor].route)).toBe(nav);
    for(let i=0;i<50;i++) nav=pushMusicRoute(nav,nav.visits[nav.cursor],{...search,tab:'library',libraryView:String(i)});
    expect(nav.visits).toHaveLength(32);
    expect(nav.cursor).toBe(31);
  });
});

describe('source-owned collection navigation',()=>{
  it('distinguishes identical provider IDs on different source routes and restores ownership',()=>{
    let nav=initialMusicNavigation();
    const root=nav.visits[nav.cursor];
    const collection={id:'MPREfixture',type:'album' as const,title:'Album'};
    const first={...root.route,collection,collectionSourceId:'source-one'};
    const second={...root.route,collection,collectionSourceId:'source-two'};
    nav=pushMusicRoute(nav,root,first);
    nav=pushMusicRoute(nav,nav.visits[nav.cursor],second);
    expect(nav.visits[nav.cursor].route).toEqual(second);
    nav=stepMusicRoute(nav,nav.visits[nav.cursor],-1);
    expect(nav.visits[nav.cursor].route).toEqual(first);
    expect(pushMusicRoute(nav,nav.visits[nav.cursor],first)).toBe(nav);
  });
});

const artistId='f1d53e84-e2ac-4cab-9ded-4efb42948aa8';
const releaseId='0e3c9b64-2e37-450e-a14f-85bc8d4a9ea9';
const otherId='f04bb2a8-4595-4727-b3b7-ec1736c3a472';
const credit={name:'AC/DC',artist:{id:artistId,name:'AC/DC'}};
const release={id:releaseId,title:'Back in Black','artist-credit':[credit]};
const lookup={kind:'release-group' as const,title:'Back in Black',artist:'AC/DC'};
const releases=(...rows:unknown[])=>({count:rows.length,offset:0,'release-groups':rows});

describe('MusicBrainz metadata identity',()=>{
  it('uses the exact album title and credited artist, not rank',()=>{
    const wrong={...release,id:otherId,score:100,'artist-credit':[{name:'Not AC/DC',artist:{id:otherId,name:'Another artist'}}]};
    expect(matchMusicBrainz(lookup,releases(wrong,release))).toEqual({kind:'release-group',id:releaseId,title:'Back in Black'});
    expect(matchMusicBrainz({...lookup,artistId:otherId},releases(release))).toBeUndefined();
  });

  it('rejects ambiguous, partial and collaborative results without stronger identity',()=>{
    expect(matchMusicBrainz(lookup,releases(release,{...release,id:otherId}))).toBeUndefined();
    expect(matchMusicBrainz(lookup,{...releases(release),count:13})).toBeUndefined();
    expect(matchMusicBrainz(lookup,{...releases(release),offset:1})).toBeUndefined();
    expect(matchMusicBrainz(lookup,releases({...release,'artist-credit':[credit,{name:'Guest',artist:{id:otherId}}]}))).toBeUndefined();
    expect(matchMusicBrainz(lookup,releases({...release,id:'https://example.test/cover'}))).toBeUndefined();
  });

  it('escapes quoted search text and does not send local paths or links',()=>{
    expect(musicBrainzSearchQuery({...lookup,title:'A "quote"'})).toBe('releasegroup:"A \\"quote\\"" AND artistname:"AC/DC"');
    expect(musicBrainzSearchQuery({...lookup,title:'file:///private/album'})).toBeUndefined();
    expect(musicBrainzSearchQuery({...lookup,artistId:'not-an-id'})).toBeUndefined();
  });

  it('requires the requested ISRC in the matching recording',()=>{
    const track={...lookup,kind:'recording' as const,isrc:'US-ABC-01-12345'};
    expect(musicBrainzSearchQuery(track)).toBe('isrc:USABC0112345');
    const recording={...release,isrcs:['USABC0112345']};
    expect(matchMusicBrainz(track,{count:1,offset:0,recordings:[recording]})?.id).toBe(releaseId);
    expect(matchMusicBrainz(track,{count:1,offset:0,recordings:[{...recording,isrcs:[]}]})).toBeUndefined();
  });
});

describe('MusicBrainz cover edition safety',()=>{
  const group = { kind:'release-group' as const, id:'aa997ea0-2936-40bd-884d-3af8a0e064dc',title:'Random Access Memories' };
  const anniversary = { releaseId:'e65fcfb0-02dc-407c-ab28-8168dafcb999',releaseGroupId:group.id };

  it('only uses group artwork on the group view and never replaces provider artwork',()=>{
    expect(musicBrainzCoverCandidate({hasProviderArtwork:false,view:'release-group',group})).toEqual({
      scope:'release-group',url:'https://coverartarchive.org/release-group/' + group.id + '/front-500',
    });
    expect(musicBrainzCoverCandidate({hasProviderArtwork:false,view:'release',group})).toBeUndefined();
    expect(musicBrainzCoverCandidate({hasProviderArtwork:true,view:'release',group,exactEdition:anniversary})).toBeUndefined();
  });

  it('requests artwork by the verified release ID rather than the parent group',()=>{
    const result = musicBrainzCoverCandidate({hasProviderArtwork:false,view:'release',group,exactEdition:anniversary});
    expect(result).toEqual({scope:'release',url:'https://coverartarchive.org/release/' + anniversary.releaseId + '/front-500'});
    expect(musicBrainzCoverCandidate({hasProviderArtwork:false,view:'release',group,exactEdition:{
      ...anniversary,releaseGroupId:'0e3c9b64-2e37-450e-a14f-85bc8d4a9ea9',
    }})).toBeUndefined();
    expect(musicBrainzCoverCandidate({hasProviderArtwork:false,view:'release-group',group:{...group,kind:'recording'}})).toBeUndefined();
  });
});


describe('scoped MusicBrainz recording credits', () => {
  it('accepts verified roles only against the matched recording and exact credited work', () => {
    const id = '056e4f3e-d505-4dad-8ec1-d04f521cbb56', artistId = 'aa997ea0-2936-40bd-884d-3af8a0e064dc';
    const recording = { kind: 'recording' as const, id, title: 'Track' };
    const production = { artistId, role: 'production', name: 'Production artist' };
    const composer = { artistId, role: 'composer', name: 'Writing artist', work: { id: artistId, title: 'Named work' } };
    expect(musicBrainzRecordingCredits(recording, { id, credits: [production, production, composer] })).toEqual([production, composer]);
    expect(musicBrainzRecordingCredits(recording, { id: artistId, credits: [production] })).toBeUndefined();
    expect(musicBrainzRecordingCredits(recording, { id, credits: [{ ...composer, work: undefined }] })).toBeUndefined();
    expect(musicBrainzRecordingCredits(recording, { id, credits: [{ ...production, role: 'unknown' }] })).toBeUndefined();
    expect(musicBrainzRecordingCredits(recording, { id, credits: [{ ...production, role: 'featured' }] }))
      .toEqual([{ ...production, role: 'featured' }]);
    expect(musicBrainzRecordingCredits(recording, { id, credits: [{ ...production, name: 'https://not-a-credit.invalid' }] })).toBeUndefined();
  });
});


describe('scoped MusicBrainz edition metadata', () => {
  it('only accepts listed editions for the exact group and preserves metadata limits', () => {
    const id = '056e4f3e-d505-4dad-8ec1-d04f521cbb56', releaseId = 'aa997ea0-2936-40bd-884d-3af8a0e064dc';
    const group = { kind: 'release-group' as const, id, title: 'Release group' };
    const edition = { id: releaseId, title: 'An edition', country: 'BE', date: '2003-08', description: 'First pressing' };
    expect(musicBrainzGroupEditions(group, { groupId: id, editions: [edition, edition], limited: true }))
      .toEqual({ editions: [edition], limited: true });
    expect(musicBrainzGroupEditions(group, { groupId: releaseId, editions: [edition], limited: false })).toBeUndefined();
    expect(musicBrainzGroupEditions(group, { groupId: id, editions: Array(26).fill(edition), limited: true })).toBeUndefined();
    expect(musicBrainzGroupEditions(group, { groupId: id, editions: [{ ...edition, id: '../other' }], limited: false })).toBeUndefined();
  });
});


describe('scoped MusicBrainz artist appearances', () => {
  it('refuses another artist or a skipped page and handles the explicit browse limit', () => {
    const id = '056e4f3e-d505-4dad-8ec1-d04f521cbb56', releaseId = 'aa997ea0-2936-40bd-884d-3af8a0e064dc';
    const artist = { kind: 'artist' as const, id, title: 'Artist' };
    const release = { id: releaseId, title: 'Other release', country: 'BE' };
    const page = { artistId: id, offset: 0, releases: [release], next: 12, limited: false };
    expect(musicBrainzArtistAppearances(artist, 0, page)).toEqual({ releases: [release], next: 12, limited: false });
    expect(musicBrainzArtistAppearances(artist, 0, { ...page, artistId: releaseId })).toBeUndefined();
    expect(musicBrainzArtistAppearances(artist, 0, { ...page, next: 24 })).toBeUndefined();
    expect(musicBrainzArtistAppearances(artist, 7, { ...page, offset: 7 })).toBeUndefined();
    expect(musicBrainzArtistAppearances(artist, 120, { ...page, offset: 120, next: null, limited: true }))
      .toEqual({ releases: [release], next: null, limited: true });
  });
});


describe('Eclipse AutoMix queue', () => {
  const seed = { id: 'seed', title: 'AIYOU', artist: 'Eve', isrc: 'JP001' };
  const fresh = { id: 'fresh', title: 'Kaikai Kitan', artist: 'Eve', isrc: 'JP002' };

  it('queues related tracks after explicit requests, with no shuffle loop at the tail', () => {
    const base=queueTracks('eclipse-a',[seed]);
    const picks=eclipseAutoMixTracks(base,0,'eclipse-a',seed.id,[fresh]);
    expect(picks).toEqual([{...fresh,queueSourceId:'eclipse-a',autoMix:true}]);
    expect(eclipseAutoMixNextIndex(base,0,true)).toBe(-1);
    const queue=enqueueTracks([...base,...picks],0,queueTracks('eclipse-b',[{...fresh,id:'explicit'}]),'append');
    expect(queue.map(item=>item.id)).toEqual(['seed','explicit','fresh']);
    expect(eclipseAutoMixNextIndex(queue,0,true)).toBe(1);
    expect(eclipseAutoMixNextIndex(queue,2,true)).toBe(-1);
    expect(withoutUpcomingAutoMix(queue,0).map(item=>item.id)).toEqual(['seed','explicit']);
    expect(withoutUpcomingAutoMix(queue,2)).toEqual(queue);
  });

  it('never repeats the same recording from another Eclipse addon or modifies a stale queue', () => {
    const base=[...queueTracks('eclipse-b',[fresh]),...queueTracks('eclipse-a',[seed])];
    expect(eclipseAutoMixTracks(base,1,'eclipse-a',seed.id,[{...fresh,id:'alternate-id'}])).toEqual([]);
    expect(eclipseAutoMixTracks(base,1,'eclipse-a','old-session',[{...fresh,id:'alternate-id'}])).toEqual([]);
  });
});
