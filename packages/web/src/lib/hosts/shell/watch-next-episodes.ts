import type { AddonMetadata, AddonSource, WatchHistoryEntry, WatchProgress } from './stremio';
import { adjacentWatchVideo, watchKind } from './watch-identities';

// Read-only home suggestions, separate from the authoritative completion and
// tracker state. Keep catalogue work bounded even for very large histories.
export const NEXT_EPISODE_LIMIT = 8;
export function nearEpisodeEnd(p:WatchProgress){
  if(p.completed)return true;
  const {durationMs:d,positionMs:at}=p;
  return Number.isFinite(d)&&Number.isFinite(at)&&d>0&&at>0&&at<=d&&
    (at/d>=.9||(at/d>=.8&&d-at<=180000));
}
const titleKey=(p:WatchProgress)=>JSON.stringify([watchKind(p.mediaType),p.itemId]);

/** Use the latest activity per exact title, not an earlier completed episode
 * that would override a newer active resume point. Never mutate history. */
export function nextEpisodeCandidates(history:readonly WatchHistoryEntry[]){
  const seen=new Set<string>();
  const result:WatchHistoryEntry[]=[];
  for(const row of [...history].sort((a,b)=>b.updatedAt-a.updatedAt)){
    const p=row.progress,kind=watchKind(p.mediaType);
    if(kind!=='series'&&kind!=='anime')continue;
    const key=titleKey(p);
    if(seen.has(key))continue;
    seen.add(key);
    if(nearEpisodeEnd(p))result.push(row);
    if(result.length>=NEXT_EPISODE_LIMIT)break;
  }
  return result;
}

/** Preserve configured metadata priority. Public exact identities have a
 * fallback even on a stream-only profile. No guessed provider episode IDs. */
export function nextEpisodeSources(sources:readonly AddonSource[],itemId:string){
  const ids=sources.filter(s=>s.enabled&&!s.manifest.adult&&!s.manifest.configurationRequired&&s.manifest.resources.includes('meta')).slice(0,4).map(s=>s.sourceId);
  if(/^tt[0-9]{1,12}$/.test(itemId)||/^kitsu:[1-9][0-9]{0,9}$/.test(itemId))ids.push(0);
  return [...new Set(ids)];
}

export type NextWatchEpisode={entry:WatchProgress;season:number;episode:number;images:string[];metadata:AddonMetadata};

/** Only an actual, uniquely numbered successor of the exact saved episode
 * is eligible. Suppress already started/watched successors, and do not
 * fabricate an episode at the end of the provider's listing. */
export function nextEpisodeFromMetadata(anchor:WatchHistoryEntry,history:readonly WatchHistoryEntry[],metadata:AddonMetadata):NextWatchEpisode|null{
  const p=anchor.progress;
  if(metadata.id!==p.itemId||metadata.mediaType!==p.mediaType||!nearEpisodeEnd(p))return null;
  const current=metadata.videos.find(v=>v.id===p.videoId);
  if(!current||current.season===null||current.season<1||current.episode===null||current.episode<1)return null;
  if(metadata.videos.filter(v=>v.season===current.season&&v.episode===current.episode).length!==1)return null;
  const next=adjacentWatchVideo(metadata.videos,p.videoId,1);
  if(!next||next.season===null||next.episode===null||next.season<1||next.episode<1)return null;
  const known=history.some(({progress:q})=>titleKey(q)===titleKey(p)&&q.videoId===next.id&&(q.completed||q.positionMs>0));
  if(known)return null;
  return {entry:{mediaType:p.mediaType,itemId:p.itemId,videoId:next.id,title:p.title,episodeTitle:next.name,positionMs:0,durationMs:0,completed:false},
    season:next.season,episode:next.episode,
    images:[...new Set([next.thumbnail,metadata.background,metadata.poster].filter((url):url is string=>!!url))],metadata};
}
