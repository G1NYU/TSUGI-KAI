import { MusicVolumeSlider } from './volume-control';
import { useSeekTilt } from '@/components/interaction-motion';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowUpRight, FiBookmark, FiMaximize, FiMinimize, FiMonitor, FiPlay, FiPause, FiRotateCcw, FiRotateCw, FiSquare, FiVolume2, FiVolumeX } from 'react-icons/fi';
import type { AnimeThemeCredit } from '@/lib/music/anime-themes';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { officialAnimeVideoUrl, officialVideoForCredit } from '@/lib/music/anime-official-videos';
import { resolveTvClip, TV_CLIP_SOURCES, type TvClip, type TvClipSource } from '@/lib/music/anime-tv-clips';
import { CinematicSwitchGlyph } from './cinematic-interaction';
import { AnimeDotsChoice } from './anime-dots-choice';

export type ClipChoice = 'auto' | TvClipSource | 'official' | 'youtube';
type Outcome = 'working' | 'miss' | 'offline' | 'failed' | 'ready' | 'official' | 'youtube';
const sources = TV_CLIP_SOURCES; // Prefer the catalogue's exact match, then the secondary video source.
export const timerLabel = (time:number) => Number.isFinite(time)
  ? [Math.floor(Math.max(time,0)/60),Math.floor(Math.max(time,0)%60)].map(n=>String(n).padStart(2,'0')).join(':') : '—';
const clipSourceLabel = (kind:TvClipSource) => kind==='animethemes'?t`AnimeThemes`:t`Openings.moe`;
export const labelOf = (row:AnimeThemeCredit) => row.theme.kind+' '+String(row.theme.number??'').padStart(2,'0');

export function ClipSourceMenu({choice,onChange}:{choice:ClipChoice;onChange:(choice:ClipChoice)=>void}) {
  return <div className="provider-bar">
    <AnimeDotsChoice label={t`Play through`} value={choice} onChange={onChange} choices={[
      {id:'auto',text:t`Auto`},{id:'animethemes',text:t`AnimeThemes`},{id:'openings-moe',text:t`Openings.moe`},{id:'official',text:t`Official upload`},{id:'youtube',text:t`YouTube`},
    ]}/></div>;
}

export function useInlineThemeClip({row,enabled,choice='auto',video,openingsUid}:{
  row:AnimeThemeCredit|null;enabled:boolean;choice?:ClipChoice;video:boolean;openingsUid?:string;
}) {
  const [version,setVersion] = React.useState(0);
  const [skip,setSkip] = React.useState<TvClipSource[]>([]);
  const [clip,setClip] = React.useState<TvClip|null>(null);
  const [outcome,setOutcome] = React.useState<Outcome>('working');
  const [checked,setChecked] = React.useState<TvClipSource>();
  const rowKey = JSON.stringify([row?.key,row?.animeId,row?.theme.kind,row?.theme.number,row?.theme.title,row?.theme.artists]);
  const rowRef = React.useRef(row); rowRef.current=row;
  const retry=React.useCallback(()=>{setSkip([]);setVersion(v=>v+1);},[]);
  const failed=React.useCallback(()=>{
    if(clip&&choice==='auto'&&sources.some(source=>source!==clip.source&&!skip.includes(source))){
      setSkip([...skip,clip.source]);setVersion(v=>v+1);
    }else {setOutcome('failed');setClip(null);}
  },[clip,choice,skip]);
  React.useEffect(()=>{
    const controller=new AbortController();
    const credit=rowRef.current;
    setClip(null);setChecked(undefined);setOutcome('working');
    if(!enabled||!credit)return;
    if(choice==='youtube'){setOutcome('youtube');return;}
    if(choice==='official'){setOutcome(officialVideoForCredit(credit)?'official':'miss');return;}
    const queue=(choice==='auto'?[...sources]:[choice]).filter(source=>!skip.includes(source));
    void (async()=>{
      await Promise.resolve();
      let unavailable=false,completed=false;
      for(const source of queue){
        if(controller.signal.aborted)return;
        setChecked(source);
        const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(7500)]);
        try{
          const next=await resolveTvClip(source,credit,signal,{videoOnly:video,openingsUid});
          if(controller.signal.aborted)return;
          if(signal.aborted){unavailable=true;continue;}
          completed=true;
          if(next&&(!video||next.media==='video')){setChecked(source);setClip(next);setOutcome('ready');return;}
        }catch { unavailable=true; }
      }
      if(!controller.signal.aborted)setOutcome(skip.length?'failed':unavailable&&!completed?'offline':'miss');
    })();
    return ()=>controller.abort();
  },[rowKey,enabled,choice,video,openingsUid,version,skip]);
  return {clip,outcome,checked,retry,failed};
}

export function AnimeScreening({row,visible,enabled,choice,changeChoice,searchTerm,openingsUid,theater,onTheater,onClipPlay,onSessionChange,onDuration,saved,onSave,onFind}:{
  row:AnimeThemeCredit|null;visible:boolean;enabled:boolean;choice:ClipChoice;changeChoice:(next:ClipChoice)=>void;
  openingsUid?:string;searchTerm?:string;theater:boolean;onTheater:()=>void;onClipPlay:()=>void;onSessionChange?:(claimed:boolean)=>void;onDuration?:(key:string,duration:number)=>void;saved:boolean;onSave:()=>void;onFind?:()=>void;
}) {
  const tilt=useSeekTilt();
  const ref=React.useRef<HTMLVideoElement>(null),screen=React.useRef<HTMLElement>(null),playControl=React.useRef<HTMLButtonElement>(null);
  const {clip,outcome,checked,retry,failed}=useInlineThemeClip({row,enabled:visible&&enabled,choice,video:true,openingsUid});
  const [playing,setPlaying]=React.useState(false),[started,setStarted]=React.useState(false),[full,setFull]=React.useState(false);
  const [time,setTime]=React.useState(0),[duration,setDuration]=React.useState(NaN),[volume,setVolume]=React.useState(.8),[muted,setMuted]=React.useState(false);
  const [waiting,setWaiting]=React.useState(false);
  const [nativeFull,setNativeFull]=React.useState(false);
  const nativeRef=React.useRef(false);
  const [firstFrame,setFirstFrame]=React.useState(false);
  const [badPoster,setBadPoster]=React.useState<string>();
  const official=row&&officialVideoForCredit(row);
  const externalTerm=row?[row.anime,row.theme.title,row.theme.artists.join(' '),
    row.theme.kind==='OP'?'opening':'ending'].filter(Boolean).join(' '):(searchTerm??'');
  const youtube=externalTerm?'https://www.youtube.com/results?search_query='+encodeURIComponent(externalTerm):undefined;
  const providerName=checked?clipSourceLabel(checked):'';
  const sourceName=clip?clipSourceLabel(clip.source):'';
  const keepPlaying=React.useRef(false);
  const claimsAudio=React.useRef(false);
  const [ownsAudio,setOwnsAudio]=React.useState(false);
  function claimAudio(){
    if(claimsAudio.current)return;
    claimsAudio.current=true;setOwnsAudio(true);
    onSessionChange?.(true);onClipPlay();
  }
  const releaseAudio=React.useCallback(()=>{
    if(!claimsAudio.current)return;
    claimsAudio.current=false;setOwnsAudio(false);onSessionChange?.(false);
  },[onSessionChange]);
  React.useEffect(()=>()=>{if(claimsAudio.current){claimsAudio.current=false;onSessionChange?.(false);}},[onSessionChange]);
  React.useEffect(()=>{
    if(visible&&enabled&&['working','ready'].includes(outcome))return;
    keepPlaying.current=false;ref.current?.pause();releaseAudio();
  },[visible,enabled,outcome,releaseAudio]);
  React.useEffect(()=>{
    setPlaying(false);setStarted(false);setTime(0);setDuration(NaN);setWaiting(false);setFirstFrame(false);
    const media=ref.current;
    if(clip&&media&&keepPlaying.current){
      setWaiting(true);
      void media.play().catch(()=>{setWaiting(false);});
    }
    return ()=>{media?.pause();};
  },[clip]);
  React.useEffect(()=>{
    const onFull=()=>setFull(document.fullscreenElement===screen.current);
    const bridge=appBridge();
    const restore=()=>{nativeRef.current=false;setNativeFull(false);requestAnimationFrame(()=>{
      screen.current?.querySelector<HTMLButtonElement>('[data-screen-fullscreen]')?.focus({preventScroll:true});
    });};
    const stop=bridge?.subscribe(message=>{
      if(message.type==='fullscreen'&&!message.value&&nativeRef.current)restore();
    });
    const onEscape=(event:KeyboardEvent)=>{
      if(event.key!=='Escape'||!nativeRef.current)return;
      event.preventDefault();event.stopPropagation();
      bridge?.send({type:'fullscreen',value:false});restore();
    };
    document.addEventListener('fullscreenchange',onFull);
    document.addEventListener('keydown',onEscape,true);
    return ()=>{
      document.removeEventListener('fullscreenchange',onFull);document.removeEventListener('keydown',onEscape,true);stop?.();
      if(nativeRef.current){nativeRef.current=false;bridge?.send({type:'fullscreen',value:false});}
    };
  },[]);
  React.useEffect(()=>{
    if(!waiting||!clip)return;
    const timeout=window.setTimeout(failed,12000);
    return ()=>window.clearTimeout(timeout);
  },[waiting,clip,failed]);
  React.useEffect(()=>{
    // Music remains mounted behind other workspaces. Release only this clip's
    // fullscreen request when it stops being the visible owner.
    if(visible||!nativeRef.current)return;
    nativeRef.current=false;
    setNativeFull(false);
    appBridge()?.send({type:'fullscreen',value:false});
  },[visible]);
  const play=()=>{
    const media=ref.current;
    if(!media||!clip)return;
    if(!media.paused){keepPlaying.current=false;media.pause();return;}
    keepPlaying.current=true;claimAudio();setWaiting(true);
    void media.play().catch(error=>{setWaiting(false);if(error?.name!=='AbortError'&&ref.current===media)failed();});
  };
  const seek=(value:number)=>{
    const media=ref.current;
    if(!media||!Number.isFinite(media.duration))return;
    media.currentTime=Math.max(0,Math.min(media.duration,value));setTime(media.currentTime);
  };
  const stop=()=>{
    keepPlaying.current=false;ref.current?.pause();seek(0);setWaiting(false);setStarted(false);releaseAudio();
    playControl.current?.focus({preventScroll:true});
  };
  const changeVolume=(value:number)=>{
    setVolume(value);setMuted(value===0);
    if(ref.current){ref.current.volume=value;ref.current.muted=value===0;}
  };
  const mute=()=>{setMuted(!muted);if(ref.current)ref.current.muted=!muted;};
  const fullscreen=()=>{
    const bridge=appBridge();
    if(bridge?.platform==='windows'){
      if(!screen.current)return;
      const next=!nativeRef.current;
      bridge.send({type:'fullscreen',value:next});nativeRef.current=next;setNativeFull(next);
      return;
    }
    if(document.fullscreenElement===screen.current){void document.exitFullscreen().catch(()=>{});return;}
    if(screen.current?.requestFullscreen)void screen.current.requestFullscreen().catch(()=>{if(!theater)onTheater();});
    else if(!theater)onTheater();
  };
  const issue=!row||!enabled||outcome==='offline'||outcome==='miss'||outcome==='failed'||outcome==='official'||outcome==='youtube';
  const heading=!row?t`No matching clips`:!enabled?t`Video playback unavailable`:
    outcome==='failed'?t`Clip couldn’t start`:outcome==='offline'?(checked?t`${providerName} is unavailable`:t`Video sources are unavailable`):
    outcome==='official'?t`Official publisher upload`:outcome==='youtube'?t`Watch on YouTube`:choice==='openings-moe'?t`No matching clip on Openings.moe`:t`No matching clip`;
  return <figure className="screening" ref={screen} data-native-full={visible&&nativeFull||undefined} aria-label={t`Theme video player`} tabIndex={0} onKeyDown={event=>{
    const key=event.key.toLowerCase();
    if(key==='escape'&&theater&&!full&&!nativeFull){event.preventDefault();onTheater();return;}
    if(event.altKey||event.metaKey||event.ctrlKey||(event.target as HTMLElement).closest('input,button,[role="menu"]'))return;
    if(key==='k'||key===' '){event.preventDefault();play();}
    if(key==='arrowleft'||key==='arrowright'){event.preventDefault();seek(time+(key==='arrowleft'?-5:5));}
    if(key==='m'){event.preventDefault();mute();}
    if(key==='f'){event.preventDefault();fullscreen();}
  }}>
    <div className="stage" data-ready={started||firstFrame} data-playing={playing} data-issue={issue}>
      {clip&&<video ref={ref} key={clip.url} src={clip.url} playsInline preload="metadata" disablePictureInPicture aria-label={t`Opening or ending video`}
        onLoadedMetadata={event=>{const el=event.currentTarget;setDuration(el.duration);if(row)onDuration?.(row.key,el.duration);el.volume=volume;el.muted=muted;}}
        onLoadedData={()=>setFirstFrame(true)} onTimeUpdate={event=>setTime(event.currentTarget.currentTime)}
        onPlay={()=>{setPlaying(true);claimAudio();}} onPlaying={()=>{setStarted(true);setWaiting(false);}} onCanPlay={()=>setWaiting(false)}
        onPause={()=>setPlaying(false)} onEnded={()=>{keepPlaying.current=false;setPlaying(false);releaseAudio();}} onError={failed}/>}
      {row?.artwork&&row.artwork!==badPoster&&<img className="poster" src={row.artwork} alt="" draggable={false} referrerPolicy="no-referrer" onError={()=>setBadPoster(row.artwork)}/>}
      {clip&&!playing&&!issue&&<button type="button" className="stage-play" aria-label={started?t`Resume clip`:t`Play clip`}
        onClick={()=>{play();playControl.current?.focus({preventScroll:true});}}><FiPlay aria-hidden/></button>}
      {outcome==='working'&&row&&enabled&&<div className="issue"><p role="status">{checked?<Trans>Checking {providerName}…</Trans>:<Trans>Finding video…</Trans>}</p></div>}
      {issue&&<div className="issue"><h3 aria-live="polite">{heading}</h3>
        <p>{!row?<Trans>Try another series, song or artist.</Trans>:outcome==='failed'?<Trans>The source matched this theme, but playback didn’t start.</Trans>:
          outcome==='official'?<Trans>This verified publisher video opens on YouTube.</Trans>:outcome==='youtube'?<Trans>Open YouTube for this opening or ending.</Trans>:outcome==='offline'?<Trans>The provider couldn’t be reached. This doesn’t mean the clip is missing.</Trans>:
          !enabled?<Trans>Close the other active player to play this clip.</Trans>:<Trans>The selected source didn’t return this exact opening or ending.</Trans>}</p>
        <div className="actions">
          {row&&enabled&&outcome!=='official'&&choice==='openings-moe'&&<button type="button" className="button primary" onClick={()=>changeChoice('animethemes')}><Trans>Try AnimeThemes</Trans></button>}
          {row&&enabled&&outcome!=='official'&&choice==='animethemes'&&<button type="button" className="button primary" onClick={()=>changeChoice('openings-moe')}><Trans>Try Openings.moe</Trans></button>}
          {row&&enabled&&(outcome==='failed'||outcome==='offline')&&<button type="button" className="button" onClick={retry}><Trans>Retry clip</Trans></button>}
          {official&&<a href={officialAnimeVideoUrl(official)} target="_blank" rel="noopener noreferrer" className="button"><Trans>Official upload</Trans></a>}
          {youtube&&<a href={youtube} target="_blank" rel="noopener noreferrer" className="button"><Trans>Search YouTube</Trans></a>}
          {onFind&&<button type="button" className="line-button" onClick={onFind}><Trans>Find full song in Music</Trans></button>}
        </div></div>}
    </div>
    <div className="under-screen">
      <div className="seekline"><time className="time"><span ref={tilt.label} data-ui="seek-time" className="inline-block">{timerLabel(time)}</span></time><input type="range" {...tilt.range} min={0} max={Number.isFinite(duration)?duration:0} step=".1" value={time}
        disabled={!Number.isFinite(duration)} onChange={event=>seek(Number(event.currentTarget.value))} aria-label={t`Seek video`}
        style={{'--filled':(duration>0?100*time/duration:0)+'%'} as React.CSSProperties}/><time className="time">{timerLabel(duration)}</time></div>
      <div className="transport"><div>
        <button ref={playControl} type="button" className="icon-button primary-play" disabled={!clip} aria-label={playing?t`Pause video`:t`Play video`} onClick={play}><CinematicSwitchGlyph active={playing} idle={FiPlay} engaged={FiPause}/></button>
        <button type="button" className="icon-button jump-five" disabled={!Number.isFinite(duration)} aria-label={t`Back 5 seconds`} onClick={()=>seek(time-5)}><FiRotateCcw aria-hidden/><span aria-hidden>5</span></button>
        <button type="button" className="icon-button jump-five" disabled={!Number.isFinite(duration)} aria-label={t`Forward 5 seconds`} onClick={()=>seek(time+5)}><FiRotateCw aria-hidden/><span aria-hidden>5</span></button>
        <button type="button" className="icon-button" aria-label={muted?t`Unmute video`:t`Mute video`} onClick={mute}><CinematicSwitchGlyph active={muted} idle={FiVolume2} engaged={FiVolumeX}/></button>
        <MusicVolumeSlider value={muted?0:volume} onChange={changeVolume} label={t`Video volume`} />
      </div><div>
        {ownsAudio&&<button type="button" className="icon-button stop-video" aria-label={t`Stop video`} title={t`Stop video`} onClick={stop}><FiSquare aria-hidden/></button>}
        <button type="button" className="icon-button" aria-pressed={theater} aria-label={t`Theater mode`} onClick={onTheater}><FiMonitor aria-hidden/></button>
        <button type="button" className="icon-button" data-screen-fullscreen aria-label={full||nativeFull?t`Exit fullscreen`:t`Enter fullscreen`} onClick={fullscreen}><CinematicSwitchGlyph active={full||nativeFull} idle={FiMaximize} engaged={FiMinimize}/></button>
      </div></div>
    </div>
    <figcaption className="video-caption"><div className="screening-credit">
      {row&&<div className="screening-credit-kicker"><span className="screening-theme-slot">{labelOf(row)}</span><span>{row.anime}</span></div>}
      <h2>{row?.theme.title??<Trans>No clip selected</Trans>}</h2>
      {!!row?.theme.artists.length&&<p>{row.theme.artists.join(', ')}</p>}
      {clip?.untagged&&<p><Trans>Matched by series and theme number. The source does not list the song credit.</Trans></p>}</div>
      <div className="screening-credit-actions">
        {clip&&<a className="screening-source-link" href={clip.pageUrl} target="_blank" rel="noopener noreferrer"
          aria-label={t`Open source · ${sourceName}`}><span>{sourceName}</span><FiArrowUpRight aria-hidden/></a>}
        <button type="button" className="icon-button" aria-label={saved?t`Remove saved video`:t`Save video`} aria-pressed={saved} disabled={!row} onClick={onSave}><FiBookmark aria-hidden fill={saved?'currentColor':'none'}/></button>
      </div>
    </figcaption>
  </figure>;
}
