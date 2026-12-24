import { sha256 } from '@noble/hashes/sha2.js';
import { TENRAI_API } from '../tenrai';
import { boundedThemeTitle, browseAnimeThemes, fetchAnimeCatalogueJSON, fetchAnimeThemesByMalId, malThemeArtwork, normalizeAnimeThemeQuery, searchAnimeThemes,
  type AnimeSeason, type AnimeThemedSeries, type AnimeThemePage, type ThemeKind, type ThemeSong } from './anime-themes';

// Tenrai's documented, keyless MAL catalogue replaces the discontinued
// public Jikan service. Only public theme credits and poster links are used.
const BASE=TENRAI_API;
const MAX_PAGE=30;
// Public API responses can take several seconds each. Leave time for one
// search/list plus one batched enrichment inside the UI's 17-second cap.
const MAL_LIST_TIMEOUT_MS=5_500;
const MAL_BATCH_TIMEOUT_MS=5_500;
const MAL_EXACT_TIMEOUT_MS=6_000;
const object=(value:unknown):Record<string,unknown>|undefined=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:undefined;
const exactId=(n:unknown):n is number=>typeof n==='number'&&Number.isSafeInteger(n)&&n>=1&&n<=2147483647;
const boundedSlice=(s:AbortSignal,ms:number)=>AbortSignal.any([s,AbortSignal.timeout(ms)]);
const identity=(kind:ThemeKind,title:string,artist:string)=>{
  const data=sha256(new TextEncoder().encode(JSON.stringify([kind,title.normalize('NFKC').toLowerCase(),artist.normalize('NFKC').toLowerCase()])));
  return (new DataView(data.buffer).getUint32(0)&0x7ffffffe)+1;
};

/** The MAL catalogue carries credited text, not separate song IDs or player rights. */
export function readMalTheme(raw:unknown,kind:ThemeKind):ThemeSong|undefined {
  if(typeof raw!=='string'||raw.length>480||/[\x00-\x1f\x7f]/u.test(raw))return;
  const value=raw.trim().replace(/\s*\((?:eps?\.?|episodes?)\s+[^)]{1,40}\)\s*$/iu,'');
  const match=/^(?:(?:#\s*)?(S?\d{1,3}):\s*)?"([^"]{1,240})"(?:\s+by\s+(.+))?$/iu.exec(value);
  if(!match)return;
  const title=boundedThemeTitle(match[2]);
  const artist=match[3]?boundedThemeTitle(match[3]):'';
  if(!title||artist===undefined)return;
  const number=match[1]?Number(match[1]):null;
  return {id:identity(kind,title,artist),kind,number:number&&number>0?number:null,title,artists:artist?[artist]:[]};
}

export function parseMalThemeSeries(value:unknown,malId:number):AnimeThemedSeries|undefined {
  const row=object(object(value)?.data);
  if(!row||!exactId(malId)||row.mal_id!==malId||row.rating==='Rx - Hentai')return;
  const title=boundedThemeTitle(row.title_english)??boundedThemeTitle(row.title);
  const data=object(row.theme);
  if(!title||!data||!Array.isArray(data.openings)||!Array.isArray(data.endings))return;
  const themes=new Map<number,ThemeSong>();
  for(const [kind,rows] of [['OP',data.openings],['ED',data.endings]] as const){
    for(const text of rows.slice(0,40)){
      const song=readMalTheme(text,kind);
      if(song&&!themes.has(song.id))themes.set(song.id,song);
    }
  }
  const year=typeof row.year==='number'&&Number.isInteger(row.year)&&row.year>=1900&&row.year<=2100?row.year:null;
  const season=(['winter','spring','summer','fall'] as AnimeSeason[]).find(season=>season===row.season)??null;
  const jpg=object(object(row.images)?.jpg);
  const artwork=malThemeArtwork(jpg?.large_image_url)??malThemeArtwork(jpg?.image_url);
  return {id:malId,title,year,season,themes:[...themes.values()],provider:'mal',...(artwork?{artwork}:{})};
}

async function readMalTitles(ids:readonly number[],signal:AbortSignal,request:typeof fetch,deadline:number){
  if(!ids.length)return [];
  if(ids.length>3||!ids.every(exactId)||new Set(ids).size!==ids.length)throw Error('mal-theme-id');
  const url=new URL('anime/'+ids[0]+'/full',BASE);
  url.searchParams.set('sfw','true');
  if(ids.length>1)url.searchParams.set('ids',ids.slice(1).join(','));
  const payload=object(await fetchAnimeCatalogueJSON(url,boundedSlice(signal,deadline),request));
  const primary=object(payload?.data);
  if(primary?.mal_id!==ids[0])throw Error('mal-theme-identity');
  const included=payload?.included;
  if(included!==undefined&&(!Array.isArray(included)||included.length>ids.length-1))throw Error('mal-theme-response');
  const candidates=[primary,...(Array.isArray(included)?included.map(object):[])];
  return ids.flatMap(id=>{
    const matches=candidates.filter(row=>row?.mal_id===id);
    const result=matches.length===1?parseMalThemeSeries({data:matches[0]},id):undefined;
    return result?[result]:[];
  });
}
async function readMalPage(target:URL,page:number,limit:number,signal:AbortSignal,request:typeof fetch,releasedOnly=false):Promise<AnimeThemePage>{
  if(!exactId(page)||page>MAX_PAGE)throw Error('mal-theme-page');
  target.searchParams.set('sfw','true');
  target.searchParams.set('limit',String(limit));
  target.searchParams.set('page',String(page));
  const data=object(await fetchAnimeCatalogueJSON(target,boundedSlice(signal,MAL_LIST_TIMEOUT_MS),request));
  if(!Array.isArray(data?.data)||data.data.length>limit)throw Error('mal-theme-response');
  const rows=data.data.map(object);
  const ids=[...new Set(rows.filter(row=>!releasedOnly||row?.status!=='Not yet aired').map(row=>row?.mal_id).filter(exactId))].slice(0,3);
  const results=await readMalTitles(ids,signal,request,MAL_BATCH_TIMEOUT_MS);
  return {results,page,more:object(data.pagination)?.has_next_page===true&&page<MAX_PAGE,provider:'mal'};
}
async function fallback(primary:(signal:AbortSignal)=>Promise<AnimeThemePage>,secondary:()=>Promise<AnimeThemePage>,signal:AbortSignal){
  try{
    const page=await primary(boundedSlice(signal,3800));
    if(page.results.some(row=>row.themes.length))return page;
    try{return await secondary();}
    catch{signal.throwIfAborted();return page;}
  }catch{signal.throwIfAborted();return secondary();}
}
export function browseAnimeMusicWithFallback(page:number,signal:AbortSignal,request:typeof fetch=fetch,preferMal=false,scope:'catalogue'|'newer'='catalogue'){
  const fromMal=async()=>{
    if(scope==='newer')return readMalPage(new URL('seasons/now',BASE),page,9,signal,request,true);
    const target=new URL('top/anime',BASE);
    target.searchParams.set('filter','bypopularity');
    return readMalPage(target,page,3,signal,request);
  };
  return preferMal?fromMal():fallback(s=>browseAnimeThemes(page,s,request),fromMal,signal);
}
export function lookupAnimeMusicByMalId(id:number,signal:AbortSignal,request:typeof fetch=fetch,preferMal=false){
  const fromMal=async():Promise<AnimeThemePage>=>{
    return {results:await readMalTitles([id],signal,request,MAL_EXACT_TIMEOUT_MS),page:1,more:false,provider:'mal'};
  };
  return preferMal?fromMal():fallback(s=>fetchAnimeThemesByMalId(id,s,request),fromMal,signal);
}
export function searchAnimeMusicWithFallback(title:string,page:number,signal:AbortSignal,request:typeof fetch=fetch,preferMal=false){
  const fromMal=async()=>{
    const q=normalizeAnimeThemeQuery(title);
    if(q.length<2)throw Error('mal-theme-query');
    const target=new URL('anime',BASE);
    target.searchParams.set('q',q);
    return readMalPage(target,page,2,signal,request);
  };
  return preferMal?fromMal():fallback(s=>searchAnimeThemes(title,page,s,request),fromMal,signal);
}

export type ThemeCreditSearch = 'song' | 'artist';

// Keep non-Latin script marks (e.g. Japanese dakuten) intact.
const creditWords = (value: string) => value.normalize('NFKD').toLowerCase()
  .replace(/(\p{Script=Latin})\p{M}+/gu, '$1').normalize('NFC').match(/[\p{L}\p{M}\p{N}]+/gu) ?? [];

/** Search credited songs, not anime titles, and verify each hydrated result.
 * The upstream filter identifies series; only display matching OP/ED rows. */
export async function searchAnimeMusicByCredit(
  query: string, field: ThemeCreditSearch, page: number, signal: AbortSignal, request: typeof fetch = fetch,
): Promise<AnimeThemePage> {
  const q = normalizeAnimeThemeQuery(query);
  const words = creditWords(q);
  if (q.length < 2 || !words.length) throw Error('mal-theme-query');
  const target = new URL('anime', BASE);
  target.searchParams.set(field === 'song' ? 'theme_title' : 'theme_artist', q);
  const result = await readMalPage(target, page, 3, signal, request);
  signal.throwIfAborted();
  return { ...result, results: result.results.flatMap(series => {
    const themes = series.themes.filter(theme => {
      const candidates = new Set(creditWords(field === 'song' ? theme.title : theme.artists.join(' ')));
      return words.every(word => candidates.has(word));
    });
    return themes.length ? [{ ...series, themes }] : [];
  }) };
}
