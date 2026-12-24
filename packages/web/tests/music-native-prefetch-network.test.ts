import { describe, expect, it, vi } from 'vitest';
import { nativePrefetchNetworkAllowed, observeNativePrefetchNetwork } from '../src/lib/music/native-prefetch-network';
import { nextNativeYouTubeTarget } from '../src/lib/music/youtube-music';

describe('native music prefetch network hints', () => {
  it('only suppresses speculative transfers on explicit slow, offline, or data-saver signals', () => {
    expect(nativePrefetchNetworkAllowed({})).toBe(true);
    expect(nativePrefetchNetworkAllowed({ onLine: true })).toBe(true);
    expect(nativePrefetchNetworkAllowed({ onLine: true, connection: { effectiveType: '4g' } })).toBe(true);
    for (const effectiveType of ['3g', '2g', 'slow-2g']) {
      expect(nativePrefetchNetworkAllowed({ onLine: true, connection: { effectiveType } })).toBe(false);
    }
    expect(nativePrefetchNetworkAllowed({ onLine: true, connection: { effectiveType: '4g', saveData: true } })).toBe(false);
    expect(nativePrefetchNetworkAllowed({ onLine: false })).toBe(false);
  });

  it('revokes and rearms the exact queue target once per eligible network change', () => {
    const browser = new EventTarget();
    const connection = Object.assign(new EventTarget(), { effectiveType: '4g', saveData: false });
    const navigator = { onLine: true, connection };
    const sync = vi.fn((allowed: boolean) => {
      const currentQueue = [{ id: 'abcdefghijk' }, { id: 'abcdefghijl' }, { id: 'abcdefghijm' }];
      return allowed ? nextNativeYouTubeTarget(currentQueue, 0, false, 'off') : null;
    });
    const dispose = observeNativePrefetchNetwork(browser, navigator, sync);
    connection.effectiveType = '3g';
    connection.dispatchEvent(new Event('change'));
    connection.saveData = true;
    connection.dispatchEvent(new Event('change'));
    connection.effectiveType = '4g';
    connection.dispatchEvent(new Event('change'));
    expect(sync.mock.results.map(result => result.value)).toEqual([null]);

    connection.saveData = false;
    connection.dispatchEvent(new Event('change'));
    navigator.onLine = false;
    browser.dispatchEvent(new Event('offline'));
    navigator.onLine = true;
    browser.dispatchEvent(new Event('online'));
    expect(sync.mock.results.map(result => result.value)).toEqual([
      null, 'https://www.youtube.com/watch?v=abcdefghijl',
      null, 'https://www.youtube.com/watch?v=abcdefghijl',
    ]);
    dispose();
    connection.effectiveType = '3g';
    connection.dispatchEvent(new Event('change'));
    navigator.onLine = false;
    browser.dispatchEvent(new Event('offline'));
    expect(sync).toHaveBeenCalledTimes(4);
  });
});
