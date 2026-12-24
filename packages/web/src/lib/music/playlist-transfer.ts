/** Bounded, metadata-only interchange for flat playlist exports. */
export type TransferTrack = {
  id?: string;
  title: string;
  artist: string;
  album?: string;
  duration?: number;
  isrc?: string;
};

const MAX_COLUMNS = 256;
const normalizedHeader = (key: string) => key.replace(/^\uFEFF/, '').toLowerCase().replace(/[^a-z0-9]/g, '');
const TITLE = ['trackname', 'tracktitle', 'title', 'songname', 'song', 'name'];
const ARTIST = ['artistnames', 'artistname', 'artists', 'artist'];
const ID = ['trackuri', 'spotifytrackuri', 'spotifyuri', 'spotifytrackid', 'spotifyid', 'trackid', 'spotifytrackurl', 'spotifyurl', 'trackurl', 'uri'];
const ALBUM = ['albumname', 'album'];
const DURATION = ['trackdurationms', 'durationms', 'tracklengthms', 'lengthms'];
const field = (row: Map<string, unknown>, keys: string[]) => {
  for (const key of keys) {
    const value = row.get(key);
    if (value !== undefined && value !== null && value !== '') return value;
  }
  return undefined;
};
const clean = (value: unknown, length: number) => typeof value === 'string' ? value.trim().slice(0, length) : '';
const record = (value: unknown): Map<string, unknown> | null => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const entries = Object.entries(value);
  if (entries.length > MAX_COLUMNS) return null;
  const row = new Map<string, unknown>();
  for (const [key, val] of entries) {
    const normalized = normalizedHeader(key);
    if (row.has(normalized)) return null;
    row.set(normalized, val);
  }
  return row;
};
const hasMetadataColumns = (row: Map<string, unknown>) => TITLE.some(key => row.has(key)) && ARTIST.some(key => row.has(key));

function spotifyIdentity(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const input = value.trim();
  const uri = /^spotify:track:([a-zA-Z0-9]{22})$/.exec(input);
  const url = /^https:\/\/open\.spotify\.com\/(?:intl-[a-zA-Z-]+\/)?track\/([a-zA-Z0-9]{22})(?:[?#][^\s]*)?$/.exec(input);
  const bare = /^[a-zA-Z0-9]{22}$/.exec(input);
  const id = uri?.[1] || url?.[1] || bare?.[0];
  return id ? 'spotify:track:' + id : undefined;
}

/** A strict quoted-field parser: commas, escaped quotes, CRLF and embedded line breaks.
 * Semicolon/tab delimiters are accepted when identified by the header. */
export function readPlaylistCsv(text: string, limit: number): unknown[] {
  const source = text.replace(/^\uFEFF/, '');
  let delimiter = ',';
  let quotedHeader = false;
  const counts = new Map([ [',', 0], [';', 0], ['\t', 0] ]);
  for (const char of source) {
    if (char === '"') quotedHeader = !quotedHeader;
    else if (!quotedHeader && (char === '\r' || char === '\n')) break;
    else if (!quotedHeader && counts.has(char)) counts.set(char, counts.get(char)! + 1);
  }
  for (const [char, count] of counts) if (count > counts.get(delimiter)!) delimiter = char;

  const rows: unknown[] = [];
  let headers: string[] | undefined;
  let row: string[] = [];
  let value = '';
  let state: 'start' | 'plain' | 'quoted' | 'closed' = 'start';
  const invalid = () => { throw new Error('Invalid playlist CSV. Check the headers and quoted fields.'); };
  function finishField() {
    row.push(value);
    if (row.length > MAX_COLUMNS) invalid();
    value = '';
    state = 'start';
  }
  function finishRow() {
    finishField();
    if (row.some(cell => cell.trim())) {
      if (!headers) {
        headers = row;
        const normalized = headers.map(normalizedHeader);
        if (normalized.some(key => !key) || new Set(normalized).size !== normalized.length ||
            !hasMetadataColumns(new Map(normalized.map(key => [key, true])))) invalid();
      } else {
        if (row.length !== headers.length) invalid();
        if (rows.length >= limit) throw new Error('A playlist exceeds the 1,000-track limit. Split it before importing.');
        rows.push(Object.fromEntries(headers.map((key, index) => [key, row[index]])));
      }
    }
    row = [];
  }
  for (let i = 0; i < source.length; i++) {
    const char = source[i];
    if (state === 'quoted') {
      if (char === '"' && source[i + 1] === '"') { value += '"'; i++; }
      else if (char === '"') state = 'closed';
      else value += char;
    } else if (char === delimiter) finishField();
    else if (char === '\r' || char === '\n') {
      if (char === '\r' && source[i + 1] === '\n') i++;
      finishRow();
    } else if (state === 'closed') invalid();
    else if (char === '"') {
      if (state !== 'start') invalid();
      state = 'quoted';
    } else { value += char; state = 'plain'; }
  }
  if (state === 'quoted') invalid();
  if (row.length || value || state === 'closed') finishRow();
  if (!headers || !rows.length) throw new Error('No playlist tracks were found.');
  return rows;
}

/** A converter may emit an array, { tracks: [...] }, or { data: [...] }.
 * The library dispatches its native and official Spotify formats before this adapter. */
export function readPlaylistRows(value: unknown, limit: number): { tracks: TransferTrack[]; skipped: number } {
  let rows: unknown = value;
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const root = value as Record<string, unknown>;
    if ('format' in root || 'playlists' in root) throw new Error('Unsupported playlist format.');
    rows = Array.isArray(root.tracks) ? root.tracks : root.data;
  }
  if (!Array.isArray(rows) || !rows.length) throw new Error('Choose a playlist CSV or JSON containing track titles and artists.');
  if (rows.length > limit) throw new Error('A playlist exceeds the 1,000-track limit. Split it before importing.');
  const tracks: TransferTrack[] = [];
  let skipped = 0;
  for (const item of rows) {
    const row = record(item);
    if (!row || !hasMetadataColumns(row)) { skipped++; continue; }
    // Listening-history exports and explicitly non-track records are not playlists.
    if (['msplayed', 'endtime', 'mastermetadatatrackname', 'ts'].some(key => row.has(key))) { skipped++; continue; }
    const type = clean(field(row, ['type', 'tracktype']), 30).toLowerCase();
    const title = clean(field(row, TITLE), 220);
    const artist = clean(field(row, ARTIST), 220).replace(/\\,/g, ',');
    const rawId = field(row, ID);
    const id = spotifyIdentity(rawId);
    if (!title || !artist || (type && type !== 'track' && type !== 'song') || (rawId !== undefined && !id)) { skipped++; continue; }
    const rawDuration = field(row, DURATION);
    const ms = typeof rawDuration === 'number' || typeof rawDuration === 'string' ? Number(rawDuration) : NaN;
    const rawIsrc = clean(field(row, ['isrc']), 40).toUpperCase();
    tracks.push({
      id, title, artist,
      album: clean(field(row, ALBUM), 220) || undefined,
      duration: Number.isFinite(ms) && ms > 0 && ms <= 864000000 ? ms / 1000 : undefined,
      isrc: /^[A-Z]{2}[A-Z0-9]{3}[0-9]{7}$/.test(rawIsrc) ? rawIsrc : undefined,
    });
  }
  if (!tracks.length) throw new Error('No supported music tracks were found. Choose a playlist with track titles and artists.');
  return { tracks, skipped };
}
