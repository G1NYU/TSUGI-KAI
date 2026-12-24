/* eslint-disable lingui/no-unlocalized-strings -- Fixed source HTML selectors and protocol tokens, not interface copy. */
import { load } from 'cheerio/slim';

const ORIGIN = 'https://freewebnovel.com';
const TITLE_PATH = /^\/novel\/[a-z\d][a-z\d-]{0,199}$/i;
const MAX_PAGES = 5000;

export function freeWebNovelIndexURL(raw: unknown, page: unknown): URL | undefined {
  if(typeof raw!=='string'||raw.length>240||/[\s\\]/u.test(raw)||
    typeof page!=='string'||!/^\d{1,4}$/.test(page)||Number(page)<1||Number(page)>MAX_PAGES)return;
  // Accept original search paths or canonical URLs, not URLs supplied by page
  // scripts. Only the two public index shapes are requested by this adapter.
  const path=raw.startsWith(ORIGIN+'/')?raw.slice(ORIGIN.length):raw.startsWith('novel/')?'/'+raw:raw;
  if(!TITLE_PATH.test(path))return;
  const url=new URL(path,ORIGIN);
  if(Number(page)>1)url.searchParams.set('page',String(Number(page)));
  return url;
}

function clean(value: string | undefined, limit: number) {
  return value?.replace(/\s+/gu,' ').trim().slice(0,limit) || undefined;
}

export function parseFreeWebNovelIndex(html: string, index: URL) {
  const page=index.searchParams.get('page')??'1';
  const canonical=freeWebNovelIndexURL(index.href.split('?')[0],page);
  if(canonical?.href!==index.href||html.length>1024*1024)throw new Error('lnreader-source-unavailable');

  // Parse inert HTML. Never load these nodes into a live WebView.
  const $=load(html);
  const list=$('ul#idData');
  if(list.length!==1)throw new Error('lnreader-source-unavailable');
  const chapters=new Map<string,{name:string;path:string}>();
  for(const entry of list.find('li a[href]').slice(0,100).toArray()){
    const raw=entry.attribs.href;
    const path=raw.startsWith(ORIGIN+'/')?raw.slice(ORIGIN.length):raw;
    if(!path.startsWith(index.pathname+'/')||!/^chapter-\d{1,9}$/.test(path.slice(index.pathname.length+1)))continue;
    const name=clean($(entry).text(),240);
    // The installed extension joins its site URL (already ending in /)
    // to the chapter's relative path.
    if(name&&!chapters.has(path))chapters.set(path,{name,path:path.slice(1)});
  }
  if(!chapters.size)throw new Error('lnreader-source-unavailable');

  // The range selector labels declare the pages; its values currently repeat
  // the title URL. Count only contiguous ranges, not arbitrary option values.
  const ranges = new Map<number,number>();
  for(const entry of $('#indexselect option').slice(0,MAX_PAGES).toArray()){
    const match=/^C\.\s*(\d{1,9})\s*[-–]\s*C\.\s*(\d{1,9})$/i.exec(clean($(entry).text(),80)??'');
    if(!match)continue;
    const first=Number(match[1]),last=Number(match[2]);
    if(first>=1&&last>=first&&last-first<40&&!ranges.has(first))ranges.set(first,last);
  }
  let pages=0, next=1;
  while(pages<MAX_PAGES && ranges.has(next)){
    const end=ranges.get(next)!;
    pages++;
    if(end-next!==39)break;
    next=end+1;
  }
  return {
    chapters:[...chapters.values()],
    totalPages:Math.max(Number(page),pages),
    name:clean($('h1').first().text(),240),
    summary:clean($('meta[property="og:description"]').first().attr('content'),4500),
    cover:$('meta[property="og:image"]').first().attr('content')
  };
}
