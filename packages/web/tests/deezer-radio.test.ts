import { describe, expect, it, vi } from 'vitest';
import { deezerRadio, type DeezerLookup } from '../src/lib/music/deezer-radio';
import { fetchEclipseRecommendations } from '../src/lib/music/suggestions';

const seed={id:'private-addon-id',title:'AIYOU',artist:'Eve',album:'AIYOU',duration:162};
const row=(id:number,artistId:number,title:string,artist='Eve',duration=162)=>({id,artistId,title,artist,duration});

describe('Deezer metadata for Eclipse AutoMix',()=>{
  it('proves the artist through the song and interleaves related artists, not releases or the wrong Eve',async()=>{
    const read=vi.fn(async (lookup:DeezerLookup)=>{
      if(lookup.kind==='search')return [row(3,14,'Let Me Blow Ya Mind'),row(1,21,'AIYOU'),row(2,21,'AIYOU')];
      if(lookup.kind==='related'){
        expect(lookup.artist).toBe(21);
        return [{id:21},{id:4},{id:4},{id:5},{id:6}];
      }
      if(lookup.artist===6)throw Error('offline artist');
      return lookup.artist===4?[row(11,4,'Blue','Tatsuya Kitani'),row(12,4,'Other','Tatsuya Kitani')]
        :[row(13,5,'KICK BACK','Kenshi Yonezu')];
    });
    const signal=new AbortController().signal;
    expect((await deezerRadio(seed,read,signal)).map(t=>t.title)).toEqual(['Blue','KICK BACK','Other']);
    expect(read).toHaveBeenNthCalledWith(1,{kind:'search',query:'AIYOU Eve'},signal);
    expect(read).not.toHaveBeenCalledWith({kind:'top',artist:14},signal);
  });

  it('does not guess between artists and does not send anything after cancellation',async()=>{
    const read=vi.fn(async()=>[row(1,21,'AIYOU'),row(3,14,'AIYOU')]);
    const controller=new AbortController();
    await expect(deezerRadio(seed,read,controller.signal)).resolves.toEqual([]);
    expect(read).toHaveBeenCalledTimes(1);
    controller.abort();
    await expect(deezerRadio(seed,read,controller.signal)).rejects.toMatchObject({name:'AbortError'});
    expect(read).toHaveBeenCalledTimes(1);
  });

  it('ignores a mismatched recording ISRC and uses the proven owner',async()=>{
    const read=vi.fn(async (lookup:DeezerLookup)=>lookup.kind==='search'?[
      {...row(1,21,'AIYOU'),isrc:'JPTO02212345'},
      {...row(9,99,'AIYOU'),isrc:'JPTO02299999'},
    ]:[]);
    await deezerRadio({...seed,isrc:'JPTO02212345'},read,new AbortController().signal);
    expect(read.mock.calls.map(([lookup])=>lookup)).toEqual([{kind:'search',query:'AIYOU Eve'},{kind:'related',artist:21}]);
  });

  it('preferentially queues only Eclipse matches, never a Deezer ID or YouTube audio',async()=>{
    const candidate={id:'deezer:13',title:'KICK BACK',artist:'Kenshi Yonezu',duration:180};
    const known={...candidate,id:'ultramax-123',album:'KICK BACK'};
    const search=vi.fn(async()=>({tracks:[{...known,id:'wrong',artist:'Fan cover'},known],albums:[],artists:[],playlists:[]}));
    const metadata={search:vi.fn(),radio:vi.fn()};
    const deezer=vi.fn(async()=>[candidate,candidate,{...seed,id:'deezer:1'}]);
    const publish=vi.fn();
    const result=await fetchEclipseRecommendations({search},seed,metadata,undefined,undefined,publish,'related',{deezer});
    expect(result).toEqual({kind:'related',tracks:[known]});
    expect(publish).toHaveBeenCalledWith([known]);
    expect(search).toHaveBeenCalledTimes(1);
    expect(metadata.search).not.toHaveBeenCalled();
  });

  it('falls back to existing metadata radio only if Deezer yields no source match',async()=>{
    const related={id:'fallback',title:'Other song',artist:'Another artist'};
    const metadata={search:vi.fn(async()=>({tracks:[{...seed,id:'metadata-seed'}],albums:[],artists:[],playlists:[]})),
      radio:vi.fn(async()=>[{...related,id:'metadata-foreign'}])};
    const search=vi.fn(async()=>({tracks:[related],albums:[],artists:[],playlists:[]}));
    const deezer=vi.fn(async()=>[row(1,21,'Unmatched')].map(entry=>({id:'deezer:'+entry.id,title:entry.title,artist:entry.artist})));
    await expect(fetchEclipseRecommendations({search},seed,metadata,undefined,undefined,undefined,'related',{deezer}))
      .resolves.toEqual({kind:'related',tracks:[related]});
    expect(deezer).toHaveBeenCalledTimes(1);
    expect(metadata.radio).toHaveBeenCalledTimes(1);
  });

  it('uses the existing fallback when the new provider is down, but never when AutoMix is off',async()=>{
    const deezer=vi.fn(async()=>{throw Error('offline');});
    const albumTrack={...seed,id:'b-side',title:'Another Song'};
    const search=vi.fn(async()=>({tracks:[albumTrack],albums:[],artists:[],playlists:[]}));
    await fetchEclipseRecommendations({search},seed,undefined,undefined,undefined,undefined,'same',{deezer});
    expect(deezer).not.toHaveBeenCalled();
    await expect(fetchEclipseRecommendations({search},seed,undefined,undefined,undefined,undefined,'related',{deezer}))
      .resolves.toMatchObject({kind:'artist',tracks:expect.arrayContaining([albumTrack])});
    expect(deezer).toHaveBeenCalledTimes(1);
  });
});
