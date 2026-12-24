import type { EclipseTrack } from './eclipse';

export type DeezerLookup = {kind:'search';query:string} | {kind:'related'|'top';artist:number};
export type DeezerRead = (lookup:DeezerLookup,signal:AbortSignal)=>Promise<unknown>;

const key=(value:string)=>value.normalize('NFKC').trim().toLowerCase().replace(/\s+/g,' ');
const publicText=(value:unknown):value is string=>typeof value==='string'&&value.trim().length>0&&
  value.length<=240&&!/[\x00-\x1f\x7f]|:\/\//.test(value);
const id=(value:unknown):value is number=>typeof value==='number'&&Number.isSafeInteger(value)&&value>0;

function rows(value:unknown):Record<string,unknown>[] {
  return Array.isArray(value)?value.slice(0,12).filter((row):row is Record<string,unknown>=>
    !!row&&typeof row==='object'&&!Array.isArray(row)):[];
}

function track(row:Record<string,unknown>):EclipseTrack | null {
  if(!id(row.id)||!publicText(row.title)||!publicText(row.artist))return null;
  return {id:'deezer:'+row.id,title:row.title,artist:row.artist,
    ...(publicText(row.album)?{album:row.album}:{}),
    ...(typeof row.duration==='number'&&row.duration>0&&row.duration<86_400?{duration:row.duration}:{}),
    ...(typeof row.isrc==='string'&&/^[A-Z]{2}[A-Z0-9]{3}\d{7}$/i.test(row.isrc)?{isrc:row.isrc}:{}),
  };
}

export async function deezerSearchTracks(query:string,read:DeezerRead,signal:AbortSignal):Promise<EclipseTrack[]> {
  if(!publicText(query)||new TextEncoder().encode(query).length>400)return [];
  return rows(await read({kind:'search',query},signal)).map(track).filter((row):row is EclipseTrack=>row!==null);
}

/** Resolve the artist through the selected recording, never through an
 * artist-name search (different artists can both be named Eve). */
export async function deezerRadio(seed:EclipseTrack,read:DeezerRead,signal:AbortSignal):Promise<EclipseTrack[]> {
  if(!publicText(seed.title)||!publicText(seed.artist))return [];
  const query=(seed.title+' '+seed.artist).trim();
  if(new TextEncoder().encode(query).length>400)return [];
  signal.throwIfAborted();
  const search=rows(await read({kind:'search',query},signal));
  const owners=new Set<number>();
  for(const row of search){
    const candidate=track(row);
    if(!candidate||!id(row.artistId)||key(candidate.title)!==key(seed.title)||key(candidate.artist)!==key(seed.artist)||
      (candidate.duration&&seed.duration&&Math.abs(candidate.duration-seed.duration)>8)||
      (candidate.isrc&&seed.isrc&&candidate.isrc.toUpperCase()!==seed.isrc.toUpperCase()))continue;
    owners.add(row.artistId);
  }
  if(owners.size!==1)return [];
  signal.throwIfAborted();
  const owner=[...owners][0]!;
  const related=rows(await read({kind:'related',artist:owner},signal));
  const artists=[...new Set(related.map(row=>row.id).filter(id))].filter(artist=>artist!==owner).slice(0,5);
  const lists=await Promise.all(artists.map(async artist=>{
    try{return rows(await read({kind:'top',artist},signal)).map(track).filter((row):row is EclipseTrack=>row!==null);}
    catch{return [];}
  }));
  signal.throwIfAborted();
  const seen=new Set<string>(),result:EclipseTrack[]=[];
  for(let index=0;index<6;index++){
    for(const list of lists){
      const row=list[index];
      if(!row||seen.has(row.id))continue;
      seen.add(row.id);
      result.push(row);
    }
  }
  return result;
}
