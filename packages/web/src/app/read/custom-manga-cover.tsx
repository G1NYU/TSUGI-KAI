import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { nativeCoverKey,prepareReaderCover,type CoverImage,type CoverRecord } from '@/lib/backup/reader-covers';
import { getCustomCover,saveCustomCover,READER_COVERS_CHANGED } from '@/lib/backup/reader-cover-store';
import { importedTitleKeys,type ImportedLibraryTitle } from './library-items';

export function customCoverKeys(imported?:ImportedLibraryTitle,native?:{sourceId?:string;readerIdentity?:string}){
  const source=nativeCoverKey(native?.sourceId??imported?.binding?.sourceId,native?.readerIdentity??imported?.binding?.identity);
  const original=nativeCoverKey(imported?.deferred?.backup?.sourceId,imported?.deferred?.backup?.identity);
  return [...new Set([...(imported?importedTitleKeys(imported):[]),...(source?[source]:[]),...(original?[original]:[])])];
}
function useCoverRecord(keys:readonly string[],active:boolean,target?:React.RefObject<HTMLDivElement|null>){
  const signature=keys.join('|');
  const [state,setState]=React.useState<{key:string;ready:boolean;record?:CoverRecord}>({key:'',ready:false});
  React.useEffect(()=>{
    if(!active||!signature)return;
    let cancelled=false,started=false,request=0;
    const load=()=>{started=true;const id=++request;void getCustomCover(signature.split('|')).then(record=>{if(!cancelled&&id===request)setState({key:signature,ready:true,record});});};
    const changed=()=>{if(started)load();};
    const node=target?.current;
    let observer:IntersectionObserver|undefined;
    if(node){observer=new IntersectionObserver(rows=>{if(rows.some(row=>row.isIntersecting)){observer?.disconnect();load();}},{rootMargin:'160px'});observer.observe(node);}
    else if(!target)load();
    window.addEventListener(READER_COVERS_CHANGED,changed);
    return()=>{cancelled=true;observer?.disconnect();window.removeEventListener(READER_COVERS_CHANGED,changed);};
  },[signature,active,target]);
  return {record:state.key===signature?state.record:undefined,ready:!signature||state.key===signature&&state.ready};
}
function useObjectUrl(image?:Blob){
  const [state,setState]=React.useState<{image:Blob;url:string}>();
  React.useEffect(()=>{if(!image){setState(undefined);return;}const url=URL.createObjectURL(image);setState({image,url});return()=>URL.revokeObjectURL(url);},[image]);
  return image&&state?.image===image?state.url:undefined;
}
export function useCustomMangaCover(keys:readonly string[],active:boolean,target:React.RefObject<HTMLDivElement|null>){
  const {record,ready}=useCoverRecord(keys,active,target),url=useObjectUrl(record?.image);
  const [failed,setFailed]=React.useState<string>();
  return {url:url!==failed?url:undefined,pending:active&&(!ready||!!record&&!url),failed:()=>setFailed(url)};
}
export function CustomCoverEditor({keys,disabled=false,onRefresh,trailingAction}:{keys:readonly string[];disabled?:boolean;onRefresh?:()=>Promise<void>;trailingAction?:React.ReactNode}){
  const {record,ready}=useCoverRecord(keys,true);
  const [draft,setDraft]=React.useState<CoverImage>();
  const [busy,setBusy]=React.useState(false),[error,setError]=React.useState(''),[notice,setNotice]=React.useState(''),[reset,setReset]=React.useState(false);
  const input=React.useRef<HTMLInputElement>(null),revision=React.useRef(0);
  const signature=keys.join('|'),preview=useObjectUrl(draft?.image);
  React.useEffect(()=>{revision.current++;setDraft(undefined);setError('');setNotice('');setReset(false);setBusy(false);return()=>{revision.current++;};},[signature]);
  async function choose(file?:File){
    if(!file||busy||disabled)return;
    const token=++revision.current;setBusy(true);setError('');setNotice('');setDraft(undefined);setReset(false);
    try{const image=await prepareReaderCover(file);if(token===revision.current)setDraft(image);}
    catch{if(token===revision.current)setError(t`Choose a valid JPEG, PNG or WebP image up to 12 MiB. The image must fit the supported dimensions.`);}
    finally{if(token===revision.current)setBusy(false);}
  }
  async function save(clear=false){
    if(busy||disabled||(!clear&&!draft))return;
    const token=++revision.current;setBusy(true);setError('');setNotice('');
    try{await saveCustomCover(signature.split('|'),clear?undefined:draft);if(token===revision.current){setDraft(undefined);setReset(false);setNotice(clear?t`Automatic cover restored.`:t`Custom cover saved on this device.`);}}
    catch{if(token===revision.current)setError(t`Could not save artwork. Check available storage and the custom cover limit.`);}
    finally{if(token===revision.current)setBusy(false);}
  }
  async function refresh(){
    if(!onRefresh||busy||disabled)return;
    const token=++revision.current;setBusy(true);setError('');setNotice('');
    try{await onRefresh();if(token===revision.current)setNotice(t`Automatic artwork refreshed.`);}
    catch{if(token===revision.current)setError(t`Could not refresh automatic artwork.`);}
    finally{if(token===revision.current)setBusy(false);}
  }
  if(!keys.length)return null;
  return <section className="mt-4 space-y-3" data-ui="custom-manga-cover-editor">
    <input type="file" className="sr-only" tabIndex={-1} ref={input} accept="image/jpeg,image/png,image/webp,.jpg,.jpeg,.png,.webp" aria-label={t`Choose custom manga cover`} disabled={disabled||busy} onChange={event=>{const file=event.target.files?.[0];event.target.value='';void choose(file);}}/>
    <div className="reader-cover-actions flex flex-wrap gap-2">
      <button type="button" className="tsugi-read-action tsugi-file-action" disabled={disabled||busy||!ready} onClick={()=>input.current?.click()}>{record?<Trans>Replace cover</Trans>:<Trans>Change cover</Trans>}</button>
      {onRefresh&&!record&&!draft&&<button type="button" className="tsugi-read-action" disabled={disabled||busy||!ready} onClick={()=>void refresh()}><Trans>Refresh automatic cover</Trans></button>}
      {record&&!draft&&<button type="button" className="tsugi-read-action" disabled={disabled||busy} onClick={()=>setReset(true)}><Trans>Reset cover</Trans></button>}
      {trailingAction}
    </div>
    {preview&&draft&&<div className="flex items-start gap-4"><div className="w-24 shrink-0"><img className="w-full rounded-md" src={preview} alt={t`Custom cover preview`}/></div><div className="space-y-2"><p><Trans>Cover preview</Trans></p><p className="text-sm text-[--tsugi-muted]">{draft.width} × {draft.height}</p><div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={disabled||busy} onClick={()=>void save()}><Trans>Save cover</Trans></button><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setDraft(undefined)}><Trans>Cancel</Trans></button></div></div></div>}
    {reset&&<div className="space-y-2"><p><Trans>Remove your custom image and return to automatic artwork?</Trans></p><div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action" disabled={disabled||busy} onClick={()=>void save(true)}><Trans>Confirm reset</Trans></button><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setReset(false)}><Trans>Cancel</Trans></button></div></div>}
    {busy&&<p role="status"><Trans>Preparing artwork…</Trans></p>}
    {error&&<p role="alert" className="tsugi-read-error">{error}</p>}
    {notice&&<p role="status" className="text-sm text-[--tsugi-muted]">{notice}</p>}
  </section>;
}
