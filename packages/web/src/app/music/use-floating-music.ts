import React from 'react';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { finiteRange, floatingArtwork, floatingPalette, floatingCommandAllowed, type FloatingSnapshot } from '@/lib/music/floating-player';
import { safeCatalogueLinks } from '@/lib/music/eclipse';
import { parseTransportTheme, type PlayerVisuals } from '@/lib/music/player-visuals';
import type { PlayerPalette } from '@/lib/music/player-theme';
import type { MusicPlayerProps } from './player';
import { nextQueueIndex } from '@/lib/music/queue';

/** The second window never owns playback. Its controls are checked against the current main-player epoch. */
export function useFloatingMusic(p: MusicPlayerProps, palette: PlayerPalette, prefs: Pick<PlayerVisuals, 'seekTheme' | 'seekColor' | 'transportTheme' | 'surfaceTheme' | 'volumeTheme'>, globalPalette: PlayerPalette) {
  const available = !!appBridge()?.musicFloating;
  const taskbarAvailable = available && !!appBridge()?.musicTaskbar;
  const [open, setOpen] = React.useState(false);
  const duration = finiteRange(p.duration, 864000);
  const active = !!p.track && !p.live && p.playbackAllowed === true && !p.error;
  const catalogue = active && appBridge()?.musicFloatingCatalogue && p.openFloatingCatalogue
    ? p.catalogueOpener?.(p.sourceId) : undefined;
  const links = catalogue ? safeCatalogueLinks(p.track, catalogue.catalogueScope) : undefined;
  const artist = links?.artistLinks?.[0];
  const album = links?.albumLink;
  const transportTheme = parseTransportTheme(prefs.transportTheme);
  const sourceLabel = active && prefs.surfaceTheme === 'frosted' ? [p.sourceName,p.quality].filter(Boolean).join(' · ').slice(0,512) : '';
  const snapshot: FloatingSnapshot = {
    epoch: p.playbackEpoch ?? 0, available: active, title: active ? p.track!.title.slice(0, 512) : '',
    artist: active ? (p.track!.artist ?? '').slice(0, 512) : '', artwork: active ? floatingArtwork(p.track!.artworkURL) : null,
    ...(artist ? { catalogueArtist: artist.title.slice(0, 512) } : {}),
    ...(album ? { catalogueAlbum: album.title.slice(0, 512) } : {}),
    paused: p.paused, loading: p.loading, duration, position: finiteRange(p.position, duration),
    ...(sourceLabel ? {sourceLabel} : {}),
    transportTheme, surfaceTheme:prefs.surfaceTheme, volumeTheme:prefs.volumeTheme,
    ...(transportTheme !== 'classic' ? { transportAccent: floatingPalette(globalPalette).accent } : {}),
    volume: finiteRange(p.volume, 1), seekTheme: prefs.seekTheme, seekColor: prefs.seekColor, shuffle: p.shuffle, repeat: p.repeat, palette: floatingPalette(palette),
  };
  // Publish only elapsed seconds and integer volume; no titles or artwork enter the taskbar bridge.
  const epoch=snapshot.epoch, loading=p.loading, paused=p.paused;
  const canNext=nextQueueIndex(p.queue,p.index,p.shuffle,p.repeat,()=>0)>=0;
  const elapsed = Math.floor(snapshot.position);
  const knownDuration = finiteRange(p.mediaDuration, 864000);
  const progress = !loading && knownDuration > 0
    ? Math.min(10_000, Math.round(10_000 * elapsed / knownDuration)) : null;
  const volumePercent = Math.round(snapshot.volume * 100);
  React.useEffect(()=>{
    if(!taskbarAvailable)return;
    appBridge()?.send({type:'music-taskbar-state',state:active?{epoch,loading,paused,next:canNext,progress,volumePercent}:null});
  },[taskbarAvailable,active,epoch,loading,paused,canNext,progress,volumePercent]);
  React.useEffect(()=>{
    if(!taskbarAvailable)return;
    return()=>appBridge()?.send({type:'music-taskbar-state',state:null});
  },[taskbarAvailable]);
  const current = React.useRef({ p, snapshot, artist, album });
  current.current = { p, snapshot, artist, album };
  const sent = React.useRef('');
  React.useEffect(() => {
    const bridge = appBridge();
    if (!bridge?.musicFloating) return;
    return bridge.subscribe(message => {
      if (message.type === 'music-floating') {
        sent.current = '';
        setOpen(message.value);
      }
      if (message.type !== 'music-floating-command') return;
      const { p: player, snapshot: now, artist, album } = current.current;
      if (!floatingCommandAllowed(message.epoch, message.command, now)) return;
      const command = message.command;
      switch (command.action) {
        case 'open-artist': case 'open-album': {
          const link=command.action==='open-artist'?artist:album;
          if(link && player.openFloatingCatalogue?.({id:link.id,type:link.kind,title:link.title})) {
            bridge.send({type:'music-floating',value:false});
          }
          break;
        }
        case 'toggle': player.onToggle(); break;
        case 'previous': player.onPrevious(); break;
        case 'next': player.onNext(); break;
        case 'seek': player.onSeek(command.value); break;
        case 'volume': player.onVolume(command.value); break;
        case 'shuffle': player.onShuffle(!player.shuffle); break;
        case 'repeat': player.onRepeat(player.repeat === 'off' ? 'all' : player.repeat === 'all' ? 'one' : 'off'); break;
      }
    });
  }, []);
  React.useEffect(() => {
    if (!open || !available) return;
    const serialized = JSON.stringify(snapshot);
    if (serialized === sent.current) return;
    sent.current = serialized;
    appBridge()?.send({ type: 'music-floating-state', snapshot });
  }, [open, available, snapshot]);
  return { available, open, toggle: () => appBridge()?.send({ type: 'music-floating', value: !open }) };
}
