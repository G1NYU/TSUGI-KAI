import { sha256 } from '@noble/hashes/sha2.js';

export type ReadingQuote = { from:number; text:string; before:string; after:string; sectionDigest:string };
export type ResolvedReadingQuote = { kind:'resolved'; from:number; to:number } | { kind:'unresolved' };

export const MAX_READING_PASSAGE=500;
const CONTEXT=48;
const MAX_SECTION=1_000_000;
export const readingSectionDigest=(section:string)=>Array.from(sha256(new TextEncoder().encode(section)),byte=>byte.toString(16).padStart(2,'0')).join('');

// Offsets are UTF-16, like DOM Range offsets. Context distinguishes repeated
// quotations and chapter identity is supplied separately by the reader.
export function captureReadingQuote(section:string,from:number,to:number):ReadingQuote|undefined {
  if(section.length>MAX_SECTION||!Number.isSafeInteger(from)||!Number.isSafeInteger(to)||from<0||to>section.length||to<=from||to-from>MAX_READING_PASSAGE)return;
  const text=section.slice(from,to);
  if(!text.trim())return;
  return {from,text,before:section.slice(Math.max(0,from-CONTEXT),from),after:section.slice(to,to+CONTEXT),sectionDigest:readingSectionDigest(section)};
}

export function isReadingQuote(value:unknown):value is ReadingQuote {
  if(!value||typeof value!=='object'||Array.isArray(value))return false;
  const row=value as Record<string,unknown>;
  return Object.keys(row).length===5&&typeof row.from==='number'&&Number.isSafeInteger(row.from)&&row.from>=0&&row.from<MAX_SECTION&&
    typeof row.text==='string'&&row.text.length<=MAX_READING_PASSAGE&&row.text.trim().length>0&&typeof row.before==='string'&&row.before.length<=CONTEXT&&
    typeof row.after==='string'&&row.after.length<=CONTEXT&&typeof row.sectionDigest==='string'&&/^[a-f0-9]{64}$/.test(row.sectionDigest);
}

export function resolveReadingQuote(section:string,quote:ReadingQuote,currentDigest?:string):ResolvedReadingQuote {
  const unresolved={kind:'unresolved'} as const;
  if(section.length>MAX_SECTION||!isReadingQuote(quote))return unresolved;
  const {text,before,after,from}=quote;
  const isExactContext=(at:number)=>
    (before?section.slice(Math.max(0,at-before.length),at)===before:at===0)&&
    (after?section.slice(at+text.length,at+text.length+after.length)===after:at+text.length===section.length);
  if(section.startsWith(text,from)&&isExactContext(from)&&quote.sectionDigest===(currentDigest??readingSectionDigest(section)))return {kind:'resolved',from,to:from+text.length};
  // When content moves, resolve it only with exact neighbouring text. If
  // the passage or its identifying context was edited, keep the note visible
  // in the notebook without applying a highlight somewhere else.
  let only=-1,hits=0;
  for(let at=section.indexOf(text);at>=0;at=section.indexOf(text,at+1)){
    if(!isExactContext(at))continue;
    if(++hits>1)return unresolved;
    only=at;
  }
  return only<0?unresolved:{kind:'resolved',from:only,to:only+text.length};
}
