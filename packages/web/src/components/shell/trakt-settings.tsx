import { useEffect, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { TraktIcon } from '@/components/brand-icons';
import './trakt-settings.css';
import { traktCommand } from '@/lib/hosts/shell/stremio';

type Status = Awaited<ReturnType<typeof traktCommand>>;
type Command = Parameters<typeof traktCommand>[1];

function problem(code: string | null) {
  switch (code) {
    case 'expired': return t`This sign-in code expired. Request a new one.`;
    case 'denied': return t`Trakt sign-in was declined.`;
    case 'reconnect': return t`Trakt needs a new authorization. Disconnect and connect again.`;
    case 'rate-limit': return t`Trakt asked TSUGI to wait before trying again.`;
    case 'queue-full': return t`The queue is full. New completions stay in local Watch history.`;
    case 'store': return t`TSUGI couldn’t save tracking state. Automatic delivery is paused.`;
    case 'review': return '';
    default: return code ? t`Trakt couldn’t complete the request. Local Watch history is unchanged.` : '';
  }
}

export function TraktSettings({profileId}: {profileId: number}) {
  const [status, setStatus] = useState<Status | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(false);
  const [disconnect, setDisconnect] = useState(false);

  useEffect(() => {
    if (busy) return;
    let active = true;
    const autoPoll = !status?.busy && Boolean(status?.device);
    const delay = autoPoll ? Math.max(1000, (status?.device?.pollAfterSeconds ?? 1)*1000) : status ? 1400 : 0;
    const timer = window.setTimeout(() => {
      void traktCommand(profileId,{command:autoPoll?'poll':'status'}).then(next => {
        if (active) setStatus(next);
      }, () => { if (active) setError(true); });
    },delay);
    return () => {active=false; window.clearTimeout(timer);};
  },[status,busy,profileId]);

  async function run(action: Command) {
    if (busy || status?.busy) return;
    setBusy(true);
    setError(false);
    try { setStatus(await traktCommand(profileId,action)); setDisconnect(false); }
    catch { setError(true); }
    finally { setBusy(false); }
  }

  const pending = busy || status?.busy;
  return <section className="space-y-3" data-ui="watch-trakt" aria-label={t`Trakt`}>
    <h4 className="flex items-center gap-2"><TraktIcon className="h-5 w-5"/><Trans>Trakt</Trans></h4>
    <p><Trans>Record the movies and episodes you finish in this Watch profile. Older plays, manual completion marks, and partial playback aren’t sent.</Trans></p>
    {status?.connected ? <>
      <p role="status"><Trans>Connected as</Trans> <strong>{status.name}</strong></p>
      <label className="tsugi-read-row gap-3">
        <span><Trans>Track future completions</Trans></span>
        <input type="checkbox" checked={status.enabled} disabled={pending}
          onChange={event => void run({command:'enable', enabled:event.currentTarget.checked})}/>
      </label>
      {status.queued > 0 && <p className="tsugi-settings-note"><Trans>Waiting to send:</Trans> {status.queued}</p>}
      {status.needsReview && <div className="space-y-2">
        <p role="status"><Trans>A completion couldn’t be confirmed. Check your Trakt history before continuing. TSUGI won’t resend that play.</Trans></p>
        <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => void run({command:'clear-review'})}><Trans>Skip unconfirmed play and resume</Trans></button>
      </div>}
      {disconnect ? <div className="space-y-2">
        <p><Trans>Disconnecting stops updates and removes unsent plays. It doesn’t delete your TSUGI or Trakt history.</Trans></p>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => void run({command:'disconnect'})}><Trans>Confirm disconnect</Trans></button>
          <button type="button" className="tsugi-read-action" onClick={() => setDisconnect(false)}><Trans>Cancel</Trans></button>
        </div>
      </div> : <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => setDisconnect(true)}><Trans>Disconnect</Trans></button>}
    </> : status?.device ? <div className="space-y-3">
      <p><Trans>Enter this code on Trakt. TSUGI will detect approval automatically.</Trans></p>
      <output className="tsugi-trakt-code" aria-label={t`Trakt activation code`}>{status.device.userCode}</output>
      <div className="flex flex-wrap items-center gap-3">
        <a className="tsugi-read-action" href={status.device.verificationUrl} target="_blank" rel="noreferrer"><Trans>Open Trakt authorization</Trans></a>
        <button type="button" className="tsugi-read-action" disabled={pending} onClick={() => void run({command:'cancel'})}><Trans>Cancel sign-in</Trans></button>
      </div>
    </div> : <button type="button" className="tsugi-read-action" disabled={pending || (!status && !error)}
      onClick={() => void run({command:status?'begin':'status'})}>{status ? t`Connect Trakt` : t`Check connection`}</button>}
    {pending && !status?.device && <p className="tsugi-settings-note" role="status"><Trans>Working with Trakt…</Trans></p>}
    {(error || problem(status?.problem ?? null)) && <p role="alert">{error ? t`Couldn’t check Trakt. Try again.` : problem(status?.problem ?? null)}</p>}
    <p><Trans>TSUGI uses Trakt but is not endorsed or certified by Trakt.</Trans></p>
  </section>;
}
