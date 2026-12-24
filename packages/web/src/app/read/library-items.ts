import type { MalEntry, MalStatus } from '@/lib/mal-collection';
import { persist, positive, sameBinding, type Link, type CatalogueCollection, type SourceBinding } from '../../lib/backup/mal-manga';
import type { AniListEntry } from '@/lib/anilist-collection';
import type { DeferredManga } from '../../lib/backup/deferred-manga';

export type NativeLibraryTitle = {
  id: number | string; title: string; author?: string | null;
  sourceId?: string; readerIdentity?: string; inLibrary: boolean;
  unreadCount?: number; lastReadChapter?: { isRead: boolean; lastReadAt?: number | string } | null;
  categories?: { nodes: { id: number }[] };
};
export type ImportedLibraryTitle = {
  key: string; title: string; status?: MalStatus; progress?: number; total?: number;
  mal?: MalEntry; anilist?: AniListEntry; deferred?:DeferredManga; binding?: SourceBinding; categoryNames?:string[];
};
export type LibraryItem<T extends NativeLibraryTitle> =
  | { kind: 'native'; key: string; title: string; manga: T; imported?: ImportedLibraryTitle }
  | { kind: 'imported'; key: string; title: string; imported: ImportedLibraryTitle };

export function malLibraryTitles(entries: readonly MalEntry[], links: readonly Link[]): ImportedLibraryTitle[] {
  const bindings = new Map(links.map(link => [link.malId, link]));
  return entries.map(entry => ({
    key: 'mal:' + entry.malId, title: entry.title, status: entry.status,
    progress: entry.progress, total: entry.total, mal: entry, binding: bindings.get(entry.malId),
  }));
}
export type ImportedSnapshot = {title:string} & Partial<Pick<MalEntry,'status'|'progress'|'total'|'volumesRead'|'volumesTotal'|'score'>> & {repeat?:number;repeating?:boolean};
export function importedSnapshot(entry:ImportedLibraryTitle):ImportedSnapshot{
  if(entry.mal)return entry.mal;
  if(entry.deferred)return {title:entry.title,status:entry.deferred.status,progress:entry.deferred.progress,volumesRead:entry.deferred.volumesRead,score:entry.deferred.score};
  if(!entry.anilist)throw Error('missing-imported-snapshot');
  const row=entry.anilist;
  const statuses={CURRENT:'active',COMPLETED:'completed',PAUSED:'on-hold',DROPPED:'dropped',PLANNING:'planned',REPEATING:'active'} as const;
  return {title:row.title,status:statuses[row.status],progress:row.progress,total:row.total,volumesRead:row.volumesRead,volumesTotal:row.volumesTotal,score:row.score/10,repeat:row.repeat,repeating:row.status==='REPEATING'};
}
/** Only explicit catalogue cross-references can merge MAL and AniList cards.
 * Conflicting saved sources or non-unique cross-references remain separate. */
export function catalogueLibraryTitles(collection:CatalogueCollection|null):ImportedLibraryTitle[]{
  if(!collection)return [];
  const titles=malLibraryTitles(collection.entries,collection.links);
  const malById=new Map(titles.map(row=>[row.mal!.malId,row]));
  const aniLinks=new Map(collection.anilistLinks.map(row=>[row.anilistId,row]));
  const counts=new Map<number,number>();
  for(const entry of collection.anilistEntries)if(entry.malId!==null)counts.set(entry.malId,(counts.get(entry.malId)??0)+1);
  for(const entry of collection.anilistEntries){
    const binding=aniLinks.get(entry.anilistId);
    const mal=entry.malId!==null&&counts.get(entry.malId)===1?malById.get(entry.malId):undefined;
    if(mal&&(!mal.binding||!binding||sameBinding(mal.binding,binding))){
      mal.anilist=entry;mal.binding=mal.binding??binding;if(entry.status==='CURRENT'||entry.status==='REPEATING')mal.status='active';continue;
    }
    const row:ImportedLibraryTitle={key:'anilist:'+entry.anilistId,title:entry.title,anilist:entry,binding};
    const snap=importedSnapshot(row);
    titles.push({...row,status:snap.status,progress:snap.progress,total:snap.total});
  }
  const deferredLinks=new Map(collection.deferredLinks.map(row=>[row.deferredId,row]));
  for(const entry of collection.deferredEntries)titles.push({key:'deferred:'+entry.id,title:entry.title,status:entry.status,progress:entry.progress,deferred:entry,binding:deferredLinks.get(entry.id)});
  const shelves=new Map(collection.shelves.map(row=>[row.key,row.names]));
  for(const entry of titles){
    const keys=importedTitleKeys(entry);
    const assigned=keys.flatMap(key=>shelves.has(key)?[shelves.get(key)!]:[]);
    entry.categoryNames=[...new Set(assigned.length?assigned.flat():entry.deferred?.backup?.categories.filter(name=>name.toLowerCase()!=='default')??[])];
  }
  return titles;
}
export function importedTitleKeys(entry:ImportedLibraryTitle){
  return [...new Set([entry.key,...(entry.mal?['mal:'+entry.mal.malId]:[]),...(entry.anilist?['anilist:'+entry.anilist.anilistId]:[])])];
}
export function importedSourceEntry(entry:ImportedLibraryTitle,collection:CatalogueCollection|null){
  if(entry.deferred)return {id:entry.deferred.id,provider:'deferred' as const};
  // When either catalogue has a saved assignment, reopen that assignment.
  const aniLink=entry.anilist&&collection?.anilistLinks.some(row=>row.anilistId===entry.anilist?.anilistId);
  const malLink=entry.mal&&collection?.links.some(row=>row.malId===entry.mal?.malId);
  return entry.anilist&&(!entry.mal||(aniLink&&!malLink))?{id:entry.anilist.anilistId,provider:'anilist' as const}:{id:entry.mal!.malId,provider:'mal' as const};
}
export function removeCatalogueTitle(collection:CatalogueCollection,entry:ImportedLibraryTitle){
  return {entries:collection.entries.filter(row=>row.malId!==entry.mal?.malId),links:collection.links.filter(row=>row.malId!==entry.mal?.malId),
    extra:{anilistEntries:collection.anilistEntries.filter(row=>row.anilistId!==entry.anilist?.anilistId),anilistLinks:collection.anilistLinks.filter(row=>row.anilistId!==entry.anilist?.anilistId),deferredEntries:collection.deferredEntries.filter(row=>row.id!==entry.deferred?.id),deferredLinks:collection.deferredLinks.filter(row=>row.deferredId!==entry.deferred?.id),shelves:collection.shelves.filter(row=>!importedTitleKeys(entry).includes(row.key))}};
}
/** Update every ID of one reviewed logical title together. Reject a
 * replacement already bound to another logical work. */
export function saveCatalogueBinding(current:CatalogueCollection,key:string,match:SourceBinding){
  const titles=catalogueLibraryTitles(current),entry=titles.find(row=>row.key===key);
  if(!entry||titles.some(row=>row.key!==key&&row.binding?.identity===match.identity))throw Error('catalogue-binding-conflict');
  return persist(current,current.entries,entry.mal?[...current.links.filter(row=>row.malId!==entry.mal!.malId),{...match,malId:entry.mal.malId}]:current.links,{
    anilistLinks:entry.anilist?[...current.anilistLinks.filter(row=>row.anilistId!==entry.anilist!.anilistId),{...match,anilistId:entry.anilist.anilistId}]:current.anilistLinks,
    deferredLinks:entry.deferred?[...current.deferredLinks.filter(row=>row.deferredId!==entry.deferred!.id),{...match,deferredId:entry.deferred.id}]:current.deferredLinks,
  });
}
function nativeKey(id: number | string, sourceId?: string, identity?: string) {
  return JSON.stringify([String(id), sourceId, identity]);
}
/**
 * A previously reviewed import's exact provider IDs are discovery hints,
 * not authorization to create a remote entry or to send reading progress.
 * A title label, a deferred import or a different edition is never evidence.
 */
export function reviewedImportedTrackerIds(native: NativeLibraryTitle, entry?: ImportedLibraryTitle): ReadonlyMap<number, string> {
  const hints = new Map<number, string>();
  const binding = entry?.binding;
  if (!binding || !native.inLibrary ||
    nativeKey(native.id, native.sourceId, native.readerIdentity) !== nativeKey(binding.mangaId, binding.sourceId, binding.identity)) return hints;
  if (positive(entry?.mal?.malId)) hints.set(1, String(entry.mal.malId));
  if (positive(entry?.anilist?.anilistId)) hints.set(2, String(entry.anilist.anilistId));
  return hints;
}

export function exactTrackerSearchMatch<T extends { remoteId: string }>(results: readonly T[], expected?: string): T | undefined {
  if (!expected || !/^[1-9][0-9]{0,9}$/.test(expected) || !positive(Number(expected))) return undefined;
  const exact = results.filter(row => row.remoteId === expected);
  return exact.length === 1 ? exact[0] : undefined;
}

/** Membership never depends on extension availability. Only a verified
 * persisted binding can merge an imported record with a native library row. */
export function projectReaderLibrary<T extends NativeLibraryTitle>(native: readonly T[], imported: readonly ImportedLibraryTitle[]): LibraryItem<T>[] {
  const bindings = new Map<string, ImportedLibraryTitle>();
  for (const entry of imported) {
    const link = entry.binding;
    if (link) bindings.set(nativeKey(link.mangaId, link.sourceId, link.identity), entry);
  }
  const resolved = new Set<string>();
  const items: LibraryItem<T>[] = native.filter(row => row.inLibrary).map<LibraryItem<T>>(manga => {
    const entry = bindings.get(nativeKey(manga.id, manga.sourceId, manga.readerIdentity));
    if (entry) resolved.add(entry.key);
    return { kind: 'native', key: 'native:' + manga.id, title: entry?.title ?? manga.title, manga, imported: entry };
  });
  for (const entry of imported) if (!resolved.has(entry.key))
    items.push({ kind: 'imported', key: entry.key, title: entry.title, imported: entry });
  return items;
}
export function filterReaderLibrary<T extends NativeLibraryTitle>(items: readonly LibraryItem<T>[], view: 'all' | 'reading' | 'mal' | 'anilist', query: string, categoryId: number, sort: 'title' | 'recent',categoryName?:string) {
  const term = query.trim().toLocaleLowerCase();
  return items.filter(item => {
    if (view === 'mal' && !item.imported?.mal) return false;
    if (view === 'anilist' && !item.imported?.anilist) return false;
    const native = item.kind === 'native' ? item.manga : undefined;
    if (view === 'reading' && item.imported?.status !== 'active' && !(native?.lastReadChapter && (!native.lastReadChapter.isRead || native.unreadCount))) return false;
    if (categoryId && !(native?native.categories?.nodes.some(category => category.id === categoryId):categoryName&&item.imported?.categoryNames?.includes(categoryName))) return false;
    return !term || [item.title, native?.title, native?.author].some(value => value?.toLocaleLowerCase().includes(term));
  }).sort((a,b) => {
    const recent = sort === 'recent' ? Number(b.kind === 'native' ? b.manga.lastReadChapter?.lastReadAt || 0 : 0) - Number(a.kind === 'native' ? a.manga.lastReadChapter?.lastReadAt || 0 : 0) : 0;
    return recent || a.title.localeCompare(b.title) || a.key.localeCompare(b.key);
  });
}
export const IMPORTED_LIBRARY_PAGE_SIZE = 60;
export function libraryWindow<T>(items: readonly T[], page: number, paginated: boolean) {
  const size = paginated ? IMPORTED_LIBRARY_PAGE_SIZE : Math.max(1, items.length);
  const pages = Math.max(1, Math.ceil(items.length / size));
  const current = Math.max(0, Math.min(page, pages - 1));
  return { rows: items.slice(current * size, (current + 1) * size), current, pages };
}
