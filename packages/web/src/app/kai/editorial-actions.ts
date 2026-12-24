import React from 'react';
import { t } from '@lingui/core/macro';
import { useSession } from '@/lib/jellyfin/session';
import { useItemPages } from '@/lib/jellyfin/queries';
import { useSetFavorite } from '@/lib/jellyfin/watch-state';
import { itemPath, navigate, to } from '@/lib/paths';
import type { BaseItemDto, BaseItemDtoQueryResult } from '@/lib/jellyfin/types';
import type { CatalogPage } from '@/lib/hosts/shell/stremio';
import type { CardContextAction } from '@/components/media/card-context-menu';

type EditorialItem = CatalogPage['items'][number];
type Identity = Pick<EditorialItem,'id'|'imdbId'|'identities'|'mediaType'>;

// Only exact, public provider identifiers can select a server item. A title
// string is a search suggestion, never a playable identity.
export function editorialProviderIds(item:Identity):Map<string,string> | null {
  const identities=new Map<string,string>();
  const providers:Record<string,string>={mal:'myanimelist',kitsu:'kitsu',anilist:'anilist',anidb:'anidb',tmdb:'tmdb',tvdb:'tvdb',simkl:'simkl'};
  const expected=editorialType(item);
  for(const id of [item.id,item.imdbId,...(item.identities??[])]){
    if(!id)continue;
    let key:string|undefined,value:string|undefined;
    if(/^tt\d{1,12}$/.test(id)){key='imdb';value=id;}
    else{
      const match=/^(mal|kitsu|anilist|anidb|tmdb|tvdb|simkl):(?:(movie|tv):)?([1-9]\d{0,11})$/.exec(id);
      // eslint-disable-next-line lingui/no-unlocalized-strings -- Exact Jellyfin item-type enums.
      if(!match||match[2]&&(match[1]!=='tmdb'||(match[2]==='movie'?'Movie':'Series')!==expected))continue;
      key=providers[match[1]];value=match[3];
    }
    if(!key||!value)continue;
    const previous=identities.get(key);
    if(previous&&previous!==value)return null;
    identities.set(key,value);
  }
  return identities;
}
function editorialType(item:Pick<EditorialItem,'mediaType'>):'Movie'|'Series' {
  return item.mediaType==='movie'||item.mediaType==='anime.movie'?'Movie':'Series';
}

export function exactEditorialMatch(item:Identity,candidates:readonly BaseItemDto[]):BaseItemDto|undefined {
  const wanted=editorialProviderIds(item);
  if(!wanted?.size)return;
  const matches=new Map<string,BaseItemDto>();
  for(const candidate of candidates){
    if(candidate.Type!==editorialType(item)||!candidate.Id||!/^[a-zA-Z0-9_-]{1,128}$/.test(candidate.Id))continue;
    const ids=new Map(Object.entries(candidate.ProviderIds??{}).map(([key,value])=>[key.toLowerCase(),value]));
    let exact=false,conflict=false;
    for(const [key,value] of wanted){
      const seen=ids.get(key);
      if(seen===undefined)continue;
      if(seen!==value){conflict=true;break;}
      exact=true;
    }
    if(exact&&!conflict)matches.set(candidate.Id,candidate);
  }
  return matches.size===1?[...matches.values()][0]:undefined;
}

/** Kai uses the AIO server's identity and favourites only; no native Watch writes. */
export function useKaiEditorialActions(active:boolean){
  const {client,user}=useSession();
  const savedPages=useItemPages('',{filter:'favorite',types:'Movie,Series',recursive:true,enabled:active});
  const favorites=savedPages.data?.pages.flatMap(page=>page.Items??[])??[];
  const save=useSetFavorite();
  const [changed,setChanged]=React.useState<Record<string,boolean>>({});
  const [notice,setNotice]=React.useState('');
  const [pending,setPending]=React.useState(false);
  const request=React.useRef<AbortController|null>(null);
  const identity=React.useRef(user.Id);
  React.useEffect(()=>{
    identity.current=user.Id;
    setChanged({});setNotice('');setPending(false);
    return()=>{request.current?.abort();request.current=null;};
  },[client,user.Id]);
  React.useEffect(()=>{if(!active){request.current?.abort();request.current=null;setPending(false);}},[active]);
  async function resolve(item:EditorialItem,signal:AbortSignal){
    if(!editorialProviderIds(item)?.size)return undefined;
    const saved=exactEditorialMatch(item,favorites);
    if(saved)return saved;
    const result=await client.get<BaseItemDtoQueryResult>('/Items',{
      userId:user.Id,SearchTerm:item.name,IncludeItemTypes:editorialType(item),
      Recursive:true,Fields:'ProviderIds',Limit:48,
    },signal);
    return exactEditorialMatch(item,result.Items??[]);
  }
  function perform(item:EditorialItem,operation:'open'|'save'|'remove'){
    if(!active)return;
    request.current?.abort();
    const controller=new AbortController();request.current=controller;
    const owner=user.Id;
    setPending(true);setNotice('');
    void (async()=>{
      try{
        const match=await resolve(item,controller.signal);
        if(controller.signal.aborted||identity.current!==owner)return;
        if(!match){
          if(operation==='open')navigate(to.search(item.name));
          else setNotice(t`No exact AIO title match. Open the title and select the correct result before saving.`);
          return;
        }
        if(operation==='open'){navigate(itemPath(match));return;}
        const favorite=operation==='save';
        await save.mutateAsync({itemId:match.Id!,favorite});
        if(!controller.signal.aborted&&identity.current===owner){
          setChanged(previous=>({...previous,[item.mediaType+':'+item.id]:favorite}));
          setNotice(favorite?t`Saved to AIO favourites.`:t`Removed from AIO favourites.`);
        }
      }catch{
        if(controller.signal.aborted||identity.current!==owner)return;
        if(operation==='open')navigate(to.search(item.name));
        else setNotice(t`AIO could not update favourites. Try again.`);
      }finally{
        if(request.current===controller){request.current=null;setPending(false);}
      }
    })();
  }
  const openTitle=(item:EditorialItem)=>perform(item,'open');
  function cardActions(item:EditorialItem):CardContextAction[]{
    const key=item.mediaType+':'+item.id;
    const selected=changed[key]??!!exactEditorialMatch(item,favorites);
    return [{id:'queue',label:selected?t`Remove from AIO favourites`:t`Save to AIO favourites`,selected,disabled:pending||save.isPending,run:()=>perform(item,selected?'remove':'save')}];
  }
  return {openTitle,cardActions,notice,pending};
}
