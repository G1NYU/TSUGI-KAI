import { COVER_COUNT_LIMIT,COVER_ITEM_LIMIT,COVER_TOTAL_LIMIT,validCoverKey,validCoverImageBytes,encodeCoverBytes,parseReaderCoverBackup,decodeReaderCover,type CoverRecord,type CoverImage,type ReaderCoverBackup } from './reader-covers';

export const READER_COVERS_CHANGED='tsugi-reader-covers-change';
const DB='tsugi-reader-custom-covers-v1',STORE='covers';
type StoredCover=CoverRecord&{revision:string};
let opening:Promise<IDBDatabase>|undefined;
function open():Promise<IDBDatabase>{
  if(!opening)opening=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>req.result.createObjectStore(STORE,{keyPath:'key'});
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};
    req.onerror=()=>reject(req.error);req.onblocked=()=>reject(Error('cover-store-blocked'));
  }).catch(error=>{opening=undefined;throw error;});
  return opening;
}
function request<T>(req:IDBRequest<T>):Promise<T>{
  return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});
}
function announced(){if(typeof window!=='undefined')window.dispatchEvent(new Event(READER_COVERS_CHANGED));}
function validateRows(rows:StoredCover[]){
  if(!Array.isArray(rows)||rows.length>COVER_COUNT_LIMIT)throw Error('cover-count');
  let total=0;const keys=new Set<string>();
  for(const row of rows){
    if(!row||!validCoverKey(row.key)||keys.has(row.key)||typeof row.revision!=='string'||!(row.image instanceof Blob)||row.image.type!=='image/jpeg'||row.image.size<1||row.image.size>COVER_ITEM_LIMIT||!Number.isInteger(row.width)||!Number.isInteger(row.height)||row.width<32||row.height<32||row.width>1000||row.height>1500)throw Error('cover-record');
    total+=row.image.size;keys.add(row.key);
  }
  if(total>COVER_TOTAL_LIMIT)throw Error('cover-total');
  return rows;
}
async function all():Promise<StoredCover[]>{
  if(typeof indexedDB==='undefined')return [];
  const db=await open();
  return validateRows(await request(db.transaction(STORE).objectStore(STORE).getAll()));
}
function signature(rows:StoredCover[]){return JSON.stringify(rows.map(row=>[row.key,row.revision]).sort((a,b)=>a[0].localeCompare(b[0])));}
function keysOf(keys:readonly string[]){
  if(!keys.length||keys.length>8||keys.some(key=>!validCoverKey(key)))throw Error('cover-key');
  return [...new Set(keys)];
}
async function mutate(change:(rows:StoredCover[])=>StoredCover[]){
  const db=await open();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    let error:unknown;
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(error??tx.error??Error('cover-write'));tx.onerror=()=>{};
    const req=store.getAll();
    req.onsuccess=()=>{
      try{
        const before=validateRows(req.result as StoredCover[]),next=validateRows(change(before));
        const retained=new Map(next.map(row=>[row.key,row.revision]));
        for(const row of before)if(!retained.has(row.key))store.delete(row.key);
        const previous=new Map(before.map(row=>[row.key,row.revision]));
        for(const row of next)if(previous.get(row.key)!==row.revision)store.put(row);
      }catch(reason){error=reason;tx.abort();}
    };
  });
  announced();
}
export async function getCustomCover(keys:readonly string[]):Promise<CoverRecord|undefined>{
  if(!keys.length)return;
  try{
    const db=await open(),store=db.transaction(STORE).objectStore(STORE);
    const rows=await Promise.all(keysOf(keys).map(key=>request(store.get(key))));
    for(const row of rows){
      if(!row)continue;
      try{validateRows([row]);if(validCoverImageBytes(new Uint8Array(await row.image.arrayBuffer()),row))return row;}catch{/* Try the next verified alias. */}
    }
  }catch{/* Cover storage must not block reading. */}
}
export async function saveCustomCover(keys:readonly string[],cover:CoverImage|undefined){
  const valid=keysOf(keys);
  if(cover&&!validCoverImageBytes(new Uint8Array(await cover.image.arrayBuffer()),cover))throw Error('cover-image');
  const next=cover?{...cover,key:valid[0],revision:crypto.randomUUID()}:undefined;
  await mutate(rows=>[...rows.filter(row=>!valid.includes(row.key)),...(next?[next]:[])]);
}
export async function copyCustomCover(from:readonly string[],to:readonly string[]){
  if(!from.length||!to.length)return;
  const source=await getCustomCover(from),target=keysOf(to);
  if(!source)return;
  await mutate(rows=>rows.some(row=>target.includes(row.key))?rows:[...rows,{...source,key:target[0],revision:crypto.randomUUID()}]);
}
export async function captureReaderCoverBackup():Promise<ReaderCoverBackup>{
  const covers=await Promise.all((await all()).map(async({key,width,height,image})=>({key,width,height,data:encodeCoverBytes(new Uint8Array(await image.arrayBuffer()))})));
  return parseReaderCoverBackup(JSON.stringify({format:'tsugi-reader-covers',version:1,covers}));
}
export async function reviewReaderCoverBackup(payload:string,remap:ReadonlyMap<string,string>=new Map()){
  const incoming=parseReaderCoverBackup(payload),current=await all(),keys=new Set(current.map(row=>row.key));
  const images:CoverRecord[]=[];
  // Decode every input, including kept records, before offering a review.
  for(const row of incoming.covers){
    const image=await decodeReaderCover(row),key=remap.get(row.key)??row.key;
    if(!validCoverKey(key))throw Error('cover-key');
    if(!keys.has(key)){images.push({...image,key});keys.add(key);}
  }
  validateRows([...current,...images.map(row=>({...row,revision:'review'}))]);
  return {baseline:signature(current),images,added:images.length,kept:incoming.covers.length-images.length};
}
export async function applyReaderCoverBackup(review:Awaited<ReturnType<typeof reviewReaderCoverBackup>>){
  await mutate(rows=>{
    if(signature(rows)!==review.baseline)throw Error('cover-review-changed');
    return [...rows,...review.images.map(row=>({...row,revision:crypto.randomUUID()}))];
  });
}
