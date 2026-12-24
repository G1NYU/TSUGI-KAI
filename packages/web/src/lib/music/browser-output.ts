type AudioSinkElement = HTMLMediaElement & { setSinkId?(id: string): Promise<void> };

export function supportsBrowserMusicOutput(): boolean {
  return typeof HTMLMediaElement !== 'undefined' && 'setSinkId' in HTMLMediaElement.prototype &&
    typeof navigator.mediaDevices?.enumerateDevices === 'function';
}

export async function bindMusicOutput(element: AudioSinkElement, id: string): Promise<boolean> {
  if (!id) return true;
  try {
    if (!element.setSinkId) return false;
    await element.setSinkId(id);
    return true;
  } catch {
    return false;
  }
}
