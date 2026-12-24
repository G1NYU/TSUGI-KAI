import {describe,expect,it} from 'vitest';
import {reportedAddonStreamTags as tags} from '../src/lib/hosts/shell/watch-stream-tags';

describe('reported addon stream tags',()=>{
  it('never derives availability, audio or size from transport or resolution alone',()=>{
    expect(tags({name:'1080p direct HTTPS'})).toEqual({audio:[],sizeBytes:undefined,size:undefined,cache:undefined});
  });
  it('uses explicit multi-line provider audio, size and cache labels',()=>{
    expect(tags({name:'1080p HEVC',detail:'TrueHD Atmos\n8.5 GB | Cached'})).toEqual({audio:['Atmos','TrueHD'],sizeBytes:8500000000,size:'5-to-15',cache:'cached'});
    expect(tags({name:'720p AAC',detail:'700 MB | not cached'})).toEqual({audio:['AAC'],sizeBytes:700000000,size:'under-1',cache:'uncached'});
  });
  it('distinguishes audio families without duplicate parent codecs',()=>{
    expect(tags({name:'DTS-HD 5.1'}).audio).toEqual(['DTS-HD']);
    expect(tags({name:'DTS:X / E-AC-3'}).audio).toEqual(['DTS:X','E-AC-3']);
    expect(tags({name:'DD+ AC3'}).audio).toEqual(['E-AC-3','AC-3']);
  });
  it('normalizes byte units and keeps exact range boundaries',()=>{
    expect(tags({name:'1 GiB'}).sizeBytes).toBe(1073741824);
    expect(tags({name:'5 GB 5000 MB'}).size).toBe('5-to-15');
    expect(tags({name:'15 GB'}).size).toBe('15-plus');
    expect(tags({name:'1 GB'}).size).toBe('1-to-5');
  });
  it('does not guess when sizes conflict or are ambiguous bitrates',()=>{
    for(const name of ['1,024 MB','12 GB/s','12 Gb','1 GB / 2 GB','1080p 720p'])expect(tags({name}).sizeBytes,name).toBeUndefined();
  });
  it('does not convert negative or conflicting cache labels into a positive hit',()=>{
    expect(tags({name:'Uncached'}).cache).toBe('uncached');
    expect(tags({name:'Cached / not cached'}).cache).toBeUndefined();
    expect(tags({name:'not in cache'}).cache).toBe('uncached');
  });
});


import {reportedStreamBadges,parseStreamBadgeManifest,publicBadgeManifest,readStreamSelectorPreferences,writeStreamSelectorPreferences,ELITE_BADGES_MANIFEST} from '../src/lib/hosts/shell/watch-stream-badges';
const badgeFixture=(name:string,detail?:string)=>({name,detail,supported:true,reason:'direct-https' as const,language:null});
describe('stream selector badge packs',()=>{
  it('uses reported technical tokens without changing original strings',()=>{
    const row=badgeFixture('4K  |  DV • HEVC','Release WEB-DL 10bit\n  DDP5.1 Atmos • 3.75 GB');
    const before=JSON.stringify(row);
    expect(reportedStreamBadges(row)).toEqual(expect.arrayContaining(['4k-ultra-hd','dolby-vision','hevc','webdl','10bit','dolby-atmos','dolby-digital-plus','51-audio']));
    expect(JSON.stringify(row)).toBe(before);
    expect(reportedStreamBadges(badgeFixture('Direct stream','Unknown characteristics'))).toEqual([]);
    expect(reportedStreamBadges(badgeFixture('DDP7.1'))).toContain('71-audio');
    expect(reportedStreamBadges(badgeFixture('DDP2.0'))).toContain('20-audio');
    expect(reportedStreamBadges(badgeFixture('1080p 720p HDR10+ SDR'))).toEqual([]);
  });
  it('imports only known enabled technical IDs and public raster references',()=>{
    const png='https://raw.githubusercontent.com/leonevz/Elite-Badges/main/Badges/4k_ultra_hd.png';
    const pack={filters:[{id:'4k-ultra-hd',type:'filter',isEnabled:true,imageURL:png,pattern:'(a+)+$'},{id:'unknown',type:'filter',isEnabled:true,imageURL:png},{id:'hevc',type:'filter',isEnabled:true,imageURL:'https://localhost/a.png'}]};
    expect(parseStreamBadgeManifest(JSON.stringify(pack))).toEqual({'4k-ultra-hd':png});
    expect(parseStreamBadgeManifest(JSON.stringify({filters:[pack.filters[0],pack.filters[0]]}))).toBeNull();
    expect(publicBadgeManifest(ELITE_BADGES_MANIFEST)).toBe(ELITE_BADGES_MANIFEST);
    for(const url of ['http://raw.githubusercontent.com/a/b/main/a.json','https://raw.githubusercontent.com/a/b/main/a.json?key=x','https://localhost/a.json','https://raw.githubusercontent.com/a/b/main/a.svg'])expect(publicBadgeManifest(url)).toBeUndefined();
  });
  it('defaults to the original formatter and keeps preferences isolated by profile',()=>{
    const data=new Map<string,string>();
    const store={getItem:(key:string)=>data.get(key)??null,setItem:(key:string,value:string)=>{data.set(key,value);}};
    expect(readStreamSelectorPreferences(1,store)).toEqual({layout:'formatter',badges:false,images:{}});
    expect(writeStreamSelectorPreferences(1,{layout:'details',badges:true,images:{}},store)).toBe(true);
    expect(readStreamSelectorPreferences(1,store)).toEqual({layout:'details',badges:true,images:{}});
    expect(readStreamSelectorPreferences(2,store)).toEqual({layout:'formatter',badges:false,images:{}});
  });
});
