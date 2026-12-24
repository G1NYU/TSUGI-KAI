import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiUserCheck } from 'react-icons/fi';
import { appBridge, bridgeStore } from '@/lib/hosts/shell/bridge';

const accountStatus = bridgeStore('discord-account');

function issue(code: string | null) {
  switch (code) {
    case 'browser': return t`TSUGI couldn’t open your browser. Try connecting again.`;
    case 'port': return t`TSUGI couldn’t open the local sign-in callback. Close other copies of TSUGI and try again.`;
    case 'denied': return t`No account was connected. You can try again whenever you’re ready.`;
    case 'timeout': return t`Sign-in expired. Start a new connection to try again.`;
    case 'network': return t`TSUGI couldn’t reach Discord. Check your connection and try again.`;
    case 'store': return t`TSUGI couldn’t update its protected account storage. Check your connection status before retrying.`;
    case 'revoke': return t`Disconnected from TSUGI. Discord didn’t confirm revocation. To remove access there, go to Discord → User Settings → Authorized Apps.`;
    case 'invalid': return t`Discord didn’t return a valid sign-in result. No new account was connected.`;
    case null: return '';
    default: return t`TSUGI couldn’t finish the Discord request. Check the connection status and try again.`;
  }
}

export function DiscordAccountSettings() {
  const title = React.useId();
  const statusId = React.useId();
  const snapshot = accountStatus.use();
  const bridge = appBridge();
  const requestedBridge = React.useRef<typeof bridge>(undefined);
  React.useEffect(() => {
    if (!bridge || requestedBridge.current === bridge) return;
    requestedBridge.current = bridge;
    bridge.send({ type: 'discord-account', action: 'status' });
  }, [bridge]);

  // Older, browser-only and unconfigured native builds still offer local Rich Presence.
  if (!bridge || !snapshot || snapshot.state === 'unavailable') return null;

  const { state, account, error } = snapshot;
  const pending = state === 'pending';
  const working = state === 'working';
  const action = pending ? 'cancel' : account ? 'disconnect' : 'connect';
  const label = working ? t`Please wait` : pending ? t`Cancel connection`
    : account ? t`Disconnect` : t`Connect Discord`;

  return <section className="tsugi-app-general" aria-labelledby={title} data-ui="discord-account-settings">
    <h3 id={title}><FiUserCheck aria-hidden/><Trans>Discord account</Trans></h3>
    <p><Trans>Connect through Discord in your browser. TSUGI can see your basic profile. Linking doesn’t enable Rich Presence or post anything.</Trans></p>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-4 gap-y-3">
      <div id={statusId} className="min-w-0 max-w-full [overflow-wrap:anywhere]" role="status" aria-atomic="true">
        {pending ? <p><Trans>Finish signing in in your browser.</Trans></p>
          : working ? <p><Trans>Checking your Discord connection…</Trans></p>
          : account ? <>
            <strong>{account.displayName || account.username}</strong>
            <p>{account.displayName && <span>@{account.username} · </span>}<Trans>Account linked</Trans></p>
          </> : <p><Trans>No Discord account connected.</Trans></p>}
      </div>
      <button type="button" className="tsugi-read-action" aria-describedby={statusId}
        aria-disabled={working || undefined}
        onClick={() => { if (!working) bridge.send({ type: 'discord-account', action }); }}>
        {label}
      </button>
    </div>
    {error && <p role="alert">{issue(error)}</p>}
  </section>;
}
