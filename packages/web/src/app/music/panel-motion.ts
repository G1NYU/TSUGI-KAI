import React from 'react';

// Only mounted panel content animates. No invisible duplicate controls, layout
// animation or deferred dismissal. Slots are fixed presentation states.
export function usePanelViewport<T extends HTMLElement>(slot: string | null, reveal = true) {
  const ref = React.useRef<T>(null);
  const positions = React.useRef(new Map<string, number>());
  const onScroll = React.useCallback((event: React.UIEvent<T>) => {
    if (slot) positions.current.set(slot, event.currentTarget.scrollTop);
  }, [slot]);

  React.useLayoutEffect(() => {
    const node = ref.current;
    if (!node || !slot) return;
    node.scrollTop = positions.current.get(slot) ?? 0;
    const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
    if (!reveal || motion.matches || document.hidden || typeof node.animate !== 'function') return;
    const animation = node.animate([{ opacity: .84 }, { opacity: 1 }],
      { duration: 160, easing: 'cubic-bezier(.22, 1, .36, 1)' });
    const cancel = () => { if (motion.matches || document.hidden) animation.cancel(); };
    motion.addEventListener('change', cancel);
    document.addEventListener('visibilitychange', cancel);
    return () => {
      animation.cancel();
      motion.removeEventListener('change', cancel);
      document.removeEventListener('visibilitychange', cancel);
    };
  }, [slot, reveal]);

  return { ref, onScroll };
}
