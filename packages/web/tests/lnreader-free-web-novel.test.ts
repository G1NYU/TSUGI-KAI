import { describe, expect, it } from 'vitest';
import { freeWebNovelIndexURL, parseFreeWebNovelIndex } from '../src/app/read/lnreader-free-web-novel';

const origin='https://freewebnovel.com';
const edition='/novel/sample-title';
const ranges='<select id="indexselect">'+[1,41,81].map((n)=>
  '<option value="'+edition+'">C.'+n+' - C.'+Math.min(n+39,99)+'</option>').join('')+
  '<option value="/not-a-page">advertisement</option></select>';
const item=(path:string,label:string)=>'<li><a href="'+path+'">'+label+'</a></li>';

describe('Free Web Novel public index compatibility',()=>{
  it('only opens the validated edition path and a bounded page number',()=>{
    expect(freeWebNovelIndexURL('novel/sample-title','1')?.href).toBe(origin+edition);
    expect(freeWebNovelIndexURL(origin+edition,'2')?.href).toBe(origin+edition+'?page=2');
    for(const path of ['//example.org'+edition, origin+'.example.org'+edition, edition+'/chapter-1',
      edition+'?page=1',edition+'#x',edition+'/../other', '/novel/another%2ftitle']) {
      expect(freeWebNovelIndexURL(path,'1')).toBeUndefined();
    }
    for(const page of ['0','5001','1&x=3',undefined])expect(freeWebNovelIndexURL(edition,page)).toBeUndefined();
  });

  it('keeps only listed chapters for this edition and decodes the page ranges',()=>{
    const index=freeWebNovelIndexURL(edition,'1')!;
    const html='<h1>Sample &amp; Story</h1><meta property="og:description" content="A sample.">'+ ranges+
      '<ol>'+item(edition+'/chapter-90','Not in index')+'</ol><ul id="idData">'+
      item(edition+'/chapter-1','Chapter 1')+item(origin+edition+'/chapter-2','Chapter 2')+
      item(edition+'/chapter-2','Duplicate')+item('/novel/different/chapter-1','Wrong edition')+
      item('https://example.org'+edition+'/chapter-3','Other host')+
      item(edition+'/chapter-4?token=secret','Not an ordinary listed chapter')+'</ul>';
    expect(parseFreeWebNovelIndex(html,index)).toMatchObject({name:'Sample & Story',summary:'A sample.',totalPages:3,
      chapters:[{name:'Chapter 1',path:edition.slice(1)+'/chapter-1'},{name:'Chapter 2',path:edition.slice(1)+'/chapter-2'}]});
  });

  it('does not treat a challenge, wrong index, or synthetic missing list as a book',()=>{
    const index=freeWebNovelIndexURL(edition,'2')!;
    expect(()=>parseFreeWebNovelIndex('<form id="challenge-form">Access denied</form>',index)).toThrow('lnreader-source-unavailable');
    const exact='<ul id="idData">'+item(edition+'/chapter-41','Chapter 41')+'</ul>';
    expect(()=>parseFreeWebNovelIndex(exact,new URL(origin+edition+'?page=2&extra=1'))).toThrow();
    expect(parseFreeWebNovelIndex(exact,index)).toMatchObject({totalPages:2,chapters:[{name:'Chapter 41'}]});
  });
});
