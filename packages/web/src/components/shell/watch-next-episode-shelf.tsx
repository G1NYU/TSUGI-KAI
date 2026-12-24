import React from 'react';
import { t } from '@lingui/core/macro';
import { FiMoreHorizontal } from 'react-icons/fi';
import { WideCard } from '@/components/media/cards';
import { CardActionDropdown, type CardContextAction } from '@/components/media/card-context-menu';
import { MediaRow } from '@/components/media/media-row';
import { loadAddonMetadata, type AddonMetadata, type AddonSource, type CatalogPage, type WatchHistoryEntry, type WatchProgress } from '@/lib/hosts/shell/stremio';
import { watchImdbBackdrop } from '@/lib/hosts/shell/watch-artwork';
import { nextEpisodeCandidates, nextEpisodeFromMetadata, nextEpisodeSources, type NextWatchEpisode } from '@/lib/hosts/shell/watch-next-episodes';

export type WatchHistoryOpenMode='default'|'streams'|'title';
export type WatchHistoryMenuDestination=(mode:Exclude<WatchHistoryOpenMode,'default'>)=>HTMLElement|null;

type Props={
  profileId:number;history:WatchHistoryEntry[]|null;sources:AddonSource[];active:boolean;busy:boolean;
  open(progress:WatchProgress,metadata:AddonMetadata,mode?:WatchHistoryOpenMode,opener?:HTMLElement):void;
  menuDestination?:WatchHistoryMenuDestination;
  resumeArtwork?(progress:WatchProgress,metadata:AddonMetadata):void;
  cardActions?(item:CatalogPage['items'][number]):CardContextAction[];
};

/** A quiet, secondary history shelf. Metadata is passive and profile-scoped;
 * only selecting an action enters the title or exact-episode flow. */
export function WatchNextEpisodeShelf({profileId,history,sources,active,busy,open,menuDestination,cardActions,resumeArtwork}:Props){
  const [result,setResult]=React.useState<{profileId:number;history:WatchHistoryEntry[];sources:AddonSource[];rows:NextWatchEpisode[]}|null>(null);
  const completed=React.useRef<{profileId:number;history:WatchHistoryEntry[];sources:AddonSource[]}|null>(null);
  React.useEffect(()=>{
    if(!active||!history?.length)return;
    const previous=completed.current;
    if(previous?.profileId===profileId&&previous.history===history&&previous.sources===sources)return;
    const candidates=nextEpisodeCandidates(history);
    if(!candidates.length)return;
    let live=true,cursor=0;
    const resolved:(NextWatchEpisode|null)[]=candidates.map(()=>null);
    async function worker(){
      while(live&&cursor<candidates.length){
        const index=cursor++,anchor=candidates[index],p=anchor.progress;
        for(const sourceId of nextEpisodeSources(sources,p.itemId)){
          if(!live)return;
          try{
            const metadata=await loadAddonMetadata(profileId,sourceId,p.mediaType,p.itemId,true);
            if(!live)return;
            // Keep provider priority only when that provider actually knows
            // the saved episode. Empty or incompatible metadata can fall back.
            if(!metadata.videos.some(video=>video.id===p.videoId))continue;
            resolved[index]=nextEpisodeFromMetadata(anchor,history!,metadata);
            if(resolved[index]){
              resumeArtwork?.(p,metadata);
              break;
            }
          }catch{/* An unavailable provider never blocks the home catalogue. */}
        }
      }
    }
    void Promise.all(Array.from({length:Math.min(2,candidates.length)},()=>worker())).then(()=>{
      if(!live)return;
      completed.current={profileId,history,sources};
      setResult({profileId,history,sources,rows:resolved.filter((row):row is NextWatchEpisode=>row!==null)});
    });
    return()=>{live=false;};
  },[active,profileId,history,sources,resumeArtwork]);
  const rows=result?.profileId===profileId&&result.history===history&&result.sources===sources?result.rows:[];
  if(!rows.length)return null;
  return <section className="tsugi-watch-shelf tsugi-home-next-episodes" data-ui="watch-next-episode-shelf">
    <MediaRow contained animateCards={false} id={profileId+':watch-next-episodes'} title={t`Next episodes`} shape="wide">
      {rows.map(({entry,season,episode,images,metadata})=>{
        const subtitle=[t`S${season} E${episode}`,entry.episodeTitle].filter(Boolean).join(' · ');
        const title=entry.title,menuTitle=[title,subtitle].join(' · '),more=t`More actions for ${menuTitle}`;
        function openAction(id:string,label:string,mode:'streams'|'title'):CardContextAction{
          const activate=(opener?:HTMLElement)=>{if(!busy)open(entry,metadata,mode,opener);};
          return {id,label,disabled:busy,run:activate,runWithOpener:activate,focusAfterClose:menuDestination?()=>menuDestination(mode):undefined};
        }
        const actions:CardContextAction[]=[
          openAction('play',t`Choose a stream`,'streams'),
          openAction('open-title',t`View title`,'title'),
          ...(cardActions?.({id:entry.itemId,name:title,mediaType:entry.mediaType,poster:metadata.poster,background:metadata.background})??[]),
        ];
        return <div key={JSON.stringify([entry.mediaType,entry.itemId,entry.videoId])} className="tsugi-next-episode-card">
          <WideCard image={[...images,...(watchImdbBackdrop(entry.itemId)?[watchImdbBackdrop(entry.itemId)!]:[])]}
            title={title} subtitle={subtitle} onClick={()=>{if(!busy)open(entry,metadata);}} contextActions={busy?undefined:actions} contextTitle={menuTitle}/>
          <CardActionDropdown title={menuTitle} align="end" ui="watch-next-episode-menu" actions={actions} disabled={busy}
            trigger={<button type="button" className="tsugi-next-episode-more" aria-label={more} title={more} disabled={busy}><FiMoreHorizontal aria-hidden/></button>}/>
        </div>;
      })}
    </MediaRow>
  </section>;
}
