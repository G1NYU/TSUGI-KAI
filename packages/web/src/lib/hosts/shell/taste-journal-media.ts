import { validBookProgress } from '../../../app/read/book-guards';
import { listBooks } from '../../../app/read/book-library';
import { readBookMetadata } from '../../../app/read/book-metadata';
import { remembersMusicSources } from '../../music/connections';
import { readRecentPlays } from '../../music/history';
import { readRequest, supportsReading } from './reading';

export type JournalActivity = {
  kind: 'music' | 'book' | 'manga';
  title: string;
  subtitle: string;
  at: number | null;
  mangaDexChapterId?: string;
};

export type JournalSource = {
  status: 'ready' | 'unavailable' | 'disabled';
  rows: JournalActivity[];
};

const label = (value: unknown) => typeof value === 'string' ? value.trim().slice(0, 1000) : '';
const object = (value: unknown) => value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : undefined;

function time(value: unknown, suwayomi = false): number | null {
  const numeric = typeof value === 'number' ? value : suwayomi && typeof value === 'string' && /^\d{1,16}$/.test(value) ? Number(value) : 0;
  const ms = suwayomi && numeric < 100_000_000_000 ? numeric * 1000 : numeric;
  return Number.isSafeInteger(ms) && ms > 0 && ms <= 8_640_000_000_000_000 ? ms : null;
}

function ready(rows: JournalActivity[]): JournalSource {
  return { status: 'ready', rows: rows.sort((a, b) => (b.at ?? 0) - (a.at ?? 0)) };
}

const mangaDexUuid = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
export async function loadMangaDexDiscussion(chapterId: string, signal: AbortSignal): Promise<{ url: string; replies: number } | null> {
  if (!mangaDexUuid.test(chapterId)) throw new Error('Invalid MangaDex chapter.');
  const id = chapterId.toLowerCase();
  const response = await fetch('https://api.mangadex.org/statistics/chapter/' + id, {
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    signal: AbortSignal.any([signal, AbortSignal.timeout(8000)]),
  });
  if (!response.ok) throw new Error('MangaDex discussion is unavailable.');
  const stats = object(await response.json());
  const entry = object(object(stats?.statistics)?.[id]);
  if (stats?.result !== 'ok' || !entry) throw new Error('Invalid MangaDex discussion response.');
  if (entry.comments === null) return null;
  const comments = object(entry.comments);
  const thread = comments?.threadId, replies = comments?.repliesCount;
  if (typeof thread !== 'number' || !Number.isSafeInteger(thread) || thread <= 0 ||
      typeof replies !== 'number' || !Number.isSafeInteger(replies) || replies < 0) throw new Error('Invalid MangaDex discussion response.');
  return { url: 'https://forums.mangadex.org/threads/' + thread, replies };
}

// This is device activity, not Watch-profile history or a record of every play.
export function readListenJournal(): JournalSource {
  if (!remembersMusicSources()) return { status: 'disabled', rows: [] };
  return ready(readRecentPlays().flatMap(({ track, playedAt }): JournalActivity[] => {
    const title = label(track.title);
    return title ? [{ kind: 'music', title, subtitle: label(track.artist), at: time(playedAt) }] : [];
  }));
}

export async function loadReadJournal(source: 'books' | 'manga'): Promise<JournalSource> {
  const unavailable: JournalSource = { status: 'unavailable', rows: [] };
  try {
    if (source === 'books') {
      return ready((await listBooks()).flatMap(book => {
        const at = time(book.lastReadAt);
        if (!at || !validBookProgress(book.format, book.position, book.fraction)) return [];
        const metadata = readBookMetadata(book.metadata);
        const title = label(metadata?.title || book.title);
        return title ? [{ kind: 'book', title, subtitle: label(metadata?.authors.join(', ')), at }] : [];
      }));
    }
    if (!supportsReading()) return unavailable;
    const nodes = object(await readRequest<unknown>({ kind: 'history' }))?.nodes;
    if (!Array.isArray(nodes)) return unavailable;
    return ready(nodes.slice(0, 100).flatMap((node): JournalActivity[] => {
      const row = object(node);
      const at = time(row?.lastReadAt, true);
      const title = label(object(row?.manga)?.title);
      const id = row?.isRead === true && typeof row.mangaDexChapterId === 'string' ? row.mangaDexChapterId : '';
      return at && title ? [{kind: 'manga', title, subtitle: label(row?.name), at,
        ...(mangaDexUuid.test(id) && {mangaDexChapterId: id.toLowerCase()})}] : [];
    }));
  } catch {
    return unavailable;
  }
}
