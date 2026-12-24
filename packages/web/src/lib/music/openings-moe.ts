import { boundedThemeTitle, fetchAnimeCatalogueJSON, type AnimeThemeCredit } from './anime-themes';

const ORIGIN = 'https://openings.moe';
// The public metadata endpoints cache for five minutes. Keep only a successful,
// bounded catalogue, shared by lookups in this app session.
const LIST_TTL = 5 * 60 * 1000;
const MAX_ROWS = 8000;
const safeSegment = /^[\p{L}\p{N}][\p{L}\p{N} ._()!'+:&@,~\-]{0,239}$/u;
const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value)
  ? value as Record<string, unknown> : undefined;
const normalized = (value: string) => value.normalize('NFKC').trim().replace(/\s+/gu, ' ').toLowerCase();
export type OpeningsMoeVideo = { uid: string; series: string; title: string; artist: string; kind: 'OP' | 'ED'; number: number; untagged?: true };
type CatalogueRow = OpeningsMoeVideo;

const catalogues = new WeakMap<typeof fetch, { expires: number; rows: CatalogueRow[] }>();

// Exact season-1 Openings.moe IDs matched to the published MAL OP/ED order.
// The provider does not attach song metadata to any of these clips.
/* eslint-disable lingui/no-unlocalized-strings -- Exact external catalogue and performer names. */
const AOT_SERIES = 'Shingeki no Kyojin (Attack on Titan)';
const AOT_ALIASES = new Set([AOT_SERIES, 'Attack on Titan', 'Shingeki no Kyojin'].map(normalized));
const AOT_CREDITS = new Map([
  ['Opening1-ShingekiNoKyojin(AttackOnTitan)', { title: 'Guren no Yumiya', artist: 'Linked Horizon' }],
  ['Opening2-ShingekiNoKyojin(AttackOnTitan)', { title: 'Jiyuu no Tsubasa', artist: 'Linked Horizon' }],
  ['Ending1-ShingekiNoKyojin(AttackOnTitan)', { title: 'Utsukushiki Zankoku na Sekai', artist: 'Yoko Hikasa' }],
  ['Ending2-ShingekiNoKyojin(AttackOnTitan)', { title: 'great escape', artist: 'Cinema Staff' }],
]);
/* eslint-enable lingui/no-unlocalized-strings */
const aotCredit = (row: Pick<CatalogueRow, 'series' | 'uid'>) => row.series === AOT_SERIES ? AOT_CREDITS.get(row.uid) : undefined;
const stripBilingualCredit = (value: string) => value.normalize('NFKC').replace(/\s*\((?=[^()]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[^()]+\)\s*$/u, '').trim();

function segment(value: unknown): string | undefined {
  return typeof value === 'string' && safeSegment.test(value) && !value.includes('..') ? value : undefined;
}

function readRow(value: unknown): CatalogueRow | undefined {
  const item = object(value), song = object(item?.song);
  const uid = segment(item?.uid);
  const series = boundedThemeTitle(item?.source);
  const title = boundedThemeTitle(song?.title);
  const artist = boundedThemeTitle(song?.artist);
  const tag = uid && /^(Opening|Ending)(\d{0,3})(?:[a-z])?-/iu.exec(uid);
  if (!uid || !series || !tag) return;
  const kind = tag[1].toLowerCase() === 'opening' ? 'OP' : 'ED';
  const number = Number(tag[2] || 1);
  if (item?.song == null) {
    const known = aotCredit({ uid, series });
    return { uid, series, title: known?.title ?? '', artist: known?.artist ?? '', kind, number, untagged: true };
  }
  if (!title || !artist) return;
  // This known provider conflict is checked against the show's official
  // credits. Retain the rows if the provider corrects them.
  if (normalized(series) === '11eyes' && ((kind === 'OP' && normalized(title) === 'sequentia') ||
    (kind === 'ED' && normalized(title) === 'arrival of tears'))) return;
  return { uid, series, title, artist, kind, number };
}

async function list(signal: AbortSignal, request: typeof fetch): Promise<CatalogueRow[]> {
  const cached = catalogues.get(request);
  if (cached && cached.expires > Date.now()) return cached.rows;
  const raw = await fetchAnimeCatalogueJSON(new URL('/api/list.php', ORIGIN), signal, request);
  if (!Array.isArray(raw) || raw.length > MAX_ROWS) throw new Error('openings-moe-response');
  const rows = raw.flatMap(row => {
    const item = readRow(row);
    return item ? [item] : [];
  });
  signal.throwIfAborted();
  catalogues.set(request, { expires: Date.now() + LIST_TTL, rows });
  return rows;
}

export async function browseOpeningsMoeVideos(signal: AbortSignal, request: typeof fetch = fetch): Promise<OpeningsMoeVideo[]> {
  signal.throwIfAborted();
  const data = await list(signal, request);
  signal.throwIfAborted();
  const count = new Map<string, number>();
  for (const row of data) count.set(row.uid, (count.get(row.uid) ?? 0) + 1);
  return data.filter(row => count.get(row.uid) === 1);
}

function exactArtistCredits(artists: string[]): Set<string> {
  const names = artists.map(normalized).filter(Boolean);
  if (names.length < 2) return new Set(names);
  const leading = names.slice(0, -1).join(', ');
  const last = names[names.length - 1];
  return new Set([
    names.join(', '), names.join(' & '), names.join(' and '),
    // eslint-disable-next-line lingui/no-unlocalized-strings -- separators in upstream performer credits
    leading + ' and ' + last, leading + ', and ' + last, leading + ' & ' + last,
  ]);
}

/** Public OP/ED clip only; never reinterpret an unmatched season or a random
 * Details API fallback as the user's selected credit. */
export async function findOpeningsMoeClip(credit: AnimeThemeCredit, signal: AbortSignal, request: typeof fetch = fetch, selectedUid?: string):
Promise<{ source: 'openings-moe'; url: string; media: 'video'; pageUrl: string; untagged?: true } | null> {
  signal.throwIfAborted();
  const series = normalized(credit.anime), title = normalized(credit.theme.title), artists = exactArtistCredits(credit.theme.artists);
  if (!series) return null;
  const matches = (await browseOpeningsMoeVideos(signal, request)).filter(row => {
    if ((selectedUid && row.uid !== selectedUid) || row.kind !== credit.theme.kind ||
        (credit.theme.number !== null && row.number !== credit.theme.number)) return false;
    if (!row.untagged) return normalized(row.series) === series && normalized(row.title) === title && artists.has(normalized(row.artist));
    if (credit.theme.number !== row.number) return false;
    // Explicit video picks use the provider's exact series and UID.
    if (selectedUid) return normalized(row.series) === series;
    // A credit may match an untagged clip only through a verified slot in
    // this exact season, not by guessing from a similar title or song.
    const known = aotCredit(row);
    return !!known && credit.provider === 'mal' && credit.animeId === 16498 && AOT_ALIASES.has(series) &&
      normalized(stripBilingualCredit(credit.theme.title)) === normalized(known.title) &&
      exactArtistCredits(credit.theme.artists.map(stripBilingualCredit)).has(normalized(known.artist));
  });
  if (matches.length !== 1) return null;
  const [listed] = matches;
  const { uid } = listed;
  const details = new URL('/api/details.php', ORIGIN);
  details.searchParams.set('uid', uid);
  details.searchParams.set('strict', '1');
  const raw = await fetchAnimeCatalogueJSON(details, signal, request);
  signal.throwIfAborted();
  const data = object(object(raw)?.data), confirmed = readRow(data);
  if (!data || !confirmed || confirmed.uid !== uid || normalized(confirmed.series) !== normalized(listed.series) ||
      normalized(confirmed.title) !== normalized(listed.title) || normalized(confirmed.artist) !== normalized(listed.artist) ||
      confirmed.untagged !== listed.untagged || confirmed.kind !== listed.kind || confirmed.number !== listed.number ||
      data.type !== credit.theme.kind || data.hidden === true || data.path !== 'video') return null;
  const file = segment(data.file);
  if (!file || !Array.isArray(data.mime) || data.mime.length > 10) return null;
  const mimes = data.mime.filter((mime): mime is string => typeof mime === 'string').map(mime => mime.split(';')[0].trim());
  const extension = mimes.includes('video/mp4') ? 'mp4' : mimes.includes('video/webm') ? 'webm' : undefined;
  if (!extension) return null;
  // Metadata may not supply arbitrary navigation or media origins.
  const url = new URL('/video/' + encodeURIComponent(file) + '.' + extension, ORIGIN);
  const page = new URL('/', ORIGIN);
  page.searchParams.set('uid', uid);
  page.searchParams.set('strict', '1');
  return { source: 'openings-moe', url: url.href, media: 'video', pageUrl: page.href, ...(listed.untagged ? { untagged: true } : {}) };
}
