/** Device-local, explicitly entered light-novel titles. This does not classify
 * ordinary Books, sync with a tracker, or change an ebook's reading position. */
import { CATALOGUE_NOVEL_TITLE_LIMIT, isNovelCatalogueIdentity, type NovelCatalogueIdentity } from './light-novel-catalogue';

export const LIGHT_NOVEL_STORAGE = 'tsugi-light-novels-v1';
export const LIGHT_NOVEL_STATUSES = ['planned', 'reading', 'completed', 'on-hold', 'dropped'] as const;
export type LightNovelStatus = typeof LIGHT_NOVEL_STATUSES[number];
export type LightNovelFields = {
  title: string; edition: string; status: LightNovelStatus;
  volume: number | null; chapter: number | null; bookId: string | null;
  catalogue?: NovelCatalogueIdentity;
};
export type LightNovel = LightNovelFields & { id: string; updatedAt: number };
export type LightNovelSnapshot = { raw: string | null; entries: LightNovel[] };
type ShelfStorage = Pick<Storage, 'getItem' | 'setItem'>;

const MAX_ROWS = 512;
const MAX_JSON = 1024 * 1024;
const MAX_PROGRESS = 1_000_000;
const ID = /^[a-f0-9]{32}$/;
const KEYS = ['id', 'title', 'edition', 'status', 'volume', 'chapter', 'bookId', 'updatedAt'];

function progress(value: unknown): value is number | null {
  return value === null || (typeof value === 'number' && Number.isSafeInteger(value) && value >= 0 && value <= MAX_PROGRESS);
}

function text(value: unknown, limit: number, optional: boolean): value is string {
  return typeof value === 'string' && value === value.trim() && value.length <= limit &&
    (optional || !!value.length) && !/[\u0000-\u001f\u007f]/.test(value);
}

function valid(value: unknown): value is LightNovel {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const row = value as Record<string, unknown>;
  return Object.keys(row).length === KEYS.length + Number(Object.hasOwn(row, 'catalogue')) &&
    KEYS.every(key => Object.hasOwn(row, key)) &&
    (!Object.hasOwn(row, 'catalogue') || isNovelCatalogueIdentity(row.catalogue)) &&
    typeof row.id === 'string' && ID.test(row.id) &&
    text(row.title, row.catalogue ? CATALOGUE_NOVEL_TITLE_LIMIT : 220, false) && text(row.edition, 140, true) &&
    LIGHT_NOVEL_STATUSES.some(status => status === row.status) &&
    progress(row.volume) && progress(row.chapter) &&
    (row.bookId === null || (typeof row.bookId === 'string' && ID.test(row.bookId))) &&
    typeof row.updatedAt === 'number' && Number.isSafeInteger(row.updatedAt) &&
    row.updatedAt > 0 && row.updatedAt <= 8_640_000_000_000_000;
}

export function novelSearchKey(value: string) {
  return value.normalize('NFKC').toLowerCase().trim().replace(/\s+/gu, ' ');
}
function entryIdentityKey(row: LightNovelFields) {
  // A catalogue match is an exact provider record, not a title merge.
  return JSON.stringify(row.catalogue
    ? [row.catalogue.provider, row.catalogue.id]
    : ['manual', novelSearchKey(row.title), novelSearchKey(row.edition)]);
}

export function decodeLightNovels(raw: string | null): LightNovelSnapshot {
  if (raw === null) return { raw, entries: [] };
  if (raw.length > MAX_JSON) throw new Error('novel-storage');
  const payload: unknown = JSON.parse(raw);
  if (!payload || typeof payload !== 'object' || Array.isArray(payload))
    throw new Error('novel-storage');
  const { version, entries } = payload as { version?: unknown; entries?: unknown };
  if (Object.keys(payload).length !== 2 || version !== 1 || !Array.isArray(entries) || entries.length > MAX_ROWS)
    throw new Error('novel-storage');
  const ids = new Set<string>(), identities = new Set<string>(), bookIds = new Set<string>();
  for (const row of entries) {
    if (!valid(row) || ids.has(row.id) || identities.has(entryIdentityKey(row)) ||
      (row.bookId && bookIds.has(row.bookId))) throw new Error('novel-storage');
    ids.add(row.id);
    identities.add(entryIdentityKey(row));
    if (row.bookId) bookIds.add(row.bookId);
  }
  return { raw, entries };
}

export function loadLightNovels(storage: Pick<ShelfStorage, 'getItem'>) {
  return decodeLightNovels(storage.getItem(LIGHT_NOVEL_STORAGE));
}
type NovelChange = { kind: 'save'; entry: LightNovelFields; id: string; now: number; replacing: boolean } | { kind: 'remove'; id: string };

export function writeLightNovel(storage: ShelfStorage, previous: LightNovelSnapshot, change: NovelChange): LightNovelSnapshot {
  const snapshot = loadLightNovels(storage);
  if (snapshot.raw !== previous.raw) throw new Error('novel-changed');
  const ix = snapshot.entries.findIndex(entry => entry.id === change.id);
  if (change.kind === 'remove') {
    if (ix < 0) throw new Error('novel-changed');
    snapshot.entries.splice(ix, 1);
  } else {
    if (change.replacing !== (ix >= 0)) throw new Error('novel-changed');
    const entry: LightNovel = {
      ...change.entry, title: change.entry.title.trim(), edition: change.entry.edition.trim(),
      id: change.id, updatedAt: change.now,
    };
    if (!valid(entry)) throw new Error('novel-fields');
    if (ix >= 0) {
      const prior = snapshot.entries[ix].catalogue;
      if (prior?.id !== entry.catalogue?.id || prior?.provider !== entry.catalogue?.provider)
        throw new Error('novel-changed');
    }
    const others = snapshot.entries.filter(row => row.id !== entry.id);
    if (others.some(row => entryIdentityKey(row) === entryIdentityKey(entry)))
      throw new Error(entry.catalogue ? 'novel-catalogue-duplicate' : 'novel-duplicate');
    if (entry.bookId && others.some(row => row.bookId === entry.bookId)) throw new Error('novel-book-in-use');
    if (ix < 0) {
      if (snapshot.entries.length >= MAX_ROWS) throw new Error('novel-limit');
      snapshot.entries.push(entry);
    } else snapshot.entries[ix] = entry;
  }
  const raw = JSON.stringify({ version: 1, entries: snapshot.entries });
  const result = decodeLightNovels(raw);
  storage.setItem(LIGHT_NOVEL_STORAGE, raw);
  return result;
}

export function lightNovelProgressInput(raw: string): number | null {
  if (!raw.trim()) return null;
  if (!/^\d{1,7}$/.test(raw.trim())) throw new Error('novel-fields');
  const value = Number(raw);
  if (!progress(value)) throw new Error('novel-fields');
  return value;
}

export function lightNovelRows(entries: LightNovel[], query: string, filter: LightNovelStatus | 'all', sort: 'recent' | 'title') {
  const search = novelSearchKey(query);
  const alphabetic = (a: LightNovel, b: LightNovel) =>
    a.title.localeCompare(b.title) || a.edition.localeCompare(b.edition) || a.id.localeCompare(b.id);
  return entries.filter(row => (filter === 'all' || row.status === filter) &&
    (!search || novelSearchKey(`${row.title} ${row.edition}`).includes(search)))
    .sort((a, b) => sort === 'recent' ? b.updatedAt - a.updatedAt || alphabetic(a, b) : alphabetic(a, b));
}
