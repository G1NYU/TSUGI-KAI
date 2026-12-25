import { createContext, useSyncExternalStore } from 'react';
import { sha256 } from '@noble/hashes/sha2.js';
import { bytesToHex, utf8ToBytes } from '@noble/hashes/utils.js';

export type AppearanceProfile = number | string;
export function kaiAppearanceProfile(base:string,userId:string):string {
  return 'kai:'+bytesToHex(sha256(utf8ToBytes(JSON.stringify([base,userId]))));
}

export const defaults = {
  tv:false, align:0, size:2, radius:12, effect:2, quality:1,
  focus:false, expand:false, dock:false, heading:21, player:26, series:true, addons:false,
};
export type Appearance = typeof defaults;
export const CardPreferences = createContext(defaults);
const widths = ['clamp(107px,9vw,165px)','clamp(124px,10.6vw,190px)','clamp(143px,12.4vw,228px)','clamp(169px,14.4vw,256px)','clamp(196px,16.9vw,295px)'];
export function appearanceStyle(a:Appearance){
  return {
    '--watch-card':widths[a.size], '--watch-radius':a.radius+'px',
    '--watch-heading':a.heading+'px',
  };
}

const limits = {align:[0,2],size:[0,4],radius:[0,40],effect:[0,2],quality:[0,2],heading:[16,32],player:[18,40]};
export function normalizeAppearance(raw:unknown){
  const next={...defaults};
  if(!raw || typeof raw!=='object')return next;
  const values=raw as Record<string,unknown>;
  for(const key of ['tv','focus','expand','dock','series','addons'] as const){
    const value=values[key];
    if(typeof value==='boolean')next[key]=value;
  }
  for(const key of Object.keys(limits) as Array<keyof typeof limits>){
    const value=values[key], [low,high]=limits[key];
    if(typeof value==='number'&&Number.isInteger(value)&&value>=low&&value<=high)next[key]=value;
  }
  return next;
}

const snapshots=new Map<AppearanceProfile,Appearance>();
const listeners=new Set<()=>void>();
function subscribe(listener:()=>void){listeners.add(listener);return ()=>{listeners.delete(listener);};}
const storageKey=(profile:AppearanceProfile)=>'tsugi-watch-appearance-v1:'+profile;
function read(profile:AppearanceProfile){
  const cached=snapshots.get(profile);
  if(cached)return cached;
  let value=defaults;
  try {value=normalizeAppearance(JSON.parse(localStorage.getItem(storageKey(profile))??'null'));}
  catch { /* Missing or malformed preferences use the defaults. */ }
  snapshots.set(profile,value);
  return value;
}
export function useAppearance(profile:AppearanceProfile){
  const value=useSyncExternalStore(subscribe,()=>read(profile),()=>defaults);
  function save(changes:Partial<Appearance>){
    const next=normalizeAppearance({...read(profile),...changes});
    let persisted=true;
    try{localStorage.setItem(storageKey(profile),JSON.stringify(next));}catch{persisted=false;}
    snapshots.set(profile,next);
    listeners.forEach(fn=>fn());
    return persisted;
  }
  return [value,save] as const;
}

// Only resize known TMDB image paths. Never edit signed addon or custom provider URLs.
export function artworkQuality(urls:string[],quality:number,wide:boolean){
  if(quality===1)return urls;
  const size=quality===2?'original':wide?'w780':'w342';
  return [...new Set(urls.flatMap(url=>{
    const scaled=url.replace(/^https:\/\/image\.tmdb\.org\/t\/p\/(?:w\d+|original)\/(?=[^/?#]+$)/,'https://image.tmdb.org/t/p/'+size+'/');
    return scaled===url?[url]:[scaled,url];
  }))];
}
