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

/* The old AIO wash was leaking through below the editorial hero's opaque
 * gradient. Compare actual pixels in the right content gutter, not colour
 * tokens alone. The fixed shell is included in the capture. */
export async function assertKaiEditorialBottomSeam(page, png, heroBottom, label) {
  const metrics = await page.evaluate(async ({ image, heroBottom }) => {
    const art = new Image();
    art.src = 'data:image/png;base64,' + image;
    await art.decode();
    const canvas = document.createElement('canvas');
    canvas.width = art.width;
    canvas.height = art.height;
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(art, 0, 0);
    const scale = art.height / innerHeight;
    const y = Math.round(heroBottom * scale);
    const changes = [];
    for (const inset of [8, 10, 12]) {
      const x = art.width - Math.round(inset * art.width / innerWidth);
      const a = ctx.getImageData(x, y - 2, 1, 1).data;
      const b = ctx.getImageData(x, y + 2, 1, 1).data;
      changes.push(Math.max(...[0, 1, 2].map(c => Math.abs(a[c] - b[c]))));
    }
    return { y, height: art.height, max: Math.max(...changes), changes };
  }, { image: png.toString('base64'), heroBottom });
  assert.ok(metrics.y >= 2 && metrics.y + 2 < metrics.height, label + ': hero bottom must be inside capture');
  assert.ok(metrics.max <= 8, label + ': visible horizontal seam at hero bottom: ' + JSON.stringify(metrics));
  console.log('PASS Kai editorial bottom fade', label, JSON.stringify(metrics));
}
