import { useEffect, useState } from 'react';
import { bookCoverUrl } from './book-metadata';
import type { BookEntry } from './book-guards';

/** Pick the explicit local override, then the selected catalogue cover, then
 * the embedded thumbnail. Failed images fall through without losing data. */
export function useBookJacket(book: BookEntry, embedded = book.cover) {
  const [custom, setCustom] = useState<{ blob: Blob; url: string }>();
  const [local, setLocal] = useState<{ blob: Blob; url: string }>();
  const [failed, setFailed] = useState<string[]>([]);
  useEffect(() => {
    if (!book.customCover) { setCustom(undefined); return; }
    const url = URL.createObjectURL(book.customCover);
    setCustom({ blob: book.customCover, url });
    return () => URL.revokeObjectURL(url);
  }, [book.customCover]);
  useEffect(() => {
    if (!embedded) { setLocal(undefined); return; }
    const url = URL.createObjectURL(embedded);
    setLocal({ blob: embedded, url });
    return () => URL.revokeObjectURL(url);
  }, [embedded]);
  const candidates = [
    { url: custom?.blob === book.customCover ? custom?.url : undefined, origin: 'custom' },
    { url: bookCoverUrl(book.metadata), origin: 'metadata' },
    { url: local?.blob === embedded ? local?.url : undefined, origin: 'embedded' },
  ] as const;
  const source = book.customCover && custom?.blob !== book.customCover ? undefined : candidates.find(item => item.url && !failed.includes(item.url));
  function reject() {
    if (source?.url) setFailed(previous => [...previous.filter(url => url !== source.url).slice(-5), source.url!]);
  }
  function loaded(img: HTMLImageElement) {
    // A very narrow PDF spine isn't a usable front jacket. Preserve the file
    // and its embedded thumbnail; present the fallback until a cover is chosen.
    if (img.naturalWidth < 2 || img.naturalHeight < 2 ||
      (source?.origin === 'embedded' && img.naturalWidth / img.naturalHeight < .35)) { reject(); return false; }
    return true;
  }
  return { source: source?.url, origin: source?.origin, reject, loaded };
}
