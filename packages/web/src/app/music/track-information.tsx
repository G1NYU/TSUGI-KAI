import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import type { AudioBadge } from '@/lib/music/audio-format';
import { safeCatalogueLinks, type EclipseCatalogItem, type EclipseTrack } from '@/lib/music/eclipse';
import type { CardContextAction } from '@/components/media/card-context-menu';
import type { OpenCatalogue } from './queue-track-menu';
import { useNativeMusicDialog } from './use-native-music-dialog';
import { MusicBrainzLookup } from './musicbrainz-lookup';
import { musicBrainzSearchQuery } from '@/lib/music/musicbrainz';

export type TrackInformationState = {
  track: EclipseTrack;
  sourceName: string;
  opener?: HTMLElement;
  catalogue?: OpenCatalogue;
  addToPlaylist?:CardContextAction;
  badges: AudioBadge[];
  recordingLookup: boolean;
  playlists: { id: string; name: string; count: number }[];
};

function formattedDuration(seconds?: number) {
  if (typeof seconds !== 'number' || !Number.isFinite(seconds) || seconds <= 0 || seconds > 86400) return;
  const total = Math.floor(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor(total / 60) % 60;
  const rest = String(total % 60).padStart(2, '0');
  return hours ? hours + ':' + String(minutes).padStart(2, '0') + ':' + rest : minutes + ':' + rest;
}

export function TrackInformation({ state, onClose, onOpenPlaylist }: {
  state: TrackInformationState; onClose(): void; onOpenPlaylist(id: string): void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const { track, catalogue, sourceName, badges } = state;
  const credits = catalogue ? safeCatalogueLinks(track, catalogue.catalogueScope) : {};
  const duration = formattedDuration(track.duration);
  const lookup = { kind: 'recording', title: track.title, artist: track.artist, isrc: track.isrc } as const;
  useNativeMusicDialog(dialog, state.opener);
  const go = (item: EclipseCatalogItem) => { onClose(); catalogue?.(item); };
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-track-download tsugi-track-info-dialog" aria-label={t`Track details`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2><Trans>Track details</Trans></h2><button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Close</Trans></button></header>
    <p className="tsugi-track-download-title break-words">{track.title}</p>
    <dl className="tsugi-track-info-facts">
      {credits.artistLinks?.length ? <div><dt><Trans>Credited artists</Trans></dt><dd className="flex flex-wrap gap-2">
        {credits.artistLinks.map(credit => <button key={credit.id} type="button" className="tsugi-read-action"
          onClick={() => go({ id: credit.id, type: 'artist', title: credit.title })}>{credit.title}</button>)}
      </dd></div> : track.artist && <div><dt><Trans>Artist</Trans></dt><dd>{track.artist}</dd></div>}
      {(credits.albumLink || track.album) && <div><dt><Trans>Album</Trans></dt><dd>{credits.albumLink
        ? <button type="button" className="tsugi-read-action" onClick={() => { const album = credits.albumLink; if (album) go({ id: album.id, type: 'album', title: album.title }); }}>{credits.albumLink.title}</button>
        : track.album}</dd></div>}
      <div><dt><Trans>Source</Trans></dt><dd>{sourceName}</dd></div>
      {duration && <div><dt><Trans>Duration</Trans></dt><dd className="tabular-nums">{duration}</dd></div>}
      {track.recordingType && <div><dt><Trans>Recording type</Trans></dt><dd>{track.recordingType === 'video' ? <Trans>Music video</Trans> : <Trans>Song</Trans>}</dd></div>}
      {badges.length > 0 && <div><dt><Trans>Audio format</Trans></dt><dd>{badges.map(badge => badge.label).join(' · ')}</dd></div>}
    </dl>
    {state.addToPlaylist&&<button type="button" className="tsugi-read-action mt-3" onClick={()=>{onClose();state.addToPlaylist?.runWithOpener?.(state.opener);}}><Trans>Add to playlist</Trans></button>}
    {state.playlists.length > 0 && <section aria-label={t`In your playlists`} className="tsugi-track-info-membership mt-4">
      <h3 className="mb-2"><Trans>In your playlists</Trans></h3>
      <div className="flex flex-wrap gap-2">
        {state.playlists.map(({ id, name, count }) => <button key={id} type="button" className="tsugi-read-action"
          onClick={() => onOpenPlaylist(id)}>{name}{count > 1 && <small><Trans>{count} occurrences</Trans></small>}</button>)}
      </div>
    </section>}
    {state.recordingLookup && musicBrainzSearchQuery(lookup) && <MusicBrainzLookup lookup={lookup} />}
  </dialog>;
}
