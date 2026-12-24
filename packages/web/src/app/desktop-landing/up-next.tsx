import React from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { FiArrowUpRight, FiBookOpen, FiCheck, FiClock, FiEye, FiEyeOff, FiPlay, FiRefreshCw, FiX } from 'react-icons/fi';
import { useDesktopArea } from '@/lib/desktop-area';
import { readWatchArtworkCandidates } from '@/lib/hosts/shell/watch-artwork';
import { ResumeProgress } from './home-continue-watching';
import { ResumeFallbackArt } from './resume-fallback-art';
import { resumeKey, type ResumeRow, type ResumeTarget } from '@/lib/up-next';
import { resumeMediaLabel, type useHomeResumeLibrary } from './home-resume-library';
import { navigate, to } from '@/lib/paths';
import './up-next.css';

type Library = ReturnType<typeof useHomeResumeLibrary>;
type Art = ReturnType<Library['artFor']>;
const dateFormatter = new Intl.DateTimeFormat(undefined, {day:'numeric', month:'short', year:'numeric'});

function ResumeThumbnail({kind,art,watchArt=[]}:{kind:ResumeTarget['kind'];art?:Art;watchArt?:string[]}) {
  const [local,setLocal]=React.useState<{cover:Blob;url:string}>();
  const [failed,setFailed]=React.useState<string[]>([]);
  const cover=art?.cover;
  React.useEffect(()=>{
    if(!cover)return;
    const url=URL.createObjectURL(cover);
    setLocal({cover,url});
    return ()=>URL.revokeObjectURL(url);
  },[cover]);
  // Reuse the same safe, exact artwork references Home already has. Thumbnails
  // never look up missing manga, novel, or Watch covers by title or source.
  const candidates=[art?.url,local?.cover===cover?local?.url:undefined,...watchArt];
  const src=candidates.find(url=>url&&!failed.includes(url));
  return <div className="un-thumb" data-media={kind==='watch'?'video':kind==='music'?'music':'read'} aria-hidden="true">
    {src?<img key={src} src={src} alt="" decoding="async" loading="lazy" referrerPolicy="no-referrer" onError={()=>setFailed(items=>[...items,src])}/>:<ResumeFallbackArt kind={kind}/>}
  </div>;
}

function openLabel(row:ResumeRow) {
  if(row.target.kind==='music')return row.current?t`Open player`:t`Play again`;
  if(row.target.kind==='novel'){
    if(row.target.offline)return t`Read offline`;
    if(!row.available)return t`Reconnect source`;
  }
  return t`Resume`;
}

export function UpNext({open,onClose,library}: {open:boolean;onClose:()=>void;library:Library}) {
  const actions=useDesktopArea();
  const dialog=React.useRef<HTMLDialogElement>(null);
  const refreshButton=React.useRef<HTMLButtonElement>(null);
  const {rows,watchRow,watchProfile,canManga,hiddenCount,refresh,hide,resetHidden,booksStatus,mangaStatus,novelsStatus,artFor}=library;
  const current=rows.find(row=>row.current);
  const reading=rows.filter(row=>row.target.kind!=='music');
  const recentMusic=rows.filter(row=>row.target.kind==='music'&&!row.current);
  const watchArt=open&&watchRow&&watchProfile!==undefined?readWatchArtworkCandidates(watchProfile)(watchRow.progress):[];
  const loading=[booksStatus,mangaStatus,novelsStatus].includes('loading');
  const itemCount=rows.length+(watchRow?1:0);
  React.useEffect(() => {
    const node=dialog.current;
    if(open&&node&&!node.open)node.showModal();
    else if(!open&&node?.open)node.close();
    return()=>{if(node?.open)node.close();};
  },[open]);

  function hideRow(row:ResumeRow,button:HTMLButtonElement) {
    // Keep keyboard focus in the dialog when the focused row is removed.
    const buttons=Array.from(dialog.current?.querySelectorAll<HTMLButtonElement>('.un-hide')??[]);
    const index=buttons.indexOf(button);
    const successor=buttons[index+1]??buttons[index-1]??refreshButton.current;
    hide(row);
    requestAnimationFrame(()=>{if(dialog.current?.open&&successor?.isConnected)successor.focus();});
  }
  function resumeRow(row:ResumeRow) {
    const {title,page}=row;
    const label=openLabel(row);
    const area=row.target.kind==='music'?'music':'read';
    const Icon=row.current?FiArrowUpRight:area==='music'?FiPlay:FiBookOpen;
    return <article key={resumeKey(row.target)} className="tsugi-up-next-row" data-current={row.current||undefined}>
      <ResumeThumbnail kind={row.target.kind} art={artFor(row)}/>
      <div className="un-row-copy">
        {row.current&&<small className="un-current-label"><span/><Trans>Current player</Trans></small>}
        <h3 title={title}>{title}</h3>
        <div className="un-row-meta">
          {area!=='music'&&<small className="un-media-type">{resumeMediaLabel(row)}</small>}
          {row.subtitle&&<span className="un-subtitle" title={row.subtitle}>{row.subtitle}</span>}
          {page!==undefined&&<span><Trans>Page {page}</Trans></span>}
          {row.at>0&&<time dateTime={new Date(row.at).toISOString()}>{dateFormatter.format(row.at)}</time>}
        </div>
        {row.progress!==undefined&&<progress max={1} value={row.progress} aria-label={t`Saved progress`}/>}
        {!row.available&&<p className="un-disconnected"><Trans>Original source disconnected</Trans></p>}
      </div>
      <div className="tsugi-up-next-actions">
        <button type="button" className="un-action un-resume" aria-label={label} title={label} disabled={!row.available&&row.target.kind!=='novel'}
          onClick={()=>{onClose();actions?.openResume?.(row.target);}}><Icon aria-hidden/><span>{label}</span></button>
        <button type="button" className="un-action un-icon un-hide" aria-label={t`Hide ${title}`} title={t`Hide ${title}`}
          onClick={event=>hideRow(row,event.currentTarget)}><FiEyeOff aria-hidden/></button>
      </div>
    </article>;
  }
  const watchAction=watchRow?t`Continue watching`:t`Open Movies & TV`;
  const watch=()=> <article className="tsugi-up-next-row">
    <ResumeThumbnail kind="watch" watchArt={watchArt}/>
    <div className="un-row-copy">
      <small className="un-media-type"><Trans>Movies & TV</Trans></small>
      {watchRow?<><h3 title={watchRow.progress.title}>{watchRow.progress.title}</h3><div className="un-watch-progress"><ResumeProgress row={watchRow}/></div></>:
        <><h3><Trans>Streaming workspace</Trans></h3><p className="un-watch-hint"><Trans>Open your last used streaming workspace to find your watch history.</Trans></p></>}
    </div>
    <div className="tsugi-up-next-actions"><button type="button" className="un-action un-resume" aria-label={watchAction} title={watchAction} onClick={()=>{
      onClose();
      if(watchRow&&watchProfile!==undefined&&actions?.openResume){
        const {mediaType,itemId,videoId}=watchRow.progress;
        actions.openResume({kind:'watch',profileId:watchProfile,mediaType,itemId,videoId});
      }
      else if(actions?.openMovies)actions.openMovies();
      else {actions?.openVideo();navigate(to.home);}
    }}><FiPlay aria-hidden/><span>{watchAction}</span></button></div>
  </article>;

  return <dialog ref={dialog} className="tsugi-global-settings tsugi-up-next" data-ui="tsugi-up-next" aria-labelledby="tsugi-up-next-title"
    aria-describedby="tsugi-up-next-desc" onCancel={event=>{event.preventDefault();onClose();}}>
    <header className="un-header">
      <span className="un-header-icon" aria-hidden><FiClock/></span>
      <div className="un-heading"><h2 id="tsugi-up-next-title"><Trans>Up next</Trans></h2><p id="tsugi-up-next-desc"><Trans>Pick up where you left off.</Trans></p></div>
      <button type="button" className="un-action un-icon un-close" aria-label={t`Close`} title={t`Close`} onClick={onClose}><FiX aria-hidden/></button>
    </header>
    <div className="tsugi-up-next-tools">
      <span className="un-count" aria-live="polite"><Plural value={itemCount} one="# item" other="# items"/></span>
      <div className="un-tool-actions">
        {hiddenCount>0&&<button type="button" className="un-action" onClick={resetHidden}><FiEye aria-hidden/><Trans>Show hidden</Trans></button>}
        <button type="button" className="un-action" ref={refreshButton} onClick={refresh}><FiRefreshCw aria-hidden/><Trans>Refresh</Trans></button>
      </div>
    </div>
    <div className="tsugi-up-next-list">
      {open&&<>
        {(loading||booksStatus==='error'||mangaStatus==='error'||novelsStatus==='error')&&<div className="un-notices" role="status">
          {loading&&<p><Trans>Checking your libraries…</Trans></p>}
          {booksStatus==='error'&&<p><Trans>Books could not be loaded. Refresh to try again.</Trans></p>}
          {mangaStatus==='error'&&<p><Trans>Manga history could not be loaded. Refresh to try again.</Trans></p>}
          {novelsStatus==='error'&&<p><Trans>Light Novel shortcuts could not be loaded. Refresh to try again.</Trans></p>}
        </div>}
        {current&&resumeRow(current)}
        {(reading.length>0||watchRow)&&<section className="un-group" aria-labelledby="un-progress-title">
          <h3 id="un-progress-title" className="un-section-title"><Trans>In progress</Trans></h3>
          {watchRow&&watch()}{reading.map(resumeRow)}
        </section>}
        {recentMusic.length>0&&<section className="un-group" aria-labelledby="un-music-title">
          <h3 id="un-music-title" className="un-section-title"><Trans>Recently played</Trans></h3>
          {recentMusic.map(resumeRow)}
        </section>}
        {!rows.length&&!watchRow&&!loading&&<p className="tsugi-up-next-empty"><Trans>Start reading or listening to see your recent items here.</Trans></p>}
        {!watchRow&&watch()}
        {!!actions?.openManga&&!canManga&&<button type="button" className="un-action un-setup" onClick={()=>{onClose();actions.openManga?.();}}>
          <FiBookOpen aria-hidden/><Trans>Set up Manga to continue reading</Trans><FiArrowUpRight aria-hidden/>
        </button>}
      </>}
    </div>
    <footer className="tsugi-up-next-note"><FiCheck aria-hidden/><p><Trans>Progress stays in your libraries. Hiding a shortcut never deletes history or downloads.</Trans></p></footer>
  </dialog>;
}
