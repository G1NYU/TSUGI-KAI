import { describe,expect,it } from 'vitest';
import { readWatchFollowing,toggleWatchFollowing,watchFollowKey,watchFollowScope } from '../src/lib/hosts/shell/watch-following';

function withStorage(values:Record<string,string>={}){
  const map=new Map(Object.entries(values));
  return {getItem:(key:string)=>map.get(key)??null,setItem:(key:string,value:string)=>map.set(key,value)};
}
const movie={id:'tt1234',mediaType:'movie',name:'Film fixture',scope:'watch' as const};
const series={id:'tt1234',mediaType:'series',name:'Series fixture',scope:'watch' as const};
const anime={id:'mal:192',mediaType:'series',name:'Anime fixture',scope:'anime' as const};

describe('local Watch following',()=>{
  it('keeps anime, movies, series and profiles separate',()=>{
    const storage=withStorage();
    for(const entry of [movie,series,anime])toggleWatchFollowing(storage,1,entry);
    expect(readWatchFollowing(storage,1).map(row=>[row.name,row.scope])).toEqual([
      ['Anime fixture','anime'],['Series fixture','watch'],['Film fixture','watch'],
    ]);
    expect(readWatchFollowing(storage,2)).toEqual([]);
    expect(watchFollowScope({id:'anilist:123',mediaType:'series'},false)).toBe('anime');
    expect(watchFollowScope(movie,true)).toBe('anime');
    expect(watchFollowScope({id:'unmapped',mediaType:'channel'},false)).toBeUndefined();
  });

  it('restores legacy exact MAL IDs and does not resurrect an unfollow after reload',()=>{
    const storage=withStorage({'tsugi-anime-schedule-follow-v1:1':'["mal:192","mal:201"]'});
    expect(readWatchFollowing(storage,1).map(watchFollowKey)).toEqual(['mal:192','mal:201']);
    expect(toggleWatchFollowing(storage,1,{...anime,mediaType:'movie'}).enabled).toBe(false);
    expect(readWatchFollowing(storage,1).map(watchFollowKey)).toEqual(['mal:201']);
    expect(storage.getItem('tsugi-anime-schedule-follow-v1:1')).toBe('["mal:192","mal:201"]');
    expect(watchFollowKey(anime)).toBe(watchFollowKey({...anime,mediaType:'movie'}));
  });

  it('retains reviewed posters and rejects invalid records without overwriting data',()=>{
    const storage=withStorage();
    toggleWatchFollowing(storage,1,{...movie,poster:'https://image.tmdb.org/t/p/w500/ABC.jpg',background:'https://example.org/a.jpg?token=private'});
    expect(readWatchFollowing(storage,1)[0].poster).toBe('https://image.tmdb.org/t/p/w500/ABC.jpg');
    expect(readWatchFollowing(storage,1)[0].background).toBeUndefined();
    expect(()=>toggleWatchFollowing(storage,1,{...anime,scope:'watch'})).toThrow();
    expect(readWatchFollowing(storage,1)).toHaveLength(1);
    const broken=withStorage({'tsugi-watch-following-v1:1':'{"unrecognised":true}'});
    expect(()=>toggleWatchFollowing(broken,1,movie)).toThrow();
    expect(broken.getItem('tsugi-watch-following-v1:1')).toBe('{"unrecognised":true}');
  });
});
