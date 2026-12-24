import { describe, expect, it, vi } from 'vitest';
import { retryServerRefract } from '../src/lib/playback/server-refract-retry';

describe('AIO Refract transient fixed-scope retry', () => {
  const retryable = (error: unknown) => error === 'network' || error === 'busy';
  it('replays the exact request after a temporary bridge timeout', async () => {
    const request = vi.fn().mockRejectedValueOnce('network').mockResolvedValueOnce(true);
    await expect(retryServerRefract(request, retryable)).resolves.toBe(true);
    expect(request).toHaveBeenCalledTimes(2);
  });
  it('never retries a profile switch or revoked binding', async () => {
    for (const error of ['profile-changed', 'refract-conflict', 'refract-disconnected']) {
      const request = vi.fn().mockRejectedValue(error);
      await expect(retryServerRefract(request, retryable)).rejects.toBe(error);
      expect(request).toHaveBeenCalledTimes(1);
    }
  });
  it('bounds retries rather than looping forever when the bridge remains unavailable', async () => {
    const request = vi.fn().mockRejectedValue('busy');
    await expect(retryServerRefract(request, retryable)).rejects.toBe('busy');
    expect(request).toHaveBeenCalledTimes(2);
  });
});
