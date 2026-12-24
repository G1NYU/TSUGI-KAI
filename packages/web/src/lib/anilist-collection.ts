// AniList catalogue identities are independent of MAL and native Reader IDs.
// Fern CSV uses POINT_100 and includes entries without a MAL mapping.
export const MAX_ANILIST_ENTRIES=10000;
const MAX_INPUT=8*1024*1024;
const MAX_TOTAL=10000000;
export const ANILIST_STATUSES=['CURRENT','COMPLETED','PAUSED','DROPPED','PLANNING','REPEATING'] as const;
export type AniListStatus=typeof ANILIST_STATUSES[number];
export type AniListEntry={anilistId:number;malId:number|null;title:string;format:'MANGA'|'ONE_SHOT';status:AniListStatus;progress:number;total:number;volumesRead:number;volumesTotal:number;score:number;repeat:number;lists:string[];cover?:string};
export type AniListImport={entries:AniListEntry[];skipped:number};
const record=(v:unknown):Record<string,unknown>=>v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:{};
const integer=(v:unknown,min:number,max:number):v is number=>typeof v==='number'&&Number.isSafeInteger(v)&&v>=min&&v<=max;
const label=(v:unknown,max:number):v is string=>typeof v==='string'&&v.length>0&&v.length<=max&&v===v.trim()&&!/[\u0000-\u001f\u007f-\u009f]/u.test(v);
const id=(v:unknown):v is number=>integer(v,1,2147483647);
const status=(v:unknown):v is AniListStatus=>typeof v==='string'&&(ANILIST_STATUSES as readonly string[]).includes(v);
export function trustedAniListCover(value:unknown):string|undefined{
  if(typeof value!=='string'||value.length>512)return;
  try{
    const url=new URL(value);
    if(url.protocol==='https:'&&!url.username&&!url.password&&!url.port&&!url.hash&&['s4.anilist.co','s3.anilist.co','img.anilist.co'].includes(url.hostname)&&/^\/file\/anilistcdn\/media\/manga\//.test(url.pathname)&&/\.(?:jpg|jpeg|png|webp)$/i.test(url.pathname))return url.href;
  }catch{return;}
}
export function validateAniListEntries(value:unknown):AniListEntry[]{
  if(!Array.isArray(value)||value.length>MAX_ANILIST_ENTRIES)throw Error('anilist-limit');
  const seen=new Set<number>();
  const entries=value.map(raw=>{
    const row=record(raw);
    const allowed=['anilistId','malId','title','format','status','progress','total','volumesRead','volumesTotal','score','repeat','lists','cover'];
    if(Object.keys(row).some(key=>!allowed.includes(key))||!id(row.anilistId)||seen.has(row.anilistId)||
      !(row.malId===null||id(row.malId))||!label(row.title,512)||
      (row.format!=='MANGA'&&row.format!=='ONE_SHOT')||!status(row.status)||
      !integer(row.progress,0,MAX_TOTAL)||!integer(row.total,0,MAX_TOTAL)||
      !integer(row.volumesRead,0,MAX_TOTAL)||!integer(row.volumesTotal,0,MAX_TOTAL)||
      typeof row.score!=='number'||!Number.isFinite(row.score)||row.score<0||row.score>100||
      !integer(row.repeat,0,MAX_TOTAL)||!Array.isArray(row.lists)||row.lists.length>100||
      row.lists.some(item=>!label(item,120))||new Set(row.lists).size!==row.lists.length||
      (row.cover!==undefined&&!trustedAniListCover(row.cover)))throw Error('anilist-invalid');
    seen.add(row.anilistId);
    return {anilistId:row.anilistId,malId:row.malId,title:row.title,format:row.format,status:row.status,progress:row.progress,total:row.total,volumesRead:row.volumesRead,volumesTotal:row.volumesTotal,score:row.score,repeat:row.repeat,lists:row.lists as string[],...(row.cover?{cover:trustedAniListCover(row.cover)}:{})} satisfies AniListEntry;
  });
  return entries;
}
function csvRows(input:string):string[][]{
  if(new TextEncoder().encode(input).length>MAX_INPUT)throw Error('anilist-file-size');
  const rows:string[][]=[];let row:string[]=[],field='',quoted=false,closed=false;
  const cell=()=>{row.push(field);field='';closed=false;};
  const line=()=>{cell();if(row.some(v=>v!==''))rows.push(row);row=[];if(rows.length>MAX_ANILIST_ENTRIES+1)throw Error('anilist-limit');};
  const text=input.replace(/^\uFEFF/,'');
  for(let i=0;i<text.length;i++){
    const c=text[i];
    if(quoted){if(c==='"'){if(text[i+1]==='"'){field+='"';i++;}else{quoted=false;closed=true;}}else field+=c;continue;}
    if(c===','){cell();continue;}
    if(c==='\n'||c==='\r'){if(c==='\r'&&text[i+1]==='\n')i++;line();continue;}
    if(closed)throw Error('anilist-csv');
    if(c==='"'){if(field)throw Error('anilist-csv');quoted=true;}else field+=c;
  }
  if(quoted)throw Error('anilist-csv');
  if(field||row.length||closed)line();
  return rows;
}
function numeric(value:string,optional=false){
  if(optional&&(!value||value==='N/A'))return 0;
  if(!/^\d+(?:\.\d+)?$/.test(value))throw Error('anilist-number');
  return Number(value);
}
/** Fern's published CSV headers; notes and dates are not imported. */
export function parseFernCsv(text:string):AniListImport{
  const [header,...rows]=csvRows(text);
  // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed Fern CSV column names must not be translated.
  const fields=['AniList ID','Title','Format','Status','Progress','Volumes','Repeats','Score'];
  if(!header||!rows.length||new Set(header).size!==header.length||!fields.every(key=>header.includes(key)))throw Error('anilist-csv-header');
  const columns=new Map(header.map((key,i)=>[key,i]));
  const entries:AniListEntry[]=[];let skipped=0;
  for(const row of rows){
    if(row.length!==header.length)throw Error('anilist-csv-row');
    const get=(key:string)=>row[columns.get(key)!].trim();
    // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed Fern CSV column names must not be translated.
    const format=get('Format');
    if(format!=='MANGA'&&format!=='ONE_SHOT'){
      if(!['NOVEL','TV','TV_SHORT','MOVIE','SPECIAL','OVA','ONA','MUSIC'].includes(format))throw Error('anilist-format');
      skipped++;continue;
    }
    // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed Fern CSV column names must not be translated.
    entries.push({anilistId:numeric(get('AniList ID')),malId:null,title:get('Title').replace(/\s+/gu,' '),format,status:get('Status') as AniListStatus,progress:numeric(get('Progress')),total:0,volumesRead:numeric(get('Volumes'),true),volumesTotal:0,score:numeric(get('Score'),true),repeat:numeric(get('Repeats'),true),lists:[]});
  }
  return {entries:validateAniListEntries(entries),skipped};
}
export function mergeAniListEntries(current:readonly AniListEntry[],incoming:readonly AniListEntry[],replace=false){
  const merged=new Map(current.map(row=>[row.anilistId,row]));
  for(const row of incoming){
    const previous=merged.get(row.anilistId);
    if(!previous)merged.set(row.anilistId,row);
    else if(replace)merged.set(row.anilistId,{...row,malId:row.malId??previous.malId,total:row.total||previous.total,volumesTotal:row.volumesTotal||previous.volumesTotal,lists:row.lists.length?row.lists:previous.lists,cover:row.cover??previous.cover});
  }
  return validateAniListEntries([...merged.values()]);
}
const LIST_QUERY='query($name:String!,$chunk:Int!){MediaListCollection(userName:$name,type:MANGA,chunk:$chunk,perChunk:500){hasNextChunk lists{name isCustomList entries{status progress progressVolumes repeat score(format:POINT_100) media{id idMal type format chapters volumes isAdult title{userPreferred romaji english native} coverImage{extraLarge large medium}}}}}}';
function parseCollectionChunk(payload:unknown){
  const root=record(payload),collection=record(record(root.data).MediaListCollection);
  if(root.errors||typeof collection.hasNextChunk!=='boolean'||!Array.isArray(collection.lists))throw Error('anilist-response');
  const entries:AniListEntry[]=[];let skipped=0;
  for(const raw of collection.lists){
    const list=record(raw);
    if(!Array.isArray(list.entries))throw Error('anilist-response');
    for(const value of list.entries){
      const entry=record(value),media=record(entry.media),names=record(media.title),images=record(media.coverImage);
      if(media.type!=='MANGA')throw Error('anilist-response');
      if(media.format==='NOVEL'){skipped++;continue;}
      if(media.format!=='MANGA'&&media.format!=='ONE_SHOT')throw Error('anilist-format');
      const cover=media.isAdult===false?[images.extraLarge,images.large,images.medium].map(trustedAniListCover).find(Boolean):undefined;
      const title=[names.userPreferred,names.romaji,names.english,names.native].find(v=>typeof v==='string'&&!!v.trim());
      entries.push({anilistId:media.id as number,malId:(media.idMal??null) as number|null,title:typeof title==='string'?title.trim().replace(/\s+/gu,' '):'',format:media.format,status:entry.status as AniListStatus,progress:entry.progress as number,total:(media.chapters??0) as number,volumesRead:(entry.progressVolumes??0) as number,volumesTotal:(media.volumes??0) as number,score:(entry.score??0) as number,repeat:(entry.repeat??0) as number,lists:list.isCustomList===true&&label(list.name,120)?[list.name]:[],...(cover?{cover}:{})});
    }
  }
  return {entries,skipped,hasNext:collection.hasNextChunk};
}
/** Public list only, no OAuth or writes. Custom lists can repeat an identity;
 * combine their memberships without inventing progress or another ID. */
export async function fetchAniListManga(username:string,signal:AbortSignal,onProgress?:(count:number)=>void):Promise<AniListImport>{
  const name=username.trim();
  if(!/^[A-Za-z0-9_-]{1,32}$/.test(name))throw Error('anilist-user');
  const merged=new Map<number,AniListEntry>();let skipped=0;
  for(let chunk=1;chunk<=22;chunk++){
    signal.throwIfAborted();
    if(chunk>1)await new Promise<void>((resolve,reject)=>{
      const abort=()=>{clearTimeout(timer);reject(signal.reason);};
      const timer=setTimeout(()=>{signal.removeEventListener('abort',abort);resolve();},2200);
      signal.addEventListener('abort',abort,{once:true});if(signal.aborted)abort();
    });
    const response=await fetch('https://graphql.anilist.co',{method:'POST',credentials:'omit',referrerPolicy:'no-referrer',headers:{'Content-Type':'application/json','Accept':'application/json'},body:JSON.stringify({query:LIST_QUERY,variables:{name,chunk}}),signal:AbortSignal.any([signal,AbortSignal.timeout(20000)])});
    if(response.status===429)throw Error('anilist-rate-limit');
    if(!response.ok)throw Error('anilist-unavailable');
    const raw=await response.text();
    if(raw.length>MAX_INPUT)throw Error('anilist-response-size');
    const parsed=parseCollectionChunk(JSON.parse(raw));skipped+=parsed.skipped;
    for(const row of parsed.entries){
      const prior=merged.get(row.anilistId);
      if(prior){
        const {lists:oldLists,...old}=prior,{lists:newLists,...next}=row;
        if(JSON.stringify(old)!==JSON.stringify(next))throw Error('anilist-conflicting-entry');
        merged.set(row.anilistId,{...prior,lists:[...new Set([...oldLists,...newLists])]});
      }else merged.set(row.anilistId,row);
      if(merged.size>MAX_ANILIST_ENTRIES)throw Error('anilist-limit');
    }
    onProgress?.(merged.size);
    if(!parsed.hasNext)return {entries:validateAniListEntries([...merged.values()]),skipped};
  }
  throw Error('anilist-limit');
}
