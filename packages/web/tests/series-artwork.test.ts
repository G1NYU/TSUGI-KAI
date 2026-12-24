import { describe, expect, it, vi } from 'vitest';
import { lookupSeriesArtwork, selectSeriesArtwork } from '../src/app/read/series-artwork';

const identity={title:'SSS Class Suicide Hunter',author:'Shin Noah (신노아), Neida, Bill K'};
const cover='https://s4.anilist.co/file/anilistcdn/media/manga/cover/large/128067.jpg';
const banner='https://s4.anilist.co/file/anilistcdn/media/manga/banner/128067.jpg';
const exact={id:128067,type:'MANGA',format:'MANGA',isAdult:false,
  title:{english:'SSS-Class Revival Hunter',romaji:'SSS-geup Jugeoya Saneun Hunter'},synonyms:['SSS-Class Suicide Hunter'],
  staff:{nodes:[{name:{full:'Neida'}},{name:{full:'Bill K'}}]},bannerImage:banner,coverImage:{extraLarge:cover}};
const response=(...media:unknown[])=>({data:{Page:{media}}});
describe('title-matched series artwork',()=>{
  it('uses the exact alias and media type, never the first fuzzy result or an anime/novel adaptation',()=>{
    const wrong={...exact,id:2,title:{english:'SSS-Class Suicide Hunter sequel'},synonyms:[]};
    const anime={...exact,id:3,type:'ANIME'};
    const novel={...exact,id:4,format:'NOVEL'};
    expect(selectSeriesArtwork(response(wrong,anime,novel,exact),'anilist',identity)).toEqual([
      {provider:'anilist',kind:'banner',url:banner,page:'https://anilist.co/manga/128067'},
      {provider:'anilist',kind:'cover',url:cover,page:'https://anilist.co/manga/128067'}
    ]);
    expect(selectSeriesArtwork(response(wrong),'anilist',identity)).toEqual([]);
  });
  it('rejects ambiguous aliases, contradictory creator credits, adult entries and unsafe image locations',()=>{
    expect(selectSeriesArtwork(response(exact,{...exact,id:5}),'anilist',identity)).toEqual([]);
    expect(selectSeriesArtwork(response({...exact,staff:{nodes:[{name:{full:'Different author'}}]}}),'anilist',identity)).toEqual([]);
    expect(selectSeriesArtwork(response({...exact,isAdult:true}),'anilist',identity)).toEqual([]);
    for(const url of ['http://s4.anilist.co/file/anilistcdn/media/manga/banner/a.jpg','https://s4.anilist.co.evil.test/file/anilistcdn/media/manga/banner/a.jpg','https://token@s4.anilist.co/file/anilistcdn/media/manga/banner/a.jpg','https://s4.anilist.co/file/anilistcdn/media/anime/banner/a.jpg']){
      expect(selectSeriesArtwork(response({...exact,bannerImage:url}),'anilist',identity).map(item=>item.kind)).toEqual(['cover']);
    }
  });
  it('prefers a matching Kitsu wide cover over its poster and rejects unrelated/popular entries',()=>{
    const row={id:'123',type:'manga',attributes:{adult:false,ageRating:'PG',subtype:'manhwa',canonicalTitle:'SSS-Class Revival Hunter',abbreviatedTitles:['SSS-Class Suicide Hunter'],coverImage:{original:'https://media.kitsu.io/manga/cover_images/123/original.jpg'},posterImage:{large:'https://media.kitsu.io/manga/poster_images/123/large.jpg'}}};
    expect(selectSeriesArtwork({data:[{...row,id:'456',attributes:{...row.attributes,canonicalTitle:'Wrong title',abbreviatedTitles:[]}},row]},'kitsu',identity).map(item=>item.kind)).toEqual(['banner','cover']);
    expect(selectSeriesArtwork({data:[row,{...row,id:'456'}]},'kitsu',identity)).toEqual([]);
  });
  it('uses only exact creator-confirmed comic covers from Open Library',()=>{
    const book={key:'/works/OL123W',title:'Fixture Comic',author_name:['Original Author'],cover_i:1234};
    const work={title:'Fixture Comic',author:'Original Author'};
    expect(selectSeriesArtwork({docs:[{...book,key:'/works/OL124W',author_name:['Another Author']},book]},'open-library',work)).toEqual([{provider:'open-library',kind:'cover',page:'https://openlibrary.org/works/OL123W',url:'https://covers.openlibrary.org/b/id/1234-L.jpg?default=false'}]);
    expect(selectSeriesArtwork({docs:[book]},'open-library',{title:'Fixture Comic'})).toEqual([]);
    expect(selectSeriesArtwork({docs:[{...book,title:'Fixture Comic Volume 2'}]},'open-library',work)).toEqual([]);
  });
  it('keeps a metadata cover when a matching record has no wide art',()=>{
    expect(selectSeriesArtwork(response({...exact,bannerImage:null}),'anilist',identity).map(item=>item.kind)).toEqual(['cover']);
    const manga={mal_id:12,type:'Manhwa',title:'SSS-Class Revival Hunter',titles:[{title:'SSS-Class Suicide Hunter'}],authors:[{name:'Neida'}],images:{jpg:{large_image_url:'https://cdn.myanimelist.net/images/manga/1/12.jpg'}}};
    expect(selectSeriesArtwork({data:[manga]},'mal',identity).map(item=>item.provider)).toEqual(['mal']);
    expect(selectSeriesArtwork({data:[{...manga,type:'Novel'}]},'mal',identity)).toEqual([]);
  });
});

describe('MangaBaka multilingual series identity',()=>{
  const url='https://images.mangabaka.dev/9/d/f/d/5/9/c/6/f032/4552/b91f/86686c9e7c8b.jpg';
  const base={id:3397,state:'active',content_rating:'safe',type:'manhwa',title:'Solo Leveling',native_title:'나 혼자만 레벨업',
    romanized_title:'Na Honjaman Lebel-eob',authors:['Chu-Gong'],artists:['DUBU'],cover:{raw:{url}},
    secondary_titles:{en:[{title:'Only I Level Up'}],zh:[{title:'我独自升级'}]}};
  it.each([
    ['manhwa','Only I Level Up'],['manhwa','나 혼자만 레벨업'],['manhwa','Na Honjaman Lebel-eob'],
    ['manga','鋼の錬金術師'],['manhua','斗罗大陆']
  ])('matches a %s by its published name %s',(type,title)=>{
    const row=type==='manhwa'?base:{...base,type,native_title:title};
    expect(selectSeriesArtwork({data:[row]},'mangabaka',{title})).toEqual([
      {kind:'cover',provider:'mangabaka',page:'https://mangabaka.org/'+type+'/3397',url}
    ]);
  });
  it('rejects shared aliases, adaptations, inactive records, unknown ratings and foreign cover hosts',()=>{
    const resolve=(...data:unknown[])=>selectSeriesArtwork({data},'mangabaka',{title:'我独自升级'});
    expect(resolve(base,{...base,id:4512})).toEqual([]);
    for(const override of [{type:'novel'},{state:'merged'},{content_rating:null},{cover:{raw:{url:'https://example.com/image.jpg'}}}]){
      expect(resolve({...base,...override})).toEqual([]);
    }
    expect(resolve({...base,id:34,type:'novel'},base)).toHaveLength(1);
  });
});

it('fetches a linked AniList banner by confirmed ID even when the provider titles differ',async()=>{
  const requests: string[]=[];
  vi.stubGlobal('fetch',async(input:URL,init:RequestInit)=>{
    requests.push(input.hostname);
    if(input.hostname==='api.mangabaka.org'){
      expect(input.searchParams.get('q')).toBe('异名');
      return Response.json({data:[{id:14,state:'active',content_rating:'safe',type:'manhua',title:'异名',source:{anilist:{id:128067}}}]});
    }
    const body=JSON.parse(String(init.body));
    expect(body.variables).toEqual({id:128067});
    expect(body.query).toContain('media(id:$id,type:MANGA,isAdult:false)');
    return Response.json(response({...exact,id:17},exact));
  });
  try {
    const result=await lookupSeriesArtwork({title:'异名'},new AbortController().signal);
    expect(result[0]?.url).toBe(banner);
    expect(requests).toEqual(['api.mangabaka.org','graphql.anilist.co']);
  } finally {vi.unstubAllGlobals();}
});

it('uses MangaBaka manhwa 1451 for SSS-Class Suicide Hunter when novel 85315 comes first',()=>{
  const url='https://images.mangabaka.dev/0/4/1/2/d/2/c/8/4f6e/41d9/a482/ab9a20afabc6';
  const comic={id:1451,type:'manhwa',state:'active',content_rating:'safe',title:'SSS-Class Revival Hunter',
    secondary_titles:{unknown:[{title:'SSS-Class Suicide Hunter'}]},authors:['Neida','No-A Sin'],artists:['Bill K'],cover:{raw:{url}}};
  const novel={...comic,id:85315,type:'novel',authors:['SHIN Noah']};
  for(const title of ['SSS-Class Revival Hunter','SSS Class Suicide Hunter']){
    expect(selectSeriesArtwork({data:[novel,comic]},'mangabaka',{...identity,title})).toEqual([
      {kind:'cover',provider:'mangabaka',page:'https://mangabaka.org/manhwa/1451',url}
    ]);
  }
});

describe('confirmed provider IDs with different title variants',()=>{
  const title={title:'SSS Class Suicide Hunter'};
  const linked={id:1451,type:'manhwa',state:'active',content_rating:'safe',title:'SSS-Class Revival Hunter',
    secondary_titles:{en:[{title:'SSS-Class Suicide Hunter'}]},source:{kitsu:{id:58485},my_anime_list:{id:146909}}};
  const wide='https://media.kitsu.io/manga/cover_images/58485/original.jpg';
  const poster='https://cdn.myanimelist.net/images/manga/1/146909.jpg';
  const kitsu={id:'58485',type:'manga',attributes:{adult:false,ageRating:'PG',subtype:'manhwa',
    canonicalTitle:'SSS-geup Jugeoya Saneun Hunter',coverImage:{original:wide}}};
  const mal={mal_id:146909,type:'Manhwa',title:'SSS-geup Jugeoya Saneun Hunter',explicit_genres:[],
    images:{jpg:{large_image_url:poster}}};
  it.each([
    ['exact',kitsu,true],['wrong ID',{...kitsu,id:'123'},false],
    ['novel',{...kitsu,attributes:{...kitsu.attributes,subtype:'novel'}},false],
    ['adult',{...kitsu,attributes:{...kitsu.attributes,adult:true}},false],
    ['foreign image',{...kitsu,attributes:{...kitsu.attributes,coverImage:{original:'https://example.com/image.jpg'}}},false]
  ] as const)('retrieves Kitsu directly and handles %s',async(_name,row,accepted)=>{
    vi.resetModules();
    const {lookupSeriesArtwork:lookup}=await import('../src/app/read/series-artwork');
    const requests:string[]=[];
    vi.stubGlobal('fetch',async(input:URL)=>{
      requests.push(input.href);
      if(input.hostname==='api.mangabaka.org')return Response.json({data:[linked]});
      if(input.hostname==='graphql.anilist.co')return Response.json(response());
      if(input.hostname==='kitsu.io'&&input.pathname==='/api/edge/manga/58485')return Response.json({data:row});
      return Response.json({data:[]});
    });
    try{
      const result=await lookup(title,new AbortController().signal);
      expect(requests).toContain('https://kitsu.io/api/edge/manga/58485');
      expect(result).toEqual(accepted?[{kind:'banner',provider:'kitsu',page:'https://kitsu.app/manga/58485',url:wide}]:[]);
    }finally{vi.unstubAllGlobals();}
  });
  it.each([
    ['exact',mal,true],['wrong ID',{...mal,mal_id:1},false],
    ['novel',{...mal,type:'Novel'},false],['explicit',{...mal,explicit_genres:[{mal_id:12}]},false],
    ['unknown rating',{...mal,explicit_genres:undefined},false],
    ['foreign image',{...mal,images:{jpg:{large_image_url:'https://example.com/image.jpg'}}},false]
  ] as const)('retrieves MAL directly and handles %s',async(_name,row,accepted)=>{
    vi.resetModules();
    const {lookupLibraryCover}=await import('../src/app/read/series-artwork');
    const requests:string[]=[];
    vi.stubGlobal('fetch',async(input:URL,init:RequestInit)=>{
      requests.push(input.href);
      if(input.hostname==='api.mangabaka.org')return Response.json({data:[linked]});
      if(input.hostname==='api.tenrai.org'&&input.pathname==='/v1/manga/146909'){
        expect(input.searchParams.get('sfw')).toBe('true');
        expect(init).toMatchObject({credentials:'omit',redirect:'error',referrerPolicy:'no-referrer'});
        return Response.json({data:row});
      }
      return Response.json({data:[]});
    });
    try{
      const result=await lookupLibraryCover(title,new AbortController().signal);
      expect(requests).toContain('https://api.tenrai.org/v1/manga/146909?sfw=true');
      expect(result).toBe(accepted?poster:undefined);
    }finally{vi.unstubAllGlobals();}
  });
  it('retains the safe title-search fallback when no confirmed MAL ID exists',async()=>{
    vi.resetModules();
    const {lookupLibraryCover}=await import('../src/app/read/series-artwork');
    const requests:URL[]=[];
    vi.stubGlobal('fetch',async(input:URL)=>{
      requests.push(input);
      if(input.hostname==='api.mangabaka.org')return Response.json({data:[]});
      return Response.json({data:[{...mal,title:'SSS-Class Suicide Hunter'}]});
    });
    try{
      expect(await lookupLibraryCover(title,new AbortController().signal)).toBe(poster);
      expect(requests[1]?.pathname).toBe('/v1/manga');
      expect(requests[1]?.searchParams.get('sfw')).toBe('true');
      expect(requests[1]?.searchParams.get('q')).toBe(title.title);
    }finally{vi.unstubAllGlobals();}
  });
});

describe('imported cover cross-references',()=>{
  const malCover='https://cdn.myanimelist.net/images/manga/1/501.jpg';
  const manga={mal_id:501,type:'Manga',title:'Fixture',explicit_genres:[],images:{jpg:{large_image_url:malCover}}};
  const link={id:4,type:'manga',state:'active',content_rating:'safe',title:'Fixture',source:{my_anime_list:{id:501},anilist:{id:42}}};
  it('falls back from AniList to a confirmed MAL identity without title guessing',async()=>{
    vi.resetModules();
    const {lookupImportedAniListMetadata}=await import('../src/app/read/series-artwork');
    vi.stubGlobal('fetch',async(input:URL)=>{
      if(input.hostname==='graphql.anilist.co')return Response.json(response());
      if(input.hostname==='api.mangabaka.org')return Response.json({data:[link]});
      expect(input.pathname).toBe('/v1/manga/501');
      return Response.json({data:manga});
    });
    try{expect((await lookupImportedAniListMetadata(42,'Fixture',new AbortController().signal))?.cover).toBe(malCover);}
    finally{vi.unstubAllGlobals();}
  });
  it('does not trust an identically named MangaBaka title with a different AniList ID',async()=>{
    vi.resetModules();
    const {lookupImportedAniListMetadata}=await import('../src/app/read/series-artwork');
    const requests:string[]=[];
    vi.stubGlobal('fetch',async(input:URL)=>{requests.push(input.hostname);return input.hostname==='graphql.anilist.co'?Response.json(response()):Response.json({data:[{...link,source:{my_anime_list:{id:501},anilist:{id:99}}}]});});
    try{
      expect(await lookupImportedAniListMetadata(42,'Fixture',new AbortController().signal)).toBeUndefined();
      expect(requests).toEqual(['graphql.anilist.co','api.mangabaka.org']);
    }finally{vi.unstubAllGlobals();}
  });
});

describe('visible MAL cover batches',()=>{
  const envelope=(rows:unknown[],hasNextPage=false)=>({data:{Page:{pageInfo:{hasNextPage},media:rows}}});
  it('coalesces duplicate visible cards and drops cards cancelled before the batch leaves',async()=>{
    vi.resetModules();
    vi.useFakeTimers();
    const fetch=vi.fn().mockResolvedValue(Response.json(envelope([{...exact,idMal:8}])));
    vi.stubGlobal('fetch',fetch);
    try {
      const {queueMalCover}=await import('../src/app/read/mal-cover-batch');
      const abandoned=new AbortController(), duplicate=new AbortController(), live=new AbortController();
      const first=queueMalCover(7,abandoned.signal), second=queueMalCover(8,duplicate.signal), third=queueMalCover(8,live.signal);
      abandoned.abort();duplicate.abort();
      await vi.advanceTimersByTimeAsync(45);
      expect(await Promise.all([first,second])).toEqual([undefined,undefined]);
      expect((await third)?.cover).toBe(cover);
      expect(fetch).toHaveBeenCalledTimes(1);
      expect(JSON.parse(String(fetch.mock.calls[0]?.[1]?.body)).variables.ids).toEqual([8]);
    } finally {vi.unstubAllGlobals();vi.useRealTimers();}
  });
  it('sends bounded exact MAL IDs and ignores unrequested, mature, unsafe and ambiguous covers',async()=>{
    vi.resetModules();
    const {lookupMalCoverBatch}=await import('../src/app/read/series-artwork');
    const fetch=vi.fn(async(input:URL,init:RequestInit)=>{
      expect(input.origin).toBe('https://graphql.anilist.co');
      expect(init.credentials).toBe('omit');
      const {query,variables}=JSON.parse(String(init.body));
      expect(query).toContain('media(idMal_in:$ids,type:MANGA,isAdult:false)');
      expect(variables).toEqual({ids:Array.from({length:20},(_,i)=>i+1),count:20});
      return Response.json(envelope([
        {...exact,idMal:1},{...exact,id:2,idMal:2,isAdult:true},
        {...exact,id:3,idMal:3,coverImage:{large:'https://example.invalid/leak.jpg'}},
        {...exact,id:4,idMal:4},{...exact,id:44,idMal:4},
        {...exact,id:7,idMal:70},
      ]));
    });
    vi.stubGlobal('fetch',fetch);
    try {
      const ids=[0,-1,1,1,...Array.from({length:25},(_,i)=>i+2)];
      const result=await lookupMalCoverBatch(ids,new AbortController().signal);
      expect([...result.keys()]).toEqual([1]);
      expect(result.get(1)?.cover).toBe(cover);
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {vi.unstubAllGlobals();}
  });
  it('leaves exact single-title fallback available for incomplete or rate-limited results',async()=>{
    vi.resetModules();
    const {lookupMalCoverBatch}=await import('../src/app/read/series-artwork');
    const fetch=vi.fn().mockResolvedValue(new Response(null,{status:429}));
    vi.stubGlobal('fetch',fetch);
    const signal=new AbortController().signal;
    try {
      expect((await lookupMalCoverBatch([1],signal)).size).toBe(0);
      expect((await lookupMalCoverBatch([2],signal)).size).toBe(0);
      expect(fetch).toHaveBeenCalledTimes(1);
    } finally {vi.unstubAllGlobals();}
    vi.resetModules();
    const next=await import('../src/app/read/series-artwork');
    vi.stubGlobal('fetch',vi.fn().mockResolvedValue(Response.json(envelope([{...exact,idMal:1}],true))));
    try{expect((await next.lookupMalCoverBatch([1],signal)).size).toBe(0);}
    finally{vi.unstubAllGlobals();}
  });
});
