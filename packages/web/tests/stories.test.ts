import { describe, expect, it } from 'vitest';
import { parseStoryCatalogue, parseStoryPage, filterStoryRows, MAX_STORY_PAGES, storySearchQuery, storyVideoId, parseStoryHistory, readStoriesEnabled, writeStoriesEnabled, saveStoryCheckpoint, removeStoryHistory, StoryCatalogue, STORIES_ENABLED_KEY, STORIES_HISTORY_KEY, STORIES_LIBRARY_KEY, parseStoryLibrary, setStorySaved } from '../src/app/read/story-state';
import { matchingStoryUploads, otherStoryQuery } from '../src/app/read/story-parts';

const row = { id: 'abcdefghijk', title: 'A story', creator: 'Creator', duration: 7200 };
function store() {
  const data = new Map<string,string>();
  return { getItem: (key: string) => data.get(key) ?? null, setItem: (key: string, value: string) => { data.set(key, value); } };
}
describe('opt-in long-form stories state', () => {
  it('requires exact opt-in and projects only bounded public metadata', () => {
    const storage = store();
    expect(readStoriesEnabled(storage)).toBe(false);
    storage.setItem(STORIES_ENABLED_KEY, '{"enabled":true}');
    expect(readStoriesEnabled(storage)).toBe(false);
    writeStoriesEnabled(storage, true);
    expect(readStoriesEnabled(storage)).toBe(true);
    expect(parseStoryCatalogue([{ ...row, url: 'ignored' }])).toEqual([row]);
    for (const duration of [3599, 50401, NaN, 3600.5]) expect(() => parseStoryCatalogue([{...row, duration}])).toThrow();
    expect(() => parseStoryCatalogue([row,row])).toThrow();
    expect(() => parseStoryCatalogue(Array(101).fill(row))).toThrow();
    expect(() => parseStoryCatalogue([{...row,id:'https://example.org'}])).toThrow();
  });
  it('never fetches while disabled and ignores replaced or cancelled results', async () => {
    const calls: { signal: AbortSignal; resolve: (value: unknown) => void }[] = [];
    const catalogue = new StoryCatalogue((_category, signal) => new Promise(resolve => calls.push({signal,resolve})));
    expect(await catalogue.refresh('reincarnation')).toBe(false);
    expect(calls).toHaveLength(0);
    catalogue.setEnabled(true);
    expect(calls).toHaveLength(0);
    const first = catalogue.refresh('reincarnation');
    const second = catalogue.refresh('stone-age');
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].resolve([row]);
    expect(await first).toBe(false);
    calls[1].resolve([row]);
    expect(await second).toBe(true);
    expect(catalogue.getSnapshot().rows).toEqual([row]);
    const third = catalogue.refresh('stone-age');
    catalogue.setEnabled(false);
    expect(calls[2].signal.aborted).toBe(true);
    calls[2].resolve([row]);
    expect(await third).toBe(false);
    expect(catalogue.getSnapshot().rows).toEqual([]);
  });
  it('submits exact title requests and imports only the expected video, cancelling stale results', async () => {
    const calls: { target: string; signal: AbortSignal; resolve(value: unknown): void }[] = [];
    const catalogue = new StoryCatalogue((target,signal)=>new Promise(resolve=>calls.push({target,signal,resolve})));
    expect(await catalogue.search('Emperor Chapter 37')).toBe(false);
    expect(await catalogue.importVideo(row.id)).toBe(false);
    expect(calls).toHaveLength(0);
    catalogue.setEnabled(true);
    const first = catalogue.search('  Emperor Chapter 37  ');
    expect(calls[0].target).toBe('search:Emperor Chapter 37');
    const imported = catalogue.importVideo(row.id);
    expect(calls[0].signal.aborted).toBe(true);
    expect(calls[1].target).toBe('import:'+row.id);
    calls[0].resolve([row]);expect(await first).toBe(false);
    calls[1].resolve([{...row,id:'abcdefghijl'}]);expect(await imported).toBe(false);
    expect(catalogue.getSnapshot().status).toBe('error');
    const retry = catalogue.importVideo(row.id);calls[2].resolve([row]);
    expect(await retry).toBe(true);expect(catalogue.getSnapshot().rows).toEqual([row]);
    const stale = catalogue.importVideo(row.id);catalogue.setEnabled(false);
    calls[3].resolve([row]);expect(await stale).toBe(false);expect(catalogue.getSnapshot().rows).toEqual([]);
  });
  it('normalizes a single YouTube URL without retaining arbitrary addresses or query parameters', () => {
    for(const url of [
      'https://www.youtube.com/watch?v=abcdefghijk&t=42&list=playlist',
      'https://youtu.be/abcdefghijk?si=tracking',
      'https://m.youtube.com/watch?v=abcdefghijk',
      'https://www.youtube.com/live/abcdefghijk',
    ]) expect(storyVideoId(url)).toBe(row.id);
    for(const url of ['http://youtu.be/abcdefghijk','https://youtube.com.evil.test/watch?v=abcdefghijk',
      'https://www.youtube.com@evil.test/watch?v=abcdefghijk','https://www.youtube.com:444/watch?v=abcdefghijk',
      'https://youtube.com/watch?v=abcdefghijk&v=abcdefghijl','https://www.youtube.com/playlist?list=abcdefghijk',
      'https://youtu.be/abcdefghijk/extra','file:///abcdefghijk','abcdefghijk']) expect(storyVideoId(url)).toBeNull();
    expect(storySearchQuery('  Chapter 37  ')).toBe('Chapter 37');
    for(const value of ['', '   ', 'x'.repeat(241), 'bad\nquery']) expect(storySearchQuery(value)).toBeNull();
  });
  it('preserves history when disabled and accepts only the current measured identity', () => {
    const storage = store();
    writeStoriesEnabled(storage, true);
    const measured = { id: row.id, positionMs: 2000, durationMs: 7200000, updatedAt: 10 };
    expect(saveStoryCheckpoint(storage,row,measured)[0].positionMs).toBe(2000);
    expect(saveStoryCheckpoint(storage,row,{...measured,positionMs:999,updatedAt:9})[0].positionMs).toBe(2000);
    expect(saveStoryCheckpoint(storage,row,{...measured,positionMs:1000,updatedAt:11})[0].positionMs).toBe(1000);
    expect(saveStoryCheckpoint(storage,row,{...measured,id:'abcdefghijl',updatedAt:12})[0].positionMs).toBe(1000);
    writeStoriesEnabled(storage,false);
    expect(saveStoryCheckpoint(storage,row,{...measured,updatedAt:12})[0].positionMs).toBe(1000);
    expect(parseStoryHistory(storage.getItem(STORIES_HISTORY_KEY))).toHaveLength(1);
  });
});

describe('explicit story library', () => {
  it('removes a single history checkpoint without touching saved stories or corrupted history',()=>{
    const storage=store();writeStoriesEnabled(storage,true);
    const other={...row,id:'abcdefghijl'};
    for(const item of [row,other]){
      setStorySaved(storage,item,true);
      saveStoryCheckpoint(storage,item,{id:item.id,positionMs:2000,durationMs:7200000,updatedAt:10});
    }
    const saved=storage.getItem(STORIES_LIBRARY_KEY);
    expect(removeStoryHistory(storage,row.id).map(item=>item.id)).toEqual([other.id]);
    expect(storage.getItem(STORIES_LIBRARY_KEY)).toBe(saved);
    expect(removeStoryHistory(storage,row.id)).toHaveLength(1);
    expect(()=>removeStoryHistory(storage,'invalid id')).toThrow();
    writeStoriesEnabled(storage,false);
    expect(removeStoryHistory(storage,other.id)).toHaveLength(1);
    writeStoriesEnabled(storage,true);storage.setItem(STORIES_HISTORY_KEY,'invalid');
    expect(()=>removeStoryHistory(storage,other.id)).toThrow();
    expect(storage.getItem(STORIES_HISTORY_KEY)).toBe('invalid');
  });
  it('stores exact public metadata separately from playback history and survives opt-out', () => {
    const storage = store();
    expect(setStorySaved(storage,row,true)).toEqual([]);
    expect(storage.getItem(STORIES_LIBRARY_KEY)).toBeNull();
    writeStoriesEnabled(storage,true);
    const item = {...row, privateUrl:'not saved'};
    expect(setStorySaved(storage,item,true)).toEqual([row]);
    expect(setStorySaved(storage,row,true)).toEqual([row]);
    expect(storage.getItem(STORIES_HISTORY_KEY)).toBeNull();
    const other = {...row,id:'abcdefghijl',duration:36000};
    expect(setStorySaved(storage,other,true)).toEqual([other,row]);
    expect(setStorySaved(storage,row,false)).toEqual([other]);
    const before = storage.getItem(STORIES_LIBRARY_KEY);
    writeStoriesEnabled(storage,false);
    expect(setStorySaved(storage,other,false)).toEqual([other]);
    expect(storage.getItem(STORIES_LIBRARY_KEY)).toBe(before);
    writeStoriesEnabled(storage,true);
    expect(parseStoryLibrary(storage.getItem(STORIES_LIBRARY_KEY))).toEqual([other]);
  });
  it('rejects malformed, duplicated, oversized and out-of-range data without replacing existing rows', () => {
    const storage = store();
    writeStoriesEnabled(storage,true);
    const old = JSON.stringify({version:1,rows:[row]});
    storage.setItem(STORIES_LIBRARY_KEY,old);
    for(const duration of [3599,50401,NaN]) {
      expect(()=>setStorySaved(storage,{...row,duration},true)).toThrow();
      expect(storage.getItem(STORIES_LIBRARY_KEY)).toBe(old);
    }
    for(const invalid of ['invalid',JSON.stringify({version:1,rows:[row,row]}),JSON.stringify({version:1,rows:[{...row,duration:3599}]}),'x'.repeat(512*1024+1)]) {
      storage.setItem(STORIES_LIBRARY_KEY,invalid);
      expect(()=>setStorySaved(storage,row,true)).toThrow();
      expect(storage.getItem(STORIES_LIBRARY_KEY)).toBe(invalid);
    }
    const many = Array.from({length:256},(_,i)=>({...row,id:'v'+String(i).padStart(10,'0')}));
    const full = JSON.stringify({version:1,rows:many});
    storage.setItem(STORIES_LIBRARY_KEY,full);
    expect(()=>setStorySaved(storage,row,true)).toThrow();
    expect(storage.getItem(STORIES_LIBRARY_KEY)).toBe(full);
    expect(setStorySaved(storage,many[0],false)).toHaveLength(255);
  });
});

describe('story catalogue pagination and filters',()=>{
  const long={...row,id:'paged000001',title:'Deep kingdom story',creator:'Other Creator',duration:25200};
  const page=(rows:unknown[],number:number,hasMore:boolean,scanned=100)=>({rows,page:number,hasMore,scanned});
  it('scans additional pages even if the first batch has no qualifying videos, deduplicates and preserves order',async()=>{
    const calls:string[]=[];
    const c=new StoryCatalogue(async(target)=>{calls.push(target);
      if(target==='search:Emperor')return page([],1,true);
      if(target==='page:2:search:Emperor')return page([row,long],2,true);
      return page([long,{...row,id:'paged000002'}],3,false,2);
    });
    c.setEnabled(true);
    expect(await c.search('Emperor')).toBe(true);
    expect(c.getSnapshot()).toMatchObject({rows:[],page:1,scanned:100,hasMore:true});
    expect(await c.loadMore()).toBe(true);
    expect(await c.loadMore()).toBe(true);
    expect(calls).toEqual(['search:Emperor','page:2:search:Emperor','page:3:search:Emperor']);
    expect(c.getSnapshot()).toMatchObject({request:'search:Emperor',page:3,scanned:202,hasMore:false,rows:[row,long,{...row,id:'paged000002'}]});
    expect(await c.loadMore()).toBe(false);
  });
  it('retains existing rows and retry position when a later page fails or is cancelled',async()=>{
    const calls:{target:string;signal:AbortSignal;resolve(value:unknown):void;reject():void}[]=[];
    const c=new StoryCatalogue((target,signal)=>new Promise((resolve,reject)=>calls.push({target,signal,resolve,reject})));
    c.setEnabled(true);
    const first=c.refresh('all-stories');calls[0].resolve(page([row],1,true));await first;
    const second=c.loadMore();expect(c.getSnapshot()).toMatchObject({rows:[row],loadingMore:true,page:1});calls[1].reject();expect(await second).toBe(false);
    expect(c.getSnapshot()).toMatchObject({rows:[row],status:'error',page:1,hasMore:true,loadingMore:false});
    const retry=c.loadMore();expect(calls[2].target).toBe('page:2:all-stories');
    c.cancel();expect(calls[2].signal.aborted).toBe(true);calls[2].resolve(page([long],2,true));expect(await retry).toBe(false);
    expect(c.getSnapshot()).toMatchObject({rows:[row],status:'ready',page:1,hasMore:true});
    const more=c.loadMore();const changed=c.search('New title');expect(calls[3].signal.aborted).toBe(true);calls[3].resolve(page([long],2,false));await more;
    calls[4].resolve(page([long],1,false));await changed;
    expect(c.getSnapshot()).toMatchObject({rows:[long],request:'search:New title',page:1,hasMore:false});
  });
  it('bounds envelopes and preserves strict metadata admission',()=>{
    for(const bad of [page([row],2,true),page([row],1,true,0),page([row],1,true,101),page([{...row,duration:3599}],1,true),page([row,row],1,true),{...page([],1,true),hasMore:1}])expect(()=>parseStoryPage(bad,1)).toThrow();
    expect(()=>parseStoryPage(page([],MAX_STORY_PAGES,true),MAX_STORY_PAGES)).toThrow();
    expect(()=>parseStoryPage([row],2)).toThrow();
  });
  it('filters all loaded pages by title, creator and exact duration boundaries and supports new sort directions',()=>{
    const middle={...row,id:'paged000002',title:'A fantasy',creator:'Alpha',duration:10800};
    const six={...row,id:'paged000003',title:'Z fantasy',creator:'Zeta',duration:21600};
    const items=[long,row,six,middle];
    expect(filterStoryRows(items,'', 'short','source')).toEqual([row]);
    expect(filterStoryRows(items,'','medium','source')).toEqual([middle]);
    expect(filterStoryRows(items,'','long','shortest')).toEqual([six,long]);
    expect(filterStoryRows(items,'kingdom Other','all','source')).toEqual([long]);
    expect(filterStoryRows(items,'fantasy','all','creator')).toEqual([middle,six]);
    expect(items).toEqual([long,row,six,middle]);
  });
});

describe('long story parts',()=>{
  const channelId='UCq0dmizYYTl_QcBuHTPOLMQ';
  const title='Illustrated Sky Islands and the Missing Hourglass';
  const anchor={...row,title,channelId,duration:49_926};
  it('finds exact same-channel unnumbered titles without confusing other channels or titles',()=>{
    const same={...anchor,id:'abcdefghijl',title:title.toUpperCase(),duration:4852};
    const twopart={...anchor,id:'abcdefghijm',title:title+' [Parts 2–3]',duration:5100};
    const explicit={...anchor,id:'abcdefghijn',title:'Part 1: '+title,duration:4700};
    const lookalike={...anchor,id:'abcdefghijo',channelId:'UC'+'i'.repeat(22)};
    const missingIdentity={...anchor,id:'abcdefghijp',channelId:undefined};
    const different={...anchor,id:'abcdefghijq',title:title+' trailer'};
    expect(otherStoryQuery(anchor)).toBe(title);
    expect(matchingStoryUploads(anchor,[same,lookalike,different,missingIdentity,same]).map(x=>[x.story.id,x.part]))
      .toEqual([[anchor.id,null],[same.id,null]]);
    expect(matchingStoryUploads(anchor,[twopart,explicit]).map(x=>[x.story.id,x.part,x.lastPart]))
      .toEqual([[explicit.id,1,1],[twopart.id,2,3],[anchor.id,null,null]]);
    expect(matchingStoryUploads(missingIdentity,[same])).toEqual([]);
  });
  it('accepts 14 hours across browse, saved stories and checkpoints; keeps transient chapters off disk',()=>{
    const chapters=[{title:'Beginning',startMs:0},{title:'Later',startMs:3_600_000},{title:'Past end',startMs:50_400_000}];
    const [item]=parseStoryCatalogue([{...anchor,duration:50_400,chapters}]);
    expect(item.chapters).toEqual(chapters.slice(0,2));
    const storage=store();writeStoriesEnabled(storage,true);
    expect(setStorySaved(storage,item,true)[0]).toEqual({...anchor,duration:50_400});
    expect(saveStoryCheckpoint(storage,item,{id:item.id,positionMs:50_200_000,durationMs:50_400_000,updatedAt:10})[0].positionMs).toBe(50_200_000);
    expect(()=>parseStoryCatalogue([{...anchor,duration:50_401}])).toThrow();
  });
});
