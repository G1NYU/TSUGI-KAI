import { lookupMalCoverBatch, MAL_COVER_BATCH_SIZE, type ImportedMangaMetadata } from './series-artwork';

type Value=ImportedMangaMetadata|undefined;
type Waiter=(value:Value)=>void;
type Batch=Map<number,Set<Waiter>>;
const pending:Batch=new Map();
let active:{entries:Batch;controller:AbortController}|undefined;
let timer:ReturnType<typeof setTimeout>|undefined;

function schedule(){
  if(active||timer!==undefined||!pending.size)return;
  // Intersection observers for one grid can fire on adjacent frames.
  timer=setTimeout(()=>{timer=undefined;void flush();},45);
}

async function flush(){
  if(!pending.size)return;
  const entries:Batch=new Map(),controller=new AbortController();
  for(const [id,waiters] of pending){
    pending.delete(id);
    if(waiters.size)entries.set(id,waiters);
    if(entries.size>=MAL_COVER_BATCH_SIZE)break;
  }
  if(!entries.size){schedule();return;}
  active={entries,controller};
  let results=new Map<number,ImportedMangaMetadata>();
  try{results=await lookupMalCoverBatch([...entries.keys()],controller.signal);}
  finally{
    active=undefined;
    for(const [id,waiters] of entries)for(const done of waiters)done(results.get(id));
    schedule();
  }
}

/** Search only for cards whose own visibility gate already fired. Duplicate
 * cards share the same exact-ID lookup without sharing their lifetime. */
export function queueMalCover(id:number,signal:AbortSignal):Promise<Value>{
  if(signal.aborted)return Promise.resolve(undefined);
  const batch=active&&!active.controller.signal.aborted&&active.entries.has(id)?active.entries:pending;
  const waiters=batch.get(id)??new Set<Waiter>();
  if(!batch.has(id)&&batch.size>=96)return Promise.resolve(undefined);
  batch.set(id,waiters);
  return new Promise(resolve=>{
    const done:Waiter=value=>{signal.removeEventListener('abort',cancel);waiters.delete(done);resolve(value);};
    const cancel=()=>{
      done(undefined);
      if(!waiters.size&&batch===pending)pending.delete(id);
      if(active?.entries===batch&&[...batch.values()].every(group=>!group.size))active?.controller.abort();
    };
    waiters.add(done);
    signal.addEventListener('abort',cancel,{once:true});
    if(signal.aborted)cancel();
    schedule();
  });
}
