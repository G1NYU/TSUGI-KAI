/** Pure MN6 identity matching. No network, playback sources or persistent data. */
export type MusicBrainzQuery =
  | { kind: 'artist'; name: string }
  | { kind: 'release-group'; title: string; artist: string; artistId?: string }
  | { kind: 'recording'; title: string; artist: string; artistId?: string; isrc?: string };

export type MusicBrainzMatch = { kind: MusicBrainzQuery['kind']; id: string; title: string };
export const MUSICBRAINZ_LIMIT = 12;

function object(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function mbid(value: unknown): string | undefined {
  return typeof value === 'string' && /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(value)
    ? value.toLowerCase() : undefined;
}

function clean(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 200 ||
      /[\u0000-\u001f\u007f]|:\/\/|^\s*(?:[a-z]:[\\/]|[\\/]{2}|file:|data:|blob:)/i.test(value)) return;
  return value.trim().normalize('NFC') || undefined;
}

function normalized(value: unknown): string | undefined {
  return clean(value)?.replace(/\s+/gu, ' ').toLowerCase();
}

function normalizedIsrc(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 20) return;
  const code = value.replace(/-/g, '').toUpperCase();
  return /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(code) ? code : undefined;
}

const phrase = (value: string) => '"' + value.replace(/[\\"]/g, '\\$&') + '"';

/** The native client will own endpoint, identification, throttling and timeouts. */
export function musicBrainzSearchQuery(lookup: MusicBrainzQuery): string | undefined {
  if (lookup.kind === 'artist') {
    const name = clean(lookup.name);
    return name ? 'artist:' + phrase(name) : undefined;
  }
  const title = clean(lookup.title), artist = clean(lookup.artist), artistId = mbid(lookup.artistId);
  if (!title || !artist || (lookup.artistId && !artistId)) return;
  if (lookup.kind === 'recording' && lookup.isrc) {
    const isrc = normalizedIsrc(lookup.isrc);
    return isrc ? 'isrc:' + isrc : undefined;
  }
  const titleField = lookup.kind === 'release-group' ? 'releasegroup' : 'recording';
  const credit = artistId ? 'arid:' + artistId : 'artistname:' + phrase(artist);
  return titleField + ':' + phrase(title) + ' AND ' + credit;
}

/** Never use search rank as identity. Same-name releases/recordings, partial
 * result pages and mismatched credits leave the original metadata untouched. */
export function matchMusicBrainz(lookup: MusicBrainzQuery, response: unknown): MusicBrainzMatch | undefined {
  if (!musicBrainzSearchQuery(lookup) || !object(response)) return;
  const field = lookup.kind === 'artist' ? 'artists' : lookup.kind === 'release-group' ? 'release-groups' : 'recordings';
  const rows = response[field];
  if (!Array.isArray(rows) || rows.length > MUSICBRAINZ_LIMIT ||
      typeof response.count !== 'number' || !Number.isSafeInteger(response.count) ||
      response.count !== rows.length || response.offset !== 0) return;
  if (lookup.kind === 'artist') {
    const name = normalized(lookup.name);
    const matches = new Map<string, MusicBrainzMatch>();
    for (const row of rows) {
      if (!object(row)) continue;
      const title = clean(row.name), id = mbid(row.id);
      if (title && id && normalized(title) === name) matches.set(id, { kind: 'artist', id, title });
    }
    return matches.size === 1 ? matches.values().next().value : undefined;
  }
  const artist = normalized(lookup.artist), title = normalized(lookup.title), artistId = mbid(lookup.artistId);
  const isrc = lookup.kind === 'recording' ? normalizedIsrc(lookup.isrc) : undefined;
  const matches = new Map<string, MusicBrainzMatch>();
  for (const row of rows) {
    if (!object(row)) continue;
    const id = mbid(row.id), displayTitle = clean(row.title), credits = row['artist-credit'];
    if (!id || !displayTitle || normalized(displayTitle) !== title || !Array.isArray(credits) ||
        credits.length === 0 || credits.length > 16) continue;
    if (credits.length > 1 && !artistId && !isrc) continue;
    const creditMatches = credits.some(entry => object(entry) && object(entry.artist) &&
      !!mbid(entry.artist.id) && (artistId ? mbid(entry.artist.id) === artistId
        : normalized(entry.name) === artist || normalized(entry.artist.name) === artist));
    if (!creditMatches || (isrc && (!Array.isArray(row.isrcs) || row.isrcs.length > 32 ||
        !row.isrcs.some(code => normalizedIsrc(code) === isrc)))) continue;
    matches.set(id, { kind: lookup.kind, id, title: displayTitle });
  }
  return matches.size === 1 ? matches.values().next().value : undefined;
}

export type MusicBrainzCredit = {
  role: 'production' | 'composer' | 'lyricist' | 'writer' | 'featured';
  artistId: string;
  name: string;
  work?: { id: string; title: string };
};

export function musicBrainzRecordingCredits(recording: MusicBrainzMatch, response: unknown): MusicBrainzCredit[] | undefined {
  const id = mbid(recording.id);
  if (recording.kind !== 'recording' || !id || !object(response) || mbid(response.id) !== id ||
      !Array.isArray(response.credits) || response.credits.length > 32) return;
  const seen = new Set<string>();
  const out: MusicBrainzCredit[] = [];
  for (const row of response.credits) {
    if (!object(row)) return;
    const { role } = row, artistId = mbid(row.artistId), name = clean(row.name);
    if (!name || !artistId || (role !== 'production' && role !== 'composer' && role !== 'lyricist' && role !== 'writer' && role !== 'featured')) return;
    let work: MusicBrainzCredit['work'];
    if (role === 'production' || role === 'featured') {
      if (row.work !== undefined) return;
    } else {
      if (!object(row.work)) return;
      const title = clean(row.work.title), workId = mbid(row.work.id);
      if (!title || !workId) return;
      work = { id: workId, title };
    }
    const key = [role, artistId, work?.id].join('|');
    if (!seen.has(key)) {
      seen.add(key);
      out.push({ role, artistId, name, ...(work ? { work } : {}) });
    }
  }
  return out;
}

export type MusicBrainzEdition = { id: string; title: string; date?: string; country?: string; description?: string };
export type MusicBrainzEditions = { editions: MusicBrainzEdition[]; limited: boolean };

function musicBrainzReleaseRows(rows: unknown, limit: number): MusicBrainzEdition[] | undefined {
  if (!Array.isArray(rows) || rows.length > limit) return;
  const editions: MusicBrainzEdition[] = [], seen = new Set<string>();
  for (const raw of rows) {
    if (!object(raw)) return;
    const id = mbid(raw.id), title = clean(raw.title), description = clean(raw.description);
    if (!id || !title) return;
    if (seen.has(id)) continue;
    seen.add(id);
    const date = typeof raw.date === 'string' && /^\d{4}(?:-\d{2}){0,2}$/.test(raw.date) ? raw.date : undefined;
    const country = typeof raw.country === 'string' && /^[A-Z]{2}$/.test(raw.country) ? raw.country : undefined;
    editions.push({ id, title, ...(date ? { date } : {}), ...(country ? { country } : {}), ...(description ? { description } : {}) });
  }
  return editions;
}

export function musicBrainzGroupEditions(group: MusicBrainzMatch, response: unknown): MusicBrainzEditions | undefined {
  const id = mbid(group.id);
  if (group.kind !== 'release-group' || !id || !object(response) || mbid(response.groupId) !== id || typeof response.limited !== 'boolean') return;
  const editions = musicBrainzReleaseRows(response.editions, 25);
  return editions ? { editions, limited: response.limited } : undefined;
}

export type MusicBrainzAppearancePage = { releases: MusicBrainzEdition[]; next: number | null; limited: boolean };

export function isMusicBrainzAppearanceOffset(value: number): boolean {
  return Number.isSafeInteger(value) && value >= 0 && value <= 120 && value % MUSICBRAINZ_LIMIT === 0;
}

export function musicBrainzArtistAppearances(artist: MusicBrainzMatch, offset: number, response: unknown): MusicBrainzAppearancePage | undefined {
  const id = mbid(artist.id);
  if (artist.kind !== 'artist' || !id || !isMusicBrainzAppearanceOffset(offset) ||
      !object(response) || mbid(response.artistId) !== id || response.offset !== offset ||
      typeof response.limited !== 'boolean' || (response.next !== null &&
        (typeof response.next !== 'number' || !isMusicBrainzAppearanceOffset(response.next) || response.next !== offset + MUSICBRAINZ_LIMIT || response.limited))) return;
  const releases = musicBrainzReleaseRows(response.releases, MUSICBRAINZ_LIMIT);
  return releases ? { releases, next: response.next, limited: response.limited } : undefined;
}

type ArtworkSelection = {
  hasProviderArtwork: boolean;
  view: 'release-group' | 'release';
  group?: MusicBrainzMatch;
  exactEdition?: { releaseId: string; releaseGroupId: string };
};

type CoverCandidate = {
  scope: 'release-group' | 'release';
  url: string;
};

/** A release-group hit does not establish an edition's artwork. The caller must
 * resolve an exact edition separately and retain working provider artwork. */
export function musicBrainzCoverCandidate(selection: ArtworkSelection): CoverCandidate | undefined {
  if (selection.hasProviderArtwork || selection.group?.kind !== 'release-group') return;
  const groupId = mbid(selection.group.id);
  if (!groupId) return;
  if (selection.view === 'release-group') {
    return { scope:'release-group', url:'https://coverartarchive.org/release-group/' + groupId + '/front-500' };
  }

  const releaseId = mbid(selection.exactEdition?.releaseId);
  if (!releaseId || mbid(selection.exactEdition?.releaseGroupId) !== groupId) return;
  return { scope:'release', url:'https://coverartarchive.org/release/' + releaseId + '/front-500' };
}
