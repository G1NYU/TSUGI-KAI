import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { appBridge, ask, type ShellAnswer } from '@/lib/hosts/shell/bridge';
import { DEFAULT_NATIVE_OUTPUT, type NativeMusicOutput } from '@/lib/music/native-output';
import { PlayerSettingChoice } from './player-setting-choice';

type OutputInventory = ShellAnswer<'music-audio-outputs'>;
const EMPTY: OutputInventory['devices'] = [];

export function NativeMusicOutputSettings({ value, onChange }: {
  value: NativeMusicOutput;
  onChange(next: NativeMusicOutput): void;
}) {
  const available = !!appBridge()?.nativeMusicOutputs;
  const [inventory, setInventory] = React.useState<OutputInventory>();
  const [running, setRunning] = React.useState(false);
  const [version, reload] = React.useReducer(n => n + 1, 0);
  React.useEffect(() => {
    if (!available) return;
    let active = true;
    const request = crypto.randomUUID();
    setRunning(true);
    void ask({ type: 'music-audio-outputs', request }, 'music-audio-outputs', {
      matches: answer => answer.request === request, timeoutMs: 8_000,
    }).then(response => {
      if (active) setInventory(response);
    }, () => {
      if (active) setInventory({ type:'music-audio-outputs', request, devices:[], error:t`Windows audio devices could not be listed.` });
    }).finally(() => { if (active) setRunning(false); });
    return () => { active = false; };
  },[available, version]);
  if (!available) return null;
  const devices = inventory?.devices ?? EMPTY;
  const selected = value.mode === 'default' ? '' : value.device;
  const unavailable = !!selected && !devices.some(device => device.id === selected);
  const system = 'system';
  return <>
    <PlayerSettingChoice name={t`Windows output device`} label={t`Windows output device`}
      value={selected || system} disabled={running} onValueChange={device => {
        if (device === system) onChange(DEFAULT_NATIVE_OUTPUT);
        else if (devices.some(entry => entry.id === device)) onChange({ mode: selected && value.mode==='wasapi-exclusive' ? 'wasapi-exclusive' : 'wasapi-shared', device });
      }}>
      <option value={system}>{t`System default`}</option>
      {unavailable && <option value={selected} disabled>{t`Selected device unavailable`}</option>}
      {devices.map(device => <option key={device.id} value={device.id}>{device.label}</option>)}
    </PlayerSettingChoice>
    {value.mode !== 'default' && <PlayerSettingChoice name={t`Windows output mode`} label={t`Windows output mode`}
      value={value.mode} disabled={running || unavailable} onValueChange={mode => {
        if (mode === 'wasapi-shared' || mode === 'wasapi-exclusive') onChange({ mode, device: value.device });
      }}>
      <option value="wasapi-shared">{t`WASAPI shared`}</option>
      <option value="wasapi-exclusive">{t`WASAPI exclusive`}</option>
    </PlayerSettingChoice>}
    <p className="text-sm text-[--tsugi-muted]">
      <Trans>Applies to sources using Windows native audio. A selected device never falls back to speakers. Exclusive mode can keep other apps from using that device.</Trans>
    </p>
    <div className="flex flex-wrap items-center gap-2">
      <button type="button" className="tsugi-library-action min-h-11" disabled={running} onClick={reload}><Trans>Refresh devices</Trans></button>
      {running && <span role="status"><Trans>Checking audio devices…</Trans></span>}
    </div>
    {!running && inventory?.error && <p role="status"><Trans>Windows audio devices could not be listed.</Trans></p>}
  </>;
}
