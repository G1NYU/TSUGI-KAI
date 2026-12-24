import React from 'react';
import { t } from '@lingui/core/macro';
import { WatchIcon } from './watch-icons';
import './watch-appearance.css';
import './hero-quick-search.css';

// An ephemeral, one-use hint; the Home entry may remount on compact Back.
// The Spotlight owns focus restoration so its native dialog cannot override it.
let heroSearchInvoker = false;
export function consumeHeroSearchInvoker() {
  const value = heroSearchInvoker;
  heroSearchInvoker = false;
  return value;
}

/** The original Watch Home icon-to-input search, shared by both movie hubs. */
export function HeroQuickSearch({ onSearch, kai = false }: {
  onSearch: (query: string, form: HTMLFormElement) => void;
  kai?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const form = React.useRef<HTMLFormElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  React.useEffect(() => {
    if (!kai || !open) return;
    function outside(event: PointerEvent) {
      if (!(event.target instanceof Node) || form.current?.contains(event.target)) return;
      setOpen(false);
      if (document.activeElement === input.current) input.current?.blur();
    }
    document.addEventListener('pointerdown', outside, true);
    return () => document.removeEventListener('pointerdown', outside, true);
  }, [kai, open]);
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return <form ref={form} className="watch-quick" data-open={open} data-ui={kai ? 'hero-quick-search' : undefined}
    onPointerDown={kai ? event => event.stopPropagation() : undefined}
    onBlur={kai ? event => { if (!event.currentTarget.contains(event.relatedTarget)) setOpen(false); } : undefined}
    onSubmit={event => {
      event.preventDefault();
      const query = input.current?.value.trim() ?? '';
      if (kai) {
        heroSearchInvoker = true;
        if (input.current) input.current.value = '';
        close();
      } else setOpen(false);
      onSearch(query, event.currentTarget);
    }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} aria-label={t`Search titles`}
      title={t`Search titles`} data-no-liquid-glass={kai ? '' : undefined}
      onClick={() => {
        if (open) close();
        else {
          setOpen(true);
          // Focus after the hidden field is exposed to keyboard and assistive tech.
          requestAnimationFrame(() => { if (!kai || form.current?.dataset.open === 'true') input.current?.focus({ preventScroll: true }); });
        }
      }}><WatchIcon name="Search" /></button>
    <input id={id} type="search" maxLength={512} tabIndex={open ? 0 : -1} aria-hidden={!open || undefined}
      ref={input} aria-label={t`Search titles`} placeholder={t`Search titles`} autoComplete="off" enterKeyHint="search"
      onKeyDown={event => { if (event.key === 'Escape' && !event.nativeEvent.isComposing) { event.preventDefault(); event.stopPropagation(); close(); } }} />
  </form>;
}
