import React from 'react';
import { FiFilm } from 'react-icons/fi';
import { useNear } from '@/hooks/use-in-view';
import { drawnArtwork, holdArtwork } from '@/lib/artwork/drawn';
import { readImage } from '@/lib/cache/store';
import { settings, useSetting } from '@/lib/settings';

/** Already drawn or stored artwork. A cache miss never becomes a network
 * request, which keeps passive Watch history visits local. */
export function CachedPosterArtwork({urls,fallbackTitle}:{urls:string[];fallbackTitle?:string}){
  const [view,near]=useNear<HTMLDivElement>('300px');
  const [cacheEnabled]=useSetting(settings.cache.enabled);
  const [artworkEnabled]=useSetting(settings.cache.categories.artwork);
  const candidates=JSON.stringify([...new Set(urls)].slice(0,12));
  const [stored,setStored]=React.useState<{key:string;src:string}|null>(null);
  const displayed=stored?.key===candidates?stored.src:undefined;
  React.useEffect(()=>{
    if(!near)return;
    let current=true;
    let release:(()=>void)|undefined;
    async function choose(src:string,dispose:()=>void){
      release=dispose;
      // A stale or damaged entry must not hide a later good local copy.
      const image=new Image();
      image.src=src;
      const decoded=await image.decode().then(()=>image.naturalWidth>0,()=>false);
      if(!current)return false;
      if(decoded){setStored({key:candidates,src});return true;}
      dispose();
      release=undefined;
      return false;
    }
    void (async()=>{
      for(const src of JSON.parse(candidates) as string[]){
        if(!current)return;
        const drawn=drawnArtwork(src);
        if(drawn&&await choose(drawn.src,holdArtwork(drawn.src)))return;
        if(!current)return;
        if(!cacheEnabled||!artworkEnabled)continue;
        const saved=await readImage(src).catch(()=>null);
        if(current&&saved?.blob.size){
          const local=URL.createObjectURL(saved.blob);
          if(await choose(local,()=>URL.revokeObjectURL(local)))return;
        }
      }
      if(current)setStored(null);
    })();
    return()=>{current=false;release?.();};
  },[near,candidates,cacheEnabled,artworkEnabled]);
  return <div ref={view} className="absolute inset-0">
    {displayed?<img src={displayed} alt="" data-ui="artwork" decoding="async" draggable={false} className="absolute inset-0 h-full w-full object-cover motion-safe:transition-transform motion-safe:group-hover/poster:scale-[1.04]"/>:
      <div data-ui="artwork-fallback" aria-hidden="true" className="absolute inset-0 grid place-items-center bg-[--tsugi-surface] text-[--tsugi-muted]">
        <FiFilm className="h-6 w-6 opacity-70"/>
        {fallbackTitle&&<span className="absolute inset-x-2.5 bottom-2.5 line-clamp-2 break-words text-xs">{fallbackTitle}</span>}
      </div>}
  </div>;
}
