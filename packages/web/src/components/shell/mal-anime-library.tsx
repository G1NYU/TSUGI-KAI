import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { BeuiNavigation } from '@/components/beui/navigation';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { ProviderRating } from '@/components/provider-mark';
import React from 'react';
import { useReducedMotion } from 'motion/react';
import { FiCheck, FiPause, FiPlay } from 'react-icons/fi';
import { MdBlurOn } from 'react-icons/md';
import { DropdownMenu, DropdownMenuItem } from '@aiostreams/ui/dropdown-menu';
import { Popover } from '@aiostreams/ui/popover';
import { watchPosterSources } from '@/lib/watch-poster-pattern';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { MalCollectionPanel } from './mal-collection-panel';
import { AnimeDiscovery } from './anime-discovery';
import { WatchCatalogueBoard } from './watch-catalogue-board';
import { ANIME_MOVIE_FORMAT,PublicAnimeDiscovery,type PublicAnimeItem } from './anime-public-discovery';
import { Artwork, PosterCard } from '@/components/media/cards';
import { CardContextMenu,type CardContextAction } from '@/components/media/card-context-menu';
import { MovieGlyph } from '@/components/movie-icons';
import { TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import { MalIcon } from '@/components/brand-icons';
import { historyCardActions } from './watch-history-actions';
import { LandscapeDecoration } from '@/components/landscape-decoration';
import { AnimeCover } from './anime-cover';
import { RefractSettings } from './refract-settings';
import { storage } from '@/lib/storage';
import { type MalEntry } from '@/lib/mal-collection';
import { listMalAnime, importMalAnime, removeMalAnime, matchMalAnime, unmatchMalAnime, listWatchHistory, loadAddonCatalog, type AddonSource, type CatalogPage, type MalAnimeCollection, type WatchHistoryEntry, type WatchProgress, type WatchCollections } from '@/lib/hosts/shell/stremio';
import './anime-hub.css';
import { useResumeArtwork } from '@/lib/hosts/shell/watch-artwork';
import { WatchFollowingShelf } from './watch-following-shelf';
import type { WatchFollow } from '@/lib/hosts/shell/watch-following';

type Item=CatalogPage['items'][number];
export type AnimeLibraryNavigation={backToOverview():boolean};
type View='home'|'discover'|'seasonal'|'schedule'|'following'|'continue'|'watchlist'|'favorites'|'list'|'import'|'history'|'connections';
type Props={
  ref?:React.Ref<AnimeLibraryNavigation>; onNestedViewChange?(nested:boolean):void;
  profileId:number; posterPattern?:string; showMalBadges?:boolean; sources:AddonSource[]; busy:boolean;historyActive:boolean;setupOnly?:boolean;detailOpen?:boolean;initialSearch?:string;searchMount?:HTMLElement|null;
  editorialOnly?:boolean; editorialResume?:React.ReactNode; editorialOpenLibrary?():void;
  collections?:WatchCollections;
  following?:WatchFollow[]; onFollow?(item:Item):void; onUnfollow?(row:WatchFollow):void;
  run(work:()=>Promise<void>):Promise<void>;
  cardActions?(item:Item):CardContextAction[];
  openTitle(item:Item,sourceId?:number):void; openHistory(progress:WatchProgress):void;clearTitle():void; openAddons():void;openPlaybackSettings?():void;
};
const artwork=['/design/anime/hero-kagezora.webp','/design/anime/art-neon.webp','/design/anime/art-torii.webp','/design/anime/art-train.webp'];
const FEATURE_BLUR_KEY='tsugi-anime-feature-blur-v1';
const MAX_FEATURE_BLUR=20;
const DEFAULT_POSTER_BLUR=12;
const legacyFeaturedBlur={sharp:0,soft:6,frosted:12,strong:20} as const;
type FeaturedBlur = number|'automatic';
function loadFeaturedBlur():FeaturedBlur{
  const saved=storage.get<unknown>(FEATURE_BLUR_KEY);
  if(typeof saved==='number'&&Number.isInteger(saved)&&saved>=0&&saved<=MAX_FEATURE_BLUR)return saved;
  if(typeof saved==='string'&&Object.hasOwn(legacyFeaturedBlur,saved))return legacyFeaturedBlur[saved as keyof typeof legacyFeaturedBlur];
  return 'automatic';
}
function FeaturedBlurControl({blur,defaultRadius,settings=false,onChange}:{blur:FeaturedBlur;defaultRadius:number;settings?:boolean;onChange(value:FeaturedBlur):void}){
  const automatic=blur==='automatic';
  const radius=automatic?defaultRadius:blur;
  return <div className="tsugi-anime-feature-blur">
    <NativeSettingsSlider tooltip={false} min={0} max={MAX_FEATURE_BLUR} step={1} value={radius}
      aria-label={settings?t`Featured background blur`:t`Background blur`}
      aria-valuetext={automatic?t`Automatic: ${radius} px`:t`${radius} px`}
      onChange={event=>onChange(event.currentTarget.valueAsNumber)}/>
    <span className="tsugi-anime-feature-blur-value" aria-hidden="true">{t`${radius} px`}</span>
    <button type="button" aria-pressed={automatic} aria-label={t`Auto background blur`} onClick={()=>onChange('automatic')}><Trans>Auto</Trans></button>
  </div>;
}
const FEATURE_ROTATION_MS=6000; // Match the Movies & TV Home hero.
function shuffleFeatured(items:PublicAnimeItem[],avoidFirst?:string){
  const shuffled=[...items];
  for(let i=shuffled.length-1;i>0;i--){
    const j=Math.floor(Math.random()*(i+1));
    [shuffled[i],shuffled[j]]=[shuffled[j],shuffled[i]];
  }
  if(shuffled.length>1&&shuffled[0].id===avoidFirst)[shuffled[0],shuffled[1]]=[shuffled[1],shuffled[0]];
  return shuffled;
}
const identity=(mediaType:string,id:string)=>JSON.stringify([mediaType,id]);

function Shelf({title,rows,busy,onSelect,covers}:{title:string;rows:MalEntry[];busy:boolean;onSelect(row:MalEntry):void;covers:boolean}){
  if(!rows.length)return null;
  return <section className="tsugi-anime-shelf"><h3>{title}</h3><div className="tsugi-anime-track">
    {rows.slice(0,12).map(row=><button type="button" className="tsugi-anime-title" key={row.malId} disabled={busy} onClick={()=>onSelect(row)}>
      <AnimeCover malId={row.malId} enabled={covers}/><strong>{row.title}</strong><small>{row.format} · {row.progress}{row.total?' / '+row.total:''} <Trans id="episodes">episodes</Trans>{row.score>0&&<> · {row.score}/10</>}</small>
    </button>)}
  </div></section>;
}
function HistoryShelf({profileId,rows,busy,open,run,onChanged,full=false,all=false,onViewAll}:{profileId:number;rows:WatchHistoryEntry[]|null;busy:boolean;open(progress:WatchProgress):void;run(work:()=>Promise<void>):Promise<void>;onChanged(rows:WatchHistoryEntry[]):void;full?:boolean;all?:boolean;onViewAll?():void}){
  const eligible=full?rows:rows?.filter(row=>!row.progress.completed);
  const shown=all||full?eligible:eligible?.slice(0,4);
  const resumeArt=useResumeArtwork(profileId,shown?.map(row=>row.progress)??[]);
  return <section className="tsugi-anime-shelf tsugi-anime-resume-zone" data-ui={full?'anime-history':'anime-continue'}>
    <header className="tsugi-discover-section-head"><h2>{full?<Trans id="Anime watch history">Anime watch history</Trans>:<Trans id="Continue watching">Continue watching</Trans>}</h2>{onViewAll&&<button type="button" className="tsugi-watch-text-action" onClick={onViewAll}><Trans>View all</Trans><MovieGlyph name="forward"/></button>}</header>
    {shown===null||shown===undefined?<p className="tsugi-anime-empty"><Trans id="Anime history unavailable">Watch history is not available yet. Reload to check your saved progress.</Trans></p>:
      !shown.length?<p className="tsugi-anime-empty">{full?<Trans>No anime watch history.</Trans>:<Trans>No unfinished anime episodes.</Trans>}</p>:
      <div className="tsugi-anime-resume-list">{shown.map(row=>{const p=row.progress,art=resumeArt(p),percent=p.durationMs>0?Math.min(100,Math.max(0,100*p.positionMs/p.durationMs)):0,minutesLeft=Math.ceil(Math.max(0,p.durationMs-p.positionMs)/60000);
        return <CardContextMenu key={JSON.stringify([p.mediaType,p.itemId,p.videoId])} title={p.title} disabled={busy} actions={historyCardActions(profileId,row,busy,run,onChanged,full)}><button type="button" className="tsugi-anime-resume-row" disabled={busy} onClick={()=>open(p)}>
          <span className="tsugi-anime-resume-art"><Artwork src={art} alt=""/><span className="tsugi-anime-play-float"><MovieGlyph name="tv"/></span></span><span className="tsugi-anime-row-copy"><strong>{p.title}</strong>{p.episodeTitle&&<small>{p.episodeTitle}</small>}{p.durationMs>0&&<progress aria-label={t`Playback progress`} max={100} value={percent}/>} </span>{!full&&<span className="tsugi-anime-air-strip" aria-hidden="true"><Artwork src={art} alt=""/></span>}<span className="tsugi-anime-resume-time">{p.completed?<Trans>Watched</Trans>:p.durationMs>0?<Trans>{minutesLeft} min left</Trans>:null}</span>
        </button></CardContextMenu>})}</div>}
  </section>;
}

export function MalAnimeLibrary({ref,onNestedViewChange,profileId,posterPattern,showMalBadges=true,sources,busy,historyActive,setupOnly=false,editorialOnly=false,editorialResume,editorialOpenLibrary,detailOpen=false,initialSearch,searchMount,collections,following,onFollow,onUnfollow,run,openTitle,openHistory,clearTitle,openAddons,openPlaybackSettings,cardActions}:Props){
  const [collection,setCollection]=React.useState<MalAnimeCollection|null>(null);
  const [history,setHistory]=React.useState<WatchHistoryEntry[]|null>(null);
  const [view,setView]=React.useState<View>(setupOnly?'list':'home');
  React.useLayoutEffect(()=>{
    onNestedViewChange?.(!setupOnly&&view!=='home');
    return ()=>onNestedViewChange?.(false);
  },[view,setupOnly,onNestedViewChange]);
  const [discoverEntry,setDiscoverEntry]=React.useState<{genre?:string;format?:string}>({});
  const [covers,setCovers]=React.useState(()=>storage.get<boolean>('tsugi-anime-cover-lookup-v1')===true);
  const coverEnabled=covers&&historyActive&&!setupOnly;
  const [illustration,setIllustration]=React.useState(0);
  const [blur,setBlur]=React.useState<FeaturedBlur>(loadFeaturedBlur);
  const updateBlur=(value:FeaturedBlur)=>{
    setBlur(value);
    storage.set(FEATURE_BLUR_KEY,value);
  };
  const [featured,setFeatured]=React.useState<PublicAnimeItem[]>([]);
  const [featureId,setFeatureId]=React.useState<string>();
  const featureIndex=Math.max(0,featured.findIndex(item=>item.id===featureId));
  const feature=featured[featureIndex];
  const showCarousel=!feature||featured.length>1;
  const defaultBlurRadius=feature&&!feature.background?DEFAULT_POSTER_BLUR:0;
  const customBlurRadius=blur!=='automatic'?blur:undefined;
  const featureKey=feature?.id;
  const nextFeatureKey=featured.length>1?featured[(featureIndex+1)%featured.length]?.id:undefined;
  const heroRef=React.useRef<HTMLElement>(null);
  const navRef=React.useRef<HTMLElement>(null);
  const [heroVisible,setHeroVisible]=React.useState(true);
  const [documentVisible,setDocumentVisible]=React.useState(()=>typeof document==='undefined'||!document.hidden);
  const [heroPaused,setHeroPaused]=React.useState(false);
  const [heroHovered,setHeroHovered]=React.useState(false);
  const [heroFocused,setHeroFocused]=React.useState(false);
  const [blurOpen,setBlurOpen]=React.useState(false);
  const reducedMotion=useReducedMotion();
  const overviewVisible=view==='home'&&!setupOnly&&!detailOpen&&historyActive;
  const receiveFeatured=React.useCallback((items:PublicAnimeItem[])=>{
    const randomized=shuffleFeatured(items);
    setFeatured(previous=>{
      // Reusing a cached season or opening title details should not reorder
      // the deck midway through a visit. Only new titles enter the tail.
      const byId=new Map(randomized.map(item=>[item.id,item]));
      const next=previous.flatMap(item=>{
        const current=byId.get(item.id);
        byId.delete(item.id);
        return current?[current]:[];
      });
      return [...next,...byId.values()];
    });
  },[]);
  React.useEffect(()=>{
    if(featureKey&&featureKey!==featureId)setFeatureId(featureKey);
  },[featureId,featureKey]);
  React.useLayoutEffect(()=>{
    if(!overviewVisible)return;
    const nav=navRef.current,hub=nav?.parentElement;
    if(!nav||!hub)return;
    const update=()=>{
      const height=Math.ceil(nav.getBoundingClientRect().height);
      if(height>0)hub.style.setProperty('--anime-nav-measured-height',`${height}px`);
    };
    update();
    const observer=typeof ResizeObserver==='undefined'?null:new ResizeObserver(update);
    observer?.observe(nav);
    return()=>{observer?.disconnect();hub.style.removeProperty('--anime-nav-measured-height');};
  },[overviewVisible]);
  React.useEffect(()=>{
    if(!overviewVisible){setHeroHovered(false);setHeroFocused(false);setBlurOpen(false);return;}
    const node=heroRef.current;
    const updateVisibility=()=>setDocumentVisible(!document.hidden);
    updateVisibility();
    document.addEventListener('visibilitychange',updateVisibility);
    const observer=node&&typeof IntersectionObserver!=='undefined'
      ?new IntersectionObserver(entries=>setHeroVisible(entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.2)),{threshold:[0,.2]}):null;
    if(node&&observer)observer.observe(node);
    return()=>{observer?.disconnect();document.removeEventListener('visibilitychange',updateVisibility);};
  },[overviewVisible]);
  React.useEffect(()=>{
    if(!overviewVisible||busy||reducedMotion||heroPaused||heroHovered||heroFocused||blurOpen||!heroVisible||!documentVisible||!nextFeatureKey||nextFeatureKey===featureKey)return;
    const timer=window.setTimeout(()=>setFeatureId(nextFeatureKey),FEATURE_ROTATION_MS);
    return()=>window.clearTimeout(timer);
  },[overviewVisible,busy,reducedMotion,heroPaused,heroHovered,heroFocused,blurOpen,heroVisible,documentVisible,nextFeatureKey,featureKey]);
  function moveHero(direction:number){
    if(featured.length)setFeatureId(featured[(featureIndex+direction+featured.length)%featured.length].id);
    else setIllustration(index=>(index+direction+artwork.length)%artwork.length);
  }
  const [selected,setSelected]=React.useState<number|null>(null);
  const [catalogue,setCatalogue]=React.useState('');
  const [query,setQuery]=React.useState('');
  const [page,setPage]=React.useState<CatalogPage|null>(null);
  const [review,setReview]=React.useState<Item|null>(null);
  const [confirmUnmatch,setConfirmUnmatch]=React.useState(false);
  const attempted=React.useRef(false),historyAttempted=React.useRef(false);
  const selectionRef=React.useRef<HTMLElement>(null);
  const seen=React.useRef(new Set<string>());
  const entry=collection?.entries.find(row=>row.malId===selected);
  const link=collection?.matches.find(row=>row.malId===selected);
  const movie=entry?.format.toLowerCase()==='movie';
  const catalogs=sources.filter(source=>source.enabled).flatMap(source=>source.manifest.catalogs.map((catalog,index)=>({source,catalog,key:source.sourceId+':'+index})))
    .filter(({catalog})=>[movie?'movie':'series','anime'].includes(catalog.mediaType)&&
      catalog.extras.some(extra=>extra.name==='search'&&!extra.options.length)&&
      catalog.extras.every(extra=>!extra.required||extra.name==='search'||extra.name==='skip'));
  const chosen=catalogs.find(row=>row.key===catalogue);
  const matchedIds=new Set(collection?.matches.map(row=>identity(row.mediaType,row.itemId))??[]);
  // Classify only explicit anime identities and saved source assignments.
  const isKnownAnime=(mediaType:string,id:string)=>mediaType==='anime'||mediaType.startsWith('anime.')||/^(mal|kitsu|anilist):[1-9][0-9]*$/.test(id)||matchedIds.has(identity(mediaType,id));
  const animeHistory=history?.filter(({progress:p,importedStremio})=>!importedStremio&&isKnownAnime(p.mediaType,p.itemId))??null;
  const libraryViews:View[]=['watchlist','continue','favorites','history','list','import'];
  const inLibrary=libraryViews.includes(view);
  const saved=(view==='favorites'?collections?.favorites:collections?.queue)?.filter(item=>isKnownAnime(item.mediaType,item.id));
  const followedIds=new Set(following?.filter(row=>row.scope==='anime').map(row=>row.id));
  async function reload(){await run(async()=>setCollection(await listMalAnime(profileId)));}
  async function reloadHistory(){await run(async()=>{setHistory(null);setHistory(await listWatchHistory(profileId));});}
  React.useEffect(()=>{
    if(editorialOnly)return;
    if(!historyActive)historyAttempted.current=false;
    if(busy||(!historyActive&&!setupOnly))return;
    if(!attempted.current){attempted.current=true;void reload();return;}
    if(historyActive&&collection&&!historyAttempted.current){historyAttempted.current=true;void reloadHistory();}
  },[busy,historyActive,setupOnly,editorialOnly,collection!==null]);
  React.useEffect(()=>{if(selected!==null){selectionRef.current?.focus({preventScroll:true});selectionRef.current?.scrollIntoView({block:'nearest'});}},[selected]);
  function reset(){setPage(null);setReview(null);setConfirmUnmatch(false);seen.current.clear();clearTitle();}
  function navigate(next:View){
    if(next==='home'&&view!=='home'){
      const shuffled=shuffleFeatured(featured,featureKey);
      setFeatured(shuffled);
      setFeatureId(shuffled[0]?.id);
    }
    setView(next);setDiscoverEntry({});setSelected(null);reset();
  }
  React.useImperativeHandle(ref,()=>({backToOverview(){
    if(setupOnly||view==='home'||busy)return false;
    navigate('home');
    return true;
  }}));
  function browse(filter:{genre?:string;format?:string}){navigate('discover');setDiscoverEntry(filter);}
  function choose(row:MalEntry){
    if(setupOnly)return;
    setSelected(row.malId);setQuery(row.title);setCatalogue('');reset();
  }
  async function search(skip=0){
    if(!chosen||!entry||!query.trim())return;
    setReview(null);clearTitle();
    if(skip===0){setPage(null);seen.current.clear();}
    const extras:Record<string,string>={search:query.trim()};
    if(chosen.catalog.extras.some(extra=>extra.name==='skip'&&(skip>0||extra.required)))extras.skip=String(skip);
    const next=await loadAddonCatalog(profileId,{kind:'catalog',sourceId:chosen.source.sourceId,mediaType:chosen.catalog.mediaType,catalogId:chosen.catalog.id,extras});
    const fingerprint=JSON.stringify(next.items.map(row=>row.id).sort());
    if(seen.current.has(fingerprint))setPage({...next,nextSkip:null});
    else{seen.current.add(fingerprint);setPage(next);}
  }
  async function saveMatch(){
    if(!entry||!chosen||!review)return;
    const item=review,sourceId=chosen.source.sourceId;
    let saved=false;
    await run(async()=>{const next=await matchMalAnime(profileId,entry.malId,sourceId,item);setCollection(next);setReview(null);setPage(null);saved=true;});
    if(saved)openTitle(item,sourceId);
  }
  if(!collection&&setupOnly)return <section className="space-y-3" data-ui="mal-anime-library"><h2><Trans id="Anime collection">Anime collection</Trans></h2><button className="tsugi-read-action" disabled={busy} onClick={()=>void reload()}><Trans id="Load anime collection">Load anime collection</Trans></button></section>;
  const rows=collection?.entries??[];
  const importedCount=rows.length;
  const primarySections=setupOnly?([
    ['list',t`MyAnimeList`],['import',t`Import lists`],['connections',t`Settings`]
  ] as const):([['home',t`Overview`],['discover',t`Discover`]] as const);
  const secondarySections=([
    ['seasonal',t`Seasonal`],['schedule',t`Schedule`],['following',t`Followed anime`],
    ['watchlist',t`My library`],['connections',t`Settings`]
  ] as const).filter(([id])=>!editorialOnly||id==='seasonal'||id==='schedule');
  const section=inLibrary&&!setupOnly?'watchlist':view;
  const currentSecondary=!setupOnly?secondarySections.find(([id])=>id===section):undefined;

  return <section className="tsugi-anime-hub space-y-5" data-ui="mal-anime-library" data-anime-overview={view==='home'&&!setupOnly||undefined} hidden={detailOpen} inert={detailOpen}>
    <nav ref={navRef} className="tsugi-anime-nav" aria-label={t({id:'Anime Hub sections',message:'Anime Hub sections'})}>
      <div className="tsugi-anime-nav-inner"><strong className="tsugi-anime-nav-name"><Trans>Anime</Trans></strong><div className="tsugi-anime-nav-tabs">
      <div className="tsugi-anime-primary-tabs">
        <BeuiNavigation<View> label={t({id:'Anime Hub sections',message:'Anime Hub sections'})} value={section} onChange={navigate}
          choices={primarySections.map(([id,label])=>({value:id,label,disabled:busy}))}/>
      </div>
      {!setupOnly&&<div className="tsugi-anime-more-wrap"><DropdownMenu data-ui="anime-more-menu" side="bottom" align="start" sideOffset={6} collisionPadding={12} className="tsugi-anime-more-menu min-w-48"
        trigger={<button type="button" className="tsugi-anime-more" data-ui="anime-more" data-active={!!currentSecondary||undefined}
          aria-current={currentSecondary?'page':undefined} disabled={busy} title={currentSecondary?.[1]??t({id:'More',message:'More'})}>
          <span>{currentSecondary?.[1]??t({id:'More',message:'More'})}</span>
          <svg aria-hidden="true" data-ui-dropdown-indicator="" width="10" height="10" viewBox="0 0 24 24"><circle className="UI-DropdownIndicator__dot" cx="12" cy="12" r="7.2" fill="currentColor"/></svg>
        </button>}>
        {secondarySections.map(([id,label])=><DropdownMenuItem key={id} aria-current={section===id?'page':undefined} disabled={busy} onSelect={()=>navigate(id)}>
          <span className="flex-1">{label}</span>{section===id&&<FiCheck aria-hidden className="text-[--tsugi-accent]"/>}
        </DropdownMenuItem>)}
      </DropdownMenu></div>}
      </div></div>
      {!setupOnly&&inLibrary&&<div className="tsugi-anime-subnav tsugi-watch-text-tabs" role="group" data-selection-glide="border" aria-label={t`Anime library sections`}>{([['watchlist',t`Watchlist`],['continue',t`Continue watching`],['favorites',t`Favorites`],['history',t`History`],['list',t`MyAnimeList`]] as const).map(([id,label])=><button type="button" key={id} aria-current={(view===id||id==='list'&&view==='import')?'page':undefined} disabled={busy} onClick={()=>navigate(id)}>{label}</button>)}<SelectionGlide kind="border" selection={view}/></div>}
    </nav>
    {!setupOnly&&!editorialOnly&&<WatchCatalogueBoard searchOnly initialQuery={initialSearch} searchMount={searchMount} profileId={profileId} posterPattern={posterPattern} sources={sources} busy={busy} active={historyActive} paused={detailOpen} scope="anime" run={run} cardActions={cardActions} openTitle={openTitle} openAddons={openAddons}/>}
    {view==='connections'&&<section className="tsugi-anime-settings" data-ui="anime-connections">
      <header className="tsugi-discover-intro"><h1><Trans>Anime settings</Trans></h1></header>
      <section className="tsugi-anime-settings-group">
        <h2><Trans>Artwork</Trans></h2>
        {!setupOnly&&<div className="tsugi-anime-setting-row tsugi-anime-blur-setting">
          <span><strong><Trans>Featured background blur</Trans></strong><small><Trans>Soften the artwork behind the featured anime. Posters and text stay sharp.</Trans></small></span>
          <FeaturedBlurControl settings blur={blur} defaultRadius={defaultBlurRadius} onChange={updateBlur}/>
        </div>}
        <label className="tsugi-anime-setting-row"><span><strong><Trans id="Fetch anime covers">Fetch anime covers</Trans></strong><small><Trans id="Anime cover lookup description">Optional anime covers use the public Tenrai metadata API and the MyAnimeList image CDN. Only visible imported MAL IDs are requested; no progress, scores, profile names or keys are sent.</Trans></small></span><input type="checkbox" aria-label={t({id:"Fetch anime covers",message:"Fetch anime covers"})} checked={covers} onChange={event=>{const next=event.target.checked;storage.set('tsugi-anime-cover-lookup-v1',next);setCovers(next);}}/></label>
      </section>
      <section className="tsugi-anime-settings-group">
        <h2><Trans>Library</Trans></h2>
        <div className="tsugi-anime-setting-row tsugi-anime-import-setting">
          <span><strong><Trans>MyAnimeList</Trans></strong><small><Trans>Import an XML export without signing in.</Trans></small></span>
          <button type="button" className="tsugi-discover-button" disabled={busy} onClick={()=>navigate('import')}><MovieGlyph name="download"/><Trans id="Import MyAnimeList anime">Import MyAnimeList anime</Trans></button>
        </div>
      </section>
      <section className="tsugi-anime-settings-group">
        <h2><Trans>Tracking</Trans></h2>
        <RefractSettings key={profileId} profileId={profileId} busy={busy} run={run}/>
      </section>
      <section className="tsugi-anime-settings-group">
        <h2><Trans>Playback sources</Trans></h2>
        <div className="tsugi-discover-actions"><button type="button" className="tsugi-discover-button" onClick={openAddons} disabled={busy}><MovieGlyph name="addons"/><Trans>Manage addons</Trans></button>{openPlaybackSettings&&<button type="button" className="tsugi-discover-button" onClick={openPlaybackSettings} disabled={busy}><TsugiWorkspaceSettingsIcon /><Trans>Playback settings</Trans></button>}</div>
      </section>
    </section>}
    {view==='home'&&<>
      <section ref={heroRef} className="tsugi-anime-hero" data-feature-id={featureKey}
        data-custom-blur={customBlurRadius===undefined?undefined:customBlurRadius===0?'sharp':customBlurRadius>=16?'strong':'soft'}
        style={customBlurRadius===undefined?undefined:{'--tsugi-anime-feature-blur':customBlurRadius+'px'} as React.CSSProperties} aria-label={feature?t`Featured anime`:undefined}
        onFocusCapture={()=>setHeroFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHeroFocused(false);}}>
        {feature?<Artwork key={feature.id} eager src={[feature.background,feature.poster,...(feature.posterAlternatives??[])].filter((value):value is string=>!!value)} alt="" className={'tsugi-anime-backdrop tsugi-anime-title-art'+(!feature.background?' tsugi-anime-poster-backdrop':'')}/>:<LandscapeDecoration key={illustration} fallback={artwork[illustration]} className="tsugi-anime-backdrop" active={historyActive}/>}
        <div className="tsugi-anime-hero-copy" onPointerEnter={()=>setHeroHovered(true)} onPointerLeave={()=>setHeroHovered(false)}><span className="tsugi-anime-eyebrow">{feature?<Trans>Featured anime</Trans>:<Trans>Anime</Trans>}</span>
          <h2 className="tsugi-anime-heading">{feature?feature.name:<Trans id="Anime Hub">Anime Hub</Trans>}</h2>
          {feature&&<div className="tsugi-anime-hero-meta">{feature.malRating!==undefined&&<span className="tsugi-anime-stats"><ProviderRating provider="mal" label={t`MAL`} value={feature.malRating.toFixed(1)+'/10'}/></span>}{feature?.year&&<span>{feature.year}</span>}{feature?.format&&<span>{feature.format}</span>}{feature?.genres?.length? <span>{feature.genres.slice(0,3).join(' · ')}</span>:null}</div>}
          {feature?.description?<p className="line-clamp-3">{feature.description}</p>:<p className="tsugi-watch-muted">{editorialOnly?<Trans>Browse seasonal anime, films and your AIO favourites.</Trans>:<Trans>Browse anime, films and your imported MyAnimeList collection.</Trans>}</p>}
          <div className="tsugi-discover-actions">{feature&&<button type="button" className="tsugi-discover-button tsugi-discover-primary" disabled={busy} onClick={()=>openTitle(feature)}><MovieGlyph name="tv"/><Trans>Anime details</Trans></button>}<button type="button" className="tsugi-discover-button" disabled={busy} onClick={()=>navigate('discover')}><MovieGlyph name="discover"/><Trans id="Discover anime">Discover anime</Trans></button><button type="button" className="tsugi-discover-button" disabled={busy} onClick={()=>editorialOnly?editorialOpenLibrary?.():navigate('watchlist')}><MovieGlyph name="list"/>{editorialOnly?<Trans>AIO favourites</Trans>:<Trans>My library</Trans>}</button></div>
        </div>
        {feature?.poster&&!feature.background&&<div className="tsugi-anime-feature-poster"><Artwork key={feature.id} eager src={watchPosterSources(feature,posterPattern)} alt=""/></div>}
        <div className="tsugi-anime-hero-tools"
          onPointerEnter={()=>setHeroHovered(true)} onPointerLeave={()=>setHeroHovered(false)}>
          {showCarousel&&<div className="tsugi-anime-hero-controls" role="group" aria-label={feature?t`Featured titles`:t`Artwork controls`}>
            <button type="button" aria-label={feature?t`Previous featured title`:t`Previous bundled illustration`} disabled={busy} onClick={()=>moveHero(-1)}>‹</button>
            <span>{(feature?featureIndex:illustration)+1} / {featured.length||artwork.length}</span>
            <button type="button" aria-label={feature?t`Next featured title`:t`Next bundled illustration`} disabled={busy} onClick={()=>moveHero(1)}>›</button>
            {feature&&!reducedMotion&&<button type="button" className="tsugi-anime-hero-autoplay" aria-label={heroPaused?t`Resume featured rotation`:t`Pause featured rotation`} disabled={busy} onClick={()=>setHeroPaused(value=>!value)}>{heroPaused?<FiPlay aria-hidden/>:<FiPause aria-hidden/>}</button>}
          </div>}
          <Popover modal={false} open={blurOpen&&overviewVisible} onOpenChange={open=>{
            setBlurOpen(open);
            // The portalled slider may close before React delivers pointer leave.
            if(!open)setHeroHovered(!!heroRef.current?.querySelector('.tsugi-anime-hero-copy:hover, .tsugi-anime-hero-tools:hover'));
          }}
            side="top" align="end" sideOffset={4} collisionPadding={12} onOpenAutoFocus={undefined} aria-label={t`Background blur`}
            className="tsugi-anime-blur-popover"
            trigger={<button type="button" className="tsugi-anime-blur-trigger" title={t`Background blur`} aria-label={t`Background blur`}><MdBlurOn size={18} aria-hidden/></button>}>
            <strong><Trans>Background blur</Trans></strong>
            <FeaturedBlurControl blur={blur} defaultRadius={defaultBlurRadius} onChange={updateBlur}/>
          </Popover>
        </div>
      </section>
      {!setupOnly&&!detailOpen&&<PublicAnimeDiscovery showMalBadges={showMalBadges} posterPattern={posterPattern} active={historyActive} busy={busy} cardActions={cardActions} openTitle={openTitle} onFeatured={receiveFeatured} overview={{resume:editorialOnly?editorialResume:<HistoryShelf profileId={profileId} rows={animeHistory} busy={busy} open={openHistory} run={run} onChanged={setHistory} onViewAll={()=>navigate('continue')}/>,openDiscover:()=>navigate('discover'),openSeasonal:()=>navigate('seasonal'),openSchedule:()=>navigate('schedule'),openFilms:()=>browse({format:ANIME_MOVIE_FORMAT}),openGenre:genre=>browse({genre})}}/>}
      <Shelf title={t({id:'Watching in My List',message:'Watching in My List'})} rows={rows.filter(row=>row.status==='active')} busy={busy} onSelect={choose} covers={coverEnabled}/>
      <Shelf title={t({id:'Anime films in My List',message:'Anime films in My List'})} rows={rows.filter(row=>row.format.toLowerCase()==='movie')} busy={busy} onSelect={choose} covers={coverEnabled}/>
      <Shelf title={t({id:'Plan to watch',message:'Plan to watch'})} rows={rows.filter(row=>row.status==='planned')} busy={busy} onSelect={choose} covers={coverEnabled}/>
    </>}
    {view==='seasonal'&&!setupOnly&&<PublicAnimeDiscovery showMalBadges={showMalBadges} posterPattern={posterPattern} key="seasonal" seasonal active={historyActive&&!detailOpen} busy={busy} cardActions={cardActions} openTitle={openTitle}/>}
    {view==='discover'&&!setupOnly&&<PublicAnimeDiscovery showMalBadges={showMalBadges} posterPattern={posterPattern} key={JSON.stringify(['discover',discoverEntry.genre,discoverEntry.format])} initialGenre={discoverEntry.genre} initialFormat={discoverEntry.format} active={historyActive&&!detailOpen} busy={busy} cardActions={cardActions} openTitle={openTitle}/>}
    {view==='discover'&&!editorialOnly&&<details className="tsugi-anime-addon-browser"><summary><Trans>Addon catalogues</Trans></summary><AnimeDiscovery profileId={profileId} posterPattern={posterPattern} sources={sources} busy={busy} run={run} cardActions={cardActions} openTitle={openTitle} clearTitle={clearTitle} openAddons={openAddons}/></details>}
    {view==='schedule'&&!setupOnly&&<PublicAnimeDiscovery showMalBadges={showMalBadges} key="schedule" posterPattern={posterPattern} schedule follows={followedIds} onFollow={onFollow} openFollowing={()=>navigate('following')} active={historyActive&&!detailOpen} busy={busy} cardActions={cardActions} openTitle={openTitle}/>}
    {view==='following'&&!setupOnly&&cardActions&&onUnfollow&&<WatchFollowingShelf rows={following??[]} anime posterPattern={posterPattern} busy={busy} cardActions={cardActions} openTitle={openTitle} unfollow={onUnfollow}/>}
    {(view==='history'||view==='continue')&&<><HistoryShelf profileId={profileId} rows={animeHistory} full={view==='history'} all busy={busy} open={openHistory} run={run} onChanged={setHistory}/><button className="tsugi-discover-button" disabled={busy} onClick={()=>void reloadHistory()}><MovieGlyph name="refresh"/><Trans id="Reload history">Reload history</Trans></button></>}
    {(view==='watchlist'||view==='favorites')&&<section className="tsugi-anime-catalogue"><header className="tsugi-discover-intro"><h1>{view==='favorites'?<Trans>Anime favorites</Trans>:<Trans>Anime watchlist</Trans>}</h1></header>{!saved?<p role="status" className="tsugi-anime-empty"><Trans>Loading your library…</Trans></p>:saved.length?<div className="tsugi-anime-poster-grid">{saved.map(item=><PosterCard key={identity(item.mediaType,item.id)} title={item.name} image={watchPosterSources(item,posterPattern)} disabled={busy} contextActions={cardActions?.(item)} onClick={()=>openTitle(item)}/>)}</div>:<p className="tsugi-anime-empty"><Trans>No saved anime in this collection.</Trans></p>}</section>}
    {!collection&&(view==='list'||view==='import')&&<button type="button" className="tsugi-discover-button" disabled={busy} onClick={()=>void reload()}><Trans id="Load anime collection">Load anime collection</Trans></button>}
    {collection&&view==='list'&&!setupOnly&&<><header className="tsugi-discover-intro"><h1><Trans>MyAnimeList</Trans></h1><button type="button" className="tsugi-discover-button tsugi-discover-primary" disabled={busy} onClick={()=>navigate('import')}><MovieGlyph name="download"/><Trans>Import list</Trans></button></header><section className="tsugi-anime-tracker-banner"><div><h2><Trans>MyAnimeList</Trans></h2><p><Trans>Local imported list · no account connection</Trans></p></div><MalIcon className="tsugi-anime-tracker-logo"/></section><div className="tsugi-anime-stat-grid"><div><small><Trans>Total titles</Trans></small><strong>{rows.length}</strong></div><div><small><Trans>Episodes logged</Trans></small><strong>{rows.reduce((n,row)=>n+row.progress,0)}</strong></div><div><small><Trans>Completed</Trans></small><strong>{rows.filter(row=>row.status==='completed').length}</strong></div><div><small><Trans>Mean score / 10</Trans></small><strong>{rows.some(row=>row.score>0)?(rows.reduce((n,row)=>n+row.score,0)/rows.filter(row=>row.score>0).length).toFixed(1):'—'}</strong></div></div></>}
    {collection&&view==='import'&&!setupOnly&&<header className="tsugi-discover-intro"><h1><Trans>Import anime lists</Trans></h1></header>}
    {collection&&(view==='list'||view==='import')&&<div className={view==='import'?'tsugi-anime-import-layout':undefined}><MalCollectionPanel key={view} kind="anime" entries={rows} busy={busy} selectedId={selected} run={run} onSelect={setupOnly?undefined:choose} renderArtwork={coverEnabled?row=><AnimeCover malId={row.malId} enabled/>:undefined}
      animeLayout={!setupOnly?(view==='import'?'import':'list'):undefined}
      isAssigned={row=>collection.matches.some(match=>match.malId===row.malId)}
      onImport={async entries=>{setCollection(await importMalAnime(profileId,entries));if(view==='import'&&!setupOnly)navigate('list');}}
      onRemove={async id=>{setCollection(await removeMalAnime(profileId,id));if(selected===id){setSelected(null);reset();}}}/>
      {view==='import'&&!setupOnly&&<aside className="tsugi-anime-import-guide"><section><h3><Trans>What comes across</Trans></h3><p><Trans>Anime title and MAL ID, watch status, episode progress and personal score.</Trans></p><p><Trans>Existing entries are preserved. Imported progress is not local playback history.</Trans></p><p><Trans>Imported snapshots are read-only.</Trans></p></section><section><h3><Trans>How to get your list</Trans></h3><p><Trans>Export your anime list from MyAnimeList as XML or compressed XML.</Trans></p><a href="https://myanimelist.net/panel.php?go=export" target="_blank" rel="noreferrer" className="tsugi-watch-text-action"><Trans>MAL export page</Trans><MovieGlyph name="forward"/></a></section><section><h3><Trans>AniList</Trans></h3><p><Trans>AniList anime-list import is not yet supported in Watch.</Trans></p></section></aside>}
    </div>}
    {!editorialOnly&&(view==='home'||setupOnly)&&<section className="tsugi-anime-connections" data-ui="anime-connection-shortcuts">
      <button type="button" disabled={busy} onClick={()=>navigate('list')}><span className="tsugi-anime-provider-icon">MAL</span><span><strong><Trans id="MyAnimeList">MyAnimeList</Trans></strong><small><Trans>{importedCount} local titles</Trans></small></span><MovieGlyph name="forward"/></button>
      {setupOnly&&<button type="button" disabled={busy} onClick={()=>navigate('list')}><span className="tsugi-anime-provider-icon" data-kind="import"><MovieGlyph name="download"/></span><span><strong><Trans>Import lists</Trans></strong><small><Trans>MAL XML / XML.GZ</Trans></small></span><MovieGlyph name="forward"/></button>}
      <button type="button" disabled={busy} onClick={()=>navigate('connections')}><span className="tsugi-anime-provider-icon" data-kind="refract"><MovieGlyph name="refract"/></span><span><strong><Trans id="Refract">Refract</Trans></strong><small><Trans id="Anime Refract shortcut">Connect personal key</Trans></small></span><MovieGlyph name="forward"/></button>
    </section>}
    {setupOnly&&view==='list'&&<p><Trans id="Anime onboarding import note">Imported titles are available in Anime Hub after setup. Choose playback sources there whenever you are ready.</Trans></p>}
    {!setupOnly&&entry&&<section ref={selectionRef} tabIndex={-1} aria-labelledby="mal-source-title" className="tsugi-anime-source space-y-3" data-ui="mal-anime-source">
      <div className="flex flex-wrap items-center justify-between gap-2"><h4 id="mal-source-title" className="break-words">{entry.title}</h4><button className="tsugi-read-action" disabled={busy} onClick={()=>{setSelected(null);reset();}}><Trans id="Close">Close</Trans></button></div>
      <p><Trans id="Anime source matching description">Select a searchable catalogue from your installed addons. Confirm the exact title before choosing a video or episode. Imported episode counts do not set local watch history or send Refract events.</Trans></p>
      {link&&<div className="space-y-2" data-ui="mal-anime-saved-match"><p><Trans id="Saved source">Saved source</Trans> · {link.name} · {sources.find(source=>source.sourceId===link.sourceId)?.manifest.name??t({id:'Unavailable source',message:'Unavailable source'})}</p>
        <div className="flex flex-wrap gap-2"><button className="tsugi-read-action" disabled={busy||!sources.some(source=>source.sourceId===link.sourceId&&source.enabled)} onClick={()=>openTitle({id:link.itemId,name:link.name,mediaType:link.mediaType},link.sourceId)}><Trans id="Open saved anime source">Open saved anime source</Trans></button>
        {!confirmUnmatch?<button className="tsugi-read-action" disabled={busy} onClick={()=>setConfirmUnmatch(true)}><Trans id="Forget anime source">Forget anime source</Trans></button>:<><button className="tsugi-read-action" disabled={busy} onClick={()=>void run(async()=>{setCollection(await unmatchMalAnime(profileId,entry.malId));reset();})}><Trans id="Confirm forget source">Confirm forget source</Trans></button><button className="tsugi-read-action" disabled={busy} onClick={()=>setConfirmUnmatch(false)}><Trans id="Cancel">Cancel</Trans></button></>}
        </div></div>}
      {!catalogs.length?<div className="space-y-2"><p><Trans id="No searchable anime catalogue">No compatible searchable catalogue is enabled. Add or enable an appropriate anime, movie or series addon.</Trans></p><button className="tsugi-read-action" disabled={busy} onClick={openAddons}><Trans id="Manage addons">Manage addons</Trans></button></div>:
      <form className="space-y-2" onSubmit={event=>{event.preventDefault();void run(()=>search());}}>
        <label><Trans id="Search catalogue">Search catalogue</Trans><select className="tsugi-menu-select w-full" aria-label={t({id:'Anime source catalogue',message:'Anime source catalogue'})} value={catalogue} disabled={busy} onChange={event=>{setCatalogue(event.target.value);reset();}}>
          <option value=""><Trans id="Select a catalogue">Select a catalogue</Trans></option>{catalogs.map(row=><option key={row.key} value={row.key}>{row.source.manifest.name} · {row.catalog.name} · {row.catalog.mediaType}</option>)}
        </select></label>
        <input className="tsugi-read-input w-full min-w-0" aria-label={t({id:'Search imported anime',message:'Search imported anime'})} value={query} maxLength={512} disabled={busy} onChange={event=>{setQuery(event.target.value);reset();}}/>
        <button type="submit" className="tsugi-read-action" disabled={busy||!chosen||!query.trim()}><Trans id="Search anime">Search anime</Trans></button>
      </form>}
      {page?.items.map(row=><button key={row.id} type="button" className="tsugi-read-row w-full text-left" aria-pressed={review?.id===row.id} disabled={busy} onClick={()=>{clearTitle();setReview(row);}}><span className="min-w-0 break-words">{row.name}</span><span><Trans id="Review">Review</Trans></span></button>)}
      {page?.items.length===0&&<p><Trans id="No matching anime titles">No matching titles on this catalogue. Try a different source or title.</Trans></p>}
      {page?.nextSkip!=null&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void run(()=>search(page.nextSkip!))}><Trans id="Next page">Next page</Trans></button>}
      {review&&<section className="space-y-2" data-ui="mal-anime-match"><h4><Trans id="Review source match">Review source match</Trans></h4><p>{entry.title} → {review.name}</p><p>{chosen?.source.manifest.name} · {review.mediaType}</p><p><Trans id="Anime match persisted">Confirming saves this source assignment in your Watch profile.</Trans></p><button className="tsugi-read-action" disabled={busy} onClick={()=>void saveMatch()}><Trans id="Save and open matched anime">Save and open matched anime</Trans></button></section>}
    </section>}
  </section>;
}
