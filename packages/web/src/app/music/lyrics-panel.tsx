import React from 'react';
import { createPortal } from 'react-dom';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { lyricAt, lyricSeekTime, type TrackLyrics } from '@/lib/music/lyrics';
import { lyricFollowTop, lyricBrowseTop, plainLyricScrollTop } from '@/lib/music/lyric-follow';
import type { TrackLyricsState } from './use-track-lyrics';
import './lyrics.css';

/** Move the existing controls into the sleeve without duplicating playback state. */
function LyricsControls({ target, children }: { target?: HTMLElement | null; children: React.ReactNode }) {
  // undefined means an inline consumer (dock/Studio). null means an
  // expanded-player portal has not mounted yet: never flash controls inline.
  return target === undefined ? <>{children}</> : target ? createPortal(children, target) : null;
}

export function UnisonLyricCredit({ lyrics }: { lyrics: TrackLyrics }) {
  const credit = lyrics.unisonCredit;
  if (!credit) return null;
  return <p className="min-w-0 break-words text-xs text-[--tsugi-muted]" data-ui="unison-lyrics-credit">
    <a className="underline underline-offset-2" href={credit.songURL} target="_blank" rel="noopener noreferrer"><Trans>Lyrics from Unison</Trans></a>
    {' · '}<a className="underline underline-offset-2" href={credit.contributorURL} target="_blank" rel="noopener noreferrer">{credit.contributor}</a>
  </p>;
}

export function LyricsPanel({ state, position, duration, onSeek, focusMode = false, controlsTarget }: {
  state: TrackLyricsState; position: number; duration: number; onSeek(value: number): void; focusMode?: boolean; controlsTarget?: HTMLElement | null;
}) {
  const controlsId = React.useId();
  if (state.busy) return <p className="text-sm"><Trans>Loading lyrics…</Trans></p>;
  if (state.error) return <p role="status" className="text-sm">{state.error}</p>;
  const lyrics = state.lyrics;
  if (!lyrics) return <p className="text-sm"><Trans>No matching lyrics found.</Trans></p>;
  return <>
    <LyricsControls target={controlsTarget}>
    {lyrics.provider === 'youtube-music' && <p className="text-xs text-[--tsugi-muted]">{lyrics.synced.length ? <Trans>Lyrics from YouTube Music · Timing from LRCLIB</Trans> : <Trans>Lyrics from YouTube Music · Plain text</Trans>}{lyrics.attribution && <> · {lyrics.attribution}</>}</p>}
    {lyrics.provider !== 'youtube-music' && lyrics.synced.length === 0 && <p role="status" className="text-xs text-[--tsugi-muted]">
      <Trans>Plain lyrics · No timing found for this recording</Trans>
    </p>}
    {lyrics.synced.length > 0 && <div className="tsugi-lyrics-timing">
      {!state.synchronized && <p role="status">{lyrics.timingReason === 'video'
        ? <Trans>This video may have a different intro or edit. Lyric timing is unconfirmed.</Trans>
        : <Trans>Lyrics found; timing is unconfirmed for this recording.</Trans>}</p>}
      {!state.synchronized && <button type="button" onClick={() => { state.setOffset(0); state.setFollowing(true); }}>
        <Trans>Follow available timestamps</Trans>
      </button>}
      <button type="button" aria-expanded={state.timingOpen} aria-controls={controlsId}
        onClick={() => state.showTiming(!state.timingOpen)}><Trans>Adjust lyrics timing</Trans></button>
      {state.timingOpen && <div id={controlsId} className="tsugi-lyrics-timing-controls">
        <p>{lyrics.recording.album && <span>{lyrics.recording.album} · </span>}
          <Trans>Lyrics offset</Trans> <output>{state.offset > 0 ? '+' : ''}{state.offset.toFixed(2)} s</output>
        </p>
        <div className="tsugi-lyrics-timing-actions">
          <button type="button" onClick={() => state.setOffset(state.offset - .5)} disabled={state.offset <= -120}><Trans>Lyrics earlier</Trans></button>
          <button type="button" onClick={() => state.setOffset(state.offset + .5)} disabled={state.offset >= 120}><Trans>Lyrics later</Trans></button>
          <button type="button" onClick={state.reset} disabled={!state.manual}><Trans>Reset timing</Trans></button>
          <button type="button" aria-pressed={state.aligning} onClick={() => state.setAligning(!state.aligning)}>
            {state.aligning ? <Trans>Cancel line matching</Trans> : <Trans>Match a sung line</Trans>}
          </button>
        </div>
        {state.aligning ? <p><Trans>Listen, then select the line being sung now. This changes lyric timing without seeking the audio.</Trans></p>
          : <p><Trans>Earlier shows lyrics sooner; later delays them. Adjustments last for this app session and this recording.</Trans></p>}
        {state.alignmentError && <p role="alert">{state.alignmentError}</p>}
      </div>}
    </div>}
    </LyricsControls>
    {state.aligning || state.synchronized
      ? <TimedLyrics key={state.key} lyrics={lyrics} state={state} position={position} duration={duration} onSeek={onSeek} focusMode={focusMode} controlsTarget={controlsTarget} />
      : <PlainLyrics key={state.key} lyrics={lyrics} state={state} position={position} duration={duration} focusMode={focusMode} controlsTarget={controlsTarget} />}
    <UnisonLyricCredit lyrics={lyrics} />
  </>;
}

/** Estimated reading focus is spatial, never a claim about a sung line. */
function paintPlainFocus(viewport: HTMLDivElement) {
  const rows = Array.from(viewport.querySelectorAll<HTMLParagraphElement>(':scope > p'));
  const anchor = viewport.getBoundingClientRect().top + viewport.clientHeight * .4;
  let nearest = -1, distance = Infinity;
  rows.forEach((row, i) => {
    const rect = row.getBoundingClientRect();
    const delta = Math.abs(rect.top + rect.height / 2 - anchor);
    if (delta < distance) { nearest = i; distance = delta; }
  });
  rows.forEach((row, i) => {
    const value = String(Math.min(3, Math.abs(i - nearest)));
    if (row.dataset.lyricDistance !== value) row.dataset.lyricDistance = value;
  });
}

function PlainLyrics({ lyrics, state, position, duration, focusMode, controlsTarget }: {
  lyrics: TrackLyrics; state: TrackLyricsState; position: number; duration: number; focusMode: boolean; controlsTarget?: HTMLElement | null;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const { browseScroll, key } = state;
  const [autoScroll, setAutoScroll] = React.useState(() => focusMode && !lyrics.synced.length && state.following);
  const canScroll = Number.isFinite(duration) && duration > 0;
  React.useLayoutEffect(() => {
    const memory = browseScroll.current;
    if (box.current && memory?.key === key && memory.mode === 'plain') box.current.scrollTop = memory.top;
  }, [browseScroll, key]);
  const clock = React.useRef({ position, duration });
  clock.current = { position, duration };
  const place = React.useCallback(() => {
    const viewport = box.current;
    if (!viewport) return;
    sizeFocusViewport(viewport, focusMode, false);
    if (autoScroll && canScroll) {
      viewport.scrollTop = plainLyricScrollTop(clock.current.position, clock.current.duration, viewport.clientHeight, viewport.scrollHeight);
      if (focusMode) paintPlainFocus(viewport);
    }
  }, [focusMode, autoScroll, canScroll]);
  React.useLayoutEffect(() => { place(); }, [position, duration, place]);
  React.useLayoutEffect(() => {
    const viewport = box.current;
    if (!viewport || typeof ResizeObserver === 'undefined') return;
    const resize = new ResizeObserver(place);
    resize.observe(viewport);
    return () => resize.disconnect();
  }, [place]);
  const changeAutoScroll = (value: boolean) => {
    setAutoScroll(value);
    if (focusMode) state.setFollowing(value);
  };
  const pause = () => { if (autoScroll) changeAutoScroll(false); };
  return <>
    <LyricsControls target={controlsTarget}>
    <div className="tsugi-lyrics-follow-controls tsugi-plain-follow">
      <button type="button" className="tsugi-read-action" disabled={!canScroll} aria-pressed={autoScroll}
        onClick={() => changeAutoScroll(!autoScroll)}>{autoScroll ? <Trans>Pause auto-scroll</Trans> : <Trans>Auto-scroll (estimated)</Trans>}</button>
      <span>{lyrics.synced.length ? <Trans>Timing is unconfirmed for this recording.</Trans> : <Trans>No timed lyrics available. Scrolling estimates progress, not the current sung line.</Trans>}</span>
    </div>
    </LyricsControls>
    <div ref={box} data-ui="lyric-scroll" data-plain-auto-scroll={autoScroll} data-focus-mode={focusMode || undefined}
      data-estimated-focus={focusMode && autoScroll && canScroll || undefined} role="region" tabIndex={0} aria-label={t`Lyrics`} className="tsugi-stage-plain-lyrics text-sm"
      onScroll={event => {
        if (key) browseScroll.current = { key, mode: 'plain', top: event.currentTarget.scrollTop };
        if (focusMode && autoScroll && canScroll) paintPlainFocus(event.currentTarget);
      }}
      onWheel={pause} onTouchMove={pause} onPointerDown={pause}
      onKeyDown={event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const viewport = event.currentTarget;
        const next = lyricBrowseTop(event.key, viewport.scrollTop, viewport.clientHeight, viewport.scrollHeight);
        if (next === undefined) return;
        event.preventDefault();
        event.stopPropagation();
        pause();
        viewport.scrollTop = next;
      }}>
      {lyrics.plain.map((line, at) => <p key={at}>{line}</p>)}
    </div>
  </>;
}

/** Full recording-scoped transcript; manual browsing never moves the audio clock. */
/** Scroll spacers allow even the first and last timed line to occupy the
 * reference's 40% focus position without moving the artwork or transport. */
function sizeFocusViewport(viewport: HTMLDivElement, focusMode: boolean, aligning: boolean) {
  if (!focusMode || aligning) return;
  const height = viewport.clientHeight;
  viewport.style.setProperty('--lyric-focus-leading', Math.round(height * .4) + 'px');
  viewport.style.setProperty('--lyric-focus-trailing', Math.round(height * .6) + 'px');
}
function TimedLyrics({ lyrics, state, position, duration, onSeek, focusMode, controlsTarget }: {
  lyrics: TrackLyrics; state: TrackLyricsState; position: number; duration: number; onSeek(value: number): void; focusMode: boolean; controlsTarget?: HTMLElement | null;
}) {
  const box = React.useRef<HTMLDivElement>(null);
  const { following, setFollowing, browseScroll, key, aligning } = state;
  const pendingBrowseTop = React.useRef<number | null>(null);
  // A manually browsed recording restores its position on reopening. Automatic
  // follow instead aligns to the current confirmed audio clock.
  React.useLayoutEffect(() => {
    const memory = browseScroll.current;
    if (box.current) sizeFocusViewport(box.current, focusMode, aligning);
    pendingBrowseTop.current = null;
    if (!following && !aligning && box.current && memory?.key === key && memory.mode === 'timed') {
      pendingBrowseTop.current = memory.top;
      box.current.scrollTop = memory.top;
    }
  }, [following, aligning, browseScroll, key, focusMode]);
  const remember = (top: number) => {
    if (key && !aligning) browseScroll.current = { key, mode: 'timed', top };
  };
  const index = state.synchronized && !state.aligning ? lyricAt(lyrics.synced, position, state.offset) : -1;
  const follow = following && !state.aligning;
  const lastFollow = React.useRef<{ index: number; height: number } | null>(null);
  const place = React.useCallback((animate = false) => {
    const viewport = box.current;
    if (!viewport) return;
    sizeFocusViewport(viewport, focusMode, aligning);
    if (!follow) {
      lastFollow.current = null;
      // A reopened viewport may initially be smaller/larger while its portal
      // mounts or the disclosure changes height. Preserve the requested top
      // rather than saving a transient clamped position.
      if (!aligning && pendingBrowseTop.current !== null) viewport.scrollTop = pendingBrowseTop.current;
      return;
    }
    if (index < 0) { lastFollow.current = null; viewport.scrollTop = 0; return; }
    const line = viewport.querySelector<HTMLElement>('[aria-current="true"]');
    if (!line) return;
    const rect = line.getBoundingClientRect();
    const top = rect.top - viewport.getBoundingClientRect().top - viewport.clientTop + viewport.scrollTop;
    const next = lyricFollowTop(Math.max(0, top), rect.height, viewport.clientHeight, viewport.scrollHeight);
    const previous = lastFollow.current;
    const height = viewport.clientHeight;
    lastFollow.current = { index, height };
    // Sequential timestamp transitions glide. Reopening, resize, a distant seek
    // and reduced motion place the correct line immediately.
    const smooth = focusMode && animate && previous !== null && index === previous.index + 1
      && previous.height === height && !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (smooth) viewport.scrollTo({ top: next, behavior: 'smooth' });
    else viewport.scrollTop = next;
  }, [follow, index, focusMode, aligning]);
  React.useLayoutEffect(() => {
    place(true);
    const viewport = box.current;
    if (!viewport || (!follow && !focusMode) || typeof ResizeObserver === 'undefined') return;
    let height = viewport.clientHeight;
    let width = viewport.clientWidth;
    const resize = new ResizeObserver(() => {
      if (height === viewport.clientHeight && width === viewport.clientWidth) return;
      height = viewport.clientHeight;
      width = viewport.clientWidth;
      place();
    });
    resize.observe(viewport);
    return () => resize.disconnect();
  }, [place, follow, focusMode]);
  const browse = () => {
    if (aligning) return;
    pendingBrowseTop.current = null;
    if (box.current) {
      // Cancel an in-flight browser smooth scroll before handing control over.
      const top = box.current.scrollTop;
      if (following) box.current.scrollTo({ top, behavior: 'auto' });
      remember(top);
    }
    if (following) setFollowing(false);
  };
  return <>
    <LyricsControls target={controlsTarget}>
    {!state.aligning && <div className="tsugi-lyrics-follow-controls">
      <button type="button" className="tsugi-read-action" onClick={() => following ? browse() : setFollowing(true)}>
        {following ? <Trans>Pause lyric following</Trans> : <Trans>Return to current line</Trans>}
      </button>
    </div>}
    </LyricsControls>
    <div ref={box} data-ui="lyric-scroll" data-following={follow} data-focus-mode={focusMode || undefined} data-has-current={index >= 0} role="region" tabIndex={0}
      className={'tsugi-stage-lyric-lines space-y-2' + (state.aligning ? ' tsugi-lyric-align' : '')}
      aria-label={state.aligning ? t`Choose the line being sung` : t`Lyrics`}
      onScroll={event => {
        if (following) return;
        const viewport = event.currentTarget;
        const pending = pendingBrowseTop.current;
        if (pending !== null && Math.abs(viewport.scrollTop - Math.min(pending, Math.max(0, viewport.scrollHeight - viewport.clientHeight))) < 2) return;
        pendingBrowseTop.current = null;
        remember(viewport.scrollTop);
      }}
      onWheel={browse} onTouchMove={browse}
      onPointerDown={event => { if (event.target === event.currentTarget || event.pointerType === 'touch') browse(); }}
      onFocusCapture={event => { if (event.target !== event.currentTarget && event.target.matches(':focus-visible')) browse(); }}
      onKeyDown={event => {
        if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        const viewport = event.currentTarget;
        const next = lyricBrowseTop(event.key, viewport.scrollTop, viewport.clientHeight, viewport.scrollHeight);
        if (next === undefined) return;
        event.preventDefault();
        browse();
        viewport.scrollTop = next;
        remember(viewport.scrollTop);
      }}>
      {lyrics.synced.map((line, at) => {
        const time = lyricSeekTime(line, state.offset, duration);
        return <button key={line.at + ':' + at} type="button"
          onClick={() => {
            if (state.aligning) state.align(line.at, position);
            else { setFollowing(true); onSeek(time); }
          }}
          aria-current={at === index ? 'true' : undefined}
          data-lyric-distance={index >= 0 ? Math.min(3, Math.abs(at - index)) : undefined}
          className="oto-lyric-line block text-start">
          {!state.aligning && <span className="oto-lyric-time" aria-hidden="true">{Math.floor(time / 60)}:{String(Math.floor(time % 60)).padStart(2, '0')}</span>}
          {line.text}
        </button>;
      })}
    </div>
  </>;
}
