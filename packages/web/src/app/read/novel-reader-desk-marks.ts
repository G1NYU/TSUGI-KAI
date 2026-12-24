import { isReadingQuote, type ReadingQuote } from './reading-note-anchor';

export const NOVEL_POSITION_MARKS_KEY = 'tsugi-novel-position-marks-v1';
const max = 500;
const maxBytes = 512_000;
const digest = /^[a-f\d]{16,128}$/u;
type StorageRead = Pick<Storage, 'getItem'>;
type StorageWrite = Pick<Storage, 'getItem' | 'setItem'>;
type MarkBase = { edition: string; section: string; paragraph: number; at: number };
export type NovelPassageMark = MarkBase & { kind: 'bookmark' | 'resume'; quote: ReadingQuote };
export type NovelPositionMark = (MarkBase & { kind?: undefined; quote?: undefined }) | NovelPassageMark;

function isMark(row: unknown): row is NovelPositionMark {
  if (!row || typeof row !== 'object' || Array.isArray(row)) return false;
  const value = row as Record<string, unknown>;
  const { edition, section, paragraph, at, kind, quote } = value;
  return typeof edition === 'string' && digest.test(edition) && typeof section === 'string' && digest.test(section) &&
    typeof paragraph === 'number' && Number.isSafeInteger(paragraph) && paragraph >= 0 &&
    typeof at === 'number' && Number.isSafeInteger(at) && at >= 0 &&
    (kind === undefined ? Object.keys(value).length === 4 && quote === undefined :
      Object.keys(value).length === 6 && (kind === 'bookmark' || kind === 'resume') && isReadingQuote(quote));
}

export function novelPositionMarkKey(mark: NovelPositionMark) {
  return JSON.stringify([mark.edition, mark.section, mark.kind ?? 'paragraph',
    ...(mark.kind === 'bookmark' ? [mark.quote.sectionDigest, mark.quote.from, mark.quote.text] :
      mark.kind === 'resume' ? [] : [mark.paragraph])]);
}

export function readNovelPositionMarks(storage: StorageRead = localStorage): NovelPositionMark[] {
  const serialized = storage.getItem(NOVEL_POSITION_MARKS_KEY);
  if (!serialized) return [];
  if (serialized.length > maxBytes || new TextEncoder().encode(serialized).length > maxBytes) throw Error('novel-position-marks');
  const raw: unknown = JSON.parse(serialized);
  if (!Array.isArray(raw) || raw.length > max || !raw.every(isMark) || new Set(raw.map(novelPositionMarkKey)).size !== raw.length)
    throw Error('novel-position-marks');
  return raw;
}

function writeMarks(rows: NovelPositionMark[], storage: StorageWrite) {
  const raw = JSON.stringify(rows);
  if (rows.length > max || new TextEncoder().encode(raw).length > maxBytes || !rows.every(isMark)) throw Error('novel-position-marks');
  storage.setItem(NOVEL_POSITION_MARKS_KEY, raw);
  if (storage.getItem(NOVEL_POSITION_MARKS_KEY) !== raw) throw Error('novel-position-marks');
  return rows;
}

export function toggleNovelPositionMark(mark: NovelPositionMark, storage: StorageWrite = localStorage) {
  if (mark.kind === 'resume') throw Error('novel-position-marks');
  const rows = readNovelPositionMarks(storage);
  const key = novelPositionMarkKey(mark);
  const same = (row: NovelPositionMark) => novelPositionMarkKey(row) === key;
  return writeMarks(rows.some(same) ? rows.filter(row => !same(row)) : [...rows, mark], storage);
}

/** A deliberate line pin is separate from auto-checkpoint paragraph writes.
 * It wins only for the same exact edition and chapter and can be cleared. */
export function saveNovelResumeLine(mark: NovelPassageMark & { kind: 'resume' }, storage: StorageWrite = localStorage) {
  const key = novelPositionMarkKey(mark);
  return writeMarks([...readNovelPositionMarks(storage).filter(row => novelPositionMarkKey(row) !== key), mark], storage);
}

export function removeNovelPositionMark(mark: NovelPositionMark, storage: StorageWrite = localStorage) {
  const key = novelPositionMarkKey(mark);
  return writeMarks(readNovelPositionMarks(storage).filter(row => novelPositionMarkKey(row) !== key), storage);
}
