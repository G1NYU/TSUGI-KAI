import { appBridge } from '@/lib/hosts/shell/bridge';

export { pocketVoice, type PocketVoice } from './reader-pocket-voice';
import type { PocketVoice } from './reader-pocket-voice';

export type PocketStatus = { supported: boolean; installed: boolean; extra: boolean; expanded: boolean };
export const unavailablePocket: PocketStatus = { supported: false, installed: false, extra: false, expanded: false };
type Action =
  | { kind: 'status' | 'install' | 'install-extra' | 'remove' }
  | { kind: 'render'; text: string; voice: PocketVoice };

let serial = 0;
const id = () => 'pocket-' + Date.now() + '-' + ++serial;
const message = (request: string, action: Action | { kind: 'cancel'; target: string }) =>
  ({ type: 'reader-pocket-request', request, action });

function askPocket(action: Action, signal?: AbortSignal): Promise<unknown> {
  const bridge = appBridge();
  if (!bridge?.readerPocket) return Promise.reject(new Error('unsupported'));
  signal?.throwIfAborted();
  const request = id();
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => cancel(new Error('timeout')), action.kind === 'install' ? 510_000 : action.kind === 'install-extra' ? 845_000 : 39_000);
    const stop = bridge.subscribe(value => {
      if (value.type !== 'reader-pocket-result' || value.request !== request) return;
      clear();
      if (value.error) reject(new Error(value.error));
      else resolve(value.data);
    });
    function clear() { clearTimeout(timeout); stop(); signal?.removeEventListener('abort', abort); }
    function cancel(reason: unknown) {
      clear();
      try { bridge?.send(message(id(), { kind: 'cancel', target: request })); } catch { /* Already closed. */ }
      reject(reason);
    }
    function abort() { cancel(signal?.reason); }
    signal?.addEventListener('abort', abort, { once: true });
    try { bridge.send(message(request, action)); } catch (error) { clear(); reject(error); }
  });
}

export async function inspectPocket(): Promise<PocketStatus | null> {
  if (!appBridge()?.readerPocket) return null;
  try {
    const info = await askPocket({ kind: 'status' }) as Partial<PocketStatus> | null;
    const supported = info?.supported === true;
    const installed = supported && info.installed === true;
    return { supported, installed, extra: installed && info.extra === true, expanded: installed && info.expanded === true };
  } catch { return unavailablePocket; }
}

export const installPocket = (signal: AbortSignal) => askPocket({ kind: 'install' }, signal);
export const installExtraPocket = (signal: AbortSignal) => askPocket({ kind: 'install-extra' }, signal);
export const removePocket = () => askPocket({ kind: 'remove' });

export async function renderPocket(text: string, voice: PocketVoice, signal: AbortSignal): Promise<Float32Array<ArrayBuffer>> {
  let reply: { pcm?: unknown } | null = null;
  const until = performance.now() + 1800;
  do {
    try {
      reply = await askPocket({ kind: 'render', text, voice }, signal) as { pcm?: unknown } | null;
      break;
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'busy' || performance.now() >= until) throw error;
      await new Promise(resolve => setTimeout(resolve, 70));
      signal.throwIfAborted();
    }
  } while (true);
  const pcm = reply?.pcm;
  if (typeof pcm !== 'string' || pcm.length > 4_800_000) throw Error('bad-audio');
  const bytes = atob(pcm);
  if (!bytes.length || bytes.length % 2 !== 0 || bytes.length > 3_600_000) throw Error('bad-audio');
  const result = new Float32Array(bytes.length / 2);
  for (let i = 0; i < bytes.length; i += 2) {
    const sample = bytes.charCodeAt(i) | bytes.charCodeAt(i + 1) << 8;
    result[i / 2] = (sample & 0x8000 ? sample - 0x10000 : sample) / 32768;
  }
  return result;
}
