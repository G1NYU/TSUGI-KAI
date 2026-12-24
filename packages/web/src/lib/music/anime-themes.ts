/** AnimeThemes catalogue metadata and still art only. Never resolves audiovisual playback. */
export const ANIME_THEMES_ORIGIN = 'https://api.animethemes.moe';
const PAGE_SIZE = 8;
export const ITUNES_ANIME_CHART = 'https://itunes.apple.com/jp/rss/topsongs/limit=10/genre=29/json';
export const ITUNES_ANIME_CHART_PAGE = 'https://music.apple.com/jp/new/top-charts/songs/?genreId=29';
const MAX_PAGE = 30;
const MAX_BYTES = 768 * 1024;
const MAX_SAVED = 250;
const MAX_SAVED_TEXT = 420_000;
export const ANIME_THEMES_SAVED_KEY = 'tsugi-anime-themes-v1';
export const ANIME_THEME_CREDIT_SAVED_KEY = 'tsugi-anime-theme-credits-v1';

export type ThemeKind = 'OP' | 'ED';
export type AnimeThemeProvider = 'mal';
export type AnimeSeason = 'winter' | 'spring' | 'summer' | 'fall';
export type ThemeSong = { id: number; kind: ThemeKind; number: number | null; title: string; artists: string[] };
export type AnimeThemedSeries = { id: number; title: string; year: number | null; season: AnimeSeason | null; themes: ThemeSong[]; artwork?: string; provider?: AnimeThemeProvider };
export type SavedAnimeTheme = { animeId: number; anime: string; theme: ThemeSong; artwork?: string; provider?: AnimeThemeProvider };
export type AnimeThemePage = { results: AnimeThemedSeries[]; page: number; more: boolean; provider?: AnimeThemeProvider };
export type AnimeChartSong = { id: string; rank: number; title: string; artist: string; link: string; artwork?: string };
export type AnimeThemeCredit = { key: string; anime: string; theme: Omit<ThemeSong, 'id'>; animeId?: number; themeId?: number; artwork?: string; credit?: string; provider?: AnimeThemeProvider };

function object(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;
}
export function boundedThemeTitle(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const title = value.trim();
  return title && title.length <= 240 && !/[\x00-\x1f\x7f]/u.test(title) ? title : undefined;
}
function integer(value: unknown, min: number, max: number): number | undefined {
  return typeof value === 'number' && Number.isSafeInteger(value) && value >= min && value <= max ? value : undefined;
}
const id = (value: unknown) => integer(value, 1, 2147483647);
const uniqueArtists = (list: unknown[]) => [...new Set(list.map(boundedThemeTitle).filter((value): value is string => !!value))].slice(0, 12);
function song(value: unknown): ThemeSong | undefined {
  const x = object(value);
  const title = boundedThemeTitle(x?.title), key = id(x?.id);
  if (!title || !key || (x?.kind !== 'OP' && x?.kind !== 'ED') || !Array.isArray(x.artists)) return undefined;
  return { id: key, kind: x.kind, number: integer(x.number, 1, 999) ?? null, title, artists: uniqueArtists(x.artists.slice(0, 24)) };
}
export function normalizeAnimeThemeQuery(value: string) {
  return value.trim().replace(/\s+/gu, ' ').slice(0, 100);
}
export function animeThemeRequest(query: string, page: number) {
  const q = normalizeAnimeThemeQuery(query);
  if (q.length < 2 || !integer(page, 1, MAX_PAGE)) throw Error('anime-theme-query');
  const url = new URL('/anime/', ANIME_THEMES_ORIGIN);
  url.searchParams.set('q', q);
  url.searchParams.set('page[size]', String(PAGE_SIZE));
  url.searchParams.set('page[number]', String(page));
  url.searchParams.set('include', 'animethemes.song.artists,images');
  return url;
}
export function animeThemeBrowseRequest(page: number) {
  if (!integer(page, 1, MAX_PAGE)) throw Error('anime-theme-page');
  const url = new URL('/anime/', ANIME_THEMES_ORIGIN);
  url.searchParams.set('page[size]', String(PAGE_SIZE));
  url.searchParams.set('page[number]', String(page));
  url.searchParams.set('include', 'animethemes.song.artists,images');
  url.searchParams.set('sort', '-year,-id');
  return url;
}
const coverHosts = new Set(['images.animethemes.moe', 'animethemes.moe']);
export function animeThemeArtwork(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 700) return;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || !coverHosts.has(url.hostname) || url.username || url.password || url.port ||
      !/^\/[^?#]+\.(?:avif|jpeg|jpg|png|webp)$/iu.test(url.pathname) || url.search || url.hash) return;
    return url.href;
  } catch { return; }
}
export function malThemeArtwork(value:unknown):string|undefined {
  if(typeof value!=='string'||value.length>700)return;
  try{
    const url=new URL(value);
    if(url.protocol!=='https:'||url.hostname!=='cdn.myanimelist.net'||url.port||url.username||url.password||url.search||url.hash||
      !/^\/images\/anime\/[0-9]{1,10}\/[0-9]{1,12}(?:l)?\.(?:jpg|jpeg|png|webp)$/iu.test(url.pathname))return;
    return url.href;
  }catch{return;}
}
export function appleAnimeArtwork(value: unknown, size?: 440): string | undefined {
  if (typeof value !== 'string' || value.length > 700) return;
  try {
    const u = new URL(value);
    const dimensions = /\/[1-9]\d{1,3}x[1-9]\d{1,3}bb\.(?:jpg|jpeg|png|webp)$/iu;
    if (u.protocol !== 'https:' || !/^is[1-5]-ssl\.mzstatic\.com$/u.test(u.hostname) ||
      u.port || u.username || u.password || u.search || u.hash ||
      !u.pathname.startsWith('/image/thumb/') || !dimensions.test(u.pathname)) return;
    if (size) u.pathname = u.pathname.replace(dimensions, '/' + size + 'x' + size + 'bb.jpg');
    return u.href;
  } catch { return; }
}
function seriesCover(raw: unknown) {
  const covers = (Array.isArray(raw) ? raw : []).slice(0, 24).map(v => object(v)).filter(Boolean);
  // eslint-disable-next-line lingui/no-unlocalized-strings -- provider facet values
  for (const facet of ['large cover', 'small cover']) {
    for (const cover of covers) {
      const type = String(cover?.facet ?? '').toLowerCase().replace(/_/g, ' ');
      if (type !== facet) continue;
      const url = animeThemeArtwork(cover?.link);
      if (url) return url;
    }
  }
}

export function parseAnimeThemePage(raw: unknown, page: number): AnimeThemePage {
  const data = object(raw);
  if (!Array.isArray(data?.anime) || data.anime.length > PAGE_SIZE) throw Error('anime-theme-response');
  const usedAnimeIds = new Set<number>();
  const results: AnimeThemedSeries[] = [];
  for (const resource of data.anime) {
    const row = object(resource), animeId = id(row?.id), title = boundedThemeTitle(row?.name);
    if (!row || !animeId || !title || usedAnimeIds.has(animeId)) continue;
    usedAnimeIds.add(animeId);
    const themes: ThemeSong[] = [];
    const usedThemeIds = new Set<number>();
    for (const entry of (Array.isArray(row.animethemes) ? row.animethemes : []).slice(0, 100)) {
      const t = object(entry), track = object(t?.song);
      const item = song({ id: t?.id, kind: t?.type, number: t?.sequence, title: track?.title,
        artists: (Array.isArray(track?.artists) ? track.artists : []).slice(0, 24).map(value => object(value)?.name) });
      if (!item || usedThemeIds.has(item.id)) continue;
      usedThemeIds.add(item.id);
      themes.push(item);
    }
    const rawSeason = typeof row.season === 'string' ? row.season.toLowerCase() : '';
    const season = rawSeason === 'winter' || rawSeason === 'spring' || rawSeason === 'summer' || rawSeason === 'fall' ? rawSeason : null;
    themes.sort((a,b) => (a.kind === b.kind ? 0 : a.kind === 'OP' ? -1 : 1) || (a.number ?? 1000) - (b.number ?? 1000));
    const artwork = seriesCover(row.images);
    results.push({ id: animeId, title, year: integer(row.year, 1900, 2200) ?? null, season, themes, ...(artwork ? { artwork } : {}) });
  }
  const last = integer(object(data.meta)?.last_page, 1, 10000);
  // Construct requests locally; never follow a provider-supplied link to another host.
  const next = object(data.links)?.next;
  // AnimeThemes also uses simple pagination (no last_page). Treat its next
  // link only as a boolean availability hint, never a request target.
  return { results, page, more: page < MAX_PAGE && (last ? page < last : typeof next === 'string' && next.length > 0) };
}
export async function fetchAnimeCatalogueJSON(url: URL, signal: AbortSignal, request: typeof fetch, jsonBody?: string) {
  const response = await request(url, { signal, redirect: 'error', credentials: 'omit', referrerPolicy: 'no-referrer',
    headers: jsonBody === undefined ? { Accept: 'application/json' } : { Accept: 'application/json', 'Content-Type': 'application/json' },
    ...(jsonBody === undefined ? {} : { method: 'POST', body: jsonBody }) });
  if (!response.ok || !response.body || Number(response.headers.get('content-length')) > MAX_BYTES) throw Error('anime-theme-response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) break;
      size += chunk.value.byteLength;
      if (size > MAX_BYTES) throw Error('anime-theme-response');
      text += decoder.decode(chunk.value, { stream: true });
    }
    return JSON.parse(text + decoder.decode()) as unknown;
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
/** A title search is never a substitute for a verified external season ID. */
export function animeThemeRequestByMalId(malId: number) {
  if (!id(malId)) throw Error('anime-theme-external-id');
  const url = new URL('/anime/', ANIME_THEMES_ORIGIN);
  url.searchParams.set('filter[has]', 'resources');
  url.searchParams.set('filter[site]', 'MyAnimeList');
  url.searchParams.set('filter[external_id]', String(malId));
  url.searchParams.set('include', 'resources,animethemes.song.artists,images');
  url.searchParams.set('page[size]', String(PAGE_SIZE));
  return url;
}

export function parseAnimeThemesByMalId(raw: unknown, malId: number): AnimeThemePage {
  if (!id(malId)) throw Error('anime-theme-external-id');
  const parsed = parseAnimeThemePage(raw, 1);
  const anime = object(raw)?.anime as unknown[];
  const matches = anime.filter(value => {
    const row = object(value), resources = row?.resources;
    return Array.isArray(resources) && resources.length <= 100 && resources.some(value => {
      const resource = object(value);
      return resource?.site === 'MyAnimeList' && (resource.external_id === malId || resource.external_id === String(malId));
    });
  });
  const result = matches.length === 1 && !parsed.more ? parsed.results.find(row => row.id === object(matches[0])?.id) : undefined;
  return { results: result ? [result] : [], page: 1, more: false };
}

export async function fetchAnimeThemesByMalId(malId: number, signal: AbortSignal, request: typeof fetch = fetch) {
  const raw = await fetchAnimeCatalogueJSON(animeThemeRequestByMalId(malId), signal, request);
  return parseAnimeThemesByMalId(raw, malId);
}

export async function searchAnimeThemes(query: string, page: number, signal: AbortSignal, request: typeof fetch = fetch) {
  return parseAnimeThemePage(await fetchAnimeCatalogueJSON(animeThemeRequest(query, page), signal, request), page);
}
export async function browseAnimeThemes(page: number, signal: AbortSignal, request: typeof fetch = fetch) {
  return parseAnimeThemePage(await fetchAnimeCatalogueJSON(animeThemeBrowseRequest(page), signal, request), page);
}
/** Public iTunes Store Japan top songs by Anime genre, not anime play counts or
 * verified OP/ED credits. Keep provider order and official artwork, not previews. */
export function parseAnimeChart(raw: unknown): AnimeChartSong[] {
  const feed = object(object(raw)?.feed), entries = feed?.entry;
  if (!Array.isArray(entries) || entries.length > 10) throw Error('anime-chart-response');
  const seen = new Set<string>();
  const songs: AnimeChartSong[] = [];
  for (const [index, rawEntry] of entries.entries()) {
    const row = object(rawEntry), itemId = object(row?.id);
    const category = object(object(row?.category)?.attributes)?.['im:id'];
    const trackId = object(itemId?.attributes)?.['im:id'];
    const title = boundedThemeTitle(object(row?.['im:name'])?.label);
    const artist = boundedThemeTitle(object(row?.['im:artist'])?.label);
    const link = itemId?.label;
    if ((category !== '29' && category !== 29) || typeof trackId !== 'string' ||
      !/^\d{1,20}$/u.test(trackId) || seen.has(trackId) || !title || !artist || typeof link !== 'string' || link.length > 1200) continue;
    try {
      const url = new URL(link);
      if ((url.origin !== 'https://music.apple.com' && url.origin !== 'https://itunes.apple.com') ||
        url.username || url.password || !/^\/jp\/album\/(?:[^/]+\/)?(?:id)?[1-9]\d{0,19}$/u.test(url.pathname) ||
        url.searchParams.get('i') !== trackId) continue;
      seen.add(trackId);
      url.search = '';
      url.searchParams.set('i', trackId);
      url.hash = '';
      const images = Array.isArray(row?.['im:image']) ? row['im:image'].slice(0, 12) : [];
      const artwork = images.reverse().map(image => appleAnimeArtwork(object(image)?.label, 440)).find(Boolean);
      songs.push({ id: trackId, rank: index + 1, title, artist, link: url.href, ...(artwork ? { artwork } : {}) });
    } catch { /* Discard malformed/unofficial track links. */ }
  }
  return songs;
}
export async function fetchAnimeChart(signal: AbortSignal, request: typeof fetch = fetch) {
  return parseAnimeChart(await fetchAnimeCatalogueJSON(new URL(ITUNES_ANIME_CHART), signal, request));
}
export const animeThemeKey = (animeId: number, themeId: number, provider?:AnimeThemeProvider) => (provider==='mal'?'mal:':'')+animeId+':'+themeId;
export function decodeSavedAnimeThemes(raw: string | null): SavedAnimeTheme[] {
  if (!raw || raw.length > MAX_SAVED_TEXT) return [];
  try {
    const data = object(JSON.parse(raw));
    if (data?.version !== 1 || !Array.isArray(data.themes) || data.themes.length > MAX_SAVED) return [];
    const rows = new Map<string, SavedAnimeTheme>();
    for (const row of data.themes) {
      const entry = object(row), animeId = id(entry?.animeId), anime = boundedThemeTitle(entry?.anime), theme = song(entry?.theme);
      if(entry?.provider!==undefined&&entry.provider!=='mal')continue;
      const provider=entry?.provider;
      const artwork=provider==='mal'?malThemeArtwork(entry?.artwork):animeThemeArtwork(entry?.artwork);
      if (animeId && anime && theme) rows.set(animeThemeKey(animeId, theme.id,provider), { animeId, anime, theme, ...(artwork ? { artwork } : {}),...(provider?{provider}:{}) });
    }
    return [...rows.values()];
  } catch { return []; }
}
export function encodeSavedAnimeThemes(themes: readonly SavedAnimeTheme[]) {
  if (themes.length > MAX_SAVED) throw Error('anime-theme-save-limit');
  const raw = JSON.stringify({ version: 1, themes });
  if (raw.length > MAX_SAVED_TEXT) throw Error('anime-theme-save-limit');
  return raw;
}
export function toggleSavedAnimeTheme(rows: readonly SavedAnimeTheme[], entry: SavedAnimeTheme) {
  const index = rows.findIndex(row => row.animeId === entry.animeId && row.theme.id === entry.theme.id && row.provider===entry.provider);
  if (index >= 0) return rows.filter((_, i) => i !== index);
  if (rows.length >= MAX_SAVED) throw Error('anime-theme-save-limit');
  if (!id(entry.animeId) || !boundedThemeTitle(entry.anime) || !song(entry.theme)) throw Error('anime-theme-save-entry');
  return [entry, ...rows];
}

export function asAnimeThemeCredit(entry: SavedAnimeTheme): AnimeThemeCredit {
  return { ...entry, key: animeThemeKey(entry.animeId, entry.theme.id,entry.provider), themeId: entry.theme.id,
    ...(entry.provider==='mal'?{credit:`https://myanimelist.net/anime/${entry.animeId}#theme-songs`}:{}) };
}

/** A player/library heart is still provider-owned. Only project a recording
 * ID-free into the theme shelf if the exact title and artist identify one
 * known OP/ED credit. Don't insert guesses into the user's persisted list. */
const folded = (s: string) => s.normalize('NFKC').toLowerCase().replace(/[‘’']/gu, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const creditIdentity = (row: AnimeThemeCredit) => [folded(row.anime),row.theme.kind,row.theme.number ?? '',folded(row.theme.title)].join(':');
export function matchingSavedThemeCredits(
  entries: readonly AnimeThemeCredit[], tracks: readonly { title: string; artist: string }[],
): AnimeThemeCredit[] {
  const bookmarks = new Map<string, AnimeThemeCredit>();
  const byTrack = new Map<string, Map<string, AnimeThemeCredit>>();
  for (const row of entries) {
    const title = folded(row.theme.title);
    const artist = folded(row.theme.artists.join(' '));
    if (!title || !artist) continue;
    const key = title + ':' + artist;
    const candidates = byTrack.get(key) ?? new Map();
    const identity = creditIdentity(row);
    if (!candidates.has(identity)) candidates.set(identity, row);
    byTrack.set(key, candidates);
  }
  for (const track of tracks) {
    const candidates = byTrack.get(folded(track.title) + ':' + folded(track.artist));
    if (candidates?.size !== 1) continue;
    const match = candidates.values().next().value;
    if (match) bookmarks.set(creditIdentity(match), match);
  }
  return [...bookmarks.values()];
}
export function mergeAnimeThemeCredits(...groups: (readonly AnimeThemeCredit[])[]) {
  const result = new Map<string, AnimeThemeCredit>();
  for (const row of groups.flat()) {
    const identity = creditIdentity(row);
    if (!result.has(identity)) result.set(identity, row);
  }
  return [...result.values()];
}
