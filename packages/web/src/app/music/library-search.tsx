import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushDisc, BrushList, BrushPlay, BrushSearch, TsugiIcon } from '@/components/tsugi-icons';
import { ownDirectionalKeys } from '@/lib/input/dispatch';
import type { MusicPlaylist, SavedMusicTrack } from '@/lib/music/library';

const limit = 12;
const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase();

export function MusicLibrarySearch({ collections, tracks, onClose, onOpen, onPlay }: {
  collections: MusicPlaylist[];
  tracks: SavedMusicTrack[];
  onClose(): void;
  onOpen(collection: MusicPlaylist): void;
  onPlay(track: SavedMusicTrack): void;
}) {
  const title = React.useId();
  const dialog = React.useRef<HTMLDialogElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const navigates = React.useCallback((event: KeyboardEvent) => {
    if (event.defaultPrevented || event.isComposing || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return false;
    if (event.target === input.current) return event.key === 'ArrowDown' || event.key === 'ArrowUp';
    return event.target instanceof Element && event.target.matches('[data-music-library-result]') &&
      ['ArrowDown','ArrowUp','Home','End'].includes(event.key);
  }, []);
  React.useEffect(() => ownDirectionalKeys(event =>
    !!dialog.current?.open && event.target instanceof Node && dialog.current.contains(event.target) && navigates(event),
    { insideOverlay:true }), [navigates]);
  const [query, setQuery] = React.useState('');
  const term = React.useDeferredValue(query);
  const result = React.useMemo(() => {
    const words = normalize(term).trim().split(/\s+/u).filter(Boolean);
    if (!words.length) return null;
    const matches = (label: string) => {
      const normalized = normalize(label);
      return words.every(word => normalized.includes(word));
    };
    return {
      collections: collections.filter(collection => matches([collection.name, collection.folder].join(' '))).slice(0, limit + 1),
      tracks: tracks.filter(track => matches([track.title, track.artist, track.album].join(' '))).slice(0, limit + 1),
    };
  }, [collections, tracks, term]);

  React.useEffect(() => {
    const pane = dialog.current;
    const opener = document.activeElement;
    if (pane && !pane.open) pane.showModal();
    input.current?.focus();
    return () => {
      pane?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus({preventScroll:true});
    };
  }, []);

  return <dialog ref={dialog} data-ui="music-library-search" data-spotlight="" data-spotlight-idle={!query.trim()||undefined} className="tsugi-global-settings tsugi-library-search tsugi-music-library-search"
    aria-labelledby={title} onCancel={event => {event.preventDefault();onClose();}}
    onKeyDown={event => {
      if (event.nativeEvent.isComposing) return;
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopPropagation();
        onClose();
        return;
      }
      if (!navigates(event.nativeEvent)) return;
      const options = Array.from(event.currentTarget.querySelectorAll<HTMLButtonElement>('[data-music-library-result]'));
      if (!options.length || (event.target !== input.current && !options.includes(event.target as HTMLButtonElement))) return;
      const position = options.indexOf(event.target as HTMLButtonElement);
      const next = event.key === 'Home' ? options[0] : event.key === 'End' ? options.at(-1)
        : event.key === 'ArrowDown' ? options[Math.min(options.length - 1, position + 1)]
        : position === 0 ? input.current : options[position < 0 ? options.length - 1 : position - 1];
      event.preventDefault();
      event.stopPropagation();
      next?.focus({preventScroll:true});next?.scrollIntoView({block:'nearest',inline:'nearest'});
    }} onClick={event=>{if(event.target===event.currentTarget){const r=event.currentTarget.getBoundingClientRect();if(event.clientX<r.left||event.clientX>r.right||event.clientY<r.top||event.clientY>r.bottom)onClose();}}}>
    <div className="tsugi-spotlight-library-head tsugi-spotlight-entry">
    <header className="tsugi-library-search-heading">
      <div><h2 id={title}><Trans>Search music library</Trans></h2>
        <p><Trans>Find local tracks, saved tracks, and collections.</Trans></p></div>
    </header>
    <div className="tsugi-library-search-controls">
      <label className="tsugi-reading-global tsugi-spotlight-field" data-tsugi-search="compact"><BrushSearch aria-hidden/>
        <input ref={input} type="search" maxLength={200} aria-label={t`Search saved music`} placeholder={t`Track, artist, album, or playlist`}
          value={query} onChange={event => setQuery(event.target.value)} />
      </label>
      <button className="tsugi-library-palette-close tsugi-spotlight-close" type="button" aria-label={t`Close`} aria-keyshortcuts="Escape" onClick={onClose}><TsugiIcon name="close"/></button>
    </div>
    </div>
    <div className="tsugi-spotlight-results">
    {!result && <p className="tsugi-music-library-search-note"><Trans>Start typing to search your collection.</Trans></p>}
    {result && !result.collections.length && !result.tracks.length &&
      <p className="tsugi-music-library-search-note" role="status"><Trans>No saved music matched.</Trans></p>}
    {!!result?.collections.length && <section aria-label={t`Collections`}>
      <h3><Trans>Collections</Trans></h3>
      <ul className="tsugi-library-search-results">
        {result.collections.slice(0,limit).map(collection => <li key={collection.id}>
          <button type="button" className="tsugi-read-row tsugi-library-search-result" data-music-library-result="" onClick={() => onOpen(collection)}>
            <span className="tsugi-music-library-result-copy"><BrushList aria-hidden/><strong>{collection.name}</strong></span>
            <small>{collection.collection?.type === 'album' ? <Trans>Album</Trans>
              : collection.collection?.type === 'artist' ? <Trans>Artist</Trans> : <Trans>Playlist</Trans>}</small>
          </button>
        </li>)}
      </ul>
    </section>}
    {!!result?.tracks.length && <section aria-label={t`Tracks`}>
      <h3><Trans>Tracks</Trans></h3>
      <ul className="tsugi-library-search-results">
        {result.tracks.slice(0,limit).map(track => <li key={JSON.stringify([track.sourceId,track.id])}>
          <button type="button" className="tsugi-read-row tsugi-library-search-result" data-music-library-result="" onClick={() => onPlay(track)}>
            <span className="tsugi-music-library-result-copy"><BrushDisc aria-hidden/>
              <span><strong>{track.title}</strong>{(track.artist || track.album)&&<small>{[track.artist,track.album].filter(Boolean).join(' · ')}</small>}</span>
            </span>
            <BrushPlay aria-hidden/>
          </button>
        </li>)}
      </ul>
    </section>}
    {result && (result.collections.length>limit || result.tracks.length>limit) &&
      <p className="tsugi-music-library-search-note"><Trans>Keep typing to narrow the results.</Trans></p>}
    </div>
    <div className="tsugi-search-palette-keys" aria-hidden="true">
      <span><kbd>↑</kbd><kbd>↓</kbd><Trans>Navigate</Trans></span>
      <span><kbd><Trans>Enter</Trans></kbd><Trans>Open selected</Trans></span>
      <span><kbd><Trans>Esc</Trans></kbd><Trans>Close</Trans></span>
    </div>
  </dialog>;
}
