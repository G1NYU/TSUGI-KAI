import { describe, expect, it } from 'vitest';
import { stretchPocketVoice } from '../src/app/read/reader-pocket-speed';

describe('Pocket voice rate', () => {
  const sine = Float32Array.from({ length: 24000 }, (_, i) => Math.sin(2 * Math.PI * 200 * i / 24000));
  it('passes the approved 1× audio through unchanged', () => {
    expect(stretchPocketVoice(sine, 1)).toBe(sine);
  });
  for (const rate of [.6, 1.2, 2]) it(`changes duration at ${rate}× without doubling the pitch`, () => {
    const pcm = stretchPocketVoice(sine, rate);
    expect(pcm.length).toBe(Math.round(24000 / rate));
    let crossings = 0;
    for (let i = 1; i < pcm.length; i++) if (pcm[i - 1] <= 0 && pcm[i] > 0) crossings++;
    const hz = crossings * 24000 / pcm.length;
    expect(Math.abs(hz - 200)).toBeLessThan(14);
  });
});
