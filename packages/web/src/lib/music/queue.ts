/** Runtime-only ownership; a track ID is meaningful only within its source. */
export type QueueEntry<T> = T & { queueSourceId: string; playNext?: true; pendingMatch?: true; autoMix?: true; eclipseOnly?: true; searchContinuation?: true };
export type QueueMode = 'append' | 'next';
export function queueTracks<T>(sourceId:string,tracks:readonly T[]):QueueEntry<T>[] {
  return tracks.map(track=>({...track,queueSourceId:sourceId}));
}
export function enqueueTracks<T>(queue:QueueEntry<T>[],current:number,entries:QueueEntry<T>[],mode:QueueMode):QueueEntry<T>[] {
  if(current < -1 || current >= queue.length || !entries.length || queue.length + entries.length > 1000)return queue;
  // User additions precede the disposable AutoMix tail. Never move a played row.
  const autoAt=queue.findIndex((entry,index)=>index>current&&entry.autoMix);
  const at=mode==='next'?current+1:autoAt>=0?autoAt:queue.length;
  const added=entries.map(entry=>mode==='next'?{...entry,playNext:true as const}:entry);
  return [...queue.slice(0,at),...added,...queue.slice(at)];
}
/** An explicit next request wins over shuffle; repeat-one is handled by transport. */
export function nextQueueIndex<T>(queue:readonly QueueEntry<T>[],current:number,shuffle:boolean,repeat:'off'|'all'|'one',random=Math.random):number {
  if(!queue.length||current < -1||current>=queue.length)return -1;
  if(current===-1)return 0;
  if(queue[current+1]?.playNext)return current+1;
  if(shuffle&&queue.length>1){
    const candidate=Math.floor(random()*(queue.length-1));
    return candidate>=current?candidate+1:candidate;
  }
  return current+1<queue.length?current+1:repeat==='all'?0:-1;
}
export function consumeQueuePriority<T>(queue:QueueEntry<T>[],at:number):QueueEntry<T>[] {
  if(!queue[at]?.playNext)return queue;
  return queue.map((entry,i)=>i===at?{...entry,playNext:undefined}:entry);
}
/** Upcoming-only edits preserve the active item's index and identity. */
export function moveUpcoming<T>(queue:T[],current:number,at:number,direction:-1|1):T[]{
  const to=at+direction;
  if(current < -1||current>=queue.length||at<=current||at>=queue.length||to<=current||to>=queue.length)return queue;
  const next=queue.slice();[next[at],next[to]]=[next[to],next[at]];return next;
}
export function removeUpcoming<T>(queue:T[],current:number,at:number):T[]{
  return current>=-1&&current<queue.length&&at>current&&at<queue.length?queue.filter((_,i)=>i!==at):queue;
}
export function clearUpcoming<T>(queue:T[],current:number):T[]{
  return current>=-1&&current<queue.length?queue.slice(0,current+1):queue;
}


/** Keep explicit queue and shuffle behavior until the Eclipse radio tail takes
 * over. At the end, never let shuffle jump backward instead of refilling. */
export function eclipseAutoMixNextIndex<T>(queue: readonly QueueEntry<T>[], current: number, shuffle: boolean): number {
  if (current < 0 || current >= queue.length) return nextQueueIndex(queue, current, shuffle, 'off');
  if (current === queue.length - 1) return -1;
  if (queue.slice(current + 1).some(entry => entry.autoMix)) return current + 1;
  return nextQueueIndex(queue, current, shuffle, 'off');
}

export function withoutUpcomingAutoMix<T>(queue: QueueEntry<T>[], current: number): QueueEntry<T>[] {
  return queue.some((entry, index) => index > current && entry.autoMix)
    ? queue.filter((entry, index) => index <= current || !entry.autoMix)
    : queue;
}

/** A single search click creates a provisional tail, not an explicit playlist. */
export function withoutUpcomingSearch<T>(queue: QueueEntry<T>[], current: number): QueueEntry<T>[] {
  return queue.some((entry,index) => index > current && entry.searchContinuation)
    ? queue.filter((entry,index) => index <= current || !entry.searchContinuation)
    : queue;
}
