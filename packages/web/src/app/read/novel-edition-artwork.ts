import { fetchSavedNovelCover, novelCatalogueUrl, searchNovelCatalogue, type NovelCatalogueResult } from './light-novel-catalogue';
import { lookupOpenLibraryArtwork } from './series-artwork';
import type { SeriesArtwork, SeriesArtworkIdentity } from './series-artwork';

type Identity={title:string;author?:string;catalogueId?:number};
type Art={url:string;page:string;provider:'mangabaka'|'open-library'};
const normal=(value:string)=>value.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{Z}\s]/gu,'');
const authorKeys=(value:string)=>new Set(value.split(/[,;、]/u).map(normal).filter(Boolean));
const heroSize=(cover:string)=>cover.replace(/^https:\/\/cdn\.mangabaka\.org\/plain\/w240\//u,'https://cdn.mangabaka.org/plain/w960/');

export function matchNovelHeroArtwork(rows:NovelCatalogueResult[], identity:Identity, partial:boolean):Art|undefined {
  const title=normal(identity.title);
  if(!title||partial)return;
  const exact=rows.filter(row=>[row.title,row.alternate].some(name=>normal(name)===title));
  const expected=authorKeys(identity.author??'');
  const corroborated=exact.filter(row=>[...authorKeys(row.author)].some(name=>expected.has(name)));
  const match=corroborated.length===1 ? corroborated[0] : corroborated.length===0&&exact.length===1&&(!expected.size||!exact[0].author) ? exact[0] : undefined;
  if(match?.cover)return {url:heroSize(match.cover),page:novelCatalogueUrl(match.identity),provider:'mangabaka'};
}
const recent=new Map<string,{art?:Art;expires:number}>();
async function lookup(identity:Identity,signal:AbortSignal):Promise<Art|undefined>{
  const key=JSON.stringify([identity.catalogueId??null,normal(identity.title),[...authorKeys(identity.author??'')].sort()]);
  const known=recent.get(key);
  if(known&&known.expires>Date.now())return known.art;
  let art:Art|undefined;
  if(identity.catalogueId){
    const cover=await fetchSavedNovelCover(identity.catalogueId);
    signal.throwIfAborted();
    if(cover)art={url:heroSize(cover),page:novelCatalogueUrl({provider:'mangabaka',id:identity.catalogueId}),provider:'mangabaka'};
  }
  if(!art)try{
    const rows=await searchNovelCatalogue(identity.title,signal);
    art=matchNovelHeroArtwork(rows.results,identity,rows.hasMore);
  }catch{ /* Try the independent catalogue, not a random cover. */ }
  if(!art&&!signal.aborted&&identity.author){
    const row=await lookupOpenLibraryArtwork(identity,signal);
    if(row?.provider==='open-library')art={url:row.url,page:row.page,provider:row.provider};
  }
  signal.throwIfAborted();
  if(recent.size>=64)recent.delete(recent.keys().next().value!);
  recent.set(key,{art,expires:Date.now()+(art?10*60_000:90_000)});
  return art;
}

export function novelEditionArtwork(catalogueId?:number) {
  return async (identity:SeriesArtworkIdentity,signal:AbortSignal):Promise<SeriesArtwork[]>=>{
    const art=await lookup({title:identity.title,author:identity.author??undefined,catalogueId},signal);
    return art?[{...art,kind:'cover'}]:[];
  };
}
