import { Dither } from '@/components/dither';
import { MorphingText } from '@/components/morphing-text';
import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { t } from '@lingui/core/macro';
import type { createTasteCore } from './watch-taste-core-3d';
import { tasteSignalColor, type TasteSignal } from './watch-taste-signal';
import still from './watch-taste-portrait-still.json';

export function WatchTasteWave({state, active, onOpen, phosphor=false}: {state:TasteSignal; active:boolean; onOpen():void; phosphor?:boolean}) {
  const root=useRef<HTMLButtonElement>(null);
  const canvas=useRef<HTMLCanvasElement>(null);
  const current=useRef(state);
  const scene=useRef<ReturnType<typeof createTasteCore>>(null);
  const [webgl,setWebgl]=useState(false);
  useEffect(()=>{
    current.current=state;
    scene.current?.setState(state);
  },[state]);
  useEffect(()=>{
    const button=root.current, target=canvas.current;
    if(!button||!target||!active||typeof IntersectionObserver==='undefined') return;
    const reduced=matchMedia('(prefers-reduced-motion: reduce)');
    const forced=matchMedia('(forced-colors: active)');
    let alive=true, onScreen=false, loading=false, failed=false;
    const visible=()=>alive&&onScreen&&!document.hidden&&!reduced.matches&&!forced.matches;
    async function update() {
      if(!visible()){
        scene.current?.setVisible(false);
        if(reduced.matches||forced.matches) setWebgl(false);
        return;
      }
      if(scene.current){scene.current.setVisible(true);setWebgl(true);return;}
      if(loading||failed)return;
      loading=true;
      try{
        const {createTasteCore}=await import('./watch-taste-core-3d');
        if(!visible()||!target)return;
        scene.current=createTasteCore(target,()=>{
          failed=true;
          scene.current?.dispose();scene.current=null;setWebgl(false);
        },phosphor);
        scene.current.setState(current.current);
        scene.current.setVisible(true);
        setWebgl(true);
      }catch{failed=true;setWebgl(false);}
      finally{loading=false;}
    }
    const observer=new IntersectionObserver(([entry])=>{onScreen=entry.isIntersecting;void update();});
    observer.observe(button);
    document.addEventListener('visibilitychange',update);
    reduced.addEventListener('change',update);
    forced.addEventListener('change',update);
    return ()=>{
      alive=false;
      observer.disconnect();
      document.removeEventListener('visibilitychange',update);
      reduced.removeEventListener('change',update);
      forced.removeEventListener('change',update);
      scene.current?.dispose();
      scene.current=null;
      setWebgl(false);
    };
  },[active,phosphor]);
  const status=state==='asking'?t`Asking…`:state==='answer'?t`Answer ready`:state==='ready'?t`Ready`:t`Standby`;
  return <button ref={root} type="button" className="tsugi-taste-core" aria-label={t`Open TSUGI Command`}
    aria-description={status}
    style={{'--taste-core-tone':tasteSignalColor(state,phosphor)} as CSSProperties}
    data-signal-state={state} data-phosphor={phosphor||undefined} data-core-webgl={webgl||undefined}
    onPointerMove={event=>{if(webgl&&event.pointerType!=='touch')scene.current?.trackPointer(event.clientX,event.clientY);}}
    onPointerLeave={()=>scene.current?.trackPointer()}
    onClick={event=>{
      if(webgl&&event.detail>0)scene.current?.ripple(event.clientX,event.clientY);
      onOpen();
    }}>
    <span className="tsugi-taste-core-stage" aria-hidden="true">
      <Dither active={active} processing={state==='asking'}/>
      <canvas ref={canvas}/>
      <svg data-core-fallback viewBox={phosphor?"34 10 92 137":"0 0 160 174"} fill="none" stroke="currentColor" strokeLinecap="round" strokeWidth=".87">
        {still.map((path,index)=><path key={index} d={path} opacity={[.94,.56,.27][index]}/>)}
      </svg>
    </span>
    <span className="tsugi-taste-core-status" aria-hidden="true"><MorphingText text={status} reserve={t`Answer ready`}/></span>
  </button>;
}
