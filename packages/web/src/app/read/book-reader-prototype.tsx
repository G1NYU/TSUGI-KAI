import { useEffect, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { BrushBook } from '@/components/tsugi-icons';
import { storedMap } from '@/lib/storage';
import { bookCoverUrl } from './book-metadata';
import { validBookProgress, type BookEntry, type BookPosition } from './book-guards';

export type BookMark = { position: BookPosition; fraction: number; chapter: string; createdAt: number };
const stored = storedMap<BookMark[]>('tsugi-local-book-marks-v1', 300);
export function readBookMarks(entry: Pick<BookEntry, 'id' | 'format'>) {
  const value = stored.get(entry.id);
  if (!Array.isArray(value)) return [];
  return value.slice(-60).filter(row => row && validBookProgress(entry.format, row.position, row.fraction) &&
    typeof row.chapter === 'string' && row.chapter.length <= 1000 && typeof row.createdAt === 'number' && Number.isFinite(row.createdAt));
}
export function updateBookMark(entry: Pick<BookEntry, 'id' | 'format'>, next: BookMark, remove = false) {
  const rows = readBookMarks(entry);
  const remaining = rows.filter(row => row.position !== next.position);
  const result = remove || rows.length !== remaining.length ? remaining : [...remaining, next].slice(-60);
  stored.set(entry.id, result.length ? result : undefined);
  return readBookMarks(entry);
}

export function DeskBookCover({ title, entry, embedded }: { title: string; entry: BookEntry; embedded?: Blob }) {
  const remote = bookCoverUrl(entry.metadata);
  const [failed, setFailed] = useState('');
  const [local, setLocal] = useState('');
  useEffect(() => {
    if (!embedded) return;
    const url = URL.createObjectURL(embedded);
    setLocal(url);
    return () => URL.revokeObjectURL(url);
  }, [embedded]);
  const source = local && failed !== local ? local : remote && failed !== remote ? remote : '';
  return <div className="rd-book-cover">{source
    ? <img src={source} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => { if (source===local) setLocal(''); else setFailed(source); }}/>
    : <div className="rd-book-fallback" aria-hidden="true"><BrushBook/><span>{title}</span></div>}</div>;
}

export function ReaderShortcutList() {
  return <dl className="rd-book-shortcuts">
    <div><dt><Trans>Turn pages</Trans></dt><dd><kbd><Trans>PgUp</Trans></kbd> <kbd><Trans>PgDn</Trans></kbd></dd></div>
    <div><dt><Trans>Open contents</Trans></dt><dd><kbd>C</kbd></dd></div>
    <div><dt><Trans>Bookmark position</Trans></dt><dd><kbd>B</kbd></dd></div>
    <div><dt><Trans>Reading settings</Trans></dt><dd><kbd>S</kbd></dd></div>
    <div><dt><Trans>Focus mode</Trans></dt><dd><kbd>F</kbd></dd></div>
    <div><dt><Trans>Close panels</Trans></dt><dd><kbd><Trans>Esc</Trans></kbd></dd></div>
  </dl>;
}
