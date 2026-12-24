import React from 'react';
import { motion, useSpring } from 'motion/react';
import './home-pointer-light.css';

// Motrix's cubic glass moves its illumination, not the content. The Home desk
// keeps its chosen wallpaper and uses the same bounded, slower horizontal
// response with a tighter vertical travel, without a WebGL scene.
// Reference: agalwood/Motrix 8c33f39c (MIT), desktop-kit/cubic-glass.
export function HomePointerLight({ desk, still }: { desk: React.RefObject<HTMLElement | null>; still: boolean }) {
  const x = useSpring(0, { stiffness: 9, damping: 6 });
  const y = useSpring(0, { stiffness: 36, damping: 12 });

  React.useEffect(() => {
    const node = desk.current;
    if (!node) return;
    const available = window.matchMedia('(hover: hover) and (pointer: fine) and (prefers-reduced-motion: no-preference) and (forced-colors: none) and (min-width: 781px)');
    const reset = () => { x.set(0); y.set(0); };
    const resetImmediately = () => { x.jump(0); y.jump(0); };
    const move = (event: PointerEvent) => {
      if (event.pointerType !== 'mouse' || !available.matches || still) return;
      const horizontal = Math.max(-1, Math.min(1, event.clientX / window.innerWidth * 2 - 1));
      const vertical = Math.max(-1, Math.min(1, event.clientY / window.innerHeight * 2 - 1));
      x.set(horizontal * Math.min(window.innerWidth * 0.21, 420));
      y.set(Math.sign(vertical) * Math.abs(vertical) ** 1.35 * (vertical < 0 ? 32 : 14));
    };
    resetImmediately();
    if (still) return;
    node.addEventListener('pointermove', move, { passive: true });
    node.addEventListener('pointerleave', reset);
    node.addEventListener('pointercancel', reset);
    window.addEventListener('blur', reset);
    available.addEventListener('change', resetImmediately);
    document.addEventListener('visibilitychange', resetImmediately);
    return () => {
      node.removeEventListener('pointermove', move);
      node.removeEventListener('pointerleave', reset);
      node.removeEventListener('pointercancel', reset);
      window.removeEventListener('blur', reset);
      available.removeEventListener('change', resetImmediately);
      document.removeEventListener('visibilitychange', resetImmediately);
    };
  }, [desk, still, x, y]);

  return <motion.div className="tsugi-home-pointer-light" data-ui="home-pointer-light" aria-hidden style={{ x, y }}/>;
}
