import { describe, expect, it } from 'vitest';
import { expressiveSliderGeometry } from '../../ui/src/slider/expressive';

describe('Expressive settings slider geometry', () => {
  it('clamps both limits and non-finite or degenerate ranges', () => {
    expect(expressiveSliderGeometry(-1000, 1000, -2000, 50).ratio).toBe(0);
    expect(expressiveSliderGeometry(-1000, 1000, 2000, 50).ratio).toBe(1);
    expect(expressiveSliderGeometry(-1000, 1000, 0, 50).ratio).toBe(.5);
    expect(expressiveSliderGeometry(5, 5, 10, 1)).toEqual({ratio:0,ticks:[]});
    expect(expressiveSliderGeometry(0, 100, NaN, 1).ratio).toBe(0);
  });
  it('renders only real increments and correctly classifies active ticks', () => {
    expect(expressiveSliderGeometry(0,4,2,1).ticks).toEqual([
      {at:0,active:true},{at:.25,active:true},{at:.5,active:true},{at:.75,active:false},{at:1,active:false},
    ]);
    const result=expressiveSliderGeometry(.1,.5,.3,.1);
    expect(result.ticks).toHaveLength(5);
    expect(result.ticks.map(t=>t.active)).toEqual([true,true,true,false,false]);
    expect(result.ticks.at(-1)?.at).toBe(1);
    expect(expressiveSliderGeometry(0,10,9,3).ticks.at(-1)?.at).toBe(.9);
  });
  it('does not spawn dense markers for continuous ranges', () => {
    expect(expressiveSliderGeometry(0,100,30,1).ticks).toEqual([]);
    expect(expressiveSliderGeometry(40,480,120,40).ticks).toHaveLength(12);
    expect(expressiveSliderGeometry(0,1,.5,undefined).ticks).toEqual([]);
    expect(expressiveSliderGeometry(0,1,.5,NaN).ticks).toEqual([]);
  });
});
