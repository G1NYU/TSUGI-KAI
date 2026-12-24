import { useReducedMotionPreference as useCinematicReducedMotion } from '@/lib/reduced-motion';
export { useCinematicReducedMotion };
import React from 'react';
import { motion } from 'motion/react';
import type { IconType } from 'react-icons';
import { ownDirectionalKeys } from '@/lib/input/dispatch';

// eslint-disable-next-line lingui/no-unlocalized-strings -- DOM KeyboardEvent.key values.
const directions = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];
export function isCinematicDirection(event: Pick<KeyboardEvent, 'key' | 'altKey' | 'ctrlKey' | 'metaKey' | 'defaultPrevented'>) {
  return !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey && directions.includes(event.key);
}

export function useCinematicDirections<T extends HTMLElement>() {
  const ref = React.useRef<T>(null);
  React.useEffect(() => ownDirectionalKeys(event =>
    isCinematicDirection(event) && event.target instanceof Node && !!ref.current?.contains(event.target)), []);
  return ref;
}

export function moveCinematicCarousel(event: React.KeyboardEvent<HTMLDivElement>) {
  if (!isCinematicDirection(event)) return;
  const buttons = [...event.currentTarget.querySelectorAll('button')];
  const index = buttons.indexOf(event.target as HTMLButtonElement);
  if (index < 0) return;
  event.preventDefault();
  const next = event.key === 'Home' ? 0 : event.key === 'End' ? buttons.length - 1
    : (index + buttons.length + (event.key === 'ArrowRight' ? 1 : -1)) % buttons.length;
  buttons[next]?.focus({ preventScroll: true });
  buttons[next]?.click();
}

/** Both glyphs stay mounted; visible text/accessible labels change immediately. */
export function CinematicSwitchGlyph({ active, idle: Idle, engaged: Engaged }: {
  active: boolean; idle: IconType; engaged: IconType;
}) {
  const still = useCinematicReducedMotion();
  const shown = { opacity: 1, scale: 1, filter: 'blur(0px)' };
  const hidden = { opacity: 0, scale: .25, filter: 'blur(4px)' };
  const transition = still ? { duration: 0 } : { type: 'spring' as const, duration: .3, bounce: 0 };
  return <span className="oto-cinematic-switch-glyph" aria-hidden="true" data-engaged={active}>
    <motion.span initial={false} animate={active ? hidden : shown} transition={transition}><Idle /></motion.span>
    <motion.span initial={false} animate={active ? shown : hidden} transition={transition}><Engaged /></motion.span>
  </span>;
}
