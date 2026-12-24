import { t } from '@lingui/core/macro';
import { requestNetworkMusic } from './music-network';

export type WebDavAction = { kind: 'webdav-status' | 'webdav-disconnect' } |
  { kind: 'webdav-connect'; url: string; username: string; password: string } |
  { kind: 'webdav-browse'; folder: string | null } | { kind: 'webdav-prepare'; id: string };
export type WebDavEntry = { id: string; name: string; folder: boolean };
export type WebDavListing = { entries: WebDavEntry[]; truncated: boolean };

function object(value: unknown): Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : {};
}

function listing(value: unknown): WebDavListing {
  const { entries, truncated } = object(value);
  if (!Array.isArray(entries) || typeof truncated !== 'boolean') throw new Error(t`The server sent an invalid WebDAV listing.`);
  const seen = new Set<string>();
  const result = entries.slice(0, 500).flatMap(row => {
    const { id, name, folder } = object(row);
    if (typeof id !== 'string' || !/^\d{1,20}$/.test(id) || seen.has(id)
      || typeof name !== 'string' || !name || name.length > 255 || typeof folder !== 'boolean') return [];
    seen.add(id);
    return [{ id, name, folder }];
  });
  return { entries: result, truncated };
}

export async function webDavMusicStatus(profileId: number, signal?: AbortSignal): Promise<boolean> {
  const { connected } = object(await requestNetworkMusic(profileId, { kind: 'webdav-status' }, signal));
  return connected === true;
}

export async function connectWebDavMusic(profileId: number, url: string, username: string, password: string): Promise<WebDavListing> {
  return listing(await requestNetworkMusic(profileId, { kind: 'webdav-connect', url, username, password }));
}

export async function browseWebDavMusic(profileId: number, folder: string | null, signal?: AbortSignal): Promise<WebDavListing> {
  return listing(await requestNetworkMusic(profileId, { kind: 'webdav-browse', folder }, signal));
}

export async function disconnectWebDavMusic(profileId: number): Promise<void> {
  await requestNetworkMusic(profileId, { kind: 'webdav-disconnect' });
}
