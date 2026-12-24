import { describe, expect, it } from 'vitest';
import { NovelRequestQueue } from '../src/app/read/lnreader-queue';

describe('the single LNReader native lease', () => {
  it('runs chapter requests before queued covers while never overlapping active leases', async () => {
    const queue = new NovelRequestQueue();
    const seen: string[] = [];
    let release!: () => void;
    const pending = new Promise<void>(resolve => { release = resolve; });
    const first = queue.run(async () => { seen.push('cover start'); await pending; seen.push('cover done'); }, true);
    const second = queue.run(async () => { seen.push('cover two'); }, true);
    const third = queue.run(async () => { seen.push('cover three'); }, true);
    const chapter = queue.run(async () => { seen.push('chapter'); return 42; });
    expect(seen).toEqual(['cover start']);
    release();
    expect(await chapter).toBe(42);
    await Promise.all([first,second,third]);
    expect(seen).toEqual(['cover start','cover done','chapter','cover two','cover three']);
  });
  it('continues past a cancelled or failed operation', async () => {
    const queue = new NovelRequestQueue();
    const cancelled = queue.run(async () => { throw new Error('cancelled'); });
    const chapter = queue.run(async () => 'readable');
    await expect(cancelled).rejects.toThrow('cancelled');
    await expect(chapter).resolves.toBe('readable');
  });
});
