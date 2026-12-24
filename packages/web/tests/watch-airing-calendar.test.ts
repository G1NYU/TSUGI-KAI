import { describe,expect,it } from 'vitest';
import type { AddonMetadata } from '../src/lib/hosts/shell/stremio';
import { addonReleaseDay,airingEntries,calendarDates,calendarTitles } from '../src/lib/hosts/shell/watch-airing-calendar';

describe('personal release calendar',()=>{
  it('uses valid provider dates, normalizes genuine timestamps to UTC and rejects invented or invalid dates',()=>{
    expect(addonReleaseDay('2026-12-24')).toBe('2026-12-24');
    expect(addonReleaseDay('2026-12-25T00:15:00+02:00')).toBe('2026-12-24');
    expect(addonReleaseDay('2026-12-25T00:00:00.000Z')).toBe('2026-12-25');
    for(const invalid of ['2026-02-31','2026-12','2026-12-25T29:00:00Z','2026-12-25T12:00:00','https://private.example/?token=xxx',undefined])expect(addonReleaseDay(invalid)).toBeUndefined();
  });

  it('consolidates saved and followed episodic titles without including movies or duplicate identities',()=>{
    const series={id:'tt123',mediaType:'series',name:'Series'};
    const anime={id:'kitsu:4',mediaType:'anime.series',name:'Anime',scope:'anime' as const};
    expect(calendarTitles({favorites:[series],queue:[series,{id:'tt999',mediaType:'movie',name:'Movie'}]},[anime,{...series,scope:'watch'}])).toEqual([series,anime]);
  });

  it('retains real episode names and identities, multiple episodes on one day, and only the next thirty calendar days',()=>{
    const item={id:'tt123',name:'Series',mediaType:'series'};
    const metadata:AddonMetadata={...item,description:null,videos:[
      {id:'past',name:'Earlier',season:1,episode:1,released:'2026-12-22'},
      {id:'undated',name:'Unknown',season:1,episode:2},
      {id:'exact-a',name:'Third',season:1,episode:3,released:'2026-12-23'},
      {id:'exact-b',name:'Fourth',season:1,episode:4,released:'2026-12-23'},
      {id:'exact-b',name:'Duplicate',season:1,episode:4,released:'2026-12-23'},
      {id:'end-inclusive',name:'Fifth',season:1,episode:5,released:'2027-01-21'},
      {id:'too-far',name:'Later',season:1,episode:6,released:'2027-01-22'}
    ]};
    const dates=calendarDates(new Date(2026,11,23,12));
    expect(dates).toEqual({start:'2026-12-23',end:'2027-01-22'});
    expect(airingEntries(item,metadata,0,dates).map(e=>[e.day,e.video.id,e.video.name])).toEqual([
      ['2026-12-23','exact-a','Third'],['2026-12-23','exact-b','Fourth'],['2027-01-21','end-inclusive','Fifth']
    ]);
  });
});
