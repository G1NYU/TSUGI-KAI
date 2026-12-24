import { TaskProgress } from '@/components/shell/staged-progress';
import { DetailBackButton } from '@/components/detail-back-button';
import { MorphingText } from '@/components/morphing-text';
import { magneticAction } from '@/components/interaction-motion';
import { CompactSearch } from '@/components/shell/search-controls';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { t } from '@lingui/core/macro';
import { useDesktopArea } from '@/lib/desktop-area';
import { Trans } from '@lingui/react/macro';
import { FiArrowLeft, FiCheck, FiChevronLeft, FiChevronRight, FiCrosshair, FiFileText, FiGrid, FiList, FiLock, FiMaximize, FiMinimize, FiRotateCcw, FiSkipBack, FiSkipForward, FiVolume2, FiX } from 'react-icons/fi';
import { BrushBook, BrushBookmark, BrushCompass, BrushDownload, BrushSearch, BrushSliders } from '@/components/tsugi-icons';
import { LNREADER_PROJECT_URL, LNREADER_REPOSITORY_URL } from './lnreader-source-directory';
import { isTsundokuNovelRepository, novelRepositoryLabel, readNovelRepositories, saveNovelRepositories } from './lnreader-repositories';
import { NovelSourceryAlternatives } from './novel-sourcery-alternatives';
import { isNovelSourceryIndex } from './tsundoku-repository-alternatives';
import { type LNReaderExtensionDescriptor } from './lnreader-extension-package';
import {
  canFetchNovelURL, installNovelSource, installedNovelSources, loadNovelRepository, readSourceChapter, readSourceChapterPage, readSourceEdition, readSourceNovels, removeNovelSource, runNovelSource, sourceCoverBlob,
  type InstalledNovelSource, type SourceChapter, type SourceEdition, type SourceNovel,
} from './lnreader-actions';
import { type NovelSourceLink } from './lnreader-links';
import { SourceHealthBadge, SourceHealthCheck } from '@/components/shell/source-health';
import { healthSource, readHealthFailure, sourceHealth } from '@/lib/source-health';
import { NOVEL_READER_DEFAULTS, normalizeNovelReaderPreferences, type NovelReaderPreferences } from './novel-reader-preferences';
import { novelEditionAppearance, readNovelEditionPreferences, saveNovelEditionAppearance } from './novel-edition-preferences';
import { novelFontId, prepareNovelFont } from './novel-reader-fonts';
import { SeriesBackdrop, type HeroCover } from './series-backdrop';
import { novelEditionArtwork } from './novel-edition-artwork';
import { NovelReaderSettings, novelReadingStyle } from './novel-reader-settings';
import { NovelReadingTools } from './novel-reading-tools';
import { listNovelDownloads, MAX_NOVEL_DOWNLOADS, novelBookmarkKey, novelChapterKey, readDownloadedNovelChapter, readNovelChapterBookmarks, removeNovelDownload, saveNovelDownloadPosition, savedNovelChapter, storeNovelDownload, toggleNovelChapterBookmark, type NovelDownload } from './novel-chapter-storage';
import { MAX_DOWNLOAD_SELECTION } from './reader-downloads-state';
import { runChapterDownloadBatch, type ChapterDownloadProgress } from './chapter-download-batch';

import { findNovelResumeRoute } from './novel-resume';
import { ReadingNotebook, type NovelNotebookActions } from './reading-notebook';
import { NovelPassageActions } from './novel-passage-actions';
import { readingSectionDigest, resolveReadingQuote, type ReadingQuote } from './reading-note-anchor';
import { noteTextRange, scrollReaderRange } from './reading-note-dom';
import { ReaderDeskFrame } from './reader-desk';
import { ReaderDeskAudioControls, ReaderNarrationFollowButton, ReaderNarrationNotice, ReaderNarrationTransport, useReaderDeskSpeech } from './reader-desk-audio';
import { ReaderDeskPresets } from './reader-desk-presets';
import { useMediaPresence } from '@/lib/rich-presence';
import { NOVEL_POSITION_MARKS_KEY, novelPositionMarkKey, readNovelPositionMarks, removeNovelPositionMark, saveNovelResumeLine, toggleNovelPositionMark, type NovelPositionMark } from './novel-reader-desk-marks';
import './novel-reader-desk.css';
import { loadReadingNotes, READING_NOTES_CHANGED, READING_NOTES_KEY, sameNoteScope, type ReadingNote, type ReadingNoteScope } from './reading-notes';

type NovelCandidate = { source:InstalledNovelSource; novel:SourceNovel };
type Detail = NovelCandidate & { shelfId?:string; edition:SourceEdition; loadedPage:number; resume?:NovelSourceLink };
type Reading = { chapter:SourceChapter; blocks:string[]; at:number; atQuote?:ReadingQuote|false; noteScope?:ReadingNoteScope; offlineTitle?:string; download?:{id:string;savedAt:number} };
export type NovelSourceTarget = { id:string; title:string; link?:NovelSourceLink; resumeReading?:boolean; catalogueId?:number; exactResume?:{ offline:boolean } };
type SourceTab = 'browse'|'extensions'|'downloads';
const chapterLocked=(chapter:SourceChapter)=>/^🔒\s*/u.test(chapter.name);
const chapterLabel=(chapter:SourceChapter)=>chapter.name.replace(/^🔒\s*/u,'');
const chapterMatches=(chapter:SourceChapter,term:string)=>chapter.name.toLocaleLowerCase().includes(term);
const resultKey=(row:NovelCandidate)=>JSON.stringify([row.source.sourceKey,row.novel.path]);
const pageSize=24;
function chapterNoteScope(source:Pick<InstalledNovelSource,'sourceKey'|'sourceOrigin'>,novel:Pick<SourceNovel,'path'>,chapter:SourceChapter):ReadingNoteScope|undefined {
  const novelPath=canFetchNovelURL(novel.path,source.sourceOrigin),chapterPath=canFetchNovelURL(chapter.path,source.sourceOrigin);
  if(!novelPath||!chapterPath)return;
  const edition=readingSectionDigest(JSON.stringify([source.sourceKey,novelPath]));
  return {kind:'novel',edition,section:readingSectionDigest(JSON.stringify([edition,chapterPath]))};
}

function knownRepos() {
  try { return readNovelRepositories(localStorage); }
  catch { return [LNREADER_REPOSITORY_URL]; }
}
function novelHealth(source: InstalledNovelSource) {
  return healthSource('novel', [source.sourceKey, source.digest], source.name);
}
async function novelCatalogue(source: InstalledNovelSource, query: string, page: number, signal: AbortSignal) {
  const end = sourceHealth.start(novelHealth(source), 'catalogue');
  try {
    const raw = await runNovelSource(source, query ? 'searchNovels' : 'popularNovels', query ? [query,page] : [page,{}], signal);
    signal.throwIfAborted();
    const rows = readSourceNovels(raw, source);
    end('online');
    return rows;
  } catch (reason) {
    end(signal.aborted ? undefined : readHealthFailure('novel', reason));
    throw reason;
  }
}
async function observedNovelChapter(source: InstalledNovelSource, path: string, signal: AbortSignal) {
  const end = sourceHealth.start(novelHealth(source), 'chapters');
  try {
    const rows = readSourceChapter(await runNovelSource(source, 'parseChapter', [path], signal));
    signal.throwIfAborted();
    end('online');
    return rows;
  } catch (reason) {
    end(signal.aborted ? undefined : readHealthFailure('novel', reason));
    throw reason;
  }
}
function sourceError(error:unknown) {
  const code=error instanceof Error?error.message:'';
  if(code==='lnreader-site-moved')return t`This source has moved to another site. Update its extension before trying again.`;
  if(code==='lnreader-site-denied')return t`This site did not allow the request. Try another source.`;
  if(code==='lnreader-site-rate-limited')return t`This site is limiting requests. Try again later.`;
  if(code==='lnreader-site-unavailable')return t`This site is temporarily unavailable.`;
  if(code==='lnreader-source-limit')return t`This extension took too long to process the page.`;
  if(code==='lnreader-source-unsupported')return t`This extension needs features TSUGI does not support yet.`;
  if(code==='lnreader-duplicate-bundle')return t`This exact extension is already installed from another repository.`;
  if(code==='lnreader-empty-chapter')return t`This source returned no readable chapter text.`;
  if(code==='novel-download-size')return t`This chapter is too large to save offline.`;
  if(code==='novel-download-storage')return t`Could not save this chapter. Device storage or the download list may be full.`;
  if(code==='lnreader-storage'||code==='lnreader-edition-link')return t`TSUGI could not save this change on the device.`;
  if(/cancelled/iu.test(code))return t`Installation cancelled.`;
  return t`This source could not respond. Try again or choose another source.`;
}

function novelScrollFrame(article: HTMLElement | null) {
  let parent=article?.parentElement;
  while(parent && !/(auto|scroll)/u.test(getComputedStyle(parent).overflowY)) parent=parent.parentElement;
  return parent ?? window;
}

function novelChapterScrollRange(article: HTMLElement, frame: HTMLElement) {
  return Math.max(0, Math.min(frame.scrollHeight, frame.scrollTop + article.getBoundingClientRect().bottom - frame.getBoundingClientRect().top) - frame.clientHeight);
}

export function LNSourceCover({source,cover,enabled=true,onHeroCover}:{source:InstalledNovelSource;cover?:string;enabled?:boolean;onHeroCover?(cover:HeroCover|null|undefined):void}) {
  const ref = useRef<HTMLSpanElement>(null);
  const [art,setArt]=useState<{key:string;url:string}|null>(null);
  const key=source.digest+'|'+cover;
  const url=art?.key===key?art.url:undefined;
  useEffect(()=>{
    if(!enabled)return;
    if(!cover||!ref.current){onHeroCover?.(null);return;}
    onHeroCover?.(undefined);
    const controller=new AbortController();
    let seenURL='';
    const observer=new IntersectionObserver(rows=>{
      if(!rows.some(row=>row.isIntersecting))return;
      observer.disconnect();
      void sourceCoverBlob(source,cover,controller.signal).then(blob=>{
        if(controller.signal.aborted)return;
        seenURL=URL.createObjectURL(blob);setArt({key,url:seenURL});
      },()=>{if(!controller.signal.aborted)onHeroCover?.(null);});
    });
    observer.observe(ref.current);
    return ()=>{observer.disconnect();controller.abort();if(seenURL)URL.revokeObjectURL(seenURL);};
  },[source,cover,enabled,key,onHeroCover]);
  return <span className="tsugi-novel-cover" ref={ref} aria-hidden="true"><BrushBook aria-hidden/>{url&&<img src={url} alt="" onLoad={({currentTarget})=>onHeroCover?.(currentTarget.naturalWidth>1&&currentTarget.naturalHeight>1?{url,provider:'source',kind:'cover'}:null)} onError={()=>{setArt(null);onHeroCover?.(null);}}/>}</span>;
}

function NovelEditionCover({source,edition,active,catalogueId}:{source:InstalledNovelSource;edition:SourceEdition;active:boolean;catalogueId?:number}){
  const [art,setArt]=useState<HeroCover|null>();
  const lookup=useMemo(()=>novelEditionArtwork(catalogueId),[catalogueId]);
  return <><SeriesBackdrop identity={{title:edition.name,author:edition.author}} cover={art} active={active} lookup={lookup}/>
    <LNSourceCover source={source} cover={edition.cover} enabled={active} onHeroCover={setArt}/></>;
}

export function LightNovelExtensions({active,tab,onTabChange,target,clearTarget,findLinkedEdition,onLink,onProgress,onInstalled,readerPreferences,onReaderPreferencesChange}:{
  active:boolean;tab:SourceTab;onTabChange(tab:SourceTab):void;target:NovelSourceTarget|null;clearTarget():void;
  findLinkedEdition(candidate:NovelCandidate):{id:string;link:NovelSourceLink}|undefined;
  onLink(candidate:NovelCandidate,shelfId?:string):string;
  onProgress(id:string,link:NovelSourceLink):void;
  onInstalled(rows:InstalledNovelSource[]):void;
  readerPreferences: NovelReaderPreferences;
  onReaderPreferencesChange(value:NovelReaderPreferences):void;
}) {
  const home=useDesktopArea()?.openWelcome;
  const [goingHome,setGoingHome]=useState(false);
  const flushOfflinePosition=useRef<((paragraph:number)=>Promise<void>)|null>(null);
  const [repositories,setRepositories]=useState(knownRepos);
  const [repository,setRepository]=useState(()=>repositories[0]??LNREADER_REPOSITORY_URL);
  const [available,setAvailable]=useState<LNReaderExtensionDescriptor[]>([]);
  const [installed,setInstalled]=useState<InstalledNovelSource[]>([]);
  const [repoName,setRepoName]=useState('');
  const [repoOpen,setRepoOpen]=useState(false);
  const [showNovelSourcery,setShowNovelSourcery]=useState(false);
  const [filteredRepo,setFilteredRepo]=useState(false);
  const [sourceFilter,setSourceFilter]=useState('');
  const [loaded,setLoaded]=useState(false);
  const [chapterOrder,setChapterOrder]=useState<'source'|'reverse'>('source');
  const [selection,setSelection]=useState('');
  const [query,setQuery]=useState('');
  const [filter,setFilter]=useState('');
  const [language,setLanguage]=useState('');
  const [limit,setLimit]=useState(pageSize);
  const [results,setResults]=useState<NovelCandidate[]>([]);
  const [resultQuery,setResultQuery]=useState<string|null>(null);
  const [resultPage,setResultPage]=useState(1);
  const [searchSource,setSearchSource]=useState('');
  const [sourceProgress,setSourceProgress]=useState('');
  const [detail,setDetail]=useState<Detail|null>(null);
  const [reading,setReading]=useState<Reading|null>(null);
  // Light Novels share the existing Books visibility. Publish generic
  // reading activity only, never the extension path or private cover.
  useMediaPresence(active && !goingHome && reading?.blocks.length ? {
    media: 'books', lightNovel: true, title: t({ id: 'Reading a light novel', message: 'Reading a light novel' }),
    subtitle: null, imdb: null, position: 0, duration: null, paused: false, browsing: false,
  } : null);
  const liveReading=useRef(reading);
  useLayoutEffect(()=>{liveReading.current=reading;},[reading]);
  const [editionPreferences,setEditionPreferences]=useState(()=>readNovelEditionPreferences(localStorage));
  const [settingsScope,setSettingsScope]=useState<'all'|'novel'>('all');
  const [compactDesk,setCompactDesk]=useState(()=>typeof window!=='undefined'&&!window.matchMedia('(min-width: 881px)').matches);
  const [settingsOpen,setSettingsOpen]=useState(false);
  const [settingsProblem,setSettingsProblem]=useState('');
  const [deskNav,setDeskNav]=useState(()=>typeof window!=='undefined'&&window.matchMedia('(min-width: 881px)').matches);
  const [deskTab,setDeskTab]=useState<'contents'|'marks'|'notes'|'search'>('contents');
  const [deskSettingsTab,setDeskSettingsTab]=useState<'type'|'layout'|'controls'|'audio'|'presets'>('type');
  const [focusMode,setFocusMode]=useState(false);
  const [fullscreen,setFullscreen]=useState(false);
  const [chapterPercent,setChapterPercent]=useState(0);
  const [chapterScrollable,setChapterScrollable]=useState(false);
  const [currentParagraph,setCurrentParagraph]=useState(0);
  const [bookmarkNotice,setBookmarkNotice]=useState('');
  const bookmarkNoticeTimer=useRef<number|undefined>(undefined);
  const speech=useReaderDeskSpeech(reading?.noteScope?.section??reading?.chapter.path??'',active&&!!reading,reading?.noteScope?.edition);
  const [positionMarks,setPositionMarks]=useState<NovelPositionMark[]>([]);
  const [deskNotes,setDeskNotes]=useState<ReadingNote[]>([]);
  const readingViewport=useRef<HTMLDivElement>(null);
  const notebookLauncher=useRef<HTMLDivElement>(null);
  const notebookActions=useRef<NovelNotebookActions>(null);
  const passageTarget=useRef<Highlight|null>(null);
  const passageTimer=useRef<number|undefined>(undefined);
  const readerWasOpen=useRef(false);
  const settingsButton=useRef<HTMLButtonElement>(null);
  const navButton=useRef<HTMLButtonElement>(null);
  const deskContents=useRef<HTMLDivElement>(null);
  const readingEdition=reading?.noteScope?.edition;
  const chapterPreferences=useMemo(()=>novelEditionAppearance(readerPreferences,editionPreferences,readingEdition),
    [readerPreferences,editionPreferences,readingEdition]);
  const [chapterQuery,setChapterQuery]=useState('');
  const [lastOpened,setLastOpened]=useState<{edition:string;path:string}|null>(null);
  const [findOpen,setFindOpen]=useState(false);
  const [findText,setFindText]=useState('');
  const [activeMatch,setActiveMatch]=useState(-1);
  const [busy,setBusy]=useState<string|null>(null);
  const [problem,setProblem]=useState('');
  const [failedSources,setFailedSources]=useState<Array<{name:string;reason:unknown}>>([]);
  const [message,setMessage]=useState('');
  const [bookmarks,setBookmarks]=useState<string[]>([]);
  const [downloads,setDownloads]=useState<NovelDownload[]>([]);
  const [downloadState,setDownloadState]=useState<'loading'|'ready'|'error'>('loading');
  const [confirmDownload,setConfirmDownload]=useState<string|null>(null);
  const [chapterSelection,setChapterSelection]=useState<ReadonlySet<string>>(()=>new Set());
  const [batchProgress,setBatchProgress]=useState<ChapterDownloadProgress<SourceChapter>|null>(null);
  const selectVisibleDownloads=useRef<HTMLInputElement>(null);
  const controller=useRef<AbortController|null>(null);
  const titleField=useRef<HTMLInputElement>(null);
  const reader=useRef<HTMLElement>(null);
  const annotationBody=useRef<HTMLDivElement>(null);
  const chapterField=useRef<HTMLHeadingElement>(null);
  const lastParagraph=useRef(0);
  const workTitle=useRef<HTMLHeadingElement>(null);
  const availableTitle=useRef<HTMLHeadingElement>(null);
  const resultsList=useRef<HTMLUListElement>(null);
  const lastCard=useRef('');
  const installedList=useRef<HTMLUListElement>(null);
  const installedFocus=useRef('');
  const returnToChapter=useRef(false);
  const chapterList=useRef<HTMLOListElement>(null);
  const chapterJump=useRef(false);
  const findInput=useRef<HTMLInputElement>(null);
  const findButton=useRef<HTMLButtonElement>(null);
  const anchor=useRef<{ block: HTMLElement; top: number; scroller: HTMLElement | Window } | null>(null);

  useEffect(() => {
    if (loaded) sourceHealth.publish('novel', installed.map(novelHealth));
  }, [installed, loaded]);
  const installedIndex=new Map(installed.map(row=>[row.sourceKey,row]));
  const downloadedKeys=useMemo(()=>new Set(downloads.map(row=>row.id)),[downloads]);
  const bookmarkedKeys=useMemo(()=>new Set(bookmarks),[bookmarks]);
  const installable=available.filter(row=>installedIndex.get(row.sourceKey)?.version!==row.version);
  const languages=[...new Set(installable.map(row=>row.language))].sort();
  const filtered=installable.filter(row=>(!language||row.language===language) &&
    (row.name+' '+row.language+' '+row.sourceOrigin).toLowerCase().includes(filter.trim().toLowerCase()));
  useEffect(()=>{
    if(!active)return;
    let live=true;
    void installedNovelSources().then(rows=>{if(live){setInstalled(rows);setLoaded(true);onInstalled(rows);}},reason=>{if(live){setLoaded(true);setProblem(sourceError(reason));}});
    return ()=>{live=false;controller.current?.abort();controller.current=null;};
  },[active,onInstalled]);
  useEffect(()=>{
    if(!active)return;
    let live=true;
    setDownloadState('loading');
    void listNovelDownloads().then(rows=>{if(live){setDownloads(rows);setDownloadState('ready');}},()=>{if(live)setDownloadState('error');});
    try { setBookmarks(readNovelChapterBookmarks()); } catch { setBookmarks([]); }
    try { setPositionMarks(readNovelPositionMarks()); } catch { setPositionMarks([]); }
    return ()=>{live=false;};
  },[active]);
  function start(step:string) {
    controller.current?.abort();
    const next=new AbortController(); controller.current=next;
    setBusy(step);setProblem('');setMessage('');
    return next;
  }
  function stop(next:AbortController) {
    if(controller.current===next){controller.current=null;setBusy(null);}
  }
  useEffect(()=>{
    if(!active||tab==='downloads'||(tab!=='browse'&&busy==='download-batch')){
      controller.current?.abort();controller.current=null;setBusy(null);setProblem('');setMessage('');
    }
    setConfirmDownload(null);
    if(tab!=='browse'){setDetail(null);setReading(null);}
    else setReading(current=>current?.offlineTitle?null:current);
    // Busy is inspected only when leaving the current tab.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active,tab]);

  async function loadRepo() {
    const url=repository.trim();
    setShowNovelSourcery(false);
    if (isTsundokuNovelRepository(url)) {
      setMessage('');
      if (isNovelSourceryIndex(url)) { setProblem('');setShowNovelSourcery(true); }
      else setProblem(t`This is a Tsundoku repository. TSUGI can install LNReader JavaScript extensions, but cannot run Tsundoku’s APK or JAR extensions.`);
      return;
    }
    const task=start('repo');
    try {
      const rows=await loadNovelRepository(url,task.signal);
      task.signal.throwIfAborted();
      setAvailable(rows);setRepoName(url);setRepoOpen(false);setLimit(pageSize);setLanguage('');setFilter('');setFilteredRepo(false);
      setRepository(url);setRepositories(saveNovelRepositories(url,repositories,localStorage));
    } catch { if(!task.signal.aborted)setProblem(t`Could not load a compatible LNReader repository. Check the URL and try again.`); }
    finally{stop(task);}
  }

  function showAlternatives({rows,ambiguous,missing}:{rows:LNReaderExtensionDescriptor[];ambiguous:number;missing:number}) {
    const matches=rows.length;
    setAvailable(rows);setRepoName(LNREADER_REPOSITORY_URL);setRepository(LNREADER_REPOSITORY_URL);
    setLimit(pageSize);setLanguage('');setFilter('');setRepoOpen(false);setFilteredRepo(true);setShowNovelSourcery(false);
    setMessage(t`LNReader matches: ${matches}. Ambiguous: ${ambiguous}. No match: ${missing}.`);
    requestAnimationFrame(()=>availableTitle.current?.focus());
  }

  async function install(row:LNReaderExtensionDescriptor) {
    const task=start(row.sourceKey);
    try {
      await installNovelSource(row,task.signal);
      if(task.signal.aborted)return;
      const refreshed=await installedNovelSources();
      installedFocus.current=row.sourceKey;
      setInstalled(refreshed);onInstalled(refreshed);
      const name=row.name;
      setMessage(t`Installed ${name}.`);
    } catch(reason){if(!task.signal.aborted)setProblem(sourceError(reason));}
    finally{stop(task);}
  }
  async function remove(row:InstalledNovelSource) {
    const task=start(row.sourceKey);
    try {
      await removeNovelSource(row);
      sourceHealth.forget(novelHealth(row));
      if(task.signal.aborted)return;
      const refreshed=await installedNovelSources();
      setInstalled(refreshed);onInstalled(refreshed);
      if(selection===row.sourceKey)resetBrowse();
      setResults(current=>current.filter(entry=>entry.source.sourceKey!==row.sourceKey));
      const name=row.name;
      setMessage(t`Removed ${name}. Your shelf and reading position are unchanged.`);
    } catch(reason){if(!task.signal.aborted)setProblem(sourceError(reason));}
    finally{stop(task);}
  }

  async function checkNovelSource(source: InstalledNovelSource) {
    if (busy) return;
    const task = start('source-check');
    try { await novelCatalogue(source, '', 1, task.signal); }
    catch { /* The same source row shows the checked outcome. */ }
    finally { stop(task); }
  }
  async function search(term:string,only:string, current=installed, page=1) {
    const q=term.trim();
    if(q.length<2 && !only)return;
    const subset=only?current.filter(row=>row.sourceKey===only):current;
    if(!subset.length)return;
    const task=start('search');
    setFailedSources([]);setResultQuery(q);setResultPage(page);setSearchSource(only);setResults([]); setDetail(null);setReading(null);
    const bad:Array<{name:string;reason:unknown}>=[];
    for(const source of subset){
      if(task.signal.aborted)break;
      setSourceProgress(source.name);
      try{
        const rows=await novelCatalogue(source,q,page,task.signal);
        task.signal.throwIfAborted();
        setResults(current=>[...current,...rows.map(novel=>({source,novel}))].slice(0,1200));
      }catch(reason){if(!task.signal.aborted)bad.push({name:source.name,reason});}
    }
    if(!task.signal.aborted)setFailedSources(bad);
    stop(task);
  }
  useEffect(()=>{
    if(!active||tab!=='extensions'||busy||!installedFocus.current)return;
    const next=Array.from(installedList.current?.querySelectorAll<HTMLButtonElement>('button[data-browse-installed]')??[])
      .find(node=>node.dataset.browseInstalled===installedFocus.current);
    installedFocus.current='';
    next?.focus();
  },[active,tab,installed,busy]);
  function resetBrowse() {
    controller.current?.abort();controller.current=null;
    setBusy(null);setSelection('');setQuery('');setResults([]);setResultQuery(null);setSearchSource('');
    setFailedSources([]);setProblem('');setMessage('');
  }
  function browseSource(source:InstalledNovelSource) {
    onTabChange('browse');setSelection(source.sourceKey);setQuery('');
    void search('',source.sourceKey);
  }
  function cancelSearch() {
    controller.current?.abort();
    controller.current=null;
    setBusy(null);
  }

  async function open(candidate:NovelCandidate,shelfId?:string,resume?:NovelSourceLink,resumeReading=false) {
    if(!shelfId&&!target){
      const linked=findLinkedEdition(candidate);
      shelfId=linked?.id;resume=linked?.link;
    }
    const task=start('edition');
    setReading(null);
    try {
      if(!canFetchNovelURL(candidate.novel.path,candidate.source.sourceOrigin))throw Error('lnreader-edition-link');
      const raw=await runNovelSource(candidate.source,'parseNovel',[candidate.novel.path],task.signal);
      const edition=readSourceEdition(raw,candidate.novel,candidate.source);
      task.signal.throwIfAborted();
      const next={...candidate,edition,shelfId,resume,loadedPage:1};
      setChapterQuery('');setChapterOrder('source');
      setDetail(next);
      if(resumeReading&&resume?.chapter&&canFetchNovelURL(resume.chapter,candidate.source.sourceOrigin)){
        const saved=edition.chapters.find(ch=>ch.path===resume.chapter)??{path:resume.chapter,name:resume.chapterName??t`Saved chapter`};
        if(!chapterLocked(saved))await openChapterText(next,saved,task,resume.paragraph);
      }
    } catch(reason){if(!task.signal.aborted)setProblem(sourceError(reason));}
    finally{stop(task);}
  }
  useEffect(()=>{
    if(!active||!target)return;
    let live=true;
    setDetail(null);setReading(null);setQuery(target.title);setSelection('');setFailedSources([]);setResults([]);setResultQuery(null);
    if(target.exactResume&&target.link){
      const link=target.link;
      const preferOffline=target.exactResume.offline;
      void Promise.allSettled([installedNovelSources(),listNovelDownloads()]).then(([sourceResult,downloadResult])=>{
        if(!live)return;
        const rows=sourceResult.status==='fulfilled'?sourceResult.value:[];
        const copies=downloadResult.status==='fulfilled'?downloadResult.value:[];
        setInstalled(rows);onInstalled(rows);
        const {source,offline}=findNovelResumeRoute(link,rows,copies,canFetchNovelURL);
        if(offline&&preferOffline&&tab==='downloads'){void openDownloaded(offline);return;}
        if(source&&!preferOffline){void open({source,novel:link.novel},target.id,link,true);return;}
        onTabChange('extensions');
        setProblem(t`This chapter could not be opened. Reconnect its original extension or choose a saved copy in Downloads.`);
      });
      return ()=>{live=false;};
    }
    void installedNovelSources().then(rows=>{
      if(!live)return;
      setInstalled(rows);onInstalled(rows);onTabChange('browse');
      const source=rows.find(row=>row.sourceKey===target.link?.sourceKey);
      if(source && target.link) void open({source,novel:target.link.novel},target.id,target.link,target.resumeReading);
      else if(rows.length)void search(target.title,'',rows);
      else {onTabChange('extensions');setMessage(t`Install an extension to find a readable edition for this title.`);}
    },reason=>{if(live)setProblem(sourceError(reason));});
    return ()=>{live=false;};
    // Changes to the target, not transient list state, initiate one finder.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active,target]);

  async function fetchChapterPage(row:Detail, signal:AbortSignal) {
    const next=row.loadedPage+1;
    const raw=await runNovelSource(row.source,'parsePage',[row.novel.path,String(next)],signal);
    const chapters=readSourceChapterPage(raw,row.source);
    signal.throwIfAborted();
    const indexed=new Map<string,SourceChapter>();
    for(const chapter of [...row.edition.chapters,...chapters]){
      const url=canFetchNovelURL(chapter.path,row.source.sourceOrigin);
      if(url&&!indexed.has(url))indexed.set(url,chapter);
    }
    return {...row,loadedPage:next,edition:{...row.edition,chapters:[...indexed.values()].slice(0,7200)}};
  }
  async function loadMoreChapters(row:Detail) {
    if(row.loadedPage>=row.edition.totalPages)return;
    const task=start('chapter-page');
    try { setDetail(await fetchChapterPage(row,task.signal)); }
    catch(error){if(!task.signal.aborted)setProblem(sourceError(error));}
    finally{stop(task);}
  }

  function siteLink(row:Detail,chapter?:SourceChapter,paragraph?:number):NovelSourceLink {
    return {sourceKey:row.source.sourceKey,novel:row.novel,...(chapter?{chapter:chapter.path,chapterName:chapter.name,paragraph:paragraph??0}:{})};
  }
  function bind(row:Detail) {
    try {
      const linked={...row,novel:{ ...row.novel, ...(row.edition.cover?{cover:row.edition.cover}:{}), ...(row.edition.author?{author:row.edition.author}:{}) }};
      const id=onLink(linked,row.shelfId??target?.id);
      setDetail({...linked,shelfId:id});
      setMessage(t`Edition linked to your shelf.`);
      return id;
    } catch(reason){setProblem(sourceError(reason));}
  }
  async function openChapterText(row:Detail,chapter:SourceChapter,task:AbortController,resumeAt=0,atQuote?:ReadingQuote|false) {
    const stored=await savedNovelChapter(novelChapterKey(row.source,row.novel,chapter)).catch(()=>undefined);
    task.signal.throwIfAborted();
    const text=stored??await observedNovelChapter(row.source,chapter.path,task.signal);
    const noteScope=chapterNoteScope(row.source,row.novel,chapter);
    const font=novelEditionAppearance(readerPreferences,editionPreferences,noteScope?.edition).font;
    if(novelFontId(font))await prepareNovelFont(font).catch(()=>{});
    task.signal.throwIfAborted();
    const at=Math.min(text.length-1,Math.max(0,resumeAt));
    setReading({chapter,blocks:text,at,atQuote,noteScope});lastParagraph.current=at;
    setLastOpened({edition:resultKey(row),path:chapter.path});
    setFindOpen(false);setFindText('');setActiveMatch(-1);setDeskTab('contents');
    if(row.shelfId) onProgress(row.shelfId,siteLink(row,chapter,at));
  }
  async function readChapter(row:Detail,chapter:SourceChapter,resumeAt=0,atQuote?:ReadingQuote|false) {
    if(chapterLocked(chapter))return;
    const task=start('chapter');
    try { await openChapterText(row,chapter,task,resumeAt,atQuote); }
    catch(reason){if(!task.signal.aborted)setProblem(sourceError(reason));}
    finally{stop(task);}
  }
  function bookmarkChapter(row:Detail,chapter:SourceChapter) {
    try { setBookmarks(toggleNovelChapterBookmark(novelBookmarkKey(row.source,row.novel,chapter)));setProblem(''); }
    catch { setProblem(t`Could not change the local chapter bookmark.`); }
  }
  async function downloadChapters(row:Detail,chapters:readonly SourceChapter[],batch:boolean) {
    if(busy||controller.current||downloadState!=='ready')return;
    const items=new Map(row.edition.chapters.filter(chapter=>!chapterLocked(chapter)).map(chapter=>
      [chapter.path,{key:novelChapterKey(row.source,row.novel,chapter),chapter}]));
    const selected=[...new Map(chapters.flatMap(chapter=>{
      const item=items.get(chapter.path);
      return item&&!downloadedKeys.has(item.key)?[[item.key,item] as const]:[];
    })).values()];
    if(!selected.length||selected.length>MAX_DOWNLOAD_SELECTION)return;
    const task=start(batch?'download-batch':'download');
    setBatchProgress(null);
    try {
      // Re-read local IDs before issuing requests, including saves made in another window.
      const stored=await listNovelDownloads();
      task.signal.throwIfAborted();
      setDownloads(stored);
      const known=new Set(stored.map(item=>item.id));
      const needed=selected.filter(item=>!known.has(item.key)).length;
      if(stored.length+needed>MAX_NOVEL_DOWNLOADS){
        const available=Math.max(0,MAX_NOVEL_DOWNLOADS-stored.length);
        setProblem(available?t`There is room for ${available} more saved chapters. Select fewer chapters or remove some downloads.`:t`Novel downloads are full. Remove a saved chapter before downloading more.`);
        return;
      }
      const result=await runChapterDownloadBatch(selected,{
        signal:task.signal,
        save:async item=>{
          if(known.has(item.key))return 'skipped';
          const text=await observedNovelChapter(row.source,item.chapter.path,task.signal);
          const {saved,created}=await storeNovelDownload(row.source,{...row.novel,name:row.edition.name},item.chapter,text,task.signal);
          known.add(item.key);
          if(controller.current===task)setDownloads(rows=>[saved,...rows.filter(download=>download.id!==saved.id)]);
          return created?'saved':'skipped';
        },
        report:progress=>{if(batch&&controller.current===task)setBatchProgress(progress);},
        stopOnFailure:reason=>reason instanceof Error&&
          ['lnreader-site-rate-limited','lnreader-site-denied','lnreader-site-moved','novel-download-storage'].includes(reason.message),
      });
      if(controller.current!==task)return;
      if(batch){
        setBatchProgress(result);
        const finished=new Set([...result.saved,...result.skipped]);
        setChapterSelection(previous=>new Set([...previous].filter(key=>!finished.has(key))));
      } else if(result.failed.length)setProblem(sourceError(result.failed[0].reason));
      else if(result.saved.length)setMessage(t`Chapter saved for offline reading.`);
      else if(result.skipped.length)setMessage(t`This chapter is already available offline.`);
    } catch (reason) {
      if(!task.signal.aborted)setProblem(sourceError(reason));
      else if(batch&&controller.current===task)setMessage(t`Batch stopped before any chapters were saved.`);
    }
    finally {
      if(batch&&controller.current===task)requestAnimationFrame(()=>{
        const select=selectVisibleDownloads.current;
        if(select&&!select.disabled)select.focus({preventScroll:true});
        else workTitle.current?.focus({preventScroll:true});
      });
      stop(task);
    }
  }
  async function openDownloaded(saved:NovelDownload) {
    const task=start('offline');
    try {
      const chapter=await readDownloadedNovelChapter(saved.id);
      task.signal.throwIfAborted();
      if(!chapter)throw Error('novel-download-missing');
      const noteScope=chapterNoteScope(saved.source,saved.novel,saved.chapter);
      const font=novelEditionAppearance(readerPreferences,editionPreferences,noteScope?.edition).font;
      if(novelFontId(font))await prepareNovelFont(font).catch(()=>{});
      task.signal.throwIfAborted();
      // Offline rendering is independent of the installed source: do not
      // construct a guest, fetch cover art, or resolve a newer edition.
      setDetail(null);setReading({chapter:saved.chapter,blocks:chapter.blocks,at:chapter.at,offlineTitle:saved.novel.name,
        noteScope,
        download:{id:saved.id,savedAt:chapter.savedAt}});lastParagraph.current=chapter.at;
      setFindOpen(false);setFindText('');setActiveMatch(-1);setDeskTab('contents');setConfirmDownload(null);
    } catch { if(!task.signal.aborted)setProblem(t`Could not open this saved chapter. The local copy may be missing.`); }
    finally { stop(task); }
  }
  async function deleteDownloaded(saved:NovelDownload) {
    const task=start('remove-download');
    try {
      await removeNovelDownload(saved.id);
      task.signal.throwIfAborted();
      setDownloads(rows=>rows.filter(item=>item.id!==saved.id));setConfirmDownload(null);
      setMessage(t`Download removed from this device.`);
      workTitle.current?.focus();
    } catch { if(!task.signal.aborted)setProblem(t`Could not remove this download.`); }
    finally { stop(task); }
  }
  function returnToEdition() {
    if(document.fullscreenElement===document.documentElement)void document.exitFullscreen().catch(()=>{});
    if(reading?.offlineTitle){setReading(null);setProblem('');return;}
    if(!detail||!reading)return;
    const link=siteLink(detail,reading.chapter,lastParagraph.current);
    if(detail.shelfId)onProgress(detail.shelfId,link);
    setDetail({...detail,resume:link});
    const current=detail.edition.chapters.find(chapter=>chapter.path===reading.chapter.path);
    if(current&&!chapterMatches(current,chapterQuery.trim().toLocaleLowerCase()))setChapterQuery('');
    returnToChapter.current=true;setReading(null);setProblem('');
  }
  const clearPassageTarget=useCallback(()=>{
    window.clearTimeout(passageTimer.current);
    if(passageTarget.current&&globalThis.CSS?.highlights?.get('tsugi-novel-passage-target')===passageTarget.current)
      CSS.highlights.delete('tsugi-novel-passage-target');
    passageTarget.current=null;
  },[]);
  const jumpToPassage=useCallback((quote:ReadingQuote,align:'start'|'center'='center')=>{
    const body=annotationBody.current,frame=readingViewport.current;
    if(!body||!frame)return false;
    const resolved=resolveReadingQuote(body.textContent??'',quote);
    const range=resolved.kind==='resolved'?noteTextRange(body,resolved.from,resolved.to):undefined;
    if(!range||!scrollReaderRange(body,range,frame,align))return false;
    clearPassageTarget();
    if(globalThis.CSS?.highlights&&typeof Highlight!=='undefined'){
      const target=new Highlight(range);target.priority=1;passageTarget.current=target;
      CSS.highlights.set('tsugi-novel-passage-target',target);
      passageTimer.current=window.setTimeout(clearPassageTarget,3200);
    }
    return true;
  },[clearPassageTarget]);
  useEffect(()=>{
    if(!reading||!active)return;
    const update=(event:StorageEvent)=>{
      if(event.key&&event.key!==NOVEL_POSITION_MARKS_KEY)return;
      try{setPositionMarks(readNovelPositionMarks());}catch{/* Preserve the readable current snapshot. */}
    };
    window.addEventListener('storage',update);
    return()=>{window.removeEventListener('storage',update);clearPassageTarget();};
  },[active,reading,clearPassageTarget]);
  useEffect(()=>()=>window.clearTimeout(bookmarkNoticeTimer.current),[]);
  useEffect(()=>{
    setBookmarkNotice('');
    window.clearTimeout(bookmarkNoticeTimer.current);
    if(!reading){
      readerWasOpen.current=false;
      setSettingsOpen(false);
      setDeskNav(window.matchMedia('(min-width: 881px)').matches);
      setDeskTab('contents');
      setDeskSettingsTab('type');
      setFocusMode(false);
      return;
    }
    if(!readerWasOpen.current){
      readerWasOpen.current=true;
      setSettingsOpen(window.matchMedia('(min-width: 881px)').matches);
      setSettingsScope(reading.noteScope&&editionPreferences.has(reading.noteScope.edition)?'novel':'all');
    }
    const request=requestAnimationFrame(()=>{
      let quote=reading.atQuote||undefined;
      const scope=reading.noteScope;
      if(!quote&&reading.atQuote!==false&&scope)try{
        quote=readNovelPositionMarks().find(row=>row.kind==='resume'&&row.edition===scope.edition&&row.section===scope.section)?.quote;
      }catch{/* Existing paragraph checkpoint still works. */}
      if(!quote||!jumpToPassage(quote,'start')){
        if(reading.at)reader.current?.querySelector('[data-paragraph="'+reading.at+'"]')?.scrollIntoView({block:'start'});
        else readingViewport.current?.scrollTo({top:0,behavior:'instant'});
        if(quote)setProblem(t`The saved passage no longer matches. Opened at the saved paragraph instead.`);
      }
      chapterField.current?.focus({preventScroll:true});
    });
    return()=>cancelAnimationFrame(request);
    // Opening the reader decides the initial panel state; an appearance change never reopens it.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[reading]);
  const scrollFrame=useCallback(()=>readingViewport.current??novelScrollFrame(reader.current),[]);
  const captureReadingParagraph=useCallback(()=>{
    const frame=readingViewport.current;
    const rows=annotationBody.current?.querySelectorAll<HTMLElement>('[data-paragraph]');
    if(!frame||!rows?.length)return lastParagraph.current;
    const top=frame.getBoundingClientRect().top+(Number.parseFloat(getComputedStyle(rows[0]).scrollMarginTop)||0);
    let lo=0, hi=rows.length;
    while(lo<hi){const middle=(lo+hi)>>1;if(rows[middle].getBoundingClientRect().bottom>=top)hi=middle;else lo=middle+1;}
    return Math.min(lo,rows.length-1);
  },[]);
  async function goHome() {
    if(!home||busy||goingHome||!reading)return;
    const paragraph=captureReadingParagraph();
    setGoingHome(true);
    try {
      if(reading.download)await flushOfflinePosition.current?.(paragraph);
      else if(detail?.shelfId){
        lastParagraph.current=paragraph;
        onProgress(detail.shelfId,siteLink(detail,reading.chapter,paragraph));
      }
      if(document.fullscreenElement===document.documentElement)void document.exitFullscreen().catch(()=>{});
      home();
    } catch {setProblem(t`Could not save your reading position. Try again before leaving.`);}
    finally {setGoingHome(false);}
  }
  useEffect(()=>{
    const frame=readingViewport.current, article=reader.current;
    if(!reading||!frame||!article)return;
    let pending=0;
    const schedule=()=>{if(!pending)pending=requestAnimationFrame(()=>{
      pending=0;
      const travel=novelChapterScrollRange(article,frame);
      setChapterScrollable(travel>1);
      setChapterPercent(travel>1?Math.round(Math.max(0,Math.min(1,frame.scrollTop/travel))*100):100);
      setCurrentParagraph(captureReadingParagraph());
    });};
    const resize=new ResizeObserver(schedule);
    resize.observe(article);resize.observe(frame);
    frame.addEventListener('scroll',schedule,{passive:true});schedule();
    return()=>{resize.disconnect();frame.removeEventListener('scroll',schedule);if(pending)cancelAnimationFrame(pending);};
  },[reading,captureReadingParagraph]);
  useEffect(()=>{
    if(!reading)return;
    const sync=()=>setFullscreen(document.fullscreenElement===document.documentElement);
    const compact=window.matchMedia('(min-width: 881px)');
    const collapse=()=>{setCompactDesk(!compact.matches);setDeskNav(false);setSettingsOpen(false);};
    document.addEventListener('fullscreenchange',sync);
    compact.addEventListener('change',collapse);
    return()=>{document.removeEventListener('fullscreenchange',sync);compact.removeEventListener('change',collapse);};
  },[reading]);
  function readAloud() {
    if(speech.speaking){speech.togglePaused();return;}
    if(!reading)return;
    const index=captureReadingParagraph();
    const paragraph=annotationBody.current?.querySelector<HTMLElement>('[data-paragraph="'+index+'"]');
    const frame=readingViewport.current;
    let offset=0;
    // A long block can cross several viewports. Start from its first visible
    // line, without changing the saved paragraph-oriented resume location.
    if(paragraph&&frame){
      const top=frame.getBoundingClientRect().top+(Number.parseFloat(getComputedStyle(paragraph).scrollMarginTop)||0);
      if(paragraph.getBoundingClientRect().top<top){
        const text=reading.blocks[index]??'';
        let lo=0,hi=Math.max(0,text.length-1);
        while(lo<hi){
          const middle=(lo+hi)>>1;
          const rect=noteTextRange(paragraph,middle,middle+1)?.getBoundingClientRect();
          if(rect&&rect.height>0&&rect.bottom<=top)lo=middle+1;
          else hi=middle;
        }
        const prefix=/[\p{L}\p{M}\p{N}'’]+$/u.exec(text.slice(Math.max(0,lo-48),lo));
        offset=prefix&&/[\p{L}\p{M}\p{N}'’]/u.test(text[lo]??'')?lo-prefix[0].length:lo;
      }
    }
    speech.start(reading.blocks,index,offset);
  }
  const followingNarration=speech.speaking&&!speech.paused&&speech.followEnabled&&!speech.followSuspended;
  const suspendNarrationFollow=useCallback(()=>{
    if(followingNarration)speech.suspendFollow();
  },[followingNarration,speech.suspendFollow]);
  useEffect(()=>{
    const frame=readingViewport.current,body=annotationBody.current;
    if(!followingNarration||!frame||!body)return;
    const onSelection=()=>{
      const selection=body.ownerDocument.getSelection();
      if(selection&&!selection.isCollapsed&&selection.anchorNode&&body.contains(selection.anchorNode))suspendNarrationFollow();
    };
    frame.addEventListener('wheel',suspendNarrationFollow,{passive:true});
    frame.addEventListener('touchmove',suspendNarrationFollow,{passive:true});
    body.ownerDocument.addEventListener('selectionchange',onSelection);
    return()=>{
      frame.removeEventListener('wheel',suspendNarrationFollow);
      frame.removeEventListener('touchmove',suspendNarrationFollow);
      body.ownerDocument.removeEventListener('selectionchange',onSelection);
    };
  },[followingNarration,suspendNarrationFollow]);
  useEffect(()=>{
    const frame=readingViewport.current,body=annotationBody.current;
    if(!followingNarration||!frame||!body||!speech.passage)return;
    const {index,offset}=speech.passage;
    const paragraph=body.querySelector<HTMLElement>('[data-paragraph="'+index+'"]');
    if(!paragraph)return;
    const selection=body.ownerDocument.getSelection();
    if(selection&&!selection.isCollapsed&&selection.anchorNode&&body.contains(selection.anchorNode)){
      suspendNarrationFollow();return;
    }
    const size=((paragraph.textContent??'').codePointAt(offset)??0)>0xffff?2:1;
    const line=Array.from(noteTextRange(paragraph,offset,offset+size)?.getClientRects()??[]).find(rect=>rect.width>0&&rect.height>0);
    if(!line)return;
    const top=line.top-frame.getBoundingClientRect().top;
    if(top>=8&&top+line.height<=frame.clientHeight-24)return;
    const reduced=window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    frame.scrollTo({top:frame.scrollTop+top-Math.min(120,frame.clientHeight*.22),behavior:reduced?'instant':'smooth'});
    // Stop only an animation we just started, including on manual intervention.
    if(!reduced)return()=>frame.scrollTo({top:frame.scrollTop,behavior:'instant'});
  },[followingNarration,speech.passage,suspendNarrationFollow]);
  function scrollChapter(by:number) {
    suspendNarrationFollow();
    const frame=readingViewport.current;
    if(frame)frame.scrollBy({top:by*frame.clientHeight*.86,behavior:'instant'});
  }
  function seekChapter(value:number) {
    suspendNarrationFollow();
    const frame=readingViewport.current,article=reader.current;
    if(frame&&article)frame.scrollTo({top:novelChapterScrollRange(article,frame)*value/100,behavior:'instant'});
  }
  async function toggleFullscreen() {
    try {
      if(document.fullscreenElement===document.documentElement)await document.exitFullscreen();
      else await document.documentElement.requestFullscreen();
    } catch { setProblem(t`Fullscreen is not available here.`); }
  }
  function rememberReadingAnchor() {
    const scroller=scrollFrame();
    const top=scroller instanceof HTMLElement?scroller.getBoundingClientRect().top:0;
    const rows=reader.current?.querySelectorAll<HTMLElement>('[data-paragraph]');
    const block=rows&&Array.from(rows).find(row=>row.getBoundingClientRect().bottom>=top+100);
    anchor.current=block?{block,top:block.getBoundingClientRect().top,scroller}:null;
  }
  function changeEditionAppearance(value?:NovelReaderPreferences) {
    if(!readingEdition)return;
    try {
      const next = saveNovelEditionAppearance(localStorage,readingEdition,readerPreferences,value);
      if(editionPreferences.has(readingEdition)||next.has(readingEdition))rememberReadingAnchor();
      setEditionPreferences(next);setSettingsProblem('');
    } catch { setSettingsProblem(t`These settings could not be saved for this novel.`); }
  }
  function changeReadingAppearance(next:NovelReaderPreferences) {
    if(settingsScope==='novel'&&readingEdition){changeEditionAppearance(next);return;}
    rememberReadingAnchor();
    onReaderPreferencesChange(next);
  }
  useLayoutEffect(()=>{
    const saved=anchor.current;
    anchor.current=null;
    if(saved?.block.isConnected) saved.scroller.scrollBy({top:saved.block.getBoundingClientRect().top-saved.top,behavior:'instant'});
  },[chapterPreferences,deskNav,settingsOpen,focusMode]);
  function openSettings() {
    rememberReadingAnchor();
    if(settingsOpen){setSettingsOpen(false);return;}
    setSettingsScope(readingEdition&&editionPreferences.has(readingEdition)?'novel':'all');
    setSettingsProblem('');
    if(!window.matchMedia('(min-width: 881px)').matches)setDeskNav(false);
    setFocusMode(false);setSettingsOpen(true);
  }
  function closeSettings() {
    rememberReadingAnchor();
    setSettingsOpen(false);
    settingsButton.current?.focus({preventScroll:true});
  }
  function preserveSelectedText(event:{preventDefault():void}) {
    const selection=window.getSelection();
    if(selection&&!selection.isCollapsed&&annotationBody.current?.contains(selection.anchorNode))event.preventDefault();
  }
  function switchDeskTab(tab:typeof deskTab) {
    if(!deskNav||focusMode)rememberReadingAnchor();
    setFocusMode(false);setDeskNav(true);setDeskTab(tab);
    if(!window.matchMedia('(min-width: 881px)').matches)setSettingsOpen(false);
    if(tab==='search'){
      setFindOpen(true);
      requestAnimationFrame(()=>findInput.current?.focus({preventScroll:true}));
    } else {
      setFindOpen(false);setFindText('');setActiveMatch(-1);
    }
  }
  function closeDeskNav() {
    if(!compactDesk)rememberReadingAnchor();
    setDeskNav(false);setFindOpen(false);setFindText('');setActiveMatch(-1);
    navButton.current?.focus({preventScroll:true});
  }
  useEffect(()=>{
    const scope=reading?.noteScope;
    const notebook=notebookLauncher.current?.querySelector('dialog');
    if(!scope||!deskNav||deskTab!=='notes')return;
    const refresh=()=>{
      try{setDeskNotes(loadReadingNotes(localStorage).notes.filter(note=>sameNoteScope(note.scope,scope)));}
      catch{setDeskNotes([]);}
    };
    const external=(event:StorageEvent)=>{if(!event.key||event.key===READING_NOTES_KEY)refresh();};
    refresh();
    notebook?.addEventListener('close',refresh);
    window.addEventListener('storage',external);window.addEventListener(READING_NOTES_CHANGED,refresh);
    return()=>{notebook?.removeEventListener('close',refresh);window.removeEventListener('storage',external);window.removeEventListener(READING_NOTES_CHANGED,refresh);};
  },[reading,deskNav,deskTab]);
  function jumpFromNotebook(quote:ReadingQuote) {
    suspendNarrationFollow();
    if(compactDesk)setDeskNav(false);
    requestAnimationFrame(()=>{
      if(!jumpToPassage(quote))setProblem(t`Passage not found in this chapter.`);
      readingViewport.current?.focus({preventScroll:true});
    });
  }
  function performPassageAction(action:'highlight'|'bookmark'|'resume'|'note',quote:ReadingQuote) {
    const scope=reading?.noteScope,body=annotationBody.current;
    if(!scope||!body||!reading)return t`This chapter is not open.`;
    const resolved=resolveReadingQuote(body.textContent??'',quote);
    const passage=resolved.kind==='resolved'?noteTextRange(body,resolved.from,resolved.to):undefined;
    const paragraph=Number(passage?.startContainer.parentElement?.closest<HTMLElement>('[data-paragraph]')?.dataset.paragraph);
    if(!Number.isSafeInteger(paragraph)||paragraph<0||paragraph>=reading.blocks.length)return t`Passage not found in this chapter.`;
    try{
      if(action==='highlight')return notebookActions.current?.highlight(quote)?t`Passage highlighted.`:t`Could not save this highlight.`;
      if(action==='note'){
        if(!notebookActions.current)return t`Could not open the reading notebook.`;
        notebookActions.current.note(quote,readingViewport.current??undefined);return;
      }
      const mark={edition:scope.edition,section:scope.section,paragraph,at:Date.now(),quote};
      if(action==='resume'){
        setPositionMarks(saveNovelResumeLine({...mark,kind:'resume'}));
        if(detail?.shelfId)onProgress(detail.shelfId,siteLink(detail,reading.chapter,paragraph));
        return t`Resume line saved. This chapter reopens here until you clear it in Marks.`;
      }
      const bookmark={...mark,kind:'bookmark' as const};
      const next=toggleNovelPositionMark(bookmark);
      setPositionMarks(next);
      return next.some(row=>novelPositionMarkKey(row)===novelPositionMarkKey(bookmark))?t`Passage bookmarked.`:t`Passage bookmark removed.`;
    }catch{return t`Could not save this passage on this device.`;}
  }
  function toggleFocusMode() {
    rememberReadingAnchor();
    if(!focusMode){setDeskNav(false);setSettingsOpen(false);setFindOpen(false);setFindText('');setActiveMatch(-1);}
    setFocusMode(value=>!value);
  }
  function bookmarkPosition() {
    const scope=reading?.noteScope;
    if(!scope||busy)return;
    const paragraph=captureReadingParagraph();
    const mark={edition:scope.edition,section:scope.section,paragraph,at:Date.now()};
    try {
      const next=toggleNovelPositionMark(mark);
      setCurrentParagraph(paragraph);setPositionMarks(next);
      const saved=next.some(row=>novelPositionMarkKey(row)===novelPositionMarkKey(mark));
      const number=paragraph+1;
      setBookmarkNotice(saved?t`Paragraph ${number} bookmarked. Find it in Marks.`:t`Bookmark for paragraph ${number} removed.`);
      window.clearTimeout(bookmarkNoticeTimer.current);
      bookmarkNoticeTimer.current=window.setTimeout(()=>setBookmarkNotice(''),4200);
    }
    catch {setProblem(t`Could not change the local reading position bookmark.`);}
  }
  useEffect(()=>{
    if(!active||!reading||!detail?.shelfId||!reader.current)return;
    const scroll=scrollFrame(),blocks=reader.current.querySelectorAll('[data-paragraph]');
    const inset=blocks.length?(Number.parseFloat(getComputedStyle(blocks[0]).scrollMarginTop)||0):0;
    let position=lastParagraph.current, persisted=position, savedAt=0;
    let pending:number|undefined;
    const flush=()=>{
      if(pending!==undefined)window.clearTimeout(pending);
      pending=undefined;
      // Leaving flushes the latest old position, but a newly opened
      // chapter already owns the shelf's resume entry.
      if(liveReading.current!==reading||lastParagraph.current===persisted)return;
      savedAt=Date.now();
      persisted=lastParagraph.current;
      onProgress(detail.shelfId!,siteLink(detail,reading.chapter,persisted));
    };
    const remember=()=>{
      const top=(scroll instanceof HTMLElement?scroll.getBoundingClientRect().top:0)+inset;
      let lo=0,hi=blocks.length;
      while(lo<hi){const middle=(lo+hi)>>1;if(blocks[middle].getBoundingClientRect().bottom>=top)hi=middle;else lo=middle+1;}
      if(lo>=blocks.length)return;
      position=lo;
      // Chapter list can be clicked before the asynchronous write fires.
      lastParagraph.current=lo;
      if(pending!==undefined||position===persisted)return;
      const remaining=250-(Date.now()-savedAt);
      if(remaining>0)pending=window.setTimeout(flush,remaining);else flush();
    };
    scroll.addEventListener('scroll',remember,{passive:true});
    window.addEventListener('pagehide',flush);
    return()=>{
      scroll.removeEventListener('scroll',remember);
      window.removeEventListener('pagehide',flush);
      flush();
    };
    // Progress is attached to one open edition and chapter.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[active,detail,reading,scrollFrame]);
  useEffect(()=>{
    if(!active||!reading?.download||!reader.current)return;
    const {id,savedAt}=reading.download;
    const scroll=scrollFrame(), blocks=reader.current.querySelectorAll('[data-paragraph]');
    const inset=blocks.length?(Number.parseFloat(getComputedStyle(blocks[0]).scrollMarginTop)||0):0;
    let latest=reading.at, persisted=reading.at, writtenAt=0;
    let pending:number|undefined;
    let writes=Promise.resolve();
    const flush=()=>{
      if(pending!==undefined)window.clearTimeout(pending);
      pending=undefined;
      if(latest===persisted)return;
      const position=latest;
      persisted=position;writtenAt=Date.now();
      const attempt=writes.then(()=>saveNovelDownloadPosition(id,savedAt,position));
      writes=attempt.catch(()=>{if(persisted===position)persisted=-1;});
      return attempt;
    };
    const persistForHome=(paragraph:number)=>{
      latest=paragraph;
      return flush()??writes;
    };
    flushOfflinePosition.current=persistForHome;
    const remember=()=>{
      // Paragraphs are laid out in order. Search their bounds without
      // measuring every line on every scroll of a long chapter.
      // Match the scroll margin used by scrollIntoView when reopening, so a
      // restoration-induced scroll does not move the saved position backwards.
      const top=(scroll instanceof HTMLElement?scroll.getBoundingClientRect().top:0)+inset;
      let lo=0, hi=blocks.length;
      while(lo<hi){const middle=(lo+hi)>>1;if(blocks[middle].getBoundingClientRect().bottom>=top)hi=middle;else lo=middle+1;}
      if(lo>=blocks.length)return;
      latest=lo;
      if(pending!==undefined||latest===persisted)return;
      const remaining=250-(Date.now()-writtenAt);
      if(remaining>0)pending=window.setTimeout(flush,remaining);else flush();
    };
    scroll.addEventListener('scroll',remember,{passive:true});
    window.addEventListener('pagehide',flush);
    return()=>{
      if(flushOfflinePosition.current===persistForHome)flushOfflinePosition.current=null;
      scroll.removeEventListener('scroll',remember);window.removeEventListener('pagehide',flush);flush();
    };
  },[active,reading]);
  const repoPublisher=repoName?new URL(repoName).pathname.split('/').slice(1,3).join('/'):'';
  const chosen=installedIndex.get(selection);
  const visibleSources=installed.filter(row=>[row.name,row.language].join(' ').toLocaleLowerCase().includes(sourceFilter.trim().toLocaleLowerCase()));
  const screen=reading?'reader':detail?'detail':tab==='extensions'?'extensions':tab==='downloads'?'downloads':chosen?'source':'sources';
  const editionKey=detail?resultKey(detail):'';
  const downloadEditionKey=detail?JSON.stringify([editionKey,detail.source.digest]):'';
  useEffect(()=>{
    setChapterSelection(new Set());setBatchProgress(null);
  },[active,downloadEditionKey]);
  useEffect(()=>{
    if(!active||screen==='reader')return;
    if(returnToChapter.current&&screen==='detail'){
      returnToChapter.current=false;
      const current=chapterList.current?.querySelector<HTMLButtonElement>('[aria-current="location"]');
      if(current){current.focus({preventScroll:true});current.scrollIntoView({block:'center'});return;}
    }
    if(lastCard.current&&(screen==='source'||screen==='sources')){
      const card=Array.from(resultsList.current?.querySelectorAll<HTMLButtonElement>('button[data-novel-candidate]')??[])
        .find(node=>node.dataset.novelCandidate===lastCard.current);
      if(card){card.focus({preventScroll:true});card.scrollIntoView({block:'nearest'});return;}
    }
    workTitle.current?.focus();
  },[active,screen,editionKey]);
  const resume=detail?.resume;
  const priorChapter=resume?.chapter&&detail&&canFetchNovelURL(resume.chapter,detail.source.sourceOrigin)
    ? detail.edition.chapters.find(ch=>ch.path===resume.chapter) ?? {path:resume.chapter,name:resume.chapterName??t`Saved chapter`}
    : undefined;
  const readIndex=reading&&detail?detail.edition.chapters.findIndex(ch=>ch.path===reading.chapter.path):-1;
  useEffect(()=>{
    if(!deskNav||deskTab!=='contents'||!reading)return;
    const raf=requestAnimationFrame(()=>deskContents.current?.querySelector('[aria-current="location"]')?.scrollIntoView({block:'nearest'}));
    return()=>cancelAnimationFrame(raf);
  },[deskNav,deskTab,reading]);
  const currentChapter=detail&&(lastOpened?.edition===resultKey(detail)?lastOpened.path:priorChapter?.path);
  const chapterTerm=chapterQuery.trim().toLocaleLowerCase();
  const visibleChapters=detail?.edition.chapters.filter(chapter=>chapterMatches(chapter,chapterTerm))??[];
  const chapterRows=chapterOrder==='reverse'?[...visibleChapters].reverse():visibleChapters;
  const visibleDownloadKeys=detail?chapterRows.filter(chapter=>!chapterLocked(chapter))
    .map(chapter=>novelChapterKey(detail.source,detail.novel,chapter)).filter(key=>!downloadedKeys.has(key)):[];
  const selectedDownloadChapters=detail?detail.edition.chapters.filter(chapter=>!chapterLocked(chapter)&&
    chapterSelection.has(novelChapterKey(detail.source,detail.novel,chapter))&&!downloadedKeys.has(novelChapterKey(detail.source,detail.novel,chapter))):[];
  const selectedDownloadCount=selectedDownloadChapters.length;
  const batchTotal=batchProgress?.total??0, batchRemaining=batchProgress?.remaining??0;
  const batchCurrentIndex=batchTotal-batchRemaining+1;
  const batchSaved=batchProgress?.saved.length??0, batchSkipped=batchProgress?.skipped.length??0, batchFailed=batchProgress?.failed.length??0;
  const allVisibleDownloads=visibleDownloadKeys.length>0&&visibleDownloadKeys.every(key=>chapterSelection.has(key));
  const someVisibleDownloads=visibleDownloadKeys.some(key=>chapterSelection.has(key));
  useLayoutEffect(()=>{
    if(selectVisibleDownloads.current)selectVisibleDownloads.current.indeterminate=someVisibleDownloads&&!allVisibleDownloads;
  },[allVisibleDownloads,someVisibleDownloads,screen]);
  const primaryChapter=priorChapter&&!chapterLocked(priorChapter)?priorChapter:detail?.edition.chapters.find(chapter=>!chapterLocked(chapter));
  function scrollToCurrent() {
    chapterList.current?.querySelector<HTMLButtonElement>('[aria-current="location"]')?.scrollIntoView({block:'nearest'});
  }
  useLayoutEffect(()=>{
    if(chapterJump.current){chapterJump.current=false;scrollToCurrent();}
  },[chapterQuery]);
  function jumpToCurrent() {
    if(chapterQuery){chapterJump.current=true;setChapterQuery('');return;}
    scrollToCurrent();
  }
  const matches=useMemo(()=>{
    const query=findText.trim().toLocaleLowerCase();
    return !reading||query.length<2?[]:reading.blocks.flatMap((block,index)=>
      block.toLocaleLowerCase().includes(query)?[index]:[]);
  },[findText,reading]);
  const activeParagraph=matches[activeMatch];
  const matchNumber=activeMatch+1;
  const matchCount=matches.length;
  useEffect(()=>{
    if(!findOpen)return;
    findInput.current?.focus({preventScroll:true});
  },[findOpen]);
  function closeFind() {
    setFindOpen(false);setFindText('');setActiveMatch(-1);setDeskTab('contents');
    findButton.current?.focus({preventScroll:true});
  }
  function visitMatch(by:number) {
    if(!matches.length)return;
    const at=activeMatch<0?(by<0?matches.length-1:0):(activeMatch+by+matches.length)%matches.length;
    revealMatch(at);
  }
  function revealMatch(at:number) {
    suspendNarrationFollow();
    setActiveMatch(at);
    if(compactDesk){setDeskNav(false);chapterField.current?.focus({preventScroll:true});}
    reader.current?.querySelector('[data-paragraph="'+matches[at]+'"]')?.scrollIntoView({block:'center'});
  }
  const hasAnotherChapterPage=!!detail&&detail.loadedPage<detail.edition.totalPages;
  async function changeChapter(by:number) {
    if(!detail||!reading||busy||readIndex<0)return;
    const chapter=detail.edition.chapters[readIndex+by];
    if(chapter){if(!chapterLocked(chapter))await readChapter(detail,chapter);else setProblem(t`This chapter is locked by the source.`);return;}
    if(by!==1||!hasAnotherChapterPage)return;
    const task=start('chapter');
    try {
      const row=await fetchChapterPage(detail,task.signal);
      setDetail(row);
      const next=row.edition.chapters[readIndex+1];
      if(next&&!chapterLocked(next))await openChapterText(row,next,task);
      else if(next)setProblem(t`This chapter is locked by the source.`);
      else setProblem(row.loadedPage<row.edition.totalPages?
        t`This page did not return a new chapter. Use Next chapter to try the next page.`:
        t`The source did not return any more chapters.`);
    } catch(reason){if(!task.signal.aborted)setProblem(sourceError(reason));}
    finally{stop(task);}
  }
  const novelTitle=detail?.edition.name??reading?.offlineTitle??t`Light novel`;
  const shownChapter=reading?chapterLabel(reading.chapter):'';
  const sectionNumber=String(readIndex+1).padStart(2,'0');
  const positionMarked=!!reading?.noteScope&&positionMarks.some(row=>!row.kind&&row.paragraph===currentParagraph&&row.edition===reading.noteScope?.edition&&row.section===reading.noteScope?.section);
  const chapterWords=useMemo(()=>reading?.blocks.reduce((sum,block)=>sum+(block.match(/\S+/gu)?.length??0),0)??0,[reading]);
  const minutesLeft=Math.max(1,Math.ceil(chapterWords*(1-chapterPercent/100)/220));
  const visiblePositionMarks=useMemo(()=>{
    const scope=reading?.noteScope;
    if(!reading||!scope)return [];
    const marks=positionMarks.filter(mark=>mark.edition===scope.edition);
    const lookup=new Map<string,SourceChapter>([[scope.section,reading.chapter]]);
    if(detail&&marks.some(mark=>mark.section!==scope.section)){
      const pending=new Set(marks.map(mark=>mark.section));
      for(const row of detail.edition.chapters){
        const id=chapterNoteScope(detail.source,detail.novel,row)?.section;
        if(id&&pending.has(id))lookup.set(id,row);
      }
    }
    return marks.flatMap(mark=>{
      const chapter=lookup.get(mark.section);
      return chapter?[{mark,chapter}]:[];
    });
  },[detail,positionMarks,reading]);
  const markedChapters=useMemo(()=>detail?detail.edition.chapters.filter(chapter=>
    bookmarkedKeys.has(novelBookmarkKey(detail.source,detail.novel,chapter))):[],[detail,bookmarkedKeys]);
  const sourceTitle=target?.title??'';
  const editionOrdinals=new Map<string,number>();
  const matchesPerTitle=new Map<string,NovelCandidate[]>();
  for(const row of results){
    const same=JSON.stringify([row.source.sourceKey,row.novel.name,row.novel.author]);
    const entries=matchesPerTitle.get(same)??[];
    entries.push(row);
    matchesPerTitle.set(same,entries);
  }
  for(const entries of matchesPerTitle.values())if(entries.length>1)entries.forEach((row,index)=>editionOrdinals.set(resultKey(row),index+1));
  const unavailableList=failedSources.map(row=>row.name).join(', ');

  return <section hidden={!active} className="tsugi-novel-workspace" data-ui="lnreader-extensions" data-screen={screen} aria-labelledby="lnreader-extension-heading">
    {message&&<p role="status" className="tsugi-novel-workspace-status">{message}</p>}
    {!reading&&problem&&<p role="alert" className="tsugi-read-error tsugi-novel-workspace-status">{problem}</p>}

    {!reading&&tab==='extensions'&&<>
      <div className="tsugi-reading-list-header tsugi-novel-workspace-heading">
        <h2 id="lnreader-extension-heading" ref={workTitle} tabIndex={-1}><Trans>Extensions</Trans></h2>
        {repoName&&<button type="button" className="tsugi-read-action" aria-expanded={repoOpen} disabled={!!busy}
          onClick={()=>setRepoOpen(open=>!open)}><BrushSliders aria-hidden/><Trans>Extension repository</Trans></button>}
      </div>
      {(!repoName||repoOpen)&&<form className="tsugi-lnreader-repository" aria-label={t`Add a novel repository`} onSubmit={event=>{event.preventDefault();void loadRepo();}}>
        {repositories.length>1&&<label className="tsugi-lnreader-saved-repos"><span><Trans>Saved repositories</Trans></span>
          <select className="tsugi-read-input" aria-label={t`Saved repositories`} value={repositories.includes(repository)?repository:''} onChange={event=>{setRepository(event.target.value);setShowNovelSourcery(false);setProblem('');}}>
            <option value=""><Trans>Enter another repository</Trans></option>
            {repositories.map(url=><option key={url} value={url}>{novelRepositoryLabel(url)}</option>)}
          </select>
        </label>}
        <label><span><Trans>Repository URL</Trans></span><input type="url" required maxLength={1024} className="tsugi-read-input" value={repository} onChange={event=>{setRepository(event.target.value);setShowNovelSourcery(false);}} /></label>
        <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={!!busy}>{repoName===repository?<Trans>Refresh repository</Trans>:<Trans>Load repository</Trans>}</button>
        <a href={LNREADER_PROJECT_URL} target="_blank" rel="noopener noreferrer"><Trans>LNReader project</Trans></a>
      </form>}
      {active&&showNovelSourcery&&(!repoName||repoOpen)&&<NovelSourceryAlternatives onResults={showAlternatives}/>}
      {busy==='repo'&&<p role="status" className="tsugi-novel-feedback"><Trans>Loading repository…</Trans></p>}
      {installed.length>0&&<section className="tsugi-novel-extension-section" aria-labelledby="lnreader-installed-heading">
        <div className="tsugi-reading-list-header tsugi-novel-subheading"><h3 id="lnreader-installed-heading"><Trans>Installed extensions</Trans></h3></div>
        <ul ref={installedList} className="tsugi-novel-source-rows" aria-label={t`Installed novel extensions`}>
          {installed.map(row=>{const name=row.name;return <li key={row.sourceKey} className="tsugi-read-row tsugi-novel-extension-row">
            <FiGrid className="tsugi-novel-source-icon" aria-hidden/>
            <div className="tsugi-novel-row-copy"><strong>{row.name}</strong><small>{row.language} · {row.version}</small></div>
            <div className="tsugi-lnreader-actions"><SourceHealthBadge source={novelHealth(row)} announce /><SourceHealthCheck source={novelHealth(row)} disabled={!!busy} onCheck={()=>void checkNovelSource(row)} /><button type="button" className="tsugi-read-action" disabled={!!busy} data-browse-installed={row.sourceKey} onClick={()=>browseSource(row)}><Trans>Browse</Trans><FiChevronRight aria-hidden/></button>
              <button type="button" className="tsugi-read-action tsugi-novel-secondary" aria-label={t`Uninstall ${name}`} disabled={!!busy} onClick={()=>void remove(row)}><Trans>Uninstall</Trans></button></div>
          </li>;})}
        </ul>
      </section>}
      {repoName&&<section className="tsugi-novel-extension-section" aria-labelledby="lnreader-available-heading">
        <div className="tsugi-reading-list-header tsugi-novel-subheading"><h3 id="lnreader-available-heading" ref={availableTitle} tabIndex={-1}>{filteredRepo?<Trans>LNReader extensions for the same websites</Trans>:<Trans>Available extensions</Trans>}</h3><span className="tsugi-novel-publisher" dir="ltr">{repoPublisher}</span></div>
        {!!installable.length&&<div className="tsugi-reading-filters tsugi-novel-filters">
          <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/><input type="search" aria-label={t`Filter available novel extensions`} placeholder={t`Filter extensions`} value={filter} onChange={event=>{setFilter(event.target.value);setLimit(pageSize);}}/></label>
          <select className="tsugi-read-input" aria-label={t`Extension language`} value={language} onChange={event=>{setLanguage(event.target.value);setLimit(pageSize);}}>
            <option value=""><Trans>All languages</Trans></option>{languages.map(label=><option key={label} value={label}>{label}</option>)}
          </select>
        </div>}
        <ul className="tsugi-novel-source-rows" aria-label={t`Available novel extensions`}>
          {filtered.slice(0,limit).map(row=>{
            const { name }=row;
            const prior=installedIndex.get(row.sourceKey);
            return <li key={row.sourceKey} className="tsugi-read-row tsugi-novel-extension-row">
              <FiGrid className="tsugi-novel-source-icon" aria-hidden/>
              <div className="tsugi-novel-row-copy"><strong>{row.name}</strong><small>{row.language} · {new URL(row.sourceOrigin).hostname}</small></div>
              <button type="button" className="tsugi-read-action" disabled={!!busy} aria-label={prior?t`Update ${name}`:t`Install ${name}`}
                onClick={()=>void install(row)}>{prior?<Trans>Update</Trans>:<Trans>Install</Trans>}</button>
            </li>;
          })}
        </ul>
        {!filtered.length&&<p className="tsugi-novel-feedback">{installable.length?<Trans>No extensions match those filters.</Trans>:<Trans>No other extensions are available from this repository.</Trans>}</p>}
        {limit<filtered.length&&<button type="button" className="tsugi-read-action tsugi-lnreader-more" onClick={()=>setLimit(current=>current+pageSize)}><Trans>Show more extensions</Trans></button>}
      </section>}
    </>}

    {tab==='downloads'&&!reading&&<section aria-labelledby="lnreader-extension-heading">
      <div className="tsugi-reading-list-header tsugi-novel-workspace-heading">
        <h2 id="lnreader-extension-heading" ref={workTitle} tabIndex={-1}><Trans>Novel downloads</Trans></h2>
      </div>
      {downloadState==='loading'&&<p role="status" className="tsugi-novel-feedback"><Trans>Loading saved chapters…</Trans></p>}
      {downloadState==='error'&&<p role="alert" className="tsugi-read-error"><Trans>Could not load saved chapters on this device.</Trans></p>}
      {downloadState==='ready'&&downloads.length===0&&<div className="tsugi-reading-empty"><BrushDownload aria-hidden/>
        <h3><Trans>No saved chapters</Trans></h3><p><Trans>Use the download button beside a chapter bookmark to read it offline.</Trans></p>
        <button type="button" className="tsugi-read-action tsugi-series-primary" onClick={()=>onTabChange('browse')}><Trans>Browse sources</Trans></button>
      </div>}
      {downloads.length>0&&<ul className="tsugi-novel-source-rows" aria-label={t`Saved novel chapters`}>
        {downloads.map(saved=><li key={saved.id} className="tsugi-read-row tsugi-novel-extension-row tsugi-novel-download-row">
          <BrushDownload className="tsugi-novel-source-icon" aria-hidden/>
          <div className="tsugi-novel-row-copy"><strong><bdi>{saved.chapter.name}</bdi></strong><small><bdi>{saved.novel.name}</bdi> · <bdi>{saved.source.name}</bdi></small></div>
          <div className="tsugi-lnreader-actions">
            {confirmDownload===saved.id?<>
              <button type="button" className="tsugi-read-action" disabled={!!busy} onClick={()=>void deleteDownloaded(saved)}><Trans>Confirm removal</Trans></button>
              <button type="button" className="tsugi-read-action" disabled={!!busy} onClick={()=>setConfirmDownload(null)}><Trans>Cancel</Trans></button>
            </>:<>
              <button type="button" className="tsugi-read-action" disabled={!!busy} onClick={()=>void openDownloaded(saved)}><Trans>Read offline</Trans><FiChevronRight aria-hidden/></button>
              <button type="button" className="tsugi-read-action tsugi-novel-secondary" disabled={!!busy} onClick={()=>setConfirmDownload(saved.id)}><Trans>Remove download</Trans></button>
            </>}
          </div>
        </li>)}
      </ul>}
    </section>}

    {!detail&&tab==='browse'&&<>
      <div className="tsugi-reading-list-header tsugi-novel-workspace-heading">
        {chosen&&<button type="button" className="tsugi-read-action" onClick={resetBrowse}><FiArrowLeft aria-hidden/><Trans>Sources</Trans></button>}
        {!chosen&&target&&<button type="button" className="tsugi-read-action" onClick={()=>{resetBrowse();clearTarget();}}><FiArrowLeft aria-hidden/><Trans>Back to shelf</Trans></button>}
        <h2 id="lnreader-extension-heading" ref={workTitle} tabIndex={-1}>{chosen?.name??(target?<Trans>Find a source for {sourceTitle}</Trans>:<Trans>Installed sources</Trans>)}</h2>
        {chosen?<><SourceHealthBadge source={novelHealth(chosen)} announce /><button type="button" className="tsugi-read-action" disabled={!!busy} onClick={()=>{setQuery('');void search('',chosen.sourceKey);}}><Trans>Popular</Trans></button></>:
          !!installed.length&&<button type="button" className="tsugi-read-action" onClick={()=>onTabChange('extensions')}><FiGrid aria-hidden/><Trans>Browse extensions</Trans></button>}
      </div>
      {!loaded&&<p className="tsugi-novel-feedback" role="status"><Trans>Loading installed sources…</Trans></p>}
      {loaded&&!installed.length&&<div className="tsugi-reading-empty"><BrushCompass aria-hidden/><h3><Trans>No installed sources yet.</Trans></h3>
        <p><Trans>Install an extension to browse its novels and read chapters.</Trans></p>
        <button className="tsugi-read-action tsugi-series-primary" type="button" onClick={()=>onTabChange('extensions')}><Trans>Find extensions</Trans></button></div>}
      {!!installed.length&&<form className="tsugi-lnreader-browse tsugi-novel-filters" onSubmit={event=>{event.preventDefault();void search(query,selection);}} aria-label={t`Search installed novel sources`}>
        <CompactSearch ref={titleField} fieldClass="grow" type="search" maxLength={220} value={query} aria-label={t`Novel title or author`}
          placeholder={chosen?t`Search this source`:t`Search titles across sources`} onChange={event=>setQuery(event.target.value)}/>
        <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={!!busy||(!selection&&query.trim().length<2)}>{query.trim().length>=2?<Trans>Search</Trans>:chosen?<Trans>Browse</Trans>:<Trans>Search</Trans>}</button>
        {!chosen&&resultQuery!==null&&<button type="button" className="tsugi-read-action" onClick={resetBrowse}><Trans>Clear search</Trans></button>}
      </form>}
      {!chosen&&!target&&resultQuery===null&&!!installed.length&&<>
        {installed.length>5&&<div className="tsugi-reading-filters tsugi-novel-filters tsugi-novel-source-filter">
          <CompactSearch fieldClass="grow" type="search" aria-label={t`Filter installed sources`} placeholder={t`Filter installed sources`} value={sourceFilter} onChange={event=>setSourceFilter(event.target.value)}/>
        </div>}
        <ul className="tsugi-novel-source-rows" aria-label={t`Installed novel sources`}>
          {visibleSources.map(row=><li key={row.sourceKey}><button type="button" className="tsugi-read-row tsugi-novel-source-link" disabled={!!busy}
            onClick={()=>browseSource(row)}><BrushCompass className="tsugi-novel-source-icon" aria-hidden/><span className="tsugi-novel-row-copy">
              <strong>{row.name}</strong><small>{row.language}</small></span><SourceHealthBadge source={novelHealth(row)} /><FiChevronRight aria-hidden/></button></li>)}
        </ul>
        {!visibleSources.length&&<p className="tsugi-novel-feedback"><Trans>No sources match these filters.</Trans></p>}
      </>}
      {busy==='search'&&<div className="tsugi-lnreader-actions">
        <p className="tsugi-novel-feedback" role="status">{resultQuery?<Trans>Searching {sourceProgress}…</Trans>:<Trans>Loading titles…</Trans>}</p>
        <button type="button" className="tsugi-read-action" onClick={cancelSearch}><Trans>Cancel search</Trans></button>
      </div>}
      {busy==='edition'&&<p role="status" className="tsugi-novel-feedback"><Trans>Opening title and chapters…</Trans></p>}
      {!!failedSources.length&&<p className="tsugi-novel-feedback" role="status">{failedSources.length===1 ? unavailableList+': '+sourceError(failedSources[0].reason) : <Trans>Sources unavailable: {unavailableList}</Trans>}</p>}
      {!busy&&resultQuery!==null&&!results.length&&!failedSources.length&&<p className="tsugi-novel-feedback"><Trans>No titles matched.</Trans></p>}
      {!!results.length&&<ul ref={resultsList} className="tsugi-manga-grid tsugi-novel-covers-grid" aria-label={t`Matching source editions`}>
        {results.map(row=>{
          const name=row.novel.name,key=resultKey(row),ordinal=editionOrdinals.get(key);
          return <li key={key} data-source-edition={row.novel.path}>
            <button type="button" className="tsugi-manga-card tsugi-novel-cover-card" data-novel-candidate={key} disabled={busy==='edition'} aria-label={t`View chapters for ${name}`}
              onClick={()=>{lastCard.current=key;void open(row);}}>
              <LNSourceCover source={row.source} cover={row.novel.cover} enabled={active&&busy!=='edition'}/>
              <span className="tsugi-manga-title" title={name}><bdi>{name}</bdi></span>
              <small>{[row.novel.author,!chosen&&row.source.name,ordinal?t`Listing ${ordinal}`:undefined].filter(Boolean).join(' · ')}</small>
            </button>
          </li>;
        })}
      </ul>}
      {searchSource&&resultQuery!==null&&(results.length>0||resultPage>1)&&<div className="tsugi-novel-pagination">
        <button type="button" className="tsugi-read-action" disabled={!!busy||resultPage<=1} onClick={()=>void search(resultQuery,searchSource,installed,resultPage-1)}><Trans>Previous results</Trans></button>
        <span aria-live="polite"><Trans>Page {resultPage}</Trans></span>
        <button type="button" className="tsugi-read-action" disabled={!!busy||!results.length||resultPage>=100} onClick={()=>void search(resultQuery,searchSource,installed,resultPage+1)}><Trans>More results</Trans></button>
      </div>}
    </>}

    {detail&&!reading&&<div className="tsugi-novel-edition">
      <div className="tsugi-lnreader-actions tsugi-novel-detail-back"><DetailBackButton label={results.length?t`Back to results`:target?t`Back to source search`:t`Back to sources`} disabled={!!busy} onClick={()=>{setDetail(null);setProblem('');setMessage('');}}/></div>
      <div className="tsugi-series-layout">
        <aside className="tsugi-manga-detail yomi-series-hero tsugi-novel-series-hero reader-edition-hero" data-long-title={detail.edition.name.length>80||/\S{29,}/u.test(detail.edition.name)||undefined}>
          <NovelEditionCover key={resultKey(detail)+':'+detail.edition.cover} source={detail.source} edition={detail.edition} active={active} catalogueId={detail.shelfId&&detail.shelfId===target?.id?target.catalogueId:undefined}/>
          <div className="min-w-0">
            <p className="tsugi-novel-edition-source">{detail.source.name}{detail.edition.author&&<> · <bdi>{detail.edition.author}</bdi></>}</p>
            <h2 className="tsugi-novel-edition-title" id="lnreader-extension-heading" ref={workTitle} tabIndex={-1}><bdi>{detail.edition.name}</bdi></h2>
            {target&&!detail.shelfId&&<p className="tsugi-novel-edition-source"><Trans>Linking to {sourceTitle}</Trans></p>}
            <div className="tsugi-series-actions tsugi-lnreader-actions">
              {primaryChapter&&<button type="button" {...magneticAction} className="tsugi-read-action tsugi-series-primary" disabled={!!busy}
                onClick={()=>void readChapter(detail,primaryChapter,priorChapter?.path===primaryChapter.path?resume?.paragraph:0)}><BrushBook aria-hidden/><span>{priorChapter?.path===primaryChapter.path?<Trans>Resume chapter</Trans>:<Trans>Start reading</Trans>}</span></button>}
              <button type="button" className="tsugi-read-action" disabled={!!detail.shelfId||!!busy} onClick={()=>bind(detail)}><BrushBookmark aria-hidden/>
                {detail.shelfId?<Trans>On your shelf</Trans>:target?<Trans>Link this edition</Trans>:<Trans>Add to shelf</Trans>}</button>
            </div>
          </div>
        </aside>
        <div className="yomi-series-body">
          <div className="tsugi-series-chapters">
            <div className="tsugi-reading-list-header tsugi-novel-subheading"><h3 className="reader-chapter-heading"><Trans>Chapters</Trans> <span data-count-badge="heading" className="reader-chapter-count">{detail.edition.chapters.length}</span></h3>
              {!!detail.edition.chapters.length&&<button type="button" className="tsugi-read-action" onClick={()=>setChapterOrder(chapterOrder==='source'?'reverse':'source')}>
                {chapterOrder==='source'?<Trans>Reverse order</Trans>:<Trans>Source order</Trans>}</button>}
            </div>
            {busy==='chapter'&&<p role="status" className="tsugi-novel-feedback"><Trans>Opening chapter…</Trans></p>}
            {busy==='download'&&<p role="status" className="tsugi-novel-feedback"><Trans>Saving chapter for offline reading…</Trans></p>}
            {downloadState==='error'&&<p className="tsugi-novel-feedback"><Trans>Chapter downloads are unavailable on this device.</Trans></p>}
            {!detail.edition.chapters.length&&<p className="tsugi-novel-feedback"><Trans>This source did not return any chapters.</Trans></p>}
            {!!detail.edition.chapters.length&&<div className="tsugi-lnreader-chapter-filter tsugi-novel-filters">
              <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/>
                <input type="search" maxLength={140} aria-label={t`Find a chapter`} placeholder={t`Find a chapter`}
                  value={chapterQuery} onChange={event=>setChapterQuery(event.target.value)}/>
              </label>
              {currentChapter&&detail.edition.chapters.some(chapter=>chapter.path===currentChapter)&&
                <button type="button" className="tsugi-read-action" onClick={jumpToCurrent}><Trans>Jump to current</Trans></button>}
            </div>}
            {chapterTerm&&chapterRows.length===0&&<p className="tsugi-novel-feedback" role="status"><Trans>No loaded chapters match.</Trans></p>}
            {(chapterRows.length>0||selectedDownloadChapters.length>0)&&<div className="tsugi-chapter-selection">
              <label><input ref={selectVisibleDownloads} type="checkbox" checked={allVisibleDownloads}
                disabled={!!busy||downloadState!=='ready'||visibleDownloadKeys.length===0||visibleDownloadKeys.length>MAX_DOWNLOAD_SELECTION}
                onChange={event=>{
                  const checked=event.currentTarget.checked;
                  setChapterSelection(previous=>{
                    const next=new Set(previous);
                    for(const key of visibleDownloadKeys)if(checked)next.add(key);else next.delete(key);
                    return next;
                  });
                }}/><Trans>Select visible chapters</Trans></label>
              {selectedDownloadChapters.length>0&&<>
                <span><Trans>{selectedDownloadCount} selected</Trans></span>
                <button type="button" className="tsugi-read-action" disabled={!!busy||downloadState!=='ready'||selectedDownloadChapters.length>MAX_DOWNLOAD_SELECTION}
                  onClick={()=>void downloadChapters(detail,selectedDownloadChapters,true)}><BrushDownload aria-hidden/><Trans>Download selected</Trans></button>
                <button type="button" className="tsugi-read-action" disabled={!!busy}
                  onClick={()=>{setChapterSelection(new Set());setBatchProgress(null);}}><Trans>Clear selection</Trans></button>
              </>}
              {(visibleDownloadKeys.length>MAX_DOWNLOAD_SELECTION||selectedDownloadChapters.length>MAX_DOWNLOAD_SELECTION)&&
                <span><Trans>Filter or select up to 100 chapters per download.</Trans></span>}
              {busy==='download-batch'&&<button type="button" className="tsugi-read-action" onClick={()=>controller.current?.abort()}><Trans>Stop batch</Trans></button>}
            </div>}
            {busy==='download-batch'&&!batchProgress&&<p role="status" className="tsugi-novel-feedback"><Trans>Checking saved chapters…</Trans></p>}
            {batchProgress&&<div className="tsugi-novel-feedback tsugi-novel-batch-progress" data-ui="novel-batch-progress">
              <p role="status">
                {batchProgress.current?<Trans>Saving {batchCurrentIndex} of {batchTotal}. Keep this chapter list open.</Trans>
                  :<Trans>Saved {batchSaved} of {batchTotal} selected chapters.</Trans>}
                {batchSkipped>0&&<> <Trans>Already saved: {batchSkipped}.</Trans></>}
                {!batchProgress.current&&batchFailed>0&&<> <Trans>Failed: {batchFailed}.</Trans></>}
                {!batchProgress.current&&batchRemaining>0&&<> <Trans>Not downloaded: {batchRemaining}.</Trans></>}
              </p>
              {batchProgress.current&&<TaskProgress label={t`Chapter download progress`} stage={t`Downloading`} max={batchProgress.total} value={batchProgress.total-batchProgress.remaining}/>}
              {!batchProgress.current&&batchProgress.failed.length>0&&<details>
                <summary><Trans>Download errors</Trans></summary>
                <ul>{batchProgress.failed.map(({item,reason})=><li key={item.key}><bdi>{chapterLabel(item.chapter)}</bdi>: {sourceError(reason)}</li>)}</ul>
              </details>}
            </div>}
            <ol ref={chapterList} className="tsugi-novel-chapter-list" aria-label={t`Source chapters`}>
              {chapterRows.map(chapter=>{
                const locked=chapterLocked(chapter),current=chapter.path===currentChapter,label=chapterLabel(chapter);
                const bookmarked=bookmarkedKeys.has(novelBookmarkKey(detail.source,detail.novel,chapter));
                const chapterKey=novelChapterKey(detail.source,detail.novel,chapter);
                const downloaded=downloadedKeys.has(chapterKey);
                const downloadLabel=downloaded?t`Downloaded: ${label}`:t`Download ${label}`;
                const bookmarkLabel=t`Bookmark ${label}`;
                return <li key={chapter.path} className="tsugi-novel-chapter-item" data-current-chapter={current||undefined}>
                  <input className="tsugi-novel-chapter-check" type="checkbox" aria-label={t`Select chapter ${label}`}
                    disabled={!!busy||locked||downloaded||downloadState!=='ready'} checked={!downloaded&&chapterSelection.has(chapterKey)}
                    onChange={event=>{
                      const checked=event.currentTarget.checked;
                      setChapterSelection(previous=>{
                        const next=new Set(previous);
                        if(checked)next.add(chapterKey);else next.delete(chapterKey);
                        return next;
                      });
                    }}/>
                  <button type="button" className="tsugi-read-row tsugi-chapter-row tsugi-novel-chapter-row"
                  disabled={!!busy||locked} aria-label={locked?t`${label}, locked by source`:label}
                  aria-current={current?'location':undefined} onClick={()=>void readChapter(detail,chapter)}>
                  <span className="reader-chapter-main"><bdi>{label}</bdi></span>
                  <span className="tsugi-novel-chapter-status">{locked?<><FiLock aria-hidden/><Trans>Locked</Trans></>:current?<><Trans>Current chapter</Trans><FiChevronRight aria-hidden/></>:<FiChevronRight aria-hidden/>}</span>
                </button><div className="tsugi-novel-chapter-actions">
                  <button type="button" className="tsugi-reader-icon" aria-label={bookmarkLabel} title={bookmarkLabel} aria-pressed={bookmarked} onClick={()=>bookmarkChapter(detail,chapter)}><BrushBookmark aria-hidden/></button>
                  <button type="button" className="tsugi-reader-icon" aria-label={downloadLabel} title={downloadLabel}
                    data-downloaded={downloaded||undefined} disabled={!!busy||locked||downloaded||downloadState!=='ready'} onClick={()=>void downloadChapters(detail,[chapter],false)}>{downloaded?<FiCheck aria-hidden/>:<BrushDownload aria-hidden/>}</button>
                </div></li>;
              })}
            </ol>
            {detail.loadedPage<detail.edition.totalPages&&<button type="button" className="tsugi-read-action tsugi-lnreader-more" disabled={!!busy}
              onClick={()=>void loadMoreChapters(detail)}><Trans>Load more chapters</Trans></button>}
          </div>
          {detail.edition.summary&&<aside className="yomi-series-summary tsugi-novel-synopsis"><h3><Trans>About this story</Trans></h3><p className="yomi-series-synopsis">{detail.edition.summary}</p></aside>}
        </div>
      </div>
    </div>}

    {reading&&(detail||reading.offlineTitle)&&<div className="novel-desk-host" onKeyDown={event=>{
      if(event.defaultPrevented||event.target instanceof HTMLElement&&event.target.closest('dialog[open]'))return;
      if((event.ctrlKey||event.metaKey)&&!event.altKey&&!event.shiftKey&&event.key.toLowerCase()==='f'){
        event.preventDefault();switchDeskTab('search');return;
      }
      if(event.key==='Escape'){
        if(findOpen)closeFind();else if(settingsOpen)closeSettings();else if(focusMode)toggleFocusMode();else if(deskNav)closeDeskNav();else return;
        event.preventDefault();return;
      }
      if(event.altKey||event.ctrlKey||event.metaKey||event.repeat||event.nativeEvent.isComposing||
        (event.target instanceof HTMLElement&&event.target.closest('input,button,select,textarea,summary,[contenteditable="true"]')))return;
      const key=event.key.toLowerCase();
      if(event.shiftKey){
        if(detail&&chapterPreferences.chapterKeys&&(key==='j'||key==='k')){
          event.preventDefault();void changeChapter(key==='j'?1:-1);
        }
        return;
      }
      switch(key){
        case 's':event.preventDefault();openSettings();break;
        case 'c':event.preventDefault();if(deskNav)closeDeskNav();else switchDeskTab('contents');break;
        case 'f':event.preventDefault();toggleFocusMode();break;
        case 'b':event.preventDefault();bookmarkPosition();break;
        case 't':if(speech.available){event.preventDefault();readAloud();}break;
        case 'arrowleft':
        case 'arrowright':
          if(detail&&chapterPreferences.chapterKeys){event.preventDefault();void changeChapter(event.key==='ArrowRight'?1:-1);}break;
        case 'pageup': case 'pagedown': case 'j': case 'k':
          event.preventDefault();scrollChapter(key==='pagedown'||key==='j'?1:-1);break;
      }
    }}>
      <ReaderDeskFrame title={novelTitle} subtitle={shownChapter+' · '+(reading.offlineTitle?t`Offline novel`:t`Light novel`)} navOpen={deskNav} settingsOpen={settingsOpen} focusMode={focusMode}
        onHome={home?goHome:undefined} homeDisabled={!!busy||goingHome}
        onDismissPanels={()=>{if(settingsOpen)closeSettings();else closeDeskNav();}}
        topStart={<>
          <DetailBackButton className="rd-icon-button novel-desk-back" disabled={!!busy} onClick={returnToEdition}
            label={detail?t`Chapter list`:t`Back to downloads`} title={detail?t`Back to novel details`:t`Back to downloads`}/>
          <button type="button" className="rd-icon-button novel-desk-contents" ref={navButton} onMouseDown={preserveSelectedText} aria-label={t`Contents`} title={t`Contents`} aria-expanded={deskNav}
            aria-keyshortcuts="c" onClick={()=>deskNav?closeDeskNav():switchDeskTab('contents')}><FiList aria-hidden/></button>
        </>}
        topActions={<>
          {!detail?.shelfId&&detail&&<button type="button" className="rd-icon-button novel-desk-desktop-action" aria-label={t`Save and remember position`}
            title={t`Save and remember position`} onClick={()=>{const id=bind(detail);if(id)onProgress(id,siteLink(detail,reading.chapter,lastParagraph.current));}}>
            <BrushBook aria-hidden/></button>}
          <button type="button" ref={findButton} className="rd-icon-button novel-desk-desktop-action" aria-label={t`Find in chapter`} title={t`Find in chapter`}
            aria-expanded={findOpen} onClick={()=>findOpen?closeFind():switchDeskTab('search')}><BrushSearch aria-hidden/></button>
          {reading.noteScope&&<button type="button" className="rd-icon-button" aria-label={t`Bookmark current position`} title={t`Bookmark current position`}
            aria-keyshortcuts="b" aria-pressed={positionMarked} disabled={!!busy} onClick={bookmarkPosition}><BrushBookmark aria-hidden/></button>}
          <ReaderNarrationTransport speech={speech} className="novel-desk-desktop-action rd-narration-top" shortcut
            onClick={()=>speech.available?readAloud():(setDeskSettingsTab('audio'),setSettingsOpen(true))}/>
          <button type="button" className="rd-icon-button novel-desk-focus" data-reader-focus-control aria-label={focusMode?t`Exit focus`:t`Toggle focus mode`}
            title={focusMode?t`Exit focus`:t`Toggle focus mode`} aria-keyshortcuts="f" aria-pressed={focusMode} onClick={toggleFocusMode}>
            <FiCrosshair aria-hidden/>{focusMode&&<span><Trans>Exit focus</Trans></span>}</button>
          {document.fullscreenEnabled&&<button type="button" className="rd-icon-button novel-desk-desktop-action" aria-label={fullscreen?t`Exit fullscreen`:t`Fullscreen`}
            title={fullscreen?t`Exit fullscreen`:t`Fullscreen`} aria-pressed={fullscreen} onClick={()=>void toggleFullscreen()}>
            {fullscreen?<FiMinimize aria-hidden/>:<FiMaximize aria-hidden/>}</button>}
          <button type="button" ref={settingsButton} className="rd-icon-button" aria-label={t`Reading settings for this chapter`} title={t`Reading settings`}
            aria-expanded={settingsOpen} aria-keyshortcuts="s" onClick={openSettings}><BrushSliders aria-hidden/></button>
        </>}
        navigation={<>
          <div className="rd-side-top">
            <div className="rd-book">
              <div className="rd-book-cover">{detail?<LNSourceCover source={detail.source} cover={detail.edition.cover} enabled={active&&deskNav}/>:<BrushBook aria-hidden/>}</div>
              <div className="rd-book-meta"><h2>{novelTitle}</h2>{detail?.edition.author&&<p>{detail.edition.author}</p>}
                <span className="rd-tag">{reading.offlineTitle?<Trans>Offline novel</Trans>:<Trans>Light novel</Trans>}</span></div>
              <button type="button" className="rd-icon-button novel-desk-close-nav" aria-label={t`Close navigation`} title={t`Close navigation`} onClick={closeDeskNav}><FiX aria-hidden/></button>
            </div>
            <div className="rd-book-progress"><div className="rd-track" aria-hidden="true"><span style={{width:chapterPercent+'%'}}/></div>
              <span><Trans>{chapterPercent}% of chapter</Trans></span></div>
          </div>
          <nav className="rd-side-tabs" aria-label={t`Navigation sections`}>
            <button type="button" onClick={()=>switchDeskTab('contents')} aria-pressed={deskTab==='contents'}><FiList aria-hidden/><Trans>Contents</Trans></button>
            <button type="button" onClick={()=>switchDeskTab('marks')} aria-pressed={deskTab==='marks'}><BrushBookmark aria-hidden/><Trans>Marks</Trans></button>
            <button type="button" onClick={()=>switchDeskTab('notes')} onMouseDown={preserveSelectedText} aria-label={t`Notes and highlights`} aria-pressed={deskTab==='notes'}><FiFileText aria-hidden/><Trans>Notes</Trans></button>
            <button type="button" onClick={()=>switchDeskTab('search')} aria-pressed={deskTab==='search'}><BrushSearch aria-hidden/><Trans>Search</Trans></button>
          </nav>
          <div className="rd-side-content">
            {deskTab==='contents'&&<>
              <div className="rd-side-heading"><span><Trans>Table of contents</Trans></span><span>{detail?.edition.chapters.length??1}</span></div>
              <div className="rd-chapter-list" ref={deskContents}>
                {(detail?.edition.chapters??[reading.chapter]).map((chapter,index)=>{
                  const current=chapter.path===reading.chapter.path,locked=chapterLocked(chapter);
                  return <button type="button" className="rd-chapter-row" key={chapter.path} aria-current={current?'location':undefined}
                    disabled={!!busy||locked||current||!detail} onClick={()=>{
                      if(detail){if(!window.matchMedia('(min-width: 881px)').matches)closeDeskNav();void readChapter(detail,chapter);}
                    }}>
                    <span className="rd-chapter-no">{String(index+1).padStart(2,'0')}</span>
                    <span className="rd-chapter-label"><strong>{chapterLabel(chapter)}</strong>{locked&&<small><Trans>Locked by source</Trans></small>}</span>
                    {current?<FiChevronRight aria-hidden/>:locked?<FiLock aria-hidden/>:null}</button>;
                })}
              </div>
              {detail&&hasAnotherChapterPage&&<button type="button" className="tsugi-read-action" disabled={!!busy} onClick={()=>void loadMoreChapters(detail)}>
                <MorphingText text={busy==='chapter-page'?t`Loading chapters…`:t`Load more chapters`} reserve={t`Load more chapters`}/></button>}
            </>}
            {deskTab==='marks'&&<>
              <div className="rd-side-heading"><span><Trans>Saved positions</Trans></span><span data-count-badge="compact">{visiblePositionMarks.length}</span></div>
              {visiblePositionMarks.length?<div className="rd-chapter-list">
                {visiblePositionMarks.map(({mark,chapter})=>{
                  const paragraph=mark.paragraph+1;
                  const removeLabel=mark.kind==='resume'?t`Clear saved resume line`:mark.kind==='bookmark'?t`Remove passage bookmark`:t`Remove bookmark for paragraph ${paragraph}`;
                  return <div key={novelPositionMarkKey(mark)} className="novel-passage-mark">
                    <button type="button" className="rd-chapter-row" disabled={!!busy||chapterLocked(chapter)} onClick={()=>{
                      if(compactDesk)closeDeskNav();
                      if(chapter.path===reading.chapter.path)requestAnimationFrame(()=>{
                        suspendNarrationFollow();
                        if(mark.quote){if(!jumpToPassage(mark.quote))setProblem(t`Passage not found in this chapter.`);}
                        else annotationBody.current?.querySelector('[data-paragraph="'+mark.paragraph+'"]')?.scrollIntoView({block:'start'});
                      });
                      else if(detail)void readChapter(detail,chapter,mark.paragraph,mark.quote??false);
                    }}><BrushBookmark aria-hidden/><span className="rd-chapter-label"><strong>{chapterLabel(chapter)}</strong>
                      {mark.quote?<small title={mark.quote.text}>{mark.kind==='resume'?<Trans>Resume line</Trans>:<Trans>Passage</Trans>}: {mark.quote.text}</small>:<small><Trans>Paragraph {paragraph}</Trans></small>}
                    </span><FiChevronRight aria-hidden/></button>
                    <button type="button" className="rd-icon-button" aria-label={removeLabel} title={removeLabel} onClick={()=>{
                      try{setPositionMarks(removeNovelPositionMark(mark));}catch{setProblem(t`Could not remove this saved position.`);}
                    }}><FiX aria-hidden/></button>
                  </div>;
                })}
              </div>:<p className="novel-desk-side-message"><strong><Trans>Keep your place</Trans></strong><Trans>Select text to bookmark a passage or save a resume line. Use the top bookmark button to save a paragraph.</Trans></p>}
              {detail&&markedChapters.length>0&&<>
                <div className="rd-side-heading"><span><Trans>Bookmarked chapters</Trans></span><span data-count-badge="compact">{markedChapters.length}</span></div>
                <div className="rd-chapter-list">{markedChapters.map(chapter=><button type="button" className="rd-chapter-row" key={chapter.path}
                  disabled={!!busy||chapterLocked(chapter)} onClick={()=>{
                    if(compactDesk)closeDeskNav();
                    if(chapter.path===reading.chapter.path){suspendNarrationFollow();readingViewport.current?.scrollTo({top:0,behavior:'instant'});}
                    else void readChapter(detail,chapter);
                  }}><BrushBookmark aria-hidden/><span className="rd-chapter-label"><strong>{chapterLabel(chapter)}</strong></span><FiChevronRight aria-hidden/></button>)}</div>
              </>}
              {detail&&<button type="button" className="tsugi-read-action novel-desk-mark-chapter"
                aria-pressed={bookmarkedKeys.has(novelBookmarkKey(detail.source,detail.novel,reading.chapter))}
                onClick={()=>bookmarkChapter(detail,reading.chapter)}><BrushBookmark aria-hidden/><Trans>Bookmark entire chapter</Trans></button>}
            </>}
            {deskTab==='notes'&&<>
              <div className="rd-side-heading"><span><Trans>Notes &amp; highlights</Trans></span><span data-count-badge="compact">{deskNotes.length}</span></div>
              {deskNotes.length>0?<div className="rd-annotation-list">{deskNotes.map(note=>
                <div className="rd-annotation" key={note.id}>
                  <p className="rd-quote">{note.quote.text}</p>{note.text&&<p>{note.text}</p>}
                  <button type="button" className="rd-outline" onClick={()=>jumpFromNotebook(note.quote)}><FiChevronRight aria-hidden/><Trans>Go to passage</Trans></button>
                </div>)}</div>:
                <p className="novel-desk-side-message"><strong><Trans>Save a passage</Trans></strong><Trans>Select text to highlight it or add a note. Open the notebook to edit or export saved notes.</Trans></p>}
              {reading.noteScope&&<button type="button" className="rd-outline" aria-haspopup="dialog" onMouseDown={event=>event.preventDefault()}
                onClick={event=>notebookActions.current?.open(event.currentTarget)}><FiFileText aria-hidden/><Trans>Open notebook</Trans></button>}
            </>}
            {deskTab==='search'&&<form className="novel-desk-find" aria-label={t`Find in this chapter`} onSubmit={event=>{event.preventDefault();visitMatch(1);}}
              onKeyDown={event=>{if(event.key==='Escape'){event.preventDefault();event.stopPropagation();closeFind();}}}>
              <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/>
                <input ref={findInput} type="search" maxLength={140} value={findText} placeholder={t`Find in chapter`} aria-label={t`Find chapter text`}
                  onChange={event=>{setFindText(event.target.value);setActiveMatch(-1);}}/></label>
              <div className="novel-desk-find-actions">
                <button type="button" className="rd-icon-button" disabled={!matches.length} onClick={()=>visitMatch(-1)} aria-label={t`Previous match`} title={t`Previous match`}><FiChevronLeft aria-hidden/></button>
                <button type="submit" className="rd-icon-button" disabled={!matches.length} aria-label={t`Next match`} title={t`Next match`}><FiChevronRight aria-hidden/></button>
                <button type="button" className="rd-icon-button" onClick={closeFind} aria-label={t`Close search`} title={t`Close search`}><FiX aria-hidden/></button>
              </div>
              {findText.trim().length>=2&&<span className="tsugi-novel-feedback" role="status">{matches.length?
                (activeMatch>=0?<Trans>{matchNumber} of {matchCount} matching paragraphs</Trans>:<Trans>Matching paragraphs: {matchCount}</Trans>):
                <Trans>No matching paragraphs.</Trans>}</span>}
              {matches.length>0&&<div>{matches.slice(0,40).map((paragraph,index)=>{
                const text=reading.blocks[paragraph], term=findText.trim(), first=Math.max(0,text.toLocaleLowerCase().indexOf(term.toLocaleLowerCase()));
                const paraNumber=paragraph+1;
                return <button type="button" className="rd-search-result" aria-current={index===activeMatch?'location':undefined} key={paragraph} onClick={()=>revealMatch(index)}>
                  <strong><Trans>Paragraph {paraNumber}</Trans></strong>{first>32?'…':''}{text.slice(Math.max(0,first-32),first)}
                  <mark>{text.slice(first,first+term.length)}</mark>{text.slice(first+term.length,first+term.length+65)}{text.length>first+term.length+65?'…':''}
                </button>;
              })}</div>}
            </form>}
          </div>
          <div className="rd-side-bottom"><FiFileText aria-hidden/><span><Trans>{chapterWords} words in this chapter</Trans></span></div>
        </>}
        reading={<div className="novel-desk-canvas" data-novel-paper={chapterPreferences.paper}
          style={chapterPreferences.paper==='custom'?{'--novel-desk-paper':chapterPreferences.customBg,'--novel-desk-ink':chapterPreferences.customFg} as CSSProperties:undefined}>
          <div className="rd-reading-head"><span className="rd-head-book">{novelTitle}</span><span className="rd-head-chapter">{readIndex>=0?String(readIndex+1).padStart(2,'0')+' / '+String(detail?.edition.chapters.length??1).padStart(2,'0')+' · ':''}{shownChapter}</span></div>
          <button type="button" className="rd-icon-button novel-desk-page-edge" data-side="prev" aria-label={t`Scroll chapter up`} title={t`Scroll chapter up`}
            disabled={!chapterScrollable||!chapterPercent} onClick={()=>scrollChapter(-1)}><FiChevronLeft aria-hidden/></button>
          <div className="novel-desk-scroll" ref={readingViewport} tabIndex={0} role="region" aria-label={t`Chapter text`}
            onPointerDown={event=>{if(event.target===event.currentTarget)suspendNarrationFollow();}}
            onKeyDown={event=>{if(['ArrowUp','ArrowDown','Home','End','PageUp','PageDown',' '].includes(event.key))suspendNarrationFollow();}}>
            <article ref={reader} className="tsugi-lnreader-reading novel-desk-article" aria-labelledby="lnreader-extension-heading">
              <div className="tsugi-lnreader-copy" data-novel-paper={chapterPreferences.paper} data-novel-font={chapterPreferences.font} data-novel-dropcap={chapterPreferences.dropCap||undefined}
                style={{...novelReadingStyle(chapterPreferences),maxWidth:'min('+chapterPreferences.lineWidth+'ch, '+Math.round(chapterPreferences.lineWidth*650/68)+'px)'}}>
                <p className="novel-desk-kicker">{readIndex>=0?<Trans>Section {sectionNumber}</Trans>:<Trans>Saved chapter</Trans>}</p>
                <h2 ref={chapterField} tabIndex={-1} id="lnreader-extension-heading">{shownChapter}</h2>
                <div ref={annotationBody} data-ui="novel-annotation-body">{reading.blocks.map((block,i)=><p key={i} data-paragraph={i} data-novel-search-current={activeParagraph===i||undefined} data-novel-speaking={speech.paragraph===i||undefined}>{block}</p>)}</div>
                <div className="novel-desk-end" aria-hidden="true">· · ·</div>
              </div>
            </article>
          </div>
          <button type="button" className="rd-icon-button novel-desk-page-edge" data-side="next" aria-label={t`Scroll chapter down`} title={t`Scroll chapter down`}
            disabled={!chapterScrollable||chapterPercent>=100} onClick={()=>scrollChapter(1)}><FiChevronRight aria-hidden/></button>
          <div className="rd-reader-page-foot"><span className="rd-dash" aria-hidden/><small>{chapterPreferences.showProgress?<Trans>{chapterPercent}% of chapter</Trans>:<Trans>Chapter</Trans>}</small><span className="rd-dash" aria-hidden/></div>
          {reading.noteScope&&<NovelPassageActions key={reading.noteScope.section} root={annotationBody} frame={readingViewport}
            enabled={active&&!busy&&!(compactDesk&&(settingsOpen||deskNav))} perform={performPassageAction}/>}
        </div>}
        settings={<>
          <div className="rd-settings-title tsugi-reader-desk-settings-header"><h2 id="novel-chapter-settings-title"><Trans>Light Novel settings</Trans></h2>
            <button type="button" className="rd-icon-button" aria-label={t`Reset reader settings`} title={t`Reset reader settings`}
              onClick={()=>settingsScope==='novel'?changeEditionAppearance():changeReadingAppearance({...NOVEL_READER_DEFAULTS})}><FiRotateCcw aria-hidden/></button>
            <button type="button" className="rd-icon-button tsugi-reader-preferences-close" data-focus="own" aria-label={t`Close settings`} title={t`Close settings`} onClick={closeSettings}><FiX aria-hidden/></button>
          </div>
          <nav className="rd-settings-tabs" aria-label={t`Settings categories`}>
            <button type="button" aria-pressed={deskSettingsTab==='type'} onClick={()=>setDeskSettingsTab('type')}><Trans>Type</Trans></button>
            <button type="button" aria-pressed={deskSettingsTab==='layout'} onClick={()=>setDeskSettingsTab('layout')}><Trans>Layout</Trans></button>
            <button type="button" aria-pressed={deskSettingsTab==='controls'} onClick={()=>setDeskSettingsTab('controls')}><Trans>Controls</Trans></button>
            <button type="button" aria-pressed={deskSettingsTab==='audio'} onClick={()=>setDeskSettingsTab('audio')}><Trans>Audio</Trans></button>
            <button type="button" aria-pressed={deskSettingsTab==='presets'} onClick={()=>setDeskSettingsTab('presets')}><Trans>Presets</Trans></button>
          </nav>
          <div className="rd-settings-content" data-novel-setting-tab={deskSettingsTab}>
            {readingEdition&&deskSettingsTab!=='audio'&&<div className="tsugi-novel-setting-scope">
              <div role="group" aria-label={t`Apply reading settings to`}>
                <button type="button" className="tsugi-read-action" aria-pressed={settingsScope==='all'} onClick={()=>setSettingsScope('all')}><Trans>All light novels</Trans></button>
                <button type="button" className="tsugi-read-action" aria-pressed={settingsScope==='novel'} onClick={()=>setSettingsScope('novel')}><Trans>This novel</Trans></button>
              </div>
              <p>{settingsScope==='novel'?<Trans>Changes apply only to this edition.</Trans>:
                editionPreferences.has(readingEdition)?<Trans>This edition keeps its own changes.</Trans>:<Trans>Defaults for every light novel.</Trans>}</p>
            </div>}
            {settingsProblem&&<p role="alert" className="tsugi-read-error">{settingsProblem}</p>}
            {settingsOpen&&(deskSettingsTab==='audio'?<ReaderDeskAudioControls key={readingEdition} speech={speech} onRead={readAloud} editionLabel={t`This novel`}/>:
              deskSettingsTab==='presets'?<ReaderDeskPresets scope="novel" value={settingsScope==='novel'?chapterPreferences:readerPreferences}
                normalize={normalizeNovelReaderPreferences} onApply={changeReadingAppearance} builtins={[
                  {name:t`Default reader`,value:NOVEL_READER_DEFAULTS},
                  {name:t`Late-night reading`,value:{...NOVEL_READER_DEFAULTS,paper:'dark',fontSize:22}},
                  {name:t`Paper study`,value:{...NOVEL_READER_DEFAULTS,paper:'paper',font:'serif'}},
                ]}/>:
              <NovelReaderSettings value={settingsScope==='novel'?chapterPreferences:readerPreferences} onChange={changeReadingAppearance}
                section={deskSettingsTab} onReset={settingsScope==='novel'?()=>changeEditionAppearance():undefined}/>)}
          </div>
          <div className="rd-settings-bottom"><span><FiCheck aria-hidden/><Trans>Saved on this device</Trans></span>
            <button type="button" className="rd-primary" onClick={closeSettings}><Trans>Done</Trans></button></div>
        </>}
        footer={<>
          <div className="rd-reader-actions">
            <ReaderNarrationTransport speech={speech} initialLabel={t`Read chapter aloud`} onClick={()=>{
                if(speech.available)readAloud();
                else{setDeskSettingsTab('audio');if(compactDesk)closeDeskNav();setSettingsOpen(true);}
              }}/>
            <ReaderNarrationFollowButton speech={speech}/>
            <NovelReadingTools key={'tools:'+(reading.noteScope?.section??reading.chapter.path)} readerRef={reader} paragraphRoot={annotationBody}
              getScrollFrame={scrollFrame} active={active} blocked={(findOpen&&deskNav)||(compactDesk&&(settingsOpen||deskNav))||!!busy||speech.speaking}/>
            {reading.noteScope&&<div className="novel-desk-notebook" ref={notebookLauncher}><ReadingNotebook key={'notes:'+reading.noteScope.section} root={annotationBody} scope={reading.noteScope} actionsRef={notebookActions} onPassageJump={jumpFromNotebook}
              title={novelTitle} section={shownChapter}/></div>}
            {speech.speaking&&<span className="rd-speech-indicator rd-active" role="status"><FiVolume2 aria-hidden/>{speech.paused?<Trans>Narration paused</Trans>:<Trans>Reading aloud</Trans>}</span>}
            <div className="novel-desk-time"><strong><Trans>{minutesLeft} min left</Trans></strong><small>{shownChapter}</small></div>
          </div>
          <div className="rd-footer-position"><span className="novel-desk-progress-label"><Trans>Chapter progress</Trans></span>
            <input type="range" min="0" max="100" step="1" value={chapterPercent} disabled={!chapterScrollable} aria-label={t`Jump to chapter progress`}
              aria-valuetext={t`${chapterPercent}% of chapter`} style={{'--novel-progress':chapterPercent+'%'} as CSSProperties} onChange={event=>seekChapter(Number(event.target.value))}/>
            <output aria-hidden="true">{chapterPercent}%</output>
          </div>
          <div className="rd-footer-nav">
            <button type="button" className="rd-chapter-nav rd-compact-hit" aria-label={t`Previous chapter`} title={t`Previous chapter`}
              disabled={!detail||readIndex<=0||!!busy||chapterLocked(detail.edition.chapters[readIndex-1])} onClick={()=>void changeChapter(-1)}>
              <FiSkipBack aria-hidden/><span><Trans>Chapter</Trans></span></button>
            <div className="novel-desk-page-controls">
              <button type="button" className="rd-icon-button" aria-label={t`Previous screen of text`} title={t`Previous screen of text`} disabled={!chapterScrollable||!chapterPercent} onClick={()=>scrollChapter(-1)}><FiChevronLeft aria-hidden/></button>
              <button type="button" className="rd-icon-button" aria-label={t`Next screen of text`} title={t`Next screen of text`} disabled={!chapterScrollable||chapterPercent>=100} onClick={()=>scrollChapter(1)}><FiChevronRight aria-hidden/></button>
            </div>
            <button type="button" className="rd-chapter-nav rd-compact-hit" aria-label={t`Next chapter`} title={t`Next chapter`}
              disabled={!detail||readIndex<0||!!busy||(detail.edition.chapters[readIndex+1]?chapterLocked(detail.edition.chapters[readIndex+1]):!hasAnotherChapterPage)}
              onClick={()=>void changeChapter(1)}><span><Trans>Chapter</Trans></span><FiSkipForward aria-hidden/></button>
          </div>
        </>}>
        {!(settingsOpen&&deskSettingsTab==='audio')&&<ReaderNarrationNotice speech={speech}/>}
        {busy&&<div role="status" className="novel-desk-notice"><Trans>Loading chapter…</Trans></div>}
        {bookmarkNotice&&!busy&&!problem&&<div role="status" className="novel-desk-notice novel-passage-notice">{bookmarkNotice}</div>}
        {problem&&<div role="alert" className="novel-desk-notice">{problem}
          <button type="button" className="rd-icon-button" aria-label={t`Dismiss message`} onClick={()=>setProblem('')}><FiX aria-hidden/></button></div>}
      </ReaderDeskFrame>
    </div>}
  </section>;
}
