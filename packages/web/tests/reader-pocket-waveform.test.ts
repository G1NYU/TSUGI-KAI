import { describe, expect, it } from 'vitest';
import { preparePocketWaveform } from '../src/app/read/reader-pocket-waveform';

const START = 460;
const END = 9_460;
function voiceWithHardReset() {
  // Real Pocket clips can jump into an exact-zero tail within the trim pad,
  // not at the buffer edge. Two nonzero floors also exercise the sharp onset.
  const pcm = new Float32Array(10_800);
  for (let i = START; i < END; i++) {
    pcm[i] = .06 + .02 * Math.sin((i - START) * Math.PI / 96);
  }
  return pcm;
}
function peakStep(samples: Float32Array, start: number, end: number) {
  let peak = 0;
  for (let i = Math.max(1, start); i < Math.min(samples.length, end); i++) {
    peak = Math.max(peak, Math.abs(samples[i] - samples[i - 1]));
  }
  return peak;
}

describe('Pocket narration waveform at a passage boundary', () => {
  it('removes discontinuities inside existing padding without changing duration or inner speech', () => {
    const raw = voiceWithHardReset();
    const before = raw.slice();
    const prepared = preparePocketWaveform(raw, 1);
    expect(prepared.length).toBe(END + 480);
    expect(prepared[5000]).toBe(before[5000]);
    expect(peakStep(before, START - 1, START + 2)).toBeGreaterThan(.05);
    expect(peakStep(before, END - 1, END + 2)).toBeGreaterThan(.04);
    expect(peakStep(prepared, START - 1, START + 144)).toBeLessThan(.002);
    expect(peakStep(prepared, END - 144, END + 2)).toBeLessThan(.002);
    expect(prepared[START]).toBe(0);
    expect(prepared[END - 1]).toBe(0);
    expect(prepared.at(-1)).toBe(0);
  });

  for (const speed of [.6, 1.25, 2]) {
    it(`keeps the approved reading duration and avoids hard join steps at ${speed}x`, () => {
      const prepared = preparePocketWaveform(voiceWithHardReset(), speed);
      expect(prepared.length).toBe(Math.round((END + 480) / speed));
      expect(prepared[0]).toBe(0);
      expect(prepared.at(-1)).toBe(0);
      expect(peakStep(prepared, 1, prepared.length)).toBeLessThan(.006);
      expect(prepared[Math.floor(prepared.length / 2)]).toBeGreaterThan(.03);
    });
  }

  it('discards isolated leading and trailing pops without consuming quiet consonants', () => {
    const raw = new Float32Array(20_000);
    raw[900] = -.12;
    raw[18_000] = .11;
    for (let i = 4500; i < 13_400; i++) raw[i] = .05 * Math.sin(i * Math.PI / 93);
    for (let i = 13_400; i < 13_550; i++) raw[i] = .005 * Math.sin(i * Math.PI / 28);
    const prepared = preparePocketWaveform(raw, 1);
    expect(prepared.length).toBeLessThan(12_000);
    expect(peakStep(prepared, 1, prepared.length)).toBeLessThan(.005);
    expect(Math.max(...prepared)).toBeGreaterThan(.04);
  });

  it('does not turn a silent or minimal render into an audible clip', () => {
    expect(preparePocketWaveform(new Float32Array(400).fill(.0002), 1)).toHaveLength(0);
    expect(preparePocketWaveform(Float32Array.of(.1), 1.25)).toEqual(Float32Array.of(0));
  });
});
