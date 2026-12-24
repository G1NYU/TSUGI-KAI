import { storage } from '../storage';

export const CUSTOM_MASCOT_SLOTS = ['custom', 'custom-2', 'custom-3', 'custom-4'] as const;
export type CustomMascotSlot = typeof CUSTOM_MASCOT_SLOTS[number];
export type MascotMode = 'off' | 'builtin' | CustomMascotSlot;
export function isCustomMascot(value: unknown): value is CustomMascotSlot {
  return typeof value === 'string' && (CUSTOM_MASCOT_SLOTS as readonly string[]).includes(value);
}
export const SEEK_THEMES = ['pixel','wave','wave-line','regular','dots','ferric','glass','splice','kinetic-soundwave','heatmap-energy-ribbon','frosted'] as const;
export type SeekTheme = typeof SEEK_THEMES[number];
export const DEFAULT_SEEK_THEME: SeekTheme = 'kinetic-soundwave';
export const TRANSPORT_THEMES = ['classic', 'trace', 'mercury', 'keys', 'halo', 'split', 'rocker', 'clutch', 'float', 'prism', 'inkline', 'frosted'] as const;
export type TransportTheme = typeof TRANSPORT_THEMES[number];
export const DEFAULT_TRANSPORT_THEME: TransportTheme = 'inkline';
function isTransportTheme(value: unknown): value is TransportTheme {
  return typeof value === 'string' && (TRANSPORT_THEMES as readonly string[]).includes(value);
}
export function parseTransportTheme(value: unknown): TransportTheme {
  return isTransportTheme(value) ? value : DEFAULT_TRANSPORT_THEME;
}
export function musicTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '0:00';
  const n = Math.floor(value);
  return `${Math.floor(n / 60)}:${String(n % 60).padStart(2, '0')}`;
}
export function parseSeekTheme(value: unknown): SeekTheme {
  // Retire Phantom without resetting an existing profile to the default.
  if (value === 'phantom') return 'wave-line';
  return typeof value === 'string' && (SEEK_THEMES as readonly string[]).includes(value) ? value as SeekTheme : DEFAULT_SEEK_THEME;
}
export function parseSeekColor(value: unknown): string | undefined {
  return typeof value === 'string' && value.length === 7 && /^#[a-f\d]{6}$/i.test(value) ? value.toLowerCase() : undefined;
}

/** Black or white, whichever contrasts better with a custom Splice label. */
export function seekColorInk(hex: string): '#000000' | '#ffffff' {
  const component = (offset: number) => {
    const s = Number.parseInt(hex.slice(offset, offset + 2), 16) / 255;
    return s <= .04045 ? s / 12.92 : ((s + .055) / 1.055) ** 2.4;
  };
  return .2126 * component(1) + .7152 * component(3) + .0722 * component(5) >= .179
    ? '#000000' : '#ffffff';
}

export type FrostedChoice = 'frosted';
export const parseFrostedChoice = (value: unknown): FrostedChoice | undefined => value === 'frosted' ? value : undefined;
export type PlayerVisuals = { surfaceTheme?: FrostedChoice; volumeTheme?: FrostedChoice; seekMotion: boolean; seekTheme: SeekTheme; seekColor?: string; transportTheme?: TransportTheme; mascot: MascotMode };
export const PLAYER_VISUALS_KEY = 'tsugi-player-visuals-v1';
export function parsePlayerVisuals(value: unknown): PlayerVisuals {
  const item = value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<PlayerVisuals> : {};
  const seekColor = parseSeekColor(item.seekColor);
  // Omitted preferences use the current default; an explicit choice survives
  // a future default change even if it matches today's default.
  const transportTheme = isTransportTheme(item.transportTheme) ? item.transportTheme : undefined;
  return { ...(parseFrostedChoice(item.surfaceTheme) ? { surfaceTheme: 'frosted' as const } : {}), ...(parseFrostedChoice(item.volumeTheme) ? { volumeTheme: 'frosted' as const } : {}), ...(seekColor ? { seekColor } : {}), ...(transportTheme ? { transportTheme } : {}), seekMotion: item.seekMotion === undefined || item.seekMotion === true, seekTheme: parseSeekTheme(item.seekTheme),
    mascot: item.mascot === 'builtin' || isCustomMascot(item.mascot) ? item.mascot : 'off' };
}
// The Frosted Glass rollout intentionally changes only the four material
// controls once, including existing installations. Subsequent choices are
// independent and durable; mascots, motion and playback settings are untouched.
export const FROSTED_ROLLOUT_KEY = 'tsugi-frosted-player-rollout-v1';
export const FROSTED_NOTICE_KEY = 'tsugi-frosted-player-notice-v1';
export function frostedPlayerVisuals(prefs: PlayerVisuals): PlayerVisuals {
  return {...prefs, surfaceTheme:'frosted', volumeTheme:'frosted', transportTheme:'frosted', seekTheme:'frosted', seekColor:undefined};
}
export function readPlayerVisuals(): PlayerVisuals {
  const raw = storage.get(PLAYER_VISUALS_KEY);
  const prefs = parsePlayerVisuals(raw);
  if (raw !== null && storage.get(FROSTED_ROLLOUT_KEY) === true) return prefs;
  const next = frostedPlayerVisuals(prefs);
  savePlayerVisuals(next);
  return next;
}
export function savePlayerVisuals(value: PlayerVisuals): boolean {
  const normalized = parsePlayerVisuals(value);
  storage.set(PLAYER_VISUALS_KEY, normalized);
  const stored = storage.get(PLAYER_VISUALS_KEY);
  if (stored === null) return false;
  const saved = parsePlayerVisuals(stored);
  const ok = saved.seekMotion === value.seekMotion && saved.seekTheme === value.seekTheme &&
    saved.surfaceTheme === normalized.surfaceTheme && saved.volumeTheme === normalized.volumeTheme &&
    saved.seekColor === normalized.seekColor && saved.transportTheme === normalized.transportTheme && saved.mascot === value.mascot;
  if (!ok) return false;
  // Write the marker only after the actual preference record has been verified.
  if (storage.get(FROSTED_ROLLOUT_KEY) !== true) storage.set(FROSTED_ROLLOUT_KEY, true);
  return storage.get(FROSTED_ROLLOUT_KEY) === true;
}

export const MAX_MASCOT_BYTES = 4 * 1024 * 1024;
export const MAX_MASCOT_EDGE = 1024;
const POSTER_EDGE = 256;
export type MascotImageInfo = { type: 'image/png' | 'image/webp' | 'image/gif'; width: number; height: number };
export type MascotRecord = { image: Blob; poster: Blob; label?: string };
export type MascotLibrary = Partial<Record<CustomMascotSlot, MascotRecord>>;
const mascotLabel = (label: unknown): string | undefined => typeof label === 'string'
  ? label.replace(/[\p{Cc}\p{Cf}]/gu, '').trim().slice(0, 60) || undefined : undefined;
const ascii = (bytes: Uint8Array, at: number, value: string) =>
  at >= 0 && at + value.length <= bytes.length && [...value].every((char, i) => bytes[at+i] === char.charCodeAt(0));
/** Inspect bounded raster dimensions before invoking a browser decoder. The
 * decoder still has to validate the full image; extensions/MIME are not trust. */
export function mascotImageInfo(bytes: Uint8Array, maxEdge = MAX_MASCOT_EDGE, maxBytes = MAX_MASCOT_BYTES): MascotImageInfo | null {
  if (bytes.length < 10 || bytes.length > maxBytes) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let result: MascotImageInfo | null = null;
  if (bytes.length >= 33 && bytes[0] === 137 && ascii(bytes,1,'PNG') &&
      bytes[4] === 13 && bytes[5] === 10 && bytes[6] === 26 && bytes[7] === 10 &&
      view.getUint32(8) === 13 && ascii(bytes,12,'IHDR')) {
    result = { type:'image/png', width:view.getUint32(16), height:view.getUint32(20) };
  // eslint-disable-next-line lingui/no-unlocalized-strings -- binary GIF signatures, not display text
  } else if (ascii(bytes,0,'GIF87a') || ascii(bytes,0,'GIF89a')) {
    result = { type:'image/gif', width:view.getUint16(6,true), height:view.getUint16(8,true) };
  } else if (bytes.length >= 25 && ascii(bytes,0,'RIFF') && ascii(bytes,8,'WEBP') &&
      view.getUint32(4,true) + 8 === bytes.length) {
    const chunk = view.getUint32(16,true);
    if (chunk + 20 > bytes.length) return null;
    if (ascii(bytes,12,'VP8X') && chunk === 10) {
      const size24 = (at: number) => 1 + bytes[at] + 256*bytes[at+1] + 65536*bytes[at+2];
      result = { type:'image/webp', width:size24(24), height:size24(27) };
    } else if (ascii(bytes,12,'VP8L') && chunk >= 5 && bytes[20] === 0x2f) {
      const bits = view.getUint32(21,true);
      result = { type:'image/webp', width:(bits & 0x3fff)+1, height:((bits >>> 14) & 0x3fff)+1 };
    } else if (ascii(bytes,12,'VP8 ') && chunk >= 10 && bytes[23] === 0x9d &&
        bytes[24] === 1 && bytes[25] === 0x2a) {
      result = { type:'image/webp', width:view.getUint16(26,true) & 0x3fff, height:view.getUint16(28,true) & 0x3fff };
    }
  }
  return result && result.width > 0 && result.height > 0 &&
    result.width <= maxEdge && result.height <= maxEdge ? result : null;
}

async function imageInfo(blob: Blob): Promise<MascotImageInfo> {
  if (!(blob instanceof Blob) || blob.size < 10 || blob.size > MAX_MASCOT_BYTES) throw new Error('invalid mascot size');
  const info = mascotImageInfo(new Uint8Array(await blob.arrayBuffer()));
  if (!info) throw new Error('invalid mascot image');
  return info;
}
export async function prepareMascot(file: Blob, label?: string): Promise<MascotRecord> {
  const info = await imageInfo(file);
  const image = new Blob([file], {type:info.type});
  const bitmap = await createImageBitmap(image);
  try {
    if (bitmap.width !== info.width || bitmap.height !== info.height) throw new Error('invalid decoded dimensions');
    const scale = Math.min(1, POSTER_EDGE/bitmap.width, POSTER_EDGE/bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1,Math.round(bitmap.width*scale));
    canvas.height = Math.max(1,Math.round(bitmap.height*scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('image rendering unavailable');
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    const poster = await new Promise<Blob>((resolve,reject) => canvas.toBlob(value => value ? resolve(value) : reject(new Error('poster unavailable')), 'image/png'));
    await imageInfo(poster);
    return {image, poster, label: mascotLabel(label)};
  } finally { bitmap.close(); }
}

const DB = 'tsugi-player-mascot-v1';
function openMascot(): Promise<IDBDatabase> {
  return new Promise((resolve,reject) => {
    const request = indexedDB.open(DB,1);
    request.onupgradeneeded = () => request.result.createObjectStore('assets');
    request.onerror = () => reject(request.error);
    let blocked = false;
    request.onblocked = () => { blocked = true; reject(new Error('mascot database blocked')); };
    request.onsuccess = () => {
      const db = request.result;
      if (blocked) { db.close(); return; }
      db.onversionchange = () => db.close();
      resolve(db);
    };
  });
}
async function validMascot(record: unknown): Promise<MascotRecord> {
  if (!record || typeof record !== 'object') throw new Error('invalid mascot record');
  const {image, poster, label} = record as Partial<MascotRecord>;
  if (!(image instanceof Blob) || !(poster instanceof Blob)) throw new Error('invalid mascot record');
  const [a,b] = await Promise.all([imageInfo(image),imageInfo(poster)]);
  if (image.type !== a.type || poster.type !== 'image/png' || b.type !== 'image/png' || b.width > POSTER_EDGE || b.height > POSTER_EDGE)
    throw new Error('invalid mascot record');
  return {image, poster, label: mascotLabel(label)};
}

export async function readMascots(): Promise<{ library: MascotLibrary; unavailable: CustomMascotSlot[] }> {
  const db = await openMascot();
  try {
    const rows = await new Promise<unknown[]>((resolve,reject) => {
      const tx = db.transaction('assets','readonly');
      const store = tx.objectStore('assets');
      const requests = CUSTOM_MASCOT_SLOTS.map(slot => store.get(slot));
      tx.oncomplete = () => resolve(requests.map(request => request.result));
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
    });
    const library: MascotLibrary = {};
    const unavailable: CustomMascotSlot[] = [];
    await Promise.all(CUSTOM_MASCOT_SLOTS.map(async (slot, index) => {
      if (rows[index] == null) return;
      try { library[slot] = await validMascot(rows[index]); }
      catch { unavailable.push(slot); }
    }));
    return { library, unavailable };
  } finally { db.close(); }
}

export async function writeMascots(entries: ReadonlyMap<CustomMascotSlot, MascotRecord | null>): Promise<void> {
  const validated = await Promise.all([...entries].map(async ([slot, record]) => {
    if (!isCustomMascot(slot)) throw new Error('invalid mascot slot');
    return [slot, record === null ? null : await validMascot(record)] as const;
  }));
  const db = await openMascot();
  try {
    await new Promise<void>((resolve,reject) => {
      const tx = db.transaction('assets','readwrite');
      tx.oncomplete = () => resolve();
      tx.onabort = () => reject(tx.error);
      tx.onerror = () => reject(tx.error);
      const store = tx.objectStore('assets');
      for (const [slot, record] of validated) {
        if (record) store.put(record, slot);
        else store.delete(slot);
      }
    });
  } finally { db.close(); }
}

export type NativeMotionSample = {level:number;at:number};
export function nativeMotionLevel(sample: NativeMotionSample | null | undefined, now: number): number {
  if (!sample || !Number.isFinite(sample.level) || !Number.isFinite(sample.at) ||
      !Number.isFinite(now) || now < sample.at || now-sample.at >= 650) return 0;
  return Math.min(1,Math.max(0,sample.level));
}
export function pcmMotionLevel(samples: Uint8Array): number {
  if (!samples.length) return 0;
  let sum = 0;
  for (const sample of samples) sum += ((sample-128)/128)**2;
  return Math.min(1,Math.sqrt(sum/samples.length));
}
