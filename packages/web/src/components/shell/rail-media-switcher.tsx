import { useEffect, useLayoutEffect, useRef, type MouseEvent } from 'react';
import { t } from '@lingui/core/macro';
import { WatchIcon, mediaIcons } from './watch-icons';
import type { DesktopAreaActions } from '@/lib/desktop-area';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import { mediaDestinations } from './media-navigation';
import { SelectionGlide } from './selection-glide';
import './rail-media-switcher.css';

type Destination = ReturnType<typeof mediaDestinations>[number]['id'];
type SwitchRequest = { from: string; to: Destination; trigger: HTMLButtonElement; keyboard: boolean; at: number; offsetX: number; offsetY: number };

// The music and Manga rails can stay mounted but hidden, while Vault and
// Watch can mount a new one. Transfer just the most recent navigation intent;
// the route itself remains the sole source of truth for the selected item.
const switched = new WeakMap<Document, SwitchRequest>();
const activeButton = '[aria-current="page"]'; // eslint-disable-line lingui/no-unlocalized-strings -- DOM selector.
const handoffDuration = 1100;
const centerX = (box: DOMRect) => box.left + box.width / 2;
const centerY = (box: DOMRect) => box.top + box.height / 2;

export function RailMediaSwitcher({ area, actions, disabled, className = '', onVideoOpen }: {
  area: 'home' | Destination;
  actions: DesktopAreaActions;
  disabled: boolean;
  className?: string;
  onVideoOpen?: () => void;
}) {
  const ref = useRef<HTMLElement>(null);

  useEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    function direction(event: KeyboardEvent) {
      if (!nav || event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey ||
        !(event.target instanceof HTMLButtonElement) || event.target.parentElement !== nav || event.target.disabled) return;
      const buttons = Array.from(nav.querySelectorAll('button')).filter(button => !button.disabled && button.offsetWidth > 0);
      if (buttons.length < 2) return;
      const vertical = buttons[0].offsetTop !== buttons[1].offsetTop;
      const rtl = getComputedStyle(nav).direction === 'rtl';
      const previous = vertical ? 'ArrowUp' : rtl ? 'ArrowRight' : 'ArrowLeft';
      const next = vertical ? 'ArrowDown' : rtl ? 'ArrowLeft' : 'ArrowRight';
      const current = buttons.indexOf(event.target);
      const target = event.key === 'Home' ? buttons[0] : event.key === 'End' ? buttons.at(-1)
        : event.key === previous ? buttons[(current - 1 + buttons.length) % buttons.length]
        : event.key === next ? buttons[(current + 1) % buttons.length] : undefined;
      return target;
    }
    const release = ownDirectionalKeys(event => !!direction(event));
    function moveFocus(event: KeyboardEvent) {
      const target = direction(event);
      if (target) {
        event.preventDefault();
        target.focus();
      }
    }
    nav.addEventListener('keydown', moveFocus);
    return () => { release(); nav.removeEventListener('keydown', moveFocus); };
  }, []);

  useLayoutEffect(() => {
    const nav = ref.current;
    if (!nav) return;
    const doc = nav.ownerDocument;
    function arrive() {
      if (!nav || nav.closest('[hidden],[inert]') || !nav.offsetWidth) return;
      const pending = switched.get(doc);
      if (!pending) return;
      if (performance.now() - pending.at > handoffDuration) {
        switched.delete(doc);
        return;
      }
      if (pending.to !== area) return;
      const current = nav.querySelector<HTMLButtonElement>(activeButton);
      if (!current || current.disabled || !current.offsetWidth) return;
      switched.delete(doc);

      const from = Array.from(nav.querySelectorAll('button')).find(button => button.dataset.name === pending.from);
      const marker = nav.querySelector<HTMLElement>('.tsugi-selection-glide');
      const view = doc.defaultView;
      const reduce = view?.matchMedia('(prefers-reduced-motion: reduce)').matches;
      const forcedColors = view?.matchMedia('(forced-colors: active)').matches;
      if (marker && from && !reduce && !forcedColors) {
        const ease = getComputedStyle(marker).getPropertyValue('--tsugi-feedback-ease').trim() || 'ease-out';
        // On rapid switches, start from the departing pill’s painted position,
        // not from the icon it had not yet reached.
        const departure = from.getBoundingClientRect();
        const arrival = current.getBoundingClientRect();
        const x = centerX(departure) - centerX(arrival) + pending.offsetX;
        const y = centerY(departure) - centerY(arrival) + pending.offsetY;
        marker.animate([
          // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS lengths.
          { translate: `${x}px ${y}px` },
          // eslint-disable-next-line lingui/no-unlocalized-strings -- CSS lengths.
          { translate: '0px 0px' },
        ], { duration: 220, easing: ease });
      }
      if (pending.keyboard && (doc.activeElement === doc.body || doc.activeElement === pending.trigger)) current.focus();
    }
    arrive();
    const observer = new ResizeObserver(arrive);
    observer.observe(nav);
    return () => observer.disconnect();
  }, [area]);

  function request(event: MouseEvent<HTMLButtonElement>, destination: Destination, open: () => void) {
    if (destination !== area) {
      const doc = event.currentTarget.ownerDocument;
      const nav = event.currentTarget.parentElement;
      const selected = nav?.querySelector(activeButton)?.getBoundingClientRect();
      const marker = nav?.querySelector('.tsugi-selection-glide[data-ready]:not([hidden])')?.getBoundingClientRect();
      const next = {
        from: area, to: destination, trigger: event.currentTarget, keyboard: event.detail === 0, at: performance.now(),
        offsetX: selected && marker ? centerX(marker) - centerX(selected) : 0,
        offsetY: selected && marker ? centerY(marker) - centerY(selected) : 0,
      };
      switched.set(doc, next);
      // A route may open a chooser instead of a rail. Do not retain its
      // previous trigger once this short-lived handoff can no longer be used.
      setTimeout(() => { if (switched.get(doc) === next) switched.delete(doc); }, handoffDuration);
    }
    if (destination === 'video' && onVideoOpen) onVideoOpen();
    else open();
  }

  return <nav ref={ref} className={'tsugi-rail-media ' + className} data-selection-glide="pill"
    aria-label={t({ id: 'Media sections', message: 'Media sections' })}>
    {mediaDestinations(actions).map(({ id, label, open }) =>
      <button type="button" key={id} data-name={id} disabled={disabled} aria-busy={id==='video'&&actions.moviesEntering||undefined}
        onClick={(event) => request(event,id,open)} aria-current={area === id ? 'page' : undefined}
        title={label} aria-label={label}><WatchIcon name={mediaIcons[id]} className="tsugi-media-icon"/></button>)}
    <SelectionGlide kind="pill" selection={area} />
  </nav>;
}
