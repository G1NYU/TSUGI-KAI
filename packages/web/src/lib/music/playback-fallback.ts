import type { MusicConnection } from './connections';
import type { EclipseSearchResults, EclipseStream, EclipseTrack } from './eclipse';
import { exactDiscoveryTrack } from './metadata-discovery';

export type ResolvedMusicRecording = { source: MusicConnection; track: EclipseTrack; stream: EclipseStream };

export function eclipseSource(source: MusicConnection): boolean {
  return source.kind === undefined || source.kind === 'eclipse';
}

export function recordingSearchQuery(track: Pick<EclipseTrack, 'title' | 'artist'>): string | null {
  const title = track.title.trim(), artist = track.artist.trim();
  const query = artist + ' ' + title;
  return title && artist && query.length <= 512 && !/[\x00-\x1f\x7f]|:\/\//.test(query) ? query : null;
}

type FallbackOptions = {
  source: MusicConnection;
  alternatives: readonly MusicConnection[];
  track: EclipseTrack;
  signal: AbortSignal;
  isAvailable(source: MusicConnection): boolean;
  search(source: MusicConnection, query: string, signal: AbortSignal): Promise<EclipseSearchResults>;
  resolve(source: MusicConnection, track: EclipseTrack, signal: AbortSignal): Promise<EclipseStream>;
};

/** Keep IDs bound to their source. Probe the user's connected sources in
 * order, with a bound on each request and the total wait. Don't use this on
 * arbitrary text searches, authorization errors, or decoder failures. */
export async function resolveEclipseFallback(options: FallbackOptions): Promise<ResolvedMusicRecording | null> {
  const { source, alternatives, track, signal, isAvailable, search, resolve } = options;
  signal.throwIfAborted();
  const query = recordingSearchQuery(track);
  if (!eclipseSource(source) || !query) return null;
  const budget = AbortSignal.any([signal, AbortSignal.timeout(16_000)]);
  const tried = new Set([source.id]);
  for (const candidate of alternatives) {
    signal.throwIfAborted();
    if (budget.aborted) break;
    if (tried.has(candidate.id) || !isAvailable(candidate) ||
      !candidate.manifest.resources.includes('search') || !candidate.manifest.resources.includes('stream')) continue;
    tried.add(candidate.id);
    const attempt = AbortSignal.any([budget, AbortSignal.timeout(4_000)]);
    try {
      const result = await search(candidate, query, attempt);
      attempt.throwIfAborted();
      const match = exactDiscoveryTrack(track, result.tracks);
      if (!match || !isAvailable(candidate)) continue;
      const stream = await resolve(candidate, match, attempt);
      attempt.throwIfAborted();
      if (isAvailable(candidate)) return { source: candidate, track: match, stream };
    } catch {
      // An unavailable alternate does not hide cancellation or affect a
      // different playback session. Do not retry the same provider.
      signal.throwIfAborted();
    }
  }
  return null;
}
