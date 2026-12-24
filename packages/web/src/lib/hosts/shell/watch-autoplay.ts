/* eslint-disable lingui/no-unlocalized-strings -- Technical resolution and decision identifiers. */
import type { AddonOptions, AddonStreamGroup } from './stremio';
import { reportedAddonStreamTags } from './watch-stream-tags';
import { matchesPreferred, qualities, qualityOf, type ContinuityPreference } from './watch-version-preference';

export const WATCH_AUTOPLAY_MAX_QUALITIES = ['any', '4K', '1080p', '720p'] as const;
export const WATCH_AUTOPLAY_MAX_SIZES_GB = [0, 1, 5, 10, 20] as const;

export type WatchAutoplayFilters = {
  maxQuality: (typeof WATCH_AUTOPLAY_MAX_QUALITIES)[number];
  maxSizeGb: (typeof WATCH_AUTOPLAY_MAX_SIZES_GB)[number];
};

type AutoplayDecision =
  | { kind: 'play'; result: AddonOptions; index: number }
  | { kind: 'choose' | 'filtered' | 'continuity' };

export function chooseAutoplayVersion(
  groups: AddonStreamGroup[],
  preference: ContinuityPreference | null,
  { maxQuality, maxSizeGb }: WatchAutoplayFilters,
  fallbackFirst: boolean
): AutoplayDecision {
  const maxQualityRank = maxQuality === 'any' ? -1 : qualities.indexOf(maxQuality);
  const maxBytes = maxSizeGb * 1e9;
  let supported = false;
  const eligible = groups.flatMap(({ sourceId, options: result }) =>
    result?.rows.flatMap((row, index) => {
      if (!row.supported) return [];
      supported = true;
      if (maxQualityRank >= 0) {
        const quality = qualityOf(row);
        if (!quality || qualities.indexOf(quality) < maxQualityRank) return [];
      }
      if (maxBytes > 0) {
        const { sizeBytes } = reportedAddonStreamTags(row);
        if (sizeBytes === undefined || sizeBytes > maxBytes) return [];
      }
      return [{ result, index, row, sourceId }];
    }) ?? []
  );
  if (supported && !eligible.length) return { kind: 'filtered' };

  const matching = preference
    ? eligible.filter(({ row, sourceId }) => matchesPreferred(preference, sourceId, row))
    : eligible;
  if (matching.length === 1 || (!preference && fallbackFirst && matching.length > 0)) {
    const { result, index } = matching[0];
    // Preserve the native review's original row indices even after filtering.
    return { kind: 'play', result, index };
  }
  return { kind: preference ? 'continuity' : 'choose' };
}
