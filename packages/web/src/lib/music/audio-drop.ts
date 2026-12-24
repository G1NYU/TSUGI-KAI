const MAX_DROP_FILES = 250;
const MAX_DROP_DIRECTORIES = 256;
const MAX_DROP_ENTRIES = 2000;
const MAX_DROP_DEPTH = 8;
export function isMusicAudioFile(file: File): boolean {
  return /^audio\//.test(file.type) || /\.(mp3|m4a|aac|flac|wav|ogg|opus|aiff?|wma)$/i.test(file.name);
}

/** Snapshot entries synchronously before the browser closes the drop event. */
export async function droppedMusicFiles(transfer: DataTransfer): Promise<File[]> {
  const ordinaryFiles = Array.from(transfer.files);
  const items = Array.from(transfer.items).filter(item => item.kind === 'file');
  const roots = items.flatMap(item => {
    const entry = item.webkitGetAsEntry?.();
    return entry ? [entry] : [];
  });
  if (!roots.some(entry => entry.isDirectory)) return ordinaryFiles.filter(isMusicAudioFile).slice(0,MAX_DROP_FILES);

  const files: File[] = [];
  let directories = 0, entries = 0;
  async function visit(entry: FileSystemEntry, depth: number): Promise<void> {
    if (++entries > MAX_DROP_ENTRIES || files.length >= MAX_DROP_FILES || depth > MAX_DROP_DEPTH) return;
    if (entry.isFile) {
      const file = await new Promise<File | null>(resolve => (entry as FileSystemFileEntry).file(resolve,()=>resolve(null)));
      if (file && isMusicAudioFile(file)) files.push(file);
    } else if (entry.isDirectory && directories++ < MAX_DROP_DIRECTORIES) {
      const reader = (entry as FileSystemDirectoryEntry).createReader();
      while (files.length < MAX_DROP_FILES && entries < MAX_DROP_ENTRIES) {
        const batch = await new Promise<FileSystemEntry[]>(resolve => reader.readEntries(resolve,()=>resolve([])));
        if (!batch.length) break;
        for (const child of batch) {
          if (files.length >= MAX_DROP_FILES || entries >= MAX_DROP_ENTRIES) break;
          await visit(child, depth + 1);
        }
      }
    }
  }
  for (const root of roots) await visit(root, 0);
  return files;
}
