import { describe, expect, it, vi } from 'vitest';
import { runChapterDownloadBatch, type ChapterDownloadItem, type ChapterDownloadProgress } from '../src/app/read/chapter-download-batch';

const chapter = (key: string) => ({ key, chapter: { name: 'Same chapter label' } });

describe('chapter download batches', () => {
  it('deduplicates exact identities, keeps order, and continues after one chapter fails', async () => {
    const report = vi.fn<(progress: ChapterDownloadProgress<{name:string}>) => void>();
    let active = 0;
    const save = vi.fn(async (item: ChapterDownloadItem<{name:string}>) => {
      expect(++active).toBe(1);
      await Promise.resolve();
      active--;
      if (item.key === 'b') throw Error('failed');
      return item.key === 'c' ? 'skipped' as const : 'saved' as const;
    });
    const result = await runChapterDownloadBatch(['a','b','a','c','d'].map(chapter), {
      signal: new AbortController().signal, save, report, stopOnFailure: () => false,
    });
    expect(save.mock.calls.map(([item]) => item.key)).toEqual(['a','b','c','d']);
    expect(report.mock.calls.map(([event]) => [event.current?.key,event.remaining])).toEqual([['a',4],['b',3],['c',2],['d',1]]);
    expect(result).toMatchObject({total:4,saved:['a','d'],skipped:['c'],failed:[{item:chapter('b')}],current:null,remaining:0,stopped:false});
  });

  it('honors source-wide failures without repeatedly contacting the source', async () => {
    const error = Error('lnreader-site-rate-limited');
    const save = vi.fn(async () => { throw error; });
    const result = await runChapterDownloadBatch(['a','b','c'].map(chapter), {
      signal: new AbortController().signal, save, report: () => undefined, stopOnFailure: reason => reason === error,
    });
    expect(save).toHaveBeenCalledTimes(1);
    expect(result).toMatchObject({saved:[],failed:[{item:chapter('a'),reason:error}],current:null,remaining:2,stopped:true});
  });

  it('does not count a cancelled in-flight read as a failed chapter or start the next one', async () => {
    const controller = new AbortController();
    const save = vi.fn(async (item: ChapterDownloadItem<{name:string}>) => {
      if (item.key === 'b') { controller.abort(); controller.signal.throwIfAborted(); }
      return 'saved' as const;
    });
    const result = await runChapterDownloadBatch(['a','b','c'].map(chapter), {
      signal: controller.signal, save, report: () => undefined, stopOnFailure: () => false,
    });
    expect(save.mock.calls.map(([item])=>item.key)).toEqual(['a','b']);
    expect(result).toMatchObject({saved:['a'],failed:[],current:null,remaining:2,stopped:true});
  });
});
