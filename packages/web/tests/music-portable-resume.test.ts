import { afterEach, describe, expect, it, vi } from 'vitest';
import { importMusicPlaylists, exportMusicPlaylist } from '../src/lib/music/library';
import { exportRelativePlaylist } from '../src/lib/music/relative-playlist';
import type { FolderAudio } from '../src/lib/music/remembered-folder';
import { LOCAL_QUEUE_SOURCE } from '../src/lib/music/queue-persistence';
import {
  audioResumeCheckpoint, audioResumeKey, resumeAudioAt,
  readDurableAudioResume, saveDurableAudioResume, clearDurableAudioResume,
} from '../src/lib/music/playback-resume';

const folderEntry = (path: string): FolderAudio => {
  const name = path.split('/').at(-1)!;
  return { path, id: 'folder:' + path, file: { kind: 'file', name, getFile: async () => new File([],name) } };
};
const folder = ['Podcasts/Épisode 1.mp3', 'DJ Sets/live.flac', 'Elsewhere/live.flac', 'Podcasts/#2.opus'].map(folderEntry);

describe('portable local M3U playlists', () => {
  it('resolves exact paths below the selected folder, stays ordered, and skips unsafe entries', () => {
    const { playlists: [list], skipped, relative } = importMusicPlaylists('Night.m3u',
      '#EXTM3U\r\n.\\DJ Sets\\live.flac\r\nPodcasts/Épisode 1.mp3\r\nPodcasts/#2.opus\r\nDJ Sets/live.flac\r\n../Elsewhere/live.flac\r\nC:\\DJ Sets\\live.flac\r\nhttps://private.example/secret.opus\r\n//Server/DJ Sets/live.flac\r\n', 'Local file', folder);
    expect(relative).toBe(true);
    expect(skipped).toBe(4);
    expect(list.tracks.map(track => track.id)).toEqual([folder[1].id, folder[0].id, folder[3].id, folder[1].id]);
    const exported = exportRelativePlaylist([...list.tracks,{ id:'https://remote/path', title:'private',artist:'remote' }], folder);
    expect(exported.count).toBe(4);
    expect(exported.skipped).toBe(1);
    expect(exported.text).not.toMatch(/https:|Secret|folder:|C:/i);
    expect(exported.text).toContain('./Podcasts/#2.opus');
    const privateCover = { ...list.tracks[0], artworkURL:'https://example.test/cover.png' };
    const customCover = { ...list, tracks:[privateCover,...list.tracks.slice(1)], coverTrack:{id:privateCover.id} };
    expect(exportMusicPlaylist(customCover)).not.toContain('folder:');
    expect(importMusicPlaylists('Night.m3u8', exported.text, 'Local file', folder).playlists[0].tracks).toEqual(list.tracks);
  });
  it('does not turn unresolved local paths into streaming searches; preserves metadata-only mode by choice', () => {
    const payload = '#EXTM3U\n#EXTINF:90,Artist - Safe title\nmissing.mp3\n';
    expect(() => importMusicPlaylists('List.m3u8', payload, 'Local file', folder)).toThrow('No playlist files matched');
    expect(importMusicPlaylists('List.m3u8', payload).playlists[0].tracks[0].title).toBe('Safe title');
  });
});

describe('long-audio resume memory', () => {
  afterEach(() => vi.unstubAllGlobals());
  const source = '958ac1a0-f2ab-4e8d-a3a1-a51eefa10005';
  it('only resumes plausible decoder times for long recordings, rejecting stale edits and bounds', () => {
    expect(audioResumeCheckpoint(42, 180)).toBeUndefined();
    expect(audioResumeCheckpoint(20, 3600)).toBeUndefined();
    expect(audioResumeCheckpoint(3580, 3600)).toBeUndefined();
    expect(audioResumeCheckpoint(Infinity, 3600)).toBeUndefined();
    expect(resumeAudioAt(audioResumeCheckpoint(524.5, 3600), 3601)).toBe(524);
    expect(resumeAudioAt(audioResumeCheckpoint(524.5, 3600), 3640)).toBe(0);
    expect(resumeAudioAt({ position: '400', duration: 3600 })).toBe(0);
  });
  it('isolates recordings by provider, persists no paths, and permits clearing completion/privacy', () => {
    const data = new Map<string,string>();
    vi.stubGlobal('localStorage', {
      getItem: (key:string) => data.get(key) ?? null,
      setItem: (key:string,value:string) => data.set(key,value),
      removeItem: (key:string) => data.delete(key),
    });
    const durable = audioResumeKey(source, 'podcast:234')!;
    const vault = audioResumeKey(LOCAL_QUEUE_SOURCE, 'vault-audio:' + 'a'.repeat(64))!;
    expect(audioResumeKey(source,'https://provider/token')).toBeUndefined();
    expect(audioResumeKey(LOCAL_QUEUE_SOURCE,'folder:Personal/test.mp3')).toBeUndefined();
    expect(audioResumeKey('not-a-source','test')).toBeUndefined();
    saveDurableAudioResume(durable, audioResumeCheckpoint(422, 2400));
    saveDurableAudioResume(vault, audioResumeCheckpoint(601, 2400));
    expect(resumeAudioAt(readDurableAudioResume(durable))).toBe(422);
    expect(resumeAudioAt(readDurableAudioResume(vault))).toBe(601);
    saveDurableAudioResume(durable, undefined);
    expect(resumeAudioAt(readDurableAudioResume(durable))).toBe(0);
    clearDurableAudioResume();
    expect(data.size).toBe(0);
  });
});
