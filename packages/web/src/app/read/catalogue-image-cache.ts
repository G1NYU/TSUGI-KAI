// Offline copies are opportunistic: providers that do not grant CORS access
// still use their normal image URLs. Never proxy private or opaque responses.
import { trustedLibraryCover } from './series-artwork';
import { COVER_FILE_LIMIT,prepareReaderCover } from '@/lib/backup/reader-covers';
const DB='tsugi-reader-catalogue-image-cache-v1',STORE='images';
const LIMIT=32*1024*1024,MAX_COUNT=2000;
type CachedImage={url:string;image:Blob;savedAt:number};
let opening:Promise<IDBDatabase>|undefined;
function open():Promise<IDBDatabase>{
  if(!opening)opening=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'url'});
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('catalogue-cache-blocked'));
  }).catch(reason=>{opening=undefined;throw reason;});
  return opening;
}
export async function cachedCatalogueImage(url:string):Promise<Blob|undefined>{
  if(!trustedLibraryCover(url))return;
  try{
    const db=await open();
    return await new Promise((resolve,reject)=>{
      const req=db.transaction(STORE).objectStore(STORE).get(url);
      req.onsuccess=()=>{const image=req.result?.image;resolve(image instanceof Blob&&image.type==='image/jpeg'&&image.size<=256*1024?image:undefined);};
      req.onerror=()=>reject(req.error);
    });
  }catch{return;}
}
async function put(url:string,image:Blob){
  const db=await open();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('catalogue-cache-write'));
    const req=store.getAll();
    req.onsuccess=()=>{
      const rows=(req.result as CachedImage[]).filter(row=>row.url!==url).sort((a,b)=>a.savedAt-b.savedAt);
      let bytes=rows.reduce((n,row)=>n+row.image.size,0)+image.size,count=rows.length+1;
      for(const row of rows){if(bytes<=LIMIT&&count<=MAX_COUNT)break;store.delete(row.url);bytes-=row.image.size;count--;}
      store.put({url,image,savedAt:Date.now()} satisfies CachedImage);
    };
  });
}
async function download(url:string){
  if(await cachedCatalogueImage(url))return;
  const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),12000);
  try{
    const response=await fetch(url,{credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal:controller.signal});
    if(!response.ok||response.type==='opaque'||!response.body)return;
    const stated=Number(response.headers.get('content-length'));
    if(stated>COVER_FILE_LIMIT)return;
    const reader=response.body.getReader(),chunks:Uint8Array<ArrayBuffer>[]=[];
    let size=0;
    try{for(;;){const {done,value}=await reader.read();if(done)break;size+=value.length;if(size>COVER_FILE_LIMIT){await reader.cancel();return;}chunks.push(new Uint8Array(value));}}
    finally{reader.releaseLock();}
    const image=await prepareReaderCover(new File(chunks,'catalogue-cover'));
    await put(url,image.image);
  }finally{clearTimeout(timer);}
}
const queued=new Set<string>(),queue:string[]=[],failures=new Map<string,number>();
let running=0;
function pump(){
  while(running<2&&queue.length){const url=queue.shift()!;running++;void download(url).catch(()=>{failures.set(url,Date.now()+5*60_000);while(failures.size>256)failures.delete(failures.keys().next().value!);}).finally(()=>{running--;queued.delete(url);pump();});}
}
export function cacheCatalogueImage(url:string){
  if(!trustedLibraryCover(url)||queued.has(url)||queue.length>=128||(failures.get(url)??0)>Date.now())return;
  queued.add(url);queue.push(url);pump();
}
export async function forgetCatalogueImages(urls:readonly string[]){
  if(!urls.length)return;
  const db=await open();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('catalogue-cache-delete'));
    for(const url of urls)if(trustedLibraryCover(url))store.delete(url);
  });
}
