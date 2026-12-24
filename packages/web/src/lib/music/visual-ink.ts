/** Shared canvas color treatment for the visualizer, never the player chrome. */
export function visualInk(ctx: Pick<CanvasRenderingContext2D,
  'createLinearGradient' | 'createConicGradient'>, width: number, colors: readonly string[], center?: readonly [number, number]) {
  if (colors.length < 2) return colors[0] ?? '#ceac80';
  const radial = center && typeof ctx.createConicGradient === 'function';
  const gradient = radial
    ? ctx.createConicGradient(-Math.PI / 2, center[0], center[1])
    : ctx.createLinearGradient(0, 0, width, 0);
  const stops=radial && colors[0]!==colors[colors.length-1] ? [...colors,colors[0]] : colors;
  stops.forEach((color, index) => gradient.addColorStop(index / (stops.length - 1), color));
  return gradient;
}
