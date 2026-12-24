import { FRESH_FOR } from './source-health';

type Package = Readonly<{ pkgName: string; versionCodeLong?: string; storeIndexUrl?: string | null }>;
type Operation = 'catalogue' | 'chapters';
type Outcome = 'responded' | 'issue';
type Record = { packageKey: string; source: string; lang: string; operation: Operation; outcome: Outcome; at: number };
export type ExtensionHealth = 'not-checked' | 'recent-issue' | 'mixed' | 'catalogue-responded' | 'chapter-list-responded';

const KEY = 'tsugi-reader-extension-health-v1';
const LIMIT = 256;
const WEBSITE_CHECKS_KEY = 'tsugi-reader-visible-website-checks-v1';
function localStore() {
  try { return typeof localStorage === 'undefined' ? undefined : localStorage; }
  catch { return undefined; }
}
export function readVisibleWebsiteChecks() {
  try { return localStore()?.getItem(WEBSITE_CHECKS_KEY) === 'true'; }
  catch { return false; }
}
export function saveVisibleWebsiteChecks(enabled: boolean) {
  try { localStore()?.setItem(WEBSITE_CHECKS_KEY, String(enabled)); }
  catch { /* Still usable for this visit. */ }
}
function packageKey(pkg: Package) {
  // Do not match across repository copies or reuse evidence after an update.
  return pkg.storeIndexUrl && pkg.versionCodeLong && /^\d{1,20}$/.test(pkg.versionCodeLong)
    ? JSON.stringify([pkg.storeIndexUrl, pkg.pkgName, pkg.versionCodeLong]) : null;
}

function isRecord(value: unknown): value is Record {
  if (!value || typeof value !== 'object') return false;
  const r = value as Partial<Record>;
  return typeof r.packageKey === 'string' && r.packageKey.length <= 4600 &&
    typeof r.source === 'string' && /^-?\d{1,20}$/.test(r.source) &&
    typeof r.lang === 'string' && /^[a-z0-9_-]{1,24}$/i.test(r.lang) &&
    (r.operation === 'catalogue' || r.operation === 'chapters') &&
    (r.outcome === 'responded' || r.outcome === 'issue') &&
    typeof r.at === 'number' && Number.isSafeInteger(r.at);
}

export function sourceReportedIssue(reason: unknown): boolean {
  const message = reason instanceof Error ? reason.message : reason;
  return typeof message === 'string' && (
    message.startsWith('Source extension reported ') ||
    message === 'Source catalogue request was rejected.' ||
    message === 'Source title or issue list could not be refreshed.' ||
    message === 'Source reader pages could not be resolved.');
}

export function createExtensionHealth(
  clock = Date.now,
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = localStore(),
) {
  let records: Record[];
  let revision = 0;
  const listeners = new Set<() => void>();
  const fresh = (r: Record, now: number) => r.at <= now && now - r.at < FRESH_FOR;
  try {
    const raw = storage?.getItem(KEY);
    const parsed: unknown = raw && raw.length <= 2_000_000 ? JSON.parse(raw) : [];
    records = Array.isArray(parsed) ? parsed.slice(-LIMIT).filter(isRecord) : [];
  } catch { records = []; }
  return {
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => { listeners.delete(listener); };
    },
    revision: () => revision,
    record(pkg: Package, source: string, lang: string, operation: Operation, outcome: Outcome) {
      const key = packageKey(pkg);
      if (!key) return;
      const at = clock(), row = { packageKey: key, source, lang, operation, outcome, at };
      if (!isRecord(row)) return;
      records = [...records.filter(r => fresh(r, at) && (r.packageKey !== key || r.source !== source || r.operation !== operation)), row].slice(-LIMIT);
      try { storage?.setItem(KEY, JSON.stringify(records)); } catch { /* Session-only when storage is unavailable. */ }
      revision++;
      for (const listener of listeners) listener();
    },
    status(pkg: Package, languages: readonly string[], now = clock()): ExtensionHealth {
      const key = packageKey(pkg);
      if (!key) return 'not-checked';
      const observations = records.filter(r =>
        r.packageKey === key && fresh(r, now) && (!languages.length || languages.includes(r.lang)));
      if (!observations.length) return 'not-checked';
      const issues = observations.some(r => r.outcome === 'issue');
      const successes = observations.some(r => r.outcome === 'responded');
      if (issues) return successes ? 'mixed' : 'recent-issue';
      return observations.some(r => r.operation === 'chapters') ? 'chapter-list-responded' : 'catalogue-responded';
    },
  };
}

export const extensionHealth = createExtensionHealth();
