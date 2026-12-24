import React from 'react';

// Only the presentation changes: never touch the media element, provider or queue.
// A single, bounded canvas uses already decoded pixels. No URL clone, fetch,
// readback or persistent cache; missing artwork falls back to a quiet reveal.
// Sonora's shared-cover transition is behavioral inspiration, not copied code.
const DURATION = 220;
const EASE = 'cubic-bezier(.22, 1, .36, 1)';
const COVER = '.tsugi-mini-track img, .tsugi-dock-cover > img, .oto-reference-art > img';
const CONTENT = '.tsugi-mini-player-grid, .tsugi-dock-body, .oto-reference-composition, [data-ui="tsugi-studio-viewport"]';
type CoverSnapshot = { canvas: HTMLCanvasElement; rect: DOMRect; identity: string };

function canAnimate() {
  return !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

function captureCover(root: HTMLElement | null, identity: string): CoverSnapshot | null {
  const image = root?.querySelector<HTMLImageElement>(COVER);
  if (!image?.complete || !image.naturalWidth || !image.naturalHeight) return null;
  const rect = image.getBoundingClientRect();
  if (rect.width < 1 || rect.height < 1 || rect.bottom < 0 || rect.top > innerHeight) return null;
  const canvas = document.createElement('canvas');
  // Limit the transient texture to 512px per side, regardless of cover size/DPI.
  const scale = Math.min(512 / Math.max(rect.width, rect.height), image.naturalWidth / rect.width, image.naturalHeight / rect.height);
  canvas.width = Math.max(1, Math.round(rect.width * scale));
  canvas.height = Math.max(1, Math.round(rect.height * scale));
  const context = canvas.getContext('2d');
  if (!context) return null;
  const ratio = Math.max(canvas.width / image.naturalWidth, canvas.height / image.naturalHeight);
  const w = image.naturalWidth * ratio, h = image.naturalHeight * ratio;
  try {
    context.drawImage(image, (canvas.width - w) / 2, (canvas.height - h) / 2, w, h);
  } catch {
    return null;
  }
  canvas.setAttribute('aria-hidden', 'true');
  canvas.dataset.ui = 'music-cover-flight';
  return { canvas, rect, identity };
}

/** A presentation-only, interruptible shared-cover flight. The destination is
 * mounted and interactive immediately, even during a rapid reversal. */
export function usePresentationMotion(
  root: React.RefObject<HTMLElement | null>, presentation: string, identity: string, allowed: boolean,
) {
  const previous = React.useRef(presentation);
  const pending = React.useRef<CoverSnapshot | null>(null);
  const running = React.useRef<CoverSnapshot | null>(null);
  const capture = React.useCallback(() => {
    if (!allowed || !canAnimate()) { pending.current = null; return; }
    const active = running.current;
    // Reversing mid-flight starts at the currently painted cover, not the
    // hidden destination. Reuse its texture; the old effect removes the node.
    if (active?.identity === identity && active.canvas.isConnected) {
      pending.current = { ...active, rect: active.canvas.getBoundingClientRect() };
    } else pending.current = captureCover(root.current, identity);
  }, [root, identity, allowed]);

  React.useLayoutEffect(() => {
    const from = previous.current;
    previous.current = presentation;
    const snapshot = pending.current;
    pending.current = null;
    if (from === presentation || from === 'hidden' || presentation === 'hidden' || !allowed || !canAnimate()) return;
    const content = root.current?.querySelector<HTMLElement>(CONTENT);
    if (!content || typeof content.animate !== 'function') return;
    const target = root.current?.querySelector<HTMLImageElement>(COVER);
    const rect = target?.getBoundingClientRect();
    let flight: Animation | undefined;
    let arrival: Animation | undefined;
    let canvas: HTMLCanvasElement | undefined;
    if (snapshot && snapshot.identity === identity && target && rect && rect.width > 0 && rect.height > 0) {
      canvas = snapshot.canvas;
      const start = snapshot.rect;
      Object.assign(canvas.style, {
        position: 'fixed', pointerEvents: 'none', zIndex: '55', margin: '0',
        left: rect.left + 'px', top: rect.top + 'px', width: rect.width + 'px', height: rect.height + 'px',
        borderRadius: getComputedStyle(target).borderRadius, transformOrigin: '0% 0%',
      });
      // Only a visual overlay: no duplicate controls, focus target or extra image request.
      document.body.appendChild(canvas);
      try {
        flight = canvas.animate([
          { transform: 'translate(' + (start.left - rect.left) + 'px,' + (start.top - rect.top) + 'px) scale(' + start.width / rect.width + ',' + start.height / rect.height + ')', opacity: 1, easing: EASE },
          { transform: 'none', opacity: 1, offset: .78 },
          { transform: 'none', opacity: 0 },
        ], { duration: DURATION, easing: 'linear' });
        // The destination keeps its real geometry and hit area, but does not
        // paint a second cover until the moving copy reaches it.
        arrival = target.animate([{ opacity: 0 }, { opacity: 0, offset: .78 }, { opacity: 1, offset: .781 }, { opacity: 1 }],
          { duration: DURATION, easing: 'linear' });
        running.current = { canvas, rect, identity };
        flight.onfinish = () => {
          if (running.current?.canvas === canvas) running.current = null;
          canvas?.remove();
        };
      } catch {
        flight?.cancel();
        arrival?.cancel();
        flight = undefined;
        arrival = undefined;
        canvas.remove();
        canvas = undefined;
      }
    }
    const reveal = content.animate([{ opacity: flight ? .86 : .74 }, { opacity: 1 }], { duration: DURATION, easing: EASE });
    return () => {
      reveal.cancel();
      arrival?.cancel();
      if (flight) { flight.onfinish = null; flight.cancel(); }
      if (running.current?.canvas === canvas) running.current = null;
      canvas?.remove();
    };
  }, [root, presentation, identity, allowed]);

  return capture;
}
