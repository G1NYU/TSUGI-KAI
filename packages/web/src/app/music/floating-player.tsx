import React from 'react';
import { t } from '@lingui/core/macro';
import { LuPin } from 'react-icons/lu';
import { Trans } from '@lingui/react/macro';
import { BrushDisc, BrushClose, BrushMinus } from '@/components/tsugi-icons';
import { PLAYER_PALETTES, type PlayerPalette } from '@/lib/music/player-theme';
import { floatingBridge, type FloatingAction, type FloatingUpdate } from '@/lib/music/floating-player';
import { parseFrostedChoice, parseSeekColor, parseSeekTheme, parseTransportTheme, seekColorInk } from '@/lib/music/player-visuals';
import { PlayerVisualsProvider } from './player-visuals';
import { Timeline } from './player';
import { Transport } from './transport';
import { VolumeControl } from './volume-control';
import './oto.css';
import './floating-player.css';

/** Detached controls and catalogue handoff; playback and navigation stay in the main window. */
export function FloatingPlayer() {
  const bridge = floatingBridge();
  const [update, setUpdate] = React.useState<FloatingUpdate>({ snapshot: null, pinned: true });
  const [failedArtwork, setFailedArtwork] = React.useState<string | null>(null);
  const snapshot = update.snapshot;
  const palette: PlayerPalette = { ...PLAYER_PALETTES.sumi, ...snapshot?.palette };
  const transportAccent = parseSeekColor(snapshot?.transportAccent);
  const surfaceTheme = parseFrostedChoice(snapshot?.surfaceTheme);
  const volumeTheme = parseFrostedChoice(snapshot?.volumeTheme);
  const enabled = !!snapshot?.available && !snapshot.loading;
  React.useEffect(() => {
    if (!bridge) return;
    const unsubscribe = bridge.subscribe(setUpdate);
    bridge.send({ type: 'ready' });
    return unsubscribe;
  }, [bridge]);
  const command = (value: FloatingAction) => {
    if (enabled && snapshot) bridge?.send({ type: 'control', epoch: snapshot.epoch, command: value });
  };
  const controls = {
    paused: !snapshot?.available || snapshot.paused, loading: !enabled, shuffle: snapshot?.shuffle ?? false,
    repeat: snapshot?.repeat ?? 'off' as const, position: snapshot?.available ? snapshot.position : 0, duration: snapshot?.available ? snapshot.duration : 0,
    onToggle: () => command({ action: 'toggle' }), onNext: () => command({ action: 'next' }),
    onPrevious: () => command({ action: 'previous' }), onShuffle: () => command({ action: 'shuffle' }),
    onRepeat: () => command({ action: 'repeat' }), onSeek: (value: number) => command({ action: 'seek', value }),
  };
  const catalogueArtist=snapshot?.catalogueArtist, catalogueAlbum=snapshot?.catalogueAlbum;
  return <main className="tsugi-floating-player" data-player-surface={surfaceTheme} aria-label={t`Floating Music player`}
      style={{ '--tsugi-ink': palette.foreground, '--tsugi-muted': palette.muted, '--tsugi-bg': palette.canvas,
        '--tsugi-surface': palette.surface, '--tsugi-line': palette.border, '--tsugi-accent': palette.accent,
        '--tsugi-accent-text': palette.accentText, color: palette.foreground } as React.CSSProperties}
      onKeyDown={event => {
        if (event.key === 'Escape') { event.preventDefault(); bridge?.send({ type: 'close' }); }
      }}>
    {surfaceTheme === 'frosted' && snapshot?.artwork && failedArtwork !== snapshot.artwork && <div className="tsugi-floating-frost-art" aria-hidden="true"><img src={snapshot.artwork} alt="" draggable={false} referrerPolicy="no-referrer" crossOrigin="anonymous" /></div>}
    <div className="tsugi-floating-resize" aria-hidden
      onMouseDown={event => {
        if (event.button !== 0) return;
        event.preventDefault();
        const edge = event.clientX <= 12 ? 'nw' : event.clientX >= window.innerWidth - 12 ? 'ne' : 'n';
        bridge?.send({ type: 'resize', edge });
      }}>
      <span /><span />
    </div>
    <header className="tsugi-floating-header" onMouseDown={event => {
      if (event.button !== 0 || (event.target as Element).closest('button')) return;
      event.preventDefault();
      bridge?.send({ type: 'drag' });
    }}>
      <div className="tsugi-floating-track">
        <div className="tsugi-floating-art">
          {snapshot?.artwork && failedArtwork !== snapshot.artwork
            ? <img src={snapshot.artwork} alt="" draggable={false} referrerPolicy="no-referrer" crossOrigin="anonymous" onError={() => setFailedArtwork(snapshot.artwork)} />
            : <BrushDisc aria-hidden />}
        </div>
        <div className="tsugi-floating-track-text">
          <h1 title={snapshot?.title}>{snapshot?.title || t`Nothing playing`}</h1>
          {(snapshot?.artist || catalogueArtist || catalogueAlbum) && <p className="tsugi-floating-byline" title={snapshot?.artist}>
            {catalogueArtist ? <button type="button" className="tsugi-catalogue-link" disabled={!enabled}
              title={catalogueArtist} aria-label={t`Go to artist: ${catalogueArtist}`} onClick={()=>command({action:'open-artist'})}>{catalogueArtist}</button> : <span>{snapshot?.artist}</span>}
            {(snapshot?.artist || catalogueArtist) && catalogueAlbum && <span aria-hidden>·</span>}
            {catalogueAlbum && <button type="button" className="tsugi-catalogue-link" disabled={!enabled}
              title={catalogueAlbum} aria-label={t`Go to album: ${catalogueAlbum}`} onClick={()=>command({action:'open-album'})}>{catalogueAlbum}</button>}
          </p>}
          {surfaceTheme === 'frosted' && snapshot?.sourceLabel && !snapshot.loading && <p className="tsugi-floating-source" title={snapshot.sourceLabel}>{snapshot.sourceLabel}</p>}
          {snapshot?.loading && <p role="status"><Trans>Loading track…</Trans></p>}
        </div>
      </div>
      <div className="tsugi-floating-window-controls">
        <button type="button" className="tsugi-control" data-focus="own" title={t`Always on top`} aria-label={t`Always on top`} aria-pressed={update.pinned}
          onClick={() => bridge?.send({ type: 'pin', value: !update.pinned })}><LuPin aria-hidden /></button>
        <button type="button" className="tsugi-control" data-focus="own" title={t`Minimise player`} aria-label={t`Minimise player`}
          onClick={() => bridge?.send({ type: 'minimize' })}><BrushMinus aria-hidden /></button>
        <button type="button" className="tsugi-control" data-focus="own" data-window-action="close" title={t`Close floating player`} aria-label={t`Close floating player`}
          onClick={() => bridge?.send({ type: 'close' })}><BrushClose aria-hidden /></button>
      </div>
    </header>
    <fieldset disabled={!enabled} className="tsugi-floating-controls" aria-label={t`Playback controls`}>
      <PlayerVisualsProvider value={{ prefs: { surfaceTheme, volumeTheme, seekMotion: false, seekTheme: parseSeekTheme(snapshot?.seekTheme), seekColor: parseSeekColor(snapshot?.seekColor), transportTheme: parseTransportTheme(snapshot?.transportTheme), mascot: 'off' }, urls: null,
        transportAccent: transportAccent ? { accent: transportAccent, accentText: seekColorInk(transportAccent) } : undefined }}>
        <Timeline p={controls} palette={palette} showDuration />
        <Transport p={controls} palette={palette} />
      </PlayerVisualsProvider>
      <div className="tsugi-floating-volume"><VolumeControl compact quiet theme={volumeTheme} value={snapshot?.volume ?? 0} onChange={value => command({ action: 'volume', value })} /></div>
    </fieldset>
  </main>;
}
