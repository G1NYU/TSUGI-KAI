/** Package intake for the isolated LNReader runner. Not a runtime and not
 * used by the link-only source directory. Keep downloaded script inert. */
const RAW_ORIGIN = 'https://raw.githubusercontent.com';
const INDEX_SUFFIX = '/.dist/plugins.min.json';
const ID = /^[a-z0-9_-]+(?:\.[a-z0-9_-]+)*$/i;
const VERSION = /^\d{1,5}\.\d{1,5}\.\d{1,5}(?:-[a-z0-9.-]{1,40})?$/i;
const GIT_SHA = /^[a-f0-9]{40}$/i;
const LIMIT = 1024 * 1024;
type Entry = Record<string, unknown>;
export type LNReaderRepositoryRevision = { owner: string; repo: string; ref: string; refKind?: 'heads'|'tags'; index: string; revision: string };
export type LNReaderExtensionDescriptor = {
  sourceKey: string; id: string; version: string; name: string; language: string;
  sourceOrigin: string; repository: LNReaderRepositoryRevision; bundle: string;
};
const plain = (value: unknown): value is Entry =>
  !!value && typeof value === 'object' && !Array.isArray(value);
const label = (value: unknown, limit: number) => typeof value === 'string' && value.length <= limit
  ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu,'').trim()
  : '';

function rawPath(value: unknown): URL | undefined {
  if (typeof value !== 'string' || value.length > 2000 || !value.startsWith(RAW_ORIGIN + '/') ||
      /[\s\\?#]/u.test(value) || /%2[ef]|%5c/iu.test(value) || value.includes('/../') || value.includes('/./')) return;
  try {
    const url = new URL(value);
    if (url.origin === RAW_ORIGIN && !url.search && !url.hash && !url.username && !url.password) return url;
  } catch { /* Invalid raw GitHub URL. */ }
}

export function parseNovelRepositoryRevision(input: unknown, verifiedRevision: string): LNReaderRepositoryRevision {
  const valid = rawPath(input);
  const match = valid?.pathname.match(/^\/([a-z0-9_-]{1,100})\/([a-z0-9_.-]{1,100})\/([a-z0-9_.\/-]{1,250})\/\.dist\/plugins\.min\.json$/i);
  if (!match || !GIT_SHA.test(verifiedRevision)) {
    throw new Error('lnreader-extension-repository');
  }
  const [, owner, repo, rawRef] = match;
  const explicit = /^refs\/(heads|tags)\/(.+)$/.exec(rawRef);
  const ref = explicit?.[2] ?? rawRef;
  const refKind = explicit?.[1] as 'heads'|'tags'|undefined;
  if (!validRef(ref) || !explicit && rawRef.startsWith('refs/')) throw new Error('lnreader-extension-repository');
  const revision = verifiedRevision.toLowerCase();
  return { owner, repo, ref, ...(refKind ? {refKind} : {}), index: RAW_ORIGIN + '/' + owner + '/' + repo + '/' + revision + INDEX_SUFFIX, revision };
}

const validRef = (ref: string) => /^[a-z0-9_.\/-]{1,250}$/i.test(ref) && !ref.includes('..') &&
  ref.split('/').every(part => !!part && !part.startsWith('.') && !part.endsWith('.') && !part.endsWith('.lock'));

function bundleRelative(path: string, prefix: string, repo: LNReaderRepositoryRevision) {
  if (path.slice(0,prefix.length).toLowerCase() !== prefix) return;
  const remainder = path.slice(prefix.length);
  const separator = remainder.indexOf('/.js/');
  if (separator <= 0) return;
  const published = remainder.slice(0,separator);
  const explicit = /^refs\/(heads|tags)\/(.+)$/.exec(published);
  const sameSymbol = explicit ? explicit[2] === repo.ref && explicit[1] === repo.refKind : published === repo.ref;
  // A commit-pinned manifest may still list the branch it was published from.
  // Only its safe relative .js path is used; never fetch from that pointer.
  const exactManifest = !repo.refKind && GIT_SHA.test(repo.ref);
  if (!(published === repo.revision || sameSymbol || exactManifest && validRef(explicit?.[2] ?? published))) return;
  return remainder.slice(separator + '/.js/'.length);
}

function publicOrigin(input: unknown) {
  if (typeof input !== 'string' || input.length > 512 || !input.startsWith('https://') || /[\s\\]/u.test(input)) return;
  try {
    const url = new URL(input);
    if (url.protocol === 'https:' && !url.port && !url.username && !url.password && !url.search && !url.hash &&
      /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/iu.test(url.hostname) &&
      !/\.(?:local|localhost|internal|onion|lan|test|invalid)$/iu.test(url.hostname)) return url.origin;
  } catch { /* Invalid plugin site label. */ }
}

export function compatibleNovelPackages(payload: unknown, repo: LNReaderRepositoryRevision): LNReaderExtensionDescriptor[] {
  if (!Array.isArray(payload) || payload.length > 1200) throw new Error('lnreader-extension-index');
  const repositoryId = (repo.owner + '/' + repo.repo).toLowerCase();
  const prefix = '/' + repositoryId + '/';
  const output = new Map<string, LNReaderExtensionDescriptor>();
  const duplicated = new Set<string>();
  for (const raw of payload) {
    if (!plain(raw)) continue;
    const { id, version } = raw;
    const name = label(raw.name, 160), language = label(raw.lang, 100), sourceOrigin = publicOrigin(raw.site);
    const bundlePath = rawPath(raw.url)?.pathname;
    if (typeof id !== 'string' || id.length > 80 || !ID.test(id) || typeof version !== 'string' || !VERSION.test(version) ||
      !name || !language || !sourceOrigin || !bundlePath) continue;
    const relative = bundleRelative(bundlePath,prefix,repo);
    if (!relative || !/^[\w%/.[\]()&-]+\.js$/iu.test(relative) || relative.split('/').some(part => !part || part === '..' || part === '.')) continue;
    const sourceKey = repositoryId + ':' + id.toLowerCase();
    if (output.has(sourceKey) || duplicated.has(sourceKey)) {
      duplicated.add(sourceKey);
      output.delete(sourceKey);
      continue;
    }
    output.set(sourceKey, { sourceKey, id, version, name, language, sourceOrigin, repository: repo,
      bundle: RAW_ORIGIN + '/' + repo.owner + '/' + repo.repo + '/' + repo.revision + '/.js/' + relative });
  }
  return [...output.values()];
}

/** Fetch an immutable, same-repository script only after a source selection.
 * This intentionally neither evaluates nor persists the script. Caller must
 * bind the resulting hash to explicit consent and a restricted worker. */
export async function inspectNovelPackage(descriptor: LNReaderExtensionDescriptor, signal: AbortSignal, request: typeof fetch = fetch) {
  const { repository, bundle } = descriptor;
  const token = rawPath(bundle);
  const prefix = '/' + repository.owner.toLowerCase() + '/' + repository.repo.toLowerCase() + '/' + repository.revision + '/.js/';
  if (!token || !GIT_SHA.test(repository.revision) || !token.pathname.toLowerCase().startsWith(prefix) ||
      !token.pathname.toLowerCase().endsWith('.js')) throw new Error('lnreader-extension-package');
  const reply = await request(token, {
    signal: AbortSignal.any([signal, AbortSignal.timeout(10000)]),
    credentials: 'omit', redirect: 'error', referrerPolicy: 'no-referrer',
    headers: { Accept: 'application/javascript, text/plain;q=0.9' },
  });
  if (!reply.ok || !reply.body || Number(reply.headers.get('Content-Length')) > LIMIT)
    throw new Error('lnreader-extension-package');
  const media = reply.headers.get('Content-Type')?.split(';')[0].trim();
  if (media && media !== 'text/plain' && media !== 'application/javascript' && media !== 'text/javascript' && media !== 'application/octet-stream')
    throw new Error('lnreader-extension-package');
  const reader = reply.body.getReader();
  const buffer = new Uint8Array(LIMIT);
  let length = 0;
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      if (length + row.value.byteLength > LIMIT) throw new Error('lnreader-extension-package');
      buffer.set(row.value, length);
      length += row.value.length;
    }
    if (!length) throw new Error('lnreader-extension-package');
    const bytes = buffer.subarray(0, length);
    const script = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(bytes);
    if (!script.trim() || script.includes('\x00')) throw new Error('lnreader-extension-package');
    const checksum = await crypto.subtle.digest('SHA-256', bytes);
    const sha256 = Array.from(new Uint8Array(checksum), byte => byte.toString(16).padStart(2, '0')).join('');
    return { script, sha256, byteLength: length };
  } finally { await reader.cancel().catch(() => undefined); reader.releaseLock(); }
}
