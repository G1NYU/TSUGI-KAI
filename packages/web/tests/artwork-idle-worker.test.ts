import { describe, expect, it } from 'vitest';
import { idleArtworkWorker } from '../src/lib/artwork/idle-worker';

describe('public artwork blob URL dispatch', () => {
  const idle = { busy: 0, slow: 0 };
  const decoding = { busy: 1, slow: 0 };
  const released = { busy: 0, slow: 1 };

  it('uses an available, truly idle worker', () => {
    expect(idleArtworkWorker([decoding, released, idle], false)).toBe(idle);
  });

  it('falls back to the existing main-thread address when all workers have work', () => {
    expect(idleArtworkWorker([decoding, released], false)).toBeUndefined();
    expect(idleArtworkWorker([], false)).toBeUndefined();
  });

  it('does not queue behind a wash in the first worker', () => {
    const other = { busy: 0, slow: 0 };
    expect(idleArtworkWorker([idle, other], true)).toBe(other);
    expect(idleArtworkWorker([idle, released], true)).toBeUndefined();
    expect(idleArtworkWorker([idle], false)).toBe(idle);
  });
});
