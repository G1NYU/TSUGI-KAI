/* eslint-disable lingui/no-unlocalized-strings -- Fixed backup keys and import status values are data, not UI copy. */
import type { MalStatus } from '../mal-collection';
import { parseMangaBackup, type BackupManga } from './manga';

export type DeferredManga = {id:number;title:string;status?:MalStatus;progress?:number;volumesRead?:number;score?:number;backup?:BackupManga};
export type DeferredDraft=Omit<DeferredManga,'id'>;
export type ShelfAssignment={key:string;names:string[]};
export const DEFERRED_LIMIT=10000;
const object=(value:unknown):Record<string,unknown>=>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('deferred-object');
  return value as Record<string,unknown>;
};
const safeLabel=(value:unknown,max:number):value is string=>typeof value==='string'&&value.trim()===value&&!!value&&value.length<=max&&!/[\u0000-\u001f\u007f-\u009f]|:\/\//u.test(value);
const int=(value:unknown,max=2147483647):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>=0&&value<=max;
const status=(value:unknown):value is MalStatus=>typeof value==='string'&&['active','completed','on-hold','dropped','planned'].includes(value);
const titleKey=(title:string)=>title.normalize('NFKC').trim().toLowerCase().replace(/\s+/gu,' ');
export function validateDeferredEntries(value:unknown):DeferredManga[]{
  if(!Array.isArray(value)||value.length>DEFERRED_LIMIT)throw Error('deferred-limit');
  const ids=new Set<number>(),backups:BackupManga[]=[];
  const entries:DeferredManga[]=value.map(raw=>{
    const row=object(raw);
    if(Object.keys(row).some(key=>!['id','title','status','progress','volumesRead','score','backup'].includes(key))||
      !int(row.id)||row.id===0||ids.has(row.id)||!(row.backup===undefined?safeLabel(row.title,200):typeof row.title==='string'&&!!row.title.trim()&&row.title.length<=500)||
      (row.status!==undefined&&!status(row.status))||(row.progress!==undefined&&!int(row.progress,10000000))||
      (row.volumesRead!==undefined&&!int(row.volumesRead,10000000))||
      (row.score!==undefined&&(typeof row.score!=='number'||!Number.isFinite(row.score)||row.score<0||row.score>10)))throw Error('deferred-entry');
    ids.add(row.id);
    let backup:BackupManga|undefined;
    if(row.backup!==undefined){
      backup=parseMangaBackup(JSON.stringify({format:'tsugi-manga-progress',version:1,manga:[row.backup]})).manga[0];
      if(backup.title!==row.title)throw Error('deferred-title');
      backups.push(backup);
    }
    return {id:row.id,title:row.title,...(row.status!==undefined?{status:row.status}:{}),...(row.progress!==undefined?{progress:row.progress}:{}),...(row.volumesRead!==undefined?{volumesRead:row.volumesRead}:{}),...(row.score!==undefined?{score:row.score}:{}),...(backup?{backup}:{})} as DeferredManga;
  });
  // Reuse the native progress schema's aggregate title, identity and chapter limits.
  if(backups.length)parseMangaBackup(JSON.stringify({format:'tsugi-manga-progress',version:1,manga:backups}));
  return entries;
}
export function validateShelfAssignments(value:unknown,keys:ReadonlySet<string>):ShelfAssignment[]{
  if(!Array.isArray(value)||value.length>keys.size)throw Error('shelf-limit');
  const seen=new Set<string>();
  return value.map(raw=>{
    const row=object(raw);
    if(Object.keys(row).length!==2||typeof row.key!=='string'||!keys.has(row.key)||seen.has(row.key)||
      !Array.isArray(row.names)||row.names.length>100||row.names.some(name=>!safeLabel(name,80)||name.normalize('NFKC').toLowerCase()==='default')||new Set(row.names).size!==row.names.length)throw Error('shelf-entry');
    seen.add(row.key);
    return {key:row.key,names:row.names as string[]};
  });
}
function newId(used:Set<number>){
  let id=0;
  do{id=crypto.getRandomValues(new Uint32Array(1))[0]&0x7fffffff;}while(!id||used.has(id));
  used.add(id);return id;
}
/** Only manual records with the same normalized name, or backups with the
 * same exact saved identity, count as existing. Never infer a native link. */
export function addDeferredDrafts(existing:readonly DeferredManga[],drafts:readonly DeferredDraft[]){
  const used=new Set(existing.map(row=>row.id));
  const names=new Set(existing.filter(row=>!row.backup).map(row=>titleKey(row.title)));
  const originals=new Set(existing.flatMap(row=>row.backup?[row.backup.sourceId+':'+row.backup.identity]:[]));
  const entries=[...existing];let added=0,kept=0;
  for(const draft of drafts){
    const original=draft.backup?draft.backup.sourceId+':'+draft.backup.identity:undefined;
    const name=titleKey(draft.title);
    if(original?originals.has(original):names.has(name)){kept++;continue;}
    entries.push({...draft,id:newId(used)});added++;
    if(original)originals.add(original);else names.add(name);
  }
  return {entries:validateDeferredEntries(entries),added,kept};
}
/** Backup restore preserves existing IDs and snapshots. Map duplicate original
 * native identities to the retained record so shelf assignments remain usable. */
export function mergeDeferredEntries(current:readonly DeferredManga[],incoming:readonly DeferredManga[]){
  const entries=[...current],byId=new Map(current.map(row=>[row.id,row]));
  const originals=new Map(current.flatMap(row=>row.backup?[[row.backup.sourceId+':'+row.backup.identity,row] as const]:[]));
  const remap=new Map<number,number>();
  for(const row of incoming){
    const same=byId.get(row.id);
    if(same&&(same.title!==row.title||same.backup?.identity!==row.backup?.identity||same.backup?.sourceId!==row.backup?.sourceId))throw Error('deferred-id-conflict');
    const original=row.backup?originals.get(row.backup.sourceId+':'+row.backup.identity):undefined;
    const kept=same??original;
    if(kept){remap.set(row.id,kept.id);continue;}
    entries.push(row);byId.set(row.id,row);remap.set(row.id,row.id);
    if(row.backup)originals.set(row.backup.sourceId+':'+row.backup.identity,row);
  }
  return {entries:validateDeferredEntries(entries),remap};
}
