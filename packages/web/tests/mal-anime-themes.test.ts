import { describe,expect,it,vi } from 'vitest';
import { animeThemeKey,asAnimeThemeCredit,decodeSavedAnimeThemes,encodeSavedAnimeThemes } from '../src/lib/music/anime-themes';
import { browseAnimeMusicWithFallback,lookupAnimeMusicByMalId,parseMalThemeSeries,readMalTheme,searchAnimeMusicWithFallback } from '../src/lib/music/mal-anime-themes';
import { parseAnimeMusicPortable } from '../src/lib/backup/portable-catalogues';

const full=(mal_id=52991)=>({data:{mal_id,title:'Sousou no Frieren',title_english:'Frieren: Beyond Journey’s End',year:2023,season:'fall',rating:'PG-13 - Teens 13 or older',
  images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/anime/1015/138006l.jpg'}},
  theme:{openings:['1: "Yuusha" by YOASOBI (eps 1-16)'],endings:['"Anytime Anywhere" by milet'],}}});
const signal=()=>new AbortController().signal;
const response=(value:unknown)=>new Response(JSON.stringify(value));
const unavailable=()=>new Response('',{status:503});

describe('MyAnimeList theme catalogue fallback',()=>{
  it('only accepts exact MAL identity and structured OP/ED credit strings',()=>{
    const row=parseMalThemeSeries(full(),52991)!;
    expect(row.provider).toBe('mal');
    expect(row.themes.map(({kind,title,number,artists})=>({kind,title,number,artists}))).toEqual([
      {kind:'OP',title:'Yuusha',number:1,artists:['YOASOBI']},{kind:'ED',title:'Anytime Anywhere',number:null,artists:['milet']},
    ]);
    expect(parseMalThemeSeries(full(5114),52991)).toBeUndefined();
    expect(parseMalThemeSeries({data:{...full().data,rating:'Rx - Hentai'}},52991)).toBeUndefined();
    expect(readMalTheme('Unstructured artist: Unknown', 'ED')).toBeUndefined();
    expect(readMalTheme('S1: "bliss" by milet (eps Special Broadcast: 1-4)', 'ED')).toMatchObject({title:'bliss',artists:['milet'],number:null});
  });
  it('loads one popular Tenrai page and batches its exact MAL records if AnimeThemes is unavailable',async()=>{
    const request=vi.fn(async (url:URL)=>{
      if(url.hostname==='api.animethemes.moe')return unavailable();
      expect(url.origin).toBe('https://api.tenrai.org');
      expect(url.searchParams.get('sfw')).toBe('true');
      if(url.pathname==='/v1/top/anime'){
        expect(url.searchParams.get('filter')).toBe('bypopularity');
        expect(url.searchParams.get('limit')).toBe('3');
        return response({data:[52991,5114,16498].map(mal_id=>({mal_id})),pagination:{has_next_page:true}});
      }
      expect(url.pathname).toBe('/v1/anime/52991/full');
      if(url.searchParams.has('ids')){
        expect(url.searchParams.get('ids')).toBe('5114,16498');
        return response({...full(),included:[full(16498).data,full(1).data]});
      }
      return response(full());
    });
    const row=await browseAnimeMusicWithFallback(1,signal(),request as typeof fetch);
    expect(row.provider).toBe('mal');
    expect(row.more).toBe(true);
    expect(row.results.map(item=>item.id)).toEqual([52991,16498]);
    expect(row.results[0].artwork).toBe('https://cdn.myanimelist.net/images/anime/1015/138006l.jpg');
    expect(request.mock.calls.map(([url])=>url.hostname)).toEqual(['api.animethemes.moe','api.tenrai.org','api.tenrai.org']);
    expect((await lookupAnimeMusicByMalId(52991,signal(),request as typeof fetch)).results[0].id).toBe(52991);
    const primary=vi.fn(async ()=>response({anime:[{id:7,name:'Primary',animethemes:[{id:9,type:'OP',song:{title:'Opening'}}]}]}));
    await browseAnimeMusicWithFallback(1,signal(),primary as typeof fetch);
    expect(primary.mock.calls).toHaveLength(1);
  });
  it('sends an explicit title query at most once and hydrates only returned safe IDs',async()=>{
    const request=vi.fn(async (url:URL)=>{
      if(url.hostname==='api.animethemes.moe')return unavailable();
      if(url.pathname==='/v1/anime'){
        expect(url.searchParams.get('q')).toBe('Frieren');expect(url.searchParams.get('sfw')).toBe('true');
        return response({data:[{mal_id:52991}],pagination:{has_next_page:false}});
      }
      return response(full());
    });
    const page=await searchAnimeMusicWithFallback('Frieren',1,signal(),request as typeof fetch);
    expect(page.results[0].title).toMatch(/Frieren/);
    expect(request.mock.calls).toHaveLength(3);
  });
  it('falls back to the current season for newer series, without requesting unlaunched titles',async()=>{
    const request=vi.fn(async (url:URL)=>{
      if(url.hostname==='api.animethemes.moe')return unavailable();
      if(url.pathname==='/v1/seasons/now'){
        expect(url.searchParams.get('page')).toBe('2');
        expect(url.searchParams.get('sfw')).toBe('true');
        return response({data:[{mal_id:1,status:'Not yet aired'},{mal_id:52991,status:'Currently Airing'}],pagination:{has_next_page:false}});
      }
      expect(url.pathname).toBe('/v1/anime/52991/full');
      expect(url.searchParams.has('ids')).toBe(false);
      return response(full());
    });
    const page=await browseAnimeMusicWithFallback(2,signal(),request as typeof fetch,false,'newer');
    expect(page.results.map(row=>row.id)).toEqual([52991]);
    expect(page.more).toBe(false);
    expect(request).toHaveBeenCalledTimes(3);
  });
  it('stays on the same provider when paging, and rejects an incorrect primary batch identity',async()=>{
    const request=vi.fn(async (url:URL)=>{
      expect(url.origin).toBe('https://api.tenrai.org');
      if(url.pathname==='/v1/top/anime'){
        expect(url.searchParams.get('page')).toBe('2');
        return response({data:[{mal_id:52991}],pagination:{has_next_page:true}});
      }
      return response(full(5114));
    });
    await expect(browseAnimeMusicWithFallback(2,signal(),request as typeof fetch,true)).rejects.toThrow('mal-theme-identity');
    expect(request.mock.calls).toHaveLength(2);
  });
  it('keeps provider identity in saved metadata and portable archives without artwork or credentials',()=>{
    const row=parseMalThemeSeries(full(),52991)!;
    const entry={animeId:row.id,anime:row.title,theme:row.themes[0],provider:'mal' as const};
    const sav=decodeSavedAnimeThemes(encodeSavedAnimeThemes([entry,{...entry,provider:undefined}]));
    expect(sav).toHaveLength(2);
    expect(asAnimeThemeCredit(sav[0]).credit).toBe('https://myanimelist.net/anime/52991#theme-songs');
    expect(animeThemeKey(entry.animeId,entry.theme.id)).not.toBe(animeThemeKey(entry.animeId,entry.theme.id,entry.provider));
    const page={format:'tsugi-anime-music-saves',version:1,themes:sav,starterCredits:[]};
    expect(parseAnimeMusicPortable(JSON.stringify(page)).themes[0].provider).toBe('mal');
    expect(()=>parseAnimeMusicPortable(JSON.stringify({...page,themes:[{...entry,provider:'not-supported'}]}))).toThrow();
  });
});
