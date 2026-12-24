/** Keep the UI in 0–1 while giving quiet playback a gentler listening range. */
export function musicPlaybackGain(level: number): number {
  const valid = Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 0;
  return Math.expm1(valid * 3) / Math.expm1(3);
}
