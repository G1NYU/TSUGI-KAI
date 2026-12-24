import type { SourceNovel } from './lnreader-actions';

export type NovelSourceLink = { sourceKey: string; novel: SourceNovel; chapter?: string; chapterName?: string; paragraph?: number };
const STORAGE='tsugi-lnreader-shelf-links-v1';
const MAX=512;
const isRecord=(value:unknown):value is Record<string,unknown>=>!!value&&typeof value==='object'&&!Array.isArray(value);
const bounded=(value:unknown,size:number):value is string=>typeof value==='string'&&value.length>0&&value.length<=size&&!/[\x00-\x1f\x7f]/u.test(value);

function validSourceLink(row:unknown):row is NovelSourceLink {
  return isRecord(row)&&bounded(row.sourceKey,320)&&isRecord(row.novel)&&bounded(row.novel.name,240)&&bounded(row.novel.path,2048)&&
    (row.novel.cover===undefined||bounded(row.novel.cover,2048))&&(row.novel.author===undefined||bounded(row.novel.author,240))&&
    (row.chapter===undefined||bounded(row.chapter,2048))&&(row.chapterName===undefined||bounded(row.chapterName,240))&&
    (row.paragraph===undefined||typeof row.paragraph==='number'&&Number.isSafeInteger(row.paragraph)&&row.paragraph>=0&&row.paragraph<3200);
}
export function readNovelSourceLinks(storage:Pick<Storage,'getItem'>=localStorage) {
  try {
    const raw=storage.getItem(STORAGE);
    if(!raw||raw.length>2_500_000)return new Map<string,NovelSourceLink>();
    const json:unknown=JSON.parse(raw);
    if(!Array.isArray(json)||json.length>MAX)return new Map<string,NovelSourceLink>();
    const links=new Map<string,NovelSourceLink>();
    for(const entry of json)if(Array.isArray(entry)&&/^[a-f0-9]{32}$/u.test(entry[0])&&validSourceLink(entry[1]))links.set(entry[0],entry[1]);
    return links;
  } catch { return new Map<string,NovelSourceLink>(); }
}
export function writeNovelSourceLink(id:string,link:NovelSourceLink|null,storage:Pick<Storage,'getItem'|'setItem'>=localStorage) {
  const links=readNovelSourceLinks(storage);
  if (!/^[a-f0-9]{32}$/u.test(id)||link&&!validSourceLink(link)) throw new Error('lnreader-edition-link');
  if (link) links.set(id,link);
  else links.delete(id);
  const bytes=JSON.stringify([...links]);
  if(links.size>MAX||bytes.length>2_500_000)throw new Error('lnreader-edition-link');
  storage.setItem(STORAGE,bytes);
  return links;
}
