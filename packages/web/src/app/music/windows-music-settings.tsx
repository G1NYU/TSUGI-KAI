import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { appBridge, type MusicDesktopPreferences, type ShellMessage } from '@/lib/hosts/shell/bridge';
import { PlayerSettingChoice } from './player-setting-choice';

const LETTERS = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ');
type State = Extract<ShellMessage, { type: 'music-desktop-preferences' }>;

export function WindowsMusicSettings() {
  const available = !!appBridge()?.musicDesktopPreferences;
  const [state, setState] = React.useState<State>();
  const [saving, setSaving] = React.useState(false);
  React.useEffect(() => {
    const bridge = appBridge();
    if (!bridge?.musicDesktopPreferences) return;
    const unsubscribe = bridge.subscribe(message => {
      if (message.type !== 'music-desktop-preferences') return;
      setState(message);
      setSaving(false);
    });
    bridge.send({ type: 'get-music-desktop-preferences' });
    return unsubscribe;
  }, []);
  if (!available) return null;
  const preferences = state?.preferences;
  function change(patch: Partial<MusicDesktopPreferences>) {
    if (!preferences || saving) return;
    setSaving(true);
    appBridge()?.send({ type: 'set-music-desktop-preferences', preferences: { ...preferences, ...patch } });
  }
  const shortcuts = [
    ['previousKey', t`Global previous track`],
    ['playPauseKey', t`Global play or pause`],
    ['nextKey', t`Global next track`],
  ] as const;
  const error = state?.error === 'invalid-shortcuts' ? t`Choose a different letter for each shortcut.`
    : state?.error === 'shortcut-conflict' ? t`Windows or another app is already using that shortcut. Choose another letter.`
    : state?.error === 'tray-unavailable' ? t`The Windows notification area is unavailable. Window controls were not changed.`
    : state?.error === 'write-failed' ? t`The Windows settings could not be saved.` : null;
  return <section className="tsugi-source-section" aria-label={t`Windows controls`} data-ui="windows-music-settings">
    <h3 className="tsugi-settings-section-header"><Trans>Windows controls</Trans></h3>
    <p className="text-sm text-[--tsugi-muted]"><Trans>Playback, notification area and background shortcuts.</Trans></p>
    {!preferences ? <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Loading Windows settings…</Trans></p> : <>
      <div className="tsugi-player-setting-fields">
        {([
          ['closeToTray', t`Close to notification area`],
          ['minimizeToTray', t`Minimize to notification area`],
          ['preventSleep', t`Prevent idle sleep while music plays`],
          ['hardwareAcceleration', t`Hardware acceleration`],
        ] as const).map(([field, label]) => <label key={field} className="tsugi-settings-row flex items-center justify-between gap-4 text-sm">
          {label}
          <input type="checkbox" className="tsugi-settings-switch shrink-0"
            checked={preferences[field]} disabled={saving} onChange={event => change({ [field]: event.target.checked })} />
        </label>)}
      </div>
      <p className="mt-3 text-xs leading-5 text-[--tsugi-muted]">
        <Trans>Use Exit TSUGI from the notification area to fully close the app. Keeping music awake does not keep the display on.</Trans>
      </p>
      <p className="mt-2 text-xs leading-5 text-[--tsugi-muted]">
        <Trans>Hardware acceleration applies to the app renderer and floating Music player after a restart.</Trans>
      </p>
      {preferences.hardwareAcceleration !== state?.hardwareAccelerationActive &&
        <p role="status" className="mt-2 text-sm"><Trans>Restart TSUGI to apply the hardware acceleration change.</Trans></p>}
      <div className="tsugi-player-setting-fields mt-4">
        {shortcuts.map(([field, label]) => <PlayerSettingChoice key={field} name={label} label={label}
          value={preferences[field] ?? 'off'} onValueChange={value => change({ [field]: value === 'off' ? null : value })}
          disabled={saving}>
          <option value="off">{t`Off`}</option>
          {LETTERS.map(letter => <option key={letter} value={letter}
            disabled={shortcuts.some(([other]) => other !== field && preferences[other] === letter)}>{t`Ctrl+Alt+${letter}`}</option>)}
        </PlayerSettingChoice>)}
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-[--tsugi-muted]">{error}</p>}
    </>}
  </section>;
}
