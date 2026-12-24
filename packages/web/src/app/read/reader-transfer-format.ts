/* eslint-disable lingui/no-unlocalized-strings -- Fixed MAL XML and universal transfer field values are external file formats, not UI copy. */
import { validateMalEntries, type MalEntry, type MalStatus } from '../../lib/mal-collection';
import type { Link, AniListLink } from '../../lib/backup/mal-manga';
import { validateAniListEntries, type AniListEntry } from '../../lib/anilist-collection';
import { validateDeferredEntries, type DeferredManga } from '../../lib/backup/deferred-manga';
import type { DeferredLink } from '../../lib/backup/mal-manga';

type SourceTitle = { title:string; identity:string; sourceId:string };
const status:Record<MalStatus,string>={'active':'Reading','completed':'Completed','on-hold':'On hold','dropped':'Dropped','planned':'Plan to read'};

const aniStatus={CURRENT:'Reading',COMPLETED:'Completed',PAUSED:'On hold',DROPPED:'Dropped',PLANNING:'Plan to read',REPEATING:'Reading'} as const;
type TransferRow={title:string;mal_id:number|null;anilist_id:number|null;status:string|null;chapters_read:number|null;volumes_read:number|null;score_out_of_10:number|null;rereads:number|null};
/** Uniform flat records for MangaBaka's Universal Importer. Keep catalogue IDs
 * and reviewed list snapshots; never infer tracker progress from native chapters.
 * Where an unambiguous cross-reference joins two catalogues, MAL remains the
 * primary snapshot and the verified AniList ID/reread count accompany it. */
export function mangaBakaTransferRows(local:readonly SourceTitle[],entries:MalEntry[],links:readonly Link[],aniEntries:readonly AniListEntry[]=[],aniLinks:readonly AniListLink[]=[],deferredEntries:readonly DeferredManga[]=[],deferredLinks:readonly DeferredLink[]=[]) {
  const validated=validateMalEntries(entries,'manga'),ani=validateAniListEntries(aniEntries);
  const deferred=validateDeferredEntries(deferredEntries);
  const ids=new Set(validated.map(row=>row.malId)),aniIds=new Set(ani.map(row=>row.anilistId)),deferredIds=new Set(deferred.map(row=>row.id));
  const linked=new Set([...links.filter(row=>ids.has(row.malId)),...aniLinks.filter(row=>aniIds.has(row.anilistId)),...deferredLinks.filter(row=>deferredIds.has(row.deferredId))].map(row=>row.sourceId+':'+row.identity));
  const counts=new Map<number,number>();
  for(const row of ani)if(row.malId!==null)counts.set(row.malId,(counts.get(row.malId)??0)+1);
  const byMal=new Map(ani.filter(row=>row.malId!==null&&counts.get(row.malId)===1).map(row=>[row.malId!,row]));
  const malLinks=new Map(links.map(row=>[row.malId,row])),aniBindings=new Map(aniLinks.map(row=>[row.anilistId,row]));
  const joined=new Set<number>();
  const rows:TransferRow[]=validated.map(row=>{
    const candidate=byMal.get(row.malId),left=malLinks.get(row.malId),right=candidate?aniBindings.get(candidate.anilistId):undefined;
    const match=candidate&&(!left||!right||left.mangaId===right.mangaId&&left.sourceId===right.sourceId&&left.identity===right.identity)?candidate:undefined;
    if(match)joined.add(match.anilistId);
    return {title:row.title,mal_id:row.malId,anilist_id:match?.anilistId??null,status:status[row.status],chapters_read:row.progress,volumes_read:row.volumesRead,score_out_of_10:row.score||null,rereads:match?.repeat??null};
  });
  for(const row of ani)if(!joined.has(row.anilistId))rows.push({title:row.title,mal_id:row.malId,anilist_id:row.anilistId,status:aniStatus[row.status],chapters_read:row.progress,volumes_read:row.volumesRead,score_out_of_10:row.score?row.score/10:null,rereads:row.repeat});
  for(const row of deferred)rows.push({title:row.title,mal_id:null,anilist_id:null,status:row.status?status[row.status]:null,chapters_read:row.progress??null,volumes_read:row.volumesRead??null,score_out_of_10:row.score||null,rereads:null});
  for(const row of local) {
    if(!row.title.trim()||row.title.length>512||/[\u0000-\u001f\u007f-\u009f]/.test(row.title))throw Error('invalid-title');
    if(!linked.has(row.sourceId+':'+row.identity))rows.push({title:row.title,mal_id:null,anilist_id:null,status:null,chapters_read:null,volumes_read:null,score_out_of_10:null,rereads:null});
  }
  if(rows.length>30000||new TextEncoder().encode(JSON.stringify(rows)).length>8*1024*1024)throw Error('export-limit');
  return rows;
}

/** Export reviewed MAL identities and the stored list snapshot only. */
export function exportMalMangaXml(entries:MalEntry[]):string {
  const entities:Record<string,string>={'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&apos;'};
  const escape=(value:string)=>value.replace(/[&<>"']/g,char=>entities[char]??char);
  const rows=validateMalEntries(entries,'manga');
  if(!rows.length)throw Error('empty-list');
  const body=rows.map(row=>'<manga><manga_mangadb_id>'+row.malId+'</manga_mangadb_id><manga_title>'+escape(row.title)+'</manga_title><manga_type>'+escape(row.format)+'</manga_type><manga_chapters>'+row.total+'</manga_chapters><manga_volumes>'+row.volumesTotal+'</manga_volumes><my_read_chapters>'+row.progress+'</my_read_chapters><my_read_volumes>'+row.volumesRead+'</my_read_volumes><my_status>'+escape(status[row.status])+'</my_status><my_score>'+row.score+'</my_score></manga>').join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n<myanimelist>\n'+body+'\n</myanimelist>\n';
}
