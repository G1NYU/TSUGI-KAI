import { animeScheduleEndpoint,dailyBroadcasts,japanBroadcastDay } from '../src/lib/hosts/shell/anime-schedule';
import { describe, expect, it, vi } from 'vitest';
// The bridge imports Lingui macros; these pure status/identity tests never
// send a native request. Do not load the app renderer into the unit runner.
vi.mock('../src/lib/hosts/shell/bridge',()=>({appBridge:()=>undefined,ask:vi.fn()}));
import { adjacentWatchVideo, mergeAliasMetadata, titleIdentityRoutes, watchVideoRoutes } from '../src/lib/hosts/shell/watch-identities';
import { nearEpisodeEnd, nextEpisodeCandidates, nextEpisodeFromMetadata, nextEpisodeSources } from '../src/lib/hosts/shell/watch-next-episodes';
import { BETTER_POSTERS_PATTERN, POSTERS_PLUS_PATTERN, validatePosterPattern, customPosterUrl, watchPosterSources, watchLandscapeSources } from '../src/lib/watch-poster-pattern';
import type { AddonMetadata, AddonVideo, AddonSource, WatchHistoryEntry } from '../src/lib/hosts/shell/stremio';
import { parseAsianDramaPage, refractState } from '../src/lib/hosts/shell/stremio';
import { parseRefractHistoryId, refractMappedEpisodes, refractPlaybackHint, refractTitleIds } from '../src/lib/hosts/shell/refract-playback-identity';

const video=(id:string,season:number|null,episode:number|null):AddonVideo=>({id,name:id,season,episode});
const metadata=(id:string,mediaType:string,videos:AddonVideo[]):AddonMetadata=>({id,mediaType,name:'Fixture',description:null,videos});
describe('Exact Watch identities',()=>{
  it('uses explicit IMDb aliases and rejects conflicting same-namespace identifiers',()=>{
    const item={id:'tmdb:42',mediaType:'movie',name:'Fixture',imdbId:'tt42',identities:['tt99','tmdb:movie:42','tmdb:99']};
    expect(titleIdentityRoutes(item)).toEqual([{mediaType:'movie',videoId:'tt42'},{mediaType:'movie',videoId:'tmdb:movie:42'}]);
    expect(watchVideoRoutes(item,'tmdb:42',null)).toEqual(titleIdentityRoutes(item));
  });
  it('merges only unique numbered episode routes from verified metadata responses',()=>{
    const base=metadata('tt42','series',[video('tt42:1:1',1,1),video('tt42:1:2',1,2),video('unknown',null,null)]);
    const alt=metadata('tmdb:42','series',[video('custom:one',1,1),video('custom:two',1,2),video('custom:two-b',1,2),video('custom:extra',null,null)]);
    const merged=mergeAliasMetadata(base,alt);
    expect(merged.videos[0].routes).toEqual([{mediaType:'series',videoId:'custom:one'}]);
    expect(merged.videos[1].routes).toBeUndefined();
    expect(merged.videos[2].routes).toBeUndefined();
    expect(watchVideoRoutes({id:base.id,mediaType:base.mediaType,name:base.name},'tt42:1:1',merged)).toEqual([{mediaType:'series',videoId:'custom:one'}]);
  });
  it('does not create series video aliases from a title ID alone',()=>{
    expect(watchVideoRoutes({id:'tmdb:42',mediaType:'series',name:'Fixture',imdbId:'tt42'},'tmdb:42:1:2',null)).toEqual([]);
  });
  it('continues across regular seasons without selecting intervening specials',()=>{
    const rows=[video('s2',2,1),video('s1e2',1,2),video('special',0,1),video('s1e1',1,1),video('extra',null,null)];
    expect(adjacentWatchVideo(rows,'s1e2',1)?.id).toBe('s2');
    expect(adjacentWatchVideo(rows,'s2',-1)?.id).toBe('s1e2');
    expect(adjacentWatchVideo(rows,'special',1)).toBeUndefined();
    expect(adjacentWatchVideo(rows,'extra',1)).toBeUndefined();
    expect(adjacentWatchVideo([...rows,video('s2-copy',2,1)],'s1e2',1)).toBeUndefined();
  });
});

describe('public Watch poster patterns',()=>{
  const film={id:'tt1234567',mediaType:'movie',poster:'https://image.tmdb.org/t/p/w500/film.jpg'};
  it('resolves exact IDs and retains the catalogue fallback',()=>{
    expect(watchPosterSources(film,BETTER_POSTERS_PATTERN)).toEqual(['https://btttr.cc/poster/imdb/poster-default/tt1234567.jpg',film.poster]);
    const plus=new URL(customPosterUrl(POSTERS_PLUS_PATTERN,film)!);
    expect(plus.searchParams.get('imdb_id')).toBe(film.id);
    expect(plus.searchParams.has('tmdb_id')).toBe(false);
    expect(plus.searchParams.get('shape')).toBe('poster');
    expect(customPosterUrl(BETTER_POSTERS_PATTERN,{id:'mal:123',mediaType:'series'})).toBeUndefined();
    expect(watchPosterSources({...film,id:'private-id'},BETTER_POSTERS_PATTERN)).toEqual([film.poster]);
  });
  it('prefers an addon artwork capability by default and retains it as the optional override fallback',()=>{
    const addonPoster='http://tsugi-addon-art.localhost/poster/'+'a'.repeat(32);
    const item={...film,addonPoster};
    expect(watchPosterSources(item)).toEqual([addonPoster,film.poster]);
    expect(watchPosterSources(item,BETTER_POSTERS_PATTERN)).toEqual(['https://btttr.cc/poster/imdb/poster-default/tt1234567.jpg',addonPoster,film.poster]);
    expect(watchPosterSources(item,undefined,'https://image.tmdb.org/t/p/w500/enriched.jpg')).toEqual([addonPoster,film.poster,'https://image.tmdb.org/t/p/w500/enriched.jpg']);
  });
  it('rejects credentials, untrusted origins, static titles and unsupported placeholders',()=>{
    for(const pattern of [BETTER_POSTERS_PATTERN+'?token=secret',BETTER_POSTERS_PATTERN.replace('btttr.cc','evil.example'),BETTER_POSTERS_PATTERN.replace('https:','http:'),BETTER_POSTERS_PATTERN.replace('{imdb_id}','tt123'),POSTERS_PLUS_PATTERN+'&api_key=secret',POSTERS_PLUS_PATTERN.replace('{id}','{password}'),POSTERS_PLUS_PATTERN.replace('postersplus.cc','user@postersplus.cc')])expect(validatePosterPattern(pattern)).toBeUndefined();
    expect(validatePosterPattern(BETTER_POSTERS_PATTERN+'?lang=fr&rs=TM')).toBeDefined();
    const styled=BETTER_POSTERS_PATTERN.replace('/poster/','/poster-rqa/')+'?tag=none&lang=fr&rs=TR';
    expect(customPosterUrl(styled,film)).toBe(styled.replace('{imdb_id}',film.id));
    expect(validatePosterPattern(POSTERS_PLUS_PATTERN+'&textless=false&bdm=7')).toBeDefined();
  });
  it('does not reuse a movie TMDB ID for a series',()=>{
    expect(customPosterUrl('https://postersplus.cc/poster?tmdb_id={tmdb_id}&type={type}',{id:'tmdb:movie:123',mediaType:'series'})).toBeUndefined();
  });
  it('uses the correct card shape without cropping unsupported providers',()=>{
    const landscape='https://image.tmdb.org/t/p/w780/landscape.jpg';
    const cap='http://tsugi-addon-art.localhost/poster/'+'a'.repeat(32);
    expect(watchLandscapeSources(film,BETTER_POSTERS_PATTERN,landscape)).toEqual([landscape]);
    expect(watchLandscapeSources(film,cap,landscape)).toEqual([cap+'/movie/tt1234567/tt1234567/-/-/-/-/landscape',landscape]);
    expect(new URL(watchLandscapeSources(film,POSTERS_PLUS_PATTERN,landscape)[0]).searchParams.get('shape')).toBe('landscape');
    expect(new URL(customPosterUrl('https://postersplus.cc/poster?mal_id={mal_id}&type={type}',{id:'mal:16498',mediaType:'series'})!).searchParams.get('mal_id')).toBe('16498');
  });
});

import {serverWatchIdentity,serverWatchProgress,serverRefractScope} from '../src/lib/playback/server-refract-identity';
describe('Exact AIOStreams server Refract identities',()=>{
  const packed=(kind:number,provider:number,media:number,number:number,season=65535,episode=65535)=>
    'a1'+kind.toString(16)+provider.toString(16)+media.toString(16).padStart(2,'0')+number.toString(16).padStart(12,'0')+season.toString(16).padStart(4,'0')+episode.toString(16).padStart(4,'0')+'000000';
  const movie={Id:packed(1,1,1,1234567),Type:'Movie',Name:'Fixture'};
  const ep={Id:packed(4,2,2,42,1,2),Type:'Episode',Name:'Second',SeriesId:packed(2,2,2,42),SeriesName:'Series',ParentIndexNumber:1,IndexNumber:2};
  it('uses the exact provider numbering and matching packed parent',()=>{
    expect(serverWatchIdentity(movie)?.itemId).toBe('tt1234567');
    expect(serverWatchIdentity({...movie,Id:packed(1,2,1,42)})?.itemId).toBe('tmdb:movie:42');
    expect(serverWatchIdentity(ep)?.videoId).toBe('tmdb:tv:42:1:2');
    expect(serverWatchIdentity({...ep,Id:packed(4,3,2,42,0,2),SeriesId:packed(2,3,2,42),ParentIndexNumber:0})?.videoId).toBe('tvdb:42:0:2');
    for(const [provider,namespace] of [[4,'kitsu'],[5,'mal'],[6,'anilist'],[7,'anidb']] as const){
      const anime={...ep,Id:packed(4,provider,3,42,1,2),SeriesId:packed(2,provider,3,42)};
      expect(serverWatchIdentity(anime)?.videoId).toBe(`${namespace}:42:2`);
      expect(serverWatchIdentity({...anime,ParentIndexNumber:2})).toBeNull();
      expect(serverWatchIdentity({...anime,SeriesId:packed(2,provider,3,43)})).toBeNull();
      expect(serverWatchIdentity({...movie,Id:packed(1,provider,3,42)})?.itemId).toBe(`${namespace}:42`);
    }
    for(const bad of [{...ep,Id:packed(4,8,3,42,1,2),SeriesId:packed(2,8,3,42)},{...ep,IndexNumber:3},{...ep,SeriesId:packed(2,2,2,99)},{...ep,Id:packed(4,4,3,42,1,2)},{...ep,Id:'b2'+'0'.repeat(30)},{...ep,Type:'Series'},{...ep,Id:packed(4,2,2,42,65535,2)},{...movie,Id:packed(1,3,1,42)},{...movie,Id:packed(1,2,1,0)},{...movie,Type:'Trailer'},{...movie,Id:'a1'+'0'.repeat(29)+'1'}])expect(serverWatchIdentity(bad)).toBeNull();
  });
  it('uses the server-issued shared episode ID for a hashed cross-provider episode without guessing',()=>{
    const shared={...ep,Id:'b2'+'0'.repeat(30),aiostreams:{sharedId:packed(4,1,2,1234567,1,2)}};
    expect(serverWatchIdentity(shared)).toMatchObject({itemId:'tt1234567',videoId:'tt1234567:1:2'});
    expect(serverWatchIdentity({...shared,SeriesId:packed(2,8,2,42)})).toMatchObject({itemId:'tt1234567',videoId:'tt1234567:1:2'});
    expect(serverWatchIdentity({...shared,ParentIndexNumber:3,IndexNumber:9})).toMatchObject({itemId:'tt1234567',videoId:'tt1234567:1:2'});
    expect(serverWatchIdentity({...shared,SeriesId:'b2'+'1'.repeat(30)})).toBeNull();
    expect(serverWatchIdentity({...shared,aiostreams:{sharedId:packed(4,8,2,42,1,2)}})).toBeNull();
    expect(serverWatchIdentity({...shared,aiostreams:{sharedId:packed(1,1,1,1234567)}})).toBeNull();
    expect(serverWatchIdentity({...shared,Id:ep.Id})).toMatchObject({itemId:'tmdb:tv:42'});
    expect(serverWatchIdentity({...shared,Id:'opaque'})).toBeNull();
  });
  it('bounds actual progress and only projects completion when told',()=>{
    const identity=serverWatchIdentity(ep)!;
    expect(serverWatchProgress(identity,7200,60000)?.positionMs).toBe(7200);
    expect(serverWatchProgress(identity,59999,60000,true)?.positionMs).toBe(60000);
    expect(serverWatchProgress(identity,70000,60000)?.positionMs).toBe(60000);
    for(const [p,d] of [[NaN,60000],[1000,Infinity],[500,60000],[1000,0],[1000,604800001]])expect(serverWatchProgress(identity,p,d)).toBeNull();
  });
  it('hashes the exact server/account pair without passing its address or user identifier to native storage',async()=>{
    const a=await serverRefractScope('https://fixture.invalid/config','alice');
    expect(a).toMatch(/^[a-f0-9]{64}$/);
    expect(await serverRefractScope('https://fixture.invalid/config','alice')).toBe(a);
    expect(await serverRefractScope('https://fixture.invalid/config','bob')).not.toBe(a);
    expect(await serverRefractScope('https://fixture.invalid/other','alice')).not.toBe(a);
    expect(await serverRefractScope('https://fixture.invalid/config',null)).toBeNull();
  });
});

describe('Compact next-episode home shelf',()=>{
  const entry=(id:string,videoId:string,positionMs:number,updatedAt:number,completed=false,mediaType='series',durationMs=1200000):WatchHistoryEntry=>({
    progress:{itemId:id,mediaType,videoId,title:'Fixture '+id,episodeTitle:'Saved episode',positionMs,durationMs,completed},updatedAt
  });
  const first=entry('tt42','opaque-a',1080000,4);
  const next=video('opaque-b',1,2);
  const data=metadata('tt42','series',[video('opaque-c',2,1),video('opaque-a',1,1),next,video('special',0,1)]);
  it('offers completed episodes or a genuine near-end position without changing completion',()=>{
    expect(nearEpisodeEnd(first.progress)).toBe(true);
    expect(nearEpisodeEnd({...first.progress,positionMs:1020000})).toBe(true);
    expect(nearEpisodeEnd({...first.progress,positionMs:900000})).toBe(false);
    expect(nearEpisodeEnd({...first.progress,positionMs:0,durationMs:0})).toBe(false);
    expect(nearEpisodeEnd({...first.progress,positionMs:Infinity})).toBe(false);
    expect(nearEpisodeEnd({...first.progress,positionMs:1200001})).toBe(false);
    expect(nearEpisodeEnd({...first.progress,completed:true,durationMs:0})).toBe(true);
  });
  it('uses the latest exact title activity; ignores movies, earlier anchors and caps work',()=>{
    const later=entry('tt42','opaque-b',120000,5);
    expect(nextEpisodeCandidates([first,later,entry('tt43','other',1200000,3,true,'movie')])).toEqual([]);
    const series=entry('tt43','other',1200000,7,true);
    expect(nextEpisodeCandidates([first,series,entry('tt42','older',1200000,1,true)])).toEqual([series,first]);
    expect(nextEpisodeCandidates(Array.from({length:20},(_,i)=>entry('tt'+(100+i),'v',1200000,i,true)))).toHaveLength(8);
  });
  it('keeps exact provider episode IDs and starts an unplayed successor at zero',()=>{
    const before=JSON.stringify(first);
    const suggestion=nextEpisodeFromMetadata(first,[first],data);
    expect(suggestion).toMatchObject({entry:{mediaType:'series',itemId:'tt42',videoId:'opaque-b',positionMs:0,durationMs:0,completed:false},season:1,episode:2});
    expect(JSON.stringify(first)).toBe(before);
    const seasonEnd=entry('tt42','opaque-b',1200000,8,true);
    expect(nextEpisodeFromMetadata(seasonEnd,[seasonEnd],data)?.entry.videoId).toBe('opaque-c');
  });
  it('suppresses missing, ambiguous, mismatched and already started or watched successors',()=>{
    expect(nextEpisodeFromMetadata(first,[first],{...data,id:'tt99'})).toBeNull();
    expect(nextEpisodeFromMetadata(first,[first],{...data,videos:[next]})).toBeNull();
    expect(nextEpisodeFromMetadata(first,[first],{...data,videos:[...data.videos,video('duplicate',1,2)]})).toBeNull();
    expect(nextEpisodeFromMetadata(first,[first,entry('tt42','opaque-b',1,1)],data)).toBeNull();
    expect(nextEpisodeFromMetadata(first,[first,entry('tt42','opaque-b',0,1,true)],data)).toBeNull();
    const last=entry('tt42','opaque-c',1200000,9,true);
    expect(nextEpisodeFromMetadata(last,[last],data)).toBeNull();
  });
  it('bounds passive metadata sources, preserves priority and permits a public exact fallback',()=>{
    const source=(sourceId:number,enabled=true,resources=['meta'],adult=false):AddonSource=>({sourceId,enabled,manifest:{id:'fixture.'+sourceId,name:'Fixture',version:'1',resources,catalogs:[],configurable:false,configurationRequired:false,p2p:false,adult}});
    const sources=[source(1,false),source(2,true,['stream']),source(3,true,['meta'],true),source(4),source(5),source(6),source(7),source(8)];
    expect(nextEpisodeSources(sources,'tt42')).toEqual([4,5,6,7,0]);
    expect(nextEpisodeSources(sources,'private-id')).toEqual([4,5,6,7]);
    expect(nextEpisodeSources([],'kitsu:42')).toEqual([0]);
  });
});


describe('Refract failure-stage status',()=>{
  it('accepts explicit mapping and catalogue failure codes, without accepting arbitrary payloads',()=>{
    const status={threshold:null,connected:true,username:'Fixture',enabled:true,pending:0,sent:0,skipped:1,retryAt:0};
    for(const lastError of ['refract-unmatched','refract-identity','refract-anime-mapping','refract-catalogue'])expect(refractState({...status,lastError}).lastError).toBe(lastError);
    expect(()=>refractState({...status,lastError:'invented-error'})).toThrow();
    const recovered=refractState({...status,sent:1,skipped:2,lastError:null,lastSkippedError:'refract-catalogue'});
    expect(recovered.lastError).toBeNull();
    expect(recovered.lastSkippedError).toBe('refract-catalogue');
    expect(refractState({...status,lastError:null}).lastSkippedError).toBeUndefined();
    expect(()=>refractState({...status,lastError:null,lastSkippedError:'invented-error'})).toThrow();
    expect(()=>refractState({...status,lastError:null,skipped:0,lastSkippedError:'refract-catalogue'})).toThrow();
  });
});

describe('RE-Harbor playback RefractHint parity',()=>{
  it('uses the exact selected JoJo S1E2 IMDb alias without changing its local route',()=>{
    const item={id:'tmdb:45790',mediaType:'series',name:"JoJo's Bizarre Adventure",imdbId:'tt2359704'};
    const meta={...metadata(item.id,item.mediaType,[video('tt2359704:1:2',1,2),video('tt2359704:1:3',1,3)]),identities:['tmdb:tv:45790','tt2359704']};
    const playback={itemId:item.id,mediaType:item.mediaType,videoId:meta.videos[0].id,videos:meta.videos,refractTitleIds:refractTitleIds(item,meta)};
    expect(refractPlaybackHint(playback)).toEqual({externalId:'tt2359704',season:1,episode:2});
    expect(playback.itemId).toBe('tmdb:45790');
    expect(playback.videoId).toBe('tt2359704:1:2');
    expect(refractPlaybackHint({...playback,videoId:meta.videos[1].id})).toEqual({externalId:'tt2359704',season:1,episode:3});
    expect(refractPlaybackHint({...playback,refractTitleIds:['tmdb:tv:45790']})).toEqual({externalId:'tmdb:tv:45790',season:1,episode:2});
  });
  it('only carries enrichment aliases that share a verified title identity',()=>{
    const item={id:'tmdb:45790',mediaType:'series',name:'Fixture'};
    expect(refractTitleIds(item,null,{id:'tmdb:tv:45790',imdbId:'tt2359704'})).toEqual(['tmdb:45790','tmdb:tv:45790','tt2359704']);
    expect(refractTitleIds(item,null,{id:'tmdb:tv:99',imdbId:'tt999'})).toEqual(['tmdb:45790']);
  });
  // Adapted from Harbor tests/refract-identity.test.mjs: native anime
  // coordinates are not interchangeable with IMDb season and episode.
  it('requires both explicit mapped coordinates and never guesses a split cour',()=>{
    expect(refractMappedEpisodes([{imdbSeason:2}])).toBeUndefined();
    expect(refractMappedEpisodes([{imdbEpisode:4}])).toBeUndefined();
    expect(refractMappedEpisodes([{imdbSeason:2,imdbEpisode:4}])).toEqual([{season:2,episode:4}]);
    expect(refractMappedEpisodes([{imdbSeason:2,imdbEpisode:4},{}])).toBeUndefined();
    expect(refractMappedEpisodes([{imdbSeason:0,imdbEpisode:2}])).toEqual([{season:0,episode:2}]);
    expect(refractMappedEpisodes([{imdbSeason:1,imdbEpisode:0}])).toBeUndefined();
    const row={...video('kitsu:45619:1',1,1),imdbSeason:2,imdbEpisode:13};
    const playback={mediaType:'series',itemId:'kitsu:45619',videoId:row.id,videos:[row],refractTitleIds:['tt90004']};
    expect(refractPlaybackHint(playback)).toEqual({externalId:'tt90004',season:2,episode:13});
    expect(refractPlaybackHint({...playback,videos:[video(row.id,1,1)]})).toBeUndefined();
    expect(refractPlaybackHint({...playback,videos:[{...row,imdbEpisode:undefined}]})).toBeUndefined();
    expect(refractPlaybackHint({...playback,refractTitleIds:['tt90004','tt90005']})).toBeUndefined();
  });
  it('tracks a canonical selected anime video even when its season entry differs from the browse title',()=>{
    const row=video('tt2359704:1:2',1,2);
    const playback={mediaType:'anime.series',itemId:'mal:14719',videoId:row.id,videos:[row],refractTitleIds:[]};
    expect(refractPlaybackHint(playback)).toEqual({externalId:'tt2359704',season:1,episode:2});
    expect(refractPlaybackHint({...playback,videos:[]})).toBeUndefined();
    expect(refractPlaybackHint({...playback,mediaType:'series',anime:true})).toEqual({externalId:'tt2359704',season:1,episode:2});
    expect(refractPlaybackHint({...playback,mediaType:'series',itemId:'tmdb:45790',videos:[row],refractTitleIds:[]})).toEqual({externalId:'tmdb:tv:45790',season:1,episode:2});
    const entry=video('kitsu:7442:2',1,2);
    expect(refractPlaybackHint({...playback,videoId:entry.id,videos:[entry]})).toBeUndefined();
    expect(refractPlaybackHint({mediaType:'anime.series',itemId:'tmdb:45790',videoId:'opaque:2',videos:[video('opaque:2',1,2)],refractTitleIds:[]})).toBeUndefined();
  });
  it('retains explicit movie identities and refuses incompatible provider types',()=>{
    expect(parseRefractHistoryId('tmdb:movie:42','episode')).toBeNull();
    expect(parseRefractHistoryId('tvdb:42','movie')).toBeNull();
    expect(parseRefractHistoryId('tmdb:42','episode')?.externalId).toBe('tmdb:tv:42');
    expect(refractPlaybackHint({mediaType:'movie',itemId:'mal:12',videoId:'mal:12',videos:[],refractTitleIds:['tt90004']})).toEqual({externalId:'tt90004'});
    expect(refractPlaybackHint({mediaType:'movie',itemId:'mal:12',videoId:'trailer',videos:[],refractTitleIds:['tt90004']})).toBeUndefined();
  });
  it('accepts only a unique selected canonical metadata slot',()=>{
    const row={...video('opaque:2',1,2),routes:[{mediaType:'series',videoId:'tt90004:1:2'}]};
    const playback={mediaType:'series',itemId:'custom:1',videoId:row.id,videos:[row],refractTitleIds:['tt90004']};
    expect(refractPlaybackHint(playback)).toEqual({externalId:'tt90004',season:1,episode:2});
    expect(refractPlaybackHint({...playback,videos:[row,video('duplicate',1,2)]})).toBeUndefined();
    expect(refractPlaybackHint({...playback,refractTitleIds:['tt90005','tt90004']})).toBeUndefined();
  });
});

describe('Anime daily broadcast schedule',()=>{
  it('switches weekday at midnight Japan time, regardless of desktop timezone',()=>{
    expect(japanBroadcastDay(new Date('2026-12-04T14:59:59Z'))).toBe('friday');
    expect(japanBroadcastDay(new Date('2026-12-04T15:00:00Z'))).toBe('saturday');
    expect(animeScheduleEndpoint('saturday',2)).toBe('schedules?filter=saturday&sfw=true&limit=25&page=2');
  });
  it('sorts all pages by broadcast time and rejects duplicates, other days and completed or unknown titles',()=>{
    const row=(id:string,time:string,day='Saturdays',airing=true)=>({id,name:id,airing,broadcast:{day,time,timezone:'Asia/Tokyo'}});
    expect(dailyBroadcasts([row('late','23:00'),row('early','08:00'),row('early','08:00'),row('other','12:00','Fridays'),row('finished','09:00','Saturdays',false),row('invalid','24:00'),{id:'unknown',name:'unknown',airing:true}], 'saturday').map(item=>item.id)).toEqual(['early','late']);
  });
});

import { watchShare,musicShare,mangaShare,bookShare,storyShare,publicShareIdentity,shareDescription } from '../src/lib/discord-share-model';
describe('Discord reviewed media identities',()=>{
  it('preserves the native wire-format media labels and description in every locale',()=>{
    for(const [kind,label] of [
      ['movie','Movie'],['series','Series'],['anime','Anime'],['manga','Manga'],
      ['book','Book'],['music','Music'],['story','Story'],['vault','Vault'],
    ] as const){
      expect(shareDescription({kind,title:'Fixture'})).toBe(label);
      expect(shareDescription({kind,title:'Fixture',subtitle:' Details ',rating:8,comment:' Enjoyed it '}))
        .toBe(label+' · Details\nRating: 8/10\n\nEnjoyed it');
    }
  });
  it('only includes typed catalogue identities',()=>{
    expect(watchShare({id:'tt90001',mediaType:'movie',name:'Fixture'}).catalogue).toEqual({kind:'imdb',id:'tt90001'});
    expect(watchShare({id:'tmdb:tv:42',mediaType:'series',name:'Series'}).catalogue).toEqual({kind:'tmdb-tv',id:'42'});
    expect(watchShare({id:'kitsu:42',mediaType:'anime',name:'Anime'}).kind).toBe('anime');
    expect(watchShare({id:'https://private.example/token',mediaType:'movie',name:'Fixture'}).catalogue).toBeUndefined();
    expect(publicShareIdentity({kind:'imdb',id:'tt90001:1:2'},'series')).toBeUndefined();
    expect(publicShareIdentity({kind:'mal-manga',id:'42'},'movie')).toBeUndefined();
    expect(mangaShare('Manga',{mal:{malId:42}}).catalogue).toEqual({kind:'mal-manga',id:'42'});
    expect(mangaShare('Manga',{anilist:{anilistId:84}}).catalogue).toEqual({kind:'anilist-manga',id:'84'});
    expect(bookShare({title:'Book',authors:['Author'],workId:'OL42W',coverId:123}).catalogue).toEqual({kind:'open-library',id:'OL42W',coverId:123});
  });
  it('does not forward local titles or unverified provider identities',()=>{
    const track={id:'abcdefghijk',title:'Private filename',artist:'Artist'};
    expect(musicShare(track,'unknown').catalogue).toBeUndefined();
    expect(musicShare(track,'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9',true)).toEqual({kind:'music',title:'',subtitle:undefined,catalogue:undefined});
    expect(bookShare(null).title).toBe('');
    expect(musicShare(track,'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9').catalogue).toEqual({kind:'youtube',id:'abcdefghijk'});
    expect(storyShare({id:'abcdefghijk',title:'Story'}).catalogue).toEqual({kind:'youtube',id:'abcdefghijk'});
    expect(storyShare({id:'https://example.test/secret',title:'Story'}).catalogue).toBeUndefined();
    expect(shareDescription({kind:'movie',title:'Fixture',rating:8,comment:'Enjoyed it'})).toBe('Movie\nRating: 8/10\n\nEnjoyed it');
  });
});

describe('Asian Drama catalogue identities',()=>{
  const drama={id:'tmdb:tv:123',mediaType:'series',name:'Shared title',originalName:'原題',originCountry:'HK',originalLanguage:'zh'};
  it('retains exact TV IDs when titles match and does not infer a production region from language',()=>{
    const page=parseAsianDramaPage({originCountry:'HK',page:1,nextPage:2,items:[
      {...drama,imdbId:'tt123',identities:['tt123','tmdb:tv:456']},
      {...drama,id:'tmdb:tv:456',originalLanguage:'ja'},
      {...drama,id:'tmdb:tv:789',originCountry:'TW'},
      {...drama,id:'tmdb:tv:999',originalLanguage:'JPN'},
      {...drama,id:'tmdb:movie:147',mediaType:'movie'},
      drama,
    ]},'HK',1);
    expect(page.nextPage).toBe(2);
    expect(page.items.map(({id,originCountry,originalLanguage,originalName,imdbId,identities})=>({id,originCountry,originalLanguage,originalName,imdbId,identities}))).toEqual([
      {id:'tmdb:tv:123',originCountry:'HK',originalLanguage:'zh',originalName:'原題',imdbId:undefined,identities:['tmdb:tv:123']},
      {id:'tmdb:tv:456',originCountry:'HK',originalLanguage:'ja',originalName:'原題',imdbId:undefined,identities:['tmdb:tv:456']},
    ]);
  });
  it('accepts Indian production independently of language and sanitizes genre IDs',()=>{
    const indian={...drama,originCountry:'IN',originalLanguage:'ta',genreIds:[18,9648,18,'35',-5,100000,null]};
    const page=parseAsianDramaPage({originCountry:'IN',page:1,nextPage:null,items:[indian]},'IN',1);
    expect(page.items[0]).toMatchObject({originCountry:'IN',originalLanguage:'ta',genreIds:[18,9648]});
  });
  it('rejects a reply for another region, mismatched page or out-of-bounds cursor',()=>{
    const valid={originCountry:'HK',page:1,nextPage:2,items:[drama]};
    expect(()=>parseAsianDramaPage({...valid,originCountry:'TW'},'HK',1)).toThrow();
    expect(()=>parseAsianDramaPage({...valid,page:2},'HK',1)).toThrow();
    expect(()=>parseAsianDramaPage({...valid,nextPage:3},'HK',1)).toThrow();
    expect(()=>parseAsianDramaPage({...valid,page:5,nextPage:6},'HK',5)).toThrow();
    expect(()=>parseAsianDramaPage({...valid,items:Array(21).fill(drama)},'HK',1)).toThrow();
    expect(parseAsianDramaPage({...valid,page:5,nextPage:null,items:[]},'HK',5)).toEqual({items:[],nextPage:null});
  });
});
