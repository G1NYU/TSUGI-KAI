import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { fetchAniListManga, parseFernCsv, mergeAniListEntries, type AniListImport } from '@/lib/anilist-collection';
import { load, persist } from '@/lib/backup/mal-manga';

type Preview={data:AniListImport;raw:string|null;added:number;existing:number;changed:number};
export function AniListImportPanel({busy,onBusyChange,onOpenLibrary}:{busy:boolean;onBusyChange(value:boolean):void;onOpenLibrary():void}){
  const [method,setMethod]=React.useState<'public'|'csv'>('public');
  const [username,setUsername]=React.useState('');
  const [preview,setPreview]=React.useState<Preview|null>(null);
  const [replace,setReplace]=React.useState(false);
  const [loading,setLoading]=React.useState(false);
  const [count,setCount]=React.useState(0);
  const [error,setError]=React.useState('');
  const [saved,setSaved]=React.useState<number|null>(null);
  const file=React.useRef<HTMLInputElement>(null);
  const controller=React.useRef<AbortController|null>(null);
  const previewHeading=React.useRef<HTMLHeadingElement>(null);
  const locked=busy||loading;
  React.useEffect(()=>()=>{controller.current?.abort();},[]);
  React.useEffect(()=>{if(preview)previewHeading.current?.focus({preventScroll:true});},[preview]);
  function review(data:AniListImport){
    const current=load(),existing=new Map(current.anilistEntries.map(row=>[row.anilistId,row]));
    const retained=data.entries.filter(row=>existing.has(row.anilistId));
    const replacement=mergeAniListEntries(current.anilistEntries,data.entries,true);
    const changed=new Set(replacement.filter(row=>existing.has(row.anilistId)&&JSON.stringify(existing.get(row.anilistId))!==JSON.stringify(row)).map(row=>row.anilistId));
    setPreview({data,raw:current.raw,added:data.entries.length-retained.length,existing:retained.length,changed:changed.size});
    setReplace(false);
  }
  async function prepare(work:(signal:AbortSignal)=>Promise<AniListImport>){
    if(locked||controller.current)return;
    const task=new AbortController();controller.current=task;
    setLoading(true);onBusyChange(true);setError('');setSaved(null);setPreview(null);setCount(0);
    try{
      const data=await work(task.signal);
      task.signal.throwIfAborted();
      review(data);
    }catch(reason){
      if(task.signal.aborted)return;
      setError(reason instanceof Error&&reason.message==='anilist-rate-limit'?t({id:'AniList import rate limited',message:'AniList is temporarily limiting requests. Try again later or use a Fern CSV export.'}):method==='csv'?t({id:'Invalid Fern manga CSV',message:'Choose a valid Fern manga CSV export, up to 8 MiB and 10,000 rows. Nothing was imported.'}):t({id:'AniList public list unavailable',message:'Could not read the complete public manga list. Check the username and privacy settings, or import a Fern CSV. Nothing was imported.'}));
    }finally{
      if(controller.current===task){controller.current=null;setLoading(false);onBusyChange(false);}
    }
  }
  function publicList(){
    const input=username.trim();
    const name=/^https:\/\/anilist\.co\/user\/([A-Za-z0-9_-]{1,32})\/?(?:mangalist\/?)?$/i.exec(input)?.[1]??input;
    return prepare(signal=>fetchAniListManga(name,signal,setCount));
  }
  function chooseFile(value?:File){
    if(!value)return;
    return prepare(async signal=>{
      if(!/\.csv$/i.test(value.name)||value.size>8*1024*1024||value.size===0)throw Error('anilist-file');
      const raw=await value.arrayBuffer();signal.throwIfAborted();
      return parseFernCsv(new TextDecoder('utf-8',{fatal:true}).decode(raw));
    });
  }
  function save(){
    if(!preview||locked)return;
    setError('');
    try{
      const current=load();
      if(current.raw!==preview.raw){review(preview.data);setError(t({id:'AniList collection changed',message:'The library changed. Review the refreshed counts before saving.'}));return;}
      const entries=mergeAniListEntries(current.anilistEntries,preview.data.entries,replace);
      persist(current,current.entries,current.links,{anilistEntries:entries,anilistLinks:current.anilistLinks});
      setSaved(preview.added+(replace?preview.changed:0));setPreview(null);setReplace(false);
    }catch{setError(t({id:'AniList import save failed',message:'The collection could not be saved. Check available storage and the collection limit. Existing source assignments have not been intentionally changed.'}));}
  }
  function selectMethod(value:'public'|'csv'){setMethod(value);setPreview(null);setError('');setSaved(null);}
  return <section data-ui="anilist-import" className="yomi-transfer-list-actions space-y-3">
    <p><Trans id="AniList import introduction">Import your manga list directly into your library, without installing extensions. This is a one-time import, not account sync.</Trans></p>
    <div className="tsugi-read-subnav" role="group" aria-label={t({id:'AniList import method',message:'AniList import method'})}>
      <button type="button" aria-pressed={method==='public'} aria-current={method==='public'?'page':undefined} disabled={locked} onClick={()=>selectMethod('public')}><Trans id="Public AniList profile">Public profile</Trans></button>
      <button type="button" aria-pressed={method==='csv'} aria-current={method==='csv'?'page':undefined} disabled={locked} onClick={()=>selectMethod('csv')}><Trans id="Fern CSV">Fern CSV</Trans></button>
    </div>
    {method==='public'?<form className="space-y-2" onSubmit={event=>{event.preventDefault();void publicList();}}>
      <label className="block text-sm" htmlFor="anilist-import-username"><Trans id="AniList username or profile URL">AniList username or profile URL</Trans></label>
      <div className="flex flex-wrap gap-2"><input id="anilist-import-username" className="tsugi-read-input grow min-w-0" value={username} maxLength={120} disabled={locked} autoComplete="off" onChange={event=>{setUsername(event.target.value);setPreview(null);setSaved(null);}}/><button className="tsugi-read-action tsugi-series-primary" disabled={locked||!username.trim()}><Trans id="Preview AniList library">Preview library</Trans></button></div>
      <p className="text-sm text-[--tsugi-muted]"><Trans id="AniList public access note">Only publicly visible entries are available. Private entries are not retrieved.</Trans></p>
    </form>:<div className="space-y-2">
      <p><Trans id="Fern CSV directions">Open Fern, choose CSV and Manga, then export your list. CSV retains AniList identities even when a title has no MyAnimeList mapping.</Trans></p>
      <div className="flex flex-wrap gap-2"><a className="tsugi-read-action" href="https://fern.ignoffo.dev/export" target="_blank" rel="noopener noreferrer"><Trans id="Open Fern exporter">Open Fern exporter</Trans></a><input ref={file} type="file" accept=".csv,text/csv" className="sr-only" aria-label={t({id:'Choose Fern CSV',message:'Choose Fern CSV'})} disabled={locked} onChange={event=>{const value=event.currentTarget.files?.[0];event.currentTarget.value='';void chooseFile(value);}}/><button type="button" className="tsugi-read-action tsugi-file-action" disabled={locked} onClick={()=>file.current?.click()}><Trans id="Choose Fern CSV">Choose Fern CSV</Trans></button></div>
    </div>}
    <p className="text-sm text-[--tsugi-muted]"><Trans id="AniList import fields note">Reading status, chapter and volume progress, ratings and rereads are retained. Public-profile imports also retain available custom-list names and cover references. Notes, dates, novels and anime are not imported here.</Trans></p>
    {loading&&<div className="flex flex-wrap gap-2 items-center"><p role="status">{count>0?<Trans id="AniList entries retrieved">{count} titles retrieved</Trans>:<Trans id="Reading AniList import">Reading list…</Trans>}</p><button type="button" className="tsugi-read-action" onClick={()=>controller.current?.abort()}><Trans id="Cancel">Cancel</Trans></button></div>}
    {error&&<p role="alert" className="tsugi-read-error">{error}</p>}
    {preview&&<section data-ui="anilist-import-preview" className="space-y-3">
      <h4 ref={previewHeading} tabIndex={-1} className="text-lg font-semibold"><Trans id="Review AniList import">Review import</Trans></h4>
      <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm"><span><Trans id="New titles">New titles</Trans> <strong>{preview.added}</strong></span><span><Trans id="Existing titles">Existing titles</Trans> <strong>{preview.existing}</strong></span><span><Trans id="Excluded titles">Excluded titles</Trans> <strong>{preview.data.skipped}</strong></span></div>
      {preview.changed>0&&<label className="flex items-start gap-2 text-sm"><input type="checkbox" checked={replace} disabled={locked} onChange={event=>setReplace(event.target.checked)}/><span><Trans id="Update existing AniList snapshots">Update existing AniList snapshots</Trans><span className="block text-[--tsugi-muted]"><Trans id="AniList replace progress note">This updates imported status and progress only, not saved chapters or source assignments.</Trans></span></span></label>}
      <p className="text-sm text-[--tsugi-muted]"><Trans id="AniList library review note">All imported titles become library members immediately. Reading sources can be selected later.</Trans></p>
      <div className="flex flex-wrap gap-2"><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={locked||(!preview.added&&(!replace||!preview.changed))} onClick={save}><Trans id="Import reviewed list">Import reviewed list</Trans></button><button type="button" className="tsugi-read-action" disabled={locked} onClick={()=>setPreview(null)}><Trans id="Cancel">Cancel</Trans></button></div>
    </section>}
    {saved!==null&&<div role="status" className="space-y-2"><p><Trans id="AniList import completed">{saved} titles added or updated</Trans></p><button type="button" className="tsugi-read-action tsugi-series-primary" disabled={locked} onClick={onOpenLibrary}><Trans id="Open library">Open library</Trans></button></div>}
  </section>;
}
