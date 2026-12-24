/* eslint-disable lingui/no-unlocalized-strings -- non-UI checkpoint identifiers */
import React from 'react';
import { LOCAL_QUEUE_SOURCE } from '@/lib/music/queue-persistence';
import {
  audioResumeCheckpoint, audioResumeKey, clearDurableAudioResume, readDurableAudioResume,
  resumeAudioAt, saveDurableAudioResume, type AudioResume,
} from '@/lib/music/playback-resume';

type ActiveAudio = { sourceId: string; trackId: string; duration: number; position: number };
const transient = (sourceId: string, trackId: string) =>
  sourceId === LOCAL_QUEUE_SOURCE && /^(?:local|folder):/.test(trackId);

/** Only call with confirmed decoder time, never restored/loading time or radio. */
export function useMusicTrackResume(remember: boolean, active: ActiveAudio | null, folderHandle?: object | null) {
  const local = React.useRef(new Map<string, AudioResume>());
  const last = React.useRef<ActiveAudio | null>(null);
  const scope = React.useRef(folderHandle);
  React.useEffect(() => {
    if (scope.current === folderHandle) return;
    scope.current = folderHandle;
    for (const id of local.current.keys()) {
      if (id.startsWith('folder:')) local.current.delete(id);
    }
    if (last.current?.trackId.startsWith('folder:')) last.current = null;
  }, [folderHandle]);
  React.useEffect(() => {
    if (!remember) clearDurableAudioResume();
    last.current = null;
  }, [remember]);
  const { sourceId, trackId, duration, position } = active ?? {};
  React.useEffect(() => {
    if (!sourceId || !trackId || !duration || position === undefined) return;
    const preferred = audioResumeCheckpoint(position, duration);
    const previous = last.current;
    if (previous?.sourceId === sourceId && previous.trackId === trackId &&
      Math.floor(previous.position / 10) === Math.floor(position / 10) && previous.duration === duration) return;
    last.current = { sourceId, trackId, position, duration };
    if (transient(sourceId, trackId)) {
      local.current.delete(trackId);
      if (preferred) local.current.set(trackId, preferred);
      if (local.current.size > 128) {
        const oldest = local.current.keys().next().value;
        if (oldest) local.current.delete(oldest);
      }
    } else {
      const key = remember ? audioResumeKey(sourceId, trackId) : undefined;
      if (key) saveDurableAudioResume(key, preferred);
    }
  }, [remember, sourceId, trackId, duration, position]);

  return {
    positionFor(sourceId: string, trackId: string, knownDuration?: number) {
      if (transient(sourceId, trackId)) return resumeAudioAt(local.current.get(trackId), knownDuration);
      const key = remember ? audioResumeKey(sourceId, trackId) : undefined;
      return key ? resumeAudioAt(readDurableAudioResume(key), knownDuration) : 0;
    },
    finish(sourceId: string, trackId: string) {
      if (transient(sourceId, trackId)) local.current.delete(trackId);
      const key = remember ? audioResumeKey(sourceId, trackId) : undefined;
      if (key) saveDurableAudioResume(key, undefined);
    },
  };
}
