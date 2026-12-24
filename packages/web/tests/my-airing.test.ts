import { describe,expect,it } from 'vitest';
import { localAiringTime,readAnimeScheduleFollows,toggleAnimeScheduleFollow } from '../src/lib/hosts/shell/anime-schedule';

describe('My Airing',()=>{
  it('stores exact season IDs for the current profile only',()=>{
    const data=new Map<string,string>();
    const storage={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
    expect([...toggleAnimeScheduleFollow(storage,1,'mal:49403')]).toEqual(['mal:49403']);
    expect([...toggleAnimeScheduleFollow(storage,1,'mal:58514')]).toEqual(['mal:49403','mal:58514']);
    expect([...readAnimeScheduleFollows(storage,2)]).toEqual([]);
    expect([...toggleAnimeScheduleFollow(storage,1,'mal:49403')]).toEqual(['mal:58514']);
    expect(()=>toggleAnimeScheduleFollow(storage,2,'kitsu:49403')).toThrow();
  });
  it('shows the viewer’s weekday correctly when crossing midnight and respects DST',()=>{
    const label=localAiringTime('sunday','00:30','Asia/Tokyo',new Date('2026-12-05T12:00:00Z'),'Europe/Brussels','en-GB');
    expect(label).toMatch(/Sat.*16:30/);
    const summer=localAiringTime('sunday','00:30','Asia/Tokyo',new Date('2026-07-04T12:00:00Z'),'Europe/Brussels','en-GB');
    expect(summer).toMatch(/Sat.*17:30/);
    expect(localAiringTime('sunday','23:55','unspecified',new Date())).toBeUndefined();
  });
});
