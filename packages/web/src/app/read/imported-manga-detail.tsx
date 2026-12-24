import { DetailBackButton } from '@/components/detail-back-button';
import React from 'react';
import { t } from '@lingui/core/macro';
import { Trans } from '@lingui/react/macro';
import { BrushHeading } from '@/components/brush-heading';
import { importedSnapshot, importedSourceEntry, type ImportedLibraryTitle, type ImportedSnapshot } from './library-items';
import type { CatalogueCollection } from '@/lib/backup/mal-manga';
import { cleanSynopsis } from './reader-utils';
import { ImportedMangaCover, useImportedMangaMetadata, refreshCatalogueJacket } from './imported-manga-artwork';
import { CustomCoverEditor,customCoverKeys } from './custom-manga-cover';
import { SeriesBackdrop, type HeroCover } from './series-backdrop';
import { MalMangaLibrary } from './mal-manga-library';

export function ImportedMangaSnapshot({entry,linked=false}:{entry:ImportedSnapshot;linked?:boolean}){
  return <span className="text-xs text-[--tsugi-muted]" data-ui="imported-manga-progress">
    {entry.repeating?<Trans id="Rereading">Rereading</Trans>:entry.status==='active'?<Trans id="Reading">Reading</Trans>:entry.status==='completed'?<Trans id="Completed">Completed</Trans>:entry.status==='on-hold'?<Trans id="On hold">On hold</Trans>:entry.status==='dropped'?<Trans id="Dropped">Dropped</Trans>:entry.status==='planned'?<Trans id="Plan to read">Plan to read</Trans>:<Trans id="Saved title">Saved title</Trans>}
    {entry.progress!==undefined&&<><span aria-hidden="true"> · </span>{entry.progress}{entry.total? ' / '+entry.total:''} <Trans id="chapters">chapters</Trans></>}
    {(entry.volumesRead??0)>0||(entry.volumesTotal??0)>0?<span className="block">{entry.volumesRead}{entry.volumesTotal?' / '+entry.volumesTotal:''} <Trans id="volumes">volumes</Trans></span>:null}
    {linked&&<span className="block"><Trans id="Source selected">Source selected</Trans></span>}
  </span>;
}
type ResolvedManga={id:number|string;title:string;sourceId?:string;readerIdentity?:string;author?:string|null;inLibrary:boolean};
export function ImportedMangaDetail({entry,collection,categories,onShelves,visible,busy,run,onBack,onOpen,onRemove,openExtensions}:{
  entry:ImportedLibraryTitle;collection:CatalogueCollection|null;categories:readonly {id:number;name:string}[];onShelves(names:string[]):Promise<void>;visible:boolean;busy:boolean;run(work:()=>Promise<void>):Promise<void>;onBack():void;
  onOpen(manga:ResolvedManga):Promise<void>;onRemove():Promise<void>;openExtensions():void;
}){
  const metadata=useImportedMangaMetadata(entry,visible);
  const [heroCover,setHeroCover]=React.useState<HeroCover|null>();
  const snapshot=importedSnapshot(entry);
  const source=importedSourceEntry(entry,collection);
  const [confirmRemoval,setConfirmRemoval]=React.useState(false);
  const shelfNames=entry.categoryNames??[];
  const savedChapterCount=entry.deferred?.backup?.chapters.length??0;
  return <section data-ui="imported-manga-detail" data-imported-mal-id={entry.mal?.malId} data-imported-anilist-id={entry.anilist?.anilistId} data-imported-deferred-id={entry.deferred?.id}>
    <DetailBackButton className="mb-6" label={t({id:"Back",message:"Back"})} disabled={busy} onClick={onBack}/>
    <div className="tsugi-manga-detail yomi-series-hero reader-edition-hero">
      <SeriesBackdrop identity={{title:entry.title,author:metadata?.author}} cover={heroCover} active={visible}/>
      <ImportedMangaCover entry={entry} active={visible} metadata={metadata} onHeroCover={setHeroCover}/>
      <div className="min-w-0">
        <p className="yomi-eyebrow"><Trans id="In your library">In your library</Trans></p>
        <BrushHeading as="h2" className="text-3xl font-semibold tracking-tight">{entry.title}</BrushHeading>
        {metadata?.author&&<p className="mt-2 text-[--tsugi-muted]">{metadata.author}</p>}
        <p className="mt-3 text-sm text-[--tsugi-muted]"><Trans id="Imported reading progress">Imported reading progress</Trans></p>
        <ImportedMangaSnapshot entry={snapshot}/>
        {(snapshot.score??0)>0&&<p className="mt-2 text-sm"><Trans id="Imported score">Imported score</Trans> · {snapshot.score}/10</p>}
        {!!entry.anilist?.lists.length&&<p className="mt-2 text-sm text-[--tsugi-muted]"><Trans id="AniList custom lists">AniList custom lists</Trans> · {entry.anilist.lists.join(' · ')}</p>}
        {!!entry.anilist?.repeat&&<p className="mt-2 text-sm text-[--tsugi-muted]"><Trans id="Imported rereads">Imported rereads</Trans> · {entry.anilist.repeat}</p>}
        {entry.mal&&entry.anilist&&<p className="mt-2 text-sm text-[--tsugi-muted]"><Trans id="AniList">AniList</Trans> · {entry.anilist.progress} <Trans id="chapters">chapters</Trans> · {entry.anilist.score/10}/10</p>}
        <div className="mt-4 flex flex-wrap gap-2">
          {confirmRemoval?<><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>void run(onRemove)}><Trans id="Confirm removal">Confirm removal</Trans></button><button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setConfirmRemoval(false)}><Trans id="Cancel">Cancel</Trans></button></>:<button type="button" className="tsugi-read-action" disabled={busy} onClick={()=>setConfirmRemoval(true)}><Trans id="Remove from library">Remove from library</Trans></button>}
        </div>
        <CustomCoverEditor keys={customCoverKeys(entry)} disabled={busy} onRefresh={()=>refreshCatalogueJacket(entry)}/>
      </div>
    </div>
    {entry.deferred?.backup&&<p className="mt-4 text-sm text-[--tsugi-muted]"><Trans id="Deferred backup chapter records">{savedChapterCount} saved chapter records are retained. Exact chapter progress can be restored when the original edition is selected; a different edition does not inherit guessed chapter identities.</Trans></p>}
    <section className="mt-6 space-y-2" aria-label={t({id:"Library categories",message:"Library categories"})}><h3 className="text-xl font-semibold"><Trans id="Categories">Categories</Trans></h3>
      {categories.length?<div className="flex flex-wrap gap-x-4 gap-y-2">{categories.map(category=><label key={category.id} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={shelfNames.includes(category.name)} disabled={busy} onChange={event=>{const names=event.target.checked?[...shelfNames,category.name]:shelfNames.filter(name=>name!==category.name);void run(()=>onShelves(names));}}/>{category.name}</label>)}</div>:<p className="text-sm text-[--tsugi-muted]"><Trans id="Create shelves before assignment">Create shelves in Categories to organize this title.</Trans></p>}
      {shelfNames.some(name=>!categories.some(row=>row.name===name))&&<p className="text-sm text-[--tsugi-muted]"><Trans id="Saved missing shelves">Saved shelf names</Trans>: {shelfNames.filter(name=>!categories.some(row=>row.name===name)).join(', ')}</p>}
    </section>
    {metadata?.description&&<section className="mt-6 space-y-2"><h3 className="text-xl font-semibold"><Trans id="Synopsis">Synopsis</Trans></h3><p className="max-w-3xl whitespace-pre-line text-sm text-[--tsugi-muted]">{cleanSynopsis(metadata.description)}</p></section>}
    <section className="mt-6 space-y-3">
      <h3 className="text-xl font-semibold"><Trans id="Chapters">Chapters</Trans></h3>
      <p className="text-sm text-[--tsugi-muted]"><Trans id="Imported title source needed">Choose a reading source to load chapters. This title is already saved in your library.</Trans></p>
      <MalMangaLibrary key={source.provider+':'+source.id} entryId={source.id} provider={source.provider} aliases={metadata?.aliases} busy={busy} run={run} onOpen={onOpen} openExtensions={openExtensions}/>
    </section>
  </section>;
}
