export type ChapterDownloadItem<T> = { key: string; chapter: T };
export type ChapterDownloadProgress<T> = {
  total: number;
  saved: readonly string[];
  skipped: readonly string[];
  failed: readonly { item: ChapterDownloadItem<T>; reason: unknown }[];
  current: ChapterDownloadItem<T> | null;
  remaining: number;
  stopped: boolean;
};

/** Source adapters do the actual work. Keep one chapter in flight per source
 * batch, and leave anything not attempted available for an explicit retry. */
export async function runChapterDownloadBatch<T>(items: readonly ChapterDownloadItem<T>[], {
  signal, save, report, stopOnFailure,
}: {
  signal: AbortSignal;
  save: (item: ChapterDownloadItem<T>) => Promise<'saved' | 'skipped'>;
  report: (progress: ChapterDownloadProgress<T>) => void;
  stopOnFailure: (reason: unknown) => boolean;
}): Promise<ChapterDownloadProgress<T>> {
  const distinct = new Map<string, ChapterDownloadItem<T>>();
  for (const item of items) if (!distinct.has(item.key)) distinct.set(item.key, item);
  const total = distinct.size;
  const saved: string[] = [], skipped: string[] = [];
  const failed: { item: ChapterDownloadItem<T>; reason: unknown }[] = [];
  const snapshot = (current: ChapterDownloadItem<T> | null, stopped = false): ChapterDownloadProgress<T> => ({
    total, saved: [...saved], skipped: [...skipped], failed: [...failed], current,
    remaining: total - saved.length - skipped.length - failed.length, stopped,
  });
  let stopped = false;
  for (const item of distinct.values()) {
    if (signal.aborted) { stopped = true; break; }
    report(snapshot(item));
    try {
      const state = await save(item);
      (state === 'saved' ? saved : skipped).push(item.key);
    } catch (reason) {
      if (signal.aborted) { stopped = true; break; }
      failed.push({ item, reason });
      if (stopOnFailure(reason)) { stopped = true; break; }
    }
  }
  return snapshot(null, stopped || signal.aborted);
}
