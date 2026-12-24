import { describe, expect, it, vi } from 'vitest';
// Exercise the real response parser without loading native/Lingui host runtime.
// Any accidental native request from these pure unit tests must fail.
vi.mock('../src/lib/hosts/shell/bridge',()=>({appBridge:()=>undefined,ask:()=>{throw new Error('unexpected native request');}}));
import { rankCatalogueSearch, searchAliasTargets, isWatchSearchSource, selectedWatchSearchSource, watchAddonDisplayName, readWatchSearchSource, writeWatchSearchSource } from '../src/lib/hosts/shell/watch-search';

import { chooseWatchFeatured,watchCountryFromLocales,watchResumePresentation } from '../src/lib/hosts/shell/watch-presentation';

describe('Watch presentation',()=>{
  const candidate=(id:number,mediaType:string,sourceId=1)=>({sourceId,target:sourceId,item:{id:'tt'+id,name:'Title '+id,mediaType,poster:'poster'}});
  it('reserves a real series slide, keeps canonical route, and limits the carousel',()=>{
    const movies=Array.from({length:10},(_,index)=>candidate(index+1,'movie'));
    const series=candidate(22,'series',2);
    const duplicate={...series,sourceId:3,target:3};
    const slides=chooseWatchFeatured([...movies,series,duplicate]);
    expect(slides).toHaveLength(8);
    expect(slides.filter(slide=>slide.kind==='series')).toHaveLength(1);
    expect(slides.find(slide=>slide.kind==='series')?.target).toBe(2);
    expect(slides[0].item.id).toBe('tt1');
    expect(chooseWatchFeatured([{...series,item:{...series.item,poster:undefined}}])).toEqual([]);
  });
  it('uses exact season/episode and clamps progress without inventing duration',()=>{
    const progress={mediaType:'series',itemId:'tt42',videoId:'tt42:2:7',title:'Series',episodeTitle:'Episode',positionMs:45000,durationMs:120000,completed:false};
    expect(watchResumePresentation(progress)).toEqual({numbers:{season:2,episode:7},percent:37.5,remainingMinutes:2});
    expect(watchResumePresentation({...progress,videoId:'opaque',durationMs:0})).toEqual({numbers:undefined,percent:undefined,remainingMinutes:undefined});
    expect(watchResumePresentation({...progress,mediaType:'movie',positionMs:130000})).toEqual({numbers:undefined,percent:100,remainingMinutes:undefined});
  });
  it('never guesses a country from a language alone',()=>{
    expect(watchCountryFromLocales(['fr','nl-BE'])).toBe('BE');
    expect(watchCountryFromLocales(['zh-Hant-TW'])).toBe('TW');
    expect(watchCountryFromLocales(['en','fr'])).toBe('');
  });
});

describe('Per-profile metadata search source',()=>{
  const source={sourceId:103,enabled:true,manifest:{id:'aiometadata',name:'AIOMetadata',version:'4.0.0',resources:['catalog','meta'],catalogs:[{id:'search.series',name:'French series',mediaType:'series',extras:[{name:'search',required:true,options:[],optionsLimit:null}]}],configurable:true,configurationRequired:false,p2p:false,adult:false}};
  it('selects the installed ID and manifest identity, not its name or another copy',()=>{
    const selection={sourceId:103,manifestId:'aiometadata'};
    const second={...source,sourceId:104};
    expect(isWatchSearchSource(source)).toBe(true);
    expect(selectedWatchSearchSource([second,source],selection)).toEqual(source);
    const renamed={...source,manifest:{...source.manifest,name:'My French catalogue'}};
    expect(selectedWatchSearchSource([renamed],selection)).toEqual(renamed);
    const wrapped={...source,sourceId:109,manifest:{...source.manifest,id:'org.aiostreams.configured',name:'Cinema bundle',catalogs:source.manifest.catalogs.map(c=>({...c,id:'instance42.'+c.id}))}};
    expect(isWatchSearchSource(wrapped)).toBe(true);
    expect(isWatchSearchSource({...wrapped,manifest:{...wrapped.manifest,resources:['catalog']}})).toBe(true);
    expect(isWatchSearchSource({...wrapped,manifest:{...wrapped.manifest,resources:['stream']}})).toBe(false);
    expect(selectedWatchSearchSource([wrapped],{sourceId:109,manifestId:wrapped.manifest.id})).toEqual(wrapped);
    expect(selectedWatchSearchSource([second],selection)).toBeUndefined();
    expect(watchAddonDisplayName(source,[source,second])).toBe('AIOMetadata · #103');
    expect(watchAddonDisplayName(second,[second,source])).toBe('AIOMetadata · #104');
    expect(watchAddonDisplayName(renamed,[renamed,second])).toBe('My French catalogue');
    const refreshed={...source,manifest:{...source.manifest,version:'4.1.0',catalogs:source.manifest.catalogs.map(c=>({...c,id:'updated.search.series'}))}};
    expect(selectedWatchSearchSource([second,refreshed],selection)).toEqual(refreshed);
    expect(selectedWatchSearchSource([second,{...refreshed,sourceId:105}],selection)).toBeUndefined();
    expect(selectedWatchSearchSource([{...source,enabled:false}],selection)).toBeUndefined();
    expect(selectedWatchSearchSource([{...source,manifest:{...source.manifest,id:'different'}}],selection)).toBeUndefined();
    expect(isWatchSearchSource({...source,manifest:{...source.manifest,configurationRequired:true}})).toBe(false);
    expect(isWatchSearchSource({...source,manifest:{...source.manifest,catalogs:[]}})).toBe(false);
  });
  it('keeps All sources as the default and choices isolated per profile',()=>{
    const values=new Map<string,string>();vi.stubGlobal('localStorage',{getItem:(key:string)=>values.get(key)??null,setItem:(key:string,value:string)=>values.set(key,value),removeItem:(key:string)=>values.delete(key)});
    try{
      expect(readWatchSearchSource(1)).toBeNull();
      const choice={sourceId:103,manifestId:'aiometadata'};
      writeWatchSearchSource(1,choice);expect(readWatchSearchSource(1)).toEqual(choice);expect(readWatchSearchSource(2)).toBeNull();
      writeWatchSearchSource(1,null);expect(readWatchSearchSource(1)).toBeNull();
    }finally{vi.unstubAllGlobals();}
  });
});
describe('Watch catalogue search',()=>{
  const item=(id:string,name:string,mediaType='movie',imdbId?:string,poster?:string,addonPoster?:string)=>({id,name,mediaType,imdbId,poster,addonPoster});
  const candidate=(sourceId:number,row:ReturnType<typeof item>)=>({sourceId,target:sourceId,item:row});
  it('ranks exact and prefix titles, excluding unrelated matches',()=>{
    const rows=[candidate(1,item('local:1','Another film')),candidate(1,item('tt2','Example film sequel')),candidate(1,item('tt1','Éxample Film'))];
    expect(rankCatalogueSearch(rows,'example film').map(row=>row.item.id)).toEqual(['tt1','tt2']);
  });
  it('retains a public provider title match for alternate title queries without accepting unrelated addon items',()=>{
    const publicResult={...candidate(0,item('mal:42','Example English Name','series')),providerMatch:true};
    const exact=candidate(1,item('tt42','Example alternate name','series'));
    const unrelated=candidate(2,item('local:1','Another anime','series'));
    expect(rankCatalogueSearch([publicResult,unrelated,exact],'Example alternate name').map(row=>row.item.id)).toEqual(['tt42','mal:42']);
  });
  it('keeps an exclusive provider’s people-search and semantic ordering without lexical filtering',()=>{
    const rows=[candidate(103,item('tt1','First provider result')),candidate(103,item('tt2','Related result')),candidate(103,item('tt1','First provider result'))];
    expect(rankCatalogueSearch(rows,'').map(row=>row.item.id)).toEqual(['tt1','tt2']);
    expect(rankCatalogueSearch(rows,'actor name')).toEqual([]);
  });
  it('merges explicit IMDb matches while preserving the canonical provider route and artwork',()=>{
    const addonPoster='http://tsugi-addon-art.localhost/poster/0123456789abcdef0123456789abcdef';
    const rows=[candidate(2,item('tmdb:42','Example','movie','tt42','poster',addonPoster)),candidate(3,item('tt42','Example'))];
    const result=rankCatalogueSearch(rows,'Example');
    expect(result).toHaveLength(1);
    expect(result[0]).toMatchObject({sourceId:3,target:3,item:{id:'tt42',poster:'poster',addonPoster}});
  });
  it('does not merge provider-local IDs or different media types by name',()=>{
    const rows=[candidate(1,item('local:1','Example')),candidate(2,item('local:1','Example')),candidate(1,item('tt42','Example')),candidate(2,item('tt42','Example','series'))];
    expect(rankCatalogueSearch(rows,'Example')).toHaveLength(4);
  });
  it('requests explicit alias resolution only for same-kind overlapping titles',()=>{
    const movie=item('tmdb:movie:42','Family Guy','movie'),series=item('tmdb:tv:42','Family Guy','series');
    const matching=item('tt42','Family Guy','series'),other=item('tt43','Another movie','movie');
    expect(searchAliasTargets([movie,series],[matching,other])).toEqual([series]);
    expect(rankCatalogueSearch([candidate(0,series),candidate(1,matching)],'Family Guy')).toHaveLength(2);
    expect(rankCatalogueSearch([candidate(0,{...series,imdbId:'tt42'}),candidate(1,matching)],'Family Guy')).toHaveLength(1);
  });
  it('keeps raw IMDb identity ahead of conflicting aliases',()=>{
    const rows=[candidate(1,item('tt42','Example','movie','tt99')),candidate(2,item('tt99','Example'))];
    expect(rankCatalogueSearch(rows,'Example')).toHaveLength(2);
  });
});

import { parseTmdbProviderCatalog } from '../src/lib/hosts/shell/stremio';
import { homeCollectionGroups as groups, normalizeWatchHomeLayout,moveWatchHomeSection,toggleWatchHomeSection,toggleWatchHomePin,readWatchHomeLayout,writeWatchHomeLayout } from '../src/lib/hosts/shell/watch-home-layout';
import { parseTmdbPopular } from '../src/lib/hosts/shell/stremio';

it('preserves regional provider customization while migrating older Home layouts',()=>{
  const layout=normalizeWatchHomeLayout({order:['netflix','resume','series'],hidden:['hbo-max','genre-collections'],region:'BE',unpinned:['streaming-services']});
  expect(layout.order).toEqual(['discover-collections','genre-collections','resume','next','streaming-services','series','movie']);
  expect(layout.hidden).toEqual(['genre-collections']);
  expect(layout.unpinned).toEqual(['streaming-services']);
  expect(layout.region).toBe('BE');
  expect(normalizeWatchHomeLayout({region:'US&include_adult=true'}).region).toBeUndefined();
});

describe('Independent Watch Home layout and TMDB feeds',()=>{
  it('defaults to Streaming Services immediately after Continue watching with Next episodes off and repairs invalid saved choices',()=>{
    const initial=normalizeWatchHomeLayout(null);
    expect(initial).toEqual({orderVersion:2,order:['resume','streaming-services','next','discover-collections','genre-collections','movie','series'],hidden:['next'],hero:true,controlsVisible:true});
    const restored=normalizeWatchHomeLayout({order:['series','series','unknown'],hidden:['movie','movie','unknown'],hero:false});
    expect(restored).toEqual({orderVersion:2,order:[...groups,'series','resume','next','movie'],hidden:['movie'],hero:false,controlsVisible:true});
    expect(moveWatchHomeSection(initial,'series',-1).order).toEqual(['resume','streaming-services','next','discover-collections','genre-collections','series','movie']);
    expect(moveWatchHomeSection(initial,'resume',-1)).toBe(initial);
    expect(toggleWatchHomeSection(restored,'movie').hidden).toEqual([]);
    const optedIn=toggleWatchHomeSection(initial,'next');
    expect(optedIn.hidden).toEqual([]);
    expect(normalizeWatchHomeLayout(optedIn)).toEqual(optedIn);
    expect(normalizeWatchHomeLayout({order:['movie','next','resume','series'],hidden:['next'],hero:true})).toEqual({orderVersion:2,order:[...groups,'movie','next','resume','series'],hidden:['next'],hero:true,controlsVisible:true});
    expect(normalizeWatchHomeLayout({order:[],hidden:null,hero:0,controlsVisible:'false'})).toEqual(initial);
  });
  it('does not reorder previously saved layouts or change Next episodes visibility',()=>{
    const oldOrder=[...groups,'resume','next','movie','series'];
    const saved={orderVersion:2,order:oldOrder,hidden:[],hero:true,controlsVisible:true,region:'BE'};
    expect(normalizeWatchHomeLayout(saved)).toEqual(saved);
    expect(normalizeWatchHomeLayout({...saved,hidden:['resume','next']}).hidden).toEqual(['resume','next']);
    expect(normalizeWatchHomeLayout({...saved,hidden:undefined}).hidden).toEqual([]);
    expect(normalizeWatchHomeLayout({hero:false}).hidden).toEqual(['next']);
    expect(normalizeWatchHomeLayout({hidden:[]}).hidden).toEqual([]);
  });
  it('moves each pinned collection through personal and popular rows without repinning or re-sorting',()=>{
    for(const group of groups){
      const initial=normalizeWatchHomeLayout(null);
      let layout=initial;
      while(layout.order.at(-1)!==group)layout=moveWatchHomeSection(layout,group,1);
      expect(layout.order).toEqual([...initial.order.filter(section=>section!==group),group]);
      expect(layout.unpinned).toBeUndefined();
      expect(moveWatchHomeSection(layout,group,1)).toBe(layout);
      expect(normalizeWatchHomeLayout(layout)).toEqual(layout);
      const unpinned=toggleWatchHomePin(layout,group);
      expect(unpinned.unpinned).toEqual([group]);
      expect(normalizeWatchHomeLayout(unpinned).order).toEqual(layout.order);
      expect(toggleWatchHomePin(unpinned,group)).toEqual(layout);
      while(layout.order[0]!==group)layout=moveWatchHomeSection(layout,group,-1);
      expect(layout.order).toEqual([group,...initial.order.filter(section=>section!==group)]);
      expect(normalizeWatchHomeLayout(layout)).toEqual(layout);
    }
  });
  it('migrates the previously rendered pin partition once and keeps profile options',()=>{
    const old={order:['resume','streaming-services','next','series','genre-collections','movie','discover-collections'],
      hidden:['next'],unpinned:['streaming-services'],region:'BE',hero:false,controlsVisible:false};
    const migrated=normalizeWatchHomeLayout(old);
    expect(migrated).toEqual({...old,orderVersion:2,order:['genre-collections','discover-collections','resume','streaming-services','next','series','movie']});
    const moved=moveWatchHomeSection(migrated,'discover-collections',1);
    expect(normalizeWatchHomeLayout(moved).order.slice(0,4))
      .toEqual(['genre-collections','resume','discover-collections','streaming-services']);
  });
  it('persists layouts independently across profile reads and removes only the retired profile',()=>{
    const values=new Map<string,string>();
    vi.stubGlobal('localStorage',{
      getItem:(key:string)=>values.get(key)??null,
      setItem:(key:string,value:string)=>values.set(key,value),
      removeItem:(key:string)=>values.delete(key),
    });
    try{
      const defaults=normalizeWatchHomeLayout(null);
      const changed=toggleWatchHomeSection(moveWatchHomeSection({...defaults,hero:false,controlsVisible:false},'genre-collections',1),'movie');
      writeWatchHomeLayout(1,changed);
      expect(readWatchHomeLayout(1)).toEqual(changed);
      expect(readWatchHomeLayout(2)).toEqual(defaults);
      const other=toggleWatchHomeSection(defaults,'resume');
      writeWatchHomeLayout(2,other);
      expect(readWatchHomeLayout(1)).toEqual(changed);
      expect(readWatchHomeLayout(2)).toEqual(other);
      writeWatchHomeLayout(1,null);
      expect(readWatchHomeLayout(1)).toEqual(defaults);
      expect(readWatchHomeLayout(2)).toEqual(other);
      values.set('tsugi-watch-home-layout-v1:2','invalid JSON');
      expect(readWatchHomeLayout(2)).toEqual(defaults);
      expect(()=>writeWatchHomeLayout(0,changed)).toThrow();
    }finally{vi.unstubAllGlobals();}
  });
  it('keeps genuine TMDB landscape results in provider order, excluding invalid or duplicate items',()=>{
    const movie={id:'tmdb:movie:42',mediaType:'movie',name:'Film',background:'https://image.tmdb.org/t/p/w1280/film.jpg'};
    const series={...movie,id:'tmdb:tv:42',mediaType:'series'};
    const result=parseTmdbPopular({mediaType:'movie',items:[movie,movie,series,{...movie,id:'tmdb:movie:43',background:undefined},{...movie,id:'tmdb:movie:44',background:'https://example.org/private.jpg'},{...movie,id:'tmdb:movie:45',name:'Next'}]},'movie');
    expect(result.map(item=>item.id)).toEqual(['tmdb:movie:42','tmdb:movie:45']);
    expect(()=>parseTmdbPopular({mediaType:'series',items:[movie]},'movie')).toThrow();
    expect(()=>parseTmdbPopular({mediaType:'movie',items:Array(19).fill(movie)},'movie')).toThrow();
  });
});

it('accepts regional catalogue art without treating provider results as streams or aliases',()=>{
  const first={id:'tmdb:movie:42',mediaType:'movie',name:'Film',poster:'https://image.tmdb.org/t/p/w500/title.jpg',imdbId:'tt123'};
  const data={mediaType:'movie',provider:'netflix',region:'BE',items:[first,first,{...first,id:'tmdb:movie:43',poster:'https://example.com/art.jpg'}]};
  const result=parseTmdbProviderCatalog(data,'movie','netflix','BE');
  expect(result).toHaveLength(1);
  expect(result[0].identities).toEqual(['tmdb:movie:42']);
  expect(result[0].imdbId).toBeUndefined();
  expect(()=>parseTmdbProviderCatalog(data,'movie','netflix','US')).toThrow();
  expect(()=>parseTmdbProviderCatalog(data,'movie','hbo-max','BE')).toThrow();
});
