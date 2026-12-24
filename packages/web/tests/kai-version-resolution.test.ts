import {describe,it,expect} from 'vitest';
import {versionResolution,versionText,compileQuery} from '../src/lib/versions';
import type {SourceInfo} from '../src/lib/jellyfin/types';
const source=(Name:string,resolution?:string):SourceInfo=>({Name,...(resolution===undefined?{}:{aiostreams:{name:Name,resolution,description:'fixture HEVC',addon:'fixture',visualTags:[],audioTags:[],audioChannels:[],languages:[],type:'http'}})});
describe('Kai exact version resolution filters',()=>{
  it('prefers structured metadata over contradictory labels',()=>{expect(versionResolution(source('720p label','2160p'))).toBe('4k'); expect(versionResolution(source('4K label','Unknown'))).toBe('unknown');});
  it('handles named quality only when unambiguous',()=>{expect(versionResolution(source('Original_1080p_HEVC'))).toBe('1080p');expect(versionResolution(source('4K UHD REMUX'))).toBe('4k');expect(versionResolution(source('1080p or 720p'))).toBe('unknown');expect(versionResolution(source('480p'))).toBe('sd');expect(versionResolution(source('4KB/s test'))).toBe('unknown');expect(versionResolution(source('Original title'))).toBe('unknown');});
  it('uses video dimensions, not audio dimensions',()=>{expect(versionResolution({Name:'file',MediaStreams:[{Type:'Audio'},{Type:'Video',Width:1920,Height:800}]})).toBe('1080p');});
  it('composes resolution and typed query without excluding unknown from All',()=>{const rows=[source('4K Remux','2160p'),source('1080p Encode','1080p'),source('Unknown')]; const typed=compileQuery('Remux')!;expect(rows.filter(s=>versionResolution(s)==='4k'&&typed(versionText(s)))).toEqual([rows[0]]);expect(rows.filter(s=>compileQuery('')!(versionText(s)))).toEqual(rows);});
});
