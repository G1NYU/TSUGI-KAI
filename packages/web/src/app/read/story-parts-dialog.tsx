import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushList, BrushPlay, BrushSearch } from '@/components/tsugi-icons';
import { matchingStoryUploads, otherStoryQuery } from './story-parts';
import { parseStoryCatalogue, parseStoryPage, type Story } from './story-state';
import { requestStoryCatalogue } from './story-transport';

export function storyClock(seconds: number):string {
  const s=Math.floor(seconds), h=Math.floor(s/3600), m=Math.floor(s%3600/60);
  return (h?h+':'+String(m).padStart(2,'0'):String(m))+':'+String(s%60).padStart(2,'0');
}

export function StoryPartsDialog({story,loaded,onClose,onPlay,onPlayUpload}:{
  story:Story; loaded:readonly Story[]; onClose():void; onPlay(story:Story,atMs:number):void; onPlayUpload(story:Story):void;
}) {
  const dialog=React.useRef<HTMLDialogElement>(null);
  const titleId=React.useId();
  const [detail,setDetail]=React.useState<Story>(story);
  const [remote,setRemote]=React.useState<Story[]>([]);
  const [loading,setLoading]=React.useState<'chapters'|'uploads'|null>(story.chapters?null:'chapters');
  const [chapterFailed,setChapterFailed]=React.useState(false);
  const [searchState,setSearchState]=React.useState<'idle'|'ready'|'error'>('idle');
  const active=React.useRef<AbortController|null>(null);
  React.useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    return ()=>{active.current?.abort();node?.close();};
  },[]);
  React.useEffect(()=>{
    if(story.chapters)return;
    const controller=new AbortController();
    active.current=controller;
    void requestStoryCatalogue(`import:${story.id}`,controller.signal).then(result=>{
      if(controller.signal.aborted)return;
      const rows=parseStoryCatalogue(result);
      if(rows.length!==1||rows[0].id!==story.id)throw Error('wrong-story');
      setDetail(rows[0]);
    }).catch(()=>{if(!controller.signal.aborted)setChapterFailed(true);}).finally(()=>{
      if(active.current===controller){active.current=null;setLoading(null);}
    });
    return ()=>{controller.abort();if(active.current===controller)active.current=null;};
  },[story]);
  const confirmed=detail.channelId?detail:remote.find(row=>row.id===detail.id&&row.channelId)??detail;
  const query=otherStoryQuery(confirmed);
  const related=matchingStoryUploads(confirmed,[...loaded,...remote]);
  const chapters=detail.chapters??story.chapters??[];
  async function searchUploads() {
    if(!query||active.current)return;
    const controller=new AbortController();
    active.current=controller;setLoading('uploads');setSearchState('idle');
    try{
      const data=await requestStoryCatalogue(`search:${query}`,controller.signal);
      if(!controller.signal.aborted){setRemote(parseStoryPage(data,1).rows);setSearchState('ready');}
    }catch{if(!controller.signal.aborted)setSearchState('error');}
    finally{if(active.current===controller){active.current=null;setLoading(null);}}
  }
  function close() {active.current?.abort();onClose();}
  return <dialog ref={dialog} className="tsugi-story-parts-dialog" aria-labelledby={titleId} onCancel={event=>{event.preventDefault();close();}}>
    <header className="tsugi-story-parts-header">
      <div><h2 id={titleId}><BrushList aria-hidden/><Trans>Parts &amp; chapters</Trans></h2><p>{story.title}</p></div>
      <button type="button" className="tsugi-read-action" autoFocus onClick={close}><Trans>Close</Trans></button>
    </header>
    <div className="tsugi-story-parts-body">
      <section aria-label={t`Chapters in this upload`}>
        <h3><Trans>Chapters in this upload</Trans></h3>
        {chapters.length?<ol className="tsugi-story-parts-list">{chapters.map(chapter=><li key={chapter.startMs}>
          <button type="button" onClick={()=>{close();onPlay({...confirmed,chapters},chapter.startMs);}}>
            <time>{storyClock(chapter.startMs/1000)}</time><span>{chapter.title}</span><BrushPlay aria-hidden/>
          </button>
        </li>)}</ol>:<p className="tsugi-story-parts-hint" role={loading==='chapters'?'status':undefined}>
          {loading==='chapters'?<Trans>Checking for YouTube chapters…</Trans>:chapterFailed?
            <Trans>YouTube did not return chapter details for this upload.</Trans>:<Trans>This upload has no listed chapter timestamps.</Trans>}
        </p>}
      </section>
      <section aria-label={t`Uploads with the same title`}>
        <h3><Trans>Uploads with the same title</Trans></h3>
        <p className="tsugi-story-parts-hint"><Trans>Only matches from the same YouTube channel. Unnumbered uploads have no confirmed order.</Trans></p>
        {related.length>1&&<ol className="tsugi-story-parts-list">{related.map(({story:row,part,lastPart})=>{
          const current=row.id===story.id;
          const range=part!==null&&lastPart!==null&&lastPart!==part?t`Parts ${part}–${lastPart}`:part!==null?t`Part ${part}`:t`Unnumbered upload`;
          return <li key={row.id}><button type="button" disabled={current} aria-current={current?'true':undefined}
            onClick={()=>{close();onPlayUpload(row);}}>
            <time dateTime={'PT'+row.duration+'S'}>{storyClock(row.duration)}</time>
            <span>{range}{current&&<> · <Trans>This upload</Trans></>}
              {row.published&&<small>{row.published.replace(/^(\d{4})(\d{2})(\d{2})$/,'$1-$2-$3')}</small>}</span><BrushPlay aria-hidden/>
          </button></li>;
        })}</ol>}
        {searchState==='ready'&&related.length<=1&&<p role="status" className="tsugi-story-parts-hint"><Trans>No other uploads with this title were verified from this channel.</Trans></p>}
        {searchState==='error'&&<p role="alert" className="tsugi-read-error"><Trans>YouTube could not finish the search. Try again.</Trans></p>}
        {query&&<button type="button" className="tsugi-read-action tsugi-story-parts-search" disabled={!!loading} onClick={()=>void searchUploads()}>
          <BrushSearch aria-hidden/>{loading==='uploads'?<Trans>Searching uploads…</Trans>:<Trans>Find other uploads</Trans>}
        </button>}
      </section>
    </div>
  </dialog>;
}
