import { describe,expect,it } from 'vitest';
import { applyAmvPortable,applyAnimeMusicPortable,captureAnimeMusicPortable,captureAmvPortable,parseAnimeMusicPortable,parseAmvPortable,reviewAnimeMusicPortable,reviewAmvPortable } from '../src/lib/backup/portable-catalogues';
import { addWatchAmv } from '../src/lib/amv-collection';
import { ANIME_THEMES_SAVED_KEY, ANIME_THEME_CREDIT_SAVED_KEY, encodeSavedAnimeThemes } from '../src/lib/music/anime-themes';

function store(){
  const rows=new Map<string,string>();
  return {getItem:(key:string)=>rows.get(key)??null,setItem:(key:string,value:string)=>{rows.set(key,value);},removeItem:(key:string)=>{rows.delete(key);}};
}
const theme={animeId:100,anime:'Fixture season',theme:{id:5,kind:'OP' as const,number:1,title:'Fixture theme',artists:['Fixture artist']}};

describe('portable theme and AMV metadata',()=>{
  it('exports saved themes without artwork and keeps existing item metadata on duplicates',()=>{
    const source=store();
    source.setItem(ANIME_THEMES_SAVED_KEY,encodeSavedAnimeThemes([{...theme,artwork:'https://images.animethemes.moe/image/cover.jpg'}]));
    source.setItem(ANIME_THEME_CREDIT_SAVED_KEY,JSON.stringify(['credit:cowboy-bebop-op1']));
    const archive=JSON.stringify(captureAnimeMusicPortable(source));
    expect(archive).not.toContain('http');
    const destination=store();
    destination.setItem(ANIME_THEMES_SAVED_KEY,encodeSavedAnimeThemes([{...theme,theme:{...theme.theme,title:'My existing title'}}]));
    const review=reviewAnimeMusicPortable(archive,destination);
    expect(review.added).toBe(1);
    expect(review.themes).toContain('My existing title');
    expect(destination.getItem(ANIME_THEME_CREDIT_SAVED_KEY)).toBeNull();
    applyAnimeMusicPortable(review,destination);
    expect(reviewAnimeMusicPortable(archive,destination).added).toBe(0);
    expect(()=>parseAnimeMusicPortable(archive.replace('"animeId":100','"secret":"https://private.example","animeId":100'))).toThrow();
  });
  it('preserves profile-scoped AMVs as canonical data without accidental destination writes',()=>{
    const from=store(),to=store();
    addWatchAmv(from,1,{url:'https://www.youtube.com/watch?v=abcdefghijk&list=private-list',title:'Saved video',creator:'Creator',anime:'Anime'});
    addWatchAmv(to,2,{url:'https://www.youtube.com/watch?v=abcdefghijk',title:'My existing title',creator:'Creator',anime:'Anime'});
    const archive=JSON.stringify(captureAmvPortable(from,1));
    expect(archive).not.toMatch(/https|private-list|profile/);
    expect(captureAmvPortable(from,2).rows).toEqual([]);
    const review=reviewAmvPortable(archive,to,2);
    expect(review.added).toBe(0);
    expect(review.raw).toContain('My existing title');
    expect(to.getItem('tsugi-watch-amvs-v1:profile-1')).toBeNull();
    const planned=reviewAmvPortable(archive,to,3);
    expect(()=>applyAmvPortable(planned,to,2)).toThrow();
    applyAmvPortable(planned,to,3);
    expect(reviewAmvPortable(archive,to,3).added).toBe(0);
    expect(()=>parseAmvPortable(archive.replace('"id":"abcdefghijk"','"id":"abcdefghijk","url":"https://private.example"'))).toThrow();
  });
  it('blocks malformed local theme data rather than planning to overwrite it',()=>{
    const malformed=store();
    malformed.setItem(ANIME_THEMES_SAVED_KEY,JSON.stringify({version:1,themes:[{animeId:0}]}));
    const backup=JSON.stringify(captureAnimeMusicPortable(store()));
    expect(()=>reviewAnimeMusicPortable(backup,malformed)).toThrow();
    expect(malformed.getItem(ANIME_THEMES_SAVED_KEY)).toContain('"animeId":0');
  });
});
