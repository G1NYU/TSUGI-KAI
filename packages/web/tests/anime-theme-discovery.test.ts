import { describe, expect, it, vi } from 'vitest';
import { asAnimeThemeCredit } from '../src/lib/music/anime-themes';
import { officialAnimeVideoUrl, officialVideoForCredit } from '../src/lib/music/anime-official-videos';
import { searchAnimeMusicByCredit } from '../src/lib/music/mal-anime-themes';

const onePiece = { mal_id: 21, title: 'One Piece', rating: 'PG-13',
  theme: { openings: ['1: "We Are! (ウィーアー!)" by Hiroshi Kitadani (きただにひろし) (eps 1-47,1000)', '2: "Believe" by Folder5'],
    endings: ['1: "memories" by Maki Otsuki'] } };
const signal = () => new AbortController().signal;
const json = (body: unknown) => new Response(JSON.stringify(body));

describe('anime music discovery by credit', () => {
  it('finds One Piece OP1 by its song title, without requiring the series name or returning unrelated themes', async () => {
    const request = vi.fn(async (url: URL) => {
      expect(url.origin).toBe('https://api.tenrai.org');
      expect(url.searchParams.get('sfw')).toBe('true');
      if (url.pathname === '/v1/anime') {
        expect(url.searchParams.get('theme_title')).toBe('we are');
        expect(url.searchParams.has('q')).toBe(false);
        expect(url.searchParams.get('page')).toBe('2');
        return json({ data: [{ mal_id: 21 }], pagination: { has_next_page: true } });
      }
      expect(url.pathname).toBe('/v1/anime/21/full');
      return json({ data: onePiece });
    });
    const page = await searchAnimeMusicByCredit('we are', 'song', 2, signal(), request as typeof fetch);
    expect(page).toMatchObject({ provider: 'mal', page: 2, more: true });
    const [series] = page.results;
    expect(series.id).toBe(21);
    expect(series.themes.map(t => [t.kind, t.number, t.title])).toEqual([['OP', 1, 'We Are! (ウィーアー!)']]);
    expect(request).toHaveBeenCalledTimes(2);
    const credit = asAnimeThemeCredit({ anime: series.title, animeId: series.id, theme: series.themes[0], provider: 'mal' });
    expect(officialAnimeVideoUrl(officialVideoForCredit(credit)!)).toBe('https://www.youtube.com/watch?v=YoeP9w5UIlg');
    expect(officialVideoForCredit({ ...credit, animeId: 459 })).toBeUndefined();
    expect(officialVideoForCredit({ ...credit, provider: undefined })).toBeUndefined();
    expect(officialVideoForCredit({ ...credit, theme: { ...credit.theme, number: 7 } })).toBeUndefined();
    expect(officialVideoForCredit({ ...credit, theme: { ...credit.theme, artists: ['Straw Hat Crew'] } })).toBeUndefined();
  });

  it('passes the artist filter instead of title and keeps only that performer’s credits', async () => {
    const request = vi.fn(async (url: URL) => {
      if (url.pathname === '/v1/anime') {
        expect(url.searchParams.get('theme_artist')).toBe('Kitadani Hiroshi');
        expect(url.searchParams.has('theme_title')).toBe(false);
        return json({ data: [{ mal_id: 21 }] });
      }
      return json({ data: onePiece });
    });
    const page = await searchAnimeMusicByCredit('Kitadani Hiroshi', 'artist', 1, signal(), request as typeof fetch);
    expect(page.results[0].themes.map(t => t.title)).toEqual(['We Are! (ウィーアー!)']);
  });

  it('drops a series whose returned credits do not contain the requested words', async () => {
    const request = vi.fn(async (url: URL) => url.pathname === '/v1/anime'
      ? json({ data: [{ mal_id: 21 }] })
      : json({ data: onePiece }));
    const page = await searchAnimeMusicByCredit('Kitadani', 'song', 1, signal(), request as typeof fetch);
    expect(page.results).toEqual([]);
  });
});
