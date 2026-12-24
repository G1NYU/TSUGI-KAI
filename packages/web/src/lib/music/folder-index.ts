import { readLocalAudioMetadata, readLocalCover } from './local-audio-metadata';
import type { FolderAudio, MusicFileHandle } from './remembered-folder';

type Indexed = { signature: string; entry: FolderAudio; artworkKey?: string };
const fileStamp = (file: File | null) => file ? JSON.stringify([file.name, file.size, file.lastModified]) : '';

/** Audio is not copied into the library. Reopen fresh Files on playback and
 * reuse completed tag reads until an audio file or its local sidecars change. */
export class MusicFolderIndex {
  private cache = new Map<string, Indexed>();
  private artwork = new Map<string, string>();
  private revision = 0;

  async read(entries: FolderAudio[], signal: AbortSignal): Promise<FolderAudio[]> {
    const revision = ++this.revision;
    const cache = this.cache;
    const owned = this.artwork;
    const next = new Map<string, Indexed>();
    const pending = new Map<MusicFileHandle, Promise<File | null>>();
    const covers = new Map<string, Promise<string | undefined>>();
    const created = new Map<string, string>();
    const open = (handle?: MusicFileHandle) => {
      if (!handle) return Promise.resolve(null);
      let file = pending.get(handle);
      if (!file) { file = handle.getFile().catch(() => null); pending.set(handle, file); }
      return file;
    };
    const artworkURL = (key: string, load: () => Promise<Blob | undefined>) => {
      const current = owned.get(key);
      if (current) return Promise.resolve(current);
      let url = covers.get(key);
      if (!url) {
        url = load().then(blob => {
          if (!blob || signal.aborted || revision !== this.revision) return;
          const value = URL.createObjectURL(blob);
          created.set(key, value);
          return value;
        }).catch(() => undefined);
        covers.set(key, url);
      }
      return url;
    };
    const inspect = async (entry: FolderAudio): Promise<Indexed> => {
      const [audio, cover, lyrics] = await Promise.all([entry.file.getFile().catch(() => null), open(entry.cover), entry.lyrics?.getFile().catch(() => null)]);
      const signature = JSON.stringify([fileStamp(audio), fileStamp(cover), fileStamp(lyrics ?? null)]);
      const previous = cache.get(entry.id);
      if (previous && (!audio || previous.signature === signature)) return previous;
      if (signal.aborted || revision !== this.revision) return { signature, entry };
      const { artwork, ...metadata } = audio ? await readLocalAudioMetadata(audio) : { artists: [] };
      const artworkKey = artwork ? 'embedded:' + JSON.stringify([entry.id, fileStamp(audio)])
        : cover ? 'sidecar:' + JSON.stringify([entry.path.split('/').slice(0, -1), fileStamp(cover)]) : undefined;
      const url = artworkKey ? await artworkURL(artworkKey, () => artwork ? Promise.resolve(artwork) : readLocalCover(cover!)) : undefined;
      return { signature, entry: { ...entry, metadata: { ...metadata, artworkURL: url } }, artworkKey: url ? artworkKey : undefined };
    };

    let committed = false;
    try {
      for (let at = 0; at < entries.length && !signal.aborted && revision === this.revision; at += 4) {
        const batch = await Promise.all(entries.slice(at, at + 4).map(inspect));
        for (const row of batch) next.set(row.entry.id, row);
      }
      if (signal.aborted || revision !== this.revision) return entries;
      const keep = new Set([...next.values()].flatMap(row => row.artworkKey ? [row.artworkKey] : []));
      this.artwork = new Map([...owned, ...created].filter(([key, url]) => {
        if (keep.has(key)) return true;
        URL.revokeObjectURL(url);
        return false;
      }));
      this.cache = next;
      committed = true;
      return [...next.values()].map(row => row.entry);
    } finally {
      if (!committed) for (const url of created.values()) URL.revokeObjectURL(url);
    }
  }

  clear() {
    this.revision++;
    for (const url of this.artwork.values()) URL.revokeObjectURL(url);
    this.artwork = new Map();
    this.cache = new Map();
  }
}
