import { appBridge } from './hosts/shell/bridge';

export type AmvQueryKind = 'amv' | 'edit';
export type YouTubeAmv = { id: string; title: string; creator: string; anime: string };
const VIDEO_ID = /^[A-Za-z0-9_-]{11}$/u;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u;
const MAX_ROWS = 12;

export function youtubeAmvEmbedUrl(id: string) {
  if (!VIDEO_ID.test(id)) throw Error('amv-input');
  return 'https://www.youtube.com/embed/' + id;
}
export function normalizeAmvTitle(value: string) {
  const title = value.trim().replace(/ +/gu, ' ');
  return title.length >= 2 && title.length <= 100 && /[\p{L}\p{N}]/u.test(title) && !CONTROL.test(title) && !title.includes('|') ? title : '';
}
export function youtubeAmvSearchUrl(anime: string, kind: AmvQueryKind) {
  const title = normalizeAmvTitle(anime);
  if (!title) throw Error('amv-input');
  return 'https://www.youtube.com/results?search_query=' + encodeURIComponent(title + (kind === 'amv' ? ' AMV' : ' edit'));
}
function label(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit && !CONTROL.test(value) ? value.trim() : '';
}
export function parseYouTubeAmvs(raw: unknown, anime: string): YouTubeAmv[] {
  if (!Array.isArray(raw) || raw.length > MAX_ROWS) throw Error('amv-response');
  const seen = new Set<string>();
  return raw.flatMap((entry: unknown) => {
    if (!entry || typeof entry !== 'object' || Array.isArray(entry)) return [];
    const { id, title, creator, anime: sourceAnime } = entry as Record<string, unknown>;
    const display = label(title, 180), byline = label(creator, 120);
    if (typeof id !== 'string' || !VIDEO_ID.test(id) || seen.has(id) || !display || !byline || sourceAnime !== anime) return [];
    seen.add(id);
    return [{ id, title: display, creator: byline, anime }];
  });
}
export function searchYouTubeAmvs({ anime, kind, signal }: { anime: string; kind: AmvQueryKind; signal: AbortSignal }): Promise<YouTubeAmv[]> {
  const bridge = appBridge();
  const title = normalizeAmvTitle(anime);
  if (!title || !['amv', 'edit'].includes(kind)) return Promise.reject(Error('amv-input'));
  if (!bridge?.amvCatalogue) return Promise.reject(Error('amv-not-supported'));
  const request = 'amv-' + Array.from(crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  return new Promise((resolve, reject) => {
    let done = false;
    let unsubscribe = () => {};
    const finish = (cancel: boolean) => {
      if (done) return false;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      unsubscribe();
      if (cancel) {
        try { bridge.send({ type: 'youtube-music-request', request, operation: 'amv-stop', value: '' }); } catch { /* Native deadline still applies. */ }
      }
      return true;
    };
    const abort = () => { if (finish(true)) reject(new DOMException('', 'AbortError')); };
    const timer = setTimeout(() => { if (finish(true)) reject(Error('amv-search-timeout')); }, 34_000);
    unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'youtube-music-result' || message.request !== request || !finish(false)) return;
      if (message.error || message.data == null) { reject(Error('amv-search-unavailable')); return; }
      try { resolve(parseYouTubeAmvs(message.data, title)); } catch (reason) { reject(reason); }
    });
    signal.addEventListener('abort', abort, { once: true });
    if (signal.aborted) { abort(); return; }
    try { bridge.send({ type: 'youtube-music-request', request, operation: 'amv-search', value: kind + ':' + title }); }
    catch { if (finish(false)) reject(Error('amv-search-unavailable')); }
  });
}
