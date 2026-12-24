/* eslint-disable lingui/no-unlocalized-strings -- internal transport policy */
import type Hls from 'hls.js';

/** An addon HLS session may fetch only HTTPS resources on the origin of its
 * issued manifest. No cookies, referrer, redirects or native proxy. */
export function addonHlsRequest(manifestUrl: string, target: string, init: RequestInit = {}): Request {
  const root = new URL(manifestUrl);
  const url = new URL(target);
  if (root.protocol !== 'https:' || url.protocol !== 'https:' || root.origin !== url.origin ||
    root.username || root.password || root.port || url.username || url.password || url.port || url.hash ||
    root.hash || url.href.length > 16384) throw new Error('Unsupported addon HLS resource.');
  const headers = new Headers();
  const range = new Headers(init.headers).get('range');
  if (range) {
    if (!/^bytes=\d+-\d+$/.test(range)) throw new Error('Invalid addon HLS byte range.');
    headers.set('Range', range);
  }
  return new Request(url.href, { method: 'GET', mode: 'cors', credentials: 'omit', redirect: 'error',
    cache: 'no-store', referrerPolicy: 'no-referrer', signal: init.signal, headers });
}

/** Use the existing browser MSE engine, not a native unrestricted URL loader.
 * The cleanup also invalidates a delayed dynamic import on a replaced track. */
export function mountAddonHls(url: string, audio: HTMLAudioElement, onFatal: () => void): () => void {
  let stopped = false;
  let engine: Hls | null = null;
  const ready = () => clearTimeout(timer);
  const dispose = () => {
    if (stopped) return;
    stopped = true;
    clearTimeout(timer);
    audio.removeEventListener('loadeddata', ready);
    engine?.destroy();
    engine = null;
  };
  const fail = () => {
    if (stopped) return;
    dispose();
    onFatal();
  };
  const timer = setTimeout(fail, 30_000);
  audio.addEventListener('loadeddata', ready, { once: true });
  void (async () => {
    addonHlsRequest(url, url);
    const { default: HlsEngine } = await import('hls.js');
    if (stopped) return;
    if (!HlsEngine.isSupported()) throw new Error('Addon HLS is unavailable.');
    const policy = { default: { maxTimeToFirstByteMs: 12_000, maxLoadTimeMs: 25_000,
      timeoutRetry: null, errorRetry: null } };
    engine = new HlsEngine({
      debug: false, progressive: true, enableWorker: false, emeEnabled: false,
      enableInterstitialPlayback: false, lowLatencyMode: false,
      maxBufferLength: 20, maxMaxBufferLength: 30, backBufferLength: 20, maxBufferSize: 8 * 1024 * 1024,
      manifestLoadPolicy: policy, playlistLoadPolicy: policy, fragLoadPolicy: policy, keyLoadPolicy: policy,
      fetchSetup: async (context, init) => addonHlsRequest(url, context.url, init),
      // Fail closed if this browser cannot use the fetch loader.
      xhrSetup: async () => { throw new Error('Addon HLS requires credential-free fetch.'); },
    });
    engine.on(HlsEngine.Events.ERROR, (_event, data) => { if (data.fatal) fail(); });
    engine.attachMedia(audio);
    engine.loadSource(url);
  })().catch(fail);
  return dispose;
}
