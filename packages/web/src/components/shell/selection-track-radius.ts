/** Match a nested indicator to the curvature of its visible enclosing track.
 * A full capsule stays a capsule as the selected label's width changes. */
export function selectionTrackRadius(radius: number, shortEdge: number, inset: number): number {
  return radius >= shortEdge / 2 ? 9999 : Math.max(0, radius - inset);
}
