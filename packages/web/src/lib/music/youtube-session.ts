import type { YouTubeMusicRequest } from './youtube-music';

export type YouTubeSessionMode = 'anonymous' | 'firefox';
export type YouTubeSessionAction = YouTubeSessionMode | 'status';
export type VaultYouTubeSessionMode = YouTubeSessionMode | 'follow';
export type VaultYouTubeSession = { mode: VaultYouTubeSessionMode; effective: YouTubeSessionMode };

/** Separate Vault consent. Only one enumerated choice is sent or returned. */
export async function vaultYouTubeSession(
  request: YouTubeMusicRequest, action: VaultYouTubeSessionMode | 'status', signal?: AbortSignal,
): Promise<VaultYouTubeSession> {
  if (!['status', 'follow', 'anonymous', 'firefox'].includes(action)) throw new Error('Invalid Vault YouTube session choice.');
  const result = await request('vault-auth', action, signal);
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('YouTube download session controls are unavailable in this build.');
  const { mode, effective } = result as Record<string, unknown>;
  if (!(mode === 'follow' || mode === 'anonymous' || mode === 'firefox') ||
      !(effective === 'anonymous' || effective === 'firefox') ||
      (mode !== 'follow' && mode !== effective)) throw new Error('YouTube download session controls are unavailable in this build.');
  return { mode, effective };
}

/** Only a native mode name crosses the bridge. Cookie values and profile paths
 * never enter React state, localStorage, diagnostics, or portable backups. */
export async function youtubeSession(
  request: YouTubeMusicRequest,
  action: YouTubeSessionAction,
  signal?: AbortSignal,
): Promise<YouTubeSessionMode> {
  if (!['status', 'anonymous', 'firefox'].includes(action)) throw new Error('Invalid YouTube session choice.');
  const result = await request('session', action, signal);
  if (!result || typeof result !== 'object' || Array.isArray(result)) throw new Error('YouTube session controls are unavailable in this build.');
  const mode = (result as Record<string, unknown>).mode;
  if (mode !== 'anonymous' && mode !== 'firefox') throw new Error('YouTube session controls are unavailable in this build.');
  return mode;
}


export type RecentAudioAction = 'status' | 'enable' | 'disable' | 'clear';

/** Session-only native setting; no provider data or media bytes cross the bridge. */
export async function recentAudioCache(request: YouTubeMusicRequest, action: RecentAudioAction, signal?: AbortSignal): Promise<boolean> {
  if (!['status', 'enable', 'disable', 'clear'].includes(action)) throw new Error('Invalid recent audio cache choice.');
  const result = await request('cache', action, signal);
  if (!result || typeof result !== 'object' || Array.isArray(result) || typeof (result as Record<string, unknown>).enabled !== 'boolean') {
    throw new Error('Recent audio cache controls are unavailable in this build.');
  }
  return (result as {enabled: boolean}).enabled;
}

export type YouTubeQuality = 'best' | 'balanced';

export async function youtubeQuality(request:YouTubeMusicRequest, action:YouTubeQuality|'status', signal?:AbortSignal):Promise<YouTubeQuality> {
  const result=await request('quality',action,signal);
  const choice=result&&typeof result==='object'?(result as {quality?:unknown}).quality:undefined;
  if(choice!=='best'&&choice!=='balanced')throw new Error('YouTube audio quality is unavailable in this build.');
  return choice;
}
