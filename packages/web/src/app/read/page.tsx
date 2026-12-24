import { captureWorkspaceLight } from '@/lib/artwork/workspace-light';
import { DetailBackButton } from '@/components/detail-back-button';
import { motion } from 'motion/react';
import { useAnimatedList } from '@/components/animated-list';
import type { WorkspaceSettingTarget } from '@/lib/workspace-settings-search';
import { WatchIcon, readerIcons } from '@/components/shell/watch-icons';
import { HoldConfirm, magneticAction } from '@/components/interaction-motion';
import { CompactSearch, SearchAction } from '@/components/shell/search-controls';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { discordShareActions } from '@/components/media/discord-share';
import { mangaShare } from '@/lib/discord-share-model';
import { CardContextMenu, CardContextMenuHost, type CardContextAction } from '@/components/media/card-context-menu';
import { ProviderMark } from '@/components/provider-mark';
import { BrushBack as FiArrowLeft, BrushBook as FiBookOpen, BrushRight as FiChevronRight, BrushCompass as FiCompass, BrushGrid as FiGrid, BrushSearch as FiSearch, BrushHistory as FiClock, BrushRefresh as FiRefreshCw, BrushBookmark as FiBookmark, BrushFolder as FiFolder, BrushBell as FiBell, BrushPlus as FiPlus, BrushCheck as FiCheck, BrushClose as FiX } from '@/components/tsugi-icons';
import mangaEmptyArt from '@/assets/design/resume/manga-volume.webp';
import React from 'react';
import { toast } from 'sonner';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { MediaNavigation } from '@/components/shell/media-navigation';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { TsugiWorkspaceSettingsIcon, BrushDownload } from '@/components/tsugi-icons';
import { useDesktopArea } from '@/lib/desktop-area';
import { closeReadingChapter, prepareReading, readRequest, readImage, supportsSourceWebview, type ReadAction } from '@/lib/hosts/shell/reading';
import { ChapterReader } from './chapter-reader';
import { RedoBrowser, RedoReader, RedoRepositoryPane, useRedoWorkspace } from './redo-workspace';
import { ReaderRepositoryOrigin, repositoryAddress } from './repository-origin';
import { BatchAddWorkspace, MigrationWorkspace } from './collection-transfer';
import { MalMangaLibrary } from './mal-manga-library';
import { ImportedMangaDetail, ImportedMangaSnapshot } from './imported-manga-detail';
import { CustomCoverEditor,customCoverKeys,useCustomMangaCover } from './custom-manga-cover';
import { ImportedMangaCover, useCatalogueJacket, refreshCatalogueJacket } from './imported-manga-artwork';
import { catalogueLibraryTitles, importedTitleKeys, importedSnapshot, removeCatalogueTitle, projectReaderLibrary, filterReaderLibrary, libraryWindow, reviewedImportedTrackerIds, type ImportedLibraryTitle } from './library-items';
import { load as loadMalCollection, safeLoad as safeLoadMalCollection, persist as persistMalCollection, saveImportedShelves, renameImportedShelf, MAL_LIBRARY_CHANGED } from '@/lib/backup/mal-manga';
import { LandscapeSpotlight } from '@/components/landscape-spotlight';
import { SeriesBackdrop, type HeroCover } from './series-backdrop';
import { lookupMissingCover, mayLookUpCover, readCoverFallback, saveCoverFallback } from './cover-fallback';
import { ReaderSettings } from './reader-settings';
import { ReaderImportMenu, ReaderTransferSettings, matchesTransferSettings, type ReaderTransferTarget } from './reader-transfer-settings';
import { ReaderDownloads, DownloadFeedback, useReaderDownloads } from './reader-downloads';
import { MAX_DOWNLOAD_SELECTION } from './reader-downloads-state';
import { LocalComicImport, useLocalComicImport } from './local-comic-import';
import type { LocalComicResult } from './local-comic-import-state';
import { SourceFeed, useSourceFeed } from './source-feed';
import type { FeedManga } from './source-feed-state';
import { extensionSourceKey, groupInstalledSources, preferredSourceMember, readPreferredSourceLanguages, savePreferredSourceLanguage, READER_LANGUAGE_CHOICES, readReaderLanguages, readerLanguageMatches, saveReaderLanguages, normalizedContentWarning, readHiddenSourceLanguages, saveSourceLanguageEnabled, saveSourceLanguagePreset, sourceLanguageEnabled, sourceLanguages, sourceMatchesFilters, uniqueSourceLanguages, type ContentFilter, type SourceLanguagePreset, type SourceMetadata as Source } from './source-metadata';
import { SourceSettings } from './source-settings';
import { GlobalSearchExtensionSection, type GlobalSearchVariant } from './global-search-extension-section';
import { ReaderLanguageToggle, SourceLanguageMenu, SourceLanguageSettings } from './source-language-controls';
import { SourceIcon } from './source-icon';
import { ExtensionHealthBadge, SourceHealthBadge, SourceHealthCheck, useExtensionHealthTime } from '@/components/shell/source-health';
import { healthSource, readHealthFailure, sourceHealth } from '@/lib/source-health';
import { extensionHealth, readVisibleWebsiteChecks, saveVisibleWebsiteChecks, sourceReportedIssue } from '@/lib/extension-health';
import { isWebsiteWarning, useExtensionWebsiteStatus } from './use-extension-website-status';
import { MangaTracking, type Tracker } from './tracking';
import { AutomaticTrackerAccounts } from './auto-tracking';
import { readEffectiveReaderPreferences, readReaderPreferences, saveReaderPreferences, isReaderIdentity } from './reader-preferences';
import { chapterGroups, neighboringChapter, readerResumeChapter, cleanSynopsis, type ReadingChapter } from './reader-utils';
import { YomiBanner } from './yomi-banner';
import { BrushHeading } from '@/components/brush-heading';
import './yomi.css';
import './manga-shelf.css';

type Nodes<T> = { nodes: T[]; totalCount: number };
type Store = { indexUrl: string; name: string };
type Extension = { storeIndexUrl?: string | null; pkgName: string; name: string; lang: string; versionName: string; versionCodeLong?: string; isInstalled: boolean; isObsolete: boolean; hasUpdate?: boolean; contentWarning?: string | null };
type ExtensionUpdateResult = { package: string; status: 'updated' | 'rolled-back'; versionName: string; checkpointId: string; error?: string };
type ExtensionUpdateNotice = { package: string; name: string; status: 'updated' | 'rolled-back' | 'failed'; message: string };
function extensionUpdateLabel(name: string) { return t({ id: 'Select update for {name}', message: `Select update for ${name}` }); }
function sourceSettingsLabel(name: string) { return t({ id: 'Settings for {name}', message: `Settings for ${name}` }); }
function contentWarningLabel(value: unknown) {
  switch (normalizedContentWarning(value)) {
    case 'SAFE': return t({ id: 'Not flagged', message: 'Not flagged' });
    case 'MIXED': return t({ id: 'Mixed content', message: 'Mixed content' });
    case 'NSFW': return t({ id: '18+ content', message: '18+ content' });
    default: return t({ id: 'Unknown', message: 'Unknown' });
  }
}
function ContentFilterOptions() {
  return <><option value=""><Trans id="All content">All content</Trans></option>{(['SAFE', 'MIXED', 'NSFW'] as const).map(value => <option key={value} value={value}>{contentWarningLabel(value)}</option>)}</>;
}
function languageLabel(language: string) {
  if (language === 'all') return t({ id: 'Multilingual', message: 'Multilingual' });
  if (!language) return t({ id: 'Unknown language', message: 'Unknown language' });
  try { return new Intl.DisplayNames(['en'], { type: 'language' }).of(language) || language; }
  catch { return language; }
}
function versionLabel(version: string, installed: boolean) {
  return installed ? t({ id: 'Installed version {version}', message: `Installed version ${version}` }) : t({ id: 'Available version {version}', message: `Available version ${version}` });
}
type Manga = { id: number | string; sourceId?: string; readerIdentity?: string; categories?: { nodes: { id: number }[] }; title: string; author?: string | null; artist?: string | null; genre?: string[]; thumbnailUrl?: string | null; description?: string | null; inLibrary: boolean; unreadCount?: number; lastReadChapter?: { id: number; name: string; lastPageRead: number; pageCount: number; isRead: boolean; lastReadAt?: number | string } | null };
type Chapter = ReadingChapter & { isDownloaded?: boolean };
const mangaDownloadLocked = (chapter: Chapter) => /^🔒\s*/u.test(chapter.name);
type Details = { manga: Manga; chapters: Chapter[]; refreshWarning?: string };
type Catalogue = { mangas: Manga[]; hasNextPage: boolean };
type Reader = { chapter: Chapter; count: number; index: number; session: string; identity?: string };
type Tab = 'library' | 'history' | 'updates' | 'downloads' | 'categories' | 'migrate' | 'batch' | 'browse' | 'settings';
type Category = { id: number; name: string; order: number };
type Activity = Chapter & { manga: Manga; lastReadAt?: number | string; fetchedAt?: number | string; uploadDate?: number | string };
type UpdateStatus = { jobsInfo: { isRunning: boolean; totalJobs: number; finishedJobs: number; skippedCategoriesCount: number; skippedMangasCount: number } };

function activityDate(value?: number | string) {
  const n = Number(value || 0);
  if (!Number.isFinite(n) || n <= 0) return '';
  const date = new Date(n < 100000000000 ? n * 1000 : n);
  return Number.isNaN(date.getTime()) ? '' : date.toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });
}
type BrowseTab = 'sources' | 'extensions' | 'search' | 'feed' | 'redo';
type SettingsPage = 'repositories' | 'reader' | 'trackers' | 'transfer' | null;
type SearchGroup = { source: Source; order: number; result?: Catalogue; error?: string };
type SearchInventory = Nodes<Source> & { complete: boolean };
const GLOBAL_SEARCH_LIMIT = 3;
type Mode = 'popular' | 'latest' | 'search';

function mangaHealth(source: Source) {
  return healthSource('manga', [source.id, source.extension?.pkgName ?? '', source.extension?.versionCodeLong ?? source.extension?.versionName ?? ''], source.displayName || source.name);
}
function recordExtensionHealth(source: Source | undefined, operation: 'catalogue' | 'chapters', passed: boolean) {
  if (source?.extension?.isInstalled) extensionHealth.record(source.extension, source.id, source.lang, operation, passed ? 'responded' : 'issue');
}
async function requestMangaCatalogue(action: Extract<ReadAction, { kind: 'catalogue' | 'global-catalogue' }>, source?: Source, current = () => true) {
  const id = action.source;
  const end = source && source.id === id && id !== '0' ? sourceHealth.start(mangaHealth(source), 'catalogue') : undefined;
  try {
    const result = await readRequest<Catalogue>(action);
    if (!Array.isArray(result.mangas) || typeof result.hasNextPage !== 'boolean') {
      throw new Error(t({ id: 'Could not verify the source catalogue response.', message: 'Could not verify the source catalogue response.' }));
    }
    if (current() && source?.id === id) recordExtensionHealth(source, 'catalogue', true);
    end?.(current() ? 'online' : undefined);
    return result;
  } catch (reason) {
    if (current() && source?.id === id && sourceReportedIssue(reason)) recordExtensionHealth(source, 'catalogue', false);
    end?.(current() ? readHealthFailure('manga', reason) : undefined);
    throw reason;
  }
}

export function ReadPage({ visible, releaseChapter = false, seriesSearch, onSeriesSearchOpened, settingsTarget, onSettingsTargetOpened, onSettingsNavigationBlocked }: {
  visible: boolean;
  releaseChapter?: boolean;
  seriesSearch?: { title: string } | null;
  onSeriesSearchOpened?: (intent: { title: string }) => void;
  settingsTarget?: WorkspaceSettingTarget | null;
  onSettingsTargetOpened?: (target: WorkspaceSettingTarget) => void;
  onSettingsNavigationBlocked?: (blocked: boolean) => void;
}) {
  const desktopArea = useDesktopArea();
  const [tab, setTab] = React.useState<Tab>('library');
  const [migrationTarget,setMigrationTarget]=React.useState<Manga|null>(null);
  const [menuFocus,setMenuFocus]=React.useState<'cover'|'source'|'chapters'|null>(null);
  const [browseTab, setBrowseTab] = React.useState<BrowseTab>('sources');
  const [settingsPage, setSettingsPage] = React.useState<SettingsPage>(null);
  const [settingsQuery, setSettingsQuery] = React.useState('');
  const [transferTarget,setTransferTarget]=React.useState<ReaderTransferTarget|null>(null);
  const [transferBusy,setTransferBusy]=React.useState(false);
  const [globalQuery, setGlobalQuery] = React.useState('');
  const [librarySearchOpen,setLibrarySearchOpen]=React.useState(false);
  const librarySearchButton=React.useRef<HTMLButtonElement>(null);
  const librarySearchField=React.useRef<HTMLInputElement>(null);

  function showLibrarySearch(open:boolean){
    setLibrarySearchOpen(open);
    requestAnimationFrame(()=>(open?librarySearchField.current:librarySearchButton.current)?.focus({preventScroll:true}));
  }
  const railSearchInput = React.useRef<HTMLInputElement>(null);
  const [globalTerm, setGlobalTerm] = React.useState('');
  const [globalResults, setGlobalResults] = React.useState<SearchGroup[]>([]);
  const [globalCompleted, setGlobalCompleted] = React.useState(0);
  const [globalSources, setGlobalSources] = React.useState<Source[] | null>(null);
  const globalSourceCount = globalSources?.length ?? null;
  const [globalSearching, setGlobalSearching] = React.useState(false);
  const [globalStopped, setGlobalStopped] = React.useState(false);
  const searchGeneration = React.useRef(0);
  const searchInventory = React.useRef<Promise<SearchInventory> | null>(null);
  const searchFlights = React.useRef(new Map<string, Promise<void>>());
  const previewGeneration = React.useRef(0);
  const [previewManga, setPreviewManga] = React.useState<Manga | null>(null);
  const [previewLoading, setPreviewLoading] = React.useState(false);
  const [settingsReturn, setSettingsReturn] = React.useState<{tab:Tab;details:Details|null;importedTitleKey:string|null;scrollTop:number;focus:HTMLElement|null}|null>(null);
  const [storeFilter, setStoreFilter] = React.useState('');
  const [appliedFilter, setAppliedFilter] = React.useState('');
  const [extensionLanguage, setExtensionLanguage] = React.useState('');
  const [extensionState, setExtensionState] = React.useState<'all' | 'installed' | 'available' | 'updates' | 'obsolete'>('all');
  const [extensionContent, setExtensionContent] = React.useState<ContentFilter>('');
  const [sourceFilter, setSourceFilter] = React.useState('');
  const [sourceLanguage, setSourceLanguage] = React.useState('');
  const [readerLanguages, setReaderLanguages] = React.useState(readReaderLanguages);
  const [hideExtensionIssues, setHideExtensionIssues] = React.useState(false);
  const [checkVisibleExtensionSites, setCheckVisibleExtensionSites] = React.useState(readVisibleWebsiteChecks);
  const [catalogueIssue, setCatalogueIssue] = React.useState<{ source: string; query: string; mode: Mode; page: number; message: string } | null>(null);
  const extensionHealthTime = useExtensionHealthTime();
  const [hiddenSourceLanguages, setHiddenSourceLanguages] = React.useState(readHiddenSourceLanguages);
  const [preferredSourceLanguages, setPreferredSourceLanguages] = React.useState(readPreferredSourceLanguages);
  const [languageSettings, setLanguageSettings] = React.useState<{ key: string; name: string } | null>(null);
  const languageSettingsTrigger = React.useRef<HTMLButtonElement | null>(null);
  const [languageSaveError, setLanguageSaveError] = React.useState(false);
  const [sourceContent, setSourceContent] = React.useState<ContentFilter>('');
  const [sourcesLoaded, setSourcesLoaded] = React.useState(false);
  const [sourceRefreshFailed, setSourceRefreshFailed] = React.useState(false);
  const [sourceSettings, setSourceSettings] = React.useState<Source | null>(null);
  const [libraryFilter, setLibraryFilter] = React.useState('');
  const [librarySort, setLibrarySort] = React.useState<'title' | 'recent'>('title');
  const [libraryView, setLibraryView] = React.useState<'all' | 'reading' | 'mal' | 'anilist'>('all');
  const [libraryPage,setLibraryPage]=React.useState(0);
  const [malCollection,setMalCollection]=React.useState(safeLoadMalCollection);
  const [importedTitleKey,setImportedTitleKey]=React.useState<string|null>(null);
  const importedTitles=React.useMemo(()=>catalogueLibraryTitles(malCollection),[malCollection]);
  const importedEntry=importedTitles.find(row=>row.key===importedTitleKey)??null;
  React.useEffect(()=>{
    const refresh=()=>setMalCollection(safeLoadMalCollection());
    window.addEventListener(MAL_LIBRARY_CHANGED,refresh);
    window.addEventListener('tsugi-reader-imported',refresh);
    window.addEventListener('storage',refresh);
    return()=>{window.removeEventListener(MAL_LIBRARY_CHANGED,refresh);window.removeEventListener('tsugi-reader-imported',refresh);window.removeEventListener('storage',refresh);};
  },[]);
  React.useEffect(()=>{if(visible)setMalCollection(safeLoadMalCollection());},[visible]);
  const [spotlightChoice,setSpotlightChoice] = React.useState<{anchor:string;id:string}|null>(null);
  const [readerPreferences, setReaderPreferences] = React.useState(readReaderPreferences);
  const [catCompletion, setCatCompletion] = React.useState<{mangaId:string;at:number} | null>(null);
  const [coverFallback, setCoverFallback] = React.useState(readCoverFallback);
  const content = React.useRef<HTMLDivElement>(null);
  const repositoriesHeading = React.useRef<HTMLHeadingElement>(null);
  const [busy, setBusy] = React.useState(false);
  React.useLayoutEffect(() => {
    if (languageSettings || busy) return;
    const trigger = languageSettingsTrigger.current;
    languageSettingsTrigger.current = null;
    // Loading the inventory can disable the opener before showModal() records
    // it. Restore it after close, without stealing focus if the user moved on.
    if (visible && trigger?.isConnected && !trigger.disabled && document.activeElement === document.body) {
      trigger.focus({ preventScroll: true });
    }
  }, [busy, languageSettings, visible]);
  const lock = React.useRef(false);
  const [importRevision, setImportRevision] = React.useState(0);
  const refreshedImport = React.useRef(0);
  const [error, setError] = React.useState('');
  const [library, setLibrary] = React.useState<Nodes<Manga> | null>(null);
  const [categories, setCategories] = React.useState<Category[]>([]);
  const [categoryFilter, setCategoryFilter] = React.useState(0);
  React.useEffect(()=>setLibraryPage(0),[libraryView,libraryFilter,librarySort,categoryFilter]);
  const [categoryId, setCategoryId] = React.useState(0);
  const [categoryName, setCategoryName] = React.useState('');
  const [renameCategory, setRenameCategory] = React.useState('');
  const [confirmDelete, setConfirmDelete] = React.useState(false);
  const [categorySearch, setCategorySearch] = React.useState('');
  const [deferredCategoryPage,setDeferredCategoryPage]=React.useState(0);
  React.useEffect(()=>setDeferredCategoryPage(0),[categorySearch,categoryId]);
  const [history, setHistory] = React.useState<Nodes<Activity> | null>(null);
  const [updates, setUpdates] = React.useState<Nodes<Activity> | null>(null);
  const [updateStatus, setUpdateStatus] = React.useState<UpdateStatus | null>(null);
  const [sources, setSources] = React.useState<Source[]>([]);
  const [source, setSource] = React.useState('');
  const [query, setQuery] = React.useState('');
  const [openingSourceWebview, setOpeningSourceWebview] = React.useState(false);
  const [browse, setBrowse] = React.useState<{ source: string; query: string; mode: Mode; page: number; result: Catalogue } | null>(null);
  const [stores, setStores] = React.useState<Store[]>([]);
  const [repository, setRepository] = React.useState('');
  const [extensions, setExtensions] = React.useState<(Nodes<Extension> & { languageMetadataIncomplete?: boolean }) | null>(null);
  const [offset, setOffset] = React.useState(0);
  const [filter, setFilter] = React.useState('');
  const [details, setDetails] = React.useState<Details | null>(null);
  const [reader, setReader] = React.useState<Reader | null>(null);
  const chapterReturn = React.useRef<{ mangaId: string; sourceId: string; chapterId: number; scrollTop?: number; offset?: number } | null>(null);
  const chapterOrigin = React.useRef<{ mangaId: string; sourceId: string; chapterId: number; scrollTop: number; offset?: number } | null>(null);
  const [expandedSynopsis, setExpandedSynopsis] = React.useState(false);
  const [chapterFilter, setChapterFilter] = React.useState('');
  const [chapterOrder, setChapterOrder] = React.useState<'asc' | 'desc'>('asc');
  const [chapterState, setChapterState] = React.useState<'all' | 'unread' | 'read' | 'bookmarked'>('all');
  const [selectedChapters, setSelectedChapters] = React.useState<number[]>([]);
  const [downloadSelectionAttempted, setDownloadSelectionAttempted] = React.useState(false);
  const [localImportOpen, setLocalImportOpen] = React.useState(false);
  const [vaultImportId, setVaultImportId] = React.useState<string | undefined>();
  const [trackers, setTrackers] = React.useState<Nodes<Tracker> | null>(null);
  const [trackingOpen, setTrackingOpen] = React.useState(false);
  const [extensionFailures, setExtensionFailures] = React.useState<Record<string, string>>({});
  const [extensionCheck, setExtensionCheck] = React.useState<'checking' | 'done' | null>(null);
  const [selectedExtensions, setSelectedExtensions] = React.useState<string[]>([]);
  const [extensionUpdateNotices, setExtensionUpdateNotices] = React.useState<ExtensionUpdateNotice[]>([]);
  const updateEntrance=useAnimatedList();
  const [updatingExtension, setUpdatingExtension] = React.useState('');
  const [stoppingExtensions, setStoppingExtensions] = React.useState(false);
  const stopExtensionUpdates = React.useRef(false);
  const active = React.useRef(true);
  const openGeneration = React.useRef(0);
  const feed = useSourceFeed(visible && tab === 'browse' && browseTab === 'feed' && !details && !reader);
  const serializedRequest = React.useCallback(async <T,>(action: ReadAction): Promise<T> => {
    if (lock.current) throw new Error(t({ id: 'Another Reader request is still running.', message: 'Another Reader request is still running.' }));
    lock.current = true; setBusy(true); setError('');
    try { return await readRequest<T>(action); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }, []);
  const redoActive = tab === 'browse' && browseTab === 'redo' && !details && !reader && !previewManga && !importedEntry;
  const redoSettings = tab === 'settings' && settingsPage === 'repositories';
  const redo = useRedoWorkspace({ probe: visible && (tab === 'browse' || redoSettings), active: redoActive || redoSettings, inventoryActive: redoActive, visible, busy, releaseChapter, request: serializedRequest });
  const downloads = useReaderDownloads(visible && tab === 'downloads' && !details && !reader, serializedRequest);
  const localImport = useLocalComicImport(serializedRequest);
  const handledVaultComic = React.useRef<unknown>(null);
  const vaultComicTarget = desktopArea?.vaultComicTarget;
  const consumeVaultComic = desktopArea?.consumeVaultComic;
  React.useEffect(() => {
    if (!visible || busy || lock.current || localImportOpen || !vaultComicTarget || handledVaultComic.current === vaultComicTarget) return;
    handledVaultComic.current = vaultComicTarget;
    consumeVaultComic?.(vaultComicTarget);
    if (reader) {
      toast.info(t({ id: 'Close the current chapter before reviewing a Vault comic.', message: 'Close the current chapter before reviewing a Vault comic.' }));
      return;
    }
    setVaultImportId(vaultComicTarget.jobId);
    setLocalImportOpen(true);
    void localImport.controller.begin(vaultComicTarget.jobId);
  }, [visible, busy, localImportOpen, reader, vaultComicTarget, consumeVaultComic, localImport.controller]);

  const websiteStatus = useExtensionWebsiteStatus(extensions?.nodes,
    visible && tab === 'browse' && browseTab === 'extensions' && !busy && checkVisibleExtensionSites);

  async function run(work: () => Promise<void>) {
    if (lock.current) return;
    lock.current = true; setBusy(true); setError('');
    try { await work(); }
    catch (e) { if (active.current) setError(e instanceof Error ? e.message : t({ id: "Reading request failed.", message: "Reading request failed." })); }
    finally { lock.current = false; if (active.current) setBusy(false); }
  }
  async function loadCategories() {
    const next = (await readRequest<Nodes<Category>>({ kind: 'categories' })).nodes.filter(item => item.id > 0).sort((a, b) => a.order - b.order);
    setCategories(next);
    setCategoryFilter(old => next.some(item => item.id === old) ? old : 0);
    setCategoryId(old => next.some(item => item.id === old) ? old : 0);
  }
  async function loadLibrary() {
    const first = await readRequest<Nodes<Manga>>({ kind: 'library' });
    const entries = new Map(first.nodes.map(item => [String(item.id), item]));
    let offset = first.nodes.length;
    while (offset < first.totalCount && offset < 100_000) {
      const page = await readRequest<Nodes<Manga>>({ kind: 'library-page', offset });
      if (!page.nodes.length) break;
      for (const item of page.nodes) entries.set(String(item.id), item);
      offset += page.nodes.length;
    }
    setLibrary({ nodes: [...entries.values()], totalCount: first.totalCount });
    await loadCategories();
  }
  async function loadHistory() { setHistory(await readRequest<Nodes<Activity>>({ kind: 'history' })); }
  async function loadUpdates() {
    const status = await readRequest<UpdateStatus>({ kind: 'library-update-status' });
    setUpdateStatus(status);
    if (!status.jobsInfo.isRunning) setUpdates(await readRequest<Nodes<Activity>>({ kind: 'updates' }));
  }
  async function saveCategory(id: number | undefined, name: string) {
    const previous=categories.find(row=>row.id===id)?.name;
    const result = await readRequest<{ category: Category }>({ kind: 'save-category', id, name: name.trim() });
    if(previous&&previous!==result.category.name)renameImportedShelf(previous,result.category.name);
    await loadLibrary();
    setCategoryId(result.category.id);
    setRenameCategory(result.category.name);
    setCategoryName('');
    setConfirmDelete(false);
  }
  async function loadSources() {
    try {
      const result = await readRequest<SearchInventory>({ kind: 'source-inventory' });
      if (result.complete !== true) throw new Error(t({ id: 'The installed source list is incomplete. Reload installed sources to try again.', message: 'The installed source list is incomplete. Reload installed sources to try again.' }));
      const installed = result.nodes.filter((item) => item.id !== '0');
      setSources(installed);
      sourceHealth.publish('manga', installed.map(mangaHealth));
      setSourcesLoaded(true);
      setSourceRefreshFailed(false);
      setSource((old) => installed.some((item) => item.id === old) ? old : '');
    } catch (reason) {
      setSourceRefreshFailed(true);
      throw reason;
    }
    await loadStores();
  }
  async function loadStores() {
    setStores((await readRequest<Nodes<Store>>({ kind: 'stores' })).nodes);
  }
  async function loadExtensions(next = 0, term = appliedFilter, store = storeFilter, language = extensionLanguage, state = extensionState, content = extensionContent, retainRows = false, enabled = readerLanguages) {
    if (!retainRows) { setExtensions(null); setSelectedExtensions([]); }
    await loadStores();
    const selected = enabled.length ? enabled : language && language !== 'all' ? [language] : undefined;
    const result = await readRequest<Nodes<Extension> & { languageMetadataIncomplete?: boolean }>({
      kind: 'extensions', offset: next, query: term || undefined, store: store || undefined,
      language: language || undefined, languages: selected,
      installed: state === 'all' ? undefined : state !== 'available',
      updatesOnly: state === 'updates', obsoleteOnly: state === 'obsolete', contentWarning: content || undefined,
    });
    setExtensions(result);
    setSelectedExtensions(previous => previous.filter(pkg => result.nodes.some(extension => extension.pkgName === pkg && extension.isInstalled && extension.hasUpdate && !extension.isObsolete)));
    setOffset(next);
    setAppliedFilter(term);
  }
  async function checkExtensionUpdates() {
    setExtensionCheck('checking');
    try {
      await readRequest({ kind: 'refresh-extensions' });
      await loadExtensions(offset, appliedFilter, storeFilter, extensionLanguage, extensionState, extensionContent, true);
      setExtensionFailures({});
      setExtensionCheck('done');
    } catch (issue) {
      setExtensionCheck(null);
      throw issue;
    }
  }
  function stopGlobalSearch() {
    searchGeneration.current++;
    if (globalSearching) {
      setGlobalSearching(false);
      setGlobalStopped(true);
    }
  }
  function clearPreview() {
    previewGeneration.current++;
    setPreviewManga(null);
    setPreviewLoading(false);
  }
  async function searchAll(query = globalQuery, enabled = readerLanguages) {
    const term = query.trim();
    if (!term || lock.current) return;
    clearPreview();
    const generation = ++searchGeneration.current;
    const current = () => active.current && searchGeneration.current === generation;
    setError('');
    setGlobalTerm(term);
    setGlobalCompleted(0);
    setGlobalResults([]);
    setGlobalSources(null);
    setGlobalSearching(true);
    setGlobalStopped(false);
    try {
      // Share a pending inventory request if the user immediately re-submits.
      const inventory = await (searchInventory.current ??= readRequest<SearchInventory>({ kind: 'sources' })
        .finally(() => { searchInventory.current = null; }));
      if (!current()) return;
      if (inventory.complete !== true) throw new Error(t({ id: 'The installed source list is incomplete. Retry global search.', message: 'The installed source list is incomplete. Retry global search.' }));
      const hidden = readHiddenSourceLanguages();
      const available = inventory.nodes.filter(item => item.id !== '0' && sourceLanguageEnabled(item, hidden) && readerLanguageMatches(item.lang, enabled));
      setGlobalSources(available);
      if (!available.length) return;

      const flights = searchFlights.current;
      const pending = Array.from(available.entries());
      let completed = 0;
      while (current() && completed < available.length) {
        while (flights.size < GLOBAL_SEARCH_LIMIT) {
          const next = pending.findIndex(([, item]) => !flights.has(item.id));
          if (next === -1) break;
          const [[index, item]] = pending.splice(next, 1);
          const task = requestMangaCatalogue({ kind: 'global-catalogue', source: item.id, query: term }, item, current)
            .then<SearchGroup, SearchGroup>(
              result => ({ source: item, order: index, result }),
              error => ({ source: item, order: index, error: error instanceof Error ? error.message : t({ id: "Search failed.", message: "Search failed." }) }),
            ).then(group => {
              if (!current()) return;
              // Publish on completion without moving the group out of inventory order.
              setGlobalResults(old => {
                const next = old.slice();
                const position = next.findIndex(row => row.order > group.order);
                next.splice(position < 0 ? next.length : position, 0, group);
                return next;
              });
              setGlobalCompleted(++completed);
            }).finally(() => { flights.delete(item.id); });
          flights.set(item.id, task);
        }
        // Obsolete queries do not enqueue more work. As their flights settle,
        // the latest query can use released slots without waiting on all of them.
        await Promise.race(flights.values());
      }
    } catch (reason) {
      if (current()) setError(reason instanceof Error ? reason.message : t({ id: "Search failed.", message: "Search failed." }));
    } finally {
      if (current()) setGlobalSearching(false);
    }
  }
  function openSearchResult(manga: Manga) {
    stopGlobalSearch();
    const generation = ++previewGeneration.current;
    const current = () => active.current && previewGeneration.current === generation;
    setPreviewManga(manga);
    setPreviewLoading(true);
    setImportedTitleKey(null);setDetails(null);
    setError('');
    content.current?.scrollTo(0, 0);
    void showManga(manga, false, generation).then(() => {
      if (current()) setPreviewManga(null);
    }).catch(reason => {
      if (current()) setError(reason instanceof Error ? reason.message : t({ id: "Reading request failed.", message: "Reading request failed." }));
    }).finally(() => {
      if (current()) setPreviewLoading(false);
    });
  }
  React.useEffect(() => {
    active.current = true;
    void run(loadLibrary);
    return () => { active.current = false; openGeneration.current++; searchGeneration.current++; previewGeneration.current++; };
  }, []);
  // Leaving Reader retains the results already received, but must not keep
  // queuing additional provider calls while another media workspace is open.
  React.useLayoutEffect(() => {
    if (!visible && globalSearching) {
      searchGeneration.current++;
      setGlobalSearching(false);
      setGlobalStopped(true);
    }
  }, [visible, globalSearching]);
  // Watch can release a native chapter without discarding the Reader's
  // browsing state. Late chapter opens still release their capability.
  React.useLayoutEffect(() => {
    if (!releaseChapter) return;
    openGeneration.current++;
    setReader(null);
  }, [releaseChapter]);
  // Keep the Chapter updates indicator current without marking chapters read.
  // The reader service owns the unread count; failed refreshes leave the last
  // confirmed value intact, and stale responses cannot overwrite newer state.
  React.useEffect(() => {
    if (!visible || !library || details || reader || redoActive || busy || globalSearching || previewManga) return;
    let cancelled = false;
    void readRequest<Nodes<Activity>>({ kind: 'updates' }).then(result => {
      if (!cancelled && active.current && Number.isSafeInteger(result.totalCount) && result.totalCount >= 0) {
        setUpdates(result);
      }
    }).catch(() => { /* Preserve the last confirmed count on transient errors. */ });
    return () => { cancelled = true; };
  }, [visible, library, details, reader, redoActive, busy, globalSearching, previewManga]);
  React.useEffect(() => {
    const imported = () => setImportRevision(value => value + 1);
    window.addEventListener('tsugi-reader-imported', imported);
    return () => window.removeEventListener('tsugi-reader-imported', imported);
  }, []);
  React.useEffect(() => {
    // Settings can complete an import while this page remains mounted. Wait
    // for its current request to finish, then replace the cached collections.
    if (busy || transferBusy || lock.current || importRevision <= refreshedImport.current) return;
    refreshedImport.current = importRevision;
    void run(async () => {
      await loadLibrary();
      await loadHistory();
      await loadUpdates();
    });
  }, [importRevision, busy, transferBusy]);
  // Poll only while the update feed is visible; the native updater owns its
  // queue and continues safely when the user navigates away.
  React.useEffect(() => {
    if (!visible || tab !== 'updates' || details || reader || busy || !updateStatus?.jobsInfo.isRunning) return;
    let cancelled = false;
    const timer = window.setTimeout(async () => {
      try {
        const status = await readRequest<UpdateStatus>({ kind: 'library-update-status' });
        if (cancelled) return;
        if (!status.jobsInfo.isRunning) {
          const result = await readRequest<Nodes<Activity>>({ kind: 'updates' });
          if (cancelled) return;
          setUpdates(result);
        }
        setUpdateStatus(status);
      } catch (reason) {
        if (!cancelled) {
          setUpdateStatus(null);
          setError(reason instanceof Error ? reason.message : t({ id: "Could not check update status.", message: "Could not check update status." }));
        }
      }
    }, 4000);
    return () => { cancelled = true; window.clearTimeout(timer); };
  }, [visible, tab, details, reader, busy, updateStatus]);
  function switchTab(next: Tab) {
    if (transferBusy) return;
    setMigrationTarget(null);setMenuFocus(null);
    if (next === 'settings') { openSettings(null); return; }
    stopGlobalSearch(); clearPreview(); setSettingsReturn(null);
    setReader(null); setDetails(null); setImportedTitleKey(null); setTab(next);
    setError('');
    content.current?.scrollTo(0, 0);
    if (next === 'downloads') return;
    if (next === 'browse') { setBrowseTab('sources'); setSource(''); setBrowse(null); }
    void run(next === 'migrate' || next === 'batch' ? async () => { await loadLibrary(); await loadSources(); } : next === 'library' || next === 'categories' ? loadLibrary : next === 'history' ? loadHistory : next === 'updates' ? loadUpdates : loadSources);
  }
  function switchBrowse(next: BrowseTab) {
    if (transferBusy) return;
    if (next === 'search' && tab === 'browse' && browseTab === 'search' && !details && !previewManga) return;
    stopGlobalSearch(); clearPreview(); setSettingsReturn(null);
    setDetails(null); setImportedTitleKey(null); setReader(null); setTab('browse'); setBrowseTab(next); setSource(''); setBrowse(null); setError('');
    content.current?.scrollTo(0, 0);
    if (next === 'extensions') void run(() => loadExtensions());
    else if (next === 'sources') void run(loadSources);
  }
  function openSettings(next: SettingsPage, initialQuery = '') {
    if (transferBusy) return;
    if (next === 'transfer') setTransferTarget(null);
    if (tab !== 'settings') setSettingsReturn({tab,details,importedTitleKey,scrollTop:content.current?.scrollTop??0,focus:document.activeElement instanceof HTMLElement?document.activeElement:null});
    stopGlobalSearch(); clearPreview();
    setReader(null); setDetails(null); setImportedTitleKey(null); setTab('settings'); setSettingsPage(next); setSettingsQuery(initialQuery); setError('');
    content.current?.scrollTo(0, 0);
    if (next === 'reader') setReaderPreferences(readReaderPreferences());
    if (next === 'trackers') void run(async () => setTrackers(await readRequest<Nodes<Tracker>>({ kind: 'trackers' })));
    if (next === 'repositories') void run(loadStores);
  }
  const settingsSessionActive = !!reader || transferBusy || localImportOpen || globalSearching || previewLoading || openingSourceWebview;
  const settingsNavigationBlocked = busy || settingsSessionActive;
  React.useLayoutEffect(() => {
    onSettingsNavigationBlocked?.(settingsNavigationBlocked);
    return () => onSettingsNavigationBlocked?.(false);
  }, [onSettingsNavigationBlocked, settingsNavigationBlocked]);
  const openRepositoriesFromSearch = React.useEffectEvent(() => openSettings('repositories'));
  React.useEffect(() => {
    if (!visible || settingsTarget !== 'reader-repositories') return;
    if (tab !== 'settings' || settingsPage !== 'repositories') {
      if (settingsSessionActive) onSettingsTargetOpened?.(settingsTarget);
      else if (!busy && !lock.current) openRepositoriesFromSearch();
      return;
    }
    const heading = repositoriesHeading.current;
    if (!heading) return;
    const frame = requestAnimationFrame(() => {
      heading.focus();
      onSettingsTargetOpened?.(settingsTarget);
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, settingsTarget, tab, settingsPage, busy, settingsSessionActive, onSettingsTargetOpened]);
  function openTransfer(target: ReaderTransferTarget) {
    if (busy || transferBusy) return;
    openSettings('transfer'); setTransferTarget(target);
  }
  function openLocalComicImport() {
    if (busy || transferBusy) return;
    setVaultImportId(undefined); setLocalImportOpen(true); void localImport.controller.begin();
  }
  function openMalShelf() {
    if (busy || transferBusy) return;
    setCategoryFilter(0); setLibraryView('mal'); switchTab('library');
  }
  function returnFromSettings() {
    if (!settingsReturn || transferBusy) return;
    const previous = settingsReturn;
    setSettingsReturn(null); setTab(previous.tab); setDetails(previous.details); setImportedTitleKey(previous.importedTitleKey); setError('');
    requestAnimationFrame(() => {
      content.current?.scrollTo(0, previous.scrollTop);
      const target = previous.focus?.isConnected && previous.focus.getClientRects().length ? previous.focus : content.current?.querySelector<HTMLElement>('.tsugi-reading-header h1');
      target?.focus({preventScroll:true});
    });
  }
  function openImportedManga(entry:ImportedLibraryTitle){
    setDetails(null);clearPreview();setImportedTitleKey(entry.key);setError('');content.current?.scrollTo(0,0);
  }
  function closeImportedManga(){setImportedTitleKey(null);setError('');content.current?.scrollTo(0,0);}
  async function removeImportedManga(entry:ImportedLibraryTitle){
    const current=loadMalCollection();
    const fresh=catalogueLibraryTitles(current).find(row=>row.key===entry.key);
    if(!fresh)throw Error(t({id:'Imported title unavailable',message:'This imported title is no longer available.'}));
    const link=fresh.binding;
    const linked=link&&library?.nodes.find(row=>Number(row.id)===link.mangaId&&row.sourceId===link.sourceId&&row.readerIdentity===link.identity);
    if(linked?.inLibrary){
      const saved=await readRequest<{manga:Manga}>({kind:'set-library',id:Number(linked.id),inLibrary:false});
      if(saved.manga.inLibrary)throw Error(t({id:'Library removal not confirmed.',message:'Library removal not confirmed.'}));
      await loadLibrary();
    }
    const next=removeCatalogueTitle(current,fresh);
    persistMalCollection(current,next.entries,next.links,next.extra);
    closeImportedManga();
  }
  async function catalogue(mode: Mode, page = 1, selection = source, term = query.trim()) {
    if (!selection || (mode === 'search' && !term)) return;
    setCatalogueIssue(null);
    const attempt = { source: selection, query: term, mode, page };
    try {
      const result = await requestMangaCatalogue({ kind: 'catalogue', source: selection, mode, page, query: mode === 'search' ? term : undefined }, sources.find(item => item.id === selection), () => active.current);
      if (active.current) setBrowse({ ...attempt, result });
    } catch (reason) {
      if (active.current) setCatalogueIssue({ ...attempt, message: reason instanceof Error ? reason.message : t({ id: 'Reading request failed.', message: 'Reading request failed.' }) });
    }
  }
  async function checkMangaSource(item: Source) {
    try { await requestMangaCatalogue({ kind: 'catalogue', source: item.id, mode: 'popular', page: 1 }, item, () => active.current); }
    catch { /* The same source row shows the checked outcome. */ }
  }
  async function showManga(manga: Manga, cached = false, previewToken?:number) {
    setTrackingOpen(false);
    const id = Number(manga.id);
    if (!Number.isSafeInteger(id) || id < 1) throw new Error(t({ id: "Invalid manga identifier.", message: "Invalid manga identifier." }));
    setExpandedSynopsis(false);
    setChapterFilter('');
    setChapterState('all');
    setSelectedChapters([]);
    setDownloadSelectionAttempted(false);
    const owner = cached ? undefined : sources.find(item => item.id === manga.sourceId);
    const current = () => active.current && (previewToken === undefined || previewGeneration.current === previewToken);
    const end = owner ? sourceHealth.start(mangaHealth(owner), 'chapters') : undefined;
    let data: Details;
    try {
      data = await readRequest<Details>({ kind: cached ? 'cached-manga' : 'manga', id });
      const hasChapters = !data.refreshWarning && Array.isArray(data.chapters) && data.chapters.length > 0;
      if (current() && hasChapters) recordExtensionHealth(owner, 'chapters', true);
      end?.(current() ? (hasChapters ? 'online' : 'limited') : undefined);
    } catch (reason) {
      if (current() && sourceReportedIssue(reason)) recordExtensionHealth(owner, 'chapters', false);
      end?.(current() ? readHealthFailure('manga', reason) : undefined);
      throw reason;
    }
    if (!active.current || (previewToken!==undefined && previewGeneration.current!==previewToken)) return data;
    setImportedTitleKey(null);setDetails(data);
    content.current?.scrollTo(0, 0);
    return data;
  }
  async function openActivity(entry: Activity) {
    const data = await showManga(entry.manga, true);
    const target = data.chapters.find(chapter => chapter.id === entry.id);
    if (!target) throw new Error(t({ id: "This saved chapter is no longer available.", message: "This saved chapter is no longer available." }));
    await openChapter(target, data.manga);
  }
  const handledLocalTarget = React.useRef<unknown>(null);
  React.useEffect(() => {
    const target=desktopArea?.libraryTarget;
    if(!visible||busy||lock.current||transferBusy||reader||target?.kind!=='manga'||handledLocalTarget.current===target)return;
    handledLocalTarget.current=target;
    desktopArea?.consumeLibraryTarget?.(target);
    void run(async()=>{
      const data=await readRequest<Details>({kind:'cached-manga',id:target.mangaId});
      if(!active.current)return;
      if(String(data.manga.id)!==String(target.mangaId)||data.manga.sourceId!==target.sourceId||!data.manga.inLibrary){
        throw Error(t({ id: "This saved manga is no longer available from the original source.", message: "This saved manga is no longer available from the original source." }));
      }
      stopGlobalSearch();clearPreview();setTrackingOpen(false);setChapterFilter('');setChapterState('all');setSelectedChapters([]);setExpandedSynopsis(false);
      setImportedTitleKey(null);setDetails(data);content.current?.scrollTo(0,0);
    });
    // The fixed target is a one-shot handoff; ignore later unrelated view changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  },[desktopArea,visible,busy,transferBusy,reader]);
  const handledSearch = React.useRef<unknown>(null);
  React.useEffect(() => {
    if (!visible || !seriesSearch || handledSearch.current === seriesSearch || busy || lock.current || transferBusy || reader) return;
    handledSearch.current = seriesSearch;
    onSeriesSearchOpened?.(seriesSearch);
    searchGeneration.current++;
    previewGeneration.current++;
    setGlobalSearching(false);setGlobalStopped(false);setGlobalResults([]);setGlobalTerm('');setGlobalSources(null);
    setDetails(null);setPreviewManga(null);setPreviewLoading(false);setImportedTitleKey(null);setSettingsReturn(null);
    setGlobalQuery(seriesSearch.title);setError('');setSource('');setBrowse(null);
    setTab('browse');setBrowseTab('search');content.current?.scrollTo(0,0);
    requestAnimationFrame(() => railSearchInput.current?.focus({ preventScroll: true }));
  }, [visible, seriesSearch, busy, transferBusy, reader, onSeriesSearchOpened]);
  const handledResume = React.useRef<unknown>(null);
  React.useEffect(() => {
    const target = desktopArea?.resumeTarget;
    if (!visible || busy || lock.current || target?.kind !== 'manga' || handledResume.current === target) return;
    handledResume.current = target;
    desktopArea?.consumeResume?.(target);
    // Do not replace a mounted chapter or release its native capability.
    if (reader) {
      if (reader.chapter.id !== target.chapterId || Number(details?.manga.id) !== target.mangaId) toast.info(t({ id: "Close the current chapter before opening another from Up next.", message: "Close the current chapter before opening another from Up next." }));
      return;
    }
    void run(async () => {
      const history = await readRequest<Nodes<Activity>>({kind:'history'});
      const entry = history.nodes.find(item => Number(item.id) === target.chapterId && Number(item.manga.id) === target.mangaId &&
        item.manga.title === target.title && item.name === target.chapter);
      if (!entry || entry.isRead) throw new Error(t({ id: "This saved chapter is no longer available.", message: "This saved chapter is no longer available." }));
      setTab('history');
      setHistory(history);
      await openActivity(entry);
    });
  }, [visible, busy, desktopArea?.resumeTarget, reader]);
  async function resumeManga(manga: Manga) {
    const data = await showManga(manga);
    const target = readerResumeChapter(data.chapters, data.manga.lastReadChapter?.id ?? manga.lastReadChapter?.id);
    if (target) await openChapter(target, data.manga);
  }
  function returnToChapterList(chapter: Chapter, manga: Manga) {
    const mangaId = String(manga.id), sourceId = String(manga.sourceId ?? '');
    const origin = chapterOrigin.current;
    const same = origin?.mangaId === mangaId && origin.sourceId === sourceId ? origin : null;
    chapterReturn.current = { mangaId, sourceId, chapterId: chapter.id,
      scrollTop: same?.scrollTop, offset: same?.chapterId === chapter.id ? same.offset : undefined };
  }
  async function switchReaderChapter(chapter: Chapter, previous: Reader, manga: Manga) {
    setReader(null);
    await run(async () => {
      try { await openChapter(chapter, manga); }
      catch (error) {
        // The native session for the old chapter has already closed. Keep its
        // exact row as a safe retry point rather than reviving a stale session.
        returnToChapterList(previous.chapter, manga);
        throw error;
      }
    });
  }
  async function openChapter(chapter: Chapter, manga: Manga) {
    if (!active.current) return;
    if (!reader) {
      // Only a matching mounted title can supply its original scroll position;
      // opens from History, Up next and imports must not reuse another title.
      const mangaId = String(manga.id), sourceId = String(manga.sourceId ?? '');
      const port = content.current;
      if (details && String(details.manga.id) === mangaId && String(details.manga.sourceId ?? '') === sourceId && port) {
        const row = port.querySelector('[data-reader-chapter-id="' + chapter.id + '"]');
        const bounds = port.getBoundingClientRect(), position = row?.getBoundingClientRect();
        chapterOrigin.current = { mangaId, sourceId, chapterId: chapter.id, scrollTop: port.scrollTop,
          offset: position && position.height > 0 && position.top >= bounds.top && position.bottom <= bounds.bottom
            ? position.top - bounds.top : undefined };
      } else chapterOrigin.current = null;
    }
    const generation = ++openGeneration.current;
    const result = await readRequest<{ pageCount: number; session: string }>({ kind: 'chapter', id: chapter.id });
    const validSession = typeof result.session === 'string' && /^chapter-[1-9]\d{0,19}$/.test(result.session);
    const validPages = Number.isSafeInteger(result.pageCount) && result.pageCount >= 1 && result.pageCount <= 2000;
    // A native deep link may unmount Read while the chapter opens. No
    // ChapterReader will exist to release that late capability in this case.
    if (!active.current || generation !== openGeneration.current || !validSession || !validPages) {
      if (validSession) await closeReadingChapter(chapter.id, result.session);
      if (!active.current || generation !== openGeneration.current) return;
      throw new Error(t({ id: "This chapter has no supported pages.", message: "This chapter has no supported pages." }));
    }
    const identity = isReaderIdentity(manga.readerIdentity) ? manga.readerIdentity : undefined;
    const index = chapter.isRead || !readEffectiveReaderPreferences(identity).resume ? 0 : Math.max(0, Math.min(chapter.lastPageRead || 0, result.pageCount - 1));
    setReader({ chapter, count: result.pageCount, index, session: result.session, identity });
  }
  async function changeChapters(ids: number[], patch: { read?: boolean; bookmarked?: boolean }) {
    if (!ids.length) return;
    if (ids.length > 2000) throw new Error(t({ id: "Select at most 2000 chapters.", message: "Select at most 2000 chapters." }));
    const response = await readRequest<{ chapters: Pick<Chapter, 'id' | 'isRead' | 'isBookmarked' | 'lastPageRead'>[] }>({ kind: 'chapter-flags', ids, ...patch });
    const updated = new Map(response.chapters.map((chapter) => [chapter.id, chapter]));
    setDetails((old) => old ? { ...old, chapters: old.chapters.map((chapter) => ({ ...chapter, ...updated.get(chapter.id) })) } : old);
    setSelectedChapters([]);
  }
  async function refreshChapterDownloads(id: number) {
    try {
      const data = await readRequest<Details>({ kind: 'cached-manga', id });
      if (Number(data.manga.id) !== id || !Array.isArray(data.chapters)) throw Error('Invalid cached chapter status.');
      const updated = new Map(data.chapters.map(chapter => [chapter.id, chapter.isDownloaded]));
      setDetails(previous => previous && Number(previous.manga.id) === id ? { ...previous, chapters: previous.chapters.map(chapter => {
        const isDownloaded = updated.get(chapter.id);
        return typeof isDownloaded === 'boolean' ? { ...chapter, isDownloaded } : chapter;
      }) } : previous);
    } catch { throw new Error(t({ id: 'Chapter download status could not be refreshed. Open Downloads to check the queue.', message: 'Chapter download status could not be refreshed. Open Downloads to check the queue.' })); }
  }
  async function downloadSelected(selection = selectedChapters, clearSelection = true) {
    if (!details || details.manga.sourceId === '0' || busy || downloads.snapshot.busy || (downloads.snapshot.notice === 'uncertain' && downloads.snapshot.error)) return;
    const mangaId = Number(details.manga.id);
    const ids = mangaDownloadIds(selection);
    if (!ids.length || ids.length > MAX_DOWNLOAD_SELECTION) return;
    setDownloadSelectionAttempted(true);
    if (await downloads.controller.change({ kind: 'enqueue-downloads', ids }) && clearSelection) setSelectedChapters([]);
    await run(() => refreshChapterDownloads(mangaId));
  }
  function mangaDownloadIds(selection: readonly number[]) {
    if (!details || details.manga.sourceId === '0') return [];
    const snapshot = downloads.controller.getSnapshot();
    const queued = new Set(snapshot.stale ? [] : snapshot.status?.queue
      .filter(row => row.mangaId === Number(details.manga.id)).map(row => row.id) ?? []);
    const eligible = new Set(details.chapters.filter(chapter => chapter.isDownloaded !== true && !mangaDownloadLocked(chapter)).map(chapter => chapter.id));
    return [...new Set(selection)].filter(id => eligible.has(id) && !queued.has(id));
  }
  function openImportedComic(result: Extract<LocalComicResult, { mangaId: number }>) {
    setLocalImportOpen(false); setVaultImportId(undefined); setTab('library');
    void run(async () => {
      const data = await showManga({ id: result.mangaId, title: result.title, inLibrary: true }, true);
      const chapter = readerResumeChapter(data.chapters);
      if (!chapter) throw new Error(t({ id: 'The local comic has no available chapter yet. Refresh the library or choose the same CBZ again for a fresh review.', message: 'The local comic has no available chapter yet. Refresh the library or choose the same CBZ again for a fresh review.' }));
      await openChapter(chapter, data.manga);
    });
  }
  async function changeExtension(extension: Extension) {
    setExtensionFailures((old) => { const next = { ...old }; delete next[extension.pkgName]; return next; });
    try {
      await readRequest({ kind: extension.isInstalled ? 'uninstall-extension' : 'install-extension', package: extension.pkgName });
    } catch (error) {
      setExtensionFailures((old) => ({ ...old, [extension.pkgName]: error instanceof Error ? error.message : t({ id: "Extension operation failed.", message: "Extension operation failed." }) }));
      return;
    }
    for (const item of sources) if (item.extension?.pkgName === extension.pkgName) sourceHealth.forget(mangaHealth(item));
    // A successful mutation can be followed by a failed list refresh. Keep
    // that error visible at page level even after stale rows are cleared.
    await loadExtensions(offset);
  }
  async function updateExtensions(candidates: Extension[]) {
    const batch = candidates.filter(extension => extension.isInstalled && extension.hasUpdate && !extension.isObsolete).slice(0, 100);
    if (!batch.length) return;
    stopExtensionUpdates.current = false; setStoppingExtensions(false); setExtensionUpdateNotices([]);
    try {
      for (const extension of batch) {
        if (stopExtensionUpdates.current || !active.current) break;
        setUpdatingExtension(extension.name);
        setExtensionFailures(previous => { const next = { ...previous }; delete next[extension.pkgName]; return next; });
        try {
          const result = await readRequest<ExtensionUpdateResult>({ kind: 'update-extension', package: extension.pkgName });
          if (result.package !== extension.pkgName || !['updated', 'rolled-back'].includes(result.status)) throw Error(t({ id: "The extension update returned an invalid result. Check the installed version before retrying.", message: "The extension update returned an invalid result. Check the installed version before retrying." }));
          const version = result.versionName;
          const message = result.status === 'updated' ? t({ id: 'Updated to {version}.', message: `Updated to ${version}.` }) : result.error || t({ id: "The update failed. The previous Reader state was restored.", message: "The update failed. The previous Reader state was restored." });
          if (!active.current) break;
          setExtensionUpdateNotices(previous => [...previous, { package: extension.pkgName, name: extension.name, status: result.status, message }]);
          if (result.status === 'rolled-back') {
            setExtensionFailures(previous => ({ ...previous, [extension.pkgName]: message }));
            break;
          }
          for (const item of sources) if (item.extension?.pkgName === extension.pkgName) sourceHealth.forget(mangaHealth(item));
          setSelectedExtensions(previous => previous.filter(pkg => pkg !== extension.pkgName));
        } catch (reason) {
          if (!active.current) break;
          const message = reason instanceof Error ? reason.message : t({ id: "Extension update failed.", message: "Extension update failed." });
          setExtensionFailures(previous => ({ ...previous, [extension.pkgName]: message }));
          setExtensionUpdateNotices(previous => [...previous, { package: extension.pkgName, name: extension.name, status: 'failed', message }]);
          break;
        }
      }
    } finally {
      if (active.current) {
        setUpdatingExtension(''); setStoppingExtensions(false);
        await loadExtensions(offset);
        await loadSources();
      }
    }
  }
  const importedBindings=React.useMemo(()=>{
    const bindings=new Map<string,ImportedLibraryTitle>();
    const conflicts=new Set<string>();
    for(const entry of importedTitles){
      const link=entry.binding;
      if(!link)continue;
      const key=JSON.stringify([String(link.mangaId),link.sourceId,link.identity]);
      if(bindings.has(key)){bindings.delete(key);conflicts.add(key);}
      if(!conflicts.has(key))bindings.set(key,entry);
    }
    return bindings;
  },[importedTitles]);
  const catalogueEntry=(manga:Manga)=>importedBindings.get(JSON.stringify([String(manga.id),manga.sourceId,manga.readerIdentity]));
  const collectionItems=React.useMemo(()=>projectReaderLibrary(library?.nodes??[],importedTitles),[library,importedTitles]);
  const collectionRows=React.useMemo(()=>filterReaderLibrary(collectionItems,libraryView,libraryFilter,categoryFilter,librarySort,categories.find(row=>row.id===categoryFilter)?.name),[collectionItems,libraryView,libraryFilter,categoryFilter,librarySort,categories]);
  const collectionWindow=libraryWindow(collectionRows,libraryPage,!!importedTitles.length);
  React.useEffect(()=>{
    if(!menuFocus||busy||!visible||(!details&&!importedEntry))return;
    const selector=menuFocus==='cover'?'[data-ui="custom-manga-cover-editor"]':menuFocus==='source'?'[data-ui="mal-manga-source"]':'.tsugi-series-chapters';
    const target=content.current?.querySelector<HTMLElement>(selector);
    if(target){target.scrollIntoView({block:'start'});target.querySelector<HTMLElement>('button:not(:disabled),input:not(:disabled):not([type="file"])')?.focus({preventScroll:true});}
    setMenuFocus(null);
  },[menuFocus,busy,visible,details,importedEntry]);
  React.useLayoutEffect(()=>{
    const target=chapterReturn.current;
    if(!target||reader||busy||!visible)return;
    chapterReturn.current=null;
    if(!details||String(details.manga.id)!==target.mangaId||String(details.manga.sourceId??'')!==target.sourceId)return;
    const root=content.current;
    if (root && target.scrollTop !== undefined) root.scrollTop = target.scrollTop;
    const row=Array.from(root?.querySelectorAll<HTMLButtonElement>('[data-reader-chapter-id]')??[]).find(button=>button.dataset.readerChapterId===String(target.chapterId));
    if(row&&!row.disabled){
      const versions=row.closest('details');
      if(versions)versions.open=true;
      const bounds = root?.getBoundingClientRect();
      if (root && bounds && target.offset !== undefined)
        root.scrollTop += row.getBoundingClientRect().top - bounds.top - target.offset;
      const position = row.getBoundingClientRect();
      if (!bounds || position.top < bounds.top || position.bottom > bounds.bottom)
        row.scrollIntoView({ block: 'nearest' });
      row.focus({ preventScroll: true });
    }else{
      // Keep the user's existing filters when the just-read chapter is excluded.
      const filter=root?.querySelector<HTMLInputElement>('[data-reader-chapter-filter]');
      filter?.scrollIntoView({block:'nearest'});
      filter?.focus({preventScroll:true});
    }
  },[reader,busy,visible,details]);
  if (redoActive && redo.open && redo.details) return <RedoReader workspace={redo} visible={visible} onMusic={desktopArea?.openMusic} onAppSettings={desktopArea?.openSettings}/>;
  const localCommentSource = details?.manga.sourceId === '0';
  const boundCatalogue = reader && details && !localCommentSource ? catalogueEntry(details.manga) : undefined;
  const boundTrackerIds = reader && details ? reviewedImportedTrackerIds(details.manga,boundCatalogue) : undefined;
  const boundMal = boundTrackerIds?.get(1) ?? (boundTrackerIds?.get(2) && boundCatalogue?.anilist?.malId);
  const boundAniList = boundTrackerIds?.get(2);
  if (reader && details) return <ChapterReader key={reader.session} title={details.manga.title} identity={reader.identity}
    commentSeries={boundMal ? 'mal:' + boundMal : boundAniList ? 'anilist:' + boundAniList : undefined}
    visible={visible} onMusic={desktopArea?.openMusic} onAppSettings={desktopArea?.openSettings}
    chapter={localCommentSource ? {...reader.chapter,mangaDexChapterId:undefined,sourceCommentId:undefined} : reader.chapter} session={reader.session} count={reader.count} start={reader.index} chapters={details.chapters}
    completedAt={catCompletion?.mangaId === String(details.manga.id) ? catCompletion.at : 0}
    previous={neighboringChapter(details.chapters, reader.chapter, -1)} next={neighboringChapter(details.chapters, reader.chapter, 1)}
    onClose={() => { returnToChapterList(reader.chapter, details.manga); setReader(null); }} onChapter={(chapter) => { void switchReaderChapter(chapter, reader, details.manga); }}
    onSaved={(index, finished) => {
      if (finished) setCatCompletion({mangaId:String(details.manga.id),at:Date.now()});
      setDetails(old => {
        if (!old || old.manga.id !== details.manga.id || old.manga.sourceId !== details.manga.sourceId) return old;
        const saved = { ...reader.chapter, lastPageRead: index, isRead: reader.chapter.isRead || finished };
        return { ...old, manga: { ...old.manga, lastReadChapter: saved }, chapters: old.chapters.map(chapter =>
          chapter.id === reader.chapter.id ? { ...chapter, lastPageRead: index, isRead: chapter.isRead || finished } : chapter) };
      });
    }} />;

  const unreadUpdates = updates && Number.isSafeInteger(updates.totalCount) ? Math.max(0, updates.totalCount) : 0;
  const tabs = [
    { id: 'library' as const, label: t({ id: "Library", message: "Library" }) },
    { id: 'history' as const, label: t({ id: "History", message: "History" }) },
    { id: 'updates' as const, label: t({ id: "Chapter updates", message: "Chapter updates" }) },
    { id: 'downloads' as const, label: t({ id: 'Downloads', message: 'Downloads' }) },
    { id: 'categories' as const, label: t({ id: "Categories", message: "Categories" }) },
    { id: 'migrate' as const, label: t({ id: "Migrate", message: "Migrate" }) },
    { id: 'batch' as const, label: t({ id: "Batch Add", message: "Batch Add" }) },
  ];
  const allLibrary = library?.nodes || [];
  const recent = allLibrary.filter((manga) => manga.lastReadChapter).sort((a, b) => Number(b.lastReadChapter?.lastReadAt || 0) - Number(a.lastReadChapter?.lastReadAt || 0));
  const continuing = recent.filter((manga) => !manga.lastReadChapter?.isRead || !!manga.unreadCount);
  const spotlightAnchor = String(continuing[0]?.id ?? '') + ':' + String(continuing[0]?.lastReadChapter?.lastReadAt ?? '');
  const featured = tab === 'library' && libraryView !== 'mal' && libraryView !== 'anilist' ? (spotlightChoice?.anchor === spotlightAnchor ? continuing.find(manga=>String(manga.id)===spotlightChoice.id) : undefined) ?? continuing[0] : undefined;
  const categoryContains = (manga: Manga, id: number) => !!manga.categories?.nodes.some(item => item.id === id);
  const selectedCategory = categories.find(item => item.id === categoryId);
  const deferredCategoryRows=libraryWindow(collectionItems.filter(item=>item.kind==='imported'&&item.title.toLowerCase().includes(categorySearch.trim().toLowerCase())),deferredCategoryPage,true);
  const rows = browse?.result.mangas || [];
  const activeCatalogueIssue = catalogueIssue?.source === source ? catalogueIssue : null;
  const availableSources = sources.filter(item => sourceLanguageEnabled(item, hiddenSourceLanguages) && readerLanguageMatches(item.lang, readerLanguages));
  const visibleGlobalResults = globalResults.filter(({source: item}) => sourceLanguageEnabled(item, hiddenSourceLanguages) && readerLanguageMatches(item.lang, readerLanguages));
  const completedGlobalSources = new Map(visibleGlobalResults.map(variant => [variant.source.id, variant]));
  const globalExtensionSections = new Map<string, { first: Source; variants: GlobalSearchVariant<Catalogue>[] }>();
  for (const item of globalSources ?? []) {
    if (!sourceLanguageEnabled(item, hiddenSourceLanguages) || !readerLanguageMatches(item.lang, readerLanguages)) continue;
    const variant = completedGlobalSources.get(item.id);
    if (!variant && !globalSearching) continue;
    const key = item.extension?.isInstalled && item.extension?.storeIndexUrl ? extensionSourceKey(item.extension) : 'id:' + item.id;
    const group = globalExtensionSections.get(key) ?? { first: item, variants: [] };
    group.variants.push(variant ?? { source: item });
    globalExtensionSections.set(key, group);
  }
  const matchingSources = availableSources.filter(item => sourceMatchesFilters(item, sourceFilter, sourceLanguage, sourceContent));
  const matchingSourceIds = new Set(matchingSources.map(item => item.id));
  const installedSourceGroups = groupInstalledSources(sources);
  const visibleSourceGroups = installedSourceGroups.flatMap(group => {
    const members = group.members.filter(item => matchingSourceIds.has(item.id));
    return members.length ? [{ ...group, members }] : [];
  });
  function revealExtensionLanguages(extension: Extension, trigger: HTMLButtonElement) {
    languageSettingsTrigger.current = trigger;
    setLanguageSaveError(false);
    setLanguageSettings({ key: extensionSourceKey(extension), name: extension.name });
    if (!sourcesLoaded) void run(loadSources);
  }
  function toggleSourceLanguage(item: Source, enabled: boolean) {
    const next = saveSourceLanguageEnabled(hiddenSourceLanguages, item, enabled);
    setLanguageSaveError(next === null);
    if (next) setHiddenSourceLanguages(next);
  }
  function browseInstalledSource(item: Source) {
    setSource(item.id); setQuery(''); setBrowse(null);
    void run(() => catalogue('popular', 1, item.id, ''));
  }
  function renderSourceRow(item: Source, groupKey: string, languageCount: number, extensionName?: string) {
    const multiple = languageCount > 1;

    return <div key={groupKey} data-ui="installed-source-row" className="tsugi-read-row flex-wrap gap-3"><button data-source-id={item.id} className="flex min-w-0 basis-52 flex-1 items-center gap-3 rounded text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[--tsugi-accent]" disabled={busy} onClick={() => browseInstalledSource(item)}>
            <SourceIcon extension={item.extension} /><span className="min-w-0 flex-1 text-left"><span className="block break-words font-medium">{multiple ? extensionName || item.name : item.displayName || item.name}</span><span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[--tsugi-muted]"><span>{multiple ? <Trans id="{languageCount} languages">{languageCount} languages</Trans> : languageLabel(item.lang)}</span><span>{contentWarningLabel(item.contentWarning)}</span>{!multiple && item.supportsLatest && <span><Trans id="Latest supported">Latest supported</Trans></span>}{!multiple && item.isConfigurable && <span><Trans id="Configurable source">Configurable source</Trans></span>}</span>{item.extension && <><span className="block break-words text-xs text-[--tsugi-muted]">{item.extension.name} · {versionLabel(item.extension.versionName, item.extension.isInstalled)}</span><span className="block break-all text-xs text-[--tsugi-muted]">{item.extension.pkgName}</span><ReaderRepositoryOrigin index={item.extension.storeIndexUrl} name={stores.find(store => store.indexUrl === item.extension?.storeIndexUrl)?.name}/>{item.extension.isObsolete ? <span className="text-xs text-[--tsugi-muted]"><Trans id="Obsolete extension">Obsolete extension</Trans></span> : item.extension.hasUpdate && <span className="text-xs text-[--tsugi-accent]"><Trans id="Extension update available">Extension update available</Trans></span>}</>}</span><FiChevronRight className="shrink-0" aria-hidden />
          </button><SourceHealthBadge source={mangaHealth(item)} announce /><SourceHealthCheck source={mangaHealth(item)} disabled={busy || globalSearching} onCheck={() => void run(() => checkMangaSource(item))} />{item.isConfigurable && <button className="tsugi-read-action" aria-label={sourceSettingsLabel(item.displayName || item.name)} disabled={busy} onClick={() => setSourceSettings(item)}><TsugiWorkspaceSettingsIcon /><Trans id="Settings">Settings</Trans></button>}</div>;
  }

  const selectedSource = sources.find(item => item.id === source) ?? globalResults.find(group => group.source.id === source)?.source;
  const selectedSourceMembers = installedSourceGroups.find(group => group.extension && group.members.some(item => item.id === source))?.members
    .filter(item => sourceLanguageEnabled(item, hiddenSourceLanguages) && readerLanguageMatches(item.lang, readerLanguages) && (!sourceLanguage || item.lang === sourceLanguage)) ?? [];
  const languageSettingsMembers = languageSettings ? sources.filter(item => item.extension && extensionSourceKey(item.extension) === languageSettings.key) : [];
  function applySourceLanguagePreset(preset: SourceLanguagePreset) {
    const next = saveSourceLanguagePreset(hiddenSourceLanguages, languageSettingsMembers.filter(item => !!item.lang), preset);
    setLanguageSaveError(next === null);
    if (next) setHiddenSourceLanguages(next);
  }
  function switchSourceLanguage(item: Source) {
    if (busy || !selectedSourceMembers.some(member => member.id === item.id)) return;
    const saved = savePreferredSourceLanguage(preferredSourceLanguages, item);
    if (saved) setPreferredSourceLanguages(saved);
    if (item.id === source) return;
    const term = query.trim();
    const mode = browse?.mode === 'search' && term ? 'search' : browse?.mode === 'latest' && item.supportsLatest ? 'latest' : 'popular';
    setSource(item.id); setBrowse(null);
    void run(() => catalogue(mode, 1, item.id, term));
  }
  const extensionLanguages = sourceLanguages([
    ...[...READER_LANGUAGE_CHOICES, extensionLanguage].map(lang => ({ lang })),
    ...sources, ...readerLanguages.map(lang => ({ lang })), ...(extensions?.nodes || []),
  ]);
  function applyReaderLanguages(next: string[]) {
    if (!saveReaderLanguages(next)) return false;
    setReaderLanguages(next);
    setSourceLanguage('');
    setExtensionLanguage('');
    const changed = next.length !== readerLanguages.length || next.some(language => !readerLanguages.includes(language));
    if (changed) {
      if (tab === 'browse' && browseTab === 'search' && globalTerm) void searchAll(globalTerm, next);
      else {
        stopGlobalSearch();
        setGlobalResults([]);
        setGlobalTerm('');
        setGlobalCompleted(0);
        setGlobalSources(null);
        setGlobalStopped(false);
      }
    }
    if (selectedSource && !readerLanguageMatches(selectedSource.lang, next)) { setSource(''); setBrowse(null); }
    if (browseTab === 'extensions') void run(() => loadExtensions(0, appliedFilter, storeFilter, '', extensionState, extensionContent, false, next));
    return true;
  }
  const extensionHealthLanguages = readerLanguages.length ? readerLanguages : extensionLanguage ? [extensionLanguage] : [];
  const visibleExtensions = (extensions?.nodes ?? []).map(extension => ({
    extension, health: extensionHealth.status(extension, extensionHealthLanguages, extensionHealthTime),
    website: websiteStatus.status(extension),
  })).filter(row => !hideExtensionIssues || row.extension.isInstalled || (row.health !== 'recent-issue' && (row.health !== 'not-checked' || !isWebsiteWarning(row.website))));
  const pageUpdateCount = extensions?.nodes.filter(item => item.isInstalled && item.hasUpdate && !item.isObsolete).length || 0;
  const chapterRows = details ? chapterGroups(details.chapters).map((group) => group.filter((chapter) => (chapter.name + ' ' + (chapter.scanlator || '')).toLowerCase().includes(chapterFilter.toLowerCase()) && (chapterState === 'all' || (chapterState === 'bookmarked' ? chapter.isBookmarked : (chapterState === 'read') === chapter.isRead)))).filter((group) => group.length) : [];
  if (chapterOrder === 'desc') chapterRows.reverse();
  const visibleChapters = chapterRows.flat();
  const selectedChapterIds = new Set(selectedChapters);
  const selectedVisibleChapterCount = visibleChapters.filter(chapter=>selectedChapterIds.has(chapter.id)).length;
  const mangaSelectedDownloadCount = mangaDownloadIds(selectedChapters).length;
  const knownMangaDownloadQueue = new Set(downloads.snapshot.stale ? [] : downloads.snapshot.status?.queue.filter(row =>
    row.mangaId === Number(details?.manga.id)).map(row => row.id) ?? []);
  async function verifiedLibraryTitle(manga:Manga){
    const id=Number(manga.id);
    const fresh=await readRequest<Details>({kind:'cached-manga',id});
    if(!fresh.manga.inLibrary||Number(fresh.manga.id)!==id||
      (manga.sourceId!==undefined&&fresh.manga.sourceId!==manga.sourceId)||
      (manga.readerIdentity!==undefined&&fresh.manga.readerIdentity!==manga.readerIdentity))
      throw Error(t({id:"This saved title has changed. Refresh your library and try again.",message:"This saved title has changed. Refresh your library and try again."}));
    return fresh;
  }
  function mangaMenu(manga:Manga,snapshot=catalogueEntry(manga)):CardContextAction[]{
    const open=async()=>{if(snapshot){try{await showManga(manga,true);}catch{openImportedManga(snapshot);}}else await showManga(manga,true);};
    const actions:CardContextAction[]=[
      ...discordShareActions(mangaShare(snapshot?.title??manga.title,snapshot)),
      {id:'resume',label:t({id:'Start or resume reading',message:'Start or resume reading'}),icon:'book',run:()=>void run(()=>resumeManga(manga))},
      {id:'open',label:t({id:"Open details",message:"Open details"}),icon:'expand',run:()=>void run(open)},
      {id:'download',label:t({id:"Manage chapter downloads",message:"Manage chapter downloads"}),icon:'download',run:()=>void run(async()=>{await open();setMenuFocus('chapters');})},
    ];
    const progress=t({id:"Reading progress",message:"Reading progress"});
    for(const read of [true,false]){
      actions.push({id:read?'mark-read':'mark-unread',label:read?t({id:"Mark all chapters read",message:"Mark all chapters read"}):t({id:"Mark all chapters unread",message:"Mark all chapters unread"}),icon:read?'check':'history',group:progress,confirmLabel:read?t({id:"Confirm mark all read",message:"Confirm mark all read"}):t({id:"Confirm mark all unread",message:"Confirm mark all unread"}),run:()=>void run(async()=>{
        const fresh=await verifiedLibraryTitle(manga);
        const ids=fresh.chapters.filter(chapter=>chapter.isRead!==read).map(chapter=>chapter.id);
        if(!ids.length)return;
        if(ids.length>2000)throw Error(t({id:'Select at most 2000 chapters.',message:'Select at most 2000 chapters.'}));
        const result=await readRequest<{chapters:Pick<Chapter,'id'|'isRead'>[]}>({kind:'chapter-flags',ids,read});
        const confirmed=new Map(result.chapters.map(chapter=>[chapter.id,chapter.isRead]));
        await loadLibrary();
        if(ids.some(id=>confirmed.get(id)!==read))throw Error(t({id:"Some chapter changes were not confirmed. Review the current progress.",message:"Some chapter changes were not confirmed. Review the current progress."}));
      })});
    }
    const group=t({id:"Library",message:"Library"});
    actions.push({id:'migrate',label:t({id:"Change reading source",message:"Change reading source"}),icon:'migrate',group,run:()=>{switchTab('migrate');setMigrationTarget(manga);}});
    if(customCoverKeys(snapshot,manga).length)actions.push({id:'cover',label:t({id:"Change cover",message:"Change cover"}),icon:'settings',group,run:()=>void run(async()=>{await open();setMenuFocus('cover');})});
    if(snapshot)actions.push({id:'refresh-artwork',label:t({id:"Refresh automatic cover",message:"Refresh automatic cover"}),icon:'refresh',group,run:()=>void run(()=>refreshCatalogueJacket(snapshot))});
    for(const category of categories)actions.push({id:'category-'+category.id,label:category.name,icon:'folder',group:t({id:'Categories',message:'Categories'}),selected:categoryContains(manga,category.id),run:()=>void run(async()=>{
      const fresh=await verifiedLibraryTitle(manga);
      await readRequest({kind:'assign-category',mangaId:Number(manga.id),categoryId:category.id,assigned:!categoryContains(fresh.manga,category.id)});await loadLibrary();
    })});
    actions.push({id:'remove',label:t({id:'Remove from library',message:'Remove from library'}),icon:'trash',group:t({id:"Remove",message:"Remove"}),destructive:true,confirmLabel:t({id:'Confirm removal',message:'Confirm removal'}),run:()=>void run(async()=>{
      await verifiedLibraryTitle(manga);
      if(snapshot){await removeImportedManga(snapshot);return;}
      const saved=await readRequest<{manga:Manga}>({kind:'set-library',id:Number(manga.id),inLibrary:false});
      if(saved.manga.inLibrary)throw Error(t({id:'Library removal not confirmed.',message:'Library removal not confirmed.'}));
      await loadLibrary();
    })});
    return actions;
  }
  function importedMenu(entry:ImportedLibraryTitle):CardContextAction[]{
    const actions:CardContextAction[]=[
      ...discordShareActions(mangaShare(entry.title,entry)),
      {id:'open',label:t({id:"Open details",message:"Open details"}),icon:'expand',run:()=>openImportedManga(entry)},
      {id:'source',label:t({id:"Choose reading source",message:"Choose reading source"}),icon:'migrate',run:()=>{openImportedManga(entry);setMenuFocus('source');}},
      {id:'cover',label:t({id:"Change cover",message:"Change cover"}),icon:'settings',group:t({id:"Library",message:"Library"}),run:()=>{openImportedManga(entry);setMenuFocus('cover');}},
      {id:'refresh-artwork',label:t({id:"Refresh automatic cover",message:"Refresh automatic cover"}),icon:'refresh',group:t({id:"Library",message:"Library"}),run:()=>void run(()=>refreshCatalogueJacket(entry))},
    ];
    for(const category of categories)actions.push({id:'category-'+category.id,label:category.name,icon:'folder',group:t({id:'Categories',message:'Categories'}),selected:entry.categoryNames?.includes(category.name),run:()=>void run(async()=>{
      const fresh=catalogueLibraryTitles(loadMalCollection()).find(row=>row.key===entry.key);
      if(!fresh)throw Error(t({id:'Imported title unavailable',message:'This imported title is no longer available.'}));
      const names=fresh.categoryNames??[];
      saveImportedShelves(importedTitleKeys(fresh),names.includes(category.name)?names.filter(name=>name!==category.name):[...names,category.name]);
    })});
    actions.push({id:'remove',label:t({id:'Remove from library',message:'Remove from library'}),icon:'trash',group:t({id:"Remove",message:"Remove"}),destructive:true,confirmLabel:t({id:'Confirm removal',message:'Confirm removal'}),run:()=>void run(()=>removeImportedManga(entry))});
    return actions;
  }
  const mangaRow = (manga: Manga, select?: (manga: Manga) => void, snapshot?:ImportedLibraryTitle) => <CardContextMenu key={manga.id} title={snapshot?.title??manga.title} actions={!select&&tab==='library'&&manga.inLibrary?()=>mangaMenu(manga,snapshot):undefined} disabled={busy||transferBusy}><button className="tsugi-manga-card" data-imported-mal-id={snapshot?.mal?.malId} data-imported-anilist-id={snapshot?.anilist?.anilistId} data-imported-deferred-id={snapshot?.deferred?.id} disabled={busy} onClick={() => {
    if (select) { select(manga); return; }
    if (tab === 'browse' && browseTab === 'search') { openSearchResult(manga); return; }
    void run(async () => { if(snapshot){try{await showManga(manga,true);}catch{openImportedManga(snapshot);}}else await showManga(manga); });
  }}><MangaCover manga={manga} imported={catalogueEntry(manga)} visible={visible} fallbackEnabled={visible && tab === 'library' && coverFallback} /><span className="tsugi-manga-title">{snapshot?.title??manga.title}</span>{snapshot&&<ImportedMangaSnapshot entry={importedSnapshot(snapshot)} linked/>}{!!manga.unreadCount && <span className="tsugi-manga-unread" title={t({ id: "Unread chapters", message: "Unread chapters" })}>{manga.unreadCount}</span>}{manga.author && <span className="truncate text-xs text-[--tsugi-muted]">{manga.author}</span>}{tab === 'library' && manga.lastReadChapter && <span className="yomi-card-progress"><span>{manga.lastReadChapter.name}</span>{manga.lastReadChapter.pageCount > 0 && <progress value={manga.lastReadChapter.isRead ? manga.lastReadChapter.pageCount : Math.min(manga.lastReadChapter.lastPageRead + 1, manga.lastReadChapter.pageCount)} max={manga.lastReadChapter.pageCount} aria-label={t({ id: "Chapter progress", message: "Chapter progress" })} />}</span>}</button></CardContextMenu>;
  const mangaGrid = (items: Manga[], select?: (manga: Manga) => void) => <div className="tsugi-manga-grid">{items.map(manga => mangaRow(manga, select))}</div>;
  const settingRow = (label: string, description: string, next: SettingsPage) => <button className="tsugi-read-row" disabled={busy} onClick={() => openSettings(next)}><span><span className="block font-medium">{label}</span><span className="text-sm text-[--tsugi-muted]">{description}</span></span><FiChevronRight aria-hidden /></button>;
  const settingsSections = [
    { id: 'repositories', label: t({ id: "Extension repositories", message: "Extension repositories" }) },
    { id: 'reader', label: t({ id: "Reader", message: "Reader" }) },
    { id: 'trackers', label: t({ id: "Trackers", message: "Trackers" }) },
    { id: 'transfer', label: t({ id: 'Import & export', message: 'Import & export' }) },
  ] as const;

  const detailCatalogue=details?catalogueEntry(details.manga):undefined;
  const detailCoverKeys=details?customCoverKeys(detailCatalogue,details.manga):[];
  const detailSynopsis=details?.manga.description?cleanSynopsis(details.manga.description):'';
  const detailLibraryAction=details&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void run(async () => {
    const inLibrary=!details.manga.inLibrary;
    const current=safeLoadMalCollection();
    const linked=!inLibrary&&catalogueLibraryTitles(current).find(row=>row.binding?.mangaId===Number(details.manga.id)&&row.binding.sourceId===details.manga.sourceId&&row.binding.identity===details.manga.readerIdentity);
    const saved=await readRequest<{manga:Manga}>({kind:'set-library',id:Number(details.manga.id),inLibrary});
    if(saved.manga.inLibrary!==inLibrary)throw Error(t({id:'Library change not confirmed.',message:'Library change not confirmed.'}));
    if(linked&&current){const next=removeCatalogueTitle(current,linked);persistMalCollection(current,next.entries,next.links,next.extra);}
    setDetails({...details,manga:{...details.manga,inLibrary}});
  })}>{details.manga.inLibrary?<Trans id="Remove from library">Remove from library</Trans>:<Trans id="Add to library">Add to library</Trans>}</button>;

  const libraryHero=visible&&!details&&!previewManga&&!importedEntry&&!reader&&tab==='library';
  const readingHeader=<header className="tsugi-reading-header">
        <div><p className="yomi-eyebrow"><Trans id="Your reading space">Your reading space</Trans></p><h1 tabIndex={-1}>{details || previewManga || importedEntry ? t({ id: "Series", message: "Series" }) : tabs.find(item => item.id === tab)?.label ?? (tab === 'settings' ? t({ id: "Settings", message: "Settings" }) : browseTab === 'search' ? t({ id: "Global search", message: "Global search" }) : browseTab === 'extensions' ? t({ id: "Extensions", message: "Extensions" }) : browseTab === 'feed' ? t({ id: "Feed", message: "Feed" }) : t({ id: "Browse", message: "Browse" }))}</h1>
          {!details && tab === 'settings' && settingsPage === null && <p className="yomi-settings-summary"><Trans id="Set up your sources, reading layout and connected trackers.">Set up your sources, reading layout and connected trackers.</Trans></p>}
          {!details && !importedEntry && tab === 'library' && (library || collectionItems.length>0) && <p className="tsugi-library-summary"><Trans id="Saved titles">Saved titles</Trans> <strong data-count-badge="compact">{collectionItems.length}</strong><span aria-hidden="true"> · </span><Trans id="Unread chapters">Unread chapters</Trans> <strong data-count-badge="compact">{allLibrary.reduce((sum, manga) => sum + (manga.unreadCount || 0), 0)}</strong></p>}
        </div>
        {tab === 'settings' ? settingsPage === null && <form className="tsugi-manga-global-search" data-tsugi-search="bar" onSubmit={(event) => {
          event.preventDefault();
          const query = settingsQuery.trim();
          if (!query || busy || transferBusy) return;
          if (matchesTransferSettings(query)) openSettings('transfer');
          else openSettings('reader', query);
        }}>
          <label data-tsugi-search-entry>
            <FiSearch aria-hidden />
            <input type="text" role="searchbox" value={settingsQuery} onChange={(event) => setSettingsQuery(event.target.value)} maxLength={120} disabled={busy || transferBusy} placeholder={t({ id: 'Search reader settings', message: 'Search reader settings' })} aria-label={t({ id: 'Search reader settings', message: 'Search reader settings' })} />
          </label>
          <SearchAction disabled={busy || transferBusy || !settingsQuery.trim()} label={t({ id: 'Search', message: 'Search' })} />
        </form> : !(tab === 'browse' && browseTab === 'search' && !details && !previewManga) && (libraryHero&&!librarySearchOpen ?
          <button type="button" ref={librarySearchButton} className="tsugi-watch-search-trigger tsugi-reading-hero-search-trigger" aria-expanded={false} disabled={busy} onClick={()=>showLibrarySearch(true)}>
            <FiSearch aria-hidden/><span><Trans id="Search all installed sources">Search all installed sources</Trans></span>
          </button> :
          <form className="tsugi-manga-global-search" data-tsugi-search="bar"
            onKeyDown={event=>{if(libraryHero&&event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();showLibrarySearch(false);}}}
            onSubmit={(event) => { event.preventDefault(); if (!globalQuery.trim() || busy) return; setLibrarySearchOpen(false); setDetails(null); setImportedTitleKey(null); setTab('browse'); setBrowseTab('search'); void searchAll(); }}>
            <label data-tsugi-search-entry>
              <FiSearch aria-hidden />
              <input ref={libraryHero?librarySearchField:undefined} value={globalQuery} onChange={(event) => setGlobalQuery(event.target.value)} maxLength={200} placeholder={t({ id: "Search all installed sources", message: "Search all installed sources" })} aria-label={t({ id: "Global manga search", message: "Global manga search" })} />
            </label>
            <SearchAction disabled={busy || !globalQuery.trim()} label={t({ id: "Search", message: "Search" })} />
            {libraryHero&&<button type="button" className="tsugi-reading-hero-search-close" aria-label={t({id:'Close search',message:'Close search'})} onClick={()=>showLibrarySearch(false)}><FiX aria-hidden/></button>}
          </form>)}
      </header>;
  return <main onLoadCapture={captureWorkspaceLight} data-page="read" data-read-view={details || previewManga || importedEntry ? 'series' : tab === 'browse' ? browseTab : tab} className="tsugi-read-root tsugi-read-workspace yomi-workspace">
    <TsugiRail area="read" disabled={busy || transferBusy} workspaceSettings={{ label: t({ id: 'Open Reader settings', message: 'Open Reader settings' }), open: () => switchTab('settings') }} className="tsugi-reading-rail" mediaClassName="tsugi-read-media-header" utilities={<nav className="tsugi-rail-local" aria-label={t({ id: "Reading tools", message: "Reading tools" })}><button title={t({ id: "Import local comic", message: "Import local comic" })} aria-label={t({ id: "Import local comic", message: "Import local comic" })} disabled={busy || transferBusy} onClick={() => { setVaultImportId(undefined); setLocalImportOpen(true); void localImport.controller.begin(); }}><WatchIcon name="Plus"/><span><Trans id="Import local comic">Import local comic</Trans></span></button><button title={t({ id: "Settings", message: "Settings" })} aria-current={tab === 'settings' ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => switchTab('settings')}><WatchIcon name="SlidersHorizontal" data-settings-scope="workspace"/><span><Trans id="Settings">Settings</Trans></span></button></nav>}>
      <nav className="tsugi-rail-local" aria-label={t({ id: "Reading sections", message: "Reading sections" })}>
        <button type="button" data-rail-primary="search" aria-keyshortcuts="Control+k Meta+k" aria-label={t({ id: "Global search", message: "Global search" })} title={t({ id: "Global search", message: "Global search" })} aria-current={tab === 'browse' && browseTab === 'search' ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => { switchBrowse('search'); requestAnimationFrame(() => railSearchInput.current?.focus()); }}><WatchIcon name="Search"/><span><Trans id="Search">Search</Trans></span><kbd aria-hidden="true"><Trans id="Ctrl K">Ctrl K</Trans></kbd></button>
        {(desktopArea?.openBooks||desktopArea?.openLightNovels)&&<span className="tsugi-rail-label"><Trans id="Read">Read</Trans></span>}
        {desktopArea?.openLightNovels&&<button type="button" disabled={busy || transferBusy} onClick={desktopArea.openLightNovels} title={t({id:"Light Novels",message:"Light Novels"})}><WatchIcon name="Novel"/><span><Trans id="Light Novels">Light Novels</Trans></span></button>}
        {desktopArea?.openBooks && <><button type="button" disabled={busy || transferBusy} onClick={desktopArea.openBooks} aria-label={t({ id: "Books", message: "Books" })} title={t({ id: "Books", message: "Books" })}><WatchIcon name="BookOpen"/><span><Trans id="Books">Books</Trans></span></button></>}
        {desktopArea?.openStories && <button type="button" disabled={busy || transferBusy} onClick={desktopArea.openStories} title={t({ id: "AI Slop Stories", message: "AI Slop Stories" })}><WatchIcon name="Stories"/><span><Trans id="AI Slop Stories">AI Slop Stories</Trans></span></button>}
        <span className="tsugi-rail-label"><Trans id="Collection">Collection</Trans></span>
        {tabs.map(({ id, label }) => <button key={id} className={id === 'updates' ? 'tsugi-reading-rail-updates' : undefined} aria-label={label} aria-describedby={id === 'updates' && unreadUpdates > 0 ? 'tsugi-reading-unread-description' : undefined} title={label} aria-current={tab === id ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => switchTab(id)}><WatchIcon name={readerIcons[id]}/><span>{label}</span>{id === 'updates' && unreadUpdates > 0 && <><span className="tsugi-reading-unread-dot" aria-hidden="true" /><span id="tsugi-reading-unread-description" className="sr-only"><Trans id="New unread chapters">New unread chapters</Trans> {unreadUpdates}</span></>}</button>)}
        
        <span className="tsugi-rail-label"><Trans id="Discover">Discover</Trans></span>
        <button title={t({ id: "Browse", message: "Browse" })} aria-current={tab === 'browse' && (browseTab === 'sources' || browseTab === 'redo') ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => switchBrowse('sources')}><WatchIcon name="Compass"/><span><Trans id="Browse">Browse</Trans></span></button>
        <button title={t({ id: "Feed", message: "Feed" })} aria-current={tab === 'browse' && browseTab === 'feed' ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => switchBrowse('feed')}><WatchIcon name="Feed"/><span><Trans id="Feed">Feed</Trans></span></button>
        <button title={t({ id: "Extensions", message: "Extensions" })} aria-current={tab === 'browse' && browseTab === 'extensions' ? 'page' : undefined} disabled={busy || transferBusy} onClick={() => switchBrowse('extensions')}><WatchIcon name="Grid"/><span><Trans id="Extensions">Extensions</Trans></span></button>
      </nav>
    </TsugiRail>
    <div className="tsugi-reading-content" ref={content}>
      {!libraryHero&&readingHeader}
    {(libraryHero || (visible&&!details&&!previewManga&&!importedEntry&&!reader&&tab==='browse'&&browseTab==='sources')) && <LandscapeSpotlight
      readingHeader={libraryHero?{area:'library',content:readingHeader}:undefined}
      designArea="read" localArtwork={tab === 'browse' ? '/design/shared/hero-neon.webp' : '/design/yomi/hero-torii.webp'}
      title={featured?.title || (tab === 'browse' ? t({ id: 'Find your next story.', message: 'Find your next story.' }) : t({ id: 'A world between pages.', message: 'A world between pages.' }))}
      eyebrow={featured ? t({ id: 'Continue reading', message: 'Continue reading' }) : t({ id: 'Reading room', message: 'Reading room' })}
      description={featured?.lastReadChapter?.name || t({ id: 'Find your next story or return to your collection.', message: 'Find your next story or return to your collection.' })}
      actionLabel={featured ? t({ id: 'Resume reading', message: 'Resume reading' }) : tab === 'browse' ? t({ id: 'Search manga', message: 'Search manga' }) : t({ id: 'Explore sources', message: 'Explore sources' })}
      featuredKey={featured ? String(featured.id) : undefined}
      featuredPresentation={featured ? <SeriesArtwork key={String(featured.id)} manga={featured} imported={catalogueEntry(featured)} featured visible={visible} fallbackEnabled={visible && coverFallback} /> : undefined}
      onNextFeatured={featured && continuing.length>1 ? ()=>setSpotlightChoice({anchor:spotlightAnchor,id:String(continuing[(continuing.indexOf(featured)+1)%continuing.length].id)}) : undefined}
      onAction={() => { if (featured) void run(() => resumeManga(featured)); else switchBrowse(tab === 'library' ? 'sources' : 'search'); }} disabled={busy} />}
    {!details && (tab === 'history' || tab === 'updates') && <YomiBanner eyebrow={tab === 'history' ? t({ id: 'The path so far', message: 'The path so far' }) : t({ id: 'Back on the shelf', message: 'Back on the shelf' })} title={tab === 'history' ? t({ id: 'Your reading journal.', message: 'Your reading journal.' }) : t({ id: 'One chapter becomes another.', message: 'One chapter becomes another.' })} description={tab === 'history' ? t({ id: 'Return to the exact chapter you opened.', message: 'Return to the exact chapter you opened.' }) : t({ id: 'Newly discovered unread chapters from your library.', message: 'Newly discovered unread chapters from your library.' })} />}
    {!details && tab === 'categories' && <YomiBanner eyebrow={t({ id: 'Collected by you', message: 'Collected by you' })} title={t({ id: 'A home for every story.', message: 'A home for every story.' })} description={t({ id: 'Create shelves for the stories you want to keep together.', message: 'Create shelves for the stories you want to keep together.' })} artwork="/design/shared/hero-train.webp" />}
    {!details && tab === 'downloads' && <YomiBanner eyebrow={t({ id: 'Stories to take with you', message: 'Stories to take with you' })} title={t({ id: 'Ready for the next chapter.', message: 'Ready for the next chapter.' })} description={t({ id: 'Manage your chapter queue and check the latest download status.', message: 'Manage your chapter queue and check the latest download status.' })} artwork="/design/shared/hero-train.webp" />}
    {busy && <p className="mb-4 text-sm text-[--tsugi-muted]" role="status"><Trans id="Working…">Working…</Trans></p>}
    {error && <div role="alert" className="tsugi-read-error mb-4">{error}</div>}
    {importedEntry ? <ImportedMangaDetail key={importedEntry.key} entry={importedEntry} collection={malCollection} categories={categories} onShelves={async names=>{saveImportedShelves(importedTitleKeys(importedEntry),names);}} visible={visible} busy={busy} run={run} onBack={closeImportedManga} onRemove={()=>removeImportedManga(importedEntry)} onOpen={async manga=>{await loadLibrary();await showManga(manga,true);}} openExtensions={()=>switchBrowse('extensions')}/> : previewManga ? <section aria-label={t({id:"Opening manga",message:"Opening manga"})}>
      <DetailBackButton className="mb-6" label={t({id:"Back",message:"Back"})} onClick={()=>{clearPreview();setError('');}}/>
      <div className="tsugi-manga-detail yomi-series-hero">
        <MangaCover manga={previewManga} imported={catalogueEntry(previewManga)} visible={visible}/>
        <div className="min-w-0">
          <BrushHeading as="h2" className="text-3xl font-semibold tracking-tight">{previewManga.title}</BrushHeading>
          {previewLoading?<p role="status"><Trans id="Loading title and chapters. You can leave this view while the Reader finishes its current request.">Loading title and chapters. You can leave this view while the Reader finishes its current request.</Trans></p>:<button type="button" className="tsugi-read-action" onClick={()=>openSearchResult(previewManga)}><Trans id="Retry opening title">Retry opening title</Trans></button>}
        </div>
      </div>
    </section> : details ? <section>
      <DetailBackButton className="mb-6" label={t({id:"Back",message:"Back"})} disabled={busy} onClick={() => { setDetails(null); setError(''); if (tab === 'library') void run(loadLibrary); else if (tab === 'history') void run(loadHistory); else if (tab === 'updates') void run(loadUpdates); content.current?.scrollTo(0, 0); }}/>
      {details.refreshWarning && <div className="tsugi-read-error mb-4 flex flex-wrap items-center justify-between gap-3" role="status" data-ui="reader-refresh-warning">
        <div><p>{details.refreshWarning}</p><p className="text-xs"><Trans id="Showing saved title details. The issue list may be incomplete.">Showing saved title details. The issue list may be incomplete.</Trans></p></div>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void run(async () => { await showManga(details.manga); })}><FiRefreshCw aria-hidden/><Trans id="Retry refresh">Retry refresh</Trans></button>
      </div>}
      <div className="tsugi-series-layout reader-manga-edition">
      <aside className="tsugi-manga-detail yomi-series-hero reader-edition-hero">
        <SeriesArtwork key={JSON.stringify([details.manga.id,details.manga.title,details.manga.author,details.manga.artist,details.manga.thumbnailUrl])} manga={details.manga} imported={catalogueEntry(details.manga)} visible={visible} fallbackEnabled={visible && coverFallback}/>
        <div className="min-w-0">
          <BrushHeading as="h2" className="text-3xl font-semibold tracking-tight">{details.manga.title}</BrushHeading>
          {details.manga.author && <p className="mt-2 text-[--tsugi-muted]">{details.manga.author}</p>}
          {details.manga.genre?.length ? <div className="my-3 flex flex-wrap gap-2 text-xs text-[--tsugi-muted]">{details.manga.genre.map((genre) => <span className="tsugi-manga-genre" key={genre}>{genre}</span>)}</div> : null}
          <div className="tsugi-series-actions">
            {details.chapters.length > 0 && <button type="button" {...magneticAction} className="tsugi-read-action tsugi-series-primary" disabled={busy} onClick={() => void run(async () => { const target = readerResumeChapter(details.chapters, details.manga.lastReadChapter?.id); if (target) await openChapter(target, details.manga); })}><FiBookOpen aria-hidden /><span><Trans id="Start or resume reading">Start or resume reading</Trans></span></button>}
            <button type="button" className="tsugi-read-action reader-manga-tracking" aria-expanded={trackingOpen} disabled={busy} onClick={() => setTrackingOpen(!trackingOpen)}><Trans id="Tracking">Tracking</Trans></button>
            {(!details.manga.inLibrary||!detailCoverKeys.length)&&detailLibraryAction}
          </div>
          {details.manga.inLibrary&&<CustomCoverEditor keys={detailCoverKeys} disabled={busy} onRefresh={detailCatalogue?()=>refreshCatalogueJacket(detailCatalogue):undefined} trailingAction={detailLibraryAction}/>}
        </div>
      </aside>
      <div className="yomi-series-body">
      <div className="tsugi-series-chapters">
      {trackingOpen && <MangaTracking key={details.manga.id} mangaId={Number(details.manga.id)} title={details.manga.title} importedTrackerIds={reviewedImportedTrackerIds(details.manga, catalogueEntry(details.manga))} busy={busy} run={run} openAccounts={() => openSettings('trackers')} />}
      <div className="tsugi-reading-list-header"><h3 className="reader-chapter-heading"><Trans id="Chapters">Chapters</Trans> <span data-count-badge="heading" className="reader-chapter-count">{chapterRows.length}</span></h3><div className="tsugi-reading-filters"><label className="tsugi-reading-global reader-manga-chapter-search" data-tsugi-search="compact"><FiSearch aria-hidden/><input data-reader-chapter-filter="" value={chapterFilter} onChange={(event) => setChapterFilter(event.target.value)} placeholder={t({ id: "Find a chapter", message: "Find a chapter" })} aria-label={t({ id: "Find a chapter", message: "Find a chapter" })} /></label><select className="tsugi-read-input" aria-label={t({ id: "Chapter status", message: "Chapter status" })} value={chapterState} onChange={(event) => setChapterState(event.target.value as typeof chapterState)}><option value="all"><Trans id="All chapters">All chapters</Trans></option><option value="unread"><Trans id="Unread">Unread</Trans></option><option value="read"><Trans id="Read">Read</Trans></option><option value="bookmarked"><Trans id="Bookmarked">Bookmarked</Trans></option></select><button className="tsugi-read-action" onClick={() => setChapterOrder(chapterOrder === 'asc' ? 'desc' : 'asc')}>{chapterOrder === 'asc' ? t({ id: "Oldest first", message: "Oldest first" }) : t({ id: "Newest first", message: "Newest first" })}</button></div></div>
      {!details.chapters.length && <p><Trans id="No chapters found.">No chapters found.</Trans></p>}
      {!chapterRows.length && details.chapters.length > 0 && <p className="py-6 text-[--tsugi-muted]"><Trans id="No chapters match your filters.">No chapters match your filters.</Trans></p>}
      {!!details.chapters.length && <div className="reader-chapter-download-tools"><button className="tsugi-read-action" disabled={busy || downloads.snapshot.busy} onClick={() => void run(() => refreshChapterDownloads(Number(details.manga.id)))}><FiRefreshCw aria-hidden /><Trans id="Refresh download status">Refresh download status</Trans></button><button className="tsugi-read-action" disabled={busy || downloads.snapshot.busy} onClick={() => switchTab('downloads')}><BrushDownload aria-hidden /><Trans id="View Downloads">View Downloads</Trans></button></div>}
      {(downloadSelectionAttempted || downloads.snapshot.notice === 'uncertain') && <div className="my-3"><DownloadFeedback snapshot={downloads.snapshot} /></div>}
      {!!chapterRows.length && <div className="tsugi-chapter-selection">
        <label><span className="reader-chapter-check-hit"><input type="checkbox"
          ref={node=>{if(node)node.indeterminate=selectedVisibleChapterCount>0&&selectedVisibleChapterCount<visibleChapters.length;}}
          checked={selectedVisibleChapterCount===visibleChapters.length} disabled={busy || visibleChapters.length>2000}
          onChange={event=>setSelectedChapters(event.target.checked?visibleChapters.map(chapter=>chapter.id):[])} /></span><Trans id="Select visible chapters">Select visible chapters</Trans></label>
        {!!selectedChapters.length && <><span>{selectedChapters.length} <Trans id="selected">selected</Trans></span>{details.manga.sourceId!=='0'&&<button className="tsugi-read-action" disabled={busy || downloads.snapshot.busy || (downloads.snapshot.notice === 'uncertain' && downloads.snapshot.error) || mangaSelectedDownloadCount > MAX_DOWNLOAD_SELECTION || !mangaSelectedDownloadCount} onClick={() => void downloadSelected()}><BrushDownload aria-hidden /><Trans id="Download selected">Download selected</Trans></button>}<button className="tsugi-read-action" disabled={busy} onClick={() => void run(() => changeChapters(selectedChapters, { read: true }))}><Trans id="Mark read">Mark read</Trans></button><button className="tsugi-read-action" disabled={busy} onClick={() => void run(() => changeChapters(selectedChapters, { read: false }))}><Trans id="Mark unread">Mark unread</Trans></button><button className="tsugi-read-action" disabled={busy} onClick={() => void run(() => changeChapters(selectedChapters, { bookmarked: true }))}><Trans id="Bookmark">Bookmark</Trans></button><button className="tsugi-read-action" onClick={() => setSelectedChapters([])}><Trans id="Clear selection">Clear selection</Trans></button></>}
        {mangaSelectedDownloadCount > MAX_DOWNLOAD_SELECTION && <span className="text-sm text-[--tsugi-muted]"><Trans id="Select at most 100 chapters to download at once.">Select at most 100 chapters to download at once.</Trans></span>}
        {details.chapters.some(chapter => selectedChapters.includes(chapter.id) && chapter.isDownloaded === true) && <span className="text-sm text-[--tsugi-muted]"><Trans id="Already downloaded chapters are skipped.">Already downloaded chapters are skipped.</Trans></span>}
        {selectedChapters.some(id=>knownMangaDownloadQueue.has(id))&&<span className="text-sm text-[--tsugi-muted]"><Trans id="Chapters already in Downloads are skipped.">Chapters already in Downloads are skipped.</Trans></span>}
        {details.chapters.some(chapter=>selectedChapters.includes(chapter.id)&&mangaDownloadLocked(chapter))&&<span className="text-sm text-[--tsugi-muted]"><Trans id="Locked chapters are skipped.">Locked chapters are skipped.</Trans></span>}
      </div>}
      {chapterRows.map((group) => {
        const first = group[0];
        const chapterRow = (chapter: Chapter) => <div className="tsugi-chapter-list-item" key={chapter.id} data-read-state={chapter.isRead ? 'read' : chapter.lastPageRead > 0 ? 'resume' : 'unread'}>
          <label className="reader-chapter-check-hit"><input type="checkbox" checked={selectedChapterIds.has(chapter.id)} disabled={busy}
            aria-label={t({ id: "Select chapter", message: "Select chapter" }) + ' ' + chapter.name}
            onChange={event=>setSelectedChapters(ids=>event.target.checked?[...ids,chapter.id]:ids.filter(id=>id!==chapter.id))} /></label>
          <button data-reader-chapter-id={chapter.id} className="tsugi-read-row tsugi-chapter-row" disabled={busy} onClick={() => void run(() => openChapter(chapter, details.manga))}><span className="reader-chapter-main">{Number.isFinite(chapter.chapterNumber)&&<span className="reader-chapter-number" aria-hidden="true">{String(chapter.chapterNumber).padStart(2,'0')}</span>}<span><span className="block font-medium">{chapter.name}</span><span className="text-xs text-[--tsugi-muted]">{chapter.scanlator || (group.length > 1 ? t({ id: "Unknown translation group", message: "Unknown translation group" }) : '')}</span></span></span><span className="manga-chapter-status text-right text-xs text-[--tsugi-muted]">{chapter.isDownloaded === true && <span className="block" data-chapter-downloaded={chapter.id}><Trans id="Downloaded">Downloaded</Trans></span>}{chapter.isRead ? t({ id: "Read", message: "Read" }) : chapter.lastPageRead > 0 ? t({ id: "Resume", message: "Resume" }) : t({ id: "Unread", message: "Unread" })}</span></button>
          <button className="tsugi-reader-icon" disabled={busy} aria-pressed={!!chapter.isBookmarked} aria-label={chapter.isBookmarked ? t({ id: "Remove bookmark", message: "Remove bookmark" }) : t({ id: "Bookmark chapter", message: "Bookmark chapter" })} onClick={() => void run(() => changeChapters([chapter.id], { bookmarked: !chapter.isBookmarked }))}><FiBookmark aria-hidden /></button>
          {details.manga.sourceId!=='0'&&<button type="button" className="tsugi-reader-icon" disabled={busy || downloads.snapshot.busy || chapter.isDownloaded === true || mangaDownloadLocked(chapter) || knownMangaDownloadQueue.has(chapter.id) || (downloads.snapshot.notice === 'uncertain' && !!downloads.snapshot.error)} aria-label={t({ id: "Download chapter", message: "Download chapter" }) + ' ' + chapter.name} onClick={() => void downloadSelected([chapter.id], false)}><BrushDownload aria-hidden /></button>}
        </div>;
        return group.length === 1 ? chapterRow(first) : <details key={first.id} className="tsugi-chapter-versions"><summary><span className="font-medium">{first.name}</span><span className="text-xs text-[--tsugi-muted]">{group.length} <Trans id="versions">versions</Trans></span></summary><div className="manga-version-rows">{group.map(chapterRow)}</div></details>;
      })}
      </div>
      <aside className="yomi-series-summary">
        <h3><Trans id="About this story">About this story</Trans></h3>
        {detailSynopsis ? <div className="yomi-series-synopsis">
          <p className="whitespace-pre-wrap">{expandedSynopsis || detailSynopsis.length<=650 ? detailSynopsis : detailSynopsis.slice(0,650)+'…'}</p>
          {detailSynopsis.length > 650 && <button className="tsugi-library-action mt-2" onClick={() => setExpandedSynopsis(!expandedSynopsis)}>{expandedSynopsis ? t({ id: "Show less", message: "Show less" }) : t({ id: "Read more", message: "Read more" })}</button>}
        </div> : <p className="text-sm text-[--tsugi-muted]"><Trans id="No synopsis is available from this source.">No synopsis is available from this source.</Trans></p>}
        <dl className="yomi-facts"><div><dt><Trans id="Chapters">Chapters</Trans></dt><dd>{chapterGroups(details.chapters).length}</dd></div><div><dt><Trans id="Read">Read</Trans></dt><dd>{chapterGroups(details.chapters).filter(group => group.some(chapter => chapter.isRead)).length}</dd></div>{details.manga.artist && <div><dt><Trans id="Artist">Artist</Trans></dt><dd>{details.manga.artist}</dd></div>}</dl>
      </aside>
      </div>
      </div>
    </section> : tab === 'downloads' ? <ReaderDownloads downloads={downloads} disabled={busy} /> : tab === 'settings' ? (
      <section className="tsugi-read-settings tsugi-settings-surface tsugi-hub-settings">
        {settingsReturn && <button type="button" disabled={busy || transferBusy} className="tsugi-read-action mb-4" onClick={returnFromSettings}><FiArrowLeft aria-hidden/><Trans id="Return to previous view">Return to previous view</Trans></button>}
        {settingsPage !== null && <nav className="yomi-settings-nav" data-selection-glide="border" aria-label={t({ id: "Reader settings sections", message: "Reader settings sections" })}>
          <label className="yomi-settings-compact">
            <span><Trans id="Settings section">Settings section</Trans></span>
            <select className="tsugi-menu-select" value={settingsPage} disabled={busy || transferBusy} onChange={event => {
              const next = settingsSections.find(section => section.id === event.target.value);
              if (next) openSettings(next.id);
              else if (event.target.value === 'overview') {
                openSettings(null);
                requestAnimationFrame(() => content.current?.querySelector<HTMLElement>('.tsugi-reading-header h1')?.focus({preventScroll:true}));
              }
            }}>
              <option value="overview"><Trans id="Overview">Overview</Trans></option>
              {settingsSections.map(({ id, label }) => <option key={id} value={id}>{label}</option>)}
            </select>
          </label>
          <button type="button" disabled={busy || transferBusy} onClick={() => openSettings(null)}><Trans id="Overview">Overview</Trans></button>
          {settingsSections.map(({ id, label }) => <button key={id} type="button" disabled={busy || transferBusy} aria-current={settingsPage === id ? 'page' : undefined} onClick={() => openSettings(id)}>{label}</button>)}
          <SelectionGlide kind="border" selection={settingsPage} keyboard/>
        </nav>}
        {settingsPage === null ? <div className="tsugi-reading-settings-index">{settingRow(t({ id: "Extension repositories", message: "Extension repositories" }), t({ id: "Add or remove trusted extension stores.", message: "Add or remove trusted extension stores." }), 'repositories')}{settingRow(t({ id: "Reader", message: "Reader" }), t({ id: "Set the default reading layout, appearance and controls.", message: "Set the default reading layout, appearance and controls." }), 'reader')}{settingRow(t({ id: "Trackers", message: "Trackers" }), t({ id: "See tracking services available in the reading engine.", message: "See tracking services available in the reading engine." }), 'trackers')}{settingRow(t({ id: 'Import & export', message: 'Import & export' }), t({ id: 'Reader transfer settings description', message: 'Import manga lists and backups, or export your reading collection.' }), 'transfer')}</div>
          : settingsPage === 'transfer' ? <ReaderTransferSettings target={transferTarget} onTarget={setTransferTarget} busy={busy || transferBusy} onBusyChange={setTransferBusy} run={run} onLocal={openLocalComicImport} onBatch={()=>switchTab('batch')} onMalShelf={openMalShelf} onAniListShelf={()=>{setCategoryFilter(0);setLibraryView('anilist');switchTab('library');}} onFullBackup={desktopArea?.openSettings} />
          : settingsPage === 'trackers' ? <section className="tsugi-reading-settings-index">
              <h2 className="text-xl font-semibold"><Trans id="Trackers">Trackers</Trans></h2>
              <p className="text-sm text-[--tsugi-muted]"><Trans id="Connect MyAnimeList or AniList in your browser. Link individual manga from their detail pages. Other providers are listed but not yet enabled for login.">Connect MyAnimeList or AniList in your browser. Link individual manga from their detail pages. Other providers are listed but not yet enabled for login.</Trans></p>
              {trackers?.nodes.map((tracker) => <div key={tracker.id} className="tsugi-read-row"><span><strong className="flex items-center gap-2"><ProviderMark provider={tracker.name}/>{tracker.name}</strong><small className="text-[--tsugi-muted]">{tracker.isLoggedIn ? t({ id: "Connected in reading engine", message: "Connected in reading engine" }) : t({ id: "Not connected", message: "Not connected" })}</small></span>{[1, 2].includes(tracker.id) ? <button className="tsugi-read-action" disabled={busy} onClick={() => void run(async () => { await readRequest({ kind: tracker.isLoggedIn ? 'tracker-logout' : 'tracker-login', id: tracker.id }); setTrackers(await readRequest<Nodes<Tracker>>({ kind: 'trackers' })); })}>{tracker.isLoggedIn ? t({ id: "Disconnect", message: "Disconnect" }) : t({ id: "Connect", message: "Connect" })}</button> : <small className="text-[--tsugi-muted]"><Trans id="Login not enabled yet">Login not enabled yet</Trans></small>}</div>)}
              {busy && <p className="text-sm text-[--tsugi-muted]" role="status"><Trans id="If connecting an account, complete authorization in your browser and return to Tsugi.">If connecting an account, complete authorization in your browser and return to Tsugi.</Trans></p>}
              <button className="tsugi-read-action self-start" disabled={busy} onClick={() => openSettings('trackers')}><Trans id="Refresh trackers">Refresh trackers</Trans></button>
              <AutomaticTrackerAccounts busy={busy} run={run} />
            </section>
          : settingsPage === 'reader' ? <><ReaderSettings value={readerPreferences} initialQuery={settingsQuery} onChange={(value) => { setReaderPreferences(value); saveReaderPreferences(value); }} /><div className="tsugi-reader-settings-content mt-8 border-t border-[--tsugi-line] pt-6"><h3 className="text-lg font-semibold"><Trans id="Library artwork">Library artwork</Trans></h3><label className="tsugi-reader-setting-toggle"><span><strong><Trans id="Find missing library covers">Find missing library covers</Trans></strong><small><Trans id="Search MangaBaka and MyAnimeList for saved titles with missing or broken covers.">Search MangaBaka and MyAnimeList for saved titles with missing or broken covers.</Trans></small></span><input className="tsugi-settings-switch" type="checkbox" checked={coverFallback} onChange={event => { saveCoverFallback(event.target.checked); setCoverFallback(event.target.checked); }} /></label></div></>
          : <div className="yomi-repository-settings" data-ui="reader-repositories" data-kotatsu={!!redo.capability?.inventory}>
            <header>
              <h2 ref={repositoriesHeading} tabIndex={-1} data-focus="own" className="text-xl font-semibold"><Trans id="Extension repositories">Extension repositories</Trans></h2>
              <p><Trans id="Wotaku repository discovery">Find repositories in the <a href="https://wotaku.wiki/ext/" className="text-[--tsugi-accent]" target="_blank" rel="noopener noreferrer">Wotaku directory</a>. TSUGI checks for updates directly with the repositories you add.</Trans></p>
            </header>
            <div className="yomi-repository-families">
              <section className="yomi-repository-family">
                <header>
                  <h3 className="yomi-repository-family-title">
                    <img src="/reader-marks/mihon.png" alt="" width="24" height="24"/>
                    <img src="/reader-marks/komikku.png" alt="" width="24" height="24"/>
                    <Trans id="Mihon and compatible apps">Mihon and compatible apps</Trans>
                  </h3>
                  <p className="yomi-repository-trust"><Trans id="Paste the HTTPS extension repository index URL you use with Mihon, Komikku or another compatible Tachiyomi fork. Adding a repository lists its extensions; install the ones you want from Extensions.">Paste the HTTPS extension repository index URL you use with Mihon, Komikku or another compatible Tachiyomi fork. Adding a repository lists its extensions; install the ones you want from Extensions.</Trans></p>
                </header>
                <div className="yomi-repository-family-body">
                <form className="yomi-repository-form" onSubmit={(event) => {
                  event.preventDefault();
                  void run(async () => {
                    await readRequest({ kind: 'add-store', index: repository.trim() });
                    setRepository('');
                    await loadStores();
                    await readRequest({ kind: 'refresh-extensions' });
                  });
                }}>
                  <label className="yomi-repository-field">
                    <span><Trans id="Repository index URL">Repository index URL</Trans></span>
                    <input className="tsugi-read-input" type="url" required value={repository} onChange={(event) => setRepository(event.target.value)} placeholder={t({ id: "HTTPS repository index URL", message: "HTTPS repository index URL" })} aria-label={t({ id: "Repository index URL", message: "Repository index URL" })} />
                  </label>
                  <button className="tsugi-read-action" disabled={busy || !repository.trim()}><Trans id="Add repository">Add repository</Trans></button>
                </form>
                {!stores.length && !busy && <p className="yomi-repository-empty"><Trans id="No repositories added yet.">No repositories added yet.</Trans></p>}
                {!!stores.length && <ul className="yomi-repository-list" aria-label={t({ id: "Extension repositories", message: "Extension repositories" })}>
                  {stores.map((store) => <li className="yomi-repository-row" key={store.indexUrl}>
                    <div className="yomi-repository-identity"><strong>{store.name}</strong><span>{store.indexUrl}</span></div>
                    <button className="tsugi-read-action" disabled={busy} onClick={() => void run(async () => { await readRequest({ kind: 'remove-store', index: store.indexUrl }); if (storeFilter === store.indexUrl) setStoreFilter(''); await loadStores(); await readRequest({ kind: 'refresh-extensions' }); })}><Trans id="Remove">Remove</Trans></button>
                  </li>)}
                </ul>}
                <p className="yomi-repository-trust"><Trans id="Only install extensions from publishers you trust. Extensions run with your Windows account permissions; their signatures are not independently verified.">Only install extensions from publishers you trust. Extensions run with your Windows account permissions; their signatures are not independently verified.</Trans></p>
                </div>
              </section>
              {redo.capability?.inventory && <section className="yomi-repository-family">
                <header><h3 className="yomi-repository-family-title">
                  <img src="/reader-marks/kotatsu.png" alt="" width="24" height="24"/>
                  <Trans id="Kotatsu repositories">Kotatsu repositories</Trans>
                </h3>
                <p className="yomi-repository-trust"><Trans id="Paste a Kotatsu JSON directory URL. Sources with matching parsers appear under Browse. Removing a directory keeps your library and reading progress.">Paste a Kotatsu JSON directory URL. Sources with matching parsers appear under Browse. Removing a directory keeps your library and reading progress.</Trans></p></header>
                <RedoRepositoryPane workspace={redo} manage/>
              </section>}
            </div>
            <button className="tsugi-read-action" disabled={busy} onClick={() => switchTab('browse')}><Trans id="Return to Browse">Return to Browse</Trans></button>
          </div>}
      </section>
    ) : tab === 'migrate' ? <MigrationWorkspace initialTitle={migrationTarget??undefined} library={allLibrary} sources={sources} busy={busy} run={run} reload={loadLibrary} />
    : tab === 'batch' ? <BatchAddWorkspace library={allLibrary} sources={sources} busy={busy} run={run} reload={loadLibrary} />
    : tab === 'history' || tab === 'updates' ? (
      <section className="tsugi-reading-activity">
        <div className="tsugi-reading-list-header">
          <div><h2 className="text-xl font-semibold">{tab === 'history' ? <Trans id="Recently read chapters">Recently read chapters</Trans> : <Trans id="New chapters">New chapters</Trans>}</h2>
          <p className="mt-1 text-sm text-[--tsugi-muted]">{tab === 'history' ? <Trans id="Return to the exact chapter you opened.">Return to the exact chapter you opened.</Trans> : <Trans id="Only newly discovered unread chapters from previously observed library titles. Initial catalogues and restored chapters are not updates.">Only newly discovered unread chapters from previously observed library titles. Initial catalogues and restored chapters are not updates.</Trans>}</p></div>
          <div className="flex flex-wrap gap-2">
            {tab === 'updates' && <button className="tsugi-read-action" disabled={busy || updateStatus?.jobsInfo.isRunning} onClick={() => void run(async () => {
              const status = await readRequest<UpdateStatus>({ kind: 'start-library-update' });
              setUpdateStatus(status);
              if (!status.jobsInfo.isRunning) setUpdates(await readRequest<Nodes<Activity>>({ kind: 'updates' }));
            })}><FiRefreshCw aria-hidden /><Trans id="Check for chapters">Check for chapters</Trans></button>}
            <button className="tsugi-read-action" disabled={busy} onClick={() => void run(tab === 'history' ? loadHistory : loadUpdates)}><Trans id="Refresh feed">Refresh feed</Trans></button>
          </div>
        </div>
        {tab === 'updates' && updateStatus && <div className="tsugi-reader-update-status" role="status">
          <span>{updateStatus.jobsInfo.isRunning ? <Trans id="Checking library">Checking library</Trans> : <Trans id="Library update idle">Library update idle</Trans>}</span>
          {updateStatus.jobsInfo.totalJobs > 0 && <><progress max={updateStatus.jobsInfo.totalJobs} value={updateStatus.jobsInfo.finishedJobs} aria-label={t({ id: "Library update progress", message: "Library update progress" })} /><span>{updateStatus.jobsInfo.finishedJobs}/{updateStatus.jobsInfo.totalJobs}</span></>}
          {updateStatus.jobsInfo.skippedMangasCount > 0 && <small>{updateStatus.jobsInfo.skippedMangasCount} <Trans id="titles skipped by update preferences">titles skipped by update preferences</Trans></small>}
        </div>}
        {(tab === 'history' ? history : updates)?.nodes.map(entry => <button key={entry.id} type="button" className="tsugi-read-row tsugi-reader-activity-row" disabled={busy} onClick={() => void run(() => openActivity(entry))}>
          <MangaCover manga={entry.manga} imported={catalogueEntry(entry.manga)} visible={visible} fallbackEnabled={visible && coverFallback} />
          <span className="min-w-0 grow yomi-activity-copy"><strong className="block truncate">{entry.manga.title}</strong><small className="block text-[--tsugi-muted]">{entry.name}{tab === 'history' && entry.pageCount > 0 ? ' · ' + Math.min(entry.lastPageRead + 1, entry.pageCount) + '/' + entry.pageCount : ''}</small>{tab === 'history' && entry.pageCount > 0 && <progress max={entry.pageCount} value={entry.isRead ? entry.pageCount : Math.min(entry.lastPageRead + 1, entry.pageCount)} aria-label={t({ id: "Chapter progress", message: "Chapter progress" })} />}</span>
          <small className="text-[--tsugi-muted] yomi-activity-date">{activityDate(tab === 'history' ? entry.lastReadAt : entry.fetchedAt)}</small>
          <span className="yomi-row-action">{tab === 'history' ? <Trans id="Resume">Resume</Trans> : <Trans id="Read">Read</Trans>}<FiChevronRight aria-hidden /></span>
        </button>)}
        {!busy && (tab === 'history' ? history : updates)?.nodes.length === 0 && <div className="tsugi-reading-empty">{tab === 'history' ? <FiClock aria-hidden /> : <FiBell aria-hidden />}<h2>{tab === 'history' ? <Trans id="No reading history yet">No reading history yet</Trans> : <Trans id="No unread updates">No unread updates</Trans>}</h2><p>{tab === 'history' ? <Trans id="Your reading activity will appear here.">Your reading activity will appear here.</Trans> : <Trans id="Check your library for new chapters.">Check your library for new chapters.</Trans>}</p></div>}
        {((tab === 'history' ? history : updates)?.totalCount ?? 0) > 100 && <p className="mt-4 text-sm text-[--tsugi-muted]"><Trans id="Showing the latest 100 chapters.">Showing the latest 100 chapters.</Trans></p>}
      </section>
    ) : tab === 'categories' ? (
      <section className="tsugi-reader-categories" data-category-selected={!!selectedCategory}>
        <aside className="tsugi-category-list">
          <form className="flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (categoryName.trim()) void run(() => saveCategory(undefined, categoryName)); }}>
            <input className="tsugi-read-input min-w-0 grow" value={categoryName} maxLength={80} onChange={event => setCategoryName(event.target.value)} placeholder={t({ id: "New category", message: "New category" })} aria-label={t({ id: "New category", message: "New category" })} />
            <button className="tsugi-read-action" disabled={busy || !categoryName.trim()}><FiPlus aria-hidden /><Trans id="Create category">Create category</Trans></button>
          </form>
          <nav aria-label={t({ id: "Custom categories", message: "Custom categories" })} className="yomi-category-cards">
            {categories.map((category, index) => <button type="button" key={category.id} className="tsugi-category-item yomi-category-card" aria-current={categoryId === category.id ? 'page' : undefined} onClick={() => { setCategoryId(category.id); setRenameCategory(category.name); setConfirmDelete(false); }} disabled={busy}>
              <img className="yomi-category-art" src={index % 2 ? '/design/shared/hero-train.webp' : '/design/shared/hero-neon.webp'} alt="" />
              <span className="yomi-category-copy"><FiFolder aria-hidden /><strong dir="auto">{category.name}</strong><small>{filterReaderLibrary(collectionItems,'all','',category.id,'title',category.name).length} <Trans id="Saved titles">Saved titles</Trans></small></span>
              <span className="yomi-cover-stack" aria-hidden="true">{allLibrary.filter(manga => categoryContains(manga, category.id)).slice(0, 3).map(manga => <MangaCover key={manga.id} manga={manga} imported={catalogueEntry(manga)} visible={visible} fallbackEnabled={visible && coverFallback} />)}</span>
            </button>)}
          </nav>
        </aside>
        {selectedCategory ? <section className="min-w-0">
          <div className="tsugi-reading-list-header"><h2 className="text-xl font-semibold">{selectedCategory.name}</h2><button className="tsugi-read-action" disabled={busy} onClick={() => { setCategoryFilter(categoryId); setLibraryView('all'); setLibraryFilter(''); switchTab('library'); }}><Trans id="Open shelf">Open shelf</Trans></button></div>
          <form className="mb-3 flex flex-wrap gap-2" onSubmit={event => { event.preventDefault(); if (renameCategory.trim()) void run(() => saveCategory(categoryId, renameCategory)); }}>
            <input className="tsugi-read-input min-w-0 grow" value={renameCategory} maxLength={80} onChange={event => setRenameCategory(event.target.value)} aria-label={t({ id: "Category name", message: "Category name" })} />
            <button className="tsugi-read-action" disabled={busy || !renameCategory.trim() || renameCategory.trim() === selectedCategory.name}><Trans id="Rename category">Rename category</Trans></button>
            <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => setConfirmDelete(value => !value)}><Trans id="Delete category">Delete category</Trans></button>
          </form>
          {confirmDelete && <div className="tsugi-reader-category-confirm"><p><Trans id="Remove this category? Your manga and reading progress will stay in the library.">Remove this category? Your manga and reading progress will stay in the library.</Trans></p><HoldConfirm key={categoryId} label={t({ id: 'Confirm category deletion', message: 'Confirm category deletion' })} disabled={busy} onConfirm={() => void run(async () => { await readRequest({ kind: 'delete-category', id: categoryId }); renameImportedShelf(selectedCategory.name);setCategoryId(0); setConfirmDelete(false); await loadLibrary(); })}/><button className="tsugi-read-action" onClick={() => setConfirmDelete(false)}><Trans id="Cancel">Cancel</Trans></button></div>}
          <CompactSearch fieldClass="my-4 w-full" value={categorySearch} onChange={event => setCategorySearch(event.target.value)} placeholder={t({ id: "Filter titles", message: "Filter titles" })} aria-label={t({ id: "Filter category titles", message: "Filter category titles" })} />
          <p className="mb-2 text-sm text-[--tsugi-muted]"><Trans id="Select titles to include on this shelf. A title can belong to several categories.">Select titles to include on this shelf. A title can belong to several categories.</Trans></p>
          {allLibrary.filter(manga => manga.title.toLowerCase().includes(categorySearch.trim().toLowerCase())).map(manga => <label key={manga.id} className="tsugi-read-row tsugi-reader-category-title">
            <MangaCover manga={manga} imported={catalogueEntry(manga)} visible={visible} fallbackEnabled={visible && coverFallback} />
            <span className="min-w-0 grow truncate">{manga.title}</span>
            {categoryContains(manga, categoryId) && <FiCheck aria-hidden />}
            <input type="checkbox" checked={categoryContains(manga, categoryId)} disabled={busy} onChange={event => { const assigned = event.target.checked; void run(async () => { await readRequest({ kind: 'assign-category', mangaId: Number(manga.id), categoryId, assigned }); await loadLibrary(); }); }} />
          </label>)}
          {deferredCategoryRows.rows.map(item=><label key={item.key} className="tsugi-read-row tsugi-reader-category-title"><ImportedMangaCover entry={item.imported!} active={visible}/><span className="min-w-0 grow truncate">{item.title}</span><input type="checkbox" checked={!!item.imported?.categoryNames?.includes(selectedCategory.name)} disabled={busy} onChange={event=>{const entry=item.imported!,names=entry.categoryNames??[],assigned=event.target.checked;void run(async()=>{saveImportedShelves(importedTitleKeys(entry),assigned?[...names,selectedCategory.name]:names.filter(name=>name!==selectedCategory.name));});}}/></label>)}
          {deferredCategoryRows.pages>1&&<div className="flex items-center gap-2"><button className="tsugi-read-action" disabled={busy||deferredCategoryRows.current===0} onClick={()=>setDeferredCategoryPage(deferredCategoryRows.current-1)}><Trans id="Previous">Previous</Trans></button><span>{deferredCategoryRows.current+1} / {deferredCategoryRows.pages}</span><button className="tsugi-read-action" disabled={busy||deferredCategoryRows.current+1>=deferredCategoryRows.pages} onClick={()=>setDeferredCategoryPage(deferredCategoryRows.current+1)}><Trans id="Next">Next</Trans></button></div>}
          {!collectionItems.length && <p className="text-sm text-[--tsugi-muted]"><Trans id="Save manga to your library before assigning categories.">Save manga to your library before assigning categories.</Trans></p>}
          {library && library.totalCount > library.nodes.length && <p className="mt-3 text-sm text-[--tsugi-muted]"><Trans id="Some library entries could not be loaded.">Some library entries could not be loaded.</Trans></p>}
        </section> : <div className="tsugi-reading-empty"><FiFolder aria-hidden /><h2><Trans id="Organize your collection">Organize your collection</Trans></h2><p><Trans id="Create a category or choose one to manage its titles.">Create a category or choose one to manage its titles.</Trans></p></div>}
      </section>
    ) : tab === 'browse' ? (
      <section>
        <div className="mb-7 flex flex-wrap items-center justify-between gap-3">
        <nav className="tsugi-read-subnav" data-selection-glide="border" aria-label={t({ id: "Browse sections", message: "Browse sections" })}>
          {[{ id: 'sources' as const, label: t({ id: "Sources", message: "Sources" }), Icon: FiCompass }, { id: 'feed' as const, label: t({ id: "Feed", message: "Feed" }), Icon: FiCompass }, { id: 'extensions' as const, label: t({ id: "Extensions", message: "Extensions" }), Icon: FiGrid }, { id: 'search' as const, label: t({ id: "Global search", message: "Global search" }), Icon: FiSearch }].map(({ id, label, Icon }) =>
            <button key={id} disabled={busy} aria-current={browseTab === id || (id === 'sources' && browseTab === 'redo') ? 'page' : undefined} onClick={() => switchBrowse(id)}><Icon aria-hidden />{label}</button>)}
          <SelectionGlide kind="border" selection={browseTab === 'redo' ? 'sources' : browseTab} keyboard/>
        </nav>
        {(!source || browseTab === 'extensions' || browseTab === 'redo') && browseTab !== 'feed' && browseTab !== 'search' &&
          <ReaderLanguageToggle languages={extensionLanguages} enabled={readerLanguages} label={languageLabel} busy={busy} onApply={applyReaderLanguages} />}
        </div>
        {redo.capability?.inventory && (browseTab === 'sources' || browseTab === 'redo') && !source && <div className="tsugi-hub-source-filters mb-5 flex flex-wrap gap-2" role="group" aria-label={t({id:'Sources by engine',message:'Sources by engine'})}>
          <button type="button" aria-pressed={browseTab === 'sources'} disabled={busy} onClick={() => switchBrowse('sources')}><Trans id="Installed extensions">Installed extensions</Trans></button>
          <button type="button" aria-pressed={browseTab === 'redo'} disabled={busy} onClick={() => switchBrowse('redo')}><Trans id="Kotatsu sources">Kotatsu sources</Trans></button>
        </div>}
        {browseTab === 'redo' && redo.capability?.inventory ? <RedoBrowser workspace={redo} visible={visible} enabledLanguages={readerLanguages} onManage={() => openSettings('repositories')}/> : browseTab === 'feed' ? <SourceFeed feed={feed} busy={busy} onRequest={() => setError('')} renderManga={(items, select) => mangaGrid(items, item => select(item as FeedManga))} onOpen={item => { void run(async () => { await showManga(item); }); }} /> : browseTab === 'extensions' ? <section data-ui="extension-browser" ref={websiteStatus.panel}>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <h2 className="mr-auto text-xl font-semibold"><Trans id="Extensions">Extensions</Trans></h2>
            {redo.capability?.inventory && <button type="button" className="tsugi-read-action tsugi-series-primary" disabled={busy} onClick={() => switchBrowse('redo')}><Trans id="Browse Kotatsu sources">Browse Kotatsu sources</Trans></button>}
            <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => openSettings('repositories')}><Trans id="Manage repositories">Manage repositories</Trans></button>
            <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void run(checkExtensionUpdates)}><Trans id="Check extension updates">Check extension updates</Trans></button>
          </div>
          <form className="tsugi-reading-filters mb-4" onSubmit={(event) => { event.preventDefault(); void run(() => loadExtensions(0, filter.trim())); }}>
            <CompactSearch fieldClass="grow" value={filter} maxLength={200} onChange={(event) => setFilter(event.target.value)} placeholder={t({ id: "Search all extensions", message: "Search all extensions" })} aria-label={t({ id: "Search extensions", message: "Search extensions" })} />
            <select className="tsugi-read-input" aria-label={t({ id: "Repository", message: "Repository" })} value={storeFilter} disabled={busy} onChange={(event) => { const index = event.target.value; setStoreFilter(index); void run(() => loadExtensions(0, filter.trim(), index)); }}>
              <option value=""><Trans id="All repositories">All repositories</Trans></option>{stores.map((store) => <option key={store.indexUrl} value={store.indexUrl}>{store.name}{stores.some(other => other.indexUrl !== store.indexUrl && other.name === store.name) && repositoryAddress(store.indexUrl) ? ' · ' + repositoryAddress(store.indexUrl) : ''}</option>)}
            </select>
            <select className="tsugi-read-input" aria-label={t({ id: "Extension status", message: "Extension status" })} value={extensionState} disabled={busy} onChange={(event) => { const value = event.target.value as typeof extensionState; setExtensionState(value); void run(() => loadExtensions(0, filter.trim(), storeFilter, extensionLanguage, value)); }}><option value="all"><Trans id="All extensions">All extensions</Trans></option><option value="installed"><Trans id="Installed">Installed</Trans></option><option value="available"><Trans id="Available">Available</Trans></option><option value="updates"><Trans id="Updates available">Updates available</Trans></option><option value="obsolete"><Trans id="Obsolete">Obsolete</Trans></option></select>
            {!readerLanguages.length && <select className="tsugi-read-input" aria-label={t({ id: "Extension language", message: "Extension language" })} value={extensionLanguage} disabled={busy} onChange={(event) => { const value = event.target.value; setExtensionLanguage(value); void run(() => loadExtensions(0, filter.trim(), storeFilter, value)); }}><option value=""><Trans id="All languages">All languages</Trans></option>{extensionLanguages.map(lang => <option key={lang} value={lang}>{languageLabel(lang)}</option>)}</select>}
            <select className="tsugi-read-input" aria-label={t({ id: 'Extension content', message: 'Extension content' })} value={extensionContent} disabled={busy} onChange={event => { const value = event.target.value as ContentFilter; setExtensionContent(value); void run(() => loadExtensions(0, filter.trim(), storeFilter, extensionLanguage, extensionState, value)); }}><ContentFilterOptions /></select>
            <button className="tsugi-read-action" disabled={busy}><Trans id="Search">Search</Trans></button>
          </form>
          <div className="mb-3 flex flex-wrap items-center gap-x-5 gap-y-2 text-sm text-[--tsugi-muted]">
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={checkVisibleExtensionSites} onChange={event => { const enabled = event.target.checked; saveVisibleWebsiteChecks(enabled); setCheckVisibleExtensionSites(enabled); }} />
              <Trans id="Check websites while browsing">Check websites while browsing</Trans>
            </label>
            <label className="inline-flex items-center gap-2">
              <input type="checkbox" checked={hideExtensionIssues} onChange={event => setHideExtensionIssues(event.target.checked)} />
              <Trans id="Hide available extensions with recent issues">Hide available extensions with recent issues</Trans>
            </label>
          </div>
          <p className="mb-3 text-xs text-[--tsugi-muted]"><Trans id="Website checks contact visible sources only. A website responding does not mean chapters load.">Website checks contact visible sources only. A website responding does not mean chapters load.</Trans></p>
          <p className="mb-3 text-xs text-[--tsugi-muted]"><Trans id="Content labels come from extensions. Not flagged does not guarantee suitability.">Content labels come from extensions. Not flagged does not guarantee suitability.</Trans></p>
          {extensions && <div className="mb-3 flex flex-wrap items-baseline gap-x-4 gap-y-1 text-sm text-[--tsugi-muted]">
            <span>{extensions.totalCount.toLocaleString()} <Trans id="matching extensions">matching extensions</Trans></span>
            {pageUpdateCount > 0 && <span><Trans id="{pageUpdateCount} updates on this page">{pageUpdateCount} updates on this page</Trans></span>}
            <span role="status" data-ui="extension-check-status" className="text-[--tsugi-ink]">
              {extensionCheck === 'checking' ? <Trans id="Checking extension repositories…">Checking extension repositories…</Trans> :
                extensionCheck === 'done' ? pageUpdateCount > 0 ? <Trans id="Check complete. Updates are marked below.">Check complete. Updates are marked below.</Trans> : <Trans id="Check complete. No updates on this page.">Check complete. No updates on this page.</Trans> : null}
            </span>
          </div>}
          {extensions?.languageMetadataIncomplete && <p role="status" className="mb-3 text-sm text-[--tsugi-muted]"><Trans id="Some extensions could not be matched by language. Choose All languages to see unverified entries.">Some extensions could not be matched by language. Choose All languages to see unverified entries.</Trans></p>}
          {extensionState === 'updates' && <p className="mb-3 text-sm text-[--tsugi-muted]"><Trans id="Each update requires approval in a native window. Updates run one at a time with a recovery copy and stop if an update fails or is cancelled.">Each update requires approval in a native window. Updates run one at a time with a recovery copy and stop if an update fails or is cancelled.</Trans></p>}
          {extensions?.nodes.some(extension => extension.isInstalled && extension.hasUpdate && !extension.isObsolete) && <div className="mb-4 flex flex-wrap items-center gap-3">
            <button className="tsugi-read-action" disabled={busy} onClick={() => setSelectedExtensions(extensions.nodes.filter(extension => extension.isInstalled && extension.hasUpdate && !extension.isObsolete).map(extension => extension.pkgName))}><Trans id="Select updates on this page">Select updates on this page</Trans></button>
            <button className="tsugi-read-action" disabled={busy || !selectedExtensions.length} onClick={() => void run(() => updateExtensions(extensions.nodes.filter(extension => selectedExtensions.includes(extension.pkgName))))}><Trans id="Update selected">Update selected</Trans> <span data-count-badge="compact">{selectedExtensions.length}</span></button>
            {!!selectedExtensions.length && <button className="tsugi-read-action" disabled={busy} onClick={() => setSelectedExtensions([])}><Trans id="Clear selection">Clear selection</Trans></button>}
          </div>}
          {updatingExtension && <div className="mb-4 flex flex-wrap items-center gap-3" role="status"><span><Trans id="Reviewing or updating {updatingExtension}…">Reviewing or updating {updatingExtension}…</Trans></span><button className="tsugi-read-action" disabled={stoppingExtensions} onClick={() => { stopExtensionUpdates.current = true; setStoppingExtensions(true); }}>{stoppingExtensions ? t({ id: "Stopping after this update…", message: "Stopping after this update…" }) : t({ id: "Stop after current update", message: "Stop after current update" })}</button></div>}
          {extensionUpdateNotices.length > 0 && <section className="mb-4" aria-label={t({ id: "Extension update results", message: "Extension update results" })} aria-live="polite">
            {extensionUpdateNotices.map((notice,index) => <motion.div {...updateEntrance(index)} key={notice.package} className="tsugi-read-row"><span><strong className="block">{notice.name}</strong><span className="block text-sm">{notice.status === 'rolled-back' && <Trans id="Previous state restored. ">Previous state restored. </Trans>}{notice.message}</span></span></motion.div>)}
          </section>}
          {!stores.length && !busy && <button className="tsugi-read-action" onClick={() => openSettings('repositories')}><Trans id="Add an extension repository">Add an extension repository</Trans></button>}
          {extensions && !extensions.nodes.length && !busy && <p className="py-6 text-[--tsugi-muted]"><Trans id="No matching extensions.">No matching extensions.</Trans></p>}
          {!!extensions?.nodes.length && !visibleExtensions.length && <p className="py-6 text-[--tsugi-muted]"><Trans id="All extensions on this page have recent issues. Show those rows or go to the next page.">All extensions on this page have recent issues. Show those rows or go to the next page.</Trans></p>}
          {visibleExtensions.map(({extension, health, website}) => <div key={extension.pkgName} data-extension-package={extension.pkgName} className="tsugi-read-row flex-wrap">
            {extension.isInstalled && extension.hasUpdate && !extension.isObsolete && <input type="checkbox" aria-label={extensionUpdateLabel(extension.name)} disabled={busy} checked={selectedExtensions.includes(extension.pkgName)} onChange={event => setSelectedExtensions(previous => event.target.checked ? [...previous, extension.pkgName] : previous.filter(pkg => pkg !== extension.pkgName))} />}
            <SourceIcon extension={extension} variant="extension" />
            <span className="min-w-0 basis-56 flex-1"><span className="block break-words font-medium">{extension.name}{extension.isInstalled && extension.hasUpdate === true && !extension.isObsolete && <small className="ms-2 text-[--tsugi-accent]"><Trans id="Update available">Update available</Trans></small>}{extension.isInstalled && extension.isObsolete && <small className="ms-2 text-[--tsugi-muted]"><Trans id="Obsolete">Obsolete</Trans></small>}</span><span className="flex flex-wrap gap-x-3 gap-y-1 text-xs text-[--tsugi-muted]"><span>{languageLabel(extension.lang)}</span><span>{contentWarningLabel(extension.contentWarning)}</span><span>{versionLabel(extension.versionName, extension.isInstalled)}</span></span><span className="block break-all text-xs text-[--tsugi-muted]">{extension.pkgName}</span><ReaderRepositoryOrigin index={extension.storeIndexUrl} name={stores.find(store => store.indexUrl === extension.storeIndexUrl)?.name}/></span>
            {!extension.isInstalled && <ExtensionHealthBadge status={health === 'not-checked' && website ? website : health} />}
            {extension.isInstalled && extension.hasUpdate && !extension.isObsolete && <button className="tsugi-read-action" disabled={busy} onClick={() => void run(() => updateExtensions([extension]))}><Trans id="Update">Update</Trans></button>}
            {extension.isInstalled && extension.lang === 'all' && <button type="button" className="tsugi-read-action" disabled={busy} aria-haspopup="dialog" onClick={event => revealExtensionLanguages(extension, event.currentTarget)}><Trans id="Languages">Languages</Trans></button>}
            <button className="tsugi-read-action" disabled={busy || (!extension.isInstalled && extension.isObsolete)} onClick={() => void run(() => changeExtension(extension))}>{extension.isInstalled ? t({ id: "Uninstall", message: "Uninstall" }) : t({ id: "Install", message: "Install" })}</button>
            {extensionFailures[extension.pkgName] && <p className="basis-full text-xs text-[--tsugi-muted]" role="alert">{extensionFailures[extension.pkgName]}</p>}
          </div>)}
          {!!extensions?.totalCount && <div className="mt-4 flex items-center justify-between gap-3"><button className="tsugi-read-action" disabled={busy || offset === 0} onClick={() => void run(() => loadExtensions(Math.max(0, offset - 100)))}><Trans id="Previous">Previous</Trans></button><span>{offset + extensions.nodes.length} / {extensions.totalCount}</span><button className="tsugi-read-action" disabled={busy || offset + 100 >= extensions.totalCount} onClick={() => void run(() => loadExtensions(offset + 100))}><Trans id="Next">Next</Trans></button></div>}
        </section> : browseTab === 'search' ? <section className="tsugi-global-search-workspace">
          <div className="tsugi-search-console">
            {desktopArea?.openLibrarySearch&&<button type="button" className="tsugi-read-action" onClick={()=>desktopArea.openLibrarySearch?.(globalQuery)}><Trans id="My Library">My Library</Trans></button>}
          <div className="flex max-w-[860px] flex-wrap items-center gap-[10px]">
            <form className="tsugi-search-form min-w-0 flex-[1_1_330px]" onSubmit={(event) => { event.preventDefault(); void searchAll(); }}>
              <label className="tsugi-global-search-field" data-tsugi-search="compact"><FiSearch aria-hidden />
                <input ref={railSearchInput} className="tsugi-read-input" value={globalQuery} maxLength={200} onChange={(event) => setGlobalQuery(event.target.value)} placeholder={t({ id: "Search manga across installed sources", message: "Search manga across installed sources" })} aria-label={t({ id: "Global manga search", message: "Global manga search" })} />
              </label>
              <button type="submit" className="tsugi-read-action tsugi-series-primary tsugi-search-submit" disabled={busy || !globalQuery.trim()}><Trans id="Search">Search</Trans></button>
              {globalSearching && <button type="button" className="tsugi-read-action" onClick={stopGlobalSearch}><Trans id="Stop search">Stop search</Trans></button>}
            </form>
            <ReaderLanguageToggle languages={extensionLanguages} enabled={readerLanguages} label={languageLabel} busy={busy} onApply={applyReaderLanguages} />
          </div>
          {globalSearching && globalSourceCount===null && <p role="status"><Trans id="Finding installed sources…">Finding installed sources…</Trans></p>}
          {globalStopped && <p role="status"><Trans id="Search stopped. Results already received are kept.">Search stopped. Results already received are kept.</Trans></p>}
          {globalSourceCount === 0 && !busy && <div className="mt-3"><p className="mb-2 text-sm text-[--tsugi-muted]">
            {readerLanguages.length ? <Trans id="No installed sources match your selected languages.">No installed sources match your selected languages.</Trans> : <Trans id="No installed sources. Install an extension to start browsing.">No installed sources. Install an extension to start browsing.</Trans>}
          </p><button className="tsugi-read-action" onClick={() => switchBrowse('extensions')}><Trans id="Install a source extension">Install a source extension</Trans></button></div>}
          {globalTerm && !!globalSourceCount && <div className="tsugi-search-status" role="status"><span><strong>{globalTerm}</strong> · {globalCompleted} / {globalSourceCount ?? 0} <Trans id="sources checked">sources checked</Trans></span><progress value={globalCompleted} max={Math.max(1,globalSourceCount ?? 0)} aria-label={t({ id: "Source search progress", message: "Source search progress" })} /><span>{visibleGlobalResults.reduce((sum,group)=>sum+(group.result?.mangas.length??0),0)} <Trans id="results shown">results shown</Trans></span></div>}
          </div>
          {[...globalExtensionSections].filter(([, group]) =>
            group.variants.some(variant => completedGlobalSources.has(variant.source.id)),
          ).map(([key, { first, variants }]) =>
            <GlobalSearchExtensionSection key={key} name={first.extension?.name || first.displayName || first.name}
              variants={variants} busy={busy} languageLabel={languageLabel}
              repository={first.extension?.storeIndexUrl && <ReaderRepositoryOrigin index={first.extension.storeIndexUrl}
                name={stores.find(store => store.indexUrl === first.extension?.storeIndexUrl)?.name} />}
              renderMatches={({ result }) => mangaGrid(result.mangas)}
              onMore={({ source: selected, result }) => {
                stopGlobalSearch(); setBrowseTab('sources'); setSource(selected.id); setQuery(globalTerm);
                setBrowse({ source: selected.id, query: globalTerm, mode: 'search', page: 1, result });
              }} />,
          )}
        </section> : !source ? <section data-ui="source-browser">
          <div className="tsugi-reading-list-header flex-wrap gap-3"><h2 className="mr-auto text-xl font-semibold"><Trans id="Installed sources">Installed sources</Trans></h2><button className="tsugi-read-action" disabled={busy} onClick={() => void run(loadSources)}><Trans id="Reload installed sources">Reload installed sources</Trans></button></div>
          <div className="tsugi-reading-filters mb-3">
            <CompactSearch fieldClass="grow" maxLength={200} placeholder={t({ id: "Filter installed sources", message: "Filter installed sources" })} aria-label={t({ id: "Filter installed sources", message: "Filter installed sources" })} value={sourceFilter} onChange={(event) => setSourceFilter(event.target.value)} />
            {!readerLanguages.length && <select className="tsugi-read-input" aria-label={t({ id: 'Source language', message: 'Source language' })} value={sourceLanguage} onChange={event => setSourceLanguage(event.target.value)}><option value=""><Trans id="All languages">All languages</Trans></option>{sourceLanguages([...availableSources, { lang: sourceLanguage }]).map(lang => <option key={lang} value={lang}>{languageLabel(lang)}</option>)}</select>}
            <select className="tsugi-read-input" aria-label={t({ id: 'Source content', message: 'Source content' })} value={sourceContent} onChange={event => setSourceContent(event.target.value as ContentFilter)}><ContentFilterOptions /></select>
          </div>
          <p className="mb-3 text-xs text-[--tsugi-muted]"><Trans id="Content labels come from extensions. Not flagged does not guarantee suitability.">Content labels come from extensions. Not flagged does not guarantee suitability.</Trans></p>
          {sourcesLoaded && <p className="mb-3 text-sm text-[--tsugi-muted]" role="status">{sourceRefreshFailed ? <Trans id="Showing the last verified source list.">Showing the last verified source list.</Trans> : <>{visibleSourceGroups.length} / {installedSourceGroups.length} <Trans id="sources shown">sources shown</Trans></>}</p>}
          {sourcesLoaded && !sourceRefreshFailed && !sources.length && !busy && <div className="py-6"><p className="mb-3 text-[--tsugi-muted]"><Trans id="No installed sources. Install an extension to start browsing.">No installed sources. Install an extension to start browsing.</Trans></p><button className="tsugi-read-action" onClick={() => switchBrowse('extensions')}><Trans id="Browse extensions">Browse extensions</Trans></button></div>}
          {sourcesLoaded && sources.length > 0 && !matchingSources.length && <p className="py-6 text-[--tsugi-muted]"><Trans id="No sources match these filters.">No sources match these filters.</Trans></p>}
          {visibleSourceGroups.map(group => renderSourceRow(preferredSourceMember(group, preferredSourceLanguages), group.key, uniqueSourceLanguages(group.members).length, group.extension?.name))}
        </section> : <section>
          <div className="mb-5 flex flex-wrap items-center gap-3">
            <button className="tsugi-read-action" disabled={busy} onClick={() => { setSource(''); setBrowse(null); void run(loadSources); }}><FiArrowLeft aria-hidden /><Trans id="Sources">Sources</Trans></button>
            <div className="mr-auto flex min-w-0 flex-wrap items-center gap-x-3 gap-y-2">
              <h2 className="min-w-0 break-words text-xl font-semibold">{selectedSource?.displayName || selectedSource?.name}</h2>
              {selectedSource && <SourceLanguageMenu members={selectedSourceMembers} selected={selectedSource} label={languageLabel} busy={busy} onSelect={switchSourceLanguage} />}
            </div>
            {selectedSource?.extension && <ReaderRepositoryOrigin index={selectedSource.extension.storeIndexUrl} name={stores.find(store => store.indexUrl === selectedSource.extension?.storeIndexUrl)?.name}/>}
            {selectedSource && <SourceHealthBadge source={mangaHealth(selectedSource)} announce />}
            {selectedSource && selectedSourceMembers.length > 1 && <SourceHealthCheck source={mangaHealth(selectedSource)} disabled={busy || globalSearching} onCheck={() => void run(() => checkMangaSource(selectedSource))} />}
            {selectedSource?.isConfigurable && selectedSourceMembers.length > 1 && <button className="tsugi-read-action" aria-label={sourceSettingsLabel(selectedSource.displayName || selectedSource.name)} disabled={busy} onClick={() => setSourceSettings(selectedSource)}><TsugiWorkspaceSettingsIcon /><Trans id="Settings">Settings</Trans></button>}
            {selectedSource && supportsSourceWebview() && <button type="button" className="tsugi-read-action tsugi-series-primary" aria-description={t({ id: "Opens the source in a separate window", message: "Opens the source in a separate window" })} aria-busy={openingSourceWebview || undefined} disabled={busy} onClick={() => void run(async () => {
              setOpeningSourceWebview(true);
              try {
                const result = await readRequest<{ opened: boolean }>({ kind: 'open-source-webview', source: selectedSource.id });
                if (!result.opened) throw new Error(t({ id: "Could not open the reading source WebView.", message: "Could not open the reading source WebView." }));
              } finally {
                if (active.current) setOpeningSourceWebview(false);
              }
            })}><FiCompass aria-hidden /><Trans id="Open in WebView">Open in WebView</Trans></button>}
            <button className="tsugi-read-action" disabled={busy} onClick={() => void run(() => catalogue('popular'))}><Trans id="Popular">Popular</Trans></button>
            <button className="tsugi-read-action" disabled={busy || !selectedSource?.supportsLatest} onClick={() => void run(() => catalogue('latest'))}><Trans id="Latest">Latest</Trans></button>
          </div>
          {openingSourceWebview && <p role="status" className="mb-4 text-sm text-[--tsugi-muted]"><Trans id="Opening source WebView. The first visit prepares the browser engine.">Opening source WebView. The first visit prepares the browser engine.</Trans></p>}
          <form className="mb-5 flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void run(() => catalogue('search')); }}><CompactSearch fieldClass="grow" value={query} maxLength={200} onChange={(event) => setQuery(event.target.value)} placeholder={t({ id: "Search manga", message: "Search manga" })} aria-label={t({ id: "Search manga", message: "Search manga" })} /><button className="tsugi-read-action" disabled={busy || !query.trim()}><Trans id="Search">Search</Trans></button></form>
          {activeCatalogueIssue && <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <div role="alert" className="tsugi-read-error min-w-0 grow">
              <strong className="block"><Trans id="Could not load this source">Could not load this source</Trans></strong>
              <span>{activeCatalogueIssue.message}</span>
            </div>
            <button type="button" className="tsugi-read-action" disabled={busy} onClick={() => void run(() =>
              catalogue(activeCatalogueIssue.mode, activeCatalogueIssue.page, activeCatalogueIssue.source, activeCatalogueIssue.query))}>
              <Trans id="Retry">Retry</Trans>
            </button>
          </div>}
          {activeCatalogueIssue?.mode === 'search' && browse?.mode !== 'search' && rows.length > 0 && <p className="mb-3 text-sm text-[--tsugi-muted]"><Trans id="Showing the previous catalogue, not search results.">Showing the previous catalogue, not search results.</Trans></p>}
          {mangaGrid(rows)}
          {browse && !activeCatalogueIssue && !rows.length && !busy && <p className="py-6 text-[--tsugi-muted]"><Trans id="No manga found.">No manga found.</Trans></p>}
          {browse && <div className="mt-4 flex items-center justify-between"><button className="tsugi-read-action" disabled={busy || browse.page === 1} onClick={() => void run(() => catalogue(browse.mode, browse.page - 1, browse.source, browse.query))}><Trans id="Previous">Previous</Trans></button><span>{browse.page}</span><button className="tsugi-read-action" disabled={busy || !browse.result.hasNextPage} onClick={() => void run(() => catalogue(browse.mode, browse.page + 1, browse.source, browse.query))}><Trans id="Next">Next</Trans></button></div>}
        </section>}
      </section>
    ) : <CardContextMenuHost><section className="tsugi-library-workspace">
      {continuing.length > 0 && libraryView === 'all' && !categoryFilter && !libraryFilter.trim() && <section className="tsugi-reading-resume" aria-label={t({ id: "Continue reading", message: "Continue reading" })}>
        <div className="yomi-section-heading"><h2><Trans id="Continue reading">Continue reading</Trans></h2><button className="tsugi-library-action" disabled={busy} onClick={() => switchTab('history')}><Trans id="Your reading history">Your reading history</Trans><FiChevronRight aria-hidden /></button></div>
        <div className="tsugi-reading-resume-list">{continuing.slice(0, 3).map((manga) => {
          const chapter = manga.lastReadChapter;
          const pageCount = chapter?.pageCount ?? 0;
          const page = Math.max(1, Math.min(pageCount, (chapter?.lastPageRead ?? 0) + 1));
          const showProgress = !!chapter && !chapter.isRead && pageCount > 0;
          return <CardContextMenu key={manga.id} title={manga.title} actions={()=>mangaMenu(manga)} disabled={busy||transferBusy}><button className="tsugi-reading-resume-card" disabled={busy} onClick={() => void run(() => resumeManga(manga))}>
            <MangaCover manga={manga} imported={catalogueEntry(manga)} visible={visible} fallbackEnabled={visible && coverFallback}
              meter={showProgress ? <progress className="tsugi-cover-resume-progress" value={page} max={pageCount} aria-label={t({ id: "Chapter progress", message: "Chapter progress" })} /> : undefined} />
            <span><strong>{manga.title}</strong><small className="manga-resume-chapter">{chapter?.name}</small>
              {showProgress && <small className="tsugi-reading-resume-counter">{page}/{pageCount}</small>}
              <small className={chapter?.isRead ? "tsugi-reading-resume-label" : "sr-only"}>{chapter?.isRead ? t({ id: "Next chapter", message: "Next chapter" }) : t({ id: "Resume reading", message: "Resume reading" })}</small>
            </span><FiChevronRight aria-hidden /></button></CardContextMenu>;
        })}</div>
      </section>}
      <div className="tsugi-library-controls">
      {categories.length > 0 && <nav className="tsugi-library-shelves" data-selection-glide="border" aria-label={t({ id: "Library categories", message: "Library categories" })}><button type="button" aria-current={!categoryFilter && libraryView !== 'mal' && libraryView !== 'anilist' ? 'page' : undefined} disabled={busy} onClick={() => {setCategoryFilter(0);setLibraryView('all');}}><Trans id="All shelves">All shelves</Trans></button>{categories.map(category => <button type="button" key={category.id} aria-current={categoryFilter === category.id && libraryView !== 'mal' && libraryView !== 'anilist' ? 'page' : undefined} disabled={busy} onClick={() => {setCategoryFilter(category.id);setLibraryView('all');}}>{category.name}</button>)}<button type="button" data-glide-action="" disabled={busy} onClick={() => switchTab('categories')}><FiPlus aria-hidden /><Trans id="Manage categories">Manage categories</Trans></button><SelectionGlide kind="border" selection={libraryView + ':' + categoryFilter} keyboard/></nav>}
      <div className="tsugi-reading-list-header"><nav className="tsugi-read-subnav" data-selection-glide="border" aria-label={t({ id: "Library view", message: "Library view" })}><button aria-current={libraryView === 'all' ? 'page' : undefined} disabled={busy} onClick={() => setLibraryView('all')}><Trans id="All manga">All manga</Trans></button><button aria-current={libraryView === 'reading' ? 'page' : undefined} disabled={busy} onClick={() => setLibraryView('reading')}><Trans id="In progress">In progress</Trans></button><button aria-current={libraryView === 'mal' ? 'page' : undefined} disabled={busy} onClick={() => {setCategoryFilter(0);setLibraryView('mal');}}><ProviderMark provider="mal"/><Trans id="MyAnimeList">MyAnimeList</Trans></button>{!!malCollection?.anilistEntries.length&&<button aria-current={libraryView==='anilist'?'page':undefined} disabled={busy} onClick={()=>{setCategoryFilter(0);setLibraryView('anilist');}}><ProviderMark provider="anilist"/><Trans id="AniList">AniList</Trans></button>}<SelectionGlide kind="border" selection={libraryView} keyboard/></nav><div className="tsugi-reading-filters"><input className="tsugi-read-input" placeholder={t({ id: "Find in library", message: "Find in library" })} aria-label={t({ id: "Find in library", message: "Find in library" })} value={libraryFilter} onChange={(event) => setLibraryFilter(event.target.value)} /><select className="tsugi-read-input" aria-label={t({ id: "Library sort", message: "Library sort" })} value={librarySort} onChange={(event) => setLibrarySort(event.target.value as typeof librarySort)}><option value="title"><Trans id="Title">Title</Trans></option><option value="recent"><Trans id="Recently read">Recently read</Trans></option></select><ReaderImportMenu disabled={busy || transferBusy} onLocal={openLocalComicImport} onBatch={()=>switchTab('batch')} onTarget={openTransfer} /><button className="tsugi-read-action" disabled={busy} onClick={() => void run(loadLibrary)} aria-label={t({ id: "Refresh library", message: "Refresh library" })}><FiRefreshCw aria-hidden /></button></div></div>
      </div>
      {libraryView === 'mal' && <MalMangaLibrary busy={busy} run={run} importOnly hideEntries/>}
      {malCollection===null&&<p role="alert" className="tsugi-read-error"><Trans id="MAL collection read failed">The imported manga collection could not be read. It has not been reset.</Trans></p>}
      {library && !collectionItems.length && !busy && <div className="tsugi-reading-empty"><img className="tsugi-shelf-illustration" src={mangaEmptyArt} alt="" width={64} height={64} decoding="async"/><h2><Trans id="Your library is empty">Your library is empty</Trans></h2><p><Trans id="Browse a source to add manga and keep your reading progress in one place.">Browse a source to add manga and keep your reading progress in one place.</Trans></p><div className="tsugi-empty-actions"><button className="tsugi-read-action tsugi-empty-primary" onClick={() => switchTab('browse')}><Trans id="Browse sources">Browse sources</Trans></button><button className="tsugi-read-action" data-surface-finish="glass-pill" onClick={() => switchBrowse('extensions')}><Trans id="Extensions">Extensions</Trans></button></div></div>}
      {!!collectionItems.length && !collectionRows.length && !busy && <p className="py-8 text-[--tsugi-muted]"><Trans id="No manga match your filters.">No manga match your filters.</Trans></p>}
      {!!collectionItems.length && <div className="tsugi-library-grid-heading"><h2>{libraryView === 'reading' ? <Trans id="In progress">In progress</Trans> : <Trans id="Your collection">Your collection</Trans>}</h2><span data-count-badge="heading">{collectionRows.length}</span></div>}
      <div className="tsugi-manga-grid" data-ui="unified-manga-library">{collectionWindow.rows.map(item=>item.kind==='native'?mangaRow(item.manga,undefined,item.imported):<CardContextMenu key={item.key} title={item.title} actions={()=>importedMenu(item.imported)} disabled={busy||transferBusy}><button type="button" className="tsugi-manga-card" data-imported-mal-id={item.imported.mal?.malId} data-imported-anilist-id={item.imported.anilist?.anilistId} data-imported-deferred-id={item.imported.deferred?.id} disabled={busy} onClick={()=>openImportedManga(item.imported)}><ImportedMangaCover entry={item.imported} active={visible}/><span className="tsugi-manga-title">{item.title}</span><ImportedMangaSnapshot entry={importedSnapshot(item.imported)}/></button></CardContextMenu>)}</div>
      {collectionWindow.pages>1&&<div className="mt-4 flex items-center justify-between gap-2" data-ui="library-pagination"><button type="button" className="tsugi-read-action" disabled={busy||collectionWindow.current===0} onClick={()=>{setLibraryPage(collectionWindow.current-1);content.current?.querySelector('.tsugi-library-grid-heading')?.scrollIntoView({block:'start'});}}><Trans id="Previous">Previous</Trans></button><span>{collectionWindow.current+1} / {collectionWindow.pages}</span><button type="button" className="tsugi-read-action" disabled={busy||collectionWindow.current+1>=collectionWindow.pages} onClick={()=>{setLibraryPage(collectionWindow.current+1);content.current?.querySelector('.tsugi-library-grid-heading')?.scrollIntoView({block:'start'});}}><Trans id="Next">Next</Trans></button></div>}
      {library && library.totalCount > library.nodes.length && <p className="mt-3 text-sm text-[--tsugi-muted]"><Trans id="Some library entries could not be loaded.">Some library entries could not be loaded.</Trans></p>}
      <div className="yomi-library-links">
        <button type="button" disabled={busy} onClick={() => switchTab('categories')}><FiFolder aria-hidden /><span><strong><Trans id="A shelf of your own">A shelf of your own</Trans></strong><small><Trans id="Bring your saved stories together in categories.">Bring your saved stories together in categories.</Trans></small></span><FiChevronRight aria-hidden /></button>
        <button type="button" disabled={busy} onClick={() => switchTab('downloads')}><BrushDownload aria-hidden /><span><strong><Trans id="Chapter downloads">Chapter downloads</Trans></strong><small><Trans id="Check your queue and manage saved chapters.">Check your queue and manage saved chapters.</Trans></small></span><FiChevronRight aria-hidden /></button>
      </div>
    </section></CardContextMenuHost>}
    </div>
    {languageSettings && <SourceLanguageSettings key={languageSettings.key} name={languageSettings.name} members={languageSettingsMembers} hidden={hiddenSourceLanguages}
      label={languageLabel} busy={busy} saveError={languageSaveError} onToggle={toggleSourceLanguage} onPreset={applySourceLanguagePreset} onClose={() => setLanguageSettings(null)} />}
    {sourceSettings && <SourceSettings key={sourceSettings.id} source={sourceSettings} busy={busy} request={serializedRequest} onClose={() => setSourceSettings(null)} />}
    {localImportOpen && <LocalComicImport localImport={localImport} busy={busy} vaultJobId={vaultImportId} onClose={() => { setLocalImportOpen(false); setVaultImportId(undefined); }} onImported={() => run(loadLibrary)} onOpen={openImportedComic} />}
  </main>;
}

function SeriesArtwork({manga,imported,visible,featured=false,fallbackEnabled=false}:{manga:Manga;imported?:ImportedLibraryTitle;visible:boolean;featured?:boolean;fallbackEnabled?:boolean}){
  // Reuse the already loaded jacket from the existing Reader image cache,
  // rather than adding a second extension request for the banner.
  const [art,setArt]=React.useState<HeroCover|null>();
  const cover=<MangaCover manga={manga} imported={imported} visible={visible} fallbackEnabled={fallbackEnabled} onHeroCover={setArt}/>;
  return <><SeriesBackdrop identity={manga} cover={art} active={visible} featured={featured}/>
    {featured?<div className="tsugi-spotlight-source-cover">{cover}</div>:cover}</>;
}
function MangaCover({ manga, imported, visible=true, fallbackEnabled = false, onHeroCover, meter }: { manga: Manga; imported?:ImportedLibraryTitle;visible?:boolean;fallbackEnabled?: boolean; onHeroCover?(cover:HeroCover|null|undefined):void; meter?:React.ReactNode }) {
  return <SourceMangaCover key={JSON.stringify([manga.id,manga.sourceId,manga.readerIdentity,manga.thumbnailUrl,imported?.key])} manga={manga} imported={imported} visible={visible} fallbackEnabled={fallbackEnabled} onHeroCover={onHeroCover} meter={meter}/>;
}
function SourceMangaCover({ manga, imported, visible, fallbackEnabled, onHeroCover, meter }: { manga: Manga; imported?:ImportedLibraryTitle;visible:boolean;fallbackEnabled: boolean; onHeroCover?(cover:HeroCover|null|undefined):void; meter?:React.ReactNode }) {
  const box = React.useRef<HTMLDivElement>(null);
  const custom=useCustomMangaCover(customCoverKeys(imported,manga),visible,box);
  const jacket=useCatalogueJacket(imported,visible&&!custom.pending&&!custom.url,box);
  const useSource=!custom.url&&!custom.pending&&!jacket.url&&!jacket.pending;
  const [url, setUrl] = React.useState('');
  const [failed, setFailed] = React.useState(false);
  const [fallback, setFallback] = React.useState('');
  React.useEffect(() => {
    const node = box.current;
    const id = Number(manga.id);
    setUrl(''); setFailed(false);
    if (!node || !useSource || !manga.thumbnailUrl || !Number.isSafeInteger(id) || id < 1) return;
    const controller = new AbortController();
    let objectUrl = '';
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      void readImage({ kind: 'cover', id }, controller.signal).then((image) => {
        if (controller.signal.aborted) { URL.revokeObjectURL(image); return; }
        objectUrl = image; setUrl(image);
      }).catch(() => { if (!controller.signal.aborted) setFailed(true); });
    }, { rootMargin: '200px' });
    observer.observe(node);
    return () => { controller.abort(); observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [manga.id, manga.thumbnailUrl,useSource]);
  React.useLayoutEffect(()=>{
    if(!onHeroCover)return;
    const pending=custom.pending||jacket.pending||!!custom.url||!!jacket.url||(!failed&&!!manga.thumbnailUrl);
    onHeroCover(pending?undefined:null);
    if(pending&&!custom.url&&!jacket.url&&!url){
      const timeout=setTimeout(()=>onHeroCover(null),6500);
      return ()=>clearTimeout(timeout);
    }
  },[custom.pending,custom.url,jacket.pending,jacket.url,failed,manga.thumbnailUrl,url,onHeroCover]);
  const eligible = !custom.url&&!custom.pending&&!imported&&mayLookUpCover(fallbackEnabled, manga.inLibrary, !manga.thumbnailUrl || failed);
  React.useEffect(() => {
    setFallback('');
    const node = box.current;
    if (!node || !eligible) return;
    const controller = new AbortController();
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(entry => entry.isIntersecting)) return;
      observer.disconnect();
      void lookupMissingCover({ title: manga.title, author: manga.author, artist: manga.artist, inLibrary: manga.inLibrary }, controller.signal).then(result => {
        if (!controller.signal.aborted && result) setFallback(result);
      });
    });
    observer.observe(node);
    return () => { observer.disconnect(); controller.abort(); };
  }, [eligible, manga.title, manga.author, manga.artist, manga.inLibrary]);
  return <div ref={box} className="tsugi-manga-cover">{custom.url?<img key={custom.url} src={custom.url} alt="" decoding="async" data-cover-origin="custom" onLoad={()=>onHeroCover?.({url:custom.url!,provider:'custom',kind:'cover'})} onError={custom.failed}/>:jacket.url ? <img key={jacket.url} src={jacket.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-cover-origin="metadata" onLoad={()=>{jacket.loaded();onHeroCover?.({url:jacket.url!,provider:'catalogue',kind:'cover'});}} onError={jacket.failed}/> : useSource && url && !failed ? <img src={url} alt="" data-cover-origin="source" onLoad={({currentTarget})=>onHeroCover?.(currentTarget.naturalWidth>1&&currentTarget.naturalHeight>1?{url,provider:'source',kind:'cover'}:null)} onError={()=>setFailed(true)} /> : eligible && fallback ? <img src={fallback} alt="" referrerPolicy="no-referrer" data-cover-origin="metadata" onError={() => setFallback('')} /> : <span className="yomi-cover-fallback" aria-hidden="true"><FiBookOpen /><span>{manga.title}</span></span>}{meter}</div>;
}

/** One-time native setup without a console window or manual script. */
export function ReadSetupPage({ openWelcome, onReady, openBooks, openLightNovels }: { openWelcome(): void; onReady(): void; openBooks?: () => void; openLightNovels?:() => void }) {
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  async function setup() {
    setBusy(true);
    setError('');
    try {
      await prepareReading();
      onReady();
    } catch (error) {
      setError(error instanceof Error ? error.message : t({ id: "Reading setup failed.", message: "Reading setup failed." }));
      setBusy(false);
    }
  }
  return <main data-page="read-setup" className="tsugi-read-root yomi-setup min-h-dvh px-6 pb-12 pt-12 sm:px-10 lg:px-[5vw]">
    <MediaNavigation area="read" disabled={busy} />
    <h1 className="my-9 text-4xl font-semibold tracking-tight"><Trans id="Read">Read</Trans></h1>
    <YomiBanner eyebrow={t({ id: 'Your reading space', message: 'Your reading space' })} title={t({ id: 'A world between pages.', message: 'A world between pages.' })} description={t({ id: 'Set up manga reading or open your local book collection.', message: 'Set up manga reading or open your local book collection.' })} />
    <section className="max-w-2xl space-y-4">
      <h2 className="text-xl font-semibold"><Trans id="Set up reading">Set up reading</Trans></h2>
      <p className="text-[--tsugi-muted]"><Trans id="Tsugi will download and verify its reading engine once. Internet access and a writable application folder are required. No separate Java or manga server installation is needed.">Tsugi will download and verify its reading engine once. Internet access and a writable application folder are required. No separate Java or manga server installation is needed.</Trans></p>
      <div className="border-t border-[--tsugi-line] pt-4">
        <h3 className="font-semibold"><Trans id="Mihon-compatible extensions">Mihon-compatible extensions</Trans></h3>
        <p className="mt-2 text-sm leading-relaxed text-[--tsugi-muted]"><Trans id="Already use Mihon, Komikku or another Tachiyomi-compatible fork? Tsugi supports the same compatible extension repositories. After setup, add a trusted repository URL in Settings → Browse → Sources → Extension repositories, then install individual extensions from Extensions. Sources are not bundled, and compatibility varies by extension.">Already use Mihon, Komikku or another Tachiyomi-compatible fork? Tsugi supports the same compatible extension repositories. After setup, add a trusted repository URL in Settings → Browse → Sources → Extension repositories, then install individual extensions from Extensions. Sources are not bundled, and compatibility varies by extension.</Trans></p>
      </div>
      {busy && <p role="status" className="text-[--tsugi-muted]"><Trans id="Preparing reading engine… This may take a few minutes.">Preparing reading engine… This may take a few minutes.</Trans></p>}
      {error && <p role="alert" className="tsugi-read-error">{error}</p>}
      <div className="flex flex-wrap gap-3">
        <button className="tsugi-read-action" disabled={busy} onClick={() => void setup()}>{busy ? t({ id: "Preparing…", message: "Preparing…" }) : error ? t({ id: "Retry setup", message: "Retry setup" }) : t({ id: "Set up reading", message: "Set up reading" })}</button>
        {openLightNovels&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={openLightNovels}><Trans id="Open Light Novels">Open Light Novels</Trans></button>}
        {openBooks && <button className="tsugi-read-action" disabled={busy} onClick={openBooks}><Trans id="Open local books">Open local books</Trans></button>}
        <button className="tsugi-read-action" disabled={busy} onClick={openWelcome}><Trans id="Back to all media">Back to all media</Trans></button>
      </div>
    </section>
  </main>;
}
