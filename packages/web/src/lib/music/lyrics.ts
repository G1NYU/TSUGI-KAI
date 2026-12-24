import type { EclipseTrack } from './eclipse';
import { YOUTUBE_MUSIC_ID } from './connections';

export type TimedLyric = { at: number; text: string };
export type LyricTimingReason = 'video' | 'duration' | 'album' | 'ambiguous' | 'unconfirmed';
export type TrackLyrics = {
  synced: TimedLyric[]; plain: string[];
  recording: { id?: number; album: string; duration?: number };
  /** Metadata agreement is not an acoustic verification of provider timings. */
  timingReason: LyricTimingReason | null;
  identity: string;
  provider?: 'youtube-music' | 'unison' | 'local';
  unisonCredit?: { songURL: string; contributorURL: string; contributor: string };
  attribution?: string;
};
type Row = Record<string, unknown>;
const isRow = (v: unknown): v is Row =>
  typeof v === 'object' && v !== null && !Array.isArray(v);
const normalize = (s: string) =>
  s.normalize('NFKC').toLocaleLowerCase().replace(/\s+/g, ' ').trim();

/** Treat punctuation and line wrapping as typography, not different words.
 * This only permits offering unconfirmed source timestamps for explicit use. */
const normalizeTranscript = (lines: string[]) =>
  normalize(lines.join(' ')).replace(/\p{P}+/gu, ' ').replace(/\s+/g, ' ').trim();

export function parseSyncedLyrics(input: unknown): TimedLyric[] {
  if (typeof input !== 'string') return [];
  const entries: TimedLyric[] = [];
  for (const raw of input.slice(0, 60_000).split(/\r?\n/)) {
    const stamps = /^(?:\[\d{1,3}:\d{2}(?:\.\d{1,3})?\])+/.exec(raw.trimStart());
    if (!stamps) continue;
    const text = raw.trimStart().slice(stamps[0].length).trim().slice(0, 300);
    if (!text) continue;
    for (const match of stamps[0].matchAll(/\[(\d{1,3}):(\d{2}(?:\.\d{1,3})?)\]/g)) {
      const seconds = Number(match[2]);
      if (seconds < 60) entries.push({ at: Number(match[1]) * 60 + seconds, text });
      if (entries.length >= 350) break;
    }
    if (entries.length >= 350) break;
  }
  return entries.sort((a, b) => a.at - b.at);
}

export function lyricAt(lines: TimedLyric[], seconds: number, offset = 0): number {
  if (!Number.isFinite(seconds) || !Number.isFinite(offset)) return -1;
  let index = -1;
  for (let i = 0; i < lines.length; i++) {
    if (lines[i].at + offset > seconds) break;
    index = i;
  }
  return index;
}

/** Positive correction delays lyrics; the audio clock is never changed. */
export function lyricSeekTime(line: TimedLyric, offset: number, duration?: number): number {
  const at = Math.max(0, line.at + offset);
  return typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? Math.min(at, duration) : at;
}

const durationOf = (value: unknown): number | undefined =>
  typeof value === 'number' && Number.isFinite(value) && value > 0 && value <= 86_400 ? value : undefined;

/** Only decoder metadata enters this value, never the catalog's display
 * fallback. Ignore sub-50ms metadata jitter without rounding the match itself. */
export function stableMediaDuration(previous: number, measured: number): number {
  if (!durationOf(measured)) return previous;
  return previous > 0 && Math.abs(measured - previous) < 0.05 ? previous : measured;
}

export function isVideoRecording(track: EclipseTrack): boolean {
  if (track.recordingType === 'video') return true;
  if (track.recordingType === 'song') return false;
  // Older saved YouTube videos predate recordingType. Their exact thumbnail
  // path still identifies the same video; do not apply this to arbitrary art.
  try {
    const artwork = new URL(track.artworkURL ?? '');
    return /^[\w-]{11}$/.test(track.id) && artwork.protocol === 'https:' && artwork.hostname === 'i.ytimg.com'
      && new RegExp('^/(?:vi|vi_webp)/' + track.id + '/').test(artwork.pathname);
  } catch { return false; }
}

/** Independent LRC copies can agree on the timeline without matching line for
 * line. Only corroborate with distinctive, unrepeated lines spread across the
 * recording, never with an identical chorus or similar total duration alone. */
function lyricTimelineAgrees(left: TimedLyric[], right: TimedLyric[], duration: number): boolean {
  const landmarks = (lines: TimedLyric[]) => {
    const seen = new Map<string, number | null>();
    for (const line of lines) {
      const text = normalizeTranscript([line.text]);
      if (text.length >= 10) seen.set(text, seen.has(text) ? null : line.at);
    }
    return new Map([...seen].filter((entry): entry is [string, number] => entry[1] !== null));
  };
  const a = landmarks(left), b = landmarks(right);
  const offsets: number[] = [];
  const segments = new Set<number>();
  for (const [text, at] of a) {
    const other = b.get(text);
    if (other === undefined) continue;
    const delta = Math.abs(other - at);
    if (delta > 2 || at > duration || other > duration) return false;
    offsets.push(delta);
    segments.add(Math.min(2, Math.floor(at / (duration / 3))));
  }
  if (offsets.length < Math.max(8, Math.ceil(Math.min(a.size, b.size) / 3)) || segments.size !== 3) return false;
  offsets.sort((x, y) => x - y);
  return offsets[Math.floor(offsets.length / 2)] <= 1;
}

/** Prefer actual media duration and album agreement, never provider result
 * order alone. Videos can contain intros/edits even when total lengths match. */
export function selectTrackLyrics(payload: unknown, track: EclipseTrack, playbackDuration?: number, source?: string): TrackLyrics | null {
  if (!Array.isArray(payload)) return null;
  const duration = durationOf(playbackDuration), album = normalize(track.album ?? '');
  const candidates = payload.slice(0, 40).flatMap(candidate => {
    if (!isRow(candidate) || candidate.instrumental === true
      || typeof candidate.trackName !== 'string' || typeof candidate.artistName !== 'string'
      || normalize(candidate.trackName) !== normalize(track.title) || normalize(candidate.artistName) !== normalize(track.artist)) return [];
    const synced = parseSyncedLyrics(candidate.syncedLyrics);
    const plain = typeof candidate.plainLyrics === 'string'
      ? candidate.plainLyrics.slice(0, 25_000).split(/\r?\n/).filter(Boolean).slice(0, 250) : [];
    if (!synced.length && !plain.length) return [];
    const recording = {
      id: typeof candidate.id === 'number' && Number.isSafeInteger(candidate.id) && candidate.id > 0 ? candidate.id : undefined,
      album: typeof candidate.albumName === 'string' ? candidate.albumName.slice(0, 300) : '',
      duration: durationOf(candidate.duration),
    };
    const difference = duration && recording.duration ? Math.abs(duration - recording.duration) : Infinity;
    const albumMatch = !album || normalize(recording.album) === album;
    const timingKey = JSON.stringify(synced);
    const malformedTiming = typeof candidate.syncedLyrics === 'string' && /\[offset:/i.test(candidate.syncedLyrics)
      || !!recording.duration && synced.some(line => line.at > recording.duration! + 2);
    return [{ synced, plain: plain.length ? plain : synced.map(line => line.text), recording, difference, albumMatch, timingKey, malformedTiming }];
  }).sort((a, b) => Number(b.difference <= 2) - Number(a.difference <= 2)
    || Number(b.albumMatch) - Number(a.albumMatch)
    || (a.difference <= 2 && b.difference <= 2 ? Number(b.synced.length > 0 && !b.malformedTiming) - Number(a.synced.length > 0 && !a.malformedTiming) : 0)
    || (a.difference < b.difference ? -1 : a.difference > b.difference ? 1 : 0)
    || Number(b.synced.length > 0) - Number(a.synced.length > 0)
    || (a.recording.id ?? Infinity) - (b.recording.id ?? Infinity));
  const selected = candidates[0];
  if (!selected) return null;
  const ambiguous = candidates.some(candidate => candidate !== selected && candidate.difference <= 2
    && candidate.albumMatch === selected.albumMatch && candidate.synced.length > 0 && candidate.timingKey !== selected.timingKey
    && (!duration || candidate.malformedTiming || !lyricTimelineAgrees(selected.synced, candidate.synced, duration)));
  const timingReason: LyricTimingReason | null = isVideoRecording(track) ? 'video'
    : !duration || !selected.recording.duration || !selected.recording.id || selected.malformedTiming
      || source === YOUTUBE_MUSIC_ID && track.recordingType !== 'song' ? 'unconfirmed'
    : selected.difference > 2 ? 'duration' : !selected.albumMatch ? 'album' : ambiguous ? 'ambiguous' : null;
  return { synced: selected.synced, plain: selected.plain, recording: selected.recording, timingReason,
    identity: JSON.stringify([selected.recording, selected.synced, selected.plain]) };
}

/** Session-only, bounded corrections. Identity includes the exact source,
 * selected track, media duration and lyric content, never just title/artist. */
export function lyricRecordingKey(source: string, track: EclipseTrack, duration: number, lyrics: TrackLyrics): string {
  return JSON.stringify([source, track.id, duration, lyrics.identity]);
}

export class LyricTimingStore {
  private entries = new Map<string, number>();
  constructor(private limit = 32) {}
  get(key: string): number | undefined { return this.entries.get(key); }
  set(key: string, offset: number): void {
    if (!Number.isFinite(offset) || Math.abs(offset) > 120 || key.length > 150_000) return;
    this.entries.delete(key);
    this.entries.set(key, Math.round(offset * 100) / 100);
    while (this.entries.size > this.limit) {
      const first = this.entries.keys().next();
      if (first.done) break;
      this.entries.delete(first.value);
    }
  }
  reset(key: string): void { this.entries.delete(key); }
}

async function requestLRCLib(track: EclipseTrack, signal: AbortSignal, album?: string): Promise<unknown[]> {
  const url = new URL('https://lrclib.net/api/search');
  url.searchParams.set('track_name', track.title);
  url.searchParams.set('artist_name', track.artist);
  if (album) url.searchParams.set('album_name', album);
  let response: Response;
  try {
    response = await fetch(url.href, { signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
      // eslint-disable-next-line lingui/no-unlocalized-strings -- Public HTTP client identity, not UI text.
      headers: { 'Lrclib-Client': 'TSUGI (https://github.com/G1NYU/TSUGI)' } });
  } catch (reason) {
    if (signal?.aborted) throw reason;
    throw new Error('Lyrics service is unreachable.');
  }
  if (response.status === 404 || response.status === 204) return [];
  if (!response.ok) throw new Error('Lyrics service is temporarily unavailable.');
  const payload: unknown = await response.json();
  return Array.isArray(payload) ? payload.slice(0, 20) : [];
}

/** Search by release only after a normal miss. Broaden retrieval without
 * relaxing matching, or discarding conflicting timelines already found. */
async function fetchLRCLib(track: EclipseTrack, signal?: AbortSignal, playbackDuration?: number, source?: string): Promise<TrackLyrics | null> {
  if (!track.title?.trim() || !track.artist?.trim()) return null;
  const timeout = AbortSignal.timeout(4000);
  const request = signal ? AbortSignal.any([signal, timeout]) : timeout;
  const rows = await requestLRCLib(track, request);
  const primary = selectTrackLyrics(rows, track, playbackDuration, source);
  const album = track.album?.trim();
  if ((primary?.synced.length && primary.timingReason === null) || primary?.timingReason === 'ambiguous'
      || !album || album.length > 300 || /:\/\//.test(album)
      || !durationOf(playbackDuration) || isVideoRecording(track)
      || (source === YOUTUBE_MUSIC_ID && track.recordingType !== 'song')) return primary;
  try {
    const release = await requestLRCLib(track, request, album);
    const result = selectTrackLyrics([...rows, ...release], track, playbackDuration, source);
    return result?.synced.length && result.timingReason === null ? result : primary ?? result;
  } catch {
    signal?.throwIfAborted();
    return primary;
  }
}

const UNISON_ORIGIN = 'https://unison.betterlyrics.org';
const VIDEO_ID = /^[\w-]{11}$/;
const TTML_NS = 'http://www.w3.org/ns/ttml';
const TTML_ROLE_NS = 'http://www.w3.org/ns/ttml#metadata';

function unisonClock(raw: string | null): number | undefined {
  const match = /^(?:(\d{1,2}):)?(\d{1,3}):([0-5]\d(?:\.\d{1,3})?)$/.exec(raw ?? '');
  if (!match || (match[1] && Number(match[2]) >= 60)) return undefined;
  return Number(match[1] ?? 0) * 3600 + Number(match[2]) * 60 + Number(match[3]);
}

/** Read the provider's absolute line times; do not insert its XML into the UI.
 * Syllable timestamps remain available upstream but the player follows lines. */
function unisonTTML(input: string): { lines: TimedLyric[]; duration?: number } | null {
  if (typeof DOMParser === 'undefined' || /<!DOCTYPE|<!ENTITY/i.test(input)) return null;
  const xml = new DOMParser().parseFromString(input, 'application/xml');
  if (xml.querySelector('parsererror') || xml.documentElement.localName !== 'tt'
      || xml.documentElement.namespaceURI !== TTML_NS) return null;
  const body = xml.getElementsByTagNameNS(TTML_NS, 'body')[0];
  if (!body) return null;
  const rawDuration = body.getAttribute('dur');
  const duration = unisonClock(rawDuration);
  if (rawDuration !== null && !durationOf(duration)) return null;
  const lines: TimedLyric[] = [];
  for (const paragraph of Array.from(body.getElementsByTagNameNS(TTML_NS, 'p')).slice(0, 350)) {
    const at = unisonClock(paragraph.getAttribute('begin'));
    const rawEnd = paragraph.getAttribute('end');
    const end = unisonClock(rawEnd);
    if (at === undefined || (rawEnd !== null && end === undefined) || (end !== undefined && end < at)) return null;
    // Composer files use absolute clocks. Don't guess for nested relative timing.
    for (let parent = paragraph.parentElement; parent && parent !== xml.documentElement; parent = parent.parentElement) {
      const start = parent.getAttribute('begin');
      if ((start !== null && unisonClock(start) !== 0) || parent.getAttribute('timeContainer') === 'seq') return null;
    }
    const clean = paragraph.cloneNode(true) as Element;
    for (const element of Array.from(clean.getElementsByTagName('*'))) {
      const role = element.getAttributeNS(TTML_ROLE_NS, 'role') ?? '';
      if (/^(?:x-bg|x-translation|x-romanization|x-transliteration)$/.test(role)
          || element.namespaceURI !== TTML_NS) element.remove();
    }
    const text = (clean.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 300);
    if (text) lines.push({ at, text });
  }
  return { lines, duration };
}

const publicISRC = (value: unknown) => {
  if (typeof value !== 'string') return undefined;
  const code = value.trim().toUpperCase();
  if (!/^(?:[A-Z]{2}[A-Z0-9]{3}\d{7}|[A-Z]{2}-[A-Z0-9]{3}-\d{2}-\d{5})$/.test(code)) return undefined;
  return code.replaceAll('-', '');
};
type UnisonRecording = { videoId: string } | { isrc: string };

function selectUnisonRecording(payload: unknown, recording: UnisonRecording, playbackDuration: number): TrackLyrics | null {
  if (!durationOf(playbackDuration) || !isRow(payload) || payload.success !== true || !isRow(payload.data)) return null;
  const row = payload.data;
  const videoId = typeof row.videoId === 'string' && VIDEO_ID.test(row.videoId) ? row.videoId : undefined;
  if (!videoId || ('videoId' in recording ? videoId !== recording.videoId
    : publicISRC(row.isrc) !== recording.isrc || row.matchedBy !== 'isrc')
      || row.hidden === true || typeof row.id !== 'number'
      || !Number.isSafeInteger(row.id) || row.id <= 0 || !isRow(row.submitter)
      || typeof row.submitter.keyId !== 'string' || !/^[\w-]{1,128}$/.test(row.submitter.keyId)
      || typeof row.submitter.displayName !== 'string' || !row.submitter.displayName.trim()
      || typeof row.lyrics !== 'string' || row.lyrics.length > 150_000
      || (row.syncType !== 'linesync' && row.syncType !== 'richsync')) return null;
  const timed = row.format === 'ttml' ? unisonTTML(row.lyrics)
    : row.format === 'lrc' && row.lyrics.length <= 60_000 && !/\[offset:/i.test(row.lyrics)
      ? { lines: parseSyncedLyrics(row.lyrics), duration: undefined } : null;
  const declaredDuration = durationOf(row.duration);
  if (!timed?.lines.length || [timed.duration, declaredDuration].some(duration =>
    duration !== undefined && Math.abs(duration - playbackDuration) > 2)
    || timed.lines.some(line => line.at > playbackDuration)) return null;
  const matchedDuration = timed.duration ?? declaredDuration;
  // An ISRC can link to a different presentation of the same recording.
  // Without source duration only explicit manual following should be available.
  const timingReason = 'isrc' in recording && matchedDuration === undefined ? 'unconfirmed' : null;
  const synced = timed.lines.sort((a, b) => a.at - b.at);
  const album = typeof row.album === 'string' ? row.album.slice(0, 300) : '';
  return { synced, plain: synced.map(line => line.text), recording: { id: row.id, album, duration: matchedDuration },
    timingReason, identity: JSON.stringify(['unison', videoId, row.id, synced]), provider: 'unison',
    unisonCredit: { songURL: UNISON_ORIGIN + '/song/' + videoId,
      contributorURL: UNISON_ORIGIN + '/curator/' + row.submitter.keyId, contributor: row.submitter.displayName.trim().slice(0, 100) } };
}

export function selectUnisonLyrics(payload: unknown, videoId: string, playbackDuration: number): TrackLyrics | null {
  return VIDEO_ID.test(videoId) ? selectUnisonRecording(payload, { videoId }, playbackDuration) : null;
}

/** Send only the public recording code (or the built-in source's exact video
 * ID), never an addon track ID, stream, account, or configuration URL. */
async function fetchUnisonLyrics(recording: UnisonRecording, duration: number, signal?: AbortSignal): Promise<TrackLyrics | null> {
  const url = new URL('/lyrics', UNISON_ORIGIN);
  if ('videoId' in recording) url.searchParams.set('v', recording.videoId);
  else url.searchParams.set('isrc', recording.isrc);
  const timeout = AbortSignal.timeout(3000);
  const response = await fetch(url.href, { signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer' });
  if (!response.ok || !response.body) return null;
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let payload = '', bytes = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 384_000) { await reader.cancel(); return null; }
      payload += decoder.decode(value, { stream: true });
    }
  } finally { reader.releaseLock(); }
  return selectUnisonRecording(JSON.parse(payload + decoder.decode()), recording, duration);
}


type NativeLyrics = (id: string, signal?: AbortSignal) => Promise<unknown>;

/** Exact recording fallback from the native anonymous YouTube Music broker.
 * It carries plain text only. Keep verified LRCLIB synchronization and
 * its existing manual correction when no exact provider transcript exists. */
export function parseNativeTrackLyrics(payload: unknown, track: EclipseTrack): TrackLyrics | null {
  if (!isRow(payload) || payload.videoId !== track.id || !Array.isArray(payload.plain)) return null;
  const plain = payload.plain.slice(0,250).filter((line): line is string => typeof line === 'string')
    .map(line => line.trim().slice(0,1000)).filter(Boolean);
  if (!plain.length || plain.join('\n').length > 25_000) return null;
  const attribution = typeof payload.attribution === 'string' ? payload.attribution.trim().slice(0,512) : undefined;
  return {synced:[],plain,recording:{album:track.album ?? ''},timingReason:'unconfirmed',
    identity:JSON.stringify(['youtube-music',track.id,plain,attribution]),provider:'youtube-music',attribution};
}

export async function fetchTrackLyrics(track: EclipseTrack, signal?: AbortSignal, playbackDuration?: number,
  source?: string, nativeLyrics?: NativeLyrics): Promise<TrackLyrics | null> {
  let primary: TrackLyrics | null = null, failure: unknown;
  try { primary = await fetchLRCLib(track, signal, playbackDuration, source); }
  catch (error) { if (signal?.aborted) throw error; failure = error; }
  if (signal?.aborted) throw new DOMException('', 'AbortError');
  if (primary?.synced.length && primary.timingReason === null) return primary;
  const isrc = source && source !== YOUTUBE_MUSIC_ID && !isVideoRecording(track) ? publicISRC(track.isrc) : undefined;
  const recording = source === YOUTUBE_MUSIC_ID && VIDEO_ID.test(track.id) ? { videoId: track.id }
    : isrc ? { isrc } : undefined;
  if (recording && playbackDuration && durationOf(playbackDuration)) {
    try {
      const unison = await fetchUnisonLyrics(recording, playbackDuration, signal);
      signal?.throwIfAborted();
      if (unison?.timingReason === null || (unison && !primary?.synced.length)) return unison;
    } catch { signal?.throwIfAborted(); /* Optional provider: keep the original fallback. */ }
  }
  if (nativeLyrics && source === YOUTUBE_MUSIC_ID && VIDEO_ID.test(track.id)) {
    try {
      const exact = parseNativeTrackLyrics(await nativeLyrics(track.id, signal), track);
      if (signal?.aborted) throw new DOMException('', 'AbortError');
      if (exact && primary?.synced.length) {
        // Agreement identifies the words, not the timeline of a video edit.
        // Keep real timestamps available for explicit following only.
        const timedText = normalizeTranscript(primary.synced.map(line => line.text));
        if (timedText && timedText === normalizeTranscript(exact.plain)) {
          return { ...primary, plain: exact.plain, attribution: exact.attribution, provider: exact.provider,
            identity: JSON.stringify([primary.identity, exact.identity]) };
        }
      }
      if (exact) return exact;
    } catch (error) {
      if (signal?.aborted) throw error;
      if (!primary) failure = failure ?? error;
    }
  }
  if (primary) return primary;
  if (failure) throw failure;
  return null;
}
