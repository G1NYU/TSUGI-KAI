import { NativeSettingsSlider } from '@aiostreams/ui/slider';
import { DetailBackButton } from '@/components/detail-back-button';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { CompactSearch } from '@/components/shell/search-controls';
import { useCallback, useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushLeft, BrushRight, BrushExpand, BrushShrink, BrushList, BrushSliders, BrushClose, BrushBookmark, BrushSearch, BrushBook, BrushFolder, BrushLyrics, BrushPrevious, BrushNext, BrushRefresh, BrushCheck, BrushTrash, BrushFile } from '@/components/tsugi-icons';
import { FiCrosshair, FiChevronsDown } from 'react-icons/fi';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { useMediaPresence } from '@/lib/rich-presence';
import { updateBook, validBookProgress, type BookEntry, type BookPosition } from './book-library';
import { ReadingCat, ReaderCatSetting } from '@/components/reading-cat';
import { ReadingNotebook, type EpubNoteSelection } from './reading-notebook';
import { isReadingQuote, readingSectionDigest } from './reading-note-anchor';
import { loadReadingNotes, type ReadingNote } from './reading-notes';
import { readBookMetadata } from './book-metadata';
import { DeskBookCover, readBookMarks, ReaderShortcutList, updateBookMark, type BookMark } from './book-reader-prototype';
import { useReaderDeskSpeech, ReaderDeskAudioControls, ReaderNarrationFollowButton, ReaderNarrationNotice, ReaderNarrationTransport } from './reader-desk-audio';
import { ReaderDeskPresets } from './reader-desk-presets';
import { ReaderDeskFrame } from './reader-desk';
import './book-reader-prototype.css';

import { BookReaderSettings, type BookReaderSettingsSection } from './book-reader-settings';
import { EPUB_DEFAULTS, PDF_DEFAULTS, normalizeBookReaderPreferences, bookEngineAppearance, clearSpecificBookPreferences, readBookReaderPreferences, readEffectiveBookPreferences, saveBookReaderPreferences, saveSpecificBookPreferences, type BookReaderPreferences } from './book-reader-preferences';

type TocItem = { label: string; target: string; depth: number };
type DeskNavigation = 'contents'|'marks'|'notes'|'search';
type DeskSettings = BookReaderSettingsSection|'controls'|'audio';
type SearchMatch = { target: string; label: string; before: string; match: string; after: string };
const isWide = () => window.matchMedia('(min-width: 881px)').matches;
const validDeskLocator = (value:unknown):value is string => typeof value==='string' && value.length<=4000 && /^epubcfi\([^\x00-\x1f\x7f]+\)$/u.test(value);
function searchMatches(value:unknown): SearchMatch[] {
  return Array.isArray(value)?value.slice(0,40).filter(row=>row && validDeskLocator(row.target) &&
    ['label','before','match','after'].every(key=>typeof row[key]==='string'&&row[key].length<=240)):[];
}
function isolatedOrigin() {
  if (location.origin === 'http://aiostreams.localhost') return 'http://tsugi-books.localhost';
  if (location.hostname === '127.0.0.1' && location.protocol === 'http:') return new URL(location.href.replace('127.0.0.1', 'localhost')).origin;
  return null;
}
function tocItems(input: unknown): TocItem[] {
  return Array.isArray(input) ? input.filter((item): item is TocItem =>
    !!item && typeof item.label === 'string' && item.label.length <= 1000 &&
    typeof item.target === 'string' && item.target.length <= 4000 && Number.isInteger(item.depth) && item.depth >= 0 && item.depth <= 8).slice(0, 500) : [];
}

/** Use the same resolved base colors as the shell, without sending CSS rules or preferences to the ebook origin. */
function readBookAppColors() {
  const style = getComputedStyle(document.documentElement);
  return {
    appBackground: style.getPropertyValue('--tsugi-canvas').trim(),
    appForeground: style.getPropertyValue('--tsugi-ink').trim(),
  };
}

export function BookReader({ entry, file, onClose, onOpenFile, fromNovels = false }: { entry: BookEntry; file: File; onClose: () => void; onOpenFile?: () => void; fromNovels?: boolean }) {
  const origin = isolatedOrigin();
  const frame = useRef<HTMLIFrameElement>(null);
  const reader = useRef<HTMLElement>(null);
  const full = useRef(false);
  const [fullscreen, setFullscreen] = useState(false);
  const sent = useRef(false);
  const writing = useRef<Promise<void>>(Promise.resolve());
  const [appearanceState, setAppearanceState] = useState(() => readEffectiveBookPreferences(entry.id, entry.format));
  const { value: appearance, override: bookOnly } = appearanceState;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [title, setTitle] = useState(entry.title);
  const [fraction, setFraction] = useState(entry.fraction || 0);
  const [toc, setToc] = useState<TocItem[]>([]);
  const [chapter, setChapter] = useState('');
  const [sectionIndex, setSectionIndex] = useState<number|null>(null);
  const speechRequest=useRef<{request:string;section:number|null;prepared:boolean}|null>(null);
  const speechPlayback=useRef('');
  const [speechEmpty,setSpeechEmpty]=useState(false);
  const [noteEdition]=useState(()=>readingSectionDigest(JSON.stringify(['epub',entry.id])));
  const pendingNote=useRef<{request:string;label:string;timer:number;resolve(value?:EpubNoteSelection):void}|undefined>(undefined);
  const [unresolvedNotes,setUnresolvedNotes]=useState<ReadonlySet<string>>(()=>new Set());
  const [navOpen, setNavOpen] = useState(isWide);
  const [settingsOpen, setSettingsOpen] = useState(isWide);
  const [focusMode, setFocusMode] = useState(false);
  const [navTab, setNavTab] = useState<DeskNavigation>(entry.format==='pdf'?'marks':'contents');
  const [settingsTab, setSettingsTab] = useState<DeskSettings>(entry.format==='pdf'?'layout':'type');
  const [embedded, setEmbedded] = useState(entry.cover);
  const [marks, setMarks] = useState(() => readBookMarks(entry));
  const [notebook, setNotebook] = useState<ReadingNote[]>([]);
  const [search, setSearch] = useState('');
  const [results, setResults] = useState<SearchMatch[]>([]);
  const [searched, setSearched] = useState(false);
  const [searchLimited, setSearchLimited] = useState(false);
  const [searchBusy, setSearchBusy] = useState(false);
  const searchRequest = useRef('');
  const searchInput = useRef<HTMLInputElement>(null);
  const seekTimer = useRef<number | undefined>(undefined);
  const [seekPreview, setSeekPreview] = useState<number | null>(null);
  const [readingTime, setReadingTime] = useState<number | null>(null);
  const [autoScrolling, setAutoScrolling] = useState(false);
  const [chapterQuery, setChapterQuery] = useState('');
  const openContents = useRef<HTMLButtonElement>(null);
  const openAppearance = useRef<HTMLButtonElement>(null);
  const panelTitle = useRef<HTMLHeadingElement>(null);
  const chapterList = useRef<HTMLOListElement>(null);
  const lastProgress = useRef({ position: entry.position, fraction: entry.fraction });
  const [pages, setPages] = useState(0);
  const [reflowable, setReflowable] = useState(false);
  const [page, setPage] = useState(typeof entry.position === 'number' ? entry.position : 1);
  const [closing, setClosing] = useState(false);
  const [mascotPage, setMascotPage] = useState<string | null>(null);
  const [completedAt, setCompletedAt] = useState(0);
  const previousProgress = useRef<number | null>(typeof entry.fraction === 'number' ? entry.fraction : null);
  const speech=useReaderDeskSpeech(entry.id+':'+String(sectionIndex),ready&&!closing&&!error&&entry.format==='epub'&&reflowable,noteEdition);
  const percentage = Math.round(fraction * 100);
  const currentChapter = toc.find(item => item.target === chapter);
  const chapterMatch = chapterQuery.trim().toLocaleLowerCase();
  const chapters = toc.filter(item => !chapterMatch || item.label.toLocaleLowerCase().includes(chapterMatch));
  const dismissNavigation = useCallback(() => { setNavOpen(false); openContents.current?.focus(); }, []);
  const dismissSettings = useCallback(() => { setSettingsOpen(false); openAppearance.current?.focus(); }, []);
  const dismissPanels = useCallback(() => {
    if(focusMode) setFocusMode(false);
    else if(settingsOpen) dismissSettings();
    else if(navOpen) dismissNavigation();
  },[settingsOpen,navOpen,focusMode,dismissSettings,dismissNavigation]);
  const toggleNavigation = useCallback((tab?:DeskNavigation) => {
    if (tab) { setNavTab(tab); setNavOpen(true); setFocusMode(false); }
    else setNavOpen(value => !value);
    if(!isWide()) setSettingsOpen(false);
  },[]);
  const toggleSettings = useCallback(() => {
    setFocusMode(false);
    setSettingsOpen(value => !value);
    if(!isWide()) setNavOpen(false);
  },[]);
  useEffect(() => {
    if(!navOpen || focusMode) return;
    if(navTab==='search') searchInput.current?.focus();
    if(navTab==='contents'){
      const list=chapterList.current, active=list?.querySelector<HTMLButtonElement>('[aria-current="location"]');
      if(list&&active&&list.scrollHeight>list.clientHeight) list.scrollTop += active.getBoundingClientRect().top-list.getBoundingClientRect().top-list.clientHeight/3;
    }
  },[navTab,navOpen,focusMode]);
  useEffect(() => {
    if(navTab!=='notes') return;
    try{setNotebook(loadReadingNotes(localStorage).notes.filter(note=>note.scope.edition===noteEdition));}catch{setNotebook([]);}
  },[navTab,noteEdition]);
  useEffect(() => {
    const viewport=window.matchMedia('(min-width: 881px)');
    const onResize=()=>{ if(!viewport.matches) setNavOpen(false); };
    viewport.addEventListener('change',onResize);
    return ()=>viewport.removeEventListener('change',onResize);
  },[]);
  useMediaPresence(ready && !error && !closing ? { media: 'books', title,
    subtitle: entry.format === 'pdf' && pages > 0 ? t`Reading · Page ${page} / ${pages}` : t`Reading · ${percentage}%`,
    imdb: null, position: 0, duration: null, paused: false, browsing: false,
  } : null);
  const send = useCallback((type: string, data: Record<string, unknown> = {}) => {
    if (origin) frame.current?.contentWindow?.postMessage({ channel: 'tsugi-ebook', type, ...data }, origin);
  }, [origin]);
  const requestRead = useCallback(() => {
    if(!speech.available||speechRequest.current||entry.format!=='epub'||!ready||!reflowable)return;
    const request=crypto.randomUUID().replaceAll('-','');
    send('desk-scroll-stop');
    const prepared=true; // Both engines request the full section, not the short preview window.
    speechRequest.current={request,section:sectionIndex,prepared};
    speechPlayback.current='';
    setSpeechEmpty(false);send('desk-speech-text',{request,prepared,follow:speech.followEnabled});
  },[speech.available,speech.followEnabled,entry.format,ready,reflowable,sectionIndex,send]);
  const toggleSpeech=useCallback(() => {
    if(speech.speaking){speech.togglePaused();return;}
    requestRead();
  },[speech.speaking,speech.togglePaused,requestRead]);
  const resumeNarrationFollow=useCallback(()=>{
    if(speechPlayback.current)send('desk-speech-resume-follow',{request:speechPlayback.current});
    speech.resumeFollow();
  },[send,speech.resumeFollow]);
  useEffect(()=>{
    // The isolated engine only repositions within the actively spoken section.
    if(speechPlayback.current)send('desk-speech-progress',{request:speechPlayback.current,
      active:speech.speaking,index:speech.passage?.index??null,offset:speech.passage?.offset,enabled:speech.followEnabled,follow:!speech.paused&&speech.followEnabled&&!speech.followSuspended});
  },[speech.speaking,speech.paused,speech.passage,speech.followEnabled,speech.followSuspended,send]);
  useEffect(()=>{speechRequest.current=null;speechPlayback.current='';send('desk-speech-clear');},[sectionIndex,send]);
  useEffect(()=>{
    const stop=()=>send('desk-scroll-stop');
    const onVisibility=()=>{if(document.hidden)stop();};
    const blur=()=>window.setTimeout(()=>{if(!document.hasFocus())stop();},0);
    document.addEventListener('visibilitychange',onVisibility);
    window.addEventListener('pagehide',stop);
    window.addEventListener('blur',blur);
    return ()=>{document.removeEventListener('visibilitychange',onVisibility);window.removeEventListener('pagehide',stop);window.removeEventListener('blur',blur);};
  },[send]);
  const publishNoteHighlights=useCallback((rows:ReadingNote[])=>{
    setNotebook(rows);
    send('notes-highlights',{rows:rows.flatMap(({id,locator,quote})=>locator?[{id,locator,quote}]:[])});
  },[send]);
  const jumpToNote=useCallback((id:string)=>send('notes-jump',{id}),[send]);
  const captureNote=useCallback(()=>new Promise<EpubNoteSelection|undefined>(resolve=>{
    const previous=pendingNote.current;
    if(previous){window.clearTimeout(previous.timer);previous.resolve();}
    const request=crypto.randomUUID().replaceAll('-','');
    const timer=window.setTimeout(()=>{if(pendingNote.current?.request===request){pendingNote.current=undefined;resolve(undefined);}},900);
    pendingNote.current={request,label:currentChapter?.label??'',timer,resolve};
    send('notes-capture',{request});
  }),[send,currentChapter?.label]);
  useEffect(()=>()=>{
    const request=pendingNote.current;
    if(request){pendingNote.current=undefined;window.clearTimeout(request.timer);request.resolve();}
  },[]);
  const exitFullscreen = useCallback(() => {
    if (!full.current) return;
    full.current = false; setFullscreen(false);
    const bridge = appBridge();
    if (bridge) bridge.send({ type: 'fullscreen', value: false });
    else if (document.fullscreenElement === reader.current) void document.exitFullscreen().catch(() => {});
  }, []);
  const toggleFullscreen = useCallback(async () => {
    if (full.current) { exitFullscreen(); return; }
    const node = reader.current;
    if (!node) return;
    try {
      const bridge = appBridge();
      if (bridge) bridge.send({ type: 'fullscreen', value: true });
      else if (node.requestFullscreen) await node.requestFullscreen();
      else return;
      full.current = true; setFullscreen(true);
    } catch { /* Denied fullscreen leaves the book and progress untouched. */ }
  }, [exitFullscreen]);
  useEffect(() => {
    const node = reader.current;
    const sync = () => { if (!appBridge() && full.current && document.fullscreenElement !== node) { full.current = false; setFullscreen(false); } };
    const stop = appBridge()?.subscribe(message => {
      if (message.type === 'fullscreen' && !message.value && full.current) { full.current = false; setFullscreen(false); }
    });
    document.addEventListener('fullscreenchange', sync);
    return () => {
      stop?.(); document.removeEventListener('fullscreenchange', sync);
      if (full.current) {
        full.current = false;
        const bridge = appBridge();
        if (bridge) bridge.send({ type: 'fullscreen', value: false });
        else if (document.fullscreenElement === node) void document.exitFullscreen().catch(() => {});
      }
    };
  }, []);
  const toggleBookmark = useCallback(() => {
    const saved=lastProgress.current;
    const valid=validBookProgress(entry.format,saved.position,saved.fraction);
    if(!valid) return;
    setMarks(updateBookMark(entry,{...valid,chapter:currentChapter?.label??'',createdAt:Date.now()}));
  },[entry,currentChapter?.label]);
  const shortcut = useCallback((key:string) => {
    if(!ready||closing||error)return false;
    switch(key){
      case 'c': if(entry.format==='epub'&&!toc.length)return false;toggleNavigation(entry.format==='pdf'?'marks':'contents');return true;
      case 'chapter-next':
      case 'chapter-previous': {
        if(!isWide()&&!focusMode&&(navOpen||settingsOpen))return false;
        const index=toc.findIndex(item=>item.target===chapter);
        const item=toc[index+(key==='chapter-next'?1:-1)];
        if(!item)return false;
        send('go',{target:item.target});
        return true;
      }
      case 'b': toggleBookmark();return true;
      case 'f': setFocusMode(value=>!value);return true;
      case 's': toggleSettings();return true;
      case 't': if(entry.format==='epub'&&reflowable&&speech.available){toggleSpeech();return true;}return false;
      case 'search': if(entry.format==='epub'&&reflowable){toggleNavigation('search');return true;}return false;
      case 'open': if(onOpenFile){onOpenFile();return true;}return false;
      default:return false;
    }
  },[ready,closing,error,entry.format,toc,chapter,focusMode,navOpen,settingsOpen,send,toggleNavigation,toggleBookmark,toggleSettings,reflowable,onOpenFile,speech.available,toggleSpeech]);
  useEffect(() => {
    const keydown=(event: KeyboardEvent)=>{
      if(event.defaultPrevented||event.isComposing||event.altKey)return;
      if(document.querySelector('dialog[open]'))return;
      if(event.ctrlKey||event.metaKey){
        if(!event.shiftKey&&!event.repeat && shortcut(({f:'search',o:'open'} as Record<string,string>)[event.key.toLowerCase()]??''))event.preventDefault();
        return;
      }
      if(event.key==='Escape'){
        if(settingsOpen||navOpen||focusMode){event.preventDefault();dismissPanels();return;}
        if(full.current){event.preventDefault();exitFullscreen();return;}
      }
      if(event.target instanceof Element && event.target.closest('input,textarea,select,button,[contenteditable]:not([contenteditable="false"]),[role="textbox"]'))return;
      const key=event.key.toLowerCase();
      if(event.shiftKey){
        if(!event.repeat&&(key==='j'||key==='k')&&shortcut(key==='j'?'chapter-next':'chapter-previous'))event.preventDefault();
        return;
      }
      if(!event.repeat&&shortcut(key)){event.preventDefault();return;}
      if(!ready||closing||error||(!isWide()&&!focusMode&&(navOpen||settingsOpen)))return;
      const direction=({ArrowLeft:'left',ArrowRight:'right',PageUp:'prev',PageDown:'next',j:'next',k:'prev'} as Record<string,string>)[event.key];
      if(direction){event.preventDefault();send(direction);}
    };
    window.addEventListener('keydown',keydown);
    return ()=>window.removeEventListener('keydown',keydown);
  },[ready,closing,error,send,exitFullscreen,navOpen,settingsOpen,focusMode,dismissPanels,shortcut]);
  useEffect(()=>()=>{window.clearTimeout(seekTimer.current);},[]);
  const persist = useCallback((patch: Parameters<typeof updateBook>[1], onSaved?: () => void) => {
    writing.current = writing.current.catch(() => {}).then(async () => { await updateBook(entry.id, patch); onSaved?.(); }).catch(() => {
      setError(t`Could not save local reading progress.`);
    });
  }, [entry.id]);
  const init = useCallback(() => {
    if (sent.current) return;
    sent.current = true;
    send('open', { file, position: entry.position, hasCover: !!entry.cover, ...bookEngineAppearance(entry.format, appearance), ...readBookAppColors() });
  }, [file, entry.position, entry.cover, entry.format, appearance, send]);
  useEffect(() => {
    let previous = '';
    const observer = new MutationObserver(() => {
      if (!sent.current) return;
      const colors = readBookAppColors();
      const signature = JSON.stringify(colors);
      if (signature === previous) return;
      previous = signature;
      send('app-colors', colors);
    });
    observer.observe(document.documentElement, { attributes:true, attributeFilter:['style','data-tsugi-theme'] });
    return () => observer.disconnect();
  }, [send]);
  useEffect(() => {
    if (!origin) return;
    const receive = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== frame.current?.contentWindow || event.data?.channel !== 'tsugi-ebook') return;
      const message = event.data;
      if (message.type === 'ready') init();
      if(message.type==='desk-shortcut'&&typeof message.key==='string')shortcut(message.key);
      if (message.type === 'exit-fullscreen') { if (settingsOpen||navOpen||focusMode) dismissPanels(); else exitFullscreen(); }
      if(message.type==='desk-scroll-state'&&typeof message.playing==='boolean')setAutoScrolling(message.playing);
      if(message.type==='desk-search-result'&&message.request===searchRequest.current){
        setResults(searchMatches(message.rows));setSearchBusy(false);setSearchLimited(message.limited===true);
      }
      if(message.type==='desk-speech-follow-paused'&&
        (message.request===speechPlayback.current||message.request===speechRequest.current?.request))speech.suspendFollow();
      if(message.type==='desk-speech-excerpt'){
        const pending=speechRequest.current;
        if(!pending||pending.request!==message.request)return;
        speechRequest.current=null;
        if(pending.section!==sectionIndex||message.section!==sectionIndex||!Array.isArray(message.paragraphs)||
          message.paragraphs.length>(pending.prepared?2000:60)||
          message.paragraphs.some((text:unknown)=>typeof text!=='string'||text.length>(pending.prepared?24000:2500))||
          message.paragraphs.join('').length>(pending.prepared?48000:24000))return;
        if(pending.prepared&&message.limited===true){speech.reportPreparationLimit();return;}
        if(!message.paragraphs.length){setSpeechEmpty(true);return;}
        const startOffset=Number.isSafeInteger(message.startOffset)&&message.startOffset>=0&&message.startOffset<message.paragraphs[0].length?message.startOffset:0;
        speechPlayback.current=message.request;speech.start(message.paragraphs,0,startOffset);
      }
      if (message.type === 'error') setError(t`This ebook could not be opened or rendered.`);
      if (message.type === 'opened' && message.format === entry.format) {
        setReady(true);
        if(entry.format==='epub'&&message.reflowable!==true)setSettingsTab('layout');
        if (typeof message.title === 'string' && message.title.length <= 1000) {
          setTitle(message.title); persist({ title: message.title });
        }
        setToc(tocItems(message.toc));
        setReflowable(message.reflowable === true);
        if (typeof message.pages === 'number' && Number.isSafeInteger(message.pages) && message.pages > 0 && message.pages <= 20000) setPages(message.pages);
      }
      if (entry.format==='epub' && message.type==='notes-selection') {
        const waiting=pendingNote.current;
        if(!waiting||message.request!==waiting.request)return;
        pendingNote.current=undefined;window.clearTimeout(waiting.timer);
        const value=message.value;
        if(value&&typeof value==='object'&&Object.keys(value).length===3&&typeof value.locator==='string'&&value.locator.length<=4000&&
          /^epubcfi\([^\x00-\x1f\x7f]+\)$/u.test(value.locator)&&Number.isSafeInteger(value.index)&&value.index>=0&&value.index<5000&&isReadingQuote(value.quote)){
          waiting.resolve({scope:{kind:'epub',edition:noteEdition,section:readingSectionDigest(JSON.stringify([noteEdition,value.index]))},
            quote:value.quote,locator:value.locator,sectionTitle:waiting.label});
        }else waiting.resolve();
        return;
      }
      if(entry.format==='epub'&&message.type==='notes-availability'&&Array.isArray(message.rows)&&message.rows.length<=600){
        const rows=message.rows as {id:unknown;resolved:unknown}[];
        if(!rows.every(row=>row&&typeof row.id==='string'&&/^[a-f0-9]{32}$/u.test(row.id)&&typeof row.resolved==='boolean'))return;
        setUnresolvedNotes(previous=>{
          const next=new Set(previous);
          for(const row of rows){const id=row.id as string;if(row.resolved)next.delete(id);else next.add(id);}
          return next.size===previous.size&&[...next].every(id=>previous.has(id))?previous:next;
        });
        return;
      }
      if(message.type==='cover'&&message.cover instanceof Blob && message.cover.type==='image/png'&&message.cover.size<=512*1024)
        persist({ cover:message.cover },()=>setEmbedded(message.cover));
      if (message.type === 'progress') {
        const progress = validBookProgress(entry.format, message.position, message.fraction);
        if (!progress) return;
        if (entry.format === 'epub') {
          setChapter(typeof message.chapter === 'string' && message.chapter.length <= 4000 ? message.chapter : '');
          if(Number.isInteger(message.section)&&message.section>=0&&message.section<5000)setSectionIndex(message.section);
          if(typeof message.minutes==='number'&&Number.isFinite(message.minutes)&&message.minutes>=0&&message.minutes<=20000)setReadingTime(Math.ceil(message.minutes));
        }
        if (lastProgress.current?.position === progress.position && lastProgress.current.fraction === progress.fraction) return;
        lastProgress.current = progress;
        setFraction(progress.fraction);
        if (typeof progress.position === 'number') setPage(progress.position);
        const finished = previousProgress.current !== null && previousProgress.current < 1 && progress.fraction === 1;
        previousProgress.current = progress.fraction;
        setMascotPage(String(progress.position));
        persist(progress, finished ? () => setCompletedAt(Date.now()) : undefined);
      }
    };
    window.addEventListener('message', receive);
    return () => window.removeEventListener('message', receive);
  }, [entry.format, init, origin, persist, exitFullscreen, settingsOpen, navOpen, focusMode, dismissPanels, shortcut, noteEdition, sectionIndex, speech.start, speech.reportPreparationLimit, speech.suspendFollow]);
  useEffect(() => {
    if (ready || error || !origin) return;
    const timer = window.setTimeout(() => setError(t`The isolated ebook engine did not respond.`), 30000);
    return () => window.clearTimeout(timer);
  }, [ready, error, origin]);
  function change(next: BookReaderPreferences) {
    if (bookOnly) saveSpecificBookPreferences(entry.id, entry.format, next);
    else saveBookReaderPreferences(next);
    setAppearanceState({ value: next, override: bookOnly });
    send('appearance', bookEngineAppearance(entry.format, next));
  }
  function setBookOnly(next: boolean) {
    if (next === bookOnly) return;
    if (next) {
      saveSpecificBookPreferences(entry.id, entry.format, appearance);
      setAppearanceState({ value: appearance, override: true });
    } else {
      clearSpecificBookPreferences(entry.id);
      const defaults = readBookReaderPreferences();
      setAppearanceState({ value: defaults, override: false });
      send('appearance', bookEngineAppearance(entry.format, defaults));
    }
  }
  async function close() {
    setClosing(true);
    exitFullscreen();
    await writing.current;
    onClose();
  }
  function jump(target: BookPosition) {
    send('go',{target});
    if(!isWide()) dismissNavigation();
  }
  function searchBook() {
    const query=search.trim();
    if(query.length<2) return;
    const request=crypto.randomUUID().replaceAll('-','');
    searchRequest.current=request;
    setSearchBusy(true);setSearched(true);setSearchLimited(false);setResults([]);
    send('desk-search',{query,request});
  }
  function clearSearch(query:string) {
    setSearch(query);
    if(!searched&&!searchBusy)return;
    searchRequest.current='';
    send('desk-search-cancel');
    setSearchBusy(false);setSearchLimited(false);setSearched(false);setResults([]);
  }
  function seek(value:number) {
    setSeekPreview(value);
    window.clearTimeout(seekTimer.current);
    seekTimer.current=window.setTimeout(()=>{
      if(entry.format==='epub')send('desk-seek',{fraction:value/1000});
      else if(pages>0)send('go',{target:Math.max(1,Math.min(pages,Math.ceil(value*pages/1000)))});
      setSeekPreview(null);
    },180);
  }
  const format=entry.format.toUpperCase();
  const chapterPosition=toc.findIndex(row=>row.target===chapter);
  const previousChapter=chapterPosition>0?toc[chapterPosition-1]:undefined;
  const nextChapter=chapterPosition<toc.length-1?toc[Math.max(0,chapterPosition+1)]:undefined;
  const outlineVisible=entry.format==='epub'&&toc.length>0;
  const canAnnotate=entry.format==='epub'&&ready&&reflowable&&!closing;
  const marked=marks.some(row=>row.position===lastProgress.current.position);
  const volume=entry.format==='pdf'&&pages>0?t`Page ${page} of ${pages}`:currentChapter?.label??t`Local ebook`;
  const headerTitle=readBookMetadata(entry.metadata)?.title??title;
  const authors=readBookMetadata(entry.metadata)?.authors.join(', ');
  const sizeKb=Math.max(1,Math.round(entry.size/1024));
  const sizeMb=(entry.size/(1024*1024)).toFixed(1);
  const seekPercent=Math.round((seekPreview??fraction*1000)/10);
  const detailsDialog=useRef<HTMLDialogElement>(null);
  const navButtons: { key: DeskNavigation; label: string; Icon: typeof BrushBook; show: boolean }[]=[
    {key:'contents',label:t`Chapters`,Icon:BrushList,show:outlineVisible},
    {key:'marks',label:t`Marks`,Icon:BrushBookmark,show:true},
    {key:'notes',label:t`Annotations`,Icon:BrushLyrics,show:canAnnotate},
    {key:'search',label:t`Search`,Icon:BrushSearch,show:canAnnotate},
  ];
  const settingButtons: { key: DeskSettings; label: string; show: boolean }[]=[
    {key:'type',label:t`Type`,show:canAnnotate},{key:'layout',label:t`Layout`,show:true},
    {key:'controls',label:t`Controls`,show:true},{key:'audio',label:t`Audio`,show:canAnnotate},{key:'presets',label:t`Presets`,show:true},
  ];
  function reset() {
    if(bookOnly){setBookOnly(false);return;}
    if(entry.format==='epub'&&reflowable)change({...appearance,epub:{...EPUB_DEFAULTS}});
    if(entry.format==='pdf')change({...appearance,pdf:{...PDF_DEFAULTS}});
  }
  function toggleAutoScroll() {
    if(!canAnnotate)return;
    if(autoScrolling){send('desk-scroll-stop');return;}
    if(appearance.epub.flow!=='scrolled'){
      change({...appearance,epub:{...appearance.epub,flow:'scrolled'}});
      return;
    }
    speechRequest.current=null;speech.stop();
    send('desk-scroll-start',{speed:appearance.epub.scrollSpeed});
  }
  const focusLabel=focusMode?t`Exit focus mode`:t`Focus mode`;
  return <section ref={reader} className="tsugi-book-reader yomi-book-reader rd-book-host" data-ui="tsugi-book-reader" data-fullscreen={fullscreen} tabIndex={-1}>
    <ReaderDeskFrame title={headerTitle} subtitle={volume+' · '+format} navOpen={navOpen} settingsOpen={settingsOpen} focusMode={focusMode}
      onDismissPanels={dismissPanels}
      topStart={<>
        <DetailBackButton className="rd-icon-button" label={fromNovels?t`Back to Light Novels`:t`Back to books`} disabled={closing} onClick={()=>void close()}/>
        {(outlineVisible||entry.format==='pdf')&&<button type="button" ref={openContents} className="rd-icon-button" aria-label={outlineVisible?t`Contents`:t`Reading navigation`} title={outlineVisible?t`Contents`:t`Reading navigation`} aria-expanded={navOpen&&!focusMode}
          onClick={()=>toggleNavigation()}><BrushList aria-hidden/></button>}
      </>}
      topActions={<div className="tsugi-book-tools rd-book-toolbar-actions">
        {onOpenFile&&<button type="button" className="rd-outline rd-book-open-file tsugi-file-action" aria-label={t`Open file`} title={t`Open file`} disabled={closing} onClick={onOpenFile}><BrushFolder aria-hidden/><span><Trans>Open file</Trans></span></button>}
        {canAnnotate&&<button type="button" className="rd-icon-button rd-book-desktop-action" aria-label={t`Search this book`} title={t`Search this book`} onClick={()=>toggleNavigation('search')}><BrushSearch aria-hidden/></button>}
        <button type="button" className="rd-icon-button" aria-label={t`Bookmark current position`} aria-pressed={marked} title={t`Bookmark current position`} disabled={!ready||closing}
          onClick={toggleBookmark}><BrushBookmark aria-hidden/></button>
        {canAnnotate&&speech.available&&<ReaderNarrationTransport speech={speech} className="rd-book-desktop-action rd-narration-top" onClick={toggleSpeech} shortcut/>}
        <button type="button" className="rd-icon-button rd-book-focus-toggle" aria-label={focusLabel} aria-pressed={focusMode} title={focusLabel} onClick={()=>setFocusMode(value=>!value)}><FiCrosshair aria-hidden/></button>
        <button type="button" className="rd-icon-button rd-book-desktop-action" aria-label={fullscreen?t`Exit fullscreen`:t`Fullscreen`} title={fullscreen?t`Exit fullscreen`:t`Fullscreen`} aria-pressed={fullscreen} disabled={closing}
          onClick={()=>void toggleFullscreen()}>{fullscreen?<BrushShrink aria-hidden/>:<BrushExpand aria-hidden/>}</button>
        <button type="button" ref={openAppearance} className="rd-icon-button" aria-label={t`Reading settings`} title={t`Reading settings`} aria-expanded={settingsOpen&&!focusMode} disabled={!ready||closing}
          onClick={toggleSettings}><BrushSliders aria-hidden/></button>
      </div>}
      navigation={<>
        <div className="rd-side-top">
          <div className="rd-book">
            <DeskBookCover title={headerTitle} entry={entry} embedded={embedded}/>
            <div className="rd-book-meta"><h2>{headerTitle}</h2>{authors&&<p>{authors}</p>}<span className="rd-tag">{format}</span></div>
            <button type="button" className="rd-icon-button rd-book-nav-dismiss" aria-label={t`Close navigation`} onClick={dismissNavigation}><BrushClose aria-hidden/></button>
          </div>
          <div className="rd-book-progress"><div className="rd-track" aria-hidden="true"><span style={{width:percentage+'%'}}/></div><span><Trans>{percentage}% read</Trans></span></div>
        </div>
        <nav className="rd-side-tabs" aria-label={t`Navigation sections`}>
          {navButtons.filter(item=>item.show).map(({key,label,Icon})=><button key={key} type="button" aria-pressed={navTab===key} onClick={()=>setNavTab(key)}><Icon aria-hidden/>{label}</button>)}
        </nav>
        <div className="rd-side-content">
          {navTab==='contents'&&<>
            <div className="rd-side-heading"><Trans>Table of contents</Trans><span>{toc.length||null}</span></div>
            {outlineVisible&&<CompactSearch className="rd-book-filter" fieldClass="w-full" type="search" maxLength={150} aria-label={t`Find a chapter`} placeholder={t`Find a chapter`} value={chapterQuery} onChange={event=>setChapterQuery(event.target.value)}/>}
            {chapters.length>0?<ol ref={chapterList} className="rd-chapter-list">
              {chapters.map((item,i)=><li key={i}><button type="button" className="rd-chapter-row" aria-current={item.target===chapter?'location':undefined} style={{paddingInlineStart:8+Math.min(item.depth,3)*9}} onClick={()=>jump(item.target)}>
                <span aria-hidden="true" className="rd-chapter-no">{String(toc.indexOf(item)+1).padStart(2,'0')}</span><span className="rd-chapter-label"><strong>{item.label}</strong></span></button></li>)}
            </ol>:<p className="rd-book-empty">{ready?<Trans>No matching chapters</Trans>:<Trans>Opening local book…</Trans>}</p>}
          </>}
          {navTab==='marks'&&<>
            <div className="rd-side-heading"><Trans>Saved positions</Trans><span data-count-badge="compact">{marks.length}</span></div>
            {marks.length===0?<p className="rd-book-empty"><Trans>Use the bookmark button to save your current position.</Trans></p>
              :<ul className="rd-chapter-list">{[...marks].reverse().map(mark=>{const position=mark.position;return <li className="rd-book-list-action" key={position}>
                <button type="button" className="rd-chapter-row" onClick={()=>jump(mark.position)}><BrushBookmark aria-hidden/><span className="rd-chapter-label"><strong>{typeof position==='number'?t`Page ${position}`:mark.chapter||t`Saved position`}</strong><small>{Math.round(mark.fraction*100)}%</small></span></button>
                <button type="button" className="rd-icon-button" aria-label={t`Remove bookmark`} onClick={()=>setMarks(updateBookMark(entry,mark,true))}><BrushTrash aria-hidden/></button>
              </li>;})}</ul>}
          </>}
          {navTab==='notes'&&canAnnotate&&<>
            <div className="rd-side-heading"><Trans>Notes and highlights</Trans><span data-count-badge="compact">{notebook.length}</span></div>
            {notebook.length>0?<ul className="rd-chapter-list">{notebook.map(note=><li key={note.id}>
              <button type="button" className="rd-chapter-row" disabled={unresolvedNotes.has(note.id)} onClick={()=>{jumpToNote(note.id);if(!isWide())dismissNavigation();}}><span className="rd-chapter-label"><strong>{note.text||note.quote.text}</strong><small>{note.sectionTitle}</small></span></button>
            </li>)}</ul>:<p className="rd-book-empty"><Trans>Select text, then open Notes to save a highlight or write a note.</Trans></p>}
          </>}
          {navTab==='search'&&canAnnotate&&<>
            <form className="rd-book-search-form" data-tsugi-search="compact" data-search-inline-action onSubmit={event=>{event.preventDefault();searchBook();}}>
              <BrushSearch aria-hidden/>
              <input ref={searchInput} className="rd-book-filter" type="search" aria-label={t`Search book text`} placeholder={t`Find a passage`} maxLength={120} value={search} onChange={event=>clearSearch(event.target.value)}/>
              <button type="submit" className="rd-icon-button" aria-label={t`Search passages`} disabled={search.trim().length<2}><BrushSearch aria-hidden/></button>
            </form>
            {searchBusy?<p role="status" className="rd-book-empty"><Trans>Searching this book…</Trans></p>:searched&&!results.length?<p role="status" className="rd-book-empty"><Trans>No matching passages.</Trans></p>:null}
            {results.length>0&&<ol className="rd-chapter-list">
              {results.map((result,i)=><li key={i}><button type="button" className="rd-chapter-row" onClick={()=>jump(result.target)}><span className="rd-chapter-label"><small>{result.label}</small><strong>{result.before}<mark>{result.match}</mark>{result.after}</strong></span></button></li>)}
            </ol>}
            {searchLimited&&<p className="rd-book-empty"><Trans>Search limit reached. Try a more specific phrase.</Trans></p>}
          </>}
        </div>
        <div className="rd-side-bottom"><BrushFile aria-hidden/><span>{format} · {entry.size<1024*1024?t`${sizeKb} KB`:t`${sizeMb} MB`}</span>
          <button type="button" className="rd-outline" onClick={()=>detailsDialog.current?.showModal()}><Trans>Book details</Trans></button>
        </div>
      </>}
      reading={<div className="rd-book-sheet" data-book-tone={entry.format==='pdf'?appearance.pdf.tone:appearance.epub.tone}>
        <div className="rd-book-reading-head"><span>{headerTitle}</span>{currentChapter&&<span data-ui="book-chapter">{currentChapter.label}</span>}</div>
        {!ready&&!error&&<p role="status" className="rd-book-load"><Trans>Opening local book…</Trans></p>}
        {error&&<p role="alert" className="tsugi-read-error rd-book-load">{error}</p>}
        <div className="tsugi-book-reading-body rd-book-frame">
          {origin?<iframe ref={frame} title={t`Isolated ebook renderer`} sandbox="allow-scripts allow-same-origin" referrerPolicy="no-referrer" src={new URL('/tsugi-books/index.html',origin).href} onLoad={()=>send('hello')}/>
            :<p role="alert"><Trans>The isolated ebook engine requires a supported Windows build.</Trans></p>}
          <ReadingCat visible={ready&&!error&&!fullscreen&&!focusMode&&!closing} pageToken={mascotPage} completedAt={completedAt}/>
        </div>
        {entry.format==='pdf'&&pages>0&&<div className="rd-book-page-foot">{volume}</div>}
      </div>}
      settings={<>
        <div className="rd-inspector-header tsugi-book-panel-heading tsugi-reader-desk-settings-header"><h2 className="rd-settings-title" ref={panelTitle} tabIndex={-1}><Trans>Reading settings</Trans></h2>
          <button type="button" className="rd-icon-button" aria-label={t`Reset reader settings`} title={t`Reset reader settings`} disabled={!ready||entry.format==='epub'&&!reflowable} onClick={reset}><BrushRefresh aria-hidden/></button>
          <button type="button" className="rd-icon-button tsugi-reader-preferences-close" data-focus="own" aria-label={t`Close panel`} onClick={dismissSettings}><BrushClose aria-hidden/></button></div>
        <nav className="rd-settings-tabs" data-selection-glide="pill" aria-label={t`Settings categories`}>{settingButtons.filter(item=>item.show).map(({key,label})=><button key={key} type="button" aria-pressed={settingsTab===key||key==='layout'&&settingsTab==='type'&&!canAnnotate} onClick={()=>setSettingsTab(key)}>{label}</button>)}<SelectionGlide kind="pill" selection={settingsTab==='type'&&!canAnnotate?'layout':settingsTab} keyboard/></nav>
        <div className="rd-settings-content tsugi-book-preferences" data-book-settings-tab={settingsTab}>
          {ready&&(reflowable||entry.format==='pdf')&&settingsTab!=='controls'&&settingsTab!=='audio'&&<BookReaderSettings format={entry.format} value={appearance} onChange={change}
            section={settingsTab} onResetToDefaults={bookOnly?()=>setBookOnly(false):undefined}/>}
          {ready&&!reflowable&&entry.format==='epub'&&(settingsTab==='layout'||settingsTab==='type')&&<p className="tsugi-book-layout-note"><Trans>This edition uses fixed pages; text and layout cannot be changed.</Trans></p>}
          {(settingsTab==='presets'||settingsTab==='controls')&&<div className="rd-setting-group tsugi-settings-section">
            <h3><Trans>Reading defaults</Trans></h3>
            {(reflowable||entry.format==='pdf')&&<div className="tsugi-book-preference-scope">
              <label><span><Trans>Use settings for this book</Trans></span><input type="checkbox" className="tsugi-settings-switch" checked={bookOnly} onChange={event=>setBookOnly(event.target.checked)}/></label>
              <p>{bookOnly?<Trans>Changes apply only to this book.</Trans>:entry.format==='pdf'?<Trans>Changes apply to PDFs using your reading defaults.</Trans>:<Trans>Changes apply to EPUBs using your reading defaults.</Trans>}</p>
            </div>}

          </div>}
          {settingsTab==='presets'&&ready&&reflowable&&entry.format==='epub'&&<ReaderDeskPresets<BookReaderPreferences['epub']> scope="epub" value={appearance.epub}
            normalize={value=>normalizeBookReaderPreferences(value).epub} onApply={epub=>change({...appearance,epub})}
            builtins={[
              {name:t`Default reader`,value:{...EPUB_DEFAULTS}},
              {name:t`Late-night reading`,value:{...EPUB_DEFAULTS,tone:'dark',font:21,line:1.75,measure:'narrow'}},
              {name:t`Paper study`,value:{...EPUB_DEFAULTS,tone:'paper',font:20,line:1.8,measure:'wide',columns:2}},
            ]}/>}
          {settingsTab==='presets'&&ready&&entry.format==='pdf'&&<ReaderDeskPresets<BookReaderPreferences['pdf']> scope="pdf" value={appearance.pdf}
            normalize={value=>normalizeBookReaderPreferences({pdf:value}).pdf} onApply={pdf=>change({...appearance,pdf})}
            builtins={[
              {name:t`Default reader`,value:{...PDF_DEFAULTS}},
              {name:t`Whole page`,value:{...PDF_DEFAULTS,fit:'page'}},
            ]}/>}
          {entry.format==='pdf'&&pages>0&&settingsTab==='layout'&&<form key={page} className="rd-book-pdf-page" onSubmit={event=>{event.preventDefault();const next=Number(new FormData(event.currentTarget).get('page'));if(Number.isInteger(next)&&next>=1&&next<=pages){send('go',{target:next});dismissSettings();}}}>
            <label><span><Trans>Page</Trans></span><input className="tsugi-read-input" type="number" name="page" min={1} max={pages} defaultValue={page} required/></label>
            <button type="submit" className="rd-outline"><Trans>Go to page</Trans></button></form>}
          {settingsTab==='audio'&&canAnnotate&&<><ReaderDeskAudioControls key={noteEdition} speech={speech} onRead={requestRead} editionLabel={t`This book`}/>
            {speechEmpty&&<p role="status" className="rd-book-empty"><Trans>No readable text is visible on this page.</Trans></p>}</>}
          {settingsTab==='controls'&&<>
            {canAnnotate&&<section className="rd-setting-group tsugi-settings-section">
              <h3><Trans>Continuous reading</Trans></h3>
              <label className="rd-setting-row"><span><Trans>Auto-scroll speed</Trans></span>
                <NativeSettingsSlider min={10} max={100} step={5} value={appearance.epub.scrollSpeed}
                  onChange={event=>change({...appearance,epub:{...appearance.epub,scrollSpeed:Number(event.target.value)}})}/>
                <output aria-hidden="true">{appearance.epub.scrollSpeed} px/s</output>
              </label>
              <button type="button" className="rd-outline" aria-pressed={autoScrolling} onClick={toggleAutoScroll}>
                {autoScrolling?<Trans>Pause auto-scroll</Trans>:appearance.epub.flow==='scrolled'?<Trans>Start auto-scroll</Trans>:<Trans>Use continuous scroll</Trans>}
              </button>
              <p className="rd-hint"><Trans>Auto-scroll stops when you interact with the reader or reach the end of the current text.</Trans></p>
            </section>}
            <section className="rd-setting-group tsugi-settings-section rd-book-control-group"><ReaderCatSetting compact/><button type="button" className="rd-book-focus-setting" onClick={()=>setFocusMode(value=>!value)}><span>{focusLabel}</span><FiCrosshair aria-hidden/></button></section><div className="rd-setting-group tsugi-settings-section"><h3><Trans>Keyboard shortcuts</Trans></h3><ReaderShortcutList/></div></>}
        </div>
        <div className="rd-settings-bottom"><span><BrushCheck aria-hidden/><Trans>Saved on this device</Trans></span><button type="button" className="rd-primary" onClick={dismissSettings}><Trans>Done</Trans></button></div>
      </>}
      footer={<>
        <div className="rd-reader-actions">
          {canAnnotate&&speech.available&&<ReaderNarrationTransport speech={speech} className="rd-book-compact-narration" onClick={toggleSpeech} shortcut/>}
          {canAnnotate&&<ReadingNotebook title={title} section={currentChapter?.label??''} epub={{edition:noteEdition,capture:captureNote,sendHighlights:publishNoteHighlights,jump:jumpToNote,unresolved:unresolvedNotes}}/>}
          {canAnnotate&&!speech.speaking&&appearance.epub.flow==='scrolled'&&<button type="button" className="rd-icon-button rd-book-auto-scroll" aria-label={autoScrolling?t`Pause automatic reading scroll`:t`Start automatic reading scroll`}
            aria-pressed={autoScrolling} title={t`Auto-scroll`} onClick={toggleAutoScroll}><FiChevronsDown aria-hidden/></button>}
          {canAnnotate&&<ReaderNarrationFollowButton speech={speech} onResume={resumeNarrationFollow}/>}
          <div className="rd-foot-meta"><strong>{entry.format==='pdf'&&pages>0?volume:readingTime!==null?t`${readingTime} min left`:t`Book progress`}</strong>
            <small>{currentChapter?.label??format}</small></div>
        </div>
        <div className="rd-book-seek"><span><Trans>Book progress</Trans></span><input type="range" min={0} max={1000} value={seekPreview??Math.round(fraction*1000)}
          aria-label={t`Jump to book progress`} aria-valuetext={t`${seekPercent}%`} disabled={!ready||closing}
          onChange={event=>seek(Number(event.target.value))}/>
          <span data-ui="book-progress">{percentage}%</span></div>
        <div className="rd-footer-nav">
          {outlineVisible&&<button className="rd-outline rd-book-chapter-step rd-compact-hit" type="button" aria-label={t`Previous chapter`} title={t`Previous chapter`} disabled={!previousChapter||closing} onClick={()=>previousChapter&&jump(previousChapter.target)}><BrushPrevious aria-hidden/><span><Trans>Chapter</Trans></span></button>}
          <button className="rd-icon-button" type="button" aria-label={t`Previous page`} title={t`Previous page`} disabled={!ready||closing} onClick={()=>send('prev')}><BrushLeft aria-hidden/></button>
          <button className="rd-icon-button" type="button" aria-label={t`Next page`} title={t`Next page`} disabled={!ready||closing} onClick={()=>send('next')}><BrushRight aria-hidden/></button>
          {outlineVisible&&<button className="rd-outline rd-book-chapter-step rd-compact-hit" type="button" aria-label={t`Next chapter`} title={t`Next chapter`} disabled={!nextChapter||closing} onClick={()=>nextChapter&&jump(nextChapter.target)}><span><Trans>Chapter</Trans></span><BrushNext aria-hidden/></button>}
        </div>
      </>}>
        {!(settingsOpen&&settingsTab==='audio')&&<ReaderNarrationNotice speech={speech}/>}
        <dialog ref={detailsDialog} className="rd-book-details" aria-label={t`Book details`}><h2>{headerTitle}</h2>{authors&&<p>{authors}</p>}
          <p>{entry.name}</p><p>{readBookMetadata(entry.metadata)?.description}</p><button type="button" className="rd-primary" onClick={()=>detailsDialog.current?.close()}><Trans>Done</Trans></button></dialog>
    </ReaderDeskFrame>
  </section>;
}
