import type { HeroCover } from './series-backdrop';
import React from 'react';
import { BrushBook } from '@/components/tsugi-icons';
import { storedMap } from '@/lib/storage';
import { lookupImportedMangaMetadata, lookupImportedAniListMetadata, lookupDeferredMangaMetadata, trustedLibraryCover, type ImportedMangaMetadata } from './series-artwork';
import type { ImportedLibraryTitle } from './library-items';
import { customCoverKeys,useCustomMangaCover } from './custom-manga-cover';
import { cachedCatalogueImage,cacheCatalogueImage } from './catalogue-image-cache';
import { savedCatalogueCover, rememberCatalogueCover, forgetCatalogueCover } from './catalogue-cover-store';
import { queueMalCover } from './mal-cover-batch';

type CachedArtwork = ImportedMangaMetadata & { batchedCover?: boolean };
const cache = storedMap<CachedArtwork>('tsugi-imported-manga-artwork-v1', 250);
const misses = new Map<string, number>();
const REFRESH='tsugi-catalogue-cover-refresh';
let tail: Promise<unknown> = Promise.resolve();
function cached(id: string): CachedArtwork | undefined {
  const value = cache.get(id) ?? (id.startsWith('mal:') ? cache.get(id.slice(4)) : undefined);
  if (!value || typeof value !== 'object') return;
  const cover = trustedLibraryCover(value.cover);
  const description = typeof value.description === 'string' ? value.description.slice(0, 1600) : undefined;
  const author = typeof value.author === 'string' ? value.author.slice(0, 200) : undefined;
  const aliases=Array.isArray(value.aliases)?value.aliases.filter(name=>typeof name==='string'&&name.length>0&&name.length<=200&&!/[\u0000-\u001f\u007f-\u009f]/u.test(name)).slice(0,8):undefined;
  if (cover || description || author || aliases?.length) return { cover, description, author, aliases, batchedCover: !!cover && value.batchedCover === true };
}
/** A bounded visible page queues only its intersecting cards. Imported
 * progress, source identifiers and account data never enter metadata calls. */
async function resolve(entry: ImportedLibraryTitle, signal: AbortSignal, rejectedBatchCover?: string) {
  const known = cached(entry.key);
  const rejected = (value: CachedArtwork | undefined) =>
    !!rejectedBatchCover && value?.batchedCover && value.cover === rejectedBatchCover;
  if ((known && !rejected(known)) || signal.aborted || (misses.get(entry.key) ?? 0) > Date.now()) return known;
  if(entry.mal&&!entry.anilist&&!rejectedBatchCover){
    const fast=await queueMalCover(entry.mal.malId,signal);
    if(signal.aborted)return;
    const saved=cached(entry.key);
    if(saved)return saved;
    if(fast){const value={...fast,batchedCover:true};cache.set(entry.key,value);return value;}
  }
  const work = tail.then(async () => {
    if (signal.aborted) return;
    const saved = cached(entry.key);
    if ((saved && !rejected(saved)) || (misses.get(entry.key) ?? 0) > Date.now()) return saved;
    const value = entry.anilist?await lookupImportedAniListMetadata(entry.anilist.anilistId,entry.title,signal,entry.anilist.malId):entry.mal?await lookupImportedMangaMetadata(entry.mal.malId,entry.title,signal):entry.deferred?await lookupDeferredMangaMetadata(entry.title,signal):undefined;
    if (signal.aborted) return;
    if (rejectedBatchCover && value?.cover && value.cover !== rejectedBatchCover) {
      // Preserve catalogue metadata; replace only the URL that failed to decode.
      const replacement = { ...value, ...saved, cover: value.cover, batchedCover: false };
      cache.set(entry.key, replacement);
      return replacement;
    }
    if (value && !rejectedBatchCover) cache.set(entry.key, value);
    else {
      misses.set(entry.key, Date.now() + 5 * 60_000);
      while (misses.size > 250) misses.delete(misses.keys().next().value!);
    }
    return rejectedBatchCover ? saved : value;
  });
  tail = work.catch(() => undefined);
  return work;
}
export function useImportedMangaMetadata(entry: ImportedLibraryTitle|undefined, active: boolean, target?: React.RefObject<HTMLDivElement | null>, rejectedBatchCover?: string) {
  const [metadata, setMetadata] = React.useState(() => entry?cached(entry.key):undefined);
  const revision=useArtworkRevision(entry?.key??'');
  React.useEffect(() => {
    const known = entry?cached(entry.key):undefined;
    setMetadata(known);
    if (!entry || !active || (known && (!known.batchedCover || known.cover !== rejectedBatchCover))) return;
    const controller = new AbortController();
    const load = () => { void resolve(entry, controller.signal, rejectedBatchCover).then(result => {
      if (!controller.signal.aborted && result) setMetadata(result);
    }).catch(() => undefined); };
    const node = target?.current;
    if (!target) { load(); return () => controller.abort(); }
    if (!node) return;
    const observer = new IntersectionObserver(entries => {
      if (!entries.some(item => item.isIntersecting)) return;
      observer.disconnect(); load();
    }, { rootMargin: '160px' });
    observer.observe(node);
    return () => { controller.abort(); observer.disconnect(); };
  }, [entry?.key, entry?.title, entry?.anilist?.anilistId, active, target,revision,rejectedBatchCover]);
  return metadata;
}
function catalogueKeys(entry:ImportedLibraryTitle){
  return [...new Set([entry.key,...(entry.mal?['mal:'+entry.mal.malId]:[]),...(entry.anilist?['anilist:'+entry.anilist.anilistId]:[])])];
}
export async function refreshCatalogueJacket(entry:ImportedLibraryTitle){
  const keys=catalogueKeys(entry);
  await forgetCatalogueCover(keys);
  for(const key of keys){cache.set(key,undefined);misses.delete(key);if(key.startsWith('mal:'))cache.set(key.slice(4),undefined);}
  window.dispatchEvent(new CustomEvent(REFRESH,{detail:keys}));
}
function useArtworkRevision(key:string,onRefresh?:()=>void){
  const [revision,setRevision]=React.useState(0);
  const callback=React.useRef(onRefresh);callback.current=onRefresh;
  React.useEffect(()=>{
    const refresh=(event:Event)=>{if((event as CustomEvent<string[]>).detail.includes(key)){callback.current?.();setRevision(n=>n+1);}};
    window.addEventListener(REFRESH,refresh);
    return()=>window.removeEventListener(REFRESH,refresh);
  },[key]);
  return revision;
}
/** Shared selection for linked and unlinked covers. The persisted decoded
 * catalogue reference wins over refreshed metadata or an extension thumbnail. */
export function useCatalogueJacket(entry:ImportedLibraryTitle|undefined,active:boolean,target:React.RefObject<HTMLDivElement|null>,metadata?:ImportedMangaMetadata){
  const key=entry?.key??'';
  const [saved,setSaved]=React.useState<{key:string;url?:string;ready:boolean}>({key:'',ready:false});
  const [broken,setBroken]=React.useState<{key:string;urls:string[]}>({key:'',urls:[]});
  const [offline,setOffline]=React.useState<{key:string;remote:string;blob:Blob}>();
  const [offlineUrl,setOfflineUrl]=React.useState<{blob:Blob;url:string}>();
  React.useEffect(()=>{if(!offline){setOfflineUrl(undefined);return;}const url=URL.createObjectURL(offline.blob);setOfflineUrl({blob:offline.blob,url});return()=>URL.revokeObjectURL(url);},[offline]);
  const currentKey=React.useRef(key);currentKey.current=key;
  const revision=useArtworkRevision(key,()=>{setSaved({key:'',ready:false});setBroken({key,urls:[]});setOffline(undefined);});
  const savedReady=!entry||saved.key===key&&saved.ready;
  const remembered=saved.key===key?saved.url:undefined;
  const excluded=broken.key===key?broken.urls:[];
  const usable=(value:unknown)=>{const candidate=trustedLibraryCover(value);return !!candidate&&!excluded.includes(candidate);};
  const batch = entry?.mal && !entry.anilist && excluded.length ? cached(key) : undefined;
  const rejectedBatchCover = batch?.batchedCover && batch.cover && excluded.includes(batch.cover) ? batch.cover : undefined;
  const found=useImportedMangaMetadata(entry,active&&savedReady&&!usable(remembered)&&!usable(metadata?.cover)&&(!usable(entry?.anilist?.cover)||revision>0),target,rejectedBatchCover);
  React.useEffect(()=>{
    if(!entry||!active)return;
    let cancelled=false;
    const node=target.current;
    if(!node)return;
    const observer=new IntersectionObserver(rows=>{
      if(!rows.some(row=>row.isIntersecting))return;
      observer.disconnect();
      void savedCatalogueCover(catalogueKeys(entry)).then(url=>{if(!cancelled)setSaved({key,url,ready:true});});
    },{rootMargin:'160px'});
    observer.observe(node);
    return()=>{cancelled=true;observer.disconnect();};
  },[key,entry?.mal?.malId,entry?.anilist?.anilistId,active,target,revision]);
  const candidates=[remembered,metadata?.cover,found?.cover,entry?.anilist?.cover].map(trustedLibraryCover);
  const url=entry&&savedReady?candidates.find(value=>value&&!excluded.includes(value)):undefined;
  const local=offline?.key===key&&offline.remote===url&&offlineUrl?.blob===offline.blob?offlineUrl.url:undefined;
  const reject=()=>{if(!url)return;setBroken(previous=>({key,urls:[...new Set([...(previous.key===key?previous.urls:[]),url])]}));};
  return {url:local??url,pending:!!entry&&active&&!savedReady,
    loaded:()=>{if(entry&&url){void rememberCatalogueCover(entry.key,url,remembered&&excluded.includes(remembered)?remembered:undefined);if(!local)cacheCatalogueImage(url);}},
    failed:()=>{if(!entry||!url)return;if(local){reject();return;}void cachedCatalogueImage(url).then(blob=>{if(currentKey.current!==key)return;if(blob)setOffline({key,remote:url,blob});else reject();});}};
}
export function ImportedMangaCover({ entry, active, metadata, onHeroCover }: { entry: ImportedLibraryTitle; active: boolean; metadata?: ImportedMangaMetadata;onHeroCover?(cover:HeroCover|null|undefined):void }) {
  const target = React.useRef<HTMLDivElement>(null);
  const custom=useCustomMangaCover(customCoverKeys(entry),active,target);
  const jacket=useCatalogueJacket(entry,(active||!!metadata)&&!custom.pending&&!custom.url,target,metadata);
  React.useLayoutEffect(()=>{onHeroCover?.(undefined);},[custom.url,jacket.url,onHeroCover]);
  return <div ref={target} className="tsugi-manga-cover">{custom.url?<img key={custom.url} src={custom.url} alt="" decoding="async" data-cover-origin="custom" onLoad={()=>onHeroCover?.({url:custom.url!,provider:'custom',kind:'cover'})} onError={custom.failed}/>:jacket.url ? <img key={jacket.url} src={jacket.url} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" data-cover-origin="metadata" onLoad={()=>{jacket.loaded();onHeroCover?.({url:jacket.url!,provider:'catalogue',kind:'cover'});}} onError={jacket.failed} /> : <span className="yomi-cover-fallback" aria-hidden="true"><BrushBook/><span>{entry.title}</span></span>}</div>;
}
