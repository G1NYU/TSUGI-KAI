import React from 'react';
import { t } from '@lingui/core/macro';
import type { EclipseTrack } from '@/lib/music/eclipse';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { fetchTrackLyrics, isVideoRecording, lyricRecordingKey, LyricTimingStore, type TrackLyrics } from '@/lib/music/lyrics';

const corrections = new LyricTimingStore();

type LyricsResult = { key: string; lyrics: TrackLyrics | null; busy: boolean; error: string };

/** One in-memory recording cache and browsing position for the player, not a
 * persistent transcript store. Timing-editor controls remain surface-local. */
export type TrackLyricsSession = {
  lookup: LyricsResult | null;
  browsing: { key: string; following: boolean } | null;
  browseScroll: { current: { key: string; mode: 'plain' | 'timed'; top: number } | null };
};
export function createTrackLyricsSession(): TrackLyricsSession {
  return { lookup: null, browsing: null, browseScroll: { current: null } };
}

export function useTrackLyrics(track: EclipseTrack | null, source: string, duration: number, enabled: boolean, sharedSession?: TrackLyricsSession, localLyrics?: TrackLyrics|null) {
  const [localSession] = React.useState(createTrackLyricsSession);
  const session = sharedSession ?? localSession;
  const requestKey = JSON.stringify([source, track?.id, track?.title, track?.artist, track?.album, track?.isrc, track?.recordingType, track ? isVideoRecording(track) : false, duration]);
  const [result, setResult] = React.useState<LyricsResult | null>(null);
  const browseScroll = session.browseScroll;
  const [controls, setControls] = React.useState<{ key: string; open: boolean; aligning: boolean } | null>(null);
  const [, update] = React.useState(0);
  const [alignmentError, setAlignmentError] = React.useState<{ key: string; text: string } | null>(null);
  React.useEffect(() => {
    if (!enabled || !track || localLyrics!==undefined) return;
    if (session.lookup?.key === requestKey) {
      setResult(session.lookup);
      return;
    }
    const controller = new AbortController();
    setResult({ key: requestKey, lyrics: null, busy: true, error: '' });
    const nativeLyrics = appBridge()?.youtubeMusicLyrics === true
      ? (id: string, signal?: AbortSignal) => requestYouTubeMusic('lyrics', id, signal)
      : undefined;
    fetchTrackLyrics(track, controller.signal, duration, source, nativeLyrics).then(lyrics => {
      if (!controller.signal.aborted) {
        const next = { key: requestKey, lyrics, busy: false, error: '' };
        if (lyrics) session.lookup = next;
        setResult(next);
      }
    }).catch(() => {
      if (!controller.signal.aborted) setResult({ key: requestKey, lyrics: null, busy: false, error: t`Lyrics are temporarily unavailable.` });
    });
    return () => controller.abort();
  }, [track, source, duration, enabled, requestKey, session, localLyrics]);
  const current = enabled ? (localLyrics!==undefined ? {key:requestKey,lyrics:localLyrics,busy:false,error:''} : session.lookup?.key === requestKey ? session.lookup : result?.key === requestKey ? result : null) : null;
  const lyrics = current?.lyrics ?? null;
  const key = React.useMemo(() => track && lyrics ? lyricRecordingKey(source, track, duration, lyrics) : '', [track, source, duration, lyrics]);
  const correction = key ? corrections.get(key) : undefined;
  const offset = correction ?? 0;
  const open = controls?.key === key && controls.open;
  const aligning = controls?.key === key && controls.aligning;
  const setOffset = (value: number) => {
    if (!key || !Number.isFinite(value)) return;
    corrections.set(key, Math.max(-120, Math.min(120, value)));
    setAlignmentError(null);
    update(revision => revision + 1);
  };
  return {
    lyrics, key, offset, manual: correction !== undefined,
    following: session.browsing?.key !== key || session.browsing.following,
    setFollowing: (value: boolean) => { if (key) { session.browsing = { key, following: value }; update(revision => revision + 1); } },
    browseScroll,
    synchronized: !!lyrics?.synced.length && (lyrics.timingReason === null || correction !== undefined),
    busy: enabled && (!current || current.busy), error: current?.error ?? '',
    timingOpen: !!open, aligning: !!aligning,
    alignmentError: alignmentError?.key === key ? alignmentError.text : '',
    showTiming: (value: boolean) => setControls({ key, open: value, aligning: false }),
    setAligning: (value: boolean) => { setAlignmentError(null); setControls({ key, open: true, aligning: value }); },
    setOffset,
    align: (lineTime: number, playbackTime: number) => {
      const value = playbackTime - lineTime;
      if (!Number.isFinite(value) || Math.abs(value) > 120) {
        setAlignmentError({ key, text: t`Choose a line within two minutes of the current playback time.` });
        return;
      }
      setOffset(value);
      setControls({ key, open: true, aligning: false });
    },
    reset: () => { corrections.reset(key); setAlignmentError(null); setControls({ key, open: true, aligning: false }); update(revision => revision + 1); },
  };
}

export type TrackLyricsState = ReturnType<typeof useTrackLyrics>;
