import { parseNovelRepositoryRevision } from './lnreader-extension-package';
import { LNREADER_REPOSITORY_URL } from './lnreader-source-directory';

const RECENT_REPOSITORY = 'tsugi-lnreader-repository-v1';
const SAVED_REPOSITORIES = 'tsugi-lnreader-repositories-v1';
const LIMIT = 12;
type StorageLike = Pick<Storage,'getItem'|'setItem'>;

function identity(value: unknown) {
  try {
    const repo=parseNovelRepositoryRevision(value,'0'.repeat(40));
    const key=[repo.owner.toLowerCase(),repo.repo.toLowerCase(),repo.refKind??'',repo.ref].join('/');
    return {key,label:`${repo.owner}/${repo.repo} · ${repo.ref}`};
  } catch { return undefined; }
}

function validList(values: unknown[]) {
  const found=new Map<string,string>();
  for (const value of [...values,LNREADER_REPOSITORY_URL]) {
    if (typeof value !== 'string' || value.length > 1024) continue;
    const key=identity(value)?.key;
    if (key && !found.has(key)) found.set(key,value);
    if (found.size===LIMIT) break;
  }
  // Keep the built-in repository available even when history is full.
  const builtIn=identity(LNREADER_REPOSITORY_URL)?.key;
  if (builtIn && !found.has(builtIn)) {
    const last=[...found.keys()].at(-1);
    if (last!==undefined) found.delete(last);
    found.set(builtIn,LNREADER_REPOSITORY_URL);
  }
  return [...found.values()];
}

export function readNovelRepositories(storage: StorageLike) {
  let recent: unknown, values: unknown;
  try { recent=storage.getItem(RECENT_REPOSITORY); } catch { /* No persistent storage. */ }
  try {
    const saved=storage.getItem(SAVED_REPOSITORIES);
    if (saved && saved.length<=16*1024) values=JSON.parse(saved) as unknown;
  } catch { /* Ignore incomplete history. */ }
  return validList([recent,...(Array.isArray(values)?values.slice(0,LIMIT):[])]);
}

export function saveNovelRepositories(url: string, previous: string[], storage: StorageLike) {
  const list=validList([url,...previous]);
  try {
    storage.setItem(SAVED_REPOSITORIES,JSON.stringify(list));
    storage.setItem(RECENT_REPOSITORY,list[0]);
  } catch { /* Keep this session usable if storage is unavailable. */ }
  return list;
}

export const novelRepositoryLabel = (url:string) => identity(url)?.label ?? '';

export function isTsundokuNovelRepository(value:string) {
  if (value.length > 1024 || /[%\s\\?#]/u.test(value)) return false;
  return /^https:\/\/raw\.githubusercontent\.com\/[a-z\d_-]+\/[a-z\d_.-]+\/[a-z\d_.\/-]+\/index\.pb$/i.test(value);
}
