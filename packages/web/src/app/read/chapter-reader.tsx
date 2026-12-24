import { DetailBackButton } from '@/components/detail-back-button';
import { CompactSearch } from '@/components/shell/search-controls';
import { BrushLeft as FiChevronLeft, BrushRight as FiChevronRight, BrushMinus as FiMinus, BrushPlus as FiPlus, BrushExpand as FiMaximize, BrushShrink as FiMinimize, BrushList as FiList, BrushClose as FiX, TsugiAppSettingsIcon, TsugiWorkspaceSettingsIcon } from '@/components/tsugi-icons';
import React from 'react';
import { FiMessageSquare } from 'react-icons/fi';
import { useMediaPresence } from '@/lib/rich-presence';
import { sharedChapterKey, sourceChapterKey } from './chapter-comments';
import { hasTsugiCommunity, openTsugiCommunity } from '@/lib/hosts/shell/community';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';

import { TsugiMediaIcon } from '@/components/tsugi-brand';
import { closeReadingChapter, readImage, readRequest } from '@/lib/hosts/shell/reading';
import { readerWindow, nextPageIndex, visibleReadingPage, chapterGroups, readerKeyCommand, readerPageBoundary, initialReaderCoverage, readerDisplayedPages, readerGroupTurn, readerSpreadStart, readerClickCommand, readerViewportColumns, type ReaderColumns, type ReadingChapter } from './reader-utils';
import { ReaderSettings } from './reader-settings';
import './reader-settings-overlays.css';
import { readReaderShortcuts, READER_SHORTCUTS_CHANGED, READER_SHORTCUTS_KEY } from './reader-shortcuts';
import { ReadingCat } from '@/components/reading-cat';
import { readReaderPreferences, saveReaderPreferences, readTitleReaderPreferences, saveTitleReaderPreferences, READER_DEFAULTS, DEFAULT_READER_GAP, normalizeReaderPreferences, readerArtworkFilter, readReaderScroll, type ReaderPreferences } from './reader-preferences';

/** Bound to one exact native chapter session; presentation IDs never cross engines. */
export type ChapterTransport = {
  page(index: number, signal: AbortSignal): Promise<string>;
  save(index: number, finished: boolean): Promise<{ index: number; finished: boolean }>;
  close(): Promise<void>;
};

type Props = {
  transport?: ChapterTransport;
  title: string;
  identity?: string;
  commentSeries?: string;
  visible: boolean;
  onMusic?: () => void;
  onAppSettings?: () => void;
  chapter: ReadingChapter;
  session: string;
  count: number;
  start: number;
  chapters: ReadingChapter[];
  previous?: ReadingChapter;
  next?: ReadingChapter;
  onClose(): void;
  onChapter(chapter: ReadingChapter): void;
  onSaved(index: number, finished: boolean): void;
  completedAt?: number;
};
type Page = { url: string; ratio?: number; shown?: boolean; error?: string };
export function ChapterReader({ title, identity, commentSeries, visible, onMusic, onAppSettings, chapter, session, count, start, chapters, previous, next, onClose, onChapter, onSaved, completedAt, transport }: Props) {
  const [scope, setScope] = React.useState(() => {
    const local = readTitleReaderPreferences(identity);
    return { enabled: local !== null, value: local ?? readReaderPreferences() };
  });
  const preferences = scope.value;
  const scopeRef = React.useRef(scope);
  const [preferenceError, setPreferenceError] = React.useState(false);
  // Persist only explicit interactions, not mount/effect replay. A stable
  // callback keeps keyboard/wheel updates in the current scope.
  const setPreferences = React.useCallback((action: React.SetStateAction<ReaderPreferences>) => {
    const current = scopeRef.current;
    const value = normalizeReaderPreferences(typeof action === 'function' ? action(current.value) : action);
    const saved = current.enabled ? saveTitleReaderPreferences(identity, value) : saveReaderPreferences(value);
    if (!saved) { setPreferenceError(true); return; }
    const next = { enabled: current.enabled, value };
    scopeRef.current = next; setScope(next); setPreferenceError(false);
  }, [identity]);
  function changeScope(enabled: boolean) {
    if (!identity || enabled === scopeRef.current.enabled) return;
    const value = readReaderPreferences();
    if (!saveTitleReaderPreferences(identity, enabled ? value : null)) { setPreferenceError(true); return; }
    const next = { enabled, value };
    scopeRef.current = next; setScope(next); setPreferenceError(false);
  }
  const [settings, setSettings] = React.useState(false);
  const [chapterMenu, setChapterMenu] = React.useState(false);
  const [communityStatus, setCommunityStatus] = React.useState<'idle' | 'opening' | 'error'>('idle');
  const chapterCommentsLabel = t({ id: "Chapter comments", message: "Chapter comments" });
  const releaseDiscussion = chapter.mangaDexChapterId ? 'manga:' + chapter.mangaDexChapterId.toLowerCase() : undefined;
  const sharedDiscussion = sharedChapterKey(commentSeries,chapter.chapterNumber);
  const sourceDiscussion = sourceChapterKey(chapter.sourceCommentId);
  const chapterCommunityKey = [sharedDiscussion,releaseDiscussion,sourceDiscussion].find(key => key && hasTsugiCommunity(key));
  async function openChapterDiscussion(key: string) {
    setCommunityStatus('opening');
    try {
      await openTsugiCommunity(key, Array.from(`${title} · ${chapter.name}`).slice(0,200).join(''));
      setCommunityStatus('idle');
    } catch {
      setCommunityStatus('error');
    }
  }
  const [windowColumns, setWindowColumns] = React.useState<ReaderColumns>(() => readerViewportColumns(window.innerWidth));
  React.useEffect(() => {
    const resize = () => setWindowColumns(readerViewportColumns(window.innerWidth));
    window.addEventListener('resize', resize);
    return () => window.removeEventListener('resize', resize);
  }, []);
  const columns = preferences.spreadLayout === 'adaptive' ? windowColumns : preferences.spreadLayout === 'three' ? windowColumns === 1 ? 1 : 3 : 2;
  const fixedSpreads = !!(preferences.spreadLayout || preferences.coverFirst);
  const readerRoot = React.useRef<HTMLElement>(null);
  const [boundary,setBoundary]=React.useState<-1|1|null>(null);
  const boundaryCancel=React.useRef<HTMLButtonElement>(null);
  const boundaryOpener=React.useRef<HTMLElement|null>(null);
  const boundaryTarget=boundary===1?next:boundary===-1?previous:undefined;
  React.useEffect(()=>{if(boundary!==null&&visible)boundaryCancel.current?.focus({preventScroll:true});},[boundary,visible]);
  function cancelBoundary(){
    setBoundary(null);
    const opener=boundaryOpener.current;
    requestAnimationFrame(()=>{if(opener?.isConnected&&!opener.matches(':disabled'))opener.focus({preventScroll:true});});
  }
  const [bindings,setBindings] = React.useState(readReaderShortcuts);
  const chapterTrigger = React.useRef<HTMLButtonElement>(null);
  const chapterPanel = React.useRef<HTMLElement>(null);
  const chapterCurrent = React.useRef<HTMLButtonElement>(null);
  const [chapterJump, setChapterJump] = React.useState(0);
  React.useLayoutEffect(() => {
    if (!chapterJump) return;
    const panel = chapterPanel.current;
    const current = chapterCurrent.current;
    if (!panel || !current) return;
    // Scroll this drawer only; never move the page canvas, change the
    // selected chapter, or route around the save-and-release lifecycle.
    const viewport = panel.getBoundingClientRect();
    const row = current.getBoundingClientRect();
    panel.scrollTop += row.top - viewport.top - (panel.clientHeight - row.height) / 2;
    current.focus({preventScroll:true});
  }, [chapterJump]);
  const chapterSearch = React.useRef<HTMLInputElement>(null);
  const settingsTrigger = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => {
    const refresh=()=>setBindings(readReaderShortcuts());
    const storageChanged=(event:StorageEvent)=>{if(event.key===READER_SHORTCUTS_KEY||event.key===null)refresh();};
    window.addEventListener(READER_SHORTCUTS_CHANGED,refresh);
    window.addEventListener('storage',storageChanged);
    return()=>{window.removeEventListener(READER_SHORTCUTS_CHANGED,refresh);window.removeEventListener('storage',storageChanged);};
  },[]);
  React.useEffect(()=>{if(chapterMenu&&visible)chapterSearch.current?.focus({preventScroll:true});},[chapterMenu,visible]);
  function dismissReaderPanel() {
    if(boundary!==null){cancelBoundary();return;}
    if(settings){setSettings(false);requestAnimationFrame(()=>settingsTrigger.current?.focus({preventScroll:true}));}
    else if(chapterMenu){setChapterMenu(false);requestAnimationFrame(()=>chapterTrigger.current?.focus({preventScroll:true}));}
  }
  const [chapterQuery, setChapterQuery] = React.useState('');
  const [chapterDescending, setChapterDescending] = React.useState(false);
  const [chromeVisible, setChromeVisible] = React.useState(true);
  const [readAtEnd, setReadAtEnd] = React.useState(false);
  const [index, setIndex] = React.useState(start);
  const [pages, setPages] = React.useState<Record<number, Page>>({});
  const [dimensions, setDimensions] = React.useState<Record<number, { ratio: number; height: number }>>({});
  const [saveError, setSaveError] = React.useState('');
  const [lastSaved, setLastSaved] = React.useState<number | null>(null);
  const [closing, setClosing] = React.useState(false);
  const presenceChapter = chapter.name;
  const presencePage = index + 1;
  useMediaPresence(visible && !closing ? { media: 'manga', title,
    subtitle: t({ id: 'Reading · {presenceChapter} · Page {presencePage} / {count}', message: `Reading · ${presenceChapter} · Page ${presencePage} / ${count}` }),
    imdb: null, position: 0, duration: null, paused: false, browsing: false,
  } : null);
  const viewport = React.useRef<HTMLDivElement>(null);
  const pageElements = React.useRef(new Map<number, HTMLDivElement>());
  const memory = React.useRef<Record<number, Page>>({});
  const observed=React.useRef<Set<number>>(initialReaderCoverage(start,count));
  const contiguousObserved = React.useRef(observed.current.size - 1);
  // A chapter opened in spread mode must not lose the missing-page guard
  // if the reader switches temporarily to another layout.
  const spreadProgress = React.useRef(preferences.mode === 'spread');
  const [coverageComplete,setCoverageComplete]=React.useState(false);
  const current = React.useRef(index);
  const visibleRef = React.useRef(visible);
  visibleRef.current = visible;
  const anchor = React.useRef({ index: start, fraction: 0 });
  const mode = React.useRef(preferences.mode);
  const grouping = React.useRef({coverFirst: !!preferences.coverFirst, columns, fixedSpreads});
  grouping.current = {coverFirst: !!preferences.coverFirst, columns, fixedSpreads};
  const closeAction = React.useRef<null | { run(): void; release: boolean }>(null);
  const retryExit = React.useRef<typeof closeAction.current>(null);
  const released = React.useRef(false);
  const releaseGeneration = React.useRef(0);
  const focusedAt = React.useRef(Date.now());
  const saved = React.useRef<number | null>(null);
  const finish = React.useRef(false);
  // An explicit jump to the last page is not a natural chapter completion.
  const jumpedToEnd = React.useRef(false);
  const completed = React.useRef(chapter.isRead);
  const callbacks = React.useRef({ onSaved, onChapter, next, autoNext: preferences.autoNext, boundary });
  callbacks.current = { onSaved, onChapter, next, autoNext: preferences.autoNext, boundary };
  const progressFrame = React.useRef(0);
  const failedSave = React.useRef(false);
  const generation = React.useRef(0);

  React.useEffect(() => {
    if (!visible) return;
    const local = readTitleReaderPreferences(identity);
    const next = { enabled: local !== null, value: local ?? readReaderPreferences() };
    scopeRef.current = next; setScope(next);
  }, [visible, identity]);

  React.useEffect(() => {
    const current = ++releaseGeneration.current;
    return () => {
      // React's development effect replay is not a real unmount. Defer the
      // release so a replacement setup can retain the current capability.
      queueMicrotask(() => {
        if (releaseGeneration.current === current && !released.current) {
          void (transport ? transport.close() : closeReadingChapter(chapter.id, session)).catch(() => { /* explicit close is retried by the reader; a stale token cannot close a new session */ });
        }
      });
    };
  }, [chapter.id, session, transport]);

  function selectPage(page: number) {
    setBoundary(null);
    const target = Math.max(0, Math.min(count - 1, page));
    current.current = target;
    anchor.current = { index: target, fraction: 0 };
    focusedAt.current = Date.now();
    failedSave.current = false;
    retryExit.current = null;
    setSaveError('');
    setReadAtEnd(false);
    setIndex(target);
    if (mode.current === 'scroll') jumpTo(target);
    else if (viewport.current) viewport.current.scrollTop = 0;
  }

  function jumpTo(page: number) {
    const node = pageElements.current.get(page);
    const root = viewport.current;
    if (node && root) root.scrollTop += node.getBoundingClientRect().top - root.getBoundingClientRect().top;
  }

  React.useLayoutEffect(() => {
    const changedMode = mode.current !== preferences.mode;
    mode.current = preferences.mode;
    if (preferences.mode === 'spread') spreadProgress.current = true;
    const root = viewport.current;
    if (!root || !visible) return;
    if (preferences.mode === 'scroll') {
      const node = pageElements.current.get(anchor.current.index);
      if (node) {
        const rect = node.getBoundingClientRect();
        const bounds = root.getBoundingClientRect();
        root.scrollTop += rect.top - bounds.top + rect.height * anchor.current.fraction;
      } else jumpTo(current.current);
    } else if (changedMode) root.scrollTop = 0;
  }, [preferences.mode, preferences.width, preferences.gap, preferences.gapSize, preferences.focus, settings, chapterMenu, visible]);

  function observeVisiblePages() {
    const root=viewport.current;
    if(!root||!visibleRef.current||!root.getClientRects().length)return;
    const bounds=root.getBoundingClientRect();
    for(const page of readerWindow(current.current,count,mode.current,grouping.current.columns)){
      if(!memory.current[page]?.shown||observed.current.has(page))continue;
      const rect=pageElements.current.get(page)?.getBoundingClientRect();
      if(rect&&rect.bottom>bounds.top&&rect.top<bounds.bottom&&rect.right>bounds.left&&rect.left<bounds.right)
        observed.current.add(page);
    }
    while (observed.current.has(contiguousObserved.current + 1)) contiguousObserved.current++;
    if(observed.current.size===count)setCoverageComplete(true);
  }

  function trackScroll() {
    const element = viewport.current;
    if (!element || !visibleRef.current || mode.current !== 'scroll' || closing) return;
    const bounds = element.getBoundingClientRect();
    const line = bounds.top + Math.min(bounds.height * 0.35, 220);
    // Inspect the actual page geometry. Pointer hit-testing fails in gaps
    // and when a settings drawer overlays the center of the viewport.
    let lo = 0, hi = count - 1;
    while (lo < hi) {
      const mid = Math.floor((lo + hi) / 2);
      const rect = pageElements.current.get(mid)?.getBoundingClientRect();
      if (!rect || rect.bottom >= line) hi = mid;
      else lo = mid + 1;
    }
    const nearby = [lo - 1, lo, lo + 1].flatMap((index) => {
      const rect = pageElements.current.get(index)?.getBoundingClientRect();
      return rect ? [{ index, top: rect.top, bottom: rect.bottom }] : [];
    });
    const page = visibleReadingPage(nearby, line) ?? current.current;
    // The top edge is the zoom anchor, independent of the progress reading line.
    let topLo = 0, topHi = count - 1;
    while (topLo < topHi) {
      const mid = Math.floor((topLo + topHi) / 2);
      const rect = pageElements.current.get(mid)?.getBoundingClientRect();
      if (!rect || rect.bottom > bounds.top) topHi = mid;
      else topLo = mid + 1;
    }
    const topRect = pageElements.current.get(topLo)?.getBoundingClientRect();
    if (topRect?.height) anchor.current = { index: topLo, fraction: Math.min(1, Math.max(0, (bounds.top - topRect.top) / topRect.height)) };
    if (Number.isInteger(page) && page >= 0 && page < count && page !== current.current) {
      current.current = page;
      focusedAt.current = Date.now();
      failedSave.current = false;
      retryExit.current = null;
      setSaveError('');
      setIndex(page);
    }
    // Reaching the actual end of the last loaded page, not merely fetching it.
    const last = pageElements.current.get(count - 1)?.getBoundingClientRect();
    const atEnd = !!last && last.top < bounds.bottom && last.bottom <= bounds.bottom + 12 && memory.current[count - 1]?.shown === true &&
      element.scrollHeight - element.scrollTop - element.clientHeight < 12;
    setReadAtEnd(atEnd);
    // Only resume natural-completion detection after moving away from the last page.
    if (last && last.top >= bounds.bottom + 12) jumpedToEnd.current = false;
    observeVisiblePages();
    if (!completed.current && atEnd && !jumpedToEnd.current && observed.current.size===count) finish.current = true;
  }

  function queueScroll() {
    cancelAnimationFrame(progressFrame.current);
    progressFrame.current = requestAnimationFrame(trackScroll);
  }
  React.useEffect(() => () => cancelAnimationFrame(progressFrame.current), []);
  React.useEffect(() => {
    const root = viewport.current;
    if (!root || !preferences.wheelZoom) return;
    function zoom(event: WheelEvent) {
      if (!event.ctrlKey) return;
      event.preventDefault();
      setPreferences((old) => ({ ...old, width: Math.min(100, Math.max(25, old.width + (event.deltaY < 0 ? 5 : -5))) }));
    }
    root.addEventListener('wheel', zoom, { passive: false });
    return () => root.removeEventListener('wheel', zoom);
  }, [preferences.wheelZoom]);

  React.useEffect(() => {
    const controller = new AbortController();
    const requestGeneration = ++generation.current;
    let running = false;
    const alive = () => !controller.signal.aborted && generation.current === requestGeneration;
    function publish() { if (alive()) setPages({ ...memory.current }); }
    // Re-evaluate after every acknowledgement. The user can turn a page or
    // request completion while an earlier progress mutation is outstanding.
    function progressTarget() {
      const page = current.current;
      // The leading page is the reading anchor. Resizing a spread can show
      // more or fewer images; it must not seek or move that saved anchor.
      // Resume seeds completion from this position, so never save beyond an
      // unseen page in a spread, even after turning to a later group.
      const visible = spreadProgress.current ? Math.min(page, contiguousObserved.current) : page;
      const wantFinish = finish.current && memory.current[count - 1]?.shown === true;
      const progress = wantFinish ? count - 1 : visible;
      const ready = !!memory.current[progress]?.shown ||
        (spreadProgress.current && progress >= start && observed.current.has(progress));
      return { progress, wantFinish, ready };
    }
    async function tick() {
      if (running || !alive() || !visibleRef.current) return;
      running = true;
      try {
        const { progress, wantFinish, ready } = progressTarget();
        const exiting = closeAction.current;
        const shouldSave = ready && !failedSave.current &&
          (saved.current !== progress || wantFinish) && (exiting || wantFinish || Date.now() - focusedAt.current >= 550);
        if (shouldSave) {
          try {
            const result = transport
              ? await transport.save(progress, wantFinish).then(value => ({ chapter: { id: chapter.id, lastPageRead: value.index, isRead: value.finished } }))
              : await readRequest<{ chapter?: { id?: number; lastPageRead?: number; isRead?: boolean } }>({ kind: 'progress', chapterId: chapter.id, session, index: progress, finished: wantFinish });
            if (!alive()) return;
            if (result?.chapter?.id !== chapter.id || result.chapter.lastPageRead !== progress ||
                typeof result.chapter.isRead !== 'boolean' || (wantFinish && !result.chapter.isRead)) {
              throw new Error(t({ id: "Reading progress was not confirmed. Retry the save.", message: "Reading progress was not confirmed. Retry the save." }));
            }
            saved.current = progress;
            // Only the request that actually marked completion can consume
            // that intent; a page-only save must not clear a newer finish.
            if (wantFinish) {
              finish.current = false;
              completed.current = true;
            }
            setLastSaved(progress);
            setSaveError('');
            callbacks.current.onSaved(progress, wantFinish);
            if (visibleRef.current && wantFinish && mode.current === 'scroll' && !closeAction.current && callbacks.current.autoNext && callbacks.current.boundary===null && callbacks.current.next) {
              const nextChapter = callbacks.current.next;
              closeAction.current = { run: () => callbacks.current.onChapter(nextChapter), release: true };
              setClosing(true);
            }
          } catch (error) {
            if (!alive()) return;
            failedSave.current = true;
            setSaveError(error instanceof Error ? error.message : t({ id: "Could not save reading progress.", message: "Could not save reading progress." }));
          }
        }
        if (!alive()) return;
        if (closeAction.current) {
          if (failedSave.current) {
            retryExit.current = closeAction.current;
            closeAction.current = null;
            setClosing(false);
            return;
          }
          const latest = progressTarget();
          if (latest.ready && (saved.current !== latest.progress || latest.wantFinish)) {
            // The next tick saves this latest intent before closing or
            // changing media. Do not release the native chapter capability.
            return;
          }
          const action = closeAction.current;
          closeAction.current = null;
          if (action.release && !released.current) {
            try {
              if (transport) await transport.close(); else await closeReadingChapter(chapter.id, session);
              if (!alive()) return;
              released.current = true;
            } catch (error) {
              if (!alive()) return;
              retryExit.current = action;
              setSaveError(error instanceof Error ? error.message : t({ id: "The reading session could not be closed.", message: "The reading session could not be closed." }));
              setClosing(false);
              return;
            }
          }
          // Switching to Music keeps this reader mounted; release the busy
          // state before executing the navigation callback.
          setClosing(false);
          action.run();
          return;
        }
        if (!visibleRef.current) return;
        const wanted = readerWindow(current.current, count, mode.current, grouping.current.columns);
        let evicted = false;
        for (const key of Object.keys(memory.current)) {
          const number = Number(key);
          if (!wanted.includes(number)) {
            const url = memory.current[number].url;
            if (url) URL.revokeObjectURL(url);
            delete memory.current[number];
            evicted = true;
          }
        }
        if (evicted) publish();
        const missing = wanted.find((number) => !memory.current[number]);
        if (missing === undefined) return;
        try {
          const url = transport ? await transport.page(missing, controller.signal) : await readImage({ kind: 'page', chapterId: chapter.id, index: missing }, controller.signal);
          if (!alive()) { URL.revokeObjectURL(url); return; }
          if (!readerWindow(current.current, count, mode.current, grouping.current.columns).includes(missing)) { URL.revokeObjectURL(url); return; }
          memory.current[missing] = { url };
        } catch (error) {
          if (!alive() || !readerWindow(current.current, count, mode.current, grouping.current.columns).includes(missing)) return;
          memory.current[missing] = { url: '', error: error instanceof Error ? error.message : t({ id: "Could not load this page.", message: "Could not load this page." }) };
        }
        publish();
      } finally { running = false; }
    }
    const timer = window.setInterval(() => void tick(), 160);
    void tick();
    return () => {
      controller.abort();
      window.clearInterval(timer);
      for (const page of Object.values(memory.current)) if (page.url) URL.revokeObjectURL(page.url);
      memory.current = {};
    };
  }, [chapter.id, count, session, start, transport]);

  function imageLoaded(page: number, image: HTMLImageElement) {
    const entry = memory.current[page];
    if (!entry || entry.url !== image.getAttribute('src')) return;
    if (image.naturalWidth && image.naturalHeight) {
      const ratio = image.naturalWidth / image.naturalHeight;
      entry.ratio = ratio;
      setDimensions((old) => old[page]?.ratio === ratio && old[page]?.height === image.naturalHeight
        ? old : { ...old, [page]: { ratio, height: image.naturalHeight } });
    }
    entry.shown = true;
    observeVisiblePages();
    setPages({ ...memory.current });
    // A one-page chapter can be fully visible without a scroll event.
    if (mode.current === 'scroll') queueScroll();
  }
  function imageFailed(page: number) {
    const entry = memory.current[page];
    if (!entry) return;
    if (entry.url) URL.revokeObjectURL(entry.url);
    memory.current[page] = { url: '', error: t({ id: "Could not display this page.", message: "Could not display this page." }) };
    setPages({ ...memory.current });
  }
  function retry(page: number) {
    delete memory.current[page];
    setPages({ ...memory.current });
  }
  function leave(action: () => void, complete = false, release = true) {
    if (closing || closeAction.current || released.current) return;
    if (complete) {
      if (!memory.current[count - 1]?.shown || (!completed.current && observed.current.size!==count)) return;
      finish.current = !completed.current;
    }
    failedSave.current = false;
    retryExit.current = null;
    closeAction.current = { run: action, release };
    setClosing(true);
    setSaveError('');
  }
  function retryProgress() {
    if (closing || released.current || closeAction.current) return;
    failedSave.current = false;
    const action = retryExit.current;
    retryExit.current = null;
    if (action) {
      closeAction.current = action;
      setClosing(true);
    }
    setSaveError('');
  }
  function offerBoundary(delta:-1|1,repeat=false) {
    if(repeat||closing||closeAction.current||released.current||settings||chapterMenu||boundary!==null)return;
    if(!(delta===1?next:previous))return;
    if(delta===1&&preferences.mode==='scroll'&&preferences.autoNext&&finish.current)return;
    boundaryOpener.current=document.activeElement instanceof HTMLElement?document.activeElement:null;
    setBoundary(delta);
  }
  function turn(delta:-1|1,repeat=false) {
    if(closing||boundary!==null)return;
    const root=viewport.current;
    const atEdge=readerPageBoundary(current.current,count,preferences.mode,delta,preferences.coverFirst,columns,fixedSpreads);
    if(atEdge){
      if(preferences.mode!=='scroll'||(delta===1?readAtEnd:(root?.scrollTop??0)<12))offerBoundary(delta,repeat);
      return;
    }
    const target = preferences.mode === 'spread' && fixedSpreads
      ? readerGroupTurn(current.current, count, delta, !!preferences.coverFirst, columns) : nextPageIndex(current.current, count, preferences.mode, delta);
    if (target !== current.current) selectPage(target);
  }
  React.useEffect(() => {
    const targetFor = (event: KeyboardEvent) => event.target instanceof Element ? event.target : null;
    const available = (event: KeyboardEvent) => {
      const target = targetFor(event);
      return visibleRef.current && !event.defaultPrevented && !event.isComposing &&
        (!target || target === document.body || target === document.documentElement || readerRoot.current?.contains(target)) &&
        !document.querySelector('dialog[open], [role="dialog"][data-state="open"], [role="menu"][data-state="open"]');
    };
    const commandFor = (event: KeyboardEvent) => {
      if (!available(event) || closing || closeAction.current || released.current ||
          targetFor(event)?.closest('input, select, textarea, [contenteditable]:not([contenteditable="false"]), [role="textbox"], [role="slider"], [role="combobox"]')) return null;
      return readerKeyCommand(event, preferences.mode, preferences.rtl, bindings, preferences.verticalPages);
    };
    function key(event: KeyboardEvent) {
      if (!available(event)) return;
      if (event.key === 'Escape' && !closing) { event.preventDefault(); if(!event.repeat){if (settings || chapterMenu || boundary!==null) dismissReaderPanel(); else leave(onClose);} return; }
      const target = targetFor(event);
      const command = commandFor(event);
      if (!command) return;
      if(boundary!==null){if(event.key!==' '||!target?.closest('button,a[href]'))event.preventDefault();return;}
      // Do not steal navigation from a settings drawer or the chapter picker.
      if ((settings || chapterMenu) && command.kind !== 'settings' && command.kind !== 'chapters') return;
      if (event.key === ' ' && target?.closest('button, a[href], [role="button"]')) return;
      event.preventDefault();
      switch (command.kind) {
        case 'chapter': {
          const adjacent = command.delta === 1 ? next : previous;
          if (adjacent) leave(() => onChapter(adjacent));
          break;
        }
        case 'page': turn(command.delta,event.repeat); break;
        case 'scroll':
        case 'viewport': {
          const root = viewport.current;
          if(root){
            if(command.delta===1?readAtEnd:root.scrollTop<12)offerBoundary(command.delta,event.repeat);
            else root.scrollBy({ top: command.delta * (command.kind === 'scroll' ? readReaderScroll() : Math.max(1, root.clientHeight * 0.9)),
              behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
          }
          break;
        }
        case 'first': jumpedToEnd.current = false; selectPage(0); break;
        case 'last':
          jumpedToEnd.current = true;
          selectPage(preferences.mode === 'spread'
            ? fixedSpreads ? readerSpreadStart(count - 1, !!preferences.coverFirst, columns, true) : Math.max(0, count - 2)
            : count - 1);
          break;
        case 'zoom': setPreferences(old => ({ ...old, width: Math.min(100, Math.max(25, old.width + command.delta * 5)) })); break;
        case 'reset-zoom': setPreferences(old => ({ ...old, width: READER_DEFAULTS.width })); break;
        case 'focus': setPreferences(old => ({ ...old, focus: !old.focus })); break;
        case 'settings': setSettings(old => !old); setChapterMenu(false); break;
        case 'chapters': setChapterMenu(old => !old); setSettings(false); break;
      }
    }
    const releaseKeys = ownDirectionalKeys(event => !settings && !chapterMenu && boundary === null && !!commandFor(event));
    window.addEventListener('keydown', key);
    return () => {
      releaseKeys();
      window.removeEventListener('keydown', key);
    };
  }, [index, preferences.mode, preferences.rtl, preferences.verticalPages, preferences.coverFirst, columns, fixedSpreads, closing, settings, chapterMenu, onClose, onChapter, previous, next, count, bindings, boundary, readAtEnd, preferences.autoNext]);

  const displayed = preferences.mode === 'scroll' ? Array.from({ length: count }, (_, page) => page)
    : readerDisplayedPages(index, count, preferences.mode, preferences.coverFirst, columns, fixedSpreads);
  const firstBoundary = readerPageBoundary(index,count,preferences.mode,-1,preferences.coverFirst,columns,fixedSpreads);
  const lastBoundary = readerPageBoundary(index,count,preferences.mode,1,preferences.coverFirst,columns,fixedSpreads);
  const canFinish = (preferences.mode === 'scroll' ? readAtEnd : lastBoundary) && !!pages[count - 1]?.shown && (coverageComplete||completed.current);
  const verticalPages = preferences.mode === 'single' && preferences.verticalPages;
  const rotation = preferences.mode === 'scroll' ? 0 : (preferences.rotation ?? 0);
  const filter = readerArtworkFilter(preferences);
  const clickZones = !!preferences.clickZones && preferences.mode !== 'scroll' && !settings && !chapterMenu && !closing && boundary === null;
  const allChapterGroups = chapterGroups(chapters);
  const chapterPosition = allChapterGroups.findIndex(group=>group.some(item=>item.id===chapter.id));
  const searchTerm = chapterQuery.trim().toLocaleLowerCase();
  const menuGroups = allChapterGroups.map(group=>group.filter(item=>(item.name+' '+(item.scanlator||'')).toLocaleLowerCase().includes(searchTerm))).filter(group=>group.length);
  if (chapterDescending) menuGroups.reverse();
  return <section ref={readerRoot} className="tsugi-chapter-reader yomi-chapter-reader" data-active={visible ? 'true' : 'false'} data-mode={preferences.mode} data-fit={preferences.mode === 'scroll' ? 'width' : preferences.fit} data-page-axis={verticalPages ? 'vertical' : 'horizontal'} data-page-rotation={rotation} data-background={preferences.background} data-preference-scope={scope.enabled ? 'title' : 'global'}
    data-focus={preferences.focus && !settings && !chapterMenu && boundary===null && !chromeVisible && !closing && !saveError && !preferenceError ? 'hidden' : 'visible'}
    data-focus-enabled={preferences.focus && !settings && !chapterMenu && boundary===null ? 'true' : 'false'}
    onKeyDown={event=>{
      // Handle a focused panel before the app-wide Back shortcut reaches the window.
      if(!visible || closing || event.defaultPrevented || event.nativeEvent.isComposing || event.key!=='Escape' || (!settings&&!chapterMenu&&boundary===null))return;
      if(event.target instanceof Element && event.target.closest('dialog[open],[role="menu"][data-state="open"]'))return;
      event.preventDefault();event.stopPropagation();if(!event.repeat)dismissReaderPanel();
    }}
    onPointerMove={(event) => {
      if (!preferences.focus) return;
      const height = window.innerHeight;
      setChromeVisible(event.clientY < 105 || event.clientY > height - 90);
    }}>

    <header className="tsugi-chapter-toolbar">
      <DetailBackButton className="tsugi-reader-exit" disabled={closing} onClick={() => leave(onClose)} label={t({ id: "Chapters", message: "Chapters" })}/>
      <div className="tsugi-reader-title min-w-0 flex-1"><h2 className="truncate font-semibold">{title}</h2><p className="truncate text-xs text-[--tsugi-muted]">{chapter.name}{chapter.scanlator ? ' · ' + chapter.scanlator : ''}</p></div>
      <button ref={chapterTrigger} className="tsugi-read-action" aria-keyshortcuts={bindings.chapters} aria-label={t({ id: "Chapter list", message: "Chapter list" })} aria-expanded={chapterMenu} onClick={() => { setBoundary(null); setChapterMenu(!chapterMenu); setSettings(false); }}><FiList aria-hidden /><span className="tsugi-reader-chapter-label">{chapter.name}</span></button>
      <button className="tsugi-read-action" aria-label={t({ id: "Previous chapter", message: "Previous chapter" })} aria-keyshortcuts={bindings.previousChapter} title={previous?.name} disabled={closing || !previous} onClick={() => previous && leave(() => onChapter(previous))}><FiChevronLeft aria-hidden /></button>
      <button className="tsugi-read-action" aria-label={t({ id: "Next chapter", message: "Next chapter" })} aria-keyshortcuts={bindings.nextChapter} title={next?.name} disabled={closing || !next} onClick={() => next && leave(() => onChapter(next))}><FiChevronRight aria-hidden /></button>
      {chapterCommunityKey &&
        <button type="button" className="tsugi-read-action tsugi-reader-comments" disabled={closing || communityStatus === 'opening'}
          aria-label={chapterCommentsLabel} title={chapterCommentsLabel} onClick={()=>void openChapterDiscussion(chapterCommunityKey)}>
          <FiMessageSquare aria-hidden/><span className="tsugi-reader-chapter-label"><Trans id="Comments">Comments</Trans></span>
        </button>}
      {onMusic && <button className="tsugi-read-action" disabled={closing} onClick={() => leave(onMusic, false, false)} aria-label={t({ id: "Music", message: "Music" })}><TsugiMediaIcon area="music" /></button>}
      {onAppSettings && <button className="tsugi-read-action" disabled={closing} onClick={onAppSettings} aria-label={t({ id: "App settings", message: "App settings" })}><TsugiAppSettingsIcon /><span className="tsugi-reader-chapter-label"><Trans id="App settings">App settings</Trans></span></button>}
      <button ref={settingsTrigger} className="tsugi-read-action tsugi-reader-settings-trigger" aria-keyshortcuts={bindings.settings} aria-label={t({ id: "Reader settings", message: "Reader settings" })} aria-expanded={settings} onClick={() => { setBoundary(null); setSettings(!settings); setChapterMenu(false); }}><TsugiWorkspaceSettingsIcon /></button>
      <button className="tsugi-read-action" aria-label={t({ id: "Focus mode", message: "Focus mode" })} aria-pressed={preferences.focus} onClick={() => { setPreferences((old) => ({ ...old, focus: !old.focus })); setChromeVisible(false); }}>{preferences.focus ? <FiMinimize aria-hidden /> : <FiMaximize aria-hidden />}</button>
    </header>
    {communityStatus === 'error' && <p className="tsugi-reader-comments-error" role="status">
      <Trans id="Couldn’t open chapter comments. If another discussion is open, close it and try again.">Couldn’t open chapter comments. If another discussion is open, close it and try again.</Trans>
    </p>}
    <div className="tsugi-chapter-body">
      <div ref={viewport} className="tsugi-chapter-viewport" onScroll={queueScroll}
        onClick={event => {
          if (!clickZones || event.detail !== 1 || event.altKey || event.shiftKey || event.metaKey || event.ctrlKey ||
              !(event.target instanceof Element) || event.target.closest('button,a,input,select,textarea')) return;
          const rect = event.currentTarget.getBoundingClientRect();
          const fraction = verticalPages ? (event.clientY - rect.top) / rect.height : (event.clientX - rect.left) / rect.width;
          const command = readerClickCommand(fraction, preferences.rtl && !verticalPages);
          if (command !== null) turn(command);
        }}
        style={{ '--reader-width': preferences.width + '%', '--reader-gap': preferences.gap ? (preferences.gapSize ?? DEFAULT_READER_GAP) + 'px' : '0px',
          '--reader-height': Math.round(preferences.width / READER_DEFAULTS.width * 85) + 'vh', '--reader-rotation': rotation + 'deg' } as React.CSSProperties}>
        <div className="tsugi-chapter-pages" data-direction={preferences.rtl && preferences.mode !== 'scroll' && !verticalPages ? 'rtl' : 'ltr'} data-page-count={preferences.mode === 'scroll' ? undefined : displayed.length}
          style={preferences.mode === 'spread' ? { '--reader-columns': displayed.length === 1 ? 1 : columns } as React.CSSProperties : undefined}>
          {displayed.map((page) => <div data-reader-page={page} className="tsugi-chapter-page" key={page}
            style={rotation ? { '--reader-image-ratio': dimensions[page]?.ratio ?? 0.72,
              '--reader-artwork-height': (dimensions[page]?.height ?? 720) + 'px' } as React.CSSProperties : undefined}
            ref={(node) => { if (node) pageElements.current.set(page, node); else pageElements.current.delete(page); }}>
            {pages[page]?.url ? <div className="tsugi-chapter-artwork">
              <img src={pages[page].url} style={filter ? { filter } : undefined} alt={t({ id: "Reading page", message: "Reading page" }) + ' ' + (page + 1)}
                onLoad={(event) => imageLoaded(page, event.currentTarget)} onError={() => imageFailed(page)} />
            </div>
              : <div className="tsugi-chapter-placeholder" style={{ aspectRatio: dimensions[page]?.ratio || (preferences.mode === 'scroll' ? 0.62 : 0.72) }}>
                <span>{page + 1} / {count}</span>
                {pages[page]?.error ? <><p className="max-w-xs text-center text-xs">{pages[page].error}</p><button className="tsugi-read-action" onClick={() => retry(page)}><Trans id="Retry page">Retry page</Trans></button></> : <Trans id="Loading page…">Loading page…</Trans>}
              </div>}
          </div>)}
        </div>
      </div>
      <ReadingCat visible={visible && !settings && !chapterMenu && boundary===null && !preferences.focus}
        pageToken={pages[index]?.shown && !pages[index]?.error ? session + ':' + index : null} completedAt={completedAt} />
      {boundary!==null && boundaryTarget && <aside className="tsugi-chapter-settings" data-ui="reader-chapter-boundary" aria-label={t({ id: "Chapter boundary", message: "Chapter boundary" })}>
        <div className="tsugi-reader-setting-group space-y-3">
          <h3 className="font-semibold">{boundary===1?<Trans id="Next chapter">Next chapter</Trans>:<Trans id="Previous chapter">Previous chapter</Trans>}</h3>
          <p className="text-sm">{boundaryTarget.name}{boundaryTarget.scanlator?' · '+boundaryTarget.scanlator:''}</p>
          <p className="text-xs text-[--tsugi-muted]"><Trans id="Open the adjacent chapter without requesting completion of this one.">Open the adjacent chapter without requesting completion of this one.</Trans></p>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="tsugi-read-action" disabled={closing} onClick={()=>leave(()=>onChapter(boundaryTarget))}><Trans id="Open chapter">Open chapter</Trans></button>
            <button type="button" ref={boundaryCancel} className="tsugi-read-action" disabled={closing} onClick={cancelBoundary}><Trans id="Cancel">Cancel</Trans></button>
          </div>
        </div>
      </aside>}
      {settings && <aside className="tsugi-chapter-settings tsugi-chapter-settings-options tsugi-settings-surface"><ReaderSettings value={preferences} onChange={setPreferences} onClose={dismissReaderPanel}
        titleScope={identity ? { enabled: scope.enabled, onChange: changeScope } : undefined} /></aside>}
      {chapterMenu && <aside ref={chapterPanel} className="tsugi-chapter-settings tsugi-reader-chapter-menu" aria-label={t({ id: "Chapter list", message: "Chapter list" })}>
        <div className="flex items-center justify-between gap-2"><h3 className="font-semibold"><Trans id="Chapters">Chapters</Trans></h3><button type="button" className="tsugi-reader-icon" onClick={dismissReaderPanel} aria-label={t({ id: "Close chapter list", message: "Close chapter list" })}><FiX aria-hidden/></button></div>
        <p className="text-sm text-[--tsugi-muted]"><Trans id="Current chapter">Current chapter</Trans> · {chapter.name}{chapter.scanlator?' · '+chapter.scanlator:''}</p>
        {sharedDiscussion && releaseDiscussion && chapterCommunityKey !== releaseDiscussion && hasTsugiCommunity(releaseDiscussion) &&
          <button type="button" className="tsugi-read-link" disabled={communityStatus === 'opening'} onClick={()=>void openChapterDiscussion(releaseDiscussion)}>
            <Trans id="MangaDex release comments">MangaDex release comments</Trans>
          </button>}

        <p className="text-xs tabular-nums text-[--tsugi-muted]">{chapterPosition>=0&&<>{chapterPosition+1} / </>}{allChapterGroups.length} <Trans id="chapters">chapters</Trans> · {index+1} / {count} <Trans id="pages">pages</Trans></p>
        <CompactSearch fieldClass="tsugi-picker-search" ref={chapterSearch} value={chapterQuery} onChange={(event) => setChapterQuery(event.target.value)} placeholder={t({ id: "Find a chapter", message: "Find a chapter" })} aria-label={t({ id: "Find a chapter", message: "Find a chapter" })} />
        <div className="flex flex-wrap items-center justify-between gap-2">
        <button className="tsugi-reader-link" onClick={() => setChapterDescending(!chapterDescending)}>{chapterDescending ? t({ id: "Newest first", message: "Newest first" }) : t({ id: "Oldest first", message: "Oldest first" })}</button>
          {chapterPosition>=0&&<button type="button" className="tsugi-reader-link" onClick={()=>{
            setChapterQuery('');
            setChapterJump(current=>current+1);
          }}><Trans id="Jump to current">Jump to current</Trans></button>}
        </div>
        {searchTerm&&<p role="status" className="text-xs text-[--tsugi-muted]">{menuGroups.flat().length} <Trans id="matching versions">matching versions</Trans></p>}
        {!menuGroups.length&&<p className="text-sm text-[--tsugi-muted]"><Trans id="No chapters match your filters.">No chapters match your filters.</Trans></p>}
        {menuGroups.map((group) => <div key={group[0].id} className="tsugi-reader-chapter-group">{group.map((item) => <button key={item.id} ref={item.id===chapter.id?chapterCurrent:undefined} className="tsugi-read-row" aria-current={item.id === chapter.id ? 'page' : undefined} disabled={closing} aria-disabled={item.id===chapter.id?true:undefined} tabIndex={item.id===chapter.id?-1:undefined} onClick={() => {if(item.id!==chapter.id)leave(() => onChapter(item));}}><span>{item.name}{item.scanlator && <small className="block text-[--tsugi-muted]">{item.scanlator}</small>}</span><small>{item.id===chapter.id ? t({ id: "Current chapter", message: "Current chapter" }) : item.isRead ? t({ id: "Read", message: "Read" }) : item.lastPageRead > 0 ? t({ id: "Resume", message: "Resume" }) : ''}{item.isBookmarked&&<span className="block"><Trans id="Bookmarked">Bookmarked</Trans></span>}</small></button>)}</div>)}
      </aside>}
    </div>
    <footer className="tsugi-chapter-toolbar tsugi-chapter-footer">
      <button className="tsugi-read-action" aria-label={t({ id: "Previous page", message: "Previous page" })} disabled={closing || boundary!==null || (firstBoundary && !previous)} onClick={() => turn(-1)}><FiChevronLeft aria-hidden /></button>
      <span className="tabular-nums text-sm">{index + 1} / {count}</span>
      <button className="tsugi-read-action" aria-label={t({ id: "Next page", message: "Next page" })} disabled={closing || boundary!==null || (lastBoundary && !next)} onClick={() => turn(1)}><FiChevronRight aria-hidden /></button>
      <input className="tsugi-chapter-jump" type="range" min={0} max={Math.max(1, count - 1)} value={index} disabled={count === 1 || closing} aria-label={t({ id: "Jump to page", message: "Jump to page" })} onChange={(event) => { const target = Number(event.target.value); jumpedToEnd.current = target === count - 1; selectPage(target); }} />
      <button className="tsugi-read-action" aria-label={t({ id: "Decrease page width", message: "Decrease page width" })} onClick={() => setPreferences((old) => ({ ...old, width: Math.max(25, old.width - 5) }))}><FiMinus aria-hidden /></button>
      <button className="tsugi-reader-link text-sm tabular-nums" aria-label={t({ id: "Reset page size", message: "Reset page size" })} onClick={() => setPreferences((old) => ({ ...old, width: READER_DEFAULTS.width }))}>{preferences.width}%</button>
      <button className="tsugi-read-action" aria-label={t({ id: "Increase page width", message: "Increase page width" })} onClick={() => setPreferences((old) => ({ ...old, width: Math.min(100, old.width + 5) }))}><FiPlus aria-hidden /></button>
      {canFinish && boundary===null && <button className="tsugi-read-action" disabled={closing} onClick={() => leave(next ? () => onChapter(next) : onClose, true)}>{next ? t({ id: "Finish and continue", message: "Finish and continue" }) : t({ id: "Finish chapter", message: "Finish chapter" })}</button>}
      {closing ? <span className="text-xs"><Trans id="Saving progress…">Saving progress…</Trans></span> : lastSaved !== null && <span className="text-xs text-[--tsugi-muted]"><Trans id="Progress saved">Progress saved</Trans></span>}
    </footer>
    {preferenceError && <div className="tsugi-read-error" role="alert"><Trans id="Could not confirm that reader preferences were saved. Active settings were kept.">Could not confirm that reader preferences were saved. Active settings were kept.</Trans> <button className="tsugi-read-action" onClick={() => setPreferenceError(false)}><Trans id="Dismiss">Dismiss</Trans></button></div>}
    {saveError && <div className="tsugi-read-error" role="alert">{saveError} <button className="tsugi-read-action" onClick={retryProgress}><Trans id="Retry">Retry</Trans></button><button className="tsugi-read-action" onClick={onClose}><Trans id="Exit without saving">Exit without saving</Trans></button></div>}
  </section>;
}
