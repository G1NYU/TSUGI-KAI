/* eslint-disable lingui/no-unlocalized-strings -- Fixed binary and portable schema values. */
export const COVER_FILE_LIMIT=12*1024*1024;
export const COVER_ITEM_LIMIT=256*1024;
export const COVER_TOTAL_LIMIT=8*1024*1024;
export const COVER_COUNT_LIMIT=512;
export const COVER_BACKUP_LIMIT=12*1024*1024;
export type CoverDimensions={width:number;height:number};
export type CoverImage=CoverDimensions&{image:Blob};
export type CoverRecord=CoverImage&{key:string};
export type CoverBackupRow=CoverDimensions&{key:string;data:string};
export type ReaderCoverBackup={format:'tsugi-reader-covers';version:1;covers:CoverBackupRow[]};
const byte=(bytes:Uint8Array,index:number)=>bytes[index]??0;
const ascii=(bytes:Uint8Array,index:number,length:number)=>String.fromCharCode(...bytes.subarray(index,index+length));
const be=(bytes:Uint8Array,index:number,length:number)=>{let n=0;for(let i=0;i<length;i++)n=n*256+byte(bytes,index+i);return n;};
const le=(bytes:Uint8Array,index:number,length:number)=>{let n=0;for(let i=length-1;i>=0;i--)n=n*256+byte(bytes,index+i);return n;};
export function validCoverKey(key:unknown):key is string{
  if(typeof key!=='string')return false;
  const catalogue=/^(mal|anilist|deferred):([1-9][0-9]{0,9})$/.exec(key);
  if(catalogue)return Number(catalogue[2])<=2147483647;
  const native=/^native:(0|-?[1-9][0-9]{0,18}):[a-f0-9]{64}$/.exec(key);
  if(!native)return false;
  const id=BigInt(native[1]);
  return id>=-9223372036854775808n&&id<=9223372036854775807n;
}
export function nativeCoverKey(sourceId?:string,identity?:string){
  const key='native:'+sourceId+':'+identity;
  return validCoverKey(key)?key:undefined;
}
function jpegSize(bytes:Uint8Array):CoverDimensions|undefined{
  if(bytes.length<4||bytes[0]!==255||bytes[1]!==216)return;
  for(let pos=2;pos<bytes.length;){
    if(bytes[pos++]!==255)return;
    while(bytes[pos]===255)pos++;
    const marker=bytes[pos++];
    if(marker===217||marker===218||marker===undefined)return;
    if(marker===1||marker>=208&&marker<=215)continue;
    if(pos+2>bytes.length)return;
    const size=be(bytes,pos,2);
    if(size<2||pos+size>bytes.length)return;
    if(marker>=192&&marker<=207&&![196,200,204].includes(marker)){
      if(size<8)return;
      return {height:be(bytes,pos+3,2),width:be(bytes,pos+5,2)};
    }
    pos+=size;
  }
}
/** Check actual raster headers before passing arbitrary user files to a
 * decoder. Never accept SVG, HTML, GIF or unbounded raster dimensions. */
export function coverImageInfo(bytes:Uint8Array):({type:'image/jpeg'|'image/png'|'image/webp'}&CoverDimensions)|undefined{
  const jpg=jpegSize(bytes);
  if(jpg)return {type:'image/jpeg',...jpg};
  if(bytes.length>=24&&be(bytes,0,4)===0x89504e47&&be(bytes,4,4)===0x0d0a1a0a&&be(bytes,8,4)===13&&ascii(bytes,12,4)==='IHDR')
    return {type:'image/png',width:be(bytes,16,4),height:be(bytes,20,4)};
  if(bytes.length>=30&&ascii(bytes,0,4)==='RIFF'&&ascii(bytes,8,4)==='WEBP'){
    const kind=ascii(bytes,12,4);
    if(kind==='VP8X'&&!(bytes[20]&2))return {type:'image/webp',width:1+le(bytes,24,3),height:1+le(bytes,27,3)};
    if(kind==='VP8L'&&bytes[20]===47){const packed=le(bytes,21,4);return {type:'image/webp',width:1+(packed&16383),height:1+((packed>>>14)&16383)};}
    if(kind==='VP8 '&&be(bytes,23,3)===0x9d012a)return {type:'image/webp',width:le(bytes,26,2)&16383,height:le(bytes,28,2)&16383};
  }
}
function allowedSize(size:CoverDimensions,output=false){
  return Number.isInteger(size.width)&&Number.isInteger(size.height)&&size.width>=32&&size.height>=32&&
    size.width<=(output?1000:8000)&&size.height<=(output?1500:8000)&&size.width*size.height<=(output?1500000:24000000);
}
export function validCoverImageBytes(bytes:Uint8Array,dimensions:CoverDimensions){
  if(bytes.length<4||bytes.length>COVER_ITEM_LIMIT||bytes[bytes.length-2]!==255||bytes[bytes.length-1]!==217||!allowedSize(dimensions,true))return false;
  const info=jpegSize(bytes);
  return !!info&&info.width===dimensions.width&&info.height===dimensions.height;
}
export function coverBytes(data:string){
  if(typeof data!=='string'||data.length>Math.ceil(COVER_ITEM_LIMIT/3)*4||data.length%4!==0||!/^[A-Za-z0-9+/]+={0,2}$/.test(data))throw Error('cover-base64');
  const raw=atob(data);
  if(btoa(raw)!==data)throw Error('cover-base64');
  const out=new Uint8Array(raw.length);
  for(let i=0;i<raw.length;i++)out[i]=raw.charCodeAt(i);
  return out;
}
export function encodeCoverBytes(bytes:Uint8Array){
  let raw='';
  for(let i=0;i<bytes.length;i+=8192)raw+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return btoa(raw);
}
export function parseReaderCoverBackup(text:string):ReaderCoverBackup{
  if(new TextEncoder().encode(text).length>COVER_BACKUP_LIMIT)throw Error('cover-backup-limit');
  const raw=JSON.parse(text);
  if(!raw||typeof raw!=='object'||Array.isArray(raw)||Object.keys(raw).length!==3||raw.format!=='tsugi-reader-covers'||raw.version!==1||!Array.isArray(raw.covers)||raw.covers.length>COVER_COUNT_LIMIT)throw Error('cover-backup');
  const seen=new Set<string>();let total=0;
  const covers:CoverBackupRow[]=raw.covers.map((row:CoverBackupRow)=>{
    if(!row||typeof row!=='object'||Array.isArray(row)||Object.keys(row).length!==4||!validCoverKey(row.key)||seen.has(row.key)||!allowedSize(row,true))throw Error('cover-record');
    const bytes=coverBytes(row.data);
    if(!validCoverImageBytes(bytes,row))throw Error('cover-image');
    total+=bytes.length;if(total>COVER_TOTAL_LIMIT)throw Error('cover-backup-limit');
    seen.add(row.key);
    return {key:row.key,width:row.width,height:row.height,data:row.data};
  });
  return {format:'tsugi-reader-covers',version:1,covers};
}
export async function decodeReaderCover(row:CoverBackupRow):Promise<CoverRecord>{
  const bytes=coverBytes(row.data);
  if(!validCoverKey(row.key)||!validCoverImageBytes(bytes,row))throw Error('cover-image');
  const image=new Blob([bytes.buffer],{type:'image/jpeg'});
  const bitmap=await createImageBitmap(image);
  try{if(bitmap.width!==row.width||bitmap.height!==row.height)throw Error('cover-decode');}
  finally{bitmap.close();}
  return {key:row.key,width:row.width,height:row.height,image};
}
function encodeCanvas(canvas:HTMLCanvasElement,quality:number){return new Promise<Blob>((resolve,reject)=>canvas.toBlob(blob=>blob?resolve(blob):reject(Error('cover-encode')),'image/jpeg',quality));}
/** Import copies and re-encodes the selected raster locally, stripping
 * metadata and avoiding external URLs, arbitrary paths or active content. */
export async function prepareReaderCover(file:File):Promise<CoverImage>{
  if(file.size<1||file.size>COVER_FILE_LIMIT)throw Error('cover-file-size');
  const bytes=new Uint8Array(await file.arrayBuffer()),info=coverImageInfo(bytes);
  if(!info||!allowedSize(info))throw Error('cover-format');
  const bitmap=await createImageBitmap(new Blob([bytes.buffer],{type:info.type}));
  try{
    if(!allowedSize(bitmap))throw Error('cover-dimensions');
    const scale=Math.min(1,1000/bitmap.width,1500/bitmap.height);
    const canvas=document.createElement('canvas');
    canvas.width=Math.round(bitmap.width*scale);canvas.height=Math.round(bitmap.height*scale);
    if(!allowedSize(canvas,true))throw Error('cover-aspect');
    const context=canvas.getContext('2d',{alpha:false});
    if(!context)throw Error('cover-canvas');
    context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);
    context.drawImage(bitmap,0,0,canvas.width,canvas.height);
    for(const quality of [.88,.78,.65,.5,.35]){
      const image=await encodeCanvas(canvas,quality),encoded=new Uint8Array(await image.arrayBuffer());
      if(validCoverImageBytes(encoded,canvas))return {image,width:canvas.width,height:canvas.height};
    }
    throw Error('cover-encoded-size');
  }finally{bitmap.close();}
}
