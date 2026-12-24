/* eslint-disable lingui/no-unlocalized-strings -- Open Library protocol fields, IDs and machine errors, not interface copy. */
export type BookMetadata = {
  source: 'openlibrary';
  workId: string;
  title: string;
  authors: string[];
  firstPublished?: number;
  coverId?: number;
  description?: string;
};
const record=(value:unknown):Record<string,unknown>|null=>value!==null&&typeof value==='object'&&!Array.isArray(value)?value as Record<string,unknown>:null;
function text(value:unknown,max:number):string {
  return typeof value==='string'?value.trim().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]/g,'').slice(0,max):'';
}
function workId(value:unknown):string|null {
  if(typeof value!=='string')return null;
  const id=value.replace(/^\/works\//,'');
  return /^OL[1-9]\d{0,14}W$/.test(id)?id:null;
}
function positive(value:unknown,max=Number.MAX_SAFE_INTEGER):number|undefined {
  return typeof value==='number'&&Number.isSafeInteger(value)&&value>0&&value<=max?value:undefined;
}
function authors(value:unknown):string[]{
  return Array.isArray(value)?[...new Set(value.slice(0,8).map(item=>text(item,240)).filter(Boolean))].slice(0,6):[];
}
function description(value:unknown):string|undefined {
  const item=Array.isArray(value)?value[0]:value;
  return text(typeof item==='string'?item:record(item)?.value,6000)||undefined;
}
export function readBookMetadata(value:unknown):BookMetadata|null {
  const row=record(value),id=workId(row?.workId),title=text(row?.title,1000);
  if(!row||row.source!=='openlibrary'||!id||!title)return null;
  return {source:'openlibrary',workId:id,title,authors:authors(row.authors),firstPublished:positive(row.firstPublished,2100),coverId:positive(row.coverId),description:description(row.description)};
}
export function parseOpenLibrarySearch(value:unknown):BookMetadata[] {
  const root=record(value);
  if(!root||!Array.isArray(root.docs)||root.docs.length>100)throw Error('book-metadata-response');
  const seen=new Set<string>();
  const result:BookMetadata[]=[];
  for(const item of root.docs){
    const row=record(item);
    const parsed=readBookMetadata({source:'openlibrary',workId:row?.key,title:row?.title,authors:row?.author_name,
      firstPublished:row?.first_publish_year,coverId:row?.cover_i,description:row?.first_sentence});
    if(!parsed||seen.has(parsed.workId))continue;
    seen.add(parsed.workId);result.push(parsed);
    if(result.length>=12)break;
  }
  return result;
}
export function bookDisplayTitle(book:{title:string;metadata?:unknown}):string {
  return readBookMetadata(book.metadata)?.title||book.title;
}
export function bookCoverUrl(value:unknown):string|undefined {
  const cover=readBookMetadata(value)?.coverId;
  return cover?('https://covers.openlibrary.org/b/id/'+cover+'-M.jpg?default=false'):undefined;
}
export function bookWorkUrl(value:unknown):string|undefined {
  const id=readBookMetadata(value)?.workId;
  return id?('https://openlibrary.org/works/'+id):undefined;
}
export function bookMetadataSearchUrl(query:string):URL {
  const value=query.trim();
  if(!value||value.length>240||/[\x00-\x1f\x7f]/.test(value))throw Error('book-metadata-query');
  const url=new URL('https://openlibrary.org/search.json');
  const isbn=value.replace(/[\s-]/g,'');
  if(/^(?:\d{13}|\d{9}[\dXx])$/.test(isbn))url.searchParams.set('isbn',isbn.toUpperCase());
  else url.searchParams.set('q',value);
  url.searchParams.set('fields','key,title,author_name,first_publish_year,cover_i,first_sentence');
  url.searchParams.set('limit','12');
  return url;
}
// Explicit user searches only. Share a small cache and stay below the anonymous
// Open Library request limit; never crawl, upload files or automatically search filenames.
let nextRequest=0;
const cache=new Map<string,{at:number;rows:BookMetadata[]}>();
async function json(url:URL,signal:AbortSignal):Promise<unknown>{
  const at=Math.max(Date.now(),nextRequest);
  nextRequest=at+1100;
  if(at>Date.now())await new Promise<void>((resolve,reject)=>{
    const cancel=()=>{clearTimeout(timer);reject(new DOMException('Aborted','AbortError'));};
    const timer=setTimeout(()=>{signal.removeEventListener('abort',cancel);resolve();},Math.max(0,at-Date.now()));
    if(signal.aborted)cancel();else signal.addEventListener('abort',cancel,{once:true});
  });
  const controller=new AbortController(),abort=()=>controller.abort();
  if(signal.aborted)controller.abort();else signal.addEventListener('abort',abort,{once:true});
  const timer=setTimeout(abort,12000);
  try{
    const response=await fetch(url,{signal:controller.signal,credentials:'omit',referrerPolicy:'no-referrer',headers:{Accept:'application/json'}});
    if(!response.ok)throw Error('book-metadata-http');
    if(Number(response.headers.get('content-length'))>2_000_000)throw Error('book-metadata-size');
    const reader=response.body?.getReader();
    if(!reader)throw Error('book-metadata-response');
    const decoder=new TextDecoder();let bytes=0,body='';
    try{
      while(true){
        const chunk=await reader.read();if(chunk.done)break;
        bytes+=chunk.value.byteLength;if(bytes>2_000_000){await reader.cancel();throw Error('book-metadata-size');}
        body+=decoder.decode(chunk.value,{stream:true});
      }
      body+=decoder.decode();
    }finally{reader.releaseLock();}
    return JSON.parse(body);
  }finally{clearTimeout(timer);signal.removeEventListener('abort',abort);}
}
export async function searchBookMetadata(query:string,signal:AbortSignal):Promise<BookMetadata[]> {
  const url=bookMetadataSearchUrl(query);
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  const hit=cache.get(url.href);
  if(hit&&Date.now()-hit.at<600000)return hit.rows;
  const rows=parseOpenLibrarySearch(await json(url,signal));
  if(signal.aborted)throw new DOMException('Aborted','AbortError');
  if(cache.size>=24)cache.delete(cache.keys().next().value!);
  cache.set(url.href,{at:Date.now(),rows});
  return rows;
}
export async function completeBookMetadata(value:BookMetadata,signal:AbortSignal):Promise<BookMetadata>{
  const row=readBookMetadata(value);
  if(!row)throw Error('book-metadata-record');
  const url=new URL('https://openlibrary.org/works/'+row.workId+'.json');
  const detail=record(await json(url,signal));
  if(!detail||workId(detail.key)!==row.workId)throw Error('book-metadata-identity');
  return {...row,description:description(detail.description)||row.description,
    coverId:row.coverId||(Array.isArray(detail.covers)?detail.covers.map(item=>positive(item)).find(Boolean):undefined)};
}
