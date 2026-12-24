import type { AddonOption,AddonStreamGroup } from './stremio';

// A temporary selection belongs to one exact review snapshot, never a saved
// URL or an index in the filtered/sorted presentation. A changed review or
// changed row invalidates it even when its visible resolution is identical.
export type StreamSelection={sourceId:number;reviewId:number;index:number;row:AddonOption};
export function streamSelectionMatches(group:AddonStreamGroup,index:number,selection:StreamSelection):boolean{
  const row=group.options?.rows[index];
  return group.sourceId===selection.sourceId&&group.options?.reviewId===selection.reviewId&&index===selection.index&&!!row&&row.supported&&selection.row.supported&&
    row.name===selection.row.name&&row.detail===selection.row.detail&&row.reason===selection.row.reason&&row.language===selection.row.language;
}

/** A progressive native review is immutable until a new review ID is issued.
 * Retain identical groups during polling, so slow providers do not cause the
 * selector to reparse the formatter text and badges of every completed row. */
export function reconcileProgressiveStreamGroups(previous:AddonStreamGroup[]|null,next:AddonStreamGroup[]):AddonStreamGroup[]{
  if(!previous)return next;
  const oldBySource=new Map(previous.map(group=>[group.sourceId,group]));
  const groups=next.map(group=>{
    const old=oldBySource.get(group.sourceId);
    if(!old||old.error!==group.error)return group;
    if(!old.options||!group.options)return old.options===group.options?old:group;
    const a=old.options,b=group.options;
    if(a.reviewId!==b.reviewId||a.rows.length!==b.rows.length)return group;
    return a.rows.every((row,index)=>{
      const incoming=b.rows[index];
      return row.name===incoming.name&&row.detail===incoming.detail&&row.supported===incoming.supported&&row.reason===incoming.reason&&row.language===incoming.language;
    })?old:group;
  });
  return groups.length===previous.length&&groups.every((group,index)=>group===previous[index])?previous:groups;
}
