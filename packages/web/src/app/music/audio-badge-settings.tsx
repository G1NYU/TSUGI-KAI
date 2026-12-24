import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { LuBadge } from 'react-icons/lu';
import type { AudioBadge } from '@/lib/music/audio-format';
import { AUDIO_BADGE_COLLECTION, BUNDLED_AUDIO_BADGE_PACKS, ORIGINAL_AUDIO_BADGE_PACK, MAX_AUDIO_BADGE_PACK_BYTES,
  activeAudioBadgePack, addAudioBadgePack, removeAudioBadgePack, decodeAudioBadgePack, fetchAudioBadgePack,
  type AudioBadgePack, type AudioBadgePreferences } from '@/lib/music/audio-badge-pack';
import { AudioBadgeRow } from './audio-badge-row';
import { PlayerSettingChoice } from './player-setting-choice';
import { PlayerSettingHeading } from './player-setting-heading';

/* eslint-disable lingui/no-unlocalized-strings -- Stable codec labels and units in illustrative specimens, never mixed into playback. */
const SAMPLE:AudioBadge[]=[
  {label:'FLAC',kind:'codec',origin:'provider'},
  {label:'Opus',kind:'codec',origin:'provider'},
  {label:'Dolby Atmos',kind:'quality',origin:'provider'},
  {label:'Hi-Res',kind:'quality',origin:'provider'},
  {label:'DTS',kind:'codec',origin:'provider'},
  {label:'24-bit',kind:'detail',origin:'provider'},
  {label:'96 kHz',kind:'detail',origin:'provider'},
  {label:'Stereo',kind:'detail',origin:'provider'},
];
/* eslint-enable lingui/no-unlocalized-strings */
export function AudioBadgeSettings({preferences,onChange,lightSurface}:{
  preferences:AudioBadgePreferences;
  onChange(next:AudioBadgePreferences):void;
  lightSurface:boolean;
}){
  const pack=activeAudioBadgePack(preferences);
  const [url,setUrl]=React.useState('');
  const [busy,setBusy]=React.useState(false);
  const [error,setError]=React.useState('');
  const [notice,setNotice]=React.useState('');
  const pending=React.useRef<AbortController|null>(null);
  React.useEffect(()=>()=>{pending.current?.abort();pending.current=null;},[]);
  const change=(next:AudioBadgePreferences)=>{onChange(next);setError('');setNotice('');};
  async function runImport(load:(signal:AbortSignal)=>Promise<AudioBadgePack|null>){
    if(pending.current)return;
    const controller=new AbortController();
    pending.current=controller;setBusy(true);setError('');setNotice('');
    const timeout=setTimeout(()=>controller.abort(),10_000);
    try{
      const imported=await load(controller.signal);
      if(pending.current!==controller)return;
      if(controller.signal.aborted){setError(t`Badge pack import timed out. Try again.`);return;}
      const next=imported&&addAudioBadgePack(preferences,imported);
      if(!next){setError(t`Invalid or conflicting badge pack. Use a valid v1 JSON file with a unique ID.`);return;}
      onChange(next);setUrl('');setNotice(t`Badge pack imported`);
    }catch{
      if(pending.current===controller)setError(t`Could not import badge pack. Check the JSON file or raw GitHub URL and try again.`);
    }finally{
      clearTimeout(timeout);
      if(pending.current===controller){pending.current=null;setBusy(false);}
    }
  }
  const selectedCustom=preferences.custom.some(p=>p.id===pack.id);
  return <section className="tsugi-player-setting-group" aria-label={t`Audio badges`}>
    <PlayerSettingHeading icon={LuBadge} title={t`Audio badges`} />
    <PlayerSettingChoice name={t`Audio badge pack`} label={t`Badge pack`} value={pack.id} disabled={busy}
      onValueChange={value=>change({...preferences,active:value})}>
        {BUNDLED_AUDIO_BADGE_PACKS.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}
        {preferences.custom.length>0&&<optgroup label={t`Imported packs`}>{preferences.custom.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</optgroup>}
    </PlayerSettingChoice>
    <p className="mb-3 text-xs leading-5 text-[--tsugi-muted]">{pack.description}</p>
    <div className="tsugi-audio-pack-preview" aria-label={t`Audio badge preview examples`}>
      <p className="mb-2 text-xs text-[--tsugi-muted]"><Trans>Preview examples</Trans></p>
      <AudioBadgeRow pack={pack} badges={SAMPLE} ui="audio-badge-preview" lightSurface={lightSurface} preview/>
    </div>
    <p className="mt-3 text-xs leading-5 text-[--tsugi-muted]"><Trans>Changes appearance only. Playback metadata stays the same. Saved on this device.</Trans></p>
    <div className="mt-4 flex flex-wrap items-center gap-3 text-sm">
      <button type="button" className="tsugi-read-action" disabled={busy||pack.id===ORIGINAL_AUDIO_BADGE_PACK.id}
        onClick={()=>change({...preferences,active:ORIGINAL_AUDIO_BADGE_PACK.id})}><Trans>Restore original</Trans></button>
      {selectedCustom&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>change(removeAudioBadgePack(preferences,pack.id))}><Trans>Remove imported pack</Trans></button>}
    </div>
    <form className="mt-5 grid gap-2" onSubmit={event=>{event.preventDefault();void runImport(signal=>fetchAudioBadgePack(url.trim(),signal));}}>
      <label className="text-sm text-[--tsugi-muted]" htmlFor="tsugi-audio-pack-url"><Trans>Import from raw GitHub URL</Trans></label>
      <input id="tsugi-audio-pack-url" type="url" className="tsugi-menu-select w-full min-w-0" value={url} maxLength={512} disabled={busy}
        onChange={event=>setUrl(event.target.value)} placeholder={t`Raw GitHub JSON URL`} />
      <button type="submit" className="tsugi-read-action justify-self-start" disabled={busy||!url.trim()}><Trans>Import badge URL</Trans></button>
    </form>
    <label className="mt-4 block text-sm">
      <span className="mb-2 block text-[--tsugi-muted]"><Trans>Import audio badge JSON</Trans></span>
      <input aria-label={t`Import audio badge JSON`} type="file" accept=".json,application/json" disabled={busy}
        className="tsugi-player-file-input" onChange={event=>{
          const file=event.target.files?.[0];event.target.value='';
          if(file)void runImport(async()=>file.size<=MAX_AUDIO_BADGE_PACK_BYTES?decodeAudioBadgePack(await file.text()):null);
        }}/>
    </label>
    {busy&&<p role="status" className="mt-3 text-xs text-[--tsugi-muted]"><Trans>Importing badge pack…</Trans></p>}
    {error&&<p role="alert" className="mt-3 text-xs text-amber-200">{error}</p>}
    {notice&&<p role="status" className="mt-3 text-xs text-[--tsugi-muted]">{notice}</p>}
    <a className="mt-4 inline-block text-sm underline underline-offset-4" href={AUDIO_BADGE_COLLECTION} target="_blank" rel="noopener noreferrer"><Trans>Browse community badge packs</Trans></a>
  </section>;
}
