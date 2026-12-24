import type { SeekTheme, TransportTheme, FrostedChoice } from './player-visuals';
import { PLAYER_PALETTES, type PlayerPalette } from './player-theme';

export type FloatingAction = { action: 'toggle' | 'next' | 'previous' | 'shuffle' | 'repeat' }
  | { action: 'seek' | 'volume'; value: number }
  | { action: 'open-artist' | 'open-album' };
export type FloatingSnapshot = {
  epoch: number; available: boolean; title: string; artist: string; artwork: string | null;
  catalogueArtist?: string; catalogueAlbum?: string; sourceLabel?: string; seekTheme?: SeekTheme; seekColor?: string;
  surfaceTheme?: FrostedChoice; volumeTheme?: FrostedChoice; transportTheme?: TransportTheme; transportAccent?: string;
  paused: boolean; loading: boolean; duration: number; position: number; volume: number;
  shuffle: boolean; repeat: 'off' | 'all' | 'one'; palette: Omit<PlayerPalette, 'border'>;
};
export type FloatingUpdate = { snapshot: FloatingSnapshot | null; pinned: boolean };
export type FloatingRequest = { type: 'ready' | 'close' | 'drag' | 'minimize' }
  | { type: 'resize'; edge: 'n' | 'ne' | 'nw' } | { type: 'pin'; value: boolean }
  | { type: 'control'; epoch: number; command: FloatingAction };

declare global {
  interface Window {
    __tsugiFloatingMusic?: {
      send(message: FloatingRequest): void;
      subscribe(listener: (message: FloatingUpdate) => void): () => void;
    };
  }
}

export function floatingBridge() { return window.__tsugiFloatingMusic; }

const ART_HOSTS = new Set(['i.ytimg.com', 'yt3.ggpht.com', 'lh3.googleusercontent.com',
  'lh4.googleusercontent.com', 'lh5.googleusercontent.com', 'lh6.googleusercontent.com',
  'i1.sndcdn.com', 'i2.sndcdn.com', 'i3.sndcdn.com', 'i4.sndcdn.com']);

/** Private addon URLs, filesystem paths, query tokens and arbitrary remote hosts stay in the main window. */
export function floatingArtwork(value?: string): string | null {
  if (!value || value.length > 2048) return null;
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.search &&
      !url.hash && !url.port && ART_HOSTS.has(url.hostname) ? url.href : null;
  } catch { return null; }
}

function hex(value: string, fallback: string): string {
  if (/^#[0-9a-f]{6}$/i.test(value)) return value;
  const rgb = value.match(/^rgb\(\s*(\d{1,3}),\s*(\d{1,3}),\s*(\d{1,3})\s*\)$/i);
  if (!rgb) return fallback;
  const channels = rgb.slice(1).map(Number);
  return channels.every(v => v <= 255) ? '#' + channels.map(v => v.toString(16).padStart(2, '0')).join('') : fallback;
}

export function floatingPalette(palette: PlayerPalette): FloatingSnapshot['palette'] {
  const base = PLAYER_PALETTES.sumi;
  return { foreground: hex(palette.foreground, base.foreground), surface: hex(palette.surface, base.surface),
    canvas: hex(palette.canvas, base.canvas), panel: hex(palette.panel, base.panel),
    accent: hex(palette.accent, base.accent), accentText: hex(palette.accentText, base.accentText),
    muted: hex(palette.muted, base.muted) };
}

export function finiteRange(value: number, max: number): number {
  return Number.isFinite(value) ? Math.min(max, Math.max(0, value)) : 0;
}

export function floatingCommandAllowed(epoch: number, command: FloatingAction, snapshot: FloatingSnapshot): boolean {
  if (epoch !== snapshot.epoch || !snapshot.available || snapshot.loading) return false;
  switch (command.action) {
    case 'seek': return Number.isFinite(command.value) && command.value >= 0 && command.value <= snapshot.duration;
    case 'volume': return Number.isFinite(command.value) && command.value >= 0 && command.value <= 1;
    case 'open-artist': return !!snapshot.catalogueArtist;
    case 'open-album': return !!snapshot.catalogueAlbum;
    case 'toggle': case 'next': case 'previous': case 'shuffle': case 'repeat': return true;
    default: return false;
  }
}
