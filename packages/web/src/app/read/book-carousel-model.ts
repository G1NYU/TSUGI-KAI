/** Cue 074 geometry: one open cover replaces its spine width as the camera
 * interpolates between books. Only the two nearest spines ever expand. */
export const shelfEase = (t: number) => t < .5 ? 2 * t * t : 1 - (-2 * t + 2) ** 2 / 2;
export const clampShelf = (position: number, count: number) => Math.max(0, Math.min(position, Math.max(0, count - 1)));
export const shelfOpenness = (index: number, position: number) => shelfEase(Math.max(0, 1 - Math.abs(index - position)));
export const CAROUSEL_LAYOUT_KEY = 'tsugi-book-shelf-layout-v1';

export function shelfDimensions(width: number) {
  // At 440px the library viewport is about 350px. Keep the two open leaves
  // inside it; desktop uses the supplied 240px covers and 80px gaps.
  const scale = Math.max(.40, Math.min(1, (width - 28) / 520));
  return { scale, cover: Math.round(240 * scale), gap: Math.round(80 * scale) };
}

export function shelfGeometry(depths: readonly number[], cover: number, gap: number) {
  const starts: number[] = [];
  let x = 0;
  for (const width of depths) { starts.push(x); x += width + gap; }
  const expandedWidth = (index: number, position: number) => depths[index] + shelfOpenness(index, position) * (cover - depths[index]);
  function left(index: number, position: number) {
    // All non-adjacent books retain their original width. Prefix sum + at
    // most two expanded spines avoids scanning a huge library per frame.
    const first = Math.floor(position), second = first + 1;
    let offset = starts[index] ?? 0;
    for (const near of [first, second]) {
      if (near >= 0 && near < index && near < depths.length) offset += expandedWidth(near, position) - depths[near];
    }
    return offset;
  }
  function camera(position: number) {
    if (!depths.length) return 0;
    const prev = Math.floor(position), next = Math.min(depths.length - 1, prev + 1), f = position - prev;
    const center = (i: number) => left(i, position) + expandedWidth(i, position) / 2;
    return center(prev) * (1 - f) + center(next) * f;
  }
  // The original camera follows the active book. On a real finite shelf
  // that throws away half the available space at either end. Center a
  // collection that fits, otherwise clamp the viewport to the occupied span.
  function balancedCamera(position: number, viewport: number, margin: number) {
    if (!depths.length) return 0;
    const end = left(depths.length - 1, position) + expandedWidth(depths.length - 1, position);
    const half = Math.max(0, viewport / 2 - margin);
    return end <= 2 * half ? end / 2 : Math.max(half, Math.min(end - half, camera(position)));
  }
  function visibleRange(position: number, viewport: number, margin: number) {
    const center = balancedCamera(position, viewport, margin);
    // Overscan one full cover on each side so fractional positions and
    // prospective faces are present before the next rounded index renders.
    const start = center - viewport / 2 - cover - gap;
    const end = center + viewport / 2 + cover + gap;
    const lower = (target: number, rightEdge: boolean) => {
      let lo = 0, hi = depths.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        const edge = left(mid, position) + (rightEdge ? expandedWidth(mid, position) : 0);
        if (edge < target) lo = mid + 1; else hi = mid;
      }
      return lo;
    };
    return [lower(start, true), lower(end, false)] as const;
  }
  return { expandedWidth, left, camera, balancedCamera, visibleRange };
}

export function shelfOpening(openness: number) {
  return { rise: shelfEase(Math.min(1, openness * 2)), swing: shelfEase(Math.max(0, (openness - .5) * 2)) };
}
