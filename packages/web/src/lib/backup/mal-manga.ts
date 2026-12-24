import { validateMalEntries, mergeMalEntries, type MalEntry } from '../mal-collection';
import { mergeAniListEntries, validateAniListEntries, type AniListEntry } from '../anilist-collection';
import { isReaderIdentity } from '../../app/read/reader-preferences';
import { addDeferredDrafts, mergeDeferredEntries, validateDeferredEntries, validateShelfAssignments, type DeferredManga, type DeferredDraft, type ShelfAssignment } from './deferred-manga';

export type SourceBinding = { mangaId:number; sourceId:string; identity:string };
export type Link = SourceBinding & { malId:number };
export type AniListLink = SourceBinding & { anilistId:number };
export type DeferredLink=SourceBinding & {deferredId:number};
type Extra = { anilistEntries:AniListEntry[]; anilistLinks:AniListLink[]; deferredEntries:DeferredManga[]; deferredLinks:DeferredLink[]; shelves:ShelfAssignment[] };
export type CatalogueCollection = { raw:string|null; entries:MalEntry[]; links:Link[] } & Extra;

const KEY='tsugi-mal-manga-v1';
export const MAL_LIBRARY_CHANGED='tsugi-mal-library-changed';
export function sourceId(value:unknown):value is string{
  if(typeof value!=='string'||!(/^-?[1-9][0-9]{0,18}$/).test(value))return false;
  const n=BigInt(value);
  return n>=-9223372036854775808n&&n<=9223372036854775807n;
}
export function positive(value:unknown):value is number{
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=2147483647;
}
export function sameBinding(a:SourceBinding,b:SourceBinding){
  return a.mangaId===b.mangaId&&a.sourceId===b.sourceId&&a.identity===b.identity;
}
function decodeLinks<K extends 'malId'|'anilistId'|'deferredId'>(value:unknown,key:K,ids:Set<number>):(SourceBinding & Record<K,number>)[]{
  if(!Array.isArray(value)||value.length>ids.size)throw Error('mal-store');
  const linked=new Set<number>(),identities=new Set<string>();
  return value.map((row:unknown)=>{
    if(!row||typeof row!=='object'||Array.isArray(row))throw Error('mal-store');
    const r=row as Record<string,unknown>,id=r[key];
    if(Object.keys(r).length!==4||!positive(id)||!ids.has(id)||linked.has(id)||
      !positive(r.mangaId)||!sourceId(r.sourceId)||!isReaderIdentity(r.identity)||identities.has(r.identity))throw Error('mal-store');
    linked.add(id);identities.add(r.identity);
    return {[key]:id,mangaId:r.mangaId,sourceId:r.sourceId,identity:r.identity} as SourceBinding & Record<K,number>;
  });
}
type CatalogueSnapshot = {version:number;entries:MalEntry[];links:Link[]} & Partial<Extra>;
function catalogueKeys(entries:MalEntry[],extra:Extra){return new Set([...entries.map(row=>'mal:'+row.malId),...extra.anilistEntries.map(row=>'anilist:'+row.anilistId),...extra.deferredEntries.map(row=>'deferred:'+row.id)]);}
function snapshot(entries:MalEntry[],links:Link[],extra:Extra):CatalogueSnapshot{
  const keys=catalogueKeys(entries,extra),shelves=extra.shelves.filter(row=>keys.has(row.key));
  if(extra.deferredEntries.length||shelves.length)return {version:3,entries,links,anilistEntries:extra.anilistEntries,anilistLinks:extra.anilistLinks,deferredEntries:extra.deferredEntries,deferredLinks:extra.deferredLinks,shelves};
  return extra.anilistEntries.length?{version:2,entries,links,anilistEntries:extra.anilistEntries,anilistLinks:extra.anilistLinks}:{version:1,entries,links};
}
export function decode(raw:string|null):CatalogueCollection{
  if(raw===null)return {raw,entries:[],links:[],anilistEntries:[],anilistLinks:[],deferredEntries:[],deferredLinks:[],shelves:[]};
  if(raw.length>3*1024*1024||new TextEncoder().encode(raw).length>3*1024*1024)throw Error('mal-store');
  const data=JSON.parse(raw);
  if(!data||typeof data!=='object'||Array.isArray(data)||!((data.version===1&&Object.keys(data).length===3)||(data.version===2&&Object.keys(data).length===5)||(data.version===3&&Object.keys(data).length===8)))throw Error('mal-store');
  const entries=validateMalEntries(data.entries,'manga'),links=decodeLinks(data.links,'malId',new Set(entries.map(row=>row.malId)));
  const anilistEntries=data.version>=2?validateAniListEntries(data.anilistEntries):[];
  const anilistLinks=data.version>=2?decodeLinks(data.anilistLinks,'anilistId',new Set(anilistEntries.map(row=>row.anilistId))):[];
  // A shared native binding is permitted only for independently verified
  // cross-catalogue IDs. Never merge titles merely because their names agree.
  const malByIdentity=new Map(links.map(link=>[link.identity,link]));
  const aniById=new Map(anilistEntries.map(row=>[row.anilistId,row]));
  for(const link of anilistLinks){
    const mal=malByIdentity.get(link.identity);
    if(mal&&(aniById.get(link.anilistId)?.malId!==mal.malId||!sameBinding(mal,link)))throw Error('mal-store');
  }
  const deferredEntries=data.version===3?validateDeferredEntries(data.deferredEntries):[];
  const deferredLinks=data.version===3?decodeLinks(data.deferredLinks,'deferredId',new Set(deferredEntries.map(row=>row.id))):[];
  const used=new Set([...links,...anilistLinks].map(row=>row.identity));
  if(deferredLinks.some(row=>used.has(row.identity)))throw Error('deferred-binding-conflict');
  const extra={anilistEntries,anilistLinks,deferredEntries,deferredLinks,shelves:[] as ShelfAssignment[]};
  const shelves=data.version===3?validateShelfAssignments(data.shelves,catalogueKeys(entries,extra)):[];
  return {raw,entries,links,...extra,shelves};
}
export function load():CatalogueCollection{return decode(localStorage.getItem(KEY));}
export function safeLoad():CatalogueCollection|null{try{return load();}catch{return null;}}
export function persist(current:CatalogueCollection,entries:MalEntry[],links:Link[],extra:Partial<Extra>=current):CatalogueCollection{
  if(localStorage.getItem(KEY)!==current.raw)throw Error('mal-stale');
  // Do not spread the live collection (which also contains raw and legacy
  // fields) into the serialized v2 payload.
  const next=decode(JSON.stringify(snapshot(entries,links,{anilistEntries:extra.anilistEntries??current.anilistEntries,anilistLinks:extra.anilistLinks??current.anilistLinks,deferredEntries:extra.deferredEntries??current.deferredEntries,deferredLinks:extra.deferredLinks??current.deferredLinks,shelves:extra.shelves??current.shelves})));
  if(next.raw===null)throw Error('mal-store');
  localStorage.setItem(KEY,next.raw);
  if(localStorage.getItem(KEY)!==next.raw)throw Error('mal-store');
  if(typeof window!=='undefined')window.dispatchEvent(new Event(MAL_LIBRARY_CHANGED));
  return next;
}
export function captureMalManga() {
  const current=load();
  return snapshot(current.entries,current.links,current);
}

export function reviewMalManga(payload:string) {
  const incoming=decode(payload),current=load();
  const entries=mergeMalEntries(current.entries,incoming.entries,'manga');
  const anilistEntries=mergeAniListEntries(current.anilistEntries,incoming.anilistEntries);
  const links=[...current.links],anilistLinks=[...current.anilistLinks],deferredLinks=[...current.deferredLinks];
  const {entries:deferredEntries,remap}=mergeDeferredEntries(current.deferredEntries,incoming.deferredEntries);
  const deferredIdentities=new Set(deferredLinks.map(row=>row.identity));
  const aniById=new Map(anilistEntries.map(row=>[row.anilistId,row]));
  const malByIdentity=new Map(links.map(link=>[link.identity,link]));
  const aniByIdentity=new Map(anilistLinks.map(link=>[link.identity,link]));
  const malAssigned=new Set(links.map(link=>link.malId)),aniAssigned=new Set(anilistLinks.map(link=>link.anilistId));
  for(const link of incoming.links){
    const ani=aniByIdentity.get(link.identity);
    if(malAssigned.has(link.malId)||malByIdentity.has(link.identity)||deferredIdentities.has(link.identity)||
      (ani&&(aniById.get(ani.anilistId)?.malId!==link.malId||!sameBinding(ani,link))))continue;
    links.push(link);malAssigned.add(link.malId);malByIdentity.set(link.identity,link);
  }
  for(const link of incoming.anilistLinks){
    const mal=malByIdentity.get(link.identity);
    if(aniAssigned.has(link.anilistId)||aniByIdentity.has(link.identity)||deferredIdentities.has(link.identity)||
      (mal&&(aniById.get(link.anilistId)?.malId!==mal.malId||!sameBinding(mal,link))))continue;
    anilistLinks.push(link);aniAssigned.add(link.anilistId);aniByIdentity.set(link.identity,link);
  }
  const deferredIds=new Set(deferredLinks.map(row=>row.deferredId));
  for(const row of incoming.deferredLinks){
    const deferredId=remap.get(row.deferredId)!;
    if(deferredIds.has(deferredId)||deferredIdentities.has(row.identity)||malByIdentity.has(row.identity)||aniByIdentity.has(row.identity))continue;
    deferredLinks.push({...row,deferredId});deferredIds.add(deferredId);deferredIdentities.add(row.identity);
  }
  const shelves=new Map(current.shelves.map(row=>[row.key,row.names]));
  for(const row of incoming.shelves){
    const key=row.key.startsWith('deferred:')?'deferred:'+remap.get(Number(row.key.slice(9))):row.key;
    shelves.set(key,[...new Set([...(shelves.get(key)??[]),...row.names])]);
  }
  const extra={anilistEntries,anilistLinks,deferredEntries,deferredLinks,shelves:[...shelves].map(([key,names])=>({key,names}))};
  decode(JSON.stringify(snapshot(entries,links,extra)));
  return {current,entries,links,extra,deferredRemap:remap,added:entries.length-current.entries.length+anilistEntries.length-current.anilistEntries.length+deferredEntries.length-current.deferredEntries.length,
    assigned:links.length-current.links.length+anilistLinks.length-current.anilistLinks.length+deferredLinks.length-current.deferredLinks.length};
}

/** Preview must be based on the same collection revision that is committed. */
export function reviewDeferredImport(drafts:readonly DeferredDraft[]){
  const current=load(),result=addDeferredDrafts(current.deferredEntries,drafts);
  // Validate the full byte limit before showing a confirmable preview.
  decode(JSON.stringify(snapshot(current.entries,current.links,{...current,deferredEntries:result.entries})));
  return {current,...result};
}
export function applyDeferredImport(review:ReturnType<typeof reviewDeferredImport>){
  return persist(review.current,review.current.entries,review.current.links,{deferredEntries:review.entries});
}
export function saveImportedShelves(keys:readonly string[],names:string[]){
  const current=load(),allowed=catalogueKeys(current.entries,current);
  if(!keys.length||keys.some(key=>!allowed.has(key)))throw Error('shelf-stale');
  const shelves=current.shelves.filter(row=>!keys.includes(row.key));
  shelves.push(...keys.map(key=>({key,names})));
  return persist(current,current.entries,current.links,{shelves});
}
export function renameImportedShelf(before:string,after?:string){
  const current=load();
  const shelves=current.shelves.map(row=>({...row,names:[...new Set(row.names.flatMap(name=>name===before?(after?[after]:[]):[name]))]}));
  // Backup category names are preserved as provenance. Explicit overrides
  // supersede them when a local category is renamed or deleted.
  for(const row of current.deferredEntries){
    const key='deferred:'+row.id;
    if(!row.backup||shelves.some(item=>item.key===key)||!row.backup.categories.includes(before))continue;
    shelves.push({key,names:[...new Set(row.backup.categories.flatMap(name=>name===before?(after?[after]:[]):[name]).filter(name=>name.toLowerCase()!=='default'))]});
  }
  if(JSON.stringify(shelves)!==JSON.stringify(current.shelves))persist(current,current.entries,current.links,{shelves});
}
