import { appBridge } from '@/lib/hosts/shell/bridge';
import { storiesEnabledNow } from './story-preferences';
import type { StoryRequest } from './story-state';

// A renderer reload can reset a local counter while native grants are still alive.
// Use a fresh request identity for each operation, including across reloads.
function requestId(prefix: string): string {
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  return prefix + Array.from(bytes, byte => byte.toString(16).padStart(2, '0')).join('');
}
/** The same request identity is used to stop the native catalogue worker.
 * The request is metadata-only and never selects or downloads a stream. */
export function requestStoryCatalogue(target: StoryRequest, signal: AbortSignal): Promise<unknown> {
  const bridge = appBridge();
  if (!bridge?.storyCatalogue || !storiesEnabledNow() || signal.aborted)
    return Promise.reject(new DOMException('', 'AbortError'));
  const request = requestId('stories-');
  return new Promise((resolve, reject) => {
    let done = false;
    let unsubscribe = () => {};
    const finish = (cancel: boolean) => {
      if (done) return false;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      unsubscribe();
      if (cancel) {
        try { bridge.send({type:'youtube-music-request', request, operation:'story-stop', value:''}); }
        catch { /* The native request is independently time-bounded. */ }
      }
      return true;
    };
    const abort = () => {
      if (finish(true)) reject(new DOMException('', 'AbortError'));
    };
    const timer = setTimeout(() => {
      if (finish(true)) reject(Error('story-search-timeout'));
    }, 35_000);
    unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'youtube-music-result' || message.request !== request) return;
      if (!finish(false)) return;
      if (message.error || message.data == null) reject(Error('story-search-failed'));
      else resolve(message.data);
    });
    signal.addEventListener('abort', abort, {once:true});
    if (signal.aborted || !storiesEnabledNow()) { abort(); return; }
    try { bridge.send({type:'youtube-music-request', request, operation:'stories', value:target}); }
    catch { if (finish(true)) reject(Error('story-search-failed')); }
  });
}

/** Explicit visual-story resolver, never the YouTube Music audio operation. */
export function requestStoryVideo(id: string, signal: AbortSignal): Promise<{url:string; originalLanguage?:string}|null> {
  const bridge = appBridge();
  if (!bridge?.storyCatalogue || !storiesEnabledNow() || signal.aborted || !/^[A-Za-z0-9_-]{11}$/.test(id)) return Promise.resolve(null);
  const request = requestId('story-video-');
  return new Promise((resolve, reject) => {
    let done = false;
    let unsubscribe = () => {};
    const finish = (cancel: boolean) => {
      if (done) return false;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      unsubscribe();
      if (cancel) {
        try { bridge.send({type:'youtube-music-request', request, operation:'story-stop', value:''}); }
        catch { /* A native in-flight HTTP call has its own finite deadline. */ }
      }
      return true;
    };
    const abort = () => {
      if (finish(true)) reject(new DOMException('', 'AbortError'));
    };
    const timer = setTimeout(() => {
      if (finish(true)) reject(Error('story-video-timeout'));
    }, 55_000);
    unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'youtube-resolved' || message.request !== request) return;
      const accepted = !signal.aborted && storiesEnabledNow() && !!message.url && /^https:\/\/tsugi-story\.invalid\/play\/[1-9]\d*$/.test(message.url);
      if (!finish(!accepted)) return;
      resolve(accepted && message.url ? {url:message.url, originalLanguage:message.originalLanguage} : null);
    });
    signal.addEventListener('abort', abort, {once:true});
    if (signal.aborted || !storiesEnabledNow()) { abort(); return; }
    try { bridge.send({type:'youtube-music-request', request, operation:'story-play', value:id}); }
    catch { if (finish(true)) reject(Error('story-video-failed')); }
  });
}
