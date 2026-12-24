import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiArrowRight, FiBookmark, FiDisc, FiFilm, FiHeadphones, FiMusic, FiMoreHorizontal, FiPause, FiPlay, FiSearch, FiStar } from 'react-icons/fi';
import { AnimeCollectionMenu, animeSeriesActions, openCollectionReference } from '@/components/media/anime-collection-menu';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { musicBrainzRecordingSearchUrl, musicBrainzSoundtrackSearchUrl } from '@/lib/anime-collection-links';
import { readRememberedWatchProfile, useDesktopArea } from '@/lib/desktop-area';
import type { AnimeSeriesIntent } from '@/lib/anime-series-links';
import { loadWatchSetup, searchTmdb } from '@/lib/hosts/shell/stremio';
import { animeStarterThemes, decodeSavedStarterThemes } from '@/lib/music/anime-starters';
import { featuredCredits, featuredForCredit, featuredForTitle, featuredSeries, officialCredits, seriesCredits, themeFold } from '@/lib/music/anime-featured';
import { browseOpeningsMoeVideos, type OpeningsMoeVideo } from '@/lib/music/openings-moe';
import { officialAnimeVideoUrl, officialVideoForCredit } from '@/lib/music/anime-official-videos';
import {
  ANIME_THEMES_SAVED_KEY, ANIME_THEME_CREDIT_SAVED_KEY, ITUNES_ANIME_CHART_PAGE, animeThemeKey, asAnimeThemeCredit,
  boundedThemeTitle, decodeSavedAnimeThemes, encodeSavedAnimeThemes, fetchAnimeChart, matchingSavedThemeCredits, mergeAnimeThemeCredits, normalizeAnimeThemeQuery,
  toggleSavedAnimeTheme, type AnimeChartSong, type AnimeThemeCredit, type AnimeThemePage, type AnimeThemeProvider, type ThemeKind,
} from '@/lib/music/anime-themes';
import { browseAnimeMusicWithFallback, lookupAnimeMusicByMalId, searchAnimeMusicByCredit,
  searchAnimeMusicWithFallback, type ThemeCreditSearch } from '@/lib/music/mal-anime-themes';
import { CinematicDiscoveryTiles } from './cinematic-discovery-tiles';
import { isCinematicDirection, moveCinematicCarousel, useCinematicDirections, useCinematicReducedMotion } from './cinematic-interaction';
import { AnimeDotsChoice } from './anime-dots-choice';
import { ScreeningSearchBar } from './screening-search-bar';
import { AnimeListeningDesk } from './anime-listening';
import { AnimeScreening, ClipSourceMenu, labelOf, timerLabel, type ClipChoice } from './anime-screening';
import './anime-music.css';

type Song = { title:string; artist:string };
type RecordingLookup = Song & {browseOnly?:boolean};
type Props = {
  active:boolean; canSearchSource:boolean; savedMusicTracks?:readonly Song[]; canPlayTvVersion?:boolean;
  onSearchSource(song:Song,sourceId?:string,browseOnly?:boolean):void; onTvClipPlay?():void; onVideoSessionChange?(claimed:boolean):void;
  recordingSources?:readonly {id:string;name:string}[]; seriesIntent?:AnimeSeriesIntent|null;
  onSeriesIntentOpened?:(intent:AnimeSeriesIntent)=>void;
};
type Mode = 'all' | 'series' | ThemeCreditSearch;
type View = 'music' | 'video';
type Filter = 'all' | ThemeKind | 'saved' | 'featured';
type Search = {query:string;mode:Mode;exact?:number;provider?:AnimeThemeProvider;number:number};
type Browse = AnimeThemePage & {scope:'catalogue'|'newer'};
type Remote<T> = { value:T|null;pending:boolean;failed:boolean };
type VideoRow = {credit:AnimeThemeCredit;uid?:string};
const VIDEO_SAVES_KEY = 'tsugi-anime-music-video-saves-v1';
const idle = { value:null,pending:false,failed:false };
const initial = {query:'',mode:'all',number:1} satisfies Search;
const musicLimit = 28, videoLimit = 16;
const FEATURE_ROTATION_MS = 6000;

function useCatalogueRequest<T>(active: boolean, timeoutMs = 10_000) {
  const [state, setState] = React.useState<Remote<T>>(idle);
  const controller = React.useRef<AbortController | null>(null);
  const run = React.useCallback(async (fetchValue: (signal: AbortSignal) => Promise<T>, preserve = false) => {
    controller.current?.abort();
    const pending = new AbortController();
    controller.current = pending;
    const timeout = window.setTimeout(() => {
      if (controller.current !== pending || pending.signal.aborted) return;
      pending.abort();
      controller.current = null;
      setState(row => ({ ...row, pending: false, failed: true }));
    }, timeoutMs);
    setState(row => ({ value: preserve ? row.value : null, pending: true, failed: false }));
    try {
      const value = await fetchValue(pending.signal);
      if (controller.current !== pending || pending.signal.aborted) return;
      setState({ value, pending: false, failed: false });
    } catch {
      if (controller.current === pending && !pending.signal.aborted) {
        setState(row => ({ ...row, pending: false, failed: true }));
      }
    } finally {
      window.clearTimeout(timeout);
      if (controller.current === pending) controller.current = null;
    }
  }, [timeoutMs]);
  React.useEffect(() => {
    if (!active) setState(row => row.pending ? { ...row, pending: false } : row);
    return () => { controller.current?.abort(); controller.current = null; };
  }, [active]);
  return [state, run] as const;
}

const numberId = (id:unknown):id is number=>typeof id==='number'&&Number.isInteger(id)&&id>0&&id<=2147483647;
function readVideoSaves():VideoRow[] {
  try {
    const raw=localStorage.getItem(VIDEO_SAVES_KEY);
    if(!raw||raw.length>150000)return [];
    const rows:unknown=JSON.parse(raw);
    if(!Array.isArray(rows))return [];
    return rows.slice(0,200).flatMap(row=>{
      const credit=row?.credit,theme=credit?.theme,anime=boundedThemeTitle(credit?.anime),title=boundedThemeTitle(theme?.title);
      if(!anime||!title||!Array.isArray(theme?.artists)||theme.artists.length>12||!theme.artists.every((artist:unknown)=>boundedThemeTitle(artist))||
        (theme.kind!=='OP'&&theme.kind!=='ED')||!(theme.number===null||numberId(theme.number)))return [];
      const uid=typeof row.uid==='string'&&row.uid.length<240&&/^[\p{L}\p{N}][\p{L}\p{N} ._()!'+:&@,~\-]{0,239}$/u.test(row.uid)&&!row.uid.includes('..')?row.uid:undefined;
      const animeId=numberId(credit.animeId)?credit.animeId:undefined,themeId=numberId(credit.themeId)?credit.themeId:undefined;
      const provider:AnimeThemeProvider|undefined=credit.provider==='mal'&&animeId?'mal':undefined;
      const key=animeId&&themeId?animeThemeKey(animeId,themeId,provider):uid?'openings:'+uid:undefined;
      return key?[{uid,credit:{key,anime,animeId,themeId,provider,theme:{title,kind:theme.kind,number:theme.number,artists:theme.artists}}}]:[];
    });
  }catch{return [];}
}

// Art is exact-series enrichment only. An unavailable configured TMDB source
// doesn't prevent browsing or change a selected theme/stream identity.
function SeriesArt({feature,className}:{feature:typeof featuredSeries[number];className?:string}) {
  const [failed,setFailed]=React.useState(false),[backdrop,setBackdrop]=React.useState<string>(),[coverFailed,setCoverFailed]=React.useState(false);
  React.useEffect(()=>{
    if(!failed)return;
    const profile=readRememberedWatchProfile();
    if(profile===undefined)return;
    let cancelled=false;
    void loadWatchSetup(profile).then(configured=>configured.tmdbConnected
      ? searchTmdb(profile,feature.title):[]).then(rows=>{
        if(cancelled)return;
        const titles=new Set([feature.title,...feature.aliases].map(themeFold));
        if(readRememberedWatchProfile()!==profile)return;
        const matched=rows.filter(row=>row.mediaType==='series'&&titles.has(themeFold(row.name))&&row.releaseInfo?.match(/^\d{4}/)?.[0]===String(feature.year));
        if(matched.length===1&&matched[0].background)setBackdrop(matched[0].background);
      }).catch(()=>{});
    return ()=>{cancelled=true;};
  },[failed,feature]);
  const src=failed?backdrop??(coverFailed?undefined:feature.cover):feature.banner;
  return src?<img className={className} src={src} data-art={failed&&!backdrop?'cover':'backdrop'} alt="" draggable={false} referrerPolicy="no-referrer"
    decoding="async" onError={()=>{if(!failed)setFailed(true);else if(backdrop)setBackdrop(undefined);else setCoverFailed(true);}}/>:null;
}
function Artwork({src,fallback,className}:{src?:string;fallback?:string;className?:string}) {
  const [broken,setBroken]=React.useState<Set<string>>(new Set());
  const url=[src,fallback].find(value=>value&&!broken.has(value));
  return url?<img className={className} alt="" draggable={false} src={url} loading="lazy" decoding="async" referrerPolicy="no-referrer"
    onError={()=>setBroken(old=>new Set([...old,url]))}/>:<span className={'no-art '+(className??'')} aria-hidden><FiDisc/></span>;
}

async function searchCatalogue(request:Search,signal:AbortSignal):Promise<AnimeThemePage> {
  const {query,number,mode,exact,provider}=request;
  if(mode==='series'){
    if(exact&&provider==='mal')return lookupAnimeMusicByMalId(exact,signal);
    return searchAnimeMusicWithFallback(query,number,signal,fetch,provider==='mal');
  }
  if(mode!=='all')return searchAnimeMusicByCredit(query,mode,number,signal);
  const responses=await Promise.allSettled([
    searchAnimeMusicWithFallback(query,number,signal),
    searchAnimeMusicByCredit(query,'song',number,signal),
    searchAnimeMusicByCredit(query,'artist',number,signal),
  ]);
  signal.throwIfAborted();
  const valid=responses.flatMap(out=>out.status==='fulfilled'?[out.value]:[]);
  if(!valid.length)throw Error('anime-catalogue-unavailable');
  const results=new Map<string,AnimeThemePage['results'][number]>();
  for(const result of valid.flatMap(page=>page.results)){
    const key=(result.provider??'animethemes')+':'+result.id,old=results.get(key);
    results.set(key,old?{...old,themes:[...new Map([...old.themes,...result.themes].map(theme=>[theme.id,theme])).values()]}:result);
  }
  return {results:[...results.values()],page:number,more:valid.some(value=>value.more)};
}

const matchText = (term:string,credit:AnimeThemeCredit,mode:Mode) =>
  themeFold(term).split(' ').filter(word=>word&&(mode!=='all'||word!=='by')).every(word=>themeFold(
    mode==='artist'?credit.theme.artists.join(' '):mode==='song'?credit.theme.title:
      mode==='series'?[credit.anime,...(featuredForCredit(credit)?.aliases??[])].join(' '):
        [credit.anime,...(featuredForCredit(credit)?.aliases??[]),credit.theme.title,credit.theme.artists.join(' '),labelOf(credit)].join(' '),
  ).includes(word));
const showArt = (row:AnimeThemeCredit) => row.artwork??featuredForCredit(row)?.cover;
const withArt = (row:AnimeThemeCredit) => row.artwork?row:{...row,artwork:showArt(row)};
const openingCredit = (row:OpeningsMoeVideo):VideoRow => {
  const series=featuredForTitle(row.series);
  const match=[...officialCredits,...featuredCredits].find(credit=>credit.animeId===series?.malId&&credit.theme.kind===row.kind&&
    credit.theme.number===row.number&&themeFold(credit.theme.title)===themeFold(row.title)&&
    themeFold(credit.theme.artists.join(' '))===themeFold(row.artist));
  const number=row.number;
  // Exact curated credits use the verified series/slot crosswalk; an explicit
  // UID lookup must retain the provider's raw series name, including aliases.
  if(match)return {credit:match};
  return {uid:row.uid,credit:{key:'openings:'+row.uid,anime:row.series,artwork:series?.cover,
    theme:{kind:row.kind,number:row.number,title:row.title||(row.kind==='OP'?t`Opening ${number}`:t`Ending ${number}`),artists:row.artist?[row.artist]:[]}}};
};
const migratedStarter = (row:AnimeThemeCredit) => row.provider==='mal'&&row.animeId===1&&row.theme.kind==='OP'&&row.theme.number===1
  ? animeStarterThemes.find(other=>themeFold(other.anime)===themeFold(row.anime)&&themeFold(other.theme.title)===themeFold(row.theme.title)&&
    themeFold(other.theme.artists.join(' '))===themeFold(row.theme.artists.join(' '))) : undefined;
const startersForDiscovery=animeStarterThemes.filter(row=>!featuredCredits.some(credit=>migratedStarter(credit)?.key===row.key));
function distinctCredits(...groups: (readonly AnimeThemeCredit[])[]) {
  // Keep different editions and providers distinct, even if a title, slot
  // and track name happen to coincide. Fold presentation variants only
  // inside the same verified MAL series (including a bilingual suffix).
  const seen=new Set<string>();
  return groups.flat().filter(row=>{
    const key=row.provider==='mal'&&row.animeId?JSON.stringify([row.animeId,row.theme.kind,row.theme.number??1,themeFold(row.theme.title),themeFold(row.theme.artists.join(' '))]):row.key;
    if(seen.has(key))return false;
    seen.add(key);return true;
  });
}
function mergeVideoRows(rows:VideoRow[]){
  // Only fold proved identities. Do not equate an Openings.moe slot, a MAL ID
  // and a different AnimeThemes ID because they happen to have the same number.
  const table=new Map<string,VideoRow>();
  for(const row of rows){
    const previous=table.get(row.credit.key);
    if(!previous)table.set(row.credit.key,row);
    else if(!previous.uid&&row.uid)table.set(row.credit.key,{...previous,uid:row.uid});
  }
  return [...table.values()];
}
function readThemeSaves(){try{return decodeSavedAnimeThemes(localStorage.getItem(ANIME_THEMES_SAVED_KEY));}catch{return [];}}
function asPaddedCount(value:number){return String(value).padStart(2,'0');}

export function AnimeMusic({active,canSearchSource,savedMusicTracks=[],canPlayTvVersion=false,onSearchSource,onTvClipPlay,onVideoSessionChange,seriesIntent,onSeriesIntentOpened,recordingSources=[]}:Props) {
  const desktop=useDesktopArea();
  const [view,setView]=React.useState<View>('music'),[featureIndex,setFeature]=React.useState(0);
  const [music,setMusic]=React.useState<Search>(initial),[video,setVideo]=React.useState<Search>(initial);
  const [musicTerm,setMusicTerm]=React.useState(''),[videoTerm,setVideoTerm]=React.useState('');
  const [musicMode,setMusicMode]=React.useState<Mode>('all'),[videoMode,setVideoMode]=React.useState<Mode>('all');
  const [musicFilter,setMusicFilter]=React.useState<Filter>('all'),[videoFilter,setVideoFilter]=React.useState<Filter>('all');
  const [edition,setEdition]=React.useState<string>();
  const [selectedMusic,selectMusic]=React.useState<string>(),[selectedVideo,selectVideo]=React.useState<VideoRow>();
  const [saved,setSaved]=React.useState(readThemeSaves);
  const [starterSaves,setStarterSaves]=React.useState(()=>{
    try{return decodeSavedStarterThemes(localStorage.getItem(ANIME_THEME_CREDIT_SAVED_KEY));}catch{return new Set<string>();}
  });
  const [videoSaves,setVideoSaves]=React.useState(readVideoSaves),[saveFailed,setSaveFailed]=React.useState(false);
  const [browse,loadBrowse]=useCatalogueRequest<Browse>(active,17000),[musicResults,loadMusic]=useCatalogueRequest<AnimeThemePage>(active,17000);
  const [videoResults,loadVideoSearch]=useCatalogueRequest<AnimeThemePage>(active,17000);
  const [openings,loadOpenings]=useCatalogueRequest<OpeningsMoeVideo[]>(active&&view==='video');
  const [chart,loadChart]=useCatalogueRequest<AnimeChartSong[]>(active);
  const [showChart,setShowChart]=React.useState(false);
  const [browseRequest,setBrowseRequest]=React.useState({number:1,scope:'catalogue' as Browse['scope']});
  const [musicSize,showMoreMusic]=React.useState(musicLimit),[videoSize,showMoreVideo]=React.useState(videoLimit);
  const [choice,choose]=React.useState<ClipChoice>('auto'),[theater,setTheater]=React.useState(false);
  const [drawer,setDrawer]=React.useState<RecordingLookup|null>(null);
  const [searchOpen,setSearchOpen]=React.useState(false);
  const [videoDurations,setVideoDurations]=React.useState<Record<string,number>>({});
  React.useEffect(()=>{if(!active)setSearchOpen(false);},[active]);
  const drawerRef=React.useRef<HTMLElement>(null);
  React.useEffect(()=>{
    if(!drawer||!active||view!=='music')return;
    const frame=requestAnimationFrame(()=>{drawerRef.current?.focus({preventScroll:true});drawerRef.current?.scrollIntoView({block:'nearest'});});
    return ()=>cancelAnimationFrame(frame);
  },[drawer,active,view]);
  const root=React.useRef<HTMLElement>(null),queryInput=React.useRef<HTMLInputElement>(null),workspace=React.useRef<HTMLElement>(null);
  const searchTrigger=React.useRef<HTMLButtonElement>(null);
  const tabs=useCinematicDirections<HTMLElement>(),dots=useCinematicDirections<HTMLDivElement>();
  const hero=React.useRef<HTMLElement>(null);
  const [heroHovered,setHeroHovered]=React.useState(false),[heroFocused,setHeroFocused]=React.useState(false);
  const [heroVisible,setHeroVisible]=React.useState(true),[rotationPaused,setRotationPaused]=React.useState(false);
  const [windowVisible,setWindowVisible]=React.useState(()=>typeof document==='undefined'||!document.hidden);
  const reduceMotion=useCinematicReducedMotion();
  const showHero=active&&view==='music';
  const consumed=React.useRef<AnimeSeriesIntent|null>(null);
  const feature=featuredSeries[featureIndex],spotlight=featuredCredits[featureIndex];
  React.useEffect(()=>{
    if(!showHero){setHeroHovered(false);setHeroFocused(false);return;}
    const node=hero.current;
    const updateVisibility=()=>setWindowVisible(!document.hidden);
    updateVisibility();
    document.addEventListener('visibilitychange',updateVisibility);
    const observer=node&&typeof IntersectionObserver!=='undefined'
      ?new IntersectionObserver(entries=>setHeroVisible(entries.some(entry=>entry.isIntersecting&&entry.intersectionRatio>=.2)),{threshold:[0,.2]}):null;
    if(node&&observer)observer.observe(node);
    return ()=>{observer?.disconnect();document.removeEventListener('visibilitychange',updateVisibility);};
  },[showHero]);
  React.useEffect(()=>{
    if(!showHero||!heroVisible||!windowVisible||reduceMotion||rotationPaused||heroHovered||heroFocused)return;
    const timer=window.setTimeout(()=>{
      // Rotation only changes featured art and its associated copy/actions.
      if(!document.hidden)setFeature((featureIndex+1)%featuredSeries.length);
    },FEATURE_ROTATION_MS);
    return ()=>window.clearTimeout(timer);
  },[showHero,heroVisible,windowVisible,reduceMotion,rotationPaused,heroHovered,heroFocused,featureIndex]);
  const jump=React.useCallback((focus=false)=>{
    if(focus)setSearchOpen(true);
    requestAnimationFrame(()=>{
      if(focus)queryInput.current?.focus({preventScroll:true});
      workspace.current?.scrollIntoView({block:'start',behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});
    });
  },[]);
  const closeSearch=React.useCallback(()=>{
    setSearchOpen(false);
    requestAnimationFrame(()=>{
      const focused=document.activeElement;
      // Do not steal focus if the user moved to a tab while the pill closed.
      if(focused===document.body||queryInput.current?.form?.contains(focused)){
        searchTrigger.current?.focus({preventScroll:true});
      }
    });
  },[]);
  const recordDuration=React.useCallback((key:string,duration:number)=>{
    if(!Number.isFinite(duration)||duration<=0)return;
    setVideoDurations(old=>old[key]===duration?old:{...old,[key]:duration});
  },[]);
  const startMusic=React.useCallback((request:Search)=>{
    setMusic(request);setEdition(undefined);setMusicTerm(request.query);setMusicMode(request.mode);selectMusic(undefined);showMoreMusic(musicLimit);setDrawer(null);
    if(request.query)void loadMusic(signal=>searchCatalogue(request,signal));
  },[loadMusic]);
  const startVideo=React.useCallback((request:Search)=>{
    setVideo(request);setVideoTerm(request.query);setVideoMode(request.mode);selectVideo(undefined);showMoreVideo(videoLimit);
    if(request.query)void loadVideoSearch(signal=>searchCatalogue(request,signal));
  },[loadVideoSearch]);
  const refreshBrowse=React.useCallback((request={number:1,scope:'catalogue' as Browse['scope']})=>{
    setBrowseRequest(request);void loadBrowse(async signal=>({...await browseAnimeMusicWithFallback(request.number,signal,fetch,request.scope==='newer'||browse.value?.provider==='mal',request.scope),scope:request.scope}),true);
  },[loadBrowse,browse.value?.provider]);
  React.useEffect(()=>{if(active&&!browse.value&&!browse.pending&&!browse.failed)refreshBrowse();},[active,browse,refreshBrowse]);
  React.useEffect(()=>{if(active&&view==='video'&&!openings.value&&!openings.pending&&!openings.failed)void loadOpenings(browseOpeningsMoeVideos);},[active,view,openings,loadOpenings]);
  React.useEffect(()=>{if(active&&showChart&&!chart.value&&!chart.pending&&!chart.failed)void loadChart(fetchAnimeChart);},[active,showChart,chart,loadChart]);
  React.useEffect(()=>{
    if(!active||!seriesIntent||consumed.current===seriesIntent)return;
    consumed.current=seriesIntent;onSeriesIntentOpened?.(seriesIntent);setView('music');setMusicFilter('all');
    startMusic({query:seriesIntent.title,mode:'series',number:1,exact:seriesIntent.malId??undefined,provider:seriesIntent.malId?'mal':undefined});
    jump(true);
  },[active,seriesIntent,onSeriesIntentOpened,startMusic,jump]);

  function changeView(next:View,focus=false){
    if(next===view)return;
    setView(next);setTheater(false);setSearchOpen(false);
    requestAnimationFrame(()=>{
      root.current?.scrollIntoView({block:'start',behavior:'instant'});
      if(focus)root.current?.querySelector<HTMLButtonElement>('#oto-tab-'+next)?.focus({preventScroll:true});
    });
  }
  function browseSeries(title:string,exact?:number,provider?:AnimeThemeProvider){
    setView('music');setMusicFilter('all');setShowChart(false);
    startMusic({query:title,mode:'series',number:1,exact,provider});jump();
  }
  function watch(row:AnimeThemeCredit){
    const featured=featuredForCredit(row);
    changeView('video');setVideoFilter('all');choose('auto');
    startVideo({query:featured?.title??row.anime,mode:'series',number:1,
      exact:row.provider==='mal'?row.animeId:undefined,provider:row.provider});
    setVideoMode('all');
    selectVideo({credit:withArt(row)});
  }
  function switchFilter(next:Filter){
    if(view==='music'){setMusicFilter(next);showMoreMusic(musicLimit);}
    else{setVideoFilter(next);showMoreVideo(videoLimit);}
  }
  function discover(next:Filter){
    startMusic(initial);setMusicFilter(next);setShowChart(false);jump();
  }

  const liveThemes=browse.value?.results.flatMap(seriesCredits)??[];
  const known=mergeAnimeThemeCredits(featuredCredits,officialCredits,animeStarterThemes);
  const editionKey=(row:AnimeThemePage['results'][number])=>(row.provider??'animethemes')+':'+row.id;
  const editions=music.mode==='series'&&music.query?musicResults.value?.results??[]:[];
  const exactNative=music.exact&&music.provider!=='mal'?editions.find(row=>row.id===music.exact&&row.provider===music.provider):undefined;
  const needsEdition=!!music.exact&&music.provider!=='mal'&&!exactNative;
  const appliedEdition=edition??(exactNative&&editionKey(exactNative));
  const latestMusic=music.query&&(!needsEdition||edition)?musicResults.value?.results.filter(row=>!appliedEdition||editionKey(row)===appliedEdition).flatMap(seriesCredits)??[]:[];
  const latestVideo=video.query?videoResults.value?.results.flatMap(seriesCredits)??[]:[];
  const openedSet=new Set(saved.map(row=>animeThemeKey(row.animeId,row.theme.id,row.provider)));
  const isSaved=(row:AnimeThemeCredit)=>openedSet.has(row.key)||starterSaves.has(row.key)||starterSaves.has(migratedStarter(row)?.key??'');
  const bookmarks=mergeAnimeThemeCredits(saved.map(asAnimeThemeCredit),animeStarterThemes.filter(row=>starterSaves.has(row.key)));
  const savedMatch=matchingSavedThemeCredits([...known,...bookmarks,...latestMusic,...liveThemes],savedMusicTracks);
  const libraryOnly=new Set(savedMatch.filter(row=>!isSaved(row)).map(row=>row.key));
  const savedMusic=mergeAnimeThemeCredits(bookmarks,savedMatch);
  const musicRows=(musicFilter==='saved'?savedMusic:musicFilter==='featured'?featuredCredits:
    music.query?distinctCredits(latestMusic,appliedEdition?[]:known.filter(row=>music.exact?music.provider==='mal'&&row.provider==='mal'&&row.animeId===music.exact:matchText(music.query,row,music.mode))):
      browse.value?.scope==='newer'?liveThemes:distinctCredits(featuredCredits,liveThemes,officialCredits,!liveThemes.length?startersForDiscovery:[]))
    .filter(row=>musicFilter!=='OP'&&musicFilter!=='ED'||row.theme.kind===musicFilter);
  const audioRow=musicRows.find(row=>row.key===selectedMusic)??musicRows[0];
  const openingsRows=React.useMemo(()=>openings.value?.map(openingCredit)??[],[openings.value]);
  // The keyless APIs can return related series for a title search. Do not
  // displace an exact visible match with an unrelated late provider result.
  const seededVideos=[...featuredCredits,...officialCredits].filter(row=>!video.query||
    (video.exact?row.provider==='mal'&&row.animeId===video.exact:matchText(video.query,row,video.mode)));
  const searchedVideos=latestVideo.filter(row=>video.exact||matchText(video.query,row,video.mode));
  const rawVideos=videoFilter==='saved'?videoSaves:mergeVideoRows([
    ...(selectedVideo?[selectedVideo]:[]),...seededVideos.map(credit=>({credit})),...searchedVideos.map(credit=>({credit})),
    ...openingsRows.filter(row=>!video.query||matchText(video.query,row.credit,video.mode)),
  ]);
  const videoRows=rawVideos.filter(row=>videoFilter!=='OP'&&videoFilter!=='ED'||row.credit.theme.kind===videoFilter);
  const musicCount=musicRows.length,videoCount=videoRows.length;
  const currentVideo=videoRows.find(row=>row.credit.key===selectedVideo?.credit.key)??videoRows[0];
  const videoIsSaved=!!currentVideo&&videoSaves.some(row=>row.credit.key===currentVideo.credit.key);
  function toggleMusic(row:AnimeThemeCredit){
    setSaveFailed(false);
    try {
      const next=decodeSavedStarterThemes(localStorage.getItem(ANIME_THEME_CREDIT_SAVED_KEY));
      const alias=migratedStarter(row)?.key;
      if(row.animeId===undefined||row.themeId===undefined||alias&&next.has(alias)){
        const key=alias&&next.has(alias)?alias:row.key;
        if(next.has(key))next.delete(key);else next.add(key);
        localStorage.setItem(ANIME_THEME_CREDIT_SAVED_KEY,JSON.stringify([...next]));setStarterSaves(next);return;
      }
      const themes=toggleSavedAnimeTheme(readThemeSaves(),{animeId:row.animeId,anime:row.anime,theme:{...row.theme,id:row.themeId},provider:row.provider,artwork:row.artwork});
      localStorage.setItem(ANIME_THEMES_SAVED_KEY,encodeSavedAnimeThemes(themes));setSaved(themes);
    }catch{setSaveFailed(true);}
  }
  function toggleVideo(row:VideoRow){
    setSaveFailed(false);
    try {
      const current=readVideoSaves(), key=row.credit.key;
      const next=current.some(item=>item.credit.key===key)?current.filter(item=>item.credit.key!==key):[row,...current].slice(0,200);
      localStorage.setItem(VIDEO_SAVES_KEY,JSON.stringify(next));setVideoSaves(next);
    }catch{setSaveFailed(true);}
  }
  const chartActions=(item:AnimeChartSong):CardContextAction[]=>[
    {id:'search-music-source',label:t`Find full recording`,icon:'music',run:()=>setDrawer({title:item.title,artist:item.artist})},
    {id:'open-apple-music',label:t`Open in Apple Music`,icon:'expand',run:()=>openCollectionReference(item.link)},
    {id:'open-musicbrainz',label:t`Look up recording on MusicBrainz`,icon:'disc',run:()=>openCollectionReference(musicBrainzRecordingSearchUrl(item.title,item.artist))},
  ];
  function full(row?:AnimeThemeCredit,browseOnly=false){
    setDrawer(row?{title:row.theme.title,artist:row.theme.artists.join(' '),browseOnly}:{title:music.query,artist:'',browseOnly:true});
  }
  function fullFromVideo(row:AnimeThemeCredit){
    changeView('music');setMusicFilter('all');
    startMusic({query:row.theme.title,mode:'song',number:1});full(row,true);jump();
  }

  const trackOptions=(row:AnimeThemeCredit,mode:View,v?:VideoRow):CardContextAction[]=>{
    const f=featuredForCredit(row),artist=row.theme.artists.join(' '),official=officialVideoForCredit(row);
    const saved=mode==='music'?isSaved(row):videoSaves.some(item=>item.credit.key===row.key);
    const anime=row.anime;
    return [
      {id:'browse-anime-themes',label:t`Browse ${anime}`,icon:'disc',run:()=>browseSeries(row.anime,row.animeId,row.provider)},
      ...(artist?[{id:'search-artist',label:t`Search artist`,icon:'search' as const,run:()=>{
        if(mode==='music'){setMusicFilter('all');startMusic({query:artist,mode:'artist',number:1});}
        else {setVideoFilter('all');startVideo({query:artist,mode:'artist',number:1});}
        jump(true);
      }}]:[]),
      {id:'search-music-source',label:mode==='music'?t`Find full recording`:t`Find full song in Music`,icon:'music',run:()=>mode==='music'?full(row):fullFromVideo(row)},
      {id:'save-theme',icon:'bookmark',label:saved?t`Remove from saved`:mode==='music'?t`Save theme`:t`Save video`,
        run:()=>mode==='music'?toggleMusic(row):v&&toggleVideo(v)},
      ...(mode==='music'?[{id:'watch-theme-video',label:t`Find video`,icon:'video' as const,run:()=>watch(row)}]:[]),
      ...(f?[{id:'open-anilist',label:t`Look up anime on AniList`,icon:'expand' as const,run:()=>openCollectionReference('https://anilist.co/anime/'+f.aniId)}]:[]),
      ...animeSeriesActions(row.anime,desktop?.openAnimeSearch),
      {id:'open-musicbrainz-soundtrack',label:t`Find soundtracks on MusicBrainz`,icon:'musicLibrary',run:()=>openCollectionReference(musicBrainzSoundtrackSearchUrl(row.anime))},
      {id:'open-musicbrainz',label:t`Look up recording on MusicBrainz`,icon:'disc',run:()=>openCollectionReference(musicBrainzRecordingSearchUrl(row.theme.title,artist))},
      ...(row.credit?[{id:'open-track-credit',label:t`Open theme credit`,icon:'expand' as const,run:()=>openCollectionReference(row.credit!)}]:[]),
      ...(official?[{id:'open-publisher-video',label:t`Official video on YouTube`,icon:'expand' as const,run:()=>openCollectionReference(officialAnimeVideoUrl(official))}]:[]),
    ];
  };
  const filterBar=(mode:View,value:Filter)=><div className="filters" role="group" data-selection-glide="border" aria-label={mode==='music'?t`Music filters`:t`Video filters`}>
    {([{key:'all',text:t`All`},{key:'OP',text:t`Openings`},{key:'ED',text:t`Endings`},
      ...(value==='featured'?[{key:'featured',text:t`Featured`}]:[]),{key:'saved',text:t`Saved`}] as {key:Filter;text:string}[]).map(entry=>
      <button type="button" className="filter" key={entry.key} aria-pressed={value===entry.key} onClick={()=>switchFilter(entry.key)}>{entry.text}</button>)}
    <SelectionGlide kind="border" selection={value} keyboard/>
  </div>;
  const isVideo=view==='video',term=isVideo?videoTerm:musicTerm,selectedFilter=isVideo?videoFilter:musicFilter;
  const submitted=isVideo?video:music,mode=isVideo?videoMode:musicMode,remote=isVideo?videoResults:musicResults;
  const choices=[{id:'all',text:t`Everything`},{id:'song',text:isVideo?t`Theme`:t`Song`},{id:'series',text:t`Series`},{id:'artist',text:t`Artist`}] satisfies {id:Mode;text:string}[];
  const changeChoice=(next:ClipChoice)=>choose(next);
  const submit=(request:Search)=>{switchFilter('all');if(isVideo)startVideo(request);else startMusic(request);};
  const drawerTerm=drawer&&[drawer.title,drawer.artist].filter(Boolean).join(' ');
  const pickVideo=(row:VideoRow)=>selectVideo(row);
  return <section ref={root} className="oto-anime-music" data-ui="anime-music" data-mode={view} aria-label={t`Anime Music`}
    onKeyDown={event=>{
      if(event.key==='/'&&!event.metaKey&&!event.ctrlKey&&!event.altKey&&!(event.target as HTMLElement).closest('input,select,textarea,[contenteditable]')){
        event.preventDefault();jump(true);
      }
    }}>
    {!isVideo&&<div className="hero-art" aria-hidden="true" style={{'--position':feature.position,'--compact-position':feature.compact} as React.CSSProperties}><SeriesArt key={feature.malId} feature={feature}/></div>}
    <div className="navbar">
      <div className="locator"><FiDisc aria-hidden/><Trans>Music</Trans><i aria-hidden/><strong><Trans>Anime Music</Trans></strong></div>
      <nav ref={tabs} className="tabs" data-selection-glide="pill" role="tablist" aria-label={t`Anime Music views`} onKeyDown={event=>{
        if(!isCinematicDirection(event))return;
        event.preventDefault();
        const next=event.key==='Home'?'music':event.key==='End'?'video':isVideo?'music':'video';
        changeView(next,true);
      }}>
        <button id="oto-tab-music" type="button" role="tab" tabIndex={isVideo?-1:0} aria-selected={!isVideo} aria-controls="oto-anime-workspace" onClick={()=>changeView('music')}><FiDisc aria-hidden/><Trans>Music</Trans></button>
        <button id="oto-tab-video" type="button" role="tab" tabIndex={isVideo?0:-1} aria-selected={isVideo} aria-controls="oto-anime-workspace" onClick={()=>changeView('video')}><FiFilm aria-hidden/><Trans>Videos</Trans></button>
        <SelectionGlide kind="pill" selection={isVideo?'video':'music'}/>
      </nav>
      <div className="top-actions">
        <button ref={searchTrigger} className="top-search" type="button" data-anime-theme-search aria-expanded={searchOpen}
          aria-controls="oto-anime-search" aria-label={t`Find anime themes`} title={t`Find anime themes`} onClick={()=>jump(true)}><FiSearch aria-hidden/><span><Trans>Find themes</Trans></span></button>
        <button className="top-saved" type="button" aria-pressed={selectedFilter==='saved'} onClick={()=>{switchFilter(selectedFilter==='saved'?'all':'saved');jump();}}><FiBookmark aria-hidden/><Trans>Saved</Trans></button>
      </div>
    </div>
    {!isVideo&&<header className="mast"><div className="mast-title">
      <h1><Trans>Anime Music</Trans><span className="period">.</span></h1>
    </div></header>}
    {!isVideo&&<>
      <section ref={hero} className="feature" aria-labelledby="oto-feature-title"
        onFocusCapture={()=>setHeroFocused(true)} onBlurCapture={event=>{if(!event.currentTarget.contains(event.relatedTarget))setHeroFocused(false);}}
        onPointerEnter={event=>{if(event.pointerType==='mouse')setHeroHovered(true);}} onPointerLeave={()=>setHeroHovered(false)}><div className="feature-inner"><div className="feature-copy">
        <p className="feature-kicker"><span/><Trans>Featured series</Trans></p><h2 id="oto-feature-title">{feature.title}</h2>
        <p className="feature-song"><span>{labelOf(spotlight)}</span><strong>{feature.song}</strong><i>·</i><span>{feature.artist}</span></p>
        <div className="feature-actions">
          <button type="button" className="feature-primary" onClick={()=>browseSeries(feature.title,feature.malId,'mal')}><FiHeadphones aria-hidden/><Trans>Browse themes</Trans></button>
          <button type="button" className="feature-secondary" onClick={()=>watch(spotlight)}><FiPlay aria-hidden/><Trans>Watch opening</Trans></button>
        </div></div>
        <div className="carousel-tools">
          <div ref={dots} className="carousel" role="group" aria-label={t`Featured series`} onKeyDown={moveCinematicCarousel}>
            {featuredSeries.map(({malId,title},index)=><button type="button" key={malId} aria-pressed={index===featureIndex}
              aria-label={t`Feature ${title}`} onClick={()=>setFeature(index)}><i aria-hidden/></button>)}
          </div>
          {!reduceMotion&&<button type="button" className="carousel-rotation" aria-label={t`Pause featured rotation`} aria-pressed={rotationPaused}
            title={rotationPaused?t`Resume featured rotation`:t`Pause featured rotation`} onClick={()=>setRotationPaused(paused=>!paused)}>
            {rotationPaused?<FiPlay aria-hidden/>:<FiPause aria-hidden/>}
          </button>}
        </div>
      </div></section>
      <section className="discovery" aria-labelledby="oto-discover-title">
        <div className="wide-heading"><h2 id="oto-discover-title"><Trans>Discover</Trans></h2>
          <button type="button" className="wide-link" onClick={()=>discover('all')}><Trans>All themes</Trans><FiArrowRight aria-hidden/></button></div>
        <CinematicDiscoveryTiles items={[
          [t`Openings`,t`Explore opening themes`,FiPlay,()=>discover('OP'),'violet'],
          [t`Endings`,t`Explore ending themes`,FiMusic,()=>discover('ED'),'coral'],
          [t`Featured picks`,t`Start with these classics`,FiStar,()=>discover('featured'),'gold'],
          [t`Music videos`,t`Watch OPs and EDs`,FiFilm,()=>changeView('video'),'teal'],
        ]}/>
        <div className="wide-heading series-heading"><h2 id="oto-series-title"><Trans>Browse by series</Trans></h2></div>
        <div className="series-grid" aria-labelledby="oto-series-title">
          {featuredSeries.map(series=><button type="button" className="series-card" key={series.malId} onClick={()=>browseSeries(series.title,series.malId,'mal')}>
            <SeriesArt feature={series}/><strong>{series.title}</strong><FiArrowRight aria-hidden/>
          </button>)}
        </div>
      </section>
    </>}
    <section ref={workspace} id="oto-anime-workspace" role="tabpanel" aria-labelledby={isVideo?'oto-tab-video':'oto-tab-music'}>
      {!isVideo&&<div className="catalogue-heading"><h2><Trans>Theme catalogue</Trans></h2>
        {(submitted.query||selectedFilter!=='all')&&<button type="button" className="wide-link" onClick={()=>discover('all')}><Trans>Clear filters</Trans></button>}</div>}
      <div className="screening-toolbar">
      {isVideo&&<header className="screening-heading">
        <h1><Trans>Theme videos</Trans><span className="period">.</span></h1>
        <p><Trans>Openings and endings, by series, song or artist.</Trans></p>
      </header>}
      {isVideo?<ScreeningSearchBar id="oto-anime-search" hidden={!searchOpen}
        inputId="anime-theme-query" inputRef={queryInput} inputLabel={t`Search Videos`} shortcut="/" limit={100}
        query={term} placeholder={t`Find a theme…`} onQueryChange={setVideoTerm}
        closeLabel={t`Close theme search`} onClose={closeSearch}
        onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();closeSearch();}}}
        onSubmit={event=>{event.preventDefault();submit({query:normalizeAnimeThemeQuery(term),mode,number:1});}}>
        <AnimeDotsChoice label={t`Search by`} value={mode} choices={choices} onChange={setVideoMode}/>
      </ScreeningSearchBar>:<ScreeningSearchBar id="oto-anime-search" hidden={!searchOpen} className="searchbar"
        inputId="anime-theme-query" inputRef={queryInput} inputLabel={t`Search Music`} shortcut="/" limit={100}
        query={term} placeholder={t`Search songs, artists or series`} onQueryChange={setMusicTerm}
        closeLabel={t`Close theme search`} onClose={closeSearch}
        onKeyDown={event=>{if(event.key==='Escape'&&!event.defaultPrevented){event.preventDefault();event.stopPropagation();closeSearch();}}}
        onSubmit={event=>{event.preventDefault();submit({query:normalizeAnimeThemeQuery(term),mode,number:1});}}>
        <AnimeDotsChoice label={t`Search by`} value={mode} choices={choices} onChange={setMusicMode}/>
      </ScreeningSearchBar>}
      </div>
      {submitted.query&&remote.pending&&<p className="status-note" role="status"><Trans>Looking up anime themes…</Trans></p>}
      {submitted.query&&remote.failed&&<p className="status-note" role="status"><Trans>Theme lookup is unavailable. Saved themes aren’t affected.</Trans>{' '}
        <button className="wide-link" type="button" onClick={()=>submit(submitted)}><Trans>Retry search</Trans></button></p>}
      {!isVideo?<div className="music-grid">
        <section className="ledger" aria-labelledby="oto-ledger-title"><div className="ledger-head"><div><h2 id="oto-ledger-title"><Trans>Themes</Trans></h2>
          <p>{musicCount===1?t`1 theme`:t`${musicCount} themes`}</p></div>{filterBar('music',musicFilter)}</div>
          {(editions.length>1||needsEdition&&editions.length>0)&&musicFilter!=='saved'&&<div className="filters editions" role="group" aria-label={t`Anime results`}>
            {!needsEdition&&!exactNative&&<button type="button" className="filter" aria-pressed={!appliedEdition} onClick={()=>setEdition(undefined)}><Trans>All matches</Trans></button>}
            {editions.map(row=><button key={editionKey(row)} type="button" className="filter" aria-pressed={appliedEdition===editionKey(row)}
              onClick={()=>{setEdition(editionKey(row));selectMusic(undefined);setDrawer(null);}}>{row.title}{row.year?' · '+row.year:''}</button>)}
          </div>}
          <div className="ledger-columns" aria-hidden="true"><span><Trans>No.</Trans></span><span><Trans>Theme / anime</Trans></span><span className="artist"><Trans>Artist</Trans></span><span><Trans>Slot</Trans></span></div>
          <ul className="anime-rows" aria-label={t`Theme songs`}>
            {musicRows.slice(0,musicSize).map((row,index)=>{
              const actions=trackOptions(row,'music');
              return <CardContextMenu cinematic key={row.key} title={row.theme.title} actions={actions}><li className="row-wrap">
                <button className="row" type="button" aria-current={row.key===audioRow?.key} onClick={()=>{selectMusic(row.key);setDrawer(null);}}>
                  <span className="index">{asPaddedCount(index+1)}</span><span className="tune"><Artwork src={showArt(row)}/><span><strong>{row.theme.title}</strong><small>{row.anime}</small></span></span>
                  <span className="artist">{row.theme.artists.join(', ')}</span><span className="slot">{labelOf(row)}</span>
                </button><AnimeCollectionMenu cinematic title={row.theme.title} className="icon-button row-menu-trigger" actions={actions}/>
              </li></CardContextMenu>;
            })}
          </ul>
          {!musicRows.length&&<p className="ledger-foot">{musicFilter==='saved'?<Trans>No saved themes here yet.</Trans>:<Trans>No matching theme credits</Trans>}</p>}
          {!music.query&&musicFilter!=='saved'&&browse.failed&&<p className="ledger-foot" role="status"><Trans>Live theme catalogues are unavailable. Showing verified starter picks.</Trans></p>}
          {!music.query&&musicFilter!=='saved'&&browse.value?.provider==='mal'&&<p className="ledger-foot"><Trans>Theme credits from MyAnimeList via Tenrai.</Trans></p>}
          <div className="suggestions">
            {musicRows.length>musicSize&&<button type="button" className="line-button" onClick={()=>showMoreMusic(value=>value+musicLimit)}><Trans>Show more themes</Trans></button>}
            {!music.query&&musicFilter!=='saved'&&<>
              <button type="button" className="line-button" disabled={browse.pending} onClick={()=>refreshBrowse({number:1,scope:browseRequest.scope==='newer'?'catalogue':'newer'})}>
                {browseRequest.scope==='newer'?<Trans>Back to all series</Trans>:<Trans>Browse newer series</Trans>}
              </button>
              {browse.failed&&<button type="button" className="line-button" onClick={()=>refreshBrowse(browseRequest)}><Trans>Retry themes</Trans></button>}
              {browseRequest.number>1&&<button type="button" className="line-button" disabled={browse.pending} onClick={()=>refreshBrowse({...browseRequest,number:browseRequest.number-1})}><Trans>Previous series</Trans></button>}
              {browse.value?.more&&<button type="button" className="line-button" disabled={browse.pending} onClick={()=>refreshBrowse({...browseRequest,number:browseRequest.number+1})}><Trans>Next series</Trans></button>}
              <button className="line-button" type="button" aria-expanded={showChart} onClick={()=>setShowChart(old=>!old)}><Trans>Popular songs</Trans></button>
            </>}
            {music.query&&music.number>1&&<button className="line-button" type="button" disabled={musicResults.pending} onClick={()=>startMusic({...music,number:music.number-1})}><Trans>Previous results</Trans></button>}
            {music.query&&musicResults.value?.more&&<button className="line-button" type="button" disabled={musicResults.pending} onClick={()=>startMusic({...music,number:music.number+1})}><Trans>More results</Trans></button>}
          </div>
          {showChart&&<section className="chart" aria-label={t`Popular anime songs`}>
            <h3><Trans>Popular anime songs</Trans></h3><a href={ITUNES_ANIME_CHART_PAGE} target="_blank" rel="noopener noreferrer"><Trans>Apple Music Anime chart</Trans></a>
            {chart.pending&&<p role="status"><Trans>Loading the chart…</Trans></p>}
            {chart.failed&&<p role="status"><Trans>The iTunes chart is unavailable right now.</Trans></p>}
            {chart.failed&&<button className="line-button" type="button" onClick={()=>void loadChart(fetchAnimeChart)}><Trans>Retry chart</Trans></button>}
            <ol>{chart.value?.map(item=><CardContextMenu cinematic key={item.id} title={item.title} actions={chartActions(item)}>
              <li><a href={item.link} target="_blank" rel="noopener noreferrer">{item.rank}. {item.title}</a><span>{item.artist}</span>
              <AnimeCollectionMenu cinematic title={item.title} className="icon-button row-menu-trigger" actions={chartActions(item)}/></li>
            </CardContextMenu>)}</ol>
          </section>}
        </section>
        <aside className="desk" aria-label={t`Listening desk`}>
          {audioRow&&active?<AnimeListeningDesk key={audioRow.key} row={withArt(audioRow)} enabled={canPlayTvVersion} saved={isSaved(audioRow)}
            onSave={()=>toggleMusic(audioRow)} onFull={()=>full(audioRow)} onWatch={()=>watch(audioRow)} onClipPlay={()=>onTvClipPlay?.()}/>:
            <section className="missing"><h3>{musicFilter==='saved'?<Trans>No saved themes</Trans>:<Trans>No matching theme credits</Trans>}</h3><p><Trans>Try a different search or check your connected music sources.</Trans></p>
              {!!music.query&&<button className="button primary" type="button" onClick={()=>full()}><Trans>Search other Music sources</Trans></button>}</section>}
          {drawer&&<section ref={drawerRef} tabIndex={-1} className="source-drawer" aria-label={t`Full recording search`}>
            <h3><Trans>Search connected Music sources</Trans></h3><p>{drawerTerm}</p>
            <dl>{recordingSources.map(source=><div key={source.id}><dt>{source.name}</dt><dd>
              <button type="button" className="wide-link" onClick={()=>onSearchSource(drawer,source.id,drawer.browseOnly)}><Trans>Search</Trans></button>
            </dd></div>)}</dl>
            {!recordingSources.length&&!canSearchSource&&<p><Trans>No music sources are connected.</Trans></p>}
            <div className="actions">
              {!recordingSources.length&&canSearchSource&&<button className="button" type="button" onClick={()=>onSearchSource(drawer,undefined,drawer.browseOnly)}><Trans>Search in Music</Trans></button>}
              <a className="button" href={'https://www.youtube.com/results?search_query='+encodeURIComponent(drawerTerm??'')} target="_blank" rel="noopener noreferrer"><Trans>Open YouTube search</Trans></a>
              <button type="button" className="line-button" onClick={()=>setDrawer(null)}><Trans>Close</Trans></button>
            </div>
          </section>}
        </aside>
      </div>:<div className={'video-grid'+(theater?' theater':'')}>
        <AnimeScreening key={currentVideo?currentVideo.credit.key+':'+choice:'empty'} row={currentVideo?{...currentVideo.credit,artwork:featuredForCredit(currentVideo.credit)?.banner??showArt(currentVideo.credit)}:null}
          visible={active} enabled={canPlayTvVersion} choice={choice} searchTerm={video.query} openingsUid={currentVideo?.uid} changeChoice={changeChoice} theater={theater}
          onTheater={()=>setTheater(old=>!old)} onClipPlay={()=>onTvClipPlay?.()} onSessionChange={onVideoSessionChange} onDuration={recordDuration} saved={videoIsSaved}
          onSave={()=>currentVideo&&toggleVideo(currentVideo)} onFind={currentVideo?()=>fullFromVideo(currentVideo.credit):video.query?()=>{
            changeView('music');setMusicFilter('all');startMusic({query:video.query,mode:'all',number:1});
            setDrawer({title:video.query,artist:'',browseOnly:true});jump();
          }:undefined}/>
        <aside className="program" aria-labelledby="oto-running-order">
          <div className="headingline">
            <div><h2 id="oto-running-order"><Trans>Running order</Trans></h2><p className="sub">{videoCount===1?t`1 video`:t`${videoCount} videos`}</p></div>
            <ClipSourceMenu choice={choice} onChange={changeChoice}/>
          </div>{filterBar('video',videoFilter)}
          <ul className="anime-rows" aria-label={t`Theme videos`}>{videoRows.slice(0,videoSize).map(row=>{
            const {credit}=row,actions=trackOptions(credit,'video',row);
            return <CardContextMenu cinematic key={credit.key} title={credit.theme.title} actions={actions}><li className="row-wrap">
              <button type="button" className="row" aria-current={credit.key===currentVideo?.credit.key} onClick={()=>pickVideo(row)}>
                <Artwork src={featuredForCredit(credit)?.banner??credit.artwork} fallback={featuredForCredit(credit)?.cover} className="thumb"/>
                <span className="program-credit"><strong className="program-title" title={credit.theme.title}>{credit.theme.title}</strong><small title={[credit.anime,credit.theme.artists.join(', ')].filter(Boolean).join(' · ')}>{[credit.anime,credit.theme.artists.join(', ')].filter(Boolean).join(' · ')}</small></span>
                <span className="program-meta"><span className="slot">{labelOf(credit)}</span>{videoDurations[credit.key]!==undefined&&<span className="time program-duration">{timerLabel(videoDurations[credit.key])}</span>}</span>
              </button><AnimeCollectionMenu cinematic title={credit.theme.title} className="icon-button row-menu-trigger" actions={actions}/>
            </li></CardContextMenu>;
          })}</ul>
          {!videoRows.length&&<p className="footnote">{videoFilter==='saved'?<Trans>No saved videos</Trans>:<Trans>No entries in this view.</Trans>}</p>}
          {videoRows.length>videoSize&&<button className="line-button" type="button" onClick={()=>showMoreVideo(current=>current+videoLimit)}><Trans>Show more videos</Trans></button>}
          {video.query&&videoResults.value?.more&&<button className="line-button" type="button" disabled={videoResults.pending} onClick={()=>startVideo({...video,number:video.number+1})}><Trans>More results</Trans></button>}
          {video.query&&video.number>1&&<button className="line-button" type="button" disabled={videoResults.pending} onClick={()=>startVideo({...video,number:video.number-1})}><Trans>Previous results</Trans></button>}
          <details><summary><Trans>Source details</Trans><FiMoreHorizontal aria-hidden/></summary>
            <div className="details-list">
              <div><strong><Trans>AnimeThemes</Trans></strong><p><Trans>Exact series and theme via GraphQL</Trans></p></div>
              <div><strong><Trans>Openings.moe</Trans></strong><span>{openings.pending?t`Loading`:openings.failed?t`Unavailable`:''}</span><p><Trans>Exact catalogue clips and known theme slots</Trans></p></div>
              <div><strong><Trans>Official upload</Trans></strong><p><Trans>Opens the verified publisher video on YouTube</Trans></p></div>
            </div>
          </details>
          {openings.failed&&<button type="button" className="line-button" onClick={()=>void loadOpenings(browseOpeningsMoeVideos)}><Trans>Retry Openings.moe catalogue</Trans></button>}
        </aside>
      </div>}
      {saveFailed&&<p className="status-note" role="alert"><Trans>The change could not be saved on this device.</Trans></p>}
    </section>
  </section>;
}
