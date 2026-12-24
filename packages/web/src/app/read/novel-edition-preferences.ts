import { NOVEL_READER_DEFAULTS, normalizeNovelReaderPreferences, type NovelReaderPreferences } from './novel-reader-preferences';

const KEY = 'tsugi-lnreader-edition-appearance-v1';
const LIMIT = 250;
const MAX_LENGTH = 180_000;
const FIELDS = Object.keys(NOVEL_READER_DEFAULTS) as (keyof NovelReaderPreferences)[];
const isEdition = (key:unknown): key is string => typeof key === 'string' && /^[a-f0-9]{64}$/.test(key);
type Override = Partial<NovelReaderPreferences>;
export type NovelEditionPreferences = ReadonlyMap<string, Override>;

export function readNovelEditionPreferences(storage:Pick<Storage,'getItem'>):NovelEditionPreferences {
  const rows = new Map<string,Override>();
  try {
    const raw = storage.getItem(KEY);
    if (!raw || raw.length > MAX_LENGTH) return rows;
    const parsed:unknown = JSON.parse(raw);
    if (!Array.isArray(parsed) || parsed.length > LIMIT) return rows;
    for (const entry of parsed) {
      if (!Array.isArray(entry) || entry.length !== 2 || !isEdition(entry[0]) || !entry[1] ||
        typeof entry[1] !== 'object' || Array.isArray(entry[1]) || rows.has(entry[0])) continue;
      const patch = entry[1] as Record<string,unknown>;
      const valid = normalizeNovelReaderPreferences(patch);
      // Only persisted fields are overridden; a corrupt field inherits the
      // global value instead of silently turning into a built-in default.
      const fields = FIELDS.filter(key => Object.hasOwn(patch,key) && patch[key]===valid[key]);
      if (fields.length) rows.set(entry[0],Object.fromEntries(fields.map(key=>[key,valid[key]])) as Override);
    }
  } catch { /* Optional display preferences must not block opening a chapter. */ }
  return rows;
}

export function novelEditionAppearance(defaults:NovelReaderPreferences, editions:NovelEditionPreferences, edition?:string):NovelReaderPreferences {
  const patch = edition ? editions.get(edition) : undefined;
  return patch ? { ...defaults, ...patch } : defaults;
}

/** Save relative to current defaults, not a full copy that would freeze every
 * future global preference for this title. The key is an exact edition digest. */
export function saveNovelEditionAppearance(
  storage: Pick<Storage,'getItem'|'setItem'>,
  edition: string,
  defaults: NovelReaderPreferences,
  value?: NovelReaderPreferences,
): NovelEditionPreferences {
  if (!isEdition(edition)) throw Error('novel-edition-appearance');
  const rows = new Map(readNovelEditionPreferences(storage));
  const normalized = value && normalizeNovelReaderPreferences(value);
  const changed = normalized ? FIELDS.filter(key=>normalized[key]!==defaults[key]) : [];
  if (normalized && changed.length) rows.set(edition,Object.fromEntries(changed.map(key=>[key,normalized[key]])) as Override);
  else rows.delete(edition);
  const encoded = JSON.stringify([...rows]);
  if (rows.size > LIMIT || encoded.length > MAX_LENGTH) throw Error('novel-edition-appearance-limit');
  storage.setItem(KEY,encoded);
  return rows;
}
