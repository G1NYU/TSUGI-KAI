/* eslint-disable lingui/no-unlocalized-strings -- Stable technical labels, manifest identifiers and storage keys. */
import type { AddonOption } from './stremio';
import { qualityOf,codecOf } from './watch-version-preference';
import { reportedAddonStreamTags } from './watch-stream-tags';

const definitions={
  '4k-ultra-hd':'4K','1080p-full-hd':'1080p','720p-hd':'720p','480p-sd':'480p',
  remux:'Remux','blu-ray-disc':'Blu-ray',webdl:'WEB-DL',webrip:'WEBRip',hdtv:'HDTV','dvd-rip':'DVD rip',
  'dolby-vision':'Dolby Vision','hdr10-plus':'HDR10+',hdr10:'HDR10',hdr:'HDR',sdr:'SDR',
  'imax-enhanced':'IMAX Enhanced',imax:'IMAX',hevc:'HEVC',avc:'AVC','10bit':'10-bit','8bit':'8-bit',
  'dolby-atmos':'Dolby Atmos',truehd:'TrueHD','dolby-digital-plus':'Dolby Digital Plus',
  'dolby-digital':'Dolby Digital','dts-x':'DTS:X','dts-hd-master-audio':'DTS-HD MA','dts-hd':'DTS-HD',dts:'DTS',
  '71-audio':'7.1','51-audio':'5.1','20-audio':'2.0',
} as const;
export type StreamBadgeId=keyof typeof definitions;
export const streamBadgeLabel=(id:StreamBadgeId)=>definitions[id];
export type StreamBadgeImages=Partial<Record<StreamBadgeId,string>>;
export type StreamSelectorPreferences={layout:'formatter'|'details';badges:boolean;images:StreamBadgeImages};
const isId=(value:unknown):value is StreamBadgeId=>typeof value==='string'&&Object.prototype.hasOwnProperty.call(definitions,value);
export const MAX_BADGE_MANIFEST_BYTES=128*1024;
export const ELITE_BADGES_MANIFEST='https://raw.githubusercontent.com/leonevz/Elite-Badges/main/badges.json';
function publicRaw(value:unknown,extension:RegExp):string|undefined{
  if(typeof value!=='string'||value.length>512||/[\s\\]/u.test(value))return;
  try{
    const url=new URL(value);
    const parts=url.pathname.slice(1).split('/');
    if(url.protocol!=='https:'||url.hostname!=='raw.githubusercontent.com'||url.port||url.username||url.password||url.search||url.hash||
      parts.length<4||parts.length>16||!parts.every(p=>/^[A-Za-z0-9_.-]{1,100}$/.test(p)&&p!=='.'&&p!=='..')||!extension.test(parts.at(-1)??''))return;
    return url.href;
  }catch{return;}
}
export const publicBadgeManifest=(value:unknown)=>publicRaw(value,/\.json$/i);
const publicBadgeImage=(value:unknown)=>publicRaw(value,/\.(?:png|webp|jpe?g)$/i);
function object(v:unknown):Record<string,unknown>|null{return v&&typeof v==='object'&&!Array.isArray(v)?v as Record<string,unknown>:null;}
/** Nuvio-style manifest compatibility is limited to known semantic IDs.
 * The imported pattern, style, text and executable content are never used.
 * Only explicitly enabled, validated raster image references are retained. */
export function parseStreamBadgeManifest(payload:string):StreamBadgeImages|null{
  if(new TextEncoder().encode(payload).length>MAX_BADGE_MANIFEST_BYTES)return null;
  try{
    const root=object(JSON.parse(payload));
    if(!root||!Array.isArray(root.filters)||root.filters.length>128)return null;
    const images:StreamBadgeImages={};
    const seen=new Set<StreamBadgeId>();
    for(const entry of root.filters){
      const filter=object(entry);
      if(!filter||!isId(filter.id)||filter.type!=='filter'||filter.isEnabled!==true)continue;
      if(seen.has(filter.id))return null;
      seen.add(filter.id);
      const image=publicBadgeImage(filter.imageURL);
      if(image)images[filter.id]=image;
    }
    return Object.keys(images).length?images:null;
  }catch{return null;}
}
export async function fetchStreamBadgeManifest(raw:string,signal:AbortSignal){
  const url=publicBadgeManifest(raw);
  if(!url)throw new Error('badge-manifest');
  const response=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',cache:'no-store'});
  if(!response.ok||!response.body)throw new Error('badge-manifest');
  const declared=Number(response.headers.get('content-length')??0);
  if(declared>MAX_BADGE_MANIFEST_BYTES){await response.body.cancel();throw new Error('badge-manifest');}
  const reader=response.body.getReader(),decoder=new TextDecoder('utf-8',{fatal:true});
  let bytes=0,payload='';
  try{
    while(true){
      const result=await reader.read();
      if(result.done)break;
      bytes+=result.value.byteLength;
      if(bytes>MAX_BADGE_MANIFEST_BYTES)throw new Error('badge-manifest');
      payload+=decoder.decode(result.value,{stream:true});
    }
    payload+=decoder.decode();
    const images=parseStreamBadgeManifest(payload);
    if(!images)throw new Error('badge-manifest');
    return images;
  }finally{await reader.cancel().catch(()=>{});reader.releaseLock();}
}
export function reportedStreamBadges(row:AddonOption):StreamBadgeId[]{
  const label=row.name+'\n'+(row.detail??'');
  const quality=qualityOf(row),codec=codecOf(row);
  const audio=reportedAddonStreamTags(row).audio;
  const tags:StreamBadgeId[]=[];
  // 576p has no supported Elite Badges resolution image; preserve it in
  // the original formatter and filter without mislabeling it as 480p.
  if(quality&&quality!=='576p')tags.push(({'4K':'4k-ultra-hd','1080p':'1080p-full-hd','720p':'720p-hd','480p':'480p-sd'} as const)[quality]);
  const test=(regex:RegExp)=>regex.test(label);
  if(test(/\bremux\b/i))tags.push('remux');
  else if(test(/\b(?:blu[ ._-]?ray|bdrip|bdremux)\b/i))tags.push('blu-ray-disc');
  else if(test(/\bweb[ ._-]?dl\b/i)&&!test(/\bweb[ ._-]?rip\b/i))tags.push('webdl');
  else if(test(/\bweb[ ._-]?rip\b/i)&&!test(/\bweb[ ._-]?dl\b/i))tags.push('webrip');
  else if(test(/\bhdtv\b/i))tags.push('hdtv');
  else if(test(/\bdvd[ ._-]?rip\b/i))tags.push('dvd-rip');
  const dv=test(/\b(?:dolby[ ._-]*vision|dovi|dv)\b/i),plus=test(/\bhdr[ ._-]*10(?:\+|[ ._-]+plus\b)/i);
  const hdr10=test(/\bhdr[ ._-]*10\b(?![ ._-]*(?:\+|plus\b))/i),sdr=test(/\bsdr\b/i);
  const hdr=test(/\bhdr\b/i);
  if(!sdr){
    if(dv)tags.push('dolby-vision');
    if(plus)tags.push('hdr10-plus');
    if(hdr10)tags.push('hdr10');
    if(!dv&&!plus&&!hdr10&&hdr)tags.push('hdr');
  }else if(!dv&&!plus&&!hdr10&&!hdr)tags.push('sdr');
  if(test(/\bimax[ ._-]+enhanced\b/i))tags.push('imax-enhanced');
  else if(test(/\bimax\b/i))tags.push('imax');
  if(codec==='HEVC')tags.push('hevc');else if(codec==='AVC')tags.push('avc');
  const ten=test(/\b(?:10[ ._-]?bit|hi10p)\b/i),eight=test(/\b8[ ._-]?bit\b/i);
  if(ten!==eight)tags.push(ten?'10bit':'8bit');
  if(audio.includes('Atmos'))tags.push('dolby-atmos');
  if(audio.includes('TrueHD'))tags.push('truehd');
  if(audio.includes('E-AC-3')||test(/\bddp[ ._-]*[257][ ._-]?[01]\b/i))tags.push('dolby-digital-plus');
  if(audio.includes('AC-3'))tags.push('dolby-digital');
  if(audio.includes('DTS:X'))tags.push('dts-x');
  if(test(/\bdts[ ._-]*hd[ ._-]*(?:ma|master)\b/i))tags.push('dts-hd-master-audio');
  else if(audio.includes('DTS-HD'))tags.push('dts-hd');
  if(audio.includes('DTS'))tags.push('dts');
  const channels:StreamBadgeId[]=[];
  if(test(/\b(?:(?:(?:ddp|dd)[ ._-]*)?7[.-]1|8ch|8[ ._-]*channels?)\b/i))channels.push('71-audio');
  if(test(/\b(?:(?:(?:ddp|dd)[ ._-]*)?5[.-]1|6ch|6[ ._-]*channels?)\b/i))channels.push('51-audio');
  if(test(/\b(?:(?:(?:ddp|dd)[ ._-]*)?2[.-]0|2ch|2[ ._-]*channels?|stereo)\b/i))channels.push('20-audio');
  if(channels.length===1)tags.push(channels[0]);
  return tags;
}
export function reportedHdr(tags:StreamBadgeId[]){
  return tags.filter(tag=>['dolby-vision','hdr10-plus','hdr10','hdr','sdr'].includes(tag));
}
export function streamBadgeSize(bytes:number|undefined){
  if(bytes===undefined)return undefined;
  const divisor=bytes>=1e12?1e12:bytes>=1e9?1e9:bytes>=1e6?1e6:1e3;
  const unit=divisor===1e12?'TB':divisor===1e9?'GB':divisor===1e6?'MB':'KB';
  return Number((bytes/divisor).toPrecision(3)).toLocaleString(undefined,{maximumFractionDigits:3})+' '+unit;
}
const defaultPreferences=():StreamSelectorPreferences=>({layout:'formatter',badges:false,images:{}});
const key=(profileId:number|undefined)=>typeof profileId==='number'&&Number.isSafeInteger(profileId)&&profileId>0&&profileId<=0xffffffff?'tsugi-watch-selector-v1:'+profileId:null;
type Store=Pick<Storage,'getItem'|'setItem'>;
export function readStreamSelectorPreferences(profileId:number|undefined,store?:Store):StreamSelectorPreferences{
  try{
    const k=key(profileId);if(!k)return defaultPreferences();
    const raw=(store??localStorage).getItem(k);
    if(!raw||raw.length>MAX_BADGE_MANIFEST_BYTES)return defaultPreferences();
    const v=object(JSON.parse(raw));if(!v)return defaultPreferences();
    const images:StreamBadgeImages={};
    for(const [id,value] of Object.entries(object(v.images)??{})){
      if(isId(id)){const image=publicBadgeImage(value);if(image)images[id]=image;}
    }
    return {layout:v.layout==='details'?'details':'formatter',badges:v.badges===true,images};
  }catch{return defaultPreferences();}
}
export function writeStreamSelectorPreferences(profileId:number|undefined,value:StreamSelectorPreferences,store?:Store){
  try{const k=key(profileId);if(!k)return false;(store??localStorage).setItem(k,JSON.stringify(value));return true;}catch{return false;}
}
