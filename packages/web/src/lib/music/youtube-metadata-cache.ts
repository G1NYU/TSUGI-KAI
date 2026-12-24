/* eslint-disable lingui/no-unlocalized-strings -- internal transport/cache diagnostics */
/** Anonymous decoded YouTube Music display data only. No raw provider replies,
 * resolved audio, radio, account state or durable storage enter this cache. */
type Entry = { json: string; bytes: number; expires: number };
type Flight = { controller: AbortController; promise: Promise<unknown>; readers: number; settled: boolean };
const abortError = () => new DOMException('', 'AbortError');

function publicArtwork(value: unknown): boolean {
  if (typeof value !== 'string' || value.length > 2048) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.hash) return false;
    if (/^(?:lh[3-6]\.googleusercontent\.com|yt3\.(?:ggpht|googleusercontent)\.com)$/.test(url.hostname))
      return !url.search;
    if (url.hostname !== 'i.ytimg.com' ||
        !/^\/(?:vi|vi_webp)\/[\w-]{11}\/(?:default|mqdefault|hqdefault|sddefault|maxresdefault)\.(?:jpg|webp)$/.test(url.pathname)) return false;
    if (!url.search) return true;
    const params = [...url.searchParams];
    return params.length === 2 && url.searchParams.has('sqp') && url.searchParams.has('rs')
      && params.every(([key, value]) => ['sqp','rs'].includes(key) && /^[\w-]{1,512}$/.test(value));
  } catch { return false; }
}

export class YouTubeMetadataCache {
  private entries = new Map<string, Entry>();
  private flights = new Map<string, Flight>();
  private active = new Set<Flight>();
  private bytes = 0;
  constructor(private readonly maxEntries = 32, private readonly maxBytes = 2 * 1024 * 1024,
    private readonly maxEntryBytes = 256 * 1024, private readonly now = () => Date.now()) {}

  clear(): void {
    this.entries.clear();
    this.bytes = 0;
    this.flights.clear();
    for (const flight of this.active) flight.controller.abort();
    this.active.clear();
  }

  private remove(key: string): void {
    const entry = this.entries.get(key);
    if (entry) this.bytes -= entry.bytes;
    this.entries.delete(key);
  }

  private remember(key: string, value: unknown, ttl: number): void {
    let safe = true;
    let json: string;
    try {
      json = JSON.stringify(value, (name, field: unknown) => {
        if (name === 'artworkURL' && field !== undefined && !publicArtwork(field)) safe = false;
        if (/^(?:streamURL|url|headers|cookies?|authorization|token|continuation)$/i.test(name)) safe = false;
        return field;
      });
    } catch { return; }
    if (!safe || typeof json !== 'string') return;
    const bytes = new TextEncoder().encode(key + json).byteLength;
    if (bytes > this.maxEntryBytes || bytes > this.maxBytes) return;
    this.remove(key);
    this.entries.set(key, { json, bytes, expires: this.now() + ttl });
    this.bytes += bytes;
    for (const [old, entry] of this.entries) if (entry.expires <= this.now()) this.remove(old);
    while (this.entries.size > this.maxEntries || this.bytes > this.maxBytes) {
      const oldest = this.entries.keys().next();
      if (oldest.done) break;
      this.remove(oldest.value);
    }
  }

  async read<T>(key: string, ttl: number, load: (signal: AbortSignal) => Promise<T>,
    usable: (value: T) => boolean, signal?: AbortSignal, refresh = false): Promise<T> {
    if (signal?.aborted) throw abortError();
    let flight = refresh ? undefined : this.flights.get(key);
    if (!refresh && !flight) {
      const hit = this.entries.get(key);
      if (hit && hit.expires > this.now()) {
        this.entries.delete(key);
        this.entries.set(key, hit);
        await Promise.resolve();
        if (signal?.aborted) throw abortError();
        return JSON.parse(hit.json) as T;
      }
      if (hit) this.remove(key);
    }
    if (!flight) {
      if (this.active.size >= 8) throw Error('Too many YouTube Music metadata requests.');
      const controller = new AbortController();
      // The first microtask runs after registering this exact flight and its
      // readers. A superseded or abandoned flight cannot refill the cache.
      const current: Flight = {
        controller, readers: 0, settled: false,
        promise: Promise.resolve().then(() => {
          if (controller.signal.aborted) throw abortError();
          return load(controller.signal);
        }),
      };
      this.flights.set(key, current);
      this.active.add(current);
      const finish = () => {
        current.settled = true;
        this.active.delete(current);
        if (this.flights.get(key) === current) this.flights.delete(key);
      };
      void current.promise.then(value => {
        try {
          if (!controller.signal.aborted && this.flights.get(key) === current && usable(value as T))
            this.remember(key, value, ttl);
        } finally { finish(); }
      }, finish);
      flight = current;
    }
    const joined = flight;
    joined.readers++;
    return new Promise<T>((resolve, reject) => {
      let done = false;
      const finish = () => {
        if (done) return false;
        done = true;
        signal?.removeEventListener('abort', abort);
        joined.controller.signal.removeEventListener('abort', abort);
        joined.readers--;
        if (!joined.settled && joined.readers === 0) {
          if (this.flights.get(key) === joined) this.flights.delete(key);
          joined.controller.abort();
        }
        return true;
      };
      const abort = () => { if (finish()) reject(abortError()); };
      signal?.addEventListener('abort', abort, { once: true });
      joined.controller.signal.addEventListener('abort', abort, { once: true });
      if (signal?.aborted || joined.controller.signal.aborted) { abort(); return; }
      void joined.promise.then(value => {
        if (finish()) {
          // No caller can mutate another reader's result or the cached copy.
          try { resolve(structuredClone(value) as T); } catch (error) { reject(error); }
        }
      }, error => { if (finish()) reject(error); });
    });
  }
}
