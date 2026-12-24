import { validSubtitleFontName } from '@/lib/settings';
import { appBridge, ask } from './bridge';

export const MAX_SUBTITLE_FONT_BYTES = 4 * 1024 * 1024;
const FONT_ID = /^[a-f0-9]{64}$/;
export function supportsSubtitleFontFiles() {
  const bridge = appBridge();
  return bridge?.platform === 'windows' && bridge.subtitleFontFiles === true;
}

export type FontRef = { id: string; family: string };
type Action = { kind: 'list' } | { kind: 'import'; name: string; data: string } |
  { kind: 'preview' | 'remove'; id: string };

let sequence = 0;
async function request(action: Action) {
  if (!supportsSubtitleFontFiles()) throw Error('font-unavailable');
  const id = 'subtitle-font-' + ++sequence + '-' + Date.now();
  const reply = await ask({ type: 'subtitle-font-request', request: id, action }, 'subtitle-font-result', {
    timeoutMs: 12000,
    matches: message => message.request === id,
  });
  if (reply.error) throw Error(reply.error);
  if (!reply.data || typeof reply.data !== 'object') throw Error('font-response');
  return reply.data;
}

function meta(value: unknown): FontRef {
  if (!value || typeof value !== 'object') throw Error('font-response');
  const { id, family } = value as Record<string, unknown>;
  if (typeof id !== 'string' || !FONT_ID.test(id) || typeof family !== 'string' || !family || !validSubtitleFontName(family)) {
    throw Error('font-response');
  }
  return { id, family };
}

function encode(bytes: ArrayBuffer) {
  const data = new Uint8Array(bytes);
  const chunks: string[] = [];
  for (let i = 0; i < data.length; i += 8192) {
    chunks.push(String.fromCharCode(...data.subarray(i, i + 8192)));
  }
  return btoa(chunks.join(''));
}

export async function importSubtitleFont(file: File) {
  if (!/\.(ttf|otf)$/i.test(file.name)) throw Error('font-format');
  if (file.size < 12 || file.size > MAX_SUBTITLE_FONT_BYTES) throw Error('font-size');
  const bytes = await file.arrayBuffer();
  const previewProbe = new FontFace('TsugiSubtitleImportProbe', bytes);
  await previewProbe.load().catch(() => { throw Error('font-format'); });
  const result = await request({ kind: 'import', name: file.name, data: encode(bytes) });
  return { ...meta(result), bytes };
}

export async function listSubtitleFonts() {
  const result = await request({ kind: 'list' });
  if (!Array.isArray(result) || result.length > 12) throw Error('font-response');
  return result.map(meta);
}

export async function loadSubtitleFont(id: string) {
  if (!FONT_ID.test(id)) throw Error('font-id');
  const result = await request({ kind: 'preview', id }) as Record<string, unknown>;
  if (result.id !== id || typeof result.data !== 'string' ||
      result.data.length > Math.ceil(MAX_SUBTITLE_FONT_BYTES / 3) * 4) throw Error('font-response');
  const raw = atob(result.data);
  const bytes = Uint8Array.from(raw, c => c.charCodeAt(0)).buffer;
  return { ...meta(result), bytes };
}

export async function removeSubtitleFont(id: string) {
  if (!FONT_ID.test(id)) throw Error('font-id');
  if ((await request({ kind: 'remove', id }) as Record<string, unknown>).id !== id) throw Error('font-response');
}
