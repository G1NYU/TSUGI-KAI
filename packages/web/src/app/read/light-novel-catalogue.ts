/** Public lookup of MangaBaka's top-level metadata.
 * https://mangabaka.org/developers/guides/first-request
 * https://mangabaka.org/about/data-license */
export const MANGABAKA_NOVEL_API = 'https://api.mangabaka.org/v2/series/search';
export const MANGABAKA_NOVEL_LICENSE = 'https://mangabaka.org/about/data-license';
export const NOVEL_SEARCH_LIMIT = 12;
const NOVEL_POPULAR_LIMIT = 6;
const NOVEL_POPULAR_TTL = 15 * 60 * 1000;
const CATALOGUE_RESPONSE_LIMIT = 768 * 1024;
export const CATALOGUE_NOVEL_TITLE_LIMIT = 1000;
const RATINGS = ['safe', 'suggestive'] as const;
const isRecord = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === 'object' && !Array.isArray(value);

export type NovelCatalogueIdentity = { provider: 'mangabaka'; id: number };
export type NovelCatalogueResult = {
  identity: NovelCatalogueIdentity; title: string; alternate: string; author: string; year: string; cover?: string;
};

export function isNovelCatalogueIdentity(value: unknown): value is NovelCatalogueIdentity {
  return isRecord(value) && Object.keys(value).length === 2 && value.provider === 'mangabaka' &&
    typeof value.id === 'number' && Number.isSafeInteger(value.id) && value.id > 0;
}
export function novelCatalogueUrl(identity: NovelCatalogueIdentity) {
  return `https://mangabaka.org/novel/${identity.id}`;
}

export function novelCatalogueQuery(raw: string) {
  const clean = raw.trim().replace(/\s+/gu, ' ');
  return clean.length >= 2 && clean.length <= 220 && !/[\u0000-\u001f\u007f]/.test(clean) ? clean : '';
}

function cleanLabel(value: unknown, limit: number) {
  return typeof value === 'string' && value.length <= limit && !/[\u0000-\u001f\u007f]/.test(value) ? value.trim() : '';
}

const coverCache = new Map<number, string>();
function rememberCover(id: number, cover: string) {
  if (coverCache.size >= 256 && !coverCache.has(id)) {
    const key = coverCache.keys().next().value;
    if (key !== undefined) coverCache.delete(key);
  }
  coverCache.set(id, cover);
}
export function novelCoverURL(cover: unknown): string | undefined {
  if (!isRecord(cover) || typeof cover.url_template !== 'string' || cover.url_template.length > 2000) return;
  const exact = /^https:\/\/cdn\.mangabaka\.org\/plain\/w\{width\}\/([A-Za-z0-9_-]+)\.\{format\}$/u.exec(cover.url_template);
  if (!exact) return;
  return 'https://cdn.mangabaka.org/plain/w240/' + exact[1] + '.jpg';
}
export const cachedNovelCover = (id: number) => coverCache.get(id);

function parseNovelMetadata(payload: unknown, ratings: readonly string[], limit: number) {
  if (!isRecord(payload) || payload.status !== 200 || !Array.isArray(payload.data)) throw new Error('novel-catalogue-response');
  const results: NovelCatalogueResult[] = [];
  const seen = new Set<number>();
  for (const raw of payload.data.slice(0, limit)) {
    if (!isRecord(raw) || raw.type !== 'novel' || raw.state !== 'active' || raw.merged_with !== null ||
      !ratings.some(rating => rating === raw.content_rating)) continue;
    const identity = { provider: 'mangabaka', id: raw.id };
    if (!isNovelCatalogueIdentity(identity) || seen.has(identity.id) || !Array.isArray(raw.titles)) continue;
    const titles = raw.titles.slice(0, 100).flatMap(entry => {
      if (!isRecord(entry)) return [];
      const title = cleanLabel(entry.title, CATALOGUE_NOVEL_TITLE_LIMIT);
      return title ? [{ title, language: entry.language, primary: entry.is_primary === true }] : [];
    });
    const english = titles.find(entry => entry.language === 'en' && entry.primary);
    const original = titles.find(entry => entry.language === raw.original_language && entry.primary) ??
      titles.find(entry => entry.language === 'ja-Latn' && entry.primary);
    const title = (english ?? original ?? titles.find(entry => entry.primary) ?? titles[0])?.title;
    if (!title) continue;
    const alternate = english && original && english.title !== original.title ? original.title : '';
    const author = Array.isArray(raw.authors) ? raw.authors.slice(0, 3).map(value => cleanLabel(value, 120)).filter(Boolean).join(', ') : '';
    const start = isRecord(raw.published) && typeof raw.published.start_date === 'string' ? raw.published.start_date : '';
    const year = /^\d{4}-\d{2}-\d{2}$/.test(start) && start.slice(0, 4) !== '0000' ? start.slice(0, 4) : '';
    const cover = novelCoverURL(raw.cover);
    if (cover) rememberCover(identity.id, cover);
    seen.add(identity.id);
    results.push({ identity, title, alternate, author, year, ...(cover ? { cover } : {}) });
  }
  const hasMore = isRecord(payload.pagination) && typeof payload.pagination.next === 'string';
  return { results, hasMore };
}

export function parseNovelCatalogue(payload: unknown) {
  return parseNovelMetadata(payload, RATINGS, NOVEL_SEARCH_LIMIT);
}

let mangaBakaRetryAt = 0;
let popularCatalogue: { expiresAt: number; results: NovelCatalogueResult[] } | undefined;

/** One non-personal, provider-ranked request when the catalogue is opened.
 * Keep the order the provider returns. Do not mix in search history or shelf data. */
export async function fetchPopularNovelCatalogue(signal: AbortSignal) {
  signal.throwIfAborted();
  if (popularCatalogue && Date.now() < popularCatalogue.expiresAt) return popularCatalogue.results;
  if (Date.now() < mangaBakaRetryAt) throw new Error('novel-catalogue-rate');
  const url = new URL(MANGABAKA_NOVEL_API);
  url.searchParams.set('type', 'novel');
  url.searchParams.set('content_rating', 'safe');
  url.searchParams.set('sort_by', 'popularity_asc');
  url.searchParams.set('limit', String(NOVEL_POPULAR_LIMIT));
  const { results } = parseNovelMetadata(await fetchNovelMetadata(url, signal), ['safe'], NOVEL_POPULAR_LIMIT);
  signal.throwIfAborted();
  if (results.length) popularCatalogue = { expiresAt: Date.now() + NOVEL_POPULAR_TTL, results };
  return results;
}

export async function searchNovelCatalogue(query: string, signal: AbortSignal) {
  const cleaned = novelCatalogueQuery(query);
  if (!cleaned) throw new Error('novel-catalogue-query');
  if (Date.now() < mangaBakaRetryAt) throw new Error('novel-catalogue-rate');
  const url = new URL(MANGABAKA_NOVEL_API);
  url.searchParams.set('q', cleaned);
  url.searchParams.set('type', 'novel');
  url.searchParams.set('limit', String(NOVEL_SEARCH_LIMIT));
  RATINGS.forEach(rating => url.searchParams.append('content_rating', rating));
  return parseNovelCatalogue(await fetchNovelMetadata(url, signal));
}

async function fetchNovelMetadata(url: URL, signal: AbortSignal) {
  const timeout = AbortSignal.timeout(10_000);
  const response = await fetch(url, {
    signal: AbortSignal.any([signal, timeout]), credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    headers: { Accept: 'application/json' },
  });
  if (response.status === 429) {
    const after = response.headers.get('Retry-After');
    const delay = after && /^\d{1,5}$/.test(after) ? Number(after) * 1000 : after ? Date.parse(after) - Date.now() : NaN;
    mangaBakaRetryAt = Date.now() + (Number.isFinite(delay) ? Math.max(1000, delay) : 10_000);
    throw new Error('novel-catalogue-rate');
  }
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > CATALOGUE_RESPONSE_LIMIT)
    throw new Error('novel-catalogue-response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let bytes = 0, text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > CATALOGUE_RESPONSE_LIMIT) throw new Error('novel-catalogue-response');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}

/** Old shelf rows retain their existing IDs and progress without a migration.
 * Hydrate covers only when the corresponding saved row becomes visible. */
let tail: Promise<unknown> = Promise.resolve();
const coverLookups = new Map<number, Promise<string | undefined>>();
const missingCovers = new Set<number>();

export function fetchSavedNovelCover(id: number) {
  const identity = { provider: 'mangabaka', id };
  if (!isNovelCatalogueIdentity(identity) || missingCovers.has(id)) return Promise.resolve(undefined);
  const known = cachedNovelCover(id);
  if (known) return Promise.resolve(known);
  const pending = coverLookups.get(id);
  if (pending) return pending;
  if (coverLookups.size >= 12) return Promise.resolve(undefined);
  const request = tail.then(async () => {
    if (Date.now() < mangaBakaRetryAt) return undefined;
    try {
      const row = await fetchNovelMetadata(new URL('/v2/series/' + String(id), MANGABAKA_NOVEL_API), new AbortController().signal);
      if (!isRecord(row) || !isRecord(row.data) || row.data.id !== id) return;
      const cover = parseNovelCatalogue({ ...row, data: [row.data] }).results[0]?.cover;
      if (!cover && missingCovers.size < 512) missingCovers.add(id);
      return cover;
    } catch { return undefined; }
  }).finally(() => coverLookups.delete(id));
  coverLookups.set(id, request);
  tail = request;
  return request;
}
