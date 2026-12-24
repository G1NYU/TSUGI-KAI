import React from 'react';
import { AnimatePresence, animate, motion, useMotionValue } from 'motion/react';
import { useReducedMotionPreference } from '@/lib/reduced-motion';

// Interaction reference: https://www.dqnamo.com/lab/dynamic-button
const ease = [0.23, 1, 0.32, 1] as const;
const defaultContents = 'flex min-w-0 items-center gap-1.5 [&>svg]:size-3.5 [&>svg]:shrink-0';

export function DynamicActionLabel({ label, icon, className }: { label: string; icon?: React.ReactNode; className?: string }) {
  const contents = className ?? defaultContents;
  const reduce = useReducedMotionPreference();
  const width = useMotionValue<number | string>('auto');
  const measure = React.useRef<HTMLSpanElement>(null);
  React.useLayoutEffect(() => {
    const node = measure.current;
    if (!node || reduce) return;
    let animation: ReturnType<typeof animate> | undefined;
    const fit = () => {
      const current = width.get();
      const next = Math.ceil(node.getBoundingClientRect().width);
      if (current === next) return;
      animation?.stop();
      if (typeof current === 'string') width.set(next);
      else animation = animate(width, next, { duration: .24, ease });
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(node);
    return () => { observer.disconnect(); animation?.stop(); };
  }, [label, reduce, width]);
  const content = <>{icon}<span className="min-w-0 truncate">{label}</span></>;
  return <>{reduce ? <span className={contents} aria-hidden="true">{content}</span> : <>
      <motion.span className="relative grid min-w-0 max-w-full overflow-hidden whitespace-nowrap"
        aria-hidden="true" style={{ width }} data-dynamic-action-label="">
        <AnimatePresence initial={false} mode="popLayout">
          <motion.span className={contents} key={label}
            initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
            transition={{ duration: .16, ease }}>{content}</motion.span>
        </AnimatePresence>
      </motion.span>
      <span ref={measure} className={contents + ' invisible pointer-events-none absolute w-max whitespace-nowrap'}
        aria-hidden="true">{content}</span>
    </>}</>;
}
