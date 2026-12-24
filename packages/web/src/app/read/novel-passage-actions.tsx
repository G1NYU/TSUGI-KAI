import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react';
import { FiBookmark, FiCopy, FiEdit3, FiMapPin, FiType } from 'react-icons/fi';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { MAX_READING_PASSAGE, type ReadingQuote } from './reading-note-anchor';
import { captureNoteSelection } from './reading-note-dom';
import './novel-passage-actions.css';

type Target = { quote?: ReadingQuote; text: string; top: number; bottom: number; left: number; keyboard: boolean };
type Action = 'highlight' | 'bookmark' | 'resume' | 'note';
const clipboardLimit=24_000;

/** An in-reader shortcut to the existing journal and marks stores. Capture
 * first, so opening the menu/drawer or shifting focus cannot retarget it. */
export function NovelPassageActions({ root, frame, enabled, perform }: {
  root: RefObject<HTMLDivElement | null>;
  frame: RefObject<HTMLDivElement | null>;
  enabled: boolean;
  perform(action: Action, quote: ReadingQuote): string | undefined;
}) {
  const [target, setTarget] = useState<Target>();
  const [notice, setNotice] = useState('');
  const menu = useRef<HTMLDivElement>(null);
  const noticeTimer = useRef<number | undefined>(undefined);

  function announce(message: string) {
    window.clearTimeout(noticeTimer.current);
    setNotice(message);
    noticeTimer.current=window.setTimeout(()=>setNotice(''),3700);
  }
  useEffect(()=>()=>window.clearTimeout(noticeTimer.current),[]);

  useEffect(()=>{
    const scroller = frame.current, body = root.current;
    if (!enabled || !scroller || !body) return;
    const doc = body.ownerDocument;
    function open(keyboard: boolean, point?: { x: number; y: number }) {
      const selection = doc.getSelection();
      if (!selection || selection.isCollapsed || selection.rangeCount !== 1) return false;
      const range = selection.getRangeAt(0);
      if (!body?.contains(range.startContainer) || !body.contains(range.endContainer)) return false;
      const raw = range.toString();
      if (!raw.trim()) return false;
      const quote = raw.length <= MAX_READING_PASSAGE ? captureNoteSelection(body, selection) : undefined;
      const bounds = scroller?.getBoundingClientRect();
      if (!bounds) return false;
      const usePoint = point && point.x>=bounds.left&&point.x<=bounds.right&&point.y>=bounds.top&&point.y<=bounds.bottom;
      const visible = [...range.getClientRects()].filter(rect=>rect.width>0&&rect.bottom>=bounds.top&&rect.top<=bounds.bottom);
      const line = keyboard ? visible[0] : visible.at(-1);
      if (!line && !usePoint) return false;
      const x = usePoint ? point.x : line!.left + Math.min(line!.width, 50);
      const top = usePoint ? point.y : Math.max(bounds.top, line!.top);
      const bottom = usePoint ? point.y : Math.min(bounds.bottom, line!.bottom);
      const selectedText = raw.length <= clipboardLimit ? (selection.toString() || raw) : '';
      setTarget({quote,text:selectedText.length<=clipboardLimit?selectedText:'',left:x,top,bottom,keyboard});
      return true;
    }
    function pointer(event: PointerEvent) {
      if (event.button === 0 && !open(false)) setTarget(undefined);
    }
    function context(event: MouseEvent) {
      if (open(true, { x: event.clientX, y: event.clientY })) { event.preventDefault();event.stopPropagation(); }
    }
    function keyboard(event: globalThis.KeyboardEvent) {
      if (event.key === 'ContextMenu' || (event.shiftKey && event.key === 'F10')) {
        if (open(true)) { event.preventDefault();event.stopPropagation(); }
      } else if (event.key === 'Escape' && menu.current) {
        event.preventDefault();event.stopPropagation();setTarget(undefined);scroller?.focus({preventScroll:true});
      }
    }
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Node) || !menu.current?.contains(event.target)) setTarget(undefined);
    }
    const dismiss = ()=>setTarget(undefined);
    scroller.addEventListener('pointerup',pointer);
    scroller.addEventListener('contextmenu',context);
    doc.addEventListener('pointerdown',outside,true);
    doc.addEventListener('keydown',keyboard,true);
    scroller.addEventListener('scroll',dismiss,{passive:true});
    window.addEventListener('resize',dismiss);
    return ()=>{
      scroller.removeEventListener('pointerup',pointer);scroller.removeEventListener('contextmenu',context);
      doc.removeEventListener('pointerdown',outside,true);doc.removeEventListener('keydown',keyboard,true);
      scroller.removeEventListener('scroll',dismiss);window.removeEventListener('resize',dismiss);
    };
  },[enabled,root,frame]);

  useLayoutEffect(()=>{
    const node=menu.current;
    if(!node||!target||!enabled)return;
    const {width,height}=node.getBoundingClientRect();
    const x=Math.max(8,Math.min(innerWidth-width-8,target.left));
    const below=target.bottom+7;
    const fitsBelow=below+height<=innerHeight-8;
    const y=fitsBelow?below:Math.max(8,target.top-height-7);
    node.dataset.side=fitsBelow?'bottom':'top';
    node.style.left=`${x}px`;node.style.top=`${y}px`;
    if(target.keyboard)node.querySelector<HTMLElement>('[role="menuitem"]:not(:disabled)')?.focus({preventScroll:true});
  },[enabled,target]);

  function moveFocus(event: KeyboardEvent<HTMLDivElement>) {
    const buttons=[...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="menuitem"]:not(:disabled)')];
    if(event.key==='Tab'){setTarget(undefined);return;}
    if(!buttons.length)return;
    const at = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next:number;
    switch(event.key){
      case 'ArrowDown': next=(at+1)%buttons.length;break;
      case 'ArrowUp': next=(at<=0?buttons.length:at)-1;break;
      case 'Home':next=0;break;
      case 'End':next=buttons.length-1;break;
      default:return;
    }
    event.preventDefault();event.stopPropagation();buttons[next]?.focus({preventScroll:true});
  }
  function invoke(action:Action) {
    if(!target?.quote)return;
    const result=perform(action,target.quote);
    setTarget(undefined);
    // Opening a note already moves focus into the modal dialog.
    if(action!=='note')frame.current?.focus({preventScroll:true});
    if(result)announce(result);
  }
  async function copy() {
    if(!target?.text)return;
    try { await navigator.clipboard.writeText(target.text);announce(t`Passage copied.`); }
    catch { announce(t`Could not copy this passage. Try the system copy shortcut.`); }
    setTarget(undefined);frame.current?.focus({preventScroll:true});
  }
  return <>
    {target&&enabled&&<div ref={menu} className="tsugi-card-menu novel-passage-menu" role="menu" aria-label={t`Passage actions`}
      data-ui="novel-passage-actions" data-state="open" onMouseDown={event=>event.preventDefault()} onKeyDown={moveFocus}>
      <p className="tsugi-card-menu-title"><Trans>Selected passage</Trans></p>
      {!target.quote&&<p className="tsugi-card-menu-group"><Trans>Select a shorter passage (up to {MAX_READING_PASSAGE} characters) to save it.</Trans></p>}
      <button type="button" role="menuitem" tabIndex={-1} data-disabled={!target.quote||undefined} disabled={!target.quote} onClick={()=>invoke('highlight')}>
        <FiType className="tsugi-card-menu-icon" aria-hidden/><span><Trans>Highlight passage</Trans></span></button>
      <button type="button" role="menuitem" tabIndex={-1} data-disabled={!target.quote||undefined} disabled={!target.quote} onClick={()=>invoke('bookmark')}>
        <FiBookmark className="tsugi-card-menu-icon" aria-hidden/><span><Trans>Bookmark passage</Trans></span></button>
      <button type="button" role="menuitem" tabIndex={-1} data-disabled={!target.quote||undefined} disabled={!target.quote} onClick={()=>invoke('resume')}>
        <FiMapPin className="tsugi-card-menu-icon" aria-hidden/><span><Trans>Save resume line</Trans></span></button>
      <button type="button" role="menuitem" tabIndex={-1} data-disabled={!target.quote||undefined} disabled={!target.quote} onClick={()=>invoke('note')}>
        <FiEdit3 className="tsugi-card-menu-icon" aria-hidden/><span><Trans>Add note</Trans></span></button>
      <button type="button" role="menuitem" tabIndex={-1} data-disabled={!target.text||undefined} disabled={!target.text} onClick={()=>void copy()}>
        <FiCopy className="tsugi-card-menu-icon" aria-hidden/><span><Trans>Copy text</Trans></span></button>
    </div>}
    {notice&&<p role="status" className="novel-desk-notice novel-passage-notice">{notice}</p>}
  </>;
}
