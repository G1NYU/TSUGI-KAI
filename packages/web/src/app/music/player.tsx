import { kaiEdition } from '@/lib/edition';
import { useSeekTilt } from '@/components/interaction-motion';
import { inkStation } from '@/lib/music/ink';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { BrushDisc as BiDisc, BrushPlay as BiPlay, BrushDown as FiChevronDown, BrushHeart as FiHeart, BrushList as FiList, BrushExpand as FiMaximize2 } from '@/components/tsugi-icons';
import { Transport } from './transport';
import { usePresentationMotion } from './presentation-motion';
import React from 'react';
import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';

import { BrushClose, BrushDownload, TsugiWorkspaceSettingsIcon, BrushLeft, BrushLyrics, BrushSearch, TsugiIcon } from '@/components/tsugi-icons';
import { TrackDownload } from './track-download';
import { LyricsPanel } from './lyrics-panel';
import { createTrackLyricsSession, useTrackLyrics } from './use-track-lyrics';
import type { TrackLyrics } from '@/lib/music/lyrics';
import { usePanelViewport } from './panel-motion';
import type { EclipseTrack, EclipseCatalogItem } from '@/lib/music/eclipse';
import type { CardContextAction } from '@/components/media/card-context-menu';
import { CatalogueByline, type CatalogueOpener } from './queue-track-menu';
import type { QueueEntry } from '@/lib/music/queue';
import { parsePlayerTemplate } from '@/lib/music/player-template';
import type { ArtVisualPalette } from '@/lib/music/art-visual-palette';
import { readPlayerStage, savePlayerStage, readMatrixMode, saveMatrixMode, type PlayerStageId } from '@/lib/music/player-layout';
import { EclipseStudioStage } from './studio-player';
import { JunctionPlayer } from './junction-player';
import { MusicArtwork, PlayingArtwork } from './music-artwork';
import { PlaybackQueue } from './playback-queue';
import { AutoMixControl, type AutoMixState } from './automix-control';
import { PlayerSettings } from './player-settings';
import type { NativeCrossfadeSeconds } from '@/lib/music/youtube-music';
import type { MatrixMode } from './pixel-matrix';
import './offcut-type.css';
import './offcut.css';
import './player-title-polish.css';
import './player-expand-entry.css';
import { FROSTED_NOTICE_KEY, musicTime } from '@/lib/music/player-visuals';
import { toast } from 'sonner';
import { DotSeeker } from './wave-seeker';
import { ListeningSpirit, PlayerVisualsProvider, useMotionAllowed, usePlayerMotion, usePlayerVisualSettings, useVisuals } from './player-visuals';
import './frosted-player.css';
import { VolumeControl } from './volume-control';
import { useFloatingMusic } from './use-floating-music';
import { storage } from '@/lib/storage';
import type { AudioProfile } from '@/lib/music/audio-profiles';
import type { AudioBadge } from '@/lib/music/audio-format';
import { activeAudioBadgePack, isLightAudioBadgeSurface, type AudioBadgePreferences } from '@/lib/music/audio-badge-pack';
import { notifyEclipseAppearance } from '@/lib/music/eclipse-appearance';
import type { PlayerPalette } from '@/lib/music/player-theme';
import { artworkAccentVariables, type ArtworkAccent } from '@/lib/music/artwork-accent';
import { resolveGlobalPalette } from '@/components/shell/global-settings';
import { playerShortcut } from '@/lib/music/player-shortcuts';

export type RepeatMode = 'off' | 'all' | 'one';

export type MusicPlayerProps = {
  track: EclipseTrack | null;
  /** Live radio has no recording duration, seek or track-repeat controls. */
  live?: boolean;
  sourceId?: string;
  localLyrics?: TrackLyrics|null;
  catalogueOpener?:CatalogueOpener;
  trackMenuActions?:(track:EclipseTrack,sourceId?:string)=>CardContextAction[];
  openFloatingCatalogue?: (item: EclipseCatalogItem) => boolean;
  sourceName: string;
  queue: QueueEntry<EclipseTrack>[];
  queueSourceName?(id:string):string;
  index: number;
  paused: boolean;
  loading: boolean;
  error: string;
  position: number;
  duration: number;
  /** Decoder duration; zero while only the catalog display estimate is known. */
  mediaDuration: number;
  volume: number;
  quality: string;
  audioBadges?: AudioBadge[];
  expanded: boolean;
  /** Music remains mounted while other workspaces play its audio. */
  visible?: boolean;
  playbackAllowed?: boolean;
  playbackEpoch?: number;
  shuffle: boolean;
  repeat: RepeatMode;
  automix?: AutoMixState;
  recommendations?: React.ReactNode;
  audioProfile: AudioProfile;
  eqEnabled: boolean;
  eqAvailable: boolean;
  eqError: string;
  crossfadeSeconds: NativeCrossfadeSeconds;
  crossfadeAvailable: boolean;
  onCrossfadeSeconds(value: NativeCrossfadeSeconds): void;
  analyser?: AnalyserNode | null;
  visualizerUnavailable?: boolean;
  browserMeterUnavailable?: boolean;
  nativeMeter?: React.RefObject<{level:number;at:number} | null>;
  nativeMeterAvailable?: boolean;
  onMatrixActive?(active: boolean): void;
  isFavorite: boolean;
  canFavorite: boolean;
  canDownload?: boolean;
  onFavorite(): void;
  onAudioProfile(profile: AudioProfile): void;
  onEqEnabled(value: boolean): void;
  onExpanded(value: boolean): void;
  onToggle(): void;
  onNext(auto?: boolean): void;
  onPrevious(): void;
  onSeek(seconds: number): void;
  onVolume(value: number): void;
  onShuffle(value: boolean): void;
  onRepeat(mode: RepeatMode): void;
  onQueue(index: number): void;
  onMoveQueue(index: number, direction: -1 | 1): void;
  onRemoveQueue(index: number, entry: QueueEntry<EclipseTrack>): boolean;
  queueRemoval?: { title?: string; replaced?: boolean; undo(): boolean };
  stopAfterCurrent: boolean;
  onStopAfter(value: boolean): void;
  onStop?(): void;
  onClearUpcoming(): void;
  onSaveQueue?(name: string): boolean;
};

const buttonClass = 'tsugi-control inline-flex size-10 items-center justify-center focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2';

export { musicTime };

function Artwork({ track, large = false, fade = false }: { track: EclipseTrack; large?: boolean; fade?: boolean }) {
  const Image = fade ? PlayingArtwork : MusicArtwork;
  const size = large ? 'aspect-square w-full max-w-[440px] rounded-2xl' : 'size-12 shrink-0 rounded-xl';
  return track.artworkURL
    ? <Image source={track.artworkURL} target={large ? 1024 : 160} responsive={large}
        className={`${size} border border-[--tsugi-line] bg-[--tsugi-surface] object-cover`} />
    : <span className={`${size} flex items-center justify-center border border-[--tsugi-line] bg-[--tsugi-surface] text-[--tsugi-muted]`}>
        <BiDisc aria-hidden className={large ? 'text-8xl' : 'text-3xl'} />
      </span>;
}

export function Timeline({ p, palette, showDuration = false, ruler = false }: { p: Pick<MusicPlayerProps, 'position' | 'duration' | 'paused' | 'onSeek'> & Partial<Pick<MusicPlayerProps, 'live' | 'loading' | 'error'>>; palette: PlayerPalette; showDuration?: boolean; ruler?: boolean }) {
  const {prefs} = useVisuals();
  const tilt = useSeekTilt();
  if (p.live) return <div className="oto-live-timeline" data-ui="live-broadcast-timeline" style={{color:`var(--oto-player-caption, ${palette.muted})`}}>
    {!p.loading && !p.paused && !p.error && <i aria-hidden="true" />}
    {p.error ? <Trans>Broadcast unavailable</Trans> : p.loading ? <Trans>Tuning in…</Trans> : p.paused ? <Trans>Broadcast stopped</Trans> : <Trans>Live broadcast</Trans>}
  </div>;
  const splice = (prefs.seekTheme === 'splice' || prefs.seekTheme === 'frosted') && Number.isFinite(p.duration) && p.duration > 0;
  return (
    <div className={`oto-timeline flex w-full items-center gap-3 text-xs tabular-nums${ruler ? ' oto-timeline-ruler' : ''}`}
      style={{color:palette.muted}}>
      {!ruler && <span ref={splice ? undefined : tilt.label} data-ui={splice ? undefined : "seek-time"} className="w-10 shrink-0 text-right">{musicTime(splice ? 0 : p.position)}</span>}
      <DotSeeker position={p.position} duration={p.duration} paused={p.paused}
        palette={palette} onSeek={p.onSeek} seekFeedback={!ruler&&!splice ? tilt.range : undefined} theme={prefs.seekTheme} color={prefs.seekColor} reactive={prefs.seekMotion} />
      {!ruler && <span className="w-10 shrink-0">{showDuration || splice ? musicTime(p.duration) : '-' + musicTime(Math.max(0,p.duration-p.position))}</span>}
    </div>
  );
}

type ListeningDockMode = 'closed' | 'now' | 'lyrics' | 'queue';

export function MusicPlayer({ p, dockAvailable = true, suppressTransport = false, browseRoute, artworkAccent, artworkAccentEnabled, onArtworkAccentEnabled, visualizerPrefs,visualizerColors,onVisualizerPrefs,onBack,badgePreferences,onBadgePreferences,settingsHost,onCloseWorkspaceSettings }: {
  p: MusicPlayerProps; dockAvailable?: boolean; suppressTransport?: boolean; browseRoute?: object; artworkAccent: ArtworkAccent | null;
  artworkAccentEnabled: boolean; onArtworkAccentEnabled(value: boolean): void;
  visualizerPrefs:ArtVisualPalette; visualizerColors:readonly string[]; onVisualizerPrefs(value:ArtVisualPalette):void;
  onBack?: () => void;
  settingsHost: HTMLDivElement|null;
  onCloseWorkspaceSettings():void;
  badgePreferences: AudioBadgePreferences;
  onBadgePreferences(next: AudioBadgePreferences): void;
}) {
  const [dockMode, setDockMode] = React.useState<ListeningDockMode>('closed');
  const dockTrigger = React.useRef<HTMLButtonElement>(null);
  const toolbarDockTrigger = React.useRef<HTMLButtonElement>(null);
  const expandedSettingsTrigger = React.useRef<HTMLButtonElement>(null);
  const restoreSettingsFocus = React.useRef(false);
  const dockPanel = React.useRef<HTMLElement>(null);
  const pendingDockFocus = React.useRef(false);
  const previousBrowseRoute=React.useRef(browseRoute);
  React.useLayoutEffect(()=>{
    if(previousBrowseRoute.current===browseRoute)return;
    previousBrowseRoute.current=browseRoute;
    if(window.matchMedia('(max-width:760px)').matches){
      // A rail or catalogue action reveals its destination in the narrow pane.
      // Do not steal focus from the destination or change the shared audio.
      setDockMode('closed');
    }
  },[browseRoute]);
  const expandedOpener = React.useRef<string | null>(null);
  const restoreExpandedFocus = React.useRef(false);
  const [initialStage] = React.useState(readPlayerStage);
  const [stageId, setStageId] = React.useState<PlayerStageId>(initialStage.id);
  const offcut = !p.live && stageId === 'offcut';
  const [findOpen, setFindOpen] = React.useState(false);
  const findTrigger = React.useRef<HTMLButtonElement>(null);
  const closeFind = React.useCallback(() => {
    setFindOpen(false);
    findTrigger.current?.focus({ preventScroll: true });
  }, []);
  React.useEffect(() => {
    if (!offcut || !p.expanded || p.visible === false) setFindOpen(false);
  }, [offcut, p.expanded, p.visible]);
  const [importedTemplate, setImportedTemplate] = React.useState(initialStage.template);
  const [importedJson, setImportedJson] = React.useState<unknown>(initialStage.imported);
  const [importError, setImportError] = React.useState('');
  const [basePalette, setPalette] = React.useState(resolveGlobalPalette);
  const [settingsOpen, setSettingsOpen] = React.useState(false);
  const badgePack = activeAudioBadgePack(badgePreferences);
  const [downloadTrack,setDownloadTrack] = React.useState<{id:string;title:string}|null>(null);
  const [studioContained, setStudioContained] = React.useState(() =>
    storage.get<boolean>('tsugi-studio-contained-v1') === true
  );
  const [showHeader, setShowHeader] = React.useState(() =>
    storage.get<boolean>('tsugi-player-header-visible-v1') !== false
  );
  const [matrixMode, setMatrixMode] = React.useState<MatrixMode>(readMatrixMode);
  const activeVisualColors = visualizerPrefs.mode === 'default' ? undefined : visualizerColors;
  const template = !p.live && stageId === 'imported' ? importedTemplate : null;
  const visualSettings = usePlayerVisualSettings();
  const motionAllowed = useMotionAllowed();
  const motionRoot = React.useRef<HTMLElement>(null);
  const visible = p.visible !== false && !suppressTransport && !!p.track;
  const dockVisible = visible && dockAvailable && !p.expanded && dockMode !== 'closed';
  const dockNow = dockVisible && dockMode === 'now';
  // Show the update once, in context, never over video or the reading workspace.
  // Leave the notice pending until the user actually sees the new mini-player.
  const announcedFrost = React.useRef(false);
  React.useEffect(() => {
    if (!visible || p.live || p.expanded || dockNow || visualSettings.prefs.surfaceTheme!=='frosted' ||
        announcedFrost.current || storage.get(FROSTED_NOTICE_KEY)===true) return;
    announcedFrost.current=true;
    storage.set(FROSTED_NOTICE_KEY,true);
    toast.info(t`New floating player: Frosted Glass`,{
      id:'tsugi-frosted-player-intro',description:t`Now enabled. Change the look anytime in Music settings → Player settings.`,duration:8000,closeButton:true,className:'tsugi-frosted-rollout-toast',
    });
  },[visible,p.live,p.expanded,dockNow,visualSettings.prefs.surfaceTheme]);
  const dockViewport = usePanelViewport<HTMLDivElement>(dockVisible ? dockMode : null, !dockNow);
  const [lyricSession] = React.useState(createTrackLyricsSession);
  const dockLyrics = useTrackLyrics(p.live ? null : p.track, p.sourceId ?? p.sourceName, p.mediaDuration, !p.live && dockVisible && dockMode !== 'queue', lyricSession,p.localLyrics);
  React.useEffect(() => { if (p.live && dockMode === 'lyrics') setDockMode('now'); }, [p.live, dockMode]);
  const presentation = !visible ? 'hidden' : p.expanded ? 'expanded:' + stageId : dockNow ? 'dock' : 'mini';
  const trackIdentity = JSON.stringify([p.sourceId, p.track?.id, p.track?.artworkURL]);
  // The cover canvas is mounted on the document, not inside the player's
  // stacking context. Never let it fly over the settings sheet.
  const capturePresentation = usePresentationMotion(motionRoot, presentation, trackIdentity, motionAllowed && !settingsOpen);
  const changeExpanded = React.useCallback((next: boolean, opener?: string) => {
    if (next === p.expanded) return;
    capturePresentation();
    if (next) expandedOpener.current = opener ?? null;
    else restoreExpandedFocus.current = true;
    p.onExpanded(next);
  }, [p.expanded, p.onExpanded, capturePresentation]);
  React.useLayoutEffect(() => {
    if (p.expanded || !restoreExpandedFocus.current) return;
    restoreExpandedFocus.current = false;
    const opener = expandedOpener.current;
    expandedOpener.current = null;
    if (!visible) return;
    const workspace = motionRoot.current?.closest('[data-page="music"]');
    const target = opener ? workspace?.querySelector<HTMLButtonElement>('[data-player-expand-origin="' + opener + '"]') : null;
    (target ?? motionRoot.current?.querySelector<HTMLButtonElement>('[data-player-expand-origin]') ?? toolbarDockTrigger.current)?.focus({ preventScroll: true });
  }, [p.expanded, visible]);
  const changeDock = (mode: ListeningDockMode) => {
    if (mode === dockMode) return;
    if (dockNow !== (dockAvailable && visible && !p.expanded && mode === 'now')) capturePresentation();
    if (mode === 'closed' || dockMode === 'closed') pendingDockFocus.current = true;
    setDockMode(mode);
  };
  React.useLayoutEffect(() => {
    if (!pendingDockFocus.current) return;
    pendingDockFocus.current = false;
    const target = dockVisible ? (dockNow ? motionRoot.current : dockPanel.current) :
      (dockTrigger.current ?? toolbarDockTrigger.current);
    target?.focus({ preventScroll: true });
  }, [dockVisible, dockNow]);
  const nativeLayout = p.live || !p.expanded || stageId !== 'imported';
  const activeArtworkAccent = nativeLayout ? artworkAccent : null;
  const palette = activeArtworkAccent ? { ...basePalette, ...activeArtworkAccent } : basePalette;
  const floating = useFloatingMusic({ ...p, openFloatingCatalogue:p.openFloatingCatalogue ? item => {
    if(!p.openFloatingCatalogue?.(item))return false;
    setDockMode('closed');
    return true;
  } : undefined }, palette, visualSettings.prefs, basePalette);
  const matrixActive = visible && !p.live && nativeLayout && matrixMode !== 'off' && (p.expanded || matrixMode === 'frequency');
  const mascotVisible = visualSettings.prefs.mascot === 'builtin' ||
    (visualSettings.prefs.mascot === 'custom' && !!visualSettings.urls);
  const motionActive = visible && (nativeLayout || p.expanded) && motionAllowed && !p.paused && !p.loading && !p.error &&
    !p.visualizerUnavailable && (visualSettings.prefs.seekMotion || mascotVisible || p.expanded);
  usePlayerMotion(motionRoot,motionActive,JSON.stringify([p.sourceId,p.track?.id,stageId,dockNow]),p.expanded,p.analyser,p.nativeMeter);
  const standaloneSource = p.sourceName && <span className="oto-audio-source">{p.sourceName}</span>;
  const analysisWanted = matrixActive || motionActive;
  const onMatrixActive = p.onMatrixActive;
  React.useEffect(() => {
    onMatrixActive?.(analysisWanted);
    return () => onMatrixActive?.(false);
  }, [analysisWanted, onMatrixActive]);

  React.useEffect(() => {
    const sync = () => {
      const saved = readPlayerStage();
      setStageId(saved.id);
      setImportedJson(saved.imported);
      setImportedTemplate(saved.template);
      setMatrixMode(readMatrixMode());
    };
    window.addEventListener('tsugi-player-preferences-change', sync);
    return () => window.removeEventListener('tsugi-player-preferences-change', sync);
  }, []);

  React.useEffect(() => {
    notifyEclipseAppearance();
  }, [stageId, importedTemplate, importedJson]);

  React.useEffect(() => {
    const sync = () => setPalette(resolveGlobalPalette());
    sync();
    window.addEventListener('tsugi-theme-change', sync);
    window.addEventListener('tsugi-eclipse-appearance-change', sync);
    return () => { window.removeEventListener('tsugi-theme-change', sync); window.removeEventListener('tsugi-eclipse-appearance-change', sync); };
  }, []);

  function changeStage(next: PlayerStageId) {
    if (next === 'imported' && !importedTemplate) return;
    if (p.expanded && next !== stageId) capturePresentation();
    setStageId(next);
    savePlayerStage(next, importedJson);
    setImportError('');
  }

  async function importLayout(event: React.ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    if (file.size > 1024 * 1024) {
      setImportError(t`Player layouts must be smaller than 1 MB.`);
      return;
    }
    try {
      const json = JSON.parse(await file.text()) as unknown;
      const result = parsePlayerTemplate(json);
      setImportedJson(json);
      setImportedTemplate(result);
      setStageId('imported');
      savePlayerStage('imported', json);
      setImportError('');
      if(settingsHost)onCloseWorkspaceSettings();
      else closeSettings();
    } catch (reason) {
      setImportError(reason instanceof Error ? reason.message : t`This Eclipse player file could not be imported.`);
    }
  }

  const closeSettings = React.useCallback(() => {
    restoreSettingsFocus.current = true;
    setSettingsOpen(false);
  }, []);
  // Restore focus in the closing commit, not a later animation frame that
  // could steal focus from the user's next intentional keyboard action.
  React.useLayoutEffect(() => {
    if (settingsOpen || !restoreSettingsFocus.current) return;
    restoreSettingsFocus.current = false;
    if (p.visible === false) return;
    (p.expanded ? expandedSettingsTrigger : toolbarDockTrigger).current?.focus({ preventScroll: true });
  }, [settingsOpen, p.expanded, p.visible]);
  React.useEffect(() => {
    if (p.visible === false || !dockAvailable || !p.expanded || !p.track) setSettingsOpen(false);
  }, [p.visible, dockAvailable, p.expanded, p.track]);
  React.useEffect(() => {
    if (!p.expanded && !settingsOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.defaultPrevented || downloadTrack) return;
      if (settingsOpen) { e.preventDefault(); closeSettings(); }
      else if (findOpen) { e.preventDefault(); closeFind(); }
      else { e.preventDefault(); changeExpanded(false); }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [p.expanded, changeExpanded, settingsOpen, downloadTrack, closeSettings, findOpen, closeFind]);

  // One transport listener for every expanded layout, never for a hidden workspace.
  const latestPlayer = React.useRef(p);
  latestPlayer.current = p;
  React.useLayoutEffect(() => {
    if (!visible || !p.expanded || settingsOpen || downloadTrack) return;
    const root = motionRoot.current;
    if (!root) return;
    if (!root.contains(document.activeElement)) root.focus({ preventScroll: true });
    const onKey = (event: KeyboardEvent) => {
      const target = event.target instanceof Element ? event.target : null;
      if (!target || (target !== document.body && target !== document.documentElement && !root.contains(target))) return;
      const dialog = target.closest('[role=dialog],[role=alertdialog]');
      if (dialog && dialog !== root) return;
      const ownsKeys = !!target.closest('input,textarea,select,[contenteditable],[role=slider],[role=spinbutton],[role=menu],[role=listbox],[role=tablist],[role=radiogroup],[data-ui="lyric-scroll"]');
      const ownsSpace = !!target.closest('button,a[href],summary,[role=button],[role=link],[role=checkbox],[role=switch],[role=radio]');
      const action = playerShortcut(event, ownsKeys, ownsSpace);
      const current = latestPlayer.current;
      if (!action || current.loading || current.visible === false || !current.expanded || !current.track) return;
      if (current.live && action !== 'toggle' && action !== 'volume-up' && action !== 'volume-down') return;
      if ((action === 'seek-back' || action === 'seek-forward') && (!Number.isFinite(current.duration) || current.duration <= 0)) return;
      event.preventDefault();
      switch (action) {
        case 'toggle': current.onToggle(); break;
        case 'previous': current.onPrevious(); break;
        case 'next': current.onNext(); break;
        case 'seek-back': current.onSeek(Math.max(0, current.position - 10)); break;
        case 'seek-forward': current.onSeek(Math.min(current.duration, current.position + 10)); break;
        case 'volume-up': current.onVolume(Math.min(1, current.volume + .05)); break;
        case 'volume-down': current.onVolume(Math.max(0, current.volume - .05)); break;
      }
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [visible, p.expanded, settingsOpen, downloadTrack]);

  // Reference workspace shortcuts live in the existing desktop drag strip.
  // Distinct accessible labels preserve the existing mini/dock control entry points.
  const workspaceToolbar = p.visible !== false && dockAvailable && !p.expanded && (
    <header data-ui="music-workspace-topbar" data-kai-chrome={kaiEdition || undefined} className="oto-workspace-titlebar tsugi-workspace-titlebar">
      {onBack && <button type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut tsugi-workspace-back" aria-label={t`Back in Music`} title={t`Back`} onClick={onBack}><BrushLeft aria-hidden /></button>}
      {!suppressTransport&&<nav className="oto-workspace-shortcuts tsugi-workspace-shortcuts" aria-label={t`Music player shortcuts`}>
        <button ref={toolbarDockTrigger} type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut" title={t`Toggle listening panel`} aria-label={t`Toggle listening panel`} aria-expanded={dockVisible} disabled={!p.track} onClick={() => changeDock(dockVisible ? 'closed' : 'now')}><TsugiIcon name="panel" /></button>
        <button type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut" title={t`Show lyrics`} aria-label={t`Show lyrics`} aria-pressed={dockVisible && dockMode === 'lyrics'} disabled={!p.track || p.live} onClick={() => changeDock(dockVisible && dockMode === 'lyrics' ? 'closed' : 'lyrics')}><BrushLyrics aria-hidden /></button>
        <button type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut" title={t`Show queue`} aria-label={t`Show queue`} aria-pressed={dockVisible && dockMode === 'queue'} disabled={!p.track} onClick={() => changeDock(dockVisible && dockMode === 'queue' ? 'closed' : 'queue')}><TsugiIcon name="queue" /></button>
        <button type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut" title={t`Expand player`} aria-label={t`Expand full player`} disabled={!p.track} data-player-expand-origin="toolbar" onClick={() => changeExpanded(true, 'toolbar')}><TsugiIcon name="up" /></button>
        {floating.available && !p.live && <button type="button" className="oto-workspace-shortcut tsugi-workspace-shortcut" title={t`Floating player`} aria-label={t`Floating player`} aria-pressed={floating.open} disabled={!p.track && !floating.open} onClick={floating.toggle}><TsugiIcon name="floating" /></button>}
      </nav>}
    </header>
  );
  const playerSettings = (
    <PlayerSettings onClose={closeSettings} embedded={!!settingsHost} importError={importError}
              badgePreferences={badgePreferences} onBadgePreferences={onBadgePreferences}
              badgeLightSurface={isLightAudioBadgeSurface(palette.canvas)}
              stage={stageId} onStage={changeStage}
              importedName={importedTemplate?.name || (importedTemplate ? t`Imported Studio layout` : undefined)}
              audioProfile={p.audioProfile} onAudioProfile={p.onAudioProfile}
              eqEnabled={p.eqEnabled} eqAvailable={p.eqAvailable}
              onEqEnabled={p.onEqEnabled} eqError={p.eqError}
              crossfadeSeconds={p.crossfadeSeconds} crossfadeAvailable={p.crossfadeAvailable} onCrossfadeSeconds={p.onCrossfadeSeconds}
              matrixMode={matrixMode} onMatrixMode={(value) => { setMatrixMode(value); saveMatrixMode(value); }}
              visualSettings={visualSettings} visualizerPrefs={visualizerPrefs} visualizerColors={visualizerColors} visualizerAccent={palette.accent} seekPalette={palette} transportPalette={basePalette} onVisualizerPrefs={onVisualizerPrefs}
              artworkAccentEnabled={artworkAccentEnabled} onArtworkAccentEnabled={onArtworkAccentEnabled}
              showHeader={showHeader}
              studioContained={studioContained}
              onStudioContained={(value) => {
                setStudioContained(value);
                storage.set('tsugi-studio-contained-v1', value);
              }}
              onShowHeader={(value) => {
                setShowHeader(value);
                storage.set('tsugi-player-header-visible-v1', value);
              }}
              onImport={(event) => { void importLayout(event); }} />
  );
  const workspaceSettings = settingsHost ? createPortal(playerSettings,settingsHost) : null;
  const track = p.track;
  const openCatalogue:CatalogueOpener=sourceId=>{
    const open=p.catalogueOpener?.(sourceId);
    return open?item=>{setDockMode('closed');motionRoot.current?.querySelector('details[data-ui="mini-queue"]')?.removeAttribute('open');open(item);}:undefined;
  };
  const cataloguePlayer={...p,catalogueOpener:openCatalogue};
  const openCurrent=p.live?undefined:openCatalogue(p.sourceId);
  const liveStation=p.live?inkStation(track?.id):undefined;
  if (!track) return <>{workspaceToolbar}{p.visible !== false && !suppressTransport && p.queue.length > 0 && <section aria-label={t`Music player`} data-player-material="glass" className="tsugi-mini-player oto-mini-player fixed inset-x-0 bottom-0 z-30">
    <div className="tsugi-idle-queue">
      <button type="button" className="tsugi-read-action" onClick={()=>p.onQueue(0)}><BiPlay aria-hidden/><Trans>Play queue</Trans></button>
      <details className="tsugi-mini-queue" data-ui="mini-queue">
        <summary className="tsugi-control" aria-label={t`Playback queue`}><FiList aria-hidden/><span className="tsugi-mini-queue-count">{p.queue.length}</span></summary>
        <div className="tsugi-mini-queue-panel"><PlaybackQueue p={cataloguePlayer} onSelect={event=>event.currentTarget.closest('details')?.removeAttribute('open')}/></div>
      </details>
    </div>
  </section>}{workspaceSettings}</>;
  return (
    <PlayerVisualsProvider value={{prefs:visualSettings.prefs,urls:visualSettings.urls,transportAccent:basePalette}}>
      {workspaceToolbar}
      {workspaceSettings}
      {!suppressTransport && !p.expanded && !dockNow && <section ref={motionRoot} aria-label={t`Music player`} data-player-material="glass" data-player-surface={visualSettings.prefs.surfaceTheme}
        className="tsugi-mini-player oto-mini-player fixed inset-x-0 bottom-0 z-30">
        {track.artworkURL && <div className="oto-mini-frost-art" data-ui="mini-frost-art" aria-hidden="true">
          <PlayingArtwork source={track.artworkURL} target={544} projection className="size-full object-cover"/>
        </div>}
        <div className="tsugi-mini-player-grid">
          <div className="tsugi-mini-track flex min-w-0 items-center gap-3 text-left">
            <span className="relative shrink-0"><button type="button" className="tsugi-mini-art-trigger" data-player-expand-origin="mini-art" aria-label={t`Open current track player`} title={t`Expand player`} aria-haspopup="dialog" onClick={()=>changeExpanded(true,'mini-art')}>{liveStation?<span className="oto-ink-station-mark size-12" data-station={liveStation.id} aria-hidden="true">{liveStation.mark}</span>:<Artwork track={track} fade />}</button></span>
            <span className="min-w-0 flex-1">
              <button type="button" data-player-expand-origin="mini-track" onClick={()=>changeExpanded(true,'mini-track')} className="tsugi-mini-title tsugi-catalogue-link block truncate font-semibold">{track.title}</button>
              {(track.artist||track.album)&&<span className="tsugi-mini-artist" data-paired={!!(track.artist&&track.album)||undefined}>
                {track.artist&&<CatalogueByline track={track} kind="artist" open={openCurrent}/>}
                {track.artist&&track.album&&<span className="tsugi-mini-byline-divider" aria-hidden>·</span>}
                {track.album&&<CatalogueByline track={track} kind="album" open={openCurrent}/>}
              </span>}
              {(p.sourceName || p.quality) && <span className="tsugi-mini-meta block truncate">{[p.sourceName, p.quality].filter(Boolean).join(' · ')}</span>}
            </span>
            {(p.canDownload||p.canFavorite)&&<div className="tsugi-mini-track-actions">
              {p.canDownload&&<button type="button" className={buttonClass} aria-label={t`Download track`} title={t`Download track`} onClick={()=>setDownloadTrack({id:track.id,title:track.title})}><BrushDownload aria-hidden className="text-lg"/></button>}
              {p.canFavorite && <button type="button" className={buttonClass} onClick={p.onFavorite}
                aria-label={t`Save playing track`} title={t`Save playing track`} aria-pressed={p.isFavorite}>
                <FiHeart aria-hidden className="text-lg" fill={p.isFavorite ? 'currentColor' : 'none'} />
              </button>}
            </div>}
            {!liveStation && <ListeningSpirit placement="mini" />}
          </div>
          <div className="tsugi-mini-transport flex w-full flex-col items-center gap-1">
            <Transport p={p} palette={palette} spectrum={matrixMode === 'frequency'} visualColors={activeVisualColors} />
            <Timeline p={p} palette={palette} />
          </div>
          <div className="tsugi-mini-tools flex items-center justify-self-end gap-3">
            {dockAvailable && <button ref={dockTrigger} type="button" className={buttonClass}
              aria-label={dockVisible ? t`Close listening panel` : t`Open listening panel`}
              title={dockVisible ? t`Close listening panel` : t`Open listening panel`}
              aria-expanded={dockVisible} onClick={() => changeDock(dockVisible ? 'closed' : 'now')}><BiDisc aria-hidden className="text-lg" /></button>}
            {!dockVisible && <details className="tsugi-mini-queue" data-ui="mini-queue">
              <summary className="tsugi-control" aria-label={t`Playback queue`}>
                <FiList aria-hidden /><span className="tsugi-mini-queue-count">{p.queue.length}</span>
              </summary>
              <div className="tsugi-mini-queue-panel">
                <PlaybackQueue p={cataloguePlayer} onSelect={event => event.currentTarget.closest('details')?.removeAttribute('open')} />
              </div>
            </details>}
            <div className="tsugi-mini-volume">
              <VolumeControl compact value={p.volume} onChange={p.onVolume} />
            </div>
            <button type="button" className={`${buttonClass} oto-mini-settings`} aria-label={t`Player settings`} title={t`Player settings`} data-player-expand-origin="mini-settings" onClick={() => { changeExpanded(true, 'mini-settings'); setSettingsOpen(true); }}><TsugiWorkspaceSettingsIcon aria-hidden /></button>
            <button type="button" data-player-expand-origin="mini-expand" onClick={() => changeExpanded(true, 'mini-expand')}
              aria-haspopup="dialog" title={t`Expand player`} aria-label={t`Expand player`} className="oto-mini-expand" data-no-liquid-glass>
              <FiMaximize2 aria-hidden />
            </button>
          </div>
        </div>
        {(p.loading || p.error) && (
          <p role={p.error ? 'alert' : 'status'} className="mt-2 text-center text-xs text-amber-200">
            {p.error || <Trans>Resolving audio…</Trans>}
          </p>
        )}
      </section>}
      {dockVisible && <aside ref={dockNow ? motionRoot : dockPanel} aria-label={t`Listening panel`}
        data-ui="music-listening-dock" data-mode={dockMode} tabIndex={-1} className="tsugi-listening-dock"
        onKeyDown={event => {
          if (event.key !== 'Escape' || event.defaultPrevented) return;
          event.preventDefault(); event.stopPropagation(); changeDock('closed');
        }}>
        <header className="tsugi-dock-header">
          <nav data-selection-glide="border" aria-label={t`Listening views`}>
            <button type="button" aria-pressed={dockMode === 'now'} onClick={() => changeDock('now')}><Trans>Now playing</Trans></button>
            <button type="button" disabled={p.live} aria-pressed={dockMode === 'lyrics'} onClick={() => changeDock('lyrics')}><Trans>Lyrics</Trans></button>
            <button type="button" aria-pressed={dockMode === 'queue'} onClick={() => changeDock('queue')}><Trans>Queue</Trans></button>
            <SelectionGlide kind="border" selection={dockMode} keyboard/>
          </nav>
          <button type="button" className={buttonClass} data-focus="own" aria-label={t`Close listening panel`} onClick={() => changeDock('closed')}><BrushClose aria-hidden /></button>
        </header>
        <div className="tsugi-dock-body" {...dockViewport}>
          {dockNow && <>
            <div className="tsugi-dock-cover relative isolate"><Artwork track={track} large fade /><ListeningSpirit /></div>
            <div className="tsugi-dock-title">
              <div className="min-w-0"><h2>{track.title}</h2><p><CatalogueByline track={track} kind="artist" open={openCurrent}/></p></div>
              {p.canFavorite && <button type="button" className={buttonClass} onClick={p.onFavorite} aria-label={t`Save playing track`} aria-pressed={p.isFavorite}><FiHeart aria-hidden fill={p.isFavorite ? 'currentColor' : 'none'} /></button>}
            </div>
            <Timeline p={p} palette={palette} showDuration />
            <Transport p={p} palette={palette} spectrum={matrixMode === 'frequency'} visualColors={activeVisualColors} />
            <p className="tsugi-dock-source"><CatalogueByline track={track} kind="album" open={openCurrent}/>{track.album&&(p.sourceName||p.quality)?' · ':''}{[p.sourceName,p.quality].filter(Boolean).join(' · ')}</p>
            {(p.loading || p.error) && <p role={p.error ? 'alert' : 'status'} className="text-sm text-amber-200">{p.error || <Trans>Resolving audio…</Trans>}</p>}
          </>}
          {dockMode === 'queue' ? <PlaybackQueue p={cataloguePlayer} grouped compact /> : !p.live && <section className="tsugi-dock-lyrics" aria-label={t`Track lyrics`}>
            {dockMode === 'lyrics' && <div className="tsugi-dock-lyric-track"><Artwork track={track} /><div className="min-w-0"><h2>{track.title}</h2><p><CatalogueByline track={track} kind="artist" open={openCurrent}/></p></div></div>}
            <LyricsPanel state={dockLyrics} position={p.position} duration={p.duration} onSeek={p.onSeek} focusMode={dockMode === 'lyrics'} />
          </section>}
        </div>
        {dockNow && <footer className="tsugi-dock-tools" data-ui="music-dock-footer">
          <VolumeControl compact value={p.volume} onChange={p.onVolume} />
          {p.canDownload && <button type="button" className={buttonClass} aria-label={t`Download track`} onClick={() => setDownloadTrack({id:track.id,title:track.title})}><BrushDownload aria-hidden /></button>}
          <button type="button" className={buttonClass} aria-label={t`Expand player`} data-player-expand-origin="dock-expand" onClick={() => changeExpanded(true, 'dock-expand')}><FiMaximize2 aria-hidden /></button>
          <button type="button" className={buttonClass} aria-label={t`Player settings`} data-player-expand-origin="dock-settings" onClick={() => { changeExpanded(true, 'dock-settings'); setSettingsOpen(true); }}><TsugiWorkspaceSettingsIcon aria-hidden /></button>
        </footer>}
      </aside>}
      {!suppressTransport && p.expanded && (
        <section ref={motionRoot} role="dialog" aria-modal="true" aria-label={t`Now playing`} tabIndex={-1}
          data-stage={p.live ? 'broadcast' : stageId} data-music-artwork-accent={!!activeArtworkAccent || undefined} className="tsugi-player-dialog oto-player fixed inset-0 z-50 overflow-y-auto"
          style={{backgroundColor:palette.canvas,...artworkAccentVariables(activeArtworkAccent)}}>
          {!p.live && stageId === 'imported' && <div aria-hidden className="tsugi-player-ambient" />}
          <div className="tsugi-player-shell flex min-h-dvh w-full flex-col px-[3vw] pb-10 pt-14">
            {offcut ? <header className="tsugi-player-hud oto-reference-hud oto-offcut-masthead relative z-40">
              <button type="button" className="oto-offcut-minimise" aria-label={t`Minimise player`} title={t`Minimise player`} onClick={() => changeExpanded(false)}><FiChevronDown aria-hidden /></button>
              <span className="oto-offcut-crumb">{showHeader && <Trans>Listening room</Trans>}</span>
              <div className="oto-offcut-head-tools">
                {p.automix && <AutoMixControl state={p.automix} variant="header" />}
                {p.canDownload && <button type="button" className={buttonClass} aria-label={t`Download track`} title={t`Download track`} onClick={() => setDownloadTrack({id:track.id,title:track.title})}><BrushDownload aria-hidden /></button>}
                <button ref={findTrigger} type="button" className="oto-offcut-find-toggle" aria-label={t`Find track`} aria-expanded={findOpen} aria-controls="oto-offcut-find" onClick={() => findOpen ? closeFind() : setFindOpen(true)}><BrushSearch aria-hidden /><span><Trans>Find track</Trans></span></button>
                <button ref={expandedSettingsTrigger} type="button" className={buttonClass} aria-label={t`Player settings`} onClick={() => setSettingsOpen(true)}><TsugiWorkspaceSettingsIcon aria-hidden /></button>
              </div>
            </header> : p.live || stageId !== 'imported' ? <header className="tsugi-player-hud oto-reference-hud relative z-40">
              <div className="oto-reference-hud-left">
                <button type="button" className={buttonClass} aria-label={t`Minimise player`} onClick={() => changeExpanded(false)}><FiChevronDown aria-hidden className="text-xl" /></button>
                {showHeader && <span className="oto-player-context"><Trans>Now playing</Trans></span>}
                {p.automix && <AutoMixControl state={p.automix} variant="header" />}
              </div>
              <div className="oto-reference-hud-right">
                {p.canDownload && <button type="button" className={buttonClass} aria-label={t`Download track`} title={t`Download track`} onClick={() => setDownloadTrack({id:track.id,title:track.title})}><BrushDownload aria-hidden className="text-xl" /></button>}
                <button ref={expandedSettingsTrigger} type="button" className={buttonClass} aria-label={t`Player settings`} onClick={() => setSettingsOpen(true)}><TsugiWorkspaceSettingsIcon aria-hidden className="text-xl" /></button>
              </div>
            </header> : <header className="tsugi-player-hud relative z-40 flex min-h-12 items-center justify-between gap-6">
              <button type="button" className={buttonClass}
                aria-label={t`Minimise player`} onClick={() => changeExpanded(false)}>
                <FiChevronDown aria-hidden className="text-2xl" />
              </button>
              {showHeader && (
                <div className="oto-player-context min-w-0 text-center">
                  <p className="text-xs font-semibold uppercase tracking-widest text-[--tsugi-muted]">
                    <Trans>Now playing</Trans>
                  </p>
                  <p className="truncate text-sm">{p.sourceName}</p>
                </div>
              )}
              <div className="flex items-center gap-2">{p.canDownload&&<button type="button" className={buttonClass} aria-label={t`Download track`} title={t`Download track`} onClick={()=>setDownloadTrack({id:track.id,title:track.title})}><BrushDownload aria-hidden className="text-xl"/></button>}
              <button type="button" className={buttonClass}
                ref={expandedSettingsTrigger} aria-label={t`Player settings`} onClick={() => setSettingsOpen(true)}>
                <TsugiWorkspaceSettingsIcon aria-hidden className="text-xl" />
              </button></div>
            </header>}
            {!settingsOpen && importError && <p role="alert" className="mt-4 text-sm text-amber-200">{importError}</p>}
            {p.live ? <section className="oto-ink-broadcast-stage" data-ui="ink-broadcast-player" aria-label={t`Radio broadcast`}>
              <Timeline p={p} palette={palette} />
              <h1>{track.title}</h1><p>{track.artist}</p>
              <Transport p={p} palette={palette} large />
              <VolumeControl compact value={p.volume} onChange={p.onVolume} />
              {standaloneSource}
              {p.error && <p role="alert">{p.error}</p>}
            </section> : template ? (
              <div className="flex min-h-0 flex-1 flex-col items-center justify-center py-4">
                <EclipseStudioStage p={cataloguePlayer} template={template} palette={palette} lyricSession={lyricSession}
                  contained={studioContained} />
                {standaloneSource}
                {(p.loading || p.error) && (
                  <p role={p.error ? 'alert' : 'status'} className="mt-3 text-sm text-amber-200">
                    {p.error || <Trans>Resolving audio…</Trans>}
                  </p>
                )}
              </div>
            ) : <JunctionPlayer key={stageId} p={cataloguePlayer} palette={palette} badgePack={badgePack} lyricSession={lyricSession} matrixMode={matrixMode} visualColors={activeVisualColors} readArtworkAccent={artworkAccentEnabled||visualizerPrefs.mode==='artwork'} layout={stageId === 'imported' ? 'default' : stageId} findOpen={offcut && findOpen} onCloseFind={closeFind} />}
          </div>
          {settingsOpen && !settingsHost && playerSettings}
        </section>
      )}
      {downloadTrack&&<TrackDownload track={downloadTrack} onClose={()=>setDownloadTrack(null)}/>}
    </PlayerVisualsProvider>
  );
}
