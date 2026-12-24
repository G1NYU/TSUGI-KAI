import { motion } from 'motion/react';
import { useAnimatedList } from '@/components/animated-list';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { FiArrowRight, FiCheck, FiChevronRight, FiX } from 'react-icons/fi';
import { Artwork, type ArtworkSource } from '@/components/media/cards';
import { TsugiMediaIcon } from '@/components/tsugi-brand';
import { resumeKey, type ResumeRow, type ResumeTarget } from '@/lib/up-next';
import { useResumeArtwork } from '@/lib/hosts/shell/watch-artwork';
import { readImage } from '@/lib/hosts/shell/reading';
import { watchResumePresentation } from '@/lib/hosts/shell/watch-presentation';
import { ResumeFallbackArt } from './resume-fallback-art';
import { resumeMediaLabel, type useHomeResumeLibrary } from './home-resume-library';

type Library=ReturnType<typeof useHomeResumeLibrary>;
const world=(row:ResumeRow)=>row.target.kind==='watch'?'video':row.target.kind==='music'?'music':'read';
const kicker=(row:ResumeRow)=>row.target.kind==='watch'?t`Continue watching`:row.target.kind==='music'?t`Continue listening`:t`Continue reading`;
function resumeLabel(row:ResumeRow){
  if(row.target.kind==='watch')return ['movie','anime.movie'].includes(row.target.mediaType)?t`Resume film`:t`Resume episode`;
  if(row.target.kind==='music')return row.current?t`Open player`:t`Play again`;
  return row.target.kind==='novel'&&row.target.offline?t`Read offline`:t`Resume reading`;
}
function PlayGlyph(){return <svg viewBox="0 0 24 24" className="play-icon" aria-hidden><path d="M8 5a.7.7 0 0 0-1 .6v12.8c0 .55.56.88 1 .6l10.5-6.4a.7.7 0 0 0 0-1.2z"/></svg>;}
function durationClock(ms:number){
  const seconds=Math.max(0,Math.floor(ms/1000));
  const pad=(n:number)=>String(n).padStart(2,'0');
  return Math.floor(seconds/3600)+':'+pad(Math.floor(seconds%3600/60))+':'+pad(seconds%60);
}
function DeskArt({row,art,watchArt,hero=false}:{row:ResumeRow;art?:{url?:string;cover?:Blob;load?:(signal:AbortSignal)=>Promise<Blob>};watchArt:ArtworkSource;hero?:boolean}){
  const [local,setLocal]=React.useState<{key:string;url:string}>();
  const key=resumeKey(row.target);
  const mangaId=row.target.kind==='manga'?row.target.mangaId:undefined;
  const cover=art?.cover, load=art?.load;
  React.useEffect(()=>{
    // Only the large selected artwork resolves a missing provider cover.
    // Thumbnails do not fan out native requests on every Home entry.
    if(!cover&&(!hero||(mangaId===undefined&&!load)))return;
    const controller=new AbortController();
    let allocated='';
    void (async()=>{
      try{
        const url=cover?URL.createObjectURL(cover):mangaId!==undefined?await readImage({kind:'cover',id:mangaId},controller.signal):
          load?URL.createObjectURL(await load(controller.signal)):'';
        if(!url)return;
        if(controller.signal.aborted){URL.revokeObjectURL(url);return;}
        allocated=url;setLocal({key,url});
      }catch{/* No source cover available; keep the neutral artwork surface. */}
    })();
    return()=>{controller.abort();if(allocated)URL.revokeObjectURL(allocated);};
  },[key,cover,load,mangaId,hero]);
  const sources=[...new Set([art?.url,local?.key===key?local.url:undefined].filter((value):value is string=>!!value))];
  const signature=JSON.stringify(sources);
  const [failed,setFailed]=React.useState<{key:string;index:number}>();
  const index=failed?.key===signature?failed.index:0;
  const standIn=hero?<span aria-hidden/>:<ResumeFallbackArt kind={row.target.kind}/>;
  if(row.target.kind==='watch')return <Artwork src={watchArt} alt="" eager standIn={standIn}/>;
  const src=sources[index];
  // The cover URL may be a short-lived native blob for a private reading
  // record. It is not a Movies & TV cache entry and must never be persisted.
  return src?<img src={src} alt="" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed({key:signature,index:index+1})}/>:standIn;
}

export function HomeMediaDesk({library,onOpen,onUpNext,onMovies,still}:{still:boolean;library:Library;onOpen?(target:ResumeTarget):void;onUpNext():void;onMovies():void}){
  const {home,watchRow,watchProfile,artFor}=library;
  const entrance=useAnimatedList();
  const [selected,setSelected]=React.useState<string>();
  const row=home.find(entry=>resumeKey(entry.target)===selected)??home[0];
  const key=row&&resumeKey(row.target);
  const watchImage=useResumeArtwork(watchProfile??0,watchRow&&watchProfile!==undefined?[watchRow.progress]:[]);
  const watchArt=watchRow?watchImage(watchRow.progress):null;
  const watchProgress=row?.target.kind==='watch'?watchRow?.progress:undefined;
  const {numbers,remainingMinutes}=watchProgress?watchResumePresentation(watchProgress):{};
  const pageNumber=row?.page,season=numbers?.season,episode=numbers?.episode,itemCount=home.length;
  const percent=row?.progress===undefined?undefined:Math.round(row.progress*100);
  const start=watchProgress?durationClock(watchProgress.positionMs):pageNumber!==undefined?t`Page ${pageNumber}`:undefined;
  const remaining=remainingMinutes!==undefined?t`${remainingMinutes} min left`:percent!==undefined?t`${percent}% complete`:undefined;
  const label=row?resumeLabel(row):t`Open Movies & TV`;
  const detail=React.useRef<HTMLDialogElement>(null);
  const detailTitle=React.useRef<HTMLHeadingElement>(null);
  const detailsOpener=React.useRef<HTMLButtonElement>(null);
  function openSelected(){
    if(!row){onMovies();return;}
    detail.current?.close();onOpen?.(row.target);
  }
  const loading=[library.booksStatus,library.mangaStatus,library.novelsStatus].includes('loading');
  return <section className="scene" aria-label={t`Continue your media`} data-ui="home-media-desk">
    <article className="feature tsugi-desk-glass" data-kind={row?.target.kind} data-ui="home-continue-watching" aria-labelledby="home-feature-title">
      {row&&<div className="art-layer" key={key} data-kind={row.target.kind}><DeskArt row={row} art={artFor(row)} watchArt={watchArt} hero/></div>}
      <div className="feature-top">
        <span className="kicker">{row?kicker(row):<Trans>Continue</Trans>}</span>
        {row&&<span className="chip" data-surface-finish="glass-pill"><TsugiMediaIcon area={world(row)} aria-hidden/>{resumeMediaLabel(row)}</span>}
      </div>
      <div className="story">
        <h2 id="home-feature-title" aria-live="polite">{row?.title??<Trans>Pick up where you left off.</Trans>}</h2>
        <p>{row?<>{numbers?<Trans>S{season} E{episode}</Trans>:row.subtitle||resumeMediaLabel(row)}</>:<Trans>Your recently played and opened media will appear here.</Trans>}</p>
        <div className="story-foot">
          {row?.progress!==undefined&&<><progress className="track" max={100} value={row.progress*100} aria-label={t`Saved progress`}/>
            <div className="time num"><span>{start}</span><span>{remaining}</span></div></>}
          <div className="actions">
            <button type="button" className="primary" data-ui="home-resume" onClick={openSelected}><PlayGlyph/>{label}</button>
            {row&&<button type="button" ref={detailsOpener} className="secondary" data-surface-finish="glass-pill" onClick={()=>{detail.current?.showModal();detailTitle.current?.focus();}}><Trans>Details</Trans></button>}
          </div>
        </div>
      </div>
    </article>
    <aside className="queue tsugi-desk-glass" aria-labelledby="home-queue-title">
      <div className="queue-head"><h2 id="home-queue-title"><Trans>Up next</Trans></h2>
        {home.length>0&&<span className="count num"><Plural value={itemCount} one="# item" other="# items"/></span>}</div>
      <div className="queue-list" role="group" aria-label={t`Choose an item to feature`}>
        {home.map((entry,index)=>{
          const id=resumeKey(entry.target),active=id===key;
          return <motion.button {...entrance(index,!still)} type="button" className="queue-item" aria-pressed={active} key={id} onClick={()=>setSelected(id)}>
            <span className="thumb" aria-hidden><DeskArt row={entry} art={artFor(entry)} watchArt={watchArt}/></span>
            <span><strong>{entry.title}</strong><small>{resumeMediaLabel(entry)}{entry.subtitle&&<> · {entry.subtitle}</>}{entry.current&&<> · <Trans>Current player</Trans></>}</small></span>
            {active?<FiCheck className="queue-indicator" aria-hidden/>:<FiChevronRight className="queue-indicator" aria-hidden/>}
          </motion.button>;
        })}
        {!home.length&&<p className="queue-empty" role="status">{loading?<Trans>Checking your libraries…</Trans>:<Trans>No recent media yet.</Trans>}</p>}
      </div>
      <div className="queue-footer"><button type="button" className="textbtn" data-surface-finish="glass-pill" onClick={onUpNext}><Trans>Open Up next</Trans><FiArrowRight aria-hidden/></button></div>
    </aside>
    <dialog ref={detail} className="home-detail" aria-labelledby="home-detail-title" onClose={()=>detailsOpener.current?.focus()}>
      {row&&<><div className="sheet-head"><div><span className="kicker">{resumeMediaLabel(row)}</span><h2 id="home-detail-title" ref={detailTitle} tabIndex={-1}>{row.title}</h2></div>
        <form method="dialog"><button type="submit" aria-label={t`Close`}><FiX aria-hidden/></button></form></div>
        <div className="sheet-body">{row.subtitle&&<p>{row.subtitle}</p>}{remaining&&<p>{remaining}</p>}<button type="button" className="primary" onClick={openSelected}><PlayGlyph/>{label}</button></div></>}
    </dialog>
  </section>;
}
