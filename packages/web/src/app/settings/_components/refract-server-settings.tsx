import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { Button } from '@aiostreams/ui/button';
import { useSession } from '@/lib/jellyfin/session';
import { useFeature } from '@/lib/jellyfin/server-info';
import { kaiEdition } from '@/lib/edition';
import { appBridge } from '@/lib/hosts/shell/bridge';
import { AddonError, listAddonProfiles, refractServerStatus, refractServerLink, type RefractServerStatus } from '@/lib/hosts/shell/stremio';
import { serverRefractScope } from '@/lib/playback/server-refract-identity';
import { SettingsCard, SettingsRow } from './settings-card';
import { RefractSettings } from '@/components/shell/refract-settings';

type LinkState={profileId:number;profileName:string;scope:string;status:RefractServerStatus};
function feedback(error:unknown):string{
  if(error instanceof AddonError){
    if(error.code==='refract-conflict')return t`This server account is already linked to another Watch profile. Switch to that profile and unlink it first.`;
    if(error.code==='profile-changed')return t`The active Watch profile changed. Reopen this setting.`;
    if(error.code==='refract-disconnected')return t`Connect Refract for your local profile first.`;
  }
  return t`Could not update the Refract link. Reopen this setting and try again.`;
}

/** Linking is explicit and native; the account address and identifier are
 * hashed in the renderer, and no Refract key is copied to the server hub. */
export function RefractServerSettings(){
  const {client,user}=useSession();
  const hasHistory=useFeature('history');
  const nativeAvailable=appBridge()?.platform==='windows'&&!!appBridge()?.stremioAddons;
  const available=hasHistory&&nativeAvailable;
  const [link,setLink]=React.useState<LinkState|null>(null);
  const [busy,setBusy]=React.useState(false);
  const [manage,setManage]=React.useState(false);
  const [error,setError]=React.useState('');
  const revision=React.useRef(0);
  React.useEffect(()=>{
    const request=++revision.current;
    setLink(null);setBusy(false);setManage(false);setError('');
    if(!available)return;
    setBusy(true);
    void (async()=>{
      const scope=await serverRefractScope(client.base,user.Id);
      if(!scope)throw new Error('unsupported');
      const profiles=await listAddonProfiles();
      const profile=profiles.profiles.find(row=>row.profileId===profiles.activeProfileId);
      if(!profile)throw new Error('profile');
      const status=await refractServerStatus(profile.profileId,scope);
      if(revision.current===request)setLink({profileId:profile.profileId,profileName:profile.name,scope,status});
    })().catch((e:unknown)=>{if(revision.current===request)setError(feedback(e));})
      .finally(()=>{if(revision.current===request)setBusy(false);});
    return ()=>{++revision.current;};
  },[available,client.base,user.Id]);
  async function toggle(){
    if(!link||busy)return;
    const request=revision.current;
    setBusy(true);setError('');
    try{
      const status=await refractServerLink(link.profileId,link.scope,!link.status.bindingId);
      if(revision.current===request)setLink({...link,status});
    }catch(e){if(revision.current===request)setError(feedback(e));}
    finally{if(revision.current===request)setBusy(false);}
  }
  async function runManage(work:()=>Promise<void>){
    if(!link)return;
    const request=revision.current;
    setBusy(true);setError('');
    try{
      await work();
      if(revision.current!==request)return;
      const status=await refractServerStatus(link.profileId,link.scope);
      if(revision.current===request)setLink({...link,status});
    }catch(e){if(revision.current===request)setError(feedback(e));}
    finally{if(revision.current===request)setBusy(false);}
  }
  if(!available)return kaiEdition ? <SettingsCard name="refract-server" title={t`Refract tracking`} holds="local">
    <p role="status" className="text-sm text-[--muted]">{nativeAvailable?<Trans>This connected server does not advertise playback-history support. Refract tracking needs that capability; no link or watch events will be sent.</Trans>:<Trans>Refract tracking requires the native Windows integration. It is not available in this environment.</Trans>}</p>
  </SettingsCard> : null;
  const profileName=link?.profileName, username=link?.status.username;
  return <SettingsCard name="refract-server" title={t`Refract tracking`} holds="local"
    description={t`Connect Refract to your local profile. Only verified movies and episodes played in this app are tracked.`}>
    {link&&<SettingsRow label={<Trans>Local profile: {profileName}</Trans>}
      help={link.status.connected?<Trans>Refract account: {username}</Trans>:<Trans>Connect a personal Refract key for this local profile.</Trans>}>
      {link.status.connected?<Button intent="gray-outline" disabled={busy} onClick={()=>void toggle()}>
        {link.status.bindingId?<Trans>Unlink server account</Trans>:<Trans>Link this server account</Trans>}
      </Button>:<Button intent="gray-outline" disabled={busy} aria-expanded={manage} onClick={()=>setManage(value=>!value)}>
        {manage?<Trans>Hide connection setup</Trans>:<Trans>Connect Refract</Trans>}
      </Button>}
    </SettingsRow>}
    {link?.status.connected&&<SettingsRow label={<Trans>Connection and tracking preferences</Trans>} help={<Trans>Manage the personal key, completion threshold and delivery status.</Trans>}>
      <Button intent="gray-outline" disabled={busy} aria-expanded={manage} onClick={()=>setManage(value=>!value)}>
        {manage?<Trans>Hide connection settings</Trans>:<Trans>Manage Refract</Trans>}
      </Button>
    </SettingsRow>}
    {link&&manage&&<RefractSettings key={`${link.profileId}:${link.scope}`} profileId={link.profileId} busy={busy} run={runManage} embedded/>}
    {link?.status.bindingId&&<p role="status" className="text-sm text-[--muted]">{link.status.enabled?<Trans>Linked. Playback uses your tracking preference.</Trans>:<Trans>Linked, but tracking is paused. Enable it in connection settings.</Trans>}</p>}
    <p className="text-sm text-[--muted]"><Trans>Use one Refract integration per viewing. If your server already reports to Refract, disable that duplicate tracking before linking.</Trans></p>
    {busy&&!link&&<p role="status" className="text-sm text-[--muted]"><Trans>Checking local profile…</Trans></p>}
    {error&&<p role="alert" className="text-sm text-amber-200">{error}</p>}
  </SettingsCard>;
}
