import { localGradientBackdrop } from '@/components/local-gradient-art';
import { captureWorkspaceLight } from '@/lib/artwork/workspace-light';
import { DetailBackButton } from '@/components/detail-back-button';
import { magneticAction } from '@/components/interaction-motion';
import { WatchIcon } from '@/components/shell/watch-icons';
import { SelectionGlide } from '@/components/shell/selection-glide';
import hardbackArt from '@/assets/design/resume/ebook-hardback.webp';
import { CardContextMenu, type CardContextAction } from '@/components/media/card-context-menu';
import { discordShareActions } from '@/components/media/discord-share';
import { bookShare } from '@/lib/discord-share-model';
import { FaDiscord } from 'react-icons/fa';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { toast } from 'sonner';
import { Trans } from '@lingui/react/macro';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { BrushBook, BrushPlus, BrushUpload, BrushSearch, BrushRefresh, BrushGrid, BrushRight, BrushSliders, BrushClose } from '@/components/tsugi-icons';
import { LandscapeSpotlight } from '@/components/landscape-spotlight';
import { useDesktopArea } from '@/lib/desktop-area';
import { getBookFile, importBook, listBooks, removeBook, setCustomBookCover, type BookEntry } from './book-library';
import { BookReader } from './book-reader';
import { BookReaderSettings } from './book-reader-settings';
import { clearSpecificBookPreferences, readBookReaderPreferences, saveBookReaderPreferences } from './book-reader-preferences';
import { BookMetadataPanel } from './book-metadata-panel';
import { LightNovels, type NovelView } from './light-novels';
import { supportsNovelSources } from './lnreader-native';
import { bookDisplayTitle, readBookMetadata } from './book-metadata';
import { useBookJacket } from './use-book-jacket';
import { BookCarousel } from './book-carousel';
import { CAROUSEL_LAYOUT_KEY } from './book-carousel-model';
import './yomi.css';
import './book-reader-settings.css';
import './book-detail.css';

function BookCover({ book, showProgress = false, ambient = false, spotlight = false }: { book: BookEntry; showProgress?: boolean; ambient?: boolean; spotlight?: boolean }) {
  const { source, origin, reject, loaded: accept } = useBookJacket(book);
  const [ready,setReady]=useState('');
  // One decoded jacket supplies both the full-bleed atmosphere and the
  // foreground cover. Always render the backdrop and cover slot, even while
  // a local Blob resolves or the selected online cover fails.
  if (spotlight) {
    const loaded=!!source&&ready===source;
    return <>
      <div className="tsugi-hero-artwork tsugi-spotlight-backdrop yomi-series-backdrop" data-ui="book-spotlight-backdrop" data-artwork-kind={loaded?'cover':'fallback'} aria-hidden="true" style={!loaded?localGradientBackdrop("/design/shared/hero-train.webp"):undefined}>
        {source&&<img key={source} className="yomi-series-matched-art" src={source} alt="" data-artwork-kind="cover" referrerPolicy="no-referrer"
          style={{opacity:loaded?1:0}} onError={reject} onLoad={event=>{
            if(!accept(event.currentTarget))return;
            setReady(source);
          }}/>}
      </div>
      <div className="tsugi-spotlight-source-cover" data-book-cover-ready={loaded} aria-hidden="true">
        <div className="tsugi-manga-cover tsugi-book-cover">{loaded&&<img key={source} src={source} alt="" data-cover-origin={origin} referrerPolicy="no-referrer" onError={reject}/>}</div>
      </div>
    </>;
  }
  if (ambient) return source ? <img className="book-detail-ambience" src={source} alt="" aria-hidden
    referrerPolicy="no-referrer" onLoad={event=>accept(event.currentTarget)} onError={reject}/> : null;
  return <div className="tsugi-manga-cover tsugi-book-cover">{source ? <img src={source} alt="" loading="lazy" data-cover-origin={origin} referrerPolicy="no-referrer" onLoad={event=>accept(event.currentTarget)} onError={reject}/> : <span className="yomi-cover-fallback" aria-hidden="true"><BrushBook/><span>{bookDisplayTitle(book)}</span><small>{book.format.toUpperCase()}</small></span>}
    {showProgress&&<progress className="tsugi-cover-resume-progress" max={1} value={book.fraction||0} aria-label={t`Reading progress`}/>}
  </div>;
}

function bookDate(value: number | undefined) {
  if (!value || !Number.isFinite(value)) return '';
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}

export function BooksPage({shelf='books',seriesSearch,onSeriesSearchOpened}:{shelf?:'books'|'novels';seriesSearch?:{title:string}|null;onSeriesSearchOpened?:(intent:{title:string})=>void}) {
  const actions = useDesktopArea();
  const picker = useRef<HTMLInputElement>(null);
  const content = useRef<HTMLDivElement>(null);
  const readerPicker = useRef<HTMLInputElement>(null);
  const coverPicker = useRef<HTMLInputElement>(null);
  const coverTarget = useRef<string | undefined>(undefined);
  const [metadataOpen,setMetadataOpen] = useState(false);
  const railSearchInput = useRef<HTMLInputElement>(null);
  const [books, setBooks] = useState<BookEntry[]>([]);
  const [active, setActive] = useState<{entry: BookEntry; file: File} | null>(null);
  const [details, setDetails] = useState<BookEntry | null>(null);
  const [novelView,setNovelView]=useState<NovelView>('shelf');
  useEffect(() => {
    if (shelf === 'novels' && seriesSearch && !active) setNovelView('catalogue');
  }, [shelf, seriesSearch, active]);
  const novelExtensions=supportsNovelSources();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<'all' | 'reading'>('all');
  const [format, setFormat] = useState<'all' | 'epub' | 'pdf'>('all');
  const [showBookSettings, setShowBookSettings] = useState(false);
  const [settingsFormat, setSettingsFormat] = useState<'epub' | 'pdf'>('epub');
  const [bookPreferences, setBookPreferences] = useState(readBookReaderPreferences);
  const bookSettingsTitle = useRef<HTMLHeadingElement>(null);
  const openBookSettings = useRef<HTMLButtonElement>(null);
  const hideBookSettings = () => { setShowBookSettings(false); requestAnimationFrame(()=>openBookSettings.current?.focus()); };
  useEffect(() => { if (showBookSettings) bookSettingsTitle.current?.focus(); }, [showBookSettings]);
  const [sort, setSort] = useState<'recent' | 'title'>('recent');
  const [shelfLayout,setShelfLayout]=useState<'carousel'|'grid'>(()=>{try{return localStorage.getItem(CAROUSEL_LAYOUT_KEY)==='grid'?'grid':'carousel';}catch{return 'carousel';}});
  function chooseLayout(layout:'carousel'|'grid'){
    setShelfLayout(layout);try{localStorage.setItem(CAROUSEL_LAYOUT_KEY,layout);}catch{/* Session selection still works. */}
  }
  const [spotlightId, setSpotlightId] = useState('');
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState('');
  const [confirm, setConfirm] = useState(false);
  const refresh = useCallback(async () => {
    setLoading(true);
    try { setBooks(await listBooks()); setLoaded(true); }
    catch { setError(t`Could not read the local book library.`); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { void refresh(); }, [refresh]);
  useEffect(()=>{
    const restored=()=>{setDetails(null);setConfirm(false);void refresh();};
    window.addEventListener('tsugi-book-metadata-restored',restored);
    return ()=>window.removeEventListener('tsugi-book-metadata-restored',restored);
  },[refresh]);
  async function add(files: FileList | null, enterReader=false) {
    if (!files || busy) return;
    const selected = Array.from(files).slice(0, enterReader?1:20);
    setBusy(true); setError('');
    let failed = 0;
    for (const file of selected) {
      try {
        const entry=await importBook(file);
        if(enterReader){
          setActive({entry,file:await getBookFile(entry)});
          setDetails(null);setShowBookSettings(false);setConfirm(false);
        }
      } catch { failed++; }
    }
    if (failed) {
      const notice=t`${failed} books could not be imported. Choose valid EPUB or PDF files of at most 128 MiB.`;
      setError(notice);if(enterReader)toast.error(notice);
    }
    await refresh(); setBusy(false);
  }
  async function open(entry: BookEntry) {
    setBusy(true); setError('');
    try { setActive({ entry, file: await getBookFile(entry) }); setShowBookSettings(false); setDetails(null); setConfirm(false); }
    catch { setError(t`Could not open the saved book.`); }
    finally { setBusy(false); }
  }
  const handledResume = useRef<unknown>(null);
  useEffect(() => {
    const target = actions?.resumeTarget;
    if (target?.kind !== 'book' || loading || busy || handledResume.current === target) return;
    handledResume.current = target;
    actions?.consumeResume?.(target);
    if (active) {
      if (active.entry.id !== target.id) toast.info(t`Close the current book before opening another from Up next.`);
      return;
    }
    const entry = books.find(book => book.id === target.id);
    if (!entry) { setError(t`The saved book file is missing.`); return; }
    void open(entry);
  }, [actions?.resumeTarget, loading, busy, books, active]);
  async function deleteCopy(entry: BookEntry) {
    setBusy(true); setError('');
    try { await removeBook(entry.id); clearSpecificBookPreferences(entry.id); setDetails(null); setConfirm(false); await refresh(); }
    catch { setError(t`Could not remove the saved copy.`); }
    finally { setBusy(false); }
  }
  function applyBookChange(updated: BookEntry) {
    setBooks(previous=>previous.map(book=>book.id===updated.id?updated:book));
    setDetails(current=>current?.id===updated.id?updated:current);
  }
  function showDetails(book: BookEntry, lookup = false, removal = false) {
    setMetadataOpen(lookup);setConfirm(removal);setDetails(book);
  }
  function chooseCover(book: BookEntry) {
    coverTarget.current=book.id;coverPicker.current?.click();
  }
  async function changeCover(id: string, file: File | null) {
    setBusy(true);setError('');
    try {
      applyBookChange(await setCustomBookCover(id,file));
      toast.success(file?t`Book cover updated.`:t`Custom cover removed. Original cover restored.`);
    } catch { setError(t`Could not update the book cover. Choose a valid JPG, PNG or WebP of at most 12 MiB.`); }
    finally { setBusy(false); }
  }
  function bookActions(book: BookEntry): CardContextAction[] {
    const reading=t`Reading`, artwork=t`Artwork and metadata`;
    const menu: CardContextAction[] = [
      {id:'resume',label:book.position!==undefined?t`Resume reading`:t`Read book`,icon:'play',group:reading,run:()=>void open(book)},
      {id:'details',label:t`Book details`,group:reading,run:()=>showDetails(book)},
      {id:'lookup-cover',label:t`Find cover and metadata`,icon:'search',group:artwork,run:()=>showDetails(book,true)},
      {id:'choose-cover',label:t`Choose local cover`,icon:'upload',group:artwork,run:()=>chooseCover(book)},
    ];
    if(book.customCover)menu.push({id:'restore-cover',label:t`Remove custom cover`,icon:'refresh',group:artwork,run:()=>void changeCover(book.id,null)});
    return [...menu,...discordShareActions(bookShare(readBookMetadata(book.metadata))),
      {id:'remove-book',label:t`Remove from library`,destructive:true,group:t`Library`,run:()=>showDetails(book,false,true)}];
  }
  const continuingBooks = books.filter(book => book.position !== undefined && (book.fraction || 0) < 1).sort((a,b) => (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt));
  const continuing = continuingBooks.find(book => book.id === spotlightId) || continuingBooks[0];
  const detailMetadata = details ? readBookMetadata(details.metadata) : null;
  const resumePercent = Math.round((continuing?.fraction || 0) * 100);
  const rows = books.filter(book =>
    (!query.trim() || ([bookDisplayTitle(book),book.title,book.name,...(readBookMetadata(book.metadata)?.authors??[])].join(' ')).toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())) &&
    (filter === 'all' || (book.position !== undefined && (book.fraction || 0) < 1)) &&
    (format === 'all' || book.format === format)).sort((a, b) => sort === 'title' ? bookDisplayTitle(a).localeCompare(bookDisplayTitle(b)) : (b.lastReadAt || b.addedAt) - (a.lastReadAt || a.addedAt));
  const detailTitle = useRef<HTMLHeadingElement>(null);
  const detailId = details?.id;
  useLayoutEffect(() => {
    if (!detailId) return;
    const heading = detailTitle.current;
    heading?.closest('.tsugi-books-content')?.scrollTo({ top: 0, behavior: 'instant' });
    heading?.focus({ preventScroll: true });
  }, [detailId]);
  function library() { setActive(null); setDetails(null); setConfirm(false); setMetadataOpen(false); void refresh();
    requestAnimationFrame(()=>content.current?.scrollTo({top:0,behavior:'instant'})); }
  function selectBooks(next:typeof filter) { setFilter(next); setError(''); setShowBookSettings(false); library(); }
  function selectNovelView(next:NovelView){setNovelView(next);setActive(null);setDetails(null);setError('');}
  const booksHeader=<header className="tsugi-reading-header">
          <div><p className="yomi-eyebrow"><Trans>Your reading space</Trans></p><h1><Trans>Books</Trans></h1>{loaded && <p className="tsugi-library-summary"><Trans>Saved titles</Trans> <strong data-count-badge="compact">{books.length}</strong><span aria-hidden="true"> · </span><Trans>EPUB & PDF</Trans></p>}</div>
          <div className="tsugi-books-header-tools">
            {!showBookSettings && <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/><input ref={railSearchInput} value={query} onChange={event => { setQuery(event.target.value); setDetails(null); }} aria-label={t`Search books`} placeholder={t`Search books`}/></label>}
            <button type="button" className="tsugi-read-action" ref={openBookSettings} aria-expanded={showBookSettings} aria-controls={showBookSettings ? 'book-reading-defaults' : undefined} disabled={busy} onClick={() => {
              if (showBookSettings) hideBookSettings();
              else { setBookPreferences(readBookReaderPreferences()); setShowBookSettings(true); }
            }}><BrushSliders aria-hidden/><Trans>Reading settings</Trans></button>
          </div>
        </header>;
  return <main onLoadCapture={captureWorkspaceLight} data-page="books" data-read-view={active ? 'book-reader' : shelf === 'novels' ? 'light-novels' : showBookSettings ? 'book-settings' : details ? 'book-detail' : 'books'} className="tsugi-read-root tsugi-read-workspace yomi-workspace">
    <TsugiRail area="read" disabled={busy} titleStrip={!active} className="tsugi-reading-rail" mediaClassName="tsugi-read-media-header" utilities={shelf==='books'&&<nav className="tsugi-rail-local" aria-label={t`Book tools`}><button type="button" title={t`Import books`} aria-label={t`Import books`} disabled={busy} onClick={() => picker.current?.click()}><BrushUpload/><span><Trans>Import books</Trans></span></button></nav>}>
      <nav className="tsugi-rail-local" aria-label={t`Reading sections`}>
        {!active && shelf === 'books' && !showBookSettings && <button type="button" data-rail-primary="search" aria-keyshortcuts="Control+k Meta+k" title={t`Search books`} aria-label={t`Search books`} disabled={busy} onClick={()=>railSearchInput.current?.focus()}><WatchIcon name="Search"/><span><Trans>Search</Trans></span><kbd aria-hidden="true"><Trans>Ctrl K</Trans></kbd></button>}
        <span className="tsugi-rail-label"><Trans>Read</Trans></span>
        {actions?.openManga && <button type="button" title={t`Manga`} aria-label={t`Manga`} disabled={busy} onClick={actions.openManga}><WatchIcon name="Manga"/><span><Trans>Manga</Trans></span></button>}
        <button type="button" title={t`Books`} aria-label={t`Books`} disabled={busy} aria-current={shelf === 'books' ? 'page' : undefined} onClick={shelf==='books'?()=>selectBooks('all'):actions?.openBooks}><WatchIcon name="BookOpen"/><span><Trans>Books</Trans></span></button>
        <button type="button" title={t`Light Novels`} aria-label={t`Light Novels`} disabled={busy} aria-current={shelf === 'novels' ? 'page' : undefined} onClick={shelf==='novels'?()=>selectNovelView('shelf'):actions?.openLightNovels}><WatchIcon name="Novel"/><span><Trans>Light Novels</Trans></span></button>
        {actions?.openStories && <button type="button" disabled={busy || !!active} onClick={actions.openStories} title={t({ id: "AI Slop Stories", message: "AI Slop Stories" })}><WatchIcon name="Stories"/><span><Trans id="AI Slop Stories">AI Slop Stories</Trans></span></button>}

        <span className="tsugi-rail-label"><Trans>Collection</Trans></span>
        {shelf==='novels'?<>
          <button type="button" disabled={busy} aria-current={novelView==='shelf'?'page':undefined} onClick={()=>selectNovelView('shelf')}><WatchIcon name="Library"/><span><Trans>Library</Trans></span></button>
          <span className="tsugi-rail-label"><Trans>Discover</Trans></span>
          <button type="button" disabled={busy} aria-current={novelView==='sources'?'page':undefined} onClick={()=>selectNovelView('sources')}><WatchIcon name="Compass"/><span><Trans>Browse sources</Trans></span></button>
          <button type="button" disabled={busy} aria-current={novelView==='catalogue'?'page':undefined} onClick={()=>selectNovelView('catalogue')}><WatchIcon name="Search"/><span><Trans>Catalogue</Trans></span></button>
          {novelExtensions&&<><button type="button" disabled={busy} aria-current={novelView==='extensions'?'page':undefined} onClick={()=>selectNovelView('extensions')}><WatchIcon name="Grid"/><span><Trans>Extensions</Trans></span></button>
          <button type="button" disabled={busy} aria-current={novelView==='settings'?'page':undefined} onClick={()=>selectNovelView('settings')}><WatchIcon name="SlidersHorizontal"/><span><Trans>Reading settings</Trans></span></button></>}
        </>:<>
          <button type="button" title={t`All books`} aria-label={t`All books`} disabled={busy} onClick={() => selectBooks('all')}><WatchIcon name="Library"/><span><Trans>All books</Trans></span></button>
          <button type="button" title={t`In progress`} aria-label={t`In progress`} disabled={busy} onClick={() => selectBooks('reading')}><WatchIcon name="History"/><span><Trans>In progress</Trans></span></button>
        </>}
      </nav>
    </TsugiRail>
    <div ref={content} className="tsugi-reading-content tsugi-books-content">
      <input ref={picker} type="file" hidden multiple accept=".epub,.pdf" aria-label={t`Choose ebook files`} onChange={event => { void add(event.target.files); event.currentTarget.value = ''; }}/>
      <input ref={coverPicker} type="file" hidden accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-label={t`Choose book cover file`} onChange={event=>{const file=event.target.files?.[0],id=coverTarget.current;event.target.value='';coverTarget.current=undefined;if(file&&id)void changeCover(id,file);}}/>
      {active ? <>
        <input ref={readerPicker} type="file" hidden accept=".epub,.pdf" aria-label={t`Choose a file to open in the reader`} onChange={event => {
          void add(event.currentTarget.files,true);event.currentTarget.value='';
        }}/>
        <BookReader key={active.entry.id} {...active} onClose={library} fromNovels={shelf === 'novels'} onOpenFile={()=>readerPicker.current?.click()}/>
      </> : shelf === 'novels' ? <>
        <LightNovels view={novelView} setView={setNovelView} seriesSearch={seriesSearch} onSeriesSearchOpened={onSeriesSearchOpened} books={books} booksLoading={loading} busy={busy} localError={error} onOpenBook={entry => { void open(entry); }} onBookImported={entry => setBooks(current => [entry, ...current])}/>
      </> : <>
        {(showBookSettings||details)&&booksHeader}
        {showBookSettings ? <section id="book-reading-defaults" aria-labelledby="book-reading-settings-title" className="tsugi-books-settings tsugi-settings-surface tsugi-hub-settings" onKeyDown={event => {
          if (event.key === 'Escape' && !event.defaultPrevented && !event.nativeEvent.isComposing) { event.preventDefault(); hideBookSettings(); }
        }}>
          <div className="flex items-center justify-between gap-3">
            <h2 id="book-reading-settings-title" tabIndex={-1} ref={bookSettingsTitle}><Trans>Book reading defaults</Trans></h2>
            <button type="button" className="tsugi-read-action" aria-label={t`Close settings`} onClick={hideBookSettings}><BrushClose aria-hidden/></button>
          </div>
          <p className="tsugi-books-settings-intro">{settingsFormat === 'epub' ?
            <Trans>Use these defaults for reflowable EPUBs. You can also change them while reading.</Trans> :
            <Trans>Adjust how fixed PDF pages are shown. The document itself stays unchanged.</Trans>}</p>
          <nav className="tsugi-read-subnav" data-selection-glide="border" aria-label={t`Book settings formats`}>
            <button type="button" aria-pressed={settingsFormat === 'epub'} aria-current={settingsFormat === 'epub' ? 'page' : undefined} onClick={() => setSettingsFormat('epub')}>EPUB</button>
            <button type="button" aria-pressed={settingsFormat === 'pdf'} aria-current={settingsFormat === 'pdf' ? 'page' : undefined} onClick={() => setSettingsFormat('pdf')}>PDF</button>
            <SelectionGlide kind="border" selection={settingsFormat} keyboard/>
          </nav>
          <div className="tsugi-book-preferences tsugi-settings-section"><BookReaderSettings format={settingsFormat} value={bookPreferences} onChange={next => { setBookPreferences(next); saveBookReaderPreferences(next); }}/></div>
        </section> : <>
        {!details && <LandscapeSpotlight
          designArea="read" readingHeader={{area:'books',content:booksHeader}}
          title={continuing ? bookDisplayTitle(continuing) : t`Your Library.`}
          eyebrow={continuing ? t`Continue reading` : t`Local books`}
          description={continuing ? t`${resumePercent}% read` : t`Keep your own EPUB and PDF collection available offline.`}
          actionLabel={continuing ? t`Resume reading` : t`Import books`}
          fileAction={!continuing}
          featuredKey={continuing?.id}
          featuredPresentation={continuing ? <BookCover key={continuing.id} book={continuing} spotlight/> :
            <div className="tsugi-hero-artwork tsugi-spotlight-backdrop yomi-series-backdrop" data-ui="book-spotlight-backdrop" data-artwork-kind="fallback" aria-hidden="true" style={localGradientBackdrop("/design/shared/hero-train.webp")}/>}
          onNextFeatured={continuing && continuingBooks.length > 1 ? () => setSpotlightId(continuingBooks[(continuingBooks.indexOf(continuing) + 1) % continuingBooks.length].id) : undefined}
          onAction={() => continuing ? void open(continuing) : picker.current?.click()} disabled={busy || loading}/>}
        {loading && !busy && <p role="status" className="yomi-loading"><Trans>Loading your books…</Trans></p>}
        {busy && <p role="status"><Trans>Working with local files…</Trans></p>}
        {error && <p role="alert" className="tsugi-read-error">{error}</p>}
        {details ? <section className="book-detail-page" aria-labelledby="book-detail-title">
          <div className="book-detail-scene">
            <DetailBackButton className="book-detail-back" label={t`Back`} onClick={library}/>
            <BookCover book={details} ambient/>
            <div className="book-detail-lead">

              <p className="book-detail-kind"><Trans>In your library</Trans><span aria-hidden="true"> · </span>{details.format.toUpperCase()}</p>
              <h2 id="book-detail-title" tabIndex={-1} ref={detailTitle}>{bookDisplayTitle(details)}</h2>
              {!!detailMetadata?.authors.length && <p className="book-detail-authors">{detailMetadata.authors.join(', ')}</p>}
              <div className="yomi-book-progress"><span>{details.position !== undefined ? <>{Math.round((details.fraction || 0)*100)}% <Trans>read</Trans></> : <Trans>Not started</Trans>}</span><progress aria-label={t`Reading progress`} max={1} value={details.fraction || 0}/></div>
              <div className="tsugi-series-actions book-detail-actions">
                <button type="button" {...magneticAction} className="tsugi-read-action tsugi-series-primary" disabled={busy} onClick={() => void open(details)}><span>{details.position !== undefined ? <Trans>Resume reading</Trans> : <Trans>Read book</Trans>}</span></button>
                {discordShareActions(bookShare(detailMetadata)).map(action=><button key={action.id} type="button" className="tsugi-read-action" disabled={busy} onClick={action.run}><FaDiscord aria-hidden/>{action.label}</button>)}
                {confirm ? <><button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void deleteCopy(details)}><Trans>Remove saved copy</Trans></button><button type="button" className="tsugi-read-action" onClick={() => setConfirm(false)}><Trans>Cancel</Trans></button></> :
                  <button type="button" className="tsugi-read-action" onClick={() => setConfirm(true)}><Trans>Remove from library</Trans></button>}
              </div>
            </div>
          </div>
          <div className="book-detail-body">
            <BookMetadataPanel key={details.id} book={details} disabled={busy} initialOpen={metadataOpen} onChanged={applyBookChange}/>
            <aside className="book-detail-edition">
              <div className="book-detail-plate"><BookCover book={details}/><div className="book-cover-actions"><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>chooseCover(details)}><Trans>Choose local cover</Trans></button>{details.customCover&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void changeCover(details.id,null)}><Trans>Remove custom cover</Trans></button>}</div></div>
              <section className="book-detail-copy" aria-label={t`About this copy`}>
              <h3><Trans>About this copy</Trans></h3>
              <dl className="book-detail-facts">
                <div><dt><Trans>Format</Trans></dt><dd>{details.format.toUpperCase()}</dd></div>
                <div><dt><Trans>File size</Trans></dt><dd>{(details.size/1048576).toFixed(1)} MiB</dd></div>
                <div><dt><Trans>Added</Trans></dt><dd>{bookDate(details.addedAt)}</dd></div>
                {!!details.lastReadAt && <div><dt><Trans>Last opened</Trans></dt><dd>{bookDate(details.lastReadAt)}</dd></div>}
              </dl>
              <details className="book-detail-filename"><summary><Trans>Original filename</Trans></summary><p>{details.name}</p></details>
              </section>
            </aside>
          </div>
        </section> : <section>
          {!!continuingBooks.length && filter === 'all' && format === 'all' && !query.trim() && <section className="tsugi-reading-resume"><div className="yomi-section-heading"><h2><Trans>Continue your story</Trans></h2><button className="tsugi-library-action" onClick={() => setFilter('reading')}><Trans>See in-progress books</Trans><BrushRight aria-hidden/></button></div><div className="tsugi-reading-resume-list">{continuingBooks.slice(0, 3).map(book => <CardContextMenu key={book.id} title={bookDisplayTitle(book)} disabled={busy} actions={()=>bookActions(book)}><button className="tsugi-reading-resume-card" disabled={busy} onClick={() => void open(book)}><BookCover book={book} showProgress/><span><small className="yomi-resume-kicker"><Trans>Continue ebook</Trans></small><strong>{bookDisplayTitle(book)}</strong><small>{book.format.toUpperCase()} · {Math.round((book.fraction || 0) * 100)}%</small><small className="tsugi-reading-resume-label"><Trans>Resume reading</Trans></small></span><BrushRight aria-hidden/></button></CardContextMenu>)}</div></section>}
          <div className="tsugi-library-controls"><div className="tsugi-reading-list-header"><nav className="tsugi-read-subnav" data-selection-glide="border" aria-label={t`Book library view`}><button aria-current={filter === 'all' ? 'page' : undefined} onClick={() => setFilter('all')}><Trans>All titles</Trans></button><button aria-current={filter === 'reading' ? 'page' : undefined} onClick={() => setFilter('reading')}><Trans>Reading</Trans></button><SelectionGlide kind="border" selection={filter} keyboard/></nav><div className="tsugi-reading-filters"><select className="tsugi-read-input" aria-label={t`Book format`} value={format} onChange={event => setFormat(event.target.value as typeof format)}><option value="all"><Trans>All formats</Trans></option><option value="epub">EPUB</option><option value="pdf">PDF</option></select><select className="tsugi-read-input" aria-label={t`Book sort`} value={sort} onChange={event => setSort(event.target.value as typeof sort)}><option value="recent"><Trans>Recently opened</Trans></option><option value="title"><Trans>Title</Trans></option></select><button className="tsugi-read-action tsugi-file-action" disabled={busy} onClick={() => picker.current?.click()}><BrushPlus aria-hidden/><Trans>Add EPUB or PDF</Trans></button><button className="tsugi-read-action" title={t`Refresh library`} aria-label={t`Refresh library`} disabled={loading || busy} onClick={() => { setError(''); void refresh(); }}><BrushRefresh aria-hidden/></button></div></div></div>
          {!books.length && !busy && !loading && loaded && <div className="tsugi-reading-empty"><img className="tsugi-shelf-illustration" src={hardbackArt} alt="" width={64} height={64} decoding="async"/><h2><Trans>Your library is empty</Trans></h2><p><Trans>Import a local EPUB or PDF to start reading.</Trans></p><button className="tsugi-read-action tsugi-file-action" onClick={() => picker.current?.click()}><Trans>Choose your first book</Trans></button></div>}
          {!!books.length && !rows.length && <p className="py-6 text-[--tsugi-muted]"><Trans>No books match your filters.</Trans></p>}
          {!!books.length && <div className="tsugi-library-grid-heading tsugi-book-layout-heading"><h2>{filter === 'reading' ? <Trans>In progress</Trans> : <Trans>Your collection</Trans>}</h2><span data-count-badge="heading">{rows.length}</span>
            <div className="tsugi-book-layout-switch" role="group" aria-label={t`Book collection layout`}>
              <button type="button" className="tsugi-read-action" aria-pressed={shelfLayout==='carousel'} onClick={()=>chooseLayout('carousel')} aria-label={t`Carousel view`}><BrushBook aria-hidden/></button>
              <button type="button" className="tsugi-read-action" aria-pressed={shelfLayout==='grid'} onClick={()=>chooseLayout('grid')} aria-label={t`Grid view`}><BrushGrid aria-hidden/></button>
            </div>
          </div>}
          {shelfLayout==='carousel'&&!!rows.length?<BookCarousel books={rows} disabled={busy} onRead={book=>void open(book)} onDetails={showDetails} actions={bookActions}/>:shelfLayout==='grid'&&
          <div className="tsugi-manga-grid">{rows.map(book => <CardContextMenu key={book.id} title={bookDisplayTitle(book)} disabled={busy} actions={()=>bookActions(book)}><button className="tsugi-manga-card" disabled={busy} onClick={() => showDetails(book)}><BookCover book={book}/><span className="tsugi-manga-title">{bookDisplayTitle(book)}</span><span className="yomi-book-card-meta"><span>{book.format.toUpperCase()}</span><span>{book.position !== undefined ? `${Math.round((book.fraction || 0)*100)}%` : t`Not started`}</span></span><progress aria-label={t`Reading progress`} max={1} value={book.fraction || 0}/></button></CardContextMenu>)}</div>}
          <div className="yomi-library-links"><button type="button" disabled={busy} onClick={() => picker.current?.click()}><BrushUpload aria-hidden/><span><strong><Trans>Bring your own stories</Trans></strong><small><Trans>Add EPUB and PDF files from your device.</Trans></small></span><BrushRight aria-hidden/></button>{actions?.openManga && <button type="button" disabled={busy} onClick={actions.openManga}><BrushGrid aria-hidden/><span><strong><Trans>Explore your manga</Trans></strong><small><Trans>Open sources, chapters and your manga collection.</Trans></small></span><BrushRight aria-hidden/></button>}</div>
        </section>}
        </>}
      </>}
    </div>
  </main>;
}
