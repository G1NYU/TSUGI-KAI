import {describe,it,expect} from 'vitest';
import {subtitleMatch,canAutoSelectSubtitle,validatedStyle,readSubtitlePresets,orderedSubtitleSources,DEFAULT_SUBTITLE_STYLE} from '../src/lib/subtitles/studio';
const reference=Array.from({length:50},(_,i)=>({startMs:i*2300+(i*i%23)*113,endMs:i*2300+(i*i%23)*113+500+(i%11)*101})).sort((a,b)=>a.startMs-b.startMs);
describe('Subtitle studio',()=>{
  it('measures exact overlap without fabricating a score',()=>{
    expect(subtitleMatch(null,reference)).toBeNull();
    expect(subtitleMatch(reference.slice(0,5),reference)).toBeNull();
    expect(subtitleMatch(reference,[])).toBeNull();
    const match=subtitleMatch(reference,reference);
    expect(match?.percent).toBe(100);
    expect(Math.abs(match?.delayMs??999)).toBeLessThanOrEqual(150);
  });
  it('does not present an offset subtitle as already synchronized',()=>{
    const match=subtitleMatch(reference,reference.map(s=>({startMs:s.startMs+1800,endMs:s.endMs+1800})));
    expect(match?.percent).toBeLessThan(85);
    expect(canAutoSelectSubtitle(match)).toBe(false);
    expect(canAutoSelectSubtitle(null)).toBe(false);
    expect(canAutoSelectSubtitle({percent:100,delayMs:1800,ratio:1,confident:true,referenceLines:50})).toBe(false);
    expect(canAutoSelectSubtitle({percent:100,delayMs:0,ratio:1,confident:false,referenceLines:50})).toBe(false);
    expect(canAutoSelectSubtitle({percent:95,delayMs:100,ratio:1,confident:true,referenceLines:50})).toBe(true);
  });
  it('bounds imported style and preset values',()=>{
    expect(validatedStyle({customFont:'Inter Display',textColor:'#123456',scalePercent:145,position:999,shadowOpacity:-1,outlineThickness:20})).toEqual({...DEFAULT_SUBTITLE_STYLE,customFont:'Inter Display',textColor:'#123456',scalePercent:145});
    expect(validatedStyle({customFont:'bad;url(evil)',textColor:'invalid'})).toEqual(DEFAULT_SUBTITLE_STYLE);
    expect(readSubtitlePresets('not-json')).toEqual([]);
    expect(readSubtitlePresets(JSON.stringify([{name:'Cinema',style:{scalePercent:120}}]))).toEqual([{name:'Cinema',style:{...DEFAULT_SUBTITLE_STYLE,scalePercent:120}}]);
  });
  it('honors provider priority and disabled sources',()=>{
    const sources=[{sourceId:1,name:'First'},{sourceId:2,name:'Second'},{sourceId:3,name:'Third'}];
    const policy={order:[3,2,1],disabled:[2]};
    expect(orderedSubtitleSources(sources,policy).map(s=>s.sourceId)).toEqual([3,1]);
    expect(orderedSubtitleSources(sources,policy,true).map(s=>s.sourceId)).toEqual([3,2,1]);
  });
});
