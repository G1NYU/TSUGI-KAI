import { appBridge } from './bridge';
import { isMusicBrainzAppearanceOffset, matchMusicBrainz, musicBrainzArtistAppearances, musicBrainzGroupEditions, musicBrainzRecordingCredits, musicBrainzSearchQuery,
  type MusicBrainzAppearancePage, type MusicBrainzCredit, type MusicBrainzEditions, type MusicBrainzMatch, type MusicBrainzQuery } from '@/lib/music/musicbrainz';

export class MusicBrainzUnavailable extends Error {
  constructor(readonly busy = false) { super(busy ? 'busy' : 'unavailable'); }
}

type Bridge = NonNullable<ReturnType<typeof appBridge>>;
type LookupMessage = { type: 'music-brainz-album-lookup' | 'music-brainz-catalogue-lookup'; [key: string]: unknown };

function requestMusicBrainz<T>(bridge: Bridge, message: LookupMessage, signal: AbortSignal, read: (data: unknown) => T): Promise<T> {
  const request = 'musicbrainz-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      signal.removeEventListener('abort', abort);
    };
    const stop = (error: Error) => {
      finish();
      try { bridge.send({ type: 'music-brainz-cancel', request }); } catch { /* The native request is also bounded by its own timeout. */ }
      reject(error);
    };
    const abort = () => stop(new DOMException('', 'AbortError'));
    const timer = setTimeout(() => stop(new MusicBrainzUnavailable()), 9_000);
    const result = message.type === 'music-brainz-album-lookup' ? 'music-brainz-album-result' : 'music-brainz-catalogue-result';
    const unsubscribe = bridge.subscribe(reply => {
      if (reply.type !== result || reply.request !== request) return;
      finish();
      if (reply.error || reply.data == null) reject(new MusicBrainzUnavailable(reply.error === 'busy'));
      else resolve(read(reply.data));
    });
    signal.addEventListener('abort', abort, { once: true });
    try { bridge.send({ ...message, request }); }
    catch { stop(new MusicBrainzUnavailable()); }
  });
}

/** Only an explicit UI action sends public metadata. The native app owns
 * the destination, identification, rate limit and projected cache. */
export function lookupMusicBrainz(lookup: MusicBrainzQuery, signal: AbortSignal): Promise<MusicBrainzMatch | undefined> {
  const bridge = appBridge();
  if (signal.aborted) return Promise.reject(new DOMException('', 'AbortError'));
  if (!bridge || !(lookup.kind === 'release-group' ? bridge.musicBrainzAlbum : bridge.musicBrainzCatalogue) || !musicBrainzSearchQuery(lookup))
    return Promise.reject(new MusicBrainzUnavailable());
  const message: LookupMessage = lookup.kind === 'release-group'
    ? { type: 'music-brainz-album-lookup', title: lookup.title, artist: lookup.artist }
    : { type: 'music-brainz-catalogue-lookup', lookup: lookup.kind === 'artist' ? { kind: 'artist', name: lookup.name }
      : { kind: 'recording', title: lookup.title, artist: lookup.artist, ...(lookup.isrc ? { isrc: lookup.isrc } : {}) } };
  return requestMusicBrainz(bridge, message, signal, data => matchMusicBrainz(lookup, data));
}

export function supportsMusicBrainzCredits(): boolean {
  return appBridge()?.musicBrainzCredits === true;
}

export function lookupMusicBrainzCredits(recording: MusicBrainzMatch, signal: AbortSignal): Promise<MusicBrainzCredit[]> {
  const bridge = appBridge();
  if (signal.aborted) return Promise.reject(new DOMException('', 'AbortError'));
  if (!bridge?.musicBrainzCredits || recording.kind !== 'recording' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(recording.id))
    return Promise.reject(new MusicBrainzUnavailable());
  return requestMusicBrainz(bridge, { type: 'music-brainz-catalogue-lookup', lookup: { kind: 'recording-credits', id: recording.id } }, signal, data => musicBrainzRecordingCredits(recording, data))
    .then(credits => {
      if (!credits) throw new MusicBrainzUnavailable();
      return credits;
    });
}


export function supportsMusicBrainzEditions(): boolean {
  return appBridge()?.musicBrainzEditions === true;
}

export function lookupMusicBrainzEditions(group: MusicBrainzMatch, signal: AbortSignal): Promise<MusicBrainzEditions> {
  const bridge = appBridge();
  if (signal.aborted) return Promise.reject(new DOMException('', 'AbortError'));
  if (!bridge?.musicBrainzEditions || group.kind !== 'release-group' || !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(group.id))
    return Promise.reject(new MusicBrainzUnavailable());
  return requestMusicBrainz(bridge, { type: 'music-brainz-catalogue-lookup', lookup: { kind: 'group-editions', id: group.id } }, signal, data => musicBrainzGroupEditions(group, data))
    .then(editions => {
      if (!editions) throw new MusicBrainzUnavailable();
      return editions;
    });
}


export function supportsMusicBrainzAppearances(): boolean {
  return appBridge()?.musicBrainzAppearances === true;
}

export function lookupMusicBrainzAppearances(artist: MusicBrainzMatch, offset: number, signal: AbortSignal): Promise<MusicBrainzAppearancePage> {
  const bridge = appBridge();
  if (signal.aborted) return Promise.reject(new DOMException('', 'AbortError'));
  if (!bridge?.musicBrainzAppearances || artist.kind !== 'artist' || !isMusicBrainzAppearanceOffset(offset) ||
      !/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(artist.id))
    return Promise.reject(new MusicBrainzUnavailable());
  return requestMusicBrainz(bridge, { type: 'music-brainz-catalogue-lookup', lookup: { kind: 'artist-appearances', id: artist.id, offset } }, signal, data => musicBrainzArtistAppearances(artist, offset, data))
    .then(page => {
      if (!page) throw new MusicBrainzUnavailable();
      return page;
    });
}
