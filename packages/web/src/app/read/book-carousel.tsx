import { useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent, type KeyboardEvent as ReactKeyboardEvent } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushBook, BrushLeft, BrushRight, BrushClose } from '@/components/tsugi-icons';
import { CardContextMenu, CardContextMenuHost, TitleActionMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { type BookEntry } from './book-library';
import { bookDisplayTitle, readBookMetadata } from './book-metadata';
import { useBookJacket } from './use-book-jacket';
import { clampShelf, shelfDimensions, shelfGeometry, shelfOpenness, shelfOpening } from './book-carousel-model';
import './book-carousel.css';

const SPINES = ['#59443b','#253c4f','#533a43','#413e5b','#37474b','#655039','#3d485b','#584f45'];
const DEPTHS = [36,25,48,30,44,32,55,26];
const HEIGHTS = [342,320,355,330,348,336,360,318];
function hash(id: string) { let value = 0; for (const char of id) value = (value * 31 + char.charCodeAt(0)) >>> 0; return value; }

function Jacket({book}: {book: BookEntry}) {
  const {source, origin, reject, loaded}=useBookJacket(book);
  return <>{source ? <img src={source} alt="" draggable={false} loading="lazy" decoding="async" referrerPolicy="no-referrer" data-cover-origin={origin}
    onLoad={event=>loaded(event.currentTarget)} onError={reject}/> :
    <span className="cue-book-jacket-copy"><BrushBook/><strong>{bookDisplayTitle(book)}</strong><small>{book.format.toUpperCase()}</small></span>}</>;
}

type Props = {
  books: BookEntry[];
  disabled?: boolean;
  onRead(book: BookEntry): void;
  onDetails(book: BookEntry): void;
  actions(book: BookEntry): CardContextAction[];
};

export function BookCarousel({books,disabled=false,onRead,onDetails,actions}: Props) {
  const scene=useRef<HTMLDivElement>(null),progress=useRef<HTMLDivElement>(null),root=useRef<HTMLElement>(null);
  const items=useRef(new Map<number,HTMLButtonElement>());
  const [width,setWidth]=useState(720),[index,setIndex]=useState(0),[opened,setOpened]=useState(false),[spreadReady,setSpreadReady]=useState(false);
  const [focused,setFocused]=useState(false);
  const activeId=useRef<string|undefined>(undefined),openBook=useRef<string|undefined>(undefined),openIndex=useRef(-1);
  const frame=useRef<number|undefined>(undefined),lastTime=useRef(0);
  const motion=useRef({current:0,target:0,open:0,openTarget:0});
  const reduced=useRef(false),rtl=useRef(false);
  const wheelTimer=useRef<number|undefined>(undefined),wheelOrigin=useRef(0),wheelDirection=useRef(0),clickTimer=useRef<number|undefined>(undefined);
  const drag=useRef<{pointer:number;startX:number;start:number;moved:boolean}|null>(null),suppressClick=useRef(false);
  const options=useMemo(()=>shelfDimensions(width),[width]);
  const dimensions=useMemo(()=>books.map(book=>{const key=hash(book.id)%SPINES.length;return {
    depth:Math.round(DEPTHS[key]*options.scale),height:Math.round(HEIGHTS[key]*options.scale),
    color:SPINES[key],rotation:key===2?-2.5:key===6?2:0,
  };}),[books,options]);
  const geometry=useMemo(()=>shelfGeometry(dimensions.map(row=>row.depth),options.cover,options.gap),[dimensions,options]);
  const safeIndex=clampShelf(index,books.length),selected=books[safeIndex];
  const margin=48*options.scale;
  const [lo,hi]=geometry.visibleRange(safeIndex,width,margin);
  // Effects synchronize props and DOM nodes; motion does not re-render at
  // frame rate. Re-render only when the rounded active index changes.
  const live=useRef({books,geometry,dimensions,options,disabled,width,margin});
  live.current={books,geometry,dimensions,options,disabled,width,margin};

  /* eslint-disable lingui/no-unlocalized-strings -- CSS transforms, data attributes and motion state. */
  function paint() {
    const {books,geometry,dimensions,options,width,margin}=live.current;
    const state=motion.current, camera=geometry.balancedCamera(state.current,width,margin), active=clampShelf(Math.round(state.current),books.length);
    if(activeId.current!==books[active]?.id){activeId.current=books[active]?.id;setIndex(active);}
    const spreadIndex=openIndex.current;
    const sign=rtl.current?-1:1;
    for(const [i,node] of items.current) {
      const row=dimensions[i];
      if(!row||!node.isConnected) continue;
      const eo=shelfOpenness(i,state.current), diff=i-state.current;
      const progress=i===spreadIndex?state.open:0,{rise,swing}=shelfOpening(progress);
      let x=geometry.left(i,state.current)-camera+(1-eo)*row.depth/2;
      if(rtl.current)x=-x-geometry.expandedWidth(i,state.current);
      // Raise the selected book towards the optical center independently
      // of the finite shelf. Both leaves stay within view at either end.
      if(progress>0)x+=rise*(camera-geometry.camera(state.current))*sign;
      x+=swing*(options.cover/2);
      const y=-rise*120*options.scale,z=eo*60*options.scale+rise*150*options.scale;
      node.style.zIndex=String(100-Math.round(Math.abs(diff)*10)+(progress>0?100:0));
      node.style.transform=`translate3d(${x}px,${y}px,${z}px) scale(${1+eo*.05}) rotateZ(${row.rotation*(1-eo)*sign}deg)`;
      // Use CSS vars on the button: the faces and hinge preserve perspective.
      node.style.setProperty('--cue-turn',`${(1-eo)*90}deg`);
      node.style.setProperty('--cue-swing',`${swing*-140}deg`);
      node.style.setProperty('--cue-light',String(.6+eo*.4));
      node.dataset.open=String(progress>.001);
    }
    if(progress.current){progress.current.style.transform=`scaleX(${books.length>1?state.current/(books.length-1):books.length?1:0})`;progress.current.style.transformOrigin=rtl.current?'right center':'left center';}
    if(root.current)root.current.dataset.motion=(Math.abs(state.current-state.target)>.001||Math.abs(state.open-state.openTarget)>.001)?'moving':'settled';
  }
  /* eslint-enable lingui/no-unlocalized-strings */
  function stop(){
    if(frame.current!==undefined)cancelAnimationFrame(frame.current);
    frame.current=undefined;lastTime.current=0;
  }
  function advance(now:number){
    frame.current=undefined;
    const s=motion.current,elapsed=lastTime.current?Math.min(50,now-lastTime.current):1000/60;
    lastTime.current=now;
    // Source uses 0.08 and 0.06 easing per frame. Normalize for high-refresh
    // displays, snap when subpixel-small, and stop entirely at rest.
    s.current+=(s.target-s.current)*(1-Math.pow(.92,elapsed/(1000/60)));
    s.open+=(s.openTarget-s.open)*(1-Math.pow(.94,elapsed/(1000/60)));
    if(Math.abs(s.current-s.target)<.004)s.current=s.target;
    if(Math.abs(s.open-s.openTarget)<.012)s.open=s.openTarget;
    paint();
    if(s.openTarget===1&&s.open>.97)setSpreadReady(true);
    if(s.current!==s.target||s.open!==s.openTarget)frame.current=requestAnimationFrame(advance);
    else lastTime.current=0;
  }
  function start(){
    if(scene.current)rtl.current=getComputedStyle(scene.current).direction==='rtl';
    if(reduced.current){
      stop();motion.current.current=motion.current.target;motion.current.open=motion.current.openTarget;paint();
      if(motion.current.openTarget===1)setSpreadReady(true);
    }else if(frame.current===undefined)frame.current=requestAnimationFrame(advance);
  }
  function navigate(target:number){
    if(live.current.disabled||motion.current.openTarget||!live.current.books.length)return;
    const state=motion.current;
    state.target=clampShelf(target,live.current.books.length);
    // A Home/End jump should not animate across thousands of unmounted books.
    if(Math.abs(state.target-state.current)>9){state.current=state.target;paint();}
    start();
  }
  function close(){
    setOpened(false);setSpreadReady(false);motion.current.openTarget=0;start();
  }
  function choose(i:number){
    if(suppressClick.current||live.current.disabled)return;
    const state=motion.current;
    if(state.openTarget){close();return;}
    if(Math.round(state.current)!==i){navigate(i);return;}
    if(state.open>.001){state.open=0;}
    state.target=i;openBook.current=live.current.books[i]?.id;openIndex.current=i;state.openTarget=1;
    setOpened(true);setSpreadReady(false);start();
  }
  useLayoutEffect(()=>{
    // Preserve selection by actual book identity across refreshes and sorting;
    // removing/filtering a title resets to the nearest valid replacement.
    const retained=books.findIndex(book=>book.id===activeId.current);
    const next=retained>=0?retained:clampShelf(Math.round(motion.current.current),books.length);
    if(openBook.current!==books[next]?.id&&motion.current.openTarget){
      motion.current.open=motion.current.openTarget=0;setOpened(false);setSpreadReady(false);
    }
    openIndex.current=books.findIndex(book=>book.id===openBook.current);
    motion.current.current=motion.current.target=next;activeId.current=books[next]?.id;setIndex(next);
    paint();
  // Width updates must not reset an in-progress selection.
  },[books]);
  useLayoutEffect(()=>{paint();},[safeIndex,options]);
  useLayoutEffect(()=>{
    const node=scene.current;if(!node)return;
    const measure=()=>{setWidth(Math.round(node.clientWidth));rtl.current=getComputedStyle(node).direction==='rtl';};
    measure();const observer=new ResizeObserver(measure);observer.observe(node);
    const direction=new MutationObserver(()=>{rtl.current=getComputedStyle(node).direction==='rtl';paint();});
    direction.observe(document.documentElement,{attributes:true,attributeFilter:['dir']});
    const media=matchMedia('(prefers-reduced-motion: reduce)'),sync=()=>{reduced.current=media.matches;if(media.matches)start();};
    sync();media.addEventListener('change',sync);
    const wheel=(event:WheelEvent)=>{
      if(live.current.disabled||motion.current.openTarget||event.ctrlKey||live.current.books.length<2)return;
      const delta=Math.abs(event.deltaX)>Math.abs(event.deltaY)?event.deltaX*(rtl.current?-1:1):event.deltaY;
      if(!delta)return;
      const state=motion.current,target=clampShelf(state.target+Math.sign(delta)*.3,live.current.books.length);
      if(Math.abs(target-state.target)<.001)return;
      event.preventDefault();
      if(wheelTimer.current===undefined)wheelOrigin.current=Math.round(state.target);
      wheelDirection.current=Math.sign(delta);
      navigate(target);
      window.clearTimeout(wheelTimer.current);
      wheelTimer.current=window.setTimeout(()=>{
        wheelTimer.current=undefined;
        const nearest=Math.round(motion.current.target);
        navigate(nearest===wheelOrigin.current?nearest+wheelDirection.current:nearest);
      },140);
    };
    node.addEventListener('wheel',wheel,{passive:false});
    return()=>{window.clearTimeout(wheelTimer.current);window.clearTimeout(clickTimer.current);observer.disconnect();direction.disconnect();media.removeEventListener('change',sync);node.removeEventListener('wheel',wheel);stop();};
  },[]);
  function pointerDown(event:ReactPointerEvent<HTMLDivElement>){
    if(event.button!==0||disabled||motion.current.openTarget||books.length<2)return;
    window.clearTimeout(wheelTimer.current);wheelTimer.current=undefined;window.clearTimeout(clickTimer.current);
    suppressClick.current=false;drag.current={pointer:event.pointerId,startX:event.clientX,start:motion.current.target,moved:false};
  }
  function pointerMove(event:ReactPointerEvent<HTMLDivElement>){
    const value=drag.current;if(!value||value.pointer!==event.pointerId)return;
    const dx=event.clientX-value.startX;
    if(!value.moved&&Math.abs(dx)<6)return;
    if(!value.moved){value.moved=true;event.currentTarget.setPointerCapture(event.pointerId);}
    suppressClick.current=true;
    navigate(value.start-dx*(rtl.current?-1:1)*.01/options.scale);
  }
  function pointerEnd(event:ReactPointerEvent<HTMLDivElement>){
    const value=drag.current;if(!value||value.pointer!==event.pointerId)return;
    drag.current=null;
    if(value.moved){navigate(Math.round(motion.current.target));clickTimer.current=window.setTimeout(()=>{suppressClick.current=false;},150);}
    if(event.currentTarget.hasPointerCapture(event.pointerId))event.currentTarget.releasePointerCapture(event.pointerId);
  }
  function key(event:ReactKeyboardEvent<HTMLDivElement>){
    if(event.key==='Escape'&&motion.current.openTarget){event.preventDefault();close();return;}
    if(motion.current.openTarget||!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;
    event.preventDefault();
    const next=event.key==='Home'?0:event.key==='End'?books.length-1:safeIndex+(event.key==='ArrowRight'?1:-1)*(rtl.current?-1:1);
    navigate(next);setFocused(true);
  }
  useLayoutEffect(()=>{
    if(focused)items.current.get(safeIndex)?.focus({preventScroll:true});
  },[safeIndex,focused]);
  const count=books.length,number=safeIndex+1;
  if(!selected)return null;
  const title=bookDisplayTitle(selected),author=readBookMetadata(selected.metadata)?.authors.join(', '),percentage=Math.round((selected.fraction||0)*100);
  return <section ref={root} className="cue-book-carousel" data-ui="book-carousel" data-opened={opened} data-motion="settled" style={{'--cue-scale':options.scale,'--cue-cover':options.cover+'px'} as CSSProperties} aria-label={t`3D book shelf`}>
    <div className="cue-book-controls" onKeyDown={event=>{if(event.key==='Escape'&&motion.current.openTarget){event.preventDefault();close();}}}>
      <div className="cue-book-navigation">
        <button type="button" className="tsugi-read-action cue-book-nav" disabled={disabled||opened||safeIndex===0} aria-label={t`Previous book`} onClick={()=>navigate(Math.round(motion.current.target)-1)}><BrushLeft/></button>
        <button type="button" className="tsugi-read-action cue-book-nav" disabled={disabled||opened||safeIndex>=count-1} aria-label={t`Next book`} onClick={()=>navigate(Math.round(motion.current.target)+1)}><BrushRight/></button>
      </div>
      <div className="cue-book-control-center">
        <div className="cue-book-heading" aria-live="polite">
          <small><Trans>Book {number} of {count}</Trans></small>
          <h3 title={title}>{title}</h3>
          {author&&<span>{author}</span>}
        </div>
        <div className="cue-book-progress" aria-hidden="true"><div ref={progress}/></div>
        <div className="cue-book-active-meta" aria-label={t`Selected book status`}>
          <span>{selected.format.toUpperCase()}</span><span aria-hidden="true">·</span>
          <span>{selected.position!==undefined?t`${percentage}% read`:t`Not started`}</span>
        </div>
      </div>
        {opened?<div className="cue-book-actions" data-ready={spreadReady}>
          <button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled||!spreadReady} onClick={()=>onRead(selected)}>{selected.position!==undefined?<Trans>Resume reading</Trans>:<Trans>Read book</Trans>}</button>
          <button type="button" className="tsugi-read-action" disabled={disabled||!spreadReady} onClick={()=>onDetails(selected)}><Trans>Book details</Trans></button>
          <button type="button" className="tsugi-read-action cue-close-spread" aria-label={t`Close book`} onClick={close}><BrushClose/></button>
        </div>:<div className="cue-book-actions">
          <button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>choose(safeIndex)}><Trans>Open book</Trans></button>
          <TitleActionMenu title={title} actions={actions(selected)} disabled={disabled}/>
        </div>}

    </div>
    <div ref={scene} className="cue-book-scene"
      onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={pointerEnd} onPointerCancel={pointerEnd}
      onPointerLeave={event=>{if(!drag.current?.moved)pointerEnd(event);}} onKeyDown={key} onBlur={event=>{if(!event.currentTarget.contains(event.relatedTarget))setFocused(false);}}>
      <div className="cue-book-track">
        <CardContextMenuHost>
          {books.slice(lo,hi).map((book,offset)=>{
            const i=lo+offset,row=dimensions[i],bookTitle=bookDisplayTitle(book);
            return <CardContextMenu key={book.id} title={bookTitle} disabled={disabled} actions={()=>actions(book)}>
              <button ref={node=>{if(node)items.current.set(i,node);else items.current.delete(i);}} type="button" className="cue-book-wrapper"
                data-book-id={book.id} data-selected={i===safeIndex} aria-label={bookTitle} aria-pressed={i===safeIndex}
                tabIndex={i===safeIndex?0:-1} disabled={disabled} onClick={()=>choose(i)}
                style={{'--cue-depth':row.depth+'px','--cue-height':row.height+'px','--cue-cloth':row.color} as CSSProperties}>
                <span className="cue-book" aria-hidden="true">
                  <span className="cue-book-hinge">
                    <span className="cue-book-face cue-book-front"><Jacket book={book}/><span className="cue-book-overlay"/></span>
                    <span className="cue-book-face cue-book-inside"/>
                  </span>
                  <span className="cue-book-face cue-book-page"><span className="cue-book-page-copy"><small>{book.format.toUpperCase()}</small><strong>{bookTitle}</strong><i/></span></span>
                  <span className="cue-book-face cue-book-back"/>
                  <span className="cue-book-face cue-book-spine"><span>{bookTitle}</span></span>
                  <span className="cue-book-face cue-book-pages cue-book-pages-right"/>
                  <span className="cue-book-face cue-book-pages cue-book-pages-top"/>
                  <span className="cue-book-face cue-book-pages cue-book-pages-bottom"/>
                </span>
              </button>
            </CardContextMenu>;
          })}
        </CardContextMenuHost>
      </div>
    </div>

  </section>;
}
