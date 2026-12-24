import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { BrushBookmark, BrushCheck, BrushClose, BrushDownload, BrushFile, BrushRight } from '@/components/tsugi-icons';
import { exportReadingNotes, loadReadingNotes, READING_NOTES_CHANGED, READING_NOTES_KEY, sameNoteScope, saveReadingNotes, type ReadingNote, type ReadingNoteChange, type ReadingNoteScope, type ReadingNoteSnapshot } from './reading-notes';
import { captureNoteSelection, noteTextRange, scrollReaderRange } from './reading-note-dom';
import { readingSectionDigest, resolveReadingQuote, type ReadingQuote } from './reading-note-anchor';
import './reading-notebook.css';

export type EpubNoteSelection={scope:ReadingNoteScope;quote:ReadingQuote;locator:string;sectionTitle:string};
type EpubNotebook={edition:string;capture():Promise<EpubNoteSelection|undefined>;sendHighlights(rows:ReadingNote[]):void;jump(id:string):void;unresolved:ReadonlySet<string>};
export type NovelNotebookActions={open(trigger?:HTMLElement):void;highlight(quote:ReadingQuote):boolean;note(quote:ReadingQuote,trigger?:HTMLElement):void};
type NotebookProps={title:string;section:string}&(
  {root:React.RefObject<HTMLElement|null>;scope:ReadingNoteScope;epub?:never;actionsRef?:React.Ref<NovelNotebookActions>;onPassageJump?(quote:ReadingQuote):void}|
  {epub:EpubNotebook;root?:never;scope?:never;actionsRef?:never;onPassageJump?:never}
);
type Draft={scope:ReadingNoteScope;sectionTitle:string;quote:ReadingQuote;text:string;id?:string;locator?:string};

export function ReadingNotebook({root,scope,title,section,epub,actionsRef,onPassageJump}:NotebookProps){
  const edition=scope?.edition??epub?.edition??'';
  const dialog=React.useRef<HTMLDialogElement>(null);
  const button=React.useRef<HTMLButtonElement>(null);
  const heading=React.useId();
  const context=React.useId();
  const listHeading=React.useRef<HTMLHeadingElement>(null);
  const titleHeading=React.useRef<HTMLHeadingElement>(null);
  const noteInput=React.useRef<HTMLTextAreaElement>(null);
  const cancelRemove=React.useRef<HTMLButtonElement>(null);
  const [snapshot,setSnapshot]=React.useState<ReadingNoteSnapshot|null>(null);
  const [opened,setOpened]=React.useState(false);
  const [draft,setDraft]=React.useState<Draft|null>(null);
  const requestId=React.useRef(0);
  const returnTo=React.useRef<HTMLElement|undefined>(undefined);
  const [confirm,setConfirm]=React.useState<string>();
  const [notice,setNotice]=React.useState('');
  const [feedback,setFeedback]=React.useState('');
  const composing=!!draft;
  React.useLayoutEffect(()=>{
    if(!opened||!dialog.current?.open)return;
    const target=composing?noteInput.current:confirm?cancelRemove.current:listHeading.current??titleHeading.current;
    target?.focus({preventScroll:true});
  },[opened,composing,confirm]);
  function refresh(){
    try{setSnapshot(loadReadingNotes(localStorage));setNotice('');}
    catch{setSnapshot(null);setNotice(t`Could not read local notes. No notes were overwritten.`);}
  }
  React.useEffect(()=>{
    refresh();
    const read=(event:StorageEvent)=>{if(!event.key||event.key===READING_NOTES_KEY)refresh();};
    window.addEventListener('storage',read);
    window.addEventListener(READING_NOTES_CHANGED,refresh);
    return()=>{window.removeEventListener('storage',read);window.removeEventListener(READING_NOTES_CHANGED,refresh);};
  },[]);
  const epubHighlights=epub?.sendHighlights;
  const notes=React.useMemo(()=>snapshot?.notes.filter(note=>scope?sameNoteScope(note.scope,scope):note.scope.kind==='epub'&&note.scope.edition===edition)??[],[snapshot,scope,edition]);
  React.useEffect(()=>{epubHighlights?.(notes);},[epubHighlights,notes]);
  const documentText=root?.current?.textContent;
  const positions=React.useMemo(()=>{
    if(documentText===undefined||documentText===null||!notes.length)return new Map<string,{from:number;to:number}>();
    const digest=readingSectionDigest(documentText);
    return new Map(notes.flatMap(note=>{
      const position=resolveReadingQuote(documentText,note.quote,digest);
      return position.kind==='resolved'?[[note.id,position] as const]:[];
    }));
  },[documentText,notes]);
  React.useEffect(()=>{
    const node=root?.current;
    if(!node||typeof CSS==='undefined'||!CSS.highlights||typeof Highlight==='undefined')return;
    const ranges=[...positions.values()].flatMap(({from,to})=>{const range=noteTextRange(node,from,to);return range?[range]:[];});
    if(!ranges.length)return;
    const highlight=new Highlight(...ranges);
    CSS.highlights.set('tsugi-reading-note',highlight);
    return()=>{if(CSS.highlights.get('tsugi-reading-note')===highlight)CSS.highlights.delete('tsugi-reading-note');};
  },[positions,root]);
  function open(trigger?:HTMLElement){
    if(!dialog.current||dialog.current.open)return;
    returnTo.current=trigger;
    const request=++requestId.current;
    const pending=epub?.capture();
    const node=root?.current;
    const quote=node&&captureNoteSelection(node,window.getSelection());
    setDraft(quote&&scope?{scope,sectionTitle:section,quote,text:''}:null);
    setConfirm(undefined);setFeedback('');setOpened(true);
    dialog.current.showModal();
    void pending?.then(captured=>{
      if(captured&&requestId.current===request&&dialog.current?.open)setDraft({...captured,text:''});
    }).catch(()=>{/* Unavailable selection is the same as no passage selected. */});
  }
  function close(){
    if(!dialog.current?.open)return;
    ++requestId.current;setOpened(false);setDraft(null);setConfirm(undefined);
    dialog.current.close();
    const target=returnTo.current;returnTo.current=undefined;
    requestAnimationFrame(()=>{
      const available=target?.isConnected&&target.getClientRects().length?target:button.current;
      if(available?.getClientRects().length)available.focus({preventScroll:true});
    });
  }
  function change(action:ReadingNoteChange){
    if(!snapshot)return false;
    try{setSnapshot(saveReadingNotes(localStorage,snapshot,action));setNotice('');window.dispatchEvent(new Event(READING_NOTES_CHANGED));return true;}
    catch{
      refresh();setNotice(t`Could not save this note. Review the current notebook before retrying.`);return false;
    }
  }
  function save(){
    if(!draft||!snapshot)return;
    const at=Date.now();
    const operation:ReadingNoteChange=draft.id?{kind:'edit',scope:draft.scope,id:draft.id,text:draft.text,at}:{kind:'add',note:{
      id:crypto.randomUUID().replaceAll('-',''),scope:draft.scope,title:title.slice(0,400),sectionTitle:draft.sectionTitle.slice(0,400),quote:draft.quote,text:draft.text,createdAt:at,updatedAt:at,
      ...(draft.locator?{locator:draft.locator}:{}),
    }};
    if(change(operation)){
      setDraft(null);
      setFeedback(draft.text.trim()?t`Note saved.`:t`Passage highlighted.`);
    }
  }
  React.useImperativeHandle(actionsRef,()=>({
    open,
    note(quote,trigger){
      if(!scope||!dialog.current||dialog.current.open)return;
      ++requestId.current;returnTo.current=trigger;
      setDraft({scope,sectionTitle:section,quote,text:''});setConfirm(undefined);setFeedback('');setOpened(true);
      dialog.current.showModal();
    },
    highlight(quote){
      if(!scope)return false;
      try{
        const latest=loadReadingNotes(localStorage);
        if(latest.notes.some(note=>sameNoteScope(note.scope,scope)&&note.quote.from===quote.from&&note.quote.sectionDigest===quote.sectionDigest&&note.quote.text===quote.text))return true;
        const at=Date.now();
        setSnapshot(saveReadingNotes(localStorage,latest,{kind:'add',note:{id:crypto.randomUUID().replaceAll('-',''),scope,
          title:title.slice(0,400),sectionTitle:section.slice(0,400),quote,text:'',createdAt:at,updatedAt:at}}));
        window.dispatchEvent(new Event(READING_NOTES_CHANGED));return true;
      }catch{return false;}
    },
  }));
  function jump(id:string){
    if(epub){epub.jump(id);close();return;}
    const note=notes.find(row=>row.id===id);
    if(note&&onPassageJump){close();onPassageJump(note.quote);return;}
    const node=root?.current,position=positions.get(id);
    if(!node||!position)return;
    const range=noteTextRange(node,position.from,position.to);
    const block=range?.startContainer.parentElement;
    if(block&&range){
      const frame=node.closest<HTMLElement>('.novel-desk-scroll');
      close();requestAnimationFrame(()=>{if(!frame||!scrollReaderRange(node,range,frame))block.scrollIntoView({block:'center',behavior:'instant'});});
    }
  }
  function download(){
    if(!snapshot)return;
    const url=URL.createObjectURL(new Blob([exportReadingNotes(snapshot,edition)],{type:'application/json'}));
    const link=document.createElement('a');link.href=url;link.download='tsugi-reading-notes.json';link.click();
    window.setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  const visibleSection=draft?.sectionTitle||section;
  const hasContent=snapshot?.notes.some(note=>note.scope.edition===edition);
  return <>
    <button ref={button} type="button" className="tsugi-read-action tsugi-reading-note-button"
      onMouseDown={event=>event.preventDefault()} onClick={event=>open(event.currentTarget)} aria-haspopup="dialog" aria-label={t`Notes`} title={t`Notes`}>
      <BrushBookmark aria-hidden/><span><Trans>Notes</Trans></span>
    </button>
    <dialog ref={dialog} className="tsugi-reading-notebook" aria-labelledby={heading} aria-describedby={context}
      onCancel={event=>{event.preventDefault();close();}}>
      <header className="tsugi-notebook-header">
        <div className="tsugi-notebook-title">
          <span className="tsugi-notebook-mark" aria-hidden><BrushFile/></span>
          <div className="tsugi-notebook-title-copy">
            <h2 id={heading} ref={titleHeading} tabIndex={-1}><Trans>Reading notes</Trans></h2>
            <div className="tsugi-notebook-context" id={context}>
              <span>{title}</span>
              {visibleSection&&visibleSection!==title&&<span>{visibleSection}</span>}
            </div>
          </div>
        </div>
        <button type="button" className="tsugi-notebook-action" onClick={close}><BrushClose aria-hidden/><Trans>Done</Trans></button>
      </header>
      {opened&&<>
        <div className="tsugi-notebook-body">
          {notice&&<p className="tsugi-notebook-message" role="alert">{notice}</p>}
          <span className="tsugi-notebook-status" role="status">{feedback}</span>
          {draft?<form onSubmit={event=>{event.preventDefault();save();}} className="tsugi-reading-note-edit">
            <div>
              <h3 className="tsugi-notebook-kicker"><Trans>Selected passage</Trans></h3>
              <blockquote>{draft.quote.text}</blockquote>
            </div>
            <label>
              <span><Trans>Note (optional)</Trans></span>
              <textarea ref={noteInput} value={draft.text} maxLength={2000}
                onChange={event=>setDraft({...draft,text:event.target.value})}/>
            </label>
            {!draft.id&&<p className="tsugi-notebook-muted"><Trans>Leave the note blank to save just the highlight.</Trans></p>}
            <div className="tsugi-notebook-edit-actions">
              <button type="button" className="tsugi-notebook-action" onClick={()=>setDraft(null)}><Trans>Cancel</Trans></button>
              <button className="tsugi-notebook-action tsugi-notebook-primary" type="submit" disabled={!snapshot}><Trans>Save</Trans></button>
            </div>
          </form>:notes.length?<section className="tsugi-notebook-collection" aria-labelledby={heading+'-saved'}>
            <h3 id={heading+'-saved'} ref={listHeading} tabIndex={-1}><Trans>Notes and highlights</Trans><span data-count-badge="heading">{notes.length}</span></h3>
            <ol>
              {notes.map(note=>{
                const unresolved=epub?epub.unresolved.has(note.id):!positions.has(note.id);
                return <li key={note.id}>
                  <div className="tsugi-notebook-entry-meta">
                    <span className="tsugi-notebook-kicker">{note.text?<Trans>Note</Trans>:<Trans>Highlight</Trans>}</span>
                    {epub&&note.sectionTitle&&<span>{note.sectionTitle}</span>}
                  </div>
                  <blockquote>{note.quote.text}</blockquote>
                  {note.text&&<p className="tsugi-notebook-text">{note.text}</p>}
                  {unresolved&&<p className="tsugi-notebook-muted"><Trans>Passage not found in this chapter.</Trans></p>}
                  <div className="tsugi-reading-note-actions">
                    {confirm===note.id?<div className="tsugi-notebook-confirm" role="group" aria-label={t`Remove this note?`}>
                      <p><Trans>Remove this note?</Trans></p>
                      <button type="button" className="tsugi-notebook-action" ref={cancelRemove} onClick={()=>setConfirm(undefined)}><Trans>Cancel</Trans></button>
                      <button type="button" className="tsugi-notebook-action tsugi-notebook-danger" onClick={()=>{
                        if(change({kind:'remove',id:note.id,scope:note.scope})){setConfirm(undefined);setFeedback(t`Note removed.`);}
                      }}><Trans>Confirm removal</Trans></button>
                    </div>:<>
                      {!unresolved&&<button type="button" className="tsugi-notebook-action tsugi-notebook-jump" onClick={()=>jump(note.id)}>
                        <Trans>Go to passage</Trans><BrushRight aria-hidden/>
                      </button>}
                      <button type="button" className="tsugi-notebook-action" onClick={()=>{
                        ++requestId.current;setConfirm(undefined);setFeedback('');
                        setDraft({scope:note.scope,sectionTitle:note.sectionTitle,quote:note.quote,text:note.text,id:note.id,locator:note.locator});
                      }}><Trans>Edit</Trans></button>
                      <button type="button" className="tsugi-notebook-action" onClick={()=>{setConfirm(note.id);setFeedback('');}}><Trans>Remove</Trans></button>
                    </>}
                  </div>
                </li>;
              })}
            </ol>
          </section>:snapshot?<div className="tsugi-notebook-empty">
            <span className="tsugi-notebook-mark" aria-hidden><BrushBookmark/></span>
            <div>
              <h3><Trans>No notes or highlights yet</Trans></h3>
              <p><Trans>Select text in the chapter, then open Notes to save a highlight or write a note.</Trans></p>
            </div>
          </div>:null}
        </div>
        {hasContent&&<footer className="tsugi-notebook-footer">
          <p><BrushCheck aria-hidden/><Trans>Saved on this device</Trans></p>
          <button type="button" className="tsugi-notebook-action" onClick={download}><BrushDownload aria-hidden/><Trans>Export notes for this title</Trans></button>
        </footer>}
      </>}
    </dialog>
  </>;
}
