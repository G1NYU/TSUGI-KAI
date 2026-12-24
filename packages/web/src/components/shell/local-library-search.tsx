import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushSearch, TsugiIcon } from '@/components/tsugi-icons';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { searchLocalLibrary, type LibrarySearchRecord } from '@/lib/local-library-search';
import { readLocalLibrary, type LibrarySnapshot } from '@/lib/local-library-read';
import './local-library-search.css';
import './apple-spotlight.css';

export function LocalLibrarySearch({ initialQuery, initialScope='all', books, readerReady, sourceActions, onClose, onOpen }: {
  initialQuery: string;
  initialScope?: LibrarySearchRecord['target']['kind']|'all';
  books: boolean;
  readerReady: boolean;
  sourceActions?: {id:string;label:string;open():void}[];
  onClose(): void;
  onOpen(record:LibrarySearchRecord, signal:AbortSignal): Promise<boolean>;
}) {
  type Scope = LibrarySearchRecord['target']['kind']|'all';
  const dialog=React.useRef<HTMLDialogElement>(null), input=React.useRef<HTMLInputElement>(null);
  const palette=!!sourceActions?.length;
  function navigates(event:KeyboardEvent){
    if(event.defaultPrevented||event.isComposing||event.altKey||event.ctrlKey||event.metaKey||event.shiftKey)return false;
    if(event.target===input.current)return event.key==='ArrowDown'||event.key==='ArrowUp';
    return event.target instanceof Element&&event.target.matches('[data-library-navigation]')&&['ArrowDown','ArrowUp','Home','End'].includes(event.key);
  }
  const latestNavigate=React.useRef(navigates);latestNavigate.current=navigates;
  React.useEffect(()=>ownDirectionalKeys(event=>!!dialog.current?.open&&event.target instanceof Node&&dialog.current.contains(event.target)&&latestNavigate.current(event),{insideOverlay:true}),[]);
  const title=React.useId();
  const openRequest=React.useRef<AbortController|null>(null);
  const [query,setQuery]=React.useState(initialQuery);
  const [shortcutHint,setShortcutHint]=React.useState('');
  const previewShortcut=(label:string)=>{if(!query.trim())setShortcutHint(label);};
  const prompt=(!query.trim()&&shortcutHint)||t`Title or name`;
  const [snapshot,setSnapshot]=React.useState<LibrarySnapshot|null>(null);
  const [scope,setScope]=React.useState<Scope>(initialScope);
  const [opening,setOpening]=React.useState(false),[error,setError]=React.useState(false);
  React.useEffect(()=>{
    const node=dialog.current;
    const previous=document.activeElement instanceof HTMLElement ? document.activeElement : null;
    node?.showModal();
    input.current?.focus();
    return ()=>{openRequest.current?.abort();node?.close();if(previous?.isConnected && previous.getClientRects().length) previous.focus({preventScroll:true});};
  },[]);
  React.useEffect(()=>{
    const task=new AbortController();
    void readLocalLibrary(task.signal,{books,readerReady}).then(result=>{
      if(!task.signal.aborted)setSnapshot(result);
    },()=>{
      if(!task.signal.aborted)setSnapshot({records:[],incomplete:true});
    });
    return ()=>task.abort();
  },[books,readerReady]);
  const labels={
    all:t`All media`,watch:t`Watch`,manga:t`Manga`,novel:t`Light Novels`,book:t`Books`,playlist:t`Music playlists`,vault:t`Vault downloads`,
  };
  const results=React.useMemo(()=>snapshot?searchLocalLibrary(snapshot.records,query,snapshot.watchProfile,scope==='all'?undefined:scope):[],[snapshot,query,scope]);
  async function open(record:LibrarySearchRecord){
    if(openRequest.current)return;
    const controller=new AbortController();
    openRequest.current=controller;setOpening(true);setError(false);
    try {
      const ok=await onOpen(record,controller.signal);
      if(controller.signal.aborted)return;
      if(ok)onClose();else setError(true);
    } catch { if(!controller.signal.aborted)setError(true); }
    finally {if(openRequest.current===controller){openRequest.current=null;if(!controller.signal.aborted)setOpening(false);}}
  }
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-library-search" data-command-palette={palette||undefined} data-spotlight="" data-spotlight-idle={!query.trim()||undefined} aria-labelledby={title}
    onKeyDown={e=>{
      if(e.key==='Escape'&&!e.nativeEvent.isComposing){e.preventDefault();e.stopPropagation();onClose();return;}
      if(!navigates(e.nativeEvent))return;
      const rows=Array.from(e.currentTarget.querySelectorAll<HTMLButtonElement>('[data-library-navigation]:not(:disabled)'));
      if(!rows.length)return;
      const current=rows.indexOf(e.target as HTMLButtonElement);
      const target=e.key==='Home'?rows[0]:e.key==='End'?rows.at(-1):e.key==='ArrowUp'
        ?current<0?rows.at(-1):current===0?input.current:rows[current-1]
        :rows[Math.min(current+1,rows.length-1)];
      e.preventDefault();e.stopPropagation();target?.focus({preventScroll:true});target?.scrollIntoView({block:'nearest',inline:'nearest'});
    }} onCancel={e=>{e.preventDefault();onClose();}} onClick={e=>{if(e.target===e.currentTarget){const r=e.currentTarget.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)onClose();}}}>
    <div className="tsugi-spotlight-library-head tsugi-spotlight-entry">
    <header className="tsugi-library-search-heading"><div><h2 id={title}><Trans>My Library</Trans></h2>
      <p><Trans>Find saved titles and local downloads without searching providers.</Trans></p></div>
    </header>
    <div className="tsugi-library-search-controls">
      <label className="tsugi-reading-global tsugi-spotlight-field" data-tsugi-search="compact"><BrushSearch aria-hidden/><input ref={input} type="search" maxLength={200} value={query} aria-label={t`Search My Library`}
        placeholder={prompt} onChange={event=>{setQuery(event.target.value);setError(false);}}/>{!query&&<span key={prompt} className="tsugi-spotlight-placeholder" aria-hidden="true">{prompt}</span>}</label>
      <button className="tsugi-library-palette-close tsugi-spotlight-close" type="button" aria-label={t`Close`} aria-keyshortcuts="Escape" onClick={onClose}><TsugiIcon name="close"/></button>
    </div>
    <div className="tsugi-spotlight-library-options">
      <select className="tsugi-menu-select" aria-label={t`Library section`} value={scope} onChange={event=>setScope(event.target.value as Scope)}>
        {(Object.keys(labels) as Scope[]).map(kind=><option key={kind} value={kind}>{labels[kind]}</option>)}
      </select>
    </div>
    </div>
    <div className="tsugi-spotlight-results">
    {!snapshot && <p role="status"><Trans>Loading your saved items…</Trans></p>}
    {snapshot?.incomplete && <p role="status"><Trans>Some local libraries could not be read. Showing the items that are available.</Trans></p>}
    {error && <p role="alert"><Trans>This saved item is no longer available in the active library.</Trans></p>}
    {snapshot && query.trim().length>=2 && !results.length && <p role="status"><Trans>No saved items matched.</Trans></p>}
    {!!results.length&&<ul className="tsugi-library-search-results" aria-label={t`Saved search results`}>
      {results.map(record=><li key={JSON.stringify(record.target)}>
        <button type="button" className="tsugi-read-row tsugi-library-search-result" data-library-navigation="" disabled={opening} onClick={()=>void open(record)}>
          <TsugiIcon name={record.target.kind==='watch'?'video':record.target.kind==='playlist'?'musicLibrary':record.target.kind==='vault'?'vault':'book'}/><span><strong>{record.title}</strong>{record.subtitle&&<small>{record.subtitle}</small>}</span><small>{labels[record.target.kind]}</small><TsugiIcon name="right" className="tsugi-spotlight-result-cue"/>
        </button>
      </li>)}
    </ul>}
    </div>
    <div className="tsugi-library-palette-command">
      {palette&&<div className="tsugi-spotlight-library-actions">
      {sourceActions?.map(sourceAction=><button key={sourceAction.id} type="button" data-library-navigation data-spotlight-shortcut="" className="tsugi-read-row" title={sourceAction.label} disabled={opening} onPointerEnter={()=>previewShortcut(sourceAction.label)} onPointerLeave={()=>setShortcutHint('')} onFocus={()=>previewShortcut(sourceAction.label)} onBlur={()=>setShortcutHint('')} onClick={sourceAction.open}>
        <TsugiIcon name={sourceAction.id==='music'?'music':sourceAction.id==='read'?'book':'video'}/><span>{sourceAction.label}</span><TsugiIcon name="right" className="tsugi-spotlight-result-cue"/>
      </button>)}
      </div>}
      <div className="tsugi-search-palette-keys" aria-hidden="true">
        <span><kbd>↑</kbd><kbd>↓</kbd><Trans>Navigate</Trans></span>
        <span><kbd><Trans>Enter</Trans></kbd><Trans>Open selected</Trans></span>
        <span><kbd><Trans>Esc</Trans></kbd><Trans>Close</Trans></span>
      </div>
    </div>
  </dialog>;
}
