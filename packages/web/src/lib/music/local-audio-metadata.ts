import { parseSyncedLyrics, type TrackLyrics } from './lyrics';
import type { MusicFileHandle } from './remembered-folder';

export type LocalAudioMetadata = {
  title?: string;
  artists: string[];
  album?: string;
  duration?: number;
  artwork?: Blob;
};
export type LocalFolderMetadata = Omit<LocalAudioMetadata, 'artwork'> & { artworkURL?: string };

const MAX_ARTWORK_BYTES = 3 * 1024 * 1024;
const MAX_LYRICS_BYTES = 64 * 1024;
const clean = (value?: string) => value?.trim().slice(0, 300) || undefined;

/** Respect explicit separators without turning AC/DC, A/B or a URL into artists. */
export function localArtistNames(values: readonly string[]): string[] {
  const names = new Map<string, string>();
  for (const raw of values) {
    for (const piece of raw.split(/;|\s+\/\s+|\0/)) {
      const name = clean(piece);
      if (name) {
        const key = name.normalize('NFKC').toLowerCase();
        if (!names.has(key)) names.set(key, name);
      }
      if (names.size >= 16) return [...names.values()];
    }
  }
  return [...names.values()];
}

const imageType = (bytes: Uint8Array): string | undefined =>
  bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff ? 'image/jpeg'
    : bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47 ? 'image/png'
      : bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46
        && bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50 ? 'image/webp' : undefined;

export async function readLocalCover(file: File): Promise<Blob | undefined> {
  if (!file.size || file.size > MAX_ARTWORK_BYTES) return;
  const bytes = await file.arrayBuffer();
  const type = imageType(new Uint8Array(bytes));
  // Detach from the live file so the cover does not keep a file-backed Blob.
  if (type) return new Blob([bytes], { type });
}

export async function readLocalAudioMetadata(file: File): Promise<LocalAudioMetadata> {
  try {
    const { parseBlob } = await import('music-metadata');
    const { common, format } = await parseBlob(file, { id3v23Separator: '' });
    const artists = localArtistNames(common.artists?.length ? common.artists : common.artist ? [common.artist] : []);
    const picture = common.picture?.find(item => item.data.length <= MAX_ARTWORK_BYTES && imageType(item.data));
    const duration = format.duration;
    return {
      title: clean(common.title), artists, album: clean(common.album),
      duration: typeof duration === 'number' && Number.isFinite(duration) && duration > 0 ? duration : undefined,
      artwork: picture ? new Blob([new Uint8Array(picture.data)], { type: imageType(picture.data) }) : undefined,
    };
  } catch {
    // A missing, unsupported or malformed tag never makes audio unplayable.
    return { artists: [] };
  }
}

export async function readLocalLyrics(handle: MusicFileHandle, identity = handle.name): Promise<TrackLyrics | null> {
  try {
    const file = await handle.getFile();
    if (!file.size || file.size > MAX_LYRICS_BYTES) return null;
    const bytes = new Uint8Array(await file.arrayBuffer());
    const encoding = bytes[0] === 0xff && bytes[1] === 0xfe ? 'utf-16le'
      : bytes[0] === 0xfe && bytes[1] === 0xff ? 'utf-16be' : 'utf-8';
    const text = new TextDecoder(encoding).decode(bytes);
    const synced = parseSyncedLyrics(text);
    const plain = synced.length ? synced.map(line => line.text) : text.split(/\r?\n/)
      .map(line => line.trim().slice(0, 300)).filter(line => !!line && !/^\[[a-z]+:/i.test(line)).slice(0, 250);
    return plain.length ? { synced, plain, recording: { album: '' }, timingReason: null, identity, provider: 'local' } : null;
  } catch { return null; }
}
