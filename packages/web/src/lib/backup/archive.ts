import { sha256 } from '@noble/hashes/sha2.js';
import { capturePreferencesBackup, parsePreferencesBackup, MAX_PREFERENCES_BACKUP_BYTES, type PreferencesBackup } from './preferences';
import { captureMusicBackup, parseMusicBackup, MUSIC_BACKUP_LIMIT, type MusicBackup } from './music';
import { captureBookBackup, parseBookBackup, BOOK_BACKUP_LIMIT, type BookBackup } from './books';
import { collectLocalManga, snapshotManga, parseMangaBackup, MANGA_BACKUP_LIMIT, type MangaBackup } from './manga';
import { collectLocalCategories } from './manga-categories';

import { captureMalManga, decode as parseMalManga } from './mal-manga';
import { COVER_BACKUP_LIMIT,parseReaderCoverBackup,type ReaderCoverBackup } from './reader-covers';
import { captureReaderCoverBackup } from './reader-cover-store';
import { exportLightNovelShelf, parseLightNovelShelfBackup, NOVEL_TRANSFER_LIMIT } from '../../app/read/light-novel-transfer';
import { captureAnimeMusicPortable, captureAmvPortable, parseAnimeMusicPortable, parseAmvPortable, ANIME_MUSIC_PORTABLE_LIMIT, AMV_PORTABLE_LIMIT, type AnimeMusicPortable, type AmvPortable } from './portable-catalogues';

export const PORTABLE_ARCHIVE_LIMIT = 24 * 1024 * 1024;
const limits={preferences:MAX_PREFERENCES_BACKUP_BYTES,music:MUSIC_BACKUP_LIMIT,books:BOOK_BACKUP_LIMIT,manga:MANGA_BACKUP_LIMIT,mal:3*1024*1024,covers:COVER_BACKUP_LIMIT,novels:NOVEL_TRANSFER_LIMIT,animeMusic:ANIME_MUSIC_PORTABLE_LIMIT,amvs:AMV_PORTABLE_LIMIT} as const;
export type ArchiveKind=keyof typeof limits;
export type ArchiveEntry={kind:ArchiveKind;bytes:number;sha256:string;payload:string};
export type PortableArchive={format:'tsugi-portable';version:1|2;createdAt:string;entries:ArchiveEntry[]};
type Sections={preferences:PreferencesBackup;music:MusicBackup;books:BookBackup;manga?:MangaBackup;mal?:ReturnType<typeof captureMalManga>;covers?:ReaderCoverBackup;novels?:ReturnType<typeof parseLightNovelShelfBackup>;animeMusic?:AnimeMusicPortable;amvs?:AmvPortable};

export type PortableCatalogueSelection = { novels?:boolean; animeMusic?:boolean; amvProfileId?:number };
const newKind = (kind: ArchiveKind) => kind==='novels'||kind==='animeMusic'||kind==='amvs';

function object(value:unknown):Record<string,unknown>{
  if(!value||typeof value!=='object'||Array.isArray(value))throw Error('object');
  return value as Record<string,unknown>;
}
function exact(row:Record<string,unknown>,fields:string[]){
  if(Object.keys(row).length!==fields.length||fields.some(key=>!Object.prototype.hasOwnProperty.call(row,key)))throw Error('fields');
}
function isKind(value:unknown):value is ArchiveKind{
  return typeof value==='string'&&Object.prototype.hasOwnProperty.call(limits,value);
}
function digest(bytes:Uint8Array){
  return Array.from(sha256(bytes),value=>value.toString(16).padStart(2,'0')).join('');
}
function validatePayload(kind:ArchiveKind,text:string){
  switch(kind){
    case 'mal':return parseMalManga(text);
    case 'covers':return parseReaderCoverBackup(text);
    case 'preferences':return parsePreferencesBackup(text);
    case 'music':return parseMusicBackup(text);
    case 'books':return parseBookBackup(text);
    case 'manga':return parseMangaBackup(text);
    case 'novels':return parseLightNovelShelfBackup(text);
    case 'animeMusic':return parseAnimeMusicPortable(text);
    case 'amvs':return parseAmvPortable(text);
  }
}
function makeEntry(kind:ArchiveKind,value:unknown):ArchiveEntry{
  const payload=JSON.stringify(value);
  validatePayload(kind,payload);
  const bytes=new TextEncoder().encode(payload);
  return {kind,bytes:bytes.length,sha256:digest(bytes),payload};
}
export function parsePortableArchive(text:string):PortableArchive{
  if(new TextEncoder().encode(text).length>PORTABLE_ARCHIVE_LIMIT)throw Error('archive-size');
  const raw=object(JSON.parse(text));
  exact(raw,['format','version','createdAt','entries']);
  if(raw.format!=='tsugi-portable'||(raw.version!==1&&raw.version!==2)||typeof raw.createdAt!=='string'||
    !/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z$/.test(raw.createdAt)||
    !Number.isFinite(Date.parse(raw.createdAt))||new Date(raw.createdAt).toISOString()!==raw.createdAt||
    !Array.isArray(raw.entries)||raw.entries.length<3||raw.entries.length>(raw.version===1?6:9))throw Error('format');
  const seen=new Set<ArchiveKind>();
  const entries:ArchiveEntry[]=raw.entries.map(value=>{
    const row=object(value);exact(row,['kind','bytes','sha256','payload']);
    if(!isKind(row.kind)||(raw.version===1&&newKind(row.kind))||seen.has(row.kind)||typeof row.payload!=='string'||
      typeof row.bytes!=='number'||!Number.isSafeInteger(row.bytes)||row.bytes<1||row.bytes>limits[row.kind]||
      typeof row.sha256!=='string'||!/^[a-f\d]{64}$/.test(row.sha256))throw Error('entry');
    const bytes=new TextEncoder().encode(row.payload);
    if(bytes.length!==row.bytes||digest(bytes)!==row.sha256)throw Error('integrity');
    // A valid digest never makes untrusted content safe. Every nested format
    // must independently pass its closed schema before a section is offered.
    validatePayload(row.kind,row.payload);
    seen.add(row.kind);
    return {kind:row.kind,bytes:row.bytes,sha256:row.sha256,payload:row.payload};
  });
  if(!seen.has('preferences')||!seen.has('music')||!seen.has('books'))throw Error('missing-section');
  if(raw.version===2&&!entries.some(entry=>newKind(entry.kind)))throw Error('version-sections');
  return {format:'tsugi-portable',version:raw.version,createdAt:raw.createdAt,entries};
}
export function createPortableArchive(sections:Sections,createdAt=new Date().toISOString()):PortableArchive{
  const entries=[makeEntry('preferences',sections.preferences),makeEntry('music',sections.music),makeEntry('books',sections.books)];
  if(sections.manga!==undefined)entries.push(makeEntry('manga',sections.manga));
  if(sections.mal!==undefined)entries.push(makeEntry('mal',sections.mal));
  if(sections.covers!==undefined)entries.push(makeEntry('covers',sections.covers));
  if(sections.novels!==undefined)entries.push(makeEntry('novels',sections.novels));
  if(sections.animeMusic!==undefined)entries.push(makeEntry('animeMusic',sections.animeMusic));
  if(sections.amvs!==undefined)entries.push(makeEntry('amvs',sections.amvs));
  return parsePortableArchive(JSON.stringify({format:'tsugi-portable',version:entries.some(entry=>newKind(entry.kind))?2:1,createdAt,entries}));
}
export async function capturePortableArchive(includeManga:boolean,onProgress?:(kind:ArchiveKind,done:number,total:number)=>void,includeMal?:boolean,includeCovers?:boolean,catalogues?:PortableCatalogueSelection):Promise<PortableArchive>{
  // Sequential, read-only snapshots. Never present this as a transaction
  // across all stores or silently omit a selected domain after failure.
  const preferences=capturePreferencesBackup(),music=captureMusicBackup();
  onProgress?.('books',0,0);
  const books=await captureBookBackup((done,total)=>onProgress?.('books',done,total));
  let manga:MangaBackup|undefined;
  if(includeManga){
    onProgress?.('manga',0,0);
    const local=await collectLocalManga((done,total)=>onProgress?.('manga',done,total));
    const categories=await collectLocalCategories();
    manga=snapshotManga(local,categories.map(row=>row.name));
  }
  const collection=(includeMal??includeManga)?captureMalManga():undefined;
  const mal=collection && (collection.entries.length || collection.anilistEntries?.length || collection.deferredEntries?.length || collection.shelves?.length || includeMal===true) ? collection : undefined;
  const artwork=(includeCovers??includeManga)?await captureReaderCoverBackup():undefined;
  const covers=artwork&&(artwork.covers.length||includeCovers===true)?artwork:undefined;
  const novels=catalogues?.novels?parseLightNovelShelfBackup(exportLightNovelShelf(localStorage).text):undefined;
  const animeMusic=catalogues?.animeMusic?captureAnimeMusicPortable(localStorage):undefined;
  const amvs=catalogues?.amvProfileId!==undefined?captureAmvPortable(localStorage,catalogues.amvProfileId):undefined;
  return createPortableArchive({preferences,music,books,manga,mal,covers,novels,animeMusic,amvs});
}
export function archiveEntryCounts(entry:ArchiveEntry):{items:number;secondary?:number;metadataOnly?:number;sourceCount?:number}{
  switch(entry.kind){
    case 'mal':{const collection=parseMalManga(entry.payload);return {items:collection.entries.length+collection.anilistEntries.length+collection.deferredEntries.length};}
    case 'covers':return {items:parseReaderCoverBackup(entry.payload).covers.length};
    case 'preferences':return {items:Object.keys(parsePreferencesBackup(entry.payload).settings).length};
    case 'music': {
      const playlists = parseMusicBackup(entry.payload).playlists;
      let tracks = 0, metadataOnly = 0;
      for (const list of playlists) {
        tracks += list.tracks.length;
        metadataOnly += list.tracks.filter(track => !track.sourceId).length;
      }
      return {items:playlists.length, secondary:tracks, metadataOnly};
    }
    case 'books':return {items:parseBookBackup(entry.payload).books.length};
    case 'novels':return {items:parseLightNovelShelfBackup(entry.payload).entries.length};
    case 'animeMusic':{const rows=parseAnimeMusicPortable(entry.payload);return {items:rows.themes.length+rows.starterCredits.length};}
    case 'amvs': return {items:parseAmvPortable(entry.payload).rows.length};
    case 'manga':{const m=parseMangaBackup(entry.payload).manga;return {items:m.length,secondary:m.reduce((n,title)=>n+title.chapters.length,0),sourceCount:new Set(m.map(title=>title.sourceId)).size};}
  }
}
