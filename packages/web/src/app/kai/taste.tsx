import React from 'react';
import { Trans } from '@lingui/react/macro';
import { WatchTaste,type ServerTasteSource } from '@/components/shell/watch-taste';
import { useSession } from '@/lib/jellyfin/session';
import { useSetFavorite } from '@/lib/jellyfin/watch-state';
import { landscapeUrls } from '@/lib/artwork/urls';
import type { BaseItemDto,BaseItemDtoQueryResult } from '@/lib/jellyfin/types';
import type { WatchHistoryEntry } from '@/lib/hosts/shell/stremio';
import type { TasteTitle } from '@/lib/hosts/shell/watch-taste';
import { itemTitle,ticksToMs } from '@/lib/format';
import { versionsPath,navigate,to } from '@/lib/paths';

function mediaType(item:BaseItemDto) {
  const film=item.Type==='Movie';
  const anime=item.Genres?.some(genre=>genre.toLowerCase()==='anime')||Object.keys(item.ProviderIds??{}).some(key=>['mal','kitsu','anilist','myanimelist'].includes(key.toLowerCase()));
  return anime?(film?'anime.movie':'anime.series'):film?'movie':'series';
}
const asArray=(result:BaseItemDtoQueryResult)=>(result.Items??[]).filter(item=>!!item.Id && !!item.Name);
function scopeKey(base:string,id:string) {
  // Scope local UI preferences without persisting the potentially credential-bearing URL.
  let hash=2166136261;
  for(const char of base+'\0'+id)hash=Math.imul(hash^char.charCodeAt(0),16777619);
  return 'kai-'+(hash>>>0).toString(16);
}
export function KaiTaste({active}:{active:boolean}) {
  const {client,user}=useSession();
  const favorite=useSetFavorite();
  const [saved,setSaved]=React.useState<{key:string;items:TasteTitle[]}>();
  const records=React.useMemo(()=>new Map<string,BaseItemDto>(),[client,user.Id]);
  const headingId=React.useId();
  const toTitle=React.useCallback((item:BaseItemDto):TasteTitle=>{
    const art=landscapeUrls(client,item,{maxWidth:640});
    return {id:item.SeriesId??item.Id!,name:itemTitle(item),mediaType:mediaType(item),poster:art[0],background:art[0]};
  },[client]);
  const source=React.useMemo<ServerTasteSource>(()=>({
    scopeKey:scopeKey(client.base,user.Id??''),
    async history(signal) {
      const [played,resume]=await Promise.all([
        client.get<BaseItemDtoQueryResult>('/Items',{userId:user.Id,Filters:'IsPlayed',IncludeItemTypes:'Movie,Episode',Recursive:true,SortBy:'DatePlayed',SortOrder:'Descending',Limit:100,Fields:'Genres,ProviderIds'},signal),
        client.get<BaseItemDtoQueryResult>('/UserItems/Resume',{userId:user.Id,Limit:24,MediaTypes:'Video',Fields:'Genres,ProviderIds'},signal),
      ]);
      const history=new Map<string,WatchHistoryEntry>();
      for(const item of [...asArray(played),...asArray(resume)]) {
        const updatedAt=Date.parse(item.UserData?.LastPlayedDate??'');
        if(!Number.isFinite(updatedAt))continue;
        const id=item.SeriesId??item.Id!,video=item.Id!;
        records.set(video,item);records.set(id,item);
        history.set(video,{updatedAt,progress:{mediaType:mediaType(item),itemId:id,videoId:video,title:itemTitle(item),
          episodeTitle:item.Type==='Episode'?item.Name??null:null,positionMs:ticksToMs(item.UserData?.PlaybackPositionTicks),
          durationMs:ticksToMs(item.RunTimeTicks),completed:!!item.UserData?.Played}});
      }
      return [...history.values()];
    },
    async related(kind,seed,signal) {
      const result=await client.get<BaseItemDtoQueryResult>('/Items/'+encodeURIComponent(seed.id)+'/Similar',{userId:user.Id,Limit:20,Fields:'Genres,ProviderIds'},signal);
      return asArray(result).filter(item=>['Movie','Series'].includes(item.Type??'')).map(item=>{records.set(item.Id!,item);return toTitle(item);});
    },
    artwork(progress) {
      const item=records.get(progress.videoId);
      return item?landscapeUrls(client,item,{maxWidth:960}):[];
    },
  }),[client,user.Id,records,toTitle]);
  React.useEffect(()=>{
    if(!active)return;
    const controller=new AbortController();
    void client.get<BaseItemDtoQueryResult>('/Items',{userId:user.Id,Filters:'IsFavorite',IncludeItemTypes:'Movie,Series',Recursive:true,Limit:100,Fields:'Genres,ProviderIds'},controller.signal)
      .then(result=>{if(!controller.signal.aborted)setSaved({key:source.scopeKey,items:asArray(result).map(item=>{records.set(item.Id!,item);return toTitle(item);})});},()=>{});
    return ()=>controller.abort();
  },[active,client,user.Id,toTitle,records,source.scopeKey]);
  return <section data-ui="kai-taste"><h1 id={headingId} className="sr-only"><Trans>Your Taste</Trans></h1>
    <WatchTaste key={source.scopeKey} profileId={0} serverSource={source} active={active} hidden={false} busy={false} headingId={headingId} masthead={{name:user.Name??undefined}}
      openTitle={item=>navigate(to.item(item.id))}
      resumeTitle={progress=>{const item=records.get(progress.videoId);navigate(item?versionsPath(item):to.item(progress.itemId));}}
      favorites={saved?.key===source.scopeKey?saved.items:undefined} changeFavorite={async(item,enabled)=>{try {await favorite.mutateAsync({itemId:item.id,favorite:enabled});setSaved(old=>{if(old?.key!==source.scopeKey)return old;return {key:old.key,items:enabled?[...old.items.filter(row=>row.id!==item.id),item]:old.items.filter(row=>row.id!==item.id)};});return true;}catch{return false;}}}
      openFavorites={()=>navigate(to.favourites())} openContinue={()=>navigate(to.home)}
      searchWatch={(_kind,query)=>navigate(to.search(query),{keepScroll:true})}/>
  </section>;
}
