import { NovelRequestQueue } from './lnreader-queue';
import {
  compatibleNovelPackages, inspectNovelPackage, parseNovelRepositoryRevision, type LNReaderExtensionDescriptor,
} from './lnreader-extension-package';
import { novelNative } from './lnreader-native';

type Entry = Record<string, unknown>;
export type InstalledNovelSource = LNReaderExtensionDescriptor & { digest: string; script: string; artworkOrigin?: string };
export type SourceNovel = { path: string; name: string; cover?: string; author?: string };
export type SourceChapter = { path: string; name: string };
export type SourceEdition = SourceNovel & { summary?: string; chapters: SourceChapter[]; totalPages: number };
type Operation = 'describe'|'popularNovels'|'searchNovels'|'parseNovel'|'parsePage'|'parseChapter';
const STORE = 'novelExtensions';
const MAX_SOURCES = 80;
const MAX_INPUT = 1024 * 1024;
// The native cover transport caps bytes separately from chapter HTML.
const MAX_COVER_BYTES = 2 * 1024 * 1024;
const MAX_COVER = 4 * Math.ceil(MAX_COVER_BYTES / 3);
const SITE_ERRORS = new Set(['lnreader-site-moved','lnreader-site-denied','lnreader-site-rate-limited','lnreader-site-unavailable']);
const originHint = 'https://www.royalroadcdn.com';
const gitSha = /^[a-f0-9]{40}$/i;
const digest = /^[a-f0-9]{64}$/;
const missingRef = Symbol();
export function isEntry(value: unknown): value is Entry {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
function display(value: unknown, length = 240) {
  return typeof value === 'string' ? value.replace(/[\u0000-\u001f\u007f-\u009f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'').trim().slice(0,length) : '';
}
async function rawJSON(url: string, limit: number, signal: AbortSignal, allowMissing=false) {
  const response = await fetch(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(10_000)]),headers:{Accept:'application/json, text/plain;q=0.8'},
    credentials:'omit',referrerPolicy:'no-referrer',redirect:'error'});
  if (allowMissing && response.status===404) { await response.body?.cancel().catch(()=>undefined); return missingRef; }
  if (!response.ok || !response.body || Number(response.headers.get('Content-Length')) > limit) throw new Error('lnreader-repository');
  const reader = response.body.getReader(), decoder = new TextDecoder('utf-8',{fatal:true});
  let bytes = 0, text = '';
  try {
    for (;;) {
      const row = await reader.read();
      if (row.done) break;
      bytes += row.value.length;
      if (bytes > limit) throw new Error('lnreader-repository');
      text += decoder.decode(row.value,{stream:true});
    }
    return JSON.parse(text+decoder.decode()) as unknown;
  } finally { await reader.cancel().catch(()=>undefined); reader.releaseLock(); }
}

/** Read the opt-in NovelSourcery companion index as data only, at the exact
 * revision that published index.pb. No APK, JAR, icon or mirror is opened. */
export async function loadNovelSourceryMetadata(signal:AbortSignal) {
  const ref = await rawJSON('https://api.github.com/repos/NovelSourcery/extensions/git/ref/heads/repo',64*1024,signal);
  if (!isEntry(ref) || ref.ref !== 'refs/heads/repo' || !isEntry(ref.object) || ref.object.type !== 'commit' ||
      typeof ref.object.sha !== 'string' || !gitSha.test(ref.object.sha)) throw new Error('lnreader-repository');
  const sha = ref.object.sha.toLowerCase();
  return rawJSON('https://raw.githubusercontent.com/NovelSourcery/extensions/'+sha+'/index.json',512*1024,signal);
}
export async function loadNovelRepository(index: string, signal: AbortSignal) {
  const provisional = parseNovelRepositoryRevision(index,'0'.repeat(40));
  const { owner, repo, ref, refKind } = provisional;
  let revision = ref;
  let resolvedKind = refKind;
  if (refKind || !gitSha.test(ref)) {
    const repository = 'https://api.github.com/repos/'+owner+'/'+repo+'/git';
    const escaped = ref.split('/').map(encodeURIComponent).join('/');
    let refType = refKind ?? 'heads';
    let data = await rawJSON(repository+'/ref/'+refType+'/'+escaped,64*1024,signal,!refKind);
    // A precise tag is the fallback only when an unqualified branch is absent.
    // Rate limits, authorization errors and malformed replies are not a fallback.
    if (data === missingRef) {
      refType = 'tags';
      data = await rawJSON(repository+'/ref/tags/'+escaped,64*1024,signal);
    }
    if (!isEntry(data) || data.ref !== 'refs/'+refType+'/'+ref || !isEntry(data.object)) throw new Error('lnreader-repository');
    let object = data.object;
    for (let depth=0;refType==='tags'&&object.type==='tag'&&depth<3;depth++) {
      const {sha} = object;
      if (typeof sha !== 'string' || !gitSha.test(sha)) throw new Error('lnreader-repository');
      const annotated=await rawJSON(repository+'/tags/'+sha,64*1024,signal);
      if (!isEntry(annotated) || annotated.sha!==sha || !isEntry(annotated.object)) throw new Error('lnreader-repository');
      object=annotated.object;
    }
    if (object.type !== 'commit' || typeof object.sha !== 'string' || !gitSha.test(object.sha)) throw new Error('lnreader-repository');
    revision = object.sha;
    resolvedKind = refType;
  }
  const exact = parseNovelRepositoryRevision(index,revision);
  return compatibleNovelPackages(await rawJSON(exact.index,512*1024,signal),{...exact,refKind:resolvedKind});
}
function store(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open('tsugi-lnreader-sources-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'sourceKey'});
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(new Error('lnreader-storage'));
    req.onblocked=()=>reject(new Error('lnreader-storage'));
  });
}
async function transact<T>(mode: IDBTransactionMode, fn: (s:IDBObjectStore) => IDBRequest<T>) {
  const database = await store();
  try {
    return await new Promise<T>((resolve,reject)=>{
      const tx=database.transaction(STORE,mode),req=fn(tx.objectStore(STORE));
      tx.oncomplete=()=>resolve(req.result);
      tx.onerror=tx.onabort=()=>reject(new Error('lnreader-storage'));
    });
  } finally { database.close(); }
}
export const installedNovelSources = () => transact('readonly',s=>s.getAll(undefined,MAX_SOURCES)) as Promise<InstalledNovelSource[]>;
function allowedArtwork(source: Pick<InstalledNovelSource,'sourceOrigin'|'id'|'repository'>) {
  if(source.repository.owner.toLowerCase()!=='lnreader'||source.repository.repo.toLowerCase()!=='lnreader-plugins')return;
  if(source.sourceOrigin==='https://www.royalroad.com'&&source.id==='royalroad')return originHint;
  if(source.sourceOrigin==='https://www.scribblehub.com'&&source.id==='scribblehub')return 'https://cdn.scribblehub.com';
}
async function exactDigest(script: string) {
  const bytes=new TextEncoder().encode(script);
  if (bytes.length > MAX_INPUT) throw new Error('lnreader-script');
  return Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),b=>b.toString(16).padStart(2,'0')).join('');
}
export function canFetchNovelURL(value: unknown, origin: string): string | undefined {
  if (typeof value !== 'string' || value.length > 2048 || !value || /[\s\\]/u.test(value)) return;
  try {
    const url=new URL(value,origin);
    const path=decodeURIComponent(url.pathname).toLowerCase();
    if(/(^|\/)(?:\.within\.website|cdn-cgi)(?:\/|$)/u.test(path))return;
    if (url.protocol==='https:' && url.origin===origin && !url.searchParams.has('token') && !url.username && !url.password && !url.port && !url.hash)
      return url.href;
  } catch { /* Invalid plugin path. */ }
}
type SourceResponse = { text:string; status:number; url:string };
async function workerOperation(script: string, operation: Operation, args: unknown[], signal: AbortSignal,
  fetchText?: (url:string,madara?:{postId?:number})=>Promise<SourceResponse>, allowMadara=false) {
  if(signal.aborted) throw new DOMException('','AbortError');
  const worker=new Worker(new URL('./tsugi-novels/worker.mjs',location.origin + '/'),{type:'module'});
  const {port1,port2}=new MessageChannel();
  const result=await new Promise<unknown>((resolve,reject)=>{
    let requests=0,ended=false;
    let siteError: string | undefined;
    const finish=(reason: unknown, value?: unknown)=>{
      if(ended) return;
      ended=true;
      clearTimeout(timer);
      signal.removeEventListener('abort',cancel);
      port1.close(); worker.terminate();
      if(reason) reject(reason); else resolve(value);
    };
    const cancel=()=>finish(new DOMException('','AbortError'));
    const timer=setTimeout(()=>finish(new Error('lnreader-source-timeout')),28_000);
    signal.addEventListener('abort',cancel,{once:true});
    worker.onerror=()=>finish(new Error('lnreader-worker'));
    port1.onmessage=event=>{
      const row=event.data;
      if(!isEntry(row)) return finish(new Error('lnreader-worker'));
      if(row.kind==='result' && typeof row.text==='string' && row.text.length<=850_000) {
        try { return finish(undefined,JSON.parse(row.text)); } catch { return finish(new Error('lnreader-worker')); }
      }
      if(row.kind==='error') {
        const code = row.code==='unsupported'?'lnreader-source-unsupported':
          row.code==='denied'?'lnreader-site-denied':row.code==='limit'?'lnreader-source-limit':
          siteError??'lnreader-source-unavailable';
        return finish(new Error(code));
      }
      const scopedIndex=row.kind==='madara';
      if((!scopedIndex&&row.kind!=='get') || typeof row.url!=='string' || !Number.isSafeInteger(row.request) ||
        ++requests>4 || !fetchText) return finish(new Error('lnreader-worker'));
      let indexRequest: {postId?:number}|undefined;
      if(scopedIndex){
        if(!allowMadara||operation!=='parseNovel'||typeof row.postId!=='string'||
          row.postId!==''&&!/^[1-9]\d{0,8}$/.test(row.postId))return finish(new Error('lnreader-source-unsupported'));
        indexRequest=row.postId?{postId:Number(row.postId)}:{};
      }
      const id=row.request;
      void fetchText(row.url,indexRequest).then(response=>{if(!ended)port1.postMessage({request:id,...response});},
        (error:unknown)=>{
          if(ended)return;
          if(error instanceof Error && SITE_ERRORS.has(error.message)) siteError=error.message;
          port1.postMessage({request:id});
        });
    };
    worker.postMessage({script,operation,args:JSON.stringify(args),port:port2,allowMadara},[port2]);
  });
  return result;
}
export async function installNovelSource(row: LNReaderExtensionDescriptor, signal: AbortSignal) {
  const previous = await installedNovelSources();
  const existing = previous.find(source=>source.sourceKey===row.sourceKey);
  if(!existing && previous.length>=MAX_SOURCES) throw new Error('lnreader-storage');
  const incoming=await inspectNovelPackage(row,signal);
  if(await exactDigest(incoming.script)!==incoming.sha256) throw new Error('lnreader-script');
  // Two repositories can list identical bytes. Native leases are keyed by
  // digest, so a second entry must not replace the first entry's approval.
  if(previous.some(source=>source.sourceKey!==row.sourceKey && source.digest===incoming.sha256))
    throw new Error('lnreader-duplicate-bundle');
  const profile=await workerOperation(incoming.script,'describe',[],signal);
  let profileOrigin='';
  if (isEntry(profile) && typeof profile.site==='string') {
    try { profileOrigin=new URL(profile.site).origin; } catch { /* Unsupported. */ }
  }
  if(!isEntry(profile) || profileOrigin!==row.sourceOrigin || profile.id!==row.id || profile.version!==row.version)
    throw new Error('lnreader-source-unsupported');
  const artworkOrigin=allowedArtwork(row);
  const approved=await novelNative({kind:'novel-approve',digest:incoming.sha256,origin:row.sourceOrigin,...(artworkOrigin?{artworkOrigin}:{})});
  if(!isEntry(approved) || approved.approved!==true) throw new Error('lnreader-source-approval');
  const installed = {...row,script:incoming.script,digest:incoming.sha256,...(artworkOrigin?{artworkOrigin}:{})};
  try { await transact('readwrite',s=>s.put(installed)); }
  catch(reason) {
    if(existing?.digest!==incoming.sha256) await novelNative({kind:'novel-revoke',digest:incoming.sha256}).catch(()=>undefined);
    throw reason;
  }
  if(existing && existing.digest!==incoming.sha256 && !previous.some(source=>source.sourceKey!==row.sourceKey && source.digest===existing.digest)) {
    await novelNative({kind:'novel-revoke',digest:existing.digest});
  }
  return installed;
}
export async function removeNovelSource(source: InstalledNovelSource) {
  const rows=await installedNovelSources();
  if(!rows.some(row=>row.sourceKey!==source.sourceKey && row.digest===source.digest))
    await novelNative({kind:'novel-revoke',digest:source.digest});
  await transact('readwrite',s=>s.delete(source.sourceKey));
}
function ensureSource(source: InstalledNovelSource) {
  if(!digest.test(source.digest) || typeof source.script!=='string' || source.script.length>MAX_INPUT) throw new Error('lnreader-script');
}
const nativeQueue=new NovelRequestQueue();
function withSource<T>(source: InstalledNovelSource, signal:AbortSignal, operation:(session:string)=>Promise<T>,artwork=false) {
  return nativeQueue.run(async ()=>{
    signal.throwIfAborted(); ensureSource(source);
    if(await exactDigest(source.script)!==source.digest) throw new Error('lnreader-script');
    const data=await novelNative({kind:'novel-begin',digest:source.digest});
    const session=isEntry(data)&&typeof data.session==='string'&&/^novel-[1-9]\d{0,19}$/.test(data.session) ? data.session : '';
    if(!session) throw new Error('lnreader-source-unavailable');
    try { signal.throwIfAborted(); return await operation(session); }
    finally { await novelNative({kind:'novel-end',session}).catch(()=>undefined); }
  },artwork);
}
export function runNovelSource(source:InstalledNovelSource,operation:Exclude<Operation,'describe'>,args:unknown[],signal:AbortSignal) {
  return withSource(source,signal,async session=>{
    const allowMadara=operation==='parseNovel'&&source.sourceKey.startsWith('lnreader/lnreader-plugins:')&&
      /(?:\[madara\]|%5bmadara%5d)\.js$/i.test(source.bundle);
    const fetchText=async (raw:string,madara?:{postId?:number}):Promise<SourceResponse>=>{
      const url=canFetchNovelURL(raw,source.sourceOrigin);
      if(!url) throw new Error('lnreader-url');
      const value=await novelNative(madara&&allowMadara?{kind:'novel-madara-index',session,url,...madara}:
        {kind:'novel-get',session,url,image:false});
      signal.throwIfAborted();
      if(!isEntry(value)||typeof value.text!=='string'||value.text.length>MAX_INPUT) throw new Error('lnreader-source-unavailable');
      const status=value.status??200;
      const finalUrl=value.url===undefined?url:canFetchNovelURL(value.url,source.sourceOrigin);
      if(!finalUrl||typeof status!=='number'||!Number.isInteger(status)||!(status===404||status>=200&&status<300))
        throw new Error('lnreader-source-unavailable');
      return {text:value.text,status,url:finalUrl};
    };
    // Only the reviewed official 2.4.0 bundle uses this index adaptation.
    // The native lease still enforces the same bounded anonymous HTTPS GET.
    if((operation==='parseNovel'||operation==='parsePage')&&source.sourceKey==='lnreader/lnreader-plugins:fwn.com'&&
      source.id==='FWN.com'&&source.version==='2.4.0'&&source.sourceOrigin==='https://freewebnovel.com'&&
      source.digest==='8ede8365b67c6d448a16172907c2fd610313ae195ae3e1d4fa0fb2ee2b78322b'){
      const {freeWebNovelIndexURL,parseFreeWebNovelIndex}=await import('./lnreader-free-web-novel');
      const index=freeWebNovelIndexURL(args[0],operation==='parseNovel'?'1':args[1]);
      if(!index)throw new Error('lnreader-url');
      signal.throwIfAborted();
      const page=await fetchText(index.href);
      if(page.status!==200||page.url!==index.href)throw new Error('lnreader-source-unavailable');
      return parseFreeWebNovelIndex(page.text,index);
    }
    return workerOperation(source.script,operation,args,signal,fetchText,allowMadara);
  });
}
export function sourceCoverBlob(source:InstalledNovelSource,raw:string,signal:AbortSignal) {
  return withSource(source,signal,async session=>{
    const url=canFetchNovelURL(raw,source.artworkOrigin??source.sourceOrigin);
    if(!url) throw new Error('lnreader-cover');
    const reply=await novelNative({kind:'novel-get',session,url,image:true});
    signal.throwIfAborted();
    if(!isEntry(reply)||typeof reply.mime!=='string'||!['image/jpeg','image/png','image/webp'].includes(reply.mime)||
      typeof reply.data!=='string'||reply.data.length>MAX_COVER) throw new Error('lnreader-cover');
    const decoded=atob(reply.data);
    if(decoded.length>MAX_COVER_BYTES) throw new Error('lnreader-cover');
    const bytes=Uint8Array.from(decoded,char=>char.charCodeAt(0));
    return new Blob([bytes],{type:reply.mime});
  },true);
}
function readNovel(row:unknown,source:Pick<InstalledNovelSource,'sourceOrigin'|'artworkOrigin'>):SourceNovel|undefined {
  if(!isEntry(row))return;
  const path=typeof row.path==='string'&&canFetchNovelURL(row.path,source.sourceOrigin)?row.path:undefined;
  const name=display(row.name),author=display(row.author);
  if(!path || !name)return;
  const cover=canFetchNovelURL(row.cover,source.artworkOrigin??source.sourceOrigin);
  return {path,name,...(cover?{cover}:{}),...(author?{author}:{})};
}
export function readSourceNovels(raw:unknown,source:Pick<InstalledNovelSource,'sourceOrigin'|'artworkOrigin'>) {
  if(!Array.isArray(raw)) throw new Error('lnreader-invalid-data');
  const items = new Map<string,SourceNovel>();
  for(const entry of raw.slice(0,100)) {
    const row=readNovel(entry,source);
    const key=row&&canFetchNovelURL(row.path,source.sourceOrigin);
    if(row&&key&&!items.has(key))items.set(key,row);
  }
  if(raw.length&&!items.size)throw new Error('lnreader-invalid-data');
  return [...items.values()];
}
export function readSourceEdition(raw:unknown,original:SourceNovel,source:Pick<InstalledNovelSource,'sourceOrigin'|'artworkOrigin'>):SourceEdition {
  if(!isEntry(raw)||!Array.isArray(raw.chapters))throw new Error('lnreader-invalid-data');
  const updated=readNovel({...raw,path:original.path},source);
  const chapters=readSourceChapterPage(raw,source);
  const summary=display(raw.summary,4500);
  const totalPages=typeof raw.totalPages==='number'&&Number.isSafeInteger(raw.totalPages)
    ? Math.max(1,Math.min(raw.totalPages,5000)):1;
  return {...original,...updated,chapters,totalPages,...(summary?{summary}:{})};
}
export function readSourceChapterPage(raw:unknown,source:Pick<InstalledNovelSource,'sourceOrigin'>) {
  if(!isEntry(raw)||!Array.isArray(raw.chapters))throw new Error('lnreader-invalid-data');
  const chapters=new Map<string,SourceChapter>();
  for(const row of raw.chapters.slice(0,3600)) {
    if(!isEntry(row)||typeof row.path!=='string')continue;
    const key=canFetchNovelURL(row.path,source.sourceOrigin);
    if(!key||chapters.has(key))continue;
    const name=display(row.name);
    if(name)chapters.set(key,{path:row.path,name});
  }
  return [...chapters.values()];
}

export function readSourceChapter(raw:unknown) {
  if(!Array.isArray(raw)||!raw.length||raw.length>3200||raw.some(row=>typeof row!=='string'||!row.trim()))throw new Error('lnreader-empty-chapter');
  return raw as string[];
}
