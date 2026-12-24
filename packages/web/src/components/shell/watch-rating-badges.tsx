import React from 'react';
import { t } from '@lingui/core/macro';
import { ProviderRating } from '@/components/provider-mark';
import { PosterBadgePill, PosterCard, type PosterCardProps } from '@/components/media/cards';
import { AddonError, watchRating, type WatchRatingProvider } from '@/lib/hosts/shell/stremio';
import { storage } from '@/lib/storage';

export type WatchBadgeProvider=WatchRatingProvider|'tmdb'|'tvmaze'|'imdb';
export type WatchRatingFlags=Record<WatchBadgeProvider,boolean>;
export type WatchRatingItem={id:string;mediaType:string;imdbId?:string;identities?:string[];tmdbRating?:number;tvmazeRating?:number};
const preferenceKey=(profileId:number,provider:WatchBadgeProvider)=>`tsugi-watch-rating-v1:${profileId}:${provider}`;
const defaults:WatchRatingFlags={mdblist:false,simkl:false,imdb:false,tmdb:true,tvmaze:true};
export function readWatchRatingFlags(profileId:number|undefined):WatchRatingFlags {
  if(profileId===undefined)return defaults;
  return Object.fromEntries((Object.keys(defaults) as WatchBadgeProvider[]).map(provider=>{
    const saved=storage.get(preferenceKey(profileId,provider));
    return [provider,typeof saved==='boolean'?saved:defaults[provider]];
  })) as WatchRatingFlags;
}
export function writeWatchRatingFlag(profileId:number,provider:WatchBadgeProvider,enabled:boolean){
  storage.set(preferenceKey(profileId,provider),enabled);
}

const imdb=/^tt[0-9]{1,12}$/;
const mal=/^mal:[1-9][0-9]{0,9}$/;
const anime=/^(?:mal|anilist|kitsu|anidb):[1-9][0-9]{0,9}$/;
function ratingMedia(item:WatchRatingItem){
  if((item.mediaType==='movie'||item.mediaType==='series')&&anime.test(item.id))return 'anime.'+item.mediaType;
  return item.mediaType;
}
function ratingAliases(item:WatchRatingItem,provider:WatchRatingProvider){
  const ids=[item.id,item.imdbId??'',...(item.identities??[])];
  const media=ratingMedia(item);
  const isAnime=media==='anime'||media.startsWith('anime.');
  const movie=media==='movie'||media==='anime.movie';
  const rightTmdb=movie?/^tmdb:movie:[1-9][0-9]{0,9}$/:/^tmdb:tv:[1-9][0-9]{0,9}$/;
  if(!isAnime&&!movie&&item.mediaType!=='series')return [];
  // An anime identity is preferred over an adaptation's generic IMDb alias.
  const fields=isAnime?(provider==='simkl'?[anime]:[mal,imdb,rightTmdb]):[imdb,rightTmdb];
  return [...new Set(fields.flatMap(field=>ids.filter(id=>field.test(id))))];
}
type CachedProvider=WatchRatingProvider|'imdb';
const key=(provider:CachedProvider,media:string,id:string)=>`${provider}|${media}|${id}`;
type CachedRating={until:number;score:number|null};
type RatingContextValue={enabled:WatchRatingFlags;entries:Map<string,CachedRating>;schedule(provider:WatchRatingProvider,media:string,ids:string[]):void;remember(provider:'imdb'|'mdblist',item:WatchRatingItem,score:number|undefined):void};
const RatingContext=React.createContext<RatingContextValue|null>(null);

export function WatchRatingScope({profileId,enabled,children}:{profileId:number|undefined;enabled:WatchRatingFlags;children:React.ReactNode}){
  const [entries,setEntries]=React.useState(()=>new Map<string,CachedRating>());
  const cache=React.useRef(entries),pending=React.useRef(new Set<string>());
  const cooldown=React.useRef<Partial<Record<WatchRatingProvider,number>>>({});
  function record(provider:CachedProvider,media:string,ids:string[],score:number|null){
    if(!ids.length)return;
    const updated=new Map(cache.current);
    const until=Date.now()+(score===null?5:60)*60_000;
    for(const id of ids)updated.set(key(provider,media,id),{score,until});
    while(updated.size>384){const oldest=updated.keys().next().value;if(oldest===undefined)break;updated.delete(oldest);}
    cache.current=updated;setEntries(updated);
  }
  const schedule=React.useCallback((provider:WatchRatingProvider,media:string,ids:string[])=>{
    if(profileId===undefined||!ids.length||(cooldown.current[provider]??0)>Date.now())return;
    const known=ids.map(id=>cache.current.get(key(provider,media,id))).filter(row=>row&&row.until>Date.now());
    if(known.some(row=>row?.score!=null)||ids.some(id=>pending.current.has(key(provider,media,id))))return;
    const identity=ids.find(id=>(cache.current.get(key(provider,media,id))?.until??0)<=Date.now());
    if(!identity)return;
    for(const id of ids)pending.current.add(key(provider,media,id));
    void watchRating(profileId,provider,media,identity).then(score=>record(provider,media,score===null?[identity]:ids,score)).catch(error=>{
      cooldown.current[provider]=Date.now()+(error instanceof AddonError&&error.code.endsWith('-rate')?60_000:15_000);
    }).finally(()=>{for(const id of ids)pending.current.delete(key(provider,media,id));});
  },[profileId]);
  const remember=React.useCallback((provider:'imdb'|'mdblist',item:WatchRatingItem,score:number|undefined)=>{
    if(typeof score==='number'&&Number.isFinite(score)&&score>0&&score<=(provider==='imdb'?10:100))record(provider,ratingMedia(item),ratingAliases(item,'mdblist'),score);
  },[]);
  return <RatingContext.Provider value={{enabled,entries,schedule,remember}}>{children}</RatingContext.Provider>;
}

export function useRememberWatchRating(){return React.useContext(RatingContext)?.remember;}

function useRatings(item:WatchRatingItem,request:boolean,imdbScore?:number){
  const scope=React.useContext(RatingContext);
  const mdb=ratingAliases(item,'mdblist'),simkl=ratingAliases(item,'simkl');
  const mdbKey=mdb.join('|'),simklKey=simkl.join('|'),media=ratingMedia(item);
  const schedule=scope?.schedule,showMdb=scope?.enabled.mdblist,showSimkl=scope?.enabled.simkl;
  const remember=scope?.remember;
  React.useEffect(()=>{
    if(imdbScore!=null&&mdbKey)remember?.('imdb',{id:mdbKey.split('|')[0],mediaType:media,identities:mdbKey.split('|')},imdbScore);
  },[remember,media,mdbKey,imdbScore]);
  React.useEffect(()=>{
    // Occasional explicit title opens only. Poster grids never crawl providers.
    if(!schedule||!request)return;
    if(showMdb&&mdbKey)schedule('mdblist',media,mdbKey.split('|'));
    if(showSimkl&&simklKey)schedule('simkl',media,simklKey.split('|'));
  },[schedule,media,request,showMdb,showSimkl,mdbKey,simklKey]);
  const score=(provider:CachedProvider,ids:string[])=>scope?.enabled[provider]?
    ids.map(id=>scope.entries.get(key(provider,media,id))).find(row=>row&&row.until>Date.now()&&row.score!==null)?.score:undefined;
  const mdblist=score('mdblist',mdb),simklScore=score('simkl',simkl);
  const fromItem=(provider:'tmdb'|'tvmaze',value:number|undefined)=>!request&&(scope?.enabled??defaults)[provider]&&value!=null&&value>0&&value<=10?value:undefined;
  const tmdb=fromItem('tmdb',item.tmdbRating),tvmaze=fromItem('tvmaze',item.tvmazeRating),imdbRating=request?undefined:score('imdb',mdb);
  return {mdblist,simkl:simklScore,imdb:imdbRating,tmdb,tvmaze,hasScores:[mdblist,simklScore,imdbRating,tmdb,tvmaze].some(value=>value!=null)};
}

function RatingChip({onArtwork,children}:{onArtwork:boolean;children:React.ReactNode}){
  return onArtwork?<PosterBadgePill>{children}</PosterBadgePill>:<span className="tsugi-rating-chip">{children}</span>;
}
function Scores({ratings,base,onArtwork=false}:{ratings:ReturnType<typeof useRatings>;base?:React.ReactNode;onArtwork?:boolean}){
  if(!base&&!ratings.hasScores)return null;
  return <span className={onArtwork?'flex max-w-full flex-wrap justify-end gap-1 self-end':'tsugi-rating-badges'} data-ui="watch-rating-badges" data-placement={onArtwork?'artwork':undefined}>
    {base&&<RatingChip onArtwork={onArtwork}>{base}</RatingChip>}
    {ratings.imdb!=null&&<RatingChip onArtwork={onArtwork}><ProviderRating provider="imdb" label={t`IMDb`} value={ratings.imdb.toFixed(1)}/></RatingChip>}
    {ratings.tmdb!=null&&<RatingChip onArtwork={onArtwork}><ProviderRating provider="tmdb" label={t`TMDB`} value={ratings.tmdb.toFixed(1)}/></RatingChip>}
    {ratings.tvmaze!=null&&<RatingChip onArtwork={onArtwork}><ProviderRating provider="tvmaze" label={t`TVmaze`} value={ratings.tvmaze.toFixed(1)}/></RatingChip>}
    {ratings.mdblist!=null&&<RatingChip onArtwork={onArtwork}><ProviderRating provider="mdblist" label={t`MDBList`} value={Math.round(ratings.mdblist)+'%'}/></RatingChip>}
    {ratings.simkl!=null&&<RatingChip onArtwork={onArtwork}><ProviderRating provider="simkl" label={t`SIMKL`} value={ratings.simkl.toFixed(1)+'/10'}/></RatingChip>}
  </span>;
}

export function WatchRatingBadges({item,base,detail=false,imdbScore,onArtwork=false}:{item:WatchRatingItem;base?:React.ReactNode;detail?:boolean;imdbScore?:number;onArtwork?:boolean}){
  const ratings=useRatings(item,detail,imdbScore);
  return <Scores ratings={ratings} base={base} onArtwork={onArtwork}/>;
}

export function WatchPosterCard({ratingItem,...props}:PosterCardProps&{ratingItem:WatchRatingItem}){
  const ratings=useRatings(ratingItem,false);
  return <PosterCard {...props} badge={ratings.hasScores?undefined:props.badge} artworkBadges={ratings.hasScores?
    <Scores ratings={ratings} base={props.badge} onArtwork/>:undefined}/>;
}
