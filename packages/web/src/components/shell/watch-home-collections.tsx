import { MagicCardLight, useMagicCardSpotlight } from '@/components/magic-card';
import { ActionMorph } from '@/components/action-morph';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Carousel, CarouselContent, CarouselItem, CarouselPrevious, CarouselNext, useCarousel } from '@aiostreams/ui/carousel';
import { SelectionGlide } from './selection-glide';
import { TsugiIcon } from '@/components/tsugi-icons';
import { AddonError, loadTmdbDiscoveryCatalog, loadTmdbProviderCatalog, type CatalogPage } from '@/lib/hosts/shell/stremio';
import { homeProviderIds, homeProviders, homeGenres, type HomeProvider, type HomeGenre, type HomeDiscovery, type HomeWatchFilter, type HomeCollectionGroup } from '@/lib/hosts/shell/watch-home-layout';
import './watch-home-collections.css';

type Item=CatalogPage['items'][number];
// These genre scenes are deliberately text-free; the other genre covers already carry lettering.
const liveGenreArt=new Set<HomeGenre>(['comedy','crime','documentary','drama']);
// Every mark is vector except MGM+, which is supplied as a transparent 512px
// wordmark, not a crop from its previous full-card backdrop.
const serviceMarkFormat:Partial<Record<HomeProvider,'png'>>={'mgm-plus':'png'};
export type HomeCollectionTile={id:string;label:string}&(
  {kind:'provider';value:HomeProvider}|
  {kind:'discovery';value:HomeDiscovery;type?:Exclude<HomeWatchFilter,'all'>}
);
export type HomeCollectionSelection={group:HomeCollectionGroup;tile:HomeCollectionTile;opener:HTMLButtonElement};
export function homeCollectionGroupLabel(group:HomeCollectionGroup){
  return group==='discover-collections'?t`Discover`:group==='streaming-services'?t`Streaming Services`:t`Genres`;
}
function collectionTiles(group:HomeCollectionGroup):HomeCollectionTile[]{
  if(group==='discover-collections')return [
    {id:'new-movies',label:t`New Movies`,kind:'discovery',value:'new',type:'movie'},
    {id:'new-series',label:t`New Series`,kind:'discovery',value:'new',type:'series'},
    {id:'trending-movies',label:t`Trending Movies`,kind:'discovery',value:'trending',type:'movie'},
    {id:'trending-tv',label:t`Trending TV`,kind:'discovery',value:'trending',type:'series'},
    {id:'top-movies',label:t`Top Movies`,kind:'discovery',value:'top',type:'movie'},
    {id:'top-series',label:t`Top Series`,kind:'discovery',value:'top',type:'series'},
  ];
  if(group==='streaming-services')return homeProviderIds.map(value=>({id:value,label:homeProviders[value],kind:'provider',value}));
  const labels:Record<HomeGenre,string>={action:t`Action`,adventure:t`Adventure`,animation:t`Animation`,anime:t`Anime`,comedy:t`Comedy`,
    crime:t`Crime`,documentary:t`Documentary`,drama:t`Drama`,family:t`Family`,fantasy:t`Fantasy`};
  return homeGenres.map(value=>({id:value,label:labels[value],kind:'discovery',value}));
}
function CollectionTileArt({tile}:{tile:HomeCollectionTile}){
  const [unavailable,setUnavailable]=React.useState(false);
  if(tile.kind==='discovery'&&tile.type!==undefined){
    return <span className="tsugi-collection-cover-label" aria-hidden="true"><strong>{tile.label}</strong></span>;
  }
  if(tile.kind==='provider'){
    const asset='/design/watch/collections/services/'+tile.id+'.'+(serviceMarkFormat[tile.value]??'svg');
    return unavailable
      ?<span className="tsugi-collection-cover-label" aria-hidden="true"><strong>{tile.label}</strong></span>
      :<img className="tsugi-collection-service-mark" src={asset} alt="" loading="lazy" decoding="async" draggable={false} onError={()=>setUnavailable(true)}/>;
  }
  const liveTitle=liveGenreArt.has(tile.value as HomeGenre);
  const asset='/design/watch/collections/art/'+tile.id;
  return <>
    {!unavailable&&<img className="tsugi-collection-cover" src={asset+'.webp'}
      srcSet={asset+'-384.webp 384w, '+asset+'.webp '+(liveTitle?768:1280)+'w'}
      sizes="(max-width:560px) 57vw, (max-width:820px) 29vw, (max-width:1180px) 24vw, 16vw"
      alt="" loading="lazy" decoding="async" draggable={false} onError={()=>setUnavailable(true)}/>}
    {(liveTitle||unavailable)&&<span className="tsugi-collection-cover-label" data-genre-title aria-hidden="true"><strong>{tile.label}</strong></span>}
  </>;
}

function CollectionArrows(){
  const {canScrollPrev,canScrollNext}=useCarousel();
  if(!canScrollPrev&&!canScrollNext)return null;
  return <div className="tsugi-home-collection-arrows">
    <CarouselPrevious data-dir="previous" aria-label={t`Previous collections`}/>
    <CarouselNext data-dir="next" aria-label={t`Next collections`}/>
  </div>;
}
export function HomeCollectionRow({group,pinned,busy,onTogglePin,selection,select,children}:{
  group:HomeCollectionGroup;pinned:boolean;busy:boolean;onTogglePin():void;selection:HomeCollectionSelection|null;select(selection:HomeCollectionSelection):void;children?:React.ReactNode;
}){
  const heading=React.useId(),panel=React.useId();
  const label=homeCollectionGroupLabel(group),spotlight=useMagicCardSpotlight();
  return <section {...spotlight} className="tsugi-home-collections" aria-labelledby={heading} data-ui="watch-home-collections" data-collection-group={group}>
    <header className="tsugi-home-collection-heading">
      <h3 id={heading}>{label}</h3>
      <button type="button" className="tsugi-home-collection-pin" aria-label={t`Pin ${label}`} aria-pressed={pinned}
        title={pinned?t`Unpin ${label}`:t`Pin ${label}`} disabled={busy} onClick={onTogglePin}>
        <ActionMorph active={pinned} idle={<Trans>Pin</Trans>} selected={<Trans>Pinned</Trans>}/>
      </button>
    </header>
    <Carousel className="tsugi-home-collection-carousel" opts={{align:'start',dragFree:false}}>
      <CarouselContent contentClass="tsugi-home-collection-viewport" className="tsugi-home-collection-track">
        {collectionTiles(group).map(tile=>{
          const open=selection?.tile.id===tile.id;
          return <CarouselItem key={tile.id} className="tsugi-home-collection-slide">
            <button type="button" className="tsugi-home-collection-tile" data-magic-card="" data-collection-tile={tile.id} data-collection-art={tile.kind==='provider'?'service':tile.type===undefined?'genre':'discover'} aria-label={tile.label}
              aria-expanded={open} aria-controls={open?panel:undefined} onClick={event=>select({group,tile,opener:event.currentTarget})}>
              <CollectionTileArt tile={tile}/>
              <MagicCardLight/>
            </button>
          </CarouselItem>;
        })}
      </CarouselContent>
      <CollectionArrows/>
    </Carousel>
    {selection&&<div id={panel}>{children}</div>}
  </section>;
}
type CatalogResult={items:Item[];failed:boolean;auth:boolean};
export function HomeCollectionPanel({profileId,region,tile,initialFilter,active,close,renderItems}:{
  profileId:number;region:string;tile:HomeCollectionTile;initialFilter:HomeWatchFilter;active:boolean;close():void;renderItems(result:Item[]):React.ReactNode;
}){
  const heading=React.useId(),panel=React.useRef<HTMLElement>(null),title=React.useRef<HTMLHeadingElement>(null);
  const [filter,setFilter]=React.useState<HomeWatchFilter>(initialFilter);
  const [attempt,setAttempt]=React.useState(0);
  const [result,setResult]=React.useState<{key:string;value:CatalogResult}>();
  const fixed=tile.kind==='discovery'?tile.type:undefined;
  const mode=fixed??filter;
  const key=JSON.stringify([profileId,tile.id,mode,region,attempt]);
  React.useEffect(()=>{
    const section=panel.current;
    title.current?.focus({preventScroll:true});
    section?.scrollIntoView({block:'nearest',behavior:'instant'});
  },[tile.id]);
  React.useEffect(()=>{
    if(!active)return;
    let live=true;
    const types=mode==='all'?(['movie','series'] as const):[mode];
    void Promise.allSettled(types.map(type=>tile.kind==='provider'
      ?loadTmdbProviderCatalog(profileId,type,tile.value,region)
      :loadTmdbDiscoveryCatalog(profileId,type,tile.value))).then(results=>{
      if(!live)return;
      const lists=results.map(result=>result.status==='fulfilled'?result.value:[]);
      const items=Array.from({length:Math.max(...lists.map(list=>list.length))},(_,index)=>
        lists.flatMap(list=>list[index]?[list[index]]:[])).flat().slice(0,20);
      const failures=results.filter(entry=>entry.status==='rejected');
      const auth=failures.length>0&&failures.every(entry=>entry.reason instanceof AddonError&&entry.reason.code==='tmdb-auth');
      setResult({key,value:{items,failed:failures.length>0,auth}});
    });
    return ()=>{live=false;};
  },[active,key,mode,profileId,region,tile]);
  const feed=result?.key===key?result.value:undefined;
  return <section ref={panel} className="tsugi-home-collection-panel" data-ui="watch-home-collection-panel" data-open-collection={tile.id}
    aria-labelledby={heading} onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.stopPropagation();close();}}}>
    <div className="tsugi-home-collection-panel-header">
      <div>
        <h3 ref={title} data-focus="own" tabIndex={-1} id={heading}>{tile.label}</h3>
        {tile.kind==='provider'&&<small><Trans>Availability by JustWatch via TMDB</Trans></small>}
      </div>
      <div className="tsugi-home-collection-panel-tools">
        {!fixed&&<div className="tsugi-home-collection-types" aria-label={t`Catalogue media type`} role="group" data-selection-glide="border">
          {([['all',t`All titles`],['movie',t`Movies`],['series',t`Series`]] as const).map(([value,label])=>
            <button key={value} type="button" aria-pressed={mode===value} onClick={()=>setFilter(value)}>{label}</button>)}
          <SelectionGlide kind="border" selection={mode} keyboard/>
        </div>}
        <button type="button" className="tsugi-read-action tsugi-home-collection-close" aria-label={t`Close catalogue`} onClick={close}><TsugiIcon name="close"/></button>
      </div>
    </div>
    {feed&&feed.items.length>0?renderItems(feed.items):null}
    {!feed?<p className="tsugi-home-collection-state" role="status"><Trans>Loading catalogue…</Trans></p>
      :feed.auth?<p className="tsugi-home-collection-state" role="status"><Trans>Connect TMDB in Movies &amp; TV settings to browse this catalogue.</Trans></p>
      :feed.failed?<div className="tsugi-home-collection-state"><p role="status">{feed.items.length?<Trans>Some titles could not load.</Trans>:<Trans>Catalogue unavailable.</Trans>}</p>
        <button type="button" className="tsugi-read-action" onClick={()=>setAttempt(value=>value+1)}><Trans>Retry</Trans></button></div>
      :!feed.items.length?<p className="tsugi-home-collection-state" role="status"><Trans>No matching titles in this catalogue.</Trans></p>:null}
  </section>;
}
