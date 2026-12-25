/* eslint-disable lingui/no-unlocalized-strings -- TVmaze protocol fields, fixed errors and URLs. */
import type { CatalogPage } from './stremio';

type Item=CatalogPage['items'][number];
export type SeriesFeed='streaming-today'|'streaming-tomorrow'|'broadcast-us'|'broadcast-gb'|'broadcast-fr'|'broadcast-kr'|'broadcast-jp';
export const seriesCategories=['drama','crime','thriller','comedy','science-fiction','fantasy','romance','action','mystery','documentaries','korean-dramas'] as const;
export type SeriesCategory=typeof seriesCategories[number];
export type TvmazeEpisode={id?:number;name?:string;season?:number;number?:number;airtime?:string;airstamp?:string;runtime?:number;network?:string;timezone?:string};
export type TvmazeScheduleItem=Item&{episode?:TvmazeEpisode};
// A rendering identity only. All playback, queue and tracking use the mapped show ID.
export function tvmazeScheduleKey(item:Pick<TvmazeScheduleItem,'id'|'episode'>):string{
  const ep=item.episode;
  if(!ep)return item.id;
  return JSON.stringify([item.id,ep.id??null,ep.id?null:[ep.season,ep.number,ep.airstamp,ep.name]]);
}
type ShowRow={item:Item;tvmazeId?:number;episode?:TvmazeEpisode;genres:string[];country:string;language:string;kind:string;rating:number;status?:TvmazeStatus};
export type TvmazeStatus='Running'|'Ended'|'To Be Determined'|'In Development';
export type TvmazeGenreInfo={rating:number;status?:TvmazeStatus;genres:string[];country?:string;language?:string};
type CategoryRows=Record<SeriesCategory,Item[]>;
const westernCountries=new Set('US CA GB IE AU NZ AT BE CH DE DK ES FI FR GR IS IT LU NL NO PT SE'.split(' '));
const western=(info?:TvmazeGenreInfo)=>!!info&&info.language?.toLowerCase()!=='korean'&&(info.country?westernCountries.has(info.country):info.language?.toLowerCase()==='english');
function discoveryPriority(item:Item,info:TvmazeGenreInfo|undefined,year:number){
  if(!western(info))return 3;
  const premiered=Number(item.releaseInfo?.slice(0,4));
  if(premiered>=year-3&&premiered<=year)return 0;
  if(info?.status==='Running'||info?.status==='To Be Determined')return 1;
  return 2;
}
function cataloguePriority(item:Item,info:TvmazeGenreInfo|undefined,year:number){
  const priority=discoveryPriority(item,info,year);
  // TVmaze does not expose a popularity rank. Existing audience ratings
  // prevent unrated recent index entries from burying established running
  // shows, while retaining every fresh, unrated title ahead of classics.
  return priority<2?(info&&info.rating>0?priority:2):priority+1;
}
const genreInfo=(row:ShowRow):TvmazeGenreInfo=>({rating:row.rating,status:row.status,genres:row.genres,country:row.country,language:row.language});

/** Default editorial order only: recent rated Western/English-language titles,
 * established active shows, fresh/unrated titles, classics, then other regions.
 * Keep every mapped result and
 * leave explicit sort modes and genre membership to the caller. */
export function orderTvmazeCatalogue(items:readonly Item[],info:Record<string,TvmazeGenreInfo>,now=new Date()):Item[]{
  const year=now.getFullYear();
  return [...items].sort((a,b)=>cataloguePriority(a,info[a.id],year)-cataloguePriority(b,info[b.id],year)
    ||Number(!!b.poster)-Number(!!a.poster)||(info[b.id]?.rating??0)-(info[a.id]?.rating??0)
    ||(b.releaseInfo??'').localeCompare(a.releaseInfo??'')||a.name.localeCompare(b.name));
}

const origin='https://api.tvmaze.com';
const limit=4*1024*1024;
const cache=new Map<string,{expires:number;rows:ShowRow[]}>();
const object=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const clean=(v:unknown,max:number)=>typeof v==='string'&&v.trim()&&v.trim().length<=max&&!/[\x00-\x1f\x7f]/.test(v)?v.trim():undefined;
function poster(v:unknown):string|undefined{
  if(typeof v!=='string'||v.length>512||/[\s\\]/.test(v))return undefined;
  try{
    const u=new URL(v);
    return u.protocol==='https:'&&u.hostname==='static.tvmaze.com'&&!u.port&&!u.username&&!u.password&&!u.hash&&!u.search&&/^\/uploads\/images\/(?:medium|original)_portrait\/[0-9]{1,8}\/[0-9]{1,12}\.(?:jpg|jpeg|png|webp)$/.test(u.pathname)?u.href:undefined;
  }catch{return undefined;}
}
// Provider summaries are bounded inert text, never mounted as HTML.
function plainSummary(value:unknown):string|undefined{
  if(typeof value!=='string'||value.length>16000)return undefined;
  const entities:Record<string,string>={amp:'&',lt:'<',gt:'>',quot:'"',apos:"'",nbsp:' '};
  return value.replace(/<[^>]*>/g,' ').replace(/&(amp|lt|gt|quot|apos|nbsp);/g,(_match,key:string)=>entities[key]).replace(/[\x00-\x1f\x7f\s]+/g,' ').trim().slice(0,1800)||undefined;
}
/** Preserve real external IDs. A TVmaze show or episode number is NOT an
 * addon playback identity. Only shows with an explicit IMDb mapping enter Watch. */
function parseRows(value:unknown, preserveEpisodes=false):ShowRow[]{
  if(!Array.isArray(value)||value.length>10000)throw new Error('tvmaze-response');
  const seen=new Set<string>(),items:ShowRow[]=[];
  for(const entry of value){
    const row=object(entry),show=object(row.show??object(row._embedded).show??row),external=object(show.externals);
    const id=external.imdb,name=clean(show.name,512);
    if(typeof id!=='string'||!/^tt[0-9]{1,12}$/.test(id)||!name)continue;
    // Schedule rows retain mapped anime for the release calendar. Discovery
    // and search remain non-anime catalogues; adult titles are always excluded.
    if(Array.isArray(show.genres)&&show.genres.some(g=>g==='Adult'||(!preserveEpisodes&&g==='Anime')))continue;
    if(show.type!=='Scripted'&&show.type!=='Animation'&&show.type!=='Documentary')continue;
    const images=object(show.image),art=poster(images.original)??poster(images.medium);
    const premiered=typeof show.premiered==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(show.premiered)?show.premiered:undefined;
    const network=object(show.network),channel=object(show.webChannel);
    const country=clean(object(network.country).code??object(channel.country).code,2)??'';
    const scheduling=!!(row.show||object(row._embedded).show);
    // Episode identities and metadata accompany the explicit IMDb-mapped show;
    // index/search rows must not accidentally present a show name as an episode.
    const provider=object(row._embedded).show?channel:network;
    const integer=(value:unknown,min:number,max:number)=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=min&&value<=max?value:undefined;
    const stamp=typeof row.airstamp==='string'&&/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:Z|[+-]\d{2}:\d{2})$/.test(row.airstamp)&&Number.isFinite(Date.parse(row.airstamp))?row.airstamp:undefined;
    const airtime=typeof row.airtime==='string'&&/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(row.airtime)?row.airtime:undefined;
    const episode:TvmazeEpisode|undefined=scheduling?{
      ...(integer(row.id,1,Number.MAX_SAFE_INTEGER)!==undefined?{id:integer(row.id,1,Number.MAX_SAFE_INTEGER)}:{}),name:clean(row.name,256),season:integer(row.season,0,9999),number:integer(row.number,0,99999),airtime,airstamp:stamp,runtime:integer(row.runtime,1,10080),
      network:clean(provider.name,100),timezone:clean(object(provider.country).timezone,100)
    }:undefined;
    const key=preserveEpisodes&&episode?tvmazeScheduleKey({id,episode}):id;
    if(seen.has(key))continue;
    seen.add(key);
    const language=clean(show.language,64)??'';
    const genres=Array.isArray(show.genres)?show.genres.filter((g):g is string=>typeof g==='string'&&g.length<=64):[];
    const score=object(show.rating).average;
    const rating=typeof score==='number'&&Number.isFinite(score)&&score>=0&&score<=10?score:0;
    const status:TvmazeStatus|undefined=show.status==='Running'||show.status==='Ended'||show.status==='To Be Determined'||show.status==='In Development'?show.status:undefined;
    const description=plainSummary(show.summary);
    items.push({item:{id,imdbId:id,mediaType:'series',name,poster:art,releaseInfo:premiered,...(description?{description}:{})},tvmazeId:integer(show.id,1,1_000_000),episode,genres,country,language,kind:show.type,rating,status});
  }
  return items;
}
export function parseTvmaze(value:unknown):Item[]{return parseRows(value).slice(0,40).map(row=>row.item);}

function buildCategories(rows:ShowRow[],now=new Date()):CategoryRows{
  const byId=new Map<string,ShowRow>();
  for(const row of rows){
    const previous=byId.get(row.item.id);
    if(!previous||(!previous.item.poster&&row.item.poster))byId.set(row.item.id,row);
  }
  const ranked=[...byId.values()].sort((a,b)=>Number(!!b.item.poster)-Number(!!a.item.poster)||b.rating-a.rating||String(b.item.releaseInfo??'').localeCompare(String(a.item.releaseInfo??''))||a.item.name.localeCompare(b.item.name));
  // Keep the existing top-rated 40 per genre. Add a bounded current Western
  // reserve (at most eight per genre), so low/no initial ratings do not hide
  // freshly released shows. Explicit genre and all-catalogue filters can still
  // see these additions, without removing the classic sample.
  const year=now.getFullYear();
  const priority=(row:ShowRow)=>discoveryPriority(row.item,genreInfo(row),year);
  const current=ranked.filter(row=>priority(row)<=1).sort((a,b)=>priority(a)-priority(b));
  const category=(matches:(row:ShowRow)=>boolean)=>{
    const base=ranked.filter(matches).slice(0,40);
    const ids=new Set(base.map(row=>row.item.id));
    const extra=current.filter(row=>matches(row)&&!ids.has(row.item.id)).slice(0,8);
    return [...base,...extra].map(row=>row.item);
  };
  const genre=(name:string)=>category(row=>row.genres.includes(name));
  return {
    'korean-dramas':ranked.filter(row=>row.kind==='Scripted'&&(row.country==='KR'||row.language.toLowerCase()==='korean')).slice(0,40).map(row=>row.item),
    drama:genre('Drama'),crime:genre('Crime'),thriller:genre('Thriller'),comedy:genre('Comedy'),
    'science-fiction':genre('Science-Fiction'),fantasy:genre('Fantasy'),romance:genre('Romance'),action:genre('Action'),mystery:genre('Mystery'),
    documentaries:category(row=>row.kind==='Documentary'||row.genres.includes('Documentary'))
  };
}
export function groupTvmazeShows(value:unknown,now=new Date()):CategoryRows{return buildCategories(parseRows(value),now);}

// Display-only diversity: retain all ranked entries and exact genre membership.
// Vary the visible leading covers across adjacent rows, leaving the rest of
// each ranked row and provider schedules untouched.
export function diversifyTvmazeCategories(rows:CategoryRows,info?:Record<string,TvmazeGenreInfo>,now=new Date()):CategoryRows {
  const recent:string[][]=[];
  const result={...rows};
  for(const category of seriesCategories){
    const entries=info&&category!=='korean-dramas'?orderTvmazeCatalogue(rows[category],info,now):rows[category];
    if(!entries.length)continue;
    const seen=new Set(recent.flat());
    const head=entries.slice(0,12);
    const fresh=head.filter(item=>!seen.has(item.id));
    const repeated=head.filter(item=>seen.has(item.id));
    const ordered=[...fresh,...repeated,...entries.slice(12)];
    result[category]=ordered;
    recent.push(ordered.slice(0,6).map(item=>item.id));
    if(recent.length>2)recent.shift();
  }
  return result;
}

export type TvmazeHighlight={kind:'spotlight'|'new'|'late';item:Item};
/** Curate distinct real titles from the bounded provider sample. */
export function tvmazeHighlights(rows:CategoryRows,info:Record<string,TvmazeGenreInfo>,now=new Date()):TvmazeHighlight[]{
  const pool=[...new Map(seriesCategories.flatMap(key=>rows[key]).map(item=>[item.id,item])).values()].filter(item=>!!item.poster);
  const ranked=orderTvmazeCatalogue(pool,info,now);
  const year=now.getFullYear();
  const used=new Set<string>(),result:TvmazeHighlight[]=[];
  const pick=(kind:TvmazeHighlight['kind'],items:Item[])=>{
    const item=items.find(entry=>!used.has(entry.id));
    if(item){used.add(item.id);result.push({kind,item});}
  };
  pick('spotlight',ranked);
  pick('new',[...pool].filter(item=>!!item.releaseInfo).sort((a,b)=>Number(discoveryPriority(b,info[b.id],year)===0)-Number(discoveryPriority(a,info[a.id],year)===0)||(b.releaseInfo??'').localeCompare(a.releaseInfo??'')||a.name.localeCompare(b.name)));
  pick('late',ranked.filter(item=>info[item.id]?.genres.some(genre=>genre==='Mystery'||genre==='Thriller'||genre==='Crime')));
  return result;
}

function localDate(offset:number,now:Date){
  const date=new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset);
  return [date.getFullYear(),String(date.getMonth()+1).padStart(2,'0'),String(date.getDate()).padStart(2,'0')].join('-');
}
export function tvmazeFeedPath(feed:SeriesFeed,now=new Date()){
  const date=localDate(feed==='streaming-tomorrow'?1:0,now);
  const countries:Partial<Record<SeriesFeed,string>>={'broadcast-us':'US','broadcast-gb':'GB','broadcast-fr':'FR','broadcast-kr':'KR','broadcast-jp':'JP'};
  const country=countries[feed];
  if(country)return '/schedule?'+new URLSearchParams({country,date});
  return '/schedule/web?'+new URLSearchParams({date});
}
async function request(path:string,signal:AbortSignal):Promise<ShowRow[]>{
  const response=await fetch(origin+path,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(10000)])});
  if(response.status===404&&path.startsWith('/shows?page='))return [];
  if(!response.ok||!response.body)throw new Error('tvmaze-request');
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let raw='',bytes=0;
  try{
    for(;;){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>limit)throw new Error('tvmaze-response');raw+=decoder.decode(value,{stream:true});}
    raw+=decoder.decode();
    return parseRows(JSON.parse(raw),path.startsWith('/schedule'));
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
async function cachedRows(path:string,signal:AbortSignal,includeAnime=false):Promise<ShowRow[]>{
  const select=(rows:ShowRow[])=>includeAnime?rows:rows.filter(row=>!row.genres.includes('Anime'));
  const hit=cache.get(path);
  if(hit&&hit.expires>Date.now())return select(hit.rows);
  const rows=await request(path,signal);
  if(!signal.aborted){
    if(cache.size>=64)cache.delete(cache.keys().next().value!);
    cache.set(path,{rows,expires:Date.now()+(path.startsWith('/shows?page=')?86400000:600000)});
  }
  return select(rows);
}
export async function loadTvmazeFeed(feed:SeriesFeed,signal:AbortSignal,includeEpisodes=false):Promise<TvmazeScheduleItem[]>{
  const rows=await cachedRows(tvmazeFeedPath(feed),signal,includeEpisodes);
  const seen=new Set<string>();
  const selected=includeEpisodes?rows:rows.filter(({item})=>{
    if(seen.has(item.id))return false;
    seen.add(item.id);
    return true;
  });
  return selected.slice(0,40).map(({item,episode})=>episode?{...item,episode}:item);
}
// Share one bounded sample of the TVmaze show index across every genre shelf.
// The public API pages by show ID, not popularity. Spaced pages include older
// and newer titles without downloading the complete database on app startup.
export async function loadTvmazeCategories(signal:AbortSignal,now=new Date()):Promise<{rows:CategoryRows;info:Record<string,TvmazeGenreInfo>;partial:boolean}>{
  // The earlier sample spent three of eleven requests on Korean schedules
  // and none on Western broadcasts or streaming. Keep the same request budget
  // while sampling real current releases from more than one region.
  const paths=[...(['broadcast-us','broadcast-gb','streaming-today','broadcast-kr'] as const).map(feed=>tvmazeFeedPath(feed,now)),
    ...[0,2,10,30,60,100,160].map(page=>'/shows?page='+page)];
  const rows:ShowRow[]=[];let successes=0,partial=false;
  for(const path of paths){
    if(signal.aborted)throw new Error('tvmaze-aborted');
    // The show index is paged by provider ID, not popularity. Use the highest
    // ID observed in today's real schedule for the newest sampled index page
    // rather than freezing discovery at an increasingly old fixed page.
    const newest=path==='/shows?page=160'?'/shows?page='+Math.max(160,Math.floor(rows.reduce((max,row)=>Math.max(max,row.tvmazeId??0),0)/250)):path;
    try{rows.push(...await cachedRows(newest,signal));successes++;}
    catch{if(signal.aborted)throw new Error('tvmaze-aborted');partial=true;}
  }
  if(!successes)throw new Error('tvmaze-request');
  const categories=buildCategories(rows,now),ids=new Set(Object.values(categories).flatMap(items=>items.map(item=>item.id)));
  const info:Record<string,TvmazeGenreInfo>={};
  for(const row of rows)if(ids.has(row.item.id))info[row.item.id]=genreInfo(row);
  return {rows:categories,info,partial};
}
export async function searchTvmaze(query:string,signal:AbortSignal):Promise<Item[]>{
  const q=query.trim().slice(0,300);
  return q?(await request('/search/shows?'+new URLSearchParams({q}),signal)).slice(0,40).map(row=>row.item):[];
}
