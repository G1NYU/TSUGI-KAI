import { describe, expect, it, vi } from 'vitest';
import { deezerSearchTracks, type DeezerLookup } from '../src/lib/music/deezer-radio';
import { fetchDiscoverySuggestions } from '../src/lib/music/suggestions';

const seed={id:'addon-seed',title:'Start of Something New',artist:'TRoy',album:'High School Musical',artworkURL:'https://example.test/cover.webp'};
const candidate=(title:string,artist='High School Musical Cast',album=seed.album)=>({id:title,title,artist,album});
const ending=candidate("We're All In This Together");

describe('Discover metadata fallback',()=>{
  it('finds the soundtrack across cast credits, rejecting sequels, covers, and duplicates',async()=>{
    const source=vi.fn(async()=>[
      candidate(seed.title,'Troy'),ending,{...ending,id:'second-release'},
      candidate("What I've Been Looking For",'Lucas Grabeel'),
      candidate('Bet On It','Zac Efron','High School Musical 2 (Original Soundtrack)'),
      candidate("We're All In This Together (Karaoke)"),
    ]);
    await expect(fetchDiscoverySuggestions(seed,source,new AbortController().signal)).resolves.toEqual([
      {...ending,artworkURL:seed.artworkURL},{...candidate("What I've Been Looking For",'Lucas Grabeel'),artworkURL:seed.artworkURL},
    ]);
    expect(source).toHaveBeenCalledOnce();
    expect(source).toHaveBeenCalledWith(seed.album,expect.any(AbortSignal),'album');
  });

  it('does not trust a same-name compilation or same name artist unless the selected recording is present',async()=>{
    const otherAlbum=candidate('Other song','Different artist','Greatest Hits');
    const otherArtist=candidate('Unrelated','Eve','A different album');
    const lookup=vi.fn(async (_query:string,_signal:AbortSignal,field:string)=>[field==='album'?otherAlbum:otherArtist]);
    await expect(fetchDiscoverySuggestions({...seed,artist:'Eve',album:'Greatest Hits'},lookup,new AbortController().signal))
      .resolves.toEqual([]);
    expect(lookup.mock.calls).toHaveLength(2);
  });

  it('normalizes only Deezer public metadata and preserves cancellation',async()=>{
    const read=vi.fn(async (_query:DeezerLookup)=>[{...ending,id:42,preview:'https://should-not-play.test'}]);
    const controller=new AbortController();
    await expect(deezerSearchTracks('album:"High School Musical"',read,controller.signal)).resolves.toEqual([
      {id:'deezer:42',title:ending.title,artist:ending.artist,album:ending.album},
    ]);
    controller.abort();
    await expect(fetchDiscoverySuggestions(seed,vi.fn(async()=>[]),controller.signal)).rejects.toMatchObject({name:'AbortError'});
  });
});
