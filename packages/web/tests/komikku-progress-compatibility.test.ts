import { describe, expect, it } from 'vitest';
import { parseMihonBackup, prepareMihonProgress } from '../src/lib/backup/mihon';
import { planMangaRestore, type LocalManga } from '../src/lib/backup/manga';
import { bytes, integer, message, string } from './mihon-fixture.mjs';

// Synthetic raw protobuf, based on the published stock Komikku v1.14.2
// Backup{,Manga,Chapter,History} models. This exercises the wire values and
// existing local projection, not Android or an active sync connection.
const source = '9007199254740993';
const mangaUrl = '/manga/fixture';
const chapterUrl = '/manga/fixture/chapter-1';
const note = 'offline fixture private note not for import';
const seenAt = 1_798_000_000_000n;

function stockSnapshot(sourceId = source, page = 7) {
  const chapter = bytes(string(1, chapterUrl), string(2, 'Chapter 1'), integer(6, page),
    integer(11, seenAt), integer(12, 12), string(13, JSON.stringify({ fixture: note })));
  const history = bytes(string(1, chapterUrl), integer(2, seenAt), integer(3, 5_000));
  const manga = bytes(integer(1, sourceId), string(2, mangaUrl), string(3, 'Komikku fixture'),
    message(16, chapter), message(104, history), integer(106, seenAt), integer(109, 12), string(110, note));
  return bytes(message(1, manga), message(101, bytes(string(1, 'Exact-language source'), integer(2, sourceId))));
}

async function localManga() {
  const parsed = await parseMihonBackup(stockSnapshot());
  const [manga] = parsed.backup.manga;
  const [chapter] = manga.chapters;
  const local: LocalManga[] = [{ ...manga, id: 100, chapters: [{ ...chapter, id: 200, lastPageRead: 2, pageCount: 20, lastReadAt: '1797999999' }] }];
  return { parsed, local };
}

describe('Komikku v1.14.2 published progress wire boundary', () => {
  it('retains the exact signed-integer source and saved page while dropping fork notes and memos', async () => {
    const { parsed, local } = await localManga();
    expect(parsed.compression).toBe('none');
    expect(parsed.backup.manga[0].sourceId).toBe(source);
    expect(parsed.backup.manga[0].chapters[0]).toMatchObject({ lastPageRead: 7, lastReadAt: '1798000000', pageCount: 0 });
    expect(JSON.stringify(parsed)).not.toContain(note);
    expect(prepareMihonProgress(parsed, local).pages).toMatchObject({ requested: 1, eligible: 0, disabled: 1 });
    const reviewed = prepareMihonProgress(parsed, local, true);
    expect(reviewed.pages).toMatchObject({ requested: 1, eligible: 1 });
    expect(planMangaRestore(reviewed.backup, local).changes[0].changes[0]).toMatchObject({ page: 7, expectedPageCount: 20, expectedLastPage: 2 });
  });

  it('does not replace newer or unknown-dimension progress', async () => {
    const { parsed, local } = await localManga();
    const [chapter] = local[0].chapters;
    chapter.lastReadAt = '1798000001';
    chapter.lastPageRead = 4;
    expect(prepareMihonProgress(parsed, local, true).pages).toMatchObject({ eligible: 0, newerOrComplete: 1 });
    chapter.lastReadAt = '0';
    chapter.pageCount = 0;
    expect(prepareMihonProgress(parsed, local, true).pages).toMatchObject({ eligible: 0, unavailableOrOutOfRange: 1 });
    expect(chapter.lastPageRead).toBe(4);
  });

  it('does not bind the same title and URL from a differently identified extension', async () => {
    const { local } = await localManga();
    const parsed = await parseMihonBackup(stockSnapshot('9007199254740992'));
    const projected = prepareMihonProgress(parsed, local, true);
    expect(projected.pages.eligible).toBe(0);
    expect(planMangaRestore(projected.backup, local).changes).toHaveLength(0);
  });
});
