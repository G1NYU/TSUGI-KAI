import { describe, expect, it } from 'vitest';
import { rememberMusicSearch, suggestMusicSearches } from '../src/lib/music/search-recent';

describe('session-only Music search history', () => {
  it('scopes explicitly saved terms to a source and never mutates prior state', () => {
    const first = rememberMusicSearch(new Map(), 'youtube', 'Björk');
    const second = rememberMusicSearch(first, 'eclipse', 'Björk Debut');
    const third = rememberMusicSearch(second, 'youtube', 'Debut album');
    expect(suggestMusicSearches(third, 'youtube', '')).toEqual(['Debut album', 'Björk']);
    expect(suggestMusicSearches(third, 'eclipse', '')).toEqual(['Björk Debut']);
    expect(suggestMusicSearches(third, 'soundcloud', '')).toEqual([]);
    expect(suggestMusicSearches(first, 'youtube', '')).toEqual(['Björk']);
  });

  it('suggests only matching submitted queries, excluding the current exact query', () => {
    const first = rememberMusicSearch(new Map(), 'youtube', 'BJO\u0308RK Live');
    const deduped = rememberMusicSearch(first, 'youtube', '  Björk   Live ');
    const withAlbum = rememberMusicSearch(deduped, 'youtube', 'Björk Debut');
    expect(suggestMusicSearches(withAlbum, 'youtube', 'bjo\u0308rk')).toEqual(['Björk Debut', 'Björk   Live']);
    expect(suggestMusicSearches(withAlbum, 'youtube', 'björk live')).toEqual([]);
    expect(suggestMusicSearches(withAlbum, 'youtube', 'unknown')).toEqual([]);
  });

  it('caps terms and sources and skips oversized or control-character values', () => {
    let history = rememberMusicSearch(new Map(), 'earliest', 'Keep for this session');
    expect(rememberMusicSearch(history, 'earliest', 'a'.repeat(161))).toBe(history);
    expect(rememberMusicSearch(history, 'earliest', 'control\u0000text')).toBe(history);
    for (let n = 0; n < 13; n++) history = rememberMusicSearch(history, 'catalogue', `Term ${n}`);
    expect(suggestMusicSearches(history, 'catalogue', '')).toHaveLength(8);
    expect(suggestMusicSearches(history, 'catalogue', '')[0]).toBe('Term 12');
    for (let n = 0; n < 11; n++) history = rememberMusicSearch(history, `provider ${n}`, 'Query');
    expect(history.size).toBe(12);
    expect(history.has('earliest')).toBe(false);
  });
});
