import { describe, expect, it } from 'vitest';
import { musicPlaybackGain } from '../src/lib/music/perceptual-volume';

describe('Music output volume', () => {
  it('keeps silence and unity, with a gentler low range', () => {
    expect(musicPlaybackGain(0)).toBe(0);
    expect(musicPlaybackGain(1)).toBe(1);
    expect(musicPlaybackGain(.05)).toBeGreaterThan(0);
    expect(musicPlaybackGain(.05)).toBeLessThan(.02);
    expect(musicPlaybackGain(.5)).toBeLessThan(.25);
    expect(musicPlaybackGain(.8)).toBeGreaterThan(musicPlaybackGain(.5));
  });
  it('rejects invalid gain and clamps out-of-range levels', () => {
    expect([NaN, Infinity, -1, 2].map(musicPlaybackGain)).toEqual([0, 0, 0, 1]);
  });
});
