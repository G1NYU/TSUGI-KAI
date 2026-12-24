import { describe, expect, it, vi } from 'vitest';
import { loadAsianDrama, loadAsianDramaFeatured, type AsianDramaItem } from '../src/lib/hosts/shell/stremio';
import { chooseDramaFeature } from '../src/lib/watch-drama-feature';

const { ask }=vi.hoisted(()=>({ask:vi.fn()}));
vi.mock('../src/lib/hosts/shell/bridge',()=>({appBridge:()=>({stremioAddons:true}),ask}));

const day=86_400_000;
const now=Date.parse('2026-12-22');
const title=(id:string,releaseInfo:string,art='background'):AsianDramaItem=>({
  id, name:id, releaseInfo, mediaType:'series', originCountry:'KR', originalLanguage:'ko', genreIds:[18],
  ...(art?{[art]:'https://image.tmdb.org/t/p/w1280/demo.jpg'}:{}),
});

describe('Asian Drama featured title',()=>{
  it('rotates a stable top shortlist rather than selecting the archive winner',()=>{
    const archive=title('Nonstop','2000-09-10');
    const recent=Array.from({length:8},(_,index)=>title(`current-${index}`,'2025-02-01'));
    const rotation=Array.from({length:5},(_,index)=>chooseDramaFeature(recent,[archive],now+index*day)?.id);
    expect(new Set(rotation)).toEqual(new Set(recent.slice(0,5).map(item=>item.id)));
    expect(chooseDramaFeature(recent,[archive],now+15_000)?.id).toBe(rotation[0]);
  });

  it('prefers a wide current image, then a current poster or text-only current title',()=>{
    const entries=[title('poster','2026-12-15','poster'),title('art','2026-12-15'),title('text','2026-12-15','')];
    expect(chooseDramaFeature(entries,[],now)?.id).toBe('art');
    expect(chooseDramaFeature([entries[0],entries[2]],[],now)?.id).toBe('poster');
    expect(chooseDramaFeature([entries[2]],[],now)?.id).toBe('text');
  });

  it('uses aired premieres as fallback without promoting a classic or an upcoming title',()=>{
    const archive=title('Nonstop','2000-09-10');
    const future=title('Future','2027-01-03');
    const premiere=title('Premiere','2026-10-25');
    expect(chooseDramaFeature([],[archive,future,premiere],now)?.id).toBe('Premiere');
    expect(chooseDramaFeature([],[archive,future],now)).toBeUndefined();
  });
});

it('keeps archive and Featured reads separate, retaining the last good Featured shortlist only on transient refresh errors',async()=>{
  vi.useFakeTimers();
  try{
    vi.setSystemTime(new Date(now));
    const profileId=47;
    const page=(item:AsianDramaItem)=>({error:null,data:{profileId,originCountry:'KR',page:1,nextPage:null,items:[item]}});
    ask.mockResolvedValueOnce(page(title('tmdb:tv:1','2000-09-10')));
    ask.mockResolvedValueOnce(page(title('tmdb:tv:2','2026-12-01')));
    expect((await loadAsianDrama(profileId,'KR')).items[0].id).toBe('tmdb:tv:1');
    expect((await loadAsianDramaFeatured(profileId,'KR'))[0].id).toBe('tmdb:tv:2');
    expect(ask.mock.calls.map(([message])=>message.action.action.featured)).toEqual([undefined,true]);

    vi.advanceTimersByTime(120_001);
    ask.mockResolvedValueOnce({error:'tmdb-rate'});
    const both=await Promise.all([loadAsianDramaFeatured(profileId,'KR'),loadAsianDramaFeatured(profileId,'KR')]);
    expect(both.map(items=>items[0].id)).toEqual(['tmdb:tv:2','tmdb:tv:2']);
    expect(ask).toHaveBeenCalledTimes(3);

    ask.mockResolvedValueOnce({error:'tmdb-auth'});
    await expect(loadAsianDramaFeatured(profileId,'KR')).rejects.toHaveProperty('code','tmdb-auth');
    ask.mockResolvedValueOnce({error:'tmdb-rate'});
    await expect(loadAsianDramaFeatured(profileId,'KR')).rejects.toHaveProperty('code','tmdb-rate');
  }finally{vi.useRealTimers();}
});
