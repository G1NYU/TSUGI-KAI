import React from 'react';
import { storage } from '@/lib/storage';
import { loadTmdbTitle,loadTmdbSeason,publicAddonPoster,type AddonMetadata,type WatchProgress } from './stremio';
import { cover as loadExactMalCover } from '@/components/shell/anime-cover';
import { watchEpisodeNumbers } from './watch-presentation';
type Identity=Pick<WatchProgress,'mediaType'|'itemId'|'videoId'>;
const key=(p:Identity)=>JSON.stringify([p.mediaType,p.itemId,p.videoId]);
const cacheKey=(profileId:number)=>'tsugi-watch-artwork-v2:'+profileId;
const maxEntries=150,maxImages=12;
function artworkCandidates(images:unknown[]):string[]{
  return [...new Set(images.map(publicAddonPoster).filter((url):url is string=>!!url))].slice(0,maxImages);
}
function cache(profileId:number):Record<string,string[]>{
  // Read the old single-URL cache on upgrade without overwriting it.
  const data=storage.get<unknown>(cacheKey(profileId))??storage.get<unknown>('tsugi-watch-artwork-v1:'+profileId);
  if(!data||typeof data!=='object'||Array.isArray(data))return {};
  return Object.fromEntries(Object.entries(data).flatMap(([k,v])=>{
    const urls=artworkCandidates(Array.isArray(v)?v.slice(0,maxImages):[v]);
    return urls.length?[[k,urls] as const]:[];
  }).slice(-maxEntries));
}
/** Exact artwork references already seen by this profile. Consumers such as
 * Watch history can use the local image cache without looking up watched IDs. */
export function readWatchArtworkCandidates(profileId:number){
  const saved=cache(profileId);
  return (identity:Identity)=>saved[key(identity)]??[];
}
export function rememberWatchArtwork(profileId:number,p:Identity,...images:(string|undefined|null)[]){
  const urls=artworkCandidates(images);
  if(!urls.length)return;
  const rows=cache(profileId),id=key(p);
  const retained=artworkCandidates([...urls,...(rows[id]??[])]);
  delete rows[id];
  storage.set(cacheKey(profileId),Object.fromEntries(Object.entries({...rows,[id]:retained}).slice(-maxEntries)));
}
/** Use metadata that Home already fetched, never the successor's thumbnail.
 * An existing exact-episode preference wins; preserve it on later refreshes. */
export function rememberMissingResumeArtwork(profileId:number,p:Identity,metadata:AddonMetadata){
  if(metadata.id!==p.itemId||metadata.mediaType!==p.mediaType||cache(profileId)[key(p)])return false;
  const current=metadata.videos.find(video=>video.id===p.videoId);
  if(!current)return false;
  const urls=artworkCandidates([current.thumbnail,metadata.background,metadata.poster]);
  if(!urls.length)return false;
  rememberWatchArtwork(profileId,p,...urls);
  return true;
}
export function watchImdbBackdrop(itemId:string){
  return /^tt[0-9]{1,12}$/.test(itemId)?'https://images.metahub.space/background/medium/'+itemId+'/img':undefined;
}
function fallback(p:Identity){return watchImdbBackdrop(p.itemId);}
// Existing public anime metadata origins; send only an explicit public title
// ID, never account data, history position, a title search or a stream URL.
async function exactAnimeCover(itemId:string,signal:AbortSignal):Promise<string|undefined>{
  const mal=/^mal:([1-9][0-9]{0,9})$/.exec(itemId);
  if(mal)return publicAddonPoster(await loadExactMalCover(Number(mal[1]),signal));
  const kitsu=/^kitsu:([1-9][0-9]{0,9})$/.exec(itemId);
  if(!kitsu)return undefined;
  try{
    const response=await fetch('https://relations.yuna.moe/api/ids?source=kitsu&id='+kitsu[1],{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(6000)])});
    if(!response.ok||signal.aborted)return undefined;
    const raw=await response.text();
    if(raw.length>16384)return undefined;
    const mapped=JSON.parse(raw),malId=Number(mapped?.myanimelist);
    if(Number(mapped?.kitsu)!==Number(kitsu[1])||!Number.isSafeInteger(malId)||malId<1||malId>2147483647)return undefined;
    return publicAddonPoster(await loadExactMalCover(malId,signal));
  }catch{return undefined;}
}
export function useWatchResumeArtwork(profileId:number,rows:Identity[],prioritizeLead=false){
  const signature=JSON.stringify(rows.map(p=>({mediaType:p.mediaType,itemId:p.itemId,videoId:p.videoId})).slice(0,12));
  const leadKey=prioritizeLead&&rows[0]?key(rows[0]):null;
  const [revision,setRevision]=React.useState(0);
  const borrowMetadata=React.useCallback((p:WatchProgress,metadata:AddonMetadata)=>{
    if(key(p)===leadKey&&!p.completed&&p.positionMs>0&&rememberMissingResumeArtwork(profileId,p,metadata))setRevision(n=>n+1);
  },[profileId,leadKey]);
  React.useEffect(()=>{
    let current=true;
    const controller=new AbortController();
    const rows=JSON.parse(signature) as Identity[],saved=cache(profileId);
    const pending=rows.filter(p=>!saved[key(p)]);
    async function worker(){
      while(current&&pending.length){
        const p=pending.shift()!,lead=prioritizeLead&&p===rows[0];
        let images:(string|undefined)[]=[];
        try{
          const title=await loadTmdbTitle(profileId,p.mediaType,p.itemId);
          if(!current)return;
          // The large Home card can show the title art directly. Saved exact
          // episode art still wins; don't wait for an optional season lookup.
          let still:string|undefined;
          const episode=watchEpisodeNumbers(p);
          if(episode&&!(lead&&(title.background||title.poster))){
            try{const items=await loadTmdbSeason(profileId,title.tmdbId,episode.season);still=items.find(item=>item.episode===episode.episode)?.thumbnail;}catch{/* Title artwork remains valid. */}
          }
          images=[still,title.background,title.poster];
        }catch{/* Exact public title fallback below. */}
        if(!current)return;
        if(!artworkCandidates(images).length)images=[await exactAnimeCover(p.itemId,controller.signal)];
        // A ready exact match from Next episodes may have filled the cache
        // while this request was in flight. Leave the displayed artwork alone.
        if(current&&artworkCandidates(images).length&&!cache(profileId)[key(p)]){rememberWatchArtwork(profileId,p,...images);setRevision(n=>n+1);}
      }
    }
    void Promise.all(Array.from({length:Math.min(pending.length,3)},()=>worker()));
    return ()=>{current=false;controller.abort();};
  },[profileId,prioritizeLead,signature]);
  const image=React.useMemo(()=>{
    const saved=cache(profileId);
    return (p:Identity)=>{
      const urls=artworkCandidates([...(saved[key(p)]??[]),fallback(p)]);
      return urls.length?urls:null;
    };
  },[profileId,revision,signature]);
  return {image,borrowMetadata};
}

export function useResumeArtwork(profileId:number,rows:Identity[]){
  return useWatchResumeArtwork(profileId,rows).image;
}
