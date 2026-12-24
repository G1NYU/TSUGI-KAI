import { animeStarterThemes } from '../src/lib/music/anime-starters';
import { describe, expect, it, vi } from 'vitest';
import {
  animeThemeArtwork, appleAnimeArtwork, asAnimeThemeCredit, matchingSavedThemeCredits, mergeAnimeThemeCredits, animeThemeBrowseRequest, animeThemeRequest, browseAnimeThemes, fetchAnimeChart, ITUNES_ANIME_CHART, parseAnimeChart, decodeSavedAnimeThemes, encodeSavedAnimeThemes, parseAnimeThemePage, searchAnimeThemes, toggleSavedAnimeTheme,
} from '../src/lib/music/anime-themes';

const theme = (id: number, type: string, sequence: number, title: string) => ({
  id, type, sequence, song: { title, artists: [{ name: 'Performer' }, { name: 'Performer' }], url: 'https://ignored.test/recording' },
  animethemeentries: [{ videos: [{ link: 'https://ignored.test/video' }] }],
});
const raw = { anime: [
  { id: 5, name: 'Twin Title', season: 'Spring', year: 2005, animethemes: [
    theme(4, 'ED', 1, 'Closing'), theme(2, 'OP', 2, 'Opening B'), theme(1, 'OP', 1, 'Opening A'),
    theme(1, 'OP', 1, 'Duplicate'), theme(3, 'INSERT', 1, 'Undocumented Type'),
  ]},
  { id: 7, name: 'Twin Title', season: 'Fall', year: 2011, animethemes: [theme(1, 'OP', 1, 'Separate work')] },
], meta: { last_page: 40 }, links: { next: 'https://ignored.test/next' } };

describe('AnimeThemes metadata boundary', () => {
  it('uses a bounded fixed-origin search with explicit OP/ED metadata only', () => {
    const url = animeThemeRequest('  Twin   Title & other ', 2);
    expect(url.origin).toBe('https://api.animethemes.moe');
    expect(url.pathname).toBe('/anime/');
    expect(url.searchParams.get('q')).toBe('Twin Title & other');
    expect(url.searchParams.get('include')).toBe('animethemes.song.artists,images');
    expect(url.searchParams.get('page[size]')).toBe('8');
    expect(() => animeThemeRequest('a', 1)).toThrow();
    expect(() => animeThemeRequest('Twin Title', 31)).toThrow();
  });
  it('sorts OP and ED versions by sequence, keeps editions distinct and ignores media fields', () => {
    const page = parseAnimeThemePage(raw, 1);
    expect(page.results.map(row => [row.id, row.season])).toEqual([[5, 'spring'], [7, 'fall']]);
    expect(page.results[0].themes.map(t => [t.id,t.title])).toEqual([[1,'Opening A'],[2,'Opening B'],[4,'Closing']]);
    expect(page.results[0].themes[0].artists).toEqual(['Performer']);
    expect(JSON.stringify(page)).not.toContain('ignored.test');
    expect(page.more).toBe(true);
    expect(parseAnimeThemePage(raw, 30).more).toBe(false);
  });
  it('requests anonymously and fails safely on blocked or oversized responses', async () => {
    const signal = new AbortController().signal;
    const fetcher = vi.fn(async () => new Response(JSON.stringify(raw)));
    expect((await searchAnimeThemes('Twin Title', 1, signal, fetcher)).results).toHaveLength(2);
    expect(fetcher).toHaveBeenCalledWith(expect.any(URL), expect.objectContaining({redirect:'error', credentials:'omit', referrerPolicy:'no-referrer', signal}));
    await expect(searchAnimeThemes('Twin Title', 1, signal, async () => new Response('', {status:403}))).rejects.toThrow();
    await expect(searchAnimeThemes('Twin Title', 1, signal, async () => new Response(' '.repeat(800_000)))).rejects.toThrow();
  });
  it('keeps saved identity and type separate from playback', () => {
    const r = parseAnimeThemePage(raw, 1).results;
    const one = {animeId: r[0].id, anime: r[0].title, theme: r[0].themes[0]};
    const two = {animeId: r[1].id, anime: r[1].title, theme: r[1].themes[0]};
    const rows = toggleSavedAnimeTheme(toggleSavedAnimeTheme([], one), two);
    expect(decodeSavedAnimeThemes(encodeSavedAnimeThemes(rows))).toEqual([two,one]);
    expect(toggleSavedAnimeTheme(rows, one)).toEqual([two]);
    const long = { ...one, theme: { ...one.theme, artists: Array.from({length:12},(_,i)=>String(i).padEnd(240,'x')) } };
    expect(() => encodeSavedAnimeThemes(Array.from({length:250},(_,i)=>({...long,animeId:i+1})))).toThrow('anime-theme-save-limit');
    expect(decodeSavedAnimeThemes(JSON.stringify({version:1,themes:[{...one,theme:{...one.theme,kind:'invented'}}]}))).toEqual([]);
  });
});

describe('Anime Music browse feeds', () => {
  const song = (id: string, href = `https://music.apple.com/jp/album/a/123?i=${id}&uo=2`, genre = '29') => ({
    id: { label: href, attributes: { 'im:id': id } },
    category: { attributes: { 'im:id': genre } },
    'im:name': { label: `Song ${id}` }, 'im:artist': { label: 'Artist' },
    'im:image': [{ label: 'https://ignored.test/image' }],
    link: [{ attributes: { rel:'enclosure', href:'https://ignored.test/preview' } }],
  });

  it('uses the documented newest production ordering and never follows pagination URLs', async () => {
    const url = animeThemeBrowseRequest(2);
    expect(url.searchParams.get('sort')).toBe('-year,-id');
    expect(url.searchParams.get('page[number]')).toBe('2');
    expect(url.searchParams.has('q')).toBe(false);
    expect(() => animeThemeBrowseRequest(0)).toThrow();
    const fetcher = vi.fn(async () => new Response(JSON.stringify({ anime: raw.anime, links: { next: 'https://ignored.test' } })));
    expect(await browseAnimeThemes(2, new AbortController().signal, fetcher)).toMatchObject({ page: 2, more: true });
    expect(fetcher).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledWith(url, expect.objectContaining({ credentials:'omit', redirect:'error' }));
  });

  it('keeps the original ranks, requires the Anime genre and exact official track link, retains official artwork but strips previews', async () => {
    const feed = { feed: { entry: [song('66'), song('11','https://ignored.test/jp/album/a/123?i=11'),
      song('77', 'https://itunes.apple.com/jp/album/a/id123?i=77'), song('66'), song('99', undefined, '11'),
      song('108', 'https://music.apple.com/jp/album/a/123?i=800'), song('109','https://u@music.apple.com/jp/album/a/123?i=109')] } };
    expect(parseAnimeChart(feed)).toEqual([
      { id:'66', rank:1, title:'Song 66', artist:'Artist', link:'https://music.apple.com/jp/album/a/123?i=66' },
      { id:'77', rank:3, title:'Song 77', artist:'Artist', link:'https://itunes.apple.com/jp/album/a/id123?i=77' },
    ]);
    const signal = new AbortController().signal;
    const fetcher = vi.fn(async () => new Response(JSON.stringify(feed)));
    expect((await fetchAnimeChart(signal, fetcher)).map(row => row.rank)).toEqual([1,3]);
    expect(fetcher).toHaveBeenCalledWith(new URL(ITUNES_ANIME_CHART),
      expect.objectContaining({ signal, credentials:'omit', redirect:'error', referrerPolicy:'no-referrer' }));
    expect(() => parseAnimeChart({ feed:{ entry:Array(11).fill(song('1')) } })).toThrow();
  });
});

describe('Artwork and saved recordings in the anime theme shelves', () => {
  const apple = 'https://is1-ssl.mzstatic.com/image/thumb/Music/v4/a/b/c/release.jpg/170x170bb.png';
  const themeImage = 'https://images.animethemes.moe/image/test.jpg';
  it('only renders official still image URLs, prefers a large series cover, and persists the artwork with old saves', () => {
    const row = { ...raw.anime[0], images: [{facet:'Small Cover',link:'https://images.animethemes.moe/small.webp'},
      {facet:'LARGE_COVER',link:themeImage},{facet:'Large Cover',link:'https://private.invalid/a.jpg'}] };
    const [anime] = parseAnimeThemePage({ anime: [row] }, 1).results;
    expect(anime.artwork).toBe(themeImage);
    const saved = {animeId:anime.id,anime:anime.title,theme:anime.themes[0],artwork:anime.artwork};
    expect(decodeSavedAnimeThemes(encodeSavedAnimeThemes([saved]))[0]).toEqual(saved);
    expect(animeThemeArtwork('https://images.animethemes.moe/still.jpg?key=hidden')).toBeUndefined();
    expect(animeThemeArtwork('https://images.animethemes.moe.evil.invalid/a.jpg')).toBeUndefined();
    expect(appleAnimeArtwork(apple,440)).toBe(apple.replace('170x170bb.png','440x440bb.jpg'));
    expect(appleAnimeArtwork(apple.replace('mzstatic.com','mzstatic.com.invalid'),440)).toBeUndefined();
  });
  it('recognises the reported ending only with the known artist, with no guesses across incompatible credits', () => {
    const savedRecordings = [{ title: 'TO ALL THA DREAMERS', artist: 'SOUL’D OUT' }];
    const [savedEnding] = matchingSavedThemeCredits(animeStarterThemes,savedRecordings);
    expect(savedEnding).toMatchObject({anime:'Yakitate!! Japan',theme:{kind:'ED',number:2}});
    expect(matchingSavedThemeCredits(animeStarterThemes,[{...savedRecordings[0],artist:'Karaoke cover'}])).toEqual([]);
    expect(matchingSavedThemeCredits([...animeStarterThemes,{...savedEnding,key:'other',anime:'Other'}],savedRecordings)).toEqual([]);
    expect(mergeAnimeThemeCredits([savedEnding],[savedEnding])).toEqual([savedEnding]);
    const old = {animeId:5,anime:'Old catalogue',theme:{id:42,title:'Untouched',kind:'OP' as const,number:null,artists:[]}};
    expect(mergeAnimeThemeCredits([asAnimeThemeCredit(old)],[savedEnding])).toHaveLength(2);
  });
});
