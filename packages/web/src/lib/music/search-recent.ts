const MAX_SOURCES = 12;
const MAX_TERMS = 8;
const MAX_TERM_LENGTH = 160;

export type RecentMusicSearches = ReadonlyMap<string, readonly string[]>;

function searchTermKey(term: string) {
  return term.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
}

/** Keep only explicitly submitted text, in memory and separate for each source. */
export function rememberMusicSearch(recent: RecentMusicSearches, sourceId: string, value: string): RecentMusicSearches {
  const term = value.trim();
  if (!sourceId || !term || term.length > MAX_TERM_LENGTH || /[\p{Cc}]/u.test(term)) return recent;
  const previous = recent.get(sourceId) ?? [];
  if (previous[0] === term) return recent;

  const key = searchTermKey(term);
  const next = new Map(recent);
  next.delete(sourceId);
  next.set(sourceId, [term, ...previous.filter(item => searchTermKey(item) !== key)].slice(0, MAX_TERMS));
  const oldest = next.keys().next();
  if (next.size > MAX_SOURCES && !oldest.done) next.delete(oldest.value);
  return next;
}

/** Never synthesize queries or ask a provider for suggestions while typing. */
export function suggestMusicSearches(recent: RecentMusicSearches, sourceId: string, value: string): readonly string[] {
  const terms = recent.get(sourceId) ?? [];
  const key = searchTermKey(value);
  if (!key) return terms;
  return terms.filter(term => {
    const candidate = searchTermKey(term);
    return candidate !== key && candidate.includes(key);
  });
}
