import { describe, expect, it, vi } from 'vitest';
import { moodMixTracks, musicSearchTerms, type MixTrack } from '../src/lib/music/mood-mix';

vi.mock('@lingui/core/macro', () => ({ t: ({ message }: { message: string }) => message }));
vi.mock('../src/lib/media-planner', () => ({ askMediaQuestion: vi.fn(), mediaPlannerPreference: vi.fn(), supportsMediaPlanner: vi.fn() }));
vi.mock('../src/lib/music/providers', () => ({ providerFor: vi.fn() }));
const row = (title: string, id = title, sourceId = 'library', artist = 'Artist', isrc?: string): MixTrack => ({
  sourceId, sourceName: 'Eclipse', track: { id, title, artist, isrc },
});

describe('one-click Mood Mix', () => {
  it('only uses short, bounded and distinct catalogue terms', () => {
    expect(musicSearchTerms('1. Daft Punk TRON: Legacy\nhttps://example.test/a\nDaft punk TRON Legacy\n夜のジャズ\nextra'))
      .toEqual(['Daft Punk TRON: Legacy', '夜のジャズ']);
    expect(musicSearchTerms('Words that form a sentence.\n' + 'A'.repeat(96))).toEqual([]);
  });

  it('combines different searches without repeated recordings or covers', () => {
    const original = row('End of Line', '1', 'eclipse-1', 'Daft Punk', 'ABC123');
    const related = row('Nightcall', '4', 'eclipse-2', 'Kavinsky');
    const next = row('Outlands', '2', 'eclipse-1', 'Daft Punk');
    const duplicate = row('End of Line (Remastered)', '3', 'eclipse-2', 'Daft Punk', 'ABC123');
    const cover = row('Nightcall (Fan Cover)', '5', 'eclipse-2');
    expect(moodMixTracks([[original, next], [duplicate, related, cover]])).toEqual([original, next, related]);
    expect(moodMixTracks([[original], [related, next]], 2)).toEqual([original, related]);
  });
});
