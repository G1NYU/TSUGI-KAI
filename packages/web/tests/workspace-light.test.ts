import {describe,expect,it} from 'vitest';
import {workspaceLightColor} from '../src/lib/artwork/workspace-light';
describe('workspace atmosphere',()=>{
  it('keeps bounded, restrained and valid artwork lighting',()=>{
    expect(workspaceLightColor(18.4)).toBe('hsl(18 29% 42%)');
    expect(workspaceLightColor(359.9)).toBe('hsl(0 29% 42%)');
    for(const value of [null,NaN,Infinity,-1,360])expect(workspaceLightColor(value)).toBeUndefined();
  });
});
