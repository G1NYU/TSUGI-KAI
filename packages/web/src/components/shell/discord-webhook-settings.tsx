import React from 'react';
import { FaDiscord } from 'react-icons/fa';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { AddonError, listAddonProfiles, getDiscordWebhookStatus, mutateDiscordWebhook, previewDiscordWebhook, testDiscordWebhook, cancelDiscordWebhook, type AddonProfile, type DiscordWebhookStatus, type DiscordWebhookDestination, type DiscordWebhookMutation, type DiscordWebhookPreview } from '@/lib/hosts/shell/stremio';

function errorText(error:unknown,sending=false){
  const code=error instanceof AddonError?error.code:'';
  switch(code){
    case 'discord-webhook-url':return t`Enter a valid Discord webhook URL. Other URLs are not accepted.`;
    case 'discord-webhook-label':return t`Use 1–32 letters, numbers, spaces, hyphens or underscores for the destination name.`;
    case 'discord-webhook-duplicate':return t`This webhook is already configured for this profile.`;
    case 'discord-webhook-limit':return t`This profile already has eight destinations.`;
    case 'discord-webhook-private':return t`Private mode blocks delivery.`;
    case 'discord-webhook-disabled':return t`Enable this destination before testing.`;
    case 'discord-webhook-rate-limited':return t`Wait before sending another test. No automatic retry will occur.`;
    case 'discord-webhook-busy':return t`Another delivery is in progress.`;
    case 'profile-changed':return t`The active profile changed. Close and reopen the destination manager.`;
    default:return sending?t`Delivery is uncertain. Check the Discord channel before testing again.`:t`Could not complete the request. Reopen the manager to check the saved settings.`;
  }
}
type Edit={destinationId?:number;label:string};
type Review={destination:DiscordWebhookDestination;preview:DiscordWebhookPreview};
function DestinationManager(){
  const [profile,setProfile]=React.useState<AddonProfile|null>(null);
  const [status,setStatus]=React.useState<DiscordWebhookStatus|null>(null);
  const [edit,setEdit]=React.useState<Edit|null>(null);
  const [review,setReview]=React.useState<Review|null>(null);
  const [remove,setRemove]=React.useState<DiscordWebhookDestination|null>(null);
  const [busy,setBusy]=React.useState(false),[sending,setSending]=React.useState(false);
  const [error,setError]=React.useState(''),[notice,setNotice]=React.useState('');
  const [waitUntil,setWaitUntil]=React.useState(0),[now,setNow]=React.useState(Date.now);
  const [uncertain,setUncertain]=React.useState(false);
  const url=React.useRef<HTMLInputElement>(null),locked=React.useRef(false),sendLock=React.useRef(false);
  React.useEffect(()=>{
    let live=true;
    void (async()=>{
      try{
        const list=await listAddonProfiles();
        const active=list.profiles.find(p=>p.profileId===list.activeProfileId);
        if(!active)throw new AddonError('profile-changed');
        const next=await getDiscordWebhookStatus(active.profileId);
        if(live){setProfile(active);setStatus(next);}
      }catch(e){if(live)setError(errorText(e));}
    })();
    return ()=>{live=false;};
  },[]);
  React.useEffect(()=>{
    if(waitUntil<=Date.now())return;
    const timer=window.setInterval(()=>{const time=Date.now();setNow(time);if(time>=waitUntil)window.clearInterval(timer);},500);
    return ()=>window.clearInterval(timer);
  },[waitUntil]);
  const rateLimited=waitUntil>now;
  async function run(work:()=>Promise<void>){
    if(locked.current)return;
    locked.current=true;setBusy(true);setError('');setNotice('');
    try{await work();}catch(e){setError(errorText(e));}
    finally{locked.current=false;setBusy(false);}
  }
  async function mutate(action:DiscordWebhookMutation){
    if(!profile)return;
    await run(async()=>{setStatus(await mutateDiscordWebhook(profile.profileId,action));setReview(null);setRemove(null);setEdit(null);});
  }
  function save(event:React.FormEvent){
    event.preventDefault();
    if(!edit||!profile||!url.current||locked.current||sendLock.current)return;
    const credential=url.current.value.trim();
    url.current.value='';
    if(!credential)return;
    const label=edit.label.trim();
    void mutate(edit.destinationId===undefined?{kind:'add',label,url:credential}:{kind:'replace',destinationId:edit.destinationId,label,url:credential});
  }
  function preview(destination:DiscordWebhookDestination){
    if(!profile||!status||status.privateMode||!destination.enabled||sendLock.current||rateLimited||uncertain)return;
    setEdit(null);setRemove(null);
    void run(async()=>{setReview({destination,preview:await previewDiscordWebhook(profile.profileId)});});
  }
  async function send(){
    if(!profile||!review||!status||status.privateMode||locked.current||sendLock.current||rateLimited||uncertain)return;
    const destination=review.destination;
    sendLock.current=true;setSending(true);setError('');setNotice('');setReview(null);
    try{
      const result=await testDiscordWebhook(profile.profileId,destination.destinationId);
      switch(result.state){
        case 'sent':setNotice(t`Connection test delivered to Discord.`);break;
        case 'cancelled':setNotice(t`Delivery cancelled before sending.`);break;
        case 'destination-rejected':setError(t`Discord rejected the destination. Check or replace its webhook URL.`);break;
        case 'delivery-uncertain':setUncertain(true);setError(t`Delivery is uncertain. Check the Discord channel before testing again.`);break;
        case 'rate-limited':setNow(Date.now());setWaitUntil(Date.now()+result.retryAfterSeconds*1000);setError(t`Discord asked you to wait before trying again. No automatic retry will occur.`);break;
      }
    }catch(e){
      if(!(e instanceof AddonError)||['network','invalid-response','request'].includes(e.code))setUncertain(true);
      setError(errorText(e,true));
    }finally{sendLock.current=false;setSending(false);}
  }
  async function cancel(){
    if(!profile||!sendLock.current)return;
    await run(async()=>{
      const result=await cancelDiscordWebhook(profile.profileId);
      setNotice(result==='cancelled'?t`Cancellation requested before sending.`:result==='already-sending'?t`The request is already in flight and cannot be recalled.`:t`No pending delivery.`);
    });
  }
  if(!profile||!status)return error?<p role="alert">{error}</p>:<p role="status"><Trans>Loading active profile…</Trans></p>;
  const disabled=busy||sending,profileName=profile.name;
  return <div data-ui="discord-webhook-manager" className="min-w-0 space-y-4">
    <p className="break-words"><Trans>Active profile: {profileName}</Trans></p>
    <label className="!flex !flex-row items-center gap-3"><input type="checkbox" checked={status.privateMode} disabled={busy||(sending&&status.privateMode)} onChange={event=>void mutate({kind:'set-private-mode',privateMode:event.target.checked})}/><Trans>Webhook Private mode</Trans></label>
    <p><Trans>Private mode blocks personal webhook delivery. Destinations start disabled. Only explicitly confirmed tests and reviewed media shares can be sent.</Trans></p>
    <div className="min-w-0 divide-y divide-[--tsugi-line]">
      {status.destinations.map(destination=>{
        const label=destination.label;
        return <div data-ui="discord-webhook-destination" key={destination.destinationId} className="min-w-0 space-y-2 py-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2"><strong className="min-w-0 break-all text-sm font-medium">{label}</strong><span className="text-xs opacity-70"><Trans>URL protected</Trans></span></div>
          <label className="!flex !flex-row items-center gap-3"><input type="checkbox" checked={destination.enabled} disabled={disabled} onChange={event=>void mutate({kind:'set-enabled',destinationId:destination.destinationId,enabled:event.target.checked})}/><Trans>Enable {label}</Trans></label>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="tsugi-read-action" disabled={disabled||status.privateMode||!destination.enabled||rateLimited||uncertain} onClick={()=>preview(destination)}><Trans>Preview test</Trans></button>
            <button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>{setReview(null);setRemove(null);setEdit({destinationId:destination.destinationId,label});}}><Trans>Replace URL</Trans></button>
            <button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>{setReview(null);setEdit(null);setRemove(destination);}}><Trans>Remove</Trans></button>
          </div>
        </div>;
      })}
      {!status.destinations.length&&<p><Trans>No destinations configured.</Trans></p>}
    </div>
    {!edit&&<button type="button" className="tsugi-read-action" disabled={disabled||status.destinations.length>=8} onClick={()=>{setReview(null);setRemove(null);setEdit({label:''});}}><Trans>Add destination</Trans></button>}
    {edit&&<form key={edit.destinationId??'new'} data-ui="discord-webhook-editor" className="min-w-0 space-y-3" onSubmit={save}>
      <h4>{edit.destinationId===undefined?<Trans>New destination</Trans>:<Trans>Replace destination</Trans>}</h4>
      <label><Trans>Destination name</Trans><input className="tsugi-read-input w-full min-w-0" value={edit.label} maxLength={64} required disabled={disabled} onChange={event=>setEdit({...edit,label:event.target.value})}/></label>
      <label><Trans>Discord webhook URL</Trans><input ref={url} className="tsugi-read-input w-full min-w-0" type="password" autoComplete="off" spellCheck={false} maxLength={220} required disabled={disabled}/></label>
      <p><Trans>Stored using Windows credential protection. The saved URL is never displayed or read back. Saving or replacing a URL leaves the destination disabled.</Trans></p>
      <div className="flex flex-wrap gap-2"><button className="tsugi-read-action tsugi-series-primary" disabled={disabled} type="submit"><Trans>Save destination</Trans></button><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>setEdit(null)}><Trans>Cancel</Trans></button></div>
    </form>}
    {remove&&<div className="space-y-2" data-ui="discord-webhook-remove"><p><Trans>Remove this destination and its stored credential from this profile?</Trans> <strong>{remove.label}</strong></p><div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>void mutate({kind:'remove',destinationId:remove.destinationId})}><Trans>Confirm removal</Trans></button><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>setRemove(null)}><Trans>Cancel</Trans></button></div></div>}
    {review&&<div data-ui="discord-webhook-preview" className="min-w-0 space-y-3">
      <h4><Trans>Review connection test</Trans></h4>
      <p><Trans>Destination</Trans>: <strong className="break-all">{review.destination.label}</strong></p>
      <div className="space-y-1 border-l-2 py-2 pl-3" style={{borderColor:'#'+review.preview.color.toString(16).padStart(6,'0')}}><strong className="block text-sm">{review.preview.title}</strong><p>{review.preview.description}</p></div>
      <p><Trans>Only this message will be sent. No activity, links or history are included.</Trans></p>
      <div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled||status.privateMode||rateLimited||uncertain} onClick={()=>void send()}><Trans>Send test</Trans></button><button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>setReview(null)}><Trans>Cancel</Trans></button></div>
    </div>}
    {sending&&<div className="flex flex-wrap items-center gap-2"><p role="status"><Trans>Sending connection test…</Trans></p><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void cancel()}><Trans>Cancel pending delivery</Trans></button></div>}
    {rateLimited&&<p role="status"><Trans>Delivery temporarily paused by Discord.</Trans></p>}
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {uncertain&&<button type="button" className="tsugi-read-action" disabled={disabled} onClick={()=>{setUncertain(false);setError('');}}><Trans>I checked the channel</Trans></button>}
  </div>;
}
export function DiscordWebhookSettings(){
  const heading=React.useId(),[open,setOpen]=React.useState(false);
  return <section className="tsugi-app-general" aria-labelledby={heading} data-ui="discord-webhook-settings">
    <h3 id={heading} className="flex items-center gap-2"><FaDiscord aria-hidden/><Trans>Discord webhooks</Trans></h3>
    <p><Trans>Send reviewed messages to your own Discord channels. Separate from Rich Presence and TSUGI release announcements.</Trans></p>
    <div><button type="button" className="tsugi-read-action" aria-expanded={open} onClick={()=>setOpen(!open)}>{open?<Trans>Close destination manager</Trans>:<Trans>Manage destinations</Trans>}</button></div>
    {open&&<DestinationManager/>}
  </section>;
}
