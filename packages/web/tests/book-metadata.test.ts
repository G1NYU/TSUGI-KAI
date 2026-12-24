import { describe, expect, it } from 'vitest';
import { bookCoverUrl, bookDisplayTitle, bookMetadataSearchUrl, bookWorkUrl, parseOpenLibrarySearch, readBookMetadata } from '../src/app/read/book-metadata';
const fixture={key:'/works/OL123W',title:'The actual book',author_name:['A. Writer'],first_publish_year:1999,cover_i:123,first_sentence:['A beginning.']};
describe('Open Library metadata admission',()=>{
  it('projects only bounded work metadata and stable identifiers',()=>{
    const rows=parseOpenLibrarySearch({docs:[{...fixture,privateUrl:'https://private.invalid'},fixture,{...fixture,key:'https://evil.invalid/OL123W'}]});
    expect(rows).toEqual([{source:'openlibrary',workId:'OL123W',title:'The actual book',authors:['A. Writer'],firstPublished:1999,coverId:123,description:'A beginning.'}]);
    expect(bookCoverUrl(rows[0])).toBe('https://covers.openlibrary.org/b/id/123-M.jpg?default=false');
    expect(bookWorkUrl(rows[0])).toBe('https://openlibrary.org/works/OL123W');
    expect(bookDisplayTitle({title:'local',metadata:rows[0]})).toBe('The actual book');
    expect(bookDisplayTitle({title:'local',metadata:{...rows[0],source:'unknown'}})).toBe('local');
    expect(bookCoverUrl({...rows[0],coverId:'https://evil.invalid'})).toBeUndefined();
    expect(readBookMetadata({...rows[0],workId:'OL123M'})).toBeNull();
    expect(()=>parseOpenLibrarySearch({docs:Array(101).fill(fixture)})).toThrow();
  });
  it('sends explicit bounded search text or normalized ISBN only to Open Library',()=>{
    const isbn=bookMetadataSearchUrl('978-0-123456-78-9');
    expect(isbn.origin).toBe('https://openlibrary.org');
    expect(isbn.searchParams.get('isbn')).toBe('9780123456789');
    expect(bookMetadataSearchUrl(' title & author ').searchParams.get('q')).toBe('title & author');
    expect(()=>bookMetadataSearchUrl('')).toThrow();
    expect(()=>bookMetadataSearchUrl('x'.repeat(241))).toThrow();
  });
});
