/* eslint-disable lingui/no-unlocalized-strings -- local playback schema */
import { storage, storedMap } from '../storage';
import { LOCAL_QUEUE_SOURCE } from './queue-persistence';

const KEY = 'tsugi-long-audio-resume-v1';
const LONG_AUDIO_SECONDS = 20 * 60;
const MAX_AUDIO_SECONDS = 7 * 24 * 60 * 60;
const START_BUFFER_SECONDS = 30;
const END_BUFFER_SECONDS = 30;
export type AudioResume = { position: number; duration: number };

const durable = storedMap<AudioResume>(KEY, 128);

/** Only permanent IDs. Never retain manifest/stream URLs, file paths or track metadata. */
export function audioResumeKey(sourceId: string, trackId: string): string | undefined {
  if (sourceId === LOCAL_QUEUE_SOURCE) {
    return /^vault-audio:[a-f0-9]{64}$/.test(trackId) ? sourceId + '/' + trackId : undefined;
  }
  if (/^[a-f\d-]{32,40}$/i.test(sourceId) && /^[A-Za-z0-9_.:-]{1,350}$/.test(trackId)
      && !/^(?:blob:|data:|file:|folder:|local:|m3u:|imported-track:)/i.test(trackId)) {
    return sourceId + '/' + trackId;
  }
}

export function audioResumeCheckpoint(position: number, duration: number): AudioResume | undefined {
  if (!Number.isFinite(duration) || duration < LONG_AUDIO_SECONDS || duration > MAX_AUDIO_SECONDS ||
    !Number.isFinite(position) || position < START_BUFFER_SECONDS || position > duration - END_BUFFER_SECONDS) return;
  return { position: Math.floor(position), duration: Math.floor(duration) };
}

export function resumeAudioAt(checkpoint: unknown, duration?: number): number {
  if (!checkpoint || typeof checkpoint !== 'object') return 0;
  const { position, duration: recorded } = checkpoint as AudioResume;
  if (duration && Number.isFinite(duration) && Math.abs(recorded - duration) > 15) return 0;
  return audioResumeCheckpoint(position, recorded)?.position ?? 0;
}

export function saveDurableAudioResume(key: string, checkpoint: AudioResume | undefined): void {
  if (checkpoint || durable.get(key)) durable.set(key, checkpoint);
}
export function readDurableAudioResume(key: string): AudioResume | undefined {
  return durable.get(key);
}
export function clearDurableAudioResume(): void {
  storage.remove(KEY);
}
