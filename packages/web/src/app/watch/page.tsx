import { captureWorkspaceLight } from '@/lib/artwork/workspace-light';
import { Artwork } from '@/components/media/cards';
import { useAppearance } from '@/components/shell/watch-preferences';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { Drawer } from '@aiostreams/ui/drawer';
import { Button } from '@aiostreams/ui/button';
import type { WatchEntryPane } from '@/lib/desktop-area';
import { watchConnectionsReady, type PreparedWatchEntry } from '@/components/shell/watch-setup-gate';
import { StremioAddonSettings, type WatchBrowseLayout } from '@/components/shell/stremio-addon-settings';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { appEngine } from '@/lib/hosts/shell/player';
import { consumeAddonMedia, beginAddonStreams, pollAddonStreams, cancelAddonStreams, retryAddonStreams, beginAddonSubtitles, prepareAddonMedia, loadTmdbTitle, saveWatchProgress, type AddonOptions, type AddonStreamGroup, type AddonVideo, type WatchPlayback, type WatchPlaybackReturn, type WatchProgress, type TmdbTitle } from '@/lib/hosts/shell/stremio';
import { useMediaPresence } from '@/lib/rich-presence';
import { watchPresenceArtwork } from '@/lib/presence-artwork';
import { usePlayerPage, PageSubtitle, PlayerStats } from '@/app/player/page';
import { chapterSegments } from '@/lib/playback/chapters';
import { useSegmentSkip } from '@/features/player/segments';
import { asksFirst, countPlayedOn, NextEpisodeCard, promptAt, StillWatching } from '@/features/player/next-episode';
import { useShowPicks, useShowTrackPicks, withShowPick } from '@/lib/playback/show-tracks';
import { usePlayingAnimeFlag } from '@/lib/playback/upscaling';
import { orderedSubtitleSources, readSubtitleSourcePolicy, rememberSubtitleProvider } from '@/lib/subtitles/studio';
import { PlayerControls } from '@/features/player/controls';
import { WatchEpisodeSelector } from '@/features/player/watch-episode-selector';
import { useTrailerCovers } from '@/features/trailers/preview';
import { AddonVersionList,StreamBackdrop,StreamTitleStrip } from '@/features/versions/addon-versions';
import { WatchContentAdvisory } from '@/features/player/watch-content-advisory';
import { watchImdbBackdrop } from '@/lib/hosts/shell/watch-artwork';
import { FiRefreshCw } from 'react-icons/fi';
import { chooseDirectNextVersion,readContinuityPreference } from '@/lib/hosts/shell/watch-version-preference';
import { chooseAutoplayVersion } from '@/lib/hosts/shell/watch-autoplay';
import { reconcileProgressiveStreamGroups } from '@/lib/hosts/shell/watch-stream-progress';
import { leaveFullscreen } from '@/lib/playback/fullscreen';
import { usePlayer } from '@/lib/playback/use-player';
import { usePlayhead } from '@/lib/playback/playhead';
import { settings, useSetting } from '@/lib/settings';
import { subtitleLanguages, usePlaybackPrefs } from '@/lib/jellyfin/user-config';
import { sameLanguage } from '@/lib/languages';
import { preferredSubtitle, subtitleType } from '@/lib/subtitles/tracks';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import type { PlayerController } from '@/lib/playback/controller';
import { useLatest } from '@/hooks/use-latest';
import { ScrollRoot } from '@/hooks/use-in-view';
import { adjacentWatchVideo, isWatchMovie } from '@/lib/hosts/shell/watch-identities';
import { refractPlaybackHint } from '@/lib/hosts/shell/refract-playback-identity';
import './watch.css';

function newViewingId(){
  const bytes=crypto.getRandomValues(new Uint8Array(16));
  bytes[6]=(bytes[6]&15)|64;bytes[8]=(bytes[8]&63)|128;
  const hex=Array.from(bytes,b=>b.toString(16).padStart(2,'0')).join('');
  return [hex.slice(0,8),hex.slice(8,12),hex.slice(12,16),hex.slice(16,20),hex.slice(20)].join('-');
}
type Viewing={playback:WatchPlayback;viewingId:string};
export function DirectWatchPage({openWelcome,openVideo,initialProfileId,initialPane='hubs',initialAnimeSearch,settingsOpen=false,onProfileSelected,onHubSelected,onVideoActive,preparedEntry}:{preparedEntry?:PreparedWatchEntry;openWelcome:()=>void;openVideo:()=>void;initialProfileId?:number;initialPane?:WatchEntryPane;initialAnimeSearch?:string;settingsOpen?:boolean;onProfileSelected?:(id:number|undefined)=>void;onHubSelected?:(pane:'home'|'anime')=>void;onVideoActive?:(active:boolean)=>void}){
  const [viewing,setViewing]=React.useState<Viewing|null>(null);
  const [historyError,setHistoryError]=React.useState(false);
  const [returnedPlayback,setReturnedPlayback]=React.useState<WatchPlaybackReturn|null>(null);
  const [browseLayout,setBrowseLayout]=React.useState<WatchBrowseLayout>(()=>preparedEntry&&'state' in preparedEntry&&preparedEntry.state.activeProfileId===initialProfileId&&preparedEntry.check&&watchConnectionsReady(preparedEntry.check)?initialPane==='hubs'?'hubs':'rail':'profiles');
  const outerScrollRoot=React.useContext(ScrollRoot);
  const [browseScrollRoot,setBrowseScrollRoot]=React.useState<HTMLElement|null>(null);
  const browseRef=React.useCallback((node:HTMLElement|null)=>{
    // The desktop main clips and scrolls the catalogue; other hosts keep their inherited root.
    setBrowseScrollRoot(node?.ownerDocument.documentElement.dataset.host==='desktop'?node:null);
  },[]);
  const playing=viewing?.playback;
  const trailerCovers=useTrailerCovers();
  const videoActive=!!playing||trailerCovers;
  React.useLayoutEffect(()=>{
    onVideoActive?.(videoActive);
    return ()=>onVideoActive?.(false);
  },[onVideoActive,videoActive]);
  return <main ref={browseRef} onLoadCapture={captureWorkspaceLight} data-page="direct-watch" className="tsugi-direct-watch" data-watch-layout={browseLayout} data-watch-playing={!!playing||undefined} data-trailer-cover={trailerCovers||undefined}>
    <div data-ui="watch-browse-layer" hidden={!!playing} inert={!!playing||trailerCovers}>
      <header className="flex flex-wrap gap-3 justify-between"><button type="button" className="tsugi-read-action" onClick={openWelcome}><Trans id="All media">All media</Trans></button></header>
      {historyError&&<p role="alert"><Trans>Watch progress could not be confirmed saved. Check your history before resuming.</Trans></p>}
      <ScrollRoot.Provider value={browseScrollRoot??outerScrollRoot}>
      <StremioAddonSettings workspace preparedEntry={preparedEntry} onBrowseLayout={setBrowseLayout} initialProfileId={initialProfileId} initialPane={initialPane} initialAnimeSearch={initialAnimeSearch} onProfileSelected={onProfileSelected} onHubSelected={onHubSelected} openServer={openVideo} onPlay={playback=>setViewing({playback,viewingId:newViewingId()})} returnedPlayback={returnedPlayback} historyActive={!playing&&!settingsOpen}/>
      </ScrollRoot.Provider>
    </div>
    {playing&&viewing&&<DirectPlayer key={playing.grantId??'review:'+playing.selection?.reviewId} playback={playing} viewingId={viewing.viewingId}
      close={failed=>{setReturnedPlayback({playback:playing,failed});setViewing(null);}} switchPlayback={playback=>setViewing({playback,viewingId:playback.videoId===playing.videoId?viewing.viewingId:newViewingId()})}
      onHistoryError={setHistoryError}/>}
  </main>;
}

function WatchStartup({title,titleLogo,titlePoster}: Pick<WatchPlayback,'title'|'titleLogo'|'titlePoster'>){
  return <div className="tsugi-watch-startup" role="status" aria-label={t({id:"Starting playback",message:"Starting playback"})}>
    <div className="tsugi-watch-startup-mark" aria-hidden="true">
      {titleLogo&&<Artwork eager highPriority src={titleLogo} alt="" className="tsugi-watch-startup-logo" standIn={<span hidden/>}/>}
      {titlePoster&&<span className="tsugi-watch-startup-cover"><Artwork eager src={titlePoster} alt="" standIn={<span hidden/>}/></span>}
      <span className="tsugi-watch-startup-title">{title}</span>
    </div>
    <span aria-hidden="true"><Trans id="Starting playback…">Starting playback…</Trans></span>
  </div>;
}

type Dialog='versions'|'subtitles'|'episodes';
type VersionMode='choose'|'autoplay'|'direct-next';
type StreamRequest={queryId?:number;cancelled:boolean;direct:boolean;timer?:number};
const DIRECT_LOOKUP_MS=6000;
// Native review handles expire after five minutes. Leave margin on reopen.
const SUBTITLE_REVIEW_REUSE_MS=4*60_000;
/** Provider adapter only. The native engine, state controller, track menus,
 * controls, styling, keyboard shortcuts and seek bar are the AIO player. */
function DirectPlayer({playback,viewingId,close,switchPlayback,onHistoryError}:{playback:WatchPlayback;viewingId:string;close:(failed:boolean)=>void;switchPlayback:(next:WatchPlayback)=>void;onHistoryError:(failed:boolean)=>void}){
  const [openingMetadata,setOpeningMetadata]=React.useState<TmdbTitle|null>(null);
  const {profileId,mediaType,itemId}=playback;
  React.useEffect(()=>{
    if(playback.certifications)return;
    let active=true;
    void loadTmdbTitle(profileId,mediaType,itemId).then(title=>{if(active)setOpeningMetadata(title);},()=>{});
    return ()=>{active=false;};
  },[profileId,mediaType,itemId,playback.certifications]);
  const [appearance]=useAppearance(playback.profileId);
  const mounted=React.useRef(false),closing=React.useRef(false),completed=React.useRef(false);
  const current=React.useRef<PlayerController|null>(null);
  const flight=React.useRef(false);
  const historyFlight=React.useRef<Promise<void>|null>(null),lastSaved=React.useRef('');
  const [historyBusy,setHistoryBusy]=React.useState(false),[leaving,setLeaving]=React.useState(false);
  const [ended,setEnded]=React.useState(false),[loadTimedOut,setLoadTimedOut]=React.useState(false);
  const [dialog,setDialog]=React.useState<Dialog|null>(null);
  const dialogRef=React.useRef<Dialog|null>(null);
  const versionReturnFocus=React.useRef<HTMLElement|null>(null);
  const playerSurface=React.useRef<HTMLElement>(null);
  const [busy,setBusy]=React.useState(false),[notice,setNotice]=React.useState<string|null>(null),[error,setError]=React.useState(false);
  const [groups,setGroups]=React.useState<AddonStreamGroup[]|null>(null);
  const [streamPending,setStreamPending]=React.useState<number|null>(null);
  const streamRequest=React.useRef<StreamRequest|null>(null);
  const [directLookup,setDirectLookup]=React.useState(false);
  const [target,setTarget]=React.useState<AddonVideo|null>(null);
  const [subtitleGroups,setSubtitleGroups]=React.useState<AddonStreamGroup[]|null>(null);
  const [subtitleLoading,setSubtitleLoading]=React.useState(false);
  const [subtitleError,setSubtitleError]=React.useState(false);
  const subtitleLookup=React.useRef<{queryId?:number;cancel:boolean;started:number;automatic:boolean}|null>(null);
  const triedSubtitleDefault=React.useRef(false);
  const [subtitleStyle]=useSetting(settings.subtitle.style);
  const {prefs}=usePlaybackPrefs();
  const picks=useShowPicks();
  const [directNext]=useSetting(settings.next.watchDirectNext);
  const [nextPrompt]=useSetting(settings.next.prompt);
  const [lead]=useSetting(settings.next.lead);
  const [countdown]=useSetting(settings.next.countdown);
  const [fallbackFirst]=useSetting(settings.next.fallbackFirst);
  const [maxQuality]=useSetting(settings.playback.watchAutoplayMaxQuality);
  const [maxSizeGb]=useSetting(settings.playback.watchAutoplayMaxSizeGb);
  const [stillWatching]=useSetting(settings.next.stillWatching);
  const [chapterSkips]=useSetting(settings.playback.chapterSkips);
  const autoplay=prefs.EnableNextEpisodeAutoPlay!==false;
  const [dismissed,setDismissed]=React.useState(false),[asking,setAsking]=React.useState(false);
  const [leftMs,setLeftMs]=React.useState(countdown*1000);
  const autoTried=React.useRef(false);
  const item=React.useMemo<BaseItemDto>(()=>({
    Id:playback.videoId,Type:isWatchMovie(playback.mediaType)?'Movie':'Episode',
    ...(!isWatchMovie(playback.mediaType)&&{SeriesId:'tsugi-watch:'+playback.profileId+':'+playback.itemId}),
    Name:playback.episodeTitle??playback.title,
    Overview:playback.videos.find(v=>v.id===playback.videoId)?.description||playback.titleDescription||openingMetadata?.description,
    ...(playback.episodeTitle&&{SeriesName:playback.title}),
    ...(playback.videos.find(v=>v.id===playback.videoId)?.season!=null&&{ParentIndexNumber:playback.videos.find(v=>v.id===playback.videoId)!.season!}),
    ...(playback.videos.find(v=>v.id===playback.videoId)?.episode!=null&&{IndexNumber:playback.videos.find(v=>v.id===playback.videoId)!.episode!})
  }),[playback,openingMetadata?.description]);
  usePlayingAnimeFlag(!!playback.anime||playback.mediaType==='anime',playback.videoId);
  const source=React.useMemo<SourceInfo>(()=>({Id:'addon:'+playback.profileId+':'+playback.videoId}),[playback.profileId,playback.videoId]);
  async function openNative(active:()=>boolean){
    // Source switching prepares after the previous engine's stop invalidates
    // its grant. No URL or arbitrary headers cross into the renderer.
    if(!active())return;
    const grant=playback.selection
      ? await prepareAddonMedia(playback.profileId,playback.selection.reviewId,playback.selection.optionIndex,false,playback.startMs)
      : playback.grantId;
    if(active())await consumeAddonMedia(grant,false);
  }
  async function checkpoint(force=false){
    const p=current.current;
    if(!p?.state.loaded||!p.state.started||(!force&&(closing.current||flight.current||dialogRef.current)))return;
    while(historyFlight.current){if(!force)return;await historyFlight.current;}
    const durationMs=Math.floor(p.state.durationMs),positionMs=completed.current?durationMs:Math.min(durationMs,Math.max(0,Math.floor(p.playhead.positionMs)));
    if(durationMs<1||durationMs>604800000||positionMs<0||(!completed.current&&positionMs<1000))return;
    const progress:WatchProgress={mediaType:playback.mediaType,itemId:playback.itemId,videoId:playback.videoId,
      title:playback.title,episodeTitle:playback.episodeTitle,positionMs,durationMs,completed:completed.current};
    const fingerprint=JSON.stringify(progress);
    if(fingerprint===lastSaved.current)return;
    if(mounted.current)setHistoryBusy(true);
    historyFlight.current=saveWatchProgress(playback.profileId,progress,viewingId,refractPlaybackHint(playback)).then(()=>{
      lastSaved.current=fingerprint;onHistoryError(false);
    },()=>onHistoryError(true)).finally(()=>{
      historyFlight.current=null;if(mounted.current)setHistoryBusy(false);
    });
    await historyFlight.current;
  }
  function finish(){
    if(closing.current)return;
    completed.current=true;setEnded(true);void checkpoint(true);
  }
  const playbackPrefs=withShowPick(prefs,picks.data,item);
  const rawPlayer=usePlayer([appEngine],{
    item,source,url:'tsugi-addon-grant:'+String(playback.grantId??playback.selection?.reviewId),
    startMs:playback.startMs,openNative,thumbnails:false,prefs:playbackPrefs,subtitleStyle,onEnded:finish
  });
  const player=useShowTrackPicks(rawPlayer,item,source);
  current.current=player;
  const position=usePlayhead(player.playhead,h=>h.positionMs);
  const {state}=player;
  const versionVideo=target??playback.videos.find(video=>video.id===playback.videoId);
  const switchingVersion=!target||target.id===playback.videoId;
  const versionArtwork=[versionVideo?.thumbnail,watchImdbBackdrop(playback.itemId)].filter((value):value is string=>!!value);
  usePlayerPage();
  useMediaPresence(state.started&&state.loaded&&!state.error&&!leaving&&!ended?{media:'video',title:playback.title,subtitle:playback.episodeTitle,
    artwork:watchPresenceArtwork({...playback,fallback:watchImdbBackdrop(playback.itemId)}),
    imdb:/^tt[0-9]{1,10}$/.test(playback.itemId)?playback.itemId:null,position,duration:state.durationMs||null,paused:state.paused,browsing:false}:null);

  async function leave(){
    if(closing.current||flight.current)return;
    closing.current=true;stopVersions();stopSubtitleLookup();setLeaving(true);
    if(current.current?.state.started)current.current.setPaused(true);
    await checkpoint(true);leaveFullscreen();
    if(mounted.current)close(!!current.current?.state.error||loadTimedOut);
  }
  const latestLeave=useLatest(leave);
  const latestCheckpoint=useLatest(checkpoint);
  React.useEffect(()=>{
    mounted.current=true;
    const timer=setInterval(()=>void latestCheckpoint.current(),30_000);
    const stop=appBridge()?.subscribe(m=>{
      if(m.type!=='media-key'||closing.current||!current.current)return;
      const p=current.current,key=m.key;
      if(key.action==='stop')void latestLeave.current();
      else if(key.action==='play'||key.action==='pause'||key.action==='toggle')p.setPaused(key.action==='toggle'?!p.state.paused:key.action==='pause');
      else if(key.action==='seek'||key.action==='skip')p.seek(Math.max(0,Math.min(p.state.durationMs||604800000,key.action==='seek'?key.position:p.playhead.positionMs+key.offset)));
    });
    return ()=>{
      mounted.current=false;clearInterval(timer);stop?.();stopVersions(!closing.current);stopSubtitleLookup(!closing.current);
      if(!closing.current)void latestCheckpoint.current(true);
    };
  },[latestLeave,latestCheckpoint]);
  React.useEffect(()=>{
    if(state.started||state.error)return;
    const timer=setTimeout(()=>setLoadTimedOut(true),45_000);
    return()=>clearTimeout(timer);
  },[state.started,state.error]);

  function stopVersions(cancelNative=true){
    const request=streamRequest.current;streamRequest.current=null;
    if(request){
      request.cancelled=true;window.clearTimeout(request.timer);
      if(cancelNative&&request.queryId!==undefined)void cancelAddonStreams(playback.profileId,request.queryId).catch(()=>{});
    }
    if(mounted.current){setDirectLookup(false);setStreamPending(null);}
  }
  function showDialog(next:Dialog|null){
    if(next!=='versions')stopVersions();
    dialogRef.current=next;setDialog(next);setError(false);setNotice(null);
  }
  async function run(work:()=>Promise<void>){
    if(flight.current||closing.current)return;
    flight.current=true;setBusy(true);setError(false);
    try{if(historyFlight.current)await historyFlight.current;if(mounted.current&&!closing.current)await work();}
    catch{if(mounted.current)setError(true);}
    finally{flight.current=false;if(mounted.current)setBusy(false);}
  }
  function revealVersions(request:StreamRequest){
    if(request.cancelled||!request.direct||streamRequest.current!==request||closing.current)return;
    request.direct=false;
    window.clearTimeout(request.timer);
    setDirectLookup(false);
    showDialog('versions');
  }
  function openVersions(video:AddonVideo|null=null,mode:VersionMode='choose'){
    if(flight.current||closing.current||(mode==='direct-next'&&streamRequest.current?.direct))return;
    if(dialogRef.current!=='versions'){
      const focused=document.activeElement;
      // Keep the initiator across the asynchronous direct-next fallback and
      // provider retries. Episode Selector hands off from a portal, so its
      // player opener is the appropriate return target instead of a dead row.
      if(dialogRef.current==='episodes'){
        versionReturnFocus.current=playerSurface.current?.querySelector<HTMLElement>('[data-ui="player-button"][data-name="episodes"]')??null;
      }else{
        versionReturnFocus.current=mode!=='autoplay'&&focused instanceof HTMLElement&&playerSurface.current?.contains(focused)?focused:null;
      }
    }
    stopVersions();stopSubtitleLookup();setSubtitleGroups(null);
    const request:StreamRequest={cancelled:false,direct:mode==='direct-next'};
    showDialog(request.direct?null:'versions');
    setTarget(video);setGroups(null);setStreamPending(-1);
    streamRequest.current=request;
    const preference=mode==='choose'?null:readContinuityPreference(playback);
    if(request.direct){
      setDirectLookup(true);
      request.timer=window.setTimeout(()=>revealVersions(request),DIRECT_LOOKUP_MS);
    }
    void (async()=>{
      try{
        if(historyFlight.current)await historyFlight.current;
        if(request.cancelled||closing.current)return;
        let snapshot=await beginAddonStreams(playback.profileId,playback.mediaType,video?.id??playback.videoId,video&&video.id!==playback.videoId?video.routes:playback.routes);
        request.queryId=snapshot.queryId;
        if(request.cancelled){void cancelAddonStreams(playback.profileId,snapshot.queryId).catch(()=>{});return;}
        let published:AddonStreamGroup[]|null=null;
        while(mounted.current&&!request.cancelled&&streamRequest.current===request){
          const sorted=reconcileProgressiveStreamGroups(published,playback.streamSources.flatMap(source=>snapshot.groups.filter(group=>group.sourceId===source.sourceId)));
          if(sorted!==published){published=sorted;setGroups(sorted);}
          setStreamPending(snapshot.done?null:snapshot.pendingSourceIds.length);
          // A complete preferred provider is enough: slower unrelated
          // providers cannot add competing results to that provider.
          const preferredReady=!!preference&&sorted.some(group=>group.sourceId===preference.sourceId)
            &&!snapshot.pendingSourceIds.includes(preference.sourceId);
          if(request.direct&&video&&(snapshot.done||preferredReady)&&!flight.current){
            const chosen=chooseDirectNextVersion(sorted,preference);
            if(chosen){stopVersions(false);await run(()=>switchTo(chosen.result,chosen.index,video));break;}
            revealVersions(request);
            if(preference)setNotice(t`No clear match for your preferred stream. Choose a stream.`);
          }
          if(snapshot.done){
            if(mode==='autoplay'&&video&&!flight.current){
              const choice=chooseAutoplayVersion(sorted,preference,{maxQuality,maxSizeGb},fallbackFirst);
              if(choice.kind==='play'){stopVersions(false);await run(()=>switchTo(choice.result,choice.index,video,true));}
              else if(choice.kind==='filtered')setNotice(t({id:"No stream matches your autoplay filters. Choose a stream.",message:"No stream matches your autoplay filters. Choose a stream."}));
              else if(choice.kind==='continuity')setNotice(t`Remembered stream is unavailable or ambiguous. Choose a stream.`);
            }
            break;
          }
          await new Promise(resolve=>setTimeout(resolve,250));
          if(request.cancelled||!mounted.current)return;
          snapshot=await pollAddonStreams(playback.profileId,snapshot.queryId,playback.mediaType,video?.id??playback.videoId);
        }
      }catch{if(mounted.current&&!request.cancelled&&streamRequest.current===request){revealVersions(request);setError(true);setStreamPending(null);}}
    })();
  }
  function retryVersion(sourceId:number){
    if(flight.current||closing.current||streamPending!==null||!groups?.some(group=>group.sourceId===sourceId))return;
    void run(async()=>{
      const group=await retryAddonStreams(playback.profileId,sourceId,playback.mediaType,target?.id??playback.videoId);
      if(mounted.current)setGroups(previous=>previous?.map(row=>row.sourceId===sourceId?group:row)??null);
    });
  }
  async function pickStream(result:AddonOptions,index:number){
    if(!result.rows[index]?.supported)return;
    stopVersions(false);await run(()=>switchTo(result,index,target));
  }
  async function switchTo(result:AddonOptions,index:number,video:AddonVideo|null,auto=false){
      const same=!video||video.id===playback.videoId;
      const p=current.current;
      if(p?.state.started&&!ended)p.setPaused(true);
      if(!same&&auto)completed.current=true;
      const startMs=same&&!completed.current?Math.floor(Math.min(p?.state.durationMs||604800000,p?.playhead.positionMs??0)):0;
      await checkpoint(true);
      if(!mounted.current)return;
      closing.current=true;
      if(!same&&auto)countPlayedOn();
      // The reviewed option is renewed to a one-shot native grant only
      // after React has cleaned up the previous shared engine.
      switchPlayback({
        profileId:playback.profileId,mediaType:playback.mediaType,itemId:playback.itemId,
        videoId:video?.id??playback.videoId,title:playback.title,
        episodeTitle:video?.name??playback.episodeTitle,startMs,anime:playback.anime,
        titleArtwork:playback.titleArtwork,titleLogo:playback.titleLogo,titlePoster:playback.titlePoster,titleDescription:playback.titleDescription??openingMetadata?.description,certifications:playback.certifications,episodeArtwork:same?playback.episodeArtwork:undefined,
        videos:playback.videos,routes:same?playback.routes:video?.routes,refractTitleIds:playback.refractTitleIds,streamSources:playback.streamSources,subtitleSources:playback.subtitleSources,
        selection:{reviewId:result.reviewId,optionIndex:index}
      });
  }
  function stopSubtitleLookup(cancel=true){
    const lookup=subtitleLookup.current;
    subtitleLookup.current=null;
    if(lookup){
      lookup.cancel=cancel;
      if(cancel&&lookup.queryId!==undefined)void cancelAddonStreams(playback.profileId,lookup.queryId).catch(()=>{});
    }
    if(mounted.current)setSubtitleLoading(false);
  }
  function fetchSubtitles(automatic=false){
    if(flight.current||closing.current)return;
    stopSubtitleLookup();
    const lookup:{queryId?:number;cancel:boolean;started:number;automatic:boolean}={started:Date.now(),cancel:false,automatic};
    subtitleLookup.current=lookup;
    setSubtitleGroups(null);setSubtitleError(false);
    const {profileId,mediaType,videoId,routes}=playback;
    const sourceIds=orderedSubtitleSources(playback.subtitleSources,readSubtitleSourcePolicy(profileId)).map(s=>s.sourceId);
    if(!sourceIds.length){setSubtitleGroups([]);return;}
    setSubtitleLoading(true);
    const active=()=>mounted.current&&!closing.current&&subtitleLookup.current===lookup;
    void (async()=>{
      try{
        let snapshot=await beginAddonSubtitles(profileId,mediaType,videoId,sourceIds,routes);
        const queryId=snapshot.queryId;lookup.queryId=queryId;
        if(!active()&&lookup.cancel){void cancelAddonStreams(profileId,queryId).catch(()=>{});return;}
        while(active()){
          const {groups,pendingSourceIds,done}=snapshot;
          const ids=[...groups.map(group=>group.sourceId),...pendingSourceIds];
          if(ids.length!==sourceIds.length||ids.some(id=>!sourceIds.includes(id)))throw Error('invalid-response');
          setSubtitleGroups(previous=>reconcileProgressiveStreamGroups(previous,groups));
          if(lookup.automatic&&!dialogRef.current){
            const languages=subtitleLanguages(playbackPrefs);
            const embedded=current.current?.subtitleTracks.some(track=>languages.some(lang=>sameLanguage(lang,track.lang)));
            const candidates=embedded?[]:groups.flatMap(({options:result,sourceId})=>result?result.rows.flatMap((row,index)=>{
              const Title=[row.name,row.detail].filter(Boolean).join(' ');
              return row.supported&&row.language&&subtitleType({title:Title})!=='commentary'
                ?[{Language:row.language,Title,result,index,sourceId}]:[];
            }):[]);
            const chosen=preferredSubtitle(candidates,{...playbackPrefs,SubtitleLanguages:done?languages:languages.slice(0,1)});
            if(chosen){await applySubtitle(chosen.result,chosen.index,chosen.sourceId,true);break;}
          }
          if(done)break;
          await new Promise(resolve=>setTimeout(resolve,200));
          if(!active())return;
          snapshot=await pollAddonStreams(profileId,queryId,mediaType,videoId);
        }
      }catch{if(active())setSubtitleError(true);}
      finally{if(active())setSubtitleLoading(false);}
    })();
  }
  function openSubtitles(){
    if(flight.current||closing.current)return;
    showDialog('subtitles');
    if(subtitleLookup.current)subtitleLookup.current.automatic=false;
    if(!subtitleLookup.current||subtitleError||Date.now()-subtitleLookup.current.started>=SUBTITLE_REVIEW_REUSE_MS)fetchSubtitles();
  }
  async function applySubtitle(result:AddonOptions,index:number,sourceId:number,automatic=false){
    if(flight.current||closing.current||!result.rows[index]?.supported)return;
    // Preparing a native grant consumes the review and stops the fan-out. Stop
    // renderer polls first so no other request invalidates the grant.
    stopSubtitleLookup(false);
    await run(async()=>{
      const grant=await prepareAddonMedia(playback.profileId,result.reviewId,index,true);
      if(!mounted.current||closing.current)return;
      await consumeAddonMedia(grant,true);
      if(mounted.current&&!automatic){
        if(prefs.RememberSubtitleSelections!==false)rememberSubtitleProvider(playback.profileId,playback.itemId,sourceId);
        showDialog(null);
      }
    });
  }
  const startSubtitleDefault=useLatest(()=>{
    const languages=subtitleLanguages(playbackPrefs);
    if(triedSubtitleDefault.current||flight.current||closing.current||dialogRef.current||subtitleLookup.current
      ||playbackPrefs.SubtitleMode!=='Always'||!languages.length||!playback.subtitleSources.length)return;
    triedSubtitleDefault.current=true;
    if(!current.current?.subtitleTracks.some(track=>languages.some(lang=>sameLanguage(lang,track.lang))))fetchSubtitles(true);
  });
  React.useEffect(()=>{
    if(!state.loaded||!state.started)return;
    // The engine reports its embedded track list around the load event.
    const timer=setTimeout(()=>startSubtitleDefault.current(),200);
    return()=>clearTimeout(timer);
  },[state.loaded,state.started,startSubtitleDefault]);
  const next=isWatchMovie(playback.mediaType)?undefined:adjacentWatchVideo(playback.videos,playback.videoId,1);
  const previous=isWatchMovie(playback.mediaType)?undefined:adjacentWatchVideo(playback.videos,playback.videoId,-1);
  const manualNext=()=>{if(next)openVersions(next,directNext?'direct-next':'choose');};
  const failure=state.error||(!state.started&&loadTimedOut);
  const segments=React.useMemo(()=>chapterSkips?chapterSegments(player.chapters??[],state.durationMs):[],[chapterSkips,player.chapters,state.durationMs]);
  const at=promptAt(state.durationMs,segments.find(s=>String(s.Type)==='Outro'),nextPrompt,lead);
  const due=!!next&&state.started&&at!==null&&position>=at&&!ended;
  const shown=due&&!dismissed&&!asking&&!dialog&&!directLookup&&!failure&&!leaving;
  const counting=shown&&autoplay&&!state.paused;
  const skipping=useSegmentSkip({items:segments,player,offeringNext:shown||asking});
  const advance=useLatest(()=>{
    if(!next||autoTried.current||streamRequest.current?.direct||flight.current||closing.current)return;
    autoTried.current=true;
    if(asksFirst(stillWatching)){player.setPaused(true);setAsking(true);return;}
    openVersions(next,'autoplay');
  });
  React.useEffect(()=>{if(!due){setDismissed(false);setLeftMs(countdown*1000);}},[due,countdown]);
  React.useEffect(()=>{if(!counting)return;const timer=setInterval(()=>setLeftMs(v=>Math.max(0,v-250)),250);return()=>clearInterval(timer);},[counting]);
  React.useEffect(()=>{if((counting&&leftMs===0)||(ended&&autoplay&&!dismissed&&!dialog&&!directLookup&&!busy&&!failure))advance.current();},[counting,leftMs,ended,autoplay,dismissed,dialog,directLookup,busy,failure,advance]);
  const nextItem:BaseItemDto|null=next?{Id:next.id,Name:next.name,Type:'Episode',SeriesName:playback.title,ParentIndexNumber:next.season??undefined,IndexNumber:next.episode??undefined}:null;
  return <section ref={playerSurface} className="fixed inset-0 text-white" data-page="player" data-ui="direct-watch-player" style={{'--watch-player-title':appearance.player+'px'} as React.CSSProperties} aria-label={playback.title}>
    {!state.started&&!failure&&!leaving&&!ended&&<WatchStartup title={playback.title} titleLogo={playback.titleLogo??openingMetadata?.logo} titlePoster={playback.titlePoster??openingMetadata?.poster}/>}
    {!failure&&!leaving&&!ended&&<WatchContentAdvisory profileId={profileId} key={mediaType+':'+itemId} certifications={playback.certifications??openingMetadata?.certifications??[]} started={state.started}/>}
    <PageSubtitle text={player.subtitleText} lift={player.subtitleLift} style={subtitleStyle}/>
    {player.stats&&<PlayerStats rows={player.stats.rows}/>}
    {asking&&nextItem?<StillWatching next={nextItem} title={nextItem.Name??''} loading={busy} onContinue={()=>{setAsking(false);openVersions(next!,'autoplay');}} onBack={()=>void leave()}/>:leaving||ended||failure?<div className="fixed inset-0 z-20 grid place-items-center bg-black/70 p-6">
      <div className="max-w-md space-y-4 text-center">
        <p role={failure?'alert':'status'}>{leaving?<Trans>Saving Watch progress…</Trans>:ended?<Trans>Playback ended.</Trans>:state.error??<Trans>Playback did not start. Choose another version.</Trans>}</p>
        {!leaving&&<div className="flex flex-wrap justify-center gap-2">
          <Button intent="white" disabled={busy} onClick={()=>openVersions()}><Trans>Versions</Trans></Button>
          {next&&<Button intent="gray-outline" disabled={busy} onClick={manualNext}><Trans>Next episode</Trans></Button>}
          <Button intent="gray-outline" disabled={busy} onClick={()=>void leave()}><Trans>Back</Trans></Button>
        </div>}
      </div>
    </div>:<PlayerControls item={item} player={player} displayTitle={appearance.series?playback.title:playback.episodeTitle||playback.title} caption={appearance.series?playback.episodeTitle??undefined:playback.episodeTitle?playback.title:undefined} onBack={()=>void leave()}
      showAtOpen skipping={skipping} offeringNext={shown} dialogOpen={!!dialog} onVersions={()=>openVersions()}
      subtitleBrowser={{playback,open:dialog==='subtitles',groups:subtitleGroups,loading:subtitleLoading,busy,error:error||subtitleError,run,onOpen:openSubtitles,onRefresh:fetchSubtitles,onApply:applySubtitle,onClose:()=>{if(!flight.current)showDialog(null);}}}
      onOpenEpisodes={playback.videos.length>1?()=>showDialog('episodes'):undefined}
      onPrevious={previous?()=>openVersions(previous):undefined} onNext={next?manualNext:undefined}/>}
    {shown&&nextItem&&<NextEpisodeCard next={nextItem} listed={false} image={null} heading={t`Next episode`} counting={counting} leftMs={leftMs} seconds={Math.max(1,Math.ceil(leftMs/1000))} countdown={countdown} autoplay={autoplay} onPlay={()=>{setDismissed(true);manualNext();}} onHide={()=>setDismissed(true)}/>}
    {directLookup&&<div data-ui="watch-next-lookup" className="fixed inset-x-4 bottom-24 z-30 mx-auto flex w-fit max-w-[calc(100%-2rem)] flex-wrap items-center gap-x-4 gap-y-2 bg-black/85 px-4 py-2 text-sm text-white sm:bottom-28">
      <span role="status"><Trans>Finding a stream for the next episode…</Trans></span>
      <button type="button" className="tsugi-read-action" onClick={()=>{if(streamRequest.current)revealVersions(streamRequest.current);}}><Trans>Choose a stream</Trans></button>
    </div>}
    {historyBusy&&<span className="sr-only" role="status"><Trans>Saving Watch progress…</Trans></span>}
    <Drawer onEscapeKeyDown={event=>{const picker=document.querySelector<HTMLButtonElement>('[data-ui="watch-player-versions"] [data-ui="stream-provider-trigger"][aria-expanded="true"]');if(picker){event.preventDefault();picker.click();picker.focus();}}} data-ui="dialog" data-name="versions" title={t`Versions`}
      open={dialog==='versions'} onOpenChange={open=>{if(!open&&!flight.current&&dialogRef.current==='versions')showDialog(null);}}
      onCloseAutoFocus={event=>{
        event.preventDefault();
        if(!mounted.current||closing.current||dialogRef.current!==null)return;
        const surface=playerSurface.current;
        const trigger=versionReturnFocus.current;
        versionReturnFocus.current=null;
        const fallback=surface?.querySelector<HTMLElement>('[data-ui="player-button"][data-name="versions"]');
        const restore=trigger?.isConnected&&surface?.contains(trigger)&&!trigger.matches(':disabled')?trigger:fallback;
        restore?.focus({preventScroll:true});
      }}
      side="right" size="full" overlayClass="tsugi-stream-player-overlay" contentClass="tsugi-stream-player-drawer flex flex-col gap-3 overflow-y-auto p-4">
      {dialog==='versions'&&<div className="tsugi-player-stream-shell" data-ui="watch-player-versions">
        <StreamBackdrop artwork={versionArtwork}/>
        <div className="tsugi-stream-player-header"><button type="button" className="tsugi-stream-refresh" disabled={busy} onClick={()=>openVersions(target)}><FiRefreshCw aria-hidden/><Trans>Refresh streams</Trans></button></div>
        {streamPending!==null&&<p role="status">{streamPending<0?<Trans>Finding streams…</Trans>:<Trans>{streamPending} providers still loading…</Trans>}</p>}
        <AddonVersionList key={playback.profileId} cueTitle={playback.title} context={<StreamTitleStrip key={versionVideo?.id??playback.videoId} title={playback.title} episodeTitle={isWatchMovie(playback.mediaType)?null:versionVideo?.name??playback.episodeTitle} season={versionVideo?.season} number={versionVideo?.episode} artwork={versionArtwork} description={versionVideo?.description} resumeMs={switchingVersion?position:0} durationMs={switchingVersion?state.durationMs:0} switching={switchingVersion}/>} loading={streamPending!==null} groups={groups??[]} sources={playback.streamSources} busy={busy} preferFor={playback} switching={switchingVersion} onRetry={streamPending===null?retryVersion:undefined} onPick={(_group,result,index)=>void pickStream(result,index)}/>

      </div>}
      {busy&&<p role="status"><Trans>Loading sources…</Trans></p>}
      {notice&&<p role="status">{notice}</p>}
      {error&&<p role="alert"><Trans>The addon request failed. Refresh the choices and try again.</Trans></p>}
    </Drawer>
    {dialog==='episodes'&&<WatchEpisodeSelector playback={playback} next={next} positionMs={position} durationMs={state.durationMs}
      onClose={()=>showDialog(null)} onPlay={video=>openVersions(video)}/>}
  </section>;
}
