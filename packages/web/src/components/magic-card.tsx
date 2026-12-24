// Adapted from Magic UI's gradient Magic Card (MIT). See public/licenses/magic-ui.txt.
import { useCallback, useEffect, useRef, type PointerEvent } from 'react';
import './magic-card.css';

const spotlightMedia = '(any-hover: hover) and (any-pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none)';
type PointerSample = { card: HTMLElement; x: number; y: number };

export function useMagicCardSpotlight() {
  const pointer = useRef<{ card: HTMLElement | null; pending: PointerSample | null; frame: number }>({ card: null, pending: null, frame: 0 });
  const clear = useCallback((immediately = false) => {
    const current = pointer.current;
    cancelAnimationFrame(current.frame);
    current.frame = 0;
    current.pending = null;
    if (current.card) current.card.dataset.magicHover = immediately ? 'paused' : 'idle';
    current.card = null;
  }, []);
  const reset = useCallback(() => clear(true), [clear]);

  useEffect(() => {
    const media = matchMedia(spotlightMedia);
    media.addEventListener('change', reset);
    window.addEventListener('blur', reset);
    return () => {
      media.removeEventListener('change', reset);
      window.removeEventListener('blur', reset);
      reset();
    };
  }, [reset]);

  function track(event: PointerEvent<HTMLElement>) {
    if (event.pointerType !== 'mouse' || !event.isPrimary || event.buttons !== 0) return reset();
    const card = event.target instanceof Element ? event.target.closest<HTMLElement>('[data-magic-card]') : null;
    if (!card || !event.currentTarget.contains(card)) return clear();
    if (card.matches(':disabled, :focus-visible, :has(:focus-visible)') || card.hasPointerCapture(event.pointerId)) return reset();
    const current = pointer.current;
    if (current.card !== card) {
      clear();
      current.card = card;
    }
    current.pending = { card, x: event.clientX, y: event.clientY };
    if (current.frame) return;
    current.frame = requestAnimationFrame(() => {
      current.frame = 0;
      const sample = current.pending;
      current.pending = null;
      if (!sample?.card.isConnected || !matchMedia(spotlightMedia).matches) return reset();
      const bounds = sample.card.getBoundingClientRect();
      if (!bounds.width || !bounds.height) return reset();
      // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS lengths, not UI copy.
      const position = `${sample.x - bounds.left}px ${sample.y - bounds.top}px`;
      sample.card.style.setProperty('--magic-card-at', position);
      if (sample.card.dataset.magicHover !== 'tracking') sample.card.dataset.magicHover = 'tracking';
    });
  }

  return {
    onPointerMove: track,
    onPointerLeave: () => clear(),
    onPointerDownCapture: reset,
    onPointerCancel: reset,
    onGotPointerCapture: reset,
    onLostPointerCapture: reset,
    onKeyDownCapture: reset,
  };
}

export function MagicCardLight() {
  return <span aria-hidden="true" className="tsugi-magic-card-light"/>;
}
