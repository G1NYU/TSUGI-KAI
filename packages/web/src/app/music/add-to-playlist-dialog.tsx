import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { FiCheck, FiList, FiPlus } from 'react-icons/fi';
import { useNativeMusicDialog } from './use-native-music-dialog';
import type { MusicPlaylist, SavedMusicTrack } from '@/lib/music/library';

export type PlaylistPick = { track: SavedMusicTrack; opener?: HTMLElement };
export type PlaylistDestination = { id: string } | { name: string };

export function AddToPlaylistDialog({pick,lists,onSave,onClose}:{
  pick:PlaylistPick;lists:MusicPlaylist[];onSave(destination:PlaylistDestination):boolean;onClose():void;
}) {
  const dialog=React.useRef<HTMLDialogElement>(null);
  const destinations=lists.filter(list=>!list.collection&&list.id!=='tsugi-saved-tracks');
  const [creating,setCreating]=React.useState(!destinations.length);
  const [name,setName]=React.useState('');
  const [error,setError]=React.useState(false);
  const field=React.useRef<HTMLInputElement>(null);
  useNativeMusicDialog(dialog,pick.opener);
  React.useLayoutEffect(()=>{if(creating)field.current?.focus();},[creating]);
  const save=(destination:PlaylistDestination)=>{
    setError(false);
    if(onSave(destination))onClose();else setError(true);
  };
  return <dialog ref={dialog} className="tsugi-global-settings tsugi-track-download" aria-label={t`Add to playlist`}
    onCancel={event=>{event.preventDefault();onClose();}}>
    <header><h2><Trans>Add to playlist</Trans></h2><button type="button" className="tsugi-read-action" onClick={onClose}><Trans>Cancel</Trans></button></header>
    <p className="tsugi-track-download-title break-words">{pick.track.title}</p>
    {pick.track.artist&&<p className="tsugi-library-muted mb-3 break-words">{pick.track.artist}</p>}
    {!destinations.length&&<p className="tsugi-library-muted mb-3"><Trans>Create your first playlist to add this track.</Trans></p>}
    {!creating&&<ul className="my-3 max-h-[34vh] overflow-y-auto space-y-1" aria-label={t`Choose a playlist`}>
      {destinations.map(list=>{
        const already=list.tracks.some(track=>track.id===pick.track.id&&track.sourceId===pick.track.sourceId);
        return <li key={list.id}><button type="button" className="tsugi-read-action flex w-full min-h-11 items-center gap-2 text-start"
          disabled={already||list.tracks.length>=1000} aria-label={already?list.name+" ("+t`Added`+")":t`Add to playlist`+": "+list.name} onClick={()=>save({id:list.id})}>
          {already?<FiCheck aria-hidden/>:<FiList aria-hidden/>}<span className="min-w-0 flex-1 truncate">{list.name}</span>
          <small className="tsugi-library-muted shrink-0">{already?<Trans>Added</Trans>:list.tracks.length}</small>
        </button></li>;
      })}
    </ul>}
    {creating?<form className="space-y-3" onSubmit={event=>{event.preventDefault();if(name.trim())save({name});}}>
      <label className="grid gap-1"><span><Trans>Playlist name</Trans></span>
        <input ref={field} className="tsugi-library-input" maxLength={80} value={name} onChange={event=>setName(event.target.value)} />
      </label>
      <div className="flex flex-wrap gap-2">
        {!!destinations.length&&<button type="button" className="tsugi-read-action" onClick={()=>setCreating(false)}><Trans>Back to playlists</Trans></button>}
        <button type="submit" className="tsugi-read-action" disabled={!name.trim()}><FiPlus aria-hidden/><Trans>Create playlist and add</Trans></button>
      </div>
    </form>:<button type="button" className="tsugi-read-action" onClick={()=>setCreating(true)}><FiPlus aria-hidden/><Trans>Create playlist</Trans></button>}
    {error&&<p role="alert" className="mt-3 text-sm text-amber-200"><Trans>The playlist could not be updated. Check storage and playlist limits.</Trans></p>}
  </dialog>;
}
