import { boundedThemeTitle, fetchAnimeCatalogueJSON, type AnimeThemeCredit } from './anime-themes';
import { findOpeningsMoeClip } from './openings-moe';

export type TvClipSource = 'animethemes' | 'openings-moe';
export type TvClip = { source: TvClipSource; url: string; media: 'audio' | 'video'; pageUrl: string; untagged?: true };
export const TV_CLIP_SOURCES = ['animethemes', 'openings-moe'] as const;
export const TV_VIDEO_SOURCES = ['openings-moe', 'animethemes'] as const;

const record = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
const rows = (value: unknown, maximum: number) => Array.isArray(value) && value.length <= maximum
  ? value.map(record).filter(row => row !== undefined) : [];
const id = (value: unknown): value is number => typeof value === 'number' && Number.isSafeInteger(value) && value > 0 && value <= 2147483647;
const fold = (value: string) => value.normalize('NFKC').toLowerCase().replace(/[‘’']/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const creditedFold = (value: string) => fold(value.normalize('NFKC').replace(/\s*\((?=[^()]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[^()]+\)\s*$/u, ''));
export const ANIME_THEMES_GRAPHQL = 'https://rs.animethemes.moe/graphql';
const CLIP_FIELDS = `id slug title { romaji native } resourcesV2 { site externalId }
  themes {
    id slug type sequence group { slug }
    song { title { romaji native } staff { role artist { name { main } } } }
    entries { version nsfw spoiler videos { nodes { nc link audio { link } } } }
  }`;
const BY_MAL = `query TsugiThemeByMal($mal: Int!) {
  filterAnimeByExternalSite(site: MAL, id: [$mal]) { ${CLIP_FIELDS} }
}`;
const BY_TITLE = `query TsugiThemeByTitle($title: String!) {
  search(search: $title, first: 8, page: 1) { anime { data { ${CLIP_FIELDS} } } }
}`;

function clipUrl(value: unknown, media: TvClip['media']): string | undefined {
  if (typeof value !== 'string' || value.length > 700) return;
  try {
    const url = new URL(value);
    const host = media === 'audio' ? 'a.animethemes.moe' : 'v.animethemes.moe';
    const ext = media === 'audio' ? /\.(?:ogg|opus)$/i : /\.webm$/i;
    if (url.protocol === 'https:' && url.hostname === host && !url.port && !url.username && !url.password &&
      !url.search && !url.hash && ext.test(url.pathname) && !/%(?:2f|5c|00)/i.test(url.pathname)) return url.href;
  } catch { /* Invalid provider link. */ }
}

export function animeThemesClipRequest(credit: AnimeThemeCredit) {
  const title = boundedThemeTitle(credit.anime);
  if (!title) return null;
  if (credit.provider === 'mal') {
    if (!id(credit.animeId)) return null;
    return { query: BY_MAL, variables: { mal: credit.animeId } };
  }
  return { query: BY_TITLE, variables: { title } };
}

const names = (value: unknown) => {
  const row = record(value);
  return [boundedThemeTitle(row?.romaji), boundedThemeTitle(row?.native)].filter((name): name is string => !!name);
};

/** Match only official linked MAL series or an exact AnimeThemes identity,
 * then prefer this cut's audio and never substitute an unrelated WebM. */
export function parseAnimeThemesClip(raw: unknown, credit: AnimeThemeCredit, videoOnly = false): TvClip | null {
  const response = record(raw), data = record(response?.data);
  if (!data || response?.errors !== undefined) return null;
  const results = credit.provider === 'mal' ? data.filterAnimeByExternalSite : record(record(data.search)?.anime)?.data;
  const matchingAnime = rows(results, 8).filter(row => {
    if (credit.provider === 'mal') return id(credit.animeId) && rows(row.resourcesV2, 100).some(resource =>
      resource.site === 'MAL' && resource.externalId === credit.animeId);
    if (id(credit.animeId)) return row.id === credit.animeId;
    return names(row.title).some(name => fold(name) === fold(credit.anime));
  });
  const [anime] = matchingAnime;
  if (!anime || matchingAnime.length !== 1) return null;
  const intendedArtist = credit.theme.artists.map(creditedFold).filter(Boolean).join(' ');
  const intendedTitle = creditedFold(credit.theme.title);
  if (!intendedTitle) return null;
  const themes = rows(anime.themes, 200).filter(row => {
    const nativeTheme = credit.provider !== 'mal' && id(credit.themeId);
    if (nativeTheme ? row.id !== credit.themeId : row.group !== null) return false;
    const song = record(row.song);
    const performer = rows(song?.staff, 80).filter(staff => staff.role === 'Performance')
      .map(staff => creditedFold(boundedThemeTitle(record(record(staff.artist)?.name)?.main) ?? '')).filter(Boolean).join(' ');
    const slugSlot = typeof row.slug === 'string' ? /^(?:OP|ED)(\d{1,3})$/u.exec(row.slug) : null;
    const slot = row.sequence ?? (slugSlot ? Number(slugSlot[1]) : null);
    // Some original slots (for example Cowboy Bebop OP1) omit staff. Accept
    // only a unique exact title and numbered official identity in that case.
    const lacksStaff = Array.isArray(song?.staff) && song.staff.length === 0;
    const hasExactSlot = (credit.provider === 'mal' ? id(credit.animeId) : nativeTheme) && slot !== null && slot === credit.theme.number;
    return row.type === credit.theme.kind && (credit.theme.number === null || slot === credit.theme.number)
      && names(song?.title).some(title => creditedFold(title) === intendedTitle)
      && (!intendedArtist || performer === intendedArtist || (lacksStaff && hasExactSlot));
  });
  const [theme] = themes;
  if (!theme || themes.length !== 1) return null;
  const slug = typeof anime.slug === 'string' && /^[a-z0-9][a-z0-9_-]{0,180}$/i.test(anime.slug) ? anime.slug : '';
  const themeSlug = typeof theme.slug === 'string' && /^[a-z0-9][a-z0-9_-]{0,40}$/i.test(theme.slug) ? theme.slug : '';
  const pageUrl = slug ? 'https://animethemes.moe/anime/' + slug + (themeSlug ? '/' + themeSlug : '') : 'https://animethemes.moe/';
  const entries = rows(theme.entries, 32).sort((a, b) => Number(a.version ?? 1) - Number(b.version ?? 1));
  for (const entry of entries) {
    if (entry.nsfw === true || entry.spoiler === true) continue;
    const videos = rows(record(entry.videos)?.nodes, 40);
    if (!videoOnly) for (const video of videos) {
      const url = clipUrl(record(video.audio)?.link, 'audio');
      if (url) return { source: 'animethemes', url, media: 'audio', pageUrl };
    }
    for (const video of [...videos].sort((a, b) => Number(a.nc !== false) - Number(b.nc !== false))) {
      const url = clipUrl(video.link, 'video');
      if (url) return { source: 'animethemes', url, media: 'video', pageUrl };
    }
  }
  return null;
}

export async function findAnimeThemesClip(credit: AnimeThemeCredit, signal: AbortSignal, request: typeof fetch = fetch, videoOnly = false): Promise<TvClip | null> {
  const operation = animeThemesClipRequest(credit);
  if (!operation) return null;
  const raw = await fetchAnimeCatalogueJSON(new URL(ANIME_THEMES_GRAPHQL), signal, request, JSON.stringify(operation));
  signal.throwIfAborted();
  return parseAnimeThemesClip(raw, credit, videoOnly);
}

export function resolveTvClip(source: TvClipSource, credit: AnimeThemeCredit, signal: AbortSignal, options?: { videoOnly?: boolean; openingsUid?: string }) {
  return source === 'animethemes' ? findAnimeThemesClip(credit, signal, fetch, options?.videoOnly)
    : findOpeningsMoeClip(credit, signal, fetch, options?.openingsUid);
}
