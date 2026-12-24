import { DetailBackButton } from '@/components/detail-back-button';
import { ExtensionHealthBadge } from '@/components/shell/source-health';
import { readerLanguageMatches } from './source-metadata';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { CompactSearch } from '@/components/shell/search-controls';
import { BrushBook, BrushRight } from '@/components/tsugi-icons';
import { readEngineRequest, readEngineCover, readEnginePage, type ReadAction } from '@/lib/hosts/shell/reading';
import type { EngineCatalogue, EngineChapter, EngineDetails, EngineOpenChapter, EngineProgress,
  EngineReadRequest, EngineSaved, EngineSource, EngineSourceInventory, ReaderEngineCapabilities, ReaderIdentity, RedoRepositorySnapshot } from '@/lib/hosts/shell/reader-engines';
import { ChapterReader, type ChapterTransport } from './chapter-reader';
import { neighboringChapter, type ReadingChapter } from './reader-utils';
import { SourceIcon } from './source-icon';
import { ReaderRepositoryOrigin } from './repository-origin';

type Mode = 'popular' | 'latest' | 'search';
type View = 'repositories' | 'catalogue' | 'library' | 'history' | 'details';
type Send = <T>(action: ReadAction) => Promise<T>;
type SavedRow = EngineSaved['items'][number];
type Catalogue = { result: EngineCatalogue; mode: Mode; query: string; page: number };
const ENGINE = 'kotatsu-redo';
const SOURCE_PAGE = 40;

function sameIdentity<K extends 'source' | 'manga' | 'chapter'>(left: ReaderIdentity<K>, right: ReaderIdentity<K>) {
  return left.kind === right.kind && left.engine === right.engine && left.id === right.id;
}
function checkedProgress(value: EngineProgress, count: number) {
  return !!value && Number.isSafeInteger(value.index) && value.index >= 0 && value.index < count &&
    value.pageCount === count && typeof value.finished === 'boolean';
}
function invalid() {
  return new Error(t({ id: 'Could not verify the Reader engine response.', message: 'Could not verify the Reader engine response.' }));
}
async function closeChapter(open: EngineOpenChapter) {
  const result = await readEngineRequest<{ closed: boolean }>({ kind: 'close-chapter', chapter: open.identity, session: open.session });
  if (typeof result?.closed !== 'boolean') throw invalid();
}
async function readerIdentityKey(identity: ReaderIdentity<'manga' | 'chapter'>) {
  try {
    const bytes = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(JSON.stringify([identity.kind==='manga' ? 'tsugi-reader-engine' : 'tsugi-source-chapter-v1', identity.engine, identity.id])));
    return Array.from(new Uint8Array(bytes), value => value.toString(16).padStart(2, '0')).join('');
  } catch { return undefined; }
}

export function useRedoWorkspace({ probe, active, inventoryActive, visible, busy, releaseChapter, request }: {
  probe: boolean; active: boolean; inventoryActive: boolean; visible: boolean; busy: boolean; releaseChapter: boolean; request: Send;
}) {
  const [capability, setCapability] = React.useState<ReaderEngineCapabilities | null | undefined>();
  const [inventory, setInventory] = React.useState<EngineSourceInventory | null>(null);
  const [repositories, setRepositories] = React.useState<RedoRepositorySnapshot | null>(null);
  const [view, setView] = React.useState<View>('repositories');
  const [source, setSource] = React.useState<EngineSource | null>(null);
  const [catalogue, setCatalogue] = React.useState<Catalogue | null>(null);
  const [saved, setSaved] = React.useState<EngineSaved | null>(null);
  const [details, setDetails] = React.useState<EngineDetails | null>(null);
  const [open, setOpen] = React.useState<EngineOpenChapter | null>(null);
  const [progress, setProgress] = React.useState<Record<string, EngineProgress>>({});
  const [readerKey, setReaderKey] = React.useState<string>();
  const [chapterCommentId, setChapterCommentId] = React.useState<string>();
  const [error, setError] = React.useState('');
  const [working, setWorking] = React.useState(false);
  const returnView = React.useRef<View>('catalogue');
  const alive = React.useRef(false), scope = React.useRef(active), revision = React.useRef(0);
  const attempted = React.useRef(false), flight = React.useRef(false);
  React.useLayoutEffect(() => {
    alive.current = true;
    return () => { alive.current = false; revision.current++; };
  }, []);
  React.useLayoutEffect(() => {
    scope.current = active;
    if (!active) {
      revision.current++;
      attempted.current = false;
      setOpen(null); setDetails(null); setSource(null); setCatalogue(null); setSaved(null); setRepositories(null);
      setView('repositories'); setProgress({}); setError('');
    }
  }, [active]);
  React.useLayoutEffect(() => {
    if (releaseChapter) { revision.current++; setOpen(null); }
  }, [releaseChapter]);
  React.useEffect(() => {
    if (!probe || capability !== undefined) return;
    let current = true;
    void readEngineRequest<ReaderEngineCapabilities[]>({ kind: 'capabilities' }).then(rows => {
      if (current) setCapability(Array.isArray(rows) ? rows.find(row => row.engine === ENGINE && row.inventory === true) ?? null : null);
    }).catch(() => { if (current) setCapability(null); });
    return () => { current = false; };
  }, [probe, capability]);

  const send = <T,>(action: EngineReadRequest) => request<T>({ kind: 'engine-read', request: action });
  async function run(operation: (current: () => boolean) => Promise<void>) {
    if (flight.current || busy || !scope.current || !visible) return false;
    flight.current = true; setWorking(true); setError('');
    const stamp = revision.current;
    const current = () => alive.current && scope.current && stamp === revision.current;
    try { await operation(current); return current(); }
    catch (reason) { if (current()) setError(reason instanceof Error ? reason.message : String(reason)); return false; }
    finally { flight.current = false; if (alive.current) setWorking(false); }
  }
  function loadSources() {
    return run(async current => {
      const result = await send<EngineSourceInventory>({ kind: 'source-inventory', engine: ENGINE });
      if (!current()) return;
      if (result?.engine !== ENGINE || result.complete !== true || !Array.isArray(result.nodes) ||
          result.totalCount !== result.nodes.length || result.nodes.length > 10_000 ||
          result.nodes.some(row => row.identity?.engine !== ENGINE || row.identity.kind !== 'source' ||
            typeof row.identity.id !== 'string' || typeof row.name !== 'string' || typeof row.lang !== 'string') ||
          new Set(result.nodes.map(row => row.identity.id)).size !== result.nodes.length) throw invalid();
      setInventory(result);
    });
  }
  React.useEffect(() => {
    if (!inventoryActive || !visible || !capability?.inventory || inventory || attempted.current || busy || working || flight.current) return;
    attempted.current = true; void loadSources();
  }, [inventoryActive, visible, capability, inventory, busy, working]);

  function repositoryAction(kind: 'repositories' | 'add-repository' | 'refresh-repository' | 'remove-repository' | 'repository-sources', url?: string) {
    return run(async current => {
      setView('repositories'); setDetails(null);
      const result = await send<RedoRepositorySnapshot>(kind === 'repositories'
        ? { kind, engine: ENGINE } : { kind, engine: ENGINE, url: url ?? '' });
      if (!current()) return;
      const validSummary = (row: RedoRepositorySnapshot['repositories'][number]) =>
        typeof row?.url === 'string' && Number.isSafeInteger(row.siteCount) && row.siteCount > 0 && row.siteCount <= 10_000 &&
        Number.isSafeInteger(row.languageCount) && row.languageCount > 0 && row.languageCount <= row.siteCount &&
        Number.isSafeInteger(row.matchedCount) && row.matchedCount >= 0 && row.matchedCount <= row.siteCount;
      if (!result || !Array.isArray(result.repositories) || result.repositories.length > 8 ||
          !result.repositories.every(validSummary) ||
          new Set(result.repositories.map(row => row.url)).size !== result.repositories.length ||
          (result.selected !== null && (!validSummary(result.selected?.summary) ||
            !result.repositories.some(row => row.url === result.selected!.summary.url) ||
            !Array.isArray(result.selected.entries) || result.selected.entries.length !== result.selected.summary.siteCount ||
            result.selected.entries.some(row => typeof row?.name !== 'string' || typeof row.lang !== 'string' ||
              typeof row.contentType !== 'string' || typeof row.upstreamBroken !== 'boolean' ||
              (row.parserId !== null && typeof row.parserId !== 'string'))))) throw invalid();
      setRepositories(result);
    });
  }
  function showCatalogueOrigin() {
    if (flight.current) return;
    setDetails(null); setError(''); setView('repositories');
  }
  function reviewed(item: EngineSource) {
    return capability?.browse === true && !item.upstreamBroken &&
      (item.desktopReadable ?? capability.reviewedSources?.includes(item.identity.id)) === true;
  }
  function browse(item: EngineSource, mode: Mode, query = '', next = false) {
    if (!reviewed(item) || (mode === 'latest' && item.supportsLatest === false) ||
      (mode === 'search' && item.supportsSearch === false)) return Promise.resolve();
    const term = mode === 'search' ? query.trim() : '';
    if (mode === 'search' && !term) return Promise.resolve();
    const page = next ? catalogue?.result.nextPage : 1;
    if (!page || (next && (!catalogue || catalogue.mode !== mode || catalogue.query !== term ||
      !sameIdentity(catalogue.result.source, item.identity)))) return Promise.resolve();
    return run(async current => {
      setSource(item); setView('catalogue');
      if (!next) setCatalogue(null);
      const result = await send<EngineCatalogue>({ kind: 'catalogue', source: item.identity, page, mode, ...(term ? { query: term } : {}) });
      if (!current()) return;
      if (result?.engine !== ENGINE || !result.source || !sameIdentity(result.source, item.identity) ||
          !Array.isArray(result.items) || result.items.some(row => row.identity?.engine !== ENGINE || row.identity.kind !== 'manga') ||
          (result.nextPage !== null && result.nextPage !== page + 1)) throw invalid();
      const items = next && catalogue ? [...catalogue.result.items, ...result.items] : result.items;
      setCatalogue({ mode, query: term, page, result: { ...result, items: [...new Map(items.map(row => [row.identity.id, row])).values()] } });
    });
  }
  function showSaved(kind: 'library' | 'history') {
    return run(async current => {
      setView(kind); setDetails(null); setSaved(null);
      const result = await send<EngineSaved>({ kind, engine: ENGINE });
      if (!current()) return;
      if (result?.engine !== ENGINE || !Array.isArray(result.items) ||
          result.items.some(row => row.identity?.engine !== ENGINE || row.identity.kind !== 'manga')) throw invalid();
      setSaved(result);
    });
  }
  function showDetails(manga: ReaderIdentity<'manga'>, previous?: SavedRow) {
    return run(async current => {
      const result = await send<EngineDetails>({ kind: 'manga', manga });
      if (!current()) return;
      if (!result?.title?.identity || !sameIdentity(result.title.identity, manga) || !Array.isArray(result.chapters) ||
          result.chapters.some(chapter => chapter.identity?.engine !== ENGINE || chapter.identity.kind !== 'chapter' ||
            !chapter.identity.id.startsWith(manga.id + ':')) || typeof result.saved !== 'boolean') throw invalid();
      returnView.current = view;
      setProgress(previous?.lastChapter && previous.progress ? { [previous.lastChapter.id]: previous.progress } : {});
      setDetails(result); setView('details');
    });
  }
  function back() {
    if (flight.current) return;
    const target = returnView.current;
    setDetails(null); setError('');
    if (target === 'library' || target === 'history') void showSaved(target);
    else setView(target === 'catalogue' && source ? 'catalogue' : 'repositories');
  }
  function toggleLibrary() {
    if (!details) return Promise.resolve();
    const manga = details.title.identity, inLibrary = !details.saved;
    return run(async current => {
      const result = await send<{ identity: ReaderIdentity<'manga'>; inLibrary: boolean }>({ kind: 'set-library', manga, inLibrary });
      if (!current()) return;
      if (!result?.identity || !sameIdentity(result.identity, manga) || result.inLibrary !== inLibrary) throw invalid();
      setDetails(previous => previous && sameIdentity(previous.title.identity, manga) ? { ...previous, saved: inLibrary } : previous);
    });
  }
  function openChapter(chapter: EngineChapter) {
    if (!details || releaseChapter || !details.chapters.some(row => sameIdentity(row.identity, chapter.identity))) return Promise.resolve();
    const manga = details.title.identity;
    return run(async current => {
      // The shared reader saves and closes before a chapter switch. On an
      // unsuccessful next open, return to the confirmed detail list.
      setOpen(null);
      const [key, commentId] = await Promise.all([readerIdentityKey(manga),readerIdentityKey(chapter.identity)]);
      if (!current()) return;
      const result = await send<EngineOpenChapter>({ kind: 'chapter', chapter: chapter.identity });
      if (!result?.identity || !sameIdentity(result.identity, chapter.identity) ||
          !/^redo-[0-9a-f]{32}$/.test(result.session) || !Number.isSafeInteger(result.pageCount) ||
          result.pageCount < 1 || result.pageCount > 2000 || !checkedProgress(result.resume, result.pageCount)) throw invalid();
      if (!current()) { await closeChapter(result).catch(() => {}); return; }
      setReaderKey(key);
      setChapterCommentId(commentId);
      setProgress(previous => ({ ...previous, [chapter.identity.id]: result.resume }));
      setOpen(result);
    });
  }
  function savedProgress(index: number, finished: boolean) {
    if (!open) return;
    setProgress(previous => ({ ...previous, [open.identity.id]: { index, pageCount: open.pageCount, finished: finished || !!previous[open.identity.id]?.finished } }));
  }
  return { capability, inventory, view, source, catalogue, saved, details, open, progress, readerKey, chapterCommentId, error,
    busy: busy || working, reviewed, loadSources, browse, showSaved, showDetails, back, toggleLibrary, openChapter,
    repositories, repositoryAction, showCatalogueOrigin,
    savedProgress, closeReader: () => setOpen(null) };
}
type Workspace = ReturnType<typeof useRedoWorkspace>;

function languageLabel(code: string) {
  if (!code) return t({ id: 'Unknown language', message: 'Unknown language' });
  if (code === 'all') return t({ id: 'Multilingual', message: 'Multilingual' });
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(code) || code; }
  catch { return code; }
}
function LanguageBadge({ code }: { code: string }) {
  return <span className="tsugi-search-language shrink-0" title={languageLabel(code)} data-source-language={code}>{code ? code.toUpperCase() : '?'}</span>;
}
function EngineCover({ identity, title, visible }: { identity: ReaderIdentity<'manga'>; title: string; visible: boolean }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [url, setUrl] = React.useState('');
  const [failed, setFailed] = React.useState(false);
  React.useEffect(() => {
    setUrl(''); setFailed(false);
    const node = box.current;
    if (!visible || !node) return;
    const controller = new AbortController();
    let objectUrl = '';
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void readEngineCover(identity, controller.signal).then(image => {
        if (controller.signal.aborted) { URL.revokeObjectURL(image); return; }
        objectUrl = image; setUrl(image);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    }, { rootMargin: '160px' });
    observer.observe(node);
    return () => { controller.abort(); observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [identity.engine, identity.id, visible]);
  return <div ref={box} className="tsugi-manga-cover">{url && !failed
    ? <img src={url} alt="" decoding="async" data-cover-origin="source" onError={() => setFailed(true)}/>
    : <span className="yomi-cover-fallback" aria-hidden="true"><BrushBook/><span>{title}</span></span>}</div>;
}
function chapterName(chapter: EngineChapter, index: number) {
  if (chapter.title) return chapter.title;
  const number = chapter.number ?? index + 1;
  return t({ id: 'Chapter {number}', message: `Chapter ${number}` });
}

export function RedoRepositoryPane({ workspace: w, manage = false, onManage, enabledLanguages = [] }: { workspace: Workspace; manage?: boolean; onManage?: () => void; enabledLanguages?: readonly string[] }) {
  // Managed directories are persisted by the native engine, not seeded from the
  // bundled parser inventory. A removed directory stays removed on re-entry.
  const attempted = React.useRef(false);
  React.useEffect(() => {
    if (!w.busy && !w.repositories && (manage || w.inventory) && !attempted.current) {
      attempted.current = true;
      void w.repositoryAction('repositories');
    }
  }, [w.busy, w.repositories, w.inventory, manage, w.repositoryAction]);
  const [url,setUrl] = React.useState('');
  const [filter,setFilter] = React.useState('');
  const [language,setLanguage] = React.useState('*');
  const [page,setPage] = React.useState(0);
  const [hideWarnings,setHideWarnings] = React.useState(false);
  const selected = w.repositories?.selected;
  React.useEffect(() => { setFilter(''); setLanguage('*'); setPage(0); }, [selected?.summary.url]);
  const rows = (selected?.entries ?? []).filter(row => readerLanguageMatches(row.lang, enabledLanguages));
  const languages = [...new Set(rows.map(row=>row.lang))].sort((a,b)=>languageLabel(a).localeCompare(languageLabel(b)));
  const term=filter.trim().toLocaleLowerCase();
  const sourceIndex = new Map(w.inventory?.nodes.map(row => [row.identity.id, row]));
  const actualSource = (id: string | null) => id ? sourceIndex.get(id) : undefined;
  const available = (row: typeof rows[number]) => {
    const source=actualSource(row.parserId);
    return !row.upstreamBroken && !!source && w.reviewed(source);
  };
  const effectiveLanguage = languages.includes(language) ? language : '*';
  const matches=rows.filter(row=>(!hideWarnings||!row.upstreamBroken)&&(effectiveLanguage==='*'||row.lang===effectiveLanguage)&&
    (!term||[row.name,row.lang,languageLabel(row.lang)].join(' ').toLocaleLowerCase().includes(term)))
    .sort((a,b)=>Number(available(b))-Number(available(a))||a.name.localeCompare(b.name));
  const pages=Math.max(1,Math.ceil(matches.length/SOURCE_PAGE)), currentPage=Math.min(page,pages-1);
  return <section data-ui="redo-repositories">
    {manage && <>
    {w.error && <p role="alert" className="tsugi-read-error">{w.error}</p>}
    <form className="yomi-repository-form" onSubmit={event=>{event.preventDefault(); if(url.trim()) void w.repositoryAction('add-repository',url.trim()).then(ok=>{if(ok)setUrl('');});}}>

      <label className="yomi-repository-field">
        <span><Trans id="Kotatsu repository URL">Kotatsu repository URL</Trans></span>
        <input type="url" className="tsugi-read-input" required maxLength={2048} value={url}
          onChange={event=>setUrl(event.target.value)} placeholder="https://example.org/kotatsu.json"/>
      </label>
      <button type="submit" className="tsugi-read-action" disabled={w.busy||!url.trim()}><Trans id="Add repository">Add repository</Trans></button>
    </form>
    </>}
    {w.error && !w.repositories && (manage || w.inventory) && <button type="button" className="tsugi-read-action" disabled={w.busy} onClick={()=>void w.repositoryAction('repositories')}><Trans id="Retry">Retry</Trans></button>}
    <div className="mb-5">
      {(w.repositories?.repositories??[]).map(repo=><div key={repo.url} className="yomi-redo-repository-row">
        {manage ? <div className="yomi-repository-identity">
          <strong>{repo.url}</strong>
          <span><Trans id="Matched parsers">Matched parsers</Trans> <span data-count-badge="compact">{repo.matchedCount}</span></span>
        </div> : <button type="button" className="tsugi-read-row text-left" aria-pressed={selected?.summary.url===repo.url} disabled={w.busy} onClick={()=>void w.repositoryAction('repository-sources',repo.url)}>
          <span className="yomi-repository-identity"><strong>{repo.url}</strong><span><Trans id="Matched parsers">Matched parsers</Trans> <span data-count-badge="compact">{repo.matchedCount}</span></span></span><BrushRight aria-hidden/>
        </button>}
        {manage && <div className="flex flex-wrap gap-2">
          <button type="button" className="tsugi-read-action" disabled={w.busy} onClick={()=>void w.repositoryAction('refresh-repository',repo.url)}><Trans id="Refresh">Refresh</Trans></button>
          <button type="button" className="tsugi-read-action" disabled={w.busy} onClick={()=>void w.repositoryAction('remove-repository',repo.url)}><Trans id="Remove">Remove</Trans></button>
        </div>}
      </div>)}
      {w.repositories&&!w.repositories.repositories.length&&<p className="py-4 text-sm text-[--tsugi-muted]"><Trans id="No Kotatsu repositories added.">No Kotatsu repositories added.</Trans></p>}
    </div>
    {!manage && !w.inventory && w.error && <button type="button" className="tsugi-read-action mb-5" disabled={w.busy} onClick={()=>void w.loadSources()}><Trans id="Reload sources">Reload sources</Trans></button>}
    {!manage && onManage && w.repositories && <button type="button" className="tsugi-read-action mb-5" disabled={w.busy} onClick={onManage}><Trans id="Manage repositories">Manage repositories</Trans></button>}
    {!manage && selected&&<section data-ui="redo-repository-sources">
      <div className="mb-3">
        <h3 className="reader-chapter-heading"><Trans id="Repository sources">Repository sources</Trans> <span data-count-badge="heading">{selected.summary.siteCount}</span></h3>
        <ReaderRepositoryOrigin index={selected.summary.url}/>
      </div>
      <div className="tsugi-reading-filters mb-3">
        <CompactSearch fieldClass="grow" maxLength={200} value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}} aria-label={t({id:'Filter repository sources',message:'Filter repository sources'})} placeholder={t({id:'Filter sources',message:'Filter sources'})}/>
        <select className="tsugi-read-input" aria-label={t({id:'Repository source language',message:'Repository source language'})} value={effectiveLanguage} onChange={event=>{setLanguage(event.target.value);setPage(0);}}>
          <option value="*"><Trans id="All languages">All languages</Trans></option>{languages.map(code=><option key={code} value={code}>{languageLabel(code)}</option>)}
        </select>
      </div>
      <label className="mb-3 inline-flex items-center gap-2 text-sm text-[--tsugi-muted]">
        <input type="checkbox" checked={hideWarnings} onChange={event=>{setHideWarnings(event.target.checked);setPage(0);}} />
        <Trans id="Hide sources marked broken upstream">Hide sources marked broken upstream</Trans>
      </label>
      <p className="mb-3 text-xs text-[--tsugi-muted]" role="status">{matches.length} / {rows.length} <Trans id="sources shown">sources shown</Trans></p>
      {matches.slice(currentPage*SOURCE_PAGE,(currentPage+1)*SOURCE_PAGE).map((row,index)=>{
        const source=actualSource(row.parserId);
        return <div key={currentPage*SOURCE_PAGE+index} className="tsugi-read-row flex-wrap gap-3">
          <button type="button" data-repository-source={row.name} className="flex min-w-0 flex-1 items-center gap-3 text-left" disabled={w.busy||!available(row)} onClick={()=>{if(source)void w.browse({...source,lang:row.lang},'popular');}}>
            <SourceIcon/><span className="min-w-0 flex-1"><span className="block break-words font-medium">{row.name}</span><small className="text-[--tsugi-muted]">{languageLabel(row.lang)} · {row.contentType}</small></span><LanguageBadge code={row.lang}/><BrushRight aria-hidden className="shrink-0"/>
          </button>
          {row.upstreamBroken ? <ExtensionHealthBadge status="upstream-broken" /> : <span className="text-xs text-[--tsugi-muted]">{available(row)?<Trans id="Desktop supported">Desktop supported</Trans>:row.matchStatus==='ambiguous'?<Trans id="Multiple parser matches">Multiple parser matches</Trans>:row.matchStatus==='unsupported'?<Trans id="Unsupported on desktop">Unsupported on desktop</Trans>:<Trans id="Parser not available">Parser not available</Trans>}</span>}
        </div>;
      })}
      {!matches.length&&<p className="py-6 text-[--tsugi-muted]"><Trans id="No sources match these filters.">No sources match these filters.</Trans></p>}
      {pages>1&&<div className="mt-4 flex items-center justify-between"><button className="tsugi-read-action" disabled={!currentPage} onClick={()=>setPage(currentPage-1)}><Trans id="Previous">Previous</Trans></button><span>{currentPage+1} / {pages}</span><button className="tsugi-read-action" disabled={currentPage+1>=pages} onClick={()=>setPage(currentPage+1)}><Trans id="Next">Next</Trans></button></div>}
    </section>}
  </section>;
}

export function RedoBrowser({ workspace: w, visible, onManage, enabledLanguages = [] }: { workspace: Workspace; visible: boolean; onManage: () => void; enabledLanguages?: readonly string[] }) {
  const [query, setQuery] = React.useState('');
  const rows = w.inventory?.nodes ?? [];
  const detailsSourceId = w.details?.title.identity.id.split(':')[0];
  const detailsSource = detailsSourceId && rows.find(row => row.identity.id === detailsSourceId)?.name;
  const card = (row: {identity: ReaderIdentity<'manga'>; title: string}, saved?: SavedRow) =>
    <button type="button" className="tsugi-manga-card" key={row.identity.id} disabled={w.busy} onClick={() => void w.showDetails(row.identity,saved)}>
      <EngineCover identity={row.identity} title={row.title} visible={visible}/><span className="tsugi-manga-title">{row.title}</span>
      {saved?.progress && <span className="text-xs text-[--tsugi-muted]">{saved.progress.finished ? <Trans id="Read">Read</Trans> : <Trans id="Resume">Resume</Trans>} · {saved.progress.index + 1}/{saved.progress.pageCount}</span>}
    </button>;
  return <section data-ui="redo-workspace">
    <div className="tsugi-reading-list-header">
      <h2 className="text-xl font-semibold"><Trans id="Kotatsu sources">Kotatsu sources</Trans></h2>
      <nav className="tsugi-hub-source-filters flex flex-wrap gap-2" aria-label={t({ id: 'Kotatsu sections', message: 'Kotatsu sections' })}>
        <button type="button" aria-pressed={w.view === 'repositories'} disabled={w.busy} onClick={()=>void w.repositoryAction('repositories')}><Trans id="Source directories">Source directories</Trans></button>
        {w.capability?.library && <><button type="button" aria-pressed={w.view === 'library'} disabled={w.busy} onClick={() => void w.showSaved('library')}><Trans id="Library">Library</Trans></button>
        <button type="button" aria-pressed={w.view === 'history'} disabled={w.busy} onClick={() => void w.showSaved('history')}><Trans id="History">History</Trans></button></>}
      </nav>
    </div>
    {w.error && <p role="alert" className="tsugi-read-error">{w.error}</p>}
    {w.busy && <p role="status" className="yomi-loading"><Trans id="Loading…">Loading…</Trans></p>}
    {w.view === 'repositories' ? <RedoRepositoryPane workspace={w} onManage={onManage} enabledLanguages={enabledLanguages}/> : w.view === 'catalogue' && w.source ? <section data-ui="redo-catalogue">
      <div className="mb-5 flex flex-wrap items-center gap-3">
        <DetailBackButton disabled={w.busy} onClick={w.showCatalogueOrigin} label={t({id:"Back",message:"Back"})}/>
        <div className="mr-auto min-w-0">
          <h3 className="text-xl font-semibold">{w.source.name}</h3>
          {w.repositories?.selected && <ReaderRepositoryOrigin index={w.repositories.selected.summary.url}/>}
        </div>
        <LanguageBadge code={w.source.lang}/>
        <button className="tsugi-read-action" disabled={w.busy} aria-pressed={w.catalogue?.mode === 'popular'} onClick={() => void w.browse(w.source!,'popular')}><Trans id="Popular">Popular</Trans></button>
        <button className="tsugi-read-action" disabled={w.busy || w.source.supportsLatest === false} aria-pressed={w.catalogue?.mode === 'latest'} onClick={() => void w.browse(w.source!,'latest')}><Trans id="Latest">Latest</Trans></button>
      </div>
      {w.source.supportsSearch !== false && <form className="mb-5 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (query.trim()) void w.browse(w.source!,'search',query); }}>
        <CompactSearch fieldClass="grow" maxLength={200} value={query} onChange={event => setQuery(event.target.value)} aria-label={t({ id: 'Search manga', message: 'Search manga' })} placeholder={t({ id: 'Search manga', message: 'Search manga' })}/>
        <button className="tsugi-read-action" disabled={w.busy || !query.trim()}><Trans id="Search">Search</Trans></button>
      </form>}
      <div className="tsugi-manga-grid">{w.catalogue?.result.items.map(row => card(row))}</div>
      {w.catalogue && !w.catalogue.result.items.length && <p className="py-6 text-[--tsugi-muted]"><Trans id="No manga found.">No manga found.</Trans></p>}
      {w.catalogue?.result.nextPage && <button className="tsugi-read-action mt-4" disabled={w.busy} onClick={() => void w.browse(w.source!,w.catalogue!.mode,w.catalogue!.query,true)}><Trans id="More results">More results</Trans></button>}
    </section> : w.view === 'details' && w.details ? <section data-ui="redo-details">
      <DetailBackButton className="mb-5" disabled={w.busy} onClick={w.back} label={t({id:"Back",message:"Back"})}/>
      <div className="mb-6 flex flex-wrap items-start gap-6"><div className="w-[156px] max-w-full shrink-0"><EngineCover identity={w.details.title.identity} title={w.details.title.title} visible={visible}/></div>
        <div className="min-w-0 flex-1"><p className="mb-2 text-sm text-[--tsugi-muted]"><Trans id="Kotatsu Redo">Kotatsu Redo</Trans>{detailsSourceId && <> · {detailsSource || detailsSourceId}</>}</p><h3 className="mb-2 text-2xl font-semibold break-words">{w.details.title.title}</h3>
          <p className="mb-4 text-sm text-[--tsugi-muted]">{w.details.title.authors.join(' · ')}</p>
          <button className="tsugi-read-action tsugi-series-primary" disabled={w.busy} onClick={() => void w.toggleLibrary()}>{w.details.saved ? <Trans id="Remove from library">Remove from library</Trans> : <Trans id="Add to library">Add to library</Trans>}</button>
          {w.details.description && <p className="mt-4 whitespace-pre-wrap break-words">{w.details.description}</p>}
        </div></div>
      <h3 className="reader-chapter-heading mb-3"><Trans id="Chapters">Chapters</Trans> <span className="reader-chapter-count" data-count-badge="heading">{w.details.chapters.length}</span></h3>
      <div className="tsugi-series-chapters">{w.details.chapters.map((chapter,index) => {
        const progress = w.progress[chapter.identity.id];
        return <div key={chapter.identity.id} className="tsugi-chapter-list-item" data-read-state={progress?.finished ? 'read' : progress ? 'resume' : 'unread'}>
          <button type="button" className="tsugi-read-row tsugi-chapter-row w-full focus-visible:rounded-md focus-visible:outline focus-visible:outline-1 focus-visible:outline-offset-[-2px] focus-visible:outline-[--tsugi-accent]" data-engine-chapter={chapter.identity.id} disabled={w.busy} onClick={() => void w.openChapter(chapter)}>
            <span className="reader-chapter-main min-w-0 flex-1 text-left">{chapter.number !== null && <span className="reader-chapter-number" aria-hidden="true">{String(chapter.number).padStart(2, '0')}</span>}
              <span className="min-w-0"><span className="block break-words font-medium">{chapterName(chapter,index)}</span><small className="text-xs text-[--tsugi-muted]">{[chapter.branch,chapter.scanlator].filter(Boolean).join(' · ')}</small></span>
            </span>
            <span className="manga-chapter-status text-xs text-[--tsugi-muted]">{progress?.finished ? <Trans id="Read">Read</Trans> : progress ? <Trans id="Resume">Resume</Trans> : <Trans id="Unread">Unread</Trans>}</span>
          </button>
        </div>;
      })}</div>
    </section> : <section data-ui="redo-saved">
      <p className="mb-4 text-sm text-[--tsugi-muted]"><Trans id="This collection belongs to Kotatsu Redo. Your Suwayomi library is unchanged.">This collection belongs to Kotatsu Redo. Your Suwayomi library is unchanged.</Trans></p>
      <div className="tsugi-manga-grid">{w.saved?.items.map(row => card(row,row))}</div>
      {w.saved && !w.saved.items.length && <p className="py-6 text-[--tsugi-muted]"><Trans id="No saved titles yet.">No saved titles yet.</Trans></p>}
    </section>}
  </section>;
}

export function RedoReader({ workspace: w, visible, onMusic, onAppSettings }: { workspace: Workspace; visible: boolean; onMusic?: () => void; onAppSettings?: () => void }) {
  const open = w.open!, details = w.details!;
  // The shared presentation component uses local row numbers. Native
  // requests always carry the engine-qualified chapter and exact token.
  const chapters: ReadingChapter[] = details.chapters.map((chapter,index) => ({
    id: index + 1, name: chapterName(chapter,index), chapterNumber: chapter.number ?? undefined,
    sourceOrder: index, scanlator: [chapter.branch,chapter.scanlator].filter(Boolean).join(' · '),
    isRead: !!w.progress[chapter.identity.id]?.finished, lastPageRead: w.progress[chapter.identity.id]?.index ?? 0,
    pageCount: w.progress[chapter.identity.id]?.pageCount ?? 0,
  }));
  const index = details.chapters.findIndex(chapter => sameIdentity(chapter.identity,open.identity));
  const chapter = chapters[index];
  const transport = React.useMemo<ChapterTransport>(() => ({
    page: (index, signal) => readEnginePage({ kind: 'session-page', chapter: open.identity, session: open.session, index },signal),
    save: async (index, finished) => {
      const result = await readEngineRequest<EngineProgress>({ kind: 'progress', chapter: open.identity, session: open.session, index, finished });
      if (!checkedProgress(result,open.pageCount) || result.index !== index || (finished && !result.finished)) throw invalid();
      return result;
    },
    close: () => closeChapter(open),
  }), [open]);
  if (!chapter) return <p role="alert">{t({ id: 'Could not verify the Reader engine response.', message: 'Could not verify the Reader engine response.' })}</p>;
  return <ChapterReader key={open.session} transport={transport} title={details.title.title} identity={w.readerKey}
    visible={visible} onMusic={onMusic} onAppSettings={onAppSettings} chapter={{...chapter,sourceCommentId:w.chapterCommentId}} session={open.session}
    count={open.pageCount} start={open.resume.index} chapters={chapters}
    previous={neighboringChapter(chapters,chapter,-1)} next={neighboringChapter(chapters,chapter,1)}
    onClose={w.closeReader} onChapter={row => { const selected = details.chapters[row.id - 1]; if (selected) void w.openChapter(selected); }}
    onSaved={w.savedProgress}/>;
}
