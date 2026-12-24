import { describe, expect, it } from 'vitest';
import { vaultTarget, vaultResponseAllowed } from '../src/app/vault/transfer';
describe('Vault direct file validation',()=>{
  it('accepts direct HTTPS book and audio links',()=>{
    expect(vaultTarget('https://example.org/a%20book.epub').name).toBe('a book.epub');
    expect(vaultTarget('https://example.org/track.mp3?key=example').extension).toBe('mp3');
  });
  it('rejects non-HTTPS, credentials, unsupported formats and reserved Windows names',()=>{
    for(const url of ['http://example.org/a.pdf','https://a:b@example.org/a.pdf','https://example.org/file.exe','https://example.org/CON.pdf','https://example.org/']) expect(()=>vaultTarget(url)).toThrow();
  });
  it('rejects HTML and mismatched content types',()=>{
    expect(vaultResponseAllowed('pdf','application/pdf')).toBe(true);
    expect(vaultResponseAllowed('epub','text/html')).toBe(false);
    expect(vaultResponseAllowed('mp3','application/pdf')).toBe(false);
  });
});

import { isVaultPlaylistOnly, readVaultPlaylist, vaultPlaylistLink } from '../src/app/vault/youtube-playlist';
import { youtubeVaultTrackJob } from '../src/app/vault/native-job';
const playlistId = 'PLfixture123456789';
const playlistShape = {
  id:playlistId, page:1, title:'Evening Drive', tracks:[
    {id:'abcdefghijk',position:1,title:'Track one',seconds:120},
    {id:'bcdefghijkl',position:3,title:'Track two',seconds:null},
  ],skipped:1,more:true,limited:false,
};
describe('Vault YouTube playlist intake',()=>{
  it('distinguishes playlist-only from a single video with playlist context',()=>{
    for (const host of ['www.youtube.com','music.youtube.com','m.youtube.com'])
      expect(vaultPlaylistLink('https://'+host+'/playlist?list='+playlistId+'&si=tracking')).toEqual({id:playlistId,hasTrack:false});
    expect(vaultPlaylistLink('https://www.youtube.com/watch?v=abcdefghijk&list='+playlistId)).toEqual({id:playlistId,hasTrack:true});
    expect(vaultPlaylistLink('https://youtu.be/abcdefghijk?list='+playlistId)).toEqual({id:playlistId,hasTrack:true});
    expect(isVaultPlaylistOnly('https://www.youtube.com/playlist?list=WL')).toBe(true);
    for(const url of [
      'https://evil.example/playlist?list='+playlistId,
      'https://www.youtube.com:404/playlist?list='+playlistId,
      'https://x:y@www.youtube.com/playlist?list='+playlistId,
      'https://www.youtube.com/redirect?list='+playlistId,
      'https://youtu.be/playlist?list='+playlistId,
      'https://www.youtube.com/playlist?list=RDAMVMabcdefghijk',
      'https://www.youtube.com/playlist?list='+playlistId+'&list='+playlistId,
      'https://www.youtube.com/playlist?list='+playlistId+'&v=abcdefghijk',
      'https://www.youtube.com/watch?v=abcdefghijk&v=bcdefghijkl&list='+playlistId,
    ]) expect(vaultPlaylistLink(url)).toBeNull();
  });
  it('sends an exact ID, preserves track order, and builds only native single-video jobs',async()=>{
    const signal=new AbortController().signal;
    const result=await readVaultPlaylist(async (operation,value,receivedSignal)=>{
      expect([operation,value,receivedSignal]).toEqual(['vpl-load','1:'+playlistId,signal]);
      return playlistShape;
    },playlistId,1,signal);
    expect(result.tracks.map(row=>row.position)).toEqual([1,3]);
    expect(result.tracks.map((row,index)=>youtubeVaultTrackJob(row.id,'vault-playlist-'+index,row.title).files[0].url)).toEqual([
      'https://www.youtube.com/watch?v=abcdefghijk','https://www.youtube.com/watch?v=bcdefghijkl',
    ]);
    expect(()=>youtubeVaultTrackJob('https://example.test/other','vault-playlist-1')).toThrow();
  });
  it('rejects crossed, malformed or oversized pages without leaking unexpected metadata',async()=>{
    const signal=new AbortController().signal;
    for(const data of [
      {...playlistShape,page:2},
      {...playlistShape,id:'PLdifferent123456789'},
      {...playlistShape,tracks:[...playlistShape.tracks,playlistShape.tracks[0]]},
      {...playlistShape,tracks:[{...playlistShape.tracks[0],position:101}]},
      {...playlistShape,tracks:[{...playlistShape.tracks[0],id:'https://example.test/other'}]},
      {...playlistShape,tracks:[{...playlistShape.tracks[0],title:'x\u202eexe'}]},
    ]) await expect(readVaultPlaylist(async()=>data,playlistId,1,signal)).rejects.toThrow();
    await expect(readVaultPlaylist(async()=>{throw Error('must not fetch');},playlistId,11,signal)).rejects.toThrow('playlist-target');
    const page=await readVaultPlaylist(async()=>({...playlistShape,token:'not-for-ui',tracks:[{...playlistShape.tracks[0],url:'https://example.test',token:'not-for-ui'}]}),playlistId,1,signal);
    expect(JSON.stringify(page)).not.toContain('not-for-ui');
  });
});

import { vaultClipboardLinks } from '../src/app/vault/clipboard-links';
describe('Vault clipboard intake',()=>{
  it('formats one supported URL or a whitelisted multiline batch without enqueuing anything',()=>{
    const track='https://youtu.be/abcdefghijk';
    const book='https://example.org/a%20book.epub';
    const playlist='https://music.youtube.com/playlist?list='+playlistId;
    expect(vaultClipboardLinks('  '+track+'\r\n')).toEqual({input:track,batch:false});
    expect(vaultClipboardLinks(playlist)).toEqual({input:playlist,batch:false});
    expect(vaultClipboardLinks(track+'\r\n \t'+book)).toEqual({input:track+'\n'+book,batch:true});
  });
  it('rejects private, unsupported, oversized, mixed-playlist or unrelated clipboard text as a whole',()=>{
    for(const text of [
      '', 'my password is sensitive', 'https://example.org/file.exe',
      'https://example.org/book.epub?token=example',
      'https://example.org/book.epub\nhttp://example.org/file.pdf',
      'https://example.org/book.epub\nhttps://www.youtube.com/playlist?list='+playlistId,
      Array.from({length:21},(_,n)=>'https://example.org/'+n+'.epub').join('\n'),
      ' '.repeat(40001),
    ]) expect(()=>vaultClipboardLinks(text)).toThrow();
  });
});
