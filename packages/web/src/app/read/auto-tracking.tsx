import { ProviderMark } from '@/components/provider-mark';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { readRequest, type ReadAction } from '@/lib/hosts/shell/reading';

type Account = { id: number; accountId: number; enabled: boolean; pending: number; blocked: number };
type Link = { id: number; accountId: number; recordId: number; remoteId: number; pendingChapter?: number | null; blocked: boolean; error?: string | null };
type Status = { accounts: Account[]; links: Link[]; pending: number; busy: boolean; storageError: boolean };
type Controls = { busy: boolean; run(work: () => Promise<void>): Promise<void> };
const providers = [{ id: 1, name: 'MyAnimeList' }, { id: 2, name: 'AniList' }];
function name(id: number) { return providers.find(provider => provider.id === id)?.name ?? ''; }
async function statusRequest(action: ReadAction): Promise<Status> {
  const value = await readRequest<Status>(action);
  if (!Array.isArray(value?.accounts) || !Array.isArray(value.links) || typeof value.pending !== 'number' ||
      typeof value.busy !== 'boolean' || typeof value.storageError !== 'boolean')
    throw Error(t({ id: "Automatic tracking status could not be loaded.", message: "Automatic tracking status could not be loaded." }));
  return value;
}
function reason(code?: string | null) {
  switch (code) {
    case 'tracker-auth': return t({ id: "Authorization expired or was refused.", message: "Authorization expired or was refused." });
    case 'tracker-scope': case 'tracker-local-changed': case 'tracker-remote-missing': return t({ id: "The account, manga match or completed chapter changed. Review the binding.", message: "The account, manga match or completed chapter changed. Review the binding." });
    case 'tracker-rate': return t({ id: "Provider rate limit. Update retained.", message: "Provider rate limit. Update retained." });
    default: return code ? t({ id: "Remote progress has not been verified. Update retained.", message: "Remote progress has not been verified. Update retained." }) : '';
  }
}

export function AutomaticTrackerAccounts({ busy, run }: Controls) {
  const [status, setStatus] = React.useState<Status | null>(null);
  const [provider, setProvider] = React.useState(1);
  const token = React.useRef<HTMLInputElement>(null);
  const change = (action: ReadAction) => run(async () => { setStatus(await statusRequest(action)); });
  const renewal = status?.accounts.some(a => a.id === provider) === true;
  return <section className="my-5 space-y-3 border-t border-[--tsugi-line] pt-5" data-ui="automatic-tracker-accounts">
    <div className="flex flex-wrap items-center justify-between gap-3">
      <h3 className="text-lg font-semibold"><Trans id="Automatic chapter tracking">Automatic chapter tracking</Trans></h3>
      <button className="tsugi-read-action" disabled={busy} onClick={() => void change({ kind: 'auto-tracker-status' })}>{status ? t({ id: "Refresh automatic tracking", message: "Refresh automatic tracking" }) : t({ id: "Manage automatic tracking", message: "Manage automatic tracking" })}</button>
    </div>
    <p className="text-sm text-[--tsugi-muted]"><Trans id="Automatic updates are off by default. Connect a separate verified provider account, then review each manga binding. Only completed whole chapters are sent. Pending updates resume when Reader opens.">Automatic updates are off by default. Connect a separate verified provider account, then review each manga binding. Only completed whole chapters are sent. Pending updates resume when Reader opens.</Trans></p>
    {status && <>
      {status.storageError && <p role="alert" className="tsugi-read-error"><Trans id="Automatic tracking storage needs attention. Updates have not been discarded.">Automatic tracking storage needs attention. Updates have not been discarded.</Trans></p>}
      {status.busy && <p role="status" className="text-sm text-[--tsugi-muted]"><Trans id="A tracker update is being verified.">A tracker update is being verified.</Trans></p>}
      {status.accounts.map(account => <div key={account.id} className="tsugi-read-row flex-wrap gap-3">
        <span><strong className="flex items-center gap-2"><ProviderMark provider={name(account.id)}/>{name(account.id)}</strong><small className="text-[--tsugi-muted]"><Trans id="Verified account">Verified account</Trans> {account.accountId} · {account.enabled ? t({ id: "Automatic updates on", message: "Automatic updates on" }) : t({ id: "Automatic updates off", message: "Automatic updates off" })} · {account.pending} <Trans id="pending updates">pending updates</Trans>{account.blocked > 0 && <> · {account.blocked} <Trans id="blocked">blocked</Trans></>}</small></span>
        <div className="flex flex-wrap gap-2">
          <button className="tsugi-read-action" disabled={busy} onClick={() => void change({ kind: 'auto-tracker-enable', id: account.id, enabled: !account.enabled })}>{account.enabled ? t({ id: "Pause automatic updates", message: "Pause automatic updates" }) : t({ id: "Enable automatic updates", message: "Enable automatic updates" })}</button>
          {account.pending > 0 && <button className="tsugi-read-action" disabled={busy || !account.enabled || status.busy} onClick={() => void change({ kind: 'auto-tracker-retry', id: account.id })}><Trans id="Retry pending updates">Retry pending updates</Trans></button>}
          <button className="tsugi-read-action" disabled={busy} onClick={() => void change({ kind: 'auto-tracker-disconnect', id: account.id })}><Trans id="Disconnect automatic tracker">Disconnect automatic tracker</Trans></button>
        </div>
      </div>)}
      <form className="space-y-2" onSubmit={event => {
        event.preventDefault();
        const accessToken = token.current?.value.trim() || '';
        if (token.current) token.current.value = '';
        if (accessToken) void change({ kind: 'auto-tracker-connect', id: provider, token: accessToken });
      }}>
        <p className="text-sm text-[--tsugi-muted]"><Trans id="Use a legitimate user OAuth access token for the selected provider, not a client ID. The token is stored by the Windows native app and is not included in portable backups.">Use a legitimate user OAuth access token for the selected provider, not a client ID. The token is stored by the Windows native app and is not included in portable backups.</Trans></p>
        {renewal && <p className="text-sm text-[--tsugi-muted]"><Trans id="Renew access for the same verified account without discarding its pending updates. Disconnect explicitly to change accounts.">Renew access for the same verified account without discarding its pending updates. Disconnect explicitly to change accounts.</Trans></p>}
        <div className="tsugi-reading-filters">
          <select className="tsugi-read-input" aria-label={t({ id: "Automatic tracker provider", message: "Automatic tracker provider" })} value={provider} disabled={busy} onChange={event => { if (token.current) token.current.value = ''; setProvider(Number(event.target.value)); }}>{providers.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
          <input className="tsugi-read-input grow" ref={token} type="password" required maxLength={8192} autoComplete="new-password" spellCheck={false} disabled={busy} aria-label={t({ id: "Tracker OAuth access token", message: "Tracker OAuth access token" })} />
          <button className="tsugi-read-action" disabled={busy}>{renewal ? t({id:"Renew automatic tracker",message:"Renew automatic tracker"}) : t({id:"Verify automatic tracker",message:"Verify automatic tracker"})}</button>
        </div>
      </form>
    </>}
  </section>;
}
export function AutomaticMangaTracking({ mangaId, records, busy, run }: Controls & { mangaId: number; records: { id: number; trackerId: number; title: string }[] }) {
  const [status,setStatus]=React.useState<Status|null>(null);
  const change=(action: ReadAction)=>run(async()=>{setStatus(await statusRequest(action));});
  return <section className="space-y-3 pt-3" data-ui="automatic-manga-tracking">
    <div className="flex flex-wrap items-center justify-between gap-3"><strong><Trans id="Automatic chapter tracking">Automatic chapter tracking</Trans></strong><button className="tsugi-read-action" disabled={busy} onClick={()=>void change({kind:'auto-tracker-status',mangaId})}>{status?t({id:"Refresh automatic links",message:"Refresh automatic links"}):t({id:"Load automatic tracking",message:"Load automatic tracking"})}</button></div>
    {status && <>
      {status.storageError && <p role="alert" className="tsugi-read-error"><Trans id="Automatic tracking storage needs attention. Updates have not been discarded.">Automatic tracking storage needs attention. Updates have not been discarded.</Trans></p>}
      <p className="text-sm text-[--tsugi-muted]"><Trans id="Link an existing reviewed tracker match to the separately verified account. Removing an automatic link keeps the manual match and remote list entry.">Link an existing reviewed tracker match to the separately verified account. Removing an automatic link keeps the manual match and remote list entry.</Trans></p>
      {!status.accounts.length && <p className="text-sm text-[--tsugi-muted]"><Trans id="Connect a separate automatic tracker in Tracker accounts first.">Connect a separate automatic tracker in Tracker accounts first.</Trans></p>}
      {status.links.map(link=><div className="tsugi-read-row flex-wrap gap-3" key={link.recordId}>
        <span><strong className="flex flex-wrap items-center gap-2"><ProviderMark provider={name(link.id)}/>{name(link.id)} · <Trans id="Automatic link">Automatic link</Trans></strong><small className="text-[--tsugi-muted]"><Trans id="Verified account">Verified account</Trans> {link.accountId} · <Trans id="Remote manga ID">Remote manga ID</Trans> {link.remoteId}{link.pendingChapter!=null&&<> · <Trans id="Pending chapter">Pending chapter</Trans> {link.pendingChapter}</>}{link.blocked&&<> · <Trans id="Blocked">Blocked</Trans></>}</small>{link.error&&<small className="block text-[--tsugi-muted]">{reason(link.error)}</small>}</span>
        <button className="tsugi-read-action" disabled={busy} onClick={()=>void change({kind:'auto-tracker-unbind',mangaId,recordId:link.recordId})}><Trans id="Remove automatic link">Remove automatic link</Trans></button>
      </div>)}
      {records.filter(record=>status.accounts.some(a=>a.id===record.trackerId)&&!status.links.some(link=>link.id===record.trackerId)).map(record=><div className="tsugi-read-row flex-wrap gap-3" key={record.id}><span><strong className="block">{record.title}</strong><small className="text-[--tsugi-muted]">{name(record.trackerId)}</small></span><button className="tsugi-read-action" disabled={busy} onClick={()=>void change({kind:'auto-tracker-bind',mangaId,recordId:record.id,id:record.trackerId})}><Trans id="Link for automatic updates">Link for automatic updates</Trans></button></div>)}
    </>}
  </section>;
}
