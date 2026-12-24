import { afterEach, describe, expect, it, vi } from 'vitest';
import { readFollowedArtists, writeArtistFollowing } from '../src/lib/music/followed-artists';

const first = 'eeaa2cb3-5735-43ad-bff6-f1f9f23acdb9';
const second = 'c5732070-b4c4-4690-98e9-fe4660aa5edc';
const artist = { sourceId: first, artistId: 'UCfixture', title: 'Same artist label' };

afterEach(() => vi.unstubAllGlobals());

function stub() {
  const storage = new Map<string, string>();
  vi.stubGlobal('localStorage', { getItem: (key: string) => storage.get(key) ?? null,
    setItem: (key: string, value: string) => storage.set(key, value) });
  return storage;
}

describe('Music artist follows', () => {
  it('persists distinct original provider and artist identities, never a song snapshot', () => {
    const backing = stub();
    expect(writeArtistFollowing({ ...artist, artworkURL: 'https://private.test/token' } as typeof artist, true)).toEqual([artist]);
    const otherOwner = { ...artist, sourceId: second };
    const otherArtist = { ...artist, artistId: 'UCotherArtist' };
    writeArtistFollowing(otherOwner, true);
    writeArtistFollowing(otherArtist, true);
    writeArtistFollowing(artist, true);
    expect(readFollowedArtists()).toEqual([artist, otherOwner, otherArtist]);
    expect([...backing.values()].join('')).not.toContain('private.test');
    expect(writeArtistFollowing(artist, false)).toEqual([otherOwner, otherArtist]);
  });

  it('rejects opaque URLs, control characters, foreign IDs and failed persistence', () => {
    stub();
    for (const row of [{ ...artist, artistId: 'https://private.test/id' }, { ...artist, title: 'line\nbreak' },
      { ...artist, sourceId: 'a' }, { ...artist, artistId: 'file:secret' }]) {
      expect(writeArtistFollowing(row, true)).toBeNull();
    }
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('storage'); } });
    expect(writeArtistFollowing(artist, true)).toBeNull();
    expect(readFollowedArtists()).toEqual([]);
  });
});

describe('Releases from followed artists', () => {
  it('only uses verified dated albums, bounds the request group and does not invent an exact release date', async () => {
    const { loadFollowedReleases } = await import('../src/lib/music/followed-releases');
    const followed = Array.from({ length: 10 }, (_, at) => ({ ...artist, artistId: 'UCfixture' + at }));
    const albums = vi.fn(async () => [
      { id: 'MPREolder', type: 'album' as const, title: 'Older release', year: '2021' },
      { id: 'MPREnewer', type: 'album' as const, title: 'Newer release', year: '2026' },
      { id: 'MPREundated', type: 'album' as const, title: 'Undated' },
      { id: 'https://private.test', type: 'album' as const, title: 'Not a verified album', year: '2025' },
    ]);
    const result = await loadFollowedReleases(followed, 0, albums, new AbortController().signal);
    expect(albums).toHaveBeenCalledTimes(8);
    expect(result.items.map(row => row.album.id)).toEqual(['MPREnewer', 'MPREolder']);
    expect(result.next).toBe(8);
  });

  it('accepts dated Eclipse release IDs only in their configured source scope', async () => {
    const { loadFollowedReleases } = await import('../src/lib/music/followed-releases');
    const linked = { ...artist, sourceId: second, artistId: 'artist:42' };
    const albums = vi.fn(async () => [
      { id: 'release:25', type: 'album' as const, title: 'Eclipse release', year: '2024' },
      { id: '../foreign', type: 'album' as const, title: 'Rejected', year: '2025' },
    ]);
    const result = await loadFollowedReleases([linked], 0, albums, new AbortController().signal);
    expect(result.items.map(row => [row.artist.sourceId,row.album.id,row.year])).toEqual([[second,'release:25',2024]]);
  });

  it('stops future catalogue requests when the view cancels', async () => {
    const { loadFollowedReleases } = await import('../src/lib/music/followed-releases');
    const controller = new AbortController();
    const cancelled = vi.fn(async () => { controller.abort(); return []; });
    await expect(loadFollowedReleases([artist, artist], 0, cancelled, controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
    expect(cancelled).toHaveBeenCalledTimes(1);
  });
});
