/* eslint-disable lingui/no-unlocalized-strings -- Stable manifest identifiers, protocol keys and technical errors. */
import bundled from './audio-badge-packs.json';
import { storage } from '../storage';

export const AUDIO_BADGE_PACK_STYLES = ['original','reference','alloy','split','vfd','tape','capsule','cutline','paper','nocturne','color-press'] as const;
export type AudioBadgeStyle = typeof AUDIO_BADGE_PACK_STYLES[number];
const TONES = ['codec','lossless','resolution','dolby','dts','detail'] as const;
const FIELDS = ['accent','dark','light','ink'] as const;
export type AudioBadgeTone = typeof TONES[number];
export type AudioBadgeColors = Record<typeof FIELDS[number],string>;
export type AudioBadgePack = {
  schemaVersion: 1;
  id: string;
  name: string;
  description: string;
  author: string;
  style: AudioBadgeStyle;
  colors: Record<AudioBadgeTone,AudioBadgeColors>;
  badgeColors?: Record<string,string>;
};
export type AudioBadgePreferences = { active: string; custom: AudioBadgePack[] };
export const AUDIO_BADGE_PACK_KEY = 'tsugi-audio-badge-packs-v1';
export const AUDIO_BADGE_COLLECTION = 'https://github.com/G1NYU/TSUGI-Audio-Badges';
export const MAX_AUDIO_BADGE_PACK_BYTES = 32 * 1024;
const MAX_CUSTOM = 24;
const HEX = /^#[a-f0-9]{6}$/i;
const BADGE_LABEL = /^[a-z0-9][a-z0-9 .-]{0,47}$/i;
const object = (v:unknown): Record<string,unknown>|null => v && typeof v === 'object' && !Array.isArray(v) ? v as Record<string,unknown> : null;
function exactKeys(v:Record<string,unknown>,keys:readonly string[]) {
  return Object.keys(v).length === keys.length && keys.every(key => Object.prototype.hasOwnProperty.call(v,key));
}
function safeText(value:unknown,max:number,empty=false): value is string {
  return typeof value === 'string' && value.length <= max && (empty || !!value.trim()) && !/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/u.test(value);
}

/** Packs may style real metadata; they cannot supply labels, HTML, CSS, SVG or URLs. */
export function parseAudioBadgePack(input:unknown): AudioBadgePack|null {
  const v=object(input);
  if(!v || !exactKeys(v,v.style==='color-press' ? ['schemaVersion','id','name','description','author','style','colors','badgeColors'] :
    ['schemaVersion','id','name','description','author','style','colors']) ||
    v.schemaVersion!==1 || typeof v.id!=='string' || !/^[a-z0-9][a-z0-9-]{0,47}$/.test(v.id) ||
    !safeText(v.name,80) || !safeText(v.description,240,true) || !safeText(v.author,80) ||
    typeof v.style!=='string' || !(AUDIO_BADGE_PACK_STYLES as readonly string[]).includes(v.style)) return null;
  const colors=object(v.colors);
  if(!colors || !exactKeys(colors,TONES))return null;
  const safeColors={} as Record<AudioBadgeTone,AudioBadgeColors>;
  for(const tone of TONES){
    const row=object(colors[tone]);
    if(!row || !exactKeys(row,FIELDS))return null;
    const safe={} as AudioBadgeColors;
    for(const key of FIELDS){const color=row[key];if(typeof color!=='string'||!HEX.test(color))return null;safe[key]=color.toLowerCase();}
    safeColors[tone]=safe;
  }
  const pack:AudioBadgePack = {schemaVersion:1,id:v.id,name:v.name.trim(),description:v.description.trim(),author:v.author.trim(),style:v.style as AudioBadgeStyle,colors:safeColors};
  if(pack.style==='color-press'){
    const labelColors=object(v.badgeColors);
    const entries=Object.entries(labelColors??{});
    if(!entries.length||entries.length>96)return null;
    const used=new Set<string>(), safeEntries:[string,string][]=[];
    for(const [label,color] of entries){
      if(!BADGE_LABEL.test(label)||label.trim()!==label||typeof color!=='string'||!HEX.test(color))return null;
      const hex=color.toLowerCase();
      if(used.has(hex))return null;
      used.add(hex);
      safeEntries.push([label,hex]);
    }
    pack.badgeColors=Object.fromEntries(safeEntries);
  }
  return pack;
}
export function decodeAudioBadgePack(payload:string):AudioBadgePack|null {
  if(new TextEncoder().encode(payload).length>MAX_AUDIO_BADGE_PACK_BYTES)return null;
  try{return parseAudioBadgePack(JSON.parse(payload));}catch{return null;}
}
export const BUNDLED_AUDIO_BADGE_PACKS:readonly AudioBadgePack[]=bundled.map(v=>{
  const pack=parseAudioBadgePack(v);
  if(!pack)throw new Error('Invalid bundled audio badge pack');
  return pack;
});
export const ORIGINAL_AUDIO_BADGE_PACK=BUNDLED_AUDIO_BADGE_PACKS[0];
function builtIn(id:string){return BUNDLED_AUDIO_BADGE_PACKS.find(pack=>pack.id===id);}
export function normalizeAudioBadgePreferences(input:unknown):AudioBadgePreferences{
  const v=object(input), custom:AudioBadgePack[]=[];
  if(Array.isArray(v?.custom))for(const raw of v.custom.slice(0,MAX_CUSTOM)){
    const pack=parseAudioBadgePack(raw);
    if(pack && pack.style!=='original' && !builtIn(pack.id) && !custom.some(x=>x.id===pack.id))custom.push(pack);
  }
  const active=typeof v?.active==='string' && (builtIn(v.active)||custom.some(x=>x.id===v.active))?v.active:ORIGINAL_AUDIO_BADGE_PACK.id;
  return {active,custom};
}
export function activeAudioBadgePack(prefs:AudioBadgePreferences):AudioBadgePack{
  return builtIn(prefs.active)??prefs.custom.find(pack=>pack.id===prefs.active)??ORIGINAL_AUDIO_BADGE_PACK;
}
export function addAudioBadgePack(prefs:AudioBadgePreferences,input:unknown):AudioBadgePreferences|null{
  const pack=parseAudioBadgePack(input);
  if(!pack)return null;
  const builtin=builtIn(pack.id);
  if(builtin)return JSON.stringify(builtin)===JSON.stringify(pack)?{...prefs,active:builtin.id}:null;
  if(pack.style==='original')return null;
  if(prefs.custom.length>=MAX_CUSTOM&&!prefs.custom.some(p=>p.id===pack.id))return null;
  return {active:pack.id,custom:[...prefs.custom.filter(p=>p.id!==pack.id),pack]};
}
export function removeAudioBadgePack(prefs:AudioBadgePreferences,id:string):AudioBadgePreferences{
  if(!prefs.custom.some(p=>p.id===id))return prefs;
  return {active:prefs.active===id?ORIGINAL_AUDIO_BADGE_PACK.id:prefs.active,custom:prefs.custom.filter(p=>p.id!==id)};
}
export function readAudioBadgePreferences():AudioBadgePreferences{
  return normalizeAudioBadgePreferences(storage.get<unknown>(AUDIO_BADGE_PACK_KEY));
}
export function saveAudioBadgePreferences(prefs:AudioBadgePreferences){
  storage.set(AUDIO_BADGE_PACK_KEY,normalizeAudioBadgePreferences(prefs));
}

/** Same public raw-GitHub policy as Watch badge packs. No proxy or credentials. */
export function publicAudioBadgePackUrl(value:unknown):string|undefined{
  if(typeof value!=='string'||value.length>512||/[\s\\]/u.test(value))return;
  try{
    const url=new URL(value), parts=url.pathname.slice(1).split('/');
    if(url.protocol!=='https:'||url.hostname!=='raw.githubusercontent.com'||url.port||url.username||url.password||url.search||url.hash||
      parts.length<4||parts.length>16||!parts.every(p=>/^[A-Za-z0-9_.-]{1,100}$/.test(p)&&p!=='.'&&p!=='..')||!/\.json$/i.test(parts.at(-1)??''))return;
    return url.href;
  }catch{return;}
}
export async function fetchAudioBadgePack(raw:string,signal:AbortSignal):Promise<AudioBadgePack>{
  const url=publicAudioBadgePackUrl(raw);
  if(!url)throw new Error('badge-pack');
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
  if(!response.ok||!response.body)throw new Error('badge-pack');
  if(Number(response.headers.get('content-length')??0)>MAX_AUDIO_BADGE_PACK_BYTES){await response.body.cancel();throw new Error('badge-pack');}
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,payload='';
  try{
    while(true){
      const result=await reader.read();
      if(result.done)break;
      bytes+=result.value.byteLength;
      if(bytes>MAX_AUDIO_BADGE_PACK_BYTES)throw new Error('badge-pack');
      payload+=decoder.decode(result.value,{stream:true});
    }
    const pack=decodeAudioBadgePack(payload+decoder.decode());
    if(!pack)throw new Error('badge-pack');
    return pack;
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
function badgeLuminance(value:string):number{
  const hex=/^#([0-9a-f]{6})$/i.exec(value),rgb=/^rgb\(\s*(\d{1,3})[ ,]+(\d{1,3})[ ,]+(\d{1,3})\s*\)$/.exec(value);
  const c=hex?[0,2,4].map(i=>parseInt(hex[1].slice(i,i+2),16)):rgb?rgb.slice(1).map(Number):null;
  if(!c||c.some(n=>n>255))return 0;
  const l=c.map(n=>{const x=n/255;return x<=.04045?x/12.92:((x+.055)/1.055)**2.4;});
  return l[0]*.2126+l[1]*.7152+l[2]*.0722;
}

export function isLightAudioBadgeSurface(value:string):boolean{
  return badgeLuminance(value)>.45;
}

// Both inks meet 4.5:1 at the crossover, including older light manifests.
export function audioBadgeInk(color:string):string{
  return badgeLuminance(color)>.175?'#000000':'#fffdf7';
}

/** One color per label. Unlisted playback measurements use separate
 * hue bands, so bit depth, sample rate, bitrate and channels don't collide. */
export function colorPressAccent(pack:AudioBadgePack,label:string):string{
  const colors=pack.badgeColors;
  if(colors&&Object.hasOwn(colors,label))return colors[label];
  let hash=0;
  for(const char of label)hash=(Math.imul(hash,31)+char.charCodeAt(0))>>>0;
  const band=label.endsWith('-bit')?45:label.endsWith(' kHz')?197:label.endsWith(' kbps')?4:label.endsWith(' ch')?257:222;
  return 'hsl('+(band+hash%20)+' '+(35+hash%27)+'% '+(23+hash%7)+'%)';
}

const stockPalette=BUNDLED_AUDIO_BADGE_PACKS.find(pack=>pack.style==='color-press')!;

export function stockAudioBadgeAccent(pack:AudioBadgePack,label:string):string|undefined{
  return builtIn(pack.id) ? colorPressAccent(stockPalette,label) : undefined;
}
