import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { BrushDisc, BrushRefresh } from '@/components/tsugi-icons';
import { SelectionGlide } from '@/components/shell/selection-glide';
import { FiArrowUpRight, FiPlay, FiChevronLeft, FiChevronRight, FiX } from 'react-icons/fi';
import { youtubeMusicConnection, type MusicConnection } from '@/lib/music/connections';
import type { EclipseTrack } from '@/lib/music/eclipse';
import { providerFor } from '@/lib/music/providers';
import { supportsYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { nativeYouTubeTarget } from '@/lib/music/youtube-music';
import { INK_STATIONS, INK_PROGRAMMES, inkRecordedTracks, type InkProgrammeKind } from '@/lib/music/ink';
import { MusicArtwork } from './music-artwork';
import { TransportGlyph } from './transport-glyph';
import { ScreeningSearchBar } from './screening-search-bar';
import './ink.css';

type Recording = { track: EclipseTrack; programme: string };
type ShelfResult = { key: string; status: 'loading' | 'ready' | 'error'; tracks: Recording[] };

function mergeRecordings(batches: readonly (readonly Recording[])[]): Recording[] {
  const seen = new Set<string>(), tracks: Recording[] = [];
  for (let index = 0; index < 16 && tracks.length < 24; index++) {
    for (const batch of batches) {
      const row = batch[index];
      if (!row || seen.has(row.track.id)) continue;
      seen.add(row.track.id);
      tracks.push(row);
      if (tracks.length === 24) break;
    }
  }
  return tracks;
}

function RecordedShelf({ kind, source, active, onPlay }: {
  kind: InkProgrammeKind; source: MusicConnection; active: boolean;
  onPlay(source: MusicConnection, track: EclipseTrack): void;
}) {
  const programmes = INK_PROGRAMMES[kind];
  const [programme, setProgramme] = React.useState<string>();
  const [revision, refresh] = React.useReducer(n => n + 1, 0);
  const key = JSON.stringify([source.id, programme, revision]);
  const [result, setResult] = React.useState<ShelfResult>({ key: '', status: 'loading', tracks: [] });
  const [edges, setEdges] = React.useState({ before: false, after: false });
  const shelfId = React.useId();
  const viewport = React.useRef<HTMLDivElement>(null);
  const controls = React.useRef<HTMLDivElement>(null);
  React.useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const requested = programmes.filter(item => !programme || item.query === programme);
    const batches: Recording[][] = requested.map(() => []);
    let successes = 0, pending = requested.length;
    const finish = () => setResult({ key, status: successes ? 'ready' : 'error', tracks: mergeRecordings(batches) });
    // Retain results on view return, but never mix programmes or providers.
    setResult(current => current.key === key && current.status === 'ready' ? current : { key, status: 'loading', tracks: [] });
    const timer = setTimeout(() => { controller.abort(); finish(); }, 15_000);
    requested.forEach((item, index) => {
      Promise.resolve().then(() => providerFor(source).search(item.query, controller.signal, undefined, revision > 0,
        source.kind === 'youtube-music' ? 'videos' : 'all')).then(data => {
        if (controller.signal.aborted) return;
        successes++;
        batches[index] = inkRecordedTracks(kind, data.tracks).map(track => ({ track, programme: item.name }));
      }).catch(() => { /* An unavailable programme must not blank the whole shelf. */ }).finally(() => {
        if (controller.signal.aborted) return;
        --pending;
        // Hold mixed results until the leading programme is done so a slower
        // Tiny Desk request cannot unexpectedly reorder an already-read first card.
        if (pending === 0) { clearTimeout(timer); finish(); }
      });
    });
    return () => { clearTimeout(timer); controller.abort(); };
  }, [source, programme, programmes, key, kind, active, revision]);
  const current: ShelfResult = result.key === key ? result : { key, status: 'loading', tracks: [] };
  const tracks = current.tracks.length;
  React.useLayoutEffect(() => {
    const node = viewport.current;
    if (!node) { setEdges({ before: false, after: false }); return; }
    const measure = () => {
      const extent = Math.max(0, node.scrollWidth - node.clientWidth);
      const offset = Math.min(extent, Math.abs(node.scrollLeft));
      const next = { before: offset > 2, after: extent - offset > 2 };
      if (!next.before && !next.after && controls.current?.contains(document.activeElement)) node.focus({ preventScroll: true });
      setEdges(previous => previous.before === next.before && previous.after === next.after ? previous : next);
    };
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    node.addEventListener('scroll', measure, { passive: true });
    measure();
    return () => { observer.disconnect(); node.removeEventListener('scroll', measure); };
  }, [key, tracks]);
  function scroll(direction: -1 | 1) {
    const node = viewport.current;
    if (!node || !(direction > 0 ? edges.after : edges.before)) return;
    const rtl = getComputedStyle(node).direction === 'rtl';
    node.scrollBy({ left: Math.max(1, node.clientWidth * .84) * direction * (rtl ? -1 : 1),
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth' });
  }
  const title = kind === 'sessions' ? t`Live sessions` : t`DJ sets`;
  return <section className="oto-ink-section" aria-label={title} data-ink-shelf={kind}>
    <header className="oto-ink-heading">
      <div><h2>{title}</h2><p>{kind === 'sessions' ? <Trans>Studio sessions and recorded performances</Trans> : <Trans>Recorded club nights and guest mixes</Trans>}</p></div>
      {(edges.before || edges.after) && <div ref={controls} className="oto-ink-shelf-controls">
        <button type="button" aria-controls={shelfId} aria-disabled={!edges.before} tabIndex={edges.before ? undefined : -1}
          aria-label={t`Scroll back`} onClick={() => scroll(-1)}><FiChevronLeft aria-hidden/></button>
        <button type="button" aria-controls={shelfId} aria-disabled={!edges.after} tabIndex={edges.after ? undefined : -1}
          aria-label={t`Scroll forward`} onClick={() => scroll(1)}><FiChevronRight aria-hidden/></button>
      </div>}
    </header>
    <div className="oto-ink-programme-row">
      <div className="oto-ink-programmes" role="group" data-selection-glide="border" aria-label={kind === 'sessions' ? t`Session programmes` : t`DJ programmes`}>
        <button type="button" aria-pressed={!programme} onClick={() => setProgramme(undefined)}><Trans>All</Trans></button>
        {programmes.map(item => <button key={item.query} type="button" aria-pressed={programme === item.query}
          onClick={() => setProgramme(item.query)}>{item.name}</button>)}
        <SelectionGlide kind="border" selection={programme ?? 'all'} keyboard/>
      </div>
      <button type="button" className="oto-ink-refresh" disabled={current.status === 'loading'} onClick={refresh}
        aria-label={kind === 'sessions' ? t`Refresh live sessions` : t`Refresh DJ sets`} title={t`Refresh`}><BrushRefresh aria-hidden /></button>
    </div>
    {current.status === 'loading' ? <p role="status" className="oto-ink-notice"><Trans>Finding recordings…</Trans></p>
      : current.status === 'error' ? <p role="status" className="oto-ink-notice"><Trans>This source could not load recordings. Try refreshing or select another music source.</Trans></p>
      : !tracks ? <p role="status" className="oto-ink-notice"><Trans>No matching recordings from this source. Try another programme.</Trans></p>
      : <div key={key} id={shelfId} ref={viewport} className="oto-ink-shelf" data-more={edges.after}
        tabIndex={edges.before || edges.after ? 0 : -1} role="group" aria-label={title}
        onFocus={event => {
          if (!(event.target instanceof HTMLButtonElement) || !event.target.matches(':focus-visible')) return;
          const rail = event.currentTarget;
          const item = event.target.getBoundingClientRect();
          const frame = rail.getBoundingClientRect();
          const delta = item.left < frame.left ? item.left - frame.left - 2
            : item.right > frame.right ? item.right - frame.right + 2 : 0;
          if (delta) rail.scrollBy({ left: delta, behavior: 'instant' });
        }}
        onKeyDown={event => {
          if (event.target !== event.currentTarget || (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight')) return;
          const rtl = getComputedStyle(event.currentTarget).direction === 'rtl';
          const direction = (event.key === 'ArrowRight') !== rtl ? 1 : -1;
          if (!(direction > 0 ? edges.after : edges.before)) return;
          event.preventDefault(); scroll(direction);
        }}>
        {current.tracks.map(({track, programme: programmeName}) => <button key={track.id} className="oto-ink-recording" type="button"
          title={track.title} onClick={() => onPlay(source, track)}>
          <div className="oto-ink-recording-art">
            {track.artworkURL ? <MusicArtwork source={track.artworkURL} target={640} loading="lazy" className="oto-ink-image" />
              : <span className="oto-ink-no-art"><BrushDisc aria-hidden /></span>}
            <span className="oto-ink-cover-play" aria-hidden="true"><FiPlay/></span>
            {typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration > 0 &&
              <span className="oto-ink-duration">{recordingDuration(track.duration)}</span>}
          </div>
          <div className="oto-ink-recording-copy"><strong>{track.title}</strong><small>{programmeName}</small></div>
        </button>)}
      </div>}
  </section>;
}
function recordingDuration(duration: number) {
  const seconds = Math.floor(duration), minutes = Math.floor(seconds / 60);
  const tail = String(seconds % 60).padStart(2, '0');
  return minutes < 60 ? minutes + ':' + tail : Math.floor(minutes / 60) + ':' + String(minutes % 60).padStart(2, '0') + ':' + tail;
}

export function InkWorkspace({ source, active, stationId, paused, loading, error, onRadio, onPlay, onConfigure }: {
  source?: MusicConnection; active: boolean; stationId?: string; paused: boolean; loading: boolean; error: string;
  onRadio(id: string): void; onPlay(source: MusicConnection, track: EclipseTrack): void; onConfigure(): void;
}) {
  return <div className="oto-ink-workspace" data-ui="music-ink">
    <section className="oto-ink-section" aria-label={t`On the air`}>
      <header className="oto-ink-heading"><h2 className="oto-ink-on-air"><Trans>On the air</Trans></h2></header>
      <div className="oto-ink-stations">
        {INK_STATIONS.map(station => {
          const selected = station.id === stationId;
          const running = selected && (loading || !paused) && !error;
          const name = station.name;
          return <article className="oto-ink-station" key={station.id} data-selected={running}>
            <button type="button" className="oto-ink-station-button" onClick={() => onRadio(station.id)}
              aria-label={running ? t`Stop ${name}` : t`Listen to ${name}`}>
              <span className="oto-ink-station-mark" data-station={station.id} aria-hidden="true">{station.mark}</span>
              <span className="oto-ink-station-copy">
                <strong className="oto-ink-station-name">{name}</strong>
                <span className="oto-ink-station-network">{station.network}</span>
                {selected && (error || running) && <span className="oto-ink-radio-status" role="status">
                  {error ? <Trans>Unavailable</Trans> : loading ? <Trans>Tuning in…</Trans>
                    : <><i aria-hidden="true" /><Trans>Playing broadcast</Trans></>}
                </span>}
              </span>
              <span className="oto-ink-station-control" aria-hidden="true"><TransportGlyph action="toggle" paused={!running} /></span>
            </button>
          </article>;
        })}
      </div>
      {stationId && error && <p role="alert" className="oto-ink-notice">{error}</p>}
    </section>
    {source ? <>
      <RecordedShelf kind="sessions" source={source} active={active} onPlay={onPlay} />
      <RecordedShelf kind="sets" source={source} active={active} onPlay={onPlay} />
    </> : <section className="oto-ink-section oto-ink-connect" aria-label={t`Recorded performances`}>
      <h2><Trans>Live sessions and DJ sets</Trans></h2>
      <p><Trans>Connect a music source to discover and play recorded performances. Radio is available without an addon.</Trans></p>
      <button className="tsugi-read-action" type="button" onClick={onConfigure}><Trans>Connect a music source</Trans></button>
    </section>}
  </div>;
}

type InkVideoSearchResult =
  | { status: 'loading' | 'error' | 'external'; query: string }
  | { status: 'ready'; query: string; tracks: EclipseTrack[] };

const validVideoId = (id: string) => /^[A-Za-z0-9_-]{11}$/.test(id);

/** Dedicated video search. It neither changes the current music source nor
 * filters exact user queries through the curated shelf's title or duration rules. */
export function InkVideoSearch({ onPlay, onVideoSessionChange }: {
  onPlay(): void;
  onVideoSessionChange(claimed: boolean): void;
}) {
  const panelId = React.useId();
  const searchRoot = React.useRef<HTMLElement>(null);
  const input = React.useRef<HTMLInputElement>(null);
  const playbackHeading = React.useRef<HTMLHeadingElement>(null);
  const selectedControl = React.useRef<HTMLButtonElement>(null);
  const controller = React.useRef<AbortController | null>(null);
  const claimed = React.useRef(false);
  const restoreInput = React.useRef(false);
  const [open, setOpen] = React.useState(false);
  const [term, setTerm] = React.useState('');
  const [result, setResult] = React.useState<InkVideoSearchResult>();
  const [video, setVideo] = React.useState<EclipseTrack>();

  const stopVideo = React.useCallback(() => {
    if (!claimed.current) return;
    claimed.current = false;
    onVideoSessionChange(false);
  }, [onVideoSessionChange]);

  React.useEffect(() => () => { controller.current?.abort(); stopVideo(); }, [stopVideo]);
  React.useEffect(() => {
    if (video) playbackHeading.current?.focus({ preventScroll: true });
    else if (restoreInput.current) {
      restoreInput.current = false;
      if (selectedControl.current?.isConnected) selectedControl.current.focus({ preventScroll: true });
      else input.current?.focus({ preventScroll: true });
    }
  }, [video]);

  const close = React.useCallback((restoreFocus: boolean) => {
    controller.current?.abort();
    controller.current = null;
    stopVideo();
    setVideo(undefined);
    setResult(current => current?.status === 'loading' ? undefined : current);
    setOpen(false);
    if (restoreFocus) input.current?.focus({ preventScroll: true });
  }, [stopVideo]);

  React.useEffect(() => {
    if (!open || video) return;
    const dismiss = (event: PointerEvent) => {
      if (event.target instanceof Node && !searchRoot.current?.contains(event.target)) close(false);
    };
    document.addEventListener('pointerdown', dismiss);
    return () => document.removeEventListener('pointerdown', dismiss);
  }, [open, video, close]);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    const query = term.trim();
    if (!query) return;
    setOpen(true);
    controller.current?.abort();
    controller.current = null;
    if (!supportsYouTubeMusic()) { setResult({ status: 'external', query }); return; }
    const request = new AbortController();
    controller.current = request;
    setResult({ status: 'loading', query });
    try {
      const match = await providerFor(youtubeMusicConnection()).search(query, request.signal, undefined, false, 'videos');
      if (request.signal.aborted) return;
      const seen = new Set<string>();
      const tracks = match.tracks.filter(track => {
        if (track.recordingType !== 'video' || !validVideoId(track.id) || !track.title.trim() || seen.has(track.id)) return false;
        seen.add(track.id);
        return true;
      }).slice(0, 20);
      setResult({ status: 'ready', query, tracks });
    } catch {
      if (!request.signal.aborted) setResult({ status: 'error', query });
    } finally {
      if (controller.current === request) controller.current = null;
    }
  }

  function play(track: EclipseTrack, control: HTMLButtonElement) {
    selectedControl.current = control;
    if (!claimed.current) {
      claimed.current = true;
      onVideoSessionChange(true);
      onPlay();
    }
    setVideo(track);
  }
  const query = result?.query ?? '';
  const fallback = query && 'https://www.youtube.com/results?search_query=' + encodeURIComponent(query);
  const videoTitle = video?.title ?? '';
  return <section ref={searchRoot} className="oto-ink-video-search" aria-labelledby="music-workspace-heading" onKeyDown={event => {
    if (!open || event.key !== 'Escape' || event.nativeEvent.isComposing || event.defaultPrevented) return;
    event.preventDefault(); event.stopPropagation(); close(true);
  }}>
    <div className="tsugi-music-section-header oto-ink-search-heading">
      <div className="oto-ink-mast-title"><h1 id="music-workspace-heading"><Trans>Radio &amp; Sets</Trans></h1>
        <p><Trans>Independent radio, live sessions, and DJ sets.</Trans></p></div>
      <ScreeningSearchBar role="search" aria-label={t`Search videos`} aria-controls={open ? panelId : undefined}
        inputRef={input} inputLabel={t`Video title or artist`} placeholder={t`Search videos by title or artist`} limit={150}
        inputClassName="oto-ink-search-input" query={term} onQueryChange={setTerm} onSubmit={submit} submitDisabled={!term.trim()}>
        {term&&<button type="button" className="oto-ink-clear-search" aria-label={t`Clear search`} onClick={() => {
          setTerm(''); close(true);
        }}><FiX aria-hidden/></button>}
      </ScreeningSearchBar>
    </div>
    {open && (video || result) && <div id={panelId} className="oto-ink-video-content" data-ui="ink-video-content" data-playing={!!video}>
      {video && <section className="oto-ink-video-player" aria-label={t`Video player`}>
        <div className="oto-ink-video-heading"><h3 ref={playbackHeading} tabIndex={-1}>{video.title}</h3>
          <button type="button" className="tsugi-read-action" onClick={() => {
            stopVideo(); restoreInput.current = true; setVideo(undefined);
          }}><Trans>Close video</Trans></button>
        </div>
        <iframe key={video.id} src={'https://www.youtube.com/embed/' + video.id + '?autoplay=1&playsinline=1'}
          title={t`YouTube player: ${videoTitle}`} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen
          referrerPolicy="strict-origin-when-cross-origin" sandbox="allow-scripts allow-same-origin allow-presentation"/>
        <a href={nativeYouTubeTarget(video.id)} target="_blank" rel="noopener noreferrer"><Trans>Watch on YouTube</Trans><FiArrowUpRight aria-hidden/></a>
      </section>}
      {!video&&<div className="oto-ink-result-heading"><span><Trans>Video results</Trans></span>
        <button type="button" onClick={() => close(true)}><Trans>Done</Trans></button></div>}
      {result?.status === 'loading' && <p className="oto-ink-notice" role="status"><Trans>Searching for videos…</Trans></p>}
      {result?.status === 'error' && <p className="oto-ink-notice" role="alert"><Trans>Couldn’t load videos. Try again or search on YouTube.</Trans></p>}
      {result?.status === 'external' && <p className="oto-ink-notice" role="status"><Trans>In-app video search is unavailable on this build. You can continue on YouTube.</Trans></p>}
      {result?.status === 'ready' && !result.tracks.length && <p className="oto-ink-notice" role="status"><Trans>No matching videos. Try a different title or artist.</Trans></p>}
      {result?.status === 'ready' && !!result.tracks.length && <ul className="oto-ink-video-results" aria-label={t`Video search results`}>
        {result.tracks.map(track => <li key={track.id}><button type="button" className="oto-ink-video-result"
          onClick={event => play(track, event.currentTarget)}>
          <div className="oto-ink-video-thumb">{track.artworkURL ? <MusicArtwork source={track.artworkURL} target={160}
            loading="lazy" className="oto-ink-image"/> : <FiPlay aria-hidden/>}</div>
          <span><strong>{track.title}</strong>{track.artist && <small>{track.artist}</small>}</span><FiPlay aria-hidden/>
        </button></li>)}
      </ul>}
      {result?.status !== 'loading' && fallback && <a className="oto-ink-video-fallback" href={fallback} target="_blank" rel="noopener noreferrer">
        <Trans>Search on YouTube</Trans><FiArrowUpRight aria-hidden/>
      </a>}
    </div>}
  </section>;
}
