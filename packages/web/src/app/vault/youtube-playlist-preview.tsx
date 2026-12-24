import { useEffect, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Plural, Trans } from '@lingui/react/macro';
import { BrushDownload, BrushList } from '@/components/tsugi-icons';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { readVaultPlaylist, VAULT_PLAYLIST_LIMIT, type VaultPlaylistPage, type VaultPlaylistTrack } from './youtube-playlist';

type Props = {
  id:string;
  disabled:boolean;
  onClose:()=>void;
  onDownload:(tracks:VaultPlaylistTrack[])=>void;
};

function duration(seconds: number) {
  const hours = Math.floor(seconds/3600);
  const minutes = Math.floor(seconds/60)%60;
  const tail = String(seconds%60).padStart(2,'0');
  return hours ? [hours,String(minutes).padStart(2,'0'),tail].join(':') : [minutes,tail].join(':');
}

export function VaultYouTubePlaylistPreview({id,disabled,onClose,onDownload}: Props) {
  const [page,setPage] = useState(1);
  const [attempt,setAttempt] = useState(0);
  const [preview,setPreview] = useState<VaultPlaylistPage|null>(null);
  const [selected,setSelected] = useState<Set<string>>(()=>new Set());
  const [busy,setBusy] = useState(true);
  const [problem,setProblem] = useState(false);
  const selectedRef = useRef<Set<string>>(new Set());
  const seenRef = useRef(new Set<string>());
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(()=>{closeRef.current?.focus({preventScroll:true});},[]);
  useEffect(()=>{
    const controller = new AbortController();
    // Collapse a discarded mount before it reaches the native resolver.
    void Promise.resolve().then(()=>{
      controller.signal.throwIfAborted();
      return readVaultPlaylist(requestYouTubeMusic,id,page,controller.signal);
    }).then(result=>{
      if (controller.signal.aborted) return;
      const tracks=result.tracks.filter(track=>!seenRef.current.has(track.id));
      for(const track of tracks) seenRef.current.add(track.id);
      selectedRef.current=new Set([...selectedRef.current,...tracks.map(track=>track.id)]);
      setSelected(selectedRef.current);
      setPreview(previous=>previous?{...result,title:previous.title??result.title,
        tracks:[...previous.tracks,...tracks],skipped:previous.skipped+result.skipped}:result);
      setBusy(false);
    }).catch(()=>{
      if (!controller.signal.aborted) {setProblem(true);setBusy(false);}
    });
    return ()=>controller.abort();
  },[id,page,attempt]);

  const allSelected=!!preview?.tracks.length && selected.size===preview.tracks.length;
  const submit=()=>{
    if(!disabled&&!busy&&preview&&selected.size) onDownload(preview.tracks.filter(track=>selected.has(track.id)));
  };
  return <section className="kura-playlist-preview" aria-labelledby="kura-playlist-heading">
    <header className="kura-playlist-header">
      <div>
        <p className="kura-intake-destination"><BrushList aria-hidden/><Trans>YouTube playlist</Trans></p>
        <h3 id="kura-playlist-heading" dir="auto">{preview?.title||t`Playlist preview`}</h3>
      </div>
      <button ref={closeRef} type="button" className="tsugi-vault-quiet" onClick={onClose} disabled={disabled}><Trans>Close playlist</Trans></button>
    </header>
    {busy&&<p role="status"><Trans>Loading playlist tracks…</Trans></p>}
    {problem&&<div className="kura-playlist-state">
      <p role="alert">{preview?<Trans>Couldn’t load more tracks. Your current selection is still here.</Trans>
        :<Trans>Couldn’t load this playlist. Check the link or try again.</Trans>}</p>
      <button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>{setProblem(false);setBusy(true);setAttempt(n=>n+1);}}><Trans>Try again</Trans></button>
    </div>}
    {preview&&<>
      {preview.skipped>0&&<p className="tsugi-vault-hint"><Plural value={preview.skipped} one="# unavailable entry skipped." other="# unavailable entries skipped."/></p>}
      {preview.limited&&<p className="tsugi-vault-hint"><Trans>Showing the first {VAULT_PLAYLIST_LIMIT} playlist entries.</Trans></p>}
      {preview.tracks.length>0?<div className="kura-playlist-selection">
        <p role="status"><Plural value={selected.size} one="# track selected" other="# tracks selected"/></p>
        <button type="button" className="tsugi-vault-quiet" disabled={disabled}
          onClick={()=>{selectedRef.current=new Set(allSelected?[]:preview.tracks.map(track=>track.id));setSelected(selectedRef.current);}}>
          {allSelected?<Trans>Clear selection</Trans>:<Trans>Select all loaded</Trans>}
        </button>
      </div>:!preview.more&&!busy&&<p role="status"><Trans>No downloadable tracks in this playlist.</Trans></p>}
      {preview.tracks.length>0&&<ol className="kura-playlist-tracks" aria-label={t`Playlist tracks`}>
        {preview.tracks.map(track=><li key={track.id}>
          <label>
            <input type="checkbox" checked={selected.has(track.id)} disabled={disabled} onChange={event=>{
              const next=new Set(selectedRef.current);
              if(event.target.checked)next.add(track.id);else next.delete(track.id);
              selectedRef.current=next;setSelected(next);
            }}/>
            <span className="kura-playlist-index" aria-hidden>{track.position}</span>
            <span dir="auto" className="kura-playlist-title">{track.title}</span>
            {track.seconds!=null&&<span className="kura-playlist-duration" aria-hidden>{duration(track.seconds)}</span>}
          </label>
        </li>)}
      </ol>}
      <div className="kura-playlist-actions">
        <button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled||busy||selected.size===0} onClick={submit}>
          <BrushDownload aria-hidden/>
          <Plural value={selected.size} one="Download # track" other="Download # tracks"/>
        </button>
        {preview.more&&!problem&&<button type="button" className="tsugi-read-action" disabled={disabled||busy} onClick={()=>{setBusy(true);setPage(n=>n+1);}}>
          <Trans>Load more tracks</Trans>
        </button>}
      </div>
    </>}
  </section>;
}
