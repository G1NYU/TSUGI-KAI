import { appBridge } from './bridge';
import type { YouTubeMusicRequest } from '../../music/youtube-music';

export function supportsYouTubeMusic(): boolean {
  return typeof window !== 'undefined' && appBridge()?.youtubeMusic === true;
}

let sequence = 0;

export const requestYouTubeMusic: YouTubeMusicRequest = (operation, value, signal) => {
  const bridge = typeof window !== 'undefined' ? appBridge() : undefined;
  if (!bridge?.youtubeMusic) return Promise.reject(new Error('This desktop build does not support YouTube Music.'));
  if (signal?.aborted) return Promise.reject(new DOMException('', 'AbortError'));
  const request = 'music-' + ++sequence;
  return new Promise((resolve, reject) => {
    const finish = () => {
      clearTimeout(timer);
      unsubscribe();
      signal?.removeEventListener('abort', abort);
    };
    const abort = () => {
      finish();
      if (operation === 'vpl-load') stopPlaylist();
      reject(new DOMException('', 'AbortError'));
    };
    const stopPlaylist = () => {
      try { bridge.send({ type: 'youtube-music-request', request, operation: 'vpl-stop', value: '' }); }
      catch { /* The desktop bridge is shutting down. */ }
    };
    const timer = setTimeout(() => {
      finish();
      if (operation === 'vpl-load') stopPlaylist();
      reject(new Error('YouTube Music did not answer.'));
    }, operation === 'vpl-load' || operation === 'audio' ? 35_000 : operation === 'lyrics' || operation === 'artist-rd' || operation === 'album-rd' || operation === 'mood-page' || (operation === 'page-open' && value.includes('\ndiscography-')) ? 25_000 : 15_000);
    const unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'youtube-music-result' || message.request !== request) return;
      finish();
      if (message.error || message.data == null) reject(new Error(message.error || 'YouTube Music returned no data.'));
      else resolve(message.data);
    });
    signal?.addEventListener('abort', abort, { once: true });
    try {
      bridge.send({ type: 'youtube-music-request', request, operation, value });
    } catch {
      finish();
      reject(new Error('Could not send YouTube Music request.'));
    }
  });
};
