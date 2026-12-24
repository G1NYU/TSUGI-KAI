import { describe,expect,it } from 'vitest';
import { NOVEL_READER_DEFAULTS } from '../src/app/read/novel-reader-preferences';
import {
  novelEditionAppearance,readNovelEditionPreferences,saveNovelEditionAppearance,
} from '../src/app/read/novel-edition-preferences';

const first='a'.repeat(64), second='b'.repeat(64);
const defaults={...NOVEL_READER_DEFAULTS};
function memory(initial?:string){
  let value=initial??null;
  return {getItem:()=>value,setItem:(_key:string,next:string)=>{value=next;}};
}

describe('Light Novel appearance by verified edition',()=>{
  it('only writes fields different from the defaults; same-title editions stay separate',()=>{
    const storage=memory();
    saveNovelEditionAppearance(storage,first,defaults,{...defaults,fontSize:27,showProgress:true});
    saveNovelEditionAppearance(storage,second,defaults,{...defaults,paper:'mist'});
    const rows=readNovelEditionPreferences(storage);
    expect(rows.get(first)).toEqual({fontSize:27,showProgress:true});
    expect(rows.get(second)).toEqual({paper:'mist'});
    const newDefaults={...defaults,fontSize:22,letterSpacing:0.03};
    expect(novelEditionAppearance(newDefaults,rows,first)).toEqual({...newDefaults,fontSize:27,showProgress:true});
    expect(novelEditionAppearance(newDefaults,rows,second)).toEqual({...newDefaults,paper:'mist'});
  });
  it('can reset one edition without changing another or global preferences',()=>{
    const storage=memory();
    saveNovelEditionAppearance(storage,first,defaults,{...defaults,font:'serif'});
    saveNovelEditionAppearance(storage,second,defaults,{...defaults,font:'sans'});
    const rows=saveNovelEditionAppearance(storage,first,defaults);
    expect(novelEditionAppearance(defaults,rows,first)).toBe(defaults);
    expect(novelEditionAppearance(defaults,rows,second).font).toBe('sans');
    expect(readNovelEditionPreferences(storage).size).toBe(1);
  });
  it('ignores malformed IDs and fields without overriding valid global settings',()=>{
    const storage=memory(JSON.stringify([['https://fiction.example/title',{fontSize:30}],[first,{fontSize:99,paper:'mist',font:'bad',unrelated:123}]]));
    const rows=readNovelEditionPreferences(storage);
    expect(rows.get(first)).toEqual({paper:'mist'});
    expect(rows.size).toBe(1);
    expect(()=>saveNovelEditionAppearance(storage,'guess-by-title',defaults,defaults)).toThrow('novel-edition-appearance');
  });
});
