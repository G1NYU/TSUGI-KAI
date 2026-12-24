import { CompactSearch } from '@/components/shell/search-controls';
import { ProviderMark } from '@/components/provider-mark';
import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { AddonError,simklStatus,simklPinStart,simklPinPoll,simklPinCancel,simklDisconnect,simklAutoEnable,simklAutoClearReview,simklSetListStatus,simklTitleSupported,simklListStatus,simklLibrary,simklReviewLibrary,simklApplyLibrary,simklCancelLibrary,type SimklLibrary as LibraryData,type SimklLibraryReview,type SimklStatus,type SimklListStatus } from '@/lib/hosts/shell/stremio';

function feedback(code:string){
  switch(code){
    case 'busy':return t`A SIMKL request is finishing. Refresh status before trying again.`;
    case 'simkl-auto-review':return t`Review uncertain SIMKL events before resuming automatic tracking.`;
    case 'simkl-auth':return t`SIMKL rejected authorization. Check the client ID or app access.`;
    case 'simkl-expired':return t`This authorization code has expired. Request a new code.`;
    case 'simkl-rate':return t`SIMKL is limiting requests. Wait before checking again.`;
    case 'simkl-network':return t`SIMKL could not be reached. Your local history is unchanged.`;
    case 'simkl-connected':return t`Disconnect the current account before connecting another.`;
    case 'simkl-disconnected':return t`Connect SIMKL for this Watch profile first.`;
    case 'simkl-invalid-title':case 'simkl-unmatched':return t`SIMKL could not match this exact title.`;
    case 'simkl-library-limit':return t`This library exceeds the local safety limit. No existing data was replaced.`;
    case 'simkl-review-expired':return t`The library review expired. Check for changes again.`;
    case 'simkl-invalid-status':return t`That status does not apply to this title.`;
    case 'profile-changed':return t`The active Watch profile changed. Open SIMKL again.`;
    case 'profile-store':case 'profile-store-limit':return t`Could not save this connection in the protected profile store.`;
    default:return t`SIMKL could not complete this request.`;
  }
}
type Props={profileId:number;busy:boolean;run(work:()=>Promise<void>):Promise<void>};
export function SimklSettings({profileId,busy,run,openTitle}:Props&{openTitle?:(item:{id:string;name:string;mediaType:string})=>void}){
  const [status,setStatus]=React.useState<SimklStatus|null>(null);
  const [client,setClient]=React.useState('');
  const [error,setError]=React.useState('');
  const [confirm,setConfirm]=React.useState(false);
  const [clearReview,setClearReview]=React.useState(false);
  const [received,setReceived]=React.useState(0);
  const [now,setNow]=React.useState(0);
  const mounted=React.useRef(false),flight=React.useRef(false);
  const elapsed=Math.max(0,Math.floor((now-received)/1000));
  const pending=status?.pin&&status.pin.expiresIn>elapsed?status.pin:null;
  const wait=Math.max(0,(status?.retryAfter??0)-elapsed,(pending?.retryAfter??0)-elapsed);
  const expiresIn=Math.max(0,(pending?.expiresIn??0)-elapsed);
  async function perform(work:()=>Promise<SimklStatus>){
    if(flight.current)return;
    flight.current=true;
    try{
      await run(async()=>{
        if(mounted.current)setError('');
        try{
          const data=await work();
          if(mounted.current){const at=Date.now();setStatus(data);setReceived(at);setNow(at);setError(data.error?feedback(data.error):'');setConfirm(false);setClearReview(false);}
        }catch(reason){
          if(mounted.current)setError(feedback(reason instanceof AddonError?reason.code:'request'));
        }
      });
    }finally{flight.current=false;}
  }
  React.useEffect(()=>{
    mounted.current=true;
    const start=setTimeout(()=>void perform(()=>simklStatus(profileId)),0);
    return()=>{mounted.current=false;clearTimeout(start);};
  },[profileId]);
  React.useEffect(()=>{
    if(!status?.pin&&!status?.retryAfter)return;
    const timer=setInterval(()=>setNow(Date.now()),1000);
    return()=>clearInterval(timer);
  },[status]);
  const validClient=/^[a-z0-9._-]{16,512}$/i.test(client.trim());
  return <section className="space-y-3" data-ui="watch-simkl">
    <h4 className="flex items-center gap-2"><ProviderMark provider="simkl"/><Trans>SIMKL</Trans></h4>
    <p><Trans>Connect SIMKL for this Watch profile using your own client ID and a browser authorization code. TSUGI never needs your password or client secret.</Trans></p>
    <a href="https://simkl.com/" target="_blank" rel="noreferrer"><Trans>SIMKL</Trans></a>
    {status?.connected?<div className="space-y-3">
      <p role="status"><Trans>Connected to SIMKL:</Trans> <strong className="break-words">{status.username}</strong></p>
      <p><Trans>Your connection is protected by your Windows account. Change SIMKL list status from a supported title.</Trans></p>
      <section className="space-y-2 border-t border-[--tsugi-line] pt-3" data-ui="simkl-automatic-tracking">
        <h4><Trans>Automatic tracking</Trans></h4>
        <p><Trans>Send newly completed movies and precisely numbered TV episodes to your connected SIMKL account. Previous history, manual completion marks and ambiguous anime episodes are not sent automatically.</Trans></p>
        <label className="tsugi-read-row gap-3"><span><Trans>Automatically send completed playback</Trans></span><input type="checkbox" checked={status.autoEnabled} disabled={busy||(!status.autoEnabled&&(wait>0||status.autoReview>0||status.autoOverflow))} onChange={event=>{const enabled=event.target.checked;void perform(()=>simklAutoEnable(profileId,enabled));}}/></label>
        <p className="tsugi-settings-note"><Trans>Pending:</Trans> {status.autoPending} · <Trans>Recent confirmed:</Trans> {status.autoAcknowledged} · <Trans>Needs review:</Trans> {status.autoReview}</p>
        {!status.autoEnabled&&status.autoPending>0&&<p><Trans>Tracking is paused. Pending events are retained until you resume.</Trans></p>}
        {(status.autoReview>0||status.autoOverflow)&&<div className="space-y-2">
          <p role="status"><Trans>Automatic tracking paused because an event could not be confirmed or the local queue is full. Check your SIMKL history against Watch history. Uncertain events will never be retried automatically.</Trans></p>
          {status.autoOverflow&&<p><Trans>The queue reached its limit. Some newer completions remain only in local Watch history.</Trans></p>}
          {clearReview?<><p><Trans>Clear review flags without sending any events? You can manually export an individual event from Watch history after checking SIMKL.</Trans></p><div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void perform(()=>simklAutoClearReview(profileId))}><Trans>Confirm clear review flags</Trans></button><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setClearReview(false)}><Trans>Cancel review clearance</Trans></button></div></>:<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setClearReview(true)}><Trans>Clear review flags</Trans></button>}
        </div>}
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void perform(()=>simklStatus(profileId))}><Trans>Refresh tracking status</Trans></button>
      </section>
      <SimklLibrarySection profileId={profileId} busy={busy} run={run} openTitle={openTitle}/>
      {!confirm?<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setConfirm(true)}><Trans>Disconnect</Trans></button>:<div className="space-y-2">
        <p><Trans>Remove this local connection and its unsent SIMKL events? Your remote library and TSUGI history will not be deleted.</Trans></p>
        <div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void perform(()=>simklDisconnect(profileId))}><Trans>Confirm disconnect</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setConfirm(false)}><Trans>Cancel</Trans></button></div>
      </div>}
      <p><Trans>Revoke access separately in your SIMKL connected apps settings.</Trans> <a href="https://simkl.com/settings/connected-apps/" target="_blank" rel="noreferrer"><Trans>Manage connected apps</Trans></a></p>
    </div>:pending?<div className="space-y-3" aria-live="polite">
      <p><Trans>Open SIMKL in your browser and enter this authorization code:</Trans></p>
      <p className="text-xl font-medium tabular-nums select-text" data-ui="simkl-pin">{pending.code}</p>
      <a href="https://simkl.com/pin/" target="_blank" rel="noreferrer"><Trans>Open SIMKL authorization</Trans></a>
      <p><Trans>After authorizing access, check the connection below.</Trans></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tsugi-read-action" disabled={busy||wait>0} onClick={()=>void perform(()=>simklPinPoll(profileId))}><Trans>Check connection</Trans>{wait>0&&<span> ({wait}<Trans> s</Trans>)</span>}</button>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void perform(()=>simklPinCancel(profileId))}><Trans>Cancel</Trans></button>
      </div>
      <p className="tsugi-settings-note"><Trans>Expires in {expiresIn} seconds</Trans></p>
    </div>:status?<form className="space-y-2" onSubmit={event=>{
      event.preventDefault();if(!validClient||busy||wait>0)return;
      const id=client.trim();setClient('');void perform(()=>simklPinStart(profileId,id));
    }}>
      {status.pin&&<p role="status"><Trans>The previous code expired. Request a new code.</Trans></p>}
      <p><Trans>Create a public client in your own SIMKL developer settings.</Trans> <a href="https://simkl.com/settings/developer/" target="_blank" rel="noreferrer"><Trans>Developer settings</Trans></a></p>
      <label className="block"><Trans>SIMKL client ID</Trans><input className="tsugi-read-input w-full" type="password" autoComplete="off" maxLength={512} value={client} onChange={event=>setClient(event.target.value)} disabled={busy}/></label>
      <button type="submit" className="tsugi-read-action" disabled={busy||!validClient||wait>0}><Trans>Request authorization code</Trans>{wait>0&&<span> ({wait}<Trans> s</Trans>)</span>}</button>
    </form>:<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void perform(()=>simklStatus(profileId))}><Trans>Check connection</Trans></button>}
    {error&&<p role="alert">{error}</p>}
  </section>;
}

function SimklLibrarySection({profileId,busy,run,openTitle}:Props&{openTitle?:(item:{id:string;name:string;mediaType:string})=>void}){
  const [library,setLibrary]=React.useState<LibraryData|null>(null);
  const [review,setReview]=React.useState<SimklLibraryReview|null>(null);
  const [query,setQuery]=React.useState('');
  const [limit,setLimit]=React.useState(40);
  const [notice,setNotice]=React.useState('');
  const [error,setError]=React.useState('');
  const live=React.useRef(false);
  React.useEffect(()=>{
    live.current=true;
    void simklLibrary(profileId).then(value=>{if(live.current)setLibrary(value);}).catch(reason=>{if(live.current)setError(feedback(reason instanceof AddonError?reason.code:'request'));});
    return()=>{live.current=false;};
  },[profileId]);
  function perform(work:()=>Promise<void>){
    void run(async()=>{
      setNotice('');setError('');
      try{await work();}catch(reason){if(live.current)setError(feedback(reason instanceof AddonError?reason.code:'request'));}
    });
  }
  const visible=(review?.library??library)?.rows??[];
  const filtered=visible.filter(row=>row.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()));
  const count=visible.length;
  const changes=review?.changed??0,removed=review?.removed??0;
  return <section className="space-y-3 border-t border-[--tsugi-line] pt-3" data-ui="simkl-library">
    <h4><Trans>SIMKL library</Trans></h4>
    <p><Trans>Review a private copy of your remote library. Recorded episodes are kept separately from local playback history and resume positions.</Trans></p>
    {!review?<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>perform(async()=>{
      const next=await simklReviewLibrary(profileId);
      if(!live.current)return;
      setLimit(40);setQuery('');
      if(next.reviewId===null){setLibrary(next.library);setNotice(t`SIMKL library is up to date.`);}
      else setReview(next);
    })}>{library?.ready?<Trans>Check for changes</Trans>:<Trans>Review SIMKL library</Trans>}</button>:<div className="space-y-2" data-ui="simkl-library-review">
      <p><Trans>{changes} added or changed · {removed} removed from the SIMKL copy</Trans></p>
      <p><Trans>Applying updates only the private SIMKL copy. Local favorites, queue and playback history are not changed.</Trans></p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>perform(async()=>{
          if(review.reviewId===null)return;
          const data=await simklApplyLibrary(profileId,review.reviewId);
          if(live.current){setLibrary(data);setReview(null);setNotice(t`SIMKL library saved.`);}
        })}><Trans>Apply SIMKL library</Trans></button>
        <button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>perform(async()=>{
          if(review.reviewId!==null)await simklCancelLibrary(profileId,review.reviewId);
          if(live.current){setReview(null);setQuery('');setLimit(40);}
        })}><Trans>Cancel library review</Trans></button>
      </div>
    </div>}
    {(review||library?.ready)&&<>
      <p><Trans>{count} titles</Trans></p>
      {count>0&&<CompactSearch fieldClass="w-full" type="search" aria-label={t`Search SIMKL library`} placeholder={t`Search SIMKL library`} value={query} onChange={event=>{setQuery(event.target.value);setLimit(40);}}/>}
      <ul className="max-h-96 overflow-auto">{filtered.slice(0,limit).map(row=>{
        const name=row.name,watched=row.watchedEpisodes,recorded=row.recordedEpisodes;
        return <li key={row.mediaType+':'+row.simklId} className="tsugi-read-row flex-wrap" data-ui="simkl-library-row">
          <div className="min-w-0 flex-1"><strong className="break-words">{name}</strong><p><small>{simklStatusLabel(row.status)}{row.mediaType!=='movie'&&<> · <Trans>{watched} watched</Trans> · <Trans>{recorded} recorded episodes</Trans></>}</small></p></div>
          {!review&&openTitle&&row.itemId&&<button type="button" className="tsugi-read-action" disabled={busy} aria-label={t`Open ${name}`} onClick={()=>{if(row.itemId)openTitle({id:row.itemId,name,mediaType:row.mediaType});}}><Trans>Open title</Trans></button>}
        </li>;
      })}</ul>
      {filtered.length>limit&&<button type="button" className="tsugi-read-action" onClick={()=>setLimit(value=>value+40)}><Trans>Show more</Trans></button>}
      {count>0&&!filtered.length&&<p><Trans>No matching titles.</Trans></p>}
    </>}
    {notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
  </section>;
}

export function simklStatusLabel(value:SimklListStatus){
  switch(value){
    case 'plantowatch':return t`Plan to watch`;
    case 'watching':return t`Watching`;
    case 'hold':return t`On hold`;
    case 'completed':return t`Completed`;
    case 'dropped':return t`Dropped`;
  }
}
export function simklStatusChoices(mediaType:string):SimklListStatus[]{
  return mediaType==='movie'?['plantowatch','completed','dropped']:['plantowatch','watching','hold','completed','dropped'];
}
/** Explicit status update, never a local playback-history mutation. The
 * owning title keys the component by profile and exact identity. */
export function SimklTitleStatus({profileId,busy,run,mediaType,itemId,cachedStatus}:Props&{mediaType:string;itemId:string;cachedStatus?:SimklListStatus}){
  const [connected,setConnected]=React.useState(false);
  const [status,setStatus]=React.useState<SimklListStatus>('plantowatch');
  const [confirm,setConfirm]=React.useState(false);
  const [saved,setSaved]=React.useState<SimklListStatus|null>(null);
  const [error,setError]=React.useState('');
  const mounted=React.useRef(false);
  const supported=simklTitleSupported(mediaType,itemId);
  React.useEffect(()=>{
    mounted.current=true;
    if(supported)void simklStatus(profileId).then(value=>{if(mounted.current)setConnected(value.connected);}).catch(()=>{});
    return()=>{mounted.current=false;};
  },[profileId,supported]);
  if(!connected||!supported)return null;
  const choices=simklStatusChoices(mediaType);
  function apply(){
    if(busy||!confirm)return;
    void run(async()=>{
      setError('');setSaved(null);setConfirm(false);
      try{const actual=await simklSetListStatus(profileId,mediaType,itemId,status);
        if(mounted.current){setSaved(actual);setStatus(actual);}
      }catch(reason){if(mounted.current)setError(feedback(reason instanceof AddonError?reason.code:'request'));}
    });
  }
  return <details data-ui="watch-simkl-list" className="tsugi-watch-optional-action space-y-2">
    <summary><Trans>SIMKL watchlist</Trans></summary>
    <p><Trans>Set the remote list status for this title. Your local watch history is unchanged.</Trans></p>
    {!saved&&cachedStatus&&<p><Trans>Last synchronized status:</Trans> {simklStatusLabel(cachedStatus)}</p>}
    <label className="block"><Trans>SIMKL list status</Trans><select aria-label={t`SIMKL list status`} className="tsugi-menu-select w-full" value={status} disabled={busy} onChange={event=>{const value=event.target.value;if(simklListStatus(value)){setStatus(value);setConfirm(false);setSaved(null);}}}>{choices.map(value=><option key={value} value={value}>{simklStatusLabel(value)}</option>)}</select></label>
    {confirm?<div className="space-y-2"><p><Trans>Change this title on your connected SIMKL account?</Trans></p><div className="flex flex-wrap gap-2"><button className="tsugi-read-action" type="button" disabled={busy} onClick={apply}><Trans>Confirm SIMKL status</Trans></button><button className="tsugi-read-action" type="button" disabled={busy} onClick={()=>setConfirm(false)}><Trans>Cancel</Trans></button></div></div>:<button className="tsugi-read-action" type="button" disabled={busy} onClick={()=>{setConfirm(true);setError('');}}><Trans>Apply SIMKL status</Trans></button>}
    {saved&&<p role="status"><Trans>SIMKL saved:</Trans> {simklStatusLabel(saved)}</p>}{error&&<p role="alert">{error}</p>}
  </details>;
}
