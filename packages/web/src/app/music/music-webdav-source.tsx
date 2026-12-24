import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushFolder, BrushPlay, BrushPlug } from '@/components/tsugi-icons';
import { supportsMusicNetwork } from '@/lib/hosts/shell/music-network';
import {
  browseWebDavMusic, connectWebDavMusic, disconnectWebDavMusic, webDavMusicStatus,
  type WebDavEntry, type WebDavListing,
} from '@/lib/hosts/shell/music-webdav';
import type { EclipseTrack } from '@/lib/music/eclipse';

type BrowsePosition = { trail: WebDavEntry[]; listing: WebDavListing };
const root = (listing: WebDavListing): BrowsePosition => ({ trail: [], listing });

export function MusicWebDavSource({ profileId, onPlay, onDisconnect }: {
  profileId: number;
  onPlay(track: EclipseTrack, results: EclipseTrack[]): void;
  onDisconnect?(): void;
}) {
  const heading = React.useId();
  const endpoint = React.useRef<HTMLInputElement>(null);
  const title = React.useRef<HTMLHeadingElement>(null);
  const mounted = React.useRef(false);
  const [available, setAvailable] = React.useState(false);
  const [ready, setReady] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [connected, setConnected] = React.useState(false);
  const [position, setPosition] = React.useState<BrowsePosition | null>(null);

  React.useEffect(() => {
    const supported = supportsMusicNetwork();
    setAvailable(supported);
    if (!supported) return;
    mounted.current = true;
    const controller = new AbortController();
    (async () => {
      try {
        const connected = await webDavMusicStatus(profileId, controller.signal);
        if (controller.signal.aborted) return;
        setConnected(connected);
        if (!connected) return;
        const listing = await browseWebDavMusic(profileId, null, controller.signal);
        if (!controller.signal.aborted) setPosition(root(listing));
      } catch {
        if (!controller.signal.aborted) setError(t`Could not open the WebDAV music folder.`);
      } finally {
        if (!controller.signal.aborted) setReady(true);
      }
    })();
    return () => { mounted.current = false; controller.abort(); };
  }, [profileId]);

  async function run(task: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setError('');
    try { await task(); }
    catch (error) {
      if (mounted.current) setError(error instanceof Error ? error.message : t`The WebDAV server could not be reached.`);
    } finally { if (mounted.current) setBusy(false); }
  }

  function connect(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const fields = new FormData(form);
    const rawPassword = form.elements.namedItem('password');
    if (rawPassword instanceof HTMLInputElement) rawPassword.value = '';
    void run(async () => {
      const listing = await connectWebDavMusic(profileId, String(fields.get('server') ?? '').trim(),
        String(fields.get('username') ?? ''), String(fields.get('password') ?? ''));
      if (mounted.current) {
        setConnected(true);
        setPosition(root(listing));
        requestAnimationFrame(() => title.current?.focus());
      }
    });
  }

  function browse(trail: WebDavEntry[]) {
    void run(async () => {
      const listing = await browseWebDavMusic(profileId, trail.at(-1)?.id ?? null);
      if (mounted.current) {
        setPosition({ trail, listing });
        requestAnimationFrame(() => title.current?.focus());
      }
    });
  }

  function disconnect() {
    void run(async () => {
      await disconnectWebDavMusic(profileId);
      onDisconnect?.();
      if (mounted.current) {
        setPosition(null);
        setConnected(false);
        requestAnimationFrame(() => endpoint.current?.focus());
      }
    });
  }

  if (!available) return null;
  const artist = t`WebDAV`;
  const tracks = position?.listing.entries.filter(entry => !entry.folder)
    .map(entry => ({ id: entry.id, title: entry.name, artist })) ?? [];
  const play = (id: string) => {
    const track = tracks.find(track => track.id === id);
    if (track) onPlay(track, tracks);
  };

  return <section aria-labelledby={heading} className="tsugi-source-section">
    <h3 id={heading} className="tsugi-settings-section-header"><BrushPlug aria-hidden/><Trans>WebDAV music folder</Trans></h3>
    {!connected ? <>
      <p className="text-sm text-[--tsugi-muted]"><Trans>Browse audio in an HTTPS WebDAV folder. Leave both credentials blank for an anonymous share. Passwords are not saved.</Trans></p>
      <form className="grid gap-3" autoComplete="off" onSubmit={connect}>
        <label className="grid min-w-0 gap-1">
          <span><Trans>WebDAV folder URL</Trans></span>
          <span className="tsugi-source-form"><input ref={endpoint} type="url" name="server" required maxLength={2048} className="w-full min-h-11 px-3" placeholder="https://nas.example.com/music/"/></span>
        </label>
        <label className="grid min-w-0 gap-1">
          <span><Trans>WebDAV username</Trans></span>
          <span className="tsugi-source-form"><input type="text" name="username" maxLength={256} className="w-full min-h-11 px-3"/></span>
        </label>
        <label className="grid min-w-0 gap-1">
          <span><Trans>WebDAV password</Trans></span>
          <span className="tsugi-source-form"><input type="password" autoComplete="off" name="password" maxLength={512} className="w-full min-h-11 px-3"/></span>
        </label>
        <button type="submit" className="tsugi-library-action min-h-11 justify-self-start" disabled={busy || !ready}><Trans>Connect WebDAV</Trans></button>
      </form>
    </> : <>
      <div className="flex flex-wrap items-center gap-2">
        {position && position.trail.length > 0 && <button type="button" className="tsugi-library-action min-h-11" disabled={busy}
          onClick={() => browse(position.trail.slice(0, -1))}><Trans>Parent folder</Trans></button>}
        <button type="button" className="tsugi-library-action min-h-11" disabled={busy || !ready} onClick={() => browse(position?.trail ?? [])}><Trans>Refresh folder</Trans></button>
        <button type="button" className="tsugi-library-action min-h-11" disabled={busy || !ready} onClick={disconnect}><Trans>Disconnect WebDAV</Trans></button>
      </div>
      {position && <>
        <h4 ref={title} tabIndex={-1} data-focus="own" data-ui="webdav-folder-title" className="break-words text-sm font-medium">{position.trail.at(-1)?.name ?? t`Music folder`}</h4>
        {!position.listing.entries.length && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>No folders or supported audio files.</Trans></p>}
        {position.listing.truncated && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Showing up to 500 items. Use a smaller folder URL to see other files.</Trans></p>}
        <ul aria-label={t`WebDAV folder contents`} className="grid gap-1">
          {position.listing.entries.map(entry => {
            const name = entry.name;
            return <li key={entry.id} className="min-w-0">
              <button type="button" data-ui="webdav-file-row" className="tsugi-library-action min-h-11 w-full min-w-0 gap-2 text-start"
                aria-label={entry.folder ? t`Open folder ${name}` : t`Play ${name}`} disabled={busy}
                onClick={() => entry.folder ? browse([...position.trail, entry]) : play(entry.id)}>
                {entry.folder ? <BrushFolder aria-hidden className="shrink-0"/> : <BrushPlay aria-hidden className="shrink-0"/>}
                <span className="min-w-0 break-words">{name}</span>
              </button>
            </li>;
          })}
        </ul>
      </>}
    </>}
    {(!ready || busy) && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Opening WebDAV connection…</Trans></p>}
    {error && <p role="alert" className="text-sm text-red-300">{error}</p>}
  </section>;
}
