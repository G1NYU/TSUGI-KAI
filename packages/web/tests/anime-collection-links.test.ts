import { describe, expect, it } from 'vitest';
import { animeLookupTitle, musicBrainzRecordingSearchUrl, musicBrainzSoundtrackSearchUrl, myAnimeListSearchUrl } from '../src/lib/anime-collection-links';

describe('anime collection reference links', () => {
  it('uses the supplied anime title as data rather than a URL or provider identity', () => {
    const url = new URL(myAnimeListSearchUrl('  響け！ ユーフォニアム &   Friends  '));
    expect(url.origin + url.pathname).toBe('https://myanimelist.net/anime.php');
    expect(url.searchParams.get('q')).toBe('響け！ ユーフォニアム & Friends');
    expect(url.searchParams.get('cat')).toBe('anime');
    expect(animeLookupTitle('!!!')).toBe('');
    expect(animeLookupTitle('fake\u202E name')).toBe('');
    expect([...animeLookupTitle('光'.repeat(102))]).toHaveLength(100);
  });

  it('uses an escaped title and optional artist for an explicit recording search', () => {
    const url = new URL(musicBrainzRecordingSearchUrl('Opening "A"', 'Band \\ artist'));
    expect(url.origin + url.pathname).toBe('https://musicbrainz.org/search');
    expect(url.searchParams.get('type')).toBe('recording');
    expect(url.searchParams.get('method')).toBe('advanced');
    expect(url.searchParams.get('query')).toBe('recording:"Opening \\"A\\"" AND artist:"Band \\\\ artist"');
    expect(new URL(musicBrainzRecordingSearchUrl('Tank!', '')).searchParams.get('query')).toBe('recording:"Tank!"');
  });

  it('searches releases by secondary soundtrack type, not playback or an inferred release ID', () => {
    const url = new URL(musicBrainzSoundtrackSearchUrl('Cowboy Bebop'));
    expect(url.searchParams.get('type')).toBe('release_group');
    expect(url.searchParams.get('query')).toBe('releasegroup:"Cowboy Bebop" AND secondarytype:soundtrack');
  });
});
