// Retain already-decoded artwork only. The real image remains the sole layout
// and artwork-accent source; no extra image URL, readback or provider request.
const FADE_MS = 280;
const RETAIN_MS = 2000;
const MAX_EDGE = 768;
const EASE = 'cubic-bezier(.22, 1, .36, 1)';
type ArtworkElement = HTMLImageElement | HTMLSpanElement;

function motionAllowed() {
  return !document.hidden && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** A bounded visual companion to the existing artwork resolver. One managed
 * canvas per active cover/projection; current image and retries stay in React. */
export class ArtworkCrossfade {
  private canvas: HTMLCanvasElement | null = null;
  private element: ArtworkElement | null = null;
  private decoded: HTMLImageElement | null = null;
  private hidden: { node: HTMLImageElement; visibility: string } | null = null;
  private outgoing: Animation | null = null;
  private incoming: Animation | null = null;
  private timer = 0;

  setCanvas(canvas: HTMLCanvasElement | null) {
    if (canvas === this.canvas) return;
    this.reset();
    this.canvas = canvas;
    if (canvas) { canvas.hidden = true; canvas.style.display = 'none'; }
  }

  private restoreImage() {
    if (this.hidden) this.hidden.node.style.visibility = this.hidden.visibility;
    this.hidden = null;
  }

  private stopAnimations() {
    if (this.outgoing) { this.outgoing.onfinish = null; this.outgoing.cancel(); }
    this.incoming?.cancel();
    this.outgoing = null;
    this.incoming = null;
  }

  reset() {
    this.stopAnimations();
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.restoreImage();
    if (this.canvas) {
      this.canvas.hidden = true;
      this.canvas.style.display = 'none';
      // Release the backing texture once it is no longer painted.
      this.canvas.width = 0;
      this.canvas.height = 0;
    }
  }

  private retain(image: HTMLImageElement) {
    const canvas = this.canvas;
    if (!canvas?.isConnected || !image.isConnected || canvas.parentElement !== image.parentElement || !image.complete || !image.naturalWidth || !image.naturalHeight || !motionAllowed()) return;
    this.reset();
    const paint = getComputedStyle(image);
    if (paint.visibility === 'hidden' || Number(paint.opacity) === 0) return;
    const ratio = Math.min(1, MAX_EDGE / Math.max(image.naturalWidth, image.naturalHeight));
    canvas.width = Math.max(1, Math.round(image.naturalWidth * ratio));
    canvas.height = Math.max(1, Math.round(image.naturalHeight * ratio));
    const context = canvas.getContext('2d');
    if (!context) { this.reset(); return; }
    try { context.drawImage(image, 0, 0, canvas.width, canvas.height); }
    catch { this.reset(); return; }
    // Existing positioned cover/projection anchor owns the geometry. Match
    // its crop, blur, scale, scrim ordering and palette paint, not a new layout.
    Object.assign(canvas.style, {
      position: 'absolute', inset: '0', width: '100%', height: '100%',
      pointerEvents: 'none', display: 'block', margin: '0',
      borderRadius: paint.borderRadius, border: paint.border, boxShadow: paint.boxShadow,
      objectFit: paint.objectFit, objectPosition: paint.objectPosition,
      filter: paint.filter, transform: paint.transform, transformOrigin: paint.transformOrigin,
      opacity: paint.opacity,
    });
    canvas.hidden = false;
    // One deadline for the entire candidate chain, including rapid changes.
    this.timer = window.setTimeout(() => this.reset(), RETAIN_MS);
  }

  setElement(next: ArtworkElement | null) {
    if (next === this.element) return;
    const previous = this.element;
    this.restoreImage();
    if (previous instanceof HTMLImageElement && previous === this.decoded) this.retain(previous);
    this.decoded = null;
    this.element = next;
    if (!next) return;
    // Exhausted variants use the original placeholder immediately; never leave
    // a stale backdrop visible when the resolver has declared failure.
    if (!(next instanceof HTMLImageElement) || !motionAllowed()) { this.reset(); return; }
    if (this.canvas && !this.canvas.hidden) {
      this.hidden = { node: next, visibility: next.style.visibility };
      next.style.visibility = 'hidden';
    }
  }

  ready(image: HTMLImageElement) {
    // Stale decode promises from removed/retried images cannot affect the UI.
    if (image === this.decoded || image !== this.element || !image.isConnected || !image.complete || !image.naturalWidth) return;
    this.decoded = image;
    const canvas = this.canvas;
    if (!canvas || canvas.hidden) return;
    if (!motionAllowed() || typeof canvas.animate !== 'function') { this.reset(); return; }
    window.clearTimeout(this.timer);
    this.timer = 0;
    this.restoreImage();
    this.stopAnimations();
    const oldOpacity = Number(canvas.style.opacity);
    const newOpacity = Number(getComputedStyle(image).opacity);
    try {
      // A solid cover is already masked by the outgoing texture. For a
      // translucent projection, compensate for source-over compositing so
      // its combined opacity does not dip or brighten during the crossfade.
      if (newOpacity < .999 && oldOpacity < .999) {
        const frames = Array.from({ length: 17 }, (_, i) => {
          const offset = i / 16;
          return { offset, opacity: newOpacity * offset / (1 - oldOpacity * (1 - offset)) };
        });
        this.incoming = image.animate(frames, { duration: FADE_MS, easing: EASE });
      }
      const outgoing = canvas.animate([{ opacity: oldOpacity }, { opacity: 0 }], { duration: FADE_MS, easing: EASE });
      this.outgoing = outgoing;
      outgoing.onfinish = () => { if (this.outgoing === outgoing) this.reset(); };
    } catch { this.reset(); }
  }
}
