import React from 'react';
import { WatchIcon } from '@/components/shell/watch-icons';
import { FiGlobe } from 'react-icons/fi';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { nativeYouTubeTarget } from '@/lib/music/youtube-music';
import { recentAudioCache, youtubeSession, youtubeQuality, type YouTubeQuality, type YouTubeSessionMode } from '@/lib/music/youtube-session';

export function YouTubeSessionSettings({ trackId, onChanged }: { trackId?: string; onChanged(): void }) {
  const [mode, setMode] = React.useState<YouTubeSessionMode | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [revision, setRevision] = React.useState(0);
  const mounted = React.useRef(false);

  React.useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    setError('');
    youtubeSession(requestYouTubeMusic, 'status', controller.signal).then(value => {
      if (!controller.signal.aborted) setMode(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError(t`Could not check the YouTube session.`);
    });
    return () => { mounted.current = false; controller.abort(); };
  }, [revision]);

  async function change(next: YouTubeSessionMode) {
    if (busy || mode === null || mode === next) return;
    setBusy(true);
    setError('');
    try {
      const result = await youtubeSession(requestYouTubeMusic, next);
      // The native choice has already changed even when this sheet was closed.
      onChanged();
      if (mounted.current) setMode(result);
    } catch {
      if (mounted.current) setError(t`Could not change the YouTube session. Check its status before retrying playback.`);
    } finally {
      if (mounted.current) setBusy(false);
    }
  }

  const trackUrl = trackId && /^[\w-]{11}$/.test(trackId) ? nativeYouTubeTarget(trackId) : 'https://www.youtube.com/';
  return <section aria-labelledby="youtube-session-heading" className="tsugi-source-section">
    <h3 className="tsugi-settings-section-header" id="youtube-session-heading"><FiGlobe aria-hidden/><Trans>YouTube session</Trans></h3>
    <p className="text-sm text-[--tsugi-muted]"><Trans>If YouTube asks you to sign in or verify, open the track in a regular Firefox window and complete that step there. Then let Tsugi use the YouTube session from your most recently used Firefox profile. Private windows and containers are excluded.</Trans></p>
    <p className="text-xs text-[--tsugi-muted]"><Trans>This applies to YouTube playback and, unless you choose a separate setting in Vault, Vault exports until Tsugi closes. The native tool reads Firefox cookies locally; sign-in data is excluded from app settings and backups. YouTube may still refuse access.</Trans></p>
    {(mode !== null || !error) && <p role="status" className="text-sm">
      {mode === 'firefox' ? <Trans>Firefox session selected for this app session.</Trans>
        : mode === 'anonymous' ? <Trans>Anonymous access. No browser session is used.</Trans>
          : <Trans>Checking YouTube session…</Trans>}
    </p>}
    <div className="flex flex-wrap items-center gap-3">
      <a href={trackUrl} target="_blank" rel="noopener noreferrer" className="tsugi-library-action"><Trans>Open YouTube</Trans></a>
      {mode === 'firefox'
        ? <button type="button" className="tsugi-library-action" disabled={busy} onClick={() => void change('anonymous')}><Trans>Stop using Firefox session</Trans></button>
        : <button type="button" className="tsugi-library-action" disabled={busy || mode === null} onClick={() => void change('firefox')}><Trans>Use Firefox for this session</Trans></button>}
    </div>
    {busy && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Changing session…</Trans></p>}
    {error && <div role="alert" className="text-sm text-red-300">
      <p>{error}</p>
      <button type="button" className="tsugi-library-action mt-2" disabled={busy} onClick={() => { setMode(null); setRevision(value => value + 1); }}><Trans>Check session again</Trans></button>
    </div>}
  </section>;
}


/** Same source-section layout and controls as the existing session settings. */
export function RecentAudioSettings() {
  const [enabled, setEnabled] = React.useState<boolean | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState('');
  const [revision, setRevision] = React.useState(0);
  const mounted = React.useRef(false);
  React.useEffect(() => {
    mounted.current = true;
    const controller = new AbortController();
    recentAudioCache(requestYouTubeMusic, 'status', controller.signal).then(value => {
      if (!controller.signal.aborted) setEnabled(value);
    }).catch(() => {
      if (!controller.signal.aborted) setError(t`Could not read the recent audio cache setting.`);
    });
    return () => { mounted.current = false; controller.abort(); };
  }, [revision]);
  async function change(next: boolean) {
    if (busy || enabled === null) return;
    setBusy(true); setError('');
    try {
      const value = await recentAudioCache(requestYouTubeMusic, next ? 'enable' : 'disable');
      if (mounted.current) setEnabled(value);
    } catch {
      if (mounted.current) { setEnabled(null); setError(t`Could not change the cache setting. Check its status before trying again.`); }
    } finally { if (mounted.current) setBusy(false); }
  }
  return <section aria-labelledby="recent-audio-heading" className="tsugi-source-section">
    <h3 className="tsugi-settings-section-header" id="recent-audio-heading"><WatchIcon name="Disc" aria-hidden/><Trans>Recent audio cache</Trans></h3>
    <p className="text-sm text-[--tsugi-muted]"><Trans>Keep up to three recently played YouTube Music tracks in memory for faster replay (up to 64 MiB and two minutes). No extra downloads, disk files or saved preference. Only use this for audio you are permitted to retain.</Trans></p>
    <label className="flex items-start gap-3 text-xs text-[--tsugi-muted]">
      <input type="checkbox" className="tsugi-settings-switch" checked={enabled === true} disabled={busy || enabled === null} onChange={event => void change(event.target.checked)} />
      <span><Trans>Keep recent audio in memory for this session</Trans></span>
    </label>
    {busy && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Changing cache setting…</Trans></p>}
    {error && <div role="alert" className="text-sm text-red-300"><p>{error}</p><button type="button" className="tsugi-library-action mt-2" onClick={() => {setError('');setEnabled(null);setRevision(value => value + 1);}}><Trans>Check cache setting again</Trans></button></div>}
  </section>;
}

export function YouTubeQualitySettings({onChanged}:{onChanged():void}) {
  const [quality,setQuality]=React.useState<YouTubeQuality|null>(null);
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState('');
  const [retry,setRetry]=React.useState(0);
  const mounted=React.useRef(false);
  React.useEffect(()=>{
    mounted.current=true;
    const controller=new AbortController();
    youtubeQuality(requestYouTubeMusic,'status',controller.signal).then(choice=>{
      if(!controller.signal.aborted)setQuality(choice);
    }).catch(()=>{
      if(!controller.signal.aborted)setError(t`Could not read YouTube audio quality.`);
    });
    return()=>{mounted.current=false;controller.abort();};
  },[retry]);
  async function change(choice:YouTubeQuality) {
    if(busy||quality===null||choice===quality)return;
    setBusy(true);setError('');
    try {
      const confirmed=await youtubeQuality(requestYouTubeMusic,choice);
      onChanged();
      if(mounted.current)setQuality(confirmed);
    } catch {
      if(mounted.current){setQuality(null);setError(t`Could not change YouTube audio quality.`);}
    } finally {if(mounted.current)setBusy(false);}
  }
  return <section aria-labelledby="youtube-quality-heading" className="tsugi-source-section">
    <h3 className="tsugi-settings-section-header" id="youtube-quality-heading"><WatchIcon name="Disc" aria-hidden/><Trans>YouTube audio quality</Trans></h3>
    <p id="youtube-quality-help" className="text-sm text-[--tsugi-muted]"><Trans>Balanced prefers audio up to 128 kbps when available. Applies from the next YouTube track this session. Downloads and other sources are unchanged.</Trans></p>
    <div role="group" aria-labelledby="youtube-quality-heading" aria-describedby="youtube-quality-help" className="tsugi-source-tabs">
      <button type="button" aria-pressed={quality==='best'} disabled={busy||quality===null} onClick={()=>void change('best')}><Trans>Best available</Trans></button>
      <button type="button" aria-pressed={quality==='balanced'} disabled={busy||quality===null} onClick={()=>void change('balanced')}><Trans>Balanced</Trans></button>
    </div>
    {quality===null&&!error&&<p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Checking audio quality…</Trans></p>}
    {error&&<div role="alert" className="text-sm text-red-300">{error} <button type="button" className="tsugi-library-action"
      onClick={()=>{setError('');setRetry(value=>value+1);}}><Trans>Check again</Trans></button></div>}
  </section>;
}
