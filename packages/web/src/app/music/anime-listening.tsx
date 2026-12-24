import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiArrowRight, FiBookmark, FiPause, FiPlay } from 'react-icons/fi';
import type { AnimeThemeCredit } from '@/lib/music/anime-themes';
import { CinematicSwitchGlyph } from './cinematic-interaction';
import { AnimeDotsChoice } from './anime-dots-choice';
import { labelOf, timerLabel, useInlineThemeClip, type ClipChoice } from './anime-screening';

export function AnimeListeningDesk({row,enabled,saved,onSave,onWatch,onClipPlay,onFull}:{
  row:AnimeThemeCredit;enabled:boolean;saved:boolean;onSave:()=>void;onWatch:()=>void;onClipPlay:()=>void;onFull:()=>void;
}) {
  const [choice,choose]=React.useState<Exclude<ClipChoice,'official'|'youtube'>>('auto');
  const [requested,request]=React.useState(false),[playing,setPlaying]=React.useState(false);
  const [time,setTime]=React.useState(0),[duration,setDuration]=React.useState(NaN);
  const {clip,outcome,retry,failed}=useInlineThemeClip({row,enabled:requested&&enabled,choice,video:false});
  const audio=React.useRef<HTMLAudioElement>(null);
  const [badArt,setBadArt]=React.useState<string>();
  const media=clip;
  React.useEffect(()=>{
    const element=audio.current;
    setTime(0);setDuration(NaN);setPlaying(false);
    if(!element||!media)return;
    const timeout=window.setTimeout(()=>{if(element.readyState<2)failed();},12000);
    // The effect only starts after the user's explicit Play theme audio action.
    void element.play().catch(reason=>{if(reason?.name!=='NotAllowedError'&&reason?.name!=='AbortError'&&audio.current===element)failed();});
    return ()=>{window.clearTimeout(timeout);element.pause();};
  },[media,failed]);
  const toggle=()=>{
    if(!requested){request(true);return;}
    if(outcome==='miss'||outcome==='offline'||outcome==='failed'){retry();return;}
    const element=audio.current;
    if(element?.paused)void element.play().catch(()=>{});
    else element?.pause();
  };
  return <article className="deck">
    <div className="deck-cap"><strong><Trans>Listening desk</Trans></strong><span className="deck-index">{labelOf(row)}</span></div>
    <div className="sleeve-space" style={row.artwork&&row.artwork!==badArt?{'--sleeve-texture':'url('+JSON.stringify(row.artwork)+')'} as React.CSSProperties:undefined}>
      <div className="sleeve"><span className="record" aria-hidden="true"/>
        {row.artwork&&row.artwork!==badArt&&<img src={row.artwork} alt="" draggable={false} referrerPolicy="no-referrer" onError={()=>setBadArt(row.artwork)}/>}
      </div>
    </div>
    <div className="deck-copy"><div className="deck-source"><div className="source-text" role="status">{!requested?t`TV cut`:
      outcome==='working'?t`Looking for this TV cut…`:outcome==='offline'?t`TV sources are unavailable`:
      outcome==='failed'?t`This TV cut couldn’t start`:outcome==='miss'?t`No matching TV audio`:
      media?.source==='animethemes'?t`AnimeThemes · Theme audio`:t`Openings.moe · Theme audio`}</div>
      {requested&&<AnimeDotsChoice label={t`TV source`} value={choice} onChange={next=>{retry();choose(next);}} choices={[
        {id:'auto',text:t`Auto`},{id:'animethemes',text:t`AnimeThemes`},{id:'openings-moe',text:t`Openings.moe`},
      ]}/>}</div>
      <h3>{row.theme.title}</h3><p>{[row.theme.artists.join(', '),row.anime].filter(Boolean).join(' · ')}</p>
      <div className="actions">
        <button type="button" className="button primary" disabled={!enabled||requested&&outcome==='working'} onClick={toggle}>
          <CinematicSwitchGlyph active={playing} idle={FiPlay} engaged={FiPause}/>{playing?<Trans>Pause theme audio</Trans>:requested&&['offline','miss','failed'].includes(outcome)?<Trans>Retry TV audio</Trans>:<Trans>Play theme audio</Trans>}
        </button>
        <button type="button" className="button" onClick={onFull}><Trans>Find full recording</Trans></button>
        <button type="button" className="icon-button" aria-pressed={saved} aria-label={saved?t`Remove saved theme`:t`Save theme`} onClick={onSave}><FiBookmark fill={saved?'currentColor':'none'} aria-hidden/></button>
      </div>
    </div>
    <div className="audio-surface"><input type="range" min={0} max={Number.isFinite(duration)?duration:0} value={time} step=".1" aria-label={t`Seek theme audio`}
      disabled={!Number.isFinite(duration)} onChange={event=>{if(audio.current){audio.current.currentTime=+event.currentTarget.value;setTime(audio.current.currentTime);}}}
      style={{'--filled':(duration>0?100*time/duration:0)+'%'} as React.CSSProperties}/>
      <div className="audio-clock"><span className="time">{timerLabel(time)}</span><span className="time">{timerLabel(duration)}</span></div>
    </div>
    <div className="deck-bottom"><span><Trans>TV cut · Full recording search is separate</Trans></span>
      <button type="button" className="line-button" onClick={onWatch}><Trans>Find video</Trans><FiArrowRight aria-hidden/></button>
    </div>
    {media&&<audio key={media.url} ref={audio} src={media.url} preload="metadata" onPlay={()=>{setPlaying(true);onClipPlay();}} onPause={()=>setPlaying(false)}
      onEnded={()=>setPlaying(false)} onTimeUpdate={event=>setTime(event.currentTarget.currentTime)}
      onLoadedMetadata={event=>setDuration(event.currentTarget.duration)} onError={failed}/>}
  </article>;
}
