import { animeLookupTitle } from './anime-collection-links';
import { TENRAI_API } from './tenrai';

export type AnimeSeriesIntent = Readonly<{ title: string; malId?: number }>;
export type RelatedAnimeWork = Readonly<{
  id: number;
  medium: 'anime' | 'manga';
  relation: 'source' | 'prequel' | 'sequel' | 'side-story' | 'alternative';
  title: string;
}>;

/* eslint-disable lingui/no-unlocalized-strings -- fixed MAL relationship API values */
const RELATIONS: ReadonlyMap<string, RelatedAnimeWork['relation']> = new Map([
  ['Adaptation', 'source'], ['Source', 'source'], ['Prequel', 'prequel'], ['Sequel', 'sequel'],
  ['Side Story', 'side-story'], ['Alternative Version', 'alternative'],
]);
/* eslint-enable lingui/no-unlocalized-strings */
const MAX_BODY = 128 * 1024;
const MAX_IDS = 24;
const obj = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const id = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
export function publicWatchMalId(mediaId: string): number | undefined {
  const match = /^mal:([1-9][0-9]{0,9})$/.exec(mediaId);
  const found = match ? Number(match[1]) : NaN;
  return id(found) ? found : undefined;
}
export function normalizeSeriesIntent(title: string, malId?: number): AnimeSeriesIntent | null {
  const value = animeLookupTitle(title);
  return value ? { title: value, ...(id(malId) ? { malId } : {}) } : null;
}
export function relatedMalUrl(work: Pick<RelatedAnimeWork, 'medium' | 'id'>) {
  if ((work.medium !== 'anime' && work.medium !== 'manga') || !id(work.id)) throw Error('anime-series-link-identity');
  return 'https://myanimelist.net/' + work.medium + '/' + work.id;
}
export function decodeAnimeSeriesLinks(value: unknown, originalId: number): RelatedAnimeWork[] {
  const data = obj(value)?.data;
  if (!id(originalId) || !Array.isArray(data) || data.length > 40) throw Error('anime-series-link-response');
  const found = new Map<string, RelatedAnimeWork>();
  for (const raw of data) {
    const row = obj(raw);
    const relation = typeof row?.relation === 'string' ? RELATIONS.get(row.relation) : undefined;
    if (!relation || !Array.isArray(row?.entry)) continue;
    for (const value of row.entry.slice(0, MAX_IDS)) {
      const node = obj(value);
      const medium = node?.type;
      const title = typeof node?.name === 'string' ? animeLookupTitle(node.name) : '';
      const key = node?.mal_id;
      if (!id(key) || !title || (medium !== 'anime' && medium !== 'manga')) continue;
      if ((medium === 'anime' && key === originalId) || (medium === 'manga') !== (relation === 'source')) continue;
      const identity = medium + ':' + key;
      if (!found.has(identity)) found.set(identity, { id: key, title, medium, relation });
      if (found.size >= MAX_IDS) return [...found.values()];
    }
  }
  return [...found.values()];
}

async function fetchBoundedCatalogue(url: string, signal: AbortSignal, request: typeof fetch) {
  const response = await request(url, {
    signal, credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer', cache: 'no-store',
    headers: { Accept: 'application/json' },
  });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_BODY) throw Error('anime-series-link-response');
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BODY) throw Error('anime-series-link-response');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}

export async function fetchAnimeSeriesLinks(malId: number, signal: AbortSignal, request: typeof fetch = fetch) {
  if (!id(malId)) throw Error('anime-series-link-identity');
  return decodeAnimeSeriesLinks(await fetchBoundedCatalogue(TENRAI_API + 'anime/' + malId + '/relations?sfw=true', signal, request), malId);
}

export type VerifiedWrittenEdition = { id: number; format: 'manga' | 'novel'; title: string };
export function writtenEditionUrl(entry: VerifiedWrittenEdition) {
  if (!id(entry.id) || !['manga', 'novel'].includes(entry.format)) throw Error('anime-series-edition-id');
  return 'https://mangabaka.org/' + entry.format + '/' + entry.id;
}
export function decodeWrittenEditions(value: unknown, malWorkId: number): VerifiedWrittenEdition[] {
  const rows = obj(obj(value)?.data)?.series;
  if (!id(malWorkId) || !Array.isArray(rows) || rows.length > 40) throw Error('anime-series-edition-response');
  const found = new Map<number, VerifiedWrittenEdition>();
  const ambiguous = new Set<number>();
  for (const raw of rows) {
    const row = obj(raw);
    const format = row?.type;
    const title = typeof row?.title === 'string' ? animeLookupTitle(row.title) : '';
    if (!row || row.state !== 'active' || row.merged_with !== null || !['safe','suggestive'].includes(String(row.content_rating)) ||
      obj(obj(row.source)?.my_anime_list)?.id !== malWorkId || !id(row.id) || !title || (format !== 'manga' && format !== 'novel')) continue;
    if (ambiguous.has(row.id)) continue;
    const previous = found.get(row.id);
    if (previous && (previous.format !== format || previous.title !== title)) {
      found.delete(row.id);ambiguous.add(row.id);
    } else if (!previous) found.set(row.id, {id:row.id,format,title});
  }
  return [...found.values()];
}
export async function fetchWrittenEditions(malWorkId: number, signal: AbortSignal, request: typeof fetch = fetch) {
  if (!id(malWorkId)) throw Error('anime-series-edition-id');
  return decodeWrittenEditions(await fetchBoundedCatalogue('https://api.mangabaka.org/v1/source/my-anime-list/' + malWorkId, signal, request), malWorkId);
}
