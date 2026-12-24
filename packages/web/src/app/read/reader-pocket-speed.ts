// Small waveform-similarity overlap/add for mono 24 kHz voice. Keep the
// approved voice's pitch instead of speeding up the AudioBuffer's sample clock.
export function stretchPocketVoice(input: Float32Array<ArrayBuffer>, speed: number): Float32Array<ArrayBuffer> {
  const HALF = 240;
  const WINDOW = 2 * HALF;
  const LOOK = 120;
  if (speed === 1 || input.length < 2 * WINDOW) return input;
  const duration = Math.max(WINDOW, Math.round(input.length / speed));
  const result = new Float32Array(duration);
  result.set(input.subarray(0, WINDOW));
  for (let dest = HALF; dest < duration; dest += HALF) {
    const expected = Math.min(input.length - WINDOW, Math.round(dest * speed));
    let best = expected;
    let score = -Infinity;
    const count = Math.min(HALF, duration - dest);
    for (let start = Math.max(0, expected - LOOK); start <= Math.min(input.length - WINDOW, expected + LOOK); start += 4) {
      let dot = 0, signal = 0, prior = 0;
      for (let j = 0; j < count; j += 4) {
        const a = result[dest + j], b = input[start + j];
        dot += a * b;
        prior += a * a;
        signal += b * b;
      }
      const aligned = dot / Math.sqrt(Math.max(1e-10, signal * prior)) - .001 * Math.abs(start - expected) / LOOK;
      if (aligned > score) { best = start; score = aligned; }
    }
    for (let j = 0; j < count; j++) {
      const weight = j / HALF;
      result[dest + j] = result[dest + j] * (1 - weight) + input[best + j] * weight;
    }
    const tail = Math.min(duration, dest + WINDOW);
    if (dest + HALF < tail) result.set(input.subarray(best + HALF, best + tail - dest), dest + HALF);
  }
  return result;
}
