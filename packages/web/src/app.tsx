import React from 'react';
import './tsugi-surface-finish.css';
import './tsugi-workspace-atmosphere.css';
import './tsugi-silk-controls.css';
import './tsugi-file-picker.css';
import './tsugi-progress.css';
import { AnimatePresence, MotionConfig, motion, useIsPresent } from 'motion/react';
import { RouterProvider } from '@tanstack/react-router';
import { useQueryClient } from '@tanstack/react-query';
import { t } from '@lingui/core/macro';
import { useLingui } from '@lingui/react';
import { ThemeProvider } from 'next-themes';
import { Toaster } from '@aiostreams/ui/toaster';
import { DirectionProvider } from '@aiostreams/ui/core/direction';
import { LoadingOverlay } from '@aiostreams/ui/loading-spinner';
import {
  asksWho,
  enterOn,
  pickerAccount,
  SessionProvider,
  useSessionPhase,
} from './lib/jellyfin/session';
import { pickerServers, usePickerProfiles } from './lib/profiles';
import { webRouter } from './router';
import { SignInScreen, Unreachable, UserPicker } from './app/sign-in/page';
import { PageBackground } from './components/shell/layout';
import { PageShown } from './lib/page-shown';
import { apiBase, JellyfinClient } from './lib/jellyfin/client';
import { navigate, to } from './lib/paths';
import {
  NO_SERVER_INFO,
  ServerInfoProvider,
  useServerInfoQuery,
} from './lib/jellyfin/server-info';
import {
  currentServer,
  enterServer,
  leaveServer,
  sameServer,
  savedServers,
  serverAddress,
  type SavedServer,
} from './lib/jellyfin/servers';
import { holdRemote, sendRemote } from './lib/remote/commands';
import { ServersPage } from './app/servers/page';
import { currentHost } from './lib/hosts';
import { isRtl } from './lib/i18n';
import { ShellSetup, shellHost, useShellLinks } from './lib/hosts/shell';
import { parseAppLink } from './lib/app-links';
import { party } from './lib/party/party';
import { toast } from 'sonner';
import {
  ConfirmationDialog,
  useConfirmationDialog,
} from '@aiostreams/ui/shared/confirmation-dialog';
import { ServerStyles, ThemeStyles } from './components/shell/theme-styles';
import { WindowControls } from './components/shell/window-controls';
import { InputSetup } from './components/shell/input-setup';
import { CrashReportDialog } from './components/shell/crash-report';
import { SplashEnd } from './lib/splash';
import { kaiEdition } from './lib/edition';
import { DesktopAreaContext, initialDesktopArea, moviesEntryArea, readStartupArea, readReaderFirst, saveReaderFirst, allowsMusicPlayback, readStreamingDestination, saveStreamingDestination, readRememberedWatchProfile, saveRememberedWatchProfile, rememberedHub, validWatchProfile, type StreamingDestination, type DesktopArea, type WatchEntryPane, type MusicWorkspaceIntent } from './lib/desktop-area';
import type { ResumeRow, ResumeTarget } from './lib/up-next';
import type { LibrarySearchRecord, LibraryTarget } from './lib/local-library-search';
import { savedWatchRecord } from './lib/local-library-read';
import { LocalLibrarySearch } from './components/shell/local-library-search';
import { normalizeSeriesIntent, type AnimeSeriesIntent } from './lib/anime-series-links';
import { DesktopLandingPage } from './app/desktop-landing/page';
import { DirectWatchPage } from './app/watch/page';
import { WatchSetupGate, prepareWatchEntry, type PreparedWatchEntry } from './components/shell/watch-setup-gate';
import { completeIntroduction, hasCompletedIntroduction } from './app/desktop-landing/first-boot-appearance';
import { MusicPage } from './app/music/page';
import { VaultPage } from './app/vault/page';
import { ReadPage, ReadSetupPage } from './app/read/page';
import { BooksPage } from './app/read/books-page';
import { StoriesPage } from './app/read/stories-page';
import { storiesEnabledNow, useStoriesEnabled } from './app/read/story-preferences';
import { appBridge } from './lib/hosts/shell/bridge';
import { supportsReading, supportsReadingSection } from './lib/hosts/shell/reading';
import { RichPresenceSession } from './lib/rich-presence';
import type { WorkspaceSettingAvailability, WorkspaceSettingTarget } from './lib/workspace-settings-search';
import { GlobalAppearance, GlobalSettingsDialog } from './components/shell/global-settings';
import { DiscordShareHost } from './components/media/discord-share';
import { startScheduledBackups } from './lib/backup/scheduled-runner';
import { TsugiReleasePrompt } from './components/shell/tsugi-release-prompt';

/** The web app served at the Jellyfin API's `/web`. */
export default function JellyfinWebApp() {
  React.useLayoutEffect(() => {
    const html = document.documentElement;
    document.body.classList.add('jellyfin-web');
    html.dataset.host = currentHost().name;
    if (kaiEdition) html.dataset.edition = 'kai';
    return () => {
      document.body.classList.remove('jellyfin-web');
      delete html.dataset.host;
      if (kaiEdition) delete html.dataset.edition;
    };
  }, []);
  useStableScrollbar();
  useNoFileDrops();
  const { i18n } = useLingui();
  const rtl = isRtl(i18n.locale);
  return (
    <DirectionProvider dir={rtl ? 'rtl' : 'ltr'}>
      <ThemeProvider attribute="class" defaultTheme="dark" forcedTheme="dark">
        <MotionConfig reducedMotion="user">
          <Toaster
            // It reads its props once.
            key={rtl ? 'rtl' : 'ltr'}
            dir={rtl ? 'rtl' : 'ltr'}
            swipeDirections={['top', rtl ? 'left' : 'right']}
            containerAriaLabel={t`Notifications`}
            offset={{ top: 'calc(24px + env(safe-area-inset-top))' }}
            mobileOffset={{ top: 'calc(16px + env(safe-area-inset-top))' }}
          />
          {!__STANDALONE__ && <PageBackground router={webRouter} />}
          <ThemeStyles />
          <InputSetup router={webRouter} />
          {shellHost() && <ShellSetup />}
          {currentHost().name === 'desktop' && <><WindowControls /><TsugiReleasePrompt /></>}
          {__STANDALONE__ ? <Standalone /> : <Served />}
        </MotionConfig>
      </ThemeProvider>
    </DirectionProvider>
  );
}

/**
 * Keeps the page's own scrollbar on every screen, since an embedded engine can
 * drop the gutter an overlay's scroll lock reserves, and a see-through page
 * shows the empty gutter as a strip of the video surface.
 */
function useStableScrollbar() {
  React.useEffect(() => {
    const html = document.documentElement;
    html.style.overflowY = 'scroll';
    return () => {
      html.style.overflowY = '';
    };
  }, []);
}

/** A file dropped where nothing takes it would replace the page. */
function useNoFileDrops() {
  React.useEffect(() => {
    const stop = (e: DragEvent) => {
      if (e.dataTransfer?.types.includes('Files')) e.preventDefault();
    };
    window.addEventListener('dragover', stop);
    window.addEventListener('drop', stop);
    return () => {
      window.removeEventListener('dragover', stop);
      window.removeEventListener('drop', stop);
    };
  }, []);
}

function Served() {
  const base = React.useMemo(apiBase, []);
  return <Session base={base} />;
}

/** Picks a server first; changing server comes back here without a reload. */
function Standalone(){
  const desktop=currentHost().name==='desktop';
  const canRead=desktop&&appBridge()?.platform==='windows';
  const requiresSetup=!kaiEdition&&desktop&&appBridge()?.stremioAddons===true;
  const [ready,setReady]=React.useState(()=>!requiresSetup||(canRead&&readReaderFirst()));
  const [readerEntry,setReaderEntry]=React.useState(false);
  if(requiresSetup&&!ready)return <ServerInfoProvider value={NO_SERVER_INFO}>
    <PageBackground router={webRouter} serverActive={false}/>
    <GlobalAppearance/><WatchSetupGate onReady={()=>setReady(true)} onReaderEntry={canRead?()=>{
      saveReaderFirst();completeIntroduction();setReaderEntry(true);setReady(true);
    }:undefined}/><SplashEnd/>
  </ServerInfoProvider>;
  return <StandaloneContent initialArea={readerEntry?'read':undefined}/>;
}
/** Exiting motion trees remain mounted until their fade completes. Do not
 * let a retained workspace start or retain page-owned native previews. */
function WorkspacePresence({ children }: { children: React.ReactNode }) {
  const present = useIsPresent();
  return <PageShown.Provider value={present}>{children}</PageShown.Provider>;
}

/** Retained Music and Reader change visibility in the same commit as the
 * destination. A delayed exit here can paint the old workspace over them. */
function WorkspaceSwitch({desktop, workspaceKey, children}: {desktop:boolean;workspaceKey:string;children:React.ReactNode}) {
  if(desktop)return <div data-ui="desktop-workspace" key={workspaceKey}>{children}</div>;
  return <AnimatePresence mode="wait" initial={false}>
    <motion.div key={workspaceKey} initial={{opacity:0}} animate={{opacity:1}} exit={{opacity:0}} transition={{duration:.18}}>
      <WorkspacePresence>{children}</WorkspacePresence>
    </motion.div>
  </AnimatePresence>;
}

function StandaloneContent({initialArea}:{initialArea?:DesktopArea}) {
  const queryClient = useQueryClient();
  const [base, setBase] = React.useState(currentServer);
  const desktop = currentHost().name === 'desktop';
  React.useEffect(() => desktop ? startScheduledBackups() : undefined, [desktop]);
  const reading = desktop && supportsReadingSection();
  const books = desktop && appBridge()?.platform === 'windows';
  const [readerReady, setReaderReady] = React.useState(supportsReading);
  const [streamingDestination,setStreamingDestination]=React.useState<StreamingDestination|undefined>(()=>desktop?readStreamingDestination():undefined);
  const [area, setAreaState] = React.useState<DesktopArea>(() =>
    initialArea??(!kaiEdition&&desktop&&appBridge()?.stremioAddons&&!hasCompletedIntroduction()&&!(books&&readReaderFirst())?'welcome':
      initialDesktopArea(desktop, !!currentServer(), reading || books, desktop ? readStartupArea() : 'auto',streamingDestination,desktop&&!!appBridge()?.stremioAddons))
  );
  const [preparedWatchEntry,setPreparedWatchEntry]=React.useState<PreparedWatchEntry>();
  const [moviesEntering,setMoviesEntering]=React.useState(false);
  const entryRequest=React.useRef<object|null>(null);
  const setArea=React.useCallback((next:DesktopArea)=>{
    entryRequest.current=null;
    setMoviesEntering(false);
    setPreparedWatchEntry(undefined);
    setAreaState(next);
  },[]);
  const [resumeTarget, setResumeTarget] = React.useState<ResumeTarget | null>(null);
  const [vaultComicTarget, setVaultComicTarget] = React.useState<{jobId:string} | null>(null);
  const consumeVaultComic = React.useCallback((target: {jobId:string}) => setVaultComicTarget(current => current === target ? null : current), []);
  const [musicResumeRows, setMusicResumeRows] = React.useState<ResumeRow[]>([]);
  const consumeResume = React.useCallback((target: ResumeTarget) => setResumeTarget(current => current === target ? null : current), []);
  const [libraryQuery,setLibraryQuery] = React.useState<string|null>(null);
  const [libraryScope,setLibraryScope] = React.useState<LibraryTarget['kind']>();
  const [libraryProvider,setLibraryProvider] = React.useState<'music'|'read'|null>(null);
  const [libraryThemeSearch,setLibraryThemeSearch] = React.useState(false);
  const closeLibrarySearch = React.useCallback(()=>{setLibraryQuery(null);setLibraryScope(undefined);setLibraryProvider(null);setLibraryThemeSearch(false);},[]);
  const [libraryTarget,setLibraryTarget] = React.useState<LibraryTarget|null>(null);
  const consumeLibraryTarget = React.useCallback((target: LibraryTarget)=>setLibraryTarget(value=>value===target?null:value),[]);
  const openLibrarySearch = React.useCallback((query = '', scope?: LibraryTarget['kind'])=>{setLibraryProvider(null);setLibraryThemeSearch(false);setLibraryQuery(query.slice(0,200));setLibraryScope(scope);},[]);
  const [globalSettings, setGlobalSettings] = React.useState(false);
  const [settingsTarget, setSettingsTarget] = React.useState<WorkspaceSettingTarget | null>(null);
  const [readerSettingsBlocked, setReaderSettingsBlocked] = React.useState(false);
  const [musicSettingsBlocked, setMusicSettingsBlocked] = React.useState(false);
  const consumeSettingsTarget = React.useCallback((target: WorkspaceSettingTarget) =>
    setSettingsTarget(current => current === target ? null : current), []);
  const [settingsSection,setSettingsSection]=React.useState<'updates'|undefined>();
  const [readVisited, setReadVisited] = React.useState(area === 'read');
  const openSettings = React.useCallback(() => {setSettingsSection(undefined);setGlobalSettings(true);}, []);
  const openUpdates = React.useCallback(() => {setSettingsSection('updates');setGlobalSettings(true);}, []);
  const storiesEnabled = useStoriesEnabled();
  const [readMode, setReadMode] = React.useState<'manga' | 'books' | 'novels' | 'stories'>(reading ? 'manga' : 'books');
  const readPane = readMode === 'stories' && !storiesEnabled ? (books ? 'books' : 'manga') : readMode;
  React.useEffect(() => { if (readMode !== readPane) setReadMode(readPane); }, [readMode, readPane]);
  // Surface saved cross-media search from the keyboard in Music and Manga.
  // The rail's click and the explicit provider command still run the exact
  // workspace search, without sending the local palette's text to providers.
  function visibleSearchTrigger(selector:string) {
    return Array.from(document.querySelectorAll<HTMLButtonElement>(selector))
      .find(node=>!node.disabled&&node.getClientRects().length&&!node.closest('[hidden],[inert]'));
  }
  function providerSearchTrigger(provider:'music'|'read') {
    return visibleSearchTrigger(`[data-page="${provider}"] [data-rail-primary="search"]`);
  }
  function animeThemeSearchTrigger() {
    return visibleSearchTrigger('[data-page="music"] [data-ui="anime-music"] button[data-anime-theme-search]');
  }
  React.useEffect(()=>{
    const provider=area==='music'?'music':area==='read'&&readPane==='manga'&&readerReady?'read':null;
    if(!desktop||!provider||globalSettings||libraryQuery!==null)return;
    function shortcut(event:KeyboardEvent){
      if(!provider||event.defaultPrevented||event.isComposing||event.repeat||!(event.ctrlKey||event.metaKey)||event.altKey||event.shiftKey||event.key.toLowerCase()!=='k')return;
      if(Array.from(document.querySelectorAll('dialog[open],[role="dialog"][aria-modal="true"]')).some(node=>node.getClientRects().length&&!node.closest('[hidden],[inert],[aria-hidden="true"]')&&getComputedStyle(node).visibility==='visible'))return;
      if(!providerSearchTrigger(provider))return;
      event.preventDefault();
      setLibraryProvider(provider);setLibraryThemeSearch(provider==='music'&&!!animeThemeSearchTrigger());setLibraryQuery('');
    }
    window.addEventListener('keydown',shortcut,true);
    return ()=>window.removeEventListener('keydown',shortcut,true);
  },[desktop,area,readPane,readerReady,globalSettings,libraryQuery]);
  const librarySourceActions=libraryProvider?[
    ...(libraryThemeSearch?[{id:'themes',label:t`Find anime themes`,
      open:()=>{closeLibrarySearch();requestAnimationFrame(()=>animeThemeSearchTrigger()?.click());}}]:[]),
    {id:libraryProvider,label:libraryProvider==='music'?t`Search music providers`:t`Search manga sources`,
      open:()=>{const provider=libraryProvider;closeLibrarySearch();requestAnimationFrame(()=>providerSearchTrigger(provider)?.click());}},
  ]:undefined;
  const openStories = React.useCallback(() => {
    if (!storiesEnabledNow()) return;
    setResumeTarget(null); setVaultComicTarget(null); setReadMode('stories'); setArea('read');
  }, []);
  const openRead = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setReadVisited(true); setArea('read'); }, []);
  const openBooks = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setReadMode('books'); setArea('read'); }, []);
  const openLightNovels = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setReadMode('novels'); setArea('read'); }, []);
  const openManga = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setReadMode('manga'); setReadVisited(true); setArea('read'); }, []);
  const openVaultComic = React.useCallback((jobId: string) => { openManga(); setVaultComicTarget({jobId}); }, [openManga]);
  const [novelSeriesSearch, setNovelSeriesSearch] = React.useState<{ title: string } | null>(null);
  const consumeNovelSeriesSearch = React.useCallback((intent: { title: string }) => setNovelSeriesSearch(value => value === intent ? null : value), []);
  const openNovelSeriesSearch = React.useCallback((title: string) => {
    const intent = normalizeSeriesIntent(title);
    if (!intent) return;
    openLightNovels();
    setNovelSeriesSearch({ title: intent.title });
  }, [openLightNovels]);
  const [mangaSeriesSearch, setMangaSeriesSearch] = React.useState<{ title: string } | null>(null);
  const consumeMangaSeriesSearch = React.useCallback((intent: { title: string }) => setMangaSeriesSearch(value => value === intent ? null : value), []);
  const openMangaSeriesSearch = React.useCallback((title: string) => {
    const intent = normalizeSeriesIntent(title);
    if (!intent) return;
    openManga();
    setMangaSeriesSearch({ title: intent.title });
  }, [openManga]);
  const [animeMusicIntent, setAnimeMusicIntent] = React.useState<AnimeSeriesIntent | null>(null);
  const consumeAnimeMusicIntent = React.useCallback((intent: AnimeSeriesIntent) => setAnimeMusicIntent(value => value === intent ? null : value), []);
  const [musicLibraryRequest, setMusicLibraryRequest] = React.useState(0);
  const openMusic = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setArea('music'); }, []);
  const [musicSearchIntent,setMusicSearchIntent]=React.useState<MusicWorkspaceIntent|null>(null);
  const consumeMusicSearch=React.useCallback((intent:MusicWorkspaceIntent)=>setMusicSearchIntent(current=>current===intent?null:current),[]);
  const openMusicSearch=React.useCallback((query:string)=>{
    const intent=normalizeSeriesIntent(query);
    if(intent){openMusic();setMusicSearchIntent({query:intent.title});}
  },[openMusic]);
  const openMusicMix=React.useCallback((prompt?:string)=>{openMusic();setMusicSearchIntent({mix:true,prompt});},[openMusic]);
  const [moodMixTitle, setMoodMixTitle] = React.useState<string | null>(null);
  const openMoodMix = React.useCallback((title: string) => setMoodMixTitle(title), []);
  const closeMoodMix = React.useCallback(() => setMoodMixTitle(null), []);
  // Do not navigate away from native video or an active reading/video session
  // just to reveal an otherwise available settings result.
  const canOpenWorkspaceSettings = (area === 'welcome' || area === 'read' && readPane === 'manga' || area === 'music')
    && !readerSettingsBlocked && !musicSettingsBlocked;
  const workspaceSettings: WorkspaceSettingAvailability = {
    'reader-repositories': canOpenWorkspaceSettings && reading && readerReady,
    'music-connect-source': canOpenWorkspaceSettings,
  };
  function openWorkspaceSetting(target: WorkspaceSettingTarget) {
    if (!workspaceSettings[target]) return;
    if (target === 'reader-repositories') openManga();
    else openMusic();
    setSettingsTarget(target);
    setGlobalSettings(false);
  }
  React.useEffect(() => {
    if ((settingsTarget === 'reader-repositories' && (area !== 'read' || readPane !== 'manga')) ||
        (settingsTarget === 'music-connect-source' && area !== 'music')) setSettingsTarget(null);
  }, [area, readPane, settingsTarget]);
  const openAnimeMusicFor = React.useCallback((request: AnimeSeriesIntent) => {
    const intent = normalizeSeriesIntent(request.title, request.malId);
    if (!intent) return;
    openMusic();
    setAnimeMusicIntent(intent);
  }, [openMusic]);
  const openLocalMusic = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setMusicLibraryRequest(value => value + 1); setArea('music'); }, []);
  const [openedAudio, setOpenedAudio] = React.useState<{file: File; playNow: boolean; original?: string} | null>(null);
  const openLocalAudio = React.useCallback((file: File, playNow = false, original?: string) => {
    setResumeTarget(null); setVaultComicTarget(null); setOpenedAudio({file,playNow,original});
    setMusicLibraryRequest(value => value + 1); setArea('music');
  }, []);
  const clearVaultAudio = React.useCallback(() => setOpenedAudio(null), []);
  const [explorerAudio, setExplorerAudio] = React.useState<{token:string;name:string}[]>([]);
  const openingExplorer = React.useRef<string | null>(null);
  const acceptExplorerAudio = ({token,name}: {token:string;name:string}) => {
    if (!/^[0-9a-f]{32}$/.test(token) || !name || name.length>255 || /[/\\:\x00-\x1f]/.test(name)) return;
    setExplorerAudio(pending => pending.length<8 && !pending.some(file=>file.token===token)
      ? [...pending,{token,name}] : pending);
  };
  React.useEffect(() => {
    const next = explorerAudio[0];
    if (!next || openedAudio || openingExplorer.current) return;
    openingExplorer.current = next.token;
    void fetch('/__tsugi_music/open/'+next.token, {
      headers: {'X-Tsugi-Music-Open':'1'}, cache: 'no-store', credentials: 'same-origin',
    }).then(async response => {
      if (!response.ok) throw new Error('Audio unavailable');
      const blob = await response.blob();
      if (!blob.type.startsWith('audio/') || !blob.size || blob.size>128*1024*1024) throw new Error('Audio unavailable');
      const original = response.headers.get('x-tsugi-music-original');
      openLocalAudio(new File([blob],next.name,{type:blob.type}),true,
        original && /^[0-9a-f]{32}$/.test(original) ? original : undefined);
    }).catch(() => toast.error(t`Could not open that audio file.`))
      .finally(() => {
        openingExplorer.current = null;
        setExplorerAudio(files => files.filter(file=>file.token!==next.token));
      });
  }, [explorerAudio,openedAudio,openLocalAudio]);
  React.useEffect(() => appBridge()?.subscribe(message => {
    if (message.type === 'music-original-unavailable') toast.error(t`The original audio file could not be opened in Explorer.`);
  }), []);
  const [vaultTrack, setVaultTrack] = React.useState<{id:string;title:string} | null>(null);
  const openVault = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setVaultTrack(null); setArea('vault'); }, []);
  const openVaultMusic = React.useCallback((track: {id:string;title:string}) => { setResumeTarget(null); setVaultComicTarget(null); setVaultTrack(track); setArea('vault'); }, []);
  const openVideo = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setArea('video'); }, []);
  // Restore only non-secret navigation choices. Native Watch still verifies
  // the active profile and its required setup before revealing the hub.
  const [initialWatchProfile,setInitialWatchProfile]=React.useState<number|undefined>(()=>desktop?readRememberedWatchProfile():undefined);
  const [watchAnimeSearch,setWatchAnimeSearch]=React.useState('');
  const [watchPane,setWatchPane]=React.useState<WatchEntryPane>(()=>rememberedHub(streamingDestination));
  const [watchPlaying,setWatchPlaying]=React.useState(false);
  React.useEffect(() => { if (area !== 'watch' || watchPlaying) closeMoodMix(); }, [area, watchPlaying, closeMoodMix]);
  const [watchResumePane,setWatchResumePane]=React.useState<'hubs'|'home'|'anime'>(()=>rememberedHub(streamingDestination));
  const confirmWatchProfile=React.useCallback((id:number|undefined)=>{setInitialWatchProfile(id);saveRememberedWatchProfile(id);},[]);
  const confirmStreamingDestination=React.useCallback((destination:StreamingDestination)=>{
    setStreamingDestination(destination);saveStreamingDestination(destination);
  },[]);
  const confirmHub=React.useCallback((pane:'home'|'anime')=>{
    setWatchResumePane(pane);confirmStreamingDestination(pane);
  },[confirmStreamingDestination]);
  const openPreferredServer=React.useCallback(()=>{
    if(base)confirmStreamingDestination('server');
    openVideo();
  },[base,confirmStreamingDestination,openVideo]);
  const openWatchPane=React.useCallback((pane:WatchEntryPane,profileId?:number)=>{if(kaiEdition){openVideo();navigate(pane==='anime'?'/kai/anime':to.home);return;}if(profileId!==undefined)setInitialWatchProfile(profileId);setResumeTarget(null);setVaultComicTarget(null);setWatchAnimeSearch('');setWatchPane(pane);setArea('watch');},[openVideo]);
  const openAnimeSearch=React.useCallback((title:string)=>{if(kaiEdition){openVideo();navigate(to.search(title));return;}openWatchPane('anime');setWatchAnimeSearch(title);},[openWatchPane,openVideo]);
  const openMovies=React.useCallback((profileId?:number)=>{
    if(moviesEntryArea(!!base,!!appBridge()?.stremioAddons,streamingDestination)==='video'){openPreferredServer();return;}
    const id=initialWatchProfile??validWatchProfile(profileId);
    if(area==='watch'||id===undefined||watchResumePane==='hubs'){openWatchPane(watchResumePane,id);return;}
    if(entryRequest.current)return;
    const request={};entryRequest.current=request;setMoviesEntering(true);
    void prepareWatchEntry(id).then(prepared=>{
      if(entryRequest.current!==request)return;
      // Commit the verified hub and hide the previous one in the same render.
      openWatchPane(watchResumePane,id);
      setPreparedWatchEntry(prepared);
    });
  },[area,base,openPreferredServer,openWatchPane,watchResumePane,streamingDestination,initialWatchProfile]);
  const openServerSearch=React.useCallback((title:string)=>{openVideo();navigate(to.search(title));},[openVideo]);
  const openWelcome = React.useCallback(() => { setResumeTarget(null); setVaultComicTarget(null); setArea('welcome'); }, []);
  const openVideoDownloads = React.useCallback(() => { openVideo(); navigate(to.downloads); }, [openVideo]);
  const openResume = React.useCallback((target: ResumeTarget) => {
    if (target.kind === 'book' && books) openBooks();
    else if (target.kind === 'manga' && reading && readerReady) openManga();
    else if (target.kind === 'novel' && books) { setNovelSeriesSearch(null); openLightNovels(); }
    else if (target.kind === 'watch' && !kaiEdition && appBridge()?.stremioAddons) openWatchPane('continue', target.profileId);
    else if (target.kind === 'music') openMusic();
    else return;
    setResumeTarget({...target});
  }, [books, reading, readerReady, openBooks, openManga, openLightNovels, openWatchPane, openMusic]);
  const openLibraryResult = React.useCallback(async ({target}: LibrarySearchRecord, signal:AbortSignal)=>{
    switch(target.kind){
      case 'watch': {
        const item=await savedWatchRecord(target);
        if(!item||signal.aborted)return false;
        if(kaiEdition){openVideo();navigate(to.search(item.name));return true;}
        openWatchPane('home',target.profileId);
        break;
      }
      case 'manga':
        if(!reading||!readerReady)return false;
        setMangaSeriesSearch(null);
        openManga();
        break;
      case 'novel':
        if(!books)return false;
        setNovelSeriesSearch(null);
        openLightNovels();
        break;
      case 'book':
        if(!books)return false;
        openResume(target);
        return true;
      case 'playlist': openMusic();break;
      case 'vault': openVault();break;
    }
    setLibraryTarget({...target});
    return true;
  },[reading,readerReady,books,openWatchPane,openVideo,openManga,openLightNovels,openResume,openMusic,openVault]);
  React.useEffect(()=>{
    if(!libraryTarget)return;
    const destination=libraryTarget.kind==='watch'?'watch':libraryTarget.kind==='playlist'?'music':libraryTarget.kind==='vault'?'vault':'read';
    if(area!==destination)consumeLibraryTarget(libraryTarget);
  },[area,libraryTarget,consumeLibraryTarget]);
  const areaActions = React.useMemo(
    () => ({ moviesEntering, openWelcome, openMusic, openVideo, openMovies, openMusicSearch, openMusicMix, openMoodMix, openServerSearch, openAnimeMusicFor, openNovelSeriesSearch: books ? openNovelSeriesSearch : undefined, openMangaSeriesSearch: reading && readerReady ? openMangaSeriesSearch : undefined, openAnimeSearch: kaiEdition || appBridge()?.stremioAddons ? openAnimeSearch : undefined, openWatchPane: !kaiEdition && appBridge()?.stremioAddons ? openWatchPane : undefined, openSettings, openUpdates, openResume, openLibrarySearch, libraryTarget, consumeLibraryTarget, resumeTarget, consumeResume, vaultComicTarget, consumeVaultComic, musicResumeRows, readerReady, openVault, openVaultMusic, openLocalMusic, openLocalAudio, openVideoDownloads, openRead: reading || books ? openRead : undefined, openBooks: books ? openBooks : undefined, openLightNovels: books ? openLightNovels : undefined, openStories: (reading || books) && storiesEnabled ? openStories : undefined, openManga: reading ? openManga : undefined, openVaultComic: reading ? openVaultComic : undefined }),
    [moviesEntering, openWelcome, openMusic, openVideo, openMovies, openMusicSearch, openMusicMix, openMoodMix, openServerSearch, openAnimeSearch, openAnimeMusicFor, openMangaSeriesSearch, openNovelSeriesSearch, openWatchPane, openSettings, openUpdates, openResume, openLibrarySearch, libraryTarget, consumeLibraryTarget, resumeTarget, consumeResume, vaultComicTarget, consumeVaultComic, musicResumeRows, readerReady, openVault, openVaultMusic, openLocalMusic, openLocalAudio, openVideoDownloads, openRead, reading, books, openBooks, openLightNovels, openManga, openVaultComic, storiesEnabled, openStories]
  );
  // Who's watching, asked across the saved servers.
  const [picking, setPicking] = React.useState(() => {
    const here = currentServer();
    return !!here && pickerServers(here).length > 0 && asksWho(here);
  });
  // A linked server fills in the add form; it never connects on its own.
  const [linked, setLinked] = React.useState<string | null>(null);
  const [asking, setAsking] = React.useState<string | null>(null);

  const choose = React.useCallback((server: SavedServer) => {
    enterServer(server);
    setLinked(null);
    setPicking(false);
    setBase(server.base);
    if(desktop&&appBridge()?.stremioAddons)confirmStreamingDestination('server');
  }, [desktop,confirmStreamingDestination]);
  const leave = React.useCallback(() => {
    leaveServer();
    navigate(to.home, { replace: true });
    queryClient.clear();
    setPicking(false);
    setBase(null);
  }, [queryClient]);
  const openServer = React.useCallback(
    (server: SavedServer) => {
      if (server.base === base) return setPicking(false);
      leave();
      choose(server);
    },
    [base, choose, leave]
  );
  const askAll = React.useCallback(() => setPicking(true), []);

  const from = base ? serverAddress(base) : '';
  const adding = asking ? serverAddress(asking) : '';
  const confirmLeave = useConfirmationDialog({
    title: t`Add a server`,
    description: !asking
      ? undefined
      : base
        ? t`Leave ${from} to add ${adding}?`
        : t`Leave this server to add ${adding}?`,
    actionText: t`Continue`,
    onConfirm: () => {
      setLinked(asking);
      leave();
    },
  });
  const openConfirm = confirmLeave.open;
  const [switching, setSwitching] = React.useState<SavedServer | null>(null);
  const target = switching ? serverAddress(switching.base) : '';
  const confirmSwitch = useConfirmationDialog({
    title: t`Switch server`,
    description: switching
      ? t`Leave ${from} to open this on ${target}?`
      : undefined,
    actionText: t`Continue`,
    onConfirm: () => {
      if (!switching) return;
      leave();
      choose(switching);
    },
  });
  const openSwitch = confirmSwitch.open;
  useShellLinks((raw) => {
    const link = parseAppLink(raw);
    if (!link) return void toast.error(t`The app cannot open that link`);
    // Deep links that target video must reveal the video shell first.
    openVideo();
    if (link.kind === 'route') return navigate(link.path);
    if (link.kind === 'party') return party.hold(link.invite);
    if (link.kind === 'remote') {
      const { command, server } = link;
      if (!server || (base && sameServer(server, base)))
        return sendRemote(command);
      holdRemote(command, server);
      const saved = savedServers().find((s) => sameServer(s.base, server));
      if (saved && !base) return choose(saved);
      if (saved) {
        setSwitching(saved);
        return openSwitch();
      }
      if (!base) return setLinked(server);
      setAsking(server);
      return openConfirm();
    }
    if (!base) return setLinked(link.address);
    setAsking(link.address);
    openConfirm();
  }, acceptExplorerAudio);

  return (
    <DesktopAreaContext.Provider value={desktop ? areaActions : null}>
      <>
      <PageBackground router={webRouter} serverActive={!desktop || (area === 'video' && !!base && !picking)} />
      {desktop && <><RichPresenceSession /><GlobalAppearance /><DiscordShareHost /><GlobalSettingsDialog open={globalSettings} initialSection={settingsSection} onClose={() => setGlobalSettings(false)} hasReadSection={reading || books} workspaceSettings={workspaceSettings} onOpenWorkspaceSetting={openWorkspaceSetting} /></>}
      {desktop && libraryQuery !== null && <LocalLibrarySearch initialQuery={libraryQuery} initialScope={libraryScope} books={books} readerReady={readerReady} sourceActions={librarySourceActions} onClose={closeLibrarySearch} onOpen={openLibraryResult} />}
      <WorkspaceSwitch desktop={desktop} workspaceKey={desktop && area !== 'video' ? area : (picking && base ? 'picker' : (base ?? 'servers'))}>
          {desktop && area === 'welcome' ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <DesktopLandingPage openVideo={openVideo} openWatch={!kaiEdition && appBridge()?.stremioAddons?openMovies:undefined} openMusic={openMusic} openRead={reading || books ? openRead : undefined} openVault={openVault} />
              <SplashEnd />
            </ServerInfoProvider>
          ) : desktop && !kaiEdition && area === 'watch' ? (
            <ServerInfoProvider value={NO_SERVER_INFO}><DirectWatchPage preparedEntry={preparedWatchEntry} openWelcome={openWelcome} openVideo={openPreferredServer} initialPane={watchPane} initialAnimeSearch={watchAnimeSearch} initialProfileId={initialWatchProfile} onProfileSelected={confirmWatchProfile} onHubSelected={confirmHub} onVideoActive={setWatchPlaying} settingsOpen={globalSettings} /><SplashEnd /></ServerInfoProvider>
          ) : desktop && area === 'read' && (reading || books) ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              {readPane === 'stories' ? <StoriesPage /> : readPane === 'books' || readPane === 'novels' ? <BooksPage key={readPane} shelf={readPane} seriesSearch={readPane === 'novels' ? novelSeriesSearch : null} onSeriesSearchOpened={consumeNovelSeriesSearch} /> : !readerReady && <ReadSetupPage openBooks={books ? openBooks : undefined} openLightNovels={books ? openLightNovels : undefined} openWelcome={openWelcome} onReady={() => { setReaderReady(true); setReadVisited(true); }} />}
              <SplashEnd />
            </ServerInfoProvider>
          ) : desktop && area === 'vault' ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <VaultPage track={vaultTrack} />
              <SplashEnd />
            </ServerInfoProvider>
          ) : desktop && area === 'music' ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <SplashEnd />
            </ServerInfoProvider>
          ) : picking && base ? (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <SharedPicker base={base} onOpen={openServer} onManage={leave} openMusic={desktop ? openMusic : undefined} />
            </ServerInfoProvider>
          ) : base ? (
            <Session
              base={base}
              changeServer={leave}
              askAll={pickerServers(base).length > 0 ? askAll : undefined}
            />
          ) : (
            <ServerInfoProvider value={NO_SERVER_INFO}>
              <ServersPage key={linked} onChoose={choose} address={linked} openMusic={desktop ? openMusic : undefined} />
              <SplashEnd />
            </ServerInfoProvider>
          )}
      </WorkspaceSwitch>
      {desktop && reading && readerReady && (area === 'read' || readVisited) && (
        <ServerInfoProvider value={NO_SERVER_INFO}>
          <div hidden={area !== 'read' || readPane !== 'manga'} inert={area !== 'read' || readPane !== 'manga'}><ReadPage visible={area === 'read' && readPane === 'manga'} releaseChapter={area === 'video' || area === 'watch'} seriesSearch={mangaSeriesSearch} onSeriesSearchOpened={consumeMangaSeriesSearch} settingsTarget={globalSettings ? null : settingsTarget} onSettingsTargetOpened={consumeSettingsTarget} onSettingsNavigationBlocked={globalSettings ? setReaderSettingsBlocked : undefined} /></div>
        </ServerInfoProvider>
      )}
      {desktop && (
        <ServerInfoProvider value={NO_SERVER_INFO}>
          <MusicPage
            visible={area === 'music'}
            playbackAllowed={allowsMusicPlayback(area,watchPlaying) && !(area === 'read' && readPane === 'stories')}
            reading={area === 'read' || area === 'vault'}
            watchCompanion={area === 'watch' && !watchPlaying}
            moodMixTitle={area === 'watch' && !watchPlaying ? moodMixTitle : null}
            onMoodMixClosed={closeMoodMix}
            searchIntent={musicSearchIntent}
            onSearchIntentOpened={consumeMusicSearch}
            libraryRequest={musicLibraryRequest}
            settingsTarget={globalSettings ? null : settingsTarget}
            onSettingsTargetOpened={consumeSettingsTarget}
            onSettingsNavigationBlocked={globalSettings ? setMusicSettingsBlocked : undefined}
            seriesIntent={animeMusicIntent}
            onSeriesIntentOpened={consumeAnimeMusicIntent}
            vaultAudio={openedAudio?.file ?? null}
            playOpenedAudio={openedAudio?.playNow ?? false}
            openedAudioOriginal={openedAudio?.original}
            musicNetworkProfile={initialWatchProfile ?? 1}
            onVaultAudioImported={clearVaultAudio}
            onResumeRows={setMusicResumeRows}
            openVideo={openVideo}
            openWelcome={openWelcome}
          />
        </ServerInfoProvider>
      )}
      <ConfirmationDialog {...confirmLeave} />
      <ConfirmationDialog {...confirmSwitch} />
      </>
    </DesktopAreaContext.Provider>
  );
}

function SharedPicker({
  base,
  onOpen,
  onManage,
  openMusic,
}: {
  base: string;
  onOpen: (server: SavedServer) => void;
  onManage: () => void;
  openMusic?: () => void;
}) {
  const queryClient = useQueryClient();
  const profiles = usePickerProfiles(base);
  if (!profiles.some((p) => p.server.base === base)) return <LoadingOverlay />;
  return (
    <>
      <UserPicker
        users={profiles.flatMap((p) => (p.state === 'ready' ? p.users : []))}
        servers={profiles.flatMap((p) => (p.state === 'ready' ? [] : [p]))}
        onPick={async ({ user, server }, secret) => {
          if (await enterOn(server!.base, user.Id!, secret))
            queryClient.removeQueries({ queryKey: ['jf'] });
          onOpen(server!);
        }}
        onOpenServer={onOpen}
        links={[
          { label: t`Manage servers`, dockAction: 'manage-servers', onClick: onManage },
          ...(openMusic && !kaiEdition ? [{ label: t`Music`, onClick: openMusic }] : []),
        ]}
      />
      <SplashEnd />
    </>
  );
}

function Session({
  base,
  changeServer: leave,
  askAll,
}: {
  base: string;
  changeServer?: () => void;
  askAll?: () => void;
}) {
  const desktopKai = kaiEdition && currentHost().name === 'desktop';
  const { phase, signIn, signInWithQuickConnect, switchUser, signOut, retry } =
    useSessionPhase(base, askAll, desktopKai);
  const changeServer = leave ?? currentHost().selectServer;

  React.useEffect(() => currentHost().start?.({ base }), [base]);

  const ready = phase.kind === 'ready' ? phase : null;
  // Built anew in another language, as some text is written outside React.
  const { i18n } = useLingui();
  const anonymous = React.useMemo(() => new JellyfinClient(base), [base]);
  const infoQuery = useServerInfoQuery(
    phase.kind === 'ready' || phase.kind === 'picking'
      ? phase.client
      : anonymous
  );
  const branding = phase.kind === 'picking' ? phase.branding : undefined;
  const info = React.useMemo(
    () => ({ ...(infoQuery.data ?? NO_SERVER_INFO), ...branding }),
    [infoQuery.data, branding]
  );
  React.useEffect(() => {
    document.title = currentHost().name === 'desktop' ? (kaiEdition ? t`Tsugi Kai` : t`Tsugi`) : (info.name || 'AIOStreams');
  }, [info.name]);
  React.useEffect(() => {
    if (ready) currentHost().signedIn?.(ready.client);
  }, [ready]);

  const waiting =
    phase.kind === 'loading' ||
    (phase.kind === 'signed-out' && infoQuery.isLoading);
  let screen: React.ReactNode;
  switch (phase.kind) {
    case 'loading':
      screen = <LoadingOverlay />;
      break;
    case 'unreachable':
      screen = (
        <Unreachable
          address={serverAddress(base)}
          onRetry={retry}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'signed-out':
      // The form asks for what this server takes, so it waits to know.
      screen = infoQuery.isLoading ? (
        <LoadingOverlay />
      ) : infoQuery.isError ? (
        <Unreachable
          address={serverAddress(base)}
          onRetry={() => void infoQuery.refetch()}
          onChangeServer={changeServer}
        />
      ) : (
        <SignInScreen
          client={anonymous}
          defaultUsername={
            info.features.configSignIn && !info.pinSignIn
              ? pickerAccount(base)
              : ''
          }
          onSignIn={signIn}
          onQuickConnect={signInWithQuickConnect}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'picking':
      screen = (
        <UserPicker
          users={phase.users}
          onPick={(user, secret) => phase.choose(user.user.Id!, secret)}
          onChangeServer={changeServer}
        />
      );
      break;
    case 'ready':
      screen = (
        <SessionProvider
          client={phase.client}
          user={phase.user}
          switchUser={switchUser}
          signOut={signOut}
          changeServer={changeServer}
        >
          {desktopKai ? (
            <>
              {/* The router publishes its first match after mounting. Until
                  it renders real DOM, keep the same loading indicator. The
                  sibling selector swaps it with the destination in one
                  paint, even if React commits an empty router first. */}
              <div data-ui="kai-router-entry" className="contents peer/kai-entry">
                <RouterProvider router={webRouter} />
              </div>
              <LoadingOverlay className="hidden peer-empty/kai-entry:flex" />
            </>
          ) : <RouterProvider router={webRouter} />}
          {/* Inside a session, which its report is sent through. */}
          {shellHost() && <CrashReportDialog />}
        </SessionProvider>
      );
      break;
  }

  return (
    <ServerInfoProvider value={info}>
      <ServerStyles />
      {/* Desktop Kai switches entire workspaces in one commit. A second
          session-wide fade hides the newly mounted shell (including its
          loading indicator) and leaves only the native titlebar visible. */}
      {desktopKai ? <div key={`${ready ? `ready-${ready.user.Id}` : phase.kind}-${i18n.locale}`}>{screen}{!waiting && <SplashEnd />}</div> : <AnimatePresence mode="wait">
        <motion.div
          key={`${ready ? `ready-${ready.user.Id}` : phase.kind}-${i18n.locale}`}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.18 }}
        >
          {screen}
          {!waiting && <SplashEnd />}
        </motion.div>
      </AnimatePresence>}
    </ServerInfoProvider>
  );
}
