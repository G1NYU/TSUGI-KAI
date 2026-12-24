import { describe, expect, it } from 'vitest';
import type { AddonOption, AddonStreamGroup } from '../src/lib/hosts/shell/stremio';
import { chooseAutoplayVersion, type WatchAutoplayFilters } from '../src/lib/hosts/shell/watch-autoplay';

const row = (name: string, supported = true): AddonOption => ({
  name, supported, reason: supported ? 'direct-https' : 'unsupported-transport', language: null,
});
const group = (sourceId: number, rows: AddonOption[]): AddonStreamGroup => ({
  sourceId, options: { reviewId: sourceId + 10, rows },
});
const defaults = { maxQuality: 'any', maxSizeGb: 0 } satisfies WatchAutoplayFilters;

describe('Watch autoplay stream filters', () => {
  it('keeps the existing default behavior and excludes unsupported rows', () => {
    const groups = [
      { sourceId: 1, options: null },
      group(2, [row('720p 0.9 GB', false), row('Unlabeled'), row('4K 20 GB')]),
      group(3, [row('1080p 2 GB')]),
    ];
    expect(chooseAutoplayVersion(groups, null, defaults, true)).toEqual({
      kind: 'play', result: groups[1].options, index: 1,
    });
    expect(chooseAutoplayVersion(groups, null, defaults, false)).toEqual({ kind: 'choose' });
    expect(chooseAutoplayVersion([group(4, [row('Unsupported', false)])], null, defaults, true)).toEqual({ kind: 'choose' });
  });

  it('intersects the two caps, keeps source order, and returns the original review and index', () => {
    const groups = [
      group(1, [row('4K 1 GB'), row('1080p 5.01 GB'), row('720p 5 GB'), row('1080p 2 GB')]),
      group(2, [row('1080p 1 GB')]),
    ];
    const decision = chooseAutoplayVersion(groups, null, { maxQuality: '1080p', maxSizeGb: 5 }, true);
    expect(decision).toEqual({ kind: 'play', result: groups[0].options, index: 2 });
    if (decision.kind === 'play') expect(decision.result).toBe(groups[0].options);
    expect(groups[0].options?.rows).toHaveLength(4);
  });

  it('lets a single matching version autoplay with fallback-first disabled', () => {
    const groups = [group(1, [row('1080p'), row('720p'), row('Unknown'), row('480p', false)])];
    expect(chooseAutoplayVersion(groups, null, { maxQuality: '720p', maxSizeGb: 0 }, false)).toEqual({
      kind: 'play', result: groups[0].options, index: 1,
    });
  });

  it('keeps unknown and conflicting metadata out only when the associated cap is set', () => {
    const groups = [group(1, [
      row('1080p 720p · 4 GB'),
      row('1080p · 2 GB and 4 GB'),
      row('720p · 12 MB/s'),
      row('720p · 5 GiB'),
      row('720p · 4900 MB'),
    ])];
    expect(chooseAutoplayVersion(groups, null, { maxQuality: '1080p', maxSizeGb: 5 }, false)).toEqual({
      kind: 'play', result: groups[0].options, index: 4,
    });
    expect(chooseAutoplayVersion(groups, null, { maxQuality: 'any', maxSizeGb: 5 }, true)).toMatchObject({ index: 0 });
    expect(chooseAutoplayVersion(groups, null, { maxQuality: '1080p', maxSizeGb: 0 }, true)).toMatchObject({ index: 1 });
  });

  it('never bypasses the selected filters, even with fallback-first enabled', () => {
    const groups = [group(1, [row('4K 10 GB'), row('1080p 10 GB'), row('720p 1 GB', false), row('1080p')])];
    expect(chooseAutoplayVersion(groups, null, { maxQuality: '1080p', maxSizeGb: 5 }, true)).toEqual({ kind: 'filtered' });
  });

  it('respects known continuity among eligible rows without guessing through ties', () => {
    const groups = [
      group(1, [row('1080p 3 GB')]),
      group(2, [row('1080p 8 GB'), row('1080p 2 GB'), row('720p 1 GB')]),
    ];
    const preference = { sourceId: 2, quality: '1080p' } as const;
    expect(chooseAutoplayVersion(groups, preference, defaults, true)).toEqual({ kind: 'continuity' });
    expect(chooseAutoplayVersion(groups, preference, { maxQuality: '1080p', maxSizeGb: 5 }, true)).toEqual({
      kind: 'play', result: groups[1].options, index: 1,
    });
    expect(chooseAutoplayVersion(groups, preference, { maxQuality: '720p', maxSizeGb: 5 }, true)).toEqual({ kind: 'continuity' });
  });
});
