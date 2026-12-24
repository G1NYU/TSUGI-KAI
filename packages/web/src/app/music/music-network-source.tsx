import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushPlug } from '@/components/tsugi-icons';
import {
  connectMusicNetwork, disconnectMusicNetwork, musicNetworkStatus, searchMusicNetwork, supportsMusicNetwork,
} from '@/lib/hosts/shell/music-network';
import type { EclipseTrack } from '@/lib/music/eclipse';

export function MusicNetworkSource({ profileId, onPlay, onDisconnect }: {
  profileId: number;
  onPlay(track: EclipseTrack, results: EclipseTrack[]): void;
  onDisconnect?(): void;
}) {
  const heading = React.useId();
  const status = React.useId();
  const endpoint = React.useRef<HTMLInputElement>(null);
  const query = React.useRef<HTMLInputElement>(null);
  const [connected, setConnected] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [tracks, setTracks] = React.useState<EclipseTrack[] | null>(null);
  const [available, setAvailable] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const mounted = React.useRef(false);

  React.useEffect(() => {
    setAvailable(supportsMusicNetwork());
    if (!supportsMusicNetwork()) return;
    mounted.current = true;
    const controller = new AbortController();
    musicNetworkStatus(profileId, controller.signal).then(result => { if (!controller.signal.aborted) setConnected(result); })
      .catch(() => { if (!controller.signal.aborted) setError(t`Could not check the music server connection.`); })
      .finally(() => { if (!controller.signal.aborted) setReady(true); });
    return () => { mounted.current = false; controller.abort(); };
  }, [profileId]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (error) { if (mounted.current) setError(error instanceof Error ? error.message : t`The music server could not be reached.`); }
    finally { if (mounted.current) setBusy(false); }
  }

  function connect(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const url = String(fields.get('server') ?? '').trim();
    const key = String(fields.get('api-key') ?? '').trim();
    const keyField = form.elements.namedItem("api-key");
    if (keyField instanceof HTMLInputElement) keyField.value = "";
    void run(async () => {
      await connectMusicNetwork(profileId, url, key);
      if (mounted.current) setConnected(true);
      requestAnimationFrame(() => query.current?.focus());
    });
  }

  function disconnect() {
    void run(async () => {
      await disconnectMusicNetwork(profileId);
      onDisconnect?.();
      if (mounted.current) { setConnected(false); setTracks(null); }
      requestAnimationFrame(() => endpoint.current?.focus());
    });
  }

  function search(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const term = query.current?.value.trim();
    if (!term) return;
    setTracks(null);
    void run(async () => {
      const results = await searchMusicNetwork(profileId, term);
      if (mounted.current) setTracks(results);
    });
  }

  if (!available) return null;
  return <section aria-labelledby={heading} className="tsugi-source-section">
    <h3 id={heading} className="tsugi-settings-section-header"><BrushPlug aria-hidden/><Trans>Subsonic server</Trans></h3>
    {!connected && <p id={status} className="text-sm text-[--tsugi-muted]">
      <Trans>Use an HTTPS OpenSubsonic server that supports API keys and form requests, such as Navidrome. The key stays in this app session and is not saved.</Trans>
    </p>}
    {connected ? <>
      <form className="tsugi-source-form" onSubmit={search}>
        <label className="sr-only" htmlFor={status}><Trans>Search your music server</Trans></label>
        <input ref={query} id={status} type="search" maxLength={256} placeholder={t`Search your music server`} required/>
        <button type="submit" className="tsugi-library-action min-h-11" disabled={busy}><Trans>Search</Trans></button>
      </form>
      <button type="button" className="tsugi-library-action min-h-11 self-start" disabled={busy} onClick={disconnect}><Trans>Disconnect</Trans></button>
    </> : <form onSubmit={connect} autoComplete="off" className="grid gap-3" aria-describedby={status}>
      <label className="grid min-w-0 gap-1">
        <span><Trans>Server address</Trans></span>
        <span className="tsugi-source-form"><input ref={endpoint} name="server" type="url" required maxLength={2048} className="w-full min-h-11 px-3" placeholder="https://music.example.com"/></span>
      </label>
      <label className="grid min-w-0 gap-1">
        <span><Trans>API key</Trans></span>
        <span className="tsugi-source-form"><input name="api-key" type="password" autoComplete="off" required minLength={8} maxLength={256} className="w-full min-h-11 px-3"/></span>
      </label>
      <button type="submit" className="tsugi-library-action min-h-11 justify-self-start" disabled={busy || !ready}><Trans>Connect</Trans></button>
    </form>}
    {(!ready || busy) && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Contacting your music server…</Trans></p>}
    {error && <p role="alert" className="text-sm text-[--tsugi-danger]">{error}</p>}
    {tracks && (tracks.length === 0
      ? <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>No tracks found.</Trans></p>
      : <ul aria-label={t`Music server search results`} className="grid gap-1">
        {tracks.map(track => <li key={track.id}>
          <button type="button" className="tsugi-library-action min-h-11 w-full min-w-0 justify-start text-start" onClick={() => onPlay(track, tracks)}>
            <span className="min-w-0 break-words"><span className="block font-medium">{track.title}</span><span className="block text-xs text-[--tsugi-muted]">{track.artist}</span></span>
          </button>
        </li>)}
      </ul>)}
  </section>;
}
