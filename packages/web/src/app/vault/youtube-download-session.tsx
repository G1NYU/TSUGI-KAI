import { useEffect, useRef, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { requestYouTubeMusic } from '@/lib/hosts/shell/youtube-music';
import { vaultYouTubeSession, type VaultYouTubeSession, type VaultYouTubeSessionMode } from '@/lib/music/youtube-session';

export function YouTubeDownloadSessionDialog({ onClose }: { onClose(): void }) {
  const dialog=useRef<HTMLDialogElement>(null);
  const pending=useRef<AbortController|null>(null);
  const [session,setSession]=useState<VaultYouTubeSession|null>(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [recheck,setRecheck]=useState(0);
  useEffect(()=>{
    const node=dialog.current;
    if(node&&!node.open)node.showModal();
    return ()=>{pending.current?.abort();if(node?.open)node.close();};
  },[]);
  useEffect(()=>{
    const request=new AbortController();
    void vaultYouTubeSession(requestYouTubeMusic,'status',request.signal)
      .then(result=>{if(!request.signal.aborted)setSession(result);})
      .catch(()=>{if(!request.signal.aborted)setError(t`Could not check the YouTube download session.`);});
    return ()=>request.abort();
  },[recheck]);
  async function change(choice:VaultYouTubeSessionMode) {
    if(pending.current||!session||session.mode===choice)return;
    const request=new AbortController();pending.current=request;
    setBusy(true);setError('');
    try {
      const result=await vaultYouTubeSession(requestYouTubeMusic,choice,request.signal);
      if(!request.signal.aborted)setSession(result);
    } catch {
      if(!request.signal.aborted){setSession(null);setError(t`Could not confirm the YouTube download session. Check its status before retrying.`);}
    } finally {pending.current=null;if(!request.signal.aborted)setBusy(false);}
  }
  const options:{mode:VaultYouTubeSessionMode;label:string}[]=[
    {mode:'follow',label:t`Follow the existing YouTube setting`},
    {mode:'firefox',label:t`Use Firefox for Vault only`},
    {mode:'anonymous',label:t`Use anonymous access`},
  ];
  return <dialog ref={dialog} className="tsugi-global-settings kura-import-review" aria-label={t`YouTube download session`}
    onCancel={event=>{event.preventDefault();if(!busy)onClose();}}>
    <header><div><h2><Trans>YouTube download session</Trans></h2><p><Trans>Changing this setting can stop YouTube downloads in progress. Your Music source and playback stay as they are.</Trans></p></div></header>
    <p className="kura-import-description"><Trans>If YouTube asks you to sign in or verify, open the original link in a regular Firefox window and complete that step on YouTube. Access may still be refused.</Trans></p>
    <p className="kura-import-description"><Trans>Firefox access uses your most recently used Firefox profile. The native tool reads Firefox cookies locally when starting a YouTube download. This choice lasts until TSUGI closes; settings and backups do not save sign-in data. Private windows and containers are excluded.</Trans></p>
    {!error&&<p role="status">{busy?<Trans>Changing Vault access…</Trans>:!session?<Trans>Checking Vault access…</Trans>
      :session.effective==='firefox'?session.mode==='follow'?<Trans>Vault is using the Firefox session already allowed for downloads.</Trans>:<Trans>Firefox access enabled for Vault.</Trans>
      :<Trans>Vault is using anonymous access. No browser session is used.</Trans>}</p>}
    {error&&<p role="alert">{error}</p>}
    <div className="flex flex-wrap gap-3" role="group" aria-label={t`Vault access`}>
      {options.map(({mode,label})=><button type="button" className="tsugi-read-action" key={mode}
        aria-pressed={session?.mode===mode} disabled={busy||!session} onClick={()=>void change(mode)}>{label}</button>)}
      {error&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>{setError('');setRecheck(n=>n+1);}}><Trans>Check again</Trans></button>}
    </div>
    <p className="kura-import-description"><Trans>After changing access, close this dialog and retry the failed download yourself.</Trans></p>
    <div className="flex flex-wrap gap-3"><button type="button" className="tsugi-read-action" disabled={busy} onClick={onClose}><Trans>Close</Trans></button></div>
  </dialog>;
}
