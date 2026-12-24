import React from 'react';
import { plural, t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushList, BrushPlay, BrushPlus, BrushTrash } from '@/components/tsugi-icons';
import type { SavedMusicTrack } from '@/lib/music/library';
import {
  SMART_RULES, previewSmartPlaylist, readSmartPlaylists, saveSmartPlaylists, smartPlayableSnapshot,
  type SmartActivity, type SmartPlaylist, type SmartRule, type SmartTrack,
} from '@/lib/music/smart-playlists';

const PREVIEW_PAGE = 30;

export function SmartPlaylists({ tracks, activity, rememberHistory, sources, onPlay, onQueue }: {
  tracks: SmartTrack[];
  activity: SmartActivity;
  rememberHistory: boolean;
  sources: readonly { id: string; name: string }[];
  onPlay?: (tracks: SavedMusicTrack[]) => void;
  onQueue?: (tracks: SavedMusicTrack[]) => void;
}) {
  const [lists, setLists] = React.useState(readSmartPlaylists);
  const [selected, setSelected] = React.useState('');
  const [name, setName] = React.useState('');
  const [rules, setRules] = React.useState<SmartRule[]>([]);
  const [visible, setVisible] = React.useState(PREVIEW_PAGE);
  const [notice, setNotice] = React.useState('');
  const [error, setError] = React.useState('');
  const nameInput = React.useRef<HTMLInputElement>(null);
  const historyBlocked = !rememberHistory && rules.includes('unplayed');
  const preview = historyBlocked ? [] : previewSmartPlaylist(tracks, rules, activity, Date.now());
  const available = preview.reduce((count, item) => count + Number(item.available), 0);
  const unavailable = preview.length - available;
  const canPlay = available > 0 && available <= 1000;
  const canSave = !!name.trim() && rules.length > 0 && !historyBlocked && (selected !== '' || lists.length < 50);
  const current = lists.find(list => list.id === selected);
  const labels = { liked: t`Liked`, recent: t`Recently added (30 days)`, unplayed: t`Unplayed`, local: t`Local files` };

  function select(list?: SmartPlaylist) {
    setSelected(list?.id ?? '');
    setName(list?.name ?? '');
    setRules(list?.rules ?? []);
    setVisible(PREVIEW_PAGE);
    setNotice('');
    setError('');
  }

  function persist(next: SmartPlaylist[]): boolean {
    const saved = saveSmartPlaylists(next);
    if (!saved) { setError(t`Could not save your smart playlists. Check available storage.`); return false; }
    setLists(saved);
    setError('');
    return true;
  }

  return <section aria-label={t`Smart playlists`}>
    <header className="tsugi-library-section-head"><h2><Trans>Smart playlists</Trans></h2></header>
    <p className="tsugi-library-muted mb-4"><Trans>Save rules, not copies of tracks. Only Play and Add to queue change playback.</Trans></p>
    <div className="tsugi-collection-actions mb-5">
      <label className="grid gap-1 w-full min-w-0 max-w-xs"><span><Trans>Saved rules</Trans></span>
        <select className="tsugi-library-input w-full min-w-0" aria-label={t`Saved smart playlists`} value={selected} onChange={event => select(lists.find(list => list.id === event.target.value))}>
          <option value=""><Trans>New smart playlist</Trans></option>
          {lists.map(list => <option key={list.id} value={list.id}>{list.name}</option>)}
        </select>
      </label>
      {current && <button className="tsugi-read-action self-end" type="button" onClick={() => { select(); nameInput.current?.focus(); }}><BrushPlus aria-hidden/><Trans>New</Trans></button>}
    </div>
    <form className="grid gap-4 mb-5" onSubmit={event => {
      event.preventDefault();
      if (!canSave) return;
      const next = { id: selected || crypto.randomUUID(), name: name.trim(), rules };
      if (!persist(current ? lists.map(list => list.id === next.id ? next : list) : [...lists, next])) return;
      select(next);
      setNotice(t`Smart playlist saved.`);
    }}>
      <label className="grid gap-1 w-full min-w-0 max-w-xs"><span><Trans>Playlist name</Trans></span><input ref={nameInput} className="tsugi-library-input w-full min-w-0" value={name} onChange={event => setName(event.target.value)} maxLength={80}/></label>
      <fieldset className="min-w-0">
        <legend className="mb-2"><Trans>Match all selected rules</Trans></legend>
        <div className="flex flex-wrap gap-x-6 gap-y-3">
          {SMART_RULES.map(rule => <label key={rule} className="flex items-center gap-2">
            <input type="checkbox" checked={rules.includes(rule)} disabled={rule === 'unplayed' && !rememberHistory && !rules.includes(rule)}
              onChange={event => { setRules(next => event.target.checked ? [...next, rule] : next.filter(item => item !== rule)); setVisible(PREVIEW_PAGE); setNotice(''); }}/>
            <span>{labels[rule]}</span>
          </label>)}
        </div>
        {rules.includes('recent') && <p className="tsugi-library-muted mt-2"><Trans>Uses the date TSUGI first saw the track in your library.</Trans></p>}
        {!rememberHistory && <p className="tsugi-library-muted mt-2"><Trans>To use Unplayed, turn on “Remember my music sources on this device” in Music settings.</Trans></p>}
      </fieldset>
      <section aria-label={t`Smart playlist preview`}>
        <div className="tsugi-library-section-head"><h3><Trans>Preview</Trans></h3>
          <span className="tsugi-library-muted" role="status">{plural(preview.length, { one: '# match', other: '# matches' })}{unavailable > 0 && <> · {plural(unavailable, { one: '# unavailable', other: '# unavailable' })}</>}</span></div>
        {!preview.length && <p className="tsugi-library-muted">{historyBlocked ? <Trans>Enable remembered listening before previewing this rule.</Trans> : rules.length ? <Trans>No tracks match these rules.</Trans> : <Trans>Select a rule to preview matching tracks.</Trans>}</p>}
        {preview.length > 0 && <ul className="divide-y divide-[var(--tsugi-line)]">{preview.slice(0, visible).map(({ key, track, local, available }) =>
          <li key={key} className="flex items-center gap-3 justify-between py-2"><div className="min-w-0"><div className="truncate" title={track.title}>{track.title}</div>{track.artist && <div className="truncate text-xs tsugi-library-muted" title={track.artist}>{track.artist}</div>}</div>
            <span className="text-right text-xs tsugi-library-muted shrink-0 max-w-[45%] break-words">{local ? <Trans>Local file</Trans> : sources.find(source => source.id === track.sourceId)?.name ?? (track.sourceId ? <Trans>Original source</Trans> : <Trans>No linked source</Trans>)}{!available && <span className="block"><Trans>Unavailable</Trans></span>}</span></li>)}</ul>}
        {preview.length > visible && <button type="button" className="tsugi-read-action mt-2" onClick={() => setVisible(value => value + PREVIEW_PAGE)}><Trans>Show more matches</Trans></button>}
      </section>
      {available > 1000 && <p className="tsugi-library-muted"><Trans>Use a narrower rule to play or queue up to 1,000 tracks.</Trans></p>}
      <div className="tsugi-collection-actions">
        <button type="submit" className="tsugi-collection-primary" disabled={!canSave}><BrushList aria-hidden/><Trans>Save rules</Trans></button>
        {onPlay && <button type="button" className="tsugi-read-action" disabled={!canPlay} onClick={() => onPlay(smartPlayableSnapshot(preview))}><BrushPlay aria-hidden/><Trans>Play available</Trans></button>}
        {onQueue && <button type="button" className="tsugi-read-action" disabled={!canPlay} onClick={() => onQueue(smartPlayableSnapshot(preview))}><BrushPlus aria-hidden/><Trans>Add available to queue</Trans></button>}
        {current && <button type="button" className="tsugi-read-action" onClick={() => {
          if (!persist(lists.filter(list => list.id !== current.id))) return;
          select(); setNotice(t`Smart playlist removed. Library tracks are unchanged.`); nameInput.current?.focus();
        }}><BrushTrash aria-hidden/><Trans>Remove rules</Trans></button>}
      </div>
      {notice && <p className="tsugi-library-muted" role="status">{notice}</p>}
      {error && <p className="tsugi-library-muted" role="alert">{error}</p>}
    </form>
  </section>;
}
