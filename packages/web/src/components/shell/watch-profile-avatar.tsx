import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { RailGlyph } from '@/components/movie-icons';
import { readWatchAvatar,writeWatchAvatar,prepareWatchAvatar } from '@/lib/watch-profile-avatar';

export function WatchProfileAvatar({profileId,name,rail=false}:{profileId:number;name:string;rail?:boolean}){
  const src=readWatchAvatar(profileId);
  const [failed,setFailed]=React.useState<string|null>(null);
  return <span className="tsugi-watch-avatar tsugi-watch-avatar-minimal" data-color={profileId%6} aria-hidden="true">
    {src&&src!==failed?<img data-ui="watch-avatar-image" src={src} alt="" onError={()=>setFailed(src)}/>:rail?<RailGlyph name="people"/>:Array.from(name.trim())[0]?.toUpperCase()??'?'}
  </span>;
}

export function WatchProfilePicture({profileId,name,busy,onChanged}:{profileId:number;name:string;busy:boolean;onChanged():void}){
  const input=React.useRef<HTMLInputElement>(null);
  const alive=React.useRef(false);
  const pending=React.useRef(false);
  const [saving,setSaving]=React.useState(false);
  const [error,setError]=React.useState('');
  const [notice,setNotice]=React.useState('');
  React.useEffect(()=>{alive.current=true;return()=>{alive.current=false;};},[]);
  async function choose(file:File){
    if(pending.current||busy)return;
    pending.current=true;setSaving(true);setError('');setNotice('');
    try{
      const picture=await prepareWatchAvatar(file);
      if(!alive.current)return;
      writeWatchAvatar(profileId,picture);
      onChanged();setNotice(t`Profile picture saved.`);
    }catch{if(alive.current)setError(t`Could not save the profile picture. Choose a supported image or check local storage.`);}
    finally{pending.current=false;if(alive.current)setSaving(false);}
  }
  function remove(){
    setError('');setNotice('');
    try{writeWatchAvatar(profileId,null);onChanged();setNotice(t`Profile picture removed.`);}
    catch{setError(t`Could not remove the profile picture. Check local storage.`);}
  }
  return <section className="tsugi-watch-profile-picture" data-ui="watch-profile-picture">
    <h4><Trans>Profile picture</Trans></h4>
    <div className="tsugi-watch-profile-picture-row">
      <WatchProfileAvatar profileId={profileId} name={name}/>
      <div>
        <input ref={input} type="file" hidden accept="image/png,image/jpeg,image/webp" aria-label={t`Choose profile picture`} disabled={busy||saving} onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';if(file)void choose(file);}}/>
        <button type="button" className="tsugi-read-action tsugi-file-action" disabled={busy||saving} onClick={()=>input.current?.click()}>{saving?<Trans>Saving picture…</Trans>:<Trans>Change profile picture</Trans>}</button>
        {readWatchAvatar(profileId)&&<button type="button" className="tsugi-read-action" disabled={busy||saving} onClick={remove}><Trans>Remove profile picture</Trans></button>}
      </div>
    </div>
    <p className="tsugi-watch-muted"><Trans>PNG, JPEG or WebP, up to 4 MB and 4096 × 4096 pixels. Images stay on this device and are not uploaded or included in portable backups.</Trans></p>
    {error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
  </section>;
}
