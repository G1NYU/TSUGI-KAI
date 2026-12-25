import React from 'react';
import { t } from '@lingui/core/macro';
import { navigate, to } from '@/lib/paths';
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

/** Kai's hero opens the same connected-server Spotlight as the navigation rail. */
export function KaiHeroSearch() {
  return <div className="watch-quick" data-ui="hero-quick-search">
    <button type="button" aria-label={t`Search titles`} title={t`Search titles`}
      aria-haspopup="dialog" data-no-liquid-glass=""
      onClick={() => {
        heroSearchInvoker = true;
        navigate(to.search(), { keepScroll: true });
      }}><WatchIcon name="Search" /></button>
  </div>;
}

/** The original Watch Home icon-to-input search remains independent of Kai. */
export function HeroQuickSearch({ onSearch }: {
  onSearch: (query: string, form: HTMLFormElement) => void;
}) {
  const [open, setOpen] = React.useState(false);
  const input = React.useRef<HTMLInputElement>(null);
  const trigger = React.useRef<HTMLButtonElement>(null);
  const id = React.useId();
  function close() {
    setOpen(false);
    trigger.current?.focus({ preventScroll: true });
  }

  return <form className="watch-quick" data-open={open}
    onKeyDown={event=>{if(open&&event.key==='Escape'&&!event.nativeEvent.isComposing){event.preventDefault();event.stopPropagation();close();}}}
    onSubmit={event => {
      event.preventDefault();
      const query = input.current?.value.trim() ?? '';
      setOpen(false);
      onSearch(query, event.currentTarget);
    }}>
    <button ref={trigger} type="button" aria-expanded={open} aria-controls={id} aria-label={t`Search titles`}
      title={t`Search titles`}
      onClick={() => {
        if (open) close();
        else {
          setOpen(true);
          // Focus after the hidden field is exposed to keyboard and assistive tech.
          requestAnimationFrame(() => { input.current?.focus({ preventScroll: true }); });
        }
      }}><WatchIcon name="Search" /></button>
    <input id={id} type="search" maxLength={512} tabIndex={open ? 0 : -1} aria-hidden={!open || undefined}
      ref={input} aria-label={t`Search titles`} placeholder={t`Search titles`} autoComplete="off" enterKeyHint="search" />
  </form>;
}
