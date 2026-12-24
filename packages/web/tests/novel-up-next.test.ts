import { describe, expect, it } from 'vitest';
import { exactNovelResume, findNovelResumeRoute, novelResumeFingerprint } from '../src/app/read/novel-resume';
import type { NovelSourceLink } from '../src/app/read/lnreader-links';
import type { NovelDownload } from '../src/app/read/novel-chapter-storage';

const source={sourceKey:'fixture:one',sourceOrigin:'https://fiction.example',digest:'1'.repeat(64),name:'Fixture source'};
const linked:NovelSourceLink={sourceKey:source.sourceKey,novel:{path:'/fiction/1',name:'Same title'},chapter:'/fiction/1/chapter-3',chapterName:'Chapter 3',paragraph:5};
const download:NovelDownload={id:'exact',source,novel:{...linked.novel},chapter:{path:linked.chapter!,name:'Chapter 3'},bytes:100,savedAt:150,paragraph:12};
function strict(path:unknown,origin:string){
  if(typeof path!=='string')return;
  const url=new URL(path,origin);
  return url.origin===origin?url.href:undefined;
}

describe('exact Light Novel resume',()=>{
  it('pins the source, edition and chapter without leaking their URLs in the intent',()=>{
    const row={id:'a'.repeat(32),title:'Title',edition:'Original',status:'reading' as const,volume:null,chapter:null,bookId:null,updatedAt:100};
    const key=novelResumeFingerprint(linked);
    expect(key).toMatch(/^[a-f0-9]{64}$/);
    expect(exactNovelResume(row,{...linked,paragraph:10},key)).toBe(true);
    expect(exactNovelResume(row,{...linked,chapter:'/fiction/1/chapter-4'},key)).toBe(false);
    expect(exactNovelResume({...row,status:'completed'},linked,key)).toBe(false);
  });
  it('uses only an exact cached chapter and leaves ambiguous removed-source copies unselected',()=>{
    const different={...download,id:'other',novel:{...download.novel,path:'/fiction/2'}};
    expect(findNovelResumeRoute(linked,[source],[different,download],strict)).toEqual({source,offline:download});
    expect(findNovelResumeRoute(linked,[],[different,download],strict)).toEqual({source:undefined,offline:download});
    const stale={...download,id:'stale',source:{...source,digest:'2'.repeat(64)}};
    expect(findNovelResumeRoute(linked,[source],[stale],strict)).toEqual({source,offline:undefined});
    expect(findNovelResumeRoute(linked,[],[stale,download],strict)).toEqual({source:undefined,offline:undefined});
    expect(findNovelResumeRoute({...linked,sourceKey:'unrelated'},[source],[download],strict)).toEqual({source:undefined,offline:undefined});
  });
});
