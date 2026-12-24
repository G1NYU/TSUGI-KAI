import { useEffect, useLayoutEffect, useRef } from 'react';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { selectionTrackRadius } from './selection-track-radius';
import { measureSelectionBox } from './selection-box';

// eslint-disable-next-line lingui/no-unlocalized-strings -- DOM selectors and KeyboardEvent.key values.
const choiceSelector = ':scope > button:not(:disabled,[aria-disabled=true],[hidden],[data-glide-action])';
// eslint-disable-next-line lingui/no-unlocalized-strings -- DOM KeyboardEvent.key values.
const horizontalKeys = ['ArrowLeft', 'ArrowRight', 'Home', 'End'];

/** A persistent marker can reverse in flight. Selection takes effect in the
 * same render; only the marker's painted position and width ease afterward. */
export function SelectionGlide({ kind, selection, keyboard = false }: { kind: 'border' | 'pill'; selection: string; keyboard?: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const last = useRef<{ selection: string; left: number; top: number } | null>(null);
  const stretch = useRef<Animation | undefined>(undefined);
  useEffect(() => {
    const host = ref.current?.parentElement;
    if (!keyboard || !host) return;
    function owns(event: KeyboardEvent) {
      return !!host && !event.defaultPrevented && !event.altKey && !event.ctrlKey && !event.metaKey && !event.shiftKey &&
        horizontalKeys.includes(event.key) && event.target instanceof HTMLButtonElement &&
        event.target.parentElement === host && Array.from(host.querySelectorAll(choiceSelector)).includes(event.target);
    }
    function move(event: KeyboardEvent) {
      if (!owns(event) || !host) return;
      const choices = [...host.querySelectorAll<HTMLButtonElement>(choiceSelector)].filter(button => button.offsetWidth > 0);
      const current = choices.indexOf(event.target as HTMLButtonElement);
      if (current < 0 || choices.length < 2) return;
      event.preventDefault();
      const rtl = getComputedStyle(host).direction === 'rtl';
      const step = event.key === (rtl ? 'ArrowLeft' : 'ArrowRight') ? 1 : -1;
      const next = event.key === 'Home' ? choices[0] : event.key === 'End' ? choices.at(-1)
        : choices[(current + step + choices.length) % choices.length];
      if (next === choices[current]) return;
      next?.focus();
      next?.click();
    }
    const release = ownDirectionalKeys(owns, { insideOverlay: true });
    host.addEventListener('keydown', move);
    return () => { release(); host.removeEventListener('keydown', move); };
  }, [keyboard]);
  useLayoutEffect(() => {
    const marker = ref.current;
    const host = marker?.parentElement;
    if (!marker || !host) return;
    function align() {
      if (!host || !marker) return;
      const button = host.querySelector<HTMLButtonElement>(':scope > button:is([aria-pressed="true"],[aria-current="page"],[aria-current="location"],[aria-selected="true"])');
      if (!button || !button.offsetWidth) {
        marker.hidden = true;
        return;
      }
      marker.hidden = false;
      const inset = 1;
      const railDock = host.classList.contains('tsugi-rail-media');
      const box = document.documentElement.dataset.host === 'desktop'
        ? measureSelectionBox(host, button)
        : { left: button.offsetLeft, top: button.offsetTop, width: button.offsetWidth, height: button.offsetHeight };
      const left = box.left + inset;
      const top = box.top + inset;
      const width = box.width - inset * 2;
      const height = box.height - inset * 2;
      // Use the track's real curvature, including its padding and border.
      // Unboxed groups keep their authored selection style.
      if (document.documentElement.dataset.host === 'desktop') {
        const style = getComputedStyle(host);
        const shortEdge = Math.min(host.offsetWidth, host.offsetHeight);
        const rawRadius = style.borderTopLeftRadius;
        const radius = parseFloat(rawRadius) * (rawRadius.endsWith('%') ? shortEdge / 100 : 1);
        const visibleColor = (color: string) => color !== 'rgba(0, 0, 0, 0)' && color !== 'transparent';
        const rim = parseFloat(style.borderTopWidth) > 0 && visibleColor(style.borderTopColor);
        const painted = visibleColor(style.backgroundColor) || style.backgroundImage !== 'none' || style.boxShadow !== 'none' || rim;
        if (painted && radius > 0 && shortEdge > 0) {
          const trackInset = Math.min(
            parseFloat(style.paddingTop) + parseFloat(style.borderTopWidth),
            parseFloat(style.paddingRight) + parseFloat(style.borderRightWidth),
            parseFloat(style.paddingBottom) + parseFloat(style.borderBottomWidth),
            parseFloat(style.paddingLeft) + parseFloat(style.borderLeftWidth),
          ) + inset;
          marker.style.setProperty('--tsugi-glide-radius', `${selectionTrackRadius(radius, shortEdge, trackInset)}px`);
        } else {
          marker.style.removeProperty('--tsugi-glide-radius');
        }
      }
      const previous = last.current;
      last.current = { selection, left, top };
      if (previous && previous.selection !== selection) {
        stretch.current?.cancel();
        if (document.documentElement.dataset.host !== 'desktop' && previous.top === top && previous.left !== left && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
          // Stretch the paint inside the moving marker. Keep its hit box and alignment fixed.
          marker.style.transformOrigin = left > previous.left ? '0%' : '100%';
          stretch.current = marker.animate(
            [{ scale: '1 1' },
             { scale: '1.15 1' },
             { scale: '1 1' }],
            { duration: 310 }
          );
        }
      }
      if (railDock) {
        // Follow a resizing dock immediately; only a destination change glides.
        if (!previous || previous.selection !== selection) marker.style.transition = '';
        else if (previous.left !== left || previous.top !== top || Math.abs(parseFloat(marker.style.inlineSize) - width) > .01 || Math.abs(parseFloat(marker.style.blockSize) - height) > .01) marker.style.transition = 'none';
      }
      marker.style.transform = `translate3d(${left}px, ${top}px, 0)`;
      marker.style.inlineSize = `${width}px`;
      marker.style.blockSize = `${height}px`;
      if (!marker.dataset.ready) {
        // Commit the initial position before allowing later transitions.
        void marker.offsetWidth;
        marker.dataset.ready = 'true';
      }
    }
    align();
    const observer = new ResizeObserver(align);
    observer.observe(host);
    for (const button of host.querySelectorAll(':scope > button')) observer.observe(button);
    return () => observer.disconnect();
  }, [kind, selection]);
  return <span ref={ref} className="tsugi-selection-glide" data-selection-kind={kind} aria-hidden="true" />;
}
