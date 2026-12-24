import { useEffect, useRef, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { findNovelSourceryAlternatives } from './tsundoku-repository-alternatives';

type Matches = Awaited<ReturnType<typeof findNovelSourceryAlternatives>>;

export function NovelSourceryAlternatives({onResults}: {onResults(results:Matches):void}) {
  const [status,setStatus]=useState<'ready'|'loading'|'error'|'done'>('ready');
  const active=useRef<AbortController|null>(null);
  useEffect(()=>()=>{active.current?.abort();},[]);

  async function find() {
    if(active.current)return;
    const request=new AbortController();
    active.current=request;
    setStatus('loading');
    try {
      const results=await findNovelSourceryAlternatives(request.signal);
      request.signal.throwIfAborted();
      setStatus('done');
      onResults(results);
    } catch { if(!request.signal.aborted)setStatus('error'); }
    finally { if(active.current===request)active.current=null; }
  }

  return <div className="tsugi-novel-feedback">
    <p><Trans>TSUGI can’t run NovelSourcery’s Tsundoku extensions. It can look for LNReader extensions for the same websites.</Trans></p>
    {status==='error'&&<p role="alert"><Trans>Couldn’t compare the two repositories. Your installed sources haven’t changed.</Trans></p>}
    <button type="button" className="tsugi-read-action tsugi-lnreader-more" disabled={status==='loading'||status==='done'} onClick={()=>void find()}>
      {status==='loading'?<Trans>Comparing repositories…</Trans>:<Trans>Find matching LNReader extensions</Trans>}
    </button>
  </div>;
}
