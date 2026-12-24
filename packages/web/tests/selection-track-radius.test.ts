import { describe, expect, it } from 'vitest';
import { selectionTrackRadius } from '../src/components/shell/selection-track-radius';

describe('nested selection curvature', () => {
  it('keeps capsule tracks fully rounded at every selected width', () => {
    expect(selectionTrackRadius(999, 44, 5)).toBe(9999);
    expect(selectionTrackRadius(22, 44, 5)).toBe(9999);
    expect(selectionTrackRadius(18, 36, 3)).toBe(9999);
  });
  it('uses concentric corners for inset rounded rectangles', () => {
    expect(selectionTrackRadius(16, 44, 5)).toBe(11);
    expect(selectionTrackRadius(18, 44, 4)).toBe(14);
    expect(selectionTrackRadius(8, 40, 4)).toBe(4);
  });
  it('never draws an impossible negative radius', () => {
    expect(selectionTrackRadius(3, 40, 5)).toBe(0);
  });
});
