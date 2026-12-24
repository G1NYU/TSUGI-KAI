import React from 'react';
import { kaiEdition } from './edition';
import { storage } from './storage';
import type { ResumeRow, ResumeTarget } from './up-next';
import type { AnimeSeriesIntent } from './anime-series-links';
import type { LibraryTarget } from './local-library-search';

/** A desktop-only mode above the AIOStreams (Jellyfin) session boundary. */
export type DesktopArea = 'welcome' | 'video' | 'music' | 'read' | 'vault' | 'watch';

export type WatchEntryPane = 'hubs' | 'home' | 'addons' | 'anime' | 'stremio' | 'nuvio' | 'continue';

export type MusicWorkspaceIntent = {query:string} | {mix:true;prompt?:string};

export type DesktopAreaActions = {
  openWelcome(): void;
  openMusic(): void;
  openVideo(): void;
  openMovies?: () => void;
  moviesEntering?: boolean;
  openServerSearch?: (title:string) => void;
  openAnimeSearch?: (title:string) => void;
  openAnimeMusicFor?: (intent: AnimeSeriesIntent) => void;
  openMangaSeriesSearch?: (title: string) => void;
  openNovelSeriesSearch?: (title: string) => void;
  openWatchPane?: (pane: WatchEntryPane, profileId?: number) => void;
  openSettings(): void;
  openUpdates?: () => void;
  openRead?: () => void;
  openBooks?: () => void;
  openLightNovels?: () => void;
  openStories?: () => void;
  openManga?: () => void;
  openVaultComic?: (jobId: string) => void;
  vaultComicTarget?: { jobId: string } | null;
  consumeVaultComic?: (target: { jobId: string }) => void;
  openVault?: () => void;
  openVaultMusic?: (track: { id: string; title: string }) => void;
  openLocalMusic?: () => void;
  openLocalAudio?: (file: File) => void;
  openVideoDownloads?: () => void;
  openResume?: (target: ResumeTarget) => void;
  openMusicSearch?: (query: string) => void;
  openMusicMix?: (prompt?: string) => void;
  openMoodMix?: (title: string) => void;
  openLibrarySearch?: (query?: string, scope?: LibraryTarget['kind']) => void;
  libraryTarget?: LibraryTarget | null;
  consumeLibraryTarget?: (target: LibraryTarget) => void;
  resumeTarget?: ResumeTarget | null;
  consumeResume?: (target: ResumeTarget) => void;
  musicResumeRows?: ResumeRow[];
  readerReady?: boolean;
};

export const DesktopAreaContext =
  React.createContext<DesktopAreaActions | null>(null);

export function useDesktopArea(): DesktopAreaActions | null {
  return React.useContext(DesktopAreaContext);
}

export type StartupArea = Exclude<DesktopArea,'watch'> | 'auto';
const STARTUP_KEY = 'tsugi-startup-area-v1';
export function isStartupArea(value: unknown): value is StartupArea {
  return typeof value === 'string' && ['auto','welcome','video','music','read','vault'].includes(value);
}
export function readStartupArea(): StartupArea {
  const value = storage.get<unknown>(STARTUP_KEY);
  return isStartupArea(value) ? value : 'auto';
}
export function saveStartupArea(value: StartupArea): void {
  if (isStartupArea(value)) storage.set(STARTUP_KEY,value);
}

// A navigation preference only: Watch still verifies its native profile on entry.
const READER_FIRST_KEY = 'tsugi-reader-first-v1';
export function readReaderFirst(): boolean {
  return storage.get<unknown>(READER_FIRST_KEY) === true;
}
export function saveReaderFirst(): void {
  storage.set(READER_FIRST_KEY,true);
  saveStartupArea('read');
}

export type StreamingDestination = 'server' | 'home' | 'anime';
const STREAMING_KEY = 'tsugi-streaming-destination-v1';
const WATCH_PROFILE_KEY = 'tsugi-remembered-watch-profile-v1';
export function validStreamingDestination(value:unknown):StreamingDestination|undefined {
  return value==='server'||value==='home'||value==='anime'?value:undefined;
}
export function validWatchProfile(value:unknown):number|undefined {
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=0xffffffff?value:undefined;
}
export function readStreamingDestination(){return validStreamingDestination(storage.get<unknown>(STREAMING_KEY));}
export function saveStreamingDestination(value:StreamingDestination){storage.set(STREAMING_KEY,value);}
export function readRememberedWatchProfile(){return validWatchProfile(storage.get<unknown>(WATCH_PROFILE_KEY));}
export function saveRememberedWatchProfile(value:number|undefined){
  const id=validWatchProfile(value);
  if(id!==undefined)storage.set(WATCH_PROFILE_KEY,id);else storage.remove(WATCH_PROFILE_KEY);
}
export function rememberedHub(destination:StreamingDestination|undefined):'hubs'|'home'|'anime' {
  return destination==='home'||destination==='anime'?destination:'hubs';
}

/** Explicit startup preferences win; automatic startup restores a chosen streaming workspace. */
export function initialDesktopArea(
  isDesktop: boolean,
  hasSavedServer: boolean,
  hasReadSection = false,
  preference: StartupArea = 'auto',
  destination?:StreamingDestination,
  supportsAddons=false,
): DesktopArea {
  if (!isDesktop) return 'video';
  if(kaiEdition && (preference === 'auto' || preference === 'video')) return 'video';
  if(preference==='video')return moviesEntryArea(hasSavedServer,supportsAddons,destination);
  if (preference !== 'auto' && isStartupArea(preference) && (preference !== 'read' || hasReadSection)) return preference;
  if(preference==='auto'&&destination){
    if(supportsAddons&&(destination==='home'||destination==='anime'))return 'watch';
    if(destination==='server'&&hasSavedServer)return 'video';
  }
  return hasSavedServer && !hasReadSection ? 'video' : 'welcome';
}

/** Prefer an explicitly chosen streaming workspace, without discarding saved servers. */
export function moviesEntryArea(hasSavedServer:boolean,supportsAddons:boolean,destination?:StreamingDestination):'video'|'watch' {
  if(kaiEdition || !supportsAddons)return 'video';
  if(destination==='home'||destination==='anime')return 'watch';
  return hasSavedServer?'video':'watch';
}

/** Music is intentionally exclusive with the native video environment. */
export function allowsMusicPlayback(area: DesktopArea, watchPlaying = false): boolean {
  return area !== 'video' && !(area === 'watch' && watchPlaying);
}
