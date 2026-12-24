import React from 'react';
import { useNativeMusicDialog } from './use-native-music-dialog';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { editMusicPlaylistDetails, musicPlaylistCoverArt, musicPlaylistCoverChoices, type MusicPlaylist } from '@/lib/music/library';
import { MusicArtwork } from './music-artwork';

export function EditPlaylistDetails({ playlist, onSave, onClose }: {
  playlist: MusicPlaylist; onSave(playlist: MusicPlaylist): boolean; onClose(): void;
}) {
  const dialog = React.useRef<HTMLDialogElement>(null);
  const [name, setName] = React.useState(playlist.name);
  const [description, setDescription] = React.useState(playlist.description ?? '');
  const [folder, setFolder] = React.useState(playlist.folder ?? '');
  const covers = musicPlaylistCoverChoices(playlist.tracks);
  const [coverIndex, setCoverIndex] = React.useState(() => {
    const current = musicPlaylistCoverArt(playlist.tracks, playlist.coverTrack);
    return current ? covers.findIndex(track => track.artworkURL === current) : -1;
  });
  const selectedCover = covers[coverIndex];
  const [error, setError] = React.useState('');
  useNativeMusicDialog(dialog);
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-track-download" aria-label={t`Edit playlist details`}
    onCancel={event => { event.preventDefault(); onClose(); }}>
    <header><h2><Trans>Edit playlist details</Trans></h2><button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Cancel</Trans></button></header>
    <form className="space-y-3" onSubmit={event => {
      event.preventDefault();
      const saved = editMusicPlaylistDetails(playlist, name, {
        description, folder, ...(selectedCover ? { coverTrack: { id: selectedCover.id, sourceId: selectedCover.sourceId } } : {}),
      });
      if (!saved) setError(t`Use a playlist name and plain text for the description and folder.`);
      else if (onSave(saved)) onClose();
      else setError(t`The playlist changed or couldn’t be saved. Reopen it and try again.`);
    }}>
      <label className="grid gap-1"><span><Trans>Playlist name</Trans></span>
        <input className="tsugi-library-input" maxLength={80} value={name} onChange={event => setName(event.target.value)} />
      </label>
      <label className="grid gap-1"><span><Trans>Description</Trans></span>
        <textarea className="tsugi-library-input" maxLength={500} rows={3} value={description} onChange={event => setDescription(event.target.value)} />
      </label>
      <label className="grid gap-1"><span><Trans>Folder</Trans></span>
        <input className="tsugi-library-input" maxLength={80} value={folder} onChange={event => setFolder(event.target.value)} />
      </label>
      {!!covers.length && <label className="grid gap-1"><span><Trans>Cover artwork</Trans></span>
        <select className="tsugi-read-input" value={coverIndex} onChange={event => setCoverIndex(Number(event.target.value))}>
          <option value={-1}><Trans>Automatic artwork</Trans></option>
          {covers.map((track, index) => <option key={index} value={index}>{track.title}{track.artist ? ' · ' + track.artist : ''}</option>)}
        </select>
        {selectedCover?.artworkURL && <MusicArtwork source={selectedCover.artworkURL} target={160} className="size-12 object-cover" />}
      </label>}
      <button type="submit" className="tsugi-read-action" disabled={!name.trim()}><Trans>Save playlist details</Trans></button>
      {error && <p role="alert" className="text-sm text-amber-200">{error}</p>}
    </form>
  </dialog>;
}
