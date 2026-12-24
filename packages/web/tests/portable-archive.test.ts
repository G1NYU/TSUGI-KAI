import { describe,expect,it } from 'vitest';
import { sha256 } from '@noble/hashes/sha2.js';
import { createPortableArchive,parsePortableArchive,archiveEntryCounts,PORTABLE_ARCHIVE_LIMIT,type ArchiveEntry } from '../src/lib/backup/archive';
import { coverImageInfo,encodeCoverBytes,nativeCoverKey,parseReaderCoverBackup,validCoverKey } from '../src/lib/backup/reader-covers';
import type { PreferencesBackup } from '../src/lib/backup/preferences';
import type { MusicBackup } from '../src/lib/backup/music';
import type { BookBackup } from '../src/lib/backup/books';
import type { MangaBackup } from '../src/lib/backup/manga';

const preferences:PreferencesBackup={format:'tsugi-preferences',version:1,settings:{theme:'mocha',accent:'blue',startup:'auto',matrix:'wave',layout:'default',audioProfile:'flat',reader:{mode:'scroll',width:55,gap:false,rtl:false,fit:'width',background:'black',focus:false,autoNext:false,wheelZoom:true,resume:true}}};
const music:MusicBackup={format:'tsugi-music-library',version:1,playlists:[]};
const books:BookBackup={format:'tsugi-book-progress',version:1,books:[{id:'a'.repeat(32),name:'日本語.pdf',title:'Édition 日本語',format:'pdf',size:10,sha256:'b'.repeat(64),progress:null}]};
const manga:MangaBackup={format:'tsugi-manga-progress',version:1,manga:[]};
const date='2026-01-01T00:00:00.000Z';
const make=()=>createPortableArchive({preferences,music,books,manga},date);
function rehash(entry:ArchiveEntry,payload:string):ArchiveEntry{
  const bytes=new TextEncoder().encode(payload);
  return {...entry,payload,bytes:bytes.length,sha256:Array.from(sha256(bytes),x=>x.toString(16).padStart(2,'0')).join('')};
}
describe('portable archive',()=>{
  it('round-trips validated domains and non-ASCII metadata with byte counts',()=>{
    const archive=make();
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
    expect(archive.entries.map(entry=>entry.kind)).toEqual(['preferences','music','books','manga']);
    const book=archive.entries.find(entry=>entry.kind==='books')!;
    expect(book.bytes).toBeGreaterThan(book.payload.length);
    expect(archiveEntryCounts(book)).toEqual({items:1});
  });
  it('derives reconnect counts from the archive without querying sources',()=>{
    const list='tsugi-saved-tracks';
    const track={id:'portable:00000000-0000-0000-0000-000000000000:0',title:'Fixture',artist:'Fixture'};
    const title={identity:'1'.repeat(64),sourceId:'3',title:'Fixture',categories:[],chapters:[]};
    const archive=createPortableArchive({preferences,books,music:{...music,playlists:[{id:list,name:'Saved',tracks:[track]}]},
      manga:{format:'tsugi-manga-progress',version:1,manga:[title,{...title,identity:'2'.repeat(64)}]}},date);
    expect(archiveEntryCounts(archive.entries[1])).toEqual({items:1,secondary:1,metadataOnly:1});
    expect(archiveEntryCounts(archive.entries[3])).toEqual({items:2,secondary:0,sourceCount:1});
  });
  it('round-trips an AniList-only snapshot in the existing imported-collection archive section',()=>{
    const anilistEntries=[{anilistId:123,malId:null,title:'Example',format:'MANGA' as const,status:'REPEATING' as const,progress:7,total:20,volumesRead:1,volumesTotal:3,score:87,repeat:2,lists:['Favorites']}];
    const archive=createPortableArchive({preferences,music,books,mal:{version:2,entries:[],links:[],anilistEntries,anilistLinks:[]}},date);
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
    expect(archiveEntryCounts(archive.entries.find(entry=>entry.kind==='mal')!)).toEqual({items:1});
  });
  it('round-trips deferred titles and shelf references without an installed extension',()=>{
    const archive=createPortableArchive({preferences,music,books,mal:{version:3,entries:[],links:[],anilistEntries:[],anilistLinks:[],deferredEntries:[{id:7,title:'Missing',progress:12,status:'active'}],deferredLinks:[],shelves:[{key:'deferred:7',names:['Shelf']}]}},date);
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
    expect(archiveEntryCounts(archive.entries.find(entry=>entry.kind==='mal')!)).toEqual({items:1});
  });
  it('round-trips an optional validated custom-cover section without changing older archives',()=>{
    // Minimal SOF/EOI structure exercises the archive header validator;
    // browser coverage below exercises decoding and actual raster encoding.
    const jpeg=Uint8Array.from([255,216,255,192,0,11,8,0,64,0,48,1,1,17,0,255,217]);
    expect(coverImageInfo(jpeg)).toEqual({type:'image/jpeg',width:48,height:64});
    const key=nativeCoverKey('9007199254740993','a'.repeat(64))!;
    const record={key,width:48,height:64,data:encodeCoverBytes(jpeg)};
    const covers={format:'tsugi-reader-covers' as const,version:1 as const,covers:[record]};
    const archive=createPortableArchive({preferences,music,books,manga,covers},date);
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
    expect(archiveEntryCounts(archive.entries.find(entry=>entry.kind==='covers')!)).toEqual({items:1});
    for(const rows of [[record,record],[{...record,key:'../private'}],[{...record,width:49}],[{...record,data:'PHN2Zz4='}],[{...record,private:'forbidden'}]])
      expect(()=>parseReaderCoverBackup(JSON.stringify({...covers,covers:rows}))).toThrow();
    expect(validCoverKey('native:9223372036854775808:'+'a'.repeat(64))).toBe(false);
  });
  it('supports an explicitly omitted Reader section',()=>{
    const archive=createPortableArchive({preferences,music,books},date);
    expect(archive.entries.map(entry=>entry.kind)).toEqual(['preferences','music','books']);
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
  });
  it('keeps the portable manifest version while accepting both old and Feed-aware preference sections',()=>{
    const legacy=make();
    const current=createPortableArchive({preferences:{format:'tsugi-preferences',version:2,settings:{...preferences.settings,
      feed:{version:1,sources:[{sourceId:'9007199254740993',mode:'latest'}]}}},music,books,manga},date);
    expect(legacy.version).toBe(1);expect(current.version).toBe(1);
    expect(parsePortableArchive(JSON.stringify(legacy))).toEqual(legacy);
    expect(parsePortableArchive(JSON.stringify(current))).toEqual(current);
    expect(JSON.parse(current.entries[0].payload).settings.feed.sources[0].sourceId).toBe('9007199254740993');
    expect(archiveEntryCounts(current.entries[0])).toEqual({items:8});
    const invalid=JSON.parse(current.entries[0].payload);invalid.settings.feed.sources[0].token='fixture-secret';
    expect(()=>parsePortableArchive(JSON.stringify({...current,entries:[rehash(current.entries[0],JSON.stringify(invalid)),...current.entries.slice(1)]}))).toThrow();
  });
  it('round-trips optional v2 collections without encoding profile identity or file links',()=>{
    const novels={format:'tsugi-light-novel-shelf' as const,version:1 as const,entries:[{
      id:'a'.repeat(32),title:'Fixture novel',edition:'Original novel',status:'reading' as const,volume:1,chapter:4,updatedAt:100,
    }]};
    const animeMusic={format:'tsugi-anime-music-saves' as const,version:1 as const,themes:[],starterCredits:[]};
    const amvs={format:'tsugi-amv-bookmarks' as const,version:1 as const,rows:[{id:'abcdefghijk',title:'Saved video',creator:'Artist',anime:'Anime'}]};
    const archive=createPortableArchive({preferences,music,books,novels,animeMusic,amvs},date);
    expect(archive.version).toBe(2);
    expect(parsePortableArchive(JSON.stringify(archive))).toEqual(archive);
    expect(archive.entries.slice(-3).map(archiveEntryCounts)).toEqual([{items:1},{items:0},{items:1}]);
    expect(make().version).toBe(1);
    expect(()=>parsePortableArchive(JSON.stringify({...archive,version:1}))).toThrow();
    const wrongIdentity=JSON.stringify({...amvs,profileId:1});
    expect(()=>parsePortableArchive(JSON.stringify({...archive,entries:[...archive.entries.slice(0,-1),rehash(archive.entries.at(-1)!,wrongIdentity)]}))).toThrow();
  });
  it('rejects tampering, malformed manifest, unknown sections and missing required sections',()=>{
    const archive=make(),first=archive.entries[0];
    for(const invalid of [{...archive,version:2},{...archive,token:'secret'},{...archive,createdAt:'2026-02-31T00:00:00.000Z'},
      {...archive,entries:[...archive.entries.slice(1)]},{...archive,entries:[first,first,...archive.entries.slice(2)]},
      {...archive,entries:[{...first,kind:'../preferences'},...archive.entries.slice(1)]},
      {...archive,entries:[{...first,payload:first.payload.replace('mocha','carbon')},...archive.entries.slice(1)]},
      {...archive,entries:[{...first,bytes:first.bytes+1},...archive.entries.slice(1)]}])
      expect(()=>parsePortableArchive(JSON.stringify(invalid))).toThrow();
    expect(()=>parsePortableArchive(' '.repeat(PORTABLE_ARCHIVE_LIMIT+1))).toThrow();
  });
  it('rejects unsafe nested content even if the digest is recomputed',()=>{
    const archive=make(),first=archive.entries[0];
    const forged=rehash(first,JSON.stringify({...preferences,token:'fixture-secret'}));
    expect(()=>parsePortableArchive(JSON.stringify({...archive,entries:[forged,...archive.entries.slice(1)]}))).toThrow();
  });
});
