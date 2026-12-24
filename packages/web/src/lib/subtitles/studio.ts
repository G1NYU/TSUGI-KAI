import type { SubtitleStyle } from '@/lib/settings';
import { storedMap } from '../storage';
import { alignSubtitles, type Span } from './align';

export const DEFAULT_SUBTITLE_STYLE: SubtitleStyle = {
  size: 'normal', font: 'default', bold: false, textColor: '#ffffff',
  outline: 'normal', outlineColor: '#000000', shadow: false,
  backgroundColor: '#000000', backgroundOpacity: 0, overrideStyled: false,
  position: 0, scalePercent: 0, customFont: '', outlineThickness: -1,
  shadowColor: '#000000', shadowOpacity: 100, shadowOffset: 3,
  letterSpacing: 0, lineSpacing: 0, horizontalMargin: 19,
};
export const subtitlePresets = {
  cinema: {...DEFAULT_SUBTITLE_STYLE, shadow: true, outlineThickness: 2},
  clean: {...DEFAULT_SUBTITLE_STYLE, outlineThickness: 0.75, backgroundOpacity: 35},
  contrast: {...DEFAULT_SUBTITLE_STYLE, textColor: '#fff2a3', bold: true, outlineThickness: 3, backgroundOpacity: 70},
  anime: {...DEFAULT_SUBTITLE_STYLE, font: 'sans-serif', bold: true, outlineThickness: 2.5, shadow: true},
} satisfies Record<string, SubtitleStyle>;

export function validatedStyle(value: unknown): SubtitleStyle | null {
  if (!value || typeof value !== 'object') return null;
  const raw = value as Record<string, unknown>;
  const style = {...DEFAULT_SUBTITLE_STYLE};
  const choices = {size: ['small','normal','large','huge'], font: ['default','sans-serif','serif','monospace','serif-monospace','casual','cursive'], outline: ['none','thin','normal','thick']};
  const numbers = {position: [-3,30], scalePercent: [0,200], outlineThickness: [-1,6], shadowOpacity: [0,100], shadowOffset: [0,10], letterSpacing: [-2,8], lineSpacing: [0,16], horizontalMargin: [0,160], backgroundOpacity: [0,100]};
  for (const [k,v] of Object.entries(raw)) {
    if (k in choices && (choices[k as keyof typeof choices] as string[]).includes(v as string)) Object.assign(style,{[k]:v});
    if (k in numbers && typeof v === 'number' && Number.isFinite(v)) {
      const [min,max] = numbers[k as keyof typeof numbers];
      if(v>=min && v<=max && (k!=='scalePercent'||v===0||v>=50)) Object.assign(style,{[k]:v});
    }
    if (['textColor','outlineColor','shadowColor','backgroundColor'].includes(k) && typeof v==='string' && /^#[a-f\d]{6}$/i.test(v)) Object.assign(style,{[k]:v});
    if (['bold','shadow','overrideStyled'].includes(k) && typeof v==='boolean') Object.assign(style,{[k]:v});
    if (k==='customFont' && typeof v==='string' && v.length<=64 && /^[\p{L}\p{N} _.-]*$/u.test(v)) style.customFont=v;
  }
  return style;
}
export interface CustomSubtitlePreset { name: string; style: SubtitleStyle }
export function readSubtitlePresets(raw?: string): CustomSubtitlePreset[] {
  try {
    const data: unknown = JSON.parse(raw ?? '[]');
    if (!Array.isArray(data)) return [];
    return data.slice(0,20).flatMap((entry: unknown)=>{
      if(!entry||typeof entry!=='object')return [];
      const {name,style}=entry as Record<string,unknown>;
      const valid=validatedStyle(style);
      return typeof name==='string'&&name.trim()&&name.length<=50&&valid?[{name:name.trim(),style:valid}]:[];
    });
  } catch { return []; }
}

export interface SubtitleSource {sourceId:number; name:string}
export interface SubtitleSourcePolicy {order:number[];disabled:number[]}
const policies=storedMap<SubtitleSourcePolicy>('tsugi-subtitle-source-policy',40);
export function readSubtitleSourcePolicy(profileId:number):SubtitleSourcePolicy {
  const saved=policies.get(String(profileId));
  const ids=(v:unknown)=>Array.isArray(v)?Array.from(new Set(v.filter(x=>typeof x==='number'&&Number.isSafeInteger(x)&&x>0))).slice(0,128):[];
  return {order:ids(saved?.order),disabled:ids(saved?.disabled)};
}
export function writeSubtitleSourcePolicy(profileId:number, policy:SubtitleSourcePolicy){policies.set(String(profileId),policy);}
export function orderedSubtitleSources<T extends SubtitleSource>(sources:T[], policy:SubtitleSourcePolicy, includeDisabled=false):T[]{
  return sources.filter(s=>includeDisabled||!policy.disabled.includes(s.sourceId)).sort((a,b)=>{
    const rank=(id:number)=>{const index=policy.order.indexOf(id);return index<0?Number.MAX_SAFE_INTEGER:index;};
    return rank(a.sourceId)-rank(b.sourceId);
  });
}
const remember=storedMap<number>('tsugi-subtitle-provider-picks',300);
export function rememberedSubtitleProvider(profileId:number,itemId:string){return remember.get(JSON.stringify([profileId,itemId]));}
export function rememberSubtitleProvider(profileId:number,itemId:string,sourceId:number){remember.set(JSON.stringify([profileId,itemId]),sourceId);}

export interface SubtitleMatch { percent:number; delayMs:number; ratio:number; confident:boolean; referenceLines:number }
/** A temporal overlap measurement, not an estimated probability of correctness.
 * Compare only the part of the recording covered by a substantial real reference.
 * Preserve the uncorrected overlap so an offset candidate is never called in-sync. */
export function subtitleMatch(reference:Span[]|null, candidate:Span[]):SubtitleMatch|null{
  const valid=(spans:Span[])=>spans.filter(s=>Number.isFinite(s.startMs)&&Number.isFinite(s.endMs)&&s.startMs>=0&&s.endMs>s.startMs&&s.endMs-s.startMs<=12000).sort((a,b)=>a.startMs-b.startMs);
  const ref=valid(reference??[]).slice(0,240);
  if(ref.length<30||ref[ref.length-1].endMs-ref[0].startMs<60000)return null;
  if(ref.some((span,index)=>index>0&&span.startMs-ref[index-1].endMs>60000))return null;
  const start=ref[0].startMs,end=Math.max(...ref.map(s=>s.endMs));
  const cand=valid(candidate).filter(s=>s.endMs>=start-30000&&s.startMs<=end+30000).slice(0,1200);
  if(cand.length<12)return null;
  function merge(spans:Span[]):Span[]{
    const out:Span[]=[];
    for(const s of spans){
      const a=Math.max(start,s.startMs),b=Math.min(end,s.endMs);
      if(b<=a)continue;
      const last=out[out.length-1];
      if(last&&a<=last.endMs)last.endMs=Math.max(last.endMs,b);
      else out.push({startMs:a,endMs:b});
    }
    return out;
  }
  const a=merge(ref),b=merge(cand);
  let i=0,j=0,overlap=0;
  while(i<a.length&&j<b.length){
    overlap+=Math.max(0,Math.min(a[i].endMs,b[j].endMs)-Math.max(a[i].startMs,b[j].startMs));
    if(a[i].endMs<b[j].endMs)i++;else j++;
  }
  const length=(s:Span[])=>s.reduce((n,x)=>n+x.endMs-x.startMs,0);
  const union=length(a)+length(b)-overlap;
  if(union<=0)return null;
  const alignment=alignSubtitles(ref,cand,30000);
  if(!alignment)return null;
  return {percent:Math.round(100*overlap/union),delayMs:alignment.delayMs,ratio:alignment.ratio,confident:alignment.confident,referenceLines:ref.length};
}
export function canAutoSelectSubtitle(match:SubtitleMatch|null|undefined):boolean{
  return !!match&&match.confident&&match.percent>=85&&Math.abs(match.delayMs)<=150&&Math.abs(match.ratio-1)<0.001;
}
