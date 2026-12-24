import { useEffect, useRef } from 'react';

// The supplied CRT Matrix effect, limited to a visible, powered monitor.
// This is an ornamental canvas only: no network or device access.
export function TasteMatrix({active}:{active:boolean}) {
  const canvas=useRef<HTMLCanvasElement>(null);
  useEffect(()=>{
    const node=canvas.current;
    if(!node||!active||typeof IntersectionObserver==='undefined')return;
    const ctx=node.getContext('2d');
    if(!ctx)return;
    const motion=matchMedia('(prefers-reduced-motion: reduce)'),colors=matchMedia('(forced-colors: active)');
    let timer:number|undefined,visible=false,drops:number[]=[];
    const size=()=>{
      node.width=Math.max(1,node.clientWidth);node.height=Math.max(1,node.clientHeight);
      drops=Array.from({length:Math.floor(node.width/16)},()=>Math.random()*20);
    };
    const paint=()=>{
      ctx.fillStyle='rgba(3,10,5,.12)';ctx.fillRect(0,0,node.width,node.height);
      ctx.fillStyle='#33ff66';
      // eslint-disable-next-line lingui/no-unlocalized-strings -- canvas font descriptor.
      ctx.font='14px monospace';
      // eslint-disable-next-line lingui/no-unlocalized-strings -- ornamental character set.
      const glyphs='01ABCDEF$#%@*';
      drops.forEach((y,i)=>{ctx.fillText(glyphs[Math.floor(Math.random()*glyphs.length)],i*16,y*16);drops[i]=y*16>node.height&&Math.random()>.975?0:y+1;});
    };
    const stop=()=>{if(timer!==undefined){clearInterval(timer);timer=undefined;}};
    const reconcile=()=>{
      if(!visible||document.hidden||motion.matches||colors.matches){stop();ctx.clearRect(0,0,node.width,node.height);return;}
      if(timer===undefined){size();paint();timer=window.setInterval(paint,80);}
    };
    const observer=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;reconcile();});observer.observe(node);
    const resize=new ResizeObserver(()=>{if(timer!==undefined)size();});resize.observe(node);
    document.addEventListener('visibilitychange',reconcile);motion.addEventListener('change',reconcile);colors.addEventListener('change',reconcile);
    return ()=>{stop();observer.disconnect();resize.disconnect();document.removeEventListener('visibilitychange',reconcile);motion.removeEventListener('change',reconcile);colors.removeEventListener('change',reconcile);ctx.clearRect(0,0,node.width,node.height);};
  },[active]);
  return <canvas ref={canvas} className="tsugi-taste-crt-matrix" data-running={active||undefined} aria-hidden="true"/>;
}
