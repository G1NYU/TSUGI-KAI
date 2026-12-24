import { renderPocket, type PocketVoice } from './reader-pocket';
import { POCKET_SAMPLE_RATE, preparePocketWaveform } from './reader-pocket-waveform';
import { narrationVolume, type AudiblePassage } from './reader-desk-audio-model';
type SpeechPart = AudiblePassage & { text: string };

const MIN_START = 3.25; // Seconds in playback time, not seconds of input PCM.
const AHEAD_LIMIT = 12;
const LAUNCH_LEAD = .045;

type Clip = AudiblePassage & { buffer: AudioBuffer };
type Scheduled = { clip: Clip; node: AudioBufferSourceNode; at: number; end: number };

export function openPocketPlayback(volume = 1) {
  const context = new AudioContext();
  const gain = context.createGain();
  gain.gain.value = narrationVolume(volume);
  gain.connect(context.destination);
  const resumed = context.resume();
  void resumed.catch(() => undefined);
  const abort = new AbortController();
  const scheduled = new Set<Scheduled>();
  let highlight: ReturnType<typeof setTimeout> | undefined;
  let wake: (() => void) | undefined;
  let announceCurrent: (() => void) | undefined;
  let paused = false;

  function notify() { const callback = wake; wake = undefined; callback?.(); }
  const changed = () => new Promise<void>(resolve => { wake = resolve; });

  return {
    async pause() {
      if (abort.signal.aborted || paused) return;
      paused = true;
      clearTimeout(highlight);
      // Stop the audio clock rather than the sources. Their unplayed PCM,
      // offsets, and prebuffered successors remain exactly where they are.
      await context.suspend();
    },
    async resume() {
      if (abort.signal.aborted || !paused) return;
      paused = false;
      await context.resume();
      if (!paused && !abort.signal.aborted) announceCurrent?.();
    },
    setVolume(level: number) {
      if (abort.signal.aborted) return;
      const now = context.currentTime;
      gain.gain.cancelAndHoldAtTime(now);
      gain.gain.linearRampToValueAtTime(narrationVolume(level), now + .02);
    },
    stop() {
      if (abort.signal.aborted) return;
      abort.abort();
      clearTimeout(highlight);
      for (const { node } of scheduled) {
        node.onended = null;
        node.stop();
        node.disconnect();
      }
      scheduled.clear();
      gain.disconnect();
      announceCurrent = undefined;
      notify();
      void context.close().catch(() => undefined);
    },
    async play(parts: Iterable<SpeechPart>, voice: PocketVoice, rate: number, onAudible: (passage: AudiblePassage) => void, preview = false) {
      const initial: Clip[] = [];
      let initialDuration = 0;
      let end = 0;
      let index: number | undefined;
      let current: Scheduled | undefined;
      rate = Math.min(2, Math.max(.6, rate));

      function announce() {
        clearTimeout(highlight);
        if (abort.signal.aborted || paused) return;
        const now = context.currentTime;
        const row = Array.from(scheduled).find(item => item.at <= now && now < item.end);
        if (row && row !== current) { current = row; onAudible({ index: row.clip.index, offset: row.clip.offset }); }
        const next = Array.from(scheduled).find(item => item.at > now);
        if (next) highlight = setTimeout(announce, Math.max(4, (next.at - now) * 1000));
      }
      announceCurrent = announce;

      function enqueue(clip: Clip) {
        if (abort.signal.aborted) return;
        const now = context.currentTime;
        const node = context.createBufferSource();
        node.buffer = clip.buffer;
        node.connect(gain);
        const pause = index === undefined ? 0 : index === clip.index ? .045 : .13;
        // A slow native render can outlast the queued PCM. Keep the chapter and
        // pending render alive, and rebase the next clip instead of scheduling
        // into the past or dropping the rest of the text.
        const at = Math.max(end + pause, now + LAUNCH_LEAD);
        end = at + clip.buffer.duration;
        index = clip.index;
        const row = { clip, node, at, end };
        scheduled.add(row);
        node.onended = () => {
          node.disconnect();
          scheduled.delete(row);
          notify();
        };
        node.start(at);
        announce();
      }

      async function generateAndSchedule() {
        await resumed;
        const queue = parts[Symbol.iterator]();
        let item = queue.next();
        while (!item.done && !abort.signal.aborted) {
          const part = item.value;
          item = queue.next(); // Know that it's the final piece before audio starts.
          while (!abort.signal.aborted && end - context.currentTime > AHEAD_LIMIT) await changed();
          if (abort.signal.aborted) return;
          const pcm = preparePocketWaveform(await renderPocket(part.text, voice, abort.signal), rate);
          if (abort.signal.aborted) return;
          if (!pcm.length) continue;
          const buffer = context.createBuffer(1, pcm.length, POCKET_SAMPLE_RATE);
          buffer.copyToChannel(pcm, 0);
          const clip = { index: part.index, offset: part.offset, buffer };
          if (!end) {
            initial.push(clip);
            initialDuration += buffer.duration;
            if (initialDuration >= MIN_START || preview || item.done) {
              for (const queued of initial.splice(0)) enqueue(queued);
            }
          } else enqueue(clip);
        }
        if (!end) for (const queued of initial.splice(0)) enqueue(queued);
        while (!abort.signal.aborted && scheduled.size) await changed();
      }
      await generateAndSchedule();
    },
  };
}
