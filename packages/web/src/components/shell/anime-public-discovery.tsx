import { BeuiNavigation } from '@/components/beui/navigation';
import { MagicCardLight, useMagicCardSpotlight } from '@/components/magic-card';
import { WatchPosterCard, WatchRatingBadges } from './watch-rating-badges';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { TENRAI_API } from '../../lib/tenrai';
import { animeScheduleDays,animeScheduleEndpoint,dailyBroadcasts,japanBroadcastDay,localAiringTime,type AnimeScheduleDay } from '@/lib/hosts/shell/anime-schedule';
import { ProviderRating } from '@/components/provider-mark';
import React from 'react';
import { watchLandscapeSources, watchPosterSources } from '@/lib/watch-poster-pattern';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { MediaRow } from '@/components/media/media-row';
import { Artwork, PosterArtworkOverlay } from '@/components/media/cards';
import { CardContextMenu,type CardContextAction } from '@/components/media/card-context-menu';
import { MovieGlyph } from '@/components/movie-icons';
import { publicAddonPoster, type CatalogPage } from '@/lib/hosts/shell/stremio';

type Item=CatalogPage['items'][number];
export type PublicAnimeItem=Item&{genres?:string[];format?:string;airing?:boolean;year?:number;season?:string;broadcast?:{day:string;time:string;timezone:string}};
type Shared={posterPattern?:string;showMalBadges?:boolean;busy:boolean;openTitle(item:Item):void;cardActions?(item:Item):CardContextAction[]};
type Overview={resume:React.ReactNode;openDiscover():void;openSeasonal():void;openSchedule():void;openFilms():void;openGenre(genre:string):void};
const uniqueItems=(items:PublicAnimeItem[])=>{
  const byId=new Map<string,PublicAnimeItem>();
  for(const item of items)if(!byId.has(item.id))byId.set(item.id,item);
  return [...byId.values()];
};
type Feed='airing'|'popular'|'films'|'upcoming';
// eslint-disable-next-line lingui/no-unlocalized-strings -- external provider format enum.
export const ANIME_MOVIE_FORMAT='Movie';
// Fixed, non-adult MAL genre IDs. Fetch one chosen genre on demand rather
// than biasing the overview with a single genre or requesting every genre.
// eslint-disable-next-line lingui/no-unlocalized-strings -- exact external genre names
const genreIds:Readonly<Record<string,number>>=Object.freeze({Action:1,Adventure:2,Comedy:4,Drama:8,Fantasy:10,Horror:14,Mystery:7,Romance:22,'Sci-Fi':24,'Slice of Life':36,Sports:30,Supernatural:37});
/* eslint-disable lingui/no-unlocalized-strings -- exact provider genre keys, with localized labels */
function genreOptions(){return [
  {name:'Action',label:t`Action`},{name:'Adventure',label:t`Adventure`},{name:'Comedy',label:t`Comedy`},{name:'Drama',label:t`Drama`},
  {name:'Fantasy',label:t`Fantasy`},{name:'Horror',label:t`Horror`},{name:'Mystery',label:t`Mystery`},{name:'Romance',label:t`Romance`},
  {name:'Sci-Fi',label:t`Sci-Fi`},{name:'Slice of Life',label:t`Slice of Life`},{name:'Sports',label:t`Sports`},{name:'Supernatural',label:t`Supernatural`},
];}
/* eslint-enable lingui/no-unlocalized-strings */
function knownGenre(value:string){return Object.hasOwn(genreIds,value);}

type FeedResult={items:PublicAnimeItem[];expires:number};
const cache=new Map<string,FeedResult>();
// Pace network starts, not cache hits or the completion of unrelated responses.
// A multi-page broadcast schedule joins the back of the queue after each page,
// so one slow feed cannot hold the other shelves hostage.
let nextPageAt=0;
let pageStarts=Promise.resolve();
function pacePage(signal:AbortSignal){
  const turn=pageStarts.then(async()=>{
    signal.throwIfAborted();
    const remaining=nextPageAt-performance.now();
    if(remaining>0)await new Promise<void>(resolve=>setTimeout(resolve,remaining));
    signal.throwIfAborted();
    nextPageAt=performance.now()+1250;
  });
  pageStarts=turn.catch(()=>{});
  return turn;
}
// eslint-disable-next-line lingui/no-unlocalized-strings -- External API rating enum.
const safeRatings=new Set(['G - All Ages','PG - Children','PG-13 - Teens 13 or older','R - 17+ (violence & profanity)']);
// eslint-disable-next-line lingui/no-unlocalized-strings -- External API format enum.
const formats=new Set(['TV','TV Special','OVA','ONA','Special','Movie']);
function object(value:unknown):Record<string,unknown>{
  return value&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:{};
}
function text(value:unknown,limit:number):string|undefined{
  if(typeof value!=='string')return undefined;
  const result=value.trim();
  return result&&result.length<=limit&&!Array.from(result).some(char=>{const code=char.charCodeAt(0);return code<32&&code!==9&&code!==10&&code!==13||code===127;})?result:undefined;
}
/** These are discovery identities, never guessed episode IDs or media URLs. */
export function parsePublicAnime(value:unknown,films=false):PublicAnimeItem[]{
  const data=object(value).data;
  if(!Array.isArray(data)||data.length>25)throw new Error('anime-response');
  const seen=new Set<number>();
  return data.flatMap(raw=>{
    const item=object(raw),id=item.mal_id,type=String(item.type),rating=String(item.rating);
    if(typeof id!=='number'||!Number.isSafeInteger(id)||id<1||id>2147483647||seen.has(id)||!safeRatings.has(rating)||!formats.has(type)||films&&type!=='Movie')return [];
    const name=text(item.title_english,512)??text(item.title,512);
    if(!name)return [];
    const images=object(item.images),jpg=object(images.jpg),webp=object(images.webp);
    // Keep the API's reviewed same-title variants. A valid CDN URL can still 404.
    const [poster,...posterAlternatives]=[...new Set([webp.large_image_url,jpg.large_image_url,webp.image_url,jpg.image_url].map(publicAddonPoster).filter((url):url is string=>!!url))];
    const description=text(item.synopsis,4096);
    seen.add(id);
    const malRating=typeof item.score==='number'&&Number.isFinite(item.score)&&item.score>0&&item.score<=10?item.score:undefined;
    const genres=Array.isArray(item.genres)?[...new Set(item.genres.slice(0,20).map(genre=>text(object(genre).name,80)).filter((genre):genre is string=>!!genre))]:[];
    const aired=object(item.aired),firstAir=object(object(aired.prop).from);
    const rawYear=item.year??firstAir.year;
    const year=typeof rawYear==='number'&&Number.isInteger(rawYear)&&rawYear>=1900&&rawYear<=2200?rawYear:undefined;
    const season=typeof item.season==='string'&&['winter','spring','summer','fall'].includes(item.season)?item.season:undefined;
    const broadcastInfo=object(item.broadcast),day=text(broadcastInfo.day,20),time=text(broadcastInfo.time,5),timezone=text(broadcastInfo.timezone,80);
    const broadcast=day&&time&&timezone&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?{day,time,timezone}:undefined;
    return [{id:'mal:'+id,mediaType:type==='Movie'?'movie':'series',name,malRating,format:type,airing:typeof item.airing==='boolean'?item.airing:undefined,genres,year,season,broadcast,...(year?{releaseInfo:String(year)}:{}),...(poster?{poster}:{}),...(posterAlternatives.length?{posterAlternatives}:{}),...(description?{description}:{})}];
  });
}
async function load(feed:Feed,signal:AbortSignal):Promise<PublicAnimeItem[]>{
  const hit=cache.get(feed);
  if(hit&&hit.expires>Date.now())return hit.items;
  const endpoint=feed==='airing'?'seasons/now?sfw=true&limit=25':feed==='popular'?'top/anime?filter=bypopularity&sfw=true&limit=25':feed==='films'?'top/anime?type=movie&sfw=true&limit=25':'seasons/upcoming?sfw=true&limit=25';
  const items=await requestPublicAnime(endpoint,feed==='films',signal);
  if(!signal.aborted)cache.set(feed,{items,expires:Date.now()+600000});
  return items;
}
export async function loadPublicAnimeGenre(genre:string,signal:AbortSignal):Promise<PublicAnimeItem[]>{
  if(!knownGenre(genre))return [];
  const key='genre:'+genreIds[genre],hit=cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.items;
  const items=(await requestPublicAnime('anime?genres='+genreIds[genre]+'&order_by=score&sort=desc&sfw=true&limit=25',false,signal))
    .filter(item=>item.genres?.includes(genre));
  if(!signal.aborted)cache.set(key,{items,expires:Date.now()+600000});
  return items;
}
async function requestPublicAnimePage(endpoint:string,films:boolean,signal:AbortSignal){
  await pacePage(signal);
  const response=await fetch(TENRAI_API+endpoint,{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(12000)])});
  if(!response.ok)throw new Error('anime-request');
  const raw=await response.text();
  if(raw.length>2000000)throw new Error('anime-response');
  const body:unknown=JSON.parse(raw);
  return {items:parsePublicAnime(body,films),more:object(object(body).pagination).has_next_page===true};
}
async function requestPublicAnime(endpoint:string,films:boolean,signal:AbortSignal):Promise<PublicAnimeItem[]>{
  return (await requestPublicAnimePage(endpoint,films,signal)).items;
}
// Cache by explicit weekday, not a floating "today" URL. Respect the
// existing public-feed request spacing and never silently truncate a day.
async function loadDailySchedule(day:AnimeScheduleDay,signal:AbortSignal):Promise<PublicAnimeItem[]>{
  const key='schedule:'+day,hit=cache.get(key);
  if(hit&&hit.expires>Date.now())return hit.items;
  const collected:PublicAnimeItem[]=[];
  for(let page=1;page<=8;page++){
    if(signal.aborted)throw new Error('anime-request');
    const result=await requestPublicAnimePage(animeScheduleEndpoint(day,page),false,signal);
    collected.push(...result.items);
    if(!result.more){
      const items=dailyBroadcasts(collected,day);
      if(!signal.aborted)cache.set(key,{items,expires:Date.now()+600000});
      return items;
    }
  }
  throw new Error('anime-schedule-limit');
}
/** Public title-only search: no account, profile, history or addon credentials.
 * The documented Tenrai query limit is 300 characters. Playback still resolves
 * the selected MAL identity through the existing reviewed metadata path. */
export function searchPublicAnime(query:string,films:boolean,signal:AbortSignal){
  const q=query.trim().slice(0,300);
  if(!q)return Promise.resolve([]);
  const params=new URLSearchParams({q,sfw:'true',limit:'25'});
  if(films)params.set('type','movie');
  return requestPublicAnime('anime?'+params.toString(),films,signal);
}
export async function loadExactPublicAnime(id:string,signal:AbortSignal){
  const match=/^mal:([1-9][0-9]{0,9})$/.exec(id);
  if(!match||Number(match[1])>2147483647)return;
  const response=await fetch(TENRAI_API+'anime/'+match[1],{credentials:'omit',referrerPolicy:'no-referrer',signal:AbortSignal.any([signal,AbortSignal.timeout(8000)])});
  if(!response.ok)return;
  const raw=await response.text();
  if(raw.length>200000)return;
  return parsePublicAnime({data:[object(JSON.parse(raw)).data]}).find(item=>item.id===id);
}
function PublicPoster({item,busy,posterPattern,showMalBadges,openTitle,cardActions}:Shared&{item:PublicAnimeItem}){
  return <WatchPosterCard nativeArtwork ratingItem={item} title={item.name} badge={showMalBadges!==false&&item.malRating!==undefined?<><ProviderRating provider="mal" label={t`MAL`} value={item.malRating.toFixed(1)}/></>:undefined} image={watchPosterSources(item,posterPattern)} subtitle={[item.year,item.genres?.[0]].filter(Boolean).join(' · ')||undefined} itemType={item.mediaType==='movie'?t`Movie`:t`Series`} disabled={busy} contextActions={cardActions?.(item)} onClick={()=>openTitle(item)}/>;
}
function PublicMeta({item}:{item:PublicAnimeItem}){
  return <div className="tsugi-discover-meta">{item.malRating!==undefined&&<span className="tsugi-discover-rating"><ProviderRating provider="mal" label={t`MAL`} value={item.malRating.toFixed(1)}/></span>}{item.year&&<span>{item.year}</span>}{item.format&&<span>{item.format}</span>}{!!item.genres?.length&&<span>{item.genres.slice(0,2).join(' · ')}</span>}</div>;
}
function QueueAction({item,cardActions}:{item:PublicAnimeItem;cardActions?:Shared['cardActions']}){
  const action=cardActions?.(item).find(entry=>entry.id==='queue');
  return action?<button className="tsugi-discover-icon tsugi-discover-save" type="button" aria-pressed={action.selected} disabled={action.disabled} onClick={action.run} aria-label={action.label} title={action.label}><MovieGlyph name={action.selected?'list':'add'}/></button>:null;
}
function PublicFeature({item,index,count,label,busy,posterPattern,cardActions,openTitle,lead=false}:Shared&{item:PublicAnimeItem;index:number;count:number;label:string;lead?:boolean}){
  return <article className="tsugi-discover-feature" data-lead={lead||undefined} data-magic-card={busy?undefined:""}>
    <div className="tsugi-discover-art"><Artwork eager src={[item.background,...watchPosterSources(item,posterPattern)].filter((url):url is string=>!!url)} alt=""/></div>
    <MagicCardLight/>
    <CardContextMenu title={item.name} actions={cardActions?.(item)} disabled={busy}><button type="button" className="tsugi-discover-feature-hit" disabled={busy} aria-label={item.name} onClick={()=>openTitle(item)}/></CardContextMenu>
    <span className="tsugi-discover-edition">{label}</span><span className="tsugi-discover-number">{String(index+1).padStart(2,'0')} / {String(count).padStart(2,'0')}</span>
    <div className="tsugi-discover-feature-copy"><PublicMeta item={item}/><h2>{item.name}</h2>{lead&&<>{item.description&&<p>{item.description}</p>}<div className="tsugi-discover-actions"><button className="tsugi-discover-button tsugi-discover-primary" type="button" disabled={busy} onClick={()=>openTitle(item)}><MovieGlyph name="tv"/><Trans>Anime details</Trans></button><QueueAction item={item} cardActions={cardActions}/></div></>}</div>
  </article>;
}
function PublicTile({item,...shared}:Shared&{item:PublicAnimeItem}){
  return <article className="tsugi-discover-tile">
    <CardContextMenu title={item.name} actions={shared.cardActions?.(item)} disabled={shared.busy}>
      <button type="button" className="tsugi-discover-tile-main" disabled={shared.busy} aria-label={item.name} onClick={()=>shared.openTitle(item)}>
        <div className="tsugi-discover-tile-art"><div className="tsugi-discover-art"><Artwork src={watchLandscapeSources(item,shared.posterPattern,item.background,...watchPosterSources(item))} alt=""/></div>{item.airing&&<span className="tsugi-discover-edition"><Trans>Airing</Trans></span>}
          <PosterArtworkOverlay badges={<WatchRatingBadges item={item} onArtwork base={shared.showMalBadges!==false&&item.malRating!==undefined?<ProviderRating provider="mal" label={t`MAL`} value={item.malRating.toFixed(1)}/>:undefined}/>}/>
        </div>
        <div className="tsugi-discover-tile-copy"><h3>{item.name}</h3><PublicMeta item={{...item,malRating:undefined}}/>{item.description&&<p>{item.description}</p>}</div>
      </button>
    </CardContextMenu><QueueAction item={item} cardActions={shared.cardActions}/>
  </article>;
}
function AiringRows({items,preview=false,canFollow=false,followed,onFollow,broadcastDay,showLocal=false,...shared}:Shared&{
  items:PublicAnimeItem[];preview?:boolean;canFollow?:boolean;followed?:ReadonlySet<string>;
  onFollow?(item:PublicAnimeItem):void;broadcastDay?:AnimeScheduleDay;showLocal?:boolean;
}){
  return <div className="tsugi-anime-air-list" data-ui={preview?'anime-schedule-preview':'anime-schedule-rows'}>{items.map(item=>{
    const local=showLocal&&broadcastDay&&item.broadcast?localAiringTime(broadcastDay,item.broadcast.time,item.broadcast.timezone):undefined;
    const title=item.name, follows=followed?.has(item.id)??false;
    const row=<CardContextMenu title={title} actions={shared.cardActions?.(item)} disabled={shared.busy}>
      <button className="tsugi-anime-air-row" type="button" aria-label={title} aria-description={t`Scheduled broadcast`} disabled={shared.busy} onClick={()=>shared.openTitle(item)}>
        {preview&&<span className="tsugi-anime-air-strip" aria-hidden="true"><Artwork eager src={watchPosterSources(item,shared.posterPattern)} alt=""/></span>}
        <span className="tsugi-anime-air-art"><Artwork eager src={watchPosterSources(item,shared.posterPattern)} alt=""/></span>
        <span className="tsugi-anime-row-copy"><strong>{title}</strong><small>{local??(item.broadcast?[item.broadcast.day,item.broadcast.time,item.broadcast.timezone].join(' · '):t`Schedule not available`)}</small></span>
        <span data-ui="anime-airing-status" className="tsugi-anime-air-badge"><Trans>Scheduled</Trans></span>
        {shared.showMalBadges!==false&&item.malRating!==undefined&&<span data-ui="poster-card-badge" className="tsugi-anime-row-score"><ProviderRating provider="mal" label={t`MAL`} value={item.malRating.toFixed(1)}/></span>}
      </button>
    </CardContextMenu>;
    return canFollow?<div key={item.id} className="tsugi-airing-follow-row">{row}
      <button type="button" className="tsugi-read-action tsugi-airing-follow-action" aria-pressed={follows}
        aria-label={follows?t`Unfollow ${title}`:t`Follow ${title}`} disabled={shared.busy} onClick={()=>onFollow?.(item)}>
        <span aria-hidden="true" data-off><Trans>Follow</Trans></span><span aria-hidden="true" data-on><Trans>Following</Trans></span>
      </button>
    </div>:<React.Fragment key={item.id}>{row}</React.Fragment>;
  })}</div>;
}
function RankedAnime({items,onBrowse,...shared}:Shared&{items:PublicAnimeItem[];onBrowse():void}){
  if(!items.length)return null;
  return <section className="tsugi-anime-ranked" data-ui="anime-ranked"><header className="tsugi-discover-section-head"><h2><Trans>Popular anime</Trans></h2><button type="button" className="tsugi-watch-text-action" onClick={onBrowse}><Trans>View all</Trans><MovieGlyph name="forward"/></button></header>
    <div className="tsugi-anime-rank-grid" data-count={Math.min(items.length,5)}>{items.slice(0,5).map((item,index)=><CardContextMenu key={item.id} title={item.name} actions={shared.cardActions?.(item)} disabled={shared.busy}><button type="button" aria-label={item.name} className="tsugi-anime-rank-card" data-rank={index+1} disabled={shared.busy} onClick={()=>shared.openTitle(item)}>
      <div className="tsugi-anime-rank-art"><Artwork eager src={watchPosterSources(item,shared.posterPattern)} alt=""/></div><span className="tsugi-anime-rank-number" aria-hidden="true">{String(index+1).padStart(2,'0')}</span>
      <PosterArtworkOverlay caption={<div className="tsugi-anime-rank-copy"><strong>{item.name}</strong><small>{[item.format,item.genres?.[0],item.year].filter(Boolean).join(' · ')}</small></div>}
        badges={<WatchRatingBadges item={item} onArtwork base={shared.showMalBadges!==false&&item.malRating!==undefined?<span className="tsugi-anime-rank-score"><ProviderRating provider="mal" label={t`MAL`} value={item.malRating.toFixed(1)}/></span>:undefined}/>} />
    </button></CardContextMenu>)}</div>
  </section>;
}
function seasonTitle(item?:PublicAnimeItem){
  if(!item?.year||!item.season)return t`Current season`;
  const year=item.year;
  return item.season==='winter'?t`Winter ${year}`:item.season==='spring'?t`Spring ${year}`:item.season==='summer'?t`Summer ${year}`:t`Fall ${year}`;
}
const emptyFollows:ReadonlySet<string>=new Set<string>();
export function PublicAnimeDiscovery({posterPattern,showMalBadges=true,initialGenre='',initialFormat='',seasonal=false,active,busy,openTitle,onFeatured,cardActions,overview,schedule=false,follows=emptyFollows,onFollow,openFollowing}:Shared&{
  initialGenre?:string;initialFormat?:string;seasonal?:boolean;active:boolean;onFeatured?(items:PublicAnimeItem[]):void;overview?:Overview;schedule?:boolean;
  follows?:ReadonlySet<string>;onFollow?(item:PublicAnimeItem):void;openFollowing?():void;
}){
  const spotlight=useMagicCardSpotlight();
  const feeds:Feed[]=schedule?[]:seasonal?['airing','upcoming']:['airing','popular','films','upcoming'];
  const [rows,setRows]=React.useState<Partial<Record<Feed,PublicAnimeItem[]>>>({});
  const [errors,setErrors]=React.useState<Feed[]>([]);
  const [retry,setRetry]=React.useState(0);
  const [today,setToday]=React.useState(japanBroadcastDay);
  const [scheduleDay,setScheduleDay]=React.useState<AnimeScheduleDay|'today'>('today');
  const [showFollowed,setShowFollowed]=React.useState(false);
  const day=schedule&&scheduleDay!=='today'?scheduleDay:today;
  const [daily,setDaily]=React.useState<{day:AnimeScheduleDay;items:PublicAnimeItem[];error:boolean}|null>(null);
  const hasOverview=!!overview;
  React.useEffect(()=>{
    if(!active||(!hasOverview&&!schedule))return;
    const update=()=>setToday(japanBroadcastDay());
    update();
    const timer=window.setInterval(update,30000);
    window.addEventListener('focus',update);
    return()=>{window.clearInterval(timer);window.removeEventListener('focus',update);};
  },[active,hasOverview,schedule]);
  const [genre,setGenre]=React.useState(initialGenre);
  const [genreResult,setGenreResult]=React.useState<{genre:string;items:PublicAnimeItem[];error:boolean}|null>(null);
  const [genreRetry,setGenreRetry]=React.useState(0);
  const [sort,setSort]=React.useState<'provider'|'rating'|'newest'|'name'>('provider');
  const [format,setFormat]=React.useState(initialFormat);
  const [status,setStatus]=React.useState<'all'|'airing'|'other'>('all');
  const [layout,setLayout]=React.useState<'editorial'|'poster'>('editorial');
  const [season,setSeason]=React.useState<'airing'|'upcoming'>('airing');
  const [visible,setVisible]=React.useState(24);
  const catalogueRef=React.useRef<HTMLElement>(null);
  const focusCatalogue=React.useRef(false);
  React.useEffect(()=>{setVisible(24);if(focusCatalogue.current){focusCatalogue.current=false;catalogueRef.current?.focus({preventScroll:true});catalogueRef.current?.scrollIntoView({block:'start'});}},[genre,sort,format,status,layout,season]);
  const remoteGenre=!seasonal&&!schedule&&!overview&&knownGenre(genre);
  React.useEffect(()=>{
    if(!active||remoteGenre)return;
    // A selected supported genre is its own bounded request, not another
    // request competing with the overview feeds.
    const controller=new AbortController();
    const requested:(Feed|'daily')[]=schedule?['daily']:seasonal?['airing','upcoming']:hasOverview?['airing','daily','popular','films','upcoming']:['airing','popular','films','upcoming'];
    if(hasOverview||schedule)setDaily(null);
    void (async()=>{
      // Let a discarded mount clean up before starting the provider request.
      // React's development replay would otherwise start and abort a duplicate.
      await Promise.resolve();
      if(controller.signal.aborted)return;
      await Promise.all(requested.map(async feed=>{
        if(feed==='daily'){
          try{
            const items=await loadDailySchedule(day,controller.signal);
            if(!controller.signal.aborted)setDaily({day,items,error:false});
          }catch{if(!controller.signal.aborted)setDaily({day,items:[],error:true});}
        }else{
          try{
            const items=await load(feed,controller.signal);
            if(!controller.signal.aborted){setRows(old=>({...old,[feed]:items}));setErrors(old=>old.filter(key=>key!==feed));}
          }catch{if(!controller.signal.aborted)setErrors(old=>old.includes(feed)?old:[...old,feed]);}
        }
      }));
    })();
    return()=>controller.abort();
  },[active,seasonal,schedule,retry,remoteGenre,hasOverview,day]);
  React.useEffect(()=>{
    if(!active||!remoteGenre)return;
    const controller=new AbortController();setGenreResult(null);
    // Briefly coalesce rapid filter selections and yield to any cancelled feed.
    const timer=setTimeout(()=>{void loadPublicAnimeGenre(genre,controller.signal).then(items=>{
      if(!controller.signal.aborted)setGenreResult({genre,items,error:false});
    }).catch(()=>{if(!controller.signal.aborted)setGenreResult({genre,items:[],error:true});});},1250);
    return()=>{clearTimeout(timer);controller.abort();};
  },[active,remoteGenre,genre,genreRetry]);
  // Reuse every confirmed airing title in the bounded current-season page.
  // The hero does not need another provider request or invented filler.
  React.useEffect(()=>{if(active&&onFeatured&&rows.airing!==undefined)onFeatured(rows.airing.filter(item=>item.airing===true));},[active,onFeatured,rows.airing]);
  const shared={posterPattern,showMalBadges,busy,openTitle,cardActions};
  const basePool=uniqueItems((seasonal?[season]:feeds).flatMap(feed=>rows[feed]??[]));
  const chosenGenre=remoteGenre&&genreResult?.genre===genre?genreResult:null;
  const pool=remoteGenre?uniqueItems([...(chosenGenre?.items??[]),...basePool.filter(item=>item.genres?.includes(genre))]):basePool;
  const options=genreOptions();
  const genres=[...new Set([...(!seasonal?options.map(option=>option.name):[]),...basePool.flatMap(item=>item.genres??[])])].sort((a,b)=>a.localeCompare(b));
  const formatsAvailable=[...new Set([...(!seasonal?[ANIME_MOVIE_FORMAT]:[]),...(format?[format]:[]),...pool.flatMap(item=>item.format?[item.format]:[])])];
  const dayResult=daily?.day===day?daily:null;
  const scheduled=dayResult?.items??[];
  const preview=scheduled.slice(0,3);
  const visibleSchedule=showFollowed?scheduled.filter(item=>follows.has(item.id)):scheduled;
  const weekdayLabels:Record<AnimeScheduleDay,string>={sunday:t`Sunday`,monday:t`Monday`,tuesday:t`Tuesday`,wednesday:t`Wednesday`,thursday:t`Thursday`,friday:t`Friday`,saturday:t`Saturday`};
  const scheduleState=<p className="tsugi-anime-empty" role="status">{dayResult?.error?<><Trans>Broadcast schedule unavailable.</Trans> <button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={()=>setRetry(n=>n+1)}><Trans>Retry</Trans></button></>:dayResult?<Trans>No confirmed broadcasts for this day.</Trans>:<Trans>Loading broadcast schedule…</Trans>}</p>;
  const results=pool.filter(item=>(!genre||item.genres?.includes(genre))&&(!format||item.format===format)&&(status==='all'||(status==='airing'?item.airing===true:item.airing===false)));
  if(sort==='rating')results.sort((a,b)=>(b.malRating??0)-(a.malRating??0));
  else if(sort==='newest')results.sort((a,b)=>(b.year??0)-(a.year??0));
  else if(sort==='name')results.sort((a,b)=>a.name.localeCompare(b.name));
  const filtered=!!genre||!!format||status!=='all'||sort!=='provider';
  const resultCount=results.length;
  const knownAiring=pool.some(item=>item.airing!==undefined);
  const pending=remoteGenre?!chosenGenre:feeds.some(feed=>!rows[feed]&&!errors.includes(feed));
  const editorial=uniqueItems([...(rows.airing??[]).slice(0,1),...(rows.upcoming??[]).slice(0,1),...(rows.popular??[]).slice(0,3)]).slice(0,3);
  const seasonLabel=seasonTitle(rows.airing?.find(item=>item.season&&item.year));
  const reset=()=>{setGenre('');setSort('provider');setFormat('');setStatus('all');};
  // eslint-disable-next-line lingui/no-unlocalized-strings -- exact provider genre identifiers, not translated filter values.
  const moodOptions=[{genre:'Action',label:t`Adrenaline`,key:'action'},{genre:'Mystery',label:t`After hours`,key:'mystery'},{genre:'Drama',label:t`A quiet moment`,key:'drama'},{genre:'Fantasy',label:t`Other worlds`,key:'fantasy'}].flatMap(mood=>{const item=pool.find(row=>row.genres?.includes(mood.genre));return item?[{...mood,item}]:[];});
  const controls=<div className="tsugi-discover-catalogue-actions" data-ui="anime-catalogue-controls">
    <div className="tsugi-watch-filter-controls">
      <select className="tsugi-menu-select" aria-label={t`Anime format`} value={format} onChange={e=>setFormat(e.target.value)}><option value=""><Trans>All formats</Trans></option>{formatsAvailable.map(value=><option value={value} key={value}>{value}</option>)}</select>
      {!seasonal&&<select className="tsugi-menu-select" aria-label={t`Anime status`} value={status} onChange={e=>setStatus(e.target.value as typeof status)}><option value="all"><Trans>All statuses</Trans></option><option value="airing"><Trans>Airing</Trans></option><option value="other"><Trans>Not airing</Trans></option></select>}
      <select className="tsugi-menu-select" aria-label={t`Sort anime`} value={sort} onChange={e=>setSort(e.target.value as typeof sort)}><option value="provider"><Trans>Catalogue order</Trans></option><option value="rating"><Trans>Rating</Trans></option><option value="newest"><Trans>Newest</Trans></option><option value="name"><Trans>A–Z</Trans></option></select>
    </div>
    <div className="tsugi-watch-text-tabs" role="group" data-selection-glide="border" data-glide-finish="cinematic" aria-label={t`Anime catalogue layout`}><button type="button" aria-pressed={layout==='editorial'} onClick={()=>setLayout('editorial')}><Trans>Editorial</Trans></button><button type="button" aria-pressed={layout==='poster'} onClick={()=>setLayout('poster')}><Trans>Posters</Trans></button><SelectionGlide kind="border" selection={layout} keyboard/></div>
  </div>;
  return <section className="tsugi-anime-public" data-ui="anime-public-discovery">
    {overview?<><div className="tsugi-anime-front-middle">
      <section className="tsugi-anime-air-zone"><header className="tsugi-discover-section-head"><h2><Trans>Airing today</Trans></h2><button type="button" className="tsugi-watch-text-action" onClick={overview.openSchedule}><Trans>Full schedule</Trans><MovieGlyph name="forward"/></button></header>
        <button type="button" className="tsugi-anime-season-cover" onClick={overview.openSeasonal} disabled={busy}>{rows.airing?.[0]&&<div className="tsugi-anime-season-art"><Artwork src={watchPosterSources(rows.airing[0],posterPattern)} alt=""/></div>}<span><small><Trans>Seasonal anime</Trans></small><strong>{seasonLabel}</strong></span><MovieGlyph name="forward"/></button>
        <p className="tsugi-watch-muted text-xs">{weekdayLabels[today]} · <Trans>Japan time</Trans></p>
        {preview.length?<AiringRows items={preview} preview {...shared}/>:scheduleState}
      </section>
      {overview.resume}
    </div>
    <RankedAnime items={rows.popular??[]} onBrowse={overview.openDiscover} {...shared}/>
    {editorial.length>0&&<section className="tsugi-anime-editorial"><header className="tsugi-discover-section-head"><h2><Trans>Explore anime</Trans></h2><button type="button" className="tsugi-watch-text-action" onClick={overview.openDiscover}><Trans>View all</Trans><MovieGlyph name="forward"/></button></header><div {...spotlight} className="tsugi-anime-editorial-grid" data-count={editorial.length}>{editorial.map((item,index)=><PublicFeature key={item.id} item={item} index={index} count={editorial.length} label={item.airing?t`Airing`:item.format??t`Anime`} {...shared}/>)}</div></section>}
    <section data-ui="anime-genre-discovery"><header className="tsugi-discover-section-head"><h2><Trans>Browse by genre</Trans></h2></header>
      <BeuiNavigation<string> className="tsugi-anime-genre-actions" label={t`Browse by genre`} value="" choices={[{value:"",label:t`All genres`,disabled:busy},...options.map(option=>({value:option.name,label:option.label,disabled:busy}))]} onChange={overview.openGenre}/>
    </section>
    {(['films','upcoming'] as const).filter(feed=>rows[feed]?.length!==0).map(feed=><MediaRow key={feed} contained animateCards={false} shape="poster" title={feed==='films'?t`Anime films`:t`Upcoming season`} action={feed==='films'?<button type="button" className="tsugi-watch-text-action" onClick={overview.openFilms}><Trans>View all</Trans><MovieGlyph name="forward"/></button>:undefined} loading={!rows[feed]&&!errors.includes(feed)}>{rows[feed]?.map(item=><PublicPoster key={item.id} item={item} {...shared}/>)}</MediaRow>)}
    </>:schedule?<><header className="tsugi-discover-intro"><h1><Trans>Airing schedule</Trans></h1><select className="tsugi-menu-select" aria-label={t`Broadcast day`} value={scheduleDay} onChange={event=>setScheduleDay(event.target.value as AnimeScheduleDay|'today')}><option value="today"><Trans>Today</Trans></option>{animeScheduleDays.map(value=><option key={value} value={value}>{weekdayLabels[value]}</option>)}</select></header>
      {onFollow&&<div className="tsugi-watch-text-tabs" role="group" data-selection-glide="border" data-glide-finish="cinematic" aria-label={t`Schedule view`}>
        <button type="button" aria-pressed={!showFollowed} onClick={()=>setShowFollowed(false)}><Trans>All broadcasts</Trans></button>
        <button type="button" aria-pressed={showFollowed} onClick={()=>setShowFollowed(true)}><Trans>My Airing</Trans></button>
        {openFollowing&&<button type="button" data-glide-action onClick={openFollowing}><Trans>View all followed anime</Trans></button>}
      <SelectionGlide kind="border" selection={String(showFollowed)} keyboard/></div>}
      <p className="tsugi-watch-muted">{weekdayLabels[day]} · {showFollowed?<Trans>Japan broadcast day, with times shown in your timezone where known.</Trans>:<Trans>Japan time. Provider-reported broadcast times are not guaranteed stream release times.</Trans>}</p>
      {visibleSchedule.length?<AiringRows items={visibleSchedule} {...shared} canFollow={!!onFollow} followed={follows} onFollow={onFollow} showLocal={showFollowed} broadcastDay={day}/>
        :showFollowed&&dayResult&&!dayResult.error?<p role="status" className="tsugi-anime-empty">{follows.size?<Trans>No followed shows are on this broadcast day.</Trans>:<Trans>Follow a show in All broadcasts to see it here.</Trans>}</p>:scheduleState}</>:<>
      <header className="tsugi-discover-intro"><h1>{seasonal?season==='airing'?seasonLabel:t`Upcoming season`:t`Discover anime`}</h1>{!seasonal&&<button className="tsugi-discover-button" type="button" disabled={busy||!results.length} onClick={()=>{const item=results[Math.floor(Math.random()*results.length)];if(item)openTitle(item);}}><MovieGlyph name="discover"/><Trans>Surprise me</Trans></button>}</header>
      {!seasonal&&!filtered&&editorial.length>0&&<section {...spotlight} className="tsugi-discover-bento" data-ui="anime-discover-bento" data-count={editorial.length}>{editorial.map((item,index)=><PublicFeature key={item.id} item={item} index={index} count={editorial.length} lead={index===0} label={item.airing?t`Airing`:item.format??t`Anime`} {...shared}/>)}</section>}
      {seasonal&&<div className="tsugi-anime-season-panel"><div className="tsugi-watch-text-tabs" role="group" data-selection-glide="border" data-glide-finish="cinematic" aria-label={t`Anime season`}><button type="button" aria-pressed={season==='airing'} onClick={()=>{setSeason('airing');reset();}}><Trans>Current season</Trans></button><button type="button" aria-pressed={season==='upcoming'} onClick={()=>{setSeason('upcoming');reset();}}><Trans>Upcoming season</Trans></button><SelectionGlide kind="border" selection={season} keyboard/></div>{controls}</div>}
      {!seasonal&&!filtered&&moodOptions.length>0&&<section className="tsugi-anime-moods" data-ui="anime-mood-discovery">
        <header className="tsugi-discover-section-head"><h2><Trans>Browse by mood</Trans></h2></header>
        <div className="tsugi-discover-mood-grid">{moodOptions.map(({genre,label,key,item})=><button type="button" className="tsugi-discover-mood" key={key} data-mood={key} disabled={busy} onClick={()=>{focusCatalogue.current=true;setGenre(genre);}}><div className="tsugi-discover-art"><Artwork src={watchPosterSources(item,posterPattern)} alt=""/></div><strong>{label}</strong><small>{genre}</small><MovieGlyph name="forward"/></button>)}</div>
      </section>}
      {seasonal&&<div className="tsugi-anime-stat-grid"><div><small><Trans>Anime in lineup</Trans></small><strong>{rows[season]?.length??'—'}</strong></div><div><small><Trans>Confirmed airing</Trans></small><strong>{knownAiring?pool.filter(item=>item.airing).length:'—'}</strong></div></div>}
      <section ref={catalogueRef} tabIndex={-1} className="tsugi-discover-catalogue tsugi-anime-catalogue" data-ui="anime-catalogue">
        <header className="tsugi-discover-section-head tsugi-anime-catalogue-head">
          <div className="tsugi-discover-catalogue-title">
            <h2>{seasonal?t`Season lineup`:t`Anime catalogue`}</h2>
            <span className="tsugi-watch-muted" aria-live="polite"><Trans>{resultCount} titles</Trans></span>
            {filtered&&<button type="button" className="tsugi-watch-text-action tsugi-anime-clear-filters" onClick={()=>{focusCatalogue.current=true;reset();}}><Trans>Clear filters</Trans></button>}
          </div>
          {!seasonal&&controls}
        </header>
        {!!genres.length&&<nav className="tsugi-anime-genre-actions" aria-label={t`Anime genres`}><BeuiNavigation<string> label={t`Anime genres`} value={genre} onChange={setGenre} choices={[{value:"",label:t`All genres`},...genres.map(value=>({value,label:options.find(option=>option.name===value)?.label??value}))]}/></nav>}
        <div className={layout==='poster'?'tsugi-anime-poster-grid':seasonal?'tsugi-anime-season-grid':'tsugi-anime-mosaic'} data-layout={layout}>{results.slice(0,visible).map(item=>layout==='poster'?<PublicPoster key={item.id} item={item} {...shared}/>:<PublicTile key={item.id} item={item} {...shared}/>)}</div>
        {!results.length&&!pending&&<p className="tsugi-anime-empty"><Trans>No anime in this selection.</Trans></p>}
        {visible<results.length&&<button type="button" className="tsugi-discover-button tsugi-discover-more" onClick={()=>setVisible(n=>n+24)}><Trans>Load more anime</Trans><MovieGlyph name="forward"/></button>}
      </section>
    </>}
    {pending&&<p role="status" className="tsugi-watch-muted"><Trans>Loading anime catalogues…</Trans></p>}
    {chosenGenre?.error&&<p role="status" className="tsugi-watch-muted"><Trans>Genre catalogue unavailable. Showing any matching loaded titles.</Trans> <button type="button" className="tsugi-watch-text-action" onClick={()=>setGenreRetry(n=>n+1)}><Trans>Retry</Trans></button></p>}
    {!remoteGenre&&errors.length>0&&<p className="tsugi-watch-muted" role="status"><Trans>Some public anime catalogues are unavailable.</Trans> <button type="button" className="tsugi-watch-text-action" onClick={()=>{setErrors([]);setRetry(n=>n+1);}}><Trans>Retry</Trans></button></p>}
    <p className="tsugi-watch-muted"><Trans>Anime discovery by Tenrai / MyAnimeList. No account or addon is required to browse. Playback uses your connected sources.</Trans></p>
  </section>;
}
