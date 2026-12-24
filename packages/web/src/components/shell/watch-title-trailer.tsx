import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuMaximize, LuX } from 'react-icons/lu';
import { KnownTrailerPreview, trailerCanFrame, useTrailerAutoplayAvailable, useTrailerContextReady } from '@/features/trailers/preview';
import type { TmdbTrailer } from '@/lib/hosts/shell/stremio';
import type { BaseItemDto } from '@/lib/jellyfin/types';
import { currentHost } from '@/lib/hosts';
import { settings, useSetting } from '@/lib/settings';
const INPUT_EVENTS=['pointerdown','keydown','wheel','touchstart','scroll'] as const;

function fitsViewport(node:HTMLElement){
  const rect=node.getBoundingClientRect();
  return !node.closest('[hidden],[inert]')&&rect.width>=320&&rect.left>=0&&rect.right<=innerWidth&&rect.top>=0&&rect.bottom<=innerHeight;
}

/** This is a separate preview, not a Watch playback grant or history entry. */
export function WatchTitleTrailer({title,itemId,trailers,active,automatic,manual,onManualClose}:{
  title:string;itemId:string;trailers:TmdbTrailer[];active:boolean;automatic:boolean;manual:boolean;
  onManualClose:(unavailable?:boolean)=>void;
}){
  const [delay]=useSetting(settings.interface.watchTitleTrailerSeconds);
  const ready=useTrailerContextReady();
  const canAuto=useTrailerAutoplayAvailable(automatic);
  const hasResolver=!!currentHost().resolveYouTube;
  const [slot,setSlot]=React.useState<HTMLDivElement|null>(null);
  const [controls,setControls]=React.useState<HTMLDivElement|null>(null);
  const [{width,railTop},setGeometry]=React.useState({width:0,railTop:48});
  const [attempted,setAttempted]=React.useState(false);
  const [playing,setPlaying]=React.useState(false);
  const [shown,setShown]=React.useState(false);
  const [manualMode,setManualMode]=React.useState<'inline'|'full'|null>(null);
  const everShown=React.useRef(false);
  const item=React.useMemo<BaseItemDto>(()=>({Id:'tsugi-watch-trailer:'+itemId,Name:title,Type:'Movie'}),[itemId,title]);
  const entries=React.useMemo(()=>trailers.map(row=>({name:row.name??t`Trailer`,url:'https://www.youtube.com/watch?v='+row.id})),[trailers]);

  // The native frame is drawn over the page. Allocate only the vacant side
  // of the cinematic hero, so the synopsis and all actions remain clickable.
  React.useLayoutEffect(()=>{
    const hero=slot?.parentElement;
    const copy=hero?.querySelector<HTMLElement>('.tsugi-watch-title-copy');
    if(!slot||!hero||!copy)return;
    const header=hero.closest('.tsugi-watch-hub')?.querySelector<HTMLElement>(':scope > .tsugi-watch-hub-header');
    const measure=()=>{
      const h=hero.getBoundingClientRect(),c=copy.getBoundingClientRect();
      const rtl=getComputedStyle(hero).direction==='rtl';
      const free=rtl?c.left-h.left-48:h.right-c.right-48;
      // The desktop masthead overlays the same hero grid row. Its visible
      // bounds, not only the native window strip, determine the safe area.
      const chrome=header?.getBoundingClientRect();
      const strip=Math.max(40,parseFloat(getComputedStyle(hero).getPropertyValue('--tsugi-window-strip'))||40);
      const top=Math.ceil(Math.max(8,strip-h.top+8,chrome&&chrome.height>0?chrome.bottom-h.top+8:0));
      const slotTop=top+48;
      const next=Math.floor(Math.min(free,h.width*.54,(h.height-slotTop-16)*16/9,900));
      const width=next>=320?next:0;
      setGeometry(previous=>previous.width===width&&previous.railTop===top?previous:{width,railTop:top});
    };
    measure();
    const observer=new ResizeObserver(measure);
    observer.observe(hero);observer.observe(copy);
    if(header)observer.observe(header);
    return()=>observer.disconnect();
  },[slot]);

  // Choose the mode once per explicit request. A resize/scroll ends a framed
  // preview rather than silently promoting it over the whole window.
  React.useLayoutEffect(()=>{
    if(!manual){setManualMode(null);return;}
    if(!slot||manualMode!==null)return;
    const hero=slot.parentElement;
    const copy=hero?.querySelector<HTMLElement>('.tsugi-watch-title-copy');
    const r=slot.getBoundingClientRect(),h=hero?.getBoundingClientRect(),c=copy?.getBoundingClientRect();
    const within=!!h&&!!c&&r.left>=h.left&&r.right<=h.right&&r.top>=h.top&&r.bottom<=h.bottom&&(r.left>=c.right||r.right<=c.left);
    setManualMode(trailerCanFrame()&&fitsViewport(slot)&&within?'inline':'full');
  },[manual,slot,manualMode,width]);

  const allowed=active&&ready&&canAuto&&hasResolver&&automatic&&!manual&&width>0;
  React.useEffect(()=>{
    if(!allowed||!slot||attempted)return;
    let timer:number|undefined;
    const reset=()=>{
      window.clearTimeout(timer);
      timer=window.setTimeout(()=>{
        if(!fitsViewport(slot)||document.querySelector('[role="menu"][data-state="open"],[role="dialog"][aria-modal="true"]'))return;
        setAttempted(true);setPlaying(true);
      },delay*1000);
    };
    const clear=()=>window.clearTimeout(timer);
    reset();
    INPUT_EVENTS.forEach(event=>window.addEventListener(event,reset,{capture:true,passive:true}));
    window.addEventListener('blur',clear);window.addEventListener('focus',reset);
    return()=>{clear();INPUT_EVENTS.forEach(event=>window.removeEventListener(event,reset,true));window.removeEventListener('blur',clear);window.removeEventListener('focus',reset);};
  },[allowed,slot,attempted,delay]);
  React.useEffect(()=>{
    if(!allowed){setPlaying(false);return;}
    if(!playing)return;
    const stop=(event:Event)=>{
      // Interacting with the rail must control the current autoplay preview,
      // not cancel it. Scrolling, Escape and activity outside it still stop it.
      if(event.type!=='scroll'&&event.type!=='blur'&&
        !(event instanceof KeyboardEvent&&event.key==='Escape')&&
        event.target instanceof Element&&event.target.closest('[data-ui="watch-title-trailer-status"]'))return;
      setPlaying(false);
    };
    INPUT_EVENTS.forEach(event=>window.addEventListener(event,stop,{capture:true,passive:true}));
    window.addEventListener('blur',stop);
    return()=>{INPUT_EVENTS.forEach(event=>window.removeEventListener(event,stop,true));window.removeEventListener('blur',stop);};
  },[allowed,playing]);
  React.useEffect(()=>{
    if(!manual){everShown.current=false;setShown(false);return;}
    if(!active||!ready||!hasResolver){onManualClose(!hasResolver);return;}
    setAttempted(true);
    const escape=(event:KeyboardEvent)=>{
      if(event.key==='Escape'&&(manualMode==='inline'||!everShown.current)){
        event.preventDefault();event.stopPropagation();onManualClose();
      }
    };
    window.addEventListener('keydown',escape,true);
    return()=>window.removeEventListener('keydown',escape,true);
  },[active,ready,hasResolver,manual,manualMode,onManualClose]);

  const manualActive=!!slot&&active&&ready&&hasResolver&&manual&&manualMode!==null;
  const autoActive=!!slot&&allowed&&playing;
  const inlineManual=manualActive&&manualMode==='inline';
  const inline=inlineManual||autoActive;
  const stopManual=()=>onManualClose();
  const expand=()=>{
    everShown.current=false;setShown(false);setManualMode('full');
  };

  return <>
    <div ref={setSlot} className="tsugi-watch-title-trailer-slot" data-ui="watch-title-trailer-slot" aria-hidden="true" style={{width,insetBlockStart:railTop+48}}/>
    {(inline||(manualActive&&!shown))&&<div className="tsugi-watch-title-trailer-status" data-ui="watch-title-trailer-status" data-mode={manualActive?manualMode:'automatic'} data-framed={inline||undefined} style={{insetBlockStart:railTop,...(inline?{width}:{})}}>
      <span role="status">{manualActive&&!shown?<Trans>Opening trailer…</Trans>:<Trans>Trailer</Trans>}</span>
      {inline&&<div ref={setControls} className="tsugi-watch-title-trailer-transport" data-ui="watch-title-trailer-controls" role="group" aria-label={t`Trailer controls`}/>}
      {inlineManual&&shown&&<button type="button" className="tsugi-read-action tsugi-watch-title-secondary tsugi-watch-title-trailer-icon"
        aria-label={t`Full player`} title={t`Full player`} onClick={expand}><LuMaximize aria-hidden="true"/></button>}
      {inline&&(!manualActive||shown)?<button type="button" className="tsugi-read-action tsugi-watch-title-secondary tsugi-watch-title-trailer-icon"
        aria-label={t`Stop trailer`} title={t`Stop trailer`} onClick={manualActive?stopManual:()=>setPlaying(false)}><LuX aria-hidden="true"/></button>:
        <button type="button" className="tsugi-read-action tsugi-watch-title-secondary" onClick={stopManual}><Trans>Cancel</Trans></button>}
    </div>}
    {slot&&manualActive&&<KnownTrailerPreview key={manualMode} item={item} spot={slot} trailers={entries}
      full={manualMode==='full'} over radius={8} muted={false} inlineControls={inlineManual?controls:null}
      onShown={value=>{if(value)everShown.current=true;setShown(value);}}
      onEnded={reason=>onManualClose(reason==='over'&&!everShown.current)} onExitFull={stopManual}/>}
    {slot&&autoActive&&<KnownTrailerPreview key="automatic" item={item} spot={slot} trailers={entries} over radius={8} muted inlineControls={controls} onEnded={()=>setPlaying(false)}/>}
  </>;
}
