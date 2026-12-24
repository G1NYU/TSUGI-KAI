import { t } from '@lingui/core/macro';
import type { FloatingAction } from '@/lib/music/floating-player';
import type { DlnaStatus } from './music-dlna';
import type { HostEvent } from '@/lib/downloads/types';
import type { LicenseList } from '@/lib/licenses';
import type { TimeRange } from '@/lib/playback/playhead';
import type { Span } from '@/lib/subtitles/align';
import { createLive, useLive } from '@/lib/live-value';

/** A track as the app's player lists it; `url` is where an added one came from. */
export interface AppTrack {
  id: string;
  type: 'audio' | 'subtitle';
  title?: string;
  language?: string;
  codec?: string;
  default: boolean;
  forced: boolean;
  hearingImpaired: boolean;
  visualImpaired: boolean;
  external: boolean;
  url?: string;
}

/** What draws the video in the Mac app. */
export type VideoOutput = 'mpv' | 'system' | 'compatibility';

/** `external` marks what the player in its own window sends. */
export type ShellMessage =
  | { type: 'read-result'; request: string; data: unknown; error: string | null }
  | { type: 'backup-result'; request: string; data: unknown; error: string | null }
  | { type: 'tsugi-release-result'; request: string; data: unknown; error: string | null }
  | { type: 'tsugi-update-progress'; request: string; bytesDownloaded: number; totalBytes: number; speed: number; phase: 'downloading' | 'verifying-hash' }
  | { type: 'tsugi-update-result'; request: string; data: unknown; error: string | null }
  | { type: 'subtitle-font-result'; request: string; data: unknown; error: string | null }
  | { type: 'reader-pocket-result'; request: string; data: unknown; error: string | null }
  | { type: 'torbox-result'; request: string; data: unknown; error: string | null }
  | { type: 'stremio-result'; request: string; data: unknown; error: string | null }
  | { type: 'refract-status-changed'; profileId: number; data: unknown; error: string | null }
  | { type: 'music-brainz-catalogue-result'; request: string; data: unknown; error: string | null }
  | { type: 'music-brainz-album-result'; request: string; data: unknown; error: string | null }
  | { type: 'music-network-result'; request: string; data: unknown; error: string | null }
  | { type: 'music-dlna-result'; request: string; data: DlnaStatus | null; error: string | null }
  | { type: 'deezer-metadata-result'; request: string; data: unknown; error: string | null }
  | { type: 'soundcloud-search-result'; request: string; tracks: unknown[]; complete: boolean; error: string | null }
  | {
      type: 'youtube-resolved';
      request: string;
      url: string | null;
      originalLanguage?: string;
    }
  | { type: 'music-audio-gapless-transition'; request: string; epoch: number }
  | { type: 'music-audio-crossfade-ready'; request: string; url: string; seconds: number; epoch: number }
  | { type: 'music-audio-meter'; request: string; level: number }
  | { type: 'music-audio-format'; request: string; codec: string | null; sampleRate: number | null; bitrate: number | null; channels: number | null }
  | { type: 'music-browser-meter'; request: string; level: number | null }
  | { type: 'music-audio-dsp'; request: string; error: string | null }
  | { type: 'music-audio-outputs'; request: string; devices: { id: string; label: string }[]; error: string | null }
  | {
      type: 'music-audio-state';
      request: string;
      status: 'loading' | 'playing' | 'paused' | 'ended' | 'stopped' | 'output-unavailable' | 'error';
      position: number;
      duration: number;
      error: string | null;
    }
  | {
      type: 'youtube-music-result';
      request: string;
      data: unknown;
      error: string | null;
    }
  | {
      type: 'player-state';
      positionMs?: number;
      durationMs?: number;
      buffered?: TimeRange[];
      paused?: boolean;
      buffering?: boolean;
      seeking?: boolean;
      idle?: boolean;
      volume?: number;
      maxVolume?: number;
      muted?: boolean;
      speed?: number;
      audio?: string | null;
      subtitle?: string | null;
      fullscreen?: boolean;
      passthrough?: boolean;
      external?: boolean;
    }
  | { type: 'player-tracks'; tracks: AppTrack[]; external?: boolean }
  /** When lines of the file's subtitle asked for with `player-subtitle-lines` show. */
  | { type: 'player-subtitle-lines'; track: string; lines: Span[] }
  /** Answers `player-subtitle-index`: each of the file's own subtitles' lines by track, or null without an index. */
  | { type: 'player-subtitle-index'; tracks: Record<string, Span[]> | null }
  /** Where the app serves the JPEG of a keyframe asked for with `player-thumbnail`; without `src` the file has none. */
  | {
      type: 'player-thumbnail';
      url: string;
      positionMs?: number;
      src: string | null;
    }
  | {
      type: 'player-chapters';
      chapters: { title?: string; startMs: number }[];
      external?: boolean;
    }
  | {
      type: 'player-event';
      name: 'start' | 'loaded' | 'restart';
      external?: boolean;
    }
  | {
      type: 'player-ended';
      reason: string;
      error: string | null;
      /** The HTTP status a failed load answered with. */
      status?: number;
      cause?: string;
      external?: boolean;
    }
  | {
      type: 'external-players';
      players: { id: string; path: string | null }[];
    }
  | { type: 'external-ended'; error: string | null }
  /** mpv's outputs on the desktop, as its `audio-device-list`. */
  | {
      type: 'audio-devices';
      devices: { name: string; description: string }[] | null;
    }
  | { type: 'fullscreen'; value: boolean }
  | { type: 'pip'; value: boolean }
  | { type: 'music-floating'; value: boolean }
  | { type: 'music-floating-command'; epoch: number; command: FloatingAction }
  | { type: 'music-desktop-preferences'; preferences: MusicDesktopPreferences; hardwareAccelerationActive: boolean;
      error: 'invalid-shortcuts' | 'shortcut-conflict' | 'tray-unavailable' | 'write-failed' | null }
  /** A tap on the small video, a drag of it starting, where it is as it drags, or where it let go, in the page's pixels. */
  | { type: 'player-frame'; event: 'tap' | 'grabbed' }
  | { type: 'player-frame'; event: 'moving' | 'moved'; x: number; y: number }
  | { type: 'back' }
  /** A system back swipe under way; `back` follows if it lands. */
  | { type: 'back-gesture'; event: 'start'; fromRight: boolean }
  | { type: 'back-gesture'; event: 'move'; progress: number }
  | { type: 'back-gesture'; event: 'cancel' }
  /** The engine the Android app plays with now. */
  | { type: 'player-engine'; name: string }
  | { type: 'mpv-config'; text: string }
  | { type: 'mpv-shaders'; names: string[] }
  | {
      type: 'player-stats';
      stats: Record<string, unknown>;
      /** The app's own process, which decoders and the page run outside. */
      cpuMs: number;
      atMs: number;
    }
  | { type: 'levels'; volume: number; brightness: number }
  | { type: 'window-state'; maximized: boolean }
  | {
      type: 'app-info';
      app: string;
      platform: string;
      mpv: string | null;
      ffmpeg: string | null;
      /** The Android app's player and its version. */
      player?: string;
      /** Whether the app can re-encode sound to Dolby Digital. */
      ac3Encoder?: boolean;
      /** Whether the graphics card can upscale video itself. */
      superResolution?: boolean;
    }
  | {
      type: 'video-output';
      /** Empty where the app has no choice. */
      outputs: VideoOutput[];
      running: VideoOutput;
      chosen: VideoOutput;
    }
  | { type: 'diagnostics'; text: string }
  /** What the app ships besides the page, in the shape of the page's own list. */
  | ({ type: 'licenses' } & LicenseList)
  /** Empty when the last run ended normally or was already shown. */
  | {
      type: 'crash-report';
      at?: number;
      summary?: string;
      details?: string;
      page?: boolean;
    }
  | {
      type: 'update-state';
      state: 'checking' | 'downloading' | 'ready' | 'current' | 'error' | 'off';
      channel: 'stable' | 'nightly' | null;
      version: string | null;
      error: string | null;
    }
  | {
      type: 'discord-status';
      state: 'disabled' | 'private' | 'needs-setup' | 'idle' | 'connected' | 'not-found' | 'failed' | 'refused';
      message: string | null;
    }
  | {
      type: 'discord-account';
      state: 'unavailable' | 'unlinked' | 'pending' | 'linked' | 'working' | 'error';
      account: { username: string; displayName: string | null } | null;
      error: string | null;
    }
  | { type: 'link'; url: string }
  | { type: 'music-opened-file'; token: string; name: string }
  | { type: 'music-original-unavailable' }
  | { type: 'voice-hearing'; level?: number; text: string | null }
  | {
      type: 'voice-result';
      text: string | null;
      error?: 'no-speech' | 'failed';
    }
  | { type: 'gamepad'; input: string; down: boolean }
  | { type: 'media-key'; key: MediaKey }
  | { type: 'error'; message: string }
  | {
      type: 'download-state';
      folder: string;
      vault_rate_mib?: number;
      aria2_available?: boolean;
      persistence_error?: 'read' | 'write';
      jobs: Extract<HostEvent, { type: 'state' }>['jobs'];
    }
  | {
      type: 'vault-retry-result';
      request: string;
      outcome: 'resume' | 'fresh' | 'queued' | 'changed' | 'unavailable' | 'missing-destination' | 'unsafe-destination' | 'existing-file' | 'unverified-partial';
      destination: string | null;
      review: string | null;
      bytes: number;
    }
  | { type: 'vault-video-opened'; request: string; accepted: boolean }
  | { type: 'github-progress-export-result'; request: string; file: string | null; error: string | null }
  | { type: 'open-community-result'; request: string; opened: boolean }
  | { type: 'media-planner-result'; request: string; data: unknown; error: string | null }
  | { type: 'vault-prioritize-result'; request: string; outcome: 'prioritized' | 'changed' | 'unavailable' }
  | {
      type: 'download-progress';
      id: string;
      bytes: number;
      total: number | null;
      speed: number;
    };

/** A press on the system's media controls; positions and offsets are milliseconds. */
export type MediaKey =
  | { action: 'play' | 'pause' | 'toggle' | 'stop' | 'next' | 'previous' }
  | { action: 'seek'; position: number }
  | { action: 'skip'; offset: number };

/** The AIOStreams apps' bridge to their player and system, on the desktop and Android. */
interface ShellBridge {
  protocol: number;
  version: string;
  /** `windows`, `macos`, `linux` or `android`. */
  platform: string;
  /** The Android app on a TV. */
  tv?: boolean;
  /** The Android app on a device with a speech recogniser. */
  voice?: boolean;
  /** The app can play in picture-in-picture: the Android app where the device has it, and the Windows app. */
  pip?: boolean;
  /** The app can draw its video small over the page, with `player-frame`. */
  miniPlayer?: boolean;
  musicFloating?: boolean;
  musicFloatingCatalogue?: boolean;
  musicBrainzAlbum?: boolean;
  mediaPlanner?: boolean;
  traktTracking?: boolean;
  traktHype?: boolean;
  communityMediaThreads?: boolean;
  communityThreads?: readonly string[];
  musicBrainzCatalogue?: boolean;
  musicBrainzCredits?: boolean;
  musicBrainzEditions?: boolean;
  musicBrainzAppearances?: boolean;
  musicTaskbar?: boolean;
  musicDesktopPreferences?: boolean;
  musicDlna?: boolean;
  browserAudioMeter?: boolean;
  youtubeMusic?: boolean;
  youtubeMusicQuality?: boolean;
  deezerMetadata?: boolean;
  vaultYouTubePlaylists?: boolean;
  vaultVideo?: boolean;
  youtubeMusicMoods?: boolean;
  youtubeMusicPaging?: boolean;
  youtubeMusicDiscography?: boolean;
  youtubeMusicArtistRadio?: boolean;
  youtubeMusicAlbumRadio?: boolean;
  youtubeMusicLyrics?: boolean;
  storyCatalogue?: boolean;
  amvCatalogue?: boolean;
  soundcloudMusic?: boolean;
  musicNetwork?: boolean;
  nativeMusicAudio?: boolean;
  nativeMusicOutputs?: boolean;
  nativeMusicGapless?: boolean;
  nativeMusicCrossfade?: boolean;
  torbox?: boolean;
  /** Session-only direct addon registry in the trusted bundled Windows app. */
  stremioAddons?: boolean;
  simkl?: boolean;
  reading?: boolean;
  readingWebview?: boolean;
  readingSetup?: boolean;
  novelSources?: boolean;
  backupStore?: boolean;
  tsugiReleaseCheck?: boolean;
  tsugiReleaseInstall?: boolean;
  tsugiInstalledVersion?: string | null;
  tsugiInstalledCommit?: string | null;
  subtitleFontFiles?: boolean;
  readerPocket?: boolean;
  /** The app sends a controller's buttons as `gamepad` messages. */
  gamepadButtons?: boolean;
  /** The system's 12- or 24-hour clock, where the app can tell. */
  hours24?: boolean;
  /** The device's name. */
  device: string;
  /** The app's own id for this device, where it keeps one. */
  deviceId?: string;
  send(message: { type: string; [key: string]: unknown }): void;
  subscribe(listener: (message: ShellMessage) => void): () => void;
}

declare global {
  interface Window {
    aiostreamsApp?: ShellBridge;
  }
}

export function appBridge(): ShellBridge | undefined {
  return window.aiostreamsApp;
}

/** A line for the app's log, which its problem reports show; the console's in a browser. */
export function appLog(level: 'info' | 'warn', message: string): void {
  const bridge = appBridge();
  if (bridge) bridge.send({ type: 'log', level, message });
  else console[level](message);
}

export type ShellAnswer<T extends ShellMessage['type']> = Extract<
  ShellMessage,
  { type: T }
>;

/** Sends `message` and resolves with the first `answer` it gets. */
export function ask<T extends ShellMessage['type']>(
  message: { type: string; [key: string]: unknown },
  answer: T,
  opts: {
    timeoutMs?: number;
    matches?: (m: ShellAnswer<T>) => boolean;
    /** Fails on the next `error` the app sends, which only some requests answer with. */
    errors?: boolean;
  } = {}
): Promise<ShellAnswer<T>> {
  const bridge = appBridge();
  if (!bridge) return Promise.reject(new Error('Only the apps answer this'));
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      stop();
    };
    const timer =
      opts.timeoutMs === undefined
        ? undefined
        : setTimeout(() => {
            done();
            reject(new Error(t`The app did not answer`));
          }, opts.timeoutMs);
    const stop = bridge.subscribe((m) => {
      if (m.type === 'error' && opts.errors) {
        done();
        reject(new Error(m.message));
      } else if (m.type === answer && (opts.matches?.(m as never) ?? true)) {
        done();
        resolve(m as ShellAnswer<T>);
      }
    });
    bridge.send(message);
  });
}

/** The last `type` message the app sent, for a page that opens after it came. */
export function bridgeStore<T extends ShellMessage['type']>(type: T) {
  const last = createLive<ShellAnswer<T> | null>(null);
  appBridge()?.subscribe((m) => {
    if (m.type === type) last.set(m as ShellAnswer<T>);
  });
  return { get: last.get, use: () => useLive(last) };
}


/** App-local Windows preferences. Global Ctrl+Alt chords are off unless explicitly assigned. */
export type MusicDesktopPreferences = {
  closeToTray: boolean;
  minimizeToTray: boolean;
  preventSleep: boolean;
  hardwareAcceleration: boolean;
  previousKey: string | null;
  playPauseKey: string | null;
  nextKey: string | null;
};
