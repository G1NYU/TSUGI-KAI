import { appBridge, ask } from './bridge';

export function hasTsugiCommunity(key: string): boolean {
  const bridge = appBridge();
  return bridge?.communityThreads?.includes(key) === true ||
    (bridge?.communityMediaThreads === true &&
      /^(?:source-chapter:[a-f0-9]{64}|manga-chapter:(?:mal|anilist|mangabaka):[1-9]\d{0,9}:(?:0|[1-9]\d{0,6})(?:\.\d{1,4})?|manga:[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}|(?:movie|series):(?:tt\d{1,12}|tmdb:[1-9]\d{0,9})|anime:(?:mal|anilist):[1-9]\d{0,9})$/.test(key));
}

export async function openTsugiCommunity(key: string, context?: string) {
  const request = crypto.randomUUID();
  const result = await ask({ type: 'open-community', request, key, context }, 'open-community-result',
    { matches: response => response.request === request, timeoutMs: 12000 });
  if (!result.opened) throw new Error('community-unavailable');
}
