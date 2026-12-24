/** Real neighboring queue entries; never repeat or invent a sleeve at an edge. */
export function galleryQueueWindow<T>(queue: readonly T[], index: number): {item:T;index:number;offset:number}[] {
  if(!Number.isInteger(index)||index<0||index>=queue.length)return [];
  const first=Math.max(0,index-2);
  return queue.slice(first,Math.min(queue.length,index+3))
    .map((item,relative)=>({item,index:first+relative,offset:first+relative-index}))
    .filter(entry=>entry.offset!==0);
}
