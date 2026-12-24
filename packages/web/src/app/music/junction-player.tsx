import { CompactSearch } from '@/components/shell/search-controls';
import { BrushHeart, BrushList, BrushLyrics, BrushDisc, BrushClose, BrushBookmark } from '@/components/tsugi-icons';
import React from 'react';
import { FiChevronDown } from 'react-icons/fi';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { VolumeControl } from './volume-control';
import { MusicArtwork, PlayingArtwork } from './music-artwork';
import { PixelMatrix, type MatrixMode } from './pixel-matrix';
import { isReactiveMatrix } from '@/lib/music/pixel-patterns';
import { usesMeasuredSpectrum } from '@/lib/music/spectrum-shapes';
import { isArtVisualMode } from '@/lib/music/art-visuals';
import { AudioBadgeRow } from './audio-badge-row';
import { ORIGINAL_AUDIO_BADGE_PACK, isLightAudioBadgeSurface, type AudioBadgePack } from '@/lib/music/audio-badge-pack';
import './art-visuals.css';
import { PlaybackQueue } from './playback-queue';
import type { MusicPlayerProps } from './player';
import { CatalogueByline, catalogueNavigationActions } from './queue-track-menu';
import { CardContextMenu } from '@/components/media/card-context-menu';
import { Timeline, musicTime } from './player';
import { Transport } from './transport';
import type { PlayerPalette } from '@/lib/music/player-theme';
import { useTrackLyrics, type TrackLyricsSession } from './use-track-lyrics';
import { LyricsPanel } from './lyrics-panel';
import { usePanelViewport } from './panel-motion';
import { ListeningSpirit, useVisuals } from './player-visuals';
import { GalleryCoverFlow } from './gallery-cover-flow';
import { TransportGlyph } from './transport-glyph';
import { TapeDeck } from './tape-deck';
import './native-listening.css';
import './gallery.css';
import './junction-glass.css';
import './nocturne.css';
import './lyrics-focus.css';

/** The source HTML has two block-level title parts. Real recordings do not
 * supply demo line breaks, so split at the nearest word boundary. */
function offcutTitleParts(title: string): string[] {
  const words = title.trim().split(/\s+/);
  if (words.length < 2) return [title];
  let at = 1;
  for (let i = 2; i < words.length; i++) {
    if (Math.abs(words.slice(0,i).join(' ').length - title.length / 2) <
        Math.abs(words.slice(0,at).join(' ').length - title.length / 2)) at = i;
  }
  return [words.slice(0,at).join(' '), words.slice(at).join(' ')];
}

/** Approved native compositions; one existing playback session. */
export function JunctionPlayer({ p, palette, layout, matrixMode, visualColors,readArtworkAccent, lyricSession, badgePack = ORIGINAL_AUDIO_BADGE_PACK, findOpen = false, onCloseFind }: {
  p: MusicPlayerProps;
  palette: PlayerPalette;
  badgePack?: AudioBadgePack;
  layout: 'default' | 'junction' | 'nocturne' | 'offcut' | 'tape';
  matrixMode: MatrixMode;
  visualColors?:readonly string[];
  readArtworkAccent: boolean;
  lyricSession?: TrackLyricsSession;
  findOpen?: boolean;
  onCloseFind?(): void;
}) {
  const song = p.track;
  const classicGlass = useVisuals().prefs.transportTheme === 'classic';
  const [pane, setPane] = React.useState<'lyrics' | 'queue' | null>(layout === 'junction' ? 'lyrics' : null);
  const lyrics = useTrackLyrics(song, p.sourceId ?? p.sourceName, p.mediaDuration, pane === 'lyrics', lyricSession,p.localLyrics);
  const [lyricControlsTarget, setLyricControlsTarget] = React.useState<HTMLDivElement | null>(null);
  const [lyricDetailsOpen, setLyricDetailsOpen] = React.useState(false);
  const lyricDetailsId = React.useId();
  const lyricDetailsTrigger = React.useRef<HTMLButtonElement>(null);
  React.useEffect(() => { if (pane !== 'lyrics') setLyricDetailsOpen(false); }, [pane]);
  const viewport = usePanelViewport<HTMLElement>(pane);
  const deskViewport = usePanelViewport<HTMLDivElement>(pane === 'lyrics' || layout === 'junction' ? pane : null);
  const queueViewport = usePanelViewport<HTMLElement>(pane === 'queue' ? 'queue' : null, false);
  const lyricTrigger = React.useRef<HTMLButtonElement>(null);
  const queueTrigger = React.useRef<HTMLButtonElement>(null);
  const deskLyricsTrigger = React.useRef<HTMLButtonElement>(null);
  const closeLyricsTrigger = React.useRef<HTMLButtonElement>(null);
  const lyricSleeve = React.useRef<HTMLDivElement>(null);
  const hasTrack = !!song;
  React.useLayoutEffect(() => {
    const sleeve = lyricSleeve.current;
    const art = sleeve?.querySelector('.oto-reference-art');
    const actions = closeLyricsTrigger.current?.parentElement;
    if (layout !== 'offcut' || pane !== 'lyrics' || !sleeve || !art || !actions) return;
    // The square cover is height-constrained, so its edge can sit inside its wrapper.
    const align = () => {
      const cover = art.querySelector('.oto-reference-cover')?.getBoundingClientRect();
      if (!cover) return;
      const row = actions.getBoundingClientRect();
      const inset = getComputedStyle(actions).direction === 'rtl' ? row.right - cover.right : cover.left - row.left;
      actions.style.setProperty('--lyric-cover-inset', Math.max(0, inset) + 'px');
    };
    align();
    const observer = new ResizeObserver(align);
    observer.observe(art);
    observer.observe(actions, { box: 'border-box' });
    return () => observer.disconnect();
  }, [layout, pane, hasTrack]);
  const restoreTrigger = React.useRef<'lyrics' | 'queue' | null>(null);
  React.useLayoutEffect(() => {
    const restore = restoreTrigger.current;
    restoreTrigger.current = null;
    if (restore) {
      (layout === 'junction' ? deskLyricsTrigger.current : restore === 'queue' ? queueTrigger.current : lyricTrigger.current)?.focus({ preventScroll: true });
    } else if (pane === 'lyrics' && layout !== 'junction') {
      closeLyricsTrigger.current?.focus({ preventScroll: true });
    }
  }, [pane, layout]);
  const [findQuery, setFindQuery] = React.useState('');
  const findInput = React.useRef<HTMLInputElement>(null);
  React.useLayoutEffect(() => {
    if (findOpen && layout === 'offcut') {
      if (pane === 'lyrics') setPane(null);
      else findInput.current?.focus();
    } else setFindQuery('');
  }, [findOpen, layout, pane]);
  if (!song) return null;
  const order = p.queue.length ? p.queue : [song];
  const query = findQuery.trim().toLocaleLowerCase();
  const shownOrder = order.map((item, at) => ({ item, at })).filter(({item, at}) =>
    !query || [item.title, item.artist, String(at + 1).padStart(2,'0')].some(value => value.toLocaleLowerCase().includes(query)));
  const totalDuration = order.every(item => typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0)
    ? order.reduce((sum,item) => sum + (item.duration ?? 0), 0) : null;
  const titleParts = offcutTitleParts(song.title);
  const fittedTitle = song.title.length > 46 || /[^\s-]{13,}/u.test(song.title);
  const artMode = isArtVisualMode(matrixMode);
  const measuredMatrix = matrixMode === 'wave' || isReactiveMatrix(matrixMode) || artMode;
  const next = p.queue[p.index + 1];
  const closePane = () => {
    restoreTrigger.current = pane;
    setPane(layout === 'junction' ? 'lyrics' : null);
  };
  const selectPane = (value: 'lyrics' | 'queue') => {
    if (value === 'lyrics' && findOpen) onCloseFind?.();
    if (layout !== 'junction' && pane === value) closePane();
    else setPane(value);
  };
  const buttonClass = 'tsugi-control oto-reference-icon';
  const favorite = <button type="button" className={buttonClass} aria-label={t`Favorite`} aria-pressed={p.isFavorite}
    disabled={!p.canFavorite} onClick={p.onFavorite}><BrushHeart aria-hidden fill={p.isFavorite ? palette.accent : 'none'} /></button>;
  const tools = <div className="oto-reference-tools">
    {layout !== 'default' && layout !== 'offcut' && favorite}
    <button ref={lyricTrigger} type="button" className={buttonClass} aria-label={t`Lyrics`} aria-pressed={pane === 'lyrics'} onClick={() => selectPane('lyrics')}><BrushLyrics aria-hidden /></button>
    <button ref={queueTrigger} type="button" className={buttonClass} aria-label={t`Queue`} aria-expanded={pane === 'queue'} onClick={() => selectPane('queue')}><BrushList aria-hidden /></button>
  </div>;
  const deskCompanion = pane === 'lyrics' || layout === 'junction';
  const art = <div className="oto-reference-art">
    {song.artworkURL ? <PlayingArtwork source={song.artworkURL} responsive readable={layout === 'tape' && readArtworkAccent} className="tsugi-junction-art oto-reference-cover" /> :
      <span className="tsugi-junction-art oto-reference-cover oto-reference-placeholder"><BrushDisc aria-hidden /></span>}
    <ListeningSpirit placement={deskCompanion ? 'custom-cover' : 'cover'} />
    {deskCompanion && <ListeningSpirit placement="desk" />}
  </div>;
  const openCurrent=p.catalogueOpener?.(p.sourceId);
  const metadata = <div className="oto-reference-meta" data-long-title={song.title.length > 36}>
    <h1 className="tsugi-track-title tsugi-two-line-title" data-fit-title={fittedTitle} title={song.title}>{song.title}</h1>
    <p className="oto-reference-artist"><CatalogueByline track={song} kind="artist" open={openCurrent}/></p>
    {song.album && <p className="oto-reference-album"><CatalogueByline track={song} kind="album" open={openCurrent}/></p>}
  </div>;
  // All native compositions read the same playback-scoped format metadata.
  const audioBadges = <AudioBadgeRow pack={badgePack} badges={p.audioBadges} sourceName={p.sourceName}
    quality={p.quality} ui={pane === 'lyrics' ? 'lyric-audio-badges' : 'audio-badges'}
    lightSurface={isLightAudioBadgeSurface(palette.canvas)}/>;
  const quality = <div className="oto-reference-quality">{audioBadges}</div>;
  const status = (p.loading || p.error) && <p role={p.error ? 'alert' : 'status'} className="oto-reference-status">{p.error || <Trans>Resolving audio…</Trans>}</p>;
  const lyricPanel = <LyricsPanel state={lyrics} position={p.position} duration={p.duration} onSeek={p.onSeek} focusMode controlsTarget={lyricControlsTarget} />;
  const queuePanel = <section className="oto-reference-queue" {...queueViewport} aria-label={t`Playback queue`}>
    {layout === 'offcut' && <div className="oto-offcut-mode-actions">
      <button type="button" className={buttonClass} aria-label={t`Shuffle`} aria-pressed={p.shuffle} onClick={() => p.onShuffle(!p.shuffle)}><TransportGlyph glass={classicGlass} action="shuffle" /></button>
      <button type="button" className={buttonClass} aria-label={t`Repeat`} aria-pressed={p.repeat !== 'off'} aria-description={p.repeat === 'one' ? t`Repeat one` : p.repeat === 'all' ? t`Repeat all` : t`Repeat off`} onClick={() => p.onRepeat(p.repeat === 'off' ? 'all' : p.repeat === 'all' ? 'one' : 'off')}><TransportGlyph glass={classicGlass} action="repeat" repeatOne={p.repeat === 'one'} /></button>
    </div>}
    <PlaybackQueue p={p} onClose={closePane} grouped automixInHeader /></section>;
  const matrixLabel = matrixMode !== 'off' && <p className="oto-reference-matrix-label">{measuredMatrix && p.visualizerUnavailable ? <Trans>Audio visualization unavailable for this stream</Trans> : measuredMatrix && p.browserMeterUnavailable ? <Trans>Audio levels unavailable · playback continues</Trans> : p.analyser || p.nativeMeterAvailable ? (matrixMode === 'frequency' ? (p.analyser?.context.state === 'running' ? <Trans>Frequency spectrum</Trans> : p.nativeMeterAvailable ? <Trans>Level-history bars · no frequency data</Trans> : <Trans>Waiting for audio data</Trans>) : artMode ? (p.analyser?.context.state === 'running' ? (usesMeasuredSpectrum(matrixMode) ? <Trans>Frequency spectrum</Trans> : <Trans>Audio envelope</Trans>) : p.nativeMeterAvailable ? <Trans>Audio level history</Trans> : <Trans>Waiting for audio data</Trans>) : matrixMode === 'wave' ? <Trans>Audio-reactive dot wave</Trans> : <Trans>Audio-reactive matrix</Trans>) : measuredMatrix ? <Trans>Waiting for audio data</Trans> : <Trans>Ambient matrix</Trans>}</p>;
  return <div data-ui="tsugi-junction" data-layout={layout} data-lyrics-open={pane === 'lyrics'} className="oto-reference-stage">
    {layout !== 'tape' && song.artworkURL && <div className="tsugi-album-backdrop" data-ui="tsugi-album-backdrop" aria-hidden="true">
      <PlayingArtwork source={song.artworkURL} target={544} projection readable={readArtworkAccent} className="size-full object-cover"/>
    </div>}
    {layout !== 'tape' && matrixMode !== 'off' && matrixMode !== 'frequency' && !artMode && <PixelMatrix key={JSON.stringify([p.sourceId, song.id])} mode={matrixMode} accent={palette.accent} visualColors={visualColors} paused={p.paused || p.loading || p.visible === false || !!p.error || (measuredMatrix && !!p.visualizerUnavailable)} analyser={p.analyser} nativeMeter={p.nativeMeter} />}
    <div className="oto-reference-body">
      <div className="oto-reference-composition" data-composition={layout} data-lyrics-focus={pane === 'lyrics' || undefined}>
        {pane === 'lyrics' ? <>
          <div className="oto-reference-left oto-lyrics-sleeve" ref={lyricSleeve}
            onKeyDown={event => {
              if (layout === 'junction' || event.key !== 'Escape' || event.defaultPrevented) return;
              event.preventDefault(); event.stopPropagation(); closePane();
            }}>
            <div className="oto-lyrics-controls">
              <header className="oto-reference-desk-head oto-lyrics-focus-actions">
                {layout === 'junction' ? <div className="oto-reference-desk-tabs">
                  <button ref={deskLyricsTrigger} type="button" aria-label={t`Lyrics desk`} aria-pressed={true} onClick={() => setPane('lyrics')}><Trans>Lyrics</Trans></button>
                  <button type="button" aria-label={t`Queue desk`} aria-pressed={false} onClick={() => setPane('queue')}><Trans>Queue</Trans></button>
                </div> : <button ref={closeLyricsTrigger} type="button" className={buttonClass} aria-label={t`Close lyrics`} onClick={closePane}><BrushClose aria-hidden /></button>}
                <button ref={lyricDetailsTrigger} type="button" className="oto-lyric-details-toggle" aria-expanded={lyricDetailsOpen}
                  aria-controls={lyricDetailsId} onClick={() => setLyricDetailsOpen(value => !value)}>
                  <Trans>Lyrics details</Trans><FiChevronDown aria-hidden />
                </button>
              </header>
              <div ref={setLyricControlsTarget} id={lyricDetailsId} hidden={!lyricDetailsOpen} className="oto-lyrics-control-content"
                onKeyDown={event => {
                  if (event.key !== 'Escape' || event.defaultPrevented) return;
                  event.preventDefault(); event.stopPropagation();
                  setLyricDetailsOpen(false); lyricDetailsTrigger.current?.focus({preventScroll:true});
                }} />
            </div>
            {art}
            <div className="oto-reference-meta oto-lyrics-track">
              <h2 className="tsugi-track-title tsugi-two-line-title" data-fit-title={fittedTitle} title={song.title}>{song.title}</h2>
              <p className="oto-reference-artist"><CatalogueByline track={song} kind="artist" open={openCurrent}/></p>
              {audioBadges}
            </div>
          </div>
          <section aria-label={layout === 'junction' ? t`Listening desk` : t`Track lyrics`} className="oto-reference-desk oto-lyrics-focus" data-ui={layout === 'junction' ? 'junction-glass-desk' : 'lyrics-focus-desk'}
            onKeyDown={event => {
              if (layout === 'junction' || event.key !== 'Escape' || event.defaultPrevented) return;
              event.preventDefault(); event.stopPropagation(); closePane();
            }}>
            <div className="oto-reference-desk-body" {...deskViewport}>{lyricPanel}</div>
          </section>
        </> : layout === 'default' ? <>
          <GalleryCoverFlow p={p}>{art}</GalleryCoverFlow>
          <div className="oto-reference-meta-row oto-gallery-meta">{metadata}{favorite}</div>
          <div className="oto-gallery-glass" data-ui="gallery-glass-transport">
            <Timeline p={p} palette={palette} showDuration />
            <div className="oto-gallery-controls">
              {tools}
              <Transport p={p} palette={palette} large spectrum={matrixMode === 'frequency'} visualColors={visualColors} />
              <VolumeControl compact value={p.volume} onChange={p.onVolume} />
            </div>
            <div className="oto-gallery-source">{quality}</div>
            {status}
          </div>
        </> : layout === 'junction' ? <>
          <div className="oto-reference-left">{art}<div className="oto-reference-meta-row">{metadata}</div>{quality}</div>
          <section aria-label={t`Listening desk`} className="oto-reference-desk" data-ui="junction-glass-desk">
            <header className="oto-reference-desk-head"><div className="oto-reference-desk-tabs">
              <button ref={deskLyricsTrigger} type="button" aria-label={t`Lyrics desk`} aria-pressed={false} onClick={() => setPane('lyrics')}><Trans>Lyrics</Trans></button>
              <button type="button" aria-label={t`Queue desk`} aria-pressed={pane === 'queue'} onClick={() => setPane('queue')}><Trans>Queue</Trans></button>
            </div></header>
            <div className="oto-reference-desk-body" {...deskViewport}>{queuePanel}</div>
          </section>
        </> : layout === 'tape' ? <TapeDeck p={p} artwork={art} metadata={metadata} source={quality} status={status}
          queueOpen={pane === 'queue'} queueRef={queueTrigger} lyricRef={lyricTrigger} onQueue={()=>selectPane('queue')} onLyrics={()=>selectPane('lyrics')}
          volume={<VolumeControl compact value={p.volume} onChange={p.onVolume} />} /> : layout === 'offcut' ? <>
          <figure className="oto-offcut-sleeve">
            {art}
            <figcaption className="oto-offcut-caption"><span>{song.artworkURL ? <Trans>Album artwork</Trans> : <Trans>No album artwork</Trans>}</span><span><CatalogueByline track={song} kind={song.album?'album':'artist'} open={openCurrent}/></span></figcaption>
          </figure>
          <section className="oto-offcut-content" aria-label={t`Listening room`}>
            <div className="oto-offcut-state"><span>{p.loading ? <Trans>Resolving audio…</Trans> : p.paused ? <Trans>Paused</Trans> : <Trans>Now playing</Trans>}</span>
              <span>{String(Math.max(0,p.index) + 1).padStart(2,'0')} / {String(order.length).padStart(2,'0')}</span>
            </div>
            <h1 className="tsugi-track-title tsugi-two-line-title" data-fit-title={fittedTitle} title={song.title} data-compact-title={titleParts.some(part => part.length > 9)}>{titleParts.map((part, at) => <React.Fragment key={at}>{at > 0 && ' '}<span>{part}</span></React.Fragment>)}</h1>
            <div className="oto-offcut-metadata">
              <div><h2><CatalogueByline track={song} kind="artist" open={openCurrent}/></h2>{song.album && <p><CatalogueByline track={song} kind="album" open={openCurrent}/></p>}{audioBadges}</div>
              <button type="button" className="oto-offcut-save" aria-label={t`Favorite`} aria-pressed={p.isFavorite} disabled={!p.canFavorite} onClick={p.onFavorite}><BrushBookmark aria-hidden fill={p.isFavorite ? 'currentColor' : 'none'} /></button>
            </div>
            <section className="oto-offcut-running" aria-label={t`Running order`}>
              <header><h2><Trans>Running order</Trans></h2><span>{order.length} <Trans>tracks</Trans>{totalDuration !== null && <> · {musicTime(totalDuration)}</>}</span></header>
              <div id="oto-offcut-find" className="oto-offcut-find" hidden={!findOpen}>
                <CompactSearch ref={findInput} fieldClass="w-full" type="search" value={findQuery} onChange={event => setFindQuery(event.target.value)} aria-label={t`Find a track in the running order`} placeholder={t`Find a track`} />
                <button type="button" onClick={onCloseFind}><Trans>Close</Trans></button>
              </div>
              <ol className="oto-offcut-order">
                {shownOrder.map(({item, at}) => {
                  const current = p.queue.length ? at === p.index : true;
                  return <li key={JSON.stringify([item.id,at])} data-current={current}>
                    <CardContextMenu title={item.title} actions={(()=>{const open=p.catalogueOpener?.('queueSourceId' in item && typeof item.queueSourceId==='string'?item.queueSourceId:p.sourceId);return p.trackMenuActions?.(item,'queueSourceId' in item && typeof item.queueSourceId==='string'?item.queueSourceId:p.sourceId)??(open?catalogueNavigationActions(item,open):[]);})()}><button type="button" className="oto-offcut-track" aria-current={current ? 'true' : undefined}
                      disabled={p.loading || current} onClick={() => p.onQueue(at)}>
                      <span className="oto-offcut-number">{String(at + 1).padStart(2,'0')}</span>
                      <span className="oto-offcut-track-title">{item.title}</span>
                      <span className="oto-offcut-duration">{typeof item.duration === 'number' && Number.isFinite(item.duration) && item.duration > 0 ? musicTime(item.duration) : '—'}</span>
                    </button></CardContextMenu>
                  </li>;
                })}
              </ol>
              {shownOrder.length === 0 && <p className="oto-offcut-no-results"><Trans>No matching tracks</Trans></p>}
            </section>
          </section>
        </> : <>
          <div className="oto-reference-copy">{metadata}{quality}
            {next && <button type="button" className="oto-reference-next" disabled={p.loading} onClick={() => p.onQueue(p.index + 1)}>
              {next.artworkURL ? <MusicArtwork source={next.artworkURL} target={160} className="oto-row-art" /> : <span className="oto-row-art oto-row-placeholder"><BrushDisc aria-hidden /></span>}
              <span><small><Trans>Up next</Trans></small><strong>{next.title}</strong><small>{next.artist}</small></span>
            </button>}
          </div>{art}
        </>}
      </div>
    </div>
    {layout !== 'tape' && artMode && isArtVisualMode(matrixMode) && <PixelMatrix key={JSON.stringify([p.sourceId,song.id])} mode={matrixMode} placement="band" accent={palette.accent} visualColors={visualColors} paused={p.paused || p.loading || p.visible === false || !!p.error || !!p.visualizerUnavailable} analyser={p.analyser} nativeMeter={p.nativeMeter} />}
    {layout === 'offcut' && <footer data-ui="native-listening-dock" className="oto-offcut-footer">
      <Timeline p={p} palette={palette} ruler />
      <div className="oto-offcut-controls">
        <div className="oto-offcut-time"><strong>{musicTime(p.position)}</strong><span> / {musicTime(p.duration)}</span></div>
        <Transport p={p} palette={palette} large primaryOnly spectrum={matrixMode === 'frequency'} visualColors={visualColors} />
        <div className="oto-offcut-aux"><VolumeControl compact showValue value={p.volume} onChange={p.onVolume} /></div>
      </div>
      {status}
      <div className="oto-offcut-footnote">
        <span className="oto-offcut-source" aria-hidden="true" />
        <span className="oto-offcut-shortcuts"><span><kbd><Trans>Space</Trans></kbd> <Trans>Play / pause</Trans></span><span><kbd>← →</kbd> <Trans>Seek</Trans></span></span>
        <div className="oto-offcut-foot-tools">{matrixLabel}{tools}</div>
      </div>
    </footer>}
    {layout !== 'offcut' && ((layout !== 'default' && layout !== 'tape') || pane === 'lyrics') && <footer data-ui="native-listening-dock" className="oto-reference-dock">
      <div className="oto-reference-now">
        {song.artworkURL ? <MusicArtwork source={song.artworkURL} target={160} className="oto-reference-thumb" /> : <span className="oto-reference-thumb oto-reference-placeholder"><BrushDisc aria-hidden /></span>}
        <div><strong>{song.title}</strong><small><CatalogueByline track={song} kind="artist" open={openCurrent}/></small></div>
      </div>
      <div className="oto-reference-dock-middle"><Transport p={p} palette={palette} roomForStudy spectrum={matrixMode === 'frequency'} visualColors={visualColors} /><Timeline p={p} palette={palette} showDuration /></div>
      <div className="oto-reference-dock-right">{tools}<VolumeControl compact value={p.volume} onChange={p.onVolume} /></div>
      {status}
    </footer>}
    {layout !== 'offcut' && layout !== 'tape' && matrixLabel}
    {layout !== 'junction' && pane === 'queue' && <section className="oto-reference-drawer" {...viewport} aria-label={t`Queue controls`}
      onKeyDown={event => {
        if (event.key !== 'Escape' || event.defaultPrevented) return;
        event.preventDefault(); event.stopPropagation(); closePane();
      }}>
      {queuePanel}
    </section>}
  </div>;
}
