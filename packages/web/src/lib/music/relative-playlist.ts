/* eslint-disable lingui/no-unlocalized-strings -- M3U format and path separators */
import type { SavedMusicTrack } from './library';
import type { FolderAudio } from './remembered-folder';

const AUDIO_PATH = /\.(?:mp3|m4a|flac|wav|ogg|opus|aac|webm)$/i;

function relativePath(value: string): string | undefined {
  const clean = value.trim().replaceAll('\\', '/').replace(/^\.\//, '');
  if (!clean || clean.length > 343 || /[\u0000-\u001f\u007f:?"<>|*]/.test(clean) || !AUDIO_PATH.test(clean)) return;
  if (clean.split('/').some(part => !part || part === '.' || part === '..')) return;
  return clean;
}

export function playlistFolderLookup(entries: readonly FolderAudio[]): Map<string, FolderAudio> {
  const lookup = new Map<string, FolderAudio>();
  for (const entry of entries) {
    const path = relativePath(entry.path);
    if (path) lookup.set(path, entry);
  }
  return lookup;
}

export function matchRelativePlaylistPath(lookup: ReadonlyMap<string, FolderAudio>, line: string): FolderAudio | undefined {
  const path = relativePath(line);
  return path ? lookup.get(path) : undefined;
}

function safeLabel(value: string): string {
  return /(?:https?:\/\/|(?:^|\s)(?:file|blob|data):)/i.test(value) ? ''
    : value.replace(/[\x00-\x1f\x7f]/g, ' ').trim().slice(0, 220);
}

/** Portable paths are always relative to the selected music folder. */
export function exportRelativePlaylist(tracks: readonly SavedMusicTrack[], entries: readonly FolderAudio[]) {
  const relative = new Map(Array.from(playlistFolderLookup(entries), ([path, entry]) => [entry.id, path]));
  let count = 0;
  const lines = ['#EXTM3U'];
  for (const track of tracks) {
    const path = !track.sourceId ? relative.get(track.id) : undefined;
    if (!path) continue;
    const title = safeLabel(track.title) || path.split('/').at(-1)?.replace(AUDIO_PATH, '') || '';
    const label = [safeLabel(track.artist), title].filter(Boolean).join(' - ');
    const duration = typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration >= 0
      ? Math.round(track.duration) : -1;
    lines.push('#EXTINF:' + duration + ',' + label, './' + path);
    count++;
  }
  return { text: lines.join('\n') + '\n', count, skipped: tracks.length - count };
}
