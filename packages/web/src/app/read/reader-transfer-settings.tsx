import React from 'react';
import { Trans } from '@lingui/react/macro';
import { t } from '@lingui/core/macro';
import { DropdownMenu, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel } from '@aiostreams/ui/dropdown-menu';
import { ProviderArtwork, ProviderMark } from '@/components/provider-mark';
import { TsugiIcon } from '@/components/tsugi-icons';
import { TsugiPictorialMark } from '@/components/tsugi-brand';
import { MihonImportSettings } from '@/components/shell/mihon-import-settings';
import { MangaBackupSettings } from '@/components/shell/manga-backup-settings';
import { collectLocalManga } from '@/lib/backup/manga';
import { captureMalManga } from '@/lib/backup/mal-manga';
import { MalMangaLibrary } from './mal-manga-library';
import { AniListImportPanel } from './anilist-import';
import { findReaderSettings } from './reader-settings-search';
import { exportMalMangaXml, mangaBakaTransferRows } from './reader-transfer-format';
import mihonLogo from '@/assets/design/reader-providers/mihon.png';
import tachiyomiLogo from '@/assets/design/reader-providers/tachiyomi.png';
import komikkuLogo from '@/assets/design/reader-providers/komikku.png';
import mangaBakaLogo from '@/assets/design/reader-providers/mangabaka.webp';

export type ReaderTransferTarget='mihon'|'tachiyomi'|'komikku'|'mal'|'anilist'|'mangabaka'|'tsugi';
type Destination=ReaderTransferTarget|'cbz'|'batch';
type Choice={id:Destination;label:string;description:string};
const logos={mihon:mihonLogo,tachiyomi:tachiyomiLogo,komikku:komikkuLogo,mangabaka:mangaBakaLogo} as const;
function choices():Choice[]{
  const backup=t({id:'Compatible reader backup formats',message:'.tachibk or .proto.gz · library and progress'});
  return [
    {id:'mihon',label:t({id:'Mihon',message:'Mihon'}),description:backup},
    {id:'tachiyomi',label:t({id:'Tachiyomi',message:'Tachiyomi'}),description:backup},
    {id:'komikku',label:t({id:'Komikku',message:'Komikku'}),description:backup},
    {id:'mal',label:t({id:'MyAnimeList',message:'MyAnimeList'}),description:t({id:'MAL transfer description',message:'.xml or .xml.gz · manga list and progress'})},
    {id:'anilist',label:t({id:'AniList',message:'AniList'}),description:t({id:'AniList transfer description',message:'Public username or Fern CSV · manga list and progress'})},
    {id:'mangabaka',label:t({id:'MangaBaka',message:'MangaBaka'}),description:t({id:'MangaBaka transfer description',message:'MAL-format import · Universal JSON export'})},
    {id:'tsugi',label:t({id:'Reader local backup',message:'Backup'}),description:t({id:'Tsugi backup transfer description',message:'.json · progress, bookmarks and categories'})},
    {id:'cbz',label:t({id:'Local comic (CBZ)',message:'Local comic (CBZ)'}),description:t({id:'CBZ transfer description',message:'Add a comic archive to your library'})},
    {id:'batch',label:t({id:'Batch import',message:'Batch import'}),description:t({id:'Batch transfer description',message:'Text, CSV or converted Mihon JSON · titles only'})},
  ];
}
export function matchesTransferSettings(query:string){
  return !!query.trim()&&findReaderSettings([{id:'transfer',text:[
    t({id:'Import & export',message:'Import & export'}),t({id:'Reader transfer search terms',message:'Tsugi backup restore manga list migration import export'}),
    'MAL','CBZ','XML','CSV','JSON','tachibk','proto.gz',...choices().flatMap(row=>[row.label,row.description]),
  ]}],query).length>0;
}
function TransferMark({id}:{id:Destination}){
  if(id==='mal'||id==='anilist')return <span className="yomi-transfer-mark"><ProviderMark provider={id}/></span>;
  if(id==='tsugi')return <span className="yomi-transfer-mark" aria-hidden="true"><TsugiPictorialMark/></span>;
  if(id==='cbz'||id==='batch')return <span className="yomi-transfer-mark"><TsugiIcon name={id==='cbz'?'book':'list'} aria-hidden="true"/></span>;
  return <ProviderArtwork src={logos[id]} className="yomi-transfer-mark" eager/>;
}
type Actions={onLocal():void;onBatch():void;onTarget(target:ReaderTransferTarget):void};
function choose(id:Destination,actions:Actions){
  if(id==='cbz')actions.onLocal();else if(id==='batch')actions.onBatch();else actions.onTarget(id);
}
export function ReaderImportMenu({disabled,...actions}:Actions&{disabled:boolean}){
  const options=choices();
  const groups:{id:string;label:string;entries:Destination[]}[]=[
    {id:'files',label:t({id:'Import local files',message:'Local files'}),entries:['cbz','batch']},
    {id:'lists',label:t({id:'Import tracker lists',message:'Tracker lists'}),entries:['mal','anilist','mangabaka']},
    {id:'backups',label:t({id:'Import reader backups',message:'Reader backups'}),entries:['mihon','tachiyomi','komikku','tsugi']},
  ];
  return <DropdownMenu align="end" className="yomi-transfer-menu" data-ui="reader-import-menu"
    trigger={<button type="button" className="tsugi-read-action" disabled={disabled}><TsugiIcon name="download" aria-hidden="true"/><Trans id="Import">Import</Trans><TsugiIcon name="down" aria-hidden="true"/></button>}>
    {groups.map(group=><DropdownMenuGroup key={group.id} aria-label={group.label}>
      <DropdownMenuLabel>{group.label}</DropdownMenuLabel>
      {group.entries.map(id=>{const row=options.find(option=>option.id===id)!;return <DropdownMenuItem key={id} data-reader-transfer={id} disabled={disabled} onSelect={()=>choose(id,actions)}><TransferMark id={id}/><span className="yomi-transfer-copy"><strong>{row.label}</strong>{(group.id!=='backups'||id==='tsugi')&&<small>{row.description}</small>}</span></DropdownMenuItem>;})}
    </DropdownMenuGroup>)}
  </DropdownMenu>;
}
function downloadText(text:string,name:string,type:string){
  const url=URL.createObjectURL(new Blob([text],{type}));
  const anchor=document.createElement('a');anchor.href=url;anchor.download=name;
  document.body.appendChild(anchor);anchor.click();anchor.remove();
  window.setTimeout(()=>URL.revokeObjectURL(url),1000);
}
export function ReaderTransferSettings({target,onTarget,busy,onBusyChange,run,onLocal,onBatch,onMalShelf,onAniListShelf,onFullBackup}:{
  target:ReaderTransferTarget|null;onTarget(target:ReaderTransferTarget):void;busy:boolean;onBusyChange(value:boolean):void;
  run(work:()=>Promise<void>):Promise<void>;onLocal():void;onBatch():void;onMalShelf():void;onAniListShelf():void;onFullBackup?:()=>void;
}){
  const [exporting,setExporting]=React.useState(false);
  const [notice,setNotice]=React.useState('');
  const [error,setError]=React.useState('');
  const panelHeading=React.useRef<HTMLHeadingElement>(null);
  const panelHeadingId=React.useId();
  const options=choices();
  React.useEffect(()=>{
    setNotice('');setError('');
    const heading=panelHeading.current;
    if(!target||!heading)return;
    heading.focus({preventScroll:true});
    // Do not move an already visible desktop panel. Short windows should
    // reveal the selected importer instead of focusing off-screen content.
    const bounds=heading.getBoundingClientRect();
    const scrollport=heading.closest('.tsugi-reading-content')?.getBoundingClientRect();
    const top=Math.max(0,scrollport?.top??0),bottom=Math.min(window.innerHeight,scrollport?.bottom??window.innerHeight);
    if(bounds.top<top+12||bounds.bottom>bottom-12)heading.scrollIntoView({block:'start',inline:'nearest',behavior:'auto'});
  },[target]);
  async function exportList(kind:'mal'|'mangabaka'){
    if(busy||exporting)return;
    setExporting(true);onBusyChange(true);setNotice('');setError('');
    try{
      const snapshot=captureMalManga();
      if(kind==='mal'){
        if(!snapshot.entries.length){setError(t({id:'No MAL snapshot to export',message:'Import a MyAnimeList manga list before exporting it.'}));return;}
        downloadText(exportMalMangaXml(snapshot.entries),'tsugi-mangalist.xml','application/xml');
      }else{
        const local=await collectLocalManga();
        const rows=mangaBakaTransferRows(local,snapshot.entries,snapshot.links,snapshot.anilistEntries,snapshot.anilistLinks,snapshot.deferredEntries,snapshot.deferredLinks);
        if(!rows.length){setError(t({id:'No reader titles to export',message:'Add or import manga before exporting a list.'}));return;}
        downloadText(JSON.stringify(rows,null,2),'tsugi-mangabaka-library.json','application/json');
      }
      setNotice(t({id:'Reader export requested',message:'Export requested. Confirm that the file was saved.'}));
    }catch{setError(t({id:'Reader list export failed',message:'The list could not be exported completely. Check Reader and the collection limits, then try again.'}));}
    finally{setExporting(false);onBusyChange(false);}
  }
  const actionProps={onTarget,onLocal,onBatch};
  const selected=options.find(row=>row.id===target);
  return <section data-ui="reader-transfer-settings" aria-label={t({id:'Reader import and export settings',message:'Reader import and export settings'})} className="yomi-transfer-settings">
    <header><h2><Trans id="Import & export">Import &amp; export</Trans></h2><p><Trans id="Reader transfer introduction">Move your manga library between apps, or save your reading progress. Choose a format to see what is included.</Trans></p></header>
    <div className="yomi-transfer-options" role="group" aria-label={t({id:'Reader transfer platforms',message:'Platforms and formats'})}>
      {options.map(row=><button type="button" key={row.id} data-reader-transfer={row.id} className="yomi-transfer-option" disabled={busy||exporting}
        aria-pressed={row.id==='cbz'||row.id==='batch'?undefined:target===row.id} onClick={()=>choose(row.id,actionProps)}>
        <TransferMark id={row.id}/><span className="yomi-transfer-copy"><strong>{row.label}</strong><small>{row.description}</small></span><TsugiIcon name="right" aria-hidden="true" className="yomi-transfer-chevron"/>
      </button>)}
    </div>
    {selected&&<div role="region" aria-labelledby={panelHeadingId} data-ui="reader-transfer-panel" data-transfer-platform={target} className="yomi-transfer-panel">
      <header className="yomi-transfer-panel-heading"><TransferMark id={selected.id}/><h3 id={panelHeadingId} ref={panelHeading} tabIndex={-1}>{selected.label}</h3></header>
      {(target==='mihon'||target==='tachiyomi'||target==='komikku')&&<><p><Trans id="Compatible backup restore explanation">Restore titles, chapter history, bookmarks and categories from a compatible backup. Install trusted sources separately. Fork-specific fields, credentials and downloaded chapter images are not restored.</Trans></p><MihonImportSettings key={target} embedded onBusyChange={onBusyChange}/></>}
      {(target==='mal'||target==='mangabaka')&&<div className="yomi-transfer-list-actions">
        {target==='mangabaka'?<><p><Trans id="MangaBaka transfer instructions">Export your MangaBaka library in MyAnimeList format, then import that file below. To send your Tsugi collection to MangaBaka, export a JSON list and map its fields in the Universal Importer. Known MAL and AniList IDs, imported chapter and volume progress, ratings and available reread counts are included. Where both catalogues identify the same title, the MAL snapshot takes precedence. Titles without catalogue IDs are included by title. MangaBaka's MAL-format export may omit titles without a MAL identity.</Trans></p><a href="https://mangabaka.org/my/library/import/universal" target="_blank" rel="noopener noreferrer"><Trans id="Open MangaBaka Universal Importer">Open MangaBaka Universal Importer</Trans></a><button type="button" className="tsugi-read-action" disabled={busy||exporting} onClick={()=>void exportList('mangabaka')}><Trans id="Export for MangaBaka">Export for MangaBaka</Trans></button><p><Trans id="MangaBaka local file transfer note">Exported MAL progress and ratings are from the saved list snapshot. Source-only titles have no inferred chapter progress. This is a local file transfer, not account sync.</Trans></p></>:<><p><Trans id="MAL export snapshot explanation">Import or export your saved MyAnimeList manga list, including its recorded status, progress and ratings. Source matching and actual chapter progress remain separate.</Trans></p><button type="button" className="tsugi-read-action" disabled={busy||exporting} onClick={()=>void exportList('mal')}><Trans id="Export MAL manga list">Export MAL manga list</Trans></button></>}
        <MalMangaLibrary key={target} busy={busy||exporting} run={run} importOnly/>
        <button type="button" className="tsugi-read-action" disabled={busy||exporting} onClick={onMalShelf}><Trans id="Open MyAnimeList shelf">Open MyAnimeList shelf</Trans></button>
      </div>}
      {target==='anilist'&&<AniListImportPanel busy={busy||exporting} onBusyChange={onBusyChange} onOpenLibrary={onAniListShelf}/>}
      {target==='tsugi'&&<><MangaBackupSettings onBusyChange={onBusyChange}/>{onFullBackup&&<button type="button" className="tsugi-read-action" disabled={busy} onClick={onFullBackup}><Trans id="Manage full app backups">Manage full app backups</Trans></button>}</>}
      {exporting&&<p role="status"><Trans id="Preparing Reader export">Preparing export…</Trans></p>}{notice&&<p role="status">{notice}</p>}{error&&<p role="alert">{error}</p>}
    </div>}
    <p className="yomi-transfer-credits"><Trans id="Reader platform mark attribution">Platform marks identify their respective projects.</Trans> <a href="https://github.com/G1NYU/TSUGI/tree/research/app-wide-polish/packages/web/src/assets/design/reader-providers" target="_blank" rel="noopener noreferrer"><Trans id="Artwork sources and licenses">Artwork sources and licenses</Trans></a></p>
  </section>;
}
