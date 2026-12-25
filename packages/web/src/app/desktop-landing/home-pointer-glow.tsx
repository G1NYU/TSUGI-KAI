import React from 'react';
import { kaiEdition } from '@/lib/edition';
import './home-pointer-glow.css';

const SIZE=44;
const WAKE_WIDTH=54,WAKE_HEIGHT=20,WAKE_MS=200,WAKE_INTERVAL=105;

/** The position follows the pointer in a single coalesced paint. Kai's small
 * glass drop stretches independently and two reusable water wakes fade out.
 * All motion is finite, without a JavaScript loop, WebGL or layout reads. */
export function HomePointerGlow({desk,still}:{desk:React.RefObject<HTMLElement|null>;still:boolean}) {
  const cell=React.useRef<HTMLDivElement>(null);
  const shape=React.useRef<HTMLSpanElement>(null);
  const wakeFirst=React.useRef<HTMLSpanElement>(null);
  const wakeSecond=React.useRef<HTMLSpanElement>(null);
  React.useEffect(()=>{
    const root=desk.current,c=cell.current;
    if(still||!root||!c)return;
    const available=window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (min-width: 781px)');
    type Point={x:number;y:number};
    let pointer:Point|null=null,last:Point|null=null,frame=0,angle=0;
    const droplet=shape.current;
    const wakeNodes=[wakeFirst.current,wakeSecond.current].filter((node):node is HTMLSpanElement=>node!==null);
    const wakeRuns:(Animation|null)[]=[null,null];
    let spring:Animation|null=null,wakeIndex=0,lastWake=-Infinity;
    const paint=()=>{
      frame=0;
      if(!pointer||!available.matches||document.hidden)return;
      c.style.transform=`translate3d(${pointer.x-SIZE/2}px,${pointer.y-SIZE/2}px,0)`;
      c.style.opacity='1';
      if(droplet&&last){
        const dx=pointer.x-last.x,dy=pointer.y-last.y,distance=Math.hypot(dx,dy);
        const now=performance.now();
        // Two persistent, tiny layers. Their 200ms fade is shorter than two
        // emission intervals, so even continuous input never stacks a trail.
        if(distance>3&&wakeNodes.length&&now-lastWake>=WAKE_INTERVAL){
          lastWake=now;
          const slot=wakeIndex++%wakeNodes.length;
          const length=Math.max(28,Math.min(82,distance*1.35+18));
          const offset=length/2+13;
          const x=pointer.x-dx/distance*offset-WAKE_WIDTH/2;
          const y=pointer.y-dy/distance*offset-WAKE_HEIGHT/2;
          const direction=Math.atan2(dy,dx)*180/Math.PI;
          const base=`translate3d(${x}px,${y}px,0) rotate(${direction}deg)`;
          wakeRuns[slot]?.cancel();
          wakeRuns[slot]=wakeNodes[slot].animate([
            {transform:`${base} scale(${length/WAKE_WIDTH},1)`,opacity:.78},
            {transform:`${base} scale(${length/WAKE_WIDTH*.72},.58)`,opacity:0},
          ],{duration:WAKE_MS,easing:'cubic-bezier(.22,.7,.42,1)'});
        }
        if(distance>2&&(!spring||spring.playState==='finished'||spring.playState==='idle')){
          const direction=Math.atan2(dy,dx)*180/Math.PI;
          angle+=((direction-angle)%360+540)%360-180;
          const stretch=1+Math.min(.24,distance/120);
          const base=`rotate(${angle}deg)`;
          droplet.style.transform=base;
          // One short compositor spring per movement burst. Retargeting every
          // mouse event would recreate animations and waste CPU work.
          spring=droplet.animate([
            {transform:`${base} scale(1,1)`,offset:0},
            {transform:`${base} scale(${stretch},${1/stretch})`,offset:.24},
            {transform:`${base} scale(.97,1.03)`,offset:.64},
            {transform:`${base} scale(1,1)`,offset:1},
          ],{duration:280,easing:'linear'});
        }
      }
      last=pointer;
    };
    const stop=()=>{
      pointer=null;last=null;cancelAnimationFrame(frame);frame=0;c.style.opacity='0';
      spring?.cancel();spring=null;
      for(let index=0;index<wakeRuns.length;index++){wakeRuns[index]?.cancel();wakeRuns[index]=null;}
      lastWake=-Infinity;wakeIndex=0;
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
  return <>
    {kaiEdition&&<>
      <span ref={wakeFirst} className="tsugi-home-pointer-wake" aria-hidden="true"/>
      <span ref={wakeSecond} className="tsugi-home-pointer-wake" aria-hidden="true"/>
    </>}
    <div ref={cell} className="tsugi-home-pointer-glow" data-ui="home-pointer-glow" data-pointer-shape={kaiEdition?'droplet':undefined} aria-hidden="true" style={{width:SIZE,height:SIZE}}>
      {kaiEdition&&<span ref={shape} className="tsugi-home-pointer-droplet"/>}
    </div>
  </>;
}
