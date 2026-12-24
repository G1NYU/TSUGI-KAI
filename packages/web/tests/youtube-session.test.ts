import { describe, expect, it, vi } from 'vitest';
import { recentAudioCache, vaultYouTubeSession, youtubeSession } from '../src/lib/music/youtube-session';
import { nextNativeYouTubeTarget, shouldPrefetchNativeTrack, type YouTubeMusicRequest } from '../src/lib/music/youtube-music';

describe('explicit native YouTube session', () => {
  it('only checks state until an explicit native mode is requested', async () => {
    const request = vi.fn<YouTubeMusicRequest>(async (_operation, value) => ({ mode: value === 'firefox' ? 'firefox' : 'anonymous' }));
    const controller = new AbortController();
    await expect(youtubeSession(request, 'status', controller.signal)).resolves.toBe('anonymous');
    expect(request).toHaveBeenCalledExactlyOnceWith('session', 'status', controller.signal);
    await expect(youtubeSession(request, 'firefox')).resolves.toBe('firefox');
    await expect(youtubeSession(request, 'anonymous')).resolves.toBe('anonymous');
    expect(request.mock.calls.map(call => call[1])).toEqual(['status', 'firefox', 'anonymous']);
  });

  it('rejects unrecognized modes and malformed native replies', async () => {
    const request = vi.fn(async () => ({ mode: 'anonymous' }));
    await expect(youtubeSession(request, 'firefox:profile' as 'firefox')).rejects.toThrow('Invalid YouTube');
    expect(request).not.toHaveBeenCalled();
    for (const reply of [null, 'firefox', [], {}, { mode: 'chrome' }, { mode: 1 }]) {
      await expect(youtubeSession(async () => reply, 'status')).rejects.toThrow('unavailable');
    }
  });

  it('does not claim authentication or retain fields beyond the mode', async () => {
    const reply = { mode: 'firefox', cookie: 'SYNTHETIC_PRIVATE', profile: 'SYNTHETIC_PRIVATE', authenticated: true };
    expect(await youtubeSession(async () => reply, 'firefox')).toBe('firefox');
    const failure = new Error('Native request failed');
    await expect(youtubeSession(async () => { throw failure; }, 'firefox')).rejects.toBe(failure);
  });
});

describe('native recent audio opt-in', () => {
  it('uses only explicit choices and accepts only a boolean native status', async () => {
    const request = vi.fn<YouTubeMusicRequest>(async (_operation, value) => ({ enabled: value === 'enable', private: 'synthetic' }));
    expect(await recentAudioCache(request, 'status')).toBe(false);
    expect(await recentAudioCache(request, 'enable')).toBe(true);
    expect(await recentAudioCache(request, 'disable')).toBe(false);
    expect(request.mock.calls.map(call => call.slice(0, 2))).toEqual([['cache', 'status'], ['cache', 'enable'], ['cache', 'disable']]);
    await expect(recentAudioCache(request, 'disk' as 'enable')).rejects.toThrow('Invalid');
    expect(request).toHaveBeenCalledTimes(3);
    for (const reply of [null, [], {}, { enabled: 'true' }, { enabled: 1 }]) {
      await expect(recentAudioCache(async () => reply, 'status')).rejects.toThrow('unavailable');
    }
  });
});

describe('Vault-only YouTube session bridge', () => {
  it('uses the dedicated operation and projects only named modes', async () => {
    const request = vi.fn<YouTubeMusicRequest>(async (_op, action) => ({
      mode: action === 'status' ? 'follow' : action, effective: action === 'status' ? 'anonymous' : action,
      profile: 'fixture-private', cookie: 'fixture-private',
    }));
    await expect(vaultYouTubeSession(request, 'status')).resolves.toEqual({mode:'follow',effective:'anonymous'});
    await expect(vaultYouTubeSession(request, 'firefox')).resolves.toEqual({mode:'firefox',effective:'firefox'});
    expect(request.mock.calls.map(call=>call.slice(0,2))).toEqual([['vault-auth','status'],['vault-auth','firefox']]);
    await expect(vaultYouTubeSession(request, 'firefox:/private' as 'firefox')).rejects.toThrow('Invalid');
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('does not trust an unsupported or inconsistent native response', async () => {
    for (const result of [{mode:'follow'}, {mode:'chrome',effective:'firefox'}, {mode:'anonymous',effective:'firefox'}, null, []]) {
      await expect(vaultYouTubeSession(async()=>result,'status')).rejects.toThrow('unavailable');
    }
    await expect(vaultYouTubeSession(async()=>({mode:'follow',effective:'firefox'}),'status'))
      .resolves.toEqual({mode:'follow',effective:'firefox'});
  });
});

describe('native YouTube prefetch timing', () => {
  it('prepares ordinary songs early, not before actual playback or outside the native TTL', () => {
    expect(shouldPrefetchNativeTrack(2, 180)).toBe(true);
    expect(shouldPrefetchNativeTrack(119.9, 180)).toBe(true);
    expect(shouldPrefetchNativeTrack(59.9, 600)).toBe(false);
    expect(shouldPrefetchNativeTrack(60, 600)).toBe(true);
    expect(shouldPrefetchNativeTrack(120, 180)).toBe(true);
    expect(shouldPrefetchNativeTrack(179, 180)).toBe(true);
    expect(shouldPrefetchNativeTrack(2, 45)).toBe(true);
    expect(shouldPrefetchNativeTrack(160, 180, true)).toBe(false);
    expect(shouldPrefetchNativeTrack(160, 0)).toBe(false);
    for (const [position, duration] of [[0, 10], [1, 10], [181, 180], [20, 0], [-1, 180], [NaN, 180], [20, Infinity]]) {
      expect(shouldPrefetchNativeTrack(position, duration)).toBe(false);
    }
  });

  it('only prepares a deterministic different target, including repeat-all wrap', () => {
    const queue = [{ id: 'abcdefghijk' }, { id: 'abcdefghijl' }];
    expect(nextNativeYouTubeTarget(queue, 0, false, 'off')).toBe('https://www.youtube.com/watch?v=abcdefghijl');
    expect(nextNativeYouTubeTarget(queue, 0, true, 'off')).toBeNull();
    expect(nextNativeYouTubeTarget(queue, 0, false, 'one')).toBeNull();
    expect(nextNativeYouTubeTarget(queue, 1, false, 'off')).toBeNull();
    expect(nextNativeYouTubeTarget(queue, 1, false, 'all')).toBe('https://www.youtube.com/watch?v=abcdefghijk');
    expect(nextNativeYouTubeTarget([queue[0], queue[0]], 0, false, 'off')).toBeNull();
    expect(nextNativeYouTubeTarget([queue[0], { id: 'invalid' }], 0, false, 'off')).toBeNull();
  });
});
