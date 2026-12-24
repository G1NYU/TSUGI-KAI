import {describe,expect,it} from 'vitest';
import {largerDiscoverCover} from '../src/lib/music/discover-artwork';

const original='https://is1-ssl.mzstatic.com/image/thumb/Music125/v4/album/test.jpg/100x100bb.jpg';
describe('larger Discover cover',()=>{
  it('only changes the resolution of an unsigned Apple cover',()=>{
    expect(largerDiscoverCover(original)).toBe(original.replace('100x100','1200x1200'));
  });
  it.each([
    original+'?token=abc',original+'#preview',original.replace('https:','http:'),original.replace('100x100','1600x1600'),
    original.replace('100x100','100x200'),original.replace('mzstatic.com','example.com'),'/local/cover.png',
  ])('preserves %s',(value)=>expect(largerDiscoverCover(value)).toBe(value));
});
