import {describe,expect,it} from 'vitest';
import {chooseDirectNextVersion,choosePreferredVersion,preferredFormat,readPreferredVersion,writePreferredVersion,rememberSelectedVersion,readContinuityPreference,readRememberedVersion,clearContinuityPreference} from '../src/lib/hosts/shell/watch-version-preference';
import type {AddonOption,AddonStreamGroup} from '../src/lib/hosts/shell/stremio';
import {reconcileProgressiveStreamGroups,streamSelectionMatches} from '../src/lib/hosts/shell/watch-stream-progress';

const row=(name:string,supported=true):AddonOption=>({name,supported,reason:supported?'direct-https':'unsupported-transport',language:null});
const group=(sourceId:number,rows:AddonOption[]):AddonStreamGroup=>({sourceId,options:{reviewId:sourceId+10,rows}});
const scope={profileId:1,mediaType:'series',itemId:'tt123456'};
const pref=preferredFormat(2,row('1080p HEVC WEB-DL'))!;
function storage(){
  const map=new Map<string,string>();
  return {getItem:(k:string)=>map.get(k)??null,setItem:(k:string,v:string)=>{map.set(k,v);},map};
}
describe('Watch preferred formats',()=>{
  it('uses only an exact supported source/format match and preserves the native index',()=>{
    const groups=[group(1,[row('1080p HEVC WEB-DL')]),group(2,[row('720p HEVC WEB-DL'),row('1080p HEVC WEB-DL',false),row('1080p HEVC WEB-DL')])];
    expect(choosePreferredVersion(groups,pref)).toEqual({result:groups[1].options,index:2});
    expect(choosePreferredVersion([group(1,[row('1080p HEVC WEB-DL')])],pref)).toBeUndefined();
    expect(choosePreferredVersion([group(2,[row('1080p HEVC WEB-DL'),row('1080p HEVC WEB-DL')])],pref)).toBeUndefined();
    expect(choosePreferredVersion([group(2,[row('1080p AVC WEB-DL')])],pref)).toBeUndefined();
    expect(preferredFormat(2,row('1080p 720p HEVC'))).toBeNull();
    expect(preferredFormat(2,row('Direct HTTPS'))).toBeNull();
  });
  it('plays an exact match ahead of a close one and preserves the native index',()=>{
    const groups=[group(2,[row('1080p AVC WEB-DL'),row('1080p HEVC WEB-DL')])];
    expect(chooseDirectNextVersion(groups,pref)).toMatchObject({result:groups[0].options,index:1});
  });
  it('accepts a unique same-addon resolution match when one known format detail differs',()=>{
    const groups=[group(1,[row('1080p HEVC WEB-DL')]),group(2,[row('720p HEVC WEB-DL'),row('1080p AVC WEB-DL')])];
    expect(chooseDirectNextVersion(groups,pref)).toMatchObject({result:groups[1].options,index:1});
    expect(chooseDirectNextVersion([group(2,[row('1080p HEVC BluRay')])],pref)).toBeDefined();
    for(const streams of [
      [group(1,[row('1080p AVC WEB-DL')])],
      [group(2,[row('1080p AVC BluRay')])],
      [group(2,[row('1080p HEVC')])],
      [group(2,[row('1080p AVC WEB-DL'),row('1080p HEVC BluRay')])],
      [group(2,[row('1080p HEVC WEB-DL'),row('1080p HEVC WEB-DL'),row('1080p AVC WEB-DL')])],
    ])expect(chooseDirectNextVersion(streams,pref)).toBeUndefined();
  });
  it('with no remembered format plays only a sole supported stream',()=>{
    expect(chooseDirectNextVersion([group(2,[row('Unavailable',false),row('Unspecified')])],null)).toMatchObject({index:1});
    expect(chooseDirectNextVersion([group(2,[row('HD'),row('SD')])],null)).toBeUndefined();
  });
  it('supports explicitly reported PAL DVD resolution without guessing an ambiguous format',()=>{
    const stream=row('576p HEVC DVDRip');
    expect(preferredFormat(2,stream)).toEqual({sourceId:2,quality:'576p',codec:'HEVC',edition:'DVDRip'});
    expect(preferredFormat(2,row('576p 480p DVD-Rip'))).toBeNull();
    const store=storage(),value=preferredFormat(2,stream)!;
    expect(writePreferredVersion(scope,value,store)).toBe(true);
    expect(readPreferredVersion(scope,store)).toEqual(value);
  });
  it('persists only technical fields for the exact profile and title',()=>{
    const store=storage();
    const selected=preferredFormat(2,row('1080p HEVC WEB-DL https://fixture.invalid/private'))!;
    expect(writePreferredVersion(scope,selected,store)).toBe(true);
    expect(readPreferredVersion(scope,store)).toEqual(pref);
    expect(readPreferredVersion({...scope,profileId:2},store)).toBeNull();
    expect(readPreferredVersion({...scope,itemId:'tt654321'},store)).toBeNull();
    expect([...store.map.values()].join('')).not.toContain('https://');
    expect(writePreferredVersion(scope,null,store)).toBe(true);
    expect(readPreferredVersion(scope,store)).toBeNull();
  });
  it('remembers ordinary selection across episodes and never falls back to another source when ambiguous',()=>{
    const store=storage();
    expect(rememberSelectedVersion(scope,2,row('Episode one 1080p HEVC WEB-DL'),store)).toBe(true);
    const remembered=readContinuityPreference(scope,store)!;
    expect(remembered).toEqual(pref);
    const groups=[group(1,[row('1080p HEVC WEB-DL')]),group(2,[row('720p HEVC WEB-DL'),row('Episode two 1080p HEVC WEB-DL')])];
    expect(choosePreferredVersion(groups,remembered)).toEqual({result:groups[1].options,index:1});
    expect(choosePreferredVersion([groups[0]],remembered)).toBeUndefined();
    expect(choosePreferredVersion([group(2,[row('1080p HEVC WEB-DL'),row('1080p HEVC WEB-DL')])],remembered)).toBeUndefined();
    expect(readContinuityPreference({...scope,profileId:2},store)).toBeNull();
    expect(readContinuityPreference({...scope,itemId:'tt654321'},store)).toBeNull();
  });
  it('remembers a provider even with unknown format, and preserves explicit pins',()=>{
    const store=storage();
    expect(rememberSelectedVersion(scope,2,row('https://fixture.invalid/private'),store)).toBe(true);
    expect(readRememberedVersion(scope,store)).toEqual({sourceId:2});
    const groups=[group(1,[row('720p')]),group(2,[row('Direct HTTPS'),row('1080p',false)])];
    expect(choosePreferredVersion(groups,readContinuityPreference(scope,store)!)).toEqual({result:groups[1].options,index:0});
    expect(writePreferredVersion(scope,pref,store)).toBe(true);
    expect(rememberSelectedVersion(scope,1,row('720p'),store)).toBe(true);
    expect(readContinuityPreference(scope,store)).toEqual(pref);
    expect(rememberSelectedVersion({...scope,mediaType:'movie'},2,row('720p'),store)).toBe(false);
    expect(rememberSelectedVersion(scope,3,row('720p',false),store)).toBe(false);
    expect([...store.map.values()].join('')).not.toContain('https://');
    expect(clearContinuityPreference(scope,store)).toBe(true);
    expect(readContinuityPreference(scope,store)).toBeNull();
  });
  it('fails closed on corrupt state, unavailable storage and invalid identities',()=>{
    const store=storage();
    store.map.set('tsugi-watch-preferred-version-v1:1','{bad');
    expect(readPreferredVersion(scope,store)).toBeNull();
    expect(writePreferredVersion(scope,pref,store)).toBe(true);
    expect(readPreferredVersion(scope,store)).toEqual(pref);
    expect(writePreferredVersion({...scope,itemId:'https://fixture.invalid/'},pref,store)).toBe(false);
    expect(writePreferredVersion(scope,pref,{...store,setItem:()=>{throw Error('quota');}})).toBe(false);
  });
});

describe('Progressive stream snapshots',()=>{
  it('binds cue selection to the current source, exact review, index and supported row',()=>{
    const original=group(2,[row('576p HEVC DVDRip'),row('1080p AVC')]);
    const selection={sourceId:2,reviewId:original.options!.reviewId,index:1,row:original.options!.rows[1]};
    expect(streamSelectionMatches(structuredClone(original),1,selection)).toBe(true);
    expect(streamSelectionMatches(original,0,selection)).toBe(false);
    expect(streamSelectionMatches({...original,sourceId:3},1,selection)).toBe(false);
    expect(streamSelectionMatches({...original,options:{...original.options!,reviewId:999}},1,selection)).toBe(false);
    expect(streamSelectionMatches({...original,options:{...original.options!,rows:[row('576p HEVC DVDRip'),row('1080p AVC',false)]}},1,selection)).toBe(false);
    expect(streamSelectionMatches({...original,options:{...original.options!,rows:[row('576p HEVC DVDRip'),{...row('1080p AVC'),detail:'new description'}]}},1,selection)).toBe(false);
    expect(streamSelectionMatches({...original,options:null},1,selection)).toBe(false);
  });
  it('retains the same state and exact group references over unchanged polls',()=>{
    const first=group(1,[row('1080p HEVC')]),failed:AddonStreamGroup={sourceId:3,options:null,error:'network'};
    const initial=[first,failed];
    expect(reconcileProgressiveStreamGroups(null,initial)).toBe(initial);
    expect(reconcileProgressiveStreamGroups(initial,structuredClone(initial))).toBe(initial);
    const second=group(2,[row('720p')]);
    const next=reconcileProgressiveStreamGroups(initial,structuredClone([first,second,failed]));
    expect(next).not.toBe(initial);
    expect(next[0]).toBe(first);
    expect(next[2]).toBe(failed);
    const reordered=reconcileProgressiveStreamGroups(next,structuredClone([second,first,failed]));
    expect(reordered[0]).toBe(next[1]);
    expect(reordered[1]).toBe(first);
    expect(reconcileProgressiveStreamGroups(next,structuredClone([failed]))[0]).toBe(failed);
  });
  it('never suppresses changed review IDs, formatter text, support or errors',()=>{
    const first=group(1,[row('1080p HEVC')]),failed:AddonStreamGroup={sourceId:3,options:null,error:'network'};
    const initial=[first,failed];
    for(const update of [
      {...first,options:{...first.options!,reviewId:999}},
      {...first,options:{...first.options!,rows:[{...first.options!.rows[0],detail:'New formatter text'}]}},
      {...first,options:{...first.options!,rows:[row('1080p HEVC',false)]}},
      {...first,options:null,error:'rate'}
    ]){
      expect(reconcileProgressiveStreamGroups(initial,[update,failed])[0]).toBe(update);
    }
    const error={...failed,error:'rate'};
    expect(reconcileProgressiveStreamGroups(initial,[first,error])[1]).toBe(error);
  });
  it('publishes a large unchanged snapshot only once across repeated polls',()=>{
    const groups=Array.from({length:12},(_,i)=>group(i+1,Array.from({length:256},(_,j)=>row('1080p HEVC fixture '+j))));
    let previous:AddonStreamGroup[]|null=null,updates=0;
    for(let i=0;i<80;i++){
      const next=reconcileProgressiveStreamGroups(previous,structuredClone(groups));
      if(next!==previous)updates++;
      previous=next;
    }
    expect(updates).toBe(1);
  });
});
