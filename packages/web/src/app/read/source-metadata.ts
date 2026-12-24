export type ContentWarning = 'SAFE' | 'MIXED' | 'NSFW';
export type ContentFilter = '' | ContentWarning;

export type SourceExtensionMetadata = {
  name: string; pkgName: string; versionName: string; versionCodeLong?: string;
  storeIndexUrl?: string | null; isInstalled: boolean; hasUpdate: boolean; isObsolete: boolean;
};

export type SourceMetadata = {
  id: string; name: string; lang: string; displayName?: string; supportsLatest: boolean;
  contentWarning?: string | null; isConfigurable?: boolean; extension?: SourceExtensionMetadata | null;
};

export function normalizedContentWarning(value: unknown): ContentWarning | 'UNKNOWN' {
  return value === 'SAFE' || value === 'MIXED' || value === 'NSFW' ? value : 'UNKNOWN';
}

// The engine's SAFE value includes extensions that did not declare a warning.
// It is presented as "Not flagged", never as a content-safety guarantee.
export function sourceMatchesFilters(source: SourceMetadata, query: string, language: string, content: ContentFilter): boolean {
  if (language && source.lang !== language) return false;
  if (content && normalizedContentWarning(source.contentWarning) !== content) return false;
  const term = query.trim().toLocaleLowerCase();
  return !term || [source.id, source.name, source.displayName, source.lang, source.extension?.name, source.extension?.pkgName]
    .filter(Boolean).join(' ').toLocaleLowerCase().includes(term);
}

export function sourceLanguages(sources: ReadonlyArray<Pick<SourceMetadata, 'lang'>>): string[] {
  return [...new Set(sources.map(source => source.lang).filter(Boolean))].sort((a, b) => a.localeCompare(b));
}

export const HIDDEN_SOURCE_LANGUAGES_KEY = 'tsugi-hidden-source-languages-v1';
const MAX_HIDDEN_SOURCE_LANGUAGES = 4_096;

// Package and repository are both part of the grouping identity. Names and
// language codes can be identical across unrelated packages and repositories.
export function extensionSourceKey(extension: Pick<SourceExtensionMetadata, 'pkgName' | 'storeIndexUrl'>): string {
  return JSON.stringify([extension.pkgName, extension.storeIndexUrl ?? '']);
}

export function sourceLanguageKey(source: SourceMetadata): string | null {
  return source.extension?.pkgName && source.lang
    ? JSON.stringify([extensionSourceKey(source.extension), source.lang])
    : null;
}

type SourceGroup = { key: string; members: SourceMetadata[]; extension?: SourceExtensionMetadata };
export function groupInstalledSources(sources: ReadonlyArray<SourceMetadata>): SourceGroup[] {
  const groups = new Map<string, SourceGroup>();
  for (const source of sources) {
    const extension = source.extension;
    const key = extension?.pkgName ? extensionSourceKey(extension) : 'id:' + source.id;
    const current = groups.get(key);
    if (current) current.members.push(source);
    else groups.set(key, { key, members: [source], extension: extension ?? undefined });
  }
  return [...groups.values()].flatMap(group =>
    sourceLanguages(group.members).length > 1 ? [group] : group.members.map(member => ({ key: 'id:' + member.id, members: [member] })),
  );
}

const PREFERRED_SOURCE_LANGUAGES_KEY = 'tsugi-source-preferred-language-v1';
const MAX_PREFERRED_SOURCE_LANGUAGES = 4_096;
const validPreferenceCode = (code: unknown): code is string => typeof code === 'string' && /^[a-z0-9_-]{1,24}$/i.test(code);

export function readPreferredSourceLanguages(): Map<string, string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(PREFERRED_SOURCE_LANGUAGES_KEY) ?? '[]');
    return new Map(Array.isArray(value) ? value.slice(0, MAX_PREFERRED_SOURCE_LANGUAGES)
      .filter((entry): entry is [string, string] => Array.isArray(entry) && entry.length === 2 &&
        typeof entry[0] === 'string' && entry[0].length <= 8_192 && validPreferenceCode(entry[1])) : []);
  } catch {
    return new Map();
  }
}

export function savePreferredSourceLanguage(current: ReadonlyMap<string, string>, item: SourceMetadata): Map<string, string> | null {
  if (!item.extension?.pkgName || !validPreferenceCode(item.lang)) return null;
  const key = extensionSourceKey(item.extension);
  if (key.length > 8_192) return null;
  const next = new Map(current);
  next.set(key, item.lang);
  if (next.size > MAX_PREFERRED_SOURCE_LANGUAGES) return null;
  try {
    const value = JSON.stringify([...next]);
    localStorage.setItem(PREFERRED_SOURCE_LANGUAGES_KEY, value);
    return localStorage.getItem(PREFERRED_SOURCE_LANGUAGES_KEY) === value ? next : null;
  } catch {
    return null;
  }
}

/** Defaults are applied only after source, repository and language filters. */
export function preferredSourceMember(group: SourceGroup, preferences: ReadonlyMap<string, string>): SourceMetadata {
  const language = preferences.get(group.key);
  return group.members.find(item => language === item.lang) ?? group.members[0];
}

export function readHiddenSourceLanguages(): Set<string> {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(HIDDEN_SOURCE_LANGUAGES_KEY) ?? '[]');
    return new Set(Array.isArray(value) ? value.slice(0, MAX_HIDDEN_SOURCE_LANGUAGES)
      .filter((entry): entry is string => typeof entry === 'string' && entry.length <= 8_192) : []);
  } catch {
    return new Set();
  }
}

export function sourceLanguageEnabled(source: SourceMetadata, hidden: ReadonlySet<string>): boolean {
  const key = sourceLanguageKey(source);
  return key === null || !hidden.has(key);
}

function persistHiddenSourceLanguages(next: Set<string>): Set<string> | null {
  if (next.size > MAX_HIDDEN_SOURCE_LANGUAGES) return null;
  try {
    const value = JSON.stringify([...next]);
    localStorage.setItem(HIDDEN_SOURCE_LANGUAGES_KEY, value);
    return localStorage.getItem(HIDDEN_SOURCE_LANGUAGES_KEY) === value ? next : null;
  } catch {
    return null;
  }
}

export function saveSourceLanguageEnabled(current: ReadonlySet<string>, source: SourceMetadata, enabled: boolean): Set<string> | null {
  const key = sourceLanguageKey(source);
  if (!key || key.length > 8_192) return null;
  const next = new Set(current);
  if (enabled) next.delete(key);
  else next.add(key);
  return persistHiddenSourceLanguages(next);
}

export const isEnglishSourceLanguage = (code: string) => /^en(?:[-_][a-z0-9]+)*$/i.test(code);
export type SourceLanguagePreset = 'english' | 'all' | 'none';

/** One write for the full extension, independent of the dialog search term. */
export function saveSourceLanguagePreset(current: ReadonlySet<string>, members: readonly SourceMetadata[], preset: SourceLanguagePreset): Set<string> | null {
  if (!members.length || (preset === 'english' && !members.some(item => isEnglishSourceLanguage(item.lang)))) return null;
  const group = members[0].extension;
  if (!group?.pkgName) return null;
  const groupKey = extensionSourceKey(group);
  const next = new Set(current);
  for (const item of members) {
    if (!item.extension || extensionSourceKey(item.extension) !== groupKey) return null;
    const key = sourceLanguageKey(item);
    if (!key || key.length > 8_192) return null;
    if (preset === 'all' || (preset === 'english' && isEnglishSourceLanguage(item.lang))) next.delete(key);
    else next.add(key);
  }
  return persistHiddenSourceLanguages(next);
}

/** A language option is scoped to one package and repository. Keep the
 * active source ID when engine variants share a language in that group. */
export function uniqueSourceLanguages(sources: readonly SourceMetadata[], selected?: SourceMetadata): SourceMetadata[] {
  const options = new Map<string, SourceMetadata>();
  for (const source of sources) {
    if (source.lang && (!options.has(source.lang) || source.id === selected?.id)) options.set(source.lang, source);
  }
  return [...options.values()];
}

// Common repository codes, including languages that have not been installed yet.
export const READER_LANGUAGE_CHOICES = ('ab af all am ar as az be bg bho bn bo br bs ca ceb cnr co cs cv cy da de doi dv ee el en eo es es-419 es-AR es-MX et eu fa fi fil fo fr ga gl gn gu ha haw he hi hmn hr ht hu hy id ig ilo is it ja jv ka kk km kn ko ko-KR kok ku ky la lb lg lmo ln lo lt lus lv mai mg mi mk ml mn mni mo mr ms mt mww my ne nl no nso ny or other pa pl ps pt pt-BR qu rm ro ro-MD ru rw sa sd sh si sk sl sm sn so sq sr ss st sv sw ta te tg th ti tk tl to tr ts uk ur uz vec vi xh yi yo zh zh-CN zh-HK zh-Hans zh-Hant zh-TW zh-tw zu').split(' ');

export const READER_LANGUAGES_KEY = 'tsugi-reader-enabled-languages-v1';

export function normalizeReaderLanguages(value: unknown): string[] {
  return Array.isArray(value) ? [...new Set(value.filter((code): code is string =>
    typeof code === 'string' && /^[a-z0-9_-]{1,24}$/i.test(code)))].slice(0, 256) : [];
}

export function readReaderLanguages(): string[] {
  try { return normalizeReaderLanguages(JSON.parse(localStorage.getItem(READER_LANGUAGES_KEY) ?? '[]')); }
  catch { return []; }
}

export function saveReaderLanguages(value: readonly string[]): boolean {
  try { localStorage.setItem(READER_LANGUAGES_KEY, JSON.stringify(normalizeReaderLanguages(value))); return true; }
  catch { return false; }
}

export function readerLanguageMatches(lang: string, enabled: readonly string[]): boolean {
  return !enabled.length || enabled.includes(lang);
}
