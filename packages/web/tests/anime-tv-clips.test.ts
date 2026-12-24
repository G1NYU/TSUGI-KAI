import { describe, expect, it, vi } from 'vitest';
import type { AnimeThemeCredit } from '../src/lib/music/anime-themes';
import { animeThemesClipRequest, findAnimeThemesClip, parseAnimeThemesClip } from '../src/lib/music/anime-tv-clips';

const credit: AnimeThemeCredit = { key: 'test', anime: 'Fixture Anime', animeId: 55, themeId: 77,
  theme: { title: 'Theme Song', artists: ['Artist'], kind: 'OP', number: 1 } };
const audio = 'https://a.animethemes.moe/Fixture-OP1.ogg', video = 'https://v.animethemes.moe/Fixture-OP1.webm';
const row = { id: 55, title: { romaji: credit.anime }, slug: 'fixture_anime', resourcesV2: [
  { site: 'MAL', externalId: 555 },
], themes: [{ id: 77, type: 'OP', sequence: null, slug: 'OP1', group: null, song: {
  title: { romaji: credit.theme.title }, staff: [{ role: 'Performance', artist: { name: { main: 'Artist' } } }],
}, entries: [{ version: 1, videos: { nodes: [{ link: video, audio: { link: audio } }] } }] }] };
const payload = (anime: unknown[] = [row]) => ({ data: { filterAnimeByExternalSite: anime, search: { anime: { data: anime } } } });

describe('AnimeThemes TV cut', () => {
  it('resolves the documented audio URL for the exact anime/theme and links to the provider', async () => {
    const fetch = vi.fn(async () => Response.json(payload()));
    const found = await findAnimeThemesClip(credit, new AbortController().signal, fetch);
    expect(found).toEqual({ source: 'animethemes', media: 'audio', url: audio, pageUrl: 'https://animethemes.moe/anime/fixture_anime/OP1' });
    const [url, options] = fetch.mock.calls[0] as unknown as [URL, RequestInit];
    expect(url.href).toBe('https://rs.animethemes.moe/graphql');
    expect(JSON.parse(String(options.body))).toMatchObject({ query: expect.stringContaining('search(search: $title'), variables: { title: 'Fixture Anime' } });
    expect(options).toMatchObject({ method: 'POST', credentials: 'omit', redirect: 'error' });
  });

  it('verifies MAL mapping instead of confusing equal numeric IDs across databases', () => {
    const mal = { ...credit, provider: 'mal' as const, animeId: 555, themeId: 888 };
    expect(animeThemesClipRequest(mal)).toMatchObject({ query: expect.stringContaining('filterAnimeByExternalSite(site: MAL'), variables: { mal: 555 } });
    expect(parseAnimeThemesClip(payload(), mal)?.url).toBe(audio);
    expect(parseAnimeThemesClip(payload(), { ...mal, animeId: 55 })).toBeNull();
    expect(parseAnimeThemesClip(payload([row, { ...row, id: 56 }]), mal)).toBeNull();
  });

  it('rejects ambiguous or wrong seasons, theme IDs, versions, scores and paths', () => {
    expect(parseAnimeThemesClip(payload([{ ...row, id: 999 }]), credit)).toBeNull();
    expect(parseAnimeThemesClip(payload(), { ...credit, themeId: 99 })).toBeNull();
    expect(parseAnimeThemesClip(payload(), { ...credit, theme: { ...credit.theme, title: 'Different song' } })).toBeNull();
    expect(parseAnimeThemesClip(payload(), { ...credit, theme: { ...credit.theme, number: 2 } })).toBeNull();
    expect(parseAnimeThemesClip(payload(), { ...credit, theme: { ...credit.theme, kind: 'ED' } })).toBeNull();
    const wrongLink = { ...row.themes[0], entries: [{ version: 1, videos: { nodes: [{
      link: 'https://v.animethemes.moe.example.test/Unrelated.webm', audio: { link: 'https://a.animethemes.moe/private.ogg?token=other' },
    }] } }] };
    expect(parseAnimeThemesClip(payload([{ ...row, themes: [wrongLink] }]), credit)).toBeNull();
    expect(parseAnimeThemesClip({ ...payload(), errors: [{ message: 'partial' }] }, credit)).toBeNull();
  });

  it('accepts verified Japanese aliases without matching dubbed groups or live remixes', () => {
    const mal = { ...credit, provider: 'mal' as const, animeId: 555, theme: {
      ...credit.theme, title: 'Theme Song (テーマソング)', artists: ['Artist (アーティスト)'],
    } };
    expect(parseAnimeThemesClip(payload(), mal)?.url).toBe(audio);
    expect(parseAnimeThemesClip(payload(), { ...mal, theme: { ...mal.theme, title: 'Theme Song (Live)' } })).toBeNull();
    expect(parseAnimeThemesClip(payload([{ ...row, themes: [{ ...row.themes[0], group: { slug: 'EN' } }] }]), mal)).toBeNull();
  });

  it('handles an uncredited performer only for an exact numbered provider identity', () => {
    const tagless = payload([{ ...row, themes: [{ ...row.themes[0], song: { ...row.themes[0].song, staff: [] } }] }]);
    expect(parseAnimeThemesClip(tagless, { ...credit, provider: 'mal', animeId: 555 })?.url).toBe(audio);
    expect(parseAnimeThemesClip(tagless, { ...credit, animeId: undefined, themeId: undefined })).toBeNull();
    expect(parseAnimeThemesClip(payload(), { ...credit, theme: { ...credit.theme, artists: ['Other artist'] } })).toBeNull();
  });

  it('never substitutes audio for a video-only request', () => {
    expect(parseAnimeThemesClip(payload(), credit, true)?.url).toBe(video);
    const theme = row.themes[0];
    const audioOnly = payload([{ ...row, themes: [{ ...theme, entries: [
      { videos: { nodes: [{ audio: { link: audio } }] } },
    ] }] }]);
    expect(parseAnimeThemesClip(audioOnly, credit, true)).toBeNull();
  });

  it('accepts the exact public WebM when no audio link is available, but not a flagged spoiler clip', () => {
    const theme = row.themes[0];
    const withVideo = (spoiler: boolean) => payload([{ ...row, themes: [{ ...theme, entries: [
      { spoiler, videos: { nodes: [{ link: video }] } },
    ] }] }]);
    expect(parseAnimeThemesClip(withVideo(false), credit)?.media).toBe('video');
    expect(parseAnimeThemesClip(withVideo(true), credit)).toBeNull();
  });
});
