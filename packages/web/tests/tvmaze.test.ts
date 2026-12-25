import {describe,expect,it,vi} from 'vitest';
import {loadTvmazeFeed,loadTvmazeCategories,orderTvmazeCatalogue,tvmazeScheduleKey,parseTvmaze,tvmazeFeedPath,groupTvmazeShows,diversifyTvmazeCategories,tvmazeHighlights,seriesCategories} from '../src/lib/hosts/shell/tvmaze';

describe('TVmaze discovery',()=>{
  const image='https://static.tvmaze.com/uploads/images/medium_portrait/1/123.jpg';
  const show={id:123,name:'Example series',type:'Scripted',genres:['Drama'],externals:{imdb:'tt123'},image:{medium:image},premiered:'2024-03-01'};
  it('handles schedules, web schedules and search without inventing playback identities',()=>{
    expect(parseTvmaze([{show},{_embedded:{show}},{score:1,show}])).toEqual([{id:'tt123',imdbId:'tt123',mediaType:'series',name:'Example series',poster:image,releaseInfo:'2024-03-01'}]);
    expect(parseTvmaze([{show:{...show,externals:{imdb:null}}},{show:{...show,externals:{imdb:'tvmaze:123'}}},{show:{...show,genres:['Anime']}},{show:{...show,type:'Reality'}}])).toEqual([]);
  });
  it('prefers the provider original artwork, falling back only to a validated medium image',()=>{
    const original='https://static.tvmaze.com/uploads/images/original_portrait/1/123.jpg';
    expect(parseTvmaze([{show:{...show,image:{medium:image,original}}}])[0].poster).toBe(original);
    expect(parseTvmaze([{show:{...show,image:{medium:image,original:'https://localhost/a.jpg'}}}])[0].poster).toBe(image);
  });
  it('rejects private or decorated image routes and malformed payloads',()=>{
    for(const medium of ['https://localhost/a.jpg',image+'?token=test','https://u@static.tvmaze.com/uploads/images/medium_portrait/1/123.jpg']){
      expect(parseTvmaze([{show:{...show,image:{medium}}}])[0].poster).toBeUndefined();
    }
    expect(()=>parseTvmaze({show})).toThrow('tvmaze-response');
  });
  it('builds genre and Korean shelves from direct index and schedule records with real IMDb IDs',()=>{
    const kr={...show,name:'Korean drama fixture',language:'Korean',network:{country:{code:'KR'}},genres:['Drama','Romance'],rating:{average:8.8}};
    const thriller={...show,name:'Crime fixture',externals:{imdb:'tt456'},genres:['Crime','Thriller','Mystery']};
    const documentary={...show,name:'Documentary fixture',externals:{imdb:'tt789'},type:'Documentary',genres:[]};
    const foreign={...show,name:'Foreign drama',externals:{imdb:'tt999'},language:'English',genres:['Drama']};
    const rows=groupTvmazeShows([kr,{show:kr},thriller,{_embedded:{show:documentary}},foreign,{...kr,externals:{imdb:null}}]);
    expect(rows['korean-dramas'].map(x=>x.name)).toEqual(['Korean drama fixture']);
    expect(rows.drama.map(x=>x.name)).toEqual(['Korean drama fixture','Foreign drama']);
    expect(rows.romance.map(x=>x.id)).toEqual(['tt123']);
    expect(rows.crime.map(x=>x.id)).toEqual(['tt456']);
    expect(rows.thriller.map(x=>x.id)).toEqual(['tt456']);
    expect(rows.documentaries.map(x=>x.id)).toEqual(['tt789']);
    expect(parseTvmaze([kr,kr]).map(x=>x.id)).toEqual(['tt123']);
  });
  it('varies adjacent category leaders without dropping or inventing titles',()=>{
    const shared={...show,genres:['Drama','Crime','Thriller'],rating:{average:10}};
    const drama={...show,name:'Drama only',externals:{imdb:'tt456'},genres:['Drama'],rating:{average:9}};
    const crime={...show,name:'Crime only',externals:{imdb:'tt789'},genres:['Crime'],rating:{average:9}};
    const thriller={...show,name:'Thriller only',externals:{imdb:'tt999'},genres:['Thriller'],rating:{average:9}};
    const ranked=groupTvmazeShows([shared,drama,crime,thriller]);
    const display=diversifyTvmazeCategories(ranked);
    expect([ranked.drama[0].id,ranked.crime[0].id,ranked.thriller[0].id]).toEqual(['tt123','tt123','tt123']);
    expect([display.drama[0].id,display.crime[0].id,display.thriller[0].id]).toEqual(['tt123','tt789','tt999']);
    for(const category of seriesCategories)expect(display[category].map(x=>x.id).sort()).toEqual(ranked[category].map(x=>x.id).sort());
    expect(diversifyTvmazeCategories(ranked)).toEqual(display);
    expect(diversifyTvmazeCategories(groupTvmazeShows([shared])).crime[0].id).toBe('tt123');
  });
  it('prioritizes recent and still-running Western series without removing classic or Asian titles',()=>{
    const now=new Date(2026,11,25);
    const recent={...show,name:'New Western series',externals:{imdb:'tt401'},premiered:'2025-11-02',language:'English',rating:{average:7.8},status:'Running',network:{country:{code:'US'}}};
    const active={...show,name:'Long-running UK series',externals:{imdb:'tt402'},premiered:'2011-01-01',language:'English',rating:{average:8.6},status:'Running',network:{country:{code:'GB'}}};
    const classic={...show,name:'Classic Western series',externals:{imdb:'tt403'},premiered:'2008-01-01',language:'English',rating:{average:9.5},status:'Ended',network:{country:{code:'US'}}};
    const streaming={...show,name:'New global streaming series',externals:{imdb:'tt404'},premiered:'2026-11-01',language:'English',rating:{average:8.5},status:'Running',webChannel:{country:null}};
    const korean={...show,name:'High-rated Korean drama',externals:{imdb:'tt405'},premiered:'2026-12-01',language:'Korean',rating:{average:9.9},status:'Running',network:{country:{code:'KR'}}};
    const unrated={...recent,name:'Unrated recent Western series',externals:{imdb:'tt406'},premiered:'2026-12-03',rating:{average:0}};
    const shows=[korean,classic,active,streaming,recent,unrated];
    const info=Object.fromEntries(shows.map(s=>[s.externals.imdb,{rating:s.rating.average,genres:s.genres,status:s.status as 'Running'|'Ended',country:('network' in s?s.network.country.code:undefined),language:s.language}]));
    const rows=groupTvmazeShows(shows,now);
    const before=rows.drama.map(row=>row.id);
    expect(before[0]).toBe('tt405');
    expect(orderTvmazeCatalogue(rows.drama,info,now).map(row=>row.id)).toEqual(['tt404','tt401','tt402','tt406','tt403','tt405']);
    expect(rows.drama.map(row=>row.id)).toEqual(before);
    expect(diversifyTvmazeCategories(rows,info,now).drama.map(row=>row.id)).toEqual(['tt404','tt401','tt402','tt406','tt403','tt405']);
    expect(rows['korean-dramas'].map(row=>row.id)).toEqual(['tt405']);
    expect(tvmazeHighlights(rows,info,now)[0].item.id).toBe('tt404');
  });
  it('keeps recent Western shows in exact genre membership even before they receive ratings',()=>{
    const now=new Date(2026,11,25);
    const archive=Array.from({length:45},(_,i)=>({...show,name:'Classic '+i,externals:{imdb:'tt'+(9001+i)},premiered:'2008-01-01',rating:{average:9},status:'Ended',language:'English'}));
    const current=Array.from({length:10},(_,i)=>({...show,name:'New release '+i,externals:{imdb:'tt'+(9101+i)},premiered:'2026-12-01',rating:{average:null},status:'Running',language:'English',genres:['Drama','Crime']}));
    const rows=groupTvmazeShows([...archive,...current],now);
    expect(rows.drama).toHaveLength(48);
    expect(rows.drama.filter(row=>row.name.startsWith('Classic'))).toHaveLength(40);
    expect(rows.drama.filter(row=>row.name.startsWith('New release'))).toHaveLength(8);
    expect(rows.crime).toHaveLength(10);
    expect(rows['korean-dramas']).toEqual([]);
  });
  it('uses the same bounded request budget for mixed current broadcast and streaming samples',async()=>{
    const now=new Date(2027,1,13,12);
    const current={...show,id:80301,premiered:'2027-02-01',language:'English',status:'Running',network:{country:{code:'US'}}};
    const fetch=vi.fn(async (url:string)=>new Response(JSON.stringify(url.includes('country=US')?[{show:current}]:[])));
    vi.stubGlobal('fetch',fetch);
    try{
      const result=await loadTvmazeCategories(new AbortController().signal,now);
      expect(fetch).toHaveBeenCalledTimes(11);
      const paths=fetch.mock.calls.map(([url])=>new URL(url).pathname+new URL(url).search);
      expect(paths.slice(0,4)).toEqual(['/schedule?country=US&date=2027-02-13','/schedule?country=GB&date=2027-02-13','/schedule/web?date=2027-02-13','/schedule?country=KR&date=2027-02-13']);
      expect(paths.at(-1)).toBe('/shows?page=321');
      expect(result.info.tt123).toMatchObject({country:'US',language:'English',status:'Running'});
      expect(result.rows.drama[0].id).toBe('tt123');
      expect(result.partial).toBe(false);
    }finally{vi.unstubAllGlobals();}
  });
  it('keeps provider summaries inert and editorial selections distinct',()=>{
    const one={...show,summary:'<p>First &amp; foremost</p><b> A mystery.</b>',rating:{average:9},genres:['Drama','Mystery']};
    const two={...show,name:'New show',externals:{imdb:'tt456'},premiered:'2026-03-01',genres:['Action']};
    const three={...show,name:'Late show',externals:{imdb:'tt789'},genres:['Thriller']};
    const rows=groupTvmazeShows([one,two,three]);
    const info={'tt123':{rating:9,genres:one.genres},'tt456':{rating:8,genres:two.genres},'tt789':{rating:7,genres:three.genres}};
    expect(parseTvmaze([one])[0].description).toBe('First & foremost A mystery.');
    expect(tvmazeHighlights(rows,info).map(row=>[row.kind,row.item.id])).toEqual([['spotlight','tt123'],['new','tt456'],['late','tt789']]);
    expect(tvmazeHighlights(groupTvmazeShows([one]),info).map(row=>row.item.id)).toEqual(['tt123']);
  });
  it('preserves bounded provider episode data alongside the existing IMDb playback identity',async()=>{
    const valid={name:'A new episode',season:2,number:4,airtime:'20:05',airstamp:'2026-12-23T20:05:00+00:00',runtime:48};
    const channel={name:'Fixture channel',country:{timezone:'Europe/London'}};
    const broadcast={...valid,show:{...show,network:channel}};
    const streaming={...valid,_embedded:{show:{...show,webChannel:channel}}};
    const invalid={...broadcast,show:{...show,externals:{imdb:'tt456'},network:{name:'bad\x01channel'}},name:'bad\x02episode',number:-1,season:NaN,airtime:'27:30',airstamp:'garbage',runtime:-1};
    vi.stubGlobal('fetch',vi.fn(async (url:string)=>new Response(JSON.stringify(url.includes('/web')?[streaming]:[broadcast,invalid]))));
    try{
      const [air,bad]=await loadTvmazeFeed('broadcast-fr',new AbortController().signal);
      const [web]=await loadTvmazeFeed('streaming-tomorrow',new AbortController().signal);
      const episode={...valid,network:channel.name,timezone:channel.country.timezone};
      expect(air.id).toBe('tt123');
      expect(air.episode).toEqual(episode);
      expect(web.episode).toEqual(episode);
      expect(Object.values(bad.episode??{}).every(value=>value===undefined)).toBe(true);
      expect(parseTvmaze([broadcast])[0]).not.toHaveProperty('episode');
    }finally{vi.unstubAllGlobals();}
  });
  it('preserves consecutive releases of one mapped show only in the calendar',async()=>{
    const network={name:'Fixture',country:{timezone:'Europe/Brussels'}};
    const a={id:178001,name:'First episode',season:2,number:4,airstamp:'2026-12-23T23:30:00Z',show:{...show,network}};
    const b={...a,id:178002,number:5,name:'Second episode',airstamp:'2026-12-24T00:15:00Z'};
    vi.stubGlobal('fetch',vi.fn(async()=>new Response(JSON.stringify([a,a,b]))));
    try{
      const calendar=await loadTvmazeFeed('broadcast-kr',new AbortController().signal,true);
      expect(calendar.map(item=>item.id)).toEqual(['tt123','tt123']);
      expect(calendar.map(item=>item.episode?.number)).toEqual([4,5]);
      expect(new Set(calendar.map(tvmazeScheduleKey)).size).toBe(2);
      expect(new Intl.DateTimeFormat('en-GB',{timeZone:calendar[0].episode?.timezone,day:'numeric',hour:'2-digit',minute:'2-digit',hourCycle:'h23'}).format(new Date(calendar[0].episode!.airstamp!))).toContain('00:30');
      expect(await loadTvmazeFeed('broadcast-kr',new AbortController().signal)).toHaveLength(1);
    }finally{vi.unstubAllGlobals();}
  });
  it('includes verified anime in Japan calendar without admitting it to Discover or fabricating an ID',async()=>{
    const anime={...show,name:'Japanese anime fixture',type:'Animation',genres:['Anime'],externals:{imdb:'tt830001'},network:{name:'Demo JP',country:{code:'JP',timezone:'Asia/Tokyo'}}};
    const episode={id:830002,season:1,number:12,show:anime};
    const invalid={...episode,id:830003,show:{...anime,externals:{imdb:null}}};
    const adult={...episode,id:830004,show:{...anime,genres:['Anime','Adult'],externals:{imdb:'tt830005'}}};
    const fetch=vi.fn(async()=>new Response(JSON.stringify([episode,invalid,adult])));
    vi.stubGlobal('fetch',fetch);
    try{
      const signal=new AbortController().signal;
      expect(await loadTvmazeFeed('broadcast-jp',signal)).toEqual([]);
      const calendar=await loadTvmazeFeed('broadcast-jp',signal,true);
      expect(calendar.map(item=>[item.id,item.episode?.number,item.episode?.timezone])).toEqual([['tt830001',12,'Asia/Tokyo']]);
      expect(await loadTvmazeFeed('broadcast-jp',signal)).toEqual([]);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(parseTvmaze([anime])).toEqual([]);
    }finally{vi.unstubAllGlobals();}
  });
  it('uses fixed schedule endpoints and crosses dates correctly',()=>{
    const date=new Date(2024,11,31,12);
    expect(tvmazeFeedPath('streaming-today',date)).toBe('/schedule/web?date=2024-12-31');
    expect(tvmazeFeedPath('streaming-tomorrow',date)).toBe('/schedule/web?date=2025-01-01');
    expect(tvmazeFeedPath('broadcast-gb',date)).toBe('/schedule?country=GB&date=2024-12-31');
    expect(tvmazeFeedPath('broadcast-us',date)).toBe('/schedule?country=US&date=2024-12-31');
    expect(tvmazeFeedPath('broadcast-fr',date)).toBe('/schedule?country=FR&date=2024-12-31');
    expect(tvmazeFeedPath('broadcast-kr',date)).toBe('/schedule?country=KR&date=2024-12-31');
    expect(tvmazeFeedPath('broadcast-jp',date)).toBe('/schedule?country=JP&date=2024-12-31');
  });
});
