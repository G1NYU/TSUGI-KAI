import { beforeEach, describe, expect, it, vi } from 'vitest';
import { listBooks } from '../src/app/read/book-library';
import { readRequest, supportsReading } from '../src/lib/hosts/shell/reading';
import { remembersMusicSources } from '../src/lib/music/connections';
import { readRecentPlays, type RecentMusicPlay } from '../src/lib/music/history';
import { loadMangaDexDiscussion, loadReadJournal, readListenJournal } from '../src/lib/hosts/shell/taste-journal-media';

vi.mock('../src/app/read/book-library', () => ({ listBooks: vi.fn() }));
vi.mock('../src/lib/hosts/shell/reading', () => ({ readRequest: vi.fn(), supportsReading: vi.fn() }));
vi.mock('../src/lib/music/connections', () => ({ remembersMusicSources: vi.fn() }));
vi.mock('../src/lib/music/history', () => ({ readRecentPlays: vi.fn() }));

const now = 1760000000000;
const track: RecentMusicPlay = {
  sourceId: 'private-addon', playedAt: now,
  track: { id: 'hidden-recording-id', title: 'Shoreline', artist: 'Origami', artworkURL: 'https://private.example/artwork', duration: 123 },
};
const book = { id: 'hidden-book-id', name: 'private.pdf', title: 'Original PDF', format: 'pdf' as const, size: 125, addedAt: now - 1 };

beforeEach(() => vi.resetAllMocks());

describe('Device-local journal projection', () => {
  it('does not open saved plays when music memory is disabled', () => {
    vi.mocked(remembersMusicSources).mockReturnValue(false);
    expect(readListenJournal()).toEqual({ status: 'disabled', rows: [] });
    expect(readRecentPlays).not.toHaveBeenCalled();
  });

  it('projects only labels and actual retained play dates, leaving older undated entries undated', () => {
    vi.mocked(remembersMusicSources).mockReturnValue(true);
    vi.mocked(readRecentPlays).mockReturnValue([{ ...track, playedAt: undefined }, track]);
    expect(readListenJournal()).toEqual({ status: 'ready', rows: [
      { kind: 'music', title: 'Shoreline', subtitle: 'Origami', at: now },
      { kind: 'music', title: 'Shoreline', subtitle: 'Origami', at: null },
    ] });
  });

  it('includes finished books and chapters with known reading dates, not imports or absent dates', async () => {
    vi.mocked(listBooks).mockResolvedValue([{ ...book, position: 5, fraction: 1, lastReadAt: now }, book]);
    vi.mocked(supportsReading).mockReturnValue(true);
    vi.mocked(readRequest).mockResolvedValue({ nodes: [
      { id: 1, name: 'Chapter 4', isRead: true, lastReadAt: '1760000000', manga: { id: 1, title: 'Paper Tigers', url: 'https://private.example' } },
      { id: 2, name: 'Unmarked', lastReadAt: '0', manga: { id: 1, title: 'Paper Tigers' } },
      null,
    ] });
    expect(await loadReadJournal('books')).toEqual({ status: 'ready', rows: [{ kind: 'book', title: 'Original PDF', subtitle: '', at: now }] });
    expect(await loadReadJournal('manga')).toEqual({ status: 'ready', rows: [{ kind: 'manga', title: 'Paper Tigers', subtitle: 'Chapter 4', at: now }] });
  });

  it('keeps unavailable readers, errors and genuine empty records distinct', async () => {
    vi.mocked(supportsReading).mockReturnValue(false);
    vi.mocked(listBooks).mockResolvedValue([]);
    expect(await loadReadJournal('manga')).toEqual({ status: 'unavailable', rows: [] });
    expect(readRequest).not.toHaveBeenCalled();
    expect(await loadReadJournal('books')).toEqual({ status: 'ready', rows: [] });
    vi.mocked(supportsReading).mockReturnValue(true);
    vi.mocked(readRequest).mockRejectedValue(new Error('engine unavailable'));
    expect(await loadReadJournal('manga')).toEqual({ status: 'unavailable', rows: [] });
  });
});


describe('MangaDex chapter discussion', () => {
  const valid = '12345678-1234-4234-8234-123456789012';

  it('only carries an exact public chapter identity after reading is complete', async () => {
    vi.mocked(supportsReading).mockReturnValue(true);
    const base = { name: 'Chapter 4', lastReadAt: now, manga: { title: 'Paper Tigers' } };
    const exact = 'https://mangadex.org/chapter/' + valid;
    vi.mocked(readRequest).mockResolvedValue({ nodes: [
      { ...base, isRead: true, mangaDexChapterId: valid },
      { ...base, isRead: false, mangaDexChapterId: valid },
      { ...base, isRead: true, realUrl: exact + '?private=1' },
      { ...base, isRead: true, realUrl: 'https://elsewhere.test/chapter/' + valid },
    ] });
    const data = await loadReadJournal('manga');
    expect(data.rows.map(row => row.mangaDexChapterId)).toEqual([valid, undefined, undefined, undefined]);
  });

  it('reads link metadata without credentials, rejects invalid replies and distinguishes no thread', async () => {
    const fetch = vi.fn();
    vi.stubGlobal('fetch', fetch);
    try {
      const read = () => loadMangaDexDiscussion(valid, new AbortController().signal);
      const envelope = (comments: unknown) => Response.json({ result: 'ok', statistics: { [valid]: {comments} } });
      await expect(loadMangaDexDiscussion('../invalid', new AbortController().signal)).rejects.toThrow();
      expect(fetch).not.toHaveBeenCalled();
      fetch.mockResolvedValueOnce(envelope({threadId: 42, repliesCount: 6, url: 'https://elsewhere.test'}));
      await expect(read()).resolves.toEqual({url: 'https://forums.mangadex.org/threads/42', replies: 6});
      expect(fetch).toHaveBeenLastCalledWith('https://api.mangadex.org/statistics/chapter/' + valid,
        expect.objectContaining({credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error'}));
      fetch.mockResolvedValueOnce(envelope(null));
      await expect(read()).resolves.toBeNull();
      fetch.mockResolvedValueOnce(envelope({threadId: '44', repliesCount: 6}));
      await expect(read()).rejects.toThrow();
    } finally { vi.unstubAllGlobals(); }
  });
});
