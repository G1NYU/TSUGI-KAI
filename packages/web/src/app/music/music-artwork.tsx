import React from 'react';
import { ArtworkCrossfade } from './artwork-crossfade';
import { BrushDisc } from '@/components/tsugi-icons';
import { artworkCandidates, artworkAcceptable, artworkPixelTarget, ArtworkChoiceCache } from '@/lib/music/artwork';

const choices = new ArtworkChoiceCache();

/** Choose resolution by rendered context; retry a same-image variant on a
 * failed or implausibly small decode. Local and signed images remain intact. */
type MusicArtworkProps = {
  source: string; className: string; target?: number; loading?: 'eager' | 'lazy'; responsive?: boolean; readable?: boolean; projection?: boolean;
};
type ArtworkElement = HTMLImageElement | HTMLSpanElement;
type ArtworkCallbacks = {
  elementRef?: React.RefCallback<ArtworkElement>;
  onReady?: (image: HTMLImageElement) => void;
  onUnavailable?: () => void;
};

export function MusicArtwork({ source, className, target = 1024, loading = 'eager', responsive = false, readable = false, projection = false, elementRef, onReady, onUnavailable }: MusicArtworkProps & ArtworkCallbacks) {
  if (responsive) return <ResponsiveArtwork key={source + ':' + readable} source={source} className={className} target={target} loading={loading} readable={readable} elementRef={elementRef} onReady={onReady} onUnavailable={onUnavailable} />;
  return <ArtworkImage key={source + ':' + target + ':' + readable + ':' + projection} source={source} className={className} target={target} loading={loading} readable={readable} projection={projection} elementRef={elementRef} onReady={onReady} onUnavailable={onUnavailable} />;
}

/** Only for positioned current-track anchors, never the browsing catalogue.
 * Keep the original in-flow image and its existing selectors/resolver. */
export function PlayingArtwork(props: MusicArtworkProps) {
  const [fade] = React.useState(() => new ArtworkCrossfade());
  const elementRef = React.useCallback((node: ArtworkElement | null) => { fade.setElement(node); }, [fade]);
  const canvasRef = React.useCallback((node: HTMLCanvasElement | null) => { fade.setCanvas(node); }, [fade]);
  const onReady = React.useCallback((node: HTMLImageElement) => fade.ready(node), [fade]);
  React.useEffect(() => {
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const transparency = window.matchMedia('(prefers-reduced-transparency: reduce)');
    const sync = () => { if (document.hidden || motion.matches) fade.reset(); };
    const reset = () => fade.reset();
    document.addEventListener('visibilitychange', sync);
    motion.addEventListener('change', sync);
    transparency.addEventListener('change', reset);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      motion.removeEventListener('change', sync);
      transparency.removeEventListener('change', reset);
      fade.reset();
    };
  }, [fade]);
  return <><MusicArtwork {...props} elementRef={elementRef} onReady={onReady} />
    <canvas ref={canvasRef} data-ui="music-artwork-retained" aria-hidden="true" hidden />
  </>;
}

function ResponsiveArtwork({ source, className, target, loading, readable, elementRef, onReady, onUnavailable }: {
  source: string; className: string; target: number; loading: 'eager' | 'lazy'; readable: boolean;
} & ArtworkCallbacks) {
  const [element, setElement] = React.useState<ArtworkElement | null>(null);
  const attach = React.useCallback((node: ArtworkElement | null) => { setElement(node); elementRef?.(node); }, [elementRef]);
  const [pixels, setPixels] = React.useState(target);
  const measure = React.useCallback(() => {
    if (!element) return;
    const { width, height } = element.getBoundingClientRect();
    const image = element instanceof HTMLImageElement ? element : null;
    const required = artworkPixelTarget(target, width, height, window.devicePixelRatio, image?.naturalWidth, image?.naturalHeight);
    // Keep a sharper loaded image when the window shrinks. A source change
    // resets this component; enlargement/zoom may request a larger candidate.
    setPixels(current => Math.max(current, required));
  }, [element, target]);
  React.useEffect(() => {
    if (!element) return;
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    window.addEventListener('resize', measure);
    return () => { observer.disconnect(); window.removeEventListener('resize', measure); };
  }, [element, measure]);
  return <ArtworkImage key={pixels} source={source} className={className} target={pixels} loading={loading}
    elementRef={attach} onDecoded={measure} readable={readable} onReady={onReady} onUnavailable={onUnavailable} />;
}

function ArtworkImage({ source, className, target, loading, elementRef, onDecoded, readable, projection = false, onReady, onUnavailable }: {
  source: string; className: string; target: number; loading: 'eager' | 'lazy'; readable: boolean;
  onDecoded?: () => void; projection?: boolean;
} & ArtworkCallbacks) {
  const [candidates] = React.useState(() => {
    const all = artworkCandidates(source, target);
    const remembered = choices.get(source, target);
    // A heavily blurred decorative projection does not need a large decode.
    // Start with the exact source already used by the cover, then try the same
    // bounded variants if that URL is unavailable. No provider/access changes.
    if (projection) return [...new Set([source, ...all])];
    return remembered && all.includes(remembered) ? [remembered, ...all.filter(url => url !== remembered)] : all;
  });
  const [attempt, setAttempt] = React.useState(0);
  const [readBlocked, setReadBlocked] = React.useState(false);
  const [best, setBest] = React.useState<{ url: string; size: number } | null>(null);
  const exhausted = attempt >= candidates.length;
  const current = candidates[attempt] ?? best?.url;
  const reportedUnavailable = React.useRef(false);
  React.useEffect(() => {
    // An exhausted request may still retain the best successful decode.
    // Secondary artwork is eligible only when no image remains.
    if (current) { reportedUnavailable.current = false; return; }
    if (!reportedUnavailable.current && onUnavailable) {
      reportedUnavailable.current = true;
      onUnavailable();
    }
  }, [current, onUnavailable]);
  const retry = () => setAttempt(value => value === attempt ? value + 1 : value);
  const ready = (image: HTMLImageElement) => {
    if (onReady) void image.decode().then(() => {
      if (image.isConnected && image.complete && image.naturalWidth) onReady(image);
    }).catch(() => { /* The resolver retains its existing fallback path. */ });
  };
  if (!current) return <span ref={elementRef} aria-hidden className={className + ' grid place-items-center'} style={{background:'var(--tsugi-surface)',color:'var(--tsugi-muted)'}}><BrushDisc className="size-1/3" /></span>;
  // Opt-in artwork sampling uses anonymous CORS on the existing image only.
  // If the host refuses, retry the same candidate as the ordinary artwork.
  const crossOrigin = readable && !readBlocked && /^https:\/\//i.test(current) ? 'anonymous' : undefined;
  return <img key={current + ':' + (crossOrigin ?? '')} ref={elementRef} crossOrigin={crossOrigin} src={current} alt="" draggable={false} referrerPolicy="no-referrer"
    loading={loading} decoding="async" className={className} onError={() => crossOrigin ? setReadBlocked(true) : exhausted ? setBest(null) : retry()}
    onLoad={event => {
      onDecoded?.();
      if (exhausted) { ready(event.currentTarget); return; }
      const { naturalWidth, naturalHeight } = event.currentTarget;
      const size = Math.min(naturalWidth, naturalHeight);
      if (size > (best?.size ?? 0)) setBest({ url: current, size });
      if (!artworkAcceptable(current, source, naturalWidth, naturalHeight, target)) {
        // Exhaustion may keep the same DOM image when this is the best decode.
        if (attempt + 1 === candidates.length && size > 0 && size >= (best?.size ?? 0)) ready(event.currentTarget);
        retry();
      }
      // If every high-resolution request was undersized or failed, retain the
      // best successful decode instead of replacing it with a smaller original.
      else if (current === source && best && best.size > size) setAttempt(candidates.length);
      else { choices.remember(source, target, current, naturalWidth, naturalHeight); ready(event.currentTarget); }
    }} />;
}
