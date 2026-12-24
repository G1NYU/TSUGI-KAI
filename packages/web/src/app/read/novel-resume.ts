import { sha256 } from '@noble/hashes/sha2.js';
import type { LightNovel } from './light-novel-library';
import type { NovelSourceLink } from './lnreader-links';
import type { InstalledNovelSource } from './lnreader-actions';
import type { NovelDownload } from './novel-chapter-storage';

// The intent crosses areas in memory. Carry a fingerprint rather than a source
// URL or chapter link, and confirm the exact bookmark again at the destination.
export function novelResumeFingerprint(link: NovelSourceLink) {
  const data = JSON.stringify([link.sourceKey, link.novel.path, link.chapter]);
  return Array.from(sha256(new TextEncoder().encode(data)), b => b.toString(16).padStart(2, '0')).join('');
}

type SourceIdentity = Pick<InstalledNovelSource, 'sourceKey' | 'sourceOrigin' | 'digest'>;
type CanonicalPath = (path: unknown, origin: string) => string | undefined;
export function findNovelResumeRoute<T extends SourceIdentity>(link: NovelSourceLink, sources: readonly T[], downloads: readonly NovelDownload[], canonicalPath: CanonicalPath) {
  const source = sources.find(item => item.sourceKey === link.sourceKey &&
    canonicalPath(link.novel.path, item.sourceOrigin) && canonicalPath(link.chapter, item.sourceOrigin));
  function matches(saved: NovelDownload) {
    if (saved.source.sourceKey !== link.sourceKey || source &&
      (source.digest !== saved.source.digest || source.sourceOrigin !== saved.source.sourceOrigin)) return false;
    const origin = saved.source.sourceOrigin;
    const novel = canonicalPath(link.novel.path, origin), chapter = canonicalPath(link.chapter, origin);
    return !!novel && !!chapter && novel === canonicalPath(saved.novel.path, origin) && chapter === canonicalPath(saved.chapter.path, origin);
  }
  const copies = downloads.filter(matches);
  // Avoid guessing which cached copy belongs to an edition after a source was removed.
  const offline = copies.length === 1 ? copies[0] : undefined;
  return { source, offline };
}

export function exactNovelResume(row: LightNovel | undefined, link: NovelSourceLink | undefined, identity?: string) {
  return !!row && row.status !== 'completed' && !!link?.chapter && (!identity || novelResumeFingerprint(link) === identity);
}
