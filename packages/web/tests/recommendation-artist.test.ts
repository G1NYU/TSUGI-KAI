import { describe, expect, it, vi } from 'vitest';
import { recommendationArtistName, resolveRecommendationArtist, recommendationAlbumName, resolveRecommendationAlbum } from '../src/lib/music/recommendation-artist';
import type { EclipseSearchResults, EclipseTrack } from '../src/lib/music/eclipse';

const track: EclipseTrack = {id:'recording',title:'Playing God',artist:'Polyphia',album:'Remember That You Will Die'};
const artist = (id: string, title = 'Polyphia') => ({ id, title, type: 'artist' as const });
const results = (partial: Partial<EclipseSearchResults> = {}): EclipseSearchResults =>
  ({tracks:[],artists:[],albums:[],playlists:[],...partial});
const signal = () => new AbortController().signal;

describe('artist navigation from music recommendations',()=>{
  it('uses the owner’s unique exact artist without looking elsewhere',async()=>{
    const owner={search:vi.fn(async()=>results({artists:[artist('artist:42'),artist('other','Polyphia Tribute')]}))};
    const fallback={search:vi.fn(async()=>results())};
    expect(await resolveRecommendationArtist(track,owner,fallback,signal())).toEqual({item:artist('artist:42'),metadata:false});
    expect(fallback.search).not.toHaveBeenCalled();
  });
  it('verifies fallback through a recording and the provider’s artist ID',async()=>{
    const owner={search:vi.fn(async()=>results({artists:[artist('first'),artist('second')]}))};
    const match={...track,id:'verified',artistLinks:[{provider:'youtube-music' as const,kind:'artist' as const,id:'UCfixture',title:'Polyphia'}]};
    const fallback={search:vi.fn(async()=>results({tracks:[match],artists:[artist('UCwrong')]}))};
    expect(await resolveRecommendationArtist(track,owner,fallback,signal())).toEqual({item:artist('UCfixture'),metadata:true});
    expect(await resolveRecommendationArtist({...track,album:'Different release'},owner,fallback,signal())).toBeUndefined();
  });
  it('does not open a same-name or uncorroborated fallback page',async()=>{
    const owner={search:vi.fn(async()=>results())};
    const fallback={search:vi.fn(async()=>results({artists:[artist('UCwrong')]}))};
    expect(await resolveRecommendationArtist(track,owner,fallback,signal())).toBeUndefined();
    expect(recommendationArtistName({...track,artist:'https://private.example'})).toBeUndefined();
  });
  it('ignores a response after cancellation without a second provider call',async()=>{
    const controller=new AbortController();
    const owner={search:vi.fn(async()=>{controller.abort();return results({artists:[artist('artist:42')]});})};
    const fallback={search:vi.fn(async()=>results())};
    expect(await resolveRecommendationArtist(track,owner,fallback,controller.signal)).toBeUndefined();
    expect(fallback.search).not.toHaveBeenCalled();
  });
});

describe('album navigation from track metadata', () => {
  const album = (id: string, artistName = track.artist, title = track.album!) =>
    ({id, title, artist: artistName, type: 'album' as const});
  const match = {...track, id: 'verified', albumLink: {
    provider: 'youtube-music' as const, kind: 'album' as const, id: 'MPREfixture', title: track.album!,
  }};

  it('matches exact artist and album names, not the closest title', async () => {
    const owner = {search: vi.fn(async () => results({albums: [
      album('artist:album', 'polyphia', 'Remember  That You Will Die'),
      album('other', 'Another Artist'), album('deluxe', track.artist, track.album + ' Deluxe'),
    ]}))};
    const fallback = {search: vi.fn(async () => results())};
    expect(await resolveRecommendationAlbum(track, owner, fallback, signal())).toEqual({
      item: album('artist:album', 'polyphia', 'Remember  That You Will Die'), metadata: false,
    });
    expect(owner.search).toHaveBeenCalledWith(track.album + ' ' + track.artist, expect.any(AbortSignal), undefined, false, 'albums');
    expect(fallback.search).not.toHaveBeenCalled();
  });

  it('does not navigate on ambiguous owned releases', async () => {
    const owner = {search: vi.fn(async () => results({albums: [album('one'), album('two')]}))};
    const fallback = {search: vi.fn(async () => results({tracks: [match]}))};
    expect(await resolveRecommendationAlbum(track, owner, fallback, signal())).toBeUndefined();
    expect(fallback.search).not.toHaveBeenCalled();
  });

  it('uses a verified album link from the unique recording when owner only has tracks', async () => {
    const owner = {search: vi.fn(async () => results())};
    const fallback = {search: vi.fn(async () => results({tracks: [match], albums: [album('MPREwrong')]}))};
    expect(await resolveRecommendationAlbum(track, owner, fallback, signal())).toEqual({
      item: album('MPREfixture'), metadata: true,
    });
    expect(fallback.search).toHaveBeenCalledWith(track.title + ' ' + track.artist, expect.any(AbortSignal), undefined, false, 'songs');
  });

  it('rejects metadata-only album results, ambiguous tracks, and unverified or mismatched links', async () => {
    const owner = {search: vi.fn(async () => results())};
    for (const tracks of [
      [], [match, {...match, id: 'another'}], [{...match, album: 'Different release'}],
      [{...match, albumLink: {...match.albumLink, title: 'Different release'}}],
      [{...match, albumLink: {...match.albumLink, id: 'unsafe'}}],
      [{...match, artist: 'Other Artist'}],
    ]) {
      const fallback = {search: vi.fn(async () => results({tracks, albums: [album('MPREwrong')]}))};
      expect(await resolveRecommendationAlbum(track, owner, fallback, signal())).toBeUndefined();
    }
  });

  it('rejects unsafe labels before querying and observes cancellation between requests', async () => {
    const controller = new AbortController();
    const owner = {search: vi.fn(async () => {controller.abort(); return results();})};
    const fallback = {search: vi.fn(async () => results({tracks: [match]}))};
    expect(recommendationAlbumName({...track, album: 'https://private.example'})).toBeUndefined();
    expect(await resolveRecommendationAlbum({...track, artist: 'blob:private'}, owner, fallback, signal())).toBeUndefined();
    expect(owner.search).not.toHaveBeenCalled();
    expect(await resolveRecommendationAlbum(track, owner, fallback, controller.signal)).toBeUndefined();
    expect(fallback.search).not.toHaveBeenCalled();
  });

  it('ignores a metadata response received after cancellation', async () => {
    const controller = new AbortController();
    const owner = {search: vi.fn(async () => results())};
    const fallback = {search: vi.fn(async () => {controller.abort(); return results({tracks: [match]});})};
    expect(await resolveRecommendationAlbum(track, owner, fallback, controller.signal)).toBeUndefined();
  });
});
