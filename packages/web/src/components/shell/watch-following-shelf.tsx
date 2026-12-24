import { SelectionGlide } from '@/components/shell/selection-glide';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { PosterCard } from '@/components/media/cards';
import type { CardContextAction } from '@/components/media/card-context-menu';
import { watchPosterSources } from '@/lib/watch-poster-pattern';
import type { WatchCollectionItem } from '@/lib/hosts/shell/stremio';
import { watchFollowKey, type WatchFollow } from '@/lib/hosts/shell/watch-following';
import { loadExactPublicAnime } from './anime-public-discovery';

export function WatchFollowingShelf({rows,anime=false,posterPattern,busy,hidden=false,headingId,openTitle,cardActions,unfollow}:{
  rows:WatchFollow[];anime?:boolean;posterPattern?:string;busy:boolean;hidden?:boolean;headingId?:string;
  openTitle(item:WatchCollectionItem):void;cardActions(item:WatchCollectionItem):CardContextAction[];
  unfollow(row:WatchFollow):void;
}){
  const [filter,setFilter]=React.useState<'all'|'movie'|'series'>('all');
  const [resolved,setResolved]=React.useState<Partial<Record<string,WatchCollectionItem>>>({});
  const [lookup,setLookup]=React.useState<string>();
  const [failed,setFailed]=React.useState<string>();
  const titleRef=React.useRef<HTMLHeadingElement>(null);
  const requests=React.useRef<AbortController|null>(null);
  React.useEffect(()=>()=>requests.current?.abort(),[]);
  const list=rows.filter(row=>row.scope===(anime?'anime':'watch'));
  const visible=list.filter(row=>anime||filter==='all'||row.mediaType===filter);
  async function resolve(row:WatchFollow){
    const controller=new AbortController();
    requests.current?.abort();requests.current=controller;setLookup(row.id);setFailed(undefined);
    try{
      const item=await loadExactPublicAnime(row.id,controller.signal);
      if(!controller.signal.aborted&&item){
        setResolved(previous=>({...previous,[row.id]:item}));openTitle(item);
      }else if(!controller.signal.aborted)setFailed(row.id);
    }catch{if(!controller.signal.aborted)setFailed(row.id);}
    finally{if(!controller.signal.aborted)setLookup(undefined);}
  }
  const browseHeading=React.useId();
  return <section className="tsugi-watch-collection" data-ui={anime?'anime-following':'watch-following'} aria-labelledby={headingId??browseHeading} hidden={hidden} inert={hidden}>
    {!headingId&&<header className="tsugi-discover-intro">
      <h2 className="tsugi-watch-collection-heading" id={browseHeading} ref={titleRef} tabIndex={-1}>{anime?<Trans>Followed anime</Trans>:<Trans>Followed movies &amp; TV</Trans>}</h2>
    </header>}
    {!anime&&<div className="tsugi-watch-text-tabs" role="group" data-selection-glide="border" aria-label={t`Followed title type`}>
      {([['all',t`All`],['movie',t`Movies`],['series',t`Series`]] as const).map(([id,label])=><button type="button" key={id} aria-pressed={filter===id} onClick={()=>setFilter(id)}>{label}</button>)}
      <SelectionGlide kind="border" selection={filter}/>
    </div>}
    {!visible.length?<p className="tsugi-watch-muted">{list.length?<Trans>No followed titles in this view.</Trans>:anime?<Trans>Follow a title from its card menu or the airing schedule. All followed anime appear here, even when they are not airing.</Trans>:<Trans>Follow a movie or series from its card menu to keep it here.</Trans>}</p>:
      <ul className="tsugi-watch-collection-grid" role="list">
        {visible.map(row=>{
          const name=row.name;
          const item:WatchCollectionItem|undefined=resolved[row.id]??(name?{...row,name}:undefined);
          const malNumber=row.id.slice(4);
          const title=item?.name??t`MyAnimeList #${malNumber}`;
          const focusAfterClose=()=>headingId?document.getElementById(headingId):titleRef.current;
          const actions=item?cardActions(item).map(action=>action.id==='follow'?{...action,focusAfterClose}:action):[
            {id:'follow', label:t`Unfollow`,icon:'bookmark' as const,selected:true,run:()=>unfollow(row),focusAfterClose},
          ];
          return <li key={watchFollowKey(row)} className="tsugi-watch-collection-card">
            <PosterCard title={title} subtitle={item?undefined:lookup===row.id?t`Finding title…`:t`Look up previously followed title`}
              image={item?watchPosterSources(item,posterPattern):null} disabled={busy||lookup===row.id}
              contextActions={actions} onClick={()=>item?openTitle(item):void resolve(row)}/>
            {failed===row.id&&<p role="status" className="tsugi-watch-muted"><Trans>Title details are unavailable. Try again later.</Trans></p>}
          </li>;
        })}
      </ul>}
  </section>;
}
