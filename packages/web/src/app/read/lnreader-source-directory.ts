/** LNReader's published v3 repository index, read as data only.
 * Do not pass bundle, icon, stylesheet or script URLs across this boundary. */
export const LNREADER_REPOSITORY_URL = 'https://raw.githubusercontent.com/LNReader/lnreader-plugins/plugins/v3.0.0/.dist/plugins.min.json';
export const LNREADER_PROJECT_URL = 'https://github.com/LNReader/lnreader-plugins';
const INDEX_MAX_BYTES = 512 * 1024;
const INDEX_MAX_ROWS = 1200;
const CONTROL = /[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu;

export type LNReaderSource = { id: string; name: string; language: string; site?: string };
const cleanLabel = (value: unknown, limit: number) =>
  typeof value === 'string' && value.length <= limit ? value.replace(CONTROL, '').trim() : '';

function publicWebsite(value: unknown): string | undefined {
  if (typeof value !== 'string' || value.length > 512 || !value.startsWith('https://') || /[\s\\]/u.test(value)) return;
  try {
    const url = new URL(value);
    const host = url.hostname;
    if (url.protocol !== 'https:' || url.username || url.password || url.port || url.search || url.hash ||
      !/^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/i.test(host) ||
      /\.(?:local|localhost|internal|onion|lan|test|invalid)$/i.test(host)) return;
    return url.href;
  } catch { return; }
}

export function parseLNReaderSources(payload: unknown): LNReaderSource[] {
  if (!Array.isArray(payload) || payload.length > INDEX_MAX_ROWS) throw new Error('lnreader-index-response');
  const seen = new Set<string>();
  const entries = payload.flatMap((row: unknown): LNReaderSource[] => {
    if (!row || typeof row !== 'object' || Array.isArray(row)) return [];
    const { id, name, lang, site } = row as Record<string, unknown>;
    if (typeof id !== 'string' || (id.length > 80 || !/^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i.test(id))) return [];
    const display = cleanLabel(name, 160), language = cleanLabel(lang, 100);
    if (!display || !language || seen.has(id.toLowerCase())) return [];
    seen.add(id.toLowerCase());
    const website = publicWebsite(site);
    return [{ id, name: display, language, ...(website ? { site: website } : {}) }];
  });
  if (payload.length && !entries.length) throw new Error('lnreader-index-response');
  return entries.sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}

const folded = (value: string) => value.normalize('NFKC').toLowerCase();
export function filterLNReaderSources(entries: readonly LNReaderSource[], query: string, language: string) {
  const tokens = folded(query).trim().split(/\s+/u).filter(Boolean);
  return entries.filter(row => {
    if (language && language !== row.language) return false;
    const haystack = folded([row.name, row.language, row.site].filter(Boolean).join(' '));
    return tokens.every(token => haystack.includes(token));
  });
}

export async function fetchLNReaderSources(signal: AbortSignal) {
  const response = await fetch(LNREADER_REPOSITORY_URL, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10_000)]),
    credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error',
    headers: { Accept: 'application/json, text/plain;q=0.8' },
  });
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > INDEX_MAX_BYTES)
    throw new Error('lnreader-index-response');
  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let size = 0, text = '';
  try {
    for (;;) {
      const { value, done } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > INDEX_MAX_BYTES) throw new Error('lnreader-index-response');
      text += decoder.decode(value, { stream: true });
    }
    return parseLNReaderSources(JSON.parse(text + decoder.decode()));
  } finally {
    await reader.cancel().catch(() => undefined);
    reader.releaseLock();
  }
}
