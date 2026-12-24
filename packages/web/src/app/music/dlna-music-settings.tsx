import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { INK_STATIONS, inkStation } from '@/lib/music/ink';
import { requestMusicDlna, supportsMusicDlna, type DlnaStatus } from '@/lib/hosts/shell/music-dlna';
import { PlayerSettingChoice } from './player-setting-choice';

type Action = Parameters<typeof requestMusicDlna>[0];

export function DlnaMusicSettings({ stationId }: { stationId?: string }) {
  const available = supportsMusicDlna();
  const [status, setStatus] = React.useState<DlnaStatus>();
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState('');
  const [scanned, setScanned] = React.useState(false);
  const [device, setDevice] = React.useState('');
  const [station, setStation] = React.useState(inkStation(stationId)?.id ?? INK_STATIONS[0].id);
  React.useEffect(() => {
    if (!available) return;
    let current = true;
    // Status reads memory only. Do not start SSDP while mounting or opening Settings.
    setPending(true);
    void requestMusicDlna({ kind: 'status' }).then(next => {
      if (current) setStatus(next);
    }, cause => {
      if (current) setError(cause.message);
    }).finally(() => {
      if (current) setPending(false);
    });
    return () => { current = false; };
  }, [available]);
  if (!available) return null;
  const selected = status?.devices.find(row => row.id === device);
  const chosenStation = inkStation(station);
  const chosenStationName = chosenStation?.name;
  const speakerName = selected?.name;
  const activeStationName = inkStation(status?.active?.station)?.name;
  const activeSpeakerName = status?.active?.device.name;
  async function act(action: Action) {
    setPending(true);
    setError('');
    if (action.kind === 'scan') {
      setScanned(false);
      setDevice('');
      setStatus(previous => previous && { ...previous, devices: [] });
    }
    try {
      setStatus(await requestMusicDlna(action));
      if (action.kind === 'scan') setScanned(true);
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : t`Speaker controls are unavailable.`);
    } finally { setPending(false); }
  }
  return <section className="tsugi-source-section" data-ui="dlna-music-settings" aria-label={t`DLNA speakers`}>
    <h3 className="tsugi-settings-section-header"><Trans>DLNA speakers</Trans></h3>
    <p className="text-sm text-[--tsugi-muted]"><Trans>Send public INK radio to a compatible speaker or TV on a network you trust. Your local player and files stay on this PC.</Trans></p>
    {status?.active ? <>
      <p role="status" className="text-sm">
        <Trans>Cast started: {activeStationName} on <bdi>{activeSpeakerName}</bdi>.</Trans>
      </p>
      <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => void act({ kind: 'stop' })}><Trans>Stop casting</Trans></button>
    </> : <>
      <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => void act({ kind: 'scan' })}><Trans>Find speakers</Trans></button>
      {scanned && !status?.devices.length && <p role="status" className="text-sm"><Trans>No DLNA speakers found. Check that the speaker is on the same network and supports DLNA playback.</Trans></p>}
      {!!status?.devices.length && <div className="tsugi-player-setting-fields">
        <PlayerSettingChoice name={t`Speaker`} label={t`Speaker`} value={device} onValueChange={value => { setDevice(value); setError(''); }} disabled={pending}>
          <option value="">{t`Choose a speaker`}</option>
          {status.devices.map(({ id, name, address }) => <option value={id} key={id}>{t`${name} (${address})`}</option>)}
        </PlayerSettingChoice>
        <PlayerSettingChoice name={t`Public station`} label={t`Public station`} value={station} onValueChange={value => {
          const next = inkStation(value);
          if (next) { setStation(next.id); setError(''); }
        }} disabled={pending}>
          {INK_STATIONS.map(row => <option value={row.id} key={row.id}>{row.name}</option>)}
        </PlayerSettingChoice>
        {selected && chosenStation && <button type="button" className="tsugi-read-action" disabled={pending}
          onClick={() => void act({ kind: 'cast', device: selected.id, station })}>
          <span className="min-w-0 break-words"><Trans>Cast {chosenStationName} to <bdi>{speakerName}</bdi></Trans></span>
        </button>}
      </div>}
    </>}
    {pending && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans>Working with DLNA speakers…</Trans></p>}
    {error && <p role="alert" className="text-sm">{error}</p>}
  </section>;
}
