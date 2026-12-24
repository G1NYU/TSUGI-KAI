import { describe, expect, it } from 'vitest';
import { searchLocalLibrary, type LibrarySearchRecord } from '../src/lib/local-library-search';

describe('My Library search model', () => {
  const current: LibrarySearchRecord = {target:{kind:'watch',profileId:1,mediaType:'series',id:'mal:49403'},title:'The Apothecary Diaries'};
  const other: LibrarySearchRecord = {target:{kind:'watch',profileId:2,mediaType:'series',id:'mal:49403'},title:current.title};
  const manga: LibrarySearchRecord = {target:{kind:'manga',mangaId:222,sourceId:'2817463819994521845'},title:current.title};
  const novel: LibrarySearchRecord = {target:{kind:'novel',id:'novel-public-fixture'},title:current.title};
  const book: LibrarySearchRecord = {target:{kind:'book',id:'book-fixture'},title:'Résumé',subtitle:'The Apothecary Diaries'};
  const songs: LibrarySearchRecord = {target:{kind:'playlist',id:'playlist-fixture',sourceId:'disconnected'},title:'Apothecary OST',available:false};

  it('scopes Watch results to the active profile and keeps equivalent titles separate', () => {
    const rows=[current,other,manga,manga,novel,book,songs];
    expect(searchLocalLibrary(rows,'the apothecary diaries',1).map(item=>item.target))
      .toEqual([current.target,manga.target,novel.target,book.target]);
    expect(searchLocalLibrary(rows,'apothecary',undefined,'watch')).toHaveLength(0);
    expect(searchLocalLibrary(rows,'apothecary',2,'watch')).toMatchObject([{target:other.target}]);
  });
  it('folds accents, ranks exact matches and does not change unavailable owners', () => {
    expect(searchLocalLibrary([songs,book,manga],'resume').map(row=>row.target)).toEqual([book.target]);
    expect(searchLocalLibrary([songs,manga],'apothecary',1,'playlist')).toMatchObject([{target:songs.target,available:false}]);
  });
  it('rejects URL-shaped targets and does not expose a library on an empty query', () => {
    const bad:LibrarySearchRecord={target:{kind:'vault',jobId:'https://private.example/download'},title:current.title};
    expect(searchLocalLibrary([bad,current],'apothecary',1)).toMatchObject([{target:current.target}]);
    expect(searchLocalLibrary([current],'',1)).toEqual([]);
  });
});
