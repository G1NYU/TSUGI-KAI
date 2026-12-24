import { useId, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';

type Preset<Value> = {id:string;name:string;value:Value};
type Props<Value> = {
  scope:'novel'|'epub'|'pdf';
  value:Value;
  normalize(input:unknown):Value;
  onApply(value:Value):void;
  builtins:ReadonlyArray<{name:string;value:Value}>;
};

function read<Value>(storage:Storage,key:string,normalize:(input:unknown)=>Value):Preset<Value>[] {
  try {
    const raw=storage.getItem(key)??'[]';
    if(raw.length>48_000)return [];
    const rows:unknown=JSON.parse(raw);
    if(!Array.isArray(rows))return [];
    return rows.slice(0,20).flatMap(row=>row&&typeof row==='object'&&typeof row.id==='string'&&
      /^[a-z0-9-]{1,60}$/i.test(row.id)&&typeof row.name==='string'&&row.name.trim().length>0&&row.name.length<=50
      ?[{id:row.id,name:row.name,value:normalize(row.value)}]:[]);
  } catch{return [];}
}

/** Appearance profiles are local to the reader type; no reading position,
 * source data, text, notes or arbitrary CSS is stored here. */
export function ReaderDeskPresets<Value>({scope,value,normalize,onApply,builtins}:Props<Value>) {
  const key='tsugi-reader-desk-profiles-v1:'+scope;
  const [presets,setPresets]=useState(()=>read(localStorage,key,normalize));
  const [draft,setDraft]=useState<string|null>(null);
  const [problem,setProblem]=useState(false);
  const label=useId();
  function write(next:Preset<Value>[]) {
    try{localStorage.setItem(key,JSON.stringify(next));setPresets(next);setProblem(false);return true;}
    catch{setProblem(true);return false;}
  }
  return <section className="rd-setting-group tsugi-settings-section">
    <h3><Trans>Reading profiles</Trans></h3>
    <div className="rd-preset-list">
      {builtins.map(({name,value},i)=><div className="rd-preset-row" key={i}><strong>{name}</strong>
        <button type="button" className="rd-outline" aria-label={t`Apply ${name}`} onClick={()=>onApply(normalize(value))}><Trans>Apply</Trans></button>
      </div>)}
      {presets.map(({id,name,value})=><div className="rd-preset-row" key={id}><strong>{name}</strong>
        <button type="button" className="rd-outline" aria-label={t`Apply ${name}`} onClick={()=>onApply(value)}><Trans>Apply</Trans></button>
        <button type="button" className="rd-icon-button" aria-label={t`Remove profile ${name}`}
          onClick={()=>write(read(localStorage,key,normalize).filter(x=>x.id!==id))}>×</button>
      </div>)}
    </div>
    {draft!==null?<form onSubmit={event=>{
      event.preventDefault();
      const name=draft.trim();
      const current=read(localStorage,key,normalize);
      if(name&&current.length<20&&write([...current,{id:crypto.randomUUID(),name,value:normalize(value)}]))setDraft(null);
    }}>
      <label htmlFor={label}><Trans>Profile name</Trans></label>
      <input id={label} maxLength={50} value={draft} onChange={event=>setDraft(event.target.value)} />
      <div className="rd-setting-actions">
        <button type="submit" className="rd-primary" disabled={!draft.trim()}><Trans>Save profile</Trans></button>
        <button type="button" className="rd-outline" onClick={()=>setDraft(null)}><Trans>Cancel</Trans></button>
      </div>
    </form>:<div className="rd-setting-actions">
      <button type="button" className="rd-outline" disabled={presets.length>=20} onClick={()=>setDraft('')}><Trans>Save current preset</Trans></button>
    </div>}
    {problem&&<p role="status" className="rd-hint"><Trans>Could not save reading profiles on this device.</Trans></p>}
  </section>;
}
