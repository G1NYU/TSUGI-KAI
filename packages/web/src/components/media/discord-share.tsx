import React from 'react';
import { FaDiscord } from 'react-icons/fa';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { publicShareIdentity, type DiscordShareMedia } from '@/lib/discord-share-model';
import { AddonError,listAddonProfiles,getDiscordWebhookStatus,reviewDiscordShare,sendDiscordShare,discardDiscordShare,cancelDiscordWebhook,type AddonProfile,type DiscordWebhookStatus,type DiscordShareReview } from '@/lib/hosts/shell/stremio';
import type { CardContextAction } from './card-context-menu';

type Request={media:DiscordShareMedia;profileId?:number};
let current:Request|null=null;
const subscribers=new Set<()=>void>();
const subscribe=(fn:()=>void)=>{subscribers.add(fn);return()=>{subscribers.delete(fn);};};
const snapshot=()=>current;
function publish(value:Request|null){current=value;for(const listener of subscribers)listener();}
export function canDiscordShare(){return !!appBridge()?.stremioAddons;}
export function openDiscordShare(media:DiscordShareMedia,profileId?:number){
  if(canDiscordShare()&&!current)publish({media,profileId});
}
export function discordShareActions(media:DiscordShareMedia,profileId?:number):CardContextAction[]{
  return canDiscordShare()?[{id:'discord-share',label:t`Share to Discord`,group:t`Share`,run:()=>openDiscordShare(media,profileId)}]:[];
}
function failure(error:unknown,sending=false){
  const code=error instanceof AddonError?error.code:'';
  switch(code){
    case 'profile-changed':return t`The active profile changed. Close this share and open it again.`;
    case 'discord-webhook-text':return t`Use plain text without links, paths, mentions or token-like strings. Edit the title, details or comment and preview again.`;
    case 'discord-webhook-media':return t`The catalogue identity or rating is invalid. Remove the public link or adjust the rating.`;
    case 'discord-webhook-review':return t`This review expired or the destination changed. Preview the message again.`;
    case 'discord-webhook-private':return t`Webhook Private mode is on. Change it in App settings to share.`;
    case 'discord-webhook-disabled':return t`This destination is disabled. Choose an enabled destination.`;
    case 'discord-webhook-rate-limited':return t`Wait before attempting another delivery. No automatic retry will occur.`;
    case 'discord-webhook-busy':return t`Another webhook delivery is in progress.`;
    default:return sending?t`Delivery is uncertain. Check your Discord channel before trying again.`:t`Could not prepare this share. Check your webhook settings and try again.`;
  }
}
function ShareDialog({request,onClose}:{request:Request;onClose():void}){
  const node=React.useRef<HTMLDialogElement>(null),alive=React.useRef(false),lock=React.useRef(false);
  const held=React.useRef<{profileId:number;reviewId:string}|null>(null);
  const [profile,setProfile]=React.useState<AddonProfile|null>(null),[status,setStatus]=React.useState<DiscordWebhookStatus|null>(null);
  const [destination,setDestination]=React.useState(0);
  const [title,setTitle]=React.useState(request.media.title),[subtitle,setSubtitle]=React.useState(request.media.subtitle??'');
  const [rating,setRating]=React.useState(''),[comment,setComment]=React.useState('');
  const [link,setLink]=React.useState(!!request.media.catalogue),[art,setArt]=React.useState(false);
  const [review,setReview]=React.useState<DiscordShareReview|null>(null),[busy,setBusy]=React.useState<'preview'|'send'|null>(null);
  const [error,setError]=React.useState(''),[notice,setNotice]=React.useState(''),[finished,setFinished]=React.useState(false);
  const [cancelling,setCancelling]=React.useState(false);
  const dialogId=React.useId(),identity=publicShareIdentity(request.media.catalogue,request.media.kind);
  function discard(){
    const old=held.current;held.current=null;
    if(old)void discardDiscordShare(old.profileId,old.reviewId).catch(()=>{/* Native reviews expire and cannot send on their own. */});
  }
  React.useEffect(()=>{
    const dialog=node.current;alive.current=true;
    if(dialog&&!dialog.open)dialog.showModal();
    let live=true;
    void (async()=>{
      try{
        const list=await listAddonProfiles();
        if(request.profileId!==undefined&&request.profileId!==list.activeProfileId)throw new AddonError('profile-changed');
        const active=list.profiles.find(row=>row.profileId===list.activeProfileId);
        if(!active)throw new AddonError('profile-changed');
        const next=await getDiscordWebhookStatus(active.profileId);
        if(live){setProfile(active);setStatus(next);}
      }catch(e){if(live)setError(failure(e));}
    })();
    return()=>{live=false;alive.current=false;discard();if(dialog?.open)dialog.close();};
  },[request]);
  const destinations=status?.destinations.filter(d=>d.enabled)??[];
  const selected=destinations.find(d=>d.destinationId===destination);
  const disabled=!profile||!status||status.privateMode||!selected||!!busy||finished;
  async function preview(event:React.FormEvent){
    event.preventDefault();
    if(disabled||!profile||!selected||!title.trim()||lock.current)return;
    const id=profile.profileId;
    lock.current=true;setBusy('preview');setError('');setNotice('');
    const media:DiscordShareMedia={kind:request.media.kind,title:title.trim(),subtitle:subtitle.trim()||undefined,
      catalogue:link?request.media.catalogue:undefined,includeArtwork:link&&art,rating:rating?Number(rating):undefined,comment:comment.trim()||undefined};
    try{
      const result=await reviewDiscordShare(id,selected.destinationId,media);
      if(!alive.current){void discardDiscordShare(id,result.reviewId).catch(()=>{});return;}
      if(result.destinationLabel!==selected.label){void discardDiscordShare(id,result.reviewId).catch(()=>{});throw new AddonError('discord-webhook-review');}
      held.current={profileId:id,reviewId:result.reviewId};setReview(result);
    }catch(e){if(alive.current)setError(failure(e));}
    finally{lock.current=false;if(alive.current)setBusy(null);}
  }
  function edit(){discard();setReview(null);setError('');setNotice('');}
  async function send(){
    if(!profile||!review||lock.current||finished)return;
    const id=profile.profileId,approved=review;
    lock.current=true;held.current=null;setBusy('send');setError('');setNotice('');
    try{
      const result=await sendDiscordShare(id,approved.destinationId,approved.reviewId);
      if(!alive.current)return;
      switch(result.state){
        case 'sent':setNotice(t`Message delivered to Discord.`);setFinished(true);break;
        case 'cancelled':setNotice(t`Delivery cancelled before sending.`);setFinished(true);break;
        case 'destination-rejected':setError(t`Discord rejected this destination. Check its URL in App settings.`);setFinished(true);break;
        case 'rate-limited':setError(t`Discord requested a pause. No automatic retry will occur.`);setFinished(true);break;
        case 'delivery-uncertain':setError(t`Delivery is uncertain. Check the Discord channel before sharing again.`);setFinished(true);break;
      }
    }catch(e){
      if(alive.current){setError(failure(e,true));if(e instanceof AddonError&&e.code==='discord-webhook-review')setReview(null);else setFinished(true);}
    }finally{lock.current=false;if(alive.current)setBusy(null);}
  }
  async function cancel(){
    if(!profile||busy!=='send'||cancelling)return;
    setCancelling(true);
    try{const state=await cancelDiscordWebhook(profile.profileId);if(alive.current)setNotice(state==='cancelled'?t`Cancellation requested before sending.`:state==='already-sending'?t`The request is already in flight and cannot be recalled.`:t`No pending delivery.`);}
    catch(e){if(alive.current)setError(failure(e,true));}
    finally{if(alive.current)setCancelling(false);}
  }
  function close(){if(busy==='send')return;discard();onClose();}
  const profileName=profile?.name??'';
  return <dialog ref={node} className="tsugi-global-settings kura-import-review tsugi-discord-share" aria-labelledby={dialogId} data-ui="discord-share-dialog" onCancel={event=>{event.preventDefault();close();}}>
    <header className="flex items-start justify-between gap-3"><div className="min-w-0"><h2 id={dialogId} className="flex items-center gap-2"><FaDiscord aria-hidden/><Trans>Share to Discord</Trans></h2>
      {profile&&<p><Trans>Profile: {profileName}</Trans></p>}</div><button type="button" className="tsugi-read-action" disabled={busy==='send'} onClick={close}><Trans>Close</Trans></button></header>
    {!profile&&!error&&<p role="status"><Trans>Loading destinations…</Trans></p>}
    {status?.privateMode&&<p role="status"><Trans>Webhook Private mode is on. Manage destinations in App settings.</Trans></p>}
    {status&&!status.privateMode&&!destinations.length&&<p role="status"><Trans>No enabled destinations. Add and enable a Discord webhook in App settings.</Trans></p>}
    {profile&&status&&!status.privateMode&&!!destinations.length&&!review&&!finished&&<form className="space-y-3 min-w-0" onSubmit={preview}>
      <label className="grid gap-1"><span><Trans>Destination</Trans></span><select className="tsugi-read-input w-full" value={destination||''} required disabled={!!busy} onChange={event=>setDestination(Number(event.target.value))}><option value=""><Trans>Choose a channel</Trans></option>{destinations.map(row=><option key={row.destinationId} value={row.destinationId}>{row.label}</option>)}</select></label>
      <label className="grid gap-1"><span><Trans>Display title</Trans></span><input autoComplete="off" className="tsugi-read-input w-full" required value={title} maxLength={320} disabled={!!busy} onChange={event=>setTitle(event.target.value)}/></label>
      <label className="grid gap-1"><span><Trans>Details (optional)</Trans></span><input autoComplete="off" className="tsugi-read-input w-full" value={subtitle} maxLength={240} disabled={!!busy} onChange={event=>setSubtitle(event.target.value)}/></label>
      <div className="grid gap-2"><label className="grid gap-1"><span><Trans>Rating (optional)</Trans></span><select className="tsugi-read-input w-full" value={rating} disabled={!!busy} onChange={event=>setRating(event.target.value)}><option value=""><Trans>No rating</Trans></option>{Array.from({length:10},(_,i)=><option key={i+1} value={i+1}>{i+1}/10</option>)}</select></label>
      <label className="grid gap-1"><span><Trans>Comment (optional)</Trans></span><textarea rows={2} className="tsugi-read-input w-full resize-y" value={comment} maxLength={320} disabled={!!busy} onChange={event=>setComment(event.target.value)}/></label></div>
      {identity&&<label className="flex items-start gap-2"><input type="checkbox" checked={link} disabled={!!busy} onChange={event=>setLink(event.target.checked)}/><span><Trans>Include public catalogue link</Trans><span className="block text-xs text-[--tsugi-muted] break-all">{identity.url}</span></span></label>}
      {identity?.artwork&&link&&<label className="flex items-center gap-2"><input type="checkbox" checked={art} disabled={!!busy} onChange={event=>setArt(event.target.checked)}/><Trans>Include public artwork</Trans></label>}
      <p className="text-sm text-[--tsugi-muted]"><Trans>Only the reviewed text and selected public catalogue information will be sent. No files, playback links or history.</Trans></p>
      <div className="flex flex-wrap gap-2"><button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={disabled||!title.trim()}>{busy==='preview'?<Trans>Preparing preview…</Trans>:<Trans>Preview message</Trans>}</button><button type="button" className="tsugi-read-action" onClick={close}><Trans>Cancel</Trans></button></div>
    </form>}
    {review&&<section className="space-y-3 min-w-0" data-ui="discord-share-preview">
      <div className="flex flex-wrap justify-between gap-2 text-sm"><span><Trans>Sending to</Trans></span><strong className="break-all">{review.destinationLabel}</strong></div>
      <div className="space-y-2 border-l-2 py-2 pl-3 min-w-0" style={{borderColor:'#'+review.preview.color.toString(16).padStart(6,'0')}}><span className="text-xs text-[--tsugi-muted]">TSUGI</span><strong className="block break-words">{review.preview.title}</strong><p className="whitespace-pre-wrap break-words">{review.preview.description}</p>{review.preview.url&&<p className="text-xs break-all">{review.preview.url}</p>}{review.preview.artwork&&<div className="space-y-1"><img className="max-w-32 max-h-32 object-contain" src={review.preview.artwork} referrerPolicy="no-referrer" alt={t`Public artwork included in message`}/><p className="break-all text-xs text-[--tsugi-muted]">{review.preview.artwork}</p></div>}</div>
      {!finished&&<p><Trans>This exact message will be posted to the selected channel.</Trans></p>}
      <div className="flex flex-wrap gap-2">{!finished&&<><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={!!busy} onClick={()=>void send()}>{busy==='send'?<Trans>Sending…</Trans>:<Trans>Send message</Trans>}</button>{busy==='send'?<button type="button" className="tsugi-read-action" disabled={cancelling} onClick={()=>void cancel()}><Trans>Cancel pending delivery</Trans></button>:<button type="button" className="tsugi-read-action" onClick={edit}><Trans>Edit message</Trans></button>}</>}</div>
    </section>}
    {error&&<p role="alert" className="tsugi-read-error">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {finished&&<button type="button" className="tsugi-read-action" onClick={close}><Trans>Done</Trans></button>}
  </dialog>;
}
export function DiscordShareHost(){
  const request=React.useSyncExternalStore(subscribe,snapshot,snapshot);
  return request?<ShareDialog request={request} onClose={()=>publish(null)}/>:null;
}
