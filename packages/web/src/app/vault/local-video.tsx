import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { Button } from '@aiostreams/ui/button';
import { useEffect, useMemo, useRef, useState } from 'react';
import { PageSubtitle, PlayerStats, usePlayerPage } from '@/app/player/page';
import { PlayerControls } from '@/features/player/controls';
import { useLatest } from '@/hooks/use-latest';
import { appBridge, ask } from '@/lib/hosts/shell/bridge';
import { appEngine } from '@/lib/hosts/shell/player';
import type { BaseItemDto, SourceInfo } from '@/lib/jellyfin/types';
import { usePlaybackPrefs } from '@/lib/jellyfin/user-config';
import { leaveFullscreen } from '@/lib/playback/fullscreen';
import { usePlayer } from '@/lib/playback/use-player';
import { settings, useSetting } from '@/lib/settings';
import { forgetVaultVideoResume, rememberVaultVideoResume, vaultVideoResume } from './local-video-progress';

const engines = [appEngine];

export function VaultLocalVideo({ id, name, onClose }: { id: string; name: string; onClose: () => void }) {
  const [startMs] = useState(() => vaultVideoResume(id));
  const [ended, setEnded] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const completed = useRef(false);
  const item = useMemo<BaseItemDto>(() => ({ Id: id, Type: 'Movie', Name: name }), [id, name]);
  const source = useMemo<SourceInfo>(() => ({ Id: id }), [id]);
  const { prefs } = usePlaybackPrefs();
  const [subtitleStyle] = useSetting(settings.subtitle.style);

  async function openNative(active: () => boolean) {
    if (!active()) return;
    const request = crypto.randomUUID();
    const answer = await ask({ type: 'vault-video-open', request, id, startMs }, 'vault-video-opened',
      { matches: response => response.request === request, timeoutMs: 10_000 });
    if (active() && answer.accepted !== true) throw new Error(t`Local video unavailable`);
  }

  const player = usePlayer(engines, {
    item, source, url: 'tsugi-vault:' + id, startMs, openNative, thumbnails: false,
    prefs, subtitleStyle, onEnded: () => {
      completed.current = true;
      forgetVaultVideoResume(id);
      setEnded(true);
    },
  });
  const failureButton = useRef<HTMLButtonElement>(null);
  const failure = !!player.state.error || (timedOut && !player.state.started);
  useEffect(() => {
    if (player.state.started || player.state.error) return;
    const timer = window.setTimeout(() => setTimedOut(true), 45_000);
    return () => window.clearTimeout(timer);
  }, [player.state.started, player.state.error]);
  useEffect(() => { if (failure || ended) failureButton.current?.focus(); }, [failure, ended]);
  usePlayerPage();

  function checkpoint() {
    if (!completed.current && player.state.loaded && player.state.started && !player.state.error)
      rememberVaultVideoResume(id, player.playhead.positionMs, player.state.durationMs);
  }
  function close() {
    checkpoint();
    leaveFullscreen();
    onClose();
  }
  const latestClose = useLatest(close);
  const latestCheckpoint = useLatest(checkpoint);
  useEffect(() => {
    const timer = window.setInterval(() => latestCheckpoint.current(), 5000);
    const key = appBridge()?.subscribe(message => {
      if (message.type === 'media-key' && message.key.action === 'stop') latestClose.current();
    });
    const checkpointExit = () => latestCheckpoint.current();
    window.addEventListener('pagehide', checkpointExit);
    return () => {
      window.clearInterval(timer);
      key?.();
      window.removeEventListener('pagehide', checkpointExit);
      checkpointExit();
    };
  }, [latestCheckpoint, latestClose]);

  return <section className="fixed inset-0 text-white" data-page="player" data-ui="vault-local-video" aria-label={name}>
    <PageSubtitle text={player.subtitleText} lift={player.subtitleLift} style={subtitleStyle}/>
    {player.stats && <PlayerStats rows={player.stats.rows}/>}
    {failure || ended
      ? <div className="fixed inset-0 z-20 grid place-items-center bg-black/70 p-6">
          <div className="max-w-md space-y-4 text-center">
            <p role={failure ? 'alert' : 'status'}>{failure
              ? <Trans>This local MP4 could not be played. Check that the download is still in its original folder.</Trans>
              : <Trans>Playback ended.</Trans>}</p>
            <Button ref={failureButton} intent="gray-outline" onClick={close}><Trans>Back to Vault</Trans></Button>
          </div>
        </div>
      : <PlayerControls item={item} player={player} displayTitle={name} caption={t`Saved on this PC`} onBack={close} showAtOpen/>}
  </section>;
}
