import { captureWorkspaceLight } from '@/lib/artwork/workspace-light';
import type { WorkspaceSettingTarget } from '@/lib/workspace-settings-search';
import { WatchIcon } from '@/components/shell/watch-icons';
import { SearchAction } from '@/components/shell/search-controls';
import { Select } from '@aiostreams/ui/select';
import { FiMoreHorizontal } from 'react-icons/fi';
import { musicShare } from '@/lib/discord-share-model';
import { ProviderMark, ProviderArtwork } from '@/components/provider-mark';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { BrushDisc as BiDisc, BrushSearch as BiSearch, BrushPlug as BiPlug, BrushClose as FiX, BrushPlus as FiPlus } from '@/components/tsugi-icons';
import { TransportGlyph } from './transport-glyph';
import React from 'react';
import { useReadingAudioDemand, useReadingAudioSource } from '@/components/reading-cat';
import { toast } from 'sonner';
import { QueueTrackMenu, QueueTrackContext, catalogueNavigationActions, eclipseCatalogueOpener, type CatalogueOpener } from './queue-track-menu';
import { initialMusicNavigation, pushMusicRoute, stepMusicRoute, type MusicTab, type MusicVisit, type MusicLibraryVisit, type MusicSearchVisit, type MusicCollectionSnapshot, type MusicNavigation } from '@/lib/music/navigation';
import { useMediaPresence } from '@/lib/rich-presence';
import { musicPresenceArtwork } from '@/lib/presence-artwork';
import './offcut-type.css';
import './oto.css';
import './music-source-controls.css';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';


import {
  loadAddon, loadStore, desktopStoreSuggestions, manifestUrlFor, safeCatalogueLinks, isEclipseTrackUnavailable,
  type EclipseCatalogItem, type EclipseStoreEntry, type EclipseTrack, type EclipseSearchResults, type EclipseStream,
} from '@/lib/music/eclipse';
import {
  readMusicSources, remembersMusicSources, saveMusicSources, youtubeMusicConnection, YOUTUBE_MUSIC_ID,
  soundcloudMusicConnection, SOUNDCLOUD_MUSIC_ID, nativeMusicKind, nativeMusicSourceId,
  type MusicConnection,
} from '@/lib/music/connections';
import { SourceHealthBadge, SourceHealthCheck } from '@/components/shell/source-health';
import { healthSource, readHealthFailure, sourceHealth } from '@/lib/source-health';
import { providerFor, clearYouTubeMusicMetadata } from '@/lib/music/providers';
import { mountAddonHls } from '@/lib/music/eclipse-hls';
import { storage } from '@/lib/storage';
import { LOCAL_QUEUE_SOURCE, MUSIC_QUEUE_KEY, musicQueueSnapshot, playlistFromMusicQueue } from '@/lib/music/queue-persistence';
import { isVideoRecording, stableMediaDuration } from '@/lib/music/lyrics';
import { useMusicTrackResume } from './use-music-track-resume';
import { droppedMusicFiles,isMusicAudioFile } from '@/lib/music/audio-drop';
import { bindMusicOutput } from '@/lib/music/browser-output';
import { WindowsMusicSettings } from './windows-music-settings';
import { MusicNetworkSource } from './music-network-source';
import { MusicWebDavSource } from './music-webdav-source';
import { disconnectMusicNetwork, isNetworkMusicSource, MUSIC_NETWORK_SOURCE_ID, prepareMusicNetworkTrack, supportsMusicNetwork, WEBDAV_MUSIC_SOURCE_ID } from '@/lib/hosts/shell/music-network';
import { disconnectWebDavMusic } from '@/lib/hosts/shell/music-webdav';
import { readLocalAudioMetadata,readLocalLyrics } from '@/lib/music/local-audio-metadata';
import type { TrackLyrics } from '@/lib/music/lyrics';
import { PlayerSettingChoice } from './player-setting-choice';
import { BrowserMusicOutputSettings } from './audio-output-settings';
import { NativeMusicOutputSettings } from './native-music-output-settings';
import { DlnaMusicSettings } from './dlna-music-settings';
import { DEFAULT_NATIVE_OUTPUT, type NativeMusicOutput } from '@/lib/music/native-output';
import { musicPlaybackGain } from '@/lib/music/perceptual-volume';
import { nativePrefetchNetworkAllowed, observeNativePrefetchNetwork } from '@/lib/music/native-prefetch-network';
import { recordingAlbumCover, nativeYouTubeTarget, nextNativeYouTubeTarget, shouldPrefetchNativeTrack, nativeCrossfadeIndex, nativeCrossfadeSeconds, matchesNativeCrossfadeOffer, matchesNativeGaplessTransition, YOUTUBE_SEARCH_FILTERS, type NativeCrossfadeIntent, type NativeCrossfadeSeconds, type YouTubeSearchFilter } from '@/lib/music/youtube-music';
import { requestYouTubeMusic, supportsYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { supportsDeezerMetadata } from '@/lib/hosts/shell/deezer-metadata';
import { supportsSoundCloudMusic } from '@/lib/hosts/shell/soundcloud-music';
import { publicSoundCloudId } from '@/lib/music/soundcloud';
import { appBridge, type ShellMessage } from '@/lib/hosts/shell/bridge';
import { decoderAudioBadges, providerAudioBadges, type AudioBadge } from '@/lib/music/audio-format';
import { activeAudioBadgePack, readAudioBadgePreferences, saveAudioBadgePreferences, type AudioBadgePreferences } from '@/lib/music/audio-badge-pack';
import { MusicPlayer, type RepeatMode } from './player';
import { AddToPlaylistDialog, type PlaylistDestination, type PlaylistPick } from './add-to-playlist-dialog';
import { TrackInformation, type TrackInformationState } from './track-information';
import type { CardContextAction } from '@/components/media/card-context-menu';
import { ListeningDesk } from './listening-desk';
import { InkVideoSearch, InkWorkspace } from './ink-workspace';
import { INK_RADIO_SOURCE, inkStation, inkStationTrack, type InkStation } from '@/lib/music/ink';
import { useMotionAllowed } from './player-visuals';
import { useBrowserAudioMeter } from './use-browser-audio-meter';
import { MusicArtwork, PlayingArtwork } from './music-artwork';
import { artworkAccentVariables } from '@/lib/music/artwork-accent';
import { musicBrainzSearchQuery } from '@/lib/music/musicbrainz';
import { useMusicArtworkAccent } from './use-artwork-accent';
import { observeMiniPlayerInset } from './mini-player-inset';
import { RecentAudioSettings, YouTubeQualitySettings, YouTubeSessionSettings } from './youtube-session-settings';
import { moveUpcoming, removeUpcoming, clearUpcoming, queueTracks, enqueueTracks, nextQueueIndex, eclipseAutoMixNextIndex, withoutUpcomingAutoMix, withoutUpcomingSearch, consumeQueuePriority, type QueueEntry, type QueueMode } from '@/lib/music/queue';
import { ImportedPlaylistMatches, pendingImportedQueue, importedCandidateOrder, firstPlayableImportedEntry,
  commitImportedSelection, importedLookahead, resolvedImportedEntry } from '@/lib/music/imported-playlist';
import { MusicLibrary } from './library';
import { MusicMixBuilder, type MixTrack } from './music-mix-builder';
import { useRememberedMusicFolder } from './use-remembered-folder';
import { readFollowedArtists, writeArtistFollowing, type FollowedArtist } from '@/lib/music/followed-artists';
import { listVaultAudio, getVaultAudioFile, removeVaultAudio, VAULT_AUDIO_CHANGED, type VaultAudioEntry } from '@/lib/music/vault-audio';
import {
  createBrowserAudioGraph, readAudioProfile, saveAudioProfile,
  setBrowserEqualizer, nativeDspMode, type AudioProfile, type BrowserAudioGraph,
} from '@/lib/music/audio-profiles';
import {
  findLocalPlaylistMatch, findImportedTrackMatch, isTransferredTrack,
  readMusicLibrary, saveMusicLibrary, saveMusicCollection, saveMusicTracks, sameMusicCollection, isSavedMusicTrack,
  findMusicPlaylistMemberships, createMusicPlaylist, addToMusicPlaylist,
  savedTrack, type MusicPlaylist, type SavedMusicTrack,
} from '@/lib/music/library';
import { TsugiRail } from '@/components/shell/tsugi-rail';
import { BrushSearch, BrushDownload, BrushHeart, BrushLeft, BrushRight, BrushRefresh, BrushMinus, BrushExpand } from '@/components/tsugi-icons';
import { useDesktopArea, type MusicWorkspaceIntent } from '@/lib/desktop-area';
import { MusicCollection, MusicDiscover, MusicRecommendations, type PlayCollection } from './browse';
import { AnimeMusic } from './anime-music';
import type { AnimeSeriesIntent } from '@/lib/anime-series-links';
import { useDiscoverSuggestions, useMusicSuggestions } from './use-music-suggestions';
import { eclipseAutoMixTracks, eclipseSearchQueue, hasAnimeCredit, radioContinuation, sameMixSong } from '@/lib/music/suggestions';
import { soundtrackContext } from '@/lib/music/soundtrack-context';
import { recommendationArtistName, resolveRecommendationArtist, recommendationAlbumName, resolveRecommendationAlbum } from '@/lib/music/recommendation-artist';
import { rememberMusicSearch, suggestMusicSearches, type RecentMusicSearches } from '@/lib/music/search-recent';
import { exactDiscoveryTrack } from '@/lib/music/metadata-discovery';
import { eclipseSource, recordingSearchQuery, resolveEclipseFallback } from '@/lib/music/playback-fallback';
import { musicResumeRows, type ResumeRow } from '@/lib/up-next';
import { clearSmartPlayHistory, readSmartActivity, smartLibraryTracks, storeSmartActivity, updateSmartActivity } from '@/lib/music/smart-playlists';
import { makeRecentPlay, mergeRecentPlays, readRecentPlays, storeRecentPlays, type RecentMusicPlay } from '@/lib/music/history';

const SAVED_PLAYLIST_ID = 'tsugi-saved-tracks';
const RAIL_ALBUM_PREVIEW_COUNT = 3;
type BrowserAudioMode = 'local' | 'cors' | 'direct' | 'hls' | 'hls-direct';
const isHlsAudioMode = (mode?: BrowserAudioMode) => mode === 'hls' || mode === 'hls-direct';
const bypassBrowserGraph = (mode?: BrowserAudioMode) => mode === 'direct' || mode === 'hls-direct';
type BrowserPlayback = { request: number; mode: BrowserAudioMode; ready: boolean; autoPlay: boolean };
type BrowserSession = { request: number; mode: BrowserAudioMode; shouldPlay: boolean; resumeAt: number | null; history?: { sourceId: string; track: EclipseTrack; recorded: boolean } };

/** Music lives outside the AIOStreams/Jellyfin session. */
export function MusicPage({
  visible,
  playbackAllowed,
  reading,
  watchCompanion=false,
  moodMixTitle,
  onMoodMixClosed,
  searchIntent,
  onSearchIntentOpened,
  libraryRequest = 0,
  seriesIntent,
  onSeriesIntentOpened,
  vaultAudio = null,
  playOpenedAudio = false,
  openedAudioOriginal,
  musicNetworkProfile = 1,
  onVaultAudioImported,
  onResumeRows,
  settingsTarget,
  onSettingsTargetOpened,
  onSettingsNavigationBlocked,
}: {
  openVideo(): void;
  openWelcome(): void;
  visible: boolean;
  playbackAllowed: boolean;
  reading: boolean;
  watchCompanion?: boolean;
  moodMixTitle?: string|null;
  onMoodMixClosed?(): void;
  searchIntent?: MusicWorkspaceIntent|null;
  onSearchIntentOpened?: (intent:MusicWorkspaceIntent)=>void;
  libraryRequest?: number;
  seriesIntent?: AnimeSeriesIntent | null;
  onSeriesIntentOpened?: (intent: AnimeSeriesIntent) => void;
  vaultAudio?: File | null;
  playOpenedAudio?: boolean;
  openedAudioOriginal?: string;
  musicNetworkProfile?: number;
  onVaultAudioImported?: () => void;
  onResumeRows?: (rows: ResumeRow[]) => void;
  settingsTarget?: WorkspaceSettingTarget | null;
  onSettingsTargetOpened?: (target: WorkspaceSettingTarget) => void;
  onSettingsNavigationBlocked?: (blocked: boolean) => void;
}) {
  const desktopArea = useDesktopArea();
  const lastVaultAudio = React.useRef<File | null>(null);
  const [store, setStore] = React.useState<EclipseStoreEntry[]>([]);
  const [storeError, setStoreError] = React.useState('');
  const [storeLoading, setStoreLoading] = React.useState(true);
  const [manifestInput, setManifestInput] = React.useState('');
  const [connections, setConnections] = React.useState<MusicConnection[]>(readMusicSources);
  const [fallbackEnabled, setFallbackEnabled] = React.useState(() => storage.get<boolean>('tsugi-eclipse-playback-fallback-v1') !== false);
  const connectedSources = React.useRef(connections);
  connectedSources.current = connections;
  const [checkingSource, setCheckingSource] = React.useState<string>();
  const checkController = React.useRef<AbortController | null>(null);
  function musicSourceHealth(source: MusicConnection) {
    return healthSource('music', [source.id, source.manifest.version, source.kind ?? 'eclipse'], source.manifest.name);
  }
  React.useEffect(() => {
    sourceHealth.publish('music', connections.map(source => healthSource('music', [source.id, source.manifest.version, source.kind ?? 'eclipse'], source.manifest.name)));
  }, [connections]);
  React.useEffect(() => () => checkController.current?.abort(), []);
  async function checkMusicSource(source: MusicConnection) {
    if (checkController.current) return;
    const controller = new AbortController();
    const signal = AbortSignal.any([controller.signal, AbortSignal.timeout(12_000)]);
    checkController.current = controller;
    setCheckingSource(source.id);
    const finish = sourceHealth.start(musicSourceHealth(source), 'catalogue');
    try {
      const provider = providerFor(source);
      if (source.kind === 'youtube-music') {
        const definitions = await provider.catalogs(signal, true);
        signal.throwIfAborted();
        finish(definitions.length ? 'online' : 'limited');
      } else {
        const catalog = source.manifest.catalogs?.[0];
        if (!catalog || source.kind === 'soundcloud') { finish(); return; }
        await provider.catalog(catalog, 0, signal);
        signal.throwIfAborted();
        finish('online');
      }
    } catch (reason) { finish(controller.signal.aborted ? undefined : readHealthFailure('music', reason)); }
    finally {
      if (checkController.current === controller) {
        checkController.current = null;
        if (!controller.signal.aborted) setCheckingSource(undefined);
      }
    }
  }
  const [rememberSources, setRememberSources] = React.useState(remembersMusicSources);
  const [importedMatches] = React.useState(() => new ImportedPlaylistMatches());
  React.useEffect(() => {
    importedMatches.configure(rememberSources, connections.map(source => source.id));
  }, [importedMatches, rememberSources, connections]);
  const [restoredQueue] = React.useState(() => musicQueueSnapshot(rememberSources ? storage.get<unknown>(MUSIC_QUEUE_KEY) : null, new Set(connections.map(source => source.id))));
  // No resolution or playback is initiated until a user explicitly plays the restored item.
  const resumeOnPlay = React.useRef<number | null>(restoredQueue.index >= 0 ? restoredQueue.position : null);
  const [selectedId, setSelectedId] = React.useState(() => readMusicSources()[0]?.id ?? '');
  const activeSource = connections.find((source) => source.id === selectedId);
  const activeAddon = activeSource?.manifest ?? null;
  const connectedName = activeAddon?.name ?? '';
  const [searchSourceId, setSearchSourceId] = React.useState<string>();
  const searchSource = connections.find(source => source.id === searchSourceId) ?? activeSource;
  const searchSourceName = searchSource?.manifest.name ?? '';
  const [searchSourceOpen, setSearchSourceOpen] = React.useState(false);
  const [sourceChoiceNeeded, setSourceChoiceNeeded] = React.useState(false);
  const confirmedSearchSource = React.useRef<string | undefined>(undefined);
  const pendingSearchSource = React.useRef<{ query: string; filter: YouTubeSearchFilter } | null>(null);
  const [playingSourceId, setPlayingSourceId] = React.useState(restoredQueue.queue[restoredQueue.index]?.queueSourceId ?? '');
  const [connectError, setConnectError] = React.useState('');
  const [connecting, setConnecting] = React.useState(false);
  const [query, setQuery] = React.useState('');
  const [recentSearches, setRecentSearches] = React.useState<RecentMusicSearches>(() => new Map());
  const searchSuggestions = searchSource ? suggestMusicSearches(recentSearches, searchSource.id, query) : [];
  const [searchedQuery, setSearchedQuery] = React.useState('');
  const [searchFilter, setSearchFilter] = React.useState<YouTubeSearchFilter>('all');
  const [topResult, setTopResult] = React.useState<EclipseSearchResults['topResult']>();
  const railSearchInput = React.useRef<HTMLInputElement>(null);
  const searchSetupButton = React.useRef<HTMLButtonElement>(null);
  const [searching, setSearching] = React.useState(false);
  const [searchError, setSearchError] = React.useState('');
  const [tracks, setTracks] = React.useState<EclipseTrack[]>([]);
  const [collections, setCollections] = React.useState<EclipseCatalogItem[]>([]);
  const currentSearch = React.useRef<MusicSearchVisit>({ sourceId: searchSource?.id, query, searchedQuery, filter: searchFilter, tracks, collections,
    topResult, error: searchError, searching });
  currentSearch.current = { sourceId: searchSource?.id, query, searchedQuery, filter: searchFilter, tracks, collections,
    topResult, error: searchError, searching };
  const lastSearchKey = React.useRef<string | undefined>(undefined);
  const catalogueSearch = React.useRef<AbortController | null>(null);
  const musicRoot = React.useRef<HTMLElement>(null);
  const [navigation, setNavigation] = React.useState(initialMusicNavigation);
  const navigationRef = React.useRef(navigation);
  const restoreVisit = React.useRef<MusicVisit | null>(null);
  const libraryHistoryCapture = React.useRef<MusicLibraryVisit | undefined>(undefined);
  const collectionHistoryCapture = React.useRef<(() => MusicCollectionSnapshot) | null>(null);
  const collectionHistoryState = navigation.visits[navigation.cursor].collection;
  const libraryHistoryState = navigation.visits[navigation.cursor].library;
  const {tab,libraryView,collection:selectedCollection,metadata:collectionMetadata,collectionSourceId,collectionFocus} = navigation.visits[navigation.cursor].route;
  const collectionSource=collectionSourceId?connections.find(source=>source.id===collectionSourceId):activeSource;
  const discoveryPlaybackIntent = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (visible && tab === 'search' && !selectedCollection) return;
    pendingSearchSource.current = null;
    setSourceChoiceNeeded(false);
    setSearchSourceOpen(false);
  }, [visible, tab, selectedCollection]);

  const rootScrollPort = React.useCallback((): Element | null => {
    for(let node = musicRoot.current; node; node = node.parentElement) {
      if (/^(auto|scroll)$/.test(getComputedStyle(node).overflowY)) return node;
    }
    return document.scrollingElement;
  }, []);
  const captureVisit = React.useCallback((submitting = false): MusicVisit => {
    const current = navigationRef.current.visits[navigationRef.current.cursor];
    const focused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const workspace = musicRoot.current?.querySelector('.tsugi-music-workspace');
    const opener = !current.route.collection && focused && workspace?.contains(focused) ? focused : null;
    const live = currentSearch.current;
    const search = current.route.tab === 'search' && !current.route.collection
      ? { ...live, query: submitting && live.searchedQuery ? live.searchedQuery : live.query } : undefined;
    return { ...current, scroll: current.route.collection ? 0 : rootScrollPort()?.scrollTop ?? 0,
      opener, openerKey: opener?.dataset.musicNavKey, search,
      collection: current.route.collection ? collectionHistoryCapture.current?.() : undefined,
      library: current.route.tab === 'library' && !current.route.collection ? libraryHistoryCapture.current : undefined };

  }, [rootScrollPort]);
  const commitNavigation = React.useCallback((next:MusicNavigation) => {
    if (next === navigationRef.current) return;
    discoveryPlaybackIntent.current = null;
    navigationRef.current = next;
    restoreVisit.current = next.visits[next.cursor];
    setNavigation(next);
  }, []);
  const setTab = React.useCallback((next:MusicTab, view?:string) => {
    discoveryPlaybackIntent.current = null;
    const state = navigationRef.current, current = state.visits[state.cursor].route;
    commitNavigation(pushMusicRoute(state, captureVisit(), { tab: next, libraryView: view ?? current.libraryView, collection: null,
      metadata: false, searchKey: next === 'search' ? lastSearchKey.current : undefined }));
  }, [captureVisit,commitNavigation]);
  const openMusicSearch = React.useCallback(() => {
    setTab('search');
    // Let navigation restore its saved scroll/focus first, then move focus
    // to the actual query field (or the source setup action if disconnected).
    requestAnimationFrame(() => requestAnimationFrame(() => {
      (railSearchInput.current ?? searchSetupButton.current)?.focus();
    }));
  }, [setTab]);
  const submitSearchVisit = React.useCallback((sourceId: string, query: string, filter: YouTubeSearchFilter) => {
    const state = navigationRef.current, route = state.visits[state.cursor].route;
    const searchKey = JSON.stringify([sourceId, query, filter]);
    lastSearchKey.current = searchKey;
    commitNavigation(pushMusicRoute(state, captureVisit(true), { tab: 'search', libraryView: route.libraryView,
      collection: null, metadata: false, searchKey }));
  }, [captureVisit, commitNavigation]);
  const setLibraryView = React.useCallback((view:string) => setTab('library',view),[setTab]);
  const openCollection = React.useCallback((item:EclipseCatalogItem, metadata = false, collectionSourceId?:string, collectionFocus?:'discography') => {
    const state = navigationRef.current, current = state.visits[state.cursor].route;
    commitNavigation(pushMusicRoute(state,captureVisit(),{...current,collection:item,metadata,collectionSourceId,collectionFocus}));
  }, [captureVisit,commitNavigation]);
  const navigateHistory = React.useCallback((delta:-1|1) => {
    const state = navigationRef.current;
    commitNavigation(stepMusicRoute(state,captureVisit(),delta));
  }, [captureVisit,commitNavigation]);
  const resetMusicNavigation = React.useCallback(() => {
    const state = navigationRef.current, current = state.visits[state.cursor].route;
    lastSearchKey.current = undefined;
    commitNavigation(initialMusicNavigation({ ...current, collection: null, metadata: false, collectionSourceId: undefined, collectionFocus: undefined, searchKey: undefined }));
  }, [commitNavigation]);
  const closeCollection = React.useCallback(() => {
    const state = navigationRef.current;
    if(state.cursor > 0) navigateHistory(-1);
    else resetMusicNavigation();
  },[navigateHistory,resetMusicNavigation]);
  React.useLayoutEffect(() => {
    const visit = restoreVisit.current;
    if (!visible || !visit) return;
    restoreVisit.current = null;
    if (visit.route.collection) return;
    if (visit.route.tab === 'search' && visit.search) {
      // Only abort an obsolete catalogue query, never playlist matching or
      // any in-flight playback or queue operation.
      catalogueSearch.current?.abort();
      catalogueSearch.current = null;
      lastSearchKey.current = visit.route.searchKey;
      const snapshot = visit.search;
      const ownerAvailable = !snapshot.sourceId || connectedSources.current.some(source => source.id === snapshot.sourceId);
      setSearchSourceId(ownerAvailable ? snapshot.sourceId : undefined);
      setQuery(snapshot.query);
      setSearchedQuery(ownerAvailable ? snapshot.searchedQuery : '');
      setSearchFilter(ownerAvailable ? snapshot.filter : 'all');
      setTracks(ownerAvailable ? snapshot.tracks : []);
      setCollections(ownerAvailable ? snapshot.collections : []);
      setTopResult(ownerAvailable ? snapshot.topResult : undefined);
      setSearching(false);
      setSearchError(!ownerAvailable ? '' : snapshot.searching
        ? t`Search was interrupted. Submit the query again to finish.` : snapshot.error);
    }
    const restore = () => {
      const port = rootScrollPort();
      if (port) port.scrollTop = visit.scroll;
      if (visit.opener?.isConnected && visit.opener.getClientRects().length) {
        visit.opener.focus({ preventScroll: true });
        return;
      }
      if (!visit.openerKey) return;
      const matches = musicRoot.current?.querySelectorAll<HTMLElement>('.tsugi-music-workspace [data-music-nav-key]');
      const target = Array.from(matches ?? []).find(node => node.dataset.musicNavKey === visit.openerKey && node.getClientRects().length);
      target?.focus({ preventScroll: true });
    };
    if (visit.route.tab !== 'library' && visit.route.tab !== 'search') { restore(); return; }
    // A Library tab may have remounted and applied its own filter in this
    // commit. Restore against the resulting rows, not their transient shell.
    const frame = requestAnimationFrame(restore);
    return () => cancelAnimationFrame(frame);
  },[navigation,visible,rootScrollPort]);
  const [playlists, setPlaylists] = React.useState(readMusicLibrary);
  const [railAlbums, setRailAlbums] = React.useState<'preview' | 'all' | 'closed'>('preview');
  const railAlbumsId = React.useId();
  React.useEffect(()=>{
    const target=desktopArea?.libraryTarget;
    if(!visible||target?.kind!=='playlist')return;
    desktopArea?.consumeLibraryTarget?.(target);
    if(playlists.some(row=>row.id===target.id&&row.collection?.sourceId===target.sourceId))setTab('library',target.id);
  },[desktopArea,visible,playlists,setTab]);
  const [followedArtists, setFollowedArtists] = React.useState(readFollowedArtists);
  React.useEffect(()=>{
    const refresh=()=>setPlaylists(readMusicLibrary());
    window.addEventListener('tsugi-music-library-restored',refresh);
    return ()=>window.removeEventListener('tsugi-music-library-restored',refresh);
  },[]);
  const [libraryError, setLibraryError] = React.useState('');
  const [playlistPick,setPlaylistPick] = React.useState<PlaylistPick|null>(null);
  const [trackInformation, setTrackInformation] = React.useState<TrackInformationState | null>(null);
  React.useEffect(() => { if (!visible) { setTrackInformation(null); setPlaylistPick(null); } }, [visible]);
  const [importMatchProgress,setImportMatchProgress]=React.useState<{done:number;total:number}|null>(null);
  const [saveNotice, setSaveNotice] = React.useState('');
  const [sessionTracks, setSessionTracks] = React.useState<EclipseTrack[]>([]);
  const explorerOriginals = React.useRef(new Map<string,string>());
  const [localLibraryRequest,setLocalLibraryRequest]=React.useState(0);
  const folder = useRememberedMusicFolder();
  const folderTracks = React.useMemo<EclipseTrack[]>(() => folder.entries.map(entry => ({
    id: entry.id, title: entry.metadata?.title || entry.file.name.replace(/\.[^.]+$/, ''),
    artist: entry.metadata?.artists.join('; ') || t`Local file`,
    album: entry.metadata?.album || folder.handle?.name,
    duration: entry.metadata?.duration,
    artworkURL: entry.metadata?.artworkURL,
  })), [folder.entries, folder.handle]);
  const folderFiles = React.useMemo(() =>
    new Map(folder.entries.map(entry => [entry.id, entry.file])), [folder.entries]);
  const [savedAudio,setSavedAudio]=React.useState<VaultAudioEntry[]>([]);
  React.useEffect(()=>{
    if(appBridge()?.platform!=='windows')return;
    let alive=true, revision=0;
    const refresh=()=>{
      const request=++revision;
      void listVaultAudio().then(entries=>{if(alive&&request===revision)setSavedAudio(entries);})
        .catch(()=>{if(alive&&request===revision)setLibraryError(t`Could not load saved Vault audio.`);});
    };
    refresh();
    window.addEventListener(VAULT_AUDIO_CHANGED,refresh);
    return()=>{alive=false;window.removeEventListener(VAULT_AUDIO_CHANGED,refresh);};
  },[]);
  const savedAudioTracks=React.useMemo<EclipseTrack[]>(()=>savedAudio.map(entry=>({
    id:entry.id,title:entry.title,artist:t`Local file`,album:t`Saved from Vault`,duration:entry.duration,
  })),[savedAudio]);
  const localTracks = React.useMemo(() => [...sessionTracks, ...folderTracks, ...savedAudioTracks], [sessionTracks, folderTracks, savedAudioTracks]);
  const localURLs = React.useRef(new Map<string,string>());
  const folderURL = React.useRef<string | null>(null);
  const playbackAllowedRef = React.useRef(playbackAllowed);
  playbackAllowedRef.current = playbackAllowed;
  const autoMixToastStyle = { marginTop: 32 }; // Clear the native window controls on compact screens.
  const LOCAL_SOURCE = LOCAL_QUEUE_SOURCE;
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const [mixDraft, setMixDraft] = React.useState<{rows:MixTrack[];prompt?:string} | null>(null);
  React.useEffect(() => {
    if (!visible || !playbackAllowed || tab !== 'discover' || selectedCollection) setMixDraft(null);
  }, [visible, playbackAllowed, tab, selectedCollection]);
  const [sourcePane, setSourcePane] = React.useState<'connected' | 'store' | 'playback' | 'player'>('connected');
  const [playerSettingsHost, setPlayerSettingsHost] = React.useState<HTMLDivElement|null>(null);
  const closeMusicSettings = React.useCallback(()=>setSettingsOpen(false),[]);
  const [storeRevision, setStoreRevision] = React.useState(0);
  React.useEffect(() => { if (libraryRequest) { setTab('library','local'); setSettingsOpen(false);setLocalLibraryRequest(v=>v+1); } }, [libraryRequest]);

  const [history, setRecent] = React.useState<RecentMusicPlay[]>(readRecentPlays);
  const smartTracks = React.useMemo(() => smartLibraryTracks(playlists, localTracks, new Set(connections.map(source => source.id)))
    .map(entry => folder.busy && entry.local && entry.track.id.startsWith('folder:') ? { ...entry, available: false } : entry),
  [playlists, localTracks, connections, folder.busy]);
  const [smartActivity, setSmartActivity] = React.useState(() => {
    const stored = readSmartActivity();
    return rememberSources ? updateSmartActivity(stored, [], history, Date.now()) : clearSmartPlayHistory(stored);
  });
  React.useEffect(() => {
    const now = Date.now();
    setSmartActivity(current => updateSmartActivity(rememberSources ? current : clearSmartPlayHistory(current), smartTracks, [], now));
  }, [rememberSources, smartTracks]);
  React.useEffect(() => { storeSmartActivity(smartActivity); }, [smartActivity]);
  function recordLibraryPlayback(sourceId: string, track: EclipseTrack) {
    const now = Date.now();
    const played = makeRecentPlay(sourceId, track, now);
    if (isNetworkMusicSource(sourceId)) return;
    if (sourceId !== LOCAL_SOURCE) setRecent(previous => mergeRecentPlays(previous, played));
    if (rememberSources) setSmartActivity(previous => updateSmartActivity(previous, smartTracks, [played], now));
  }
  const settingsCloseRef = React.useRef<HTMLButtonElement>(null);
  const connectSourceHeading = React.useRef<HTMLHeadingElement>(null);
  const settingsTriggerRef = React.useRef<HTMLButtonElement>(null);
  const settingsReturnFocus = React.useRef<HTMLElement|null>(null);
  const wasSettingsOpen = React.useRef(false);
  const openSourceSettings = React.useCallback((event?: React.MouseEvent<HTMLButtonElement>) => {
    const opener=event?.currentTarget??document.activeElement;
    settingsReturnFocus.current=opener instanceof HTMLElement&&opener.closest('[data-page="music"]')?opener:null;
    setSourcePane('connected');
    setSettingsOpen(true);
  }, []);
  const [selectedTrack, setPlaying] = React.useState<EclipseTrack | null>(restoredQueue.queue[restoredQueue.index] ?? null);
  const recent = React.useMemo(() => history.map(entry => entry.albumCover
    ? { ...entry, track: { ...entry.track, artworkURL: entry.albumCover, recordingType: isVideoRecording(entry.track) ? 'video' as const : entry.track.recordingType } } : entry), [history]);
  const activeCover = history.find(entry => entry.sourceId === playingSourceId && entry.track.id === selectedTrack?.id)?.albumCover;
  const playing = React.useMemo(() => selectedTrack && activeCover
    ? { ...selectedTrack, artworkURL: activeCover, recordingType: isVideoRecording(selectedTrack) ? 'video' as const : selectedTrack.recordingType } : selectedTrack, [selectedTrack, activeCover]);
  const broadcast = playingSourceId === INK_RADIO_SOURCE ? inkStation(playing?.id) : undefined;
  const lyricFile = playingSourceId === LOCAL_SOURCE ? folder.entries.find(entry=>entry.id===playing?.id)?.lyrics : undefined;
  const [sidecar,setSidecar] = React.useState<{file:typeof lyricFile; lyrics:TrackLyrics|null}>();
  React.useEffect(() => {
    if (!lyricFile) return;
    let active=true;
    void readLocalLyrics(lyricFile,playing?.id).then(lyrics=>{if(active)setSidecar({file:lyricFile,lyrics});},()=>{});
    return ()=>{active=false;};
  }, [lyricFile,playing?.id]);
  const localLyrics = playingSourceId===LOCAL_SOURCE || isNetworkMusicSource(playingSourceId)
    ? (lyricFile && sidecar?.file===lyricFile ? sidecar.lyrics : null) : undefined;
  const [streamUrl, setStreamUrl] = React.useState('');
  const [playError, setPlayError] = React.useState('');
  const [resolving, setResolving] = React.useState(false);
  const [queue, setQueueState] = React.useState<QueueEntry<EclipseTrack>[]>(restoredQueue.queue);
  // Keep the exact current queue available to async matching, including edits
  // made before React commits a render. All queue mutations use this setter.
  const queueRef = React.useRef(queue);
  const setQueue = React.useCallback((next: React.SetStateAction<QueueEntry<EclipseTrack>[]>) => {
    const updated = typeof next === 'function' ? next(queueRef.current) : next;
    queueRef.current = updated;
    setQueueState(updated);
  }, []);
  const [queueIndex, setQueueIndex] = React.useState(restoredQueue.index);
  const [queueRemoval, setQueueRemoval] = React.useState<{
    before: QueueEntry<EclipseTrack>[];
    after: QueueEntry<EclipseTrack>[];
    entry?: QueueEntry<EclipseTrack>;
    request: number;
    wasDismissed?: boolean;
    restoreAutoMix?: string | null;
    replaced?: boolean;
  } | null>(null);
  const [paused, setPaused] = React.useState(true);
  const [themeVideoActive,setThemeVideoActive]=React.useState(false);
  const themeVideoActiveRef=React.useRef(false);
  const changeThemeVideoSession=React.useCallback((claimed:boolean)=>{
    themeVideoActiveRef.current=claimed;setThemeVideoActive(claimed);
  },[]);
  const [position, setPosition] = React.useState(restoredQueue.position);
  const [duration, setDuration] = React.useState(restoredQueue.queue[restoredQueue.index]?.duration ?? 0);
  const queuePosition = React.useRef(position);
  queuePosition.current = position;
  const queueCheckpoint = Math.floor(position / 5);
  const [mediaDuration, setMediaDuration] = React.useState(0);
  const [quality, setQuality] = React.useState('');
  const [badgePreferences, setBadgePreferences] = React.useState(readAudioBadgePreferences);
  const badgePack = activeAudioBadgePack(badgePreferences);
  function changeBadgePreferences(next: AudioBadgePreferences) {
    setBadgePreferences(next);
    saveAudioBadgePreferences(next);
  }
  const [audioBadges, setAudioBadges] = React.useState<AudioBadge[]>([]);
  const playingSource = connections.find(source => source.id === playingSourceId);
  useMediaPresence(playing && playbackAllowed && !resolving && !playError && (!paused || visible) ? {
    media: 'music', title: playing.title, subtitle: playing.artist || null, imdb: null,
    artwork: musicPresenceArtwork({
      provider: playingSource ? playingSource.kind ?? 'eclipse' : undefined,
      trackId: playing.id,
      artworks: [playing.artworkURL, selectedTrack?.artworkURL],
    }),
    position: position * 1000, duration: duration > 0 ? duration * 1000 : null, paused, browsing: false,
  } : null);
  const [volume, setVolume] = React.useState(0.85);
  const [outputId,setOutputId] = React.useState('');
  const selectedOutput = React.useRef('');
  const [nativeOutput,setNativeOutput] = React.useState<NativeMusicOutput>(DEFAULT_NATIVE_OUTPUT);
  const selectedNativeOutput = React.useRef<NativeMusicOutput>(DEFAULT_NATIVE_OUTPUT);
  const openedOutput = React.useRef<{ element:HTMLAudioElement; id:string }|null>(null);

  const [audioProfile, setAudioProfile] = React.useState<AudioProfile>(readAudioProfile);
  const [eqEnabled, setEqEnabled] = React.useState(false);
  const [crossfadeSeconds, setCrossfadeSeconds] = React.useState<NativeCrossfadeSeconds>(0);
  const [gapless,setGapless] = React.useState(() => storage.get<boolean>('tsugi-music-gapless-v1')===true);
  const [nativeFade,setNativeFade] = React.useState(() => storage.get<boolean>('tsugi-music-native-pause-fade-v1')===true);
  const [replayGain,setReplayGain] = React.useState<'off'|'track'|'album'>(() => {
    const saved=storage.get<string>('tsugi-music-replay-gain-v1');
    return saved==='track'||saved==='album'?saved:'off';
  });
  const networkSource:MusicConnection = { id:MUSIC_NETWORK_SOURCE_ID,url:'',
    manifest:{id:MUSIC_NETWORK_SOURCE_ID,name:t`Subsonic`,version:'1',resources:['search','stream']} };
  const webDavSource:MusicConnection = { id:WEBDAV_MUSIC_SOURCE_ID,url:'',
    manifest:{id:WEBDAV_MUSIC_SOURCE_ID,name:t`WebDAV`,version:'1',resources:['stream']} };
  const networkSourceFor = (id:string) => id===MUSIC_NETWORK_SOURCE_ID?networkSource:id===WEBDAV_MUSIC_SOURCE_ID?webDavSource:undefined;
  const lastNetworkProfile=React.useRef(musicNetworkProfile);
  function stopNetworkPlayback(id:string) {
    if (playingSourceId!==id) return;
    advancePlaybackRequest();stopNativeAudio();clearBrowserAudio();
    setQueue([]);setQueueIndex(-1);setPlaying(null);setPlayingSourceId('');setResolving(false);setPaused(true);setPlayError('');
  }
  React.useEffect(()=>{
    const previous=lastNetworkProfile.current;
    lastNetworkProfile.current=musicNetworkProfile;
    if (previous===musicNetworkProfile) return;
    if (isNetworkMusicSource(playingSourceId)) stopNetworkPlayback(playingSourceId);
    void Promise.allSettled([disconnectMusicNetwork(previous), disconnectWebDavMusic(previous)]);
  },[musicNetworkProfile]);
  const crossfadeAvailable = nativeOutput.mode==='default' && appBridge()?.platform === 'windows' && !!appBridge()?.nativeMusicCrossfade;
  const [eqError, setEqError] = React.useState('');
  const eqGraph = React.useRef<BrowserAudioGraph | null>(null);
  const graphResume = React.useRef<{ graph: BrowserAudioGraph; timer: ReturnType<typeof setTimeout> } | null>(null);
  const [matrixAnalyser, setMatrixAnalyser] = React.useState<AnalyserNode | null>(null);
  const [browserPlayback, setBrowserPlayback] = React.useState<BrowserPlayback | null>(null);
  const browserSession = React.useRef<BrowserSession | null>(null);
  const hlsCleanup = React.useRef<(() => void) | null>(null);
  const [playerMatrixWanted, setPlayerMatrixWanted] = React.useState(false);
  const readerDemand = useReadingAudioDemand();
  const browserMeterSupported = appBridge()?.platform === 'windows' && !!appBridge()?.browserAudioMeter;
  const browserFallback = bypassBrowserGraph(browserPlayback?.mode);
  const readerMotionWanted = readerDemand && reading && !visible && playbackAllowed && !!playing && !paused && !resolving && !playError && (!browserFallback || browserMeterSupported);
  const [expanded, setExpanded] = React.useState(false);
  const [readingPlayerMode,setReadingPlayerMode]=React.useState<'full'|'minimized'|'closed'>('full');
  const listenVisible = visible && playbackAllowed && !expanded && !settingsOpen && !selectedCollection && tab === 'listen';
  const listenMotion = useMotionAllowed();
  const listenMotionWanted = listenVisible && listenMotion && !!playing && !paused && !resolving && !playError && (!browserFallback || browserMeterSupported);
  const matrixWanted = playerMatrixWanted || readerMotionWanted || listenMotionWanted;
  const browserMeter = useBrowserAudioMeter(browserFallback && browserMeterSupported && !!browserPlayback?.ready && !!playing &&
    playbackAllowed && !paused && !resolving && !playError && matrixWanted,
    JSON.stringify([browserPlayback?.request, browserPlayback?.mode]));
  const [nativeMeterAvailable, setNativeMeterAvailable] = React.useState(false);
  const nativeMeter = React.useRef<{ level: number; at: number } | null>(null);
  React.useLayoutEffect(() => {
    const root = musicRoot.current;
    if (root) return observeMiniPlayerInset(root);
  }, []);
  const collectionBack = React.useRef<(() => void) | null>(null);
  const collectionForward = React.useRef<(() => void) | null>(null);
  const artworkAppearance = useMusicArtworkAccent(musicRoot, visible && playbackAllowed, playing?.artworkURL, expanded);
  const [shuffle, setShuffle] = React.useState(restoredQueue.shuffle);
  const [repeat, setRepeat] = React.useState<RepeatMode>(restoredQueue.repeat);
  // Session opt-in, bound to the original playback source.
  const [autoMixSource, setAutoMixSource] = React.useState<string | null>(null);
  const [radioEnd,setRadioEnd]=React.useState<{request:number;sourceId:string;seedId:string;manual:boolean;collection:boolean}|null>(null);
  const playbackRequest = React.useRef(0);
  const stopAfterRequest = React.useRef<number | null>(null);
  const nativeStopRequest = React.useRef<string | null>(null);
  const [stopAfterCurrent, setStopAfterCurrent] = React.useState(false);
  function setStopAfter(value: boolean) {
    stopAfterRequest.current = value ? playbackRequest.current : null;
    setStopAfterCurrent(value);
    if (value) {
      revokeNativeTransition();
      radioProbe.current?.controller.abort();
      setRadioEnd(null);
    }
  }
  const radioProbe = React.useRef<{ controller: AbortController; intent: NonNullable<typeof radioEnd> } | null>(null);
  const [unavailableRadio,setUnavailableRadio] = React.useState<{ request: number; ids: string[] }>();
  const dismissedRadio = React.useRef<{ request: number; tracks: Set<string> }>({request:-1,tracks:new Set()});
  function eclipseRadioCandidates(tracks: EclipseTrack[]) {
    const dismissed=dismissedRadio.current;
    const request=playbackRequest.current;
    return tracks.filter(track=>(dismissed.request!==request||!dismissed.tracks.has(track.id)) &&
      (unavailableRadio?.request!==request||!unavailableRadio.ids.includes(track.id)));
  }

  const streamResolution = React.useRef<AbortController | null>(null);
  function advancePlaybackRequest() {
    streamResolution.current?.abort();
    streamResolution.current = null;
    if (stopAfterRequest.current !== null) setStopAfter(false);
    nativeStopRequest.current = null;
    return ++playbackRequest.current;
  }
  const [confirmedPlayback,setConfirmedPlayback] = React.useState<number|null>(null);
  const trackResume = useMusicTrackResume(rememberSources,
    playing && !isNetworkMusicSource(playingSourceId) && !broadcast && !resolving && !playError && confirmedPlayback === playbackRequest.current
      ? { sourceId:playingSourceId, trackId:playing.id, duration:mediaDuration, position } : null,
    folder.handle);
  const suggestionSource = playing ? playingSource : activeSource;
  const eclipsePlaying = !!playingSource && (playingSource.kind===undefined || playingSource.kind==='eclipse');
  const eclipseSearch = !!searchSource && (searchSource.kind===undefined || searchSource.kind==='eclipse');
  const canAutoMix = !!playingSource && (playingSource.kind==='youtube-music' || eclipsePlaying);
  const autoMix = canAutoMix && autoMixSource===playingSource?.id;
  const eclipseAutoMix = autoMix && eclipsePlaying && repeat === 'off';
  const sameCollection = !autoMix&&eclipsePlaying&&repeat==='off'&&queue.length===1&&!!playing&&!!(soundtrackContext(playing)||playing.album?.trim());
  const animeSearchSeed=React.useRef<{sourceId:string;trackId:string}|null>(null);
  const [mixAnchor,setMixAnchor]=React.useState<{sourceId:string;track:EclipseTrack}|null>(null);
  const continuingMix=eclipseAutoMix&&!!queue[queueIndex]?.autoMix;
  const anchorTrack=continuingMix&&mixAnchor?.sourceId===playingSource?.id?mixAnchor?.track:null;
  const rootTrack=queue.slice(0,queueIndex+1).findLast(entry=>!entry.autoMix);
  const animeMix=eclipseAutoMix&&rootTrack?.id===animeSearchSeed.current?.trackId&&
    rootTrack?.queueSourceId===animeSearchSeed.current?.sourceId;
  const suggestionSeed=anchorTrack??playing??recent.find(entry=>entry.sourceId===suggestionSource?.id)?.track??null;
  const prefetchRadio=(autoMix||sameCollection)&&(!shuffle||eclipsePlaying)&&repeat==='off'&&queueIndex===queue.length-1;
  const queuedMixSong=React.useCallback((track:EclipseTrack)=>queueRef.current.some(entry=>sameMixSong(entry,track)),[]);
  const suggestions = useMusicSuggestions(suggestionSource,suggestionSeed,playbackAllowed&&
    (eclipseAutoMix || (!resolving&&!playError&&((visible&&(tab==='discover'||tab==='listen'||eclipsePlaying))||prefetchRadio))),
    eclipseAutoMix?undefined:playbackRequest.current,eclipsePlaying&&autoMix?'related':sameCollection?'same':'artist',queuedMixSong,animeMix);
  const discoverSuggestions=useDiscoverSuggestions(suggestionSource,suggestionSeed,suggestions,visible&&tab==='discover'&&!selectedCollection);
  React.useEffect(()=>{
    if(!eclipseAutoMix||!playingSource||!playing){
      setMixAnchor(null);return;
    }
    if(!continuingMix || !anchorTrack){
      setMixAnchor(current=>current?.track===playing&&current.sourceId===playingSource.id?current:{sourceId:playingSource.id,track:playing});
    }
  },[eclipseAutoMix,continuingMix,anchorTrack,playingSource,playing]);
  const queueSuggestions = eclipsePlaying&&suggestions ? {
    ...suggestions, tracks:suggestions.tracks.filter(item=>!queue.some(entry=>entry.id===item.id&&entry.queueSourceId===suggestions.sourceId)),
  } : null;
  const automixControl = playing&&playingSource&&canAutoMix ? {
    enabled:autoMix, addon:eclipsePlaying, soundtrack:suggestions?.kind==='soundtrack', relatedMetadata:eclipsePlaying&&(supportsDeezerMetadata()||supportsYouTubeMusic()), suspended:(!eclipsePlaying&&shuffle)||repeat!=='off',
    onChange:(enabled:boolean)=>{
      revokeNativeTransition();
      setAutoMixSource(enabled?playingSource.id:null);
      if(enabled && eclipsePlaying && repeat==='off')setQueue(items=>withoutUpcomingSearch(items,queueIndex));
      if(!enabled){setRadioEnd(null);setQueue(items=>withoutUpcomingAutoMix(items,queueIndex));}
    },
  } : undefined;
  const audioRef = React.useRef<HTMLAudioElement>(null);
  useReadingAudioSource(readerMotionWanted, JSON.stringify([playingSourceId, playing?.id, browserPlayback?.request]),
    eqGraph.current?.element === audioRef.current ? matrixAnalyser : null,
    nativeMusicSourceId(playingSourceId) ? nativeMeter : browserFallback && browserMeterSupported ? browserMeter.meter : undefined);
  const nativeAudio = React.useRef<{ request: string; sourceId: string; track: EclipseTrack; recorded: boolean; gaplessEpoch?: number; resumeAt?: number; timer?: ReturnType<typeof setTimeout> } | null>(null);
  const prefetchSent = React.useRef<(NativeCrossfadeIntent & { gaplessEpoch: number }) | null>(null);
  const [prefetchNetworkRevision, refreshPrefetchNetwork] = React.useReducer((revision: number) => revision + 1, 0);
  const fadeEpoch = React.useRef(0);
  const crossfadeReady = React.useRef<(message: Extract<ShellMessage, { type: 'music-audio-crossfade-ready' }>) => void>(() => {});
  const gaplessTransition = React.useRef<(message: Extract<ShellMessage, {type:'music-audio-gapless-transition'}>) => void>(()=>{});
  const nativeEvent = React.useRef<(message: Extract<ShellMessage, { type: 'music-audio-state' }>) => void>(() => {});
  const volumeRef = React.useRef(volume);
  volumeRef.current = volume;
  const attachMusicAudio = React.useCallback((audio:HTMLAudioElement|null)=>{
    audioRef.current=audio;
    if (audio) audio.volume=musicPlaybackGain(volumeRef.current);
  },[]);
  const generation = React.useRef(0);
  const connectingRequest = React.useRef<number | null>(null);
  const searchAbort = React.useRef<AbortController | null>(null);
  const importPrefetch = React.useRef<AbortController | null>(null);
  const importedSelection = React.useRef<AbortController | null>(null);

  function cancelSearch() {
    discoveryPlaybackIntent.current = null;
    importPrefetch.current?.abort();
    importPrefetch.current = null;
    importedSelection.current = null;
    searchAbort.current?.abort();
    searchAbort.current = null;
    setImportMatchProgress(null);
  }

  function beginSearch() {
    cancelSearch();
    const controller = new AbortController();
    searchAbort.current = controller;
    return { controller, request: ++generation.current };
  }

  // Start metadata lookahead only after playback has actually started. Keep
  // the existing queue controls and native audio prefetch; promote stable
  // provider matches in place without replacing user-owned queue ordering.
  React.useEffect(() => {
    if (!playbackAllowed || paused || resolving || !playing || queueIndex < 0 || searchAbort.current || shuffle || repeat === 'one') return;
    const upcoming = importedLookahead(queue, queueIndex);
    if (!upcoming.length) return;
    const controller = new AbortController();
    importPrefetch.current = controller;
    void (async () => {
      const replacements = new Map<QueueEntry<EclipseTrack>, QueueEntry<EclipseTrack>>();
      try {
        for (const entry of upcoming) {
          if (controller.signal.aborted || queueRef.current !== queue) return;
          const source = connections.find(item => item.id === entry.queueSourceId);
          if (!source) continue;
          const match = await importedMatches.resolve(entry, (query, signal) => providerFor(source).search(query, signal), controller.signal);
          if (controller.signal.aborted || queueRef.current !== queue) return;
          // Direct URLs may expire: use the short-lived runtime cache at play
          // time instead of committing them to future queue entries.
          if (match && !match.streamURL) replacements.set(entry, resolvedImportedEntry(entry, match));
        }
      } catch {
        // A provider error must not disrupt current audio or delete queue rows.
        // The user can retry when a pending recording is selected.
      } finally {
        if (!controller.signal.aborted && queueRef.current === queue && replacements.size) {
          setQueue(current => current.map(entry => replacements.get(entry) ?? entry));
        }
        if (importPrefetch.current === controller) importPrefetch.current = null;
      }
    })();
    return () => { controller.abort(); if (importPrefetch.current === controller) importPrefetch.current = null; };
  }, [queue, queueIndex, paused, resolving, playbackAllowed, playing, connections, shuffle, repeat, importedMatches, setQueue]);

  function disposeBrowserGraph() {
    if (graphResume.current) clearTimeout(graphResume.current.timer);
    graphResume.current = null;
    const graph = eqGraph.current;
    eqGraph.current = null;
    if (!graph) return;
    graph.source.disconnect();
    graph.filters.forEach(filter => filter.disconnect());
    graph.analyser.disconnect();
    void graph.context.close().catch(() => {});
  }

  function stopBrowserHls() {
    const stop = hlsCleanup.current;
    hlsCleanup.current = null;
    stop?.();
  }

  function clearBrowserAudio() {
    setMediaDuration(0);
    browserSession.current = null;
    stopBrowserHls();
    const element = audioRef.current;
    if (element) { element.pause(); element.removeAttribute('src'); element.load(); }
    disposeBrowserGraph();
    setMatrixAnalyser(null);
    setBrowserPlayback(null);
    setStreamUrl('');
  }

  function startBrowserAudio(url: string, request: number, mode: 'local' | 'cors' | 'hls', resumeAt = 0, history?: { sourceId: string; track: EclipseTrack }) {
    if (selectedNativeOutput.current.mode !== 'default') {
      setPlayError(t`This source uses browser audio. Choose System default under Windows output to play it.`);
      setResolving(false);
      return;
    }
    browserSession.current = { request, mode, shouldPlay: true, resumeAt: resumeAt > 0 ? resumeAt : null,
      ...(history ? { history: { ...history, recorded: false } } : {}) };
    setBrowserPlayback({ request, mode, ready: false, autoPlay: true });
    setStreamUrl(url);
  }

  function currentBrowserSession(element: HTMLAudioElement): BrowserSession | null {
    const session = browserSession.current;
    return audioRef.current === element && session?.request === playbackRequest.current
      && element.dataset.audioMode === session.mode && element.dataset.audioRequest === String(session.request) ? session : null;
  }

  function fallbackBrowserAudio(element: HTMLAudioElement): boolean {
    const session = currentBrowserSession(element);
    if (!session || bypassBrowserGraph(session.mode)) return false;
    const resumeAt = broadcast ? null : session.resumeAt ?? (Number.isFinite(element.currentTime) ? Math.max(0, element.currentTime) : null);
    // A media element stays owned by its AudioContext even after disconnection.
    // A different React key creates an untouched element for direct playback.
    const mode = isHlsAudioMode(session.mode) ? 'hls-direct' : 'direct';
    browserSession.current = { ...session, mode, resumeAt };
    stopBrowserHls();
    element.pause();
    element.removeAttribute('src');
    element.load();
    disposeBrowserGraph();
    setMatrixAnalyser(null);
    if (isHlsAudioMode(mode)) setResolving(true);
    setBrowserPlayback({ request: session.request, mode, ready: false, autoPlay: session.shouldPlay });
    setPlayError('');
    return true;
  }

  function resumeBrowserGraph(graph: BrowserAudioGraph) {
    if (eqGraph.current !== graph || !currentBrowserSession(graph.element)) return;
    if (graph.context.state === 'running') {
      if (graphResume.current?.graph === graph) {
        clearTimeout(graphResume.current.timer);
        graphResume.current = null;
      }
      setMatrixAnalyser(graph.analyser);
      return;
    }
    if (graphResume.current?.graph === graph) return;
    const fail = () => {
      if (eqGraph.current !== graph || !currentBrowserSession(graph.element)) return;
      setEqError(t`Audio analysis could not be initialized on this device.`);
      fallbackBrowserAudio(graph.element);
    };
    // A suspended context must not leave otherwise playable audio silent.
    const timer = setTimeout(fail, 2000);
    graphResume.current = { graph, timer };
    try {
      void graph.context.resume().then(() => {
        if (graphResume.current?.graph !== graph) return;
        clearTimeout(timer);
        graphResume.current = null;
        if (eqGraph.current !== graph || !currentBrowserSession(graph.element)) return;
        if (graph.context.state === 'running') setMatrixAnalyser(graph.analyser);
        else fail();
      }).catch(fail);
    } catch { fail(); }
  }

  function pauseForOutputChange() {
    const element = audioRef.current;
    const session = element && currentBrowserSession(element);
    if (session) session.shouldPlay = false;
    if (element) element.pause();
    if (nativeAudio.current) nativeControl('pause',1);
    if (playing && !broadcast) resumeOnPlay.current = queuePosition.current;
    setPaused(true);
    setRadioEnd(null);
  }

  function suspendForOutputSetting() {
    pauseForOutputChange();
    advancePlaybackRequest();
    stopNativeAudio();
    clearBrowserAudio();
    setResolving(false);
  }

  function selectBrowserOutput(id:string) {
    if (id===selectedOutput.current) return;
    suspendForOutputSetting();
    selectedOutput.current=id;
    setOutputId(id);
    if (id) {
      selectedNativeOutput.current=DEFAULT_NATIVE_OUTPUT;
      setNativeOutput(DEFAULT_NATIVE_OUTPUT);
    }
    setPlayError('');
  }

  function selectNativeOutput(value: NativeMusicOutput) {
    if (value.mode===selectedNativeOutput.current.mode &&
      (value.mode==='default'||(selectedNativeOutput.current.mode!=='default'&&value.device===selectedNativeOutput.current.device))) return;
    suspendForOutputSetting();
    selectedNativeOutput.current=value;
    setNativeOutput(value);
    if (value.mode!=='default') {
      selectedOutput.current='';
      setOutputId('');
    }
    setPlayError('');
  }

  const outputChanged = React.useRef(pauseForOutputChange);
  outputChanged.current=pauseForOutputChange;
  React.useEffect(() => {
    if (!outputId) return;
    const change=()=>outputChanged.current();
    navigator.mediaDevices?.addEventListener('devicechange', change);
    return ()=>navigator.mediaDevices?.removeEventListener('devicechange', change);
  },[outputId]);

  async function beginBrowserPlayback(audio: HTMLAudioElement) {
    const session=currentBrowserSession(audio);
    if (!session?.shouldPlay || !playbackAllowedRef.current) return;
    const output=selectedOutput.current;
    if (output && (openedOutput.current?.element!==audio || openedOutput.current.id!==output)) {
      if (!await bindMusicOutput(audio,output)) {
        if (currentBrowserSession(audio)===session && selectedOutput.current===output) {
          session.shouldPlay=false;
          setPlayError(t`The selected audio output is unavailable. Reconnect it or choose System default in Music settings.`);
          setPaused(true);
          setResolving(false);
        }
        return;
      }
      if (currentBrowserSession(audio)!==session || !session.shouldPlay || output!==selectedOutput.current) return;
      openedOutput.current={element:audio,id:output};
    }
    if (!playbackAllowedRef.current) return;
    try { await audio.play(); }
    catch {
      if (currentBrowserSession(audio)===session)
        setPlayError(t`The browser audio engine could not play this stream.`);
    }
  }

  function restoreBrowserPosition(element: HTMLAudioElement, session: BrowserSession) {
    if (session.resumeAt === null) return;
    const at = Number.isFinite(element.duration) ? Math.min(session.resumeAt, element.duration) : session.resumeAt;
    try { element.currentTime = at; session.resumeAt = null; } catch { /* Retry after the media data is ready. */ }
  }

  // Revoke synchronously before user actions; a queued bridge event must
  // not use a React render that predates a queue edit, pause or seek.
  function revokeNativeTransition() {
    const intent = prefetchSent.current;
    if (!intent || (!intent.seconds && !intent.gaplessEpoch)) return;
    prefetchSent.current = { ...intent, seconds: 0, epoch: 0, gaplessEpoch: 0 };
    appBridge()?.send({ type: 'music-audio-prefetch', request: intent.request, url: intent.url, crossfadeSeconds: 0, fadeEpoch: 0, gaplessEpoch: 0 });
  }

  function changeCrossfade(value: NativeCrossfadeSeconds) {
    revokeNativeTransition();
    nativeControl('fade-off');
    setCrossfadeSeconds(nativeCrossfadeSeconds(value));
  }

  function nativeControl(action: 'stop' | 'stop-fade' | 'pause' | 'pause-fade' | 'seek' | 'volume' | 'dsp' | 'fade-off', value = 0) {
    if (action === 'pause' || action === 'pause-fade' || action === 'seek' || action === 'stop' || action === 'stop-fade') revokeNativeTransition();
    const current = nativeAudio.current;
    if (current) appBridge()?.send({ type: 'music-audio-control', request: current.request, action, value });
  }

  function stopNativeAudio(advance = false) {
    const current = nativeAudio.current;
    if (current) {
      nativeMeter.current = null;
      setNativeMeterAvailable(false);
      clearTimeout(current.timer);
      nativeAudio.current = null;
      appBridge()?.send({ type: 'music-audio-control', request: current.request, action: advance ? 'advance' : 'stop', value: 0 });
    }
    if (!advance && !current && playingSourceId === YOUTUBE_MUSIC_ID && appBridge()?.platform === 'windows') {
      // Natural EOF releases the frontend handle before the native replay
      // slots expire. Revoke extra retained history on leaving that source.
      void requestYouTubeMusic('cache', 'clear').catch(() => {});
    }
    if (!advance && prefetchSent.current) {
      appBridge()?.send({ type: 'music-audio-prefetch', request: prefetchSent.current.request, url: null });
      prefetchSent.current = null;
    }
  }

  function settleExplicitStop() {
    advancePlaybackRequest();
    stopNativeAudio();
    clearBrowserAudio();
    releaseFolderURL();
    setRadioEnd(null);
    setPaused(true);
    setResolving(false);
    setPosition(0);
    setPlayError('');
    if (playing) trackResume.finish(playingSourceId,playing.id);
    resumeOnPlay.current = 0;
  }

  function stopPlayback() {
    const current=nativeAudio.current;
    if (!current) { settleExplicitStop(); return; }
    nativeStopRequest.current=current.request;
    clearTimeout(current.timer);
    setRadioEnd(null);
    setResolving(true);
    current.timer=setTimeout(()=>{
      if (nativeStopRequest.current===current.request) settleExplicitStop();
    },1500);
    nativeControl('stop-fade');
  }

  React.useEffect(() => {
    const unsubscribe = appBridge()?.subscribe(message => {
      if (message.type === 'music-audio-state') nativeEvent.current(message);
      if (message.type === 'music-audio-format' && nativeAudio.current?.request === message.request && playbackAllowedRef.current) {
        const badges = decoderAudioBadges(message);
        if (badges.length) setAudioBadges(badges);
      }
      if (message.type === 'music-audio-crossfade-ready') crossfadeReady.current(message);
      if (message.type === 'music-audio-gapless-transition') gaplessTransition.current(message);
      if (message.type === 'music-audio-meter' && nativeAudio.current?.request === message.request && Number.isFinite(message.level)) {
        nativeMeter.current = { level: Math.min(1,Math.max(0,message.level)), at: performance.now() };
        setNativeMeterAvailable(true);
      }
      if (message.type === 'music-audio-dsp' && nativeAudio.current?.request === message.request) setEqError(message.error ?? '');
    });
    return () => {
      stopNativeAudio();
      unsubscribe?.();
    };
  }, []);

  React.useLayoutEffect(() => {
    if (appBridge()?.platform !== 'windows') return;
    return observeNativePrefetchNetwork(window, navigator, allowed => {
      // Ignore a delayed crossfade offer as soon as the network asks us to stand down.
      const intent = prefetchSent.current;
      if (!allowed && intent?.url) {
        prefetchSent.current = null;
        appBridge()?.send({ type: 'music-audio-prefetch', request: intent.request, url: null });
      }
      refreshPrefetchNetwork();
    });
  }, []);

  React.useLayoutEffect(() => {
    const current = nativeAudio.current;
    const bridge = appBridge();
    if (!current || current.sourceId !== YOUTUBE_MUSIC_ID || bridge?.platform !== 'windows' || !playbackAllowed) return;
    // Compute the wanted intent before deduplication: pausing, seeking back,
    // buffering, shuffling or changing the queue must invalidate a previous target.
    // The native worker defers any network work until the current spool verifies.
    const url = nativePrefetchNetworkAllowed(navigator) && !stopAfterCurrent && !resolving && shouldPrefetchNativeTrack(position, mediaDuration, paused)
      ? nextNativeYouTubeTarget(queue, queueIndex, shuffle, repeat, current.sourceId) : null;
    const index = nativeCrossfadeIndex(queue, queueIndex, shuffle, repeat, current.sourceId, current.track.id);
    const seconds = crossfadeAvailable && url && index >= 0 ? crossfadeSeconds : 0;
    const next = index >= 0 ? queue[index] : undefined;
    const append = !!(gapless && bridge.nativeMusicGapless && !crossfadeSeconds && nativeOutput.mode==='default' &&
      url && next && !next.pendingMatch && !trackResume.positionFor(current.sourceId,next.id,next.duration));
    const previous = prefetchSent.current;
    if (previous?.request === current.request && previous.url === url && previous.seconds === seconds && !!previous.gaplessEpoch===append) return;
    if (!url && previous?.request !== current.request) return;
    const token = seconds || append ? (fadeEpoch.current = fadeEpoch.current % 0xffffffff + 1) : 0;
    const epoch = seconds ? token : 0;
    const gaplessEpoch = append ? token : 0;
    prefetchSent.current = { request: current.request, url, seconds, epoch, gaplessEpoch };
    bridge.send({ type: 'music-audio-prefetch', request: current.request, url, crossfadeSeconds: seconds, fadeEpoch: epoch, gaplessEpoch });
  }, [queue, queueIndex, shuffle, repeat, paused, position, mediaDuration, resolving, playbackAllowed, crossfadeSeconds, crossfadeAvailable, nativeOutput.mode, gapless, stopAfterCurrent, prefetchNetworkRevision]);

  React.useEffect(() => {
    saveMusicSources(rememberSources, connections);
  }, [rememberSources, connections]);

  React.useEffect(() => {
    storeRecentPlays(history, rememberSources);
  }, [history, rememberSources]);

  // Repair old history in place, one metadata lookup at a time, away from audio startup.
  const triedCovers = React.useRef(new Set<string>());
  React.useEffect(() => {
    if (!visible || resolving || !supportsYouTubeMusic() || !connections.some(source => source.id === YOUTUBE_MUSIC_ID)) return;
    const controller = new AbortController();
    const updateCovers = async () => {
      for (const entry of history) {
        const { id, artworkURL } = entry.track;
        if (controller.signal.aborted) return;
        if (entry.sourceId !== YOUTUBE_MUSIC_ID || entry.albumCover || triedCovers.current.has(id)
          || (tab !== 'library' && (playingSourceId !== entry.sourceId || selectedTrack?.id !== id))
          || (artworkURL && !artworkURL.startsWith('https://i.ytimg.com/'))) continue;
        try {
          const cover = await recordingAlbumCover(requestYouTubeMusic, id, controller.signal);
          if (controller.signal.aborted) return;
          triedCovers.current.add(id);
          if (cover) setRecent(items => items.map(item => item.sourceId === entry.sourceId && item.track.id === id
            ? { ...item, albumCover: cover } : item));
        } catch { if (controller.signal.aborted) return; }
      }
      for (const id of triedCovers.current) {
        if (!history.some(entry => entry.track.id === id)) triedCovers.current.delete(id);
      }
    };
    void updateCovers();
    return () => controller.abort();
  }, [visible, resolving, connections, history, tab, playingSourceId, selectedTrack?.id]);

  React.useEffect(() => {
    if (!rememberSources) { storage.remove(MUSIC_QUEUE_KEY); return; }
    const sources = new Set(connections.map(source => source.id));
    const persist = () => storage.set(MUSIC_QUEUE_KEY, musicQueueSnapshot({ version: 2, queue: withoutUpcomingAutoMix(queue, queueIndex), index: queueIndex,
      position: queuePosition.current, shuffle, repeat }, sources));
    persist();
    window.addEventListener('pagehide', persist);
    return () => window.removeEventListener('pagehide', persist);
  }, [rememberSources, connections, queue, queueIndex, shuffle, repeat, queueCheckpoint, paused]);

  function persistLibrary(next: typeof playlists): boolean {
    if (!saveMusicLibrary(next)) {
      setSaveNotice(t`Could not write the library. Check available storage or library limits.`);
      setLibraryError(t`Could not write the library. Check available storage or library limits.`);
      return false;
    }
    setLibraryError('');
    setPlaylists(next);
    return true;
  }

  React.useEffect(() => {
    saveAudioProfile(audioProfile);
  }, [audioProfile]);

  React.useEffect(() => {
    if (!nativeAudio.current || resolving || !playbackAllowed) return;
    nativeControl('dsp', nativeDspMode(audioProfile, eqEnabled, matrixWanted));
    if (!matrixWanted) { nativeMeter.current = null; setNativeMeterAvailable(false); }
  }, [playing, resolving, playbackAllowed, audioProfile, eqEnabled, matrixWanted]);

  const browserMode = browserPlayback?.mode, browserRequest = browserPlayback?.request;
  React.useEffect(() => {
    if (!broadcast || !resolving) return;
    const request = playbackRequest.current;
    const timer = setTimeout(() => {
      if (request === playbackRequest.current) stopBroadcast(t`The radio station did not respond. Try tuning in again.`);
    }, 20_000);
    return () => clearTimeout(timer);
  }, [broadcast, resolving, browserRequest]);
  React.useEffect(() => {
    const element = audioRef.current;
    if (!element || !streamUrl || !isHlsAudioMode(browserMode) || !currentBrowserSession(element)) return;
    const stop = mountAddonHls(streamUrl, element, () => {
      if (!currentBrowserSession(element)) return;
      element.pause();
      setResolving(false);
      setPaused(true);
      setPlayError(t`The addon HLS stream could not be played. Check its availability and desktop compatibility.`);
    });
    hlsCleanup.current = stop;
    return () => {
      if (hlsCleanup.current === stop) hlsCleanup.current = null;
      stop();
    };
  }, [streamUrl, browserMode, browserRequest]);

  React.useEffect(() => {
    const element = audioRef.current;
    const active = eqGraph.current;
    if (active && (outputId || active.element !== element || bypassBrowserGraph(browserPlayback?.mode))) {
      disposeBrowserGraph();
      setMatrixAnalyser(null);
    }
    if (outputId || !element || !streamUrl || !browserPlayback?.ready || bypassBrowserGraph(browserPlayback.mode)) return;
    const local = browserPlayback.mode === 'local';
    if (!(local && eqEnabled) && !matrixWanted && !eqGraph.current) return;
    try {
      if (!eqGraph.current) eqGraph.current = createBrowserAudioGraph(element);
      // Remote streams gain analysis only; their original sound stays unchanged.
      setBrowserEqualizer(eqGraph.current, audioProfile, local && eqEnabled);
      resumeBrowserGraph(eqGraph.current);
      setEqError('');
    } catch {
      setEqError(t`Audio analysis could not be initialized on this device.`);
      if (local) setEqEnabled(false);
      fallbackBrowserAudio(element);
    }
  }, [streamUrl, browserPlayback, eqEnabled, audioProfile, matrixWanted, outputId]);

  React.useEffect(() => {
    return () => {
      browserSession.current = null;
      stopBrowserHls();
      disposeBrowserGraph();
    };
  }, []);

  React.useEffect(() => {
    const urls = localURLs.current;
    return () => {
      for (const url of urls.values()) URL.revokeObjectURL(url);
      if (folderURL.current) URL.revokeObjectURL(folderURL.current);
      folderURL.current = null;
      advancePlaybackRequest();
    };
  }, []);

  React.useLayoutEffect(() => {
    if (wasSettingsOpen.current && !settingsOpen) {
      const opener=settingsReturnFocus.current;
      settingsReturnFocus.current=null;
      if (visible) {
        const available=opener?.isConnected&&opener.getClientRects().length&&!opener.closest('[inert],[hidden]')&&!opener.matches(':disabled');
        (available?opener:settingsTriggerRef.current)?.focus({ preventScroll: true });
      }
    }
    wasSettingsOpen.current = settingsOpen;
  }, [settingsOpen, visible]);

  React.useEffect(() => {
    if (!settingsOpen || !visible) return;
    settingsCloseRef.current?.focus({ preventScroll: true });
    const sheet = settingsCloseRef.current?.closest<HTMLElement>('[role="dialog"]');
    const dismiss = (event: KeyboardEvent) => {
      if (!sheet || event.defaultPrevented || event.isComposing || document.querySelector('dialog[open]') || sheet.querySelector('[data-ui="player-settings-choice"][data-state="open"]')) return;
      if (event.key === 'Escape') { event.preventDefault(); setSettingsOpen(false); return; }
      if (event.key !== 'Tab') return;
      const controls = Array.from(sheet.querySelectorAll<HTMLElement>('button,a[href],input,select,textarea,summary,[tabindex]')).filter(node =>
        (node.tagName==='SUMMARY'||node.tabIndex >= 0) && !node.matches(':disabled') && node.getClientRects().length > 0 &&
        !node.closest('[hidden],[inert],[aria-hidden="true"]') && getComputedStyle(node).visibility === 'visible');
      const first = controls[0], last = controls[controls.length - 1];
      if (!first || !last) { event.preventDefault(); return; }
      const active = document.activeElement;
      if (!sheet.contains(active) || (event.shiftKey ? active === first : active === last)) {
        event.preventDefault();
        (event.shiftKey ? last : first).focus();
      }
    };
    document.addEventListener('keydown', dismiss);
    return () => document.removeEventListener('keydown', dismiss);
  }, [settingsOpen, visible]);

  const settingsNavigationBlocked = visible && (expanded || themeVideoActive);
  React.useLayoutEffect(() => {
    onSettingsNavigationBlocked?.(settingsNavigationBlocked);
    return () => onSettingsNavigationBlocked?.(false);
  }, [onSettingsNavigationBlocked, settingsNavigationBlocked]);
  React.useEffect(() => {
    if (!visible || settingsTarget !== 'music-connect-source') return;
    if (settingsNavigationBlocked) {
      onSettingsTargetOpened?.(settingsTarget);
      return;
    }
    if (!settingsOpen) { openSourceSettings(); return; }
    if (sourcePane !== 'connected') { setSourcePane('connected'); return; }
    const heading = connectSourceHeading.current;
    if (!heading) return;
    const frame = requestAnimationFrame(() => {
      heading.focus();
      onSettingsTargetOpened?.(settingsTarget);
    });
    return () => cancelAnimationFrame(frame);
  },[visible, settingsTarget, settingsNavigationBlocked, settingsOpen, sourcePane, openSourceSettings, onSettingsTargetOpened]);

  React.useEffect(() => {
    if (visible && seriesIntent) setTab('anime-music');
  }, [visible, seriesIntent, setTab]);

  React.useEffect(() => {
    if (!visible) setExpanded(false);
  }, [visible]);

  React.useEffect(() => {
    if (!playbackAllowed) {
      if (importedSelection.current || discoveryPlaybackIntent.current !== null) cancelSearch();
      if (streamResolution.current) {
        advancePlaybackRequest();
        setResolving(false);
      }
      if (broadcast) { stopBroadcast(); setExpanded(false); return; }
      // Stop native music before entering the native video environment.
      if (nativeAudio.current || nativeMusicSourceId(playingSourceId)) {
        advancePlaybackRequest();
        stopNativeAudio();
        setResolving(false);
      }
      if (browserSession.current) browserSession.current.shouldPlay = false;
      audioRef.current?.pause();
      setPaused(true);
      setExpanded(false);
    }
  }, [playbackAllowed]);

  React.useEffect(() => {
    const controller = new AbortController();
    setStoreError('');
    setStoreLoading(true);
    loadStore(controller.signal).then(items => {
      if (!controller.signal.aborted) setStore(desktopStoreSuggestions(items));
    }).catch((error: unknown) => {
      if (!controller.signal.aborted) setStoreError((error as Error).message);
    }).finally(() => {
      if (!controller.signal.aborted) setStoreLoading(false);
    });
    return () => { controller.abort(); };
  }, [storeRevision]);
  React.useEffect(() => () => { generation.current++; searchAbort.current?.abort(); }, []);

  async function connect(event: React.FormEvent) {
    event.preventDefault();
    if (connectingRequest.current === generation.current) return;
    cancelSearch();
    const request = ++generation.current;
    connectingRequest.current = request;
    setConnecting(true);
    setSearching(false);
    setResolving(false);
    setConnectError('');
    setTracks([]);
    setSearchedQuery('');
    setSearchFilter('all');
    setTopResult(undefined);
    setPlayError('');
    try {
      const url = manifestUrlFor(manifestInput);
      const addon = await loadAddon(url);
      if (request !== generation.current) return;
      const existing = connections.find((source) => source.url === url);
      const id = existing?.id ?? crypto.randomUUID();
      if (existing) sourceHealth.forget(musicSourceHealth(existing));
      setConnections((previous) => existing
        ? previous.map((source) => source.id === id ? { id, url, manifest: addon, kind: 'eclipse' as const } : source)
        : [...previous, { id, url, manifest: addon, kind: 'eclipse' as const }]);
      setSelectedId(id);
      resetMusicNavigation();
      setManifestInput('');
      setSearchError('');
      setQuery('');
      setCollections([]);
      setTab(addon.catalogs?.length ? 'discover' : 'search');
      setSettingsOpen(false);
    } catch (error) {
      if (request === generation.current) setConnectError((error as Error).message);
    } finally {
      if (connectingRequest.current === request) connectingRequest.current = null;
      if (request === generation.current) setConnecting(false);
    }
  }

  function connectYouTubeMusic() {
    if (!supportsYouTubeMusic()) return;
    const source = youtubeMusicConnection();
    setConnections(previous => previous.some(item => item.id === source.id) ? previous : [...previous, source]);
    switchSource(source.id);
    setTab('search');
    setSettingsOpen(false);
  }

  function connectSoundCloudMusic() {
    if (!supportsSoundCloudMusic()) return;
    const source = soundcloudMusicConnection();
    setConnections(previous => previous.some(item => item.id === source.id) ? previous : [...previous, source]);
    switchSource(source.id);
    setTab('search');
    setSettingsOpen(false);
  }

  function search(event: React.SyntheticEvent, refresh = false, filter = searchFilter, remember = false) {
    event.preventDefault();
    return runCatalogueSearch(query, refresh, filter, remember);
  }

  function submitVisibleSearch(event: React.FormEvent) {
    event.preventDefault();
    if (!searching) submitMusicQuery(query,searchFilter);
  }

  function submitMusicQuery(term:string, filter:YouTubeSearchFilter) {
    if (!searchSource || !term.trim()) return;
    if (connections.length > 1 && confirmedSearchSource.current !== searchSource.id) {
      pendingSearchSource.current = { query:term, filter };
      setSourceChoiceNeeded(true);
      setSearchSourceOpen(true);
      return;
    }
    void runCatalogueSearch(term, false, filter, true);
  }

  function changeSearchSourceMenu(open: boolean) {
    setSearchSourceOpen(open);
    if (!open) {
      pendingSearchSource.current = null;
      setSourceChoiceNeeded(false);
    }
  }

  async function runCatalogueSearch(value: string, refresh = false, filter = searchFilter, remember = false, lookupSource = searchSource) {
    if (!lookupSource || !value.trim()) return;
    const term = value.trim();
    if (remember) setRecentSearches(previous => rememberMusicSearch(previous, lookupSource.id, term));
    const effectiveFilter = lookupSource.kind === 'youtube-music' ? filter : 'all';
    submitSearchVisit(lookupSource.id, term, effectiveFilter);
    setSearchSourceId(lookupSource.id);
    setSearchedQuery(term);
    const { controller, request } = beginSearch();
    catalogueSearch.current = controller;
    setSearching(true);
    setConnecting(false);
    setSearchError('');
    setTracks([]);
    setCollections([]);
    setTopResult(undefined);
    const finish = sourceHealth.start(musicSourceHealth(lookupSource), 'catalogue');
    try {
      const result = await providerFor(lookupSource).search(term, controller.signal, partial => {
        if (request === generation.current && !controller.signal.aborted) setTracks(partial.tracks);
      }, refresh, effectiveFilter);
      finish(request === generation.current && !controller.signal.aborted ? 'online' : undefined);
      if (request === generation.current && !controller.signal.aborted) {
        setTracks(result.tracks);
        setCollections([...result.albums, ...result.artists, ...result.playlists]);
        setTopResult(result.topResult);
      }
    } catch (error) {
      finish(request === generation.current && !controller.signal.aborted ? readHealthFailure('music', error) : undefined);
      if (request === generation.current && !controller.signal.aborted) setSearchError((error as Error).message);
    } finally {
      if (searchAbort.current === controller) searchAbort.current = null;
      if (catalogueSearch.current === controller) {
        catalogueSearch.current = null;
        if (request === generation.current) setSearching(false);
      }
    }
  }

  function chooseSearchSource(id: string) {
    const next = connections.find(source => source.id === id);
    if (!next) return;
    const pending = pendingSearchSource.current;
    confirmedSearchSource.current = next.id;
    if (pending) {
      pendingSearchSource.current = null;
      setSourceChoiceNeeded(false);
      const filter = next.id === searchSource?.id ? pending.filter : 'all';
      setSearchFilter(filter);
      void runCatalogueSearch(pending.query, false, filter, true, next);
      return;
    }
    if (next.id === searchSource?.id) return;
    setSearchFilter('all');
    // Re-run the visible submitted query only. Unsubmitted edits stay local,
    // and changing the catalogue never changes the active player or queue.
    if (searchedQuery && query.trim() === searchedQuery) {
      void runCatalogueSearch(searchedQuery, false, 'all', false, next);
      return;
    }
    const obsolete = catalogueSearch.current;
    obsolete?.abort();
    catalogueSearch.current = null;
    if (searchAbort.current === obsolete) searchAbort.current = null;
    submitSearchVisit(next.id, '', 'all');
    setSearchSourceId(next.id);
    setSearchedQuery('');
    setSearchError('');
    setSearching(false);
    setTracks([]);
    setCollections([]);
    setTopResult(undefined);
  }

  function chooseSearchFilter(event: React.MouseEvent, filter: YouTubeSearchFilter) {
    if (filter === searchFilter) return;
    setSearchFilter(filter);
    if (query.trim()) void search(event, false, filter);
    else {
      ++generation.current; cancelSearch(); setSearching(false);
      setTracks([]); setCollections([]); setTopResult(undefined); setSearchedQuery(''); setSearchError('');
    }
  }

  function resolveMusicStream(source: MusicConnection, track: EclipseTrack, signal: AbortSignal): Promise<EclipseStream> {
    signal.throwIfAborted();
    if (isNetworkMusicSource(source.id)) return prepareMusicNetworkTrack(musicNetworkProfile,track.id,signal,source.id===WEBDAV_MUSIC_SOURCE_ID?'webdav-prepare':'prepare');
    if (source.kind === 'soundcloud' && !supportsSoundCloudMusic()) throw new Error(t`Native music playback is unavailable in this build.`);
    // Windows resolves the public watch target natively; keep its hot path.
    if (source.kind === 'youtube-music' && appBridge()?.platform === 'windows') return Promise.resolve({ url: nativeYouTubeTarget(track.id) });
    return providerFor(source).resolve(track, signal);
  }

  function findAlternateRecording(source: MusicConnection, track: EclipseTrack, signal: AbortSignal, eclipseOnly = false) {
    return resolveEclipseFallback({
      source, track, signal, alternatives: eclipseOnly ? connectedSources.current.filter(eclipseSource) : connectedSources.current,
      isAvailable: candidate => playbackAllowedRef.current &&
        connectedSources.current.some(item => item.id === candidate.id) &&
        (candidate.kind !== 'youtube-music' || supportsYouTubeMusic()) &&
        (candidate.kind !== 'soundcloud' || supportsSoundCloudMusic()),
      search: (candidate, query, attempt) => providerFor(candidate).search(query, attempt),
      resolve: resolveMusicStream,
    });
  }

  async function findMetadataTrack(song: Pick<EclipseTrack, 'title' | 'artist'>, metadataTrack?: EclipseTrack, source = activeSource) {
    // Only an explicit known-song lookup can start playback. Free-text searches
    // show results and never send the query to other providers.
    const term = (song.artist + ' ' + song.title).trim();
    if (source) {
      submitSearchVisit(source.id, term, 'all');
      setSearchSourceId(source.id);
    } else setTab('search');
    setQuery(term);
    setSearchedQuery(term);
    setSearchFilter('all');
    setTopResult(undefined);
    setTracks([]);
    setCollections([]);
    setSearchError('');
    if (!source) return;
    const { controller, request } = beginSearch();
    catalogueSearch.current = controller;
    const target = metadataTrack ?? { id: '', title: song.title, artist: song.artist };
    const autoMatch = eclipseSource(source) && recordingSearchQuery(target) ? target : undefined;
    const canPlayMatch = () => discoveryPlaybackIntent.current === request &&
      request === generation.current && !controller.signal.aborted && playbackAllowedRef.current;
    if (autoMatch) discoveryPlaybackIntent.current = request;
    setSearching(true);
    try {
      const result = await providerFor(source).search(term, controller.signal, partial => {
        if (request === generation.current && !controller.signal.aborted) setTracks(partial.tracks);
      });
      if (request === generation.current && !controller.signal.aborted) {
        setTracks(result.tracks);
        setCollections([...result.albums, ...result.artists, ...result.playlists]);
        setTopResult(result.topResult);
        if (autoMatch && canPlayMatch()) {
          const match = exactDiscoveryTrack(autoMatch, result.tracks);
          // Keep the existing Find this song result list when the selected
          // source can already find it; only its miss needs automatic relay.
          if (match && !metadataTrack) return;
          const alternate = match || !fallbackEnabled ? null : await findAlternateRecording(source, autoMatch, controller.signal);
          if (!canPlayMatch()) return;
          if (match || alternate) {
            discoveryPlaybackIntent.current = null;
            searchAbort.current = null;
            setSearching(false);
            if (alternate) {
              setQueue(queueTracks(alternate.source.id, [alternate.track]));
              const sourceName = alternate.source.manifest.name;
              toast.info(t`Exact match found on ${sourceName}.`);
              void play(alternate.track, 0, alternate.source, true, 0, undefined, alternate.stream);
            } else if (match) playCollection(source, [match], 0);
          } else if (result.tracks.length === 0 && fallbackEnabled) setSearchError(t`No matching recording was found in your connected music sources.`);
        }
      }
    } catch (reason) {
      if (request === generation.current && !controller.signal.aborted)
        setSearchError(reason instanceof Error ? reason.message : t`Search failed.`);
    } finally {
      if (discoveryPlaybackIntent.current === request) discoveryPlaybackIntent.current = null;
      if (searchAbort.current === controller) searchAbort.current = null;
      if (catalogueSearch.current === controller) catalogueSearch.current = null;
      if (request === generation.current) setSearching(false);
    }
  }

  /** A broadcast is a session, not a saveable or seekable recording. Reuse
   * the mounted browser audio engine and its existing CORS/direct fallback. */
  function stopBroadcast(error = '') {
    advancePlaybackRequest();
    clearBrowserAudio();
    setPosition(0);
    setDuration(0);
    setPaused(true);
    setResolving(false);
    setPlayError(error);
  }
  function playBroadcast(station: InkStation) {
    if (!playbackAllowedRef.current) return;
    resumeOnPlay.current = null;
    const request = advancePlaybackRequest();
    if (searchAbort.current) { ++generation.current; cancelSearch(); }
    stopNativeAudio();
    clearBrowserAudio();
    releaseFolderURL();
    setRadioEnd(null);
    setQueue([]);
    setQueueIndex(-1);
    setPlaying(inkStationTrack(station));
    setPlayingSourceId(INK_RADIO_SOURCE);
    setSearching(false);
    setPosition(0);
    setDuration(0);
    setPaused(true);
    setPlayError('');
    setEqError('');
    setQuality('');
    setAudioBadges([]);
    setResolving(true);
    startBrowserAudio(station.url, request, 'cors');
  }
  function chooseBroadcast(id: string) {
    const station = inkStation(id);
    if (!station || !playbackAllowedRef.current) return;
    if (broadcast?.id === id && (resolving || !paused) && !playError) stopBroadcast();
    else playBroadcast(station);
  }

  function playNetworkCollection(source:MusicConnection, track:EclipseTrack, results:EclipseTrack[]) {
    if (!supportsMusicNetwork()||!playbackAllowedRef.current) return;
    const at=results.findIndex(row=>row.id===track.id);
    if (at<0) return;
    replaceMusicQueue(queueTracks(source.id,results));
    setSettingsOpen(false);
    void play(track,at,source,true,0);
  }

  async function play(track: EclipseTrack, at: number, source: MusicConnection, fromQueue = false, resumeAt?: number,
    fade?: { from: string; epoch: number }, preparedStream?: EclipseStream, eclipseOnly = false) {
    eclipseOnly ||= fromQueue && queueRef.current[at]?.eclipseOnly === true;
    resumeAt ??= isNetworkMusicSource(source.id) ? 0 : trackResume.positionFor(source.id,track.id,track.duration);
    resumeOnPlay.current = null;
    const request = advancePlaybackRequest();
    const controller = new AbortController();
    streamResolution.current = controller;
    importPrefetch.current?.abort();
    if (searchAbort.current) { ++generation.current; cancelSearch(); }
    const validNative = source.kind === 'youtube-music' ? /^[\w-]{11}$/.test(track.id)
      : source.kind === 'soundcloud' && publicSoundCloudId(track.id);
    const advance = validNative && playingSourceId === source.id && appBridge()?.platform === 'windows'
      && !!appBridge()?.nativeMusicAudio && playbackAllowedRef.current;
    const adopt = fade && advance && source.id === YOUTUBE_MUSIC_ID && crossfadeAvailable
      && nativeAudio.current?.request === fade.from && resumeAt === 0;
    if (adopt && nativeAudio.current) {
      // The new load is the handoff; issuing advance here would destroy the
      // foreground before the native worker could overlap both decoders.
      clearTimeout(nativeAudio.current.timer);
      nativeAudio.current = null;
      prefetchSent.current = null;
    } else stopNativeAudio(advance);
    clearBrowserAudio();
    releaseFolderURL();
    if (!fromQueue) setQueue(queueTracks(source.id,tracks));
    setQueueIndex(at);
    setPlaying(track);
    setEqError('');
    nativeMeter.current = null;
    setNativeMeterAvailable(false);
    setPlayingSourceId(source.id);
    if(eclipseOnly&&eclipseSource(source)&&queueRef.current[at]?.autoMix)setAutoMixSource(current=>current?source.id:current);
    setSearching(false);
    setStreamUrl('');
    setPlayError('');
    setPosition(resumeAt);
    setDuration(track.duration ?? 0);
    setPaused(true);
    setQuality('');
    setAudioBadges([]);
    setResolving(true);
    try {
      let playbackSource = source, playbackTrack = track, stream: EclipseStream;
      try {
        stream = preparedStream ?? await resolveMusicStream(source, track, controller.signal);
      } catch (reason) {
        if (controller.signal.aborted || request !== playbackRequest.current || !playbackAllowedRef.current ||
          !fallbackEnabled || isNetworkMusicSource(source.id) || !eclipseSource(source) || !isEclipseTrackUnavailable(reason)) throw reason;
        const alternate = await findAlternateRecording(source, track, controller.signal, eclipseOnly);
        if (!alternate) {
          if (eclipseOnly) throw reason;
          throw new Error(t`No matching recording was found in your connected music sources.`);
        }
        if (request !== playbackRequest.current || controller.signal.aborted) return;
        ({ source: playbackSource, track: playbackTrack, stream } = alternate);
        if (eclipseOnly) {
          setQueue(items => items.map((item, index) => index === at && (item.autoMix || item.eclipseOnly) && item.id === track.id
            ? { ...alternate.track, queueSourceId: alternate.source.id, ...(item.autoMix ? { autoMix: true } : { eclipseOnly: true }) }
            : item));
          if (queueRef.current[at]?.autoMix) setAutoMixSource(current => current === source.id ? alternate.source.id : current);
        }
        setPlaying(playbackTrack);
        setPlayingSourceId(playbackSource.id);
        setDuration(playbackTrack.duration ?? track.duration ?? 0);
        const sourceName = playbackSource.manifest.name;
        toast.info(t`Exact match found on ${sourceName}.`);
      }
      if (request !== playbackRequest.current || controller.signal.aborted) return;
      if (!playbackAllowedRef.current) {
        setPlaying(null);
        setPlayingSourceId('');
        setQueue([]);
        setQueueIndex(-1);
        return;
      }
      setQuality(stream.quality ?? stream.format ?? '');
      setAudioBadges(providerAudioBadges(stream.format, stream.quality));
      if (nativeMusicKind(playbackSource.kind) || isNetworkMusicSource(playbackSource.id)) {
        if (selectedOutput.current) throw new Error(t`This source uses native audio. Choose System default in Music settings to play it.`);
        const bridge = appBridge();
        if (!bridge?.nativeMusicAudio) throw new Error(t`Native music playback is unavailable in this build.`);
        const id = 'music-audio-' + request;
        const timer = setTimeout(() => {
          if (nativeAudio.current?.request !== id) return;
          stopNativeAudio();
          setResolving(false);
          setPaused(true);
          setPlayError(t`Native music playback timed out.`);
        // Windows bounds initial YouTube bytes at 60s and decoder opening
        // at another 20s. Let native diagnostics arrive before the UI watchdog
        // cancels the request; other platforms keep their original deadline.
        }, playbackSource.kind === 'soundcloud' ? 125_000 : bridge.platform === 'windows' ? 95_000 : 50_000);
        nativeAudio.current = { request: id, sourceId: playbackSource.id, track: playbackTrack, recorded: false, timer,
          ...(resumeAt > 0 ? { resumeAt } : {}) };
        bridge.send({ type: 'music-audio-load', request: id, url: stream.url, volume: musicPlaybackGain(volumeRef.current), replayGain, output: selectedNativeOutput.current,
          ...(adopt && fade ? { fadeFrom: fade.from, fadeEpoch: fade.epoch } : {}) });
      } else {
        const mode = stream.manifest === 'hls' ? 'hls' : 'cors';
        // Resolving a URL does not prove that the media is playable. Record
        // only after the current browser session emits playing.
        startBrowserAudio(stream.url, request, mode, resumeAt, { sourceId: playbackSource.id, track: playbackTrack });
      }
    } catch (error) {
      if (request === playbackRequest.current && !controller.signal.aborted) {
        // A missing recording in an automatic batch should not end the mix or
        // switch to YouTube audio. Advance only through computed Eclipse picks.
        if (eclipseOnly && isEclipseTrackUnavailable(error) &&
          queueRef.current[at]?.autoMix && queueRef.current[at]?.id === track.id &&
          queueRef.current[at + 1]?.autoMix) {
          playQueueAt(at + 1);
          return;
        }
        importedMatches.forgetTrack(source.id, track.id);
        stopNativeAudio();
        if (adopt && fade) appBridge()?.send({ type: 'music-audio-control', request: fade.from, action: 'stop', value: 0 });
        setPlayError(error instanceof Error ? error.message : t`The browser audio engine could not play this stream.`);
      }
    } finally {
      if (streamResolution.current === controller) streamResolution.current = null;
      if (request === playbackRequest.current && !nativeAudio.current && !isHlsAudioMode(browserSession.current?.mode)) setResolving(false);
    }
  }

  function replaceMusicQueue(after: QueueEntry<EclipseTrack>[]) {
    const before = queueRef.current.slice(Math.max(0,queueIndex+1));
    setQueue(after);
    if (before.length)
      setQueueRemoval({before,after,request:playbackRequest.current+1,replaced:true});
  }
  function playSearchTrack(track: EclipseTrack, at: number, source: MusicConnection) {
    if (source.kind === undefined || source.kind === 'eclipse') {
      animeSearchSeed.current=hasAnimeCredit(track,tracks)?{sourceId:source.id,trackId:track.id}:null;
      const mixing=autoMixSource===source.id&&repeat==='off';
      const results=mixing?[track]:eclipseSearchQueue(track,tracks,searchedQuery);
      const index=results.findIndex(row=>row.id===track.id);
      replaceMusicQueue(queueTracks(source.id,results).map((entry,i)=>i>index?{...entry,searchContinuation:true}:entry));
      void play(track,index,source,true);
    } else {
      replaceMusicQueue(queueTracks(source.id,tracks));
      void play(track,at,source,true);
    }
  }

  const playCollection: PlayCollection = (source, songs, at) => {
    if (!songs[at]) return;
    replaceMusicQueue(queueTracks(source.id,songs));
    void play(songs[at], at, source, true);
  };

  const importLocalFiles = React.useCallback((files: File[]) => {
    const supported = files.filter(isMusicAudioFile)
      .slice(0, Math.max(0, 250 - localURLs.current.size));
    const tracks = supported.map<EclipseTrack>(file => {
      const id = 'local:' + crypto.randomUUID();
      localURLs.current.set(id, URL.createObjectURL(file));
      return {
        id,
        title: file.name.replace(/\.[^.]+$/, ''),
        artist: t`Local file`,
        album: t`This session`,
      } satisfies EclipseTrack;
    });
    if (tracks.length) {
      setSessionTracks(current => [...current,...tracks].slice(-250));
      setLibraryView('local');
      setLocalLibraryRequest(v=>v+1);
      setLibraryError('');
      // Present the drop immediately, then enrich a bounded number in order.
      void (async () => {
        for (let i=0;i<Math.min(tracks.length,30);i++) {
          const track=tracks[i];
          if (!localURLs.current.has(track.id)) continue;
          const metadata = await readLocalAudioMetadata(supported[i]).catch(()=>null);
          if (!metadata || !localURLs.current.has(track.id)) continue;
          const enriched={...track,title:metadata.title||track.title,
            artist:metadata.artists.join('; ')||track.artist,album:metadata.album||track.album,
            duration:metadata.duration||track.duration};
          setSessionTracks(rows=>rows.map(row=>row.id===track.id?enriched:row));
          setPlaying(row=>row?.id===track.id?{...row,...enriched}:row);
          setQueue(rows=>rows.map(row=>row.id===track.id&&row.queueSourceId===LOCAL_SOURCE?{...row,...enriched}:row));
        }
      })();
    } else {
      setLibraryError(t`No supported audio files were selected.`);
    }
    return tracks;
  }, [setQueue]);
  async function queueDroppedMusic(transfer:DataTransfer) {
    const files=await droppedMusicFiles(transfer);
    if (!files.length) {toast.info(t`No supported audio files were dropped.`);return;}
    const added=importLocalFiles(files.slice(0,Math.max(0,1000-queueRef.current.length)));
    if (!added.length) {toast.info(t`No more audio files fit in the current session or queue.`);return;}
    revokeNativeTransition();
    setQueue(items=>enqueueTracks(items,Math.min(queueIndex,items.length-1),queueTracks(LOCAL_SOURCE,added),'append'));
    toast.success(t`Local audio added to Up Next.`);
  }

  React.useEffect(() => {
    if (!vaultAudio) { lastVaultAudio.current = null; return; }
    if (lastVaultAudio.current === vaultAudio || (playOpenedAudio && !playbackAllowed)) return;
    lastVaultAudio.current = vaultAudio;
    const [opened]=importLocalFiles([vaultAudio]);
    if (opened && openedAudioOriginal) explorerOriginals.current.set(opened.id,openedAudioOriginal);
    if (opened && playOpenedAudio && playbackAllowedRef.current) {
      setQueue(queueTracks(LOCAL_SOURCE,[opened]));
      void playLocalTrack(opened,0,true);
    }
    onVaultAudioImported?.();
  }, [vaultAudio, playOpenedAudio, openedAudioOriginal, playbackAllowed, importLocalFiles, onVaultAudioImported]);

  function releaseFolderURL() {
    if (folderURL.current) URL.revokeObjectURL(folderURL.current);
    folderURL.current = null;
  }

  function stopFolderPlayback() {
    if (playingSourceId !== LOCAL_SOURCE || !playing?.id.startsWith('folder:')) return;
    advancePlaybackRequest();
    clearBrowserAudio();
    releaseFolderURL();
    setPlaying(null);
    setPlayingSourceId('');
    setStreamUrl('');
    setQueue([]);
    setQueueIndex(-1);
    setResolving(false);
    setPlayError('');
    setExpanded(false);
  }

  async function playLocalTrack(track: EclipseTrack, at: number, fromQueue = false, resumeAt?: number) {
    resumeAt ??= trackResume.positionFor(LOCAL_SOURCE,track.id,track.duration);
    const sessionUrl = localURLs.current.get(track.id);
    const file = folderFiles.get(track.id);
    const saved=savedAudio.find(entry=>entry.id===track.id);
    if (file && folder.busy) return;
    if (!sessionUrl && !file && !saved) {
      setLibraryError(t`This local file is no longer available. Reopen it from your device.`);
      return;
    }
    resumeOnPlay.current = null;
    const request = advancePlaybackRequest();
    importPrefetch.current?.abort();
    if (importedSelection.current) { ++generation.current; cancelSearch(); }
    stopNativeAudio();
    clearBrowserAudio();
    releaseFolderURL();
    if (!fromQueue) {
      const list = saved ? savedAudioTracks : file ? folderTracks : sessionTracks;
      setQueue(queueTracks(LOCAL_SOURCE,list));
      setQueueIndex(Math.max(0, list.findIndex(item => item.id === track.id)));
    } else setQueueIndex(at);
    setPlaying(track);
    setPlayingSourceId(LOCAL_SOURCE);
    setStreamUrl('');
    setLibraryError('');
    setPlayError('');
    setPosition(resumeAt);
    setDuration(track.duration ?? 0);
    setPaused(true);
    setResolving(!!(file||saved));
    setQuality(t`Local`);
    setAudioBadges([]);
    try {
      if (file||saved) {
        const selected = saved ? await getVaultAudioFile(saved) : await file!.getFile();
        if (request !== playbackRequest.current) return;
        if (!playbackAllowedRef.current) {
          setPlaying(null);
          setPlayingSourceId('');
          setQueue([]);
          setQueueIndex(-1);
          return;
        }
        folderURL.current = URL.createObjectURL(selected);
        startBrowserAudio(folderURL.current, request, 'local', resumeAt, { sourceId: LOCAL_SOURCE, track });
      } else if (sessionUrl) startBrowserAudio(sessionUrl, request, 'local', resumeAt, { sourceId: LOCAL_SOURCE, track });
    } catch {
      if (request === playbackRequest.current)
        setPlayError(t`This local file is no longer available. Reopen it from your device.`);
    } finally {
      if (request === playbackRequest.current) setResolving(false);
    }
  }

  const favorites = playlists.find(list => list.id === SAVED_PLAYLIST_ID);
  const isTrackSaved = (source: MusicConnection, track: EclipseTrack) => isSavedMusicTrack(favorites, track, source.id);
  const isCollectionSaved = (source: MusicConnection, item: EclipseCatalogItem) => item.type !== 'track' &&
    playlists.some(list => sameMusicCollection(list.collection, { sourceId: source.id, id: item.id, type: item.type as 'album' | 'artist' | 'playlist' }));
  function saveTracksInLibrary(sourceId: string, tracks: EclipseTrack[]): boolean {
    const next = saveMusicTracks(playlists, SAVED_PLAYLIST_ID, t`Saved tracks`, tracks, sourceId);
    if (!next) { setSaveNotice(t`Library limit reached or invalid track metadata. No changes were made.`); return false; }
    if (!persistLibrary(next)) return false;
    setSaveNotice(t`Saved to your library.`);
    return true;
  }
  function toggleTrackInLibrary(sourceId: string, track: EclipseTrack): boolean {
    if (isSavedMusicTrack(favorites, track, sourceId)) {
      if (!persistLibrary(playlists.map(list => list.id !== SAVED_PLAYLIST_ID ? list : {
        ...list, tracks: list.tracks.filter(entry => entry.id !== track.id || entry.sourceId !== sourceId),
      }))) return false;
      setSaveNotice(t`Removed from saved tracks.`);
      return true;
    }
    return saveTracksInLibrary(sourceId, [track]);
  }
  function saveCollectionInLibrary(source: MusicConnection, item: EclipseCatalogItem, title: string, tracks: EclipseTrack[]): boolean {
    if (item.type === 'track') return false;
    const next = saveMusicCollection(playlists, { sourceId: source.id, id: item.id, type: item.type }, title, tracks);
    if (!next) { setSaveNotice(t`Collection exceeds library limits or contains invalid tracks. No changes were made.`); return false; }
    if (!persistLibrary(next)) return false;
    setSaveNotice(t`Collection saved to your library.`);
    return true;
  }
  function queueMusic(sourceId:string,items:EclipseTrack[],mode:QueueMode) {
    if(!items.length||!playbackAllowedRef.current)return;
    if(queue.length+items.length>1000){toast.error(t`The playback queue is full.`);return;}
    if(sourceId!==LOCAL_SOURCE&&!connections.some(source=>source.id===sourceId)){toast.error(t`Connect the original music source to queue this track.`);return;}
    revokeNativeTransition();
    setQueue(current=>enqueueTracks(current,queueIndex,queueTracks(sourceId,items),mode));
    toast.success(mode==='next'?t`Added to play next.`:t`Added to playback queue.`);
  }
  function mixLibraryTracks(): MixTrack[] {
    const eclipse = new Map(connections.filter(source => eclipseSource(source) && source.manifest.resources.includes('stream')).map(source => [source.id, source]));
    const rows: MixTrack[] = [];
    function add(sourceId: string | undefined, track: EclipseTrack) {
      if (!sourceId) return;
      const sourceName = sourceId === LOCAL_SOURCE ? t`Local audio` : eclipse.get(sourceId)?.manifest.name;
      if (sourceName) rows.push({ sourceId, sourceName, track });
    }
    if (suggestions && !suggestions.loading && !suggestions.error) {
      for (const track of suggestions.tracks.slice(0, 12)) add(suggestions.sourceId, track);
    }
    if (searchSource) for (const track of tracks.slice(0, 12)) add(searchSource.id, track);
    for (const entry of smartTracks) {
      if (entry.available) add(entry.track.sourceId, entry.track);
      if (rows.length >= 60) break;
    }
    return rows;
  }

  function queueMixPicks(rows: MixTrack[], startNow = false) {
    if (!playbackAllowedRef.current || !rows.length || (startNow && themeVideoActiveRef.current)) return false;
    const entries: QueueEntry<EclipseTrack>[] = [];
    for (const { sourceId, track } of rows) {
      if (sourceId === LOCAL_SOURCE) {
        const local = localTracks.find(item => item.id === track.id);
        if (!local || (folder.busy && folderFiles.has(local.id))) {
          toast.error(t`A local track is no longer available. Preview the mix again.`);
          return false;
        }
        entries.push({ ...local, queueSourceId: sourceId });
      } else {
        const source = connectedSources.current.find(item => item.id === sourceId);
        if (!source || !eclipseSource(source) || !source.manifest.resources.includes('stream')) {
          toast.error(t`An Eclipse source changed. Preview the mix again.`);
          return false;
        }
        entries.push({ ...track, queueSourceId: sourceId, eclipseOnly: true });
      }
    }
    const current = queueRef.current;
    const next = enqueueTracks(current, queueIndex, entries, startNow ? 'next' : 'append');
    if (next === current) {
      toast.error(t`There isn’t room to add this mix to the playback queue.`);
      return false;
    }
    revokeNativeTransition();
    setQueue(next);
    if (startNow) {
      setReadingPlayerMode('full');
      playQueueAt(queueIndex + 1);
    } else toast.success(t`Mix added to Up Next.`);
    return true;
  }

  function queueSavedTrack(track:SavedMusicTrack,mode:QueueMode) {
    if(track.sourceId&&track.sourceId!==LOCAL_SOURCE){queueMusic(track.sourceId,[track],mode);return;}
    const local=localTracks.find(item=>item.id===track.id)||(isTransferredTrack(track)?findLocalPlaylistMatch(track,localTracks):null);
    if(local){queueMusic(LOCAL_SOURCE,[local],mode);return;}
    if(isTransferredTrack(track)&&activeSource){void matchTransferredTracks([track],mode);return;}
    toast.error(t`Find a playable match for this track before adding it to the queue.`);
  }

  function resolveSavedQueue(tracks: SavedMusicTrack[]) {
    const entries: QueueEntry<EclipseTrack>[] = [];
    for (const track of tracks) {
      if (track.sourceId && track.sourceId !== LOCAL_SOURCE) {
        if (!connections.some(source => source.id === track.sourceId)) return { problem: 'source' } as const;
        entries.push(...queueTracks(track.sourceId, [track]));
      } else {
        const local = localTracks.find(item => item.id === track.id)
          || (isTransferredTrack(track) ? findLocalPlaylistMatch(track, localTracks) : null);
        if (!local || (folder.busy && folderFiles.has(local.id))) return { problem: 'local' } as const;
        entries.push(...queueTracks(LOCAL_SOURCE, [local]));
      }
    }
    return { entries } as const;
  }

  function queueSavedCollection(tracks:SavedMusicTrack[],mode:QueueMode){
    if(!tracks.length||!playbackAllowedRef.current)return;
    if(queue.length+tracks.length>1000){toast.error(t`The playback queue is full.`);return;}
    const resolved = resolveSavedQueue(tracks);
    if (!resolved.entries) {
      if (resolved.problem === 'local' && tracks.every(isTransferredTrack) && activeSource) {
        void matchTransferredTracks(tracks, mode);
        return;
      }
      toast.error(resolved.problem === 'source' ? t`Connect the original music source to queue this collection.`
        : t`Find playable matches before queuing this collection.`);
      return;
    }
    const { entries } = resolved;
    revokeNativeTransition();
    setQueue(current=>enqueueTracks(current,queueIndex,entries,mode));
    toast.success(mode==='next'?t`Added to play next.`:t`Added to playback queue.`);
  }

  async function matchTransferredTracks(entries:SavedMusicTrack[],mode:QueueMode|'play'){
    const source=activeSource;
    if(!source||!playbackAllowedRef.current){setLibraryError(t`Connect a music source to match this imported playlist.`);return;}
    const pending = pendingImportedQueue(source.id, entries);
    if (!pending.length || pending.length !== entries.length) return;
    if (pending.length > 1000 || (mode !== 'play' && queueRef.current.length + pending.length > 1000)) {
      toast.error(t`The playback queue is full.`);return;
    }
    setLibraryError('');
    if (mode !== 'play') {
      revokeNativeTransition();
      setQueue(current => enqueueTracks(current, queueIndex, pending, mode));
      toast.success(mode==='next'?t`Added to play next.`:t`Added to playback queue.`);
      return;
    }
    // Shuffle is already applied to the supplied entries by the library.
    // Queue the complete order as metadata, resolving only the first match.
    await selectImportedQueue(pending, importedCandidateOrder(pending.length, 0), true);
  }

  async function selectImportedQueue(snapshot: QueueEntry<EclipseTrack>[], indexes: number[], replace: boolean) {
    const original = queueRef.current;
    const { controller, request } = beginSearch();
    importedSelection.current = controller;
    const playback = playbackRequest.current;
    const valid = () => request === generation.current && !controller.signal.aborted && playbackAllowedRef.current &&
      playback === playbackRequest.current && queueRef.current === original;
    setLibraryError('');
    setSearching(false);
    setImportMatchProgress({ done: 0, total: indexes.length });
    try {
      const selection = await firstPlayableImportedEntry(snapshot, indexes, (entry, signal) => {
        const source = connections.find(item => item.id === entry.queueSourceId);
        return source ? importedMatches.resolve(entry, (query, requestSignal) => providerFor(source).search(query, requestSignal), signal) : Promise.resolve(null);
      }, controller.signal, (done, total) => { if (valid()) setImportMatchProgress({ done, total }); });
      if (!valid()) return;
      const committed = commitImportedSelection(snapshot, selection);
      if (!committed) {
        // Remove confirmed misses only from the upcoming portion, never shift
        // the currently playing occurrence. A failed search is not a miss.
        if (!replace && selection.skipped.length) {
          const missed = new Set(selection.skipped);
          setQueue(current => current.filter((_, at) => at <= queueIndex || !missed.has(at)));
        }
        const message = t`No matching playable tracks were found in the selected music source.`;
        setLibraryError(message);
        if (tab !== 'library') toast.error(message);
        return;
      }
      if (replace) { setShuffle(false); resumeOnPlay.current = null; }
      setQueue(committed.queue);
      playResolvedQueueEntry(committed.queue[committed.index], committed.index);
      const skipped = selection.skipped.length;
      if (skipped) toast.info(t`${skipped} imported tracks could not be matched and were skipped.`);
    } catch {
      if (valid()) {
        const message = t`Could not match this imported track. Check the music source and try again.`;
        setLibraryError(message);
        if (tab !== 'library') toast.error(message);
      }
    } finally {
      if (importedSelection.current === controller) importedSelection.current = null;
      if (searchAbort.current === controller) { searchAbort.current = null; setImportMatchProgress(null); }
    }
  }

  function playQueueAt(at:number, fade?: { from: string; epoch: number }, direction: 1 | -1 = 1) {
    const snapshot = queueRef.current;
    const entry = snapshot[at];
    if (!entry || themeVideoActiveRef.current || !playbackAllowedRef.current) return;
    if (entry.pendingMatch) {
      // A metadata-only ID must never reach an addon or native audio resolver.
      void selectImportedQueue(snapshot, importedCandidateOrder(snapshot.length, at, queueIndex, repeat === 'all', direction), false);
      return;
    }
    playResolvedQueueEntry(entry, at, fade);
  }

  function playResolvedQueueEntry(entry: QueueEntry<EclipseTrack>, at:number, fade?: { from: string; epoch: number }) {
    if (entry.pendingMatch || !playbackAllowedRef.current) return;
    const {queueSourceId,...track}=entry;
    delete track.playNext;
    delete track.pendingMatch;
    delete track.autoMix;
    delete track.searchContinuation;
    delete track.eclipseOnly;
    const resumeAt = at === queueIndex && playing?.id === entry.id && playingSourceId === queueSourceId ? resumeOnPlay.current ?? undefined : undefined;
    if(queueSourceId===LOCAL_SOURCE){
      if(!localTracks.some(item=>item.id===track.id)||(folder.busy&&folderFiles.has(track.id))){toast.error(t`This local file is no longer available. Reopen it from your device.`);return;}
      setQueue(items=>consumeQueuePriority(items,at));
      void playLocalTrack(track,at,true,resumeAt);
      return;
    }
    const source=networkSourceFor(queueSourceId)??connections.find(item=>item.id===queueSourceId);
    if(!source || (entry.eclipseOnly && !eclipseSource(source))){toast.error(t`Connect the original music source to play this track.`);return;}
    setQueue(items=>consumeQueuePriority(items,at));
    void play(track,at,source,true,resumeAt,fade,undefined,entry.autoMix===true);
  }
  function changeArtistFollowing(artist: FollowedArtist, following: boolean) {
    const next = writeArtistFollowing(artist, following);
    if (!next) { toast.error(t`Could not update followed artists. Check storage and Library limits.`); return; }
    setFollowedArtists(next);
  }
  const collectionSaving = {
    isTrackSaved, isCollectionSaved,
    trackInformation: (track: EclipseTrack, sourceId: string) => trackInformationAction(track, sourceId),
    playlistAction: (track:EclipseTrack,sourceId:string)=>playlistAction(track,sourceId),
    isArtistFollowed: (sourceId: string, artistId: string) => followedArtists.some(artist => artist.sourceId === sourceId && artist.artistId === artistId),
    onArtistFollow: (sourceId: string, artistId: string, title: string, next: boolean) => changeArtistFollowing({ sourceId, artistId, title }, next),
    onToggleTrack: (source: MusicConnection, track: EclipseTrack) => toggleTrackInLibrary(source.id, track),
    onSaveCollection: saveCollectionInLibrary,
    onQueue: (source:MusicConnection,tracks:EclipseTrack[],mode:QueueMode)=>queueMusic(source.id,tracks,mode),
  };
  function togglePlayingFavorite() {
    if (playing && playingSourceId && playingSourceId !== LOCAL_SOURCE && !isNetworkMusicSource(playingSourceId) && !broadcast) toggleTrackInLibrary(playingSourceId, playing);
  }

  async function playSavedTrack(entry: SavedMusicTrack) {
    setLibraryError('');
    if (entry.sourceId && entry.sourceId !== LOCAL_SOURCE) {
      // A verified, source-owned ID isn't a search suggestion. Never send it
      // to another provider or prefer a similar-looking local file.
      const owner = connections.find(source => source.id === entry.sourceId);
      if (!owner) {
        setLibraryError(t`Connect the original music source to play this track.`);
        return;
      }
      setQueue(queueTracks(owner.id, [entry]));
      void play(entry, 0, owner, true);
      return;
    }
    const localTrack = localTracks.find(track => track.id === entry.id)
      ?? (!entry.sourceId ? findLocalPlaylistMatch(entry, localTracks) : null);
    if (localTrack) {
      const at = localTracks.findIndex(track => track.id === localTrack.id);
      void playLocalTrack(localTrack, Math.max(0,at), false);
      return;
    }
    if (isTransferredTrack(entry)) {
      await matchTransferredTracks([entry], 'play');
      return;
    }
    if (entry.sourceId === LOCAL_SOURCE || entry.id.startsWith('vault-audio:') ||
        entry.id.startsWith('local:') || entry.id.startsWith('folder:')) {
      setLibraryError(t`This local file is no longer available. Reopen it from your device.`);
      return;
    }
    const source = activeSource;
    if (!source) {
      setLibraryError(t`Connect a music source to play saved tracks.`);
      return;
    }
    const { controller, request } = beginSearch();
    setSearching(false);
    try {
      const result = await providerFor(source).search(entry.artist + ' ' + entry.title, controller.signal);
      if (request !== generation.current || controller.signal.aborted) return;
      const match = findImportedTrackMatch(entry,result.tracks);
      if (!match) {
        setLibraryError(t`No matching playable track was found in the active music source.`);
        return;
      }
      setQueue(queueTracks(source.id,[match]));
      void play(match, 0, source, true);
    } catch {
      if (request === generation.current && !controller.signal.aborted)
        setLibraryError(t`Could not search the active music source for this saved track.`);
    } finally {
      if (searchAbort.current === controller) searchAbort.current = null;
    }
  }

  function pauseMusicForTvVersion() {
    // The preview has its own media element, not a queue item. Keep the
    // normal player, queue and source intact while the TV cut plays.
    revokeNativeTransition();setRadioEnd(null);
    if (nativeAudio.current) nativeControl('pause', 1);
    if (browserSession.current) browserSession.current.shouldPlay = false;
    audioRef.current?.pause();
    if (streamResolution.current) {
      advancePlaybackRequest();
      setResolving(false);
    }
    setPaused(true);
  }

  function seek(seconds: number) {
    if (broadcast) return;
    if (resumeOnPlay.current !== null && Number.isFinite(seconds)) {
      const at = Math.max(0, Math.min(seconds, duration || 86400));
      resumeOnPlay.current = at;
      setPosition(at);
      return;
    }
    if (nativeAudio.current && Number.isFinite(seconds)) {
      if (!resolving) nativeControl('seek', Math.max(0, Math.min(seconds, duration || seconds)));
      return;
    }
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(seconds)) return;
    const maximum = Number.isFinite(audio.duration) ? audio.duration : duration;
    audio.currentTime = Math.max(0, Math.min(seconds, maximum));
    setPosition(audio.currentTime);
  }

  function toggle() {
    if (themeVideoActiveRef.current || !playbackAllowedRef.current) return;
    if (broadcast) {
      if (resolving || (!paused && !playError)) stopBroadcast();
      else playBroadcast(broadcast);
      return;
    }
    if (resolving) return;
    setRadioEnd(null);
    if (resumeOnPlay.current !== null && playing && queueIndex >= 0) { playQueueAt(queueIndex); return; }
    if (nativeAudio.current) {
      if (!resolving) nativeControl(nativeFade ? 'pause-fade' : 'pause', paused ? 0 : 1);
      return;
    }
    const source = networkSourceFor(playingSourceId)??connections.find(item => item.id === playingSourceId);
    if (playing && source && playError && isHlsAudioMode(browserSession.current?.mode)) {
      void play(playing, queueIndex, source, true, position);
      return;
    }
    if (playing && source && (isNetworkMusicSource(source.id) || nativeMusicKind(source.kind)) && !resolving) {
      void play(playing,queueIndex,source,true);
      return;
    }
    const audio = audioRef.current;
    if (!audio) return;
    const session = currentBrowserSession(audio);
    if (audio.paused) {
      if (session) session.shouldPlay = true;
      setPlayError('');
      void beginBrowserPlayback(audio);
    } else {
      if (session) session.shouldPlay = false;
      audio.pause();
    }
  }

  // Report metadata only; the playback queue and URLs remain in this mounted player.
  React.useEffect(() => {
    const restored = playbackRequest.current === 0 && resumeOnPlay.current !== null && recent.some(entry=>entry.sourceId===playingSourceId&&entry.track.id===playing?.id);
    const confirmed = confirmedPlayback === playbackRequest.current || restored;
    onResumeRows?.(musicResumeRows(recent, connections.map(source => source.id),
      confirmed && playing && !broadcast && !resolving && !playError ? {sourceId:playingSourceId, track:playing} : undefined));
  }, [recent, connections, playing, playingSourceId, broadcast, resolving, playError, confirmedPlayback, onResumeRows]);

  const handledResume = React.useRef<unknown>(null);
  const handledSearch = React.useRef<typeof searchIntent>(null);
  React.useEffect(() => {
    if (!visible || !searchIntent || handledSearch.current === searchIntent) return;
    handledSearch.current = searchIntent;
    onSearchIntentOpened?.(searchIntent);
    if ('mix' in searchIntent) {setTab('discover');setMixDraft({rows:mixLibraryTracks(),prompt:searchIntent.prompt});return;}
    setTab('search');setQuery(searchIntent.query);setSearchFilter('all');
    submitMusicQuery(searchIntent.query,'all');
  }, [visible,searchIntent,onSearchIntentOpened]);
  React.useEffect(() => {
    const target = desktopArea?.resumeTarget;
    if (!visible || !playbackAllowed || target?.kind !== 'music' || handledResume.current === target) return;
    handledResume.current = target;
    desktopArea?.consumeResume?.(target);
    // Opening the current player must never replace its queue or reset position.
    if (playing?.id === target.trackId && playingSourceId === target.sourceId && !playError) return;
    if(target.sourceId===LOCAL_SOURCE){
      const local=localTracks.find(track=>track.id===target.trackId);
      if(local){setTab('library','local');void playLocalTrack(local,0);return;}
    }
    const source = connections.find(item => item.id === target.sourceId);
    const entry = recent.find(item => item.sourceId === target.sourceId && item.track.id === target.trackId);
    setTab('library');
    if (!source || !entry) {
      setLibraryError(t`Connect the original music source to play this track.`);
      return;
    }
    setLibraryError('');
    setQueue(queueTracks(source.id,[entry.track]));
    void play(entry.track, 0, source, true);
  }, [visible, playbackAllowed, desktopArea?.resumeTarget]);

  function next(auto = false) {
    if (broadcast || themeVideoActiveRef.current) return;
    if (auto && playing && !isNetworkMusicSource(playingSourceId)) trackResume.finish(playingSourceId,playing.id);
    if (auto && stopAfterRequest.current === playbackRequest.current) {
      setStopAfter(false);
      setRadioEnd(null);
      resumeOnPlay.current = 0;
      const audio = audioRef.current;
      if (audio) {
        const session = currentBrowserSession(audio);
        if (session) session.shouldPlay = false;
        audio.pause();
      }
      setPaused(true);
      setPosition(0);
      return;
    }
    // A natural end must not steal an explicit imported-playlist selection.
    if (auto && importedSelection.current) { setPaused(true); return; }
    const source = connections.find((item) => item.id === playingSourceId);
    if (!queue.length) return;
    if (auto && repeat === 'one' && playing) {
      const privateSource=networkSourceFor(playingSourceId);
      if (privateSource) {void play(playing,queueIndex,privateSource,true,0);return;}
      if (source && nativeMusicKind(source.kind) && playing) {
        void play(playing, queueIndex, source, true);
        return;
      }
      seek(0);
      const audio = audioRef.current;
      if (audio) {
        const session = currentBrowserSession(audio);
        if (session) session.shouldPlay = true;
        void beginBrowserPlayback(audio);
      }
      return;
    }
    const currentQueue = queueRef.current;
    const at=eclipseAutoMix ? eclipseAutoMixNextIndex(currentQueue,queueIndex,shuffle) : nextQueueIndex(currentQueue,queueIndex,shuffle,repeat);
    if(at<0){
      if(auto)setPaused(true);
      if(((auto&&autoMix)||eclipseAutoMix||sameCollection)&&source&&playing){
        const intent={request:playbackRequest.current,sourceId:source.id,seedId:playing.id,manual:!auto,collection:sameCollection};
        setRadioEnd(current=>current?.request===intent.request&&current.manual&&current.collection===intent.collection ? current : intent);
      }else if(!auto && eclipsePlaying && repeat==='off'){
        toast.info(t`Up Next is empty. Add a track or turn on AutoMix.`,{id:'tsugi-automix-empty',style:autoMixToastStyle});
      }
      return;
    }
    playQueueAt(at);
  }

  React.useEffect(()=>()=>{radioProbe.current?.controller.abort();radioProbe.current=null;},[radioEnd]);
  // Keep the same radio lookup alive while its tracks play. Refill before
  // the queue runs out, and reseed only after a batch is spent.
  React.useEffect(()=>{
    if(!eclipseAutoMix||!playingSource||!playing||!playbackAllowed||
      themeVideoActiveRef.current||importedSelection.current||queueRef.current!==queue||
      !suggestions||suggestions.sourceId!==playingSource.id||suggestions.seedId!==suggestionSeed?.id||
      queue.length-queueIndex-1>3)return;
    const extra=eclipseAutoMixTracks(queue,queueIndex,playingSource.id,playing.id,eclipseRadioCandidates(suggestions.tracks),true);
    if(extra.length){
      if(!radioEnd&&!resolving&&!playError&&confirmedPlayback===playbackRequest.current)setQueue([...queue,...extra]);
    }else if(!suggestions.loading&&anchorTrack&&anchorTrack!==playing){
      setMixAnchor({sourceId:playingSource.id,track:playing});
    }
  },[eclipseAutoMix,radioEnd,playingSource,playing,resolving,playError,playbackAllowed,confirmedPlayback,suggestions,suggestionSeed,
    anchorTrack,queue,queueIndex,setQueue,unavailableRadio]);
  // Consume the manual-next or natural-end intent after React has committed pending manual
  // queue edits. A manual addition in the same batch always wins over radio;
  // a new playback session or disabled opt-in invalidates the intent.
  React.useEffect(()=>{
    if(!radioEnd)return;
    if((!autoMix&&!radioEnd.collection)||(autoMix&&radioEnd.collection)||!playingSource||!playing||!playbackAllowedRef.current||themeVideoActive||importedSelection.current||
      playbackRequest.current!==radioEnd.request||playingSource.id!==radioEnd.sourceId||playing.id!==radioEnd.seedId){
      setRadioEnd(null);return;
    }
    if(resolving)return;
    const currentQueue=queueRef.current;
    const manual=eclipseAutoMix ? eclipseAutoMixNextIndex(currentQueue,queueIndex,shuffle) : nextQueueIndex(currentQueue,queueIndex,shuffle,repeat);
    if(manual>=0){setRadioEnd(null);playQueueAt(manual);return;}
    const eclipseContinuation=eclipseAutoMix||radioEnd.collection;
    if((!eclipseContinuation&&shuffle)||repeat!=='off'||queueIndex!==currentQueue.length-1||currentQueue.length>=1000){setRadioEnd(null);return;}
    const noNextTrack=()=>{
      setRadioEnd(null);
      if(radioEnd.manual)toast.info(radioEnd.collection?t`No other tracks from this album or soundtrack were found on this source.`:t`AutoMix couldn’t find another track on this source.`,{id:'tsugi-automix-empty',style:autoMixToastStyle});
    };
    if(playError){noNextTrack();return;}
    if(!suggestions||suggestions.sourceId!==playingSource.id||suggestions.seedId!==suggestionSeed?.id)return;
    if(playingSource.kind==='youtube-music'&&suggestions.kind!=='radio'){setRadioEnd(null);return;}
    if(suggestions.error){if(!anchorTrack||anchorTrack===playing)noNextTrack();return;}
    if(radioEnd.collection&&suggestions.kind==='artist'&&!suggestions.loading){noNextTrack();return;}
    if((!eclipseContinuation||(!radioEnd.manual&&!radioEnd.collection))&&(suggestions.loading||suggestions.loadingMore))return;
    const extra=eclipseContinuation
      ? eclipseAutoMixTracks(currentQueue,queueIndex,playingSource.id,playing.id,eclipseRadioCandidates(suggestions.tracks))
      : radioContinuation(currentQueue,queueIndex,playingSource.id,playing.id,suggestions.tracks,{automatic:true,enabled:autoMix,shuffle,repeat,distinctRecordings:eclipsePlaying});
    if(!extra.length&&(suggestions.loading||suggestions.loadingMore))return;
    if(!extra.length && suggestions.more && !suggestions.pageError && suggestions.loadMore){
      suggestions.loadMore();return;
    }
    if(!extra.length){if(!anchorTrack||anchorTrack===playing)noNextTrack();return;}
    if(eclipseContinuation&&(radioEnd.manual||radioEnd.collection)){
      if(radioProbe.current?.intent===radioEnd)return;
      // Resolve while the current song is still playing. A catalogue match alone
      // does not mean an Eclipse addon can serve that recording.
      const [candidate,...rest]=extra;
      if(!candidate)return;
      const controller=new AbortController();
      const probe={controller,intent:radioEnd};
      radioProbe.current=probe;
      void (async()=>{
        try {
          let source=playingSource, track:EclipseTrack=candidate, stream:EclipseStream;
          try {
            stream=await resolveMusicStream(source,track,AbortSignal.any([controller.signal,AbortSignal.timeout(18_000)]));
          } catch (reason) {
            if(controller.signal.aborted||!fallbackEnabled||!isEclipseTrackUnavailable(reason))throw reason;
            const match=await findAlternateRecording(source,track,controller.signal,true);
            if(!match)throw reason;
            ({source,track,stream}=match);
          }
          if(controller.signal.aborted||playbackRequest.current!==radioEnd.request||!playbackAllowedRef.current||themeVideoActiveRef.current)return;
          if(queueRef.current!==currentQueue){
            // A manual queue edit supersedes the probe, even in this React batch.
            setUnavailableRadio(previous=>previous?.request===radioEnd.request?{...previous}:{request:radioEnd.request,ids:[]});
            return;
          }
          setRadioEnd(null);
          const flags=radioEnd.collection?{autoMix:undefined,eclipseOnly:true as const}:{autoMix:true as const};
          setQueue([...currentQueue,{...track,queueSourceId:source.id,...flags},...rest.map(row=>({...row,...flags}))]);
          void play(track,currentQueue.length,source,true,0,undefined,stream,true);
        } catch {
          if(!controller.signal.aborted)setUnavailableRadio(previous=>({request:radioEnd.request,ids:[
            ...(previous?.request===radioEnd.request?previous.ids:[]),candidate.id,
          ]}));
        } finally {
          if(radioProbe.current===probe)radioProbe.current=null;
        }
      })();
      return;
    }
    setRadioEnd(null);
    setQueue([...currentQueue,...extra]);
    playQueueAt(currentQueue.length);
  },[radioEnd,suggestions,suggestionSeed,anchorTrack,autoMix,playingSource,playing,resolving,playError,queue,queueIndex,shuffle,repeat,eclipsePlaying,eclipseAutoMix,themeVideoActive,unavailableRadio,fallbackEnabled]);

  function previous() {
    if (broadcast || themeVideoActiveRef.current) return;
    if (position > 3) return seek(0);
    if(queueIndex<0||!queue.length)return;
    const at = queueIndex > 0 ? queueIndex - 1 : repeat === 'all' ? queue.length - 1 : 0;
    playQueueAt(at, undefined, -1);
  }

  function changeVolume(value: number) {
    const safe = Number.isFinite(value) ? Math.min(1, Math.max(0, value)) : 0;
    setVolume(safe);
    volumeRef.current = safe;
    const gain = musicPlaybackGain(safe);
    nativeControl('volume', gain);
    if (audioRef.current) audioRef.current.volume = gain;
  }

  function switchSource(id: string) {
    cancelSearch();
    ++generation.current;
    setSelectedId(id);
    confirmedSearchSource.current = id;
    setSearchSourceId(undefined);
    setSearchedQuery('');
    setSearchFilter('all');
    setTopResult(undefined);
    setTracks([]);
    setCollections([]);
    resetMusicNavigation();
    setQuery('');
    setSearchError('');
    setSearching(false);
    setConnecting(false);
    setConnectError('');
  }

  function forgetSearches(sourceId: string) {
    setRecentSearches(previous => {
      if (!previous.has(sourceId)) return previous;
      const next = new Map(previous);
      next.delete(sourceId);
      return next;
    });
  }

  function removeSource(id: string) {
    const previous = connections.find(source => source.id === id);
    if (previous) sourceHealth.forget(musicSourceHealth(previous));
    if (checkingSource === id) {
      checkController.current?.abort();
      checkController.current = null;
      setCheckingSource(undefined);
    }
    revokeNativeTransition();
    importedMatches.removeSource(id);
    if (id === YOUTUBE_MUSIC_ID) {
      clearYouTubeMusicMetadata();
      if (appBridge()?.platform === 'windows') void requestYouTubeMusic('cache', 'disable').catch(() => {});
    }
    if(autoMixSource===id)setAutoMixSource(null);
    cancelSearch();
    setSearching(false);
    ++generation.current;
    connectedSources.current = connectedSources.current.filter(source => source.id !== id);
    setConnections((previous) => previous.filter((source) => source.id !== id));
    forgetSearches(id);
    setRecent((previous) => previous.filter((entry) => entry.sourceId !== id));
    if (selectedId === id) setSelectedId(connections.find((source) => source.id !== id)?.id ?? '');
    if (searchSource?.id === id) {
      if (confirmedSearchSource.current === id) confirmedSearchSource.current = undefined;
      setSearchSourceId(undefined);
      setSearchedQuery('');
      setSearchFilter('all');
      setTopResult(undefined);
      setTracks([]);
      setCollections([]);
      resetMusicNavigation();
      setQuery('');
    }
    if (playingSourceId === id) {
      resumeOnPlay.current = null;
      advancePlaybackRequest();
      stopNativeAudio();
      clearBrowserAudio();
      setPlaying(null);
      setPlayingSourceId('');
      setStreamUrl('');
      setQueue([]);
      setQueueIndex(-1);
      setResolving(false);
      setPlayError('');
      setExpanded(false);
    } else {
      setQueue(items=>items.filter((entry,index)=>index<=queueIndex||entry.queueSourceId!==id));
    }
  }

  crossfadeReady.current = message => {
    const current = nativeAudio.current;
    const intent = prefetchSent.current;
    if (stopAfterRequest.current === playbackRequest.current || !crossfadeAvailable || !crossfadeSeconds || !current || current.request !== message.request
      || current.sourceId !== YOUTUBE_MUSIC_ID || playingSourceId !== current.sourceId
      || paused || resolving || playError || !playbackAllowedRef.current || !matchesNativeCrossfadeOffer(intent, message)
      || message.seconds !== crossfadeSeconds || !connections.some(source => source.id === current.sourceId)) return;
    const at = nativeCrossfadeIndex(queue, queueIndex, shuffle, repeat, current.sourceId, current.track.id);
    if (at < 0 || nativeYouTubeTarget(queue[at].id) !== message.url) return;
    // Consume first so a duplicate offer or the old decoder's EOF cannot
    // adopt twice. Ordinary queue bookkeeping still owns history/presence.
    prefetchSent.current = null;
    playQueueAt(at, { from: current.request, epoch: message.epoch });
  };

  gaplessTransition.current = message => {
    const current=nativeAudio.current;
    if (!current || current.request!==message.request || current.gaplessEpoch===message.epoch || nativeStopRequest.current===current.request) return;
    const snapshot=queueRef.current;
    const at=nativeCrossfadeIndex(snapshot,queueIndex,shuffle,repeat,current.sourceId,current.track.id);
    const entry=at>=0?snapshot[at]:undefined;
    const expected=entry&&!entry.pendingMatch ? nativeYouTubeTarget(entry.id) : null;
    if (!gapless||paused||resolving||playError||stopAfterRequest.current===playbackRequest.current||
      !playbackAllowedRef.current||!matchesNativeGaplessTransition(prefetchSent.current,message,expected)||!entry) {
      // The decoder already crossed a canceled boundary. Stop it, rather than
      // letting a delayed event replace the user's current track or queue.
      stopNativeAudio();
      setResolving(false);
      setPaused(true);
      resumeOnPlay.current=0;
      return;
    }
    const {queueSourceId,playNext: _priority,...track}=entry;
    trackResume.finish(current.sourceId,current.track.id);
    advancePlaybackRequest();
    prefetchSent.current=null;
    nativeAudio.current={request:current.request,sourceId:queueSourceId,track,recorded:false,gaplessEpoch:message.epoch};
    setQueue(items=>consumeQueuePriority(items,at));
    setQueueIndex(at);
    setPlaying(track);
    setAudioBadges([]);
    setPosition(0);
    setDuration(track.duration??0);
    setMediaDuration(0);
    setRadioEnd(null);
    setNativeMeterAvailable(false);
    nativeMeter.current=null;
  };

  nativeEvent.current = message => {
    const current = nativeAudio.current;
    if (!current || current.request !== message.request || !playbackAllowedRef.current) return;
    if (nativeStopRequest.current===current.request) {
      if (message.status==='stopped'||message.status==='ended'||message.status==='output-unavailable'||message.status==='error') settleExplicitStop();
      return;
    }
    if (message.status === 'paused' || message.status === 'loading') revokeNativeTransition();
    if (message.status !== 'loading') {
      clearTimeout(current.timer);
      current.timer = undefined;
    }
    if (message.status === 'output-unavailable') {
      const checkpoint=Number.isFinite(message.position) && message.position>0 ? message.position : current.resumeAt ?? queuePosition.current;
      resumeOnPlay.current=checkpoint;
      setPosition(checkpoint);
      stopNativeAudio();
      setResolving(false);
      setPaused(true);
      setPlayError(t`Windows couldn’t use the selected output. Reconnect it or choose another device, then press Play.`);
      return;
    }
    if (message.status === 'error') {
      importedMatches.forgetTrack(current.sourceId, current.track.id);
      setAudioBadges([]);
      nativeAudio.current = null;
      nativeMeter.current = null;
      setNativeMeterAvailable(false);
      prefetchSent.current = null;
      setResolving(false);
      setPaused(true);
      setPlayError(message.error || t`Native music playback failed.`);
      return;
    }
    if (Number.isFinite(message.duration) && message.duration > 0) {
      setDuration(message.duration);
      setMediaDuration(previous => stableMediaDuration(previous, message.duration));
    }
    if (current.resumeAt !== undefined && (message.status === 'playing' || message.status === 'paused') && Number.isFinite(message.duration) && message.duration > 0) {
      const at = Math.min(current.resumeAt, message.duration);
      current.resumeAt = undefined;
      nativeControl('seek', at);
    } else if (current.resumeAt === undefined && Number.isFinite(message.position)) setPosition(Math.max(0, message.position));
    setResolving(message.status === 'loading');
    setPaused(message.status !== 'playing');
    if (message.status === 'playing' && !current.recorded) {
      current.recorded = true;
      setConfirmedPlayback(playbackRequest.current);
      recordLibraryPlayback(current.sourceId, current.track);
    }
    if (message.status === 'ended') {
      nativeAudio.current = null;
      nativeMeter.current = null;
      setNativeMeterAvailable(false);
      next(true);
    }
  };

  const importMatchDone = importMatchProgress?.done ?? 0;
  const importMatchTotal = importMatchProgress?.total ?? 0;
  const filterLabels: Record<YouTubeSearchFilter, string> = {
    all:t`All`, songs:t`Songs`, videos:t`Videos`, albums:t`Albums`, artists:t`Artists`, playlists:t`Playlists`,
  };
  const showTop = searchSource?.kind === 'youtube-music' && searchFilter === 'all';
  const topTrackIndex = showTop && topResult?.type === 'track' ? tracks.findIndex(track => track.id === topResult.id) : -1;
  const topCollection = showTop && topResult && topResult.type !== 'track'
    ? collections.find(item => item.type === topResult.type && item.id === topResult.id) : undefined;
  const remainingTracks = tracks.length - (topTrackIndex >= 0 ? 1 : 0);
  const resultTrackCount = tracks.length;
  const resultCollectionCount = collections.length;
  const saveSearchTracks = searchSource && tracks.length > 0
    ? <button type="button" className="tsugi-read-action" disabled={tracks.every(track=>isTrackSaved(searchSource,track))}
        onClick={()=>saveTracksInLibrary(searchSource.id,tracks)}><FiPlus aria-hidden/><Trans>Save all tracks</Trans></button>
    : null;
  const searchNavigation = (track: EclipseTrack) => catalogueActionsFor(track, searchSource?.id);
  const renderSearchTrack = (track: EclipseTrack, at: number) => (
                <li key={track.id} className="tsugi-search-track-line" data-active={playing?.id === track.id && playingSourceId === searchSource?.id ? 'true' : 'false'}>
                  <QueueTrackContext title={track.title} navigation={searchNavigation(track)} share={musicShare(track,searchSource?.id)} onQueue={searchSource ? mode=>queueMusic(searchSource.id,[track],mode) : undefined}>
                  <button type="button" onClick={() => searchSource && playSearchTrack(track, at, searchSource)}
                    data-ui="music-track-row" aria-current={playing?.id === track.id && playingSourceId === searchSource?.id ? 'true' : undefined} className="flex min-w-0 flex-1 items-center gap-4 px-4 py-3 text-start focus-visible:outline focus-visible:outline-2 focus-visible:outline-white">
                    {track.artworkURL
                      ? <MusicArtwork source={track.artworkURL} target={160} loading="lazy" className="oto-row-art" />
                      : <span className="oto-row-art oto-row-placeholder"><BiDisc aria-hidden /></span>}
                    <span className="min-w-0 flex-1">
                      <span className="block truncate font-medium">{track.title}</span>
                      <span className="block truncate text-xs text-[--muted]">
                        {track.artist}{track.album ? ' · ' + track.album : ''}
                      </span>
                    </span>
                    <span className="tsugi-track-duration">{typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration >= 0 ? Math.floor(track.duration / 60)+':'+String(Math.floor(track.duration % 60)).padStart(2, '0') : '—'}</span>
                  </button></QueueTrackContext>
                  {searchSource && <QueueTrackMenu navigation={searchNavigation(track)} share={musicShare(track,searchSource.id)} onQueue={mode=>queueMusic(searchSource.id,[track],mode)} />}
                  {searchSource?.id === YOUTUBE_MUSIC_ID && desktopArea?.openVaultMusic && <button type="button" className="tsugi-icon-action shrink-0" onClick={() => desktopArea.openVaultMusic?.({ id: track.id, title: track.title })} aria-label={t`Send track to Vault`} title={t`Send track to Vault`}><BrushDownload aria-hidden/></button>}
                  <button type="button" className="tsugi-icon-action shrink-0 tsugi-save-track" disabled={!searchSource} onClick={() => searchSource && toggleTrackInLibrary(searchSource.id,track)}
                    aria-pressed={!!searchSource && isTrackSaved(searchSource,track)} aria-label={t`Save track to library`} title={searchSource && isTrackSaved(searchSource,track) ? t`Remove from saved tracks` : t`Save track to library`}>
                    <BrushHeart aria-hidden fill={searchSource && isTrackSaved(searchSource,track) ? 'currentColor' : 'none'}/>
                  </button>
                </li>
  );
  const renderSearchCollection = (item: EclipseCatalogItem) => (
                    <button key={item.type + ':' + item.id} type="button"
                      onClick={() => openCollection(item, false, searchSource?.id)}
                      className="tsugi-search-collection flex shrink-0 flex-col items-stretch self-start text-start">
                      {item.artworkURL
                        ? <MusicArtwork source={item.artworkURL} target={384} loading="lazy"
                            className="aspect-square w-full rounded-xl object-cover" />
                        : <span className="tsugi-discovery-placeholder flex aspect-square items-center justify-center rounded-xl">
                            <BiDisc aria-hidden className="text-4xl" />
                          </span>}
                      <span className="mt-2 block truncate text-sm font-medium">{item.title}</span>
                      <span className="block truncate text-xs text-[--tsugi-muted]">{item.artist ?? item.type}</span>
                      {searchSource && isCollectionSaved(searchSource,item) && <span className="text-xs text-[--tsugi-accent]"><Trans>Saved</Trans></span>}
                    </button>
  );

  // This is the cross-workspace control surface, not a second audio player.
  // Minimize and dismiss change presentation only. Returning to Music or
  // selecting a different track restores the controls for the next visit.
  React.useEffect(()=>{setReadingPlayerMode('full');},[visible,playing?.id,playingSourceId]);

  const rootCanBack = navigation.cursor > 0;
  const rootCanForward = navigation.cursor + 1 < navigation.visits.length;
  const musicBack = () => { if (selectedCollection) { if(collectionBack.current) collectionBack.current(); else closeCollection(); } else navigateHistory(-1); };
  const musicForward = () => { if (selectedCollection && collectionForward.current) collectionForward.current(); else navigateHistory(1); };
  const navigationAvailable = () => visible && !expanded && !settingsOpen && !document.querySelector('[role=menu][data-state=open],dialog[open]');
  const catalogueOpener: CatalogueOpener = sourceId => {
    const connected = connections.find(source => source.id === sourceId);
    if (!connected) return;
    const open = (item: EclipseCatalogItem) => { setExpanded(false); openCollection(item, false, connected.id); };
    if (connected.id === YOUTUBE_MUSIC_ID && connected.kind === 'youtube-music' && supportsYouTubeMusic()) return open;
    if (!connected.kind || connected.kind === 'eclipse') return eclipseCatalogueOpener(connected.id, open);
  };
  function trackInformationAction(track: EclipseTrack, sourceId?: string): CardContextAction {
    const connected = connections.find(item => item.id === sourceId);
    // A filename or local tags are not sent as a search. Local recordings can
    // use an explicitly requested public recording code if one is present.
    const localRecordingCode = sourceId === LOCAL_SOURCE && !!track.isrc &&
      musicBrainzSearchQuery({ kind: 'recording', title: track.title, artist: track.artist, isrc: track.isrc })?.startsWith('isrc:');
    const show = (opener?: HTMLElement) => setTrackInformation({
      track, opener,
      sourceName: sourceId === LOCAL_SOURCE ? t`Local audio`
        : connected?.manifest.name ?? (sourceId ? t`Disconnected source` : t`Unknown source`),
      catalogue: catalogueOpener(sourceId),
      addToPlaylist: playlistAction(track,sourceId),
      recordingLookup: (!!connected || !!localRecordingCode) && appBridge()?.musicBrainzCatalogue === true,
      playlists: findMusicPlaylistMemberships(playlists, track.id, sourceId === LOCAL_SOURCE ? undefined : sourceId),
      badges: sourceId === playingSourceId && track.id === playing?.id ? audioBadges : [],
    });
    return { id: 'details', label: t`Track details`, run: show, runWithOpener: show };
  }
  function playlistAction(track:EclipseTrack,sourceId?:string):CardContextAction|undefined {
    const remote=connections.some(source=>source.id===sourceId);
    const stableLocal=sourceId===LOCAL_SOURCE && (track.id.startsWith('folder:') || /^vault-audio:[a-f0-9]{64}$/.test(track.id));
    if(!remote&&!stableLocal)return;
    const safe=savedTrack(track,remote?sourceId:undefined);
    if(!safe.title||(!safe.sourceId&&!safe.artist))return;
    const show=(opener?:HTMLElement)=>setPlaylistPick({track:safe,opener});
    return {id:'add-to-playlist',label:t`Add to playlist`,icon:'list',run:show,runWithOpener:show};
  }
  function savePlaylistPick(destination:PlaylistDestination):boolean {
    if(!playlistPick)return false;
    const track=playlistPick.track;
    // Storage is authoritative across Library/import changes. Build a single
    // atomic update and keep the original provider identity.
    let lists=readMusicLibrary();
    let target:MusicPlaylist|undefined;
    if('id' in destination)target=lists.find(list=>list.id===destination.id&&!list.collection&&list.id!==SAVED_PLAYLIST_ID);
    else {
      if(!destination.name.trim()||lists.length>=100)return false;
      target=createMusicPlaylist(destination.name);
      lists=[...lists,target];
    }
    if(!target||target.tracks.length>=1000||target.tracks.some(item=>item.id===track.id&&item.sourceId===track.sourceId))return false;
    const next=track.sourceId?saveMusicTracks(lists,target.id,target.name,[track],track.sourceId):
      lists.map(list=>list.id===target!.id?addToMusicPlaylist(list,track):list);
    if(!next||next.find(list=>list.id===target!.id)?.tracks.length!==target.tracks.length+1||!persistLibrary(next))return false;
    toast.success(t`Track added to playlist.`);
    return true;
  }
  const artistLookup = React.useRef<AbortController | null>(null);
  React.useEffect(() => () => artistLookup.current?.abort(), []);
  const catalogueActionsFor = (track:EclipseTrack,sourceId?:string):CardContextAction[] => {
    const connected=connections.find(source=>source.id===sourceId);
    const opener=catalogueOpener(sourceId);
    const known=opener?safeCatalogueLinks(track,opener.catalogueScope):{};
    const actions=opener?catalogueNavigationActions(track,opener):[];
    const artist=recommendationArtistName(track),album=recommendationAlbumName(track);
    const navigate=async(kind:'artist'|'album',focus?:'discography')=>{
      if(!connected)return;
      artistLookup.current?.abort();
      const controller=new AbortController();
      artistLookup.current=controller;
      const visit=navigationRef.current;
      const commit=(item:EclipseCatalogItem,metadata:boolean)=>{
        if(controller.signal.aborted||visit!==navigationRef.current)return;
        setExpanded(false);
        openCollection(item,metadata,connected.id,focus);
      };
      const direct=kind==='album'?known.albumLink:known.artistLinks?.length===1?known.artistLinks[0]:undefined;
      if(direct){commit({id:direct.id,title:direct.title,type:kind},false);return;}
      const signal=AbortSignal.any([controller.signal,AbortSignal.timeout(10_000)]);
      const owner=providerFor(connected);
      const metadata=connected.kind!=='youtube-music'&&supportsYouTubeMusic()?providerFor(youtubeMusicConnection()):undefined;
      const match=kind==='album'?await resolveRecommendationAlbum(track,owner,metadata,signal):await resolveRecommendationArtist(track,owner,metadata,signal);
      if(controller.signal.aborted||visit!==navigationRef.current)return;
      if(match){commit(match.item,match.metadata);return;}
      // No confident ID: show the owner's search results instead of opening
      // an unrelated release or silently starting playback.
      const term=kind==='album'?[artist,album].filter(Boolean).join(' '):artist;
      if(term){
        toast.info(kind==='album'?t`No exact album page was found. Showing search results.`:t`No exact artist page was found. Showing search results.`);
        setExpanded(false);setQuery(term);setSearchFilter(connected.kind==='youtube-music'?(kind==='album'?'albums':'artists'):'all');
        void runCatalogueSearch(term,false,kind==='album'?'albums':'artists',false,connected);
      }
    };
    if(connected&&artist){
      if(!known.artistLinks?.length)actions.push({id:'open-artist:lookup',label:t`Open artist`,run:()=>void navigate('artist')});
      actions.push({id:'open-discography',label:t`Open discography`,run:()=>void navigate('artist','discography')});
    }
    if(connected&&album&&!known.albumLink)actions.push({id:'open-album:lookup',label:t`Open album`,run:()=>void navigate('album')});
    const add=playlistAction(track,sourceId);
    if(add)actions.push(add);
    actions.push(trackInformationAction(track,sourceId));
    return actions;
  };
  const recommendationCatalogueActionsFor = (track:EclipseTrack,sourceId?:string)=>{
    const entries=catalogueActionsFor(track,sourceId);
    // Keep recommendation menu's established explicit Open artist action
    // when the provider supplies one unambiguous artist link.
    const direct=entries.filter(action=>action.id.startsWith('open-artist:')&&action.id!=='open-artist:lookup');
    if(direct.length===1)return entries.map(action=>action===direct[0]?{...action,label:t`Open artist`}:action);
    return entries;
  };
  const savedCatalogueActions = (track: SavedMusicTrack) => catalogueActionsFor(track,
    track.sourceId ?? (localTracks.some(local => local.id === track.id) ? LOCAL_SOURCE : undefined));
  React.useEffect(()=>{
    if(collectionSourceId&&!connections.some(source=>source.id===collectionSourceId))resetMusicNavigation();
  },[collectionSourceId,connections,resetMusicNavigation]);
  const railAlbumsList = playlists.filter(list => list.collection?.type === 'album');
  const railOtherCollections = playlists.filter(list => list.id !== SAVED_PLAYLIST_ID && list.collection?.type !== 'album');
  const renderRailCollection = (list: MusicPlaylist) => {
    const name = list.name;
    const artwork = list.tracks.find(track => track.artworkURL)?.artworkURL;
    return <button key={list.id} type="button"
      aria-label={t`Open saved collection: ${name}`} title={name} aria-current={tab === 'library' && libraryView === list.id ? 'page' : undefined}
      onClick={() => { setTab('library',list.id); }}>
      {artwork ? <MusicArtwork source={artwork} target={160} loading="lazy" className="oto-rail-cover" /> : <span className="oto-rail-cover oto-row-placeholder"><WatchIcon name="Disc"/></span>}
      <span className="oto-rail-collection-copy"><strong>{name}</strong><small>{list.collection?.type === 'album' ? <Trans>Album</Trans> : list.collection?.type === 'artist' ? <Trans>Artist</Trans> : <Trans>Playlist</Trans>}</small></span>
    </button>;
  };
  const musicNavigation = (
    <nav className="tsugi-rail-local tsugi-music-navigation"
          aria-label={t`Music sections`}>
          <button type="button" data-rail-primary="search" aria-keyshortcuts="Control+k Meta+k" aria-label={t`Search`} title={t`Search`} aria-current={!selectedCollection && tab === 'search' ? 'page' : undefined} onClick={openMusicSearch}><WatchIcon name="Search"/><span><Trans>Search</Trans></span><kbd aria-hidden="true"><Trans>Ctrl K</Trans></kbd></button>
          <span className="tsugi-rail-label"><Trans>Music</Trans></span>
          <button type="button" aria-current={tab === 'discover' ? 'page' : undefined}
            title={t`Discover`} onClick={() => setTab('discover')}><WatchIcon name="Compass"/><span><Trans>Discover</Trans></span></button>
          <button type="button" aria-current={tab === 'anime-music' ? 'page' : undefined}
            title={t`Anime Music`} onClick={() => setTab('anime-music')}><WatchIcon name="Clapperboard"/><span><Trans>Anime Music</Trans></span></button>
          <button type="button" aria-current={tab === 'listen' ? 'page' : undefined} title={t`Listen`} onClick={() => setTab('listen')}><WatchIcon name="Disc"/><span><Trans>Listen</Trans></span></button>
          <button type="button" aria-current={tab === 'ink' ? 'page' : undefined} title={t`Radio & Sets`} onClick={() => setTab('ink')}><WatchIcon name="Radio"/><span><Trans>Radio &amp; Sets</Trans></span></button>
          <button type="button" aria-current={tab === 'library' ? (libraryView === 'overview' ? 'page' : !selectedCollection && (libraryView === 'songs' || libraryView === 'albums') ? 'location' : undefined) : undefined}
            title={t`Library`} onClick={() => { setTab('library','overview'); }}><WatchIcon name="MusicLibrary"/><span><Trans>Library</Trans></span></button>
          <div className="oto-rail-collection-links" hidden={!!selectedCollection}>
            <button type="button" aria-current={tab === 'library' && libraryView === 'songs' ? 'page' : undefined} onClick={() => { setTab('library','songs'); }}><Trans>Songs</Trans></button>
            <button type="button" aria-current={tab === 'library' && libraryView === 'albums' ? 'page' : undefined} onClick={() => { setTab('library','albums'); }}><Trans>Albums</Trans></button>
          </div>
          <button type="button" title={t`Artists`} aria-current={selectedCollection?.type === 'artist' || (tab === 'library' && libraryView === 'artists') ? 'page' : undefined} onClick={() => { setTab('library','artists'); }}><WatchIcon name="Mic"/><span><Trans>Artists</Trans></span></button>
           <button type="button" aria-current={tab === 'library' && libraryView === 'recent' ? 'page' : undefined}
            title={t`Recently played`} onClick={() => { setTab('library','recent'); }}><WatchIcon name="History"/><span><Trans>Recently played</Trans></span></button>
          <button type="button" aria-current={tab === 'library' && libraryView === 'local' ? 'page' : undefined}
            title={t`Local music`} onClick={() => { setTab('library','local'); }}><WatchIcon name="Folder"/><span><Trans>Local music</Trans></span></button>
          <span className="tsugi-rail-label"><Trans>Playlists & albums</Trans></span>
          <button type="button" aria-current={tab === 'library' && libraryView === 'playlists' ? 'page' : undefined}
            title={t`Playlists`} onClick={()=>setTab('library','playlists')}><WatchIcon name="List"/><span><Trans>Playlists</Trans></span></button>
          <button type="button" aria-current={tab === 'library' && libraryView === SAVED_PLAYLIST_ID ? 'page' : undefined}
            title={t`Saved tracks`} onClick={() => { setTab('library',SAVED_PLAYLIST_ID); }}><WatchIcon name="Heart"/><span><Trans>Saved tracks</Trans></span></button>
          {railOtherCollections.length > 0 && <div className="oto-rail-collections">{railOtherCollections.map(renderRailCollection)}</div>}
          {railAlbumsList.length > 0 && <div className="oto-rail-albums">
            <button type="button" className="oto-rail-album-toggle" aria-expanded={railAlbums !== 'closed'} aria-controls={railAlbumsId}
              title={t`Saved albums`} onClick={() => setRailAlbums(current => current === 'closed' ? 'preview' : 'closed')}>
              <WatchIcon name="Down"/><span><Trans>Saved albums</Trans></span>
            </button>
            <div id={railAlbumsId} hidden={railAlbums === 'closed'}>
              <div className="oto-rail-collections">
                {(railAlbums === 'closed' ? [] : railAlbums === 'all' ? railAlbumsList : railAlbumsList.slice(0, RAIL_ALBUM_PREVIEW_COUNT)).map(renderRailCollection)}
              </div>
              {railAlbumsList.length > RAIL_ALBUM_PREVIEW_COUNT && <button type="button" className="oto-rail-album-toggle oto-rail-album-more"
                data-all={railAlbums === 'all'} aria-label={railAlbums === 'all' ? t`Show fewer saved albums` : t`Show all saved albums`}
                title={railAlbums === 'all' ? t`Show fewer saved albums` : t`Show all saved albums`}
                onClick={() => setRailAlbums(current => current === 'all' ? 'preview' : 'all')}>
                <WatchIcon name="Down"/><span aria-hidden>{railAlbums === 'all' ? <Trans>Show fewer</Trans> : <Trans>Show all</Trans>}</span>
              </button>}
            </div>
          </div>}
        </nav>
  );

  return (
    <>
    {(reading||watchCompanion) && playing && readingPlayerMode!=='closed' && <div className="tsugi-reading-music" data-ui="reading-music-controls" data-mode={readingPlayerMode}>
      <div className="tsugi-reading-track"><strong className="truncate" title={playing.title}>{playing.title}</strong>{playing.artist && readingPlayerMode==='full' && <small className="truncate">{playing.artist}</small>}</div>
      {readingPlayerMode==='full'&&<button type="button" disabled={resolving || !!broadcast} onClick={previous} aria-label={t({ id: "Previous track", message: "Previous track" })} className="tsugi-transport-button" data-transport-action="previous"><TransportGlyph action="previous" /></button>}
      <button type="button" disabled={resolving} onClick={toggle} aria-label={paused ? t({ id: "Play", message: "Play" }) : t({ id: "Pause", message: "Pause" })} className="tsugi-transport-button" data-transport-action="toggle"><TransportGlyph action="toggle" paused={paused} /></button>
      {readingPlayerMode==='full'&&<button type="button" disabled={resolving || !!broadcast} onClick={() => next()} aria-label={t({ id: "Next track", message: "Next track" })} className="tsugi-transport-button" data-transport-action="next"><TransportGlyph action="next" /></button>}
      <div className="tsugi-reading-music-window">
        {readingPlayerMode==='full'?<button type="button" aria-label={t`Minimize music controls`} title={t`Minimize music controls`} onClick={()=>setReadingPlayerMode('minimized')}><BrushMinus aria-hidden/></button>:<button type="button" aria-label={t`Restore music controls`} title={t`Restore music controls`} onClick={()=>setReadingPlayerMode('full')}><BrushExpand aria-hidden/></button>}
        <button type="button" aria-label={t`Close music controls`} title={t`Hide controls; music keeps playing`} onClick={()=>setReadingPlayerMode('closed')}><FiX aria-hidden/></button>
      </div>
    </div>}
    {watchCompanion && playbackAllowed && moodMixTitle && onMoodMixClosed &&
      <MusicMixBuilder key={moodMixTitle} moodTitle={moodMixTitle} library={mixLibraryTracks()} sources={connections}
        onAppend={queueMixPicks} onPlay={rows => queueMixPicks(rows, true)} onClose={onMoodMixClosed} />}
    <main ref={musicRoot} onLoadCapture={captureWorkspaceLight} data-page="music" data-music-view={tab} data-music-artwork-accent={!expanded && !!artworkAppearance.accent || undefined} style={{ display: visible ? 'block' : 'none', ...artworkAccentVariables(expanded ? null : artworkAppearance.accent), '--oto-player-cover-accent': artworkAppearance.ambient ?? 'var(--tsugi-accent)' } as React.CSSProperties & { '--oto-player-cover-accent': string }}
      className="tsugi-music-root tsugi-oto min-h-screen px-6 pb-36 pt-14 sm:px-[3vw]"
      onDragOver={event=>{
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        event.dataTransfer.dropEffect=playbackAllowed?'copy':'none';
      }}
      onDrop={event=>{
        if (!event.dataTransfer.types.includes('Files')) return;
        event.preventDefault();
        if (playbackAllowed) void queueDroppedMusic(event.dataTransfer);
      }}
      onKeyDown={event => {
        if (!navigationAvailable() || event.defaultPrevented || event.nativeEvent.isComposing || event.repeat ||
          !event.altKey || event.ctrlKey || event.shiftKey || event.metaKey ||
          (event.target instanceof Element && event.target.closest('input,textarea,select,[contenteditable="true"]'))) return;
        if (event.key === 'ArrowLeft' && (rootCanBack || selectedCollection)) {event.preventDefault();musicBack();}
        if (event.key === 'ArrowRight' && (rootCanForward || selectedCollection)) {event.preventDefault();musicForward();}
      }}
      onMouseDown={event=>{if(navigationAvailable()&&(event.button===3||event.button===4))event.preventDefault();}}
      onMouseUp={event=>{if(!navigationAvailable())return;if(event.button===3){event.preventDefault();musicBack();}else if(event.button===4){event.preventDefault();musicForward();}}}>
      <TsugiRail area="music" utilities={<nav className="tsugi-rail-local" aria-label={t`Music tools`}><button ref={settingsTriggerRef} type="button" className="tsugi-music-source-trigger" title={t`Music sources`} onClick={openSourceSettings}><WatchIcon name="Plug"/><span><Trans>Music sources</Trans></span></button>
        <button type="button" title={t`Music settings`} onClick={event=>{openSourceSettings(event);setSourcePane('playback');}}><WatchIcon name="SlidersHorizontal" rail="settings" data-settings-scope="workspace"/><span><Trans>Music settings</Trans></span></button></nav>}>{musicNavigation}</TsugiRail>
      {visible && playbackAllowed && !expanded && tab!=='anime-music' && playing?.artworkURL && <div data-ui="music-workspace-backdrop" aria-hidden="true" className="oto-workspace-backdrop">
        <PlayingArtwork source={playing.artworkURL} target={544} projection readable={artworkAppearance.readable} className="oto-workspace-art" />
      </div>}
      <div className="tsugi-music-workspace w-full" hidden={!!collectionSource && !!selectedCollection}>
        <header className="oto-topbar" data-discover-available={tab==='discover'||tab==='library'||undefined} hidden={tab==='anime-music'}>
          <nav aria-label={t`Music location`} className="oto-breadcrumb">
            <button type="button" className="tsugi-icon-action" aria-label={t`Previous music view`} title={t`Previous music view`} disabled={!rootCanBack} onClick={musicBack}><BrushLeft aria-hidden/></button>
            <button type="button" className="tsugi-icon-action" aria-label={t`Next music view`} title={t`Next music view`} disabled={!rootCanForward} onClick={musicForward}><BrushRight aria-hidden/></button>
            <span><Trans>Music</Trans></span>
            {tab==='discover'||tab==='library'?<i className="oto-discover-crumb-dot" aria-hidden/>:<BrushRight aria-hidden />}
            <span className="oto-discover-crumb">{tab === 'discover' ? t`Discover` : tab === 'anime-music' ? t`Anime Music` : tab === 'listen' ? t`Listen` : tab === 'ink' ? t`Radio & Sets` : tab === 'search' ? t`Search` : t`Library`}</span>
          </nav>
        </header>
        {tab === 'ink' && visible && playbackAllowed ?
          <InkVideoSearch onPlay={pauseMusicForTvVersion} onVideoSessionChange={changeThemeVideoSession}/> :
          tab !== 'library' && tab !== 'anime-music' && <div className="tsugi-music-section-header">
          <h1 id="music-workspace-heading">{tab === 'search' ? <Trans>Search music</Trans> : tab === 'listen' ? <Trans>Listen</Trans> : tab === 'ink' ? <Trans>Radio & Sets</Trans> : <Trans>Discover</Trans>}</h1>
          {tab === 'search' && desktopArea?.openLibrarySearch && <button className="tsugi-read-action" type="button" onClick={()=>desktopArea.openLibrarySearch?.(query)}><Trans>My Library</Trans></button>}
        </div>}

        {visible && playbackAllowed && tab === 'discover' && !selectedCollection && mixDraft &&
          <MusicMixBuilder library={mixDraft.rows} initialPrompt={mixDraft.prompt} sources={connections} onAppend={queueMixPicks} onClose={() => setMixDraft(null)} />}

        {tab === 'discover' && <MusicDiscover source={activeSource} onPlay={playCollection} saving={collectionSaving} onOpenCollection={openCollection} catalogueActionsFor={catalogueActionsFor}
          badgePack={badgePack} automix={automixControl}
          onBuildMix={playbackAllowed ? () => setMixDraft({rows:mixLibraryTracks()}) : undefined}
          collectionPlayAvailable={visible && playbackAllowed && !selectedCollection && !expanded && !settingsOpen}
          captureCollectionPlay={() => {
            const playback = playbackRequest.current, request = generation.current;
            return () => playbackAllowedRef.current && playback === playbackRequest.current && request === generation.current;
          }}
          nowPlaying={playing && playbackAllowed && !resolving && !playError && !broadcast && confirmedPlayback === playbackRequest.current
            ? { track: playing, sourceId: playingSourceId, paused, badges: audioBadges, quality, sourceName: playingSourceId === LOCAL_SOURCE ? t`Local audio` : playingSource?.manifest.name }
            : undefined}
          onOpenPlayer={() => setExpanded(true)}
          metadataAvailable={supportsYouTubeMusic()}
          onFindMetadataTrack={track => { void findMetadataTrack(track, track); }}
          recent={recent}
          onPlayRecent={(entry) => {
            const source = connections.find((item) => item.id === entry.sourceId);
            if (!source) return;
            setQueue(queueTracks(source.id,[entry.track]));
            void play(entry.track, 0, source, true);
          }}
          onConfigure={openSourceSettings} onLibrary={() => setTab('library','overview')} onSearch={openMusicSearch}
          recommendationsFirst={discoverSuggestions?.kind==='radio'}
          recommendations={suggestionSource&&suggestionSeed&&discoverSuggestions&&<MusicRecommendations key={JSON.stringify([suggestionSource.id,suggestionSeed.id])} collapsibleRadio source={suggestionSource} seed={suggestionSeed} state={discoverSuggestions} onPlay={playCollection} onQueue={queueMusic} catalogueActionsFor={recommendationCatalogueActionsFor}
            onFindMetadataTrack={track=>{void findMetadataTrack(track,track,suggestionSource);}}/>}/>}

        <div hidden={tab !== 'anime-music'}>
          <AnimeMusic active={visible && tab === 'anime-music'} canSearchSource={!!activeSource} savedMusicTracks={favorites?.tracks}
            canPlayTvVersion={playbackAllowed} onTvClipPlay={pauseMusicForTvVersion} onVideoSessionChange={changeThemeVideoSession}
            seriesIntent={seriesIntent} onSeriesIntentOpened={onSeriesIntentOpened}
            recordingSources={connections.map(source=>({id:source.id,name:source.manifest.name}))}
            onSearchSource={(song, sourceId, browseOnly) => {
              const source=sourceId?connections.find(entry=>entry.id===sourceId):activeSource;
              if(!source)return;
              if(source.id!==selectedId)setSelectedId(source.id);
              if(!browseOnly&&eclipseSource(source)&&recordingSearchQuery(song)){
                void findMetadataTrack(song,undefined,source);
                return;
              }
              const term = [song.artist, song.title].filter(Boolean).join(' ');
              setTab('search');setQuery(term);setSearchFilter('all');
              void runCatalogueSearch(term,false,'all',false,source);
            }} />
        </div>

        {tab === 'ink' && <InkWorkspace source={activeSource} active={visible && playbackAllowed && !expanded && !settingsOpen}
          stationId={broadcast?.id} paused={paused} loading={resolving} error={broadcast ? playError : ''}
          onRadio={chooseBroadcast} onConfigure={openSourceSettings}
          onPlay={(source, track) => { if (playbackAllowedRef.current) playCollection(source, [track], 0); }} />}

        {tab === 'listen' && <ListeningDesk track={playing} visualColors={artworkAppearance.visualizerPrefs.mode==='default'?undefined:artworkAppearance.visualizerColors} catalogueOpener={catalogueOpener} trackMenuActions={catalogueActionsFor} sourceId={playingSourceId} sourceName={broadcast?t`Live radio`:playingSourceId===LOCAL_SOURCE?t`Local audio`:playingSource?.manifest.name??''}
          identity={JSON.stringify([playingSourceId,playing?.id,playbackRequest.current,browserPlayback?.request,browserPlayback?.mode])}
          active={listenVisible} motion={listenMotion} paused={paused} loading={resolving} error={playError}
          analyser={eqGraph.current?.element===audioRef.current?matrixAnalyser:null}
          meter={nativeMusicSourceId(playingSourceId)?nativeMeter:browserFallback&&browserMeterSupported?browserMeter.meter:undefined}
          unavailable={browserFallback&&(!browserMeterSupported||browserMeter.unavailable)}
          queue={queue} index={queueIndex} automix={automixControl}
          onToggle={toggle} onExpand={()=>setExpanded(true)} onBrowse={()=>setTab('discover')} onLibrary={()=>setTab('library')} onQueue={playQueueAt}
          recommendations={suggestionSource&&suggestionSeed&&suggestions&&<MusicRecommendations source={suggestionSource} seed={suggestionSeed} state={suggestions} onPlay={playCollection} onQueue={queueMusic} catalogueActionsFor={recommendationCatalogueActionsFor}/>}/>}

        {tab === 'library' && (
          <>
            {libraryError && <p role="alert" className="mb-6 text-sm text-amber-200">{libraryError}</p>}
            {importMatchProgress&&<div className="tsugi-collection-actions"><span role="status"><Trans>Finding a playable track: {importMatchDone} / {importMatchTotal}</Trans></span><button type="button" className="tsugi-read-action" onClick={cancelSearch}><Trans>Cancel</Trans></button></div>}
            <MusicLibrary playlists={playlists} smartTracks={smartTracks} smartActivity={smartActivity} rememberHistory={rememberSources} onChange={persistLibrary} recent={recent} localRequest={localLibraryRequest}
              view={libraryView} onViewChange={setLibraryView} historyState={selectedCollection ? undefined : libraryHistoryState} historyCapture={libraryHistoryCapture} catalogueActions={savedCatalogueActions} catalogueOpener={catalogueOpener}
              sources={connections.map(source=>({id:source.id,name:source.manifest.name}))}
              followedArtists={followedArtists}
              onUnfollowArtist={artist => changeArtistFollowing(artist, false)}
              onFollowedReleases={async (artist, signal) => {
                const owner = connections.find(source => source.id === artist.sourceId);
                if (!owner || (owner.kind === 'youtube-music' ? !supportsYouTubeMusic() : owner.kind && owner.kind !== 'eclipse')) return [];
                const detail = await providerFor(owner).detail({ id: artist.artistId, type: 'artist', title: artist.title }, signal);
                return detail.id === artist.artistId ? detail.albums : [];
              }}
              onManageSources={openSourceSettings} onDiscover={()=>setTab('discover')} onSearch={()=>setTab('search')}
              onPlaySavedCollection={tracks => {
                if (!tracks.length || !playbackAllowedRef.current) return;
                const resolved = resolveSavedQueue(tracks);
                if (!resolved.entries) {
                  if (resolved.problem === 'local' && tracks.every(isTransferredTrack)) {
                    void matchTransferredTracks(tracks, 'play');
                    return;
                  }
                  setLibraryError(resolved.problem === 'source' ? t`Connect the original music sources to play this playlist.`
                    : t`Some tracks in this playlist aren’t available. Reopen local audio or play a matched track first.`);
                  return;
                }
                const { entries } = resolved;
                const { queueSourceId, ...first } = entries[0];
                const source = connections.find(item => item.id === queueSourceId);
                setQueue(entries);
                if (queueSourceId === LOCAL_SOURCE) void playLocalTrack(first, 0, true);
                else if (source) void play(first, 0, source, true);
              }}
              activeTrackId={playing?.id} activeSourceId={playingSourceId} onPlayRecent={(entry) => {
                const source = connections.find(item => item.id === entry.sourceId);
                if (!source) { setLibraryError(t`Connect the original music source to play this track.`); return; }
                setQueue(queueTracks(source.id,[entry.track]));
                void play(entry.track, 0, source, true);
              }}
              onPlay={(entry) => { void playSavedTrack(entry); }}
              onQueueTrack={queueSavedTrack} onQueueSavedCollection={queueSavedCollection}
              playing={playing && playingSourceId !== LOCAL_SOURCE
                ? savedTrack(playing, playingSourceId) : null}
              localTracks={[...sessionTracks,...savedAudioTracks]}
              explorerOriginal={(id) => explorerOriginals.current.get(id)}
              onRemoveVaultAudio={async id=>{if(playing?.id===id)return false;try{await removeVaultAudio(id);setLibraryError('');return true;}catch{setLibraryError(t`Could not remove the saved audio copy.`);return false;}}}
              folderTracks={folderTracks}
              folder={folder}
              onChooseFolder={() => { stopFolderPlayback(); void folder.choose(); }}
              onRescanFolder={() => { void folder.rescan(); }}
              onForgetFolder={() => { stopFolderPlayback(); void folder.forget(); }}
              onImportLocal={importLocalFiles}
              onPlayLocal={(track) => { void playLocalTrack(track, 0); }}
              onPlayLocalCollection={(entries) => {
                const playable=entries.flatMap(entry=>{const track=localTracks.find(item=>item.id===entry.id);return track?[track]:[];});
                if(playable.length){setQueue(queueTracks(LOCAL_SOURCE,playable));void playLocalTrack(playable[0],0,true);}
              }} />
          </>
        )}

        {tab === 'search' && !searchSource && <section className="tsugi-music-search tsugi-hub-empty">
          <h2><Trans>Connect a music source</Trans></h2>
          <p><Trans>Connect a source to search for artists, albums and tracks, or play your local music.</Trans></p>
          <div className="tsugi-empty-actions">
            <button type="button" ref={searchSetupButton} className="tsugi-read-action tsugi-empty-primary" onClick={openSourceSettings}><Trans>Manage music sources</Trans></button>
            <button type="button" className="tsugi-read-action" onClick={() => setTab('library')}><Trans>Open library</Trans></button>
          </div>
        </section>}
        {tab === 'search' && searchSource && (
          <section aria-labelledby="music-workspace-heading" className="tsugi-music-search mb-10 space-y-4" data-empty={!query.trim() ? 'true' : undefined}>
            <form onSubmit={submitVisibleSearch} className="oto-catalog-search flex flex-col gap-3 sm:flex-row">
              <div className="oto-catalog-search-pill" data-tsugi-search="bar">
                <label data-tsugi-search-entry><BiSearch aria-hidden/>
                  <input ref={railSearchInput} data-music-nav-key="search-field" aria-label={t`Search music`} value={query} onChange={event=>setQuery(event.currentTarget.value)}
                    placeholder={t`Artist, album or track`}/>
                </label>
                <SearchAction disabled={searching||!query.trim()} label={searching?t`Searching…`:t`Search`}/>
              </div>
              <div className="oto-catalog-search-source">
                <span className="oto-catalog-search-source-label"><Trans>Source</Trans></span>
                <Select aria-label={t`Search source`} data-music-nav-key="search-source" title={searchSourceName}
                  fieldClass="tsugi-search-source-filter" className="tsugi-player-choice-trigger"
                  contentClass="tsugi-player-choice-popup tsugi-search-source-popup" viewportClass="tsugi-player-choice-viewport"
                  itemClass="tsugi-player-choice-item" menuPosition="popper" nativeMenuScroll
                  rightIcon={<FiMoreHorizontal aria-hidden data-search-source-dots />}
                  required placeholder={sourceChoiceNeeded ? t`Choose a source` : searchSourceName}
                  value={sourceChoiceNeeded ? '' : searchSource.id} open={searchSourceOpen} onOpenChange={changeSearchSourceMenu}
                  options={connections.map(source => ({ value:source.id, label:source.manifest.name }))}
                  onValueChange={chooseSearchSource} />
              </div>
              {searchSource?.kind === 'youtube-music' && <button type="button" className="tsugi-read-action" disabled={searching || !query.trim()}
                onClick={event => void search(event, true)}><BrushRefresh aria-hidden /><Trans>Refresh results</Trans></button>}
              {searching && searchSource?.kind === 'soundcloud' && <button type="button" className="tsugi-read-action" onClick={() => {
                ++generation.current; cancelSearch(); setSearching(false);
              }}><Trans>Cancel search</Trans></button>}
            </form>
            {searchSource?.kind === 'youtube-music' && <div role="group" aria-label={t`YouTube Music search filters`} className="oto-catalog-filters flex flex-wrap gap-2" data-selection-glide="border">
              {YOUTUBE_SEARCH_FILTERS.map(filter => <button key={filter} type="button" aria-pressed={searchFilter === filter}
                className="tsugi-read-action"
                onClick={event => chooseSearchFilter(event, filter)}>{filterLabels[filter]}</button>)}
              <SelectionGlide kind="border" selection={searchFilter} keyboard />
            </div>}
            {!searching && searchSource && searchSuggestions.length > 0 && <section
              aria-label={query.trim() ? t`Matching recent searches` : t`Recent searches`}
              className="space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h2 className="text-sm font-semibold">{query.trim() ? <Trans>Matching recent searches</Trans> : <Trans>Recent searches</Trans>}</h2>
                {!query.trim() && <button type="button" className="tsugi-read-action" onClick={() => {
                  railSearchInput.current?.focus();
                  forgetSearches(searchSource.id);
                }}><Trans>Clear recent searches</Trans></button>}
              </div>
              <ul className="oto-catalog-filters flex flex-wrap gap-2">
                {searchSuggestions.map(term => <li key={term} className="min-w-0 max-w-full">
                  <button type="button" className="tsugi-read-action max-w-full whitespace-normal text-left [overflow-wrap:anywhere]"
                    onClick={() => {
                      railSearchInput.current?.focus();
                      setQuery(term);
                      void runCatalogueSearch(term, false, searchFilter, true);
                    }}>{term}</button>
                </li>)}
              </ul>
            </section>}
            <p role="status" className="sr-only">{searching ? t`Searching ${searchSourceName}…` : searchedQuery && !searchError ? t`Found ${resultTrackCount} tracks and ${resultCollectionCount} collections on ${searchSourceName}` : ''}</p>
            {searchError && <p role="alert" className="text-sm text-red-300">{searchError}</p>}
            {saveNotice && <p role="status" className="text-sm text-[--tsugi-muted]">{saveNotice}</p>}
            {(topTrackIndex >= 0 || topCollection) && <section aria-label={t`Top result`} data-ui="music-top-result" className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="text-lg font-semibold"><Trans>Top result</Trans></h3>
                {topTrackIndex >= 0 && remainingTracks === 0 && saveSearchTracks}
              </div>
              {topTrackIndex >= 0 ? <ul className="tsugi-search-track-list">{renderSearchTrack(tracks[topTrackIndex], topTrackIndex)}</ul>
                : topCollection ? renderSearchCollection(topCollection) : null}
            </section>}
            {collections.some(item => item !== topCollection) && (
              <section className="space-y-3">
                <h3 className="text-lg font-semibold">{searchFilter === 'albums' ? <Trans>Albums</Trans> : searchFilter === 'artists' ? <Trans>Artists</Trans> : searchFilter === 'playlists' ? <Trans>Playlists</Trans> : <Trans>Albums, artists and playlists</Trans>}</h3>
                <div className="tsugi-search-collections flex gap-4 overflow-x-auto pb-3">
                  {collections.filter(item => item !== topCollection).map(renderSearchCollection)}
                </div>
              </section>
            )}
            {remainingTracks > 0 && <>
              <div className="tsugi-search-results-heading"><h2>{searchFilter === 'songs' ? <Trans>Songs</Trans> : searchFilter === 'videos' ? <Trans>Videos</Trans> : <Trans>Tracks</Trans>} <span data-count-badge="heading" className="tsugi-search-track-count">{remainingTracks}</span></h2><span>{searchSourceName}</span>{eclipseSearch&&searchSource&&<button type="button" className="tsugi-read-action" disabled={searching} onClick={()=>playCollection(searchSource,tracks,0)}><Trans>Play search results</Trans></button>}{saveSearchTracks}</div>
              <ul className="tsugi-search-track-list">
                {tracks.map((track, at) => at === topTrackIndex ? null : renderSearchTrack(track, at))}
              </ul>
            </>}
            {eclipsePlaying&&suggestionSource?.id===searchSource?.id&&suggestionSource&&suggestionSeed&&suggestions&&<div className="pt-6"><MusicRecommendations source={suggestionSource} seed={suggestionSeed} state={suggestions} automix={automixControl} onPlay={playCollection} onQueue={queueMusic} catalogueActionsFor={recommendationCatalogueActionsFor}/></div>}
            {!searching && tracks.length === 0 && collections.length === 0 && !searchError &&
              <div className="tsugi-music-search-help">
                <h2>{searchedQuery ? <Trans>No matching results</Trans> : <Trans>Find your next listen</Trans>}</h2>
                <p>{searchedQuery ? <Trans>Try another search or category.</Trans> : <Trans>Search by artist, album or track using your connected music source.</Trans>}</p>
                <div className="tsugi-search-shortcuts">
                  <button type="button" className="tsugi-read-action" onClick={() => setTab('discover')}><Trans>Explore music</Trans></button>
                  <button type="button" className="tsugi-read-action" onClick={() => setTab('library')}><Trans>Open library</Trans></button>
                </div>
              </div>}
          </section>
        )}

      </div>

      {settingsOpen && (
        <div className="tsugi-settings-backdrop tsugi-source-backdrop fixed inset-0 z-40 flex justify-end"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setSettingsOpen(false);
          }}>
          <aside role="dialog" aria-modal="true" aria-label={sourcePane==='playback'||sourcePane==='player'?t`Music settings`:t`Music sources`} data-player-pane={sourcePane==='player'||undefined}
            className="tsugi-settings-sheet tsugi-source-sheet tsugi-settings-surface h-full w-full overflow-y-auto px-6 pb-14 pt-10 sm:px-9">
            <div className="tsugi-source-title flex items-center justify-between gap-4">
              <h2>{sourcePane==='playback'||sourcePane==='player'?<Trans>Music settings</Trans>:<Trans>Music sources</Trans>}</h2>
              <button ref={settingsCloseRef} type="button" className="tsugi-icon-action" data-focus="own"
                onClick={() => setSettingsOpen(false)} aria-label={t`Close`}>
                <FiX aria-hidden className="text-xl" />
              </button>
            </div>
            <div role="group" aria-label={t`Music source views`} className="tsugi-source-tabs" data-selection-glide="pill">
              <button type="button" aria-pressed={sourcePane === 'connected'} onClick={() => setSourcePane('connected')}><Trans>Installed sources</Trans> <span data-count-badge="compact">{connections.length}</span></button>
              <button type="button" aria-pressed={sourcePane === 'store'} onClick={() => setSourcePane('store')}><Trans>Addon store</Trans></button>
              <button type="button" aria-pressed={sourcePane==='playback'} onClick={()=>setSourcePane('playback')}><Trans>Playback & desktop</Trans></button>
              <button type="button" aria-pressed={sourcePane==='player'} onClick={()=>setSourcePane('player')}><Trans>Player settings</Trans></button>
              <SelectionGlide kind="pill" selection={sourcePane} keyboard/>
            </div>
            {sourcePane==='player' ? <div ref={setPlayerSettingsHost} className="oto-workspace-player-settings tsugi-source-player-host"/> : sourcePane==='playback' ? <div className="tsugi-music-settings-content">
              <BrowserMusicOutputSettings value={outputId} onChange={selectBrowserOutput}/>
              {appBridge()?.nativeMusicAudio && <section className="tsugi-source-section" aria-label={t`Native audio playback`}>
                <h3 className="tsugi-settings-section-header"><Trans>Native audio playback</Trans></h3>
                <NativeMusicOutputSettings value={nativeOutput} onChange={selectNativeOutput}/>
                <PlayerSettingChoice name={t`ReplayGain`} label={t`ReplayGain`} value={replayGain}
                  onValueChange={value=>{
                    const next=value==='track'||value==='album'?value:'off';
                    setReplayGain(next);storage.set('tsugi-music-replay-gain-v1',next);
                  }}>
                  <option value="off">{t`Off`}</option><option value="track">{t`Track`}</option><option value="album">{t`Album`}</option>
                </PlayerSettingChoice>
                <p className="text-sm text-[--tsugi-muted]"><Trans>Normalizes tracks with ReplayGain tags on the next native playback. Untagged tracks and browser audio are unchanged.</Trans></p>
                {appBridge()?.nativeMusicGapless && <>
                  <label className="tsugi-settings-row flex items-center justify-between gap-4">
                    <Trans>Gapless native playback</Trans><input type="checkbox" className="tsugi-settings-switch shrink-0" checked={gapless}
                      onChange={event=>{const enabled=event.target.checked;revokeNativeTransition();setGapless(enabled);storage.set('tsugi-music-gapless-v1',enabled);}}/>
                  </label>
                  <p className="text-sm text-[--tsugi-muted]"><Trans>Keeps audio open between compatible YouTube Music tracks. Requires the system output and crossfade off.</Trans></p>
                </>}
                <label className="tsugi-settings-row flex items-center justify-between gap-4">
                  <Trans>Fade on manual pause</Trans><input type="checkbox" className="tsugi-settings-switch" checked={nativeFade}
                    onChange={event=>{const next=event.target.checked;setNativeFade(next);storage.set('tsugi-music-native-pause-fade-v1',next);}} />
                </label>
              </section>}
              <WindowsMusicSettings />
              <DlnaMusicSettings stationId={broadcast?.id}/>
              <MusicNetworkSource key={musicNetworkProfile} profileId={musicNetworkProfile}
                onPlay={(track,results)=>playNetworkCollection(networkSource,track,results)}
                onDisconnect={()=>stopNetworkPlayback(MUSIC_NETWORK_SOURCE_ID)}/>
              <MusicWebDavSource key={musicNetworkProfile} profileId={musicNetworkProfile}
                onPlay={(track,results)=>playNetworkCollection(webDavSource,track,results)}
                onDisconnect={()=>stopNetworkPlayback(WEBDAV_MUSIC_SOURCE_ID)}/>
              {folder.supported && <section className="tsugi-source-section">
                <h3 className="tsugi-settings-section-header"><Trans>Music folder or mapped NAS share</Trans></h3>
                <p className="text-sm text-[--tsugi-muted]"><Trans>Mount an SMB or NAS share in Windows, then choose its Music folder. TSUGI uses your existing access and never asks for your network password.</Trans></p>
                <button type="button" className="tsugi-read-action" disabled={folder.busy} onClick={()=>void folder.choose()}><Trans>Choose Music folder</Trans></button>
              </section>}
            </div> : sourcePane === 'connected' ? <>
              <section aria-label={t`Connected music sources`} className="tsugi-source-section tsugi-source-section-installed">
                <h3 className="tsugi-settings-section-header"><WatchIcon name="Layers" aria-hidden/><Trans>Your sources</Trans></h3>
                {connections.length === 0 && <p className="text-sm text-[--tsugi-muted]"><Trans>No sources connected yet.</Trans></p>}
                <div className="tsugi-source-connected">
                  {connections.map(source => <div key={source.id} className="tsugi-source-row" data-active={selectedId === source.id}>
                    {source.kind==='youtube-music'||source.kind==='soundcloud'?<ProviderMark provider={source.kind}/>:<BiPlug aria-hidden/>}
                    <button type="button" className="tsugi-source-identity min-w-0 text-start" title={source.manifest.name} onClick={() => switchSource(source.id)} aria-pressed={selectedId === source.id}>
                      <strong className="tsugi-source-name">{source.manifest.name}</strong>
                      <small>{selectedId === source.id ? t`Active source` : t`Connected`}</small>
                    </button>
                    <SourceHealthBadge source={musicSourceHealth(source)} announce />
                    {(source.kind==='youtube-music' || !!source.manifest.catalogs?.length) && <SourceHealthCheck source={musicSourceHealth(source)}
                      compact checking={checkingSource===source.id} disabled={checkingSource!==undefined} onCheck={()=>void checkMusicSource(source)} />}
                    <button type="button" className="tsugi-icon-action tsugi-source-remove" onClick={() => removeSource(source.id)} aria-label={`${t`Remove music source`}: ${source.manifest.name}`}><FiX aria-hidden /></button>
                  </div>)}
                </div>
                {activeAddon && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Connected to {connectedName}</Trans></p>}
              </section>
              <section aria-labelledby="music-source-heading" className="tsugi-source-section">
                <h3 className="tsugi-settings-section-header" id="music-source-heading" ref={connectSourceHeading} tabIndex={-1} data-focus="own"><WatchIcon name="Plug" aria-hidden/><Trans>Connect a music source</Trans></h3>
                <div className="tsugi-source-provider-actions">
                  {supportsYouTubeMusic() && !connections.some(source => source.id === YOUTUBE_MUSIC_ID) && <button type="button" className="tsugi-library-action" onClick={connectYouTubeMusic}><ProviderMark provider="youtube-music"/> <Trans>Connect YouTube Music</Trans></button>}
                  {supportsSoundCloudMusic() && !connections.some(source => source.id === SOUNDCLOUD_MUSIC_ID) && <button type="button" className="tsugi-library-action" onClick={connectSoundCloudMusic}><ProviderMark provider="soundcloud"/> <Trans>Connect SoundCloud</Trans></button>}
                </div>
                <div className="tsugi-source-manifest-field">
                  <label htmlFor="tsugi-music-manifest"><Trans>Eclipse addon manifest URL</Trans></label>
                  <form onSubmit={connect} className="tsugi-source-form">
                    <input id="tsugi-music-manifest" type="url" required autoComplete="off" spellCheck={false}
                      value={manifestInput} onChange={e => setManifestInput(e.target.value)} placeholder="https://example.com/manifest.json" />
                    <button type="submit" disabled={connecting} aria-busy={connecting} className="tsugi-library-action" style={{background:'var(--tsugi-accent)',color:'var(--tsugi-on-accent)'}}>
                      <span className="tsugi-source-submit-labels">
                        <span aria-hidden={connecting}><Trans>Connect</Trans></span>
                        <span aria-hidden={!connecting}><Trans>Connecting…</Trans></span>
                      </span>
                    </button>
                  </form>
                </div>
                {connectError && <p role="alert" className="text-sm text-red-300">{connectError}</p>}
                <label className="flex items-start gap-3 text-xs text-[--tsugi-muted]">
                  <input type="checkbox" checked={rememberSources} onChange={event => setRememberSources(event.target.checked)} className="tsugi-settings-switch" />
                  <span><Trans>Remember my music sources on this device (stored locally without encryption).</Trans></span>
                </label>
                <p className="text-xs text-[--tsugi-muted]"><Trans>Also remembers the playback queue and position on this device. Playback resumes only when you choose Play.</Trans></p>
                <label className="flex items-start gap-3 text-xs text-[--tsugi-muted]">
                  <input type="checkbox" checked={fallbackEnabled} className="tsugi-settings-switch"
                    onChange={event => {
                      const next = event.target.checked;
                      setFallbackEnabled(next);
                      storage.set('tsugi-eclipse-playback-fallback-v1', next);
                    }}/>
                  <span><Trans>Try other connected sources when Eclipse can’t find a song.</Trans></span>
                </label>
              </section>
              {supportsYouTubeMusic() && appBridge()?.platform === 'windows' && <YouTubeSessionSettings
                trackId={playingSourceId === YOUTUBE_MUSIC_ID ? playing?.id : undefined}
                onChanged={() => {
                  if (playingSourceId !== YOUTUBE_MUSIC_ID) return;
                  advancePlaybackRequest();
                  stopNativeAudio();
                  setResolving(false);
                  setPaused(true);
                  setPlayError('');
                }} />}
              {supportsYouTubeMusic() && appBridge()?.platform === 'windows' && appBridge()?.youtubeMusicQuality === true &&
                <YouTubeQualitySettings onChanged={revokeNativeTransition} />}
              {supportsYouTubeMusic() && appBridge()?.platform === 'windows' && connections.some(source => source.id === YOUTUBE_MUSIC_ID) && <RecentAudioSettings />}
            </> : <section aria-labelledby="music-store-heading" className="tsugi-source-section">
              <div className="flex items-center justify-between gap-4">
                <h3 className="tsugi-settings-section-header" id="music-store-heading"><WatchIcon name="Grid" aria-hidden/><Trans>Eclipse community addon store</Trans></h3>
                <a href="https://eclipsemusic.app/web/addon-store" target="_blank" rel="noopener noreferrer" className="text-sm text-[--tsugi-accent] underline"><Trans>Open official store</Trans></a>
              </div>
              {storeError && <div role="alert" className="tsugi-source-store-error">
                <p className="text-sm"><Trans>Could not load the addon registry: {storeError}</Trans></p>
                <button type="button" className="tsugi-library-action" onClick={() => setStoreRevision(value => value + 1)}><Trans>Retry</Trans></button>
              </div>}
              {!storeLoading && !storeError && store.length === 0 && <p className="text-sm text-[--tsugi-muted]"><Trans>No community addons found.</Trans></p>}
              <div className="tsugi-source-addon">
                <h4 className="font-semibold"><Trans>DebridVault library</Trans></h4>
                <p className="text-sm text-[--tsugi-muted]"><Trans>Manage your personal Real-Debrid or TorBox music library in DebridVault. This website is not itself an Eclipse addon manifest.</Trans></p>
                <a href="https://debridvault.elfhosted.com/settings" target="_blank" rel="noopener noreferrer" className="text-sm text-[--tsugi-accent] underline"><Trans>Configure DebridVault</Trans></a>
              </div>
              <div className="tsugi-source-store-grid grid gap-3" data-settings-handoff={!storeLoading && store.length ? 'ready' : undefined}>
              {storeLoading && !store.length && <div aria-busy="true">
                <p role="status" className="sr-only"><Trans>Loading community addons…</Trans></p>
                <div className="tsugi-settings-skeleton" aria-hidden="true"><i/><i/><i/></div>
              </div>}
                {store.map(addon => <article key={addon.id} className="tsugi-source-addon">
                  <div className="flex items-center gap-3">
                    <ProviderArtwork src={addon.icon} className="size-10 rounded-lg" fallback="disc"/>
                    <div className="min-w-0"><h4 className="break-words font-semibold">{addon.name}</h4><p className="text-xs text-[--tsugi-muted]">{addon.author ?? t`Community`}</p></div>
                  </div>
                  <p className="text-sm text-[--tsugi-muted]">{addon.description}</p>
                  {addon.manifestUrl ? <button type="button" onClick={() => { setManifestInput(addon.manifestUrl!); setSourcePane('connected'); }} className="tsugi-library-action self-start"><Trans>Use manifest</Trans></button>
                    : addon.setupUrl ? <a href={addon.setupUrl} target="_blank" rel="noopener noreferrer" className="tsugi-library-action self-start"><Trans>Set up addon</Trans></a> : null}
                </article>)}
              </div>
            </section>}
          </aside>
        </div>
      )}

      {collectionSource && selectedCollection && (
        <MusicCollection key={JSON.stringify([collectionSource.id, selectedCollection.type, selectedCollection.id, collectionMetadata, collectionFocus])}
          source={collectionSource} selected={selectedCollection} playing={playing} playingSourceId={playingSourceId} playbackQueue={queue} playbackIndex={queueIndex}
          historyCapture={collectionHistoryCapture} historyState={collectionHistoryState}
          metadata={collectionMetadata} focusDiscography={collectionFocus==='discography'} onFindMetadataTrack={track => { void findMetadataTrack(track); }}
          captureMetadataAction={() => {
            const playback = playbackRequest.current, request = generation.current;
            return () => playbackAllowedRef.current && playback === playbackRequest.current && request === generation.current;
          }}
          visible={visible && !expanded && !settingsOpen} backRef={collectionBack} forwardRef={collectionForward} rootCanForward={rootCanForward} onRootForward={()=>navigateHistory(1)} onClose={closeCollection} onPlay={playCollection} saving={collectionSaving} />
      )}
      {playlistPick && <AddToPlaylistDialog pick={playlistPick} lists={playlists} onSave={savePlaylistPick} onClose={()=>setPlaylistPick(null)} />}
      {trackInformation && <TrackInformation state={trackInformation} onClose={() => setTrackInformation(null)}
        onOpenPlaylist={id => {
          setTrackInformation(null);
          if (playlists.some(list => list.id === id)) setTab('library', id);
        }} />}
      <MusicPlayer settingsHost={playerSettingsHost} onCloseWorkspaceSettings={closeMusicSettings} badgePreferences={badgePreferences} onBadgePreferences={changeBadgePreferences} suppressTransport={visible && (tab==='anime-music'||tab==='ink') && themeVideoActive} browseRoute={navigation.visits[navigation.cursor].route} onBack={selectedCollection || rootCanBack ? musicBack : tab !== 'discover' ? () => setTab('discover') : undefined} dockAvailable={!settingsOpen} artworkAccent={artworkAppearance.accent} artworkAccentEnabled={artworkAppearance.enabled} onArtworkAccentEnabled={artworkAppearance.changeEnabled} visualizerPrefs={artworkAppearance.visualizerPrefs} visualizerColors={artworkAppearance.visualizerColors} onVisualizerPrefs={artworkAppearance.changeVisualizerPrefs} p={{
        visible: visible && playbackAllowed,
        playbackAllowed, playbackEpoch: playbackRequest.current,
        track: playing,
        catalogueOpener,
        trackMenuActions:catalogueActionsFor,
        openFloatingCatalogue: desktopArea?.openMusic ? item => {
          const open=catalogueOpener(playingSourceId);
          if(!open || settingsOpen || document.querySelector('dialog[open]')) return false;
          desktopArea.openMusic();
          open(item);
          return true;
        } : undefined,
        live: !!broadcast,
        sourceId: playingSourceId, localLyrics,
        sourceName: broadcast ? t`Live radio` : playingSourceId === LOCAL_SOURCE ? t`Local audio` : networkSourceFor(playingSourceId)?.manifest.name ??
          connections.find((item) => item.id === playingSourceId)?.manifest.name ?? '',
        queue, queueSourceName:id=>id===LOCAL_SOURCE?t`Local audio`:connections.find(source=>source.id===id)?.manifest.name??t`Disconnected source`, index: queueIndex, paused, loading: resolving, error: playError,
        position, duration, mediaDuration, volume, quality, audioBadges, expanded, shuffle: !broadcast && shuffle, repeat: broadcast ? 'off' : repeat,
        audioProfile, eqEnabled, eqAvailable: (playingSourceId === LOCAL_SOURCE && !outputId && browserPlayback?.mode !== 'direct') || (nativeMusicSourceId(playingSourceId) && appBridge()?.platform === 'windows' && !!appBridge()?.nativeMusicAudio), eqError,
        analyser: eqGraph.current?.element === audioRef.current ? matrixAnalyser : null,
        visualizerUnavailable: browserFallback && !browserMeterSupported,
        browserMeterUnavailable: browserFallback && browserMeter.unavailable,
        nativeMeter: nativeMusicSourceId(playingSourceId) ? nativeMeter : browserFallback && browserMeterSupported ? browserMeter.meter : undefined,
        nativeMeterAvailable: nativeMusicSourceId(playingSourceId) ? nativeMeterAvailable : browserFallback && browserMeterSupported && browserMeter.available,
        onMatrixActive: setPlayerMatrixWanted,
        isFavorite: !!playing && !!playlists.find(list => list.id === SAVED_PLAYLIST_ID)
          ?.tracks.some(track => track.id === playing.id && track.sourceId === playingSourceId),
        canFavorite: playingSourceId !== LOCAL_SOURCE && !broadcast,
        canDownload: playingSourceId === YOUTUBE_MUSIC_ID && appBridge()?.platform === 'windows',
        onFavorite: togglePlayingFavorite,
        onAudioProfile: setAudioProfile, onEqEnabled: setEqEnabled,
        onExpanded: setExpanded, onToggle: toggle, onNext: next, stopAfterCurrent, onStopAfter: setStopAfter, onStop: stopPlayback,
        onPrevious: previous, onSeek: seek, onVolume: changeVolume,
        crossfadeSeconds, crossfadeAvailable: !broadcast && crossfadeAvailable, onCrossfadeSeconds: changeCrossfade,
        onShuffle: value => { if (!broadcast) { revokeNativeTransition(); setShuffle(value); } }, onRepeat: value => { if (!broadcast) { revokeNativeTransition(); setRepeat(value); if(value!=='off'){setRadioEnd(null);setQueue(items=>withoutUpcomingAutoMix(items,queueIndex));} } }, automix:automixControl,
        recommendations: suggestionSource&&suggestionSeed&&queueSuggestions&&(queueSuggestions.tracks.length>0||queueSuggestions.loading||queueSuggestions.error) ? <MusicRecommendations compact source={suggestionSource} seed={suggestionSeed} state={queueSuggestions} onPlay={playCollection} onQueue={queueMusic} catalogueActionsFor={recommendationCatalogueActionsFor}/> : undefined,
        onMoveQueue: (at,direction) => { if (!resolving) { revokeNativeTransition(); setQueue(items => moveUpcoming(items,queueIndex,at,direction)); } },
        onRemoveQueue: (at, entry) => {
          const before=queueRef.current;
          if (resolving || before[at]!==entry) return false;
          const after=removeUpcoming(before,queueIndex,at);
          if (after===before) return false;
          const request=playbackRequest.current;
          let wasDismissed=false;
          if (entry.autoMix) {
            if (dismissedRadio.current.request!==request) dismissedRadio.current={request,tracks:new Set()};
            wasDismissed=dismissedRadio.current.tracks.has(entry.id);
            dismissedRadio.current.tracks.add(entry.id);
          }
          revokeNativeTransition();
          setQueueRemoval({before,after,entry,request,wasDismissed});
          setQueue(after);
          return true;
        },
        queueRemoval: queueRemoval&&queueRemoval.after===queue&&queueRemoval.request===playbackRequest.current ? {
          title:queueRemoval.entry?.title, replaced:queueRemoval.replaced,
          undo() {
            if (resolving || queueRef.current!==queueRemoval.after || playbackRequest.current!==queueRemoval.request) return false;
            if (queueRemoval.entry?.autoMix&&!queueRemoval.wasDismissed&&dismissedRadio.current.request===queueRemoval.request)
              dismissedRadio.current.tracks.delete(queueRemoval.entry.id);
            revokeNativeTransition();
            setQueueRemoval(null);
            setQueue(queueRemoval.replaced ? [...queueRef.current.slice(0,queueIndex+1),...queueRemoval.before] : queueRemoval.before);
            if (queueRemoval.restoreAutoMix !== undefined && autoMixSource === null) setAutoMixSource(queueRemoval.restoreAutoMix);
            return true;
          },
        } : undefined,
        onClearUpcoming: () => {
          const before=queueRef.current;
          if (resolving || before.length<=queueIndex+1) return;
          const after=clearUpcoming(before,queueIndex);
          revokeNativeTransition();
          setQueueRemoval({before,after,request:playbackRequest.current,restoreAutoMix:autoMixSource});
          setRadioEnd(null);
          setQueue(after);
          setAutoMixSource(null);
        },
        onSaveQueue: name => {
          const playlist = playlistFromMusicQueue(name, queueRef.current, new Set(connections.map(source => source.id)));
          if (!playlist) {
            toast.error(t`This queue contains tracks that cannot be saved. Reconnect their source or save temporary files to Vault first.`);
            return false;
          }
          if (!persistLibrary([...playlists, playlist])) {
            toast.error(t`Could not save this queue. Check available storage or library limits.`);
            return false;
          }
          toast.success(t`Queue saved as a playlist.`);
          return true;
        },
        onQueue: playQueueAt,
      }} />
    </main>
      {playing && streamUrl && browserPlayback && (
        <audio data-ui="tsugi-audio-engine" data-audio-mode={browserPlayback.mode} data-audio-request={browserPlayback.request}
          ref={attachMusicAudio} key={browserPlayback.request + ':' + browserPlayback.mode}
          crossOrigin={browserPlayback.mode === 'cors' ? 'anonymous' : undefined}
          autoPlay={browserPlayback.autoPlay && !outputId} preload="metadata" src={isHlsAudioMode(browserPlayback.mode) ? undefined : streamUrl}
          onLoadedMetadata={(event) => {
            const audio = event.currentTarget;
            const session = currentBrowserSession(audio);
            if (!session) return;
            audio.volume = musicPlaybackGain(volumeRef.current);
            if (!broadcast && Number.isFinite(audio.duration) && audio.duration > 0) {
              setDuration(audio.duration);
              setMediaDuration(previous => stableMediaDuration(previous, audio.duration));
            }
            if (!broadcast) restoreBrowserPosition(audio, session);
            if (selectedOutput.current && browserPlayback.autoPlay) void beginBrowserPlayback(audio);
          }}
          onDurationChange={(event) => {
            const audio = event.currentTarget;
            if (!broadcast && currentBrowserSession(audio) && Number.isFinite(audio.duration) && audio.duration > 0) {
              setDuration(audio.duration);
              setMediaDuration(previous => stableMediaDuration(previous, audio.duration));
            }
          }}
          onLoadedData={(event) => {
            const audio = event.currentTarget;
            const session = currentBrowserSession(audio);
            if (!session) return;
            if (!broadcast) restoreBrowserPosition(audio, session);
            if (isHlsAudioMode(session.mode)) setResolving(false);
            setBrowserPlayback(previous => previous?.request === session.request && previous.mode === session.mode && !previous.ready
              ? { ...previous, ready: true } : previous);
            if (!session.shouldPlay || !playbackAllowedRef.current) audio.pause();
          }}
          onTimeUpdate={(event) => {
            const session = currentBrowserSession(event.currentTarget);
            if (!broadcast && session && session.resumeAt === null) setPosition(event.currentTarget.currentTime);
          }}
          onPlay={(event) => {
            const audio = event.currentTarget;
            const session = currentBrowserSession(audio);
            if (!session) return;
            if (!session.shouldPlay || !playbackAllowedRef.current ||
              (selectedOutput.current && (openedOutput.current?.element!==audio || openedOutput.current.id!==selectedOutput.current))) { audio.pause(); return; }
            setPaused(false);
            if (eqGraph.current?.element === audio) resumeBrowserGraph(eqGraph.current);
          }}
          onPlaying={(event) => {
            const audio = event.currentTarget;
            const session = currentBrowserSession(audio);
            if (!session || !session.shouldPlay || !playbackAllowedRef.current || audio.paused || audio.error) return;
            if (broadcast) { setResolving(false); return; }
            setConfirmedPlayback(session.request);
            const history = session.history;
            if (history && !history.recorded) {
              history.recorded = true;
              recordLibraryPlayback(history.sourceId, history.track);
            }
          }}
          onPause={(event) => {
            if (currentBrowserSession(event.currentTarget)) setPaused(true);
          }}
          onEnded={(event) => {
            if (!currentBrowserSession(event.currentTarget)) return;
            if (broadcast) stopBroadcast(t`The broadcast ended. Tune in again to reconnect.`);
            else next(true);
          }}
          onError={(event) => {
            const audio = event.currentTarget;
            const session = currentBrowserSession(audio);
            if (!session) return;
            if (session.mode === 'cors' && fallbackBrowserAudio(audio)) return;
            if (broadcast) { stopBroadcast(t`The radio station is unavailable or uses an unsupported format.`); return; }
            if (isHlsAudioMode(session.mode)) {
              stopBrowserHls();
              setResolving(false);
              setPaused(true);
              setPlayError(t`The addon HLS stream could not be played. Check its availability and desktop compatibility.`);
              return;
            }
            setPlayError(t`The browser audio engine could not play this stream.`);
          }} />
      )}
    </>
  );
}
