import React from 'react';
import { useNativeMusicDialog } from './use-native-music-dialog';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import type { SavedMusicTrack } from '@/lib/music/library';
import type { QueueMode } from '@/lib/music/queue';

export type PlaylistOccurrence = { position: number; track: SavedMusicTrack };

export function SelectPlaylistTracks({ rows, onClose, onQueue, onRemove }: {
  rows: PlaylistOccurrence[];
  onClose(): void;
  onQueue?(entries: PlaylistOccurrence[], mode: QueueMode): boolean;
  onRemove(entries: PlaylistOccurrence[]): boolean;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const review = React.useRef<HTMLButtonElement>(null);
  const back = React.useRef<HTMLButtonElement>(null);
  const [picked, setPicked] = React.useState(new Set<number>());
  const [confirm, setConfirm] = React.useState(false);
  const [failed, setFailed] = React.useState(false);
  const selected = rows.filter(row => picked.has(row.position));
  const selectedCount = selected.length, shownCount = rows.length;
  useNativeMusicDialog(dialog);
  React.useLayoutEffect(() => { if (confirm) back.current?.focus(); }, [confirm]);
  const update = (position: number, checked: boolean) => {
    setFailed(false);
    setPicked(old => {
      const next = new Set(old);
      if (checked) next.add(position);
      else next.delete(position);
      return next;
    });
  };
  const cancelReview = () => {
    setConfirm(false);
    requestAnimationFrame(() => review.current?.focus());
  };
  const queue = (mode: QueueMode) => {
    if (!selected.length || confirm) return;
    if (onQueue?.(selected, mode)) onClose();
    else setFailed(true);
  };
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-track-download" aria-label={t`Select playlist tracks`}
    onCancel={event => { event.preventDefault(); if (confirm) cancelReview(); else onClose(); }}>
    <header><h2><Trans>Select playlist tracks</Trans></h2><button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Close</Trans></button></header>
    <p role="status" className="oto-reference-collection-meta">
      {t`${selectedCount} of ${shownCount} shown tracks selected`}
    </p>
    {!confirm ? <>
      <label className="flex items-center gap-2"><input type="checkbox" checked={selected.length === rows.length} onChange={event => {
        setFailed(false);
        setPicked(new Set(event.target.checked ? rows.map(row => row.position) : []));
      }} /><Trans>Select all shown tracks</Trans></label>
      <ul className="my-3 max-h-[34vh] overflow-y-auto" aria-label={t`Shown playlist tracks`}>
        {rows.map(({ position, track }) => {
          const ordinal = position + 1;
          return <li key={position} className="border-b border-[--tsugi-line]">
          <label className="flex min-h-11 items-center gap-2 py-1">
            <input type="checkbox" checked={picked.has(position)} onChange={event => update(position, event.target.checked)} />
            <span className="tabular-nums text-[--tsugi-muted]" aria-hidden="true">{position + 1}</span>
            <span className="min-w-0 break-words"><span className="block">{track.title}</span><small className="text-[--tsugi-muted]">{track.artist}</small></span>
            <span className="sr-only">{t`Playlist position ${ordinal}`}</span>
          </label>
        </li>;
        })}
      </ul>
      <div className="flex flex-wrap gap-2">
        {onQueue && <><button type="button" className="tsugi-read-action" disabled={!selected.length} onClick={() => queue('append')}><Trans>Queue selected</Trans></button>
          <button type="button" className="tsugi-read-action" disabled={!selected.length} onClick={() => queue('next')}><Trans>Play selected next</Trans></button></>}
        <button ref={review} type="button" className="tsugi-read-action" disabled={!selected.length} onClick={() => { setFailed(false); setConfirm(true); }}><Trans>Review removal</Trans></button>
      </div>
    </> : <section aria-label={t`Confirm playlist track removal`} className="space-y-2">
      <p><Trans>Remove these tracks from this playlist? Other playlists and the playback queue won’t change.</Trans></p>
      <ul className="max-h-[34vh] overflow-y-auto">
        {selected.map(({ position, track }) => <li key={position} className="break-words">{position + 1}. {track.title}</li>)}
      </ul>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tsugi-read-action" ref={back} onClick={cancelReview}><Trans>Back to selection</Trans></button>
        <button type="button" className="tsugi-read-action" onClick={() => {
          if (selected.length && onRemove(selected)) onClose();
          else setFailed(true);
        }}><Trans>Remove selected from playlist</Trans></button>
      </div>
    </section>}
    {failed && <p role="alert" className="oto-reference-collection-meta"><Trans>The playlist changed or couldn’t be updated. Close this selection and try again.</Trans></p>}
  </dialog>;
}
