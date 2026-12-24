import { describe, expect, it, vi } from 'vitest';
import { applyLightNovelShelfImport, exportLightNovelShelf, NOVEL_TRANSFER_LIMIT, reviewLightNovelShelfImport } from '../src/app/read/light-novel-transfer';
import { LIGHT_NOVEL_STORAGE, loadLightNovels, type LightNovel, type LightNovelFields } from '../src/app/read/light-novel-library';
import { readNovelSourceLinks, writeNovelSourceLink } from '../src/app/read/lnreader-links';

vi.mock('../src/app/read/lnreader-native',()=>({novelNative:vi.fn(()=>{throw Error('transfer must not use the bridge');})}));

const id = (n: number) => n.toString(16).padStart(32,'0');
const entry = (n: number, patch: Partial<LightNovelFields> = {}): LightNovel => ({
  id:id(n), title:`Novel ${n}`, edition:'English print', status:'reading', volume:2, chapter:19, bookId:null, updatedAt:n, ...patch,
});
function local(entries:LightNovel[] = []) {
  const map=new Map<string,string>([[LIGHT_NOVEL_STORAGE,JSON.stringify({version:1,entries})]]);
  const storage={getItem:(key:string)=>map.get(key)??null,setItem:vi.fn((key:string,value:string)=>{map.set(key,value);})};
  return {storage,map};
}
const LINK='tsugi-lnreader-shelf-links-v1';
const link = {
  sourceKey:'test/reader:fiction',novel:{name:'Same name',path:'/novels/raw-slug?signature=fiction-fixture'},
  chapter:'/chapters/raw-chapter?token=chapter-fixture',chapterName:'Chapter one',paragraph:29,
};

describe('portable Light Novel shelf JSON',()=>{
  it('round-trips exact metadata without source details, ebook IDs, or online chapter position',()=>{
    const catalogue={provider:'mangabaka' as const,id:84752};
    const original=local([
      entry(1,{title:'同じ題名',catalogue,edition:'日本語版',status:'on-hold',bookId:id(100)}),
      entry(2,{title:'Same name',edition:'Reader source · novels/raw-slug?signature=fiction-fixture · 2',bookId:id(101)}),
      entry(3,{title:'Same name',edition:'Hand-entered print · second edition',status:'completed',volume:null,chapter:0}),
      entry(4,{title:'Same name',edition:'Reader source · slug',status:'planned',volume:null,chapter:null}),
    ]);
    writeNovelSourceLink(id(2),link,original.storage);
    writeNovelSourceLink(id(3),link,original.storage);
    writeNovelSourceLink(id(4),{...link,novel:{...link.novel,path:'slug'}},original.storage);
    const sourceBefore=original.map.get(LINK),shelfBefore=original.map.get(LIGHT_NOVEL_STORAGE);
    original.storage.setItem.mockClear();
    const backup=exportLightNovelShelf(original.storage);
    expect(backup).toMatchObject({count:4,redacted:2});
    expect(backup.text).not.toMatch(/raw-slug|raw-chapter|fiction-fixture|chapter-fixture|sourceKey|bookId|paragraph|script|approval/);
    expect(original.map.get(LINK)).toBe(sourceBefore);
    expect(original.map.get(LIGHT_NOVEL_STORAGE)).toBe(shelfBefore);
    expect(original.storage.setItem).not.toHaveBeenCalled();
    const destination=local();
    const review=reviewLightNovelShelfImport(backup.text,destination.storage);
    expect(review.rows.map(row=>row.state)).toEqual(['add','add','add','add']);
    expect(destination.storage.setItem).not.toHaveBeenCalled();
    const restored=applyLightNovelShelfImport(review,destination.storage);
    expect(restored.ids).toEqual([id(1),id(2),id(3),id(4)]);
    expect(destination.storage.setItem).toHaveBeenCalledTimes(1);
    expect(destination.map.has(LINK)).toBe(false);
    expect(restored.snapshot.entries).toEqual([
      entry(1,{title:'同じ題名',catalogue,edition:'日本語版',status:'on-hold'}),
      entry(2,{title:'Same name',edition:`Edition ${id(2)}`}),
      entry(3,{title:'Same name',edition:'Hand-entered print · second edition',status:'completed',volume:null,chapter:0}),
      entry(4,{title:'Same name',edition:`Edition ${id(4)}`,status:'planned',volume:null,chapter:null}),
    ]);
    const repeat=reviewLightNovelShelfImport(backup.text,destination.storage);
    expect(repeat.rows.every(row=>row.state==='already-saved')).toBe(true);
    expect(applyLightNovelShelfImport(repeat,destination.storage).ids).toEqual([]);
    expect(destination.storage.setItem).toHaveBeenCalledTimes(1);
  });

  it('preserves local progress and linkage, reports collisions, and does not merge same titles',()=>{
    const provider = (number:number) => ({provider:'mangabaka' as const,id:number});
    const resident=local([
      entry(1,{title:'Resident',status:'completed',bookId:id(100)}),
      entry(2,{title:'Identical title',catalogue:provider(100),chapter:118}),
      entry(3,{title:'Same manual title',edition:'Edition A',volume:11,chapter:301}),
    ]);
    writeNovelSourceLink(id(2),link,resident.storage);
    writeNovelSourceLink(id(8),link,resident.storage);
    const shelfBefore=loadLightNovels(resident.storage),linksBefore=resident.map.get(LINK);
    const file=exportLightNovelShelf(local([
      entry(1,{title:'Different book'}),
      entry(5,{title:'Alternate provider title',catalogue:provider(100)}),
      entry(6,{title:'Identical title',catalogue:provider(800)}),
      entry(7,{title:'same manual title',edition:'edition a'}),
      entry(8,{title:'Orphaned source link'}),
      entry(9,{title:'Same manual title',edition:'Edition B'}),
    ]).storage).text;
    const preview=reviewLightNovelShelfImport(file,resident.storage);
    expect(preview.rows.map(row=>row.state)).toEqual(['conflict','already-saved','add','conflict','source-conflict','add']);
    expect(preview.added).toBe(2);
    expect(applyLightNovelShelfImport(preview,resident.storage).ids).toEqual([id(6),id(9)]);
    expect(loadLightNovels(resident.storage).entries.slice(0,3)).toEqual(shelfBefore.entries);
    expect(resident.map.get(LINK)).toBe(linksBefore);
    expect(readNovelSourceLinks(resident.storage).get(id(8))).toEqual(link);
  });

  it('rejects incompatible, oversized, malformed and structured private inputs before writing',()=>{
    const destination=local();
    const previous=destination.map.get(LIGHT_NOVEL_STORAGE);
    const backup=JSON.parse(exportLightNovelShelf(local([entry(1)]).storage).text);
    const candidate=backup.entries[0];
    for (const patch of [
      {bookId:id(99)}, {paragraph:1}, {download:['text']}, {account:{token:'fixture'}}, {edition:'C:\\Books\\Local.pdf'},
      {title:'file:///home/reader/Local.epub'}, {script:'throw new Error()'}, {catalogue:{provider:'mangabaka',id:10,url:'https://fixture.invalid'}},
      {volume:-1}, {chapter:1_000_001}, {status:'made-up'}, {id:'https://bad.invalid'},
    ]) expect(()=>reviewLightNovelShelfImport(JSON.stringify({...backup,entries:[{...candidate,...patch}]}),destination.storage)).toThrow();
    expect(()=>reviewLightNovelShelfImport(JSON.stringify({...backup,version:2}),destination.storage)).toThrow();
    expect(()=>reviewLightNovelShelfImport(JSON.stringify({...backup,untrusted:true}),destination.storage)).toThrow();
    expect(()=>reviewLightNovelShelfImport(JSON.stringify({...backup,entries:[candidate,candidate]}),destination.storage)).toThrow();
    expect(()=>reviewLightNovelShelfImport('あ'.repeat(NOVEL_TRANSFER_LIMIT/2),destination.storage)).toThrow('novel-transfer-size');
    expect(destination.storage.setItem).not.toHaveBeenCalled();
    expect(destination.map.get(LIGHT_NOVEL_STORAGE)).toBe(previous);
  });

  it('rejects stale reviews and a new source collision, and leaves the shelf intact on quota failure',()=>{
    const backup=exportLightNovelShelf(local([entry(1)]).storage).text;
    const {storage,map}=local([entry(2)]);
    let preview=reviewLightNovelShelfImport(backup,storage);
    const updated=JSON.stringify({version:1,entries:[entry(2,{chapter:150})]});
    map.set(LIGHT_NOVEL_STORAGE,updated);
    expect(()=>applyLightNovelShelfImport(preview,storage)).toThrow('novel-transfer-changed');
    preview=reviewLightNovelShelfImport(backup,storage);
    writeNovelSourceLink(id(1),link,storage);
    expect(()=>applyLightNovelShelfImport(preview,storage)).toThrow('novel-transfer-changed');
    expect(map.get(LIGHT_NOVEL_STORAGE)).toBe(updated);
    writeNovelSourceLink(id(1),null,storage);
    preview=reviewLightNovelShelfImport(backup,storage);
    const beforeLinks=map.get(LINK);
    storage.setItem.mockImplementationOnce(()=>{throw new DOMException('quota','QuotaExceededError');});
    expect(()=>applyLightNovelShelfImport(preview,storage)).toThrow();
    expect(map.get(LIGHT_NOVEL_STORAGE)).toBe(updated);
    expect(map.get(LINK)).toBe(beforeLinks);
  });
});
