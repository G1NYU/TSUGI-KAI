// Stable, bounded catalogue jacket references, separate from the short-lived
// metadata cache. Only decoded, trusted catalogue images may be recorded.
import { trustedLibraryCover } from './series-artwork';
const DB='tsugi-reader-cover-references-v1';
const STORE='covers';
const LIMIT=20000;
type CoverRecord={key:string;url:string;savedAt:number};
let opening:Promise<IDBDatabase>|undefined;
function open():Promise<IDBDatabase>{
  if(!opening)opening=new Promise<IDBDatabase>((resolve,reject)=>{
    const req=indexedDB.open(DB,1);
    req.onupgradeneeded=()=>{
      const store=req.result.createObjectStore(STORE,{keyPath:'key'});
      store.createIndex('savedAt','savedAt');
    };
    req.onsuccess=()=>{const db=req.result;db.onversionchange=()=>{db.close();opening=undefined;};resolve(db);};
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('cover-store-blocked'));
  }).catch(error=>{opening=undefined;throw error;});
  return opening;
}
function validKey(key:string){return /^(mal|anilist|deferred):[1-9][0-9]{0,9}$/.test(key);}
function trusted(value:unknown){
  return typeof value==='string'&&value.length<=512?trustedLibraryCover(value):undefined;
}
export async function savedCatalogueCover(keys:readonly string[]):Promise<string|undefined>{
  try{
    const db=await open();
    const tx=db.transaction(STORE,'readonly');
    const store=tx.objectStore(STORE);
    const results=await Promise.all(keys.filter(validKey).map(key=>new Promise<unknown>((resolve,reject)=>{
      const req=store.get(key);
      req.onsuccess=()=>resolve(req.result?.url);
      req.onerror=()=>reject(req.error);
    })));
    return results.map(trusted).find(Boolean);
  }catch{return;}
}
export async function rememberCatalogueCover(key:string,url:string,replaceIf?:string):Promise<void>{
  const safe=trusted(url);
  if(!validKey(key)||!safe)return;
  try{
    const db=await open();
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(tx.error);
      tx.onabort=()=>reject(tx.error);
      const existing=store.get(key);
      existing.onsuccess=()=>{
        // Keep the first working cover until it actually fails. A new
        // metadata response must not silently replace the saved artwork.
        const prior=trusted(existing.result?.url);
        if(prior&&prior!==replaceIf)return;
        store.put({key,url:safe,savedAt:Date.now()} satisfies CoverRecord);
        const count=store.count();
        count.onsuccess=()=>{
          let excess=count.result-LIMIT;
          if(excess<=0)return;
          const cursor=store.index('savedAt').openCursor();
          cursor.onsuccess=()=>{const row=cursor.result;if(row&&excess>0){row.delete();excess--;row.continue();}};
        };
      };
    });
  }catch{/* A blocked browser store must not prevent reading. */}
}

/** Explicit reset, scoped to the verified title aliases only. */
export async function forgetCatalogueCover(keys:readonly string[]):Promise<void>{
  const db=await open();
  await new Promise<void>((resolve,reject)=>{
    const tx=db.transaction(STORE,'readwrite'),store=tx.objectStore(STORE);
    tx.oncomplete=()=>resolve();tx.onabort=()=>reject(tx.error??Error('cover-reset'));
    for(const key of keys.filter(validKey))store.delete(key);
  });
}
