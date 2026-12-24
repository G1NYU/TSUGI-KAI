import { describe, expect, it, vi } from 'vitest';
import { bindMusicOutput } from '../src/lib/music/browser-output';

describe('browser music output', () => {
  it('lets system-default audio play without an explicit route', async () => {
    const setSinkId = vi.fn();
    expect(await bindMusicOutput({setSinkId} as unknown as HTMLMediaElement, '')).toBe(true);
    expect(setSinkId).not.toHaveBeenCalled();
  });

  it('binds only the user-selected output before reporting success', async () => {
    const setSinkId = vi.fn().mockResolvedValue(undefined);
    expect(await bindMusicOutput({setSinkId} as unknown as HTMLMediaElement, 'external-audio')).toBe(true);
    expect(setSinkId).toHaveBeenCalledExactlyOnceWith('external-audio');
  });

  it('fails closed without retrying on speakers when the route is lost', async () => {
    const setSinkId = vi.fn().mockRejectedValue(new Error('Device unavailable'));
    expect(await bindMusicOutput({setSinkId} as unknown as HTMLMediaElement, 'gone')).toBe(false);
    expect(await bindMusicOutput({} as HTMLMediaElement, 'gone')).toBe(false);
    expect(setSinkId).toHaveBeenCalledExactlyOnceWith('gone');
  });
});
