import paperbackArt from '@/assets/design/resume/light-novel-paperback.webp';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { useDesktopArea } from '@/lib/desktop-area';
import { FiChevronRight, FiGrid, FiMoreHorizontal } from 'react-icons/fi';
import { Trans } from '@lingui/react/macro';
import { BrushBook, BrushBookmark, BrushCompass, BrushDownload, BrushPlus, BrushSearch, BrushSliders } from '@/components/tsugi-icons';
import { importBook, type BookEntry } from './book-library';
import { bookDisplayTitle } from './book-metadata';
import { CATALOGUE_NOVEL_TITLE_LIMIT, MANGABAKA_NOVEL_LICENSE, novelCatalogueUrl, type NovelCatalogueIdentity, type NovelCatalogueResult } from './light-novel-catalogue';
import { CardActionDropdown, CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { LandscapeSpotlight } from '@/components/landscape-spotlight';
import { SeriesBackdrop, type HeroCover } from './series-backdrop';
import { novelEditionArtwork } from './novel-edition-artwork';
import { LightNovelDiscovery } from './light-novel-discovery';
import { NovelCover } from './light-novel-cover';
import { LightNovelSources } from './light-novel-sources';
import { LightNovelExtensions, LNSourceCover, type NovelSourceTarget } from './light-novel-extensions';
import { supportsNovelSources } from './lnreader-native';
import { NovelReaderSettings } from './novel-reader-settings';
import { prepareNovelFont } from './novel-reader-fonts';
import { NovelShelfTransferActions } from './light-novel-transfer-actions';
import { normalizeNovelReaderPreferences, readNovelReaderPreferences, writeNovelReaderPreferences, type NovelReaderPreferences } from './novel-reader-preferences';
import { readNovelSourceLinks, writeNovelSourceLink, type NovelSourceLink } from './lnreader-links';
import { exactNovelResume } from './novel-resume';
import { canFetchNovelURL, installedNovelSources, type InstalledNovelSource, type SourceNovel } from './lnreader-actions';
import './light-novel-sources.css';
import {
  LIGHT_NOVEL_STATUSES, LIGHT_NOVEL_STORAGE, lightNovelProgressInput, lightNovelRows,
  loadLightNovels, novelSearchKey, writeLightNovel,
  type LightNovel, type LightNovelSnapshot, type LightNovelStatus,
} from './light-novel-library';

type Draft = { id?: string; title: string; edition: string; status: LightNovelStatus; volume: string; chapter: string; bookId: string; catalogue?: NovelCatalogueIdentity };
const randomId = () => Array.from(crypto.getRandomValues(new Uint8Array(16)), n => n.toString(16).padStart(2, '0')).join('');
const blank = (): Draft => ({ title: '', edition: '', status: 'planned', volume: '', chapter: '', bookId: '' });

function statusLabel(status: LightNovelStatus) {
  switch (status) {
    case 'planned': return t`Plan to read`;
    case 'reading': return t`Reading`;
    case 'completed': return t`Completed`;
    case 'on-hold': return t`On hold`;
    case 'dropped': return t`Dropped`;
  }
}
function messageFor(reason: unknown) {
  const code = reason instanceof Error ? reason.message : '';
  switch (code) {
    case 'novel-catalogue-duplicate': return t`That MangaBaka title is already on your shelf.`;
    case 'novel-duplicate': return t`That title and edition are already saved.`;
    case 'novel-fields': return t`Enter a title and whole, nonnegative progress numbers, or leave progress blank.`;
    case 'novel-limit': return t`This shelf has reached its limit of 512 entries.`;
    case 'novel-book-in-use': return t`That local ebook is already linked to another entry.`;
    case 'novel-changed': return t`The shelf changed in another view. Reload it before making changes.`;
    default: return t`Could not save your shelf. No changes were confirmed.`;
  }
}

function NovelShelfArtwork({row,source,link,local}:{row:LightNovel;source?:InstalledNovelSource;link?:NovelSourceLink;local?:Blob}){
  const [cover,setCover]=useState<HeroCover|null|undefined>(source&&link?.novel.cover||local?undefined:null);
  const lookup=useMemo(()=>novelEditionArtwork(row.catalogue?.id),[row.catalogue?.id]);
  return <><SeriesBackdrop identity={{title:row.title,author:link?.novel.author}} cover={cover} active featured lookup={lookup}/>
    <div className="tsugi-spotlight-source-cover">
      {source&&link?.novel.cover&&!local?<LNSourceCover source={source} cover={link.novel.cover} onHeroCover={setCover}/>
        :<NovelCover id={row.catalogue?.id} local={local} onHeroCover={setCover}/>}
    </div>
  </>;
}

export type NovelView='shelf'|'catalogue'|'sources'|'extensions'|'downloads'|'settings';

export function LightNovels({ view, setView, books, booksLoading, busy, localError, onOpenBook, onBookImported, seriesSearch, onSeriesSearchOpened }: {
  view:NovelView;setView(view:NovelView):void;
  seriesSearch?:{title:string}|null;onSeriesSearchOpened?:(intent:{title:string})=>void;
  books: BookEntry[]; booksLoading: boolean; busy: boolean; localError:string; onOpenBook(entry: BookEntry): void; onBookImported(entry: BookEntry): void;
}) {
  const desktop = useDesktopArea();
  const [readerPreferences, setReaderPreferences] = useState(() => readNovelReaderPreferences(localStorage));
  useEffect(()=>{void prepareNovelFont(readerPreferences.font).catch(()=>{});},[readerPreferences.font]);
  const [sourceTarget,setSourceTarget]=useState<NovelSourceTarget|null>(null);
  const [deferredArtwork,setDeferredArtwork]=useState<ReadonlySet<string>>(()=>new Set());
  useEffect(()=>{
    if(view!=='sources'&&view!=='extensions'&&view!=='downloads')setSourceTarget(null);
    if(view!=='shelf')setDeferredArtwork(current=>current.size?new Set():current);
  },[view]);
  const [sourceLinks,setSourceLinks]=useState(()=>readNovelSourceLinks());
  const [installedSources,setInstalledSources]=useState<InstalledNovelSource[]>([]);
  const extensionSources=supportsNovelSources();
  const [snapshot, setSnapshot] = useState<LightNovelSnapshot | null>(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<LightNovelStatus | 'all'>('all');
  const [featuredId,setFeaturedId]=useState('');
  const [sort, setSort] = useState<'title' | 'recent'>('recent');
  const [draft, setDraft] = useState<Draft | null>(null);
  const titleField = useRef<HTMLInputElement>(null);
  const localPicker = useRef<HTMLInputElement>(null);
  const [importing, setImporting] = useState(false);
  const importingFile = useRef(false);
  const addButton = useRef<HTMLButtonElement>(null);
  const actionButtons = useRef(new Map<string, HTMLButtonElement>());
  const editing = draft ? (draft.id || 'new') : null;

  function reload() {
    setDraft(null);
    try { setSnapshot(loadLightNovels(localStorage)); setError(''); }
    catch {
      setSnapshot(null);
      setError(t`Could not read the light novel shelf. Existing data has not been overwritten.`);
    }
  }

  // Resolve the local shelf before painting a header without its saved hero.
  useLayoutEffect(() => { reload(); }, []);
  useEffect(() => {
    const update = (event: StorageEvent) => {
      if (event.key === LIGHT_NOVEL_STORAGE || event.key === null) {
        setError(t`The shelf changed in another view. Reload it before making changes.`);
      }
    };
    window.addEventListener('storage', update);
    return () => window.removeEventListener('storage', update);
  }, []);
  useEffect(() => { if (editing) titleField.current?.focus(); }, [editing]);
  useEffect(() => {
    if(!extensionSources)return;
    let live=true;
    void installedNovelSources().then(rows=>{if(live)setInstalledSources(rows);},()=>{});
    return()=>{live=false;};
  },[extensionSources]);

  const entries = snapshot?.entries ?? [];
  const rows = lightNovelRows(entries, query, filter, sort);
  useEffect(()=>{
    const target=desktop?.libraryTarget;
    if(target?.kind!=='novel'||!snapshot||busy||draft)return;
    if(!snapshot.entries.some(row=>row.id===target.id)){desktop?.consumeLibraryTarget?.(target);return;}
    if(view!=='shelf'||query||filter!=='all'){setView('shelf');setQuery('');setFilter('all');return;}
    desktop?.consumeLibraryTarget?.(target);
    requestAnimationFrame(()=>{
      const row=Array.from(document.querySelectorAll<HTMLElement>('[data-novel-id]')).find(node=>node.dataset.novelId===target.id);
      row?.scrollIntoView({block:'center'});
      row?.querySelector<HTMLButtonElement>('button')?.focus({preventScroll:true});
    });
  },[desktop,snapshot,busy,draft,view,query,filter,setView]);
  const handledNovelResume=useRef<unknown>(null);
  useEffect(()=>{
    const target=desktop?.resumeTarget;
    if(target?.kind!=='novel'||!snapshot||busy||draft||handledNovelResume.current===target)return;
    handledNovelResume.current=target;
    desktop?.consumeResume?.(target);
    const row=snapshot.entries.find(item=>item.id===target.id);
    const link=readNovelSourceLinks().get(target.id);
    if(!row||!link||!exactNovelResume(row,link,target.fingerprint)){
      setError(t`This saved chapter changed. Open the light novel from your shelf to choose where to resume.`);
      return;
    }
    if(!extensionSources){setError(t`Light Novel sources are unavailable on this device.`);return;}
    setError('');setNotice('');
    setSourceTarget({id:row.id,title:row.title,catalogueId:row.catalogue?.id,link,resumeReading:true,exactResume:{offline:target.offline}});
    setView(target.offline?'downloads':'sources');
  },[desktop,snapshot,busy,draft,extensionSources,setView]);
  const savedCatalogueIds = new Set(entries.flatMap(entry => entry.catalogue ? [entry.catalogue.id] : []));
  const bookIndex = new Map(books.map(book => [book.id, book]));
  const taken = new Set(entries.filter(row => row.id !== draft?.id && row.bookId).map(row => row.bookId));
  function edit(row?: LightNovel) {
    setError('');
    setNotice('');
    setDraft(row ? {
      id: row.id, title: row.title, edition: row.edition, status: row.status,
      volume: row.volume === null ? '' : String(row.volume), chapter: row.chapter === null ? '' : String(row.chapter),
      bookId: row.bookId || '', catalogue: row.catalogue,
    } : blank());
  }
  function update(patch: Partial<Draft>) {
    setDraft(current => current ? { ...current, ...patch } : current);
  }
  async function attach(file?: File) {
    if (!file || importingFile.current) return;
    importingFile.current = true;
    setImporting(true);
    setError('');
    try {
      const book = await importBook(file);
      onBookImported(book);
      update({ bookId: book.id });
      setNotice(t`Local ebook added to Books. Save this light novel to link it to your shelf.`);
    } catch { setError(t`Could not import that file. Choose a valid EPUB or PDF of at most 128 MiB.`); }
    finally { importingFile.current = false; setImporting(false); }
  }
  function dismiss(id?: string) {
    setDraft(null);
    requestAnimationFrame(() => (id && actionButtons.current.get(id) || addButton.current)?.focus());
  }
  function save() {
    if (busy || importingFile.current || !snapshot || !draft) return;
    try {
      const previous = entries.find(entry => entry.id === draft.id);
      if (draft.bookId && draft.bookId !== previous?.bookId && !bookIndex.has(draft.bookId))
        throw new Error('novel-changed');
      const id = draft.id ?? randomId();
      const next = writeLightNovel(localStorage, snapshot, { kind: 'save', id, replacing: !!draft.id, now: Date.now(), entry: {
        title: draft.title, edition: draft.edition, status: draft.status,
        volume: lightNovelProgressInput(draft.volume), chapter: lightNovelProgressInput(draft.chapter),
        bookId: draft.bookId || null,
        ...(draft.catalogue ? { catalogue: draft.catalogue } : {}),
      } });
      setSnapshot(next);
      setError('');
      setNotice(t`Light novel saved.`);
      dismiss(draft.id);
    } catch (reason) { setError(messageFor(reason)); }
  }
  function saveCatalogue(result: NovelCatalogueResult) {
    if (busy || !snapshot || draft) return;
    try {
      setSnapshot(writeLightNovel(localStorage, snapshot, {
        kind: 'save', id: randomId(), replacing: false, now: Date.now(),
        entry: { title: result.title, edition: '', status: 'planned', volume: null, chapter: null, bookId: null, catalogue: result.identity },
      }));
      setError('');
      setNotice(t`Added to your shelf as Plan to read.`);
    } catch (reason) { setError(messageFor(reason)); }
  }
  function changeReaderPreferences(value: NovelReaderPreferences) {
    const next = normalizeNovelReaderPreferences(value);
    setReaderPreferences(next);
    writeNovelReaderPreferences(localStorage,next);
  }
  function show(next: typeof view) {
    if (next === view) return;
    setNotice('');
    if(next!=='sources'&&next!=='extensions')setSourceTarget(null);
    setView(next);
  }
  function remove(row: LightNovel) {
    if (busy || !snapshot) return;
    try {
      setSnapshot(writeLightNovel(localStorage, snapshot, { kind: 'remove', id: row.id }));
      if(sourceLinks.has(row.id))setSourceLinks(writeNovelSourceLink(row.id,null));
      setError('');
      setNotice(t`Light novel removed from the shelf.`);
      addButton.current?.focus();
    } catch (reason) { setError(messageFor(reason)); }
  }

  function openSources(row:LightNovel,resumeReading=false) {
    setError('');setNotice('');
    setSourceTarget({id:row.id,title:row.title,catalogueId:row.catalogue?.id,link:sourceLinks.get(row.id),resumeReading});
    setView('sources');
  }

  function findLinkedEdition({source,novel}: {source:InstalledNovelSource;novel:SourceNovel}) {
    const exact=canFetchNovelURL(novel.path,source.sourceOrigin);
    if(!exact)return;
    for(const [id,link] of sourceLinks)if(entries.some(row=>row.id===id)&&link.sourceKey===source.sourceKey&&
      canFetchNovelURL(link.novel.path,source.sourceOrigin)===exact)return {id,link};
  }

  function linkSource({source,novel}: {source:InstalledNovelSource;novel:SourceNovel}, targetId?:string) {
    if(!snapshot||busy||draft)throw new Error('lnreader-edition-link');
    const exact=canFetchNovelURL(novel.path,source.sourceOrigin);
    if(!exact)throw new Error('lnreader-edition-link');
    const links=readNovelSourceLinks();
    const known=[...links].find(([id,link])=>entries.some(row=>row.id===id)&&link.sourceKey===source.sourceKey&&
      canFetchNovelURL(link.novel.path,source.sourceOrigin)===exact);
    if(known&&(!targetId||known[0]===targetId))return known[0];
    if(known)throw new Error('lnreader-edition-link');
    const target=targetId&&entries.find(row=>row.id===targetId);
    if(targetId&&!target)throw new Error('lnreader-edition-link');
    const id=targetId??randomId();
    if(!target) {
      // A new source-owned edition must remain distinct even if two titles
      // and authors match. A real user-selected existing entry keeps its data.
      const title=novel.name.slice(0,220),titleKey=novelSearchKey(title);
      const name=source.name.slice(0,100).trim(), base=t`${name} edition`;
      const editions=new Set(entries.filter(row=>!row.catalogue&&novelSearchKey(row.title)===titleKey).map(row=>novelSearchKey(row.edition)));
      let edition=base.slice(0,126).trim(), sequence=1;
      while(editions.has(novelSearchKey(edition)))edition=base.slice(0,126).trim()+' · '+ ++sequence;
      setSnapshot(writeLightNovel(localStorage,snapshot,{kind:'save',id,now:Date.now(),replacing:false,
        entry:{title,edition,status:'planned',volume:null,chapter:null,bookId:null}}));
    }
    setSourceLinks(writeNovelSourceLink(id,{sourceKey:source.sourceKey,novel}));
    return id;
  }

  function saveSourceProgress(id:string,link:NovelSourceLink) {
    const current=readNovelSourceLinks().get(id);
    if(current&&current.sourceKey===link.sourceKey&&current.novel.path===link.novel.path)
      setSourceLinks(writeNovelSourceLink(id,link));
  }

  const continuing=rows.flatMap(row=>{
    const link=sourceLinks.get(row.id);
    const source=installedSources.find(item=>item.sourceKey===link?.sourceKey);
    return source&&link?.chapter&&row.status!=='completed'?[{row,link,source}]:[];
  }).slice(0,3);
  const featured=rows.find(row=>row.id===featuredId)??continuing[0]?.row??rows[0];
  const featuredLink=featured?sourceLinks.get(featured.id):undefined;
  const featuredSource=installedSources.find(source=>source.sourceKey===featuredLink?.sourceKey);
  const featuredBook=featured?.bookId?bookIndex.get(featured.bookId):undefined;
  const novelHeader=<div className="tsugi-novel-header">
      <header className="tsugi-reading-header"><div><p className="yomi-eyebrow"><Trans>Your reading space</Trans></p><h1><Trans>Light Novels</Trans></h1></div></header>
      <nav className="tsugi-library-shelves tsugi-novel-destinations" aria-label={t`Light Novels views`} data-selection-glide="border">
        <button type="button" aria-current={view==='shelf'?'page':undefined} onClick={() => show('shelf')}><BrushBookmark aria-hidden/><Trans>Your shelf</Trans></button>
        <button type="button" aria-current={view==='sources'?'page':undefined} disabled={!!draft} onClick={() => show('sources')}><BrushCompass aria-hidden/><Trans>Sources</Trans></button>
        {extensionSources&&<button type="button" aria-current={view==='extensions'?'page':undefined} disabled={!!draft} onClick={() => show('extensions')}><FiGrid aria-hidden/><Trans>Extensions</Trans></button>}
        <button type="button" aria-current={view==='catalogue'?'page':undefined} disabled={!!draft} onClick={() => show('catalogue')}><BrushSearch aria-hidden/><Trans>Find titles</Trans></button>
        {extensionSources&&<button type="button" aria-current={view==='downloads'?'page':undefined} disabled={!!draft} onClick={() => show('downloads')}><BrushDownload aria-hidden/><Trans>Downloads</Trans></button>}
        {extensionSources&&<button type="button" aria-current={view==='settings'?'page':undefined} disabled={!!draft} onClick={() => show('settings')}><BrushSliders aria-hidden/><Trans>Reading settings</Trans></button>}
        <SelectionGlide kind="border" selection={view} keyboard/>
      </nav>
    </div>;
  const novelHero=view==='shelf'&&!draft&&!query.trim()&&filter==='all'&&featured;
  return <section data-ui="tsugi-light-novels" data-novel-view={view} aria-label={t`Light novel shelf`} className="tsugi-novel-view space-y-5">
    {novelHero?<LandscapeSpotlight
        designArea="read" readingHeader={{area:'novels',content:novelHeader}} featuredKey={featured.id}
        title={featured.title} eyebrow={featuredLink?.chapter?t`Continue reading`:t`From your shelf`}
        description={featuredLink?.chapterName||featured.edition||statusLabel(featured.status)}
        actionLabel={featuredLink?.chapter?t`Resume reading`:featuredBook?t`Open local edition`:extensionSources?t`Find sources`:t`Edit light novel`}
        disabled={busy}
        onAction={()=>{if(featuredLink&&extensionSources)openSources(featured,!!featuredLink.chapter);else if(featuredBook)onOpenBook(featuredBook);else if(extensionSources)openSources(featured);else edit(featured);}}
        onNextFeatured={rows.length>1?()=>setFeaturedId(rows[(rows.indexOf(featured)+1)%rows.length].id):undefined}
        featuredPresentation={deferredArtwork.has(featured.id)?<div className="tsugi-spotlight-source-cover"><NovelCover/></div>:
          <NovelShelfArtwork key={featured.id+':'+(featuredBook?.id??'')+':'+(featuredSource?.digest??'')} row={featured} link={featuredLink} source={featuredSource} local={featuredBook?.cover}/>}
      />:novelHeader}
    {busy&&<p role="status"><Trans>Working with local files…</Trans></p>}
    {localError&&<p role="alert" className="tsugi-read-error">{localError}</p>}
    {notice && <p role="status" className="text-sm text-[--tsugi-muted]">{notice}</p>}
    {error && <div className="flex flex-wrap items-center gap-3"><p role="alert" className="tsugi-read-error">{error}</p><button className="tsugi-read-action" type="button" onClick={() => reload()}><Trans>Reload shelf</Trans></button></div>}
    <LightNovelDiscovery activate={view === 'catalogue'} seriesSearch={seriesSearch} onSeriesSearchOpened={onSeriesSearchOpened} canSave={!!snapshot && !busy && !draft}
      savedIds={savedCatalogueIds} onSave={saveCatalogue}/>
    {extensionSources?<LightNovelExtensions active={view==='sources'||view==='extensions'||view==='downloads'} tab={view==='extensions'||view==='downloads'?view:'browse'}
      onTabChange={next=>setView(next==='browse'?'sources':next)} target={sourceTarget} clearTarget={()=>show('shelf')}
      findLinkedEdition={findLinkedEdition} onLink={linkSource} onProgress={saveSourceProgress} onInstalled={setInstalledSources}
      readerPreferences={readerPreferences} onReaderPreferencesChange={changeReaderPreferences}/>:<LightNovelSources active={view === 'sources'}/>}
    {view==='settings'&&<section aria-labelledby="novel-reading-settings-title" className="tsugi-novel-discovery tsugi-novel-settings-view tsugi-settings-surface tsugi-hub-settings">
      <div className="tsugi-novel-discovery-heading"><h2 id="novel-reading-settings-title"><Trans>Light Novel settings</Trans></h2></div>
      <NovelReaderSettings value={readerPreferences} onChange={changeReaderPreferences} preview/>
    </section>}
    <div hidden={view !== 'shelf'} className="space-y-5 tsugi-novel-shelf">

      {!draft&&!!continuing.length&&!query.trim()&&filter==='all'&&<section className="tsugi-reading-resume" aria-label={t`Continue reading`}>
        <div className="yomi-section-heading"><h2><Trans>Continue reading</Trans></h2></div>
        <div className="tsugi-reading-resume-list">{continuing.map(({row,link,source})=>{const title=row.title;return <button type="button" className="tsugi-reading-resume-card tsugi-novel-resume-card" key={row.id} disabled={busy}
            onClick={()=>openSources(row,true)} aria-label={t`Resume reading ${title}`}>
            <LNSourceCover source={source} cover={link.novel.cover} enabled={view==='shelf'}/>
            <span><strong><bdi>{row.title}</bdi></strong><small>{link.chapterName??source.name}</small>
              <small className="yomi-resume-label"><Trans>Resume reading</Trans></small></span><FiChevronRight aria-hidden/>
          </button>;})}</div>
      </section>}
      <div className="yomi-section-heading">
        <div className="min-w-0">
          <h2><Trans>Your shelf</Trans></h2>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {view==='shelf'&&<NovelShelfTransferActions disabled={busy||!snapshot||!!draft} onImport={(next,ids)=>{
            // The import is offline. Resume normal catalogue artwork lookup
            // only when the user next opens the shelf.
            setDeferredArtwork(current=>new Set([...current,...ids]));
            setSourceLinks(current=>{
              if (!ids.some(id=>current.has(id)))return current;
              const next=new Map(current);for(const id of ids)next.delete(id);return next;
            });
            setSnapshot(next);setError('');
          }} onNotice={setNotice}/>}
          <button ref={addButton} type="button" className="tsugi-read-action" disabled={busy || !snapshot || !!draft} onClick={() => edit()}><BrushPlus aria-hidden/><Trans>Add light novel</Trans></button>
        </div>
      </div>
      {draft && <form className="tsugi-read-settings tsugi-novel-editor space-y-3" aria-label={draft.id ? t`Edit light novel` : t`Add light novel`} onSubmit={event => { event.preventDefault(); save(); }}>
        <h3 className="text-lg font-semibold">{draft.id ? <Trans>Edit light novel</Trans> : <Trans>Add light novel</Trans>}</h3>
        <div className="tsugi-novel-edition-fields">
          <label className="grid min-w-0 gap-1"><span><Trans>Novel title</Trans></span><input ref={titleField} className="tsugi-read-input w-full" required value={draft.title} readOnly={!!draft.catalogue} maxLength={draft.catalogue ? CATALOGUE_NOVEL_TITLE_LIMIT : 220} onChange={event => update({ title: event.target.value })}/></label>
          <label className="grid min-w-0 gap-1"><span><Trans>Edition or translation (optional)</Trans></span><input className="tsugi-read-input w-full" value={draft.edition} maxLength={140} onChange={event => update({ edition: event.target.value })}/></label>
        </div>
        <div className="tsugi-novel-progress-fields">
          <label className="grid min-w-0 gap-1"><span><Trans>Reading status</Trans></span><select className="tsugi-read-input w-full" value={draft.status} onChange={event => update({ status: event.target.value as LightNovelStatus })}>{LIGHT_NOVEL_STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select></label>
          <label className="grid min-w-0 gap-1"><span><Trans>Volumes read</Trans></span><input className="tsugi-read-input w-full" type="number" min={0} max={1_000_000} step={1} value={draft.volume} onChange={event => update({ volume: event.target.value })}/></label>
          <label className="grid min-w-0 gap-1"><span><Trans>Chapters read</Trans></span><input className="tsugi-read-input w-full" type="number" min={0} max={1_000_000} step={1} value={draft.chapter} onChange={event => update({ chapter: event.target.value })}/></label>
        </div>
        <label className="grid min-w-0 gap-1"><span><Trans>Local ebook edition (optional)</Trans></span><select className="tsugi-read-input w-full" value={draft.bookId} disabled={booksLoading || importing} onChange={event => update({ bookId: event.target.value })}>
          <option value="">{t`No ebook linked`}</option>
          {draft.bookId && !bookIndex.has(draft.bookId) && <option value={draft.bookId}>{t`Linked ebook unavailable`}</option>}
          {books.filter(book => !taken.has(book.id)).map(book => <option key={book.id} value={book.id}>{bookDisplayTitle(book)} · {book.name}</option>)}
        </select></label>
        <div className="flex flex-wrap items-center gap-3">
          <input ref={localPicker} hidden type="file" accept=".epub,.pdf" aria-label={t`Choose local ebook`} onChange={event => { void attach(event.target.files?.[0]); event.currentTarget.value = ''; }}/>
          <button type="button" className="tsugi-read-action tsugi-file-action" disabled={busy || importing} onClick={() => localPicker.current?.click()}><BrushPlus aria-hidden/>{importing ? <Trans>Importing ebook…</Trans> : <Trans>Import an EPUB or PDF</Trans>}</button>
          <p className="text-sm text-[--tsugi-muted]"><Trans>Your saved page is separate from your shelf’s chapter and volume counts.</Trans></p>
        </div>
        <div className="flex flex-wrap gap-2"><button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={busy || importing || !draft.title.trim()}><Trans>Save light novel</Trans></button><button type="button" className="tsugi-read-action" disabled={importing} onClick={() => { setError(''); dismiss(draft.id); }}><Trans>Cancel</Trans></button></div>
      </form>}

      {!!entries.length && <div className="tsugi-reading-filters">
        <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/><input value={query} maxLength={220} aria-label={t`Search light novels`} placeholder={t`Search light novels`} onChange={event => setQuery(event.target.value)}/></label>
        <select className="tsugi-read-input" aria-label={t`Light novel status filter`} value={filter} onChange={event => setFilter(event.target.value as typeof filter)}><option value="all">{t`All statuses`}</option>{LIGHT_NOVEL_STATUSES.map(status => <option key={status} value={status}>{statusLabel(status)}</option>)}</select>
        <select className="tsugi-read-input" aria-label={t`Sort light novels`} value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="recent">{t`Recently updated`}</option><option value="title">{t`Title`}</option></select>
      </div>}
      {snapshot && !entries.length && !draft && <div className="tsugi-reading-empty"><img className="tsugi-shelf-illustration" src={paperbackArt} alt="" width={64} height={64} decoding="async"/><h3><Trans>No light novels saved</Trans></h3><p><Trans>Browse a source to read online, or find a title to track it on your shelf.</Trans></p><div className="tsugi-empty-actions"><button className="tsugi-read-action tsugi-series-primary" type="button" onClick={() => show('sources')}><BrushCompass aria-hidden/><Trans>Browse sources</Trans></button><button className="tsugi-read-action" type="button" data-surface-finish="glass-pill" onClick={() => show('catalogue')}><BrushSearch aria-hidden/><Trans>Find a title</Trans></button></div></div>}
      {!!entries.length && !rows.length && <p className="text-[--tsugi-muted]"><Trans>No light novels match your filters.</Trans></p>}
      {!!rows.length && <ul className="tsugi-manga-grid reader-novel-shelf-grid" aria-label={t`Saved light novels`}>
        {rows.map(row => {
          const book = row.bookId && bookIndex.get(row.bookId);
          const { title, volume, chapter } = row;
          const linked=sourceLinks.get(row.id);
          const source=installedSources.find(item=>item.sourceKey===linked?.sourceKey);
          const cover=source&&linked?.novel.cover&&!(book&&book.cover)
            ? <LNSourceCover source={source} cover={linked.novel.cover} enabled={view==='shelf'}/>
            : <NovelCover id={deferredArtwork.has(row.id)?undefined:row.catalogue?.id} local={book ? book.cover : undefined}/>;
          const disabled=busy||!!draft;
          const openLabel=extensionSources?(linked?t`Open ${title}`:t`Find sources for ${title}`):book?t`Open ${title}`:t`Edit ${title}`;
          const open=()=>extensionSources?openSources(row):book?onOpenBook(book):edit(row);
          const catalogue=row.catalogue;
          const menu:CardContextAction[]=[
            ...(extensionSources?[{id:'open',label:linked?t`Open chapters`:t`Find sources`,icon:'book' as const,run:open}]:[]),
            ...(book?[{id:'open-local',label:book.position!==undefined?t`Resume reading`:t`Open local edition`,icon:'file' as const,run:()=>onOpenBook(book)}]:[]),
            {id:'edit',label:t`Edit`,run:()=>edit(row),focusAfterClose:()=>titleField.current},
            ...(catalogue?[{id:'open-catalogue',label:t`View on MangaBaka`,icon:'expand' as const,
              run:()=>window.open(novelCatalogueUrl(catalogue),'_blank','noopener,noreferrer')}]:[]),
            {id:'remove',label:t`Remove from shelf`,destructive:true,confirmLabel:t`Confirm removal`,run:()=>remove(row),focusAfterClose:()=>addButton.current},
          ];
          return <li key={row.id} className="tsugi-novel-shelf-row" data-novel-id={row.id}>
            <CardContextMenu title={title} actions={menu} disabled={disabled}>
              <div className="tsugi-novel-cover-row">
                <button className="tsugi-novel-cover-button" type="button" disabled={disabled} aria-label={openLabel} onClick={open}>{cover}</button>
                <div className="min-w-0 max-w-full grow break-words">
                  <h3 title={title} className="font-semibold [overflow-wrap:anywhere]"><bdi>{title}</bdi></h3>
                  {row.edition && <p className="text-sm text-[--tsugi-muted]">{row.edition}</p>}
                  <p className="flex flex-wrap gap-x-3 text-sm text-[--tsugi-muted]">
                    <span>{statusLabel(row.status)}</span>
                    {volume !== null && <span><Trans>Volumes read: {volume}</Trans></span>}
                    {chapter !== null && <span><Trans>Chapters read: {chapter}</Trans></span>}
                    {row.bookId && !book && !booksLoading && <span><Trans>Linked ebook unavailable</Trans></span>}
                    {linked&&<span><Trans>Online source linked</Trans></span>}
                  </p>
                </div>
              </div>
            </CardContextMenu>
            <CardActionDropdown title={title} actions={menu} disabled={disabled} align="end" ui="novel-card-actions"
              trigger={<button type="button" className="reader-novel-card-menu" disabled={disabled}
                ref={element=>{if(element)actionButtons.current.set(row.id,element);else actionButtons.current.delete(row.id);}}
                aria-label={t`More actions for ${title}`} title={t`More actions`}><FiMoreHorizontal aria-hidden/></button>}/>
          </li>;
        })}
      </ul>}
      <footer className="tsugi-novel-credit">
        <p><Trans>Light novels are saved on this device. They don’t sync to a tracker or change your manga or ebook progress.</Trans></p>
        {!!savedCatalogueIds.size && <a href={MANGABAKA_NOVEL_LICENSE} target="_blank" rel="noopener noreferrer"><Trans>MangaBaka data and license</Trans></a>}
      </footer>
    </div>
  </section>;
}
