/* eslint-disable lingui/no-unlocalized-strings -- storage keys, MIME types and error codes. */
import { useEffect, useState } from 'react';
import { avatarImageInfo } from './watch-profile-avatar';

export const HOME_BACKGROUND_MB = 10;
export const HOME_BACKGROUND_EDGE = 4096;
const MAX_BYTES = HOME_BACKGROUND_MB * 1024 * 1024;
const CHANGE = 'tsugi-home-background-change';

export async function prepareHomeBackground(file: Blob): Promise<Blob> {
  if (!file.size || file.size > MAX_BYTES) throw Error('size');
  const info = avatarImageInfo(new Uint8Array(await file.arrayBuffer()), MAX_BYTES, HOME_BACKGROUND_EDGE);
  if (!info) throw Error('image');
  const bitmap = await createImageBitmap(new Blob([file], { type: info.type })).catch(() => { throw Error('image'); });
  try {
    if (Math.max(bitmap.width, bitmap.height) > HOME_BACKGROUND_EDGE) throw Error('image');
    const canvas = document.createElement('canvas');
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const context = canvas.getContext('2d');
    if (!context) throw Error('image');
    context.drawImage(bitmap, 0, 0);
    // Keep only decoded pixels: no source metadata, animation, or original file path.
    return await new Promise((resolve, reject) => {
      canvas.toBlob(blob => blob && blob.size <= MAX_BYTES ? resolve(blob) : reject(Error('image')), 'image/webp', .88);
    });
  } finally { bitmap.close(); }
}

function openBackgroundStore(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open('tsugi-home-background-v1', 1);
    request.onupgradeneeded = () => request.result.createObjectStore('background');
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

async function backgroundRecord(next?: Blob | null): Promise<Blob | null> {
  const db = await openBackgroundStore();
  try {
    return await new Promise((resolve, reject) => {
      const transaction = db.transaction('background', next === undefined ? 'readonly' : 'readwrite');
      const store = transaction.objectStore('background');
      const request = next === undefined ? store.get('home') : next === null ? store.delete('home') : store.put(next, 'home');
      transaction.onabort = () => reject(transaction.error ?? Error('storage'));
      transaction.oncomplete = () => {
        const value: unknown = request.result;
        resolve(value instanceof Blob && value.size > 0 && value.size <= MAX_BYTES &&
          (value.type === 'image/webp' || value.type === 'image/png') ? value : null);
      };
    });
  } finally { db.close(); }
}

export async function saveHomeBackground(background: Blob | null) {
  await backgroundRecord(background);
  window.dispatchEvent(new Event(CHANGE));
}

export function useHomeBackground(enabled = true) {
  const [url, setUrl] = useState<string | null>(null);
  useEffect(() => {
    if (!enabled) return;
    let active = true;
    let revision = 0;
    let current: string | null = null;
    const sync = async () => {
      const version = ++revision;
      const image = await backgroundRecord().catch(() => null);
      if (!active || version !== revision) return;
      if (current) URL.revokeObjectURL(current);
      current = image ? URL.createObjectURL(image) : null;
      setUrl(current);
    };
    void sync();
    window.addEventListener(CHANGE, sync);
    return () => {
      active = false;
      window.removeEventListener(CHANGE, sync);
      if (current) URL.revokeObjectURL(current);
    };
  }, [enabled]);
  return enabled ? url : null;
}
