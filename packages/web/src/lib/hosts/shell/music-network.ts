import { t } from '@lingui/core/macro';
import { appBridge } from './bridge';
import type { EclipseTrack } from '../../music/eclipse';
import type { WebDavAction } from './music-webdav';

export const MUSIC_NETWORK_SOURCE_ID = 'subsonic-network';
export const WEBDAV_MUSIC_SOURCE_ID = 'webdav-network';
export function isNetworkMusicSource(id: string): boolean { return id === MUSIC_NETWORK_SOURCE_ID || id === WEBDAV_MUSIC_SOURCE_ID; }
type NetworkAction = { kind: 'status' | 'disconnect' } | { kind: 'connect'; url: string; apiKey: string } |
  { kind: 'search'; query: string } | { kind: 'prepare'; id: string };

export function supportsMusicNetwork(): boolean {
  const bridge = typeof window !== 'undefined' ? appBridge() : undefined;
  return bridge?.platform === 'windows' && bridge.musicNetwork === true && bridge.nativeMusicAudio === true;
}

let sequence = 0;
export function requestNetworkMusic(profileId: number, action: NetworkAction | WebDavAction, signal?: AbortSignal): Promise<unknown> {
  const bridge = typeof window !== 'undefined' ? appBridge() : undefined;
  if (!bridge || !supportsMusicNetwork()) return Promise.reject(new Error(t`Network music is unavailable in this build.`));
  if (signal?.aborted) return Promise.reject(signal.reason);
  const request = 'music-network-' + ++sequence;
  return new Promise((resolve, reject) => {
    let unsubscribe = () => {};
    const finish = (error?: unknown, data?: unknown) => {
      clearTimeout(timer);
      unsubscribe();
      signal?.removeEventListener('abort', abort);
      if (error !== undefined) reject(error);
      else resolve(data);
    };
    const abort = () => finish(signal?.reason);
    const timer = setTimeout(() => finish(new Error(t`The music server did not respond.`)), 12_000);
    unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'music-network-result' || message.request !== request) return;
      finish(message.error ? new Error(message.error) : undefined, message.data);
    });
    signal?.addEventListener('abort', abort, { once: true });
    try { bridge.send({ type: 'music-network', profileId, request, action }); }
    catch { finish(new Error(t`Could not reach the network music service.`)); }
  });
}

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

export async function musicNetworkStatus(profileId: number, signal?: AbortSignal): Promise<boolean> {
  return object(await requestNetworkMusic(profileId, { kind: 'status' }, signal)).connected === true;
}

export async function connectMusicNetwork(profileId: number, url: string, apiKey: string): Promise<void> {
  await requestNetworkMusic(profileId, { kind: 'connect', url, apiKey });
}

export async function disconnectMusicNetwork(profileId: number): Promise<void> {
  await requestNetworkMusic(profileId, { kind: 'disconnect' });
}

export async function searchMusicNetwork(profileId: number, query: string, signal?: AbortSignal): Promise<EclipseTrack[]> {
  const { tracks } = object(await requestNetworkMusic(profileId, { kind: 'search', query }, signal));
  if (!Array.isArray(tracks)) throw new Error(t`The music server sent an invalid track list.`);
  const seen = new Set<string>();
  const out: EclipseTrack[] = [];
  for (const raw of tracks.slice(0, 60)) {
    const { id, title, artist, album, duration } = object(raw);
    if (typeof id !== 'string' || typeof title !== 'string' || !id || !title || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, title, artist: typeof artist === 'string' ? artist : t`Unknown artist`,
      ...(typeof album === 'string' && album ? { album } : {}),
      ...(typeof duration === 'number' && duration > 0 && duration <= 86_400 ? { duration } : {}) });
  }
  return out;
}

export async function prepareMusicNetworkTrack(profileId: number, id: string, signal?: AbortSignal, kind: 'prepare' | 'webdav-prepare' = 'prepare'): Promise<{ url: string }> {
  const { url } = object(await requestNetworkMusic(profileId, { kind, id }, signal));
  if (typeof url !== 'string' || !/^tsugi-network:\/\/[0-9a-f]{32}$/.test(url))
    throw new Error(t`Could not prepare network playback.`);
  return { url };
}
