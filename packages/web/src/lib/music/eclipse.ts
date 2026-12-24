/** Public Eclipse addon protocol. Personalized manifest URLs remain runtime-only. */
export const ECLIPSE_STORE_REGISTRY = 'https://eclipsemusic.app/addonstore/registry.json';

export type EclipseStoreEntry = {
  id: string;
  name: string;
  description: string;
  author?: string;
  version?: string;
  icon?: string;
  setupUrl?: string;
  manifestUrl?: string;
};

export type EclipseItemType = 'track' | 'album' | 'artist' | 'playlist';

export type EclipseCatalogDefinition = {
  id: string;
  type: EclipseItemType;
  name: string;
};

/** Catalogue endpoints retain their provider independently of playback. */
export type EclipseCatalogueScope = { provider: 'eclipse'; sourceId: string };
export function isEclipseCatalogueId(value: unknown): value is string {
  return typeof value === 'string' && /^[A-Za-z0-9_-][A-Za-z0-9_:~-]{0,219}$/.test(value);
}

export type MusicCatalogueLink<K extends 'artist' | 'album' = 'artist' | 'album'> =
  ({ provider: 'youtube-music' } | EclipseCatalogueScope) & { kind: K; id: string; title: string };
export type MusicCatalogueLinks = {
  artistLinks?: MusicCatalogueLink<'artist'>[];
  albumLink?: MusicCatalogueLink<'album'>;
};

/** Persist only bounded public catalogue identifiers and their display labels.
 * This is metadata, not authorization to play a recording or invoke an addon. */
export function safeCatalogueLinks(value: unknown, scope?: EclipseCatalogueScope): MusicCatalogueLinks {
  if (!record(value)) return {};
  function link<K extends 'artist' | 'album'>(candidate: unknown, kind: K): MusicCatalogueLink<K> | undefined {
    if (!record(candidate) || candidate.kind !== kind ||
        typeof candidate.id !== 'string' || typeof candidate.title !== 'string' ||
        candidate.title.length > 512 || !candidate.title.trim() ||
        /[\x00-\x1f\x7f]|:\/\/|(?:^|\s)(?:blob:|data:|bearer\s)/i.test(candidate.title)) return;
    const common = { kind, id: candidate.id, title: candidate.title.trim() };
    if (scope) {
      if (candidate.provider !== 'eclipse' || candidate.sourceId !== scope.sourceId || !/^[a-f\d-]{32,40}$/i.test(scope.sourceId) ||
          !isEclipseCatalogueId(candidate.id)) return;
      return { provider: 'eclipse', sourceId: scope.sourceId, ...common };
    }
    if (candidate.provider !== 'youtube-music' || !(kind === 'artist' ? /^UC[\w-]{1,175}$/ : /^MPRE[\w-]{1,175}$/).test(candidate.id)) return;
    return { provider: 'youtube-music', ...common };
  }
  const artists = new Map<string, MusicCatalogueLink<'artist'>>();
  if (Array.isArray(value.artistLinks)) for (const raw of value.artistLinks.slice(0, 16)) {
    const artist = link(raw, 'artist');
    if (artist && !artists.has(artist.id)) artists.set(artist.id, artist);
  }
  const album = link(value.albumLink, 'album');
  return {...(artists.size ? {artistLinks:[...artists.values()]} : {}), ...(album ? {albumLink:album} : {})};
}

export type MusicReleaseKind = 'album' | 'single' | 'ep' | 'compilation' | 'live';
export type MusicDiscographySection = 'albums' | 'singles' | 'eps' | 'compilations' | 'live';

export type EclipseCatalogItem = MusicCatalogueLinks & {
  id: string;
  type: EclipseItemType;
  title: string;
  artist?: string;
  album?: string;
  artworkURL?: string;
  durationMs?: number;
  recordingType?: 'song' | 'video';
  isrc?: string;
  year?: string;
  releaseKind?: MusicReleaseKind;
};

export type EclipseSearchResults = {
  tracks: EclipseTrack[];
  albums: EclipseCatalogItem[];
  artists: EclipseCatalogItem[];
  playlists: EclipseCatalogItem[];
  /** A promoted entity explicitly identified by the provider's search response. */
  topResult?: { type: EclipseItemType; id: string };
};

/** Structured provider detail keeps catalogue sections separate from playback. */
export type EclipseDetail = MusicCatalogueLinks & {
  id: string;
  title: string;
  description?: string;
  artist?: string;
  artworkURL?: string;
  year?: string;
  releaseKind?: MusicReleaseKind;
  audience?: string;
  tracks: EclipseTrack[];
  albums: EclipseCatalogItem[];
  releaseSections?: {title:string; items:EclipseCatalogItem[]; moreAvailable:boolean; section?:MusicDiscographySection}[];
  relatedArtists?: EclipseCatalogItem[];
  featuredPlaylists?: EclipseCatalogItem[];
  relatedReleases?: EclipseCatalogItem[];
  otherVersions?: EclipseCatalogItem[];
  songsPreview?: boolean;
  artistRadioAvailable?: boolean;
  albumRadioAvailable?: boolean;
  albumDiscs?: { number: number; start: number; count: number }[];
  songsCollection?: EclipseCatalogItem;
};

export type EclipseManifest = {
  id: string;
  name: string;
  version: string;
  description?: string;
  icon?: string;
  resources: string[];
  types?: string[];
  catalogs?: EclipseCatalogDefinition[];
};

export type EclipseTrack = MusicCatalogueLinks & {
  id: string;
  title: string;
  artist: string;
  album?: string;
  artworkURL?: string;
  duration?: number;
  recordingType?: 'song' | 'video';
  streamURL?: string;
  isrc?: string;
};

export type EclipseStream = {
  url: string;
  format?: string;
  manifest?: string;
  quality?: string;
};

type RecordValue = Record<string, unknown>;

function record(value: unknown): value is RecordValue {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

/** Never open arbitrary external URI schemes or embedded URL credentials. */
export function safeHttpsUrl(value: unknown): string | undefined {
  const raw = asString(value);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    return url.protocol === 'https:' && !url.username && !url.password ? url.href : undefined;
  } catch {
    return undefined;
  }
}

/**
 * Curated desktop suggestions, not a restriction on manually connected addons.
 * These four registry entries currently require iOS credentials, have an
 * unreachable setup route, or return HLS that TSUGI's music player cannot
 * decode. Keep saved and manually entered source URLs unchanged.
 */
const unavailableDesktopStoreIds = new Set([
  'com.eclipse.community.ytmusic',
  'com.eclipse.community.soundcloud.eclipse',
  'com.eclipse.community.soundcloud',
  'com.eclipse.community.ytmusic.ricky',
]);

export function desktopStoreSuggestions(entries: EclipseStoreEntry[]): EclipseStoreEntry[] {
  return entries.filter(entry => !unavailableDesktopStoreIds.has(entry.id));
}

export function parseStoreRegistry(value: unknown): EclipseStoreEntry[] {
  if (!record(value) || !Array.isArray(value.addons)) {
    throw new Error('The Eclipse addon store returned an invalid registry.');
  }
  const ids = new Set<string>();
  const entries: EclipseStoreEntry[] = [];
  for (const raw of value.addons) {
    if (!record(raw)) continue;
    const id = asString(raw.id);
    const name = asString(raw.name);
    const setupUrl = safeHttpsUrl(raw.setupUrl);
    const manifestUrl = safeHttpsUrl(raw.manifestUrl);
    if (!id || !name || (!setupUrl && !manifestUrl) || ids.has(id)) continue;
    ids.add(id);
    entries.push({
      id, name, setupUrl, manifestUrl,
      description: asString(raw.description) ?? '',
      author: asString(raw.author),
      version: asString(raw.version),
      icon: safeHttpsUrl(raw.icon),
    });
  }
  return entries;
}

/** Accept both a base URL and a full /manifest.json URL, preserving tokenized paths. */
export function manifestUrlFor(input: string): string {
  let url: URL;
  try {
    url = new URL(input.trim());
  } catch {
    throw new Error('Enter a complete HTTPS addon URL.');
  }
  const local = url.hostname === 'localhost' || url.hostname === '127.0.0.1';
  if (!(url.protocol === 'https:' || (local && url.protocol === 'http:')) ||
      url.username || url.password) {
    throw new Error('Only HTTPS addon URLs are supported. HTTP is allowed for localhost development.');
  }
  if (!url.pathname.endsWith('/manifest.json')) {
    url.pathname = url.pathname.replace(/\/$/, '') + '/manifest.json';
  }
  url.hash = '';
  return url.href;
}

function itemType(input: unknown): EclipseItemType | undefined {
  return input === 'track' || input === 'album' || input === 'artist' || input === 'playlist'
    ? input : undefined;
}

export function parseCatalogDefinitions(input: unknown): EclipseCatalogDefinition[] {
  if (!Array.isArray(input)) return [];
  const seen = new Set<string>();
  return input.flatMap((raw): EclipseCatalogDefinition[] => {
    if (!record(raw)) return [];
    const id = asString(raw.id);
    const type = itemType(raw.type);
    const name = asString(raw.name);
    if (!id || !type || !name || seen.has(id)) return [];
    seen.add(id);
    return [{ id, type, name }];
  }).slice(0, 40);
}

function catalogItem(raw: unknown, fallback?: EclipseItemType): EclipseCatalogItem | null {
  if (!record(raw)) return null;
  const type = itemType(raw.type) ?? fallback;
  const id = asString(raw.id);
  const title = asString(raw.title) ?? (type === 'artist' ? asString(raw.name) : undefined);
  if (!type || !id || !title) return null;
  return {
    id, type, title,
    artist: asString(raw.artist) ?? asString(raw.creator),
    album: asString(raw.album),
    artworkURL: safeHttpsUrl(raw.artworkURL),
    durationMs: typeof raw.durationMs === 'number' && raw.durationMs >= 0
      ? raw.durationMs : undefined,
    isrc: asString(raw.isrc),
    year: typeof raw.year === 'number' ? String(raw.year) : asString(raw.year),
  };
}

export function parseCatalogItems(value: unknown, type: EclipseItemType): EclipseCatalogItem[] {
  if (!record(value) || !Array.isArray(value.items)) {
    throw new Error('The addon returned an invalid music catalog.');
  }
  return value.items.flatMap((raw): EclipseCatalogItem[] => {
    const item = catalogItem(raw, type);
    return item && item.type === type ? [item] : [];
  });
}

export function parseSearchResults(value: unknown): EclipseSearchResults {
  if (!record(value)) throw new Error('The addon returned invalid search results.');
  const parseGroup = (key: string, type: EclipseItemType): EclipseCatalogItem[] => {
    const group = value[key];
    if (group === undefined) return [];
    if (!Array.isArray(group)) throw new Error('The addon returned invalid search results.');
    return group.flatMap((raw): EclipseCatalogItem[] => {
      const item = catalogItem(raw, type);
      return item && item.type === type ? [item] : [];
    });
  };
  return {
    tracks: parseTracks(value),
    albums: parseGroup('albums', 'album'),
    artists: parseGroup('artists', 'artist'),
    playlists: parseGroup('playlists', 'playlist'),
  };
}

export function parseDetail(value: unknown, type: Exclude<EclipseItemType, 'track'>): EclipseDetail {
  if (!record(value)) throw new Error('The addon returned an invalid music detail page.');
  const id = asString(value.id);
  const title = asString(value.title) ?? asString(value.name);
  if (!id || !title) throw new Error('The addon returned an invalid music detail page.');
  const rawYear = typeof value.year === 'number' ? String(value.year) : asString(value.year);
  const year = rawYear && /^[1-2]\d{3}$/.test(rawYear) ? rawYear : undefined;
  const trackKey = type === 'artist' ? 'topTracks' : 'tracks';
  const tracks = parseTracks({ tracks: value[trackKey] ?? [] });
  const albums = type === 'artist' && Array.isArray(value.albums)
    ? value.albums.flatMap((raw): EclipseCatalogItem[] => {
      const item = catalogItem(raw, 'album');
      return item?.type === 'album' ? [item] : [];
    })
    : [];
  return {
    id, title,
    description: asString(value.description) ?? asString(value.bio),
    artist: asString(value.artist) ?? asString(value.creator),
    artworkURL: safeHttpsUrl(value.artworkURL),
    ...(year ? { year } : {}),
    tracks, albums,
  };
}

/** Eclipse's per-track protocol has labels, not foreign IDs. A detail page
 * can vouch for its own returned ID; it cannot vouch for links claimed by a track. */
export function tagOwnedEclipseDetail(detail: EclipseDetail, item: EclipseCatalogItem, sourceId: string): EclipseDetail {
  if (detail.id !== item.id || (item.type !== 'album' && item.type !== 'artist')) return detail;
  const scope = { provider: 'eclipse', sourceId } as const;
  const normalized = (name: string) => name.trim().normalize('NFC').replace(/\s+/gu, ' ').toLowerCase();
  const link = { ...scope, id: detail.id, kind: item.type, title: detail.title };
  const links = safeCatalogueLinks(item.type === 'artist' ? { artistLinks: [link] } : { albumLink: link }, scope);
  if (!links.artistLinks?.length && !links.albumLink) return detail;
  const canonical = normalized(detail.title);
  return { ...detail, tracks: detail.tracks.map(track => {
    if (item.type === 'artist' && normalized(track.artist) === canonical) return { ...track, ...links };
    if (item.type === 'album' && (!track.album || normalized(track.album) === canonical))
      return { ...track, ...links, album: track.album || detail.title };
    return track;
  }) };
}

export function parseManifest(value: unknown): EclipseManifest {
  if (!record(value)) throw new Error('The addon did not return a manifest.');
  const id = asString(value.id);
  const name = asString(value.name);
  const version = asString(value.version);
  const resources = Array.isArray(value.resources)
    ? value.resources.filter((r): r is string => typeof r === 'string')
    : [];
  const canSearch = resources.includes('search');
  const canStream = resources.includes('stream');
  if (id && name && version && canStream && !canSearch &&
      Array.isArray(value.drmSystems) && value.drmSystems.some((system: unknown) =>
        typeof system === 'string' && /^(?:widevine|fairplay|com\.widevine\.alpha|com\.apple\.fps)$/i.test(system.trim()))) {
    throw new Error('This addon advertises protected playback but does not offer music search. TSUGI cannot connect it as a Music source.');
  }
  if (!id || !name || !version || !canSearch || !canStream) {
    throw new Error('This addon does not support both music search and streaming.');
  }
  return {
    id, name, version, resources,
    description: asString(value.description),
    icon: safeHttpsUrl(value.icon),
    types: Array.isArray(value.types)
      ? value.types.filter((t): t is string => typeof t === 'string')
      : undefined,
    ...(Array.isArray(value.catalogs) ? { catalogs: parseCatalogDefinitions(value.catalogs) } : {}),
  };
}

export function parseTracks(value: unknown): EclipseTrack[] {
  if (!record(value) || (value.tracks !== undefined && !Array.isArray(value.tracks))) {
    throw new Error('The addon returned invalid search results.');
  }
  return (value.tracks ?? []).flatMap((raw): EclipseTrack[] => {
    if (!record(raw)) return [];
    const id = asString(raw.id);
    const title = asString(raw.title);
    const artist = asString(raw.artist);
    if (!id || !title || !artist) return [];
    const duration = typeof raw.duration === 'number' && Number.isFinite(raw.duration) && raw.duration >= 0 && raw.duration <= 86400
      ? raw.duration : typeof raw.durationMs === 'number' && Number.isFinite(raw.durationMs) && raw.durationMs >= 0 && raw.durationMs <= 86400000
        ? raw.durationMs / 1000 : undefined;
    return [{
      id, title, artist,
      album: asString(raw.album),
      artworkURL: safeHttpsUrl(raw.artworkURL),
      streamURL: safeHttpsUrl(raw.streamURL),
      duration,
      ...(raw.recordingType === 'song' || raw.recordingType === 'video' ? { recordingType: raw.recordingType } : {}),
      isrc: asString(raw.isrc),
    }];
  });
}

export function parseStream(value: unknown): EclipseStream {
  if (!record(value)) throw new Error('The addon returned an invalid stream response.');
  const url = safeHttpsUrl(value.url);
  if (!url) throw new Error('The addon did not provide a secure playable URL.');
  const manifest = asString(value.manifest)?.toLowerCase();
  const format = asString(value.format);
  const hint = format?.toLowerCase();
  const path = new URL(url).pathname.toLowerCase();
  if ((manifest && manifest !== 'none' && manifest !== 'hls') ||
    path.endsWith('.mpd') || hint === 'dash' || hint === 'application/dash+xml') {
    throw new Error('This addon uses an unsupported adaptive stream format.');
  }
  const hls = manifest === 'hls' || path.endsWith('.m3u8') || hint === 'hls' ||
    hint === 'application/vnd.apple.mpegurl' || hint === 'application/x-mpegurl';
  return { url, format, manifest: hls ? 'hls' : manifest, quality: asString(value.quality) };
}

class EclipseHttpError extends Error {
  constructor(readonly status: number, readonly retryAfterMs?: number) {
    // eslint-disable-next-line lingui/no-unlocalized-strings -- preserve the existing provider diagnostic
    super('Request failed (HTTP ' + status + ').');
  }
}

class EclipseTrackUnavailableError extends Error {}
export function isEclipseTrackUnavailable(error: unknown): boolean {
  return error instanceof EclipseTrackUnavailableError ||
    (error instanceof EclipseHttpError && (error.status === 404 || error.status === 410));
}

async function getJson(url: string, signal?: AbortSignal): Promise<unknown> {
  let response: Response;
  try {
    response = await fetch(url, {
      signal,
      credentials: 'omit',
      redirect: 'error',
      cache: 'no-store',
    });
  } catch (error) {
    if (signal?.aborted) throw error;
    // Browser errors may contain private addon URLs; do not surface them.
    throw new Error('Cannot reach the addon. Check its availability and desktop cross-origin support.');
  }
  if (!response.ok) {
    const retryAfter = response.status === 503 ? response.headers.get('Retry-After')?.trim() : undefined;
    // The Eclipse add-on protocol specifies delta-seconds. Do not retry
    // generic outages with no exposed, valid preparation interval.
    const ms = retryAfter && /^\d+$/.test(retryAfter) ? Number(retryAfter) * 1000 : undefined;
    void response.body?.cancel().catch(() => undefined);
    throw new EclipseHttpError(response.status, ms);
  }
  return response.json() as Promise<unknown>;
}

export async function loadStore(signal?: AbortSignal): Promise<EclipseStoreEntry[]> {
  return parseStoreRegistry(await getJson(ECLIPSE_STORE_REGISTRY, signal));
}

export async function loadAddon(input: string, signal?: AbortSignal): Promise<EclipseManifest> {
  return parseManifest(await getJson(manifestUrlFor(input), signal));
}

export function addonEndpoint(input: string, path: string): string {
  const url = new URL(manifestUrlFor(input));
  url.pathname = url.pathname.slice(0, -'manifest.json'.length) + path.replace(/^\//, '');
  // Preserve query-string configuration parameters used by some private addons.
  return url.href;
}

export async function searchAddon(input: string, query: string, signal?: AbortSignal): Promise<EclipseTrack[]> {
  const url = new URL(addonEndpoint(input, 'search'));
  url.searchParams.set('q', query);
  return parseTracks(await getJson(url.href, signal));
}

const PREPARATION_BUDGET_MS = 30_000;
const PREPARATION_RETRIES = 3;

function waitForPreparation(ms: number, signal: AbortSignal): Promise<void> {
  signal.throwIfAborted();
  return new Promise((resolve, reject) => {
    const abort = () => {
      clearTimeout(timer);
      reject(signal.reason);
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', abort);
      resolve();
    }, ms);
    signal.addEventListener('abort', abort, { once: true });
  });
}

async function resolveStreamJson(url: string, signal?: AbortSignal): Promise<unknown> {
  signal?.throwIfAborted();
  let preparing: EclipseHttpError;
  try {
    return await getJson(url, signal);
  } catch (error) {
    if (!(error instanceof EclipseHttpError) || error.retryAfterMs === undefined) throw error;
    preparing = error;
  }

  const budget = new AbortController();
  const waitSignal = signal ? AbortSignal.any([signal, budget.signal]) : budget.signal;
  const start = performance.now();
  const timer = setTimeout(() => budget.abort(), PREPARATION_BUDGET_MS);
  try {
    for (let retry = 0; retry < PREPARATION_RETRIES; retry++) {
      const ms = Math.max(250, preparing.retryAfterMs ?? Infinity);
      if (ms >= PREPARATION_BUDGET_MS - (performance.now() - start)) break;
      try {
        await waitForPreparation(ms, waitSignal);
        waitSignal.throwIfAborted();
        const response = await getJson(url, waitSignal);
        waitSignal.throwIfAborted();
        return response;
      } catch (error) {
        signal?.throwIfAborted();
        if (budget.signal.aborted) break;
        if (!(error instanceof EclipseHttpError) || error.retryAfterMs === undefined) throw error;
        preparing = error;
      }
    }
    signal?.throwIfAborted();
    throw preparing;
  } finally {
    clearTimeout(timer);
  }
}

export async function resolveTrack(input: string, track: EclipseTrack, signal?: AbortSignal): Promise<EclipseStream> {
  if (track.streamURL) return parseStream({ url: track.streamURL });
  const value = await resolveStreamJson(addonEndpoint(input, 'stream/' + encodeURIComponent(track.id)), signal);
  // A null or explicitly empty stream is a catalogue miss. Treat malformed
  // responses, insecure URLs and authentication or entitlement errors as such.
  if (value === null || (record(value) && Object.hasOwn(value, 'url') &&
    (value.url === null || value.url === '') && !('error' in value) && !('code' in value))) {
    // eslint-disable-next-line lingui/no-unlocalized-strings -- preserve the existing provider diagnostic
    throw new EclipseTrackUnavailableError('The addon did not provide a secure playable URL.');
  }
  return parseStream(value);
}

/** Catalog IDs are addon-owned; never resolve them against another provider. */
export async function loadCatalog(
  manifestUrl: string, catalog: EclipseCatalogDefinition, skip = 0, signal?: AbortSignal
): Promise<EclipseCatalogItem[]> {
  const url = new URL(addonEndpoint(manifestUrl, 'catalog/' + encodeURIComponent(catalog.id)));
  url.searchParams.set('skip', String(Math.max(0, Math.floor(skip / 100) * 100)));
  return parseCatalogItems(await getJson(url.href, signal), catalog.type);
}

export async function loadDetail(
  manifestUrl: string, item: EclipseCatalogItem, signal?: AbortSignal
): Promise<EclipseDetail> {
  if (item.type === 'track') throw new Error('Tracks do not have a detail endpoint.');
  const endpoint = addonEndpoint(manifestUrl, item.type + '/' + encodeURIComponent(item.id));
  return parseDetail(await getJson(endpoint, signal), item.type);
}

export async function searchAddonAll(
  manifestUrl: string, query: string, signal?: AbortSignal
): Promise<EclipseSearchResults> {
  const url = new URL(addonEndpoint(manifestUrl, 'search'));
  url.searchParams.set('q', query);
  return parseSearchResults(await getJson(url.href, signal));
}

/** Catalog metadata is in milliseconds; the HTML audio player expects seconds. */
export function catalogTrack(item: EclipseCatalogItem): EclipseTrack {
  if (item.type !== 'track') throw new Error('This catalog item is not a track.');
  return {
    id: item.id, title: item.title, artist: item.artist ?? '',
    album: item.album,
    ...(item.artistLinks?.length ? { artistLinks: item.artistLinks } : {}),
    ...(item.albumLink ? { albumLink: item.albumLink } : {}),
    artworkURL: item.artworkURL,
    duration: item.durationMs === undefined ? undefined : item.durationMs / 1000,
    ...(item.recordingType ? { recordingType: item.recordingType } : {}),
    isrc: item.isrc,
  };
}
