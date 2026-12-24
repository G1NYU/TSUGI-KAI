import { describe, expect, it, vi } from 'vitest';
import { groupInstalledSources, preferredSourceMember, readPreferredSourceLanguages, savePreferredSourceLanguage, saveSourceLanguagePreset, readHiddenSourceLanguages, normalizedContentWarning, sourceLanguageEnabled, sourceLanguageKey, sourceLanguages, sourceMatchesFilters, uniqueSourceLanguages, type ContentFilter, type SourceMetadata } from '../src/app/read/source-metadata';

const source: SourceMetadata = {
  id: '9007199254740993', name: 'Original catalogue', displayName: '星 Original catalogue',
  lang: 'en', supportsLatest: true, contentWarning: 'MIXED', isConfigurable: true,
  extension: { name: 'Original bundle', pkgName: 'org.tsugi.original', versionName: '1.6.4',
    versionCodeLong: '4', isInstalled: true, hasUpdate: true, isObsolete: false },
};

describe('declared source content metadata', () => {
  it('recognizes only the three pinned flags and never treats missing or new metadata as Not flagged', () => {
    for (const value of ['SAFE', 'MIXED', 'NSFW'] as const) expect(normalizedContentWarning(value)).toBe(value);
    for (const value of [undefined, null, '', 'safe', 'UNKNOWN', 'ADULT', false, 0, {}, []]) {
      expect(normalizedContentWarning(value)).toBe('UNKNOWN');
    }
  });

  it('retains unclassified sources under All and excludes them from every explicit content filter', () => {
    for (const contentWarning of [undefined, null, 'FUTURE_CLASSIFICATION']) {
      const unknown = { ...source, contentWarning };
      expect(sourceMatchesFilters(unknown, '', '', '')).toBe(true);
      for (const filter of ['SAFE', 'MIXED', 'NSFW'] as ContentFilter[]) {
        expect(sourceMatchesFilters(unknown, '', '', filter)).toBe(false);
      }
    }
  });

  it('matches declared flags exactly instead of combining Mixed and adult with Not flagged', () => {
    for (const warning of ['SAFE', 'MIXED', 'NSFW'] as const) {
      const row = { ...source, contentWarning: warning };
      expect(sourceMatchesFilters(row, '', '', '')).toBe(true);
      for (const filter of ['SAFE', 'MIXED', 'NSFW'] as const) {
        expect(sourceMatchesFilters(row, '', '', filter)).toBe(warning === filter);
      }
    }
  });
});

describe('installed-source local filters', () => {
  it('intersects text, exact language and content, with multilingual remaining an ordinary language code', () => {
    expect(sourceMatchesFilters(source, 'original', 'en', 'MIXED')).toBe(true);
    expect(sourceMatchesFilters(source, 'missing', 'en', 'MIXED')).toBe(false);
    expect(sourceMatchesFilters(source, 'original', 'ja', 'MIXED')).toBe(false);
    expect(sourceMatchesFilters(source, 'original', 'en', 'SAFE')).toBe(false);
    expect(sourceMatchesFilters(source, '', 'all', '')).toBe(false);
    expect(sourceMatchesFilters({ ...source, lang: 'all' }, '', 'all', 'MIXED')).toBe(true);
    expect(sourceMatchesFilters({ ...source, lang: 'en-US' }, '', 'en', '')).toBe(false);
    expect(sourceMatchesFilters({ ...source, lang: '' }, '', '', '')).toBe(true);
  });

  it('finds original titles, bundle identity and exact signed64 IDs without a numeric conversion', () => {
    for (const query of ['  ORIGINAL CATALOGUE  ', '星', 'Original bundle', 'org.tsugi.original', '9007199254740993']) {
      expect(sourceMatchesFilters(source, query, '', '')).toBe(true);
    }
    expect(sourceMatchesFilters(source, '9007199254740992', '', '')).toBe(false);
    expect(sourceMatchesFilters({ ...source, id: '-9223372036854775808' }, '-9223372036854775808', '', '')).toBe(true);
    expect(sourceMatchesFilters({ ...source, extension: undefined, displayName: undefined }, 'original catalogue', '', '')).toBe(true);
    expect(sourceMatchesFilters({ ...source, extension: undefined }, 'Original bundle', '', '')).toBe(false);
  });

  it('derives complete language choices without mutating the inventory or discarding an unfamiliar code', () => {
    const rows = Object.freeze([{ lang: 'ja' }, { lang: 'en' }, { lang: 'all' }, { lang: '' }, { lang: 'en' }, { lang: 'legacy_custom' }]);
    expect(sourceLanguages(rows)).toEqual(['all', 'en', 'ja', 'legacy_custom']);
    expect(rows.map(row => row.lang)).toEqual(['ja', 'en', 'all', '', 'en', 'legacy_custom']);
    expect(sourceLanguages([])).toEqual([]);
  });
});


describe('multilingual extension groups', () => {
  const french = { ...source, id: '-9223372036854775808', lang: 'fr' };
  const duplicate = { ...french, id: '7', extension: { ...french.extension!, storeIndexUrl: 'https://other.invalid/repository' } };
  const sameName = { ...french, id: '8', extension: { ...french.extension!, pkgName: 'org.tsugi.other' } };

  it('shows each nonempty language once, preferring the active source within that language', () => {
    const alternate = { ...source, id: 'alternate' };
    expect(uniqueSourceLanguages([source, french, { ...source, lang: '' }, alternate], alternate)).toEqual([alternate, french]);
  });

  it('only groups different languages within the same extension and repository', () => {
    const groups = groupInstalledSources([source, french, duplicate, sameName]);
    expect(groups.map(group => group.members.map(member => member.id))).toEqual([[source.id, french.id], [duplicate.id], [sameName.id]]);
    expect(groupInstalledSources([source, { ...source, id: '3' }])).toHaveLength(2);
  });

  it('remembers the preferred language by package and repository without changing visible languages', () => {
    const storage = new Map<string, string>();
    vi.stubGlobal('localStorage', {
      getItem: (key: string) => storage.get(key) ?? null,
      setItem: (key: string, value: string) => storage.set(key, value),
    });
    try {
      const czech = { ...source, id: 'cs-engine-id', lang: 'cs' };
      const updatedEnglish = { ...source, id: 'new-english-engine-id' };
      const otherCzech = { ...duplicate, id: 'other-cs', lang: 'cs' };
      const otherEnglish = { ...duplicate, id: 'other-en', lang: 'en' };
      const saved = savePreferredSourceLanguage(readPreferredSourceLanguages(), source);
      expect(saved).not.toBeNull();
      const restored = readPreferredSourceLanguages();
      const [original, otherRepo] = groupInstalledSources([czech, updatedEnglish, otherCzech, otherEnglish]);
      expect(preferredSourceMember(original, restored).id).toBe(updatedEnglish.id);
      expect(preferredSourceMember(otherRepo, restored).id).toBe(otherCzech.id);
      expect(preferredSourceMember({ ...original, members: [czech] }, restored).id).toBe(czech.id);
      expect(preferredSourceMember(original, restored).id).toBe(updatedEnglish.id);
    } finally { vi.unstubAllGlobals(); }
  });

  it('sets English only across a large extension in one write and can re-enable every language', () => {
    const storage = new Map<string, string>();
    const setItem = vi.fn((key: string, value: string) => storage.set(key, value));
    vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null, setItem });
    try {
      const englishRegional = {...source, id:'english-us', lang:'en-US'};
      const members = [source, englishRegional, ...Array.from({ length: 110 }, (_, i) =>
        ({...source, id:'non-english-'+i, lang:'l'+i}))];
      const anotherRepo = sourceLanguageKey(duplicate)!;
      const hidden = saveSourceLanguagePreset(new Set([anotherRepo]), members, 'english');
      expect(setItem).toHaveBeenCalledTimes(1);
      expect(hidden?.size).toBe(111);
      expect(members.filter(item => sourceLanguageEnabled(item, readHiddenSourceLanguages())).map(item => item.lang)).toEqual(['en', 'en-US']);
      expect(saveSourceLanguagePreset(hidden!, members, 'all')).toEqual(new Set([anotherRepo]));
      expect(setItem).toHaveBeenCalledTimes(2);
      expect(saveSourceLanguagePreset(hidden!, [french], 'english')).toBeNull();
      expect(saveSourceLanguagePreset(hidden!, [source, duplicate], 'all')).toBeNull();
      expect(setItem).toHaveBeenCalledTimes(2);
      const allDisabled = saveSourceLanguagePreset(new Set([anotherRepo]), members, 'none');
      expect(allDisabled?.size).toBe(113);
      expect(setItem).toHaveBeenCalledTimes(3);
      expect(members.some(item => sourceLanguageEnabled(item, readHiddenSourceLanguages()))).toBe(false);
    } finally { vi.unstubAllGlobals(); }
  });

  it('disables a language only inside its owning package and repository', () => {
    const hidden = new Set([sourceLanguageKey(french)!]);
    expect(sourceLanguageEnabled(french, hidden)).toBe(false);
    expect(sourceLanguageEnabled(source, hidden)).toBe(true);
    expect(sourceLanguageEnabled(duplicate, hidden)).toBe(true);
    expect(sourceLanguageEnabled(sameName, hidden)).toBe(true);
    expect(sourceLanguageEnabled({ ...french, extension: null }, hidden)).toBe(true);
  });
});

describe('Reader language selection', () => {
  it('retains explicit regional selections without widening them to other languages', async () => {
    const { normalizeReaderLanguages, readerLanguageMatches } = await import('../src/app/read/source-metadata');
    const chosen = normalizeReaderLanguages(['en', 'pt-BR', 'en', null, 'invalid value']);
    expect(chosen).toEqual(['en', 'pt-BR']);
    expect(readerLanguageMatches('pt-BR', chosen)).toBe(true);
    for (const language of ['pt', 'fr', 'all', '']) expect(readerLanguageMatches(language, chosen)).toBe(false);
    expect(readerLanguageMatches('fr', [])).toBe(true);
  });
});
