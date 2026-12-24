import { TENRAI_API } from '../../lib/tenrai';

/** On-demand, title-specific public artwork. Never use popularity-ranked or
 * random images for a series. No extension URLs, credentials or reading activity
 * leave the app. A small session cache avoids repeat requests on chapter return. */
export type SeriesArtworkIdentity={title:string;author?:string|null;artist?:string|null};
export type SeriesArtworkProvider='mangabaka'|'anilist'|'kitsu'|'mal'|'open-library';
export type SeriesArtwork={url:string;kind:'banner'|'cover';provider:SeriesArtworkProvider;page:string};
type Candidate={id:string;anilistId?:string;kitsuId?:string;malId?:string;titles:string[];creators:string[];art:SeriesArtwork[];description?:string};
export type ImportedMangaMetadata={cover?:string;description?:string;author?:string;aliases?:string[]};
const object=(value:unknown):Record<string,unknown>=>value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
const array=(value:unknown):unknown[]=>Array.isArray(value)?value:[];
const strings=(value:unknown[]):string[]=>value.filter((v):v is string=>typeof v==='string'&&v.length<=300&&!!v.trim());
const normalize=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
const creatorKey=(value:string)=>value.normalize('NFKC').toLowerCase().split(/[\p{P}\p{Z}\s]+/u).filter(Boolean).sort().join(' ');
function creatorsFor(title:SeriesArtworkIdentity){
  const values=strings([title.author,title.artist]);
  return new Set(values.flatMap(value=>[value,...value.split(/[,;\/&、]+/u)]).map(creatorKey).filter(Boolean));
}
function identityMatch(items:Candidate[],title:SeriesArtworkIdentity,requireCreator=false):Candidate|undefined{
  const term=normalize(title.title);
  if(!term)return;
  const exact=new Map(items.filter(item=>item.titles.some(name=>normalize(name)===term)).map(item=>[item.id,item]));
  const matches=[...exact.values()];
  const expected=creatorsFor(title);
  const agrees=(item:Candidate)=>item.creators.some(name=>expected.has(creatorKey(name)));
  const corroborated=matches.filter(agrees);
  if(corroborated.length===1)return corroborated[0];
  if(requireCreator||corroborated.length>1||matches.length!==1)return;
  // A unique exact official name/alias is sufficient when a database has no
  // author credits. Contradictory known credits must not select another work.
  const only=matches[0];
  if(expected.size&&only.creators.length&&!agrees(only))return;
  return only;
}
function numericId(value:unknown):string|undefined{
  return (typeof value==='number'||typeof value==='string')&&/^[1-9]\d{0,10}$/.test(String(value))?String(value):undefined;
}
function image(value:unknown,provider:SeriesArtworkProvider):string|undefined{
  if(typeof value!=='string'||value.length>2048)return;
  try{
    const u=new URL(value);
    if(u.protocol!=='https:'||u.port||u.username||u.password||u.hash)return;
    if(provider==='mangabaka'){
      // MangaBaka's UUID-based originals may omit the filename extension.
      const original=/^\/(?:[a-f0-9]\/){8}(?:[a-f0-9]{4}\/){3}[a-f0-9]{12}(?:\.(?:jpe?g|png|webp))?$/i;
      return u.hostname==='images.mangabaka.dev'&&!u.search&&original.test(u.pathname)?u.href:undefined;
    }
    if(!/\.(?:jpe?g|png|webp)$/i.test(u.pathname))return;
    if(provider==='anilist'&&['s4.anilist.co','s3.anilist.co','img.anilist.co'].includes(u.hostname)&&/^\/file\/anilistcdn\/media\/manga\//.test(u.pathname))return u.href;
    if(provider==='kitsu'&&['media.kitsu.io','media.kitsu.app'].includes(u.hostname)&&/^\/manga\/(?:cover_images|poster_images)\//.test(u.pathname))return u.href;
    if(provider==='mal'&&u.hostname==='cdn.myanimelist.net'&&u.pathname.startsWith('/images/manga/'))return u.href;
    if(provider==='open-library'&&u.hostname==='covers.openlibrary.org'&&/^\/b\/id\/[1-9]\d{0,10}-L\.jpg$/.test(u.pathname))return u.href;
  }catch{return;}
}
function art(provider:SeriesArtworkProvider,page:string,kind:SeriesArtwork['kind'],values:unknown[]):SeriesArtwork[]{
  const url=values.map(value=>image(value,provider)).find(Boolean);
  return url?[{url,provider,page,kind}]:[];
}
function candidates(value:unknown,provider:SeriesArtworkProvider):Candidate[]{
  if(provider==='mangabaka'){
    return array(object(value).data).slice(0,25).flatMap(raw=>{
      const row=object(raw),id=numericId(row.id);
      if(!id||row.state!=='active'||row.content_rating!=='safe'||!['manga','manhwa','manhua','oel'].includes(String(row.type)))return [];
      const aliases=Object.values(object(row.secondary_titles)).flatMap(group=>array(group).map(item=>object(item).title));
      const source=object(row.source);
      const page='https://mangabaka.org/'+row.type+'/'+id;
      return [{id,anilistId:numericId(object(source.anilist).id),
        kitsuId:numericId(object(source.kitsu).id),malId:numericId(object(source.my_anime_list).id),
        titles:strings([row.title,row.native_title,row.romanized_title,...aliases]),
        creators:strings([...array(row.authors),...array(row.artists)]),
        art:art(provider,page,'cover',[object(object(row.cover).raw).url])}];
    });
  }
  if(provider==='anilist'){
    return array(object(object(object(value).data).Page).media).slice(0,20).flatMap(raw=>{
      const m=object(raw),id=numericId(m.id);
      if(!id||m.type!=='MANGA'||!['MANGA','ONE_SHOT'].includes(String(m.format))||m.isAdult!==false)return [];
      const names=object(m.title),covers=object(m.coverImage);
      const creators=array(object(m.staff).nodes).flatMap(node=>{
        const name=object(object(node).name);
        return strings([name.full,name.native,...array(name.alternative)]);
      });
      const page='https://anilist.co/manga/'+id;
      return [{id,malId:numericId(m.idMal),titles:strings([...Object.values(names),...array(m.synonyms)]),creators,description:typeof m.description==='string'?m.description.slice(0,1600):undefined,
        art:[...art(provider,page,'banner',[m.bannerImage]),...art(provider,page,'cover',[covers.extraLarge,covers.large,covers.medium])]}];
    });
  }
  if(provider==='kitsu'){
    return array(object(value).data).slice(0,20).flatMap(raw=>{
      const m=object(raw),id=numericId(m.id),a=object(m.attributes);
      if(!id||m.type!=='manga'||a.adult!==false||!['G','PG','R'].includes(String(a.ageRating))||['novel','light_novel'].includes(String(a.subtype)))return [];
      const banner=object(a.coverImage),poster=object(a.posterImage);
      const page='https://kitsu.app/manga/'+id;
      return [{id,titles:strings([a.canonicalTitle,...Object.values(object(a.titles)),...array(a.abbreviatedTitles)]),creators:[],
        art:[...art(provider,page,'banner',[banner.original,banner.large,banner.small]),...art(provider,page,'cover',[poster.original,poster.large,poster.medium])]}];
    });
  }
  if(provider==='mal'){
    return array(object(value).data).slice(0,25).flatMap(raw=>{
      const m=object(raw),id=numericId(m.mal_id);
      if(!id||!['Manga','Manhwa','Manhua','One-shot','Doujinshi'].includes(String(m.type)))return [];
      const images=object(m.images),jpg=object(images.jpg),webp=object(images.webp);
      const page='https://myanimelist.net/manga/'+id;
      return [{id,titles:strings([m.title,m.title_english,m.title_japanese,...array(m.title_synonyms),...array(m.titles).map(row=>object(row).title)]),
        creators:strings(array(m.authors).map(row=>object(row).name)),description:typeof m.synopsis==='string'?m.synopsis.slice(0,1600):undefined,
        art:art(provider,page,'cover',[jpg.large_image_url,webp.large_image_url,jpg.image_url,webp.image_url])}];
    });
  }
  return array(object(value).docs).slice(0,20).flatMap(raw=>{
    const m=object(raw),id=typeof m.key==='string'?/^(?:\/works\/)?(OL[1-9]\d*W)$/.exec(m.key)?.[1]:undefined;
    const cover=numericId(m.cover_i);
    if(!id)return [];
    return [{id,titles:strings([m.title]),creators:strings(array(m.author_name)),
      art:cover?art(provider,'https://openlibrary.org/works/'+id,'cover',['https://covers.openlibrary.org/b/id/'+cover+'-L.jpg?default=false']):[]}];
  });
}
export function selectSeriesArtwork(value:unknown,provider:SeriesArtworkProvider,title:SeriesArtworkIdentity):SeriesArtwork[]{
  return identityMatch(candidates(value,provider),title,provider==='open-library')?.art??[];
}
const ANILIST_FIELDS='id idMal type format isAdult description(asHtml:false) title{romaji english native userPreferred} synonyms bannerImage coverImage{extraLarge large medium} staff(perPage:12){nodes{name{full native alternative}}}';
const cache=new Map<string,{art:SeriesArtwork[];expires:number}>();
const lastRequest=new Map<SeriesArtworkProvider,number>();
const retryAfter=new Map<SeriesArtworkProvider,number>();
async function pause(ms:number,signal:AbortSignal){
  if(ms<=0)return;
  await new Promise<void>((resolve,reject)=>{
    const abort=()=>{clearTimeout(timer);reject(signal.reason);};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},ms);
    signal.addEventListener('abort',abort,{once:true});
    if(signal.aborted)abort();
  });
}
async function reserveRequest(provider:SeriesArtworkProvider,signal:AbortSignal){
  // Share the provider clock across single-title, backdrop and batch requests.
  // AniList can temporarily limit clients to 30 requests per minute.
  const interval=provider==='anilist'?2100:1250;
  for(;;){
    signal.throwIfAborted();
    const now=Date.now();
    if((retryAfter.get(provider)??0)>now)return false;
    const last=lastRequest.get(provider);
    if(last===undefined||last+interval<=now){lastRequest.set(provider,now);return true;}
    await pause(last+interval-now,signal);
  }
}
async function request(provider:SeriesArtworkProvider,identity:SeriesArtworkIdentity,signal:AbortSignal,confirmedId?:string):Promise<Candidate|undefined>{
  try{
    if(!await reserveRequest(provider,signal))return;
    let url:URL,init:RequestInit={credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(4500)])};
    if(provider==='mangabaka'){
      url=new URL('https://api.mangabaka.org/v1/series/search');
      url.searchParams.set('q',identity.title.trim());
    }else if(provider==='anilist'){
      url=new URL('https://graphql.anilist.co');
      const filter=confirmedId?'id:$id':'search:$search';
      const variable=confirmedId?'$id:Int!':'$search:String!';
      const query=`query(${variable}){Page(page:1,perPage:20){media(${filter},type:MANGA,isAdult:false){${ANILIST_FIELDS}}}}`;
      const variables=confirmedId?{id:Number(confirmedId)}:{search:identity.title.trim()};
      init={...init,method:'POST',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({query,variables})};
    }else if(provider==='kitsu'){
      url=new URL('https://kitsu.io/api/edge/manga'+(confirmedId?'/'+confirmedId:''));
      if(!confirmedId){url.searchParams.set('filter[text]',identity.title.trim());url.searchParams.set('page[limit]','20');}
      init.headers={Accept:'application/vnd.api+json'};
    }else if(provider==='mal'){
      url=new URL('manga'+(confirmedId?'/'+confirmedId:''),TENRAI_API);
      url.searchParams.set('sfw','true');
      if(!confirmedId){url.searchParams.set('q',identity.title.trim());url.searchParams.set('limit','25');}
      init={...init,redirect:'error',headers:{Accept:'application/json'}};
    }else{
      url=new URL('https://openlibrary.org/search.json');url.searchParams.set('title',identity.title.trim());url.searchParams.set('fields','key,title,author_name,cover_i');url.searchParams.set('limit','20');
    }
    const response=await fetch(url,init);
    if(response.status===429){retryAfter.set(provider,Date.now()+60_000);return;}
    if(!response.ok)return;
    if(Number(response.headers.get('content-length')??0)>1024*1024)return;
    const raw=await response.text();
    signal.throwIfAborted();
    if(raw.length>1024*1024)return;
    const payload=JSON.parse(raw);
    // Unseen pages can contain another work with the same translated name.
    if(provider==='mangabaka'&&object(object(payload).pagination).next)return;
    // Exact Kitsu/MAL endpoints return a single resource, not a search array.
    // Keep the direct MAL lookup fail-closed on maturity even with the API's safe filter.
    const direct=confirmedId&&(provider==='kitsu'||provider==='mal');
    const row=object(object(payload).data);
    if(direct&&provider==='mal'&&(!Array.isArray(row.explicit_genres)||row.explicit_genres.length))return;
    const items=candidates(direct?{data:[row]}:payload,provider);
    return confirmedId?items.find(item=>item.id===confirmedId):identityMatch(items,identity,provider==='open-library');
  }catch{return;}
}
/** Novels may use verified book metadata, not manga editions of the same name. */
export async function lookupOpenLibraryArtwork(identity:SeriesArtworkIdentity,signal:AbortSignal){
  if(!identity.title.trim()||identity.title.length>220||!creatorsFor(identity).size||signal.aborted)return;
  return (await request('open-library',identity,signal))?.art[0];
}
export async function lookupLibraryCover(identity:SeriesArtworkIdentity,signal:AbortSignal){
  const match=await request('mangabaka',identity,signal);
  if(match?.art.length)return match.art[0].url;
  if(signal.aborted)return;
  return (await request('mal',identity,signal,match?.malId))?.art[0]?.url;
}
function importedMetadata(items:readonly (Candidate|undefined)[]):ImportedMangaMetadata|undefined{
  const verified=items.filter((row):row is Candidate=>!!row);
  const cover=verified.flatMap(row=>row.art).find(row=>row.kind==='cover')?.url;
  const author=verified.flatMap(row=>row.creators).filter((name,index,all)=>all.indexOf(name)===index).slice(0,2).join(', ').slice(0,200)||undefined;
  const description=verified.find(row=>row.description)?.description;
  const aliases=[...new Set(verified.flatMap(row=>row.titles))].filter(name=>name.length<=200).slice(0,8);
  return cover||author||description||aliases.length?{cover,author,description,aliases}:undefined;
}
const validCatalogueId=(id:number)=>Number.isSafeInteger(id)&&id>0&&id<=2147483647;
const validTitle=(title:string)=>!!title.trim()&&title.length<=200&&!/[\u0000-\u001f\u007f-\u009f]/u.test(title);
const hasCover=(row:Candidate|undefined)=>!!row?.art.some(item=>item.kind==='cover');
export const MAL_COVER_BATCH_SIZE=20;
/** One small batch of exact MAL IDs from visible tiles. No account, reading
 * status, title search, or bulk import data goes to this endpoint. */
export async function lookupMalCoverBatch(ids:readonly number[],signal:AbortSignal):Promise<Map<number,ImportedMangaMetadata>>{
  const result=new Map<number,ImportedMangaMetadata>();
  const validIds=[...new Set(ids.filter(validCatalogueId))].slice(0,MAL_COVER_BATCH_SIZE);
  if(!validIds.length||signal.aborted)return result;
  try{
    if(!await reserveRequest('anilist',signal))return result;
    // eslint-disable-next-line lingui/no-unlocalized-strings -- GraphQL protocol text, never rendered
    const query=`query($ids:[Int!]!,$count:Int!){Page(page:1,perPage:$count){pageInfo{hasNextPage} media(idMal_in:$ids,type:MANGA,isAdult:false){${ANILIST_FIELDS}}}}`;
    const response=await fetch(new URL('https://graphql.anilist.co'),{
      method:'POST',credentials:'omit',referrerPolicy:'no-referrer',
      signal:AbortSignal.any([signal,AbortSignal.timeout(3000)]),
      headers:{'Content-Type':'application/json','Accept':'application/json'},
      body:JSON.stringify({query,variables:{ids:validIds,count:MAL_COVER_BATCH_SIZE}}),
    });
    if(response.status===429){retryAfter.set('anilist',Date.now()+60_000);return result;}
    if(!response.ok||Number(response.headers.get('content-length')??0)>1024*1024)return result;
    const raw=await response.text();
    if(signal.aborted||raw.length>1024*1024)return result;
    const payload=JSON.parse(raw);
    const page=object(object(object(payload).data).Page);
    if(array(object(payload).errors).length||object(page.pageInfo).hasNextPage!==false)return result;
    const accepted=new Set(validIds), rows=new Map<number,Candidate|null>();
    for(const row of candidates(payload,'anilist')){
      const id=Number(row.malId);
      if(!accepted.has(id))continue;
      const earlier=rows.get(id);
      if(earlier===undefined)rows.set(id,row);
      else if(earlier?.id!==row.id)rows.set(id,null);
    }
    for(const [id,row] of rows){
      if(!row||!hasCover(row))continue;
      const item=importedMetadata([row]);
      if(item?.cover)result.set(id,item);
    }
  }catch{/* Single-title catalogue fallback remains available. */}
  return result;
}
/** Known IDs first. Use secondary catalogue records only if they corroborate
 * an explicit cross-reference, never just a matching translated title. */
export async function lookupImportedMangaMetadata(malId:number,title:string,signal:AbortSignal):Promise<ImportedMangaMetadata|undefined>{
  if(!validCatalogueId(malId)||signal.aborted)return;
  const identity={title},id=String(malId);
  const direct=await request('mal',identity,signal,id);
  if(signal.aborted)return;
  if(hasCover(direct))return importedMetadata([direct]);
  const candidate=validTitle(title)?await request('mangabaka',identity,signal):undefined;
  if(signal.aborted)return;
  const linked=candidate?.malId===id?candidate:undefined;
  if(hasCover(linked))return importedMetadata([linked,direct]);
  const ani=linked?.anilistId?await request('anilist',identity,signal,linked.anilistId):undefined;
  if(signal.aborted)return;
  return importedMetadata([direct,linked,ani?.malId&&ani.malId!==id?undefined:ani]);
}
export async function lookupImportedAniListMetadata(anilistId:number,title:string,signal:AbortSignal,knownMalId?:number|null):Promise<ImportedMangaMetadata|undefined>{
  if(!validCatalogueId(anilistId)||signal.aborted)return;
  const identity={title},id=String(anilistId);
  const direct=await request('anilist',identity,signal,id);
  if(signal.aborted)return;
  if(hasCover(direct))return importedMetadata([direct]);
  const candidate=validTitle(title)?await request('mangabaka',identity,signal):undefined;
  if(signal.aborted)return;
  const linked=candidate?.anilistId===id?candidate:undefined;
  if(hasCover(linked))return importedMetadata([linked,direct]);
  const ids=[direct?.malId,linked?.malId,knownMalId&&validCatalogueId(knownMalId)?String(knownMalId):undefined].filter((value):value is string=>!!value);
  const confirmed=ids.length&&new Set(ids).size===1?ids[0]:undefined;
  const mal=confirmed?await request('mal',identity,signal,confirmed):undefined;
  if(signal.aborted)return;
  return importedMetadata([direct,linked,mal]);
}
/** Manual title imports have no catalogue ID. Require an unambiguous exact
 * MangaBaka title/alias before following provider cross-references. */
export async function lookupDeferredMangaMetadata(title:string,signal:AbortSignal):Promise<ImportedMangaMetadata|undefined>{
  if(!validTitle(title)||signal.aborted)return;
  const identity={title},match=await request('mangabaka',identity,signal);
  if(!match||signal.aborted)return;
  if(hasCover(match))return importedMetadata([match]);
  const ani=match.anilistId?await request('anilist',identity,signal,match.anilistId):undefined;
  if(signal.aborted)return;
  if(hasCover(ani))return importedMetadata([ani,match]);
  const mal=match.malId?await request('mal',identity,signal,match.malId):undefined;
  if(signal.aborted)return;
  return importedMetadata([match,ani,mal]);
}
export function trustedLibraryCover(value:unknown){
  return image(value,'mangabaka')??image(value,'mal')??image(value,'anilist');
}
export async function lookupSeriesArtwork(identity:SeriesArtworkIdentity,signal:AbortSignal):Promise<SeriesArtwork[]>{
  const title=identity.title.trim();
  if(!title||title.length>200||signal.aborted||/[\u0000-\u001f\u007f-\u009f]/u.test(title))return [];
  const key=JSON.stringify([normalize(title),[...creatorsFor(identity)].sort()]);
  const known=cache.get(key);
  if(known&&known.expires>Date.now())return known.art;
  const match=await request('mangabaka',identity,signal);
  if(signal.aborted)return [];
  const linked=await request('anilist',identity,signal,match?.anilistId);
  let found=[...(linked?.art??[]),...(match?.art??[])];
  if(signal.aborted)return [];
  // Prefer a genuine landscape from either exact-match database to a crop of
  // a portrait cover. A cover is still title-specific, unlike random artwork.
  if(!found.some(item=>item.kind==='banner')){
    const kitsu=(await request('kitsu',identity,signal,match?.kitsuId))?.art??[];
    if(signal.aborted)return [];
    found=[...kitsu.filter(item=>item.kind==='banner'),...found,...kitsu.filter(item=>item.kind==='cover')];
  }
  if(!found.length)found=(await request('mal',identity,signal,match?.malId))?.art??[];
  if(!found.length&&!signal.aborted&&creatorsFor(identity).size)found=(await request('open-library',identity,signal))?.art??[];
  if(signal.aborted)return [];
  const art=[...new Map(found.map(item=>[item.url,item])).values()].slice(0,4);
  cache.delete(key);cache.set(key,{art,expires:Date.now()+(art.length?15*60_000:60_000)});
  while(cache.size>100)cache.delete(cache.keys().next().value!);
  return art;
}
