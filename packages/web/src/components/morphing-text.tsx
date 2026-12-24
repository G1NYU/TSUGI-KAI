import { useId, useLayoutEffect, useRef } from 'react';

// Magic UI Morphing Text by Dillion Verma, effect credited to @luis-code (MIT).
// Adapted for real state changes: finite, browser-driven motion, never a timer.
const blend = Array.from({ length: 13 }, (_, index) => {
  const part = index / 12;
  return { opacity: part ** .4, filter: `blur(${Math.min(8 / part - 8, 24)}px)` };
});

export function MorphingText({ text, reserve, className }: { text: string; reserve?: string; className?: string }) {
  const id = 'tsugi-morph-' + useId();
  const host = useRef<HTMLSpanElement>(null);
  const oldLayer = useRef<HTMLSpanElement>(null);
  const newLayer = useRef<HTMLSpanElement>(null);
  const previous = useRef(text);
  useLayoutEffect(() => {
    const from = previous.current;
    previous.current = text;
    const root = host.current, oldText = oldLayer.current, nextText = newLayer.current;
    if (!root || !oldText || !nextText || !from || !text || from === text || document.hidden
        || !matchMedia('(prefers-reduced-motion: no-preference) and (forced-colors: none)').matches) return;
    const bounds = root.getBoundingClientRect();
    if (!bounds.width || !bounds.height || bounds.bottom < 0 || bounds.top >= innerHeight
        || bounds.right < 0 || bounds.left >= innerWidth) return;

    oldText.textContent = from;
    root.dataset.morphing = '';
    const options: KeyframeAnimationOptions = { duration: 255, fill: 'both' };
    const outgoing = oldText.animate([...blend].reverse(), options);
    const incoming = nextText.animate(blend, options);
    const clear = () => {
      incoming.onfinish = null;
      outgoing.cancel();
      incoming.cancel();
      oldText.textContent = '';
      delete root.dataset.morphing;
    };
    incoming.onfinish = clear;
    return clear;
  }, [text]);
  return <span ref={host} className={className} data-tsugi-morph-text data-morph-reserve={reserve}>
    <span className="tsugi-morph-value">{text}</span>
    <span className="tsugi-morph-visual" aria-hidden="true" style={{ filter: `url("#${id}") blur(0.35px)` }}>
      <span ref={oldLayer}/><span ref={newLayer}>{text}</span>
    </span>
    <svg width="0" height="0" aria-hidden="true" focusable="false">
      <defs><filter id={id} x="-20%" y="-50%" width="140%" height="200%" colorInterpolationFilters="sRGB">
        <feColorMatrix type="matrix" values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 255 -140"/>
      </filter></defs>
    </svg>
  </span>;
}
