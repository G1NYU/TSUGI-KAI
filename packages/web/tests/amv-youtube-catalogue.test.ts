import { afterEach, describe, expect, it, vi } from 'vitest';
import { normalizeAmvTitle, parseYouTubeAmvs, searchYouTubeAmvs, youtubeAmvEmbedUrl, youtubeAmvSearchUrl } from '../src/lib/amv-youtube-catalogue';

afterEach(() => vi.unstubAllGlobals());
vi.mock('../src/lib/hosts/shell/bridge', () => ({ appBridge: () => window.aiostreamsApp }));

function stubBridge(amvCatalogue = true) {
  type Message = {type:string; request:string; operation?:string; value?:string; data?:unknown; error?:string};
  let subscriber: ((message: Message) => void) | undefined;
  const bridge = {
    amvCatalogue,
    send: vi.fn(),
    subscribe: vi.fn((listen: (message: Message) => void) => {
      subscriber = listen;
      return () => { subscriber = undefined; };
    }),
  };
  vi.stubGlobal('window', { aiostreamsApp: bridge });
  return { bridge, respond: (message: Message) => subscriber?.(message) };
}

describe('keyless AMV catalogue', () => {
  const valid = {id:'12345abcdef',title:'Frieren edit',creator:'Fixture Creator',anime:'Frieren'};
  it('uses exact public video identities and escapes search text for external fallback', () => {
    expect(youtubeAmvEmbedUrl(valid.id)).toBe('https://www.youtube.com/embed/12345abcdef');
    expect(()=>youtubeAmvEmbedUrl('bad?format=1')).toThrow('amv-input');
    expect(youtubeAmvSearchUrl('Frieren: Journey','amv')).toBe('https://www.youtube.com/results?search_query=Frieren%3A%20Journey%20AMV');
    expect(normalizeAmvTitle(' Frieren   and Friends ')).toBe('Frieren and Friends');
    expect(normalizeAmvTitle('Frieren|unrelated')).toBe('');
  });

  it('drops invalid, duplicate, cross-search and unsafe fields', () => {
    expect(parseYouTubeAmvs([valid,valid,{...valid,id:'a1234567890',anime:'Other'},{...valid,id:'a1234567891',title:'Bad\u202e'}, {...valid,id:'a1234567892',url:'https://example.org/a'}], 'Frieren')).toEqual([valid,{...valid,id:'a1234567892'}]);
    expect(()=>parseYouTubeAmvs(Array(13).fill(valid),'Frieren')).toThrow('amv-response');
  });

  it('submits one literal native request without a key and ignores other replies', async () => {
    const {bridge,respond}=stubBridge();
    const result=searchYouTubeAmvs({anime:' Frieren ',kind:'edit',signal:new AbortController().signal});
    expect(bridge.send).toHaveBeenCalledTimes(1);
    const call=bridge.send.mock.calls[0][0];
    expect(call).toEqual({type:'youtube-music-request',request:expect.stringMatching(/^amv-/),operation:'amv-search',value:'edit:Frieren'});
    respond({type:'youtube-music-result',request:'different',data:[]});
    respond({type:'youtube-music-result',request:call.request,data:[valid]});
    await expect(result).resolves.toEqual([valid]);
  });

  it('cancels only the matching worker, and fails cleanly when native search is unavailable', async () => {
    const {bridge}=stubBridge();
    const abort=new AbortController();
    const result=searchYouTubeAmvs({anime:'Frieren',kind:'amv',signal:abort.signal});
    abort.abort();
    await expect(result).rejects.toMatchObject({name:'AbortError'});
    const request=bridge.send.mock.calls[0][0].request;
    expect(bridge.send).toHaveBeenLastCalledWith({type:'youtube-music-request',request,operation:'amv-stop',value:''});
    const unsupported=stubBridge(false);
    await expect(searchYouTubeAmvs({anime:'Frieren',kind:'amv',signal:new AbortController().signal})).rejects.toThrow('amv-not-supported');
    expect(unsupported.bridge.send).not.toHaveBeenCalled();
  });
});
