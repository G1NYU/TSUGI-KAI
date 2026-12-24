import assert from 'node:assert/strict';

/* Witness the rendered boundary itself: sample directly adjacent pixels along
 * the fixed rail edge, including the first 36px of native chrome. Tests use
 * local fixture art; no native player screenshot substitution. */
export async function assertKaiBackgroundSeam(page, png, railRight, label) {
  if (railRight <= 0) return;
  const metrics = await page.evaluate(async ({ image, railRight }) => {
    const art = new Image();
    art.src = 'data:image/png;base64,' + image;
    await art.decode();
    const canvas = document.createElement('canvas');
    canvas.width = art.width;
    canvas.height = art.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(art, 0, 0);
    const x = Math.round(railRight * art.width / innerWidth);
    const h = Math.round(art.height);
    const pixels = ctx.getImageData(x - 1, 0, 2, h).data;
    const differences = [];
    for (let y = 4; y < h - 4; y++) {
      const i = y * 8;
      differences.push(Math.max(...[0, 1, 2].map(c => Math.abs(pixels[i + c] - pixels[i + c + 4]))));
    }
    const stats = values => {
      const ordered = [...values].sort((a, b) => a - b);
      return { p95: ordered[Math.floor(ordered.length * .95)], max: ordered.at(-1), over8: values.filter(v => v > 8).length };
    };
    return { top: stats(differences.slice(0, 32)), body: stats(differences.slice(32)) };
  }, { image: png.toString('base64'), railRight });
  assert.ok(metrics.top.max <= 8 && metrics.body.p95 <= 6 && metrics.body.over8 <= 4, label + ': a distinct vertical edge was painted: ' + JSON.stringify(metrics));
  console.log('PASS Kai background adjacent-pixel seam', label, JSON.stringify(metrics));
  return metrics;
}
