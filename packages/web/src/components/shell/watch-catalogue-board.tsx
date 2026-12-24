import { CachedImage } from '@/components/cached-image';
import { WatchIcon, type SidebarIconName } from './watch-icons';
import { LiquidHeart, Segments } from './watch-motion';
import { magneticAction } from '@/components/interaction-motion';
import { appearanceStyle, artworkQuality, CardPreferences, useAppearance, type Appearance } from './watch-preferences';
import { WatchPosterCard } from './watch-rating-badges';
import { ProviderRating } from '@/components/provider-mark';
import { useDesktopArea } from '@/lib/desktop-area';
import { ScrollRoot, useNear, watch } from '@/hooks/use-in-view';
import React from 'react';
import { FiArrowUpRight, FiFilm, FiPause, FiPlay, FiRefreshCw } from 'react-icons/fi';
import { ownDirectionalKeys, useAction, usingGamepad } from '@/lib/input/dispatch';
import { ControllerSearchKeyboard } from './controller-ui';
import { watchLandscapeSources, watchPosterSources } from '@/lib/watch-poster-pattern';
import { createPortal } from 'react-dom';
import { searchPublicAnime } from './anime-public-discovery';
import type { WatchFollow } from '@/lib/hosts/shell/watch-following';
import type { WatchCollections } from '@/lib/hosts/shell/stremio';
import { SeriesDiscovery } from './series-discovery';
import { searchTvmaze } from '@/lib/hosts/shell/tvmaze';
import { LuGripVertical } from 'react-icons/lu';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { MovieGlyph} from '@/components/movie-icons';
import { TsugiIcon } from '@/components/tsugi-icons';
import { SpotlightField } from './search-controls';
import { Artwork, WideCard } from '@/components/media/cards';
import { CardContextMenu,CardContextMenuHost,CardContextMenuPortal,type CardContextAction } from '@/components/media/card-context-menu';
import { historyCardActions } from './watch-history-actions';
import { WatchNextEpisodeShelf,type WatchHistoryMenuDestination,type WatchHistoryOpenMode } from './watch-next-episode-shelf';
import { BackdropFrame } from '@/components/media/hero';
import { Button } from '@aiostreams/ui/button';
import { CardGrid, MediaRow } from '@/components/media/media-row';
import { publicCinemeta, loadAddonCatalog, listWatchHistory, searchTmdb, loadTmdbTitle, loadTmdbPopular, cachedTmdbPopular, invalidateTmdbPopular, invalidateHomeProviderCatalogues, type TmdbTitle, type AddonMetadata, type AddonSource, type CatalogPage, type WatchHistoryEntry, type WatchProgress } from '@/lib/hosts/shell/stremio';
import { rankCatalogueSearch, searchAliasTargets, readWatchSearchSource, selectedWatchSearchSource, watchAddonDisplayName } from '@/lib/hosts/shell/watch-search';
import './watch-catalogue-board.css';
import './watch-search-palette.css';
import './apple-spotlight.css';
import { useWatchResumeArtwork } from '@/lib/hosts/shell/watch-artwork';
import { chooseWatchFeatured, watchResumePresentation, watchCountryFromLocales } from '@/lib/hosts/shell/watch-presentation';

import { readWatchHomeLayout,writeWatchHomeLayout,normalizeWatchHomeLayout,moveWatchHomeSection,placeWatchHomeSection,toggleWatchHomeSection,toggleWatchHomePin, isHomeCollectionGroup, type HomeWatchFilter, type HomeSection,type WatchHomeLayout } from '@/lib/hosts/shell/watch-home-layout';

import { HomeCollectionPanel, HomeCollectionRow, homeCollectionGroupLabel, type HomeCollectionSelection } from './watch-home-collections';

type Item=CatalogPage['items'][number];
type Scope='all'|'anime'|'anime-films';
type Kind='all'|'movie'|'series'|'anime';
type Target={key:string;source:AddonSource;catalog:AddonSource['manifest']['catalogs'][number];extras:Record<string,string>};
type Row={page?:CatalogPage;error?:boolean;loading?:boolean;skip:number;pageSkip?:number;repeated?:boolean};
type Props={
  profileId:number;collections?:WatchCollections;following?:readonly WatchFollow[];posterPattern?:string;sources:AddonSource[];busy:boolean;active:boolean;paused:boolean;
  scope?:Scope;includeHistory?:boolean;seriesDiscovery?:boolean;calendarOnly?:boolean;resumeOnly?:boolean;browseNavigation?:React.ReactNode;viewContinue?():void;initialQuery?:string;initialKind?:Kind;searchMount?:HTMLElement|null;homeLayoutMount?:HTMLElement|null;searchOnly?:boolean;run(work:()=>Promise<void>):Promise<void>;
  cardActions?(item:Item):CardContextAction[];
  openTitle(item:Item,sourceId?:number,opener?:HTMLElement):void;openHistory?(progress:WatchProgress,metadata?:AddonMetadata,mode?:WatchHistoryOpenMode,opener?:HTMLElement):void;historyMenuDestination?:WatchHistoryMenuDestination;openAddons():void;
};
const BATCH=6;
// Keep only the most recent Home in memory. Never persist addon responses,
// source credentials or history to browser storage. Search has its own lifecycle.
type HomeSnapshot={
  key:string;expires:number;limit:number;rows:Record<string,Row>;resume:WatchHistoryEntry[];
};
let recentHome:HomeSnapshot|undefined;
const HOME_TTL=5*60_000;
const HOME_ROW_LIMIT=48;
function restoreHome(key:string|undefined){
  if(!key||recentHome?.key!==key||recentHome.expires<=Date.now())return;
  return recentHome;
}
// Start artwork within one shelf of the viewport, including during active scrolling.
const HOME_ARTWORK_MARGIN='360px 0px';
const PARALLEL=4;
const RESULT_BATCH=48;
const matchesSearchKind=(mediaType:string,kind:Kind)=>kind==='all'||kind==='anime'||mediaType===kind||mediaType==='anime.'+kind;
const animeWord=/(^|[^a-z])(anime|mal|anilist|kitsu|crunchyroll|funimation)([^a-z]|$)/i;

// The Board requests declared catalogues that can be queried without
// guessing required filters. Search only calls catalogues declaring search.
// Anime rows require an anime declaration, label or exact genre option.
export function catalogueTargets(sources:AddonSource[],scope:Scope,kind:Kind,query:string,exclusive=false):Target[]{
  const rows:Target[]=[];
  const available=!exclusive&&scope==='all'&&kind!=='anime'&&!sources.some(s=>s.enabled&&s.manifest.id===publicCinemeta.manifest.id)?[...sources,publicCinemeta]:sources;
  for(const source of available){
    if(!source.enabled||source.manifest.adult||source.manifest.configurationRequired||query&&!exclusive&&!source.manifest.resources.includes('meta'))continue;
    for(const catalog of source.manifest.catalogs){
      const declared=catalog.mediaType.toLowerCase();
      const normalized=declared==='anime.movie'?'movie':declared==='anime.series'?'series':declared;
      if(!['movie','series','anime','all','mixed'].includes(normalized)||kind!=='all'&&kind!=='anime'&&kind!==normalized&&normalized!=='all'&&normalized!=='mixed')continue;
      const extras:Record<string,string>={};
      const animeGenre=catalog.extras.find(e=>e.name==='genre')?.options.find(o=>o.toLowerCase()==='anime');
      const explicitAnime=(declared==='anime'||declared.startsWith('anime.'))||animeWord.test(catalog.name)||animeWord.test(catalog.id)||animeWord.test(source.manifest.name);
      if(scope!=='all'||kind==='anime'){
        if(!explicitAnime&&!animeGenre)continue;
        if(scope==='anime-films'&&normalized!=='movie'&&!(declared==='anime'&&/(^|[^a-z])(film|films|movie|movies)([^a-z]|$)/i.test(catalog.name)))continue;
        if(!explicitAnime&&animeGenre)extras.genre=animeGenre;
      }
      if(query){
        const search=catalog.extras.find(e=>e.name==='search');
        if(!search||search.options.length&&!search.options.includes(query))continue;
        extras.search=query;
      }
      if(catalog.extras.some(e=>e.name==='skip'&&e.required))extras.skip='0';
      if(catalog.extras.some(e=>e.required&&!(e.name in extras)))continue;
      if(catalog.extras.some(e=>e.options.length&&e.name in extras&&!e.options.includes(extras[e.name])))continue;
      if(source.sourceId===0&&!query&&rows.some(row=>row.source.sourceId!==0&&row.catalog.mediaType===catalog.mediaType))continue;
      rows.push({key:JSON.stringify([source.sourceId,catalog.mediaType,catalog.id,extras]),source,catalog,extras});
    }
  }
  return rows;
}

// The native browse worker isolates profile credentials and bounds concurrency.
function useHomePopular(profileId:number,mediaType:'movie'|'series',enabled:boolean){
  const [result,setResult]=React.useState<{items:Item[];failed:boolean}|null>(()=>{
    const items=enabled?cachedTmdbPopular(profileId,mediaType):undefined;
    return items?{items,failed:false}:null;
  });
  React.useEffect(()=>{
    if(!enabled||result!==null)return;
    let current=true;
    void loadTmdbPopular(profileId,mediaType).then(items=>{
      if(current)setResult({items,failed:false});
    }).catch(()=>{if(current)setResult({items:[],failed:true});});
    return ()=>{current=false;};
  },[profileId,mediaType,enabled,result]);
  return {result,retry:()=>{invalidateTmdbPopular(profileId,mediaType);setResult(null);}};
}
function deviceCatalogueRegion(){
  return (typeof navigator==='undefined'?'':watchCountryFromLocales(navigator.languages))||'US';
}
function pinnedHomeSection(layout:WatchHomeLayout,section:HomeSection){
  return isHomeCollectionGroup(section)&&!layout.unpinned?.includes(section);
}
const homeFilters=['all','movie','series'] as const;
function HomeCustomization({layout,save,error,busy,filter,changeFilter,refresh}:{layout:WatchHomeLayout;save(next:WatchHomeLayout):void;error:boolean;busy:boolean;filter:HomeWatchFilter;changeFilter(next:HomeWatchFilter):void;refresh?:React.ReactNode}){
  const labels={resume:t`Continue watching`,next:t`Next episodes`,movie:t`Popular movies`,series:t`Popular series`};
  const automatic=deviceCatalogueRegion();
  const {order}=layout;
  const pinHintId=React.useId();
  const panel=React.useRef<HTMLElement>(null);
  const dragSource=React.useRef<HomeSection|null>(null);
  const [drag,setDrag]=React.useState<{section:HomeSection;target?:HomeSection;edge?:'before'|'after'}|null>(null);
  const endDrag=()=>{dragSource.current=null;setDrag(null);};
  function beginDrag(section:HomeSection,event:React.DragEvent<HTMLSpanElement>){
    if(busy){event.preventDefault();return;}
    dragSource.current=section;
    event.dataTransfer.effectAllowed='move';
    event.dataTransfer.setData('text/plain',section);
    const row=event.currentTarget.closest<HTMLElement>('[data-home-section-control]');
    if(row)event.dataTransfer.setDragImage(row,20,20);
    setDrag({section});
  }
  function dragEdge(event:React.DragEvent<HTMLDivElement>){
    const row=event.currentTarget.getBoundingClientRect();
    return event.clientY<row.top+row.height/2?'before':'after';
  }
  function approach(section:HomeSection,event:React.DragEvent<HTMLDivElement>){
    const source=dragSource.current;
    if(!source||busy)return;
    event.preventDefault();
    event.dataTransfer.dropEffect='move';
    const edge=dragEdge(event);
    const target=placeWatchHomeSection(layout,source,section,edge)===layout?undefined:section;
    setDrag(old=>old?.section===source&&old.target===target&&old.edge===edge?old:{section:source,target,edge});
  }
  function drop(section:HomeSection,event:React.DragEvent<HTMLDivElement>){
    const source=dragSource.current;
    if(!source||busy)return;
    event.preventDefault();
    const next=placeWatchHomeSection(layout,source,section,dragEdge(event));
    endDrag();
    if(next!==layout)save(next);
  }

  function move(section:HomeSection,delta:-1|1,button:HTMLButtonElement){
    const hadFocus=document.activeElement===button;
    save(moveWatchHomeSection(layout,section,delta));
    if(hadFocus)requestAnimationFrame(()=>{
      const row=panel.current?.querySelector(`[data-home-section-control="${section}"]`);
      const same=row?.querySelector<HTMLButtonElement>(`[data-home-section-move="${delta}"]:enabled`);
      const other=row?.querySelector<HTMLButtonElement>('[data-home-section-move]:enabled');
      if(!panel.current?.contains(document.activeElement)||document.activeElement===button)(same??other)?.focus();
    });
  }
  // ISO country codes commonly present in streaming catalogues. Include the
  // device region and any saved choice whether or not they are in this list.
  const regions=Array.from(new Set([automatic,...(layout.region?[layout.region]:[]),
    ...'AE AR AT AU BE BR CA CH CL CO CZ DE DK ES FI FR GB GR HK HU ID IE IL IN IT JP KR MX MY NL NO NZ PE PH PL PT RO SA SE SG SK TH TR TW UA US VN ZA'.split(' ')]));
  const names=new Intl.DisplayNames(navigator.languages,{type:'region'});
  const choices=regions.map(code=>({code,label:names.of(code)??code})).sort((a,b)=>a.label.localeCompare(b.label));
  return <section ref={panel} className="tsugi-home-customization tsugi-settings-surface" data-ui="watch-home-customization" aria-label={t`Home layout`}>
    <h3 className="tsugi-settings-section-header"><WatchIcon name="SlidersHorizontal"/><Trans>Home layout</Trans></h3>
    <div className="tsugi-settings-section tsugi-home-customization-block" role="group" aria-label={t`Home catalogue`}>
      <div className="setting tsugi-settings-row" data-watch-choice=""><span><Trans>Titles on Home</Trans></span>
        <Segments label={t`Titles on Home`} choices={[t`All titles`,t`Movies`,t`Series`]} value={homeFilters.indexOf(filter)} change={index=>{const next=homeFilters[index];if(next&&!busy)changeFilter(next);}}/>
      </div>
      {refresh}
    </div>
    <div className="tsugi-settings-section tsugi-home-customization-block" role="group" aria-label={t`Hero and catalogue region`}>
    <div className="tsugi-home-customization-row tsugi-settings-row"><label><input type="checkbox" className="tsugi-settings-switch" checked={layout.hero} disabled={busy} onChange={event=>save({...layout,hero:event.target.checked})}/><span><Trans>Cinematic hero</Trans></span></label></div>
    <div className="tsugi-home-customization-row tsugi-settings-row tsugi-home-catalogue-region">
      <label htmlFor="tsugi-home-catalogue-region"><Trans>Catalogue region</Trans></label>
      <select id="tsugi-home-catalogue-region" className="tsugi-menu-select" value={layout.region??''} disabled={busy}
        onChange={event=>save({...layout,region:event.target.value||undefined})}>
        <option value=""><Trans>Automatic</Trans></option>
        {choices.map(({code,label})=><option key={code} value={code}>{label}</option>)}
      </select>
    </div>
    <p className="tsugi-home-catalogue-note"><Trans>Streaming catalogues use your TMDB connection and availability data from JustWatch. Playback sources are managed separately.</Trans></p>
    </div>
    <div className="tsugi-settings-section tsugi-home-customization-block" role="group" aria-label={t`Home sections`}>
    <h4 className="tsugi-settings-section-header"><WatchIcon name="Layers"/><Trans>Home sections</Trans></h4>
    <p id={pinHintId} className="tsugi-home-catalogue-note"><Trans>Pin marks a saved shortcut. You can move it anywhere on Home.</Trans></p>
    {order.map((section,index)=>{
      const label=isHomeCollectionGroup(section)?homeCollectionGroupLabel(section):labels[section];
      return <div key={section} className="tsugi-home-customization-row tsugi-settings-row" data-home-section-control={section}
        data-dragging={drag?.section===section||undefined} data-drop-edge={drag?.target===section?drag.edge:undefined}
        onDragOver={event=>approach(section,event)} onDrop={event=>drop(section,event)}>
        <label><input type="checkbox" checked={!layout.hidden.includes(section)} disabled={busy} onChange={()=>save(toggleWatchHomeSection(layout,section))}/><span>{label}</span></label>
        <div className="tsugi-home-customization-actions">
          {isHomeCollectionGroup(section)&&<button type="button" className="tsugi-read-action" disabled={busy} aria-describedby={pinHintId}
            aria-label={layout.unpinned?.includes(section)?t`Pin ${label}`:t`Unpin ${label}`}
            onClick={()=>save(toggleWatchHomePin(layout,section))}>
            {layout.unpinned?.includes(section)?<Trans>Pin</Trans>:<Trans>Unpin</Trans>}
          </button>}
          <button type="button" className="tsugi-read-action" data-home-section-move={-1} aria-label={t`Move ${label} up`} disabled={busy||index===0} onClick={event=>move(section,-1,event.currentTarget)}><Trans>Move up</Trans></button>
          <button type="button" className="tsugi-read-action" data-home-section-move={1} aria-label={t`Move ${label} down`} disabled={busy||index===order.length-1} onClick={event=>move(section,1,event.currentTarget)}><Trans>Move down</Trans></button>
          <span className="tsugi-home-reorder-grip" draggable={!busy} data-ui="watch-home-reorder-grip" aria-hidden="true"
            onDragStart={event=>beginDrag(section,event)} onDragEnd={endDrag}><LuGripVertical/></span>
        </div>
      </div>;
    })}
    </div>
    {error&&<p role="alert"><Trans>Home layout could not be saved.</Trans></p>}
    <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>save(normalizeWatchHomeLayout(null))}><Trans>Restore default layout</Trans></button>
  </section>;
}
function cardArt(item:Item,pattern:string|undefined,prefs:Appearance){
  const posters=watchPosterSources(item,pattern,item.background);
  const sources=prefs.tv?watchLandscapeSources(item,pattern,item.background,...posters):posters;
  return artworkQuality(sources,prefs.quality,prefs.tv);
}

function widePresentation(item:Item,pattern:string|undefined,prefs:Appearance){
  if(!prefs.tv&&!prefs.expand)return undefined;
  return {
    backdrop:artworkQuality(watchLandscapeSources(item,pattern,item.background),prefs.quality,true),
  };
}

type HomeSpotlightProps={profileId:number;mediaType:'movie'|'series';feed:ReturnType<typeof useHomePopular>;busy:boolean;posterPattern?:string;openTitle:Props['openTitle'];cardActions:Props['cardActions']};

function HomeSpotlight(props:HomeSpotlightProps){
  const result=props.feed.result;
  if(result&&!result.failed&&!result.items.length)return null;
  return <HomeSpotlightShelf {...props}/>;
}

function HomeSpotlightShelf({profileId,mediaType,feed,busy,posterPattern,openTitle,cardActions}:HomeSpotlightProps){
  const label=mediaType==='movie'?t`Popular movies`:t`Popular series`;
  const appearance=React.useContext(CardPreferences);
  const result=feed.result;
  const [shelfRef,near]=useNear<HTMLElement>('400px');
  // Like AIO Home, keep a still, full-height shell until the row is close.
  // Leave the feed independent: the hero can use its titles immediately.
  const cards=React.useMemo(()=>near&&result?.items.map((item,index)=><WatchPosterCard ratingItem={item} shape={appearance.tv?'landscape':'poster'} widePresentation={widePresentation(item,posterPattern,appearance)} priorityArtwork={index===0} key={item.id} title={item.name} image={cardArt(item,posterPattern,appearance)} subtitle={item.releaseInfo?.slice(0,4)} disabled={busy} contextActions={cardActions?.(item)} onClick={()=>openTitle(item)}/>),[near,result,appearance,posterPattern,busy,cardActions,openTitle]);
  return <section ref={shelfRef} className="tsugi-watch-shelf tsugi-home-spotlight" data-ui="watch-tmdb-spotlight" data-home-spotlight={mediaType}>
    {result?.failed?<div className="tsugi-home-spotlight-error"><h3>{label} <span className="tsugi-home-source"><ProviderRating provider="tmdb" label={t`TMDB`}/></span></h3><span role="status"><Trans>Discovery unavailable.</Trans></span><button className="tsugi-read-action" type="button" disabled={busy} onClick={feed.retry}><Trans>Retry</Trans></button></div>:
      <MediaRow contained animateCards={false} id={profileId+':home-popular:'+mediaType} shape={appearance.tv?'wide':'poster'} title={<>{label}<span className="tsugi-home-source"><ProviderRating provider="tmdb" label={t`TMDB`}/></span></>} loading={!near||!result} waiting={!near||!result}>
        {cards}
      </MediaRow>}
  </section>;
}

type HeroArtSource={url:string;backdrop:boolean};
const heroMotionQuery='(prefers-reduced-motion: reduce)';
const readHeroReducedMotion=()=>window.matchMedia(heroMotionQuery).matches;
function subscribeHeroReducedMotion(notify:()=>void){
  const media=window.matchMedia(heroMotionQuery);
  media.addEventListener('change',notify);
  return ()=>media.removeEventListener('change',notify);
}
const serverHeroReducedMotion=()=>false;
const HERO_BACKDROP_RETENTION_MS=500;


/** Keep the displayed frame until the replacement has painted. */
function MoviesHeroArtwork({sources,reducedMotion}:{sources:HeroArtSource[];reducedMotion:boolean}){
  const signature=JSON.stringify(sources);
  const [failed,setFailed]=React.useState<{signature:string;count:number}>();
  const [layers,setLayers]=React.useState<{front:(HeroArtSource & {paintedUrl:string;ratio:number})|null;back:HeroArtSource|null}>({front:null,back:null});
  const attempt=failed?.signature===signature?failed.count:0;
  const incoming=sources[attempt];
  const pending=incoming?.url!==layers.front?.url?incoming:undefined;
  const back=layers.back?.url===pending?.url||reducedMotion?null:layers.back;
  const releaseBack=React.useCallback(()=>{
    setLayers(current=>current===layers&&current.back?{front:current.front,back:null}:current);
  },[layers]);
  React.useEffect(()=>{
    if(!layers.back)return;
    if(reducedMotion){releaseBack();return;}
    // Hiding the board or changing its styles can cancel opacity without
    // transitionend. Bound retention of the old decoded full-size image.
    const expiry=window.setTimeout(releaseBack,HERO_BACKDROP_RETENTION_MS);
    return ()=>window.clearTimeout(expiry);
  },[layers.back,reducedMotion,releaseBack]);
  function failedImage(url:string){
    setFailed({signature,count:attempt+1});
    if(attempt+1>=sources.length)setLayers(old=>old.front?.url===url?old:{front:null,back:null});
  }
  return <BackdropFrame className="pointer-events-none tsugi-watch-featured-art">
    {sources.length>0&&layers.front&&<div className="tsugi-home-hero-ambient" aria-hidden="true"
      style={{'--tsugi-hero-ambient-art':`url(${JSON.stringify(layers.front.paintedUrl)})`,
        '--tsugi-hero-ambient-ratio':layers.front.ratio} as React.CSSProperties}/>}
    {(sources.length?[back,layers.front,pending]:[]).filter((source):source is HeroArtSource=>!!source).map(source=>{
      const stage=source.url===pending?.url?'pending':source.url===layers.front?.url?'front':'back';
      return <CachedImage key={source.url} src={source.url} alt="" draggable={false} loading="eager" decoding="async"
        data-ui="artwork" data-hero-frame={stage}
        className={'tsugi-hero-frame '+(source.backdrop?'tsugi-watch-featured-backdrop':'tsugi-watch-featured-poster')}
        onLoad={stage!=='pending'?undefined:event=>{
          const image=event.currentTarget;
          const ready=()=>{
            if(!image.isConnected||image.dataset.heroFrame!=='pending'||!image.naturalWidth)return;
            setLayers(old=>({front:{...source,paintedUrl:image.currentSrc,ratio:image.naturalWidth/image.naturalHeight},back:reducedMotion?null:old.front}));
          };
          const reject=()=>{if(image.isConnected&&image.dataset.heroFrame==='pending')failedImage(source.url);};
          if(typeof image.decode==='function')void image.decode().then(ready,reject);
          else ready();
        }}
        onError={stage!=='pending'?undefined:()=>failedImage(source.url)}
        onTransitionEnd={stage!=='front'?undefined:event=>{
          if(event.propertyName==='opacity')releaseBack();
        }}/>
    })}
  </BackdropFrame>;
}

const HERO_TITLE_WAIT_MS=1800;

/** Choose a single title treatment for the current slide, never text followed by a late logo. */
function MoviesHeroTitle({name,logo,metadataPending}:{name:string;logo?:string|null;metadataPending:boolean}){
  const [logoResult,setLogoResult]=React.useState<{url:string;decoded:boolean}>();
  const [gaveUp,setGaveUp]=React.useState(false);
  const decoded=!!logo&&logoResult?.url===logo&&logoResult.decoded;
  const failed=!!logo&&logoResult?.url===logo&&!logoResult.decoded;
  const state=gaveUp||failed||(!metadataPending&&!logo)?'text':decoded?'logo':'pending';
  React.useEffect(()=>{
    if(state!=='pending')return;
    const timer=window.setTimeout(()=>setGaveUp(true),HERO_TITLE_WAIT_MS);
    return ()=>window.clearTimeout(timer);
  },[state]);
  const settle=(image:HTMLImageElement,url:string,ok:boolean)=>{
    if(image.isConnected)setLogoResult({url,decoded:ok});
  };
  return <h2 className="tsugi-home-hero-title" aria-label={name} data-hero-title-state={state}>
    {state==='text'?<span aria-hidden="true">{name}</span>:
      <span className="tsugi-watch-featured-logo" aria-hidden="true">
        {logo&&<CachedImage key={logo} src={logo} alt="" draggable={false} loading="eager" decoding="async"
          onLoad={event=>{
            const image=event.currentTarget;
            void image.decode().then(()=>settle(image,logo,true),()=>settle(image,logo,false));
          }}
          onError={event=>settle(event.currentTarget,logo,false)}/>}
      </span>}
  </h2>;
}

/** Hover, focus, rotation and metadata are local to the hero, not every shelf. */
function MoviesHomeHero({profileId,featuredItems,active,paused,busy,customizing,continuing,sectionOrder,openTitle,openHistory,cardActions}:
  Pick<Props,'profileId'|'active'|'paused'|'busy'|'openTitle'|'openHistory'|'cardActions'> & {
    featuredItems:ReturnType<typeof chooseWatchFeatured<{sourceId?:number}>>;customizing:boolean;continuing:WatchHistoryEntry[];sectionOrder:string;
  }){
  const [featuredResolved,setFeaturedResolved]=React.useState<ReadonlyMap<string,{title:TmdbTitle|null;retryAt:number}>>(()=>new Map());
  const options=React.useRef<HTMLDivElement>(null);
  const menuId=React.useId();
  const [menuOpen,setMenuOpen]=React.useState(false);
  const [heroKey,setHeroKey]=React.useState<string>();
  const [heroAutoPaused,setHeroAutoPaused]=React.useState(false);
  const [heroHovered,setHeroHovered]=React.useState(false);
  const [heroFocused,setHeroFocused]=React.useState(false);
  const [heroVisible,setHeroVisible]=React.useState(true);
  const [documentVisible,setDocumentVisible]=React.useState(()=>!document.hidden);
  const heroRef=React.useRef<HTMLElement|null>(null);
  const reducedMotion=React.useSyncExternalStore(subscribeHeroReducedMotion,readHeroReducedMotion,serverHeroReducedMotion);
  const heroIndex=Math.max(0,featuredItems.findIndex(row=>row.key===heroKey));
  const featured=featuredItems[heroIndex],displayedKey=featured?.key;
  const hasHero=!!featured;
  React.useLayoutEffect(()=>{
    const hero=heroRef.current;
    const board=hero?.closest('.tsugi-watch-board');
    if(!hasHero||!hero||!board)return;
    const catalogue=(id:string)=>board.querySelector(`[data-collection-group="${id}"] .tsugi-home-collection-carousel`);
    const lastRow=catalogue('streaming-services')??catalogue('discover-collections');
    if(!lastRow)return;
    let previousHeight=-1,previousReach=-1;
    const sync=()=>{
      // Both boxes move together during scroll. Only a layout change changes this span.
      const heroBox=hero.getBoundingClientRect();
      const reach=Math.max(0,Math.ceil(lastRow.getBoundingClientRect().bottom-heroBox.bottom));
      if(heroBox.height!==previousHeight){
        hero.style.setProperty('--tsugi-home-hero-height',`${heroBox.height}px`);previousHeight=heroBox.height;
      }
      if(reach!==previousReach){hero.style.setProperty('--tsugi-home-ambient-reach',`${reach}px`);previousReach=reach;}
    };
    sync();
    const observer=new ResizeObserver(sync);
    [board,hero,lastRow].forEach(node=>observer.observe(node));
    return ()=>{observer.disconnect();hero.style.removeProperty('--tsugi-home-ambient-reach');hero.style.removeProperty('--tsugi-home-hero-height');};
  },[hasHero,sectionOrder]);
  React.useEffect(()=>{if(displayedKey&&displayedKey!==heroKey)setHeroKey(displayedKey);},[displayedKey,heroKey]);
  React.useEffect(()=>{
    const update=()=>setDocumentVisible(!document.hidden);
    document.addEventListener('visibilitychange',update);
    return ()=>document.removeEventListener('visibilitychange',update);
  },[]);
  React.useEffect(()=>{
    const element=heroRef.current;
    if(!element||typeof IntersectionObserver==='undefined')return;
    const observer=new IntersectionObserver(entries=>setHeroVisible(entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.2)),{threshold:[0,.2]});
    observer.observe(element);
    return ()=>observer.disconnect();
  },[hasHero]);
  const nextHeroKey=featuredItems.length>1?featuredItems[(heroIndex+1)%featuredItems.length].key:undefined;
  React.useEffect(()=>{
    if(!active||paused||busy||customizing||reducedMotion||heroAutoPaused||menuOpen||heroHovered||heroFocused||!heroVisible||!documentVisible||!nextHeroKey||nextHeroKey===displayedKey)return;
    const timer=window.setTimeout(()=>setHeroKey(nextHeroKey),6000);
    return ()=>window.clearTimeout(timer);
  },[active,paused,busy,customizing,reducedMotion,heroAutoPaused,menuOpen,heroHovered,heroFocused,heroVisible,documentVisible,displayedKey,nextHeroKey]);
  React.useEffect(()=>{
    const menu=options.current;
    if(!menu)return;
    const sync=()=>setMenuOpen(menu.matches(':popover-open'));
    menu.addEventListener('toggle',sync);
    return ()=>menu.removeEventListener('toggle',sync);
  },[displayedKey]);
  React.useEffect(()=>{options.current?.hidePopover();},[displayedKey,paused]);
  const featuredId=featured?.item.id,featuredType=featured?.item.mediaType;
  const featureKey=JSON.stringify([profileId,featuredId,featuredType]);
  const settledMetadata=featuredResolved.get(featureKey);
  const featuredMetadata=settledMetadata?.title;
  React.useEffect(()=>{
    if(!active||paused||!featuredId||!featuredType||settledMetadata?.title||
      (settledMetadata&&settledMetadata.retryAt>Date.now()))return;
    let current=true;
    // Keep the hero's display metadata for this Home visit: revisiting a
    // slide must not re-read it periodically when the shared cache expires.
    function settle(title:TmdbTitle|null){
      if(!current)return;
      setFeaturedResolved(previous=>{
        const next=new Map(previous);
        next.delete(featureKey);
        next.set(featureKey,{title,retryAt:title?Infinity:Date.now()+60_000});
        if(next.size>12)next.delete(next.keys().next().value!);
        return next;
      });
    }
    void loadTmdbTitle(profileId,featuredType,featuredId).then(settle,()=>settle(null));
    return ()=>{current=false;};
  },[profileId,active,paused,featuredId,featuredType,featureKey,settledMetadata]);
  const featuredYear=(featuredMetadata?.releaseInfo??featured?.item.releaseInfo)?.slice(0,4);
  const featuredRating=featuredMetadata?.tmdbRating??featured?.item.tmdbRating;
  const featuredResume=featured&&continuing.find(({progress:p})=>(p.itemId===featured.item.id||p.itemId===featuredMetadata?.imdbId)&&p.mediaType===featured.item.mediaType&&p.positionMs<p.durationMs)?.progress;
  const actions=featured&&cardActions?.(featured.item);
  const favorite=actions?.find(action=>action.id==='favorites');
  const featuredQueue=actions?.find(action=>action.id==='queue');
  return featured ? <section ref={heroRef} data-ui="hero" className="tsugi-watch-featured tsugi-home-featured" aria-label={t`Featured movies and series`}
      onPointerEnter={()=>setHeroHovered(true)} onPointerLeave={()=>setHeroHovered(false)}
      onFocusCapture={()=>setHeroFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHeroFocused(false);}}>
      <MoviesHeroArtwork reducedMotion={reducedMotion} sources={[
        {url:featured.item.background,backdrop:true},
        {url:featuredMetadata?.background,backdrop:true},
        {url:featuredMetadata?.poster,backdrop:false},
        {url:featured.item.poster,backdrop:false},
        ...(featured.item.posterAlternatives??[]).map(url=>({url,backdrop:false})),
      ].filter((source,index,all):source is HeroArtSource=>!!source.url&&all.findIndex(candidate=>candidate.url===source.url)===index)}/>
      <div className="tsugi-watch-featured-copy">
        <MoviesHeroTitle key={featureKey} name={featuredMetadata?.name??featured.item.name} logo={featuredMetadata?.logo}
          metadataPending={!settledMetadata}/>
        <div className="tsugi-watch-featured-meta"><span>{featured.kind==='series'?t`Series`:featured.kind==='movie'?t`Movie`:t`Anime`}</span>{featuredYear&&<span>{featuredYear}</span>}{featuredRating!==undefined&&featuredRating>0&&<span className="tsugi-watch-rating"><ProviderRating provider="tmdb" label={t`TMDB`} value={featuredRating.toFixed(1)+'/10'}/></span>}{!!featuredMetadata?.genres?.length&&<span>{featuredMetadata.genres.slice(0,2).join(' · ')}</span>}</div>
        {(featuredMetadata?.description||featured.item.description)&&<p className="line-clamp-2">{featuredMetadata?.description??featured.item.description}</p>}
        <div className="tsugi-watch-featured-actions">
          <button type="button" className="tsugi-discover-button tsugi-home-hero-primary" {...magneticAction} disabled={busy}
            onClick={()=>featuredResume&&openHistory?openHistory(featuredResume):openTitle(featured.item,featured.target.sourceId)}>
            <span><WatchIcon name="Play"/>{featuredResume&&openHistory?t`Resume`:t`View title`}</span>
          </button>
          {favorite&&<LiquidHeart selected={favorite.selected} label={favorite.label} disabled={favorite.disabled} run={favorite.run}/>}
          <button type="button" className="watch-options" popoverTarget={menuId} aria-expanded={menuOpen} aria-label={t`More options`}
            onClick={event=>{
              const rect=event.currentTarget.getBoundingClientRect();
              if(options.current){
                options.current.style.left=Math.max(8,Math.min(innerWidth-238,rect.left))+'px';
                options.current.style.top=Math.max(8,rect.bottom+8)+'px';
              }
            }}><WatchIcon name="Ellipsis"/></button>
          <div className="watch-hero-menu" id={menuId} ref={options} popover="auto">
            <button type="button" disabled={busy} onClick={()=>{options.current?.hidePopover();openTitle(featured.item,featured.target.sourceId);}}><WatchIcon name="Clapperboard"/><Trans>View title</Trans></button>
            {featuredQueue&&<button type="button" disabled={featuredQueue.disabled} aria-pressed={featuredQueue.selected} onClick={()=>{options.current?.hidePopover();featuredQueue.run();}}><WatchIcon name="Bookmark"/>{featuredQueue.label}</button>}
            {favorite&&<button type="button" disabled={favorite.disabled} aria-pressed={favorite.selected} onClick={()=>{options.current?.hidePopover();favorite.run();}}><WatchIcon name="Heart"/>{favorite.label}</button>}
          </div>
        </div>
      </div>
        {featuredItems.length>1&&<div data-ui="watch-featured-nav" className="tsugi-watch-featured-nav" role="group" aria-label={t`Featured titles`}>
          <button type="button" className="tsugi-read-action" aria-label={t`Previous featured title`} disabled={busy} onClick={()=>setHeroKey(featuredItems[(heroIndex+featuredItems.length-1)%featuredItems.length].key)}>‹</button>
          <div className="tsugi-watch-featured-pips">{featuredItems.map((entry,index)=>{const name=entry.item.name;return <button type="button" key={entry.key} title={name} aria-label={t`Show ${name}`} aria-current={index===heroIndex?'true':undefined} disabled={busy} onClick={()=>setHeroKey(entry.key)}><span aria-hidden="true"/></button>;})}</div>
          <button type="button" className="tsugi-read-action" aria-label={t`Next featured title`} disabled={busy} onClick={()=>setHeroKey(featuredItems[(heroIndex+1)%featuredItems.length].key)}>›</button>
          {!reducedMotion&&<button type="button" className="tsugi-featured-autoplay" aria-label={t`Pause featured rotation`} aria-pressed={heroAutoPaused} title={heroAutoPaused?t`Resume featured rotation`:t`Pause featured rotation`} onClick={()=>setHeroAutoPaused(value=>!value)}>{heroAutoPaused?<FiPlay aria-hidden/>:<FiPause aria-hidden/>}</button>}
        </div>}
    </section> : null;
}

// Keep independent catalogue rows and their poster elements stable while another
// row completes a request, or the board updates history and featured content.
const WatchCatalogueShelf=React.memo(function WatchCatalogueShelf({home,homeFilter,profileId,posterPattern,target,row,busy,canRequest,cardActions,openTitle,load,prefetch}:{
  home:boolean;homeFilter:'all'|'movie'|'series';profileId:number;posterPattern?:string;
  target:Target;row:Row|undefined;busy:boolean;canRequest:boolean;
  cardActions:Props['cardActions'];openTitle:Props['openTitle'];load:(target:Target,skip:number)=>Promise<void>;prefetch?:()=>void;
}){
  const ref=React.useRef<HTMLElement>(null);
  const root=React.useContext(ScrollRoot);
  const [artworkReady,setArtworkReady]=React.useState(!home);
  React.useEffect(()=>{
    const shelf=ref.current;
    if(!shelf||artworkReady)return;
    // Do not wait for scroll-idle: that starves image dispatch during continuous
    // scrolling. Individual poster proximity still bounds actual requests.
    return watch(shelf,root,HOME_ARTWORK_MARGIN,entry=>{
      if(entry.isIntersecting)setArtworkReady(true);
    });
  },[root,artworkReady]);
  // Catalogue paging and image loading are independent of scroll-idle.
  React.useEffect(()=>{if(artworkReady)prefetch?.();},[artworkReady,prefetch]);
  const items=React.useMemo(()=>(row?.page?.items??[]).filter(item=>!home||homeFilter==='all'||item.mediaType===homeFilter||item.mediaType==='anime.'+homeFilter),[row?.page?.items,home,homeFilter]);
  const appearance=React.useContext(CardPreferences);
  const cards=React.useMemo(()=>items.map(item=><WatchPosterCard shape={home&&appearance.tv?'landscape':'poster'} widePresentation={home&&artworkReady?widePresentation(item,posterPattern,appearance):undefined} ratingItem={item} cataloguePoster={home} nativeArtwork={home} hideArtwork={!artworkReady} key={JSON.stringify([item.mediaType,item.id])} title={item.name} image={artworkReady?home?cardArt(item,posterPattern,appearance):watchPosterSources(item,posterPattern):null} subtitle={home?item.releaseInfo:undefined} itemType={item.mediaType.includes('movie')?t`Movie`:item.mediaType.startsWith('anime')?t`Anime`:t`Series`} disabled={busy} contextActions={home&&cardActions?()=>cardActions(item):cardActions?.(item)} onClick={()=>openTitle(item,target.source.sourceId)}/>),[items,artworkReady,posterPattern,appearance,home,busy,cardActions,openTitle,target.source.sourceId]);
  const rowTitle=target.source.sourceId===0?(target.catalog.id==='top'?(target.catalog.mediaType==='movie'?t`Popular movies`:t`Popular series`):(target.catalog.mediaType==='movie'?t`Featured movies`:t`Featured series`)):target.catalog.name;
  return <section ref={ref} className="tsugi-watch-shelf" data-ui="watch-catalogue-shelf"
    data-home-catalogue={home||undefined} data-home-artwork-ready={home?artworkReady:undefined}>
    <MediaRow contained animateCards={!home} id={profileId+':'+target.key+':'+homeFilter} shape={home&&appearance.tv?'wide':'poster'} title={<>{rowTitle}{home&&target.source.manifest.name!==rowTitle&&<span className="tsugi-home-source">{target.source.manifest.name}</span>}{!home&&target.source.sourceId!==0&&<span className="tsugi-watch-muted"> · {target.catalog.mediaType.toLowerCase().startsWith('anime')?t`Anime`:target.catalog.mediaType.toLowerCase()==='series'?t`Series`:target.catalog.mediaType.toLowerCase()==='movie'?t`Movies`:t`Mixed titles`}</span>}</>} loading={!!row?.loading&&!row.page} action={row?.page&&<div className="flex flex-wrap gap-2">
              {row.skip>0&&<button type="button" className="tsugi-watch-text-action tsugi-watch-page-action" disabled={busy||!canRequest||row.loading} onClick={()=>void load(target,0)}><Trans>First page</Trans></button>}
              {row.page.nextSkip!==null&&<button type="button" className="tsugi-watch-text-action tsugi-watch-page-action" disabled={busy||!canRequest||row.loading} onClick={()=>void load(target,row.page!.nextSkip!)}><Trans>Next page</Trans></button>}
              {row.error&&<button type="button" className="tsugi-read-action" disabled={busy||!canRequest||row.loading} onClick={()=>void load(target,row.skip)}><Trans>Retry</Trans></button>}
          </div>}>
            {cards}
          </MediaRow>
  </section>;
});

function CatalogueRows({homeKey,profileId,posterPattern,sources,targets,busy,active,paused,run,openTitle,openAddons,includeHistory,openHistory,historyMenuDestination,cardActions,browseNavigation,viewContinue,catalogueAction,homeLayoutMount,resumeOnly=false,search,scope='all',kind='all',seriesDiscovery=false,exclusiveSearch=false,streamNotice}:Props & {homeKey?:string;targets:Target[];search:string;kind?:Kind;catalogueAction?:React.ReactNode;streamNotice?:React.ReactNode;exclusiveSearch?:boolean}){
  const home=!!includeHistory&&!resumeOnly&&!search;
  const [homeFilter,setHomeFilter]=React.useState<HomeWatchFilter>('all');
  const [homeLayout,setHomeLayout]=React.useState(()=>readWatchHomeLayout(profileId));
  const providerRegion=homeLayout.region??deviceCatalogueRegion();
  const [collection,setCollection]=React.useState<HomeCollectionSelection|null>(null);
  function closeCollection(){
    setCollection(null);
    const opener=collection?.opener;
    if(opener?.isConnected)requestAnimationFrame(()=>opener.focus());
  }
  function selectCollection(next:HomeCollectionSelection){
    if(collection?.tile.id===next.tile.id)closeCollection();
    else setCollection(next);
  }
  const appearance=React.useContext(CardPreferences);
  const orderedHomeSections=homeLayout.order.filter(section=>!homeLayout.hidden.includes(section));
  const customizing=!!homeLayoutMount;
  const [layoutError,setLayoutError]=React.useState(false);
  const homeActive=home&&active&&!paused;
  const movieFeed=useHomePopular(profileId,'movie',homeActive&&(homeLayout.hero||!homeLayout.hidden.includes('movie')));
  const seriesFeed=useHomePopular(profileId,'series',homeActive&&(homeLayout.hero||!homeLayout.hidden.includes('series')));
  function saveHomeLayout(next:WatchHomeLayout){
    try{writeWatchHomeLayout(profileId,next);setHomeLayout(next);setLayoutError(false);}catch{setLayoutError(true);}
  }
  const [initial]=React.useState(()=>restoreHome(homeKey));
  const [limit,setLimit]=React.useState(initial?.limit??BATCH);
  const [resultLimit,setResultLimit]=React.useState(RESULT_BATCH);
  const [tmdb,setTmdb]=React.useState<Item[]>([]);
  const [tmdbPending,setTmdbPending]=React.useState(!!search&&!exclusiveSearch);
  const [tvmaze,setTvmaze]=React.useState<Item[]>([]);
  const [tvmazePending,setTvmazePending]=React.useState(!!search&&seriesDiscovery);
  const [tvmazeFailed,setTvmazeFailed]=React.useState(false);
  const [searchAttempt,setSearchAttempt]=React.useState(0);
  const checkedAliases=React.useRef(new Set<string>());
  const inFlight=React.useRef(new Set<string>());
  const [rows,setRows]=React.useState<Record<string,Row>>(()=>initial?.rows??{});
  const [stopped,setStopped]=React.useState(false);
  const [history,setHistory]=React.useState<WatchHistoryEntry[]|null>(null);
  const [historyFailed,setHistoryFailed]=React.useState(false);
  const mounted=React.useRef(false);
  // Search every declared compatible catalogue, without the Home shelf cap.
  // The existing four-request scheduler still bounds native concurrency.
  const visible=search?targets:targets.slice(0,limit);
  React.useEffect(()=>{
    if(exclusiveSearch||!search||!active||paused){setTmdbPending(false);return;}
    let current=true;const controller=new AbortController();setTmdbPending(true);
    const publicAnime=scope!=='all'||kind==='anime';
    const request=publicAnime?searchPublicAnime(search,scope==='anime-films',controller.signal):searchTmdb(profileId,search);
    void request.then(items=>{if(current)setTmdb(items.filter(item=>matchesSearchKind(item.mediaType,kind)));}).catch(()=>{if(current)setTmdb([]);}).finally(()=>{if(current)setTmdbPending(false);});
    return ()=>{current=false;controller.abort();};
  },[profileId,search,active,paused,scope,kind,exclusiveSearch]);
  React.useEffect(()=>{
    if(!seriesDiscovery||!search||!active||paused){setTvmazePending(false);return;}
    let current=true;const controller=new AbortController();setTvmazePending(true);setTvmazeFailed(false);
    void searchTvmaze(search,controller.signal).then(items=>{if(current)setTvmaze(items);})
      .catch(()=>{if(current){setTvmaze([]);setTvmazeFailed(true);}}).finally(()=>{if(current)setTvmazePending(false);});
    return ()=>{current=false;controller.abort();};
  },[search,active,paused,seriesDiscovery,searchAttempt]);
  React.useEffect(()=>{mounted.current=true;return ()=>{mounted.current=false;};},[]);
  const [resumePreview,setResumePreview]=React.useState(()=>initial?.resume??[]);
  React.useEffect(()=>{
    if(active)return;
    if(homeKey&&history)setResumePreview(history.filter(row=>!row.progress.completed&&row.progress.positionMs>0).slice(0,12));
    setHistory(null);
    setHistoryFailed(false);
  },[active,homeKey,history]);

  const load=React.useCallback(async(target:Target,skip:number)=>{
    if(!mounted.current||inFlight.current.has(target.key)||inFlight.current.size>=PARALLEL)return;
    inFlight.current.add(target.key);
    setRows(old=>({...old,[target.key]:{...old[target.key],skip,loading:true,error:false}}));
    try{
      const extras={...target.extras};
      if(target.catalog.extras.some(e=>e.name==='skip')&&(skip>0||'skip' in extras))extras.skip=String(skip);
      const page=await loadAddonCatalog(profileId,{kind:'browse-catalog',sourceId:target.source.sourceId,mediaType:target.catalog.mediaType,catalogId:target.catalog.id,extras});
      if(!mounted.current)return;
      setRows(old=>{
        const previous=old[target.key]?.page;
        if(!search&&skip>0&&previous&&page.items.length===0){
          // An empty next page must not remove a populated shelf or its back path.
          return {...old,[target.key]:{page:{...previous,nextSkip:null},skip:old[target.key]?.pageSkip??0,pageSkip:old[target.key]?.pageSkip??0}};
        }
        const identity=(item:Item)=>JSON.stringify([item.mediaType,item.id]);
        const ids=new Set(previous?.items.map(identity));
        const fresh=page.items.filter(item=>!ids.has(identity(item)));
        const repeated=skip>0&&!!previous&&page.items.length>0&&(search?fresh.length===0:JSON.stringify(previous.items.map(identity))===JSON.stringify(page.items.map(identity)));
        const items=search&&skip>0&&previous?[...previous.items,...fresh]:page.items;
        return {...old,[target.key]:{page:{...page,items,nextSkip:repeated?null:page.nextSkip},skip,pageSkip:skip,repeated}};
      });
    }catch{if(mounted.current)setRows(old=>({...old,[target.key]:{...old[target.key],skip,loading:false,error:true}}));}
    finally{inFlight.current.delete(target.key);}
  },[profileId,search]);
  React.useEffect(()=>{
    if(!active||paused||busy||stopped)return;
    const next=visible.filter(target=>!rows[target.key]&&!inFlight.current.has(target.key)).slice(0,Math.max(0,PARALLEL-inFlight.current.size));
    if(includeHistory&&history===null&&!historyFailed){
      const timer=window.setTimeout(()=>void run(async()=>{
        try{const result=await listWatchHistory(profileId);if(mounted.current)setHistory(result);}
        catch{if(mounted.current)setHistoryFailed(true);}
      }),100);
      return ()=>window.clearTimeout(timer);
    }
    if(!next.length)return;
    const timer=window.setTimeout(()=>{for(const target of next)void load(target,0);},40);
    return ()=>window.clearTimeout(timer);
  },[active,paused,busy,stopped,rows,limit,targets,includeHistory,history,historyFailed,profileId,run,search]);

  const popularItems=[...(movieFeed.result?.items??[]),...(seriesFeed.result?.items??[])];
  const featuredItems=home&&homeLayout.hero?chooseWatchFeatured<{sourceId?:number}>(popularItems.length
    ?popularItems.map(item=>({target:{},item,sourceId:0}))
    :visible.flatMap(target=>rows[target.key]?.page?.items.slice(0,2).map(item=>({target:{sourceId:target.source.sourceId},item,sourceId:target.source.sourceId}))??[])):[];
  React.useEffect(()=>{
    if(exclusiveSearch||!search||!active||paused||scope!=='all'||kind==='anime')return;
    const addonItems=[...Object.values(rows).flatMap(row=>row.page?.items??[]),...tvmaze];
    for(const item of searchAliasTargets(tmdb,addonItems)){
      if(checkedAliases.current.has(item.id)||checkedAliases.current.size>=4)continue;
      checkedAliases.current.add(item.id);
      void loadTmdbTitle(profileId,item.mediaType,item.id).then(metadata=>{
        if(!mounted.current||metadata.id!==item.id||!metadata.imdbId)return;
        setTmdb(old=>old.map(row=>row.id===item.id?{...row,imdbId:metadata.imdbId,identities:metadata.identities,poster:row.poster??metadata.poster,background:row.background??metadata.background,logo:metadata.logo}:row));
      }).catch(()=>{});
    }
  },[profileId,search,active,paused,scope,kind,tmdb,rows,tvmaze,exclusiveSearch]);
  const pending=visible.some(target=>!rows[target.key]||rows[target.key].loading);
  // Keep the manual control as a fallback; prefetch only near the end and
  // only once the current batch finishes, respecting the existing request cap.
  const canPrefetch=homeActive&&!busy&&!stopped&&!pending&&limit<targets.length;
  const prefetch=React.useCallback(()=>{
    if(canPrefetch)setLimit(current=>current===limit?Math.min(targets.length,current+BATCH):current);
  },[canPrefetch,limit,targets.length]);
  const prefs=React.useContext(CardPreferences);
  const hits=search?rankCatalogueSearch<{sourceId?:number}>([
    ...visible.flatMap(target=>(rows[target.key]?.page?.items??[]).filter(item=>matchesSearchKind(item.mediaType,kind)).map(item=>({item,target:{sourceId:target.source.sourceId},sourceId:target.source.sourceId}))),
    ...tvmaze.map(item=>({item,target:{},sourceId:0,providerMatch:true})),
    ...tmdb.map(item=>({item,target:{},sourceId:0,providerMatch:scope!=='all'||kind==='anime'}))
  ],exclusiveSearch?'':search):[];
  const searchGroups=[{key:'series',label:t`Series`,items:hits.filter(h=>h.item.mediaType==='series'||h.item.mediaType==='anime.series')},{key:'movie',label:t`Movies`,items:hits.filter(h=>h.item.mediaType==='movie'||h.item.mediaType==='anime.movie')},{key:'anime',label:t`Anime`,items:hits.filter(h=>h.item.mediaType==='anime')}];
  const canRequest=visible.filter(target=>rows[target.key]?.loading).length<PARALLEL;
  // Filter the actual titles rather than catalogue names: mixed addon
  // catalogues may return both movies and series. Requests and ordering stay intact.
  const catalogueItems=(target:Target)=>(rows[target.key]?.page?.items??[]).filter(item=>!home||homeFilter==='all'||item.mediaType===homeFilter||item.mediaType==='anime.'+homeFilter);
  const populated=visible.filter(target=>catalogueItems(target).length>0);
  const lastPopulatedKey=populated[populated.length-1]?.key;
  const failed=visible.filter(target=>{const row=rows[target.key];return !!row&&!row.loading&&(row.error||!!row.page&&row.page.sourceCount>0&&!row.page.items.length);});
  const retryFailedCatalogues=()=>setRows(old=>Object.fromEntries(Object.entries(old).filter(([key])=>!failed.some(target=>target.key===key))));
  // History always revalidates. Keep the last cards in place during the read.
  const continuing=React.useMemo(()=>history?.filter(row=>!row.progress.completed&&row.progress.positionMs>0).slice(0,resumeOnly?undefined:12)??(historyFailed?[]:resumePreview),[history,resumeOnly,historyFailed,resumePreview]);
  React.useLayoutEffect(()=>{
    if(!homeKey||!active)return;
    const saved:Record<string,Row>={};
    for(const target of targets.slice(0,HOME_ROW_LIMIT)){
      const row=rows[target.key];
      if(row?.page?.items.length)saved[target.key]={page:row.page,pageSkip:row.pageSkip,skip:row.pageSkip??0,repeated:row.repeated};
    }
    recentHome={key:homeKey,expires:initial?.expires??Date.now()+HOME_TTL,limit:Math.min(limit,HOME_ROW_LIMIT),rows:saved,resume:continuing};
  },[homeKey,active,targets,rows,limit,initial,continuing]);
  const prioritizeResume=home&&homeFilter==='all'&&!homeLayout.hidden.includes('resume');
  const showResume=!!includeHistory&&(!home||prioritizeResume);
  const {image:resumeArt,borrowMetadata}=useWatchResumeArtwork(profileId,showResume&&active&&!paused?continuing.map(row=>row.progress):[],prioritizeResume);
  const resumeCards=(showResume?continuing:[]).map((row,index)=>{
    const p=row.progress;
    const {numbers,percent,remainingMinutes}=watchResumePresentation(p);
    const season=numbers?.season,episode=numbers?.episode;
    const episodeCode=season!==undefined&&episode!==undefined?t`S${season} E${episode}`:undefined;
    const subtitle=[episodeCode,p.episodeTitle].filter(Boolean).join(' · ')||undefined;
    return <WideCard resumeKey={prioritizeResume&&index===0?JSON.stringify([profileId,p.mediaType,p.itemId,p.videoId]):undefined} priorityArtwork={prioritizeResume&&index===0} className={home&&index===0?'tsugi-home-resume-lead':undefined} key={JSON.stringify([p.mediaType,p.itemId,p.videoId])}
      onClick={()=>{if(!busy)openHistory?.(p);}} contextActions={historyCardActions(profileId,row,busy,run,next=>{if(mounted.current)setHistory(next);})}
      image={resumeArt(p)} title={p.title} subtitle={subtitle} progress={percent} metaOnArtwork meta={remainingMinutes!==undefined?<Trans>{remainingMinutes} min left</Trans>:undefined}/>;
  });
  const resumeShelf=resumeCards.length>0?<section className="tsugi-watch-shelf" data-ui="watch-continue-shelf" data-home-resume={home||undefined} data-resume-grid={resumeOnly||undefined} aria-label={resumeOnly?t({id:'Continue watching',message:'Continue watching'}):undefined}>
      {resumeOnly?<CardGrid shape="wide">{resumeCards}</CardGrid>:<MediaRow contained animateCards={!home} id={profileId+':watch-resume'} title={t({id:'Continue watching',message:'Continue watching'})} shape="wide" action={viewContinue?<button type="button" className="tsugi-watch-text-action" disabled={busy} onClick={viewContinue}><Trans>View all</Trans><MovieGlyph name="forward"/></button>:undefined}>
        {resumeCards}
      </MediaRow>}
    </section>:null;
  return <>
    {home&&<MoviesHomeHero profileId={profileId} featuredItems={featuredItems} active={active} paused={paused}
      busy={busy} customizing={customizing} continuing={continuing} sectionOrder={orderedHomeSections.join('|')} openTitle={openTitle} openHistory={openHistory} cardActions={cardActions}/>}
    {home?<>{streamNotice&&<div className="tsugi-home-source-notice" data-ui="watch-home-source-notice">{streamNotice}</div>}</>
      :!search&&(resumeOnly?<div className="tsugi-watch-resume-tools">{browseNavigation}{catalogueAction}</div>
      :<>{browseNavigation}{catalogueAction&&<div className="tsugi-watch-catalogue-tools">{catalogueAction}</div>}</>)}
    {home&&!customizing&&layoutError&&<p role="alert" className="tsugi-watch-muted"><Trans>Home layout could not be saved.</Trans></p>}
    {home&&homeLayoutMount&&createPortal(<HomeCustomization layout={homeLayout} save={saveHomeLayout}
      error={layoutError} busy={busy} filter={homeFilter} changeFilter={setHomeFilter} refresh={catalogueAction}/>,homeLayoutMount)}
    {home?orderedHomeSections.map(section=><React.Fragment key={section}>
      {section==='resume'?resumeShelf:section==='next'?homeFilter!=='movie'&&openHistory?<WatchNextEpisodeShelf profileId={profileId} history={history} sources={sources} active={homeActive} busy={busy} open={openHistory} menuDestination={historyMenuDestination} cardActions={cardActions} resumeArtwork={borrowMetadata}/>:null:isHomeCollectionGroup(section)?<HomeCollectionRow group={section} pinned={pinnedHomeSection(homeLayout,section)} busy={busy} onTogglePin={()=>saveHomeLayout(toggleWatchHomePin(homeLayout,section))}
        selection={collection?.group===section?collection:null} select={selectCollection}>
        {collection?.group===section&&<HomeCollectionPanel key={collection.tile.id} profileId={profileId} region={providerRegion} tile={collection.tile}
          initialFilter={homeFilter} active={homeActive} close={closeCollection} renderItems={items=>
            <MediaRow contained animateCards={false} id={profileId+':home-collection:'+collection.tile.id+':'+JSON.stringify(items.map(item=>item.id))}
              shape={appearance.tv?'wide':'poster'}>
              {items.map(item=><WatchPosterCard key={item.id} ratingItem={item} shape={appearance.tv?'landscape':'poster'}
                widePresentation={widePresentation(item,posterPattern,appearance)} title={item.name} image={cardArt(item,posterPattern,appearance)}
                subtitle={item.releaseInfo?.slice(0,4)} disabled={busy} contextActions={cardActions?.(item)} onClick={()=>openTitle(item)}/>)}
            </MediaRow>}/>
        }
      </HomeCollectionRow>: (homeFilter==='all'||homeFilter===section)?<HomeSpotlight profileId={profileId} posterPattern={posterPattern} mediaType={section} feed={section==='movie'?movieFeed:seriesFeed} busy={busy} openTitle={openTitle} cardActions={cardActions}/>:null}
    </React.Fragment>):resumeShelf}

    {includeHistory&&historyFailed&&<p className="tsugi-watch-muted"><Trans>Watch history could not be loaded.</Trans> <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setHistoryFailed(false)}><Trans>Retry</Trans></button></p>}
    {resumeOnly&&!search?(!historyFailed&&(history===null||continuing.length===0)&&<p className="tsugi-watch-muted" role="status">{history===null?<Trans>Loading watch progress…</Trans>:<Trans>No unfinished titles.</Trans>}</p>):search?<section className="tsugi-watch-search-results" data-ui="watch-search-results">
      <div className="tsugi-watch-search-heading tsugi-watch-search-summary"><h3><Trans>Search results</Trans></h3>
        <div className="tsugi-watch-search-summary-actions">
          {hits.length>0&&(failed.length>0||tvmazeFailed)&&<div data-ui="watch-search-partial-failures">
            <span className="sr-only" role="status">{failed.length>0&&<Trans>Some addon catalogues could not load compatible titles.</Trans>}{tvmazeFailed&&<Trans>TVmaze search is unavailable.</Trans>}</span>
            <button type="button" className="tsugi-watch-search-retry" aria-label={t`Retry`} title={[t`Retry`,failed.length>0?t`Some addon catalogues could not load compatible titles.`:'',tvmazeFailed?t`TVmaze search is unavailable.`:''].filter(Boolean).join(' · ')}
              disabled={busy||pending||tvmazePending} onClick={()=>{
                if(failed.length>0)retryFailedCatalogues();
                if(tvmazeFailed)setSearchAttempt(n=>n+1);
              }}><FiRefreshCw aria-hidden/></button>
          </div>}
          <span data-count-badge="compact">{hits.length}<span className="sr-only"> <Trans>titles</Trans></span></span>
        </div>
      </div>
      {(pending||tmdbPending||tvmazePending)&&<p className={hits.length>0?'sr-only':'tsugi-watch-muted'} role="status"><Trans>Searching metadata…</Trans></p>}
      {hits.length===0&&tvmazeFailed&&<p role="status" data-ui="tvmaze-search-unavailable"><Trans>TVmaze search is unavailable.</Trans> <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setSearchAttempt(n=>n+1)}><Trans>Retry</Trans></button></p>}
      {hits.length===0&&!tvmazeFailed&&failed.length===0&&!pending&&!tmdbPending&&!tvmazePending&&<p role="status"><Trans>No matching titles found.</Trans></p>}
      {hits.length===0&&failed.length>0&&<div className="tsugi-watch-muted" data-ui="watch-search-catalogue-failures">
        <p role="status"><Trans>Some addon catalogues could not load compatible titles.</Trans></p>
        <button type="button" className="tsugi-read-action" disabled={busy||pending} onClick={retryFailedCatalogues}><Trans>Retry</Trans></button>
      </div>}
      {hits[0]&&<div className="tsugi-search-best-match" data-ui="watch-top-match">
        <Artwork key={hits[0].key} eager src={[hits[0].item.background,hits[0].item.poster,...(hits[0].item.posterAlternatives??[])].filter((url):url is string=>!!url)} alt="" className="tsugi-search-best-art"/>
        <div className="tsugi-search-best-copy"><small><Trans>Top match</Trans> · {hits[0].item.mediaType.includes('movie')?t`Movie`:t`Series`}{hits[0].item.releaseInfo?' · '+hits[0].item.releaseInfo.slice(0,4):''}</small>
          <h4>{hits[0].item.name}</h4>
          {hits[0].item.description&&<p className="line-clamp-1">{hits[0].item.description}</p>}
          <Button intent="white" className="rounded-full" disabled={busy} onClick={()=>openTitle(hits[0].item,hits[0].target.sourceId)}><Trans>View top match</Trans></Button>
        </div></div>}
      {searchGroups.filter(group=>group.items.length>0).map(group=><section key={group.key} className="tsugi-watch-search-section" data-search-kind={group.key}>
        <div className="tsugi-watch-search-heading"><h4>{group.label}</h4><span data-count-badge="heading">{group.items.length}</span></div>
        <div className="tsugi-watch-search-row">{group.items.slice(0,resultLimit).map(({key,item,target},index)=><CardContextMenu key={key} title={item.name} actions={cardActions?.(item)} disabled={busy}><button type="button" data-ui="watch-search-result" className="tsugi-watch-search-result" aria-label={item.name} disabled={busy} onClick={()=>openTitle(item,target.sourceId)}>
          <span className="tsugi-watch-search-result-art" aria-hidden="true"><Artwork eager={index<3} src={cardArt(item,posterPattern,prefs)} alt="" standIn={<FiFilm className="tsugi-watch-search-art-fallback" aria-hidden/>}/></span>
          <span className="tsugi-watch-search-result-copy">
            <strong data-ui="watch-search-result-title">{item.name}</strong>
            {(item.releaseInfo||item.tmdbRating!=null)&&<small>{item.releaseInfo}{item.releaseInfo&&item.tmdbRating!=null?' · ':''}{item.tmdbRating!=null&&<>{'★ '}{item.tmdbRating.toFixed(1)}</>}</small>}
            {item.description&&<span className="tsugi-watch-search-result-description">{item.description}</span>}
          </span><FiArrowUpRight className="tsugi-search-result-cue" aria-hidden/>
        </button></CardContextMenu>)}</div>
      </section>)}
      {searchGroups.some(group=>group.items.length>resultLimit)&&<button type="button" className="tsugi-read-action" onClick={()=>setResultLimit(n=>n+RESULT_BATCH)}><Trans>Show more results</Trans></button>}
    </section>:home&&!targets.length?null:!targets.length?<section className="tsugi-watch-empty">
      <MovieGlyph name="addons"/><h3><Trans>No matching catalogues</Trans></h3>
      <p><Trans>Enable an addon with compatible catalogues. Stream-only addons provide playback sources but cannot populate browsing rows.</Trans></p>
      <button className="tsugi-read-action" type="button" disabled={busy} onClick={openAddons}><Trans id="Manage addons">Manage addons</Trans></button>
    </section>:<>
      {!populated.length&&<p className="tsugi-watch-muted" role="status">{stopped?<Trans>Loading paused.</Trans>:pending?<Trans>Loading titles…</Trans>:home&&homeFilter!=='all'?<Trans>No matching titles in loaded catalogues.</Trans>:<Trans>No titles available yet.</Trans>}</p>}
      <CardContextMenuHost enabled={home}>
      {populated.map(target=><WatchCatalogueShelf key={target.key} home={home} homeFilter={homeFilter}
        profileId={profileId} posterPattern={posterPattern} target={target} row={rows[target.key]} busy={busy}
        canRequest={canRequest} cardActions={cardActions} openTitle={openTitle} load={load}
        prefetch={canPrefetch&&target.key===lastPopulatedKey?prefetch:undefined}/>)}
      </CardContextMenuHost>
      {failed.length>0&&<div className="tsugi-watch-muted" data-ui="watch-catalogue-failures">
        <p role="status"><Trans>Some addon catalogues could not load compatible titles.</Trans></p>
        <div className="flex flex-wrap gap-2">{failed.map(target=>{const name=target.catalog.name;return <button key={target.key} type="button" className="tsugi-read-action" disabled={busy||!canRequest} onClick={()=>void load(target,rows[target.key]?.skip??0)}><Trans>Retry {name}</Trans></button>;})}</div>
      </div>}
      {(pending||stopped||limit<targets.length)&&<div className="flex flex-wrap gap-3">
        {limit<targets.length&&<button className="tsugi-read-action" type="button" disabled={busy} onClick={()=>{setLimit(n=>n+BATCH);setStopped(false);}}><Trans>Show more titles</Trans></button>}
        {(pending||stopped)&&<button type="button" className="tsugi-read-action" onClick={()=>setStopped(v=>!v)}>{stopped?<Trans>Continue loading</Trans>:<Trans>Pause catalogue loading</Trans>}</button>}
      </div>}
    </>}
  </>;
}

const paletteResultSelector='[data-ui="watch-search-result"]:not(:disabled,[aria-disabled="true"])';

function ownsPaletteResultKey(event:KeyboardEvent,input:HTMLInputElement|null){
  if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
  if(event.key==='ArrowDown'||event.key==='ArrowUp')return event.target===input||event.target instanceof Element&&event.target.matches(paletteResultSelector);
  return (event.key==='Home'||event.key==='End')&&event.target instanceof Element&&event.target.matches(paletteResultSelector);
}

export function WatchCatalogueBoard({scope='all',includeHistory=false,seriesDiscovery=false,calendarOnly=false,resumeOnly=false,browseNavigation,initialQuery='',initialKind,searchMount,searchOnly=false,...props}:Props){
  const [query,setQuery]=React.useState(initialQuery);
  const [submitted,setSubmitted]=React.useState(initialQuery);
  const [searchOpen,setSearchOpen]=React.useState(!!initialQuery);
  const [shortcutHint,setShortcutHint]=React.useState('');
  const [keyboardDraft,setKeyboardDraft]=React.useState<string|null>(null);
  const [controllerSearch,setControllerSearch]=React.useState(false);
  const keyboardOpen=keyboardDraft!==null;
  const [kind,setKind]=React.useState<Kind>(initialKind??(seriesDiscovery?'series':scope!=='all'?'anime':'all'));
  const [revision,setRevision]=React.useState(0);
  const dialog=React.useRef<HTMLDialogElement>(null);
  const [menuContainer,setMenuContainer]=React.useState<HTMLDialogElement|null>(null);
  const attachDialog=React.useCallback((node:HTMLDialogElement|null)=>{dialog.current=node;setMenuContainer(node);},[]);
  const searchInput=React.useRef<HTMLInputElement>(null);
  const previousFocus=React.useRef<HTMLElement|null>(null);
  const restoreFocus=React.useRef(false);
  const dialogId=React.useId();
  const triggerId=dialogId+'-trigger';
  const dismissSearch=()=>{setShortcutHint('');restoreFocus.current=true;setKeyboardDraft(null);setControllerSearch(false);setSearchOpen(false);};
  function openSearch(keyboard=usingGamepad()){
    setControllerSearch(keyboard);
    if(keyboard)setKeyboardDraft(query);
    setSearchOpen(true);
  }
  function finishKeyboard(submit:boolean){
    if(submit&&keyboardDraft!==null){
      setQuery(keyboardDraft);
      setSubmitted(keyboardDraft.trim());
    }
    setKeyboardDraft(null);
  }
  useAction('nav.controllerSearch',()=>{
    const board=dialog.current?.closest('[data-ui="watch-catalogue-board"]');
    if(!board||!board.getClientRects().length||board.closest('[hidden],[inert]'))return false;
    if(keyboardOpen)finishKeyboard(false);
    else openSearch(true);
  },!!props.active&&!props.paused&&!props.busy);
  React.useEffect(()=>ownDirectionalKeys(event=>!keyboardOpen&&!!dialog.current?.open&&event.target instanceof Node&&dialog.current.contains(event.target)&&ownsPaletteResultKey(event,searchInput.current),{insideOverlay:true}),[keyboardOpen]);
  React.useEffect(()=>{const timer=window.setTimeout(()=>setSubmitted(query.trim()),scope==='all'?200:450);return ()=>window.clearTimeout(timer);},[query,scope]);
  React.useEffect(()=>{
    const node=dialog.current;
    if(!node)return;
    if(searchOpen&&!props.paused){
      if(!node.open){
        previousFocus.current=document.activeElement instanceof HTMLElement&&document.activeElement!==document.body?document.activeElement:null;
        restoreFocus.current=false;
        node.showModal();
      }
      if(keyboardOpen)node.querySelector<HTMLButtonElement>('[data-controller-key]')?.focus({preventScroll:true});
      else searchInput.current?.focus({preventScroll:true});
    }else if(node.open){
      node.close();
      if(restoreFocus.current){
        const opener=previousFocus.current;
        const target=opener?.isConnected&&opener.getClientRects().length?opener:document.getElementById(triggerId);
        target?.focus({preventScroll:true});
      }
      previousFocus.current=null;
    }
  },[searchOpen,props.paused,triggerId,keyboardOpen]);
  const [appearance]=useAppearance(props.profileId);
  const moviesHome=includeHistory&&!resumeOnly&&scope==='all'&&!searchOnly;
  React.useEffect(()=>{
    const hub=dialog.current?.closest('.tsugi-watch-hub');
    if(!moviesHome||!hub||props.paused||props.busy)return;
    const search=(event:Event)=>{
      const value=(event as CustomEvent<string>).detail;
      if(typeof value!=='string')return;
      setQuery(value);setSubmitted(value);setSearchOpen(true);
    };
    hub.addEventListener('watch-search',search);
    return ()=>hub.removeEventListener('watch-search',search);
  },[moviesHome,props.paused,props.busy]);
  const apiOnly=moviesHome&&!appearance.addons;
  const homeTargets=React.useMemo(()=>apiOnly||seriesDiscovery||resumeOnly||searchOnly?[]:catalogueTargets(props.sources,scope,'all',''),[apiOnly,props.sources,scope,seriesDiscovery,resumeOnly,searchOnly]);
  const homeKey=React.useMemo(()=>includeHistory&&!resumeOnly&&scope==='all'&&!searchOnly
    ?JSON.stringify([props.profileId,apiOnly,homeTargets.map(({key,source})=>[key,source.manifest.id,source.manifest.version])])
    :undefined,[includeHistory,resumeOnly,scope,searchOnly,props.profileId,apiOnly,homeTargets]);
  // Discover still uses TVmaze for editorial shelves, but its series search
  // supplements the same installed catalogues and TMDB used everywhere else.
  const [searchSource]=React.useState(()=>readWatchSearchSource(props.profileId));
  const selectedSource=selectedWatchSearchSource(props.sources,searchSource);
  const selectedSourceName=selectedSource?watchAddonDisplayName(selectedSource,props.sources):undefined;
  const exclusiveSearch=searchSource!==null;
  const tvmazeSearch=!exclusiveSearch&&seriesDiscovery&&kind==='series';
  const searchScope=kind==='anime'&&scope==='anime-films'?'anime-films':'all';
  const targets=React.useMemo(()=>!submitted?[]:catalogueTargets(exclusiveSearch?(selectedSource?[selectedSource]:[]):props.sources,searchScope,kind,submitted,exclusiveSearch),[props.sources,searchScope,kind,submitted,exclusiveSearch,selectedSource]);
  const searchLabel=scope==='all'?t`Search movies & series`:t`Search anime`;
  const railSearch=searchMount?.dataset.ui==='watch-rail-search';
  const discoverSearch=searchMount?.dataset.ui==='watch-discover-search';
  React.useEffect(()=>{
    if(!discoverSearch||props.paused||!props.active)return;
    function shortcut(event:KeyboardEvent){
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='k'&&!document.querySelector('dialog[open]')){event.preventDefault();setSearchOpen(true);}
    }
    window.addEventListener('keydown',shortcut);return ()=>window.removeEventListener('keydown',shortcut);
  },[discoverSearch,props.paused,props.active]);
  const librarySearch = useDesktopArea()?.openLibrarySearch;
  const previewShortcut=(label:string)=>{if(!query.trim())setShortcutHint(label);};
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Media kinds and glyph IDs are not user-facing; every label is translated.
  const spotlightChoices=[{value:'all',label:t`All titles`,icon:'Grid'},{value:'series',label:t`Series`,icon:'TvMinimal'},{value:'movie',label:t`Movies`,icon:'Clapperboard'},{value:'anime',label:t`Anime`,icon:'ToriiGate'}] as const satisfies readonly {value:Kind;label:string;icon:SidebarIconName}[];
  const prompt=(!query.trim()&&!keyboardOpen&&shortcutHint)||
    (kind==='series'?t`Search series…`:kind==='anime'?t`Search anime…`:kind==='movie'?t`Search movies…`:t`Search`);
  const refreshLabel=seriesDiscovery?t`Refresh schedules`:resumeOnly?t`Refresh history`:t`Refresh catalogues`;
  const searchButton=<button id={triggerId} data-rail-primary={railSearch?'search':undefined} aria-keyshortcuts={railSearch||discoverSearch?'Control+k Meta+k':undefined} type="button" data-ui="watch-search-trigger" className={railSearch?'tsugi-watch-nav-item':discoverSearch?'tsugi-discover-search-button':'tsugi-watch-search-trigger'} title={searchLabel} aria-label={searchLabel} aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls={dialogId} disabled={props.busy} onClick={()=>openSearch()}>{railSearch?<WatchIcon name="Search" rail="search"/>:<MovieGlyph name="search"/>}<span>{railSearch?<Trans>Search</Trans>:discoverSearch?(scope==='all'?<Trans>Search series…</Trans>:<Trans>Search anime…</Trans>):searchLabel}</span>{(railSearch||discoverSearch)&&<kbd><Trans>Ctrl K</Trans></kbd>}</button>;
  const refreshButton=<button type="button" data-ui="watch-catalogue-refresh" className="tsugi-watch-text-action tsugi-watch-catalogue-refresh" aria-label={refreshLabel} title={refreshLabel} disabled={props.busy} onClick={()=>{if(homeKey)recentHome=undefined;invalidateTmdbPopular(props.profileId);invalidateHomeProviderCatalogues(props.profileId);setRevision(r=>r+1);}}><MovieGlyph name="refresh"/><span><Trans>Refresh</Trans></span></button>;
  const toolbar=railSearch||discoverSearch?searchButton:<div className="tsugi-watch-board-toolbar">{searchButton}</div>;
  const isHome=includeHistory&&!resumeOnly&&!searchOnly&&!seriesDiscovery;
  const noStreamingSource=!searchOnly&&!resumeOnly&&scope==='all'&&!props.sources.some(s=>s.enabled&&s.manifest.resources.includes('stream'));
  const addonHint=t`Connect a streaming addon to play titles.`;
  const streamNotice=noStreamingSource?(isHome
    ? <div data-ui="watch-stream-notice" className="tsugi-home-stream-notice"><span className="tsugi-home-browse-only"><Trans>Browse only</Trans></span><button type="button" className="tsugi-home-addon-action" aria-label={t`Manage addons`} title={addonHint} disabled={props.busy} onClick={props.openAddons}><TsugiIcon name="plug"/><Trans>Manage addons</Trans><span className="sr-only">. {addonHint}</span></button></div>
    : <p data-ui="watch-stream-notice" className="tsugi-watch-muted"><Trans>Browse titles now. Connect streaming addons in Settings to watch them.</Trans> <button type="button" className="tsugi-read-action" disabled={props.busy} onClick={props.openAddons}><Trans>Manage addons</Trans></button></p>):null;
  return <CardPreferences.Provider value={appearance}><section className="tsugi-watch-board"
    style={appearanceStyle(appearance) as React.CSSProperties}
    data-tv={appearance.tv||undefined} data-effect={appearance.effect} data-focus-cards={appearance.focus||undefined}
    data-expand={appearance.expand||undefined} data-dock={appearance.dock||undefined} data-ui="watch-catalogue-board" data-watch-home={includeHistory&&!resumeOnly&&!searchOnly||undefined} data-discovery-provider={seriesDiscovery?'tvmaze':undefined} data-search-only={searchOnly||undefined} hidden={props.paused} inert={props.paused}>
    {!props.paused&&(searchMount?createPortal(toolbar,searchMount):searchMount===undefined?toolbar:null)}
    {!isHome&&(!seriesDiscovery||calendarOnly)&&streamNotice}
    {!searchOnly&&seriesDiscovery?<>{calendarOnly&&<div className="tsugi-release-toolbar">{browseNavigation}<div className="tsugi-watch-catalogue-tools"><button type="button" className="tsugi-watch-text-action tsugi-watch-catalogue-refresh" aria-label={searchLabel} aria-haspopup="dialog" aria-expanded={searchOpen} aria-controls={dialogId} disabled={props.busy} onClick={()=>openSearch()}><MovieGlyph name="search"/><span><Trans>Search</Trans></span></button>{refreshButton}</div></div>}<SeriesDiscovery refresh={calendarOnly?undefined:refreshButton} notice={calendarOnly?undefined:streamNotice} key={props.profileId+':'+revision} profileId={props.profileId} collections={props.collections} following={props.following??[]} sources={props.sources} calendarOnly={calendarOnly} active={props.active&&!props.paused&&!searchOpen} busy={props.busy} posterPattern={props.posterPattern} cardActions={props.cardActions} openTitle={props.openTitle}/></>:!searchOnly&&<CatalogueRows homeKey={homeKey} key={JSON.stringify([props.profileId,scope,revision,homeKey??homeTargets.map(row=>row.key)])} {...props} paused={props.paused||searchOpen} targets={homeTargets} search="" scope={scope} includeHistory={includeHistory} resumeOnly={resumeOnly} browseNavigation={browseNavigation} catalogueAction={refreshButton} streamNotice={isHome?streamNotice:undefined}/>}
    <dialog ref={attachDialog} id={dialogId} className="tsugi-watch-search-dialog tsugi-watch-search-palette" data-spotlight="" data-spotlight-idle={!query.trim()&&!submitted&&!keyboardOpen||undefined} aria-label={t`Search titles`} onKeyDown={e=>{
      // Chromium's native search input can consume Escape before the dialog
      // gets its cancel event. A contextual menu keeps its own Escape.
      if(e.key==='Escape'&&!e.nativeEvent.isComposing){
        if(e.defaultPrevented||e.target instanceof Element&&e.target.closest('[data-ui="watch-card-menu"]'))return;
        e.preventDefault();e.stopPropagation();
        if(keyboardOpen)finishKeyboard(false);else dismissSearch();
        return;
      }
      if(keyboardOpen||!ownsPaletteResultKey(e.nativeEvent,searchInput.current)||submitted!==query.trim())return;
      const rows=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>(paletteResultSelector));
      if(!rows.length)return;
      const current=rows.indexOf(e.target as HTMLButtonElement);
      const target=e.key==='Home'?rows[0]:e.key==='End'?rows.at(-1):e.key==='ArrowUp'
        ?current<0?rows.at(-1):current===0?searchInput.current:rows[current-1]
        :rows[Math.min(current+1,rows.length-1)];
      e.preventDefault();e.stopPropagation();
      target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',inline:'nearest'});
      const group=target?.closest('[data-search-kind]');
      const viewport=target?.closest('[data-ui="watch-search-viewport"]');
      const heading=group?.querySelector('.tsugi-watch-search-heading');
      if(target&&viewport&&heading&&group?.querySelector(paletteResultSelector)===target){
        // Keep a group label and its count with the first keyboard-focused
        // result rather than leaving a clipped badge at the scroll seam.
        const frame=viewport.getBoundingClientRect();
        const header=heading.getBoundingClientRect();
        const row=target.getBoundingClientRect();
        const inset=parseFloat(getComputedStyle(viewport).scrollPaddingTop)||0;
        if(header.top<frame.top+inset&&row.bottom-header.top+inset<=viewport.clientHeight){
          viewport.scrollTop+=header.top-frame.top-inset;
        }
      }
    }} onCancel={e=>{e.preventDefault();if(!e.currentTarget.querySelector('[data-ui="watch-card-menu"][data-state="open"]')){if(keyboardOpen)finishKeyboard(false);else dismissSearch();}}} onClick={e=>{if(e.target===e.currentTarget)dismissSearch();}}>
      {searchOpen&&<div className="tsugi-watch-search-panel">
        <div className="tsugi-search-palette-header tsugi-spotlight-entry">
        <form className="tsugi-watch-search-bar" onSubmit={e=>{e.preventDefault();if(keyboardOpen)finishKeyboard(true);else setSubmitted(query.trim());}}>
          <SpotlightField ref={searchInput} aria-label={t`Search across addons`} value={keyboardDraft??query} maxLength={512} placeholder={prompt} onChange={e=>keyboardOpen?setKeyboardDraft(e.target.value):setQuery(e.target.value)}
            onClear={()=>{if(keyboardOpen)setKeyboardDraft('');else{setQuery('');setSubmitted('');}searchInput.current?.focus();}}/>
          <button type="button" className="tsugi-watch-search-close tsugi-spotlight-close" data-tsugi-search-action="dismiss" title={t`Close search`} aria-label={t`Close search`} aria-keyshortcuts="Escape" onClick={dismissSearch}><TsugiIcon name="close"/></button>
        </form>
        {keyboardOpen&&<p className="sr-only" role="status" aria-atomic="true">{keyboardDraft}</p>}
        {!keyboardOpen&&<div className="tsugi-search-palette-tools tsugi-spotlight-pods">
          <div className="tsugi-search-kind" role="group" aria-label={t`Media type`}>
          {spotlightChoices.map(({value,label,icon})=><button type="button" key={value} data-spotlight-shortcut="" title={label} aria-pressed={kind===value} onPointerEnter={()=>previewShortcut(label)} onPointerLeave={()=>setShortcutHint('')} onFocus={()=>previewShortcut(label)} onBlur={()=>setShortcutHint('')} onClick={()=>setKind(value)}><WatchIcon name={icon}/><span>{label}</span></button>)}
          </div>
          {librarySearch&&<button type="button" data-spotlight-shortcut="" title={t`My Library`} className="tsugi-watch-text-action tsugi-search-palette-library" onPointerEnter={()=>previewShortcut(t`My Library`)} onPointerLeave={()=>setShortcutHint('')} onFocus={()=>previewShortcut(t`My Library`)} onBlur={()=>setShortcutHint('')} onClick={()=>{setSearchOpen(false);librarySearch(query);}}><TsugiIcon name="bookmark"/><span><Trans>My Library</Trans></span></button>}
        </div>}
        </div>
        <div key={JSON.stringify([kind,submitted])} className="tsugi-search-palette-viewport tsugi-spotlight-results" data-ui="watch-search-viewport">
        {keyboardOpen?<ControllerSearchKeyboard onKey={(key)=>setKeyboardDraft(draft=>draft===null?null:key==='Backspace'?[...draft].slice(0,-1).join(''):(draft+key).slice(0,512))} onCancel={()=>finishKeyboard(false)} onDone={()=>finishKeyboard(true)}/>:<>
        {exclusiveSearch&&<p className="tsugi-watch-muted break-words" data-ui="watch-search-source-status" role={selectedSource?'status':'alert'}>{selectedSource?<Trans>Search source: {selectedSourceName} only</Trans>:<Trans>Your selected search addon is unavailable. Manage addons to change the search source.</Trans>}</p>}
        {!query.trim()&&<p className="tsugi-search-palette-idle"><Trans>Type a title to start searching.</Trans></p>}
        {exclusiveSearch&&selectedSource&&submitted&&!targets.length&&<p role="status" className="tsugi-watch-muted"><Trans>The selected addon has no compatible search catalogue for this query.</Trans></p>}
        {submitted&&(!exclusiveSearch||!!selectedSource&&targets.length>0)&&<CardContextMenuPortal.Provider value={menuContainer}><CatalogueRows key={JSON.stringify([props.profileId,scope,kind,submitted,targets.map(row=>row.key)])} {...props} openTitle={(item,sourceId)=>{
          const opener=previousFocus.current??document.getElementById(triggerId)??undefined;
          dismissSearch();restoreFocus.current=false;props.openTitle(item,sourceId,opener);
        }} targets={targets} search={submitted} scope={searchScope} kind={kind} seriesDiscovery={tvmazeSearch} exclusiveSearch={exclusiveSearch} includeHistory={false}/></CardContextMenuPortal.Provider>}
        </>}
        </div>
        {!keyboardOpen&&<div className="tsugi-search-palette-keys" aria-hidden="true">
          {controllerSearch?<><span><kbd><Trans>Menu</Trans></kbd><Trans>Open keyboard</Trans></span><span><kbd>A</kbd><Trans>Open selected</Trans></span><span><kbd>B</kbd><Trans>Close</Trans></span></>:<>
          <span><kbd>↑</kbd><kbd>↓</kbd><Trans>Navigate</Trans></span>
          <span><kbd><Trans>Enter</Trans></kbd><Trans>Open selected</Trans></span>
          <span><kbd><Trans>Esc</Trans></kbd><Trans>Close</Trans></span>
          </>}
        </div>}
      </div>}
    </dialog>
  </section></CardPreferences.Provider>;
}
