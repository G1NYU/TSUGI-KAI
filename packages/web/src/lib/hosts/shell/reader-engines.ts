// Decimal string IDs preserve signed 64-bit source identities over the bridge.
export type ReaderEngine = 'suwayomi' | 'kotatsu-redo' | 'kaisoku';
export type ReaderIdentity<K extends 'source' | 'manga' | 'chapter'> = {
  kind: K; engine: ReaderEngine; id: string;
};
export type ReaderEngineCapabilities = {
  engine: ReaderEngine; implemented: boolean; inventory: boolean; browse: boolean; read: boolean; library: boolean;
  reviewedSources?: string[];
};
// Keep the declared source language code, including regional, multilingual
// and empty (unknown) values. Engine-qualified IDs are never JS numbers.
export type EngineSource = {
  identity: ReaderIdentity<'source'>;
  name: string;
  lang: string;
  displayName: string | null;
  // Null when a backend enumerates sources without instantiating parsers.
  supportsLatest: boolean | null;
  isConfigurable: boolean | null;
  contentWarning: 'SAFE' | 'MIXED' | 'NSFW' | null;
  // Optional upstream metadata, not a live availability or safety verdict.
  contentType?: string;
  upstreamBroken?: boolean;
  desktopReadable?: boolean;
  supportsSearch?: boolean;
};
export type EngineSourceInventory = {
  engine: ReaderEngine;
  nodes: EngineSource[];
  totalCount: number;
  complete: boolean;
};
export type EngineReadRequest =
  | { kind: 'capabilities' }
  | { kind: 'sources' | 'source-inventory' | 'library' | 'history' | 'repositories'; engine: ReaderEngine }
  | { kind: 'add-repository' | 'refresh-repository' | 'remove-repository' | 'repository-sources'; engine: ReaderEngine; url: string }
  | { kind: 'catalogue'; source: ReaderIdentity<'source'>; page: number; mode: 'popular' | 'latest' | 'search'; query?: string }
  | { kind: 'manga' | 'cover'; manga: ReaderIdentity<'manga'> }
  | { kind: 'set-library'; manga: ReaderIdentity<'manga'>; inLibrary: boolean }
  | { kind: 'chapter'; chapter: ReaderIdentity<'chapter'> }
  | { kind: 'close-chapter'; chapter: ReaderIdentity<'chapter'>; session: string }
  | { kind: 'page'; chapter: ReaderIdentity<'chapter'>; index: number }
  | { kind: 'session-page'; chapter: ReaderIdentity<'chapter'>; session: string; index: number }
  | { kind: 'progress'; chapter: ReaderIdentity<'chapter'>; session: string; index: number; finished: boolean };

export type EngineTitle = {
  identity: ReaderIdentity<'manga'>; title: string; authors: string[];
  contentRating: string | null; state: string | null;
};
export type EngineChapter = {
  identity: ReaderIdentity<'chapter'>; title: string | null; number: number | null;
  volume: number | null; branch: string | null; scanlator: string | null;
};
export type EngineProgress = { index: number; pageCount: number; finished: boolean };
export type EngineCatalogue = {
  engine: ReaderEngine; source: ReaderIdentity<'source'>; items: EngineTitle[]; nextPage: number | null;
};
export type EngineDetails = { title: EngineTitle; description: string | null; chapters: EngineChapter[]; saved: boolean };
export type EngineOpenChapter = {
  identity: ReaderIdentity<'chapter'>; session: string; pageCount: number; resume: EngineProgress;
};
export type EngineSaved = {
  engine: ReaderEngine;
  items: { identity: ReaderIdentity<'manga'>; title: string; inLibrary: boolean;
    lastChapter: ReaderIdentity<'chapter'> | null; progress: EngineProgress | null }[];
};

/** A source directory is metadata only; parserId is a reviewed bundled match. */
export type RedoRepositorySummary = { url: string; siteCount: number; languageCount: number; matchedCount: number };
export type RedoRepositoryEntry = {
  name: string; lang: string; contentType: string; upstreamBroken: boolean; parserId: string | null;
  matchStatus?: 'matched' | 'ambiguous' | 'unsupported' | 'unmatched';
};
export type RedoRepositorySnapshot = {
  repositories: RedoRepositorySummary[];
  selected: { summary: RedoRepositorySummary; entries: RedoRepositoryEntry[] } | null;
};
