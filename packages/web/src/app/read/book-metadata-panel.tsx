import { useEffect, useRef, useState } from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { BrushBook, BrushSearch } from '@/components/tsugi-icons';
import { setBookMetadata, type BookEntry } from './book-library';
import { bookCoverUrl, bookDisplayTitle, bookWorkUrl, completeBookMetadata, readBookMetadata, searchBookMetadata, type BookMetadata } from './book-metadata';

export function BookMetadataPanel({book,onChanged,disabled=false,initialOpen=false}:{book:BookEntry;onChanged(book:BookEntry):void;disabled?:boolean;initialOpen?:boolean}){
  const [query,setQuery]=useState(bookDisplayTitle(book).slice(0,240));
  const [rows,setRows]=useState<BookMetadata[]>([]);
  const [status,setStatus]=useState<'idle'|'searching'|'ready'|'saving'>('idle');
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const request=useRef<AbortController|null>(null);
  const disclosure=useRef<HTMLDetailsElement>(null),input=useRef<HTMLInputElement>(null);
  useEffect(()=>{if(initialOpen&&disclosure.current){disclosure.current.open=true;requestAnimationFrame(()=>input.current?.focus());}},[initialOpen]);
  const linked=readBookMetadata(book.metadata);
  const busy=status==='searching'||status==='saving';
  useEffect(()=>()=>{request.current?.abort();request.current=null;},[]);
  function begin(){
    request.current?.abort();
    const controller=new AbortController();request.current=controller;setError('');setNotice('');
    return controller;
  }
  function current(controller:AbortController){return request.current===controller&&!controller.signal.aborted;}
  async function search(){
    if(disabled||busy||!query.trim())return;
    const controller=begin();setRows([]);setStatus('searching');
    try{const matches=await searchBookMetadata(query,controller.signal);if(current(controller)){setRows(matches);setStatus('ready');}}
    catch{if(current(controller)){setError(t`Book metadata search failed. Check your connection or try again later.`);setStatus('idle');}}
  }
  async function apply(match:BookMetadata|null){
    if(disabled||busy)return;
    const controller=begin();setStatus('saving');
    try{
      let selected=match,partial=false;
      if(match){
        try{selected=await completeBookMetadata(match,controller.signal);}
        catch{if(!current(controller))return;partial=true;}
      }
      if(!current(controller))return;
      const updated=await setBookMetadata(book.id,selected);
      if(!current(controller))return;
      onChanged(updated);setRows([]);setStatus('idle');
      setNotice(partial?t`Metadata saved. The full description was unavailable.`:match?t`Book metadata saved.`:t`Online metadata removed. Your file and progress are unchanged.`);
    }catch{if(current(controller)){setError(t`Could not update this book. Its file and reading progress were not replaced.`);setStatus('ready');}}
  }
  return <section className="yomi-book-metadata" data-ui="book-metadata" aria-label={t`Book metadata`}>
    <header><h3><Trans>About this book</Trans></h3>
      {linked?.firstPublished && <p><Trans>First published</Trans> {linked.firstPublished}</p>}
    </header>
    {linked?.description ? <p className="yomi-book-description">{linked.description}</p> :
      <p className="book-detail-muted"><Trans>No synopsis has been added.</Trans></p>}
    {linked && <a className="book-detail-source" href={bookWorkUrl(linked)} target="_blank" rel="noopener noreferrer"><Trans>View on Open Library</Trans></a>}
    <details className="book-detail-lookup" ref={disclosure}>
      <summary><Trans>Manage book metadata</Trans></summary>
      <p className="book-detail-muted"><Trans>Search Open Library by title, author or ISBN. Only the search text is sent; your book file stays local.</Trans></p>
    <form className="yomi-book-metadata-search" onSubmit={event=>{event.preventDefault();void search();}}>
      <label className="tsugi-reading-global" data-tsugi-search="compact"><BrushSearch aria-hidden/><input ref={input} type="search" maxLength={240} value={query} onChange={event=>setQuery(event.target.value)} aria-label={t`Title, author or ISBN`} placeholder={t`Title, author or ISBN`} disabled={disabled||busy}/></label>
      <button type="submit" className="tsugi-read-action tsugi-series-primary" disabled={disabled||busy||!query.trim()}><Trans>Find metadata</Trans></button>
    </form>
    {busy&&<p role="status">{status==='searching'?t`Searching Open Library…`:t`Saving book metadata…`}</p>}
    {error&&<p role="alert" className="tsugi-read-error">{error}</p>}
    {notice&&<p role="status">{notice}</p>}
    {status==='ready'&&!rows.length&&!error&&<p><Trans>No matching books. Try the author, another title or an ISBN.</Trans></p>}
    {!!rows.length&&<div className="yomi-book-metadata-results">{rows.map(row=><div key={row.workId} className="yomi-book-metadata-result">
      <span className="yomi-book-match-cover"><BrushBook aria-hidden/>{bookCoverUrl(row)&&<img loading="lazy" src={bookCoverUrl(row)} referrerPolicy="no-referrer" alt="" onError={event=>event.currentTarget.style.display='none'}/>}</span>
      <div className="min-w-0"><strong>{row.title}</strong><p>{row.authors.join(', ')}{row.firstPublished?(' · '+row.firstPublished):''}</p></div>
      <button type="button" className="tsugi-read-action" disabled={disabled||busy} onClick={()=>void apply(row)}><Trans>Use metadata</Trans></button>
    </div>)}</div>}
    {linked ? <button type="button" className="tsugi-read-action" disabled={disabled||busy} onClick={()=>void apply(null)}><Trans>Remove online metadata</Trans></button> :
      <a href="https://openlibrary.org" target="_blank" rel="noopener noreferrer"><Trans>Metadata and covers from Open Library</Trans></a>}
    </details>
  </section>;
}
