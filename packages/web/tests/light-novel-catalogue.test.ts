import { afterEach, describe, expect, it, vi } from 'vitest';
import { fetchPopularNovelCatalogue, MANGABAKA_NOVEL_API, novelCatalogueQuery, novelCoverURL, novelCatalogueUrl, parseNovelCatalogue, searchNovelCatalogue } from '../src/app/read/light-novel-catalogue';

const novel = (patch: Record<string, unknown> = {}) => ({
  id: 501, type: 'novel', state: 'active', merged_with: null, original_language: 'ja', content_rating: 'safe',
  canonical_url: 'https://other.invalid/arbitrary-website',
  titles: [ { title: '小説', language: 'ja', is_primary: true }, { title: ' Novel ', language: 'en', is_primary: true } ],
  published: { start_date: '2021-08-03' }, authors: ['Fixture Author'],
  source: { anilist: { id: 123, title: 'Wrong title' } }, ...patch,
});
const payload = (data: unknown[] = []) => ({ status: 200, pagination: { next: 'https://untrusted.invalid/next' }, data });

describe('novel catalogue', () => {
  afterEach(() => vi.unstubAllGlobals());

  it('uses only active, non-merged MangaBaka novel identities and native metadata', () => {
    const { results, hasMore } = parseNovelCatalogue(payload([
      novel({ id: 1, type: 'manga' }), novel({ id: 2, merged_with: 321 }), novel({ id: 3, state: 'deleted' }),
      novel({ id: 4, content_rating: 'erotica' }), novel({ id: 5, content_rating: undefined }),
      novel({ id: '6' }), novel({ id: 7, titles: [] }),
      novel(), novel(), novel({ id: 502, content_rating: 'suggestive', published: null }),
    ]));
    expect(hasMore).toBe(true);
    expect(results).toEqual([
      { identity: { provider: 'mangabaka', id: 501 }, title: 'Novel', alternate: '小説', year: '2021', author: 'Fixture Author' },
      { identity: { provider: 'mangabaka', id: 502 }, title: 'Novel', alternate: '小説', year: '', author: 'Fixture Author' },
    ]);
    expect(novelCatalogueUrl(results[0].identity)).toBe('https://mangabaka.org/novel/501');
    expect(parseNovelCatalogue(payload([novel({ titles: [{title: 'A'.repeat(650), is_primary: true}] })])).results[0].title).toHaveLength(650);
    expect(() => parseNovelCatalogue({ status: 503, data: [] })).toThrow('novel-catalogue-response');
    expect(() => parseNovelCatalogue({ status: 200, data: {} })).toThrow('novel-catalogue-response');
  });

  it('sends only an escaped query, constrained filters, no credentials or referrer, and accepts an abort signal', async () => {
    const mock = vi.fn(async (_url: URL, _init: RequestInit) => new Response(JSON.stringify(payload([novel()]))));
    vi.stubGlobal('fetch', mock);
    const signal = new AbortController().signal;
    expect(novelCatalogueQuery('   ')).toBe('');
    expect(novelCatalogueQuery('長い     題名')).toBe('長い 題名');
    await expect(searchNovelCatalogue('  title ?& #  ', signal)).resolves.toMatchObject({ results: [{ title: 'Novel' }] });
    const [url, init] = mock.mock.calls[0];
    expect(url.origin + url.pathname).toBe(MANGABAKA_NOVEL_API);
    expect(Object.fromEntries(url.searchParams)).toMatchObject({ q: 'title ?& #', type: 'novel', limit: '12' });
    expect(url.searchParams.getAll('content_rating')).toEqual(['safe', 'suggestive']);
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    expect(init.signal).toBeInstanceOf(AbortSignal);
  });

  it('rejects oversized streamed responses without relying on Content-Length', async () => {
    const cancel = vi.fn();
    const oversized = new ReadableStream({
      start(controller) { controller.enqueue(new Uint8Array(769 * 1024)); },
      cancel,
    });
    vi.stubGlobal('fetch', vi.fn(async () => new Response(oversized)));
    await expect(searchNovelCatalogue('oversized response', new AbortController().signal))
      .rejects.toThrow('novel-catalogue-response');
    expect(cancel).toHaveBeenCalledOnce();
  });

  it('loads one anonymous ranked starter page, strictly filters editions and caches only that page', async () => {
    const mock = vi.fn(async (_url: URL, _init: RequestInit) => new Response(JSON.stringify(payload([
      novel({ id: 912 }), novel({ id: 111, content_rating: 'suggestive' }), novel({ id: 909, type: 'manga' }),
      novel({ id: 840, merged_with: 700 }), novel({ id: 501 }), novel({ id: 912 }), novel({ id: 200 }),
    ]))));
    vi.stubGlobal('fetch', mock);
    const controller = new AbortController();
    const popular = await fetchPopularNovelCatalogue(controller.signal);
    expect(popular.map(row => row.identity.id)).toEqual([912, 501]);
    expect(await fetchPopularNovelCatalogue(controller.signal)).toBe(popular);
    expect(mock).toHaveBeenCalledTimes(1);
    const [url, init] = mock.mock.calls[0];
    expect(url.origin + url.pathname).toBe(MANGABAKA_NOVEL_API);
    expect(Object.fromEntries(url.searchParams)).toEqual({ type: 'novel', content_rating: 'safe', sort_by: 'popularity_asc', limit: '6' });
    expect(init).toMatchObject({ credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error' });
    controller.abort();
    await expect(fetchPopularNovelCatalogue(controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(mock).toHaveBeenCalledTimes(1);
  });

  it('observes Retry-After without an automatic retry', async () => {
    const mock = vi.fn(async () => new Response('', { status: 429, headers: { 'Retry-After': '4' } }));
    vi.stubGlobal('fetch', mock);
    const signal = new AbortController().signal;
    await expect(searchNovelCatalogue('first query', signal)).rejects.toThrow('novel-catalogue-rate');
    await expect(searchNovelCatalogue('second query', signal)).rejects.toThrow('novel-catalogue-rate');
    expect(mock).toHaveBeenCalledTimes(1);
  });
});


describe('Light Novel covers', () => {
  it('uses the exact MangaBaka CDN template, not the underlying provider URL', () => {
    const url_template = 'https://cdn.mangabaka.org/plain/w{width}/aHR0cHM6Ly9lLmlvL2MuanBn.{format}';
    expect(novelCoverURL({url_template})).toBe('https://cdn.mangabaka.org/plain/w240/aHR0cHM6Ly9lLmlvL2MuanBn.jpg');
    expect(novelCoverURL({url_template:url_template.replace('cdn.mangabaka.org','untrusted.test')})).toBeUndefined();
    expect(novelCoverURL({url_template:url_template+'?auth=ignored'})).toBeUndefined();
    expect(novelCoverURL({raw:'https://test.invalid/a.jpg'})).toBeUndefined();
  });
});
