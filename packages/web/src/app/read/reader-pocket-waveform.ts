import { stretchPocketVoice } from './reader-pocket-speed';

export const POCKET_SAMPLE_RATE = 24_000;
const TRIM_FLOOR = .003;
const TRIM_PAD = 480; // Keep existing 20 ms of breath/quiet at each edge.
const ONSET_FADE = 288; // 12 ms protects the first consonant.
const RELEASE_FADE = 576; // 24 ms covers Pocket's frame-ending reset.
const OUTPUT_FADE = 144;

const ENERGY_WINDOW = 240; // 10 ms at Pocket's fixed output rate.
const QUIET_POWER = .004 ** 2;
const EDGE_CONTEXT = 720; // Preserve quiet consonants near sustained speech.

function sustainedSpeech(pcm: Float32Array<ArrayBuffer>, start: number, end: number) {
  let first = -1, last = -1;
  let previousActive = false;
  for (let at = start; at < end; at += ENERGY_WINDOW) {
    const until = Math.min(end, at + ENERGY_WINDOW);
    let power = 0;
    for (let i = at; i < until; i++) power += pcm[i] ** 2;
    const active = until - at === ENERGY_WINDOW && power / ENERGY_WINDOW >= QUIET_POWER;
    if (active && previousActive) {
      if (first < 0) first = at - ENERGY_WINDOW;
      last = until;
    }
    previousActive = active;
  }
  return first < 0 ? undefined : { first, last };
}

function voicedTrim(pcm: Float32Array<ArrayBuffer>) {
  let start = 0, end = pcm.length;
  while (start < end && Math.abs(pcm[start]) < TRIM_FLOOR) start++;
  if (start === end) return pcm.subarray(0, 0);
  while (end > start + 1 && Math.abs(pcm[end - 1]) < TRIM_FLOOR) end--;
  // A single suprathreshold sample in the model's noise floor can make
  // amplitude-only trimming leave a separate click well inside the buffer.
  // Keep the original bounds around quiet speech, but reject distant noise
  // before/after sustained speech rather than treating it as a new onset.
  const speech = sustainedSpeech(pcm, start, end);
  if (speech) {
    start = Math.max(start, speech.first - EDGE_CONTEXT);
    end = Math.min(end, speech.last + EDGE_CONTEXT);
  }
  return pcm.subarray(Math.max(0, start - TRIM_PAD), Math.min(pcm.length, end + TRIM_PAD));
}

function fade(signal: Float32Array<ArrayBuffer>, start: number, end: number, attack: number, release: number) {
  const half = Math.floor((end - start + 1) / 2);
  const a = Math.min(half, attack), r = Math.min(half, release);
  signal[start] = 0;
  signal[end] = 0;
  for (let i = 1; i < a; i++) signal[start + i] *= (1 - Math.cos(Math.PI * i / a)) / 2;
  for (let i = 1; i < r; i++) signal[end - i] *= (1 - Math.cos(Math.PI * i / r)) / 2;
  return signal;
}

export function preparePocketWaveform(raw: Float32Array<ArrayBuffer>, speed: number) {
  const pcm = voicedTrim(raw);
  if (!pcm.length) return pcm;
  // Pocket can pad its last frame with exact zeros while the last meaningful
  // sample is still audible. The 20 ms trim padding can put that hard step
  // *inside* the clip, where fading only the AudioBuffer edges misses it.
  // Leave the padding and schedule untouched; taper at the actual signal edges.
  let start = 0, end = pcm.length - 1;
  while (pcm[start] === 0 && start < end) start++;
  while (pcm[end] === 0 && end > start) end--;
  fade(pcm, start, end, ONSET_FADE, RELEASE_FADE);
  const output = stretchPocketVoice(pcm, speed);
  // Overlap/add can reseed an unrelated image of the right edge at non-unit
  // speeds. Finish the new container edge without retiming any scheduled audio.
  return output === pcm ? output : fade(output, 0, output.length - 1, OUTPUT_FADE, OUTPUT_FADE);
}
