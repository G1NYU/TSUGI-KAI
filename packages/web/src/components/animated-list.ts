// Adapted from Magic UI Animated List (MIT). See public/licenses/magic-ui.txt.
import { useMediaQuery } from '@aiostreams/ui/hooks/media-query';
import type { MotionProps } from 'motion/react';

const ACTIVE = { scale: 1, opacity: 1, originY: 0 };
const ENTER = { scale: 0.94, opacity: 0.78, originY: 0 };

/** Paint only: never defer mounting, reverse order, or animate moves/removals. */
export function useAnimatedList() {
  const allowsMotion = useMediaQuery('(prefers-reduced-motion: no-preference) and (forced-colors: none)');
  return (index: number, enabled = true): MotionProps & { 'data-list-entrance'?: string } => {
    if (!allowsMotion || !enabled || index >= 5) return { initial: false, animate: ACTIVE, transition: { duration: 0 } };
    const delay = index * 45;
    return {
      'data-list-entrance': String(delay),
      initial: ENTER,
      animate: ACTIVE,
      transition: { type: 'spring', stiffness: 350, damping: 40, delay: delay / 1000 },
    };
  };
}
