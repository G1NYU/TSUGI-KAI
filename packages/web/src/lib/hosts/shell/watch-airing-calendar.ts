import type { AddonMetadata,AddonVideo,WatchCollections,WatchCollectionItem } from './stremio';
import type { WatchFollow } from './watch-following';
import { watchKind } from './watch-identities';

export const AIRING_TITLE_LIMIT=100;
export const AIRING_DAYS=30;
export type AiringSeed=Omit<WatchCollectionItem,'name'>&{name?:string};
export type AiringEntry={item:WatchCollectionItem;video:AddonVideo;sourceId:number;day:string};

export function calendarTitles(collections:WatchCollections,following:readonly WatchFollow[]):AiringSeed[]{
  const entries=new Map<string,AiringSeed>();
  for(const item of [...collections.favorites,...collections.queue,...following]){
    const kind=watchKind(item.mediaType);
    if(kind!=='series'&&kind!=='anime')continue;
    const key=JSON.stringify([kind,item.id]);
    if(!entries.has(key))entries.set(key,item);
  }
  return [...entries.values()];
}

export function calendarDates(now=new Date()){
  const day=new Date(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate()));
  const start=day.toISOString().slice(0,10);
  day.setUTCDate(day.getUTCDate()+AIRING_DAYS);
  return {start,end:day.toISOString().slice(0,10)};
}

export function airingEntries(item:AiringSeed,metadata:AddonMetadata,sourceId:number,dates:ReturnType<typeof calendarDates>):AiringEntry[]{
  const seen=new Set<string>();
  const entries:AiringEntry[]=[];
  for(const video of metadata.videos){
    if(!video.released||video.released<dates.start||video.released>=dates.end||seen.has(video.id))continue;
    seen.add(video.id);
    entries.push({item:{...item,name:item.name??metadata.name,poster:item.poster??metadata.poster,background:item.background??metadata.background},video,sourceId,day:video.released});
  }
  return entries;
}

/** Stremio calendar days use the provider's UTC release date. No inferred dates. */
export function addonReleaseDay(value:unknown):string|undefined{
  if(typeof value!=='string'||!/^\d{4}-\d{2}-\d{2}(?:T(?:[01]\d|2[0-3]):[0-5]\d:[0-5]\d(?:\.\d{1,3})?(?:Z|[+-](?:[01]\d|2[0-3]):[0-5]\d))?$/.test(value))return;
  const day=value.slice(0,10),dayTime=Date.parse(day),instant=Date.parse(value);
  if(!Number.isFinite(dayTime)||!Number.isFinite(instant)||new Date(dayTime).toISOString().slice(0,10)!==day)return;
  return new Date(instant).toISOString().slice(0,10);
}
