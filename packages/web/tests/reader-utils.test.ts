import { DEFAULT_READER_SHORTCUTS, assignReaderShortcut, normalizeReaderShortcuts, availableReaderShortcutKeys } from '../src/app/read/reader-shortcuts';
import { describe, expect, it, vi } from 'vitest';
import { chapterGroups, neighboringChapter, readerResumeChapter, readerWindow, cleanSynopsis, nextPageIndex, visibleReadingPage, readerKeyCommand, readerPageBoundary, initialReaderCoverage, readerClickCommand, readerGroupTurn, readerDisplayedPages, readerViewportColumns, type ReadingChapter } from '../src/app/read/reader-utils';
import { normalizeReaderPreferences, normalizeReaderScroll, portableReaderPreferences, readerArtworkFilter, parseTitleReaderPreferences, DEFAULT_READER_SCROLL, READER_DEFAULTS } from '../src/app/read/reader-preferences';
import { readFileSync } from 'node:fs';
import { mangaBakaTransferRows, exportMalMangaXml } from '../src/app/read/reader-transfer-format';
import { validateMalEntries, type MalEntry } from '../src/lib/mal-collection';
import { malLibraryTitles, catalogueLibraryTitles, importedSnapshot, removeCatalogueTitle, projectReaderLibrary, filterReaderLibrary, libraryWindow, reviewedImportedTrackerIds, exactTrackerSearchMatch } from '../src/app/read/library-items';
import { parseFernCsv, fetchAniListManga, mergeAniListEntries, validateAniListEntries } from '../src/lib/anilist-collection';
import { decode as decodeCatalogue } from '../src/lib/backup/mal-manga';
import { addDeferredDrafts, mergeDeferredEntries } from '../src/lib/backup/deferred-manga';
const chapter = (id: number, number: number, scanlator: string): ReadingChapter => ({ id, name: 'Chapter ' + number, chapterNumber: number, scanlator, isRead: false, lastPageRead: 0, pageCount: 10 });

describe('exact reader resume', () => {
  it('uses the recorded scanlation instead of arbitrary partial progress', () => {
    const other = { ...chapter(1, 7, 'Other'), lastPageRead: 6 };
    const exact = { ...chapter(2, 7, 'Original'), lastPageRead: 0 };
    expect(readerResumeChapter([other, exact], 2)).toBe(exact);
    expect(readerResumeChapter([other, exact], 999)).toBe(other);
  });

  it('advances to the next decimal chapter in the same scanlation and never rotates editions at the end', () => {
    const exact = { ...chapter(4, 7, 'Original'), isRead: true };
    const next = chapter(2, 7.5, 'Original');
    const ending = { ...next, isRead: true };
    const other = chapter(1, 7.5, 'Other');
    expect(readerResumeChapter([other, next, exact], 4)).toBe(next);
    expect(readerResumeChapter([other, ending, exact], 2)).toBe(ending);
    expect(readerResumeChapter([], 2)).toBeUndefined();
  });
});

describe('reader navigation', () => {
  it('groups versions without losing identifiers, sorts numeric chapters, prefers the same translator', () => {
    const chapters = [chapter(4, 2, 'A'), chapter(5, 2, 'B'), chapter(1, 1, 'B'), chapter(2, 1, 'A')];
    expect(chapterGroups(chapters).map((group) => group.map((item) => item.id))).toEqual([[1, 2], [4, 5]]);
    expect(neighboringChapter(chapters, chapters[2], 1)?.id).toBe(5);
    expect(neighboringChapter(chapters, chapters[0], 1)).toBeUndefined();
  });
  it('bounds prefetches at chapter boundaries and prioritizes visible pages', () => {
    expect(readerWindow(0, 2, 'scroll')).toEqual([0, 1]);
    expect(readerWindow(9, 10, 'scroll')).toEqual([9, 8, 7]);
    expect(readerWindow(4, 20, 'spread')).toEqual([4, 5, 6, 7, 3, 2]);
  });
  it('displays source markdown as safe readable text', () => {
    expect(cleanSynopsis('**Year:** 2018\n---\n[Title](https://example.test/a)')).toBe('Year: 2018\n\nTitle');
  });
});

describe('reader experience regression guards', () => {
  it('migrates existing reader preferences and rejects malformed values', () => {
    expect(normalizeReaderPreferences(null)).toEqual(READER_DEFAULTS);
    expect(normalizeReaderPreferences({ mode: 'spread', width: 999, gap: true, background: 'paper', autoNext: true })).toMatchObject({ mode: 'spread', width: 100, gap: true, background: 'paper', autoNext: true, resume: true });
    expect(normalizeReaderPreferences({ mode: 'broken', width: NaN, fit: 'bad' })).toMatchObject({ mode: 'scroll', width: 55, fit: 'width' });
  });
  it('clamps page turning and selects the nearest visible page even in gaps', () => {
    expect(nextPageIndex(0, 3, 'spread', -1)).toBe(0);
    expect(nextPageIndex(1, 3, 'spread', 1)).toBe(2);
    expect(nextPageIndex(3, 10, 'scroll', 1)).toBe(4);
    expect(visibleReadingPage([{ index: 4, top: 0, bottom: 100 }, { index: 5, top: 115, bottom: 500 }], 110)).toBe(5);
    expect(visibleReadingPage([{ index: 4, top: 0, bottom: 100 }, { index: 5, top: 115, bottom: 500 }], 50)).toBe(4);
  });
  it('keeps human-readable translation IDs throughout reader surfaces', () => {
    for (const path of ['page.tsx', 'chapter-reader.tsx', 'reader-settings.tsx', 'mal-manga-library.tsx', 'stories-page.tsx', 'stories-hub.tsx', 'story-preferences.tsx']) {
      const source = readFileSync(new URL('../src/app/read/' + path, import.meta.url), 'utf8');
      expect(source).not.toMatch(/\bt\x60|<Trans>/);
      expect(source).toContain('id=');
    }
    const malPanel = readFileSync(new URL('../src/components/shell/mal-collection-panel.tsx', import.meta.url), 'utf8');
    expect(malPanel).not.toMatch(/\bt\x60|<Trans>/);
    expect(malPanel).toContain('id=');
    const landing = readFileSync(new URL('../src/app/desktop-landing/page.tsx', import.meta.url), 'utf8');
    expect(landing).toContain("id: 'Read', message: 'Read'");
    const bridge = readFileSync(new URL('../src/lib/hosts/shell/reading.ts', import.meta.url), 'utf8');
    expect(bridge).not.toMatch(/\bt\x60/);
  });
});

import { mayLookUpCover, selectFallbackCover } from '../src/app/read/cover-fallback';

describe('missing library cover fallback', () => {
  const item = { mal_id: 42, type:'Manga', title: 'Original Story', titles: [{ title: 'Alternate Story' }], authors: [{ name: 'Doe, Jane' }], images: { jpg: { large_image_url: 'https://cdn.myanimelist.net/images/manga/1/2.jpg' } } };
  it('only permits enabled, saved, missing covers', () => {
    for (const enabled of [false, true]) for (const saved of [false, true]) for (const missing of [false, true])
      expect(mayLookUpCover(enabled, saved, missing)).toBe(enabled && saved && missing);
  });
  it('requires an exact unique title and matching known author', () => {
    const good = { data: [item] };
    expect(selectFallbackCover(good, 'Alternate Story', 'Jane Doe')).toBe(item.images.jpg.large_image_url);
    expect(selectFallbackCover(good, 'Original', 'Jane Doe')).toBeUndefined();
    expect(selectFallbackCover(good, 'Original Story', 'Someone Else')).toBeUndefined();
    expect(selectFallbackCover({ data: [item, { ...item, mal_id: 43 }] }, 'Original Story')).toBeUndefined();
    expect(selectFallbackCover({ data: [{ ...item, images: { jpg: { large_image_url: 'https://elsewhere.test/cover.jpg' } } }] }, 'Original Story')).toBeUndefined();
  });
});

import { batchTitles, deferredBatchDrafts, migrationPlan, migrationPagePatches } from '../src/app/read/collection-transfer-utils';

describe('collection transfer', () => {
  it('deduplicates normalized titles, preserves commas and accepts converted Mihon JSON', () => {
    expect(batchTitles('  Original Story\noriginal story\nAnother Story\n', 'titles')).toEqual(['Original Story', 'Another Story']);
    expect(batchTitles('title,status,chaptersRead\n"Story, Two",CURRENT,4\n"Story ""Quoted""",PLANNING,0', 'csv')).toEqual(['Story, Two', 'Story "Quoted"']);
    expect(batchTitles('{"backupManga":[{"title":"Original Story","lastChapterRead":42}]}', 'mihon')).toEqual(['Original Story']);
    expect(() => batchTitles('{"mangaLibrary":[]}', 'mihon')).toThrow();
    expect(() => batchTitles('"broken', 'csv')).toThrow();
  });
  it('copies only unambiguous positive flags and retains unmatched and unfinished progress', () => {
    const old = [{ ...chapter(1, 1, 'A'), isRead: true, isBookmarked: true }, { ...chapter(2, 2, 'A'), lastPageRead: 4 }, { ...chapter(3, 3, 'A'), isRead: true }, { ...chapter(4, 4, 'A'), isRead: true }];
    const next = [chapter(11, 1, 'B'), chapter(12, 2, 'B'), chapter(13, 3, 'B'), chapter(14, 3, 'C')];
    expect(migrationPlan(old, next)).toEqual({ matched: 2, read: [11], bookmarked: [11], partial: ['Chapter 2'], unmatched: ['Chapter 3', 'Chapter 4'], pages: [] });
    expect(migrationPlan(old, [{ ...next[0], isRead: true, isBookmarked: true }, ...next.slice(1)]).read).toEqual([]);
    expect(migrationPlan([{ ...old[0] }, { ...old[0], id: 22 }], [next[0]]).read).toEqual([]);
  });
});

describe('reviewed migration page positions', () => {
  const original = { ...chapter(1, 1, 'A'), lastPageRead: 4 };
  const replacement = chapter(11, 1, 'A');
  const snapshot = (row: ReadingChapter, lastReadAt = '0') => ({
    chapters: [{ ...row, identity: String(row.id).padStart(64, '0'), isBookmarked: !!row.isBookmarked, lastReadAt }],
  });
  it('requires a unique, same-label, equal-size unread match with no target progress', () => {
    const plan = migrationPlan([original], [replacement]);
    expect(plan.pages).toEqual([{ originalId: 1, targetId: 11, originalName: 'Chapter 1', targetName: 'Chapter 1', scanlator: 'A', page: 4, pageCount: 10 }]);
    for (const row of [{ ...replacement, scanlator: 'B' }, { ...replacement, scanlator: '' },
      { ...replacement, name: 'Other chapter' }, { ...replacement, pageCount: 0 },
      { ...replacement, pageCount: 11 }, { ...replacement, isRead: true }, { ...replacement, lastPageRead: 2 }])
      expect(migrationPlan([original], [row]).pages).toEqual([]);
    expect(migrationPlan([original], [replacement, { ...replacement, id: 12 }]).pages).toEqual([]);
    expect(migrationPlan([{ ...original, lastPageRead: 10 }], [replacement]).pages).toEqual([]);
  });
  it('builds only guarded additive native patches and refuses prior visits or stale snapshots', () => {
    const pages = migrationPlan([original], [replacement]).pages;
    expect(migrationPagePatches(pages, snapshot(original), snapshot(replacement))).toEqual([{
      identity: '11'.padStart(64, '0'), expectedRead: false, expectedBookmarked: false, expectedLastPage: 0,
      expectedPageCount: 10, expectedLastReadAt: '0', markRead: false, bookmark: false, page: 4,
    }]);
    expect(() => migrationPagePatches(pages, snapshot(original), snapshot(replacement, '1'))).toThrow();
    expect(() => migrationPagePatches(pages, snapshot({ ...original, lastPageRead: 5 }), snapshot(replacement))).toThrow();
    expect(() => migrationPagePatches(pages, snapshot(original), snapshot({ ...replacement, lastPageRead: 1 }))).toThrow();
    expect(() => migrationPagePatches([...pages, ...pages], snapshot(original), snapshot(replacement))).toThrow();
  });
});

describe('shared Tsugi desktop identity', () => {
  it('uses the shared rail in Music, Read and Vault and one brush outline family', () => {
    // Movies deliberately restores its established Sidebar; actual routing and
    // access to the other spaces are covered by movies-layout-browser.mjs.
    for (const path of ['app/music/page.tsx', 'app/read/page.tsx', 'app/vault/native-queue.tsx']) {
      const source = readFileSync(new URL('../src/' + path, import.meta.url), 'utf8');
      expect(source).toContain('<TsugiRail area=');
    }
    const brand = readFileSync(new URL('../src/components/tsugi-brand.tsx', import.meta.url), 'utf8');
    const icon = readFileSync(new URL('../src/components/tsugi-icons.tsx', import.meta.url), 'utf8');
    expect(brand).toContain('tsugi-brand-wordmark');
    expect(brand).toContain('<Trans>Tsugi</Trans>');
    expect(brand).not.toContain('<svg');
    expect(brand).toContain('markOnly?<TsugiPictorialMark/>');
    const mark = readFileSync(new URL('../src/assets/design/tsugi-pictorial-mark.svg', import.meta.url), 'utf8');
    expect(mark).toContain('viewBox="0 0 100 100"');
    expect(mark).toContain('fill="#FF6B5E"');
    expect(mark).toContain('fill="#0B0D12"');
    expect(mark).toContain('stroke="#F5E7CF"');
    expect(mark.match(/<path /g)).toHaveLength(2);
    expect(mark).not.toMatch(/<rect|<filter|<linearGradient|<text/);
    expect(icon).toContain('viewBox="0 0 24 24"');
  });
});


describe('Reader list interoperability',()=>{
  const entry:MalEntry={malId:146909,title:'SSS-Class Revival Hunter & Friends',status:'active',progress:12,total:120,score:8,format:'Manhwa',volumesRead:2,volumesTotal:0};
  const local=[{title:'SSS-Class Suicide Hunter',sourceId:'123',identity:'a'.repeat(64)},{title:'Unlinked manhwa',sourceId:'456',identity:'b'.repeat(64)}];
  it('exports MAL list metadata and every unlinked title without source identifiers or guessed progress',()=>{
    const rows=mangaBakaTransferRows(local,[entry],[{malId:146909,mangaId:1,sourceId:'123',identity:'a'.repeat(64)}]);
    expect(rows).toEqual([{title:entry.title,mal_id:146909,anilist_id:null,status:'Reading',chapters_read:12,volumes_read:2,score_out_of_10:8,rereads:null},{title:'Unlinked manhwa',mal_id:null,anilist_id:null,status:null,chapters_read:null,volumes_read:null,score_out_of_10:null,rereads:null}]);
    expect(Object.keys(rows[0])).toEqual(Object.keys(rows[1]));
    expect(JSON.stringify(rows)).not.toContain('a'.repeat(64));
  });
  it('does not deduplicate different source identities by title or trust a stale source assignment',()=>{
    expect(mangaBakaTransferRows(local,[entry],[{malId:146909,mangaId:1,sourceId:'999',identity:'a'.repeat(64)}])).toHaveLength(3);
    expect(mangaBakaTransferRows(local,[],[]).map(row=>row.title)).toEqual(local.map(row=>row.title));
  });
  it('exports AniList-only IDs, rereads and progress and joins only explicit cross-references',()=>{
    const ani={anilistId:42,malId:null,title:'AniList-only title',format:'MANGA' as const,status:'REPEATING' as const,progress:17,total:20,volumesRead:1,volumesTotal:3,score:87,repeat:2,lists:[]};
    const rows=mangaBakaTransferRows(local,[entry],[],[ani,{...ani,anilistId:43,malId:entry.malId}],[]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toMatchObject({mal_id:entry.malId,anilist_id:43,chapters_read:12,rereads:2});
    expect(rows[1]).toMatchObject({mal_id:null,anilist_id:42,chapters_read:17,score_out_of_10:8.7,rereads:2});
    expect(Object.keys(rows[0])).toEqual(Object.keys(rows[1]));
  });
  it('escapes XML values and exports only validated MAL snapshots',()=>{
    const xml=exportMalMangaXml([entry]);
    expect(xml).toContain('Hunter &amp; Friends');
    expect(xml).toContain('<manga_mangadb_id>146909</manga_mangadb_id>');
    expect(xml).toContain('<my_read_chapters>12</my_read_chapters>');
    expect(xml).toContain('<my_status>Reading</my_status>');
    expect(xml).not.toContain('<!DOCTYPE');
    expect(()=>exportMalMangaXml([])).toThrow();
    expect(()=>exportMalMangaXml([{...entry,malId:0}])).toThrow();
  });
});

describe('source-independent library projection', () => {
  const snapshot=(malId:number,title:string):MalEntry=>({malId,title,status:'active',progress:12,total:30,score:8,format:'Manga',volumesRead:2,volumesTotal:4});
  const native={id:3,title:'Same title',inLibrary:true,sourceId:'67890',readerIdentity:'a'.repeat(64)};
  it('keeps imports in the main and in-progress library without a source or native ID',()=>{
    const items=projectReaderLibrary([native],malLibraryTitles([snapshot(501,'Same title')],[]));
    expect(items).toHaveLength(2);
    expect(filterReaderLibrary(items,'reading','',0,'title')).toHaveLength(1);
    expect(filterReaderLibrary(items,'mal','',0,'title')[0].imported?.progress).toBe(12);
  });
  it('merges only the exact persisted binding, preserving metadata and native history',()=>{
    const link={malId:501,mangaId:3,sourceId:'67890',identity:native.readerIdentity};
    const items=projectReaderLibrary([native],malLibraryTitles([snapshot(501,'Catalogue title')],[link]));
    expect(items).toEqual([{kind:'native',key:'native:3',title:'Catalogue title',manga:native,imported:expect.objectContaining({progress:12,binding:link})}]);
    expect(projectReaderLibrary([{...native,readerIdentity:'b'.repeat(64)}],malLibraryTitles([snapshot(501,'Catalogue title')],[link]))).toHaveLength(2);
    expect(projectReaderLibrary([],malLibraryTitles([snapshot(501,'Catalogue title')],[link]))[0].kind).toBe('imported');
  });
  it('uses only reviewed import IDs for the exact local edition, never a similarly named result',()=>{
    const [entry]=malLibraryTitles([snapshot(501,'Same title')],[{malId:501,mangaId:3,sourceId:'67890',identity:native.readerIdentity}]);
    expect([...reviewedImportedTrackerIds(native,entry)]).toEqual([[1,'501']]);
    expect(reviewedImportedTrackerIds({...native,inLibrary:false},entry).size).toBe(0);
    expect(reviewedImportedTrackerIds({...native,sourceId:'67891'},entry).size).toBe(0);
    expect(reviewedImportedTrackerIds({...native,readerIdentity:'b'.repeat(64)},entry).size).toBe(0);
    expect(reviewedImportedTrackerIds(native,{...entry,binding:undefined}).size).toBe(0);
    const wrong={remoteId:'503',title:'Same title'};
    const correct={remoteId:'501',title:'Alternate title'};
    expect(exactTrackerSearchMatch([wrong,correct],'501')).toBe(correct);
    expect(exactTrackerSearchMatch([wrong],'501')).toBeUndefined();
    expect(exactTrackerSearchMatch([correct,{...correct}],'501')).toBeUndefined();
    expect(exactTrackerSearchMatch([correct],'0501')).toBeUndefined();
  });
  it('supports ten thousand manga records with bounded rendering and whole-library filtering',()=>{
    const entries=validateMalEntries(Array.from({length:10000},(_,i)=>snapshot(i+1,'Title '+String(i).padStart(5,'0'))),'manga');
    const items=projectReaderLibrary([],malLibraryTitles(entries,[]));
    expect(items).toHaveLength(10000);
    expect(libraryWindow(items,0,true).rows).toHaveLength(60);
    expect(libraryWindow(items,166,true).rows).toHaveLength(40);
    expect(filterReaderLibrary(items,'all','Title 09999',0,'title')).toHaveLength(1);
    expect(()=>validateMalEntries([...entries,snapshot(10001,'Too many')],'manga')).toThrow();
  });
});

describe('AniList reader import',()=>{
  const header='AniList ID,Title,Format,Status,Progress,Volumes,Repeats,Score,Notes,Start Date,Completed Date';
  const csv=header+'\r\n101,"A, ""quoted"" title",MANGA,REPEATING,12,2,3,87,"Private note",,\r\n102,Another manga,ONE_SHOT,PLANNING,0,,0,0,,,\r\n103,Novel,NOVEL,CURRENT,4,0,0,20,,,\r\n';
  it('imports Fern CSV identities independently of MAL and ignores notes and non-comics',()=>{
    const result=parseFernCsv('\uFEFF'+csv);
    expect(result.skipped).toBe(1);
    expect(result.entries).toHaveLength(2);
    expect(result.entries[0]).toMatchObject({anilistId:101,malId:null,title:'A, "quoted" title',status:'REPEATING',progress:12,volumesRead:2,repeat:3,score:87});
    expect(JSON.stringify(result)).not.toContain('Private note');
    expect(()=>parseFernCsv(header+'\n101,"broken')).toThrow();
    expect(()=>parseFernCsv(csv+'101,Duplicate,MANGA,CURRENT,1,0,0,0,,,\n')).toThrow();
  });
  it('keeps existing progress unless a replacement was explicitly selected',()=>{
    const {entries}=parseFernCsv(csv);
    const changed={...entries[0],progress:25};
    expect(mergeAniListEntries(entries,[changed])[0].progress).toBe(12);
    expect(mergeAniListEntries(entries,[changed],true)[0].progress).toBe(25);
    expect(()=>validateAniListEntries([{...changed,score:101}])).toThrow();
  });
  it('deduplicates explicit cross-catalogue IDs, but never names alone',()=>{
    const ani=parseFernCsv(csv).entries[0];
    const mal:MalEntry={malId:501,title:ani.title,status:'planned',progress:0,total:0,score:0,format:'Manga',volumesRead:0,volumesTotal:0};
    const base={version:2,entries:[mal],links:[],anilistEntries:[ani],anilistLinks:[]};
    expect(catalogueLibraryTitles(decodeCatalogue(JSON.stringify(base)))).toHaveLength(2);
    const combined=decodeCatalogue(JSON.stringify({...base,anilistEntries:[{...ani,malId:501}]}));
    const titles=catalogueLibraryTitles(combined);
    expect(titles).toHaveLength(1);
    expect(titles[0].anilist?.repeat).toBe(3);
    expect(filterReaderLibrary(projectReaderLibrary([],titles),'anilist','',0,'title')).toHaveLength(1);
    expect(filterReaderLibrary(projectReaderLibrary([],titles),'reading','',0,'title')).toHaveLength(1);
    expect(importedSnapshot(catalogueLibraryTitles(decodeCatalogue(JSON.stringify({...base,entries:[]})))[0]).score).toBe(8.7);
    expect(removeCatalogueTitle(combined,titles[0]).extra.anilistEntries).toEqual([]);
  });
  it('uses the public manga query, combines custom lists, and never needs a MAL identity',async()=>{
    const entry={status:'CURRENT',progress:7,progressVolumes:1,repeat:0,score:90,media:{id:123,idMal:null,type:'MANGA',format:'MANGA',chapters:30,volumes:4,isAdult:false,title:{romaji:'Example manga'},coverImage:{}}};
    const request=vi.fn(async()=>Response.json({data:{MediaListCollection:{hasNextChunk:false,lists:[{name:'Reading',isCustomList:false,entries:[entry]},{name:'Favorites',isCustomList:true,entries:[entry]}]}}}));
    vi.stubGlobal('fetch',request);
    try{
      const data=await fetchAniListManga('fixture',new AbortController().signal);
      expect(data.entries).toHaveLength(1);
      expect(data.entries[0]).toMatchObject({anilistId:123,malId:null,progress:7,total:30,lists:['Favorites'],score:90});
      expect(request).toHaveBeenCalledTimes(1);
    }finally{vi.unstubAllGlobals();}
  });
});

describe('source-independent batch and deferred backup titles',()=>{
  const base={version:3,entries:[],links:[],anilistEntries:[],anilistLinks:[],deferredEntries:[],deferredLinks:[],shelves:[]};
  it('parses explicit CSV progress and reports ignored columns without guessing a rating scale',()=>{
    const result=deferredBatchDrafts('title,status,chaptersRead,volumesRead,score_out_of_10,notes\n"Story, Two",CURRENT,12,2,8.5,private\nOther,PLANNING,0,0,,private','csv');
    expect(result.ignoredColumns).toBe(1);
    expect(result.drafts).toEqual([{title:'Story, Two',status:'active',progress:12,volumesRead:2,score:8.5},{title:'Other',status:'planned',progress:0,volumesRead:0}]);
    expect(()=>deferredBatchDrafts('title,status\nA,unknown','csv')).toThrow();
    expect(()=>deferredBatchDrafts('title,progress\nA,1\nA,2','csv')).toThrow();
  });
  it('accepts legacy binary read/unread CSV status without fabricating chapter counts',()=>{
    expect(deferredBatchDrafts('title,status\nRead title,read\nUnread title,unread','csv').drafts).toEqual([{title:'Read title',status:'completed'},{title:'Unread title',status:'planned'}]);
  });
  it('imports 10,000 independent titles and retains existing reviewed snapshots on reimport',()=>{
    const drafts=Array.from({length:10000},(_,i)=>({title:'Fixture '+i}));
    const initial=addDeferredDrafts([],drafts);
    expect(initial.entries).toHaveLength(10000);
    expect(addDeferredDrafts(initial.entries,drafts).added).toBe(0);
    const collection=decodeCatalogue(JSON.stringify({...base,deferredEntries:initial.entries}));
    expect(libraryWindow(projectReaderLibrary([],catalogueLibraryTitles(collection)),0,true).rows).toHaveLength(60);
    expect(collection.deferredLinks).toEqual([]);
  });
  it('keeps exact original chapter records and categories without source or tracker IDs being guessed',()=>{
    const backup={identity:'1'.repeat(64),sourceId:'123',title:'Missing work',categories:['Shelf'],chapters:[{identity:'2'.repeat(64),name:'Chapter 7',isRead:true,isBookmarked:true,lastPageRead:0,pageCount:20,lastReadAt:'123'}]};
    const collection=decodeCatalogue(JSON.stringify({...base,deferredEntries:[{id:7,title:backup.title,backup}],shelves:[{key:'deferred:7',names:['Shelf']}]}));
    const items=projectReaderLibrary([],catalogueLibraryTitles(collection));
    expect(filterReaderLibrary(items,'all','',1,'title','Shelf')).toHaveLength(1);
    expect(importedSnapshot(items[0].imported!).progress).toBeUndefined();
    expect(items[0].imported?.deferred?.backup).toEqual(backup);
    expect(mergeDeferredEntries(collection.deferredEntries,[{id:8,title:backup.title,backup}]).remap.get(8)).toBe(7);
    expect(()=>decodeCatalogue(JSON.stringify({...base,deferredEntries:[{id:7,title:backup.title,backup:{...backup,token:'private'}}]}))).toThrow();
  });
});

describe('manga reader keyboard commands', () => {
  const key = (key: string, extra: Partial<Parameters<typeof readerKeyCommand>[0]> = {}) => ({
    key, shiftKey: false, altKey: false, ctrlKey: false, metaKey: false, repeat: false,
    isComposing: false, defaultPrevented: false, ...extra,
  });
  it('switches chronological chapters in all modes without RTL reversal or held-key skipping', () => {
    for (const mode of ['scroll', 'single', 'spread'] as const) for (const rtl of [false, true]) {
      expect(readerKeyCommand(key('ArrowRight', {shiftKey: true}), mode, rtl)).toEqual({kind:'chapter', delta:1});
      expect(readerKeyCommand(key('ArrowLeft', {shiftKey: true}), mode, rtl)).toEqual({kind:'chapter', delta:-1});
      expect(readerKeyCommand(key('ArrowRight', {shiftKey: true, repeat: true}), mode, rtl)).toBeNull();
      expect(readerKeyCommand(key('ArrowRight'), mode, rtl)).toEqual({kind:'page', delta:rtl && mode !== 'scroll' ? -1 : 1});
    }
  });
  it('preserves scroll arrows and Space, and provides viewport, page and zoom shortcuts', () => {
    expect(readerKeyCommand(key('ArrowUp'), 'scroll', false)).toEqual({kind:'scroll',delta:-1});
    expect(readerKeyCommand(key(' ', {shiftKey:true}), 'scroll', false)).toEqual({kind:'scroll',delta:-1});
    expect(readerKeyCommand(key('PageDown'), 'scroll', false)).toEqual({kind:'viewport',delta:1});
    expect(readerKeyCommand(key('PageUp'), 'spread', true)).toEqual({kind:'page',delta:-1});
    expect(readerKeyCommand(key('Home'), 'single', true)).toEqual({kind:'first'});
    expect(readerKeyCommand(key('End'), 'scroll', false)).toEqual({kind:'last'});
    expect(readerKeyCommand(key('+',{shiftKey:true}), 'scroll', false)).toEqual({kind:'zoom',delta:1});
    expect(readerKeyCommand(key('0'), 'scroll', false)).toEqual({kind:'reset-zoom'});
    expect(readerKeyCommand(key('c'), 'scroll', false)).toEqual({kind:'chapters'});
  });
  it('does not capture OS shortcuts, composition, prevented events or held toggles', () => {
    for (const extra of [{altKey:true},{ctrlKey:true},{metaKey:true},{isComposing:true},{defaultPrevented:true}])
      expect(readerKeyCommand(key('ArrowRight',{shiftKey:true,...extra}), 'scroll', false)).toBeNull();
    expect(readerKeyCommand(key('F',{repeat:true}), 'scroll', false)).toBeNull();
    expect(readerKeyCommand(key('ArrowDown'), 'single', false)).toBeNull();
    expect(readerKeyCommand(key('ArrowUp',{shiftKey:true}), 'scroll', false)).toBeNull();
  });
});

describe('keyboard scroll distance', () => {
  it('defaults to the original 160 pixels and bounds increments', () => {
    for (const value of [null, undefined, '320', NaN, Infinity, {}])
      expect(normalizeReaderScroll(value)).toBe(DEFAULT_READER_SCROLL);
    expect(normalizeReaderScroll(0)).toBe(40);
    expect(normalizeReaderScroll(181)).toBe(200);
    expect(normalizeReaderScroll(900)).toBe(480);
  });
});


describe('custom manga keyboard bindings',()=>{
  const key=(key:string,extra:Partial<Parameters<typeof readerKeyCommand>[0]>={})=>({key,shiftKey:false,altKey:false,ctrlKey:false,metaKey:false,repeat:false,isComposing:false,defaultPrevented:false,...extra});
  it('validates all actions, rejects duplicates, Escape and OS modifier shortcuts',()=>{
    const defaults={...DEFAULT_READER_SHORTCUTS};
    expect(assignReaderShortcut(defaults,'nextChapter','ArrowLeft')).toBeNull();
    expect(availableReaderShortcutKeys(defaults,'nextChapter')).not.toContain('ArrowLeft');
    expect(availableReaderShortcutKeys(defaults,'nextChapter')).toContain('Shift+ArrowRight');
    expect(availableReaderShortcutKeys(defaults,'nextChapter')).toContain('N');
    expect(assignReaderShortcut(defaults,'nextChapter','Escape')).toBeNull();
    expect(assignReaderShortcut(defaults,'nextChapter','Ctrl+K')).toBeNull();
    expect(normalizeReaderShortcuts({...defaults,nextChapter:'ArrowLeft'})).toEqual(defaults);
    expect(normalizeReaderShortcuts({nextChapter:'N'})).toEqual(defaults);
  });
  it('routes a custom chapter binding independently of RTL and disables the old binding',()=>{
    const bindings=assignReaderShortcut({...DEFAULT_READER_SHORTCUTS},'nextChapter','N')!;
    expect(normalizeReaderShortcuts(bindings)).toEqual(bindings);
    expect(readerKeyCommand(key('n'),'spread',true,bindings)).toEqual({kind:'chapter',delta:1});
    expect(readerKeyCommand(key('n',{repeat:true}),'scroll',false,bindings)).toBeNull();
    expect(readerKeyCommand(key('ArrowRight',{shiftKey:true}),'spread',true,bindings)).toBeNull();
    expect(readerKeyCommand(key('ArrowRight'),'spread',true,bindings)).toEqual({kind:'page',delta:-1});
    expect(readerKeyCommand(key('n',{ctrlKey:true}),'scroll',false,bindings)).toBeNull();
  });
});


describe('reader chapter boundaries',()=>{
  it('recognizes the last two-page spread without an extra one-page turn',()=>{
    expect(readerPageBoundary(2,4,'spread',1)).toBe(true);
    expect(readerPageBoundary(2,5,'spread',1)).toBe(false);
    expect(readerPageBoundary(0,4,'spread',-1)).toBe(true);
    expect(readerPageBoundary(2,4,'single',1)).toBe(false);
    expect(readerPageBoundary(3,4,'scroll',1)).toBe(true);
    expect(readerPageBoundary(0,1,'single',1)).toBe(true);
  });
  it('does not assume pages after the saved resume offset were observed',()=>{
    expect([...initialReaderCoverage(2,4)]).toEqual([0,1]);
    expect(initialReaderCoverage(0,4).size).toBe(0);
    expect(initialReaderCoverage(-5,4).size).toBe(0);
  });
});

describe('manga display controls', () => {
  it('keeps old defaults and portable exports stable while validating local upgrades', () => {
    const values = normalizeReaderPreferences({ ...READER_DEFAULTS, verticalPages: true, coverFirst: true, clickZones: true,
      gapSize: 400, rotation: 90, brightness: 30, contrast: 135, grayscale: true, invert: true });
    expect(values).toMatchObject({ verticalPages: true, coverFirst: true, clickZones: true, gapSize: 48, rotation: 90, brightness: 50, contrast: 135, grayscale: true, invert: true });
    expect(portableReaderPreferences(values)).toEqual(READER_DEFAULTS);
    expect(normalizeReaderPreferences({ rotation: '90', verticalPages: 'true', invert: 1, grayscale: null, brightness: NaN, contrast: 100, gapSize: 12 })).toEqual(READER_DEFAULTS);
    expect(readerArtworkFilter(values)).toBe('grayscale(1) invert(1) brightness(50%) contrast(135%)');
    expect(readerArtworkFilter(READER_DEFAULTS)).toBeUndefined();
    const identity = '2'.repeat(64);
    for (const settings of [READER_DEFAULTS, values]) {
      expect(parseTitleReaderPreferences(JSON.stringify({version: 1, titles: [{identity, preferences: settings}]}))).toEqual([{identity, preferences: settings}]);
    }
    expect(() => parseTitleReaderPreferences(JSON.stringify({version: 1, titles: [{identity, preferences: {...values, rotation: 45}}]}))).toThrow();
  });
  it('keeps cover pairing deterministic, including jumps, resume and even-page endings', () => {
    expect(readerDisplayedPages(0, 6, 'spread', true)).toEqual([0]);
    expect(readerDisplayedPages(2, 6, 'spread', true)).toEqual([1, 2]);
    expect(readerDisplayedPages(5, 6, 'spread', true)).toEqual([5]);
    expect([0, 1, 2, 3, 4].map(page => readerGroupTurn(page, 6, 1, true, 2))).toEqual([1, 3, 3, 5, 5]);
    expect([0, 1, 2, 3, 4, 5].map(page => readerGroupTurn(page, 6, -1, true, 2))).toEqual([0, 0, 0, 1, 1, 3]);
    expect(readerPageBoundary(2, 3, 'spread', 1, true)).toBe(true);
    expect(readerPageBoundary(0, 2, 'spread', 1, true)).toBe(false);
    expect(readerDisplayedPages(0, 2, 'spread')).toEqual([0, 1]);
  });
  it('groups three-up deterministically and scales automatic columns at window breakpoints', () => {
    expect([390,719,720,1199,1200,2200].map(readerViewportColumns)).toEqual([1,1,2,2,3,3]);
    expect(readerDisplayedPages(0,9,'spread',false,3,true)).toEqual([0,1,2]);
    expect(readerDisplayedPages(2,9,'spread',false,3,true)).toEqual([0,1,2]);
    expect(readerDisplayedPages(2,9,'spread',true,3,true)).toEqual([1,2,3]);
    expect(readerDisplayedPages(8,9,'spread',true,3,true)).toEqual([7,8]);
    expect(readerDisplayedPages(2,9,'spread',true,1,true)).toEqual([2]);
    expect(readerPageBoundary(2,9,'spread',-1,false,3,true)).toBe(true);
    expect(readerPageBoundary(7,9,'spread',1,true,3,true)).toBe(true);
    expect(readerGroupTurn(3,9,-1,true,3)).toBe(0);
    expect(readerGroupTurn(2,9,1,false,3)).toBe(3);
  });
  it('turns vertically without changing existing horizontal or scroll key preferences', () => {
    for (const [key, delta] of [['ArrowUp', -1], ['ArrowDown', 1]] as const) {
      expect(readerKeyCommand({key}, 'single', true, undefined, true)).toEqual({kind:'page', delta});
      expect(readerKeyCommand({key}, 'single', true)).toBeNull();
      expect(readerKeyCommand({key}, 'scroll', true, undefined, true)).toEqual({kind:'scroll', delta});
    }
    expect(readerKeyCommand({key:'ArrowRight'}, 'single', true)).toEqual({kind:'page', delta:-1});
    expect(readerKeyCommand({key:'ArrowRight'}, 'single', true, undefined, true)).toEqual({kind:'page', delta:1});
    expect([.05, .3, .5, .7, .95, NaN].map(point=>readerClickCommand(point,false))).toEqual([-1, null, null, null, 1, null]);
    expect([.05, .95].map(point=>readerClickCommand(point,true))).toEqual([1, -1]);
  });
});
