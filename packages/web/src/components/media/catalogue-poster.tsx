import React from 'react';

// Share one resize listener and spread bursts of decoded posters across frames.
const active = new Set<() => void>();
const pending = new Set<() => void>();
let frame: number | undefined;
let timer: number | undefined;
let resume: number | undefined;
let quietAt = 0;

// Keep only reduced, non-exportable previews in this window. A full-size
// image is still the fallback for a changed URL, resize or lost context.
const previews = new Map<string, ImageBitmap>();
const pixelBudget = 8 * 1024 * 1024; // About 32 MiB at four bytes per pixel.
let pixels = 0;
function forget(url: string) {
  const bitmap = previews.get(url);
  if (!bitmap) return;
  previews.delete(url);
  pixels -= bitmap.width * bitmap.height;
  bitmap.close();
}

async function remember(url: string, canvas: HTMLCanvasElement) {
  if (!url || canvas.width * canvas.height > pixelBudget || typeof createImageBitmap !== 'function') return;
  try {
    const bitmap = await createImageBitmap(canvas);
    if (!canvas.isConnected || canvas.width !== bitmap.width || canvas.height !== bitmap.height) {
      bitmap.close();
      return;
    }
    forget(url);
    previews.set(url, bitmap);
    pixels += bitmap.width * bitmap.height;
    while (pixels > pixelBudget || previews.size > 96) {
      const oldest = previews.keys().next();
      if (oldest.done) break;
      forget(oldest.value);
    }
  } catch {
    // The painted surface still works when the engine declines a snapshot.
  }
}

// Only preview rasterization waits for idle. Network dispatch must continue
// while scrolling so visible catalogue posters never starve.
let listeners = 0;
export function watchPosterScroll() {
  if (++listeners === 1) document.addEventListener('scroll', scrolling, { capture: true, passive: true });
  return () => {
    if (--listeners) return;
    document.removeEventListener('scroll', scrolling, true);
    window.clearTimeout(resume);
    if (frame !== undefined) cancelAnimationFrame(frame);
    frame = resume = undefined;
    quietAt = 0;
  };
}

function scrolling() {
  quietAt = performance.now() + 160;
}

function flush() {
  frame = undefined;
  const wait = quietAt - performance.now();
  if (wait > 0) {
    resume = window.setTimeout(() => {
      resume = undefined;
      if (pending.size) frame = requestAnimationFrame(flush);
    }, Math.ceil(wait));
    return;
  }
  const end = performance.now() + 3;
  for (const draw of pending) {
    pending.delete(draw);
    draw();
    if (performance.now() >= end) break;
  }
  frame = pending.size ? requestAnimationFrame(flush) : undefined;
}

function enqueue(draw: () => void) {
  pending.add(draw);
  if (resume === undefined) frame ??= requestAnimationFrame(flush);
}

function resize() {
  window.clearTimeout(timer);
  timer = window.setTimeout(() => active.forEach(enqueue), 180);
}

/** Paint only the centered object-cover crop. Never fetch or export protected pixels. */
export function CataloguePoster({
  source,
  url,
  originalVisibility,
  alt,
  className,
}: {
  url?: string;
  source: React.RefObject<HTMLImageElement | null>;
  originalVisibility?: React.CSSProperties['visibility'];
  alt?: string;
  className?: string;
}) {
  const surface = React.useRef<HTMLCanvasElement>(null);
  React.useLayoutEffect(() => {
    const img = source.current;
    const canvas = surface.current;
    if (!img || !canvas || !img.closest('[data-watch-home] [data-ui="watch-catalogue-shelf"] [data-ui="poster-card-image"]')) return;

    const original = originalVisibility ?? '';
    const restore = () => {
      if (canvas.style.display === 'none') return;
      img.style.visibility = original;
      canvas.style.display = 'none';
      canvas.width = 0;
      canvas.height = 0;
    };
    const reveal = () => {
      canvas.style.display = 'block';
      img.style.visibility = 'hidden';
    };
    const cached = url && previews.get(url);
    if (cached && url) {
      try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (ctx && !ctx.isContextLost?.()) {
          canvas.width = cached.width;
          canvas.height = cached.height;
          ctx.drawImage(cached, 0, 0);
          previews.delete(url);
          previews.set(url, cached);
          reveal();
        }
      } catch {
        forget(url);
        restore();
      }
    }
    const draw = () => {
      const w = img.clientWidth;
      const h = img.clientHeight;
      const sw = img.naturalWidth;
      const sh = img.naturalHeight;
      if (!w || !h || !sw || !sh) return restore();
      // Leave headroom for hover zoom and fractional Windows display scales.
      const scale = window.devicePixelRatio * 1.25;
      const width = Math.ceil(w * scale);
      const height = Math.ceil(h * scale);
      if (sw <= width || sh <= height || sw * sh < width * height * 2) return restore();
      if (canvas.style.display !== 'none' && canvas.width === width && canvas.height === height) return;
      try {
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx || ctx.isContextLost?.()) return restore();
        const ratio = Math.min(sw / w, sh / h);
        const cw = w * ratio;
        const ch = h * ratio;
        canvas.width = width;
        canvas.height = height;
        ctx.imageSmoothingQuality = 'medium';
        ctx.drawImage(img, (sw - cw) / 2, (sh - ch) / 2, cw, ch, 0, 0, width, height);
        // Changing hidden or role here invalidates ancestor :has() selectors.
        // Leave the source measurable so a resize can still use its box.
        reveal();
        if (url) void remember(url, canvas);
      } catch {
        restore();
      }
    };
    const loaded = () => enqueue(draw);
    const failed = () => {
      if (url) forget(url);
      restore();
    };
    const unlisten = watchPosterScroll();
    active.add(draw);
    if (active.size === 1) {
      window.addEventListener('resize', resize);
    }
    img.addEventListener('load', loaded);
    img.addEventListener('error', failed);
    canvas.addEventListener('contextlost', restore);
    if (img.complete && img.naturalWidth) loaded();
    return () => {
      unlisten();
      active.delete(draw);
      pending.delete(draw);
      if (!active.size) {
        window.removeEventListener('resize', resize);
        window.clearTimeout(timer);
      }
      img.removeEventListener('load', loaded);
      img.removeEventListener('error', failed);
      canvas.removeEventListener('contextlost', restore);
      restore();
    };
  }, [source, originalVisibility, url]);

  return <canvas ref={surface} data-ui="artwork" data-catalogue-preview=""
    role={alt ? 'img' : undefined} aria-label={alt || undefined} aria-hidden={!alt || undefined}
    style={{ display: 'none' }} width={0} height={0} className={className} />;
}
