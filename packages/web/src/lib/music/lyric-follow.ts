/** Keep only the lyric viewport moving, not the surrounding player. */
export function lyricFollowTop(lineTop: number, lineHeight: number, viewportHeight: number, contentHeight: number): number {
  if (![lineTop, lineHeight, viewportHeight, contentHeight].every(Number.isFinite) ||
    lineTop < 0 || lineHeight < 0 || viewportHeight <= 0 || contentHeight <= viewportHeight) return 0;
  return Math.max(0, Math.min(contentHeight - viewportHeight, lineTop + lineHeight / 2 - viewportHeight * .4));
}

/** A keyboard-focused lyric viewport owns scroll keys; never skip/seek the audio. */
export function lyricBrowseTop(key: string, top: number, viewportHeight: number, contentHeight: number): number | undefined {
  if (![top, viewportHeight, contentHeight].every(Number.isFinite) || viewportHeight <= 0 || contentHeight < 0) return undefined;
  const max = Math.max(0, contentHeight - viewportHeight);
  let next: number;
  switch (key) {
    case 'ArrowUp': next = top - 48; break;
    case 'ArrowDown': next = top + 48; break;
    case 'PageUp': next = top - viewportHeight * .85; break;
    case 'PageDown': next = top + viewportHeight * .85; break;
    case 'Home': next = 0; break;
    case 'End': next = max; break;
    default: return undefined;
  }
  return Math.max(0, Math.min(max, next));
}

/** An explicit plain-text reading aid, not line timestamps or highlighting. */
export function plainLyricScrollTop(position: number, duration: number, viewportHeight: number, contentHeight: number): number {
  if (![position, duration, viewportHeight, contentHeight].every(Number.isFinite) || duration <= 0 || viewportHeight <= 0) return 0;
  return Math.max(0, contentHeight - viewportHeight) * Math.max(0, Math.min(1, position / duration));
}
