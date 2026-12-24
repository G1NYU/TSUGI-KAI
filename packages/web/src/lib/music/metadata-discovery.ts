import type { EclipseCatalogDefinition, EclipseCatalogItem, EclipseTrack } from './eclipse';
import type { MusicProvider } from './providers';

type CatalogReader = Pick<MusicProvider, 'catalogs' | 'catalog'>;
export type DiscoveryShelf = {
  catalog: EclipseCatalogDefinition;
  items: EclipseCatalogItem[];
  unavailable: boolean;
  metadata: boolean;
};

function checkActive(signal?: AbortSignal): void {
  if (signal?.aborted) throw new DOMException('', 'AbortError');
}

async function readShelves(provider: CatalogReader, metadata: boolean, signal?: AbortSignal, refresh = false): Promise<DiscoveryShelf[]> {
  checkActive(signal);
  const catalogs = await provider.catalogs(signal, refresh);
  checkActive(signal);
  const rows = await Promise.all(catalogs.map(async catalog => {
    try {
      const items = await provider.catalog(catalog, 0, signal);
      checkActive(signal);
      return { catalog, items, unavailable: false, metadata };
    } catch {
      checkActive(signal);
      return { catalog, items: [], unavailable: true, metadata };
    }
  }));
  checkActive(signal);
  return rows;
}

/** A successful primary catalogue always wins. Metadata never grants playback
 * access, and a failed primary manifest must not be hidden by fallback data. */
export async function loadDiscoveryShelves(primary: CatalogReader, metadata: CatalogReader | undefined,
  signal?: AbortSignal, refresh = false): Promise<DiscoveryShelf[]> {
  const rows = await readShelves(primary, false, signal, refresh);
  if (!metadata || rows.some(row => row.items.length > 0)) return rows;
  try {
    const fallback = await readShelves(metadata, true, signal, refresh);
    if (fallback.some(row => row.items.length > 0)) {
      return [...rows.filter(row => row.unavailable), ...fallback];
    }
  } catch {
    checkActive(signal);
  }
  return rows;
}

const identity = (value: string | undefined) => (value ?? '').normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ');

/** Only an unambiguous recording from the actual playback provider can play
 * automatically. Never queue a metadata ID, and do not guess across versions. */
export function exactDiscoveryTrack(target: EclipseTrack, candidates: EclipseTrack[]): EclipseTrack | null {
  const title = identity(target.title), artist = identity(target.artist), album = identity(target.album);
  const isrc = identity(target.isrc);
  const compatible = candidates.filter(track => {
    if (!track.id.trim()) return false;
    if (target.recordingType && track.recordingType && target.recordingType !== track.recordingType) return false;
    if (target.duration && track.duration && Math.abs(target.duration - track.duration) > 8) return false;
    if (isrc && track.isrc && identity(track.isrc) !== isrc) return false;
    return true;
  });
  const byIsrc = isrc ? compatible.filter(track => identity(track.isrc) === isrc) : [];
  const exact = byIsrc.length ? byIsrc : title && artist ? compatible.filter(track =>
    identity(track.title) === title && identity(track.artist) === artist &&
    (!album || !track.album || identity(track.album) === album)) : [];
  const distinct = new Map(exact.map(track => [track.id, track]));
  return distinct.size === 1 ? distinct.values().next().value ?? null : null;
}

/** A bounded batch of explicit, ordered source searches. A missing recording is
 * not a request failure; a request failure aborts the batch before any commit.
 * Callers receive only addon-owned matches and must still resolve playback. */
export async function matchDiscoveryTracks(provider: Pick<MusicProvider, 'search'>,
  targets: readonly EclipseTrack[], signal: AbortSignal,
  onProgress: (done: number, total: number) => void = () => {}): Promise<(EclipseTrack | null)[]> {
  checkActive(signal);
  if (targets.length > 1000) throw new Error('Collection exceeds matching limit.');
  const controller = new AbortController();
  const cancel = () => controller.abort();
  signal.addEventListener('abort', cancel, { once: true });
  const matches: (EclipseTrack | null)[] = targets.map(() => null);
  const searches = new Map<string, Promise<EclipseTrack[]>>();
  let cursor = 0, done = 0;
  async function search(query: string): Promise<EclipseTrack[]> {
    const request = new AbortController();
    const stop = () => request.abort();
    controller.signal.addEventListener('abort', stop, { once: true });
    const timer = setTimeout(stop, 12_000);
    try {
      checkActive(controller.signal);
      const result = await provider.search(query, request.signal);
      checkActive(request.signal);
      return result.tracks;
    } finally {
      clearTimeout(timer);
      controller.signal.removeEventListener('abort', stop);
    }
  }
  async function worker() {
    while (cursor < targets.length) {
      checkActive(controller.signal);
      const at = cursor++;
      const target = targets[at];
      const title = target.title.trim(), artist = target.artist.trim();
      const query = artist + ' ' + title;
      if (title && artist && query.length <= 512 && !/[\x00-\x1f\x7f]|:\/\//.test(query)) {
        let pending = searches.get(query);
        if (!pending) { pending = search(query); searches.set(query, pending); }
        matches[at] = exactDiscoveryTrack(target, await pending);
      }
      checkActive(controller.signal);
      onProgress(++done, targets.length);
    }
  }
  try {
    await Promise.all([worker(), worker()]);
    checkActive(controller.signal);
    return matches;
  } finally {
    controller.abort();
    signal.removeEventListener('abort', cancel);
  }
}

/** Saved metadata collections are ordered local snapshots. Their key belongs to
 * library identity only and must never be passed to a provider detail endpoint. */
export function metadataSnapshotItem(item: EclipseCatalogItem): EclipseCatalogItem {
  return { ...item, id: 'tsugi:metadata:youtube-music:' + item.id };
}
