import React from 'react';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { heartPath } from './watch-icons';
export function Segments({label,choices,value,change}:{label:string;choices:string[];value:number;change:(n:number)=>void}){
  const root=React.useRef<HTMLDivElement>(null);
  const old=React.useRef(value);
  React.useEffect(()=>{
    const node=root.current;
    if(!node)return;
    const owns=(event:KeyboardEvent)=>!event.defaultPrevented&&
      !event.altKey&&!event.ctrlKey&&!event.metaKey&&!event.shiftKey&&
      event.target instanceof HTMLButtonElement&&event.target.parentElement===node&&
      ['ArrowLeft','ArrowRight','Home','End'].includes(event.key);
    const move=(event:KeyboardEvent)=>{
      if(!owns(event))return;
      const buttons=[...node.querySelectorAll<HTMLButtonElement>('button')];
      const index=buttons.indexOf(event.target as HTMLButtonElement);
      const nextKey=getComputedStyle(node).direction==='rtl'?'ArrowLeft':'ArrowRight';
      const next=event.key==='Home'?0:event.key==='End'?buttons.length-1:
        (index+(event.key===nextKey?1:-1)+buttons.length)%buttons.length;
      event.preventDefault();
      buttons[next]?.focus();
      buttons[next]?.click();
    };
    const release=ownDirectionalKeys(owns,{insideOverlay:true});
    node.addEventListener('keydown',move);
    return ()=>{node.removeEventListener('keydown',move);release();};
  },[]);
  React.useLayoutEffect(()=>{
    const node=root.current!;
    const sync=()=>{
      const selected=node.querySelector<HTMLButtonElement>('[aria-pressed=true]')!;
      node.style.setProperty('--start',selected.offsetLeft+'px');
      node.style.setProperty('--end',node.clientWidth-selected.offsetLeft-selected.offsetWidth+'px');
    };
    node.classList.toggle('back',old.current>value);
    old.current=value;
    sync();
    const observer=new ResizeObserver(sync);
    observer.observe(node);
    return ()=>observer.disconnect();
  },[value]);
  return <div ref={root} className="seg" role="group" aria-label={label}><i className="glide" aria-hidden="true"/>
    {choices.map((choice,i)=><button type="button" key={choice} aria-pressed={i===value} tabIndex={i===value?0:-1} onClick={()=>change(i)}>{choice}</button>)}
  </div>;
}
export function Switch({label,value,change}:{label:string;value:boolean;change:()=>void}){
  return <button type="button" role="switch" className="switch" aria-label={label} aria-checked={value} onClick={change}/>;
}
export function LiquidHeart({selected,label,disabled,run}:{selected?:boolean;label:string;disabled?:boolean;run:()=>void}){
  const id=React.useId();

  return <button className="watch-heart" type="button" aria-label={label} title={label} aria-pressed={!!selected} disabled={disabled} onClick={run}>
    <svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <defs><clipPath id={id}><path d={heartPath}/></clipPath></defs>
      <g clipPath={'url(#'+id+')'}><path className="wave" d="M-9 0Q0 -4 12 0T34 0V34H-9Z"/></g><path d={heartPath}/>
    </svg>
  </button>;
}
