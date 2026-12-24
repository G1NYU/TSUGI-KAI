import { t } from '@lingui/core/macro';
import { appBridge } from './bridge';
import type { InkStation } from '@/lib/music/ink';

type Station = InkStation['id'];
type Device = { id: string; name: string; address: string };
export type DlnaStatus = { devices: Device[]; active: { device: Device; station: Station } | null };
type Action = { kind: 'status' | 'scan' | 'stop' } | { kind: 'cast'; device: string; station: Station };

export function supportsMusicDlna() {
  const bridge = appBridge();
  return bridge?.platform === 'windows' && bridge.musicDlna === true;
}

function errorMessage(code: string | null) {
  switch (code) {
    case 'busy': return t`TSUGI is already connecting to a speaker. Try again in a moment.`;
    case 'scan-failed': return t`The local network could not be scanned. Check the connection and Windows firewall.`;
    case 'scan-required': return t`Scan again before casting to this speaker.`;
    case 'stop-first': return t`Stop the current cast before starting another one.`;
    case 'stop-failed': return t`The speaker did not confirm it stopped. Try again or stop it on the device.`;
    case 'renderer-refused': return t`The speaker would not play this stream. It may not support internet radio or this format.`;
    default: return t`TSUGI could not reach the speaker.`;
  }
}

let sequence = 0;
export function requestMusicDlna(action: Action): Promise<DlnaStatus> {
  const bridge = appBridge();
  if (!bridge || !supportsMusicDlna()) return Promise.reject(new Error(errorMessage(null)));
  const request = 'music-dlna-' + ++sequence;
  return new Promise((resolve, reject) => {
    const finish = (data?: DlnaStatus, error?: string | null) => {
      clearTimeout(timer);
      unsubscribe();
      if (data) resolve(data);
      else reject(new Error(errorMessage(error ?? null)));
    };
    const timer = setTimeout(finish, 13_000);
    const unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'music-dlna-result' || message.request !== request) return;
      finish(message.data ?? undefined, message.error);
    });
    try { bridge.send({ type: 'music-dlna', request, action }); }
    catch { finish(); }
  });
}
