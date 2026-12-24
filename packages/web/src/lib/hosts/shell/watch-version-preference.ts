/* eslint-disable lingui/no-unlocalized-strings -- Technical format identifiers and local storage keys. */
import type { AddonOption, AddonStreamGroup } from './stremio';
import { isWatchMovie } from './watch-identities';

export const qualities=['4K','1080p','720p','576p','480p'] as const;
export const codecs=['HEVC','AVC','AV1','VP9'] as const;
export const editions=['WEB','BluRay','Remux','DVDRip','HDTV'] as const;
type Quality=(typeof qualities)[number];
type Codec=(typeof codecs)[number];
type Edition=(typeof editions)[number];
export type ContinuityPreference={sourceId:number;quality?:Quality;codec?:Codec;edition?:Edition};
export type PreferredVersion=ContinuityPreference&{quality:Quality};
export type VersionScope={profileId:number;mediaType:string;itemId:string};
type Store=Pick<Storage,'getItem'|'setItem'>;
const validId=(v:unknown):v is number=>typeof v==='number'&&Number.isInteger(v)&&v>0&&v<=0xffffffff;
const known=<T extends string>(list:readonly T[],v:unknown):v is T=>typeof v==='string'&&list.some(x=>x===v);
const labelOf=(row:AddonOption)=>row.name+' '+(row.detail??'');
function only<T>(values:T[]):T|undefined{return values.length===1?values[0]:undefined;}
export function qualityOf(row:AddonOption):Quality|undefined{
  const label=labelOf(row);
  return only(qualities.filter(value=>({
    '4K':/\b(?:4k|uhd|2160p?)\b/i,
    '1080p':/\b(?:1080p?|fhd)\b/i,
    '720p':/\b720p?\b/i,
    '576p':/\b576p?\b/i,
    '480p':/\b480p?\b/i,
  })[value].test(label)));
}
export function codecOf(row:AddonOption):Codec|undefined{
  const label=labelOf(row);
  return only(codecs.filter(value=>({
    HEVC:/\b(?:hevc|h[ .]?265|x265)\b/i,
    AVC:/\b(?:avc|h[ .]?264|x264)\b/i,
    AV1:/\bav1\b/i,VP9:/\bvp9\b/i,
  })[value].test(label)));
}
export function editionOf(row:AddonOption):Edition|undefined{
  const label=labelOf(row);
  // A BluRay remux is a remux, not a competing second edition.
  if(/\bremux\b/i.test(label))return 'Remux';
  return only(editions.filter(value=>({
    WEB:/web[ .-]?(?:dl|rip)|\bweb\b/i,BluRay:/blu[ .-]?ray|bdrip/i,
    Remux:/\bremux\b/i,DVDRip:/\bdvd[ ._-]?rip\b/i,HDTV:/\bhdtv\b/i,
  })[value].test(label)));
}
export function preferredFormat(sourceId:number,row:AddonOption):PreferredVersion|null{
  const quality=qualityOf(row);
  if(!row.supported||!quality||!validId(sourceId))return null;
  const codec=codecOf(row),edition=editionOf(row);
  return {sourceId,quality,...(codec?{codec}:{}),...(edition?{edition}:{})};
}
export function matchesPreferred(pref:ContinuityPreference,sourceId:number,row:AddonOption):boolean{
  return row.supported&&validId(sourceId)&&sourceId===pref.sourceId
    &&(!pref.quality||qualityOf(row)===pref.quality)&&(!pref.codec||codecOf(row)===pref.codec)
    &&(!pref.edition||editionOf(row)===pref.edition);
}
/** A preference is a filter, never a persistent native review capability.
 * Ambiguous matches must be reviewed manually, even with autoplay enabled. */
export function choosePreferredVersion(groups:AddonStreamGroup[],pref:ContinuityPreference){
  const matches=groups.flatMap(group=>group.options?group.options.rows.flatMap((row,index)=>
    matchesPreferred(pref,group.sourceId,row)?[{result:group.options!,index}]:[]):[]);
  return only(matches);
}
/** Manual Next may use a nearby version, but never changes provider or resolution.
 * Do not turn missing labels or a tie into an automatic selection. */
export function chooseDirectNextVersion(groups:AddonStreamGroup[],preference:ContinuityPreference|null){
  const choices=groups.flatMap(group=>group.options?group.options.rows.flatMap((row,index)=>
    row.supported?[{sourceId:group.sourceId,row,result:group.options!,index}]:[]):[]);
  if(!preference)return only(choices);
  const sameSource=choices.filter(choice=>choice.sourceId===preference.sourceId);
  const exact=sameSource.filter(({sourceId,row})=>matchesPreferred(preference,sourceId,row));
  if(exact.length)return only(exact);
  const {quality,codec,edition}=preference;
  if(!quality||!codec||!edition)return undefined;
  return only(sameSource.filter(({row})=>{
    if(qualityOf(row)!==quality)return false;
    const candidateCodec=codecOf(row),candidateEdition=editionOf(row);
    return !!candidateCodec&&!!candidateEdition&&((candidateCodec===codec)!==(candidateEdition===edition));
  }));
}
function parse(value:unknown):PreferredVersion|null{
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  if(!validId(v.sourceId)||!known(qualities,v.quality)||(v.codec!==undefined&&!known(codecs,v.codec))||(v.edition!==undefined&&!known(editions,v.edition)))return null;
  return {sourceId:v.sourceId,quality:v.quality,...(known(codecs,v.codec)?{codec:v.codec}:{}),...(known(editions,v.edition)?{edition:v.edition}:{})};
}
function keys(scope:VersionScope,remembered=false):[string,string]|null{
  const safe=(s:string,max:number)=>typeof s==='string'&&s.length>0&&s.length<=max&&!/[\u0000-\u001f\u007f]/u.test(s)&&!s.includes('://');
  if(!validId(scope.profileId)||!safe(scope.mediaType,40)||!safe(scope.itemId,256))return null;
  return [(remembered?'tsugi-watch-last-selection-v1:':'tsugi-watch-preferred-version-v1:')+scope.profileId,JSON.stringify([scope.mediaType,scope.itemId])];
}
function readEntries<T>(store:Store,key:string,parseEntry:(value:unknown)=>T|null):Map<string,T>{
  const entries=new Map<string,T>();
  const raw=store.getItem(key);
  if(!raw||raw.length>65536)return entries;
  let value:unknown;
  try{value=JSON.parse(raw);}catch{return entries;}
  if(!Array.isArray(value)||value.length>128)return entries;
  for(const pair of value){
    if(!Array.isArray(pair)||pair.length!==2||typeof pair[0]!=='string'||pair[0].length>640)continue;
    const pref=parseEntry(pair[1]);if(pref)entries.set(pair[0],pref);
  }
  return entries;
}
export function readPreferredVersion(scope:VersionScope,store?:Store):PreferredVersion|null{
  try{const k=keys(scope);return k?readEntries(store??localStorage,k[0],parse).get(k[1])??null:null;}catch{return null;}
}
export function writePreferredVersion(scope:VersionScope,pref:PreferredVersion|null,store?:Store):boolean{
  try{
    const k=keys(scope);if(!k)return false;
    const checked=pref===null?null:parse(pref);if(pref!==null&&!checked)return false;
    const storage=store??localStorage,entries=readEntries(storage,k[0],parse);entries.delete(k[1]);
    if(checked)entries.set(k[1],checked);
    // Bound retained titles; refreshing an explicit preference makes it newest.
    while(entries.size>128)entries.delete(entries.keys().next().value!);
    storage.setItem(k[0],JSON.stringify([...entries]));
    return true;
  }catch{return false;}
}

// A normal stream selection remembers only public, normalized technical tags.
// Never retain a URL, provider review ID, row index, title text or credentials.
// Explicit format pins have priority over automatic continuity.
function parseRemembered(value:unknown):ContinuityPreference|null{
  const full=parse(value);if(full)return full;
  if(!value||typeof value!=='object'||Array.isArray(value))return null;
  const v=value as Record<string,unknown>;
  if(!validId(v.sourceId)||v.quality!==undefined||
    (v.codec!==undefined&&!known(codecs,v.codec))||(v.edition!==undefined&&!known(editions,v.edition)))return null;
  return {sourceId:v.sourceId,...(known(codecs,v.codec)?{codec:v.codec}:{}),...(known(editions,v.edition)?{edition:v.edition}:{})};
}
export function readRememberedVersion(scope:VersionScope,store?:Store):ContinuityPreference|null{
  try{const k=keys(scope,true);return k?readEntries(store??localStorage,k[0],parseRemembered).get(k[1])??null:null;}catch{return null;}
}
export function readContinuityPreference(scope:VersionScope,store?:Store):ContinuityPreference|null{
  return readPreferredVersion(scope,store)??readRememberedVersion(scope,store);
}
function writeRememberedVersion(scope:VersionScope,value:ContinuityPreference|null,store?:Store):boolean{
  try{
    const k=keys(scope,true);if(!k)return false;
    const checked=value===null?null:parseRemembered(value);if(value!==null&&!checked)return false;
    const storage=store??localStorage,entries=readEntries(storage,k[0],parseRemembered);entries.delete(k[1]);
    if(checked)entries.set(k[1],checked);
    while(entries.size>128)entries.delete(entries.keys().next().value!);
    storage.setItem(k[0],JSON.stringify([...entries]));return true;
  }catch{return false;}
}
export function rememberSelectedVersion(scope:VersionScope,sourceId:number,row:AddonOption,store?:Store):boolean{
  if(isWatchMovie(scope.mediaType)||!validId(sourceId)||!row.supported)return false;
  const quality=qualityOf(row),codec=codecOf(row),edition=editionOf(row);
  return writeRememberedVersion(scope,{sourceId,...(quality?{quality}:{}),...(codec?{codec}:{}),...(edition?{edition}:{})},store);
}
export function clearContinuityPreference(scope:VersionScope,store?:Store):boolean{
  const pinned=writePreferredVersion(scope,null,store);
  const remembered=writeRememberedVersion(scope,null,store);
  return pinned&&remembered;
}
