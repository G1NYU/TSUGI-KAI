import { isEntry, loadNovelRepository, loadNovelSourceryMetadata } from './lnreader-actions';
import type { LNReaderExtensionDescriptor } from './lnreader-extension-package';
import { LNREADER_REPOSITORY_URL } from './lnreader-source-directory';

export const NOVELSOURCERY_INDEX='https://raw.githubusercontent.com/NovelSourcery/extensions/repo/index.pb';
export const isNovelSourceryIndex=(value:string)=>value.toLowerCase()===NOVELSOURCERY_INDEX.toLowerCase() &&
  value.endsWith('/repo/index.pb');

function originOnly(value:unknown) {
  if (typeof value !== 'string' || value.length > 512 || !value.startsWith('https://') || /[\s\\]/u.test(value)) return;
  try {
    const url=new URL(value);
    if(url.protocol==='https:' && !url.port && !url.username && !url.password && !url.search && !url.hash &&
      /^(?:[a-z0-9](?:[a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]+$/iu.test(url.hostname) &&
      !/\.(?:local|localhost|internal|onion|lan|test|invalid)$/iu.test(url.hostname)) return url.origin;
  } catch { /* Invalid metadata is never linked or fetched. */ }
}

export function matchNovelSourcerySites(metadata: unknown, jsRows: readonly LNReaderExtensionDescriptor[]) {
  if(!isEntry(metadata)||!isEntry(metadata.extensionList)||!Array.isArray(metadata.extensionList.extensions)||
    metadata.extensionList.extensions.length>512) throw new Error('lnreader-extension-index');
  let scanned=0;
  const origins=new Map<string,number>();
  for(const entry of metadata.extensionList.extensions){
    if(!isEntry(entry)||entry.isNovel!==true||entry.contentWarning!=='CONTENT_WARNING_SAFE') continue;
    if(!Array.isArray(entry.sources)||entry.sources.length>100)throw new Error('lnreader-extension-index');
    for(const source of entry.sources){
      if(++scanned>1200)throw new Error('lnreader-extension-index');
      if(!isEntry(source))continue;
      const origin=originOnly(source.homeUrl);
      if(origin)origins.set(origin,(origins.get(origin)??0)+1);
    }
  }
  const js=new Map<string,LNReaderExtensionDescriptor[]>();
  for(const row of jsRows){
    if(!origins.has(row.sourceOrigin))continue;
    const same=js.get(row.sourceOrigin);
    if(same)same.push(row);else js.set(row.sourceOrigin,[row]);
  }
  const rows:LNReaderExtensionDescriptor[]=[];
  let ambiguous=0,missing=0;
  for(const [origin,count] of origins){
    const same=js.get(origin);
    if(!same){missing++;continue;}
    if(count!==1||same.length!==1){ambiguous++;continue;}
    rows.push(same[0]);
  }
  return {rows,ambiguous,missing,total:origins.size};
}

export async function findNovelSourceryAlternatives(signal:AbortSignal) {
  // Both are immutable, public metadata manifests. The result is a list of
  // ordinary installable LNReader JS descriptors, not a Tsundoku runtime.
  const [metadata,jsRows]=await Promise.all([
    loadNovelSourceryMetadata(signal),loadNovelRepository(LNREADER_REPOSITORY_URL,signal),
  ]);
  signal.throwIfAborted();
  return matchNovelSourcerySites(metadata,jsRows);
}
