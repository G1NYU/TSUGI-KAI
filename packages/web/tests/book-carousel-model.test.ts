import { describe,expect,it } from 'vitest';
import { clampShelf,shelfDimensions,shelfEase,shelfGeometry,shelfOpening,shelfOpenness } from '../src/app/read/book-carousel-model';

describe('Cue Books shelf geometry',()=>{
  it('uses the supplied desktop geometry and fits a two-leaf spread inside compact widths',()=>{
    expect(shelfDimensions(2048)).toEqual({scale:1,cover:240,gap:80});
    for(const width of [250,320,350,440]){
      const {scale,cover}=shelfDimensions(width);
      expect(2*cover+24*scale).toBeLessThan(width);
    }
    expect(clampShelf(4,0)).toBe(0);
    expect(clampShelf(-5,1)).toBe(0);
  });
  it('expands only the nearest two spines and centers the camera on a completed move',()=>{
    const depths=[36,25,48,30],cover=240,gap=80,g=shelfGeometry(depths,cover,gap);
    for(const position of [0,.3,.5,1,1.3,1.9,2,3]){
      const widths=depths.map((depth,index)=>depth+shelfOpenness(index,position)*(cover-depth));
      for(let index=0;index<depths.length;index++){
        const prefix=widths.slice(0,index).reduce((sum,w)=>sum+w+gap,0);
        expect(g.left(index,position)).toBeCloseTo(prefix,8);
      }
      const floor=Math.floor(position),next=Math.min(depths.length-1,floor+1),f=position-floor;
      const center=(index:number)=>g.left(index,position)+widths[index]/2;
      expect(g.camera(position)).toBeCloseTo(center(floor)*(1-f)+center(next)*f,8);
    }
    expect(shelfEase(.5)).toBe(.5);expect(shelfOpenness(1,1)).toBe(1);expect(shelfOpenness(1,2)).toBe(0);
    expect(shelfGeometry([],cover,gap).camera(0)).toBe(0);
  });
  it('centers a fitting collection, clamps a finite overflow and keeps its visible window bounded',()=>{
    const depths=Array.from({length:13},(_,i)=>25+(i*7)%30),g=shelfGeometry(depths,240,80);
    for(const position of [0,.5,2,6,12]){
      const end=g.left(12,position)+g.expandedWidth(12,position);
      expect(g.balancedCamera(position,1912,48)).toBeCloseTo(end/2,8);
      expect(g.visibleRange(position,1912,48)).toEqual([0,13]);
    }
    const long=shelfGeometry(Array(1000).fill(25),240,80);
    expect(long.balancedCamera(0,1912,48)).toBe(908);
    const end=long.left(999,999)+long.expandedWidth(999,999);
    expect(long.balancedCamera(999,1912,48)).toBe(end-908);
    for(const position of [0,500,999]){
      const [lo,hi]=long.visibleRange(position,1912,48);
      expect(lo).toBeLessThanOrEqual(position);
      expect(hi).toBeGreaterThan(position);
      expect(hi-lo).toBeLessThan(28);
    }
  });
  it('raises the real book first, then swings the hinged cover',()=>{
    expect(shelfOpening(0)).toEqual({rise:0,swing:0});
    expect(shelfOpening(.25)).toEqual({rise:.5,swing:0});
    expect(shelfOpening(.5)).toEqual({rise:1,swing:0});
    expect(shelfOpening(.75)).toEqual({rise:1,swing:.5});
    expect(shelfOpening(1)).toEqual({rise:1,swing:1});
  });
});
