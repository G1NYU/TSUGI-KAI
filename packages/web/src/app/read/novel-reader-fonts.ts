/** Novel fonts are local files only. A separate bounded store prevents a font
 * removal here from changing subtitle or EPUB settings. */
const NOVEL_FONT_BYTES = 24 * 1024 * 1024;
const TOTAL_BYTES = 64 * 1024 * 1024;
const MAX_FONTS = 8;
const STORE = 'fonts';
const META = 'meta';
const FONT_EXT = /\.(?:ttf|otf|woff2)$/i;

export type NovelFont = { id: string; label: string };
type FontRecord = NovelFont & { bytes: ArrayBuffer; size: number };
let database: Promise<IDBDatabase> | undefined;
const loadedFonts = new Map<string, Promise<FontFace>>();

function openFonts() {
  if (!database) {
    database = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('tsugi-novel-reader-fonts-v1', 1);
      request.onupgradeneeded = () => {
        const store = request.result.createObjectStore(STORE, { keyPath: 'id' });
        store.createIndex(META, ['label', 'id', 'size']);
      };
      request.onerror = () => reject(request.error);
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); database = undefined; };
        resolve(db);
      };
    }).catch(error => { database = undefined; throw error; });
  }
  return database;
}

async function readFonts<T>(issue: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await openFonts();
  return new Promise((resolve, reject) => {
    const request = issue(db.transaction(STORE).objectStore(STORE));
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

const FONT_FAMILY_PREFIX = 'TsugiNovel-';
const family = (id: string) => FONT_FAMILY_PREFIX + id;
export const novelFontId = (value: unknown) =>
  typeof value === 'string' ? /^upload-([a-f0-9]{64})$/.exec(value)?.[1] : undefined;
export const novelFontStack = (value: unknown) => {
  const id = novelFontId(value);
  return id ? '"' + family(id) + '", system-ui, sans-serif' : undefined;
};

function scanMetadata(store: IDBObjectStore, result: (rows: Array<NovelFont & { size: number }>) => void) {
  const request = store.index(META).openKeyCursor();
  const rows: Array<NovelFont & { size: number }> = [];
  request.onsuccess = () => {
    const cursor = request.result;
    if (!cursor || rows.length === MAX_FONTS) { result(rows); return; }
    const key = cursor.key;
    if (Array.isArray(key) && typeof key[0] === 'string' && typeof key[1] === 'string' && typeof key[2] === 'number') {
      rows.push({ label: key[0], id: key[1], size: key[2] });
    }
    cursor.continue();
  };
}

export async function listNovelFonts(): Promise<NovelFont[]> {
  const db = await openFonts();
  return new Promise((resolve, reject) => {
    const transaction = db.transaction(STORE);
    transaction.onabort = () => reject(transaction.error ?? Error('font-store'));
    scanMetadata(transaction.objectStore(STORE), rows => resolve(rows.map(({ label, id }) => ({ label, id }))));
  });
}

/** The family identifier consists solely of a content digest, not a filename. */
export async function importNovelFont(file: File): Promise<NovelFont> {
  if (!FONT_EXT.test(file.name)) throw Error('font-format');
  if (file.size < 12 || file.size > NOVEL_FONT_BYTES) throw Error('font-size');
  const bytes = await file.arrayBuffer();
  const id = Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256', bytes)),
    octet => octet.toString(16).padStart(2, '0')).join('');
  const label = file.name.replace(FONT_EXT, '').replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 100) || id.slice(0, 8);
  const face = await new FontFace(family(id), bytes).load().catch(() => { throw Error('font-format'); });
  const db = await openFonts();
  const saved = await new Promise<NovelFont>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
    const lookup = store.get(id);
    let result: NovelFont = { id, label };
    let limit = false;
    lookup.onsuccess = () => {
      const prior: FontRecord | undefined = lookup.result;
      if (prior) { result = { id, label: prior.label }; return; }
      scanMetadata(store, rows => {
        const used = rows.reduce((total, entry) => total + entry.size, 0);
        if (rows.length >= MAX_FONTS || used + bytes.byteLength > TOTAL_BYTES) {
          limit = true; transaction.abort(); return;
        }
        store.add({ id, label, bytes, size: bytes.byteLength } satisfies FontRecord);
      });
    };
    transaction.oncomplete = () => resolve(result);
    transaction.onabort = () => reject(limit ? Error('font-limit') : transaction.error ?? Error('font-store'));
  });
  if (!loadedFonts.has(id)) {
    document.fonts.add(face);
    loadedFonts.set(id, Promise.resolve(face));
  }
  return saved;
}

export async function prepareNovelFont(value: unknown): Promise<void> {
  const id = novelFontId(value);
  if (!id) return;
  let load = loadedFonts.get(id);
  if (!load) {
    load = readFonts<FontRecord | undefined>(store => store.get(id)).then(async row => {
      if (!row || !(row.bytes instanceof ArrayBuffer) || row.bytes.byteLength > NOVEL_FONT_BYTES) throw Error('font-missing');
      const face = await new FontFace(family(id), row.bytes).load();
      if (loadedFonts.get(id) === load) document.fonts.add(face);
      return face;
    }).catch(error => {
      if (loadedFonts.get(id) === load) loadedFonts.delete(id);
      throw error;
    });
    loadedFonts.set(id, load);
  }
  await load;
}

export async function removeNovelFont(id: string): Promise<void> {
  const db = await openFonts();
  await new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).delete(id);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error ?? Error('font-store'));
  });
  const face = loadedFonts.get(id);
  loadedFonts.delete(id);
  void face?.then(value => requestAnimationFrame(() => { document.fonts.delete(value); }), () => {});
}
