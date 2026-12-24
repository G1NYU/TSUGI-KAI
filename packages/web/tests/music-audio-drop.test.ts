import { describe, expect, it } from 'vitest';
import { droppedMusicFiles,isMusicAudioFile } from '../src/lib/music/audio-drop';

describe('explicit Music audio drops', () => {
  const song = new File(['audio'],'live-set.flac');
  const cover = new File(['image'],'cover.jpg');
  it('accepts audio by MIME or extension without enqueuing sidecars', async () => {
    expect(isMusicAudioFile(new File(['x'],'stream',{type:'audio/ogg'}))).toBe(true);
    expect(await droppedMusicFiles({files:[song,cover],items:[]} as unknown as DataTransfer)).toEqual([song]);
  });
  it('walks an explicitly dropped directory then stops when its reader is done', async () => {
    const file = (value:File)=>({isFile:true,file:(accept:(file:File)=>void)=>accept(value)});
    const batches = [[file(song),file(cover)],[]];
    const dir = { isDirectory:true, createReader:()=>({readEntries:(accept:(rows:unknown[])=>void)=>accept(batches.shift()??[])}) };
    const transfer={files:[],items:[{kind:'file',webkitGetAsEntry:()=>dir}]};
    expect(await droppedMusicFiles(transfer as unknown as DataTransfer)).toEqual([song]);
  });
});
