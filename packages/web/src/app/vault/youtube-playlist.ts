import type { YouTubeMusicRequest } from '@/lib/music/youtube-music';
import { youtubeVaultTrack, vaultYouTubeHost } from './native-job';

const YOUTUBE_ID = /^[A-Za-z0-9_-]{11}$/;
const PLAYLIST_ID = /^(?:PL|OLAK5uy_|UU|FL)[A-Za-z0-9_-]+$/;
const validPlaylistId = (id: string) => id.length >= 12 && id.length <= 100 && PLAYLIST_ID.test(id);
export const VAULT_PLAYLIST_PAGE_SIZE = 100;
export const VAULT_PLAYLIST_LIMIT = 1000;

type PlaylistLink = {id:string; hasTrack:boolean};

/** A watch link copied from a playlist still represents its single video by default. */
export function vaultPlaylistLink(input: string): PlaylistLink | null {
  try {
    const url = new URL(input.trim());
    if (!vaultYouTubeHost(url) || url.hostname.endsWith('youtube-nocookie.com')) return null;
    const ids = url.searchParams.getAll('list');
    if (ids.length !== 1 || !validPlaylistId(ids[0])) return null;
    if (isPlaylistPath(url) && !url.searchParams.has('v')) return {id:ids[0],hasTrack:false};
    youtubeVaultTrack(input);
    return {id:ids[0],hasTrack:true};
  } catch { return null; }
}

function isPlaylistPath(url: URL) {
  return url.hostname !== 'youtu.be' && /^\/playlist\/?$/.test(url.pathname);
}

/** Identify playlist-only URLs even when the playlist ID is malformed or an unsupported Mix. */
export function isVaultPlaylistOnly(input: string) {
  try { const url = new URL(input.trim()); return vaultYouTubeHost(url) && isPlaylistPath(url); }
  catch { return false; }
}

export type VaultPlaylistTrack = {id:string; title:string; position:number; seconds?:number};
export type VaultPlaylistPage = {title:string|null; tracks:VaultPlaylistTrack[]; skipped:number; more:boolean; limited:boolean};

const record = (value: unknown) =>
  value !== null && typeof value === 'object' && !Array.isArray(value) ? value as Record<string,unknown> : null;

const safeLabel = (label: unknown): label is string =>
  typeof label === 'string' && label.trim().length > 0 && label.length <= 360 &&
  !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(label); // eslint-disable-line no-control-regex

export async function readVaultPlaylist(request: YouTubeMusicRequest, id: string, page: number, signal: AbortSignal): Promise<VaultPlaylistPage> {
  const end = page * VAULT_PLAYLIST_PAGE_SIZE;
  const start = end - VAULT_PLAYLIST_PAGE_SIZE;
  if (!validPlaylistId(id) || !Number.isInteger(page) || start < 0 || end > VAULT_PLAYLIST_LIMIT) throw Error('playlist-target');
  const data = record(await request('vpl-load', [page,id].join(':'), signal));
  if (!data || data.id !== id || data.page !== page || !(data.title === null || safeLabel(data.title))
      || !Array.isArray(data.tracks) || data.tracks.length > VAULT_PLAYLIST_PAGE_SIZE
      || typeof data.skipped !== 'number' || !Number.isInteger(data.skipped) || data.skipped < 0
      || data.skipped + data.tracks.length > VAULT_PLAYLIST_PAGE_SIZE
      || typeof data.more !== 'boolean' || typeof data.limited !== 'boolean'
      || (data.more && end === VAULT_PLAYLIST_LIMIT) || (data.limited && end !== VAULT_PLAYLIST_LIMIT)) throw Error('playlist-response');
  const seen = new Set<string>();
  let last = start;
  const tracks = data.tracks.map((value: unknown): VaultPlaylistTrack => {
    const row = record(value);
    if (!row || typeof row.id !== 'string' || !YOUTUBE_ID.test(row.id) || seen.has(row.id)
      || !safeLabel(row.title) || typeof row.position !== 'number' || !Number.isInteger(row.position)
      || row.position <= last || row.position > end) throw Error('playlist-row');
    last = row.position;
    seen.add(row.id);
    const seconds = row.seconds;
    return {id:row.id,title:row.title,position:row.position,
      seconds:typeof seconds==='number' && Number.isInteger(seconds) && seconds>0 && seconds<=604800 ? seconds : undefined};
  });
  return {title:data.title,tracks,skipped:data.skipped,more:data.more,limited:data.limited};
}
