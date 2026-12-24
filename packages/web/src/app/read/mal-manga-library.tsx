import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { readRequest } from '@/lib/hosts/shell/reading';
import { MalCollectionPanel } from '@/components/shell/mal-collection-panel';
import { applyMalReimport, mergeMalEntries, type MalEntry } from '@/lib/mal-collection';
import { isReaderIdentity } from './reader-preferences';

import { load, safeLoad, persist, sourceId, positive, sameBinding, MAL_LIBRARY_CHANGED, type Link, type SourceBinding } from '@/lib/backup/mal-manga';

import { catalogueLibraryTitles, saveCatalogueBinding } from './library-items';
import { loadLocalManga, planMangaRestore } from '@/lib/backup/manga';
import { applyCategoryRestore, collectLocalCategories, planCategoryRestore } from '@/lib/backup/manga-categories';

type Source = { id:string; name:string; displayName?:string; lang:string };
type Manga = { id:number|string; sourceId?:string; readerIdentity?:string; title:string; author?:string|null; inLibrary:boolean };
type Details = { manga:Manga; chapters:{id:number}[] };
type Props = { busy:boolean; run(work:()=>Promise<void>):Promise<void>; hideEntries?:boolean; aliases?:string[] } & ({importOnly:true;onOpen?:never;openExtensions?:never;entryId?:never;provider?:never}|{importOnly?:false;onOpen(manga:Manga):Promise<void>;openExtensions():void;entryId?:number;provider?:'mal'|'anilist'|'deferred'});

function identify(manga:Manga,selectedSource:string):SourceBinding{
  const mangaId=Number(manga.id);
  if(!positive(mangaId)||manga.sourceId!==selectedSource||!sourceId(selectedSource)||!isReaderIdentity(manga.readerIdentity))
    throw Error('mal-source-identity');
  return {mangaId,sourceId:selectedSource,identity:manga.readerIdentity};
}


export function MalMangaLibrary({busy,run,onOpen,openExtensions,importOnly=false,hideEntries=false,entryId,provider='mal',aliases=[]}:Props){
  const [collection,setCollection]=React.useState(safeLoad);
  const [selected,setSelected]=React.useState<number|null>(entryId??null);
  const [sources,setSources]=React.useState<Source[]|null>(null);
  const [source,setSource]=React.useState('');
  const [query,setQuery]=React.useState(()=>(provider==='deferred'?collection?.deferredEntries.find(row=>row.id===entryId):provider==='anilist'?collection?.anilistEntries.find(row=>row.anilistId===entryId):collection?.entries.find(row=>row.malId===entryId))?.title.slice(0,200)??'');
  const [results,setResults]=React.useState<{mangas:Manga[];hasNextPage:boolean;page:number}|null>(null);
  const [review,setReview]=React.useState<Details|null>(null);
  const [allMatches,setAllMatches]=React.useState<{source:Source;mangas:Manga[]}[]|null>(null);
  const [searchingAll,setSearchingAll]=React.useState(false);
  const [searched,setSearched]=React.useState(0);
  const [unavailable,setUnavailable]=React.useState(0);
  const stopSearch=React.useRef(false);
  const selectionRef=React.useRef<HTMLElement>(null);
  const titles=React.useMemo(()=>catalogueLibraryTitles(collection),[collection]);
  const entry=titles.find(row=>provider==='deferred'?row.deferred?.id===selected:provider==='anilist'?row.anilist?.anilistId===selected:row.mal?.malId===selected);
  const selectedSource=sources?.find(row=>row.id===source);
  const alternateTitles=[...new Set(aliases.filter(name=>name.trim()&&name.length<=200&&name.toLowerCase()!==query.trim().toLowerCase()))].slice(0,6);
  const link=entry?.binding;
  React.useEffect(()=>{const refresh=()=>setCollection(safeLoad());window.addEventListener(MAL_LIBRARY_CHANGED,refresh);return()=>window.removeEventListener(MAL_LIBRARY_CHANGED,refresh);},[]);
  React.useEffect(()=>{if(selected!==null&&entryId===undefined){selectionRef.current?.focus({preventScroll:true});selectionRef.current?.scrollIntoView({block:'nearest'});}},[selected,entryId]);
  const openedInventory=React.useRef(false);
  React.useEffect(()=>{if(entryId!==undefined&&!busy&&!openedInventory.current){openedInventory.current=true;void run(inventory);}},[entryId,busy]);
  React.useEffect(()=>()=>{stopSearch.current=true;},[]);
  function update(entries:MalEntry[],links:Link[]){
    if(!collection)throw Error(t({ id:'MAL collection unavailable',message: 'Reload the imported collection before changing it.'}));
    try{setCollection(persist(collection,entries,links));}
    catch{throw Error(t({ id:'MAL collection save failed',message: 'The imported collection could not be confirmed saved. Reload before retrying.'}));}
  }
  async function inventory(){
    setSources(null);setSource('');setResults(null);setReview(null);setAllMatches(null);
    const data=await readRequest<{nodes:Source[];complete:boolean}>({kind:'source-inventory'});
    if(data.complete!==true||!Array.isArray(data.nodes))throw Error(t({ id:'MAL source inventory incomplete',message: 'The installed source inventory is incomplete. Reload it before choosing a source.'}));
    setSources(data.nodes.filter(row=>sourceId(row.id)));
  }
  function choose(row:MalEntry){
    setSelected(row.malId);setQuery(row.title.slice(0,200));void run(inventory);
  }
  async function search(page=1){
    if(!sources?.some(row=>row.id===source)||!query.trim())return;
    setReview(null);setResults(null);setAllMatches(null);
    const response=await readRequest<{mangas:Manga[];hasNextPage:boolean}>({kind:'catalogue',source,mode:'search',page,query:query.trim()});
    if(!Array.isArray(response.mangas)||typeof response.hasNextPage!=='boolean')throw Error(t({ id:'MAL invalid search',message: 'The source returned an invalid result.'}));
    setResults({...response,page});
  }
  async function searchInstalled(){
    const term=query.trim();
    if(!sources?.length||!term)return;
    setResults(null);setReview(null);setAllMatches([]);setSearched(0);setUnavailable(0);setSearchingAll(true);stopSearch.current=false;
    try{
      for(const row of sources){
        if(stopSearch.current)break;
        try{
          const response=await readRequest<{mangas:Manga[];hasNextPage:boolean}>({kind:'catalogue',source:row.id,mode:'search',page:1,query:term});
          if(stopSearch.current)break;
          if(!Array.isArray(response.mangas))throw Error('invalid-search');
          const mangas=response.mangas.slice(0,12);
          if(mangas.length)setAllMatches(previous=>[...(previous??[]),{source:row,mangas}]);
        }catch{if(!stopSearch.current)setUnavailable(value=>value+1);}
        if(!stopSearch.current)setSearched(value=>value+1);
      }
    }finally{setSearchingAll(false);}
  }
  async function inspect(manga:Manga,selectedId=source){
    if(!entry)return;
    setReview(null);setSource(selectedId);
    const id=Number(manga.id);
    if(!positive(id))throw Error(t({ id:'Invalid manga identifier.',message: 'Invalid manga identifier.'}));
    const data=await readRequest<Details>({kind:'manga',id});
    const identity=identify(data.manga,selectedId);
    if(identity.mangaId!==id||!Array.isArray(data.chapters)||!data.chapters.length)
      throw Error(t({ id:'MAL no confirmed chapters',message: 'This match has no confirmed chapters. Choose a different result.'}));
    setReview(data);
  }
  async function openSaved(){
    if(!link||!entry)return;
    const data=await readRequest<Details>({kind:'cached-manga',id:link.mangaId});
    if(!data.manga.inLibrary||!sameBinding(identify(data.manga,link.sourceId),link))
      throw Error(t({ id:'MAL source match unavailable',message: 'The saved source is no longer available. Choose a source again.'}));
    await onOpen?.(data.manga);
  }
  async function apply(){
    if(!entry||!review||!collection||selected===null)return;
    const match=identify(review.manga,source);
    const duplicate=titles.some(row=>row.key!==entry.key&&row.binding?.identity===match.identity);
    if(duplicate)
      throw Error(t({ id:'MAL duplicate source match',message: 'This source title is already assigned to a different imported manga.'}));
    if(link&&!sameBinding(link,match)){
      const prior=await readRequest<Details>({kind:'cached-manga',id:link.mangaId}).catch(()=>null);
      if(prior?.manga.inLibrary&&prior.manga.readerIdentity===link.identity&&prior.manga.sourceId===link.sourceId)
        throw Error(t({id:'Migrate the existing reading source before replacing this match.',message:'Migrate the existing reading source before replacing this match.'}));
    }
    const fresh=await readRequest<Details>({kind:'cached-manga',id:match.mangaId});
    if(!sameBinding(identify(fresh.manga,source),match)||fresh.manga.title!==review.manga.title||
        !Array.isArray(fresh.chapters)||!fresh.chapters.length)throw Error(t({ id:'MAL stale source match',message: 'The source match changed. Review it again.'}));
    if(load().raw!==collection.raw)throw Error(t({ id:'MAL collection changed',message: 'The imported collection changed. Reload it before retrying.'}));
    if(!fresh.manga.inLibrary){
      const saved=await readRequest<{manga:Manga}>({kind:'set-library',id:match.mangaId,inLibrary:true});
      if(!saved.manga.inLibrary)throw Error(t({ id:'Library addition not confirmed.',message: 'Library addition not confirmed.'}));
    }
    const verified=await readRequest<Details>({kind:'cached-manga',id:match.mangaId});
    if(!verified.manga.inLibrary||!sameBinding(identify(verified.manga,source),match))
      throw Error(t({ id:'MAL source verification failed',message: 'The Reader could not verify the saved source. Review it again.'}));
    // Restore only exact original chapter identities; a reviewed different
    // edition keeps the backup snapshot and never guesses chapter flags.
    const backup=entry.deferred?.backup;
    if(backup&&backup.identity===match.identity&&backup.sourceId===match.sourceId){
      const local=await loadLocalManga(match.mangaId);
      if(local.identity!==match.identity||local.sourceId!==match.sourceId)throw Error(t({id:'Original edition changed',message:'The original edition changed. Review it again.'}));
      const plan=planMangaRestore({format:'tsugi-manga-progress',version:1,manga:[backup]},[local]);
      for(const row of plan.changes){
        const result=await readRequest<{complete:boolean;confirmed:number;total:number}>({kind:'restore-manga-progress',...row});
        if(!result.complete||result.confirmed!==row.changes.length||result.total!==row.changes.length)throw Error(t({id:'Deferred chapter restore incomplete',message:'Chapter restoration was not fully confirmed. The backup snapshot is retained; review again.'}));
      }
    }
    const names=entry.categoryNames??[];
    if(names.length){
      const local=await loadLocalManga(match.mangaId);
      if(local.identity!==match.identity||local.sourceId!==match.sourceId)throw Error('source-identity-changed');
      const plan=planCategoryRestore({format:'tsugi-manga-progress',version:1,manga:[{identity:match.identity,sourceId:match.sourceId,title:entry.title,categories:names,chapters:[]}]},[local],await collectLocalCategories());
      if(plan.blocked||plan.conflicts.length)throw Error(t({id:'Imported category conflicts',message:'Saved categories conflict with local shelves. Review the category names before linking.'}));
      if(plan.create.length||plan.assignments.length){const result=await applyCategoryRestore(plan);if(!result.complete)throw Error(t({id:'Imported category assignment incomplete',message:'Shelf assignments were not fully confirmed. The imported title is retained; review again.'}));}
    }
    try{setCollection(saveCatalogueBinding(collection,entry.key,match));}
    catch{throw Error(t({ id:'MAL source saved assignment unconfirmed',message: 'The title was saved in Reader, but the source assignment could not be confirmed. Reload the collection and review it again.'}));}
    await onOpen?.(verified.manga);
  }
  if(!collection)return <section className="space-y-3"><p role="alert"><Trans id="MAL collection read failed">The imported manga collection could not be read. It has not been reset.</Trans></p><button className="tsugi-read-action" disabled={busy} onClick={()=>setCollection(safeLoad())}><Trans id="Reload imported collection">Reload imported collection</Trans></button></section>;
  return <div className="space-y-5" data-ui="mal-manga-library">
    {entryId===undefined&&<MalCollectionPanel kind="manga" entries={collection.entries} busy={busy} selectedId={selected} run={run} hideEntries={hideEntries}
      onSelect={importOnly?undefined:choose} isAssigned={row=>collection.links.some(link=>link.malId===row.malId)}
      onImport={async entries=>{update(mergeMalEntries(collection.entries,entries,'manga'),collection.links);}}
      onReviewedImport={async(review,replacementIds)=>{update(applyMalReimport(collection.entries,review,replacementIds,'manga'),collection.links);setReview(null);setResults(null);}}
      onRemove={async id=>{update(collection.entries.filter(row=>row.malId!==id),collection.links.filter(row=>row.malId!==id));if(selected===id){setSelected(null);setReview(null);setResults(null);}}}/>}
    {importOnly&&<p><Trans id="MAL manga library membership">Imported titles appear in your manga library immediately. Choose a reading source only when you open a title.</Trans></p>}
    {!importOnly&&entry&&<section ref={selectionRef} tabIndex={-1} aria-labelledby="mal-source-title" className="space-y-3" data-ui="mal-manga-source">
      <div className="flex flex-wrap gap-2 items-center justify-between"><h3 id="mal-source-title" className="font-semibold break-words"><Trans id="Choose a reading source">Choose a reading source</Trans> · {entry.title}</h3>{entryId===undefined&&<button className="tsugi-read-action" disabled={busy} onClick={()=>setSelected(null)}><Trans id="Close">Close</Trans></button>}</div>
      <p><Trans id="Imported chapter counts stay separate">Imported progress is kept separately. Choosing a source does not mark chapters read or change your tracker account.</Trans></p>
      {link&&<button className="tsugi-read-action" disabled={busy} onClick={()=>void run(openSaved)}><Trans id="Open saved source">Open saved source</Trans></button>}
      <div className="flex flex-wrap gap-2">
        <button className="tsugi-read-action" disabled={busy} onClick={()=>void run(inventory)}><Trans id="Reload installed sources">Reload installed sources</Trans></button>
        <button className="tsugi-read-action" disabled={busy} onClick={openExtensions}><Trans id="Browse extensions">Browse extensions</Trans></button>
      </div>
      {sources?.length===0&&<p><Trans id="Install an extension from a trusted repository first.">Install an extension from a trusted repository first.</Trans></p>}
      {!!sources?.length&&<form className="flex flex-wrap gap-2" onSubmit={event=>{event.preventDefault();void run(()=>search());}}>
        <select className="tsugi-read-input min-w-0" aria-label={t({ id:'MAL reading source',message: 'Reading source'})} value={source} disabled={busy} onChange={event=>{setSource(event.target.value);setReview(null);setResults(null);setAllMatches(null);}}>
          <option value=""><Trans id="Select a source">Select a source</Trans></option>{sources.map(row=><option key={row.id} value={row.id}>{row.displayName||row.name} · {row.lang}</option>)}
        </select>
        <input className="tsugi-read-input min-w-0 grow" maxLength={200} aria-label={t({ id:'MAL source title search',message: 'Search imported manga'})} value={query} disabled={busy} onChange={event=>{setQuery(event.target.value);setReview(null);setResults(null);setAllMatches(null);}}/>
        <button className="tsugi-read-action" disabled={busy||!source||!query.trim()}><Trans id="Search source">Search source</Trans></button>
        <button type="button" className="tsugi-read-action tsugi-series-primary" disabled={busy||!query.trim()} onClick={()=>void run(searchInstalled)}><Trans id="Find available reading sources">Find available sources</Trans></button>
      </form>}
      {!!sources?.length&&alternateTitles.length>0&&<div className="flex flex-wrap gap-2 items-center text-sm"><span className="text-[--tsugi-muted]"><Trans id="Other title names">Other title names</Trans></span>{alternateTitles.map(name=><button key={name} type="button" className="tsugi-read-action" disabled={busy} onClick={()=>{setQuery(name);setResults(null);setReview(null);setAllMatches(null);}}>{name}</button>)}</div>}
      {searchingAll&&<div className="flex flex-wrap items-center gap-2"><p role="status">{searched} / {sources?.length??0} <Trans id="Sources searched">sources searched</Trans></p><button type="button" className="tsugi-read-action" onClick={()=>{stopSearch.current=true;}}><Trans id="Stop after current search">Stop after current search</Trans></button></div>}
      {allMatches&&<div data-ui="imported-source-results" className="space-y-3">{allMatches.map(group=><section key={group.source.id} data-source-id={group.source.id} className="space-y-1"><h4 className="font-medium">{group.source.displayName||group.source.name} · {group.source.lang}</h4>{group.mangas.map(row=><button key={row.id} type="button" className="tsugi-read-row w-full text-left" disabled={busy} onClick={()=>void run(()=>inspect(row,group.source.id))}><span className="min-w-0 break-words">{row.title}{row.author&&<small className="block">{row.author}</small>}</span><span><Trans id="Review">Review</Trans></span></button>)}</section>)}{!searchingAll&&allMatches.length===0&&<p><Trans id="No matching reading sources found">No matching reading sources found.</Trans></p>}{unavailable>0&&<p className="text-sm text-[--tsugi-muted]">{unavailable} <Trans id="Unavailable reading sources">sources unavailable</Trans></p>}</div>}
      {results?.mangas.map(row=><button key={row.id} type="button" className="tsugi-read-row w-full text-left" disabled={busy} onClick={()=>void run(()=>inspect(row))}><span className="min-w-0 break-words">{row.title}{row.author&&<small className="block">{row.author}</small>}</span><span><Trans id="Review">Review</Trans></span></button>)}
      {results?.mangas.length===0&&<p><Trans id="No matches on this source. Try another title or extension.">No matches on this source. Try another title or extension.</Trans></p>}
      {results?.hasNextPage&&results.page<100&&<button className="tsugi-read-action" disabled={busy} onClick={()=>void run(()=>search(results.page+1))}><Trans id="Next page">Next page</Trans></button>}
      {review&&<section className="space-y-2" data-ui="mal-manga-match"><h4><Trans id="Review source match">Review source match</Trans></h4><p>{entry.title} → {review.manga.title} · {selectedSource?.displayName||selectedSource?.name}</p><p>{review.chapters.length} <Trans id="chapters found">chapters found</Trans></p>{entry.deferred?.backup&&<p><Trans id="Review deferred chapter restoration">Saved chapter history is applied only to the exact original edition. Other editions retain the backup separately.</Trans></p>}{!!entry.categoryNames?.length&&<p><Trans id="Assign saved shelves with source">Saved shelves will be created or assigned with this source</Trans>: {entry.categoryNames.join(', ')}</p>}<button className="tsugi-read-action" disabled={busy} onClick={()=>void run(apply)}><Trans id="Save source and open manga">Save source and open manga</Trans></button></section>}
    </section>}
  </div>;
}
