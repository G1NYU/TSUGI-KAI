import { describe, expect, it, vi } from 'vitest';
import { animeThemeRequestByMalId, parseAnimeThemesByMalId } from '../src/lib/music/anime-themes';
import { decodeAnimeSeriesLinks, decodeWrittenEditions, fetchAnimeSeriesLinks, writtenEditionUrl, normalizeSeriesIntent, publicWatchMalId, relatedMalUrl } from '../src/lib/anime-series-links';

const season1 = 49403;
const season2 = 58514;
function release(id: number, mal: number, name: string, song: string, artist: string) {
  return { id, name, resources: [{ site: 'MyAnimeList', external_id: mal }],
    animethemes: [{ id, type: 'OP', sequence: 1, song: { title: song, artists: [{ name: artist }] } }] };
}
const first = release(100, season1, 'The Apothecary Diaries', 'Hana ni Natte', 'Ryokuoushoku Shakai');
const second = release(101, season2, 'The Apothecary Diaries Season 2', 'Hyakka Ryouran', 'Lilas Ikuta');

describe('series links use exact public identities', () => {
  it('only admits a verified MAL anime identity, never an IMDb, TMDB or Kitsu number', () => {
    expect(publicWatchMalId('mal:49403')).toBe(season1);
    expect(['kitsu:49403','tmdb:tv:49403','imdb:49403','mal:0','mal:0002','mal:2147483648'].map(publicWatchMalId)).toEqual(Array(6).fill(undefined));
    expect(normalizeSeriesIntent('  Title   One ')).toEqual({ title:'Title One' });
    expect(normalizeSeriesIntent('<>')).toBeNull();
  });
  it('requests exact season-specific resources and does not accept a wrong season or ambiguous mapping', () => {
    const url = animeThemeRequestByMalId(season2);
    expect(url.searchParams.get('filter[site]')).toBe('MyAnimeList');
    expect(url.searchParams.get('filter[external_id]')).toBe(String(season2));
    expect(url.searchParams.get('q')).toBeNull();
    expect(parseAnimeThemesByMalId({anime:[first,second]}, season1).results[0].themes[0].title).toBe('Hana ni Natte');
    expect(parseAnimeThemesByMalId({anime:[first,second]}, season2).results[0].themes[0].title).toBe('Hyakka Ryouran');
    expect(parseAnimeThemesByMalId({anime:[first]}, season2).results).toEqual([]);
    expect(parseAnimeThemesByMalId({anime:[second,{...second,id:102}]}, season2).results).toEqual([]);
    expect(parseAnimeThemesByMalId({anime:[second],links:{next:'https://example.test/other'}}, season2).results).toEqual([]);
    expect(parseAnimeThemesByMalId({anime:[{...second,resources:[{site:'AniList',external_id:season2}]}]}, season2).results).toEqual([]);
  });
  it('keeps written works with similar titles distinct and builds only fixed catalogue URLs', () => {
    const related = decodeAnimeSeriesLinks({data:[
      {relation:'Adaptation',entry:[
        {mal_id:42,type:'manga',name:'The Apothecary Diaries',url:'https://private.example.test/secret'},
        {mal_id:43,type:'manga',name:'The Apothecary Diaries'},
        {mal_id:42,type:'manga',name:'Duplicate'},
      ]},
      {relation:'Sequel',entry:[
        {mal_id:season2,type:'anime',name:'The Apothecary Diaries Season 2'},
        {mal_id:season1,type:'anime',name:'Self'},
      ]},
      {relation:'Other',entry:[{mal_id:50,type:'manga',name:'Unverified'}]},
    ]}, season1);
    expect(related.map(relatedMalUrl)).toEqual([
      'https://myanimelist.net/manga/42','https://myanimelist.net/manga/43','https://myanimelist.net/anime/58514',
    ]);
    expect(JSON.stringify(related)).not.toContain('private.example.test');
  });
  it('routes written formats only from active, exactly verified catalogue mappings', () => {
    const source={my_anime_list:{id:42}};
    const base={source,state:'active',merged_with:null,content_rating:'safe',title:'The Apothecary Diaries'};
    const rows=decodeWrittenEditions({data:{series:[
      {...base,id:84242,type:'novel'},
      {...base,id:222,type:'manga'},
      {...base,id:333,type:'manga',state:'merged',merged_with:222},
      {...base,id:3324,type:'manga',source:{my_anime_list:{id:43}}},
      {...base,id:444,type:'novel',content_rating:'erotica'},
    ]}},42);
    expect(rows.map(writtenEditionUrl)).toEqual([
      'https://mangabaka.org/novel/84242','https://mangabaka.org/manga/222',
    ]);
  });
  it('looks up relations without a title, profile, credentials or a following redirect', async () => {
    const fetch = vi.fn(async () => new Response(JSON.stringify({data:[]})));
    expect(await fetchAnimeSeriesLinks(season1, new AbortController().signal, fetch)).toEqual([]);
    expect(fetch).toHaveBeenCalledWith(
      'https://api.tenrai.org/v1/anime/49403/relations?sfw=true',
      expect.objectContaining({ credentials:'omit',redirect:'error',referrerPolicy:'no-referrer' }),
    );
  });
});
