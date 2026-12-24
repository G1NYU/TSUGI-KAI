import { useId, useRef, useState } from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { FiMoreHorizontal } from 'react-icons/fi';
import { CardActionDropdown } from '@/components/media/card-context-menu';
import { applyLightNovelShelfImport, exportLightNovelShelf, NOVEL_TRANSFER_LIMIT, reviewLightNovelShelfImport, type LightNovelImportReview } from './light-novel-transfer';
import type { LightNovelSnapshot } from './light-novel-library';

type TransferState =
  | { kind: 'idle' | 'reading' }
  | { kind: 'error'; message: string }
  | { kind: 'export'; data: ReturnType<typeof exportLightNovelShelf> }
  | { kind: 'review'; data: LightNovelImportReview };

function errorText(error: unknown, action: 'read' | 'apply' | 'export') {
  switch (error instanceof Error ? error.message : '') {
    case 'novel-transfer-size': return t`Choose a Light Novel shelf JSON backup up to 1 MiB.`;
    case 'novel-transfer-changed': return t`The shelf changed after the review. Open the backup again to see what would be added.`;
    case 'novel-transfer-capacity': return t`This backup would exceed the shelf limit of 512 entries. Nothing was added.`;
    case 'novel-transfer-private-title': return t`A title looks like a link or file path. Rename it before creating a shelf backup.`;
    default:
      if(action==='export')return t`Could not create the shelf backup. No shelf data was changed.`;
      if(action==='apply')return t`Could not add the reviewed entries. No changes were confirmed.`;
      return t`Could not read this Light Novel shelf backup. No shelf data was changed.`;
  }
}

export function NovelShelfTransferActions({disabled, onImport, onNotice}: {
  disabled:boolean; onImport(snapshot:LightNovelSnapshot, ids:string[]):void; onNotice(message:string):void;
}) {
  const [state,setState]=useState<TransferState>({kind:'idle'});
  const opener=useRef<HTMLButtonElement>(null), input=useRef<HTMLInputElement>(null), dialog=useRef<HTMLDialogElement>(null);
  const generation=useRef(0);
  const titleId=useId();
  const label=t`Light Novel shelf backup`;
  const show=()=>{if(dialog.current&&!dialog.current.open)dialog.current.showModal();};

  function startExport() {
    show();
    try { setState({ kind:'export',data:exportLightNovelShelf(localStorage) }); }
    catch(error) { setState({kind:'error',message:errorText(error,'export')}); }
  }
  function exportFile(data: ReturnType<typeof exportLightNovelShelf>) {
    try {
      if (exportLightNovelShelf(localStorage).text !== data.text) throw Error('novel-transfer-changed');
      const url=URL.createObjectURL(new Blob([data.text],{type:'application/json'}));
      const anchor=document.createElement('a');
      anchor.href=url;anchor.download='tsugi-light-novel-shelf.json';
      document.body.appendChild(anchor);anchor.click();anchor.remove();
      window.setTimeout(()=>URL.revokeObjectURL(url),1000);
      onNotice(t`Shelf backup download requested. Check that the file was saved.`);
      dialog.current?.close();
    } catch(error) { setState({kind:'error',message:errorText(error,'export')}); }
  }
  async function read(file: File | undefined) {
    if (!file || disabled) return;
    const operation=++generation.current;
    setState({kind:'reading'});show();
    try {
      if(file.size>NOVEL_TRANSFER_LIMIT)throw Error('novel-transfer-size');
      const text=await file.text();
      if (generation.current!==operation || !dialog.current?.open) return;
      setState({kind:'review',data:reviewLightNovelShelfImport(text,localStorage)});
    } catch(error) {
      if (generation.current===operation&&dialog.current?.open)setState({kind:'error',message:errorText(error,'read')});
    }
  }
  function apply(data:LightNovelImportReview) {
    if (disabled || !data.added) return;
    try {
      const result=applyLightNovelShelfImport(data,localStorage);
      onImport(result.snapshot,result.ids);
      const count=result.ids.length;
      onNotice(t`Added ${count} to your Light Novel shelf. Existing entries were kept.`);
      dialog.current?.close();
    } catch(error) { setState({kind:'error',message:errorText(error,'apply')}); }
  }

  const reviewed=state.kind==='review'?state.data:undefined;
  const toAdd=reviewed?.added??0;
  const toKeep=reviewed?.rows.filter(row=>row.state==='already-saved').length??0;
  const conflicts=reviewed?reviewed.rows.length-toAdd-toKeep:0;
  return <>
    <CardActionDropdown title={label} align="end" ui="novel-shelf-backup-actions" disabled={disabled} actions={[
      {id:'export-shelf-backup',label:t`Export shelf backup`,icon:'download',run:startExport},
      {id:'import-shelf-backup',label:t`Import shelf backup`,icon:'upload',run:()=>input.current?.click()},
    ]} trigger={<button ref={opener} className="tsugi-read-action" type="button" disabled={disabled} aria-label={label} title={label}><FiMoreHorizontal aria-hidden/></button>}/>
    <input ref={input} hidden type="file" accept=".json,application/json" aria-label={t`Open Light Novel shelf backup`}
      onChange={event=>{const file=event.currentTarget.files?.[0];event.currentTarget.value='';void read(file);}}/>
    <dialog ref={dialog} className="tsugi-novel-settings-dialog" aria-labelledby={titleId}
      onClose={()=>{++generation.current;setState({kind:'idle'});opener.current?.focus();}}>
      <header><h2 id={titleId}>{label}</h2><button className="tsugi-read-action" type="button"
        onClick={()=>dialog.current?.close()}><Trans>Close</Trans></button></header>
      <div className="space-y-3 text-sm">
        <p className="text-[--tsugi-muted]"><Trans>This unencrypted file contains your shelf and manual progress counts. Source links, reading position, local ebooks and downloads are not included.</Trans></p>
        {state.kind==='reading'&&<p role="status"><Trans>Reading shelf backup…</Trans></p>}
        {state.kind==='error'&&<p role="alert" className="tsugi-read-error">{state.message}</p>}
        {state.kind==='export'&&(() => {
          const {count,redacted}=state.data;
          return <><p><Trans>Titles to export: {count}</Trans></p>
            {redacted>0&&<p className="text-[--tsugi-muted]"><Trans>Edition labels omitted for privacy: {redacted}</Trans></p>}
            <button type="button" className="tsugi-read-action tsugi-series-primary" onClick={()=>exportFile(state.data)}><Trans>Save shelf backup</Trans></button></>;
        })()}
        {reviewed&&<>
          <dl className="grid grid-cols-3 gap-x-3 gap-y-1" aria-label={t`Shelf import summary`}>
            <div className="contents"><dt className="col-start-1 row-start-1"><Trans>To add</Trans></dt><dd className="col-start-1 row-start-2 font-semibold">{toAdd}</dd></div>
            <div className="contents"><dt className="col-start-2 row-start-1"><Trans>Already saved</Trans></dt><dd className="col-start-2 row-start-2 font-semibold">{toKeep}</dd></div>
            <div className="contents"><dt className="col-start-3 row-start-1"><Trans>Conflicts skipped</Trans></dt><dd className="col-start-3 row-start-2 font-semibold">{conflicts}</dd></div>
          </dl>
          <p className="text-[--tsugi-muted]"><Trans>Only new entries will be added. Existing shelf entries, source links and reading progress stay as they are.</Trans></p>
          {reviewed.rows.length>0&&<details><summary><Trans>Review titles</Trans></summary>
            <ul className="mt-2" aria-label={t`Reviewed shelf entries`}>
              {reviewed.rows.map(row=><li key={row.id} className="tsugi-read-row flex-wrap gap-2 [overflow-wrap:anywhere]">
                <span className="min-w-0"><bdi>{row.title}</bdi>{row.edition&&<small className="block text-[--tsugi-muted]"><bdi>{row.edition}</bdi></small>}</span>
                <small className="text-[--tsugi-muted]">{row.state==='add'?<Trans>New entry</Trans>:row.state==='already-saved'?<Trans>Kept existing</Trans>:<Trans>Skipped conflict</Trans>}</small>
              </li>)}
            </ul>
          </details>}
          {toAdd>0&&<button type="button" className="tsugi-read-action tsugi-series-primary" onClick={()=>apply(reviewed)}><Trans>Add reviewed titles</Trans></button>}
        </>}
      </div>
    </dialog>
  </>;
}
