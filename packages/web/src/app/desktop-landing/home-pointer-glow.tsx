import React from 'react';
import './home-pointer-glow.css';

const SIZE=44;

/** Retain the supplied reference's glowing cell, without its background grid.
 * Pointer events coalesce to one paint; stillness consumes no animation frames. */
export function HomePointerGlow({desk,still}:{desk:React.RefObject<HTMLElement|null>;still:boolean}) {
  const cell=React.useRef<HTMLDivElement>(null);
  React.useEffect(()=>{
    const root=desk.current,c=cell.current;
    if(still||!root||!c)return;
    const available=window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (min-width: 781px)');
    let pointer:{x:number;y:number}|null=null,frame=0;
    const paint=()=>{
      frame=0;
      if(!pointer||!available.matches||document.hidden)return;
      c.style.transform=`translate3d(${pointer.x-SIZE/2}px,${pointer.y-SIZE/2}px,0)`;
      c.style.opacity='1';
    };
    const stop=()=>{
      pointer=null;cancelAnimationFrame(frame);frame=0;c.style.opacity='0';
    };
    const move=(event:PointerEvent)=>{
      if(event.pointerType!=='mouse'||!available.matches||document.hidden)return;
      if((event.target as Element|null)?.closest('dialog,[role=dialog]')){stop();return;}
      pointer={x:event.clientX,y:event.clientY};
      if(!frame)frame=requestAnimationFrame(paint);
    };
    const focus=(event:FocusEvent)=>{if((event.target as Element|null)?.closest('dialog,[role=dialog]'))stop();};
    document.addEventListener('focusin',focus);
    root.addEventListener('pointermove',move,{passive:true});
    root.addEventListener('pointerleave',stop);
    root.addEventListener('pointercancel',stop);
    window.addEventListener('blur',stop);
    available.addEventListener('change',stop);
    document.addEventListener('visibilitychange',stop);
    return ()=>{
      stop();document.removeEventListener('focusin',focus);root.removeEventListener('pointermove',move);root.removeEventListener('pointerleave',stop);root.removeEventListener('pointercancel',stop);
      window.removeEventListener('blur',stop);available.removeEventListener('change',stop);document.removeEventListener('visibilitychange',stop);
    };
  },[desk,still]);
  return <div ref={cell} className="tsugi-home-pointer-glow" data-ui="home-pointer-glow" aria-hidden="true" style={{width:SIZE,height:SIZE}}/>;
}
