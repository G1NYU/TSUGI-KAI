import { pocketVoice } from './reader-pocket-voice';

export const READER_AUDIO_KEY = 'tsugi-reader-desk-audio-v1';
const NARRATION_FOLLOW_KEY = 'tsugi-reader-narration-follow-v1';
const NARRATION_VOLUME_KEY = 'tsugi-reader-narration-volume-v1';
const EDITION_KEY = 'tsugi-reader-desk-edition-audio-v1';
const MAX_EDITIONS = 250;
const MAX_STORAGE = 160_000;

export type ReaderAudioPreferences = { voice: string; rate: number; pitch: number };
export const DEFAULT_READER_AUDIO: ReaderAudioPreferences = { voice: '', rate: 1, pitch: 1 };
export type ReaderAudioSettings = {
  defaults: ReaderAudioPreferences;
  editions: Map<string, Partial<ReaderAudioPreferences>>;
};

type ReadStorage = Pick<Storage, 'getItem'>;
type WriteStorage = Pick<Storage, 'setItem'>;
export function readNarrationFollow(storage: ReadStorage | undefined) {
  try { return storage?.getItem(NARRATION_FOLLOW_KEY) !== 'false'; } catch { return true; }
}
export function saveNarrationFollow(storage: WriteStorage, enabled: boolean) {
  storage.setItem(NARRATION_FOLLOW_KEY, String(enabled));
}

export const narrationVolume = (level: number) => Number.isFinite(level) ? Math.min(1, Math.max(0, level)) : 1;
export function readNarrationVolume(storage: ReadStorage | undefined) {
  try {
    const raw = storage?.getItem(NARRATION_VOLUME_KEY);
    return raw?.trim() ? narrationVolume(Number(raw)) : 1;
  } catch { return 1; }
}
export function saveNarrationVolume(storage: WriteStorage, level: number) {
  storage.setItem(NARRATION_VOLUME_KEY, String(narrationVolume(level)));
}

const validEdition = (x: unknown): x is string => typeof x === 'string' && /^[a-f0-9]{64}$/.test(x);
const fields = ['voice', 'rate', 'pitch'] as const;
const bounded = (x: unknown, min: number, max: number) => typeof x === 'number' && Number.isFinite(x) ? Math.min(max, Math.max(min, x)) : 1;

function normalize(value: unknown): ReaderAudioPreferences {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { ...DEFAULT_READER_AUDIO };
  const { voice, rate, pitch } = value as Record<string, unknown>;
  return {
    voice: typeof voice === 'string' && pocketVoice(voice) ? voice : '',
    rate: bounded(rate, .6, 2),
    pitch: bounded(pitch, .7, 1.3),
  };
}

export function readReaderAudio(storage: ReadStorage | undefined): ReaderAudioSettings {
  let defaults = { ...DEFAULT_READER_AUDIO };
  const editions: ReaderAudioSettings['editions'] = new Map();
  try { defaults = normalize(JSON.parse(storage?.getItem(READER_AUDIO_KEY) ?? 'null')); } catch { /* Optional preferences. */ }
  try {
    const raw = storage?.getItem(EDITION_KEY);
    if (!raw || raw.length > MAX_STORAGE) return { defaults, editions };
    const rows: unknown = JSON.parse(raw);
    if (!Array.isArray(rows) || rows.length > MAX_EDITIONS) return { defaults, editions };
    for (const row of rows) {
      if (!Array.isArray(row) || row.length !== 2 || !validEdition(row[0]) || !row[1] || typeof row[1] !== 'object' || Array.isArray(row[1]) || editions.has(row[0])) continue;
      const valid = normalize(row[1]);
      const patch = Object.fromEntries(fields.filter(key => Object.hasOwn(row[1], key) && valid[key] === row[1][key]).map(key => [key, valid[key]]));
      if (Object.keys(patch).length) editions.set(row[0], patch);
    }
  } catch { /* A bad edition record never blocks reading. */ }
  return { defaults, editions };
}

export function effectiveReaderAudio(settings: ReaderAudioSettings, edition?: string): ReaderAudioPreferences {
  return { ...settings.defaults, ...(edition ? settings.editions.get(edition) : undefined) };
}

export function changeReaderAudio(settings: ReaderAudioSettings, patch: Partial<ReaderAudioPreferences>, edition?: string): ReaderAudioSettings {
  if (!validEdition(edition)) return { ...settings, defaults: normalize({ ...settings.defaults, ...patch }) };
  const selected = normalize({ ...effectiveReaderAudio(settings, edition), ...patch });
  const override = Object.fromEntries(fields.filter(key => selected[key] !== settings.defaults[key]).map(key => [key, selected[key]]));
  const editions = new Map(settings.editions);
  if (Object.keys(override).length) {
    editions.delete(edition);
    editions.set(edition, override);
    if (editions.size > MAX_EDITIONS) editions.delete(editions.keys().next().value!);
  } else editions.delete(edition);
  return { ...settings, editions };
}

export function resetReaderEditionAudio(settings: ReaderAudioSettings, edition: string): ReaderAudioSettings {
  const editions = new Map(settings.editions);
  editions.delete(edition);
  return { ...settings, editions };
}

export function persistReaderAudio(storage: WriteStorage, settings: ReaderAudioSettings, edition?: string) {
  if (validEdition(edition)) {
    const encoded = JSON.stringify([...settings.editions]);
    if (encoded.length > MAX_STORAGE) throw Error('reader-audio-settings-limit');
    storage.setItem(EDITION_KEY, encoded);
  } else storage.setItem(READER_AUDIO_KEY, JSON.stringify(settings.defaults));
}

export function splitReaderSpeech(text: string, limit = 440) {
  let remainder = text.trim().slice(0, 24_000);
  const parts: string[] = [];
  while (remainder.length > limit) {
    const head = remainder.slice(0, limit + 1);
    const boundary = limit < 440 ? Array.from(head.matchAll(/[.!?…][”'"]?\s/gu)).at(-1) : undefined;
    const sentence = boundary ? boundary.index + boundary[0].length - 1 : 0;
    const space = head.search(/\s\S*$/u);
    let at = sentence >= limit / 3 ? sentence : space >= Math.min(100, limit / 3) ? space : limit;
    // Avoid splitting a supplementary-plane character across utterances.
    if (/[\uD800-\uDBFF]/.test(remainder[at - 1])) at--;
    parts.push(remainder.slice(0, at));
    remainder = remainder.slice(at).trimStart();
  }
  if (remainder) parts.push(remainder);
  return parts;
}


export type AudiblePassage = { index: number; offset: number };

export function* readerSpeechParts(paragraphs: readonly string[], start: number, end: number, startOffset = 0) {
  for (let index = start; index < end; index++) {
    const source = paragraphs[index] ?? '';
    let cursor = index === start ? Math.max(0, Math.min(source.length, Math.floor(startOffset))) : 0;
    // Providers address UTF-16 offsets; never start on a low surrogate.
    if (cursor > 0 && /[\uDC00-\uDFFF]/u.test(source[cursor] ?? '')) cursor--;
    for (const text of splitReaderSpeech(source.slice(cursor), 320)) {
      // Preserve source offsets across trimmed whitespace and repeated words.
      const offset = source.indexOf(text, cursor);
      cursor = offset + text.length;
      // Source scene markers (e.g. ❖ ❖ ❖, — or ...) can make Pocket
      // invent audible syllables or bursts. Skip only parts with no words or
      // numbers, keeping punctuation attached to real dialogue for prosody.
      if (/[\p{L}\p{N}]/u.test(text)) yield { index, offset, text };
    }
  }
}
