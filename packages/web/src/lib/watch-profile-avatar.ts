/* eslint-disable lingui/no-unlocalized-strings -- raster signatures, local storage keys and internal error codes. */
import { mascotImageInfo } from './music/player-visuals';

const MAX_BYTES=4*1024*1024;
const MAX_EDGE=4096;
const AVATAR_EDGE=256;
const prefix='tsugi-watch-profile-avatar-v1:';
const isAvatar=(value:unknown):value is string=>typeof value==='string'&&value.length<=400_000&&/^data:image\/(?:webp|png);base64,[A-Za-z0-9+/]+={0,2}$/.test(value);
function key(profileId:number){if(!Number.isSafeInteger(profileId)||profileId<1)throw new Error('invalid profile');return prefix+profileId;}

export function readWatchAvatar(profileId:number):string|null{
  try{const value=localStorage.getItem(key(profileId));return isAvatar(value)?value:null;}catch{return null;}
}
export function writeWatchAvatar(profileId:number,value:string|null):void{
  const name=key(profileId);
  if(value===null)localStorage.removeItem(name);
  else{if(!isAvatar(value))throw new Error('invalid profile picture');localStorage.setItem(name,value);}
  if(localStorage.getItem(name)!==value)throw new Error('profile picture not saved');
}

// JPEG dimensions live in a bounded SOF segment; inspect them before decoding.
export function avatarImageInfo(bytes:Uint8Array,maxBytes=MAX_BYTES,maxEdge=MAX_EDGE):{type:string;width:number;height:number}|null{
  if(bytes.length<10||bytes.length>maxBytes)return null;
  const raster=mascotImageInfo(bytes,maxEdge,maxBytes);
  if(raster)return raster.type==='image/gif'?null:raster;
  if(bytes[0]!==0xff||bytes[1]!==0xd8)return null;
  const view=new DataView(bytes.buffer,bytes.byteOffset,bytes.byteLength);
  for(let at=2;at+3<bytes.length;){
    if(bytes[at++]!==0xff)return null;
    while(at<bytes.length&&bytes[at]===0xff)at++;
    const marker=bytes[at++];
    if(marker===0xda||marker===0xd9||marker===0)return null;
    if(marker===1||marker>=0xd0&&marker<=0xd8)continue;
    if(at+2>bytes.length)return null;
    const length=view.getUint16(at);
    if(length<2||at+length>bytes.length)return null;
    if([0xc0,0xc1,0xc2,0xc3,0xc5,0xc6,0xc7,0xc9,0xca,0xcb,0xcd,0xce,0xcf].includes(marker)){
      if(length<8)return null;
      const height=view.getUint16(at+3),width=view.getUint16(at+5);
      return width>0&&height>0&&width<=maxEdge&&height<=maxEdge?{type:'image/jpeg',width,height}:null;
    }
    at+=length;
  }
  return null;
}
export async function prepareWatchAvatar(file:Blob):Promise<string>{
  if(file.size<10||file.size>MAX_BYTES)throw new Error('invalid profile picture size');
  const bytes=new Uint8Array(await file.arrayBuffer());
  const info=avatarImageInfo(bytes);
  if(!info)throw new Error('invalid profile picture');
  const bitmap=await createImageBitmap(new Blob([file],{type:info.type}));
  try{
    if(!((bitmap.width===info.width&&bitmap.height===info.height)||(bitmap.width===info.height&&bitmap.height===info.width)))throw new Error('invalid decoded dimensions');
    const canvas=document.createElement('canvas');
    canvas.width=canvas.height=AVATAR_EDGE;
    const ctx=canvas.getContext('2d');
    if(!ctx)throw new Error('profile picture rendering unavailable');
    const crop=Math.min(bitmap.width,bitmap.height);
    ctx.drawImage(bitmap,(bitmap.width-crop)/2,(bitmap.height-crop)/2,crop,crop,0,0,AVATAR_EDGE,AVATAR_EDGE);
    const result=canvas.toDataURL('image/webp',.85);
    if(!isAvatar(result))throw new Error('profile picture encoding failed');
    return result;
  }finally{bitmap.close();}
}
