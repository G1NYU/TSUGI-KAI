import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { MusicPlaylist, SavedMusicTrack } from '../src/lib/music/library';
import { LOCAL_QUEUE_SOURCE } from '../src/lib/music/queue-persistence';
import {
  clearSmartPlayHistory, previewSmartPlaylist, readSmartActivity, readSmartPlaylists, saveSmartPlaylists,
  smartLibraryTracks, smartPlayableSnapshot, smartTrackKey, storeSmartActivity, updateSmartActivity,
} from '../src/lib/music/smart-playlists';

const A = '12345678-0000-4000-8000-000000000001';
const B = '12345678-0000-4000-8000-000000000002';
const NOW = 1700000000000;
const DAY = 86400000;
const track = (id: string, sourceId?: string): SavedMusicTrack => ({ id, title: 'The same title', artist: 'Same artist', sourceId });
const local = track('folder:song');
const owned = track('123', A);
const other = track('123', B);
const unlinked = track('123');
const manual: MusicPlaylist[] = [
  { id: 'my-list', name: 'Manual', tracks: [owned, other, unlinked] },
  { id: 'tsugi-saved-tracks', name: 'Liked', tracks: [local, owned] },
];

beforeEach(() => {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
});
afterEach(() => vi.unstubAllGlobals());

describe('smart music playlists', () => {
  it('combines exact owned tracks, local files and likes without mutating manual collections', () => {
    const before = structuredClone(manual);
    const library = smartLibraryTracks(manual, [local], new Set([A]));
    expect(library).toHaveLength(4);
    expect(previewSmartPlaylist(library, ['liked', 'local'], {}, NOW).map(item => item.track.id)).toEqual([local.id]);
    expect(previewSmartPlaylist(library, ['liked'], {}, NOW).map(item => item.track.sourceId)).toEqual([LOCAL_QUEUE_SOURCE, A]);
    expect(manual).toEqual(before);
  });

  it('keeps unplugged original providers in the preview and queues only connected exact owners', () => {
    const library = smartLibraryTracks(manual, [local], new Set([A]));
    const rows = previewSmartPlaylist(library, ['unplayed'], {}, NOW);
    expect(rows.filter(item => !item.available).map(item => item.track.sourceId)).toEqual([B, undefined]);
    const snapshot = smartPlayableSnapshot(rows);
    expect(snapshot.map(item => item.sourceId)).toEqual([LOCAL_QUEUE_SOURCE, A]);
    const changed = smartLibraryTracks(manual, [], new Set([B]));
    expect(smartPlayableSnapshot(previewSmartPlaylist(changed, ['unplayed'], {}, NOW)).map(item => item.sourceId)).toEqual([B]);
    expect(snapshot.map(item => item.sourceId)).toEqual([LOCAL_QUEUE_SOURCE, A]);
    expect(previewSmartPlaylist(changed, ['local'], {}, NOW).map(item => [item.track.id, item.available])).toEqual([[local.id, false]]);
  });

  it('ages recent matches by first observation, not by rescan or a provider reconnect', () => {
    const library = smartLibraryTracks(manual, [local], new Set([A]));
    const activity = updateSmartActivity({}, library, [], NOW);
    expect(previewSmartPlaylist(library, ['recent'], activity, NOW + 29 * DAY)).toHaveLength(4);
    expect(previewSmartPlaylist(library, ['recent'], activity, NOW + 30 * DAY)).toHaveLength(0);
    expect(updateSmartActivity(activity, library, [], NOW + 31 * DAY)).toBe(activity);
  });

  it('records listening independently of the visible recent list, and clears it when history is disabled', () => {
    const library = smartLibraryTracks(manual, [local], new Set([A, B]));
    const played = [{ sourceId: A, track: owned }, { sourceId: LOCAL_QUEUE_SOURCE, track: local }];
    const activity = updateSmartActivity({}, library, played, NOW);
    const reloaded = updateSmartActivity(activity, library, [], NOW + DAY);
    storeSmartActivity(reloaded);
    expect(readSmartActivity()[smartTrackKey(A, owned.id)].played).toBe(true);
    expect(previewSmartPlaylist(library, ['unplayed'], reloaded, NOW).map(item => item.track.sourceId)).toEqual([B, undefined]);
    const cleared = clearSmartPlayHistory(reloaded);
    expect(cleared[smartTrackKey(A, owned.id)]).toEqual({ firstSeen: NOW });
    expect(previewSmartPlaylist(library, ['unplayed'], cleared, NOW)).toHaveLength(4);
  });

  it('persists and removes rule definitions independently, rejecting invalid or duplicate definitions', () => {
    expect(saveSmartPlaylists([{ id: 'rule-1', name: ' Recent locals ', rules: ['local', 'recent'] }, { id: 'rule-1', name: 'Duplicate', rules: ['liked'] }])).toEqual([
      { id: 'rule-1', name: 'Recent locals', rules: ['recent', 'local'] },
    ]);
    expect(readSmartPlaylists()[0].rules).toEqual(['recent', 'local']);
    expect(saveSmartPlaylists([])).toEqual([]);
    expect(readSmartPlaylists()).toEqual([]);
  });

  it('reports a blocked write, rather than claiming a new rule was saved', () => {
    vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => { throw new Error('Storage disabled'); } });
    expect(saveSmartPlaylists([{ id: 'rule-1', name: 'Recent', rules: ['recent'] }])).toBeNull();
  });
});
