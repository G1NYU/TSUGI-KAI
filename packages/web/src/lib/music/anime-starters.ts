/* eslint-disable lingui/no-unlocalized-strings -- credited proper names and publisher URLs */
import { appleAnimeArtwork, type AnimeThemeCredit, type ThemeKind } from './anime-themes';

function credit(key: string, anime: string, kind: ThemeKind, number: number, title: string, artist: string,
  publisher: string, cover?: string): AnimeThemeCredit {
  return { key: 'credit:' + key, anime, theme: { kind, number, title, artists: [artist] },
    credit: publisher, ...(cover?{artwork:appleAnimeArtwork('https://is1-ssl.mzstatic.com/image/thumb/' + cover + '/100x100bb.jpg', 440)}:{}) };
}

/** Publisher-credited themes, with their corresponding releases' artwork
 * from the iTunes catalogue. Stable local keys, never invented AnimeThemes IDs. */
export const animeStarterThemes = [
  credit('cowboy-bebop-op1','Cowboy Bebop','OP',1,'Tank!','SEATBELTS','https://www.jvcmusic.co.jp/flyingdog/BEBOP/',
    'Music115/v4/5a/bb/df/5abbdf28-bf0e-0530-e5f8-0f0ca3150e0a/195081633657.jpg'),
  credit('cowboy-bebop-ed1','Cowboy Bebop','ED',1,'The Real Folk Blues','Mai Yamane','https://www.milanrecords.com/release/seatbelts-cowboy-bebop-the-real-folk-blues-legends-2x-lp/',
    'Music125/v4/ed/80/e0/ed80e0be-e713-6614-cef0-d4f0d3478b59/195081680514.jpg'),
  credit('samurai-champloo-op1','Samurai Champloo','OP',1,'battlecry','Nujabes feat. Shing02','https://record-day.jp/item/sbfd001/',
    'Music116/v4/be/59/2b/be592b54-496f-bd59-9e46-49fa2f45a717/VICL-61411.jpg'),
  credit('samurai-champloo-ed1','Samurai Champloo','ED',1,'Shiki no Uta','MINMI','https://record-day.jp/item/sbfd001/',
    'Music116/v4/be/59/2b/be592b54-496f-bd59-9e46-49fa2f45a717/VICL-61411.jpg'),
  credit('mha-2-op1','My Hero Academia Season 2','OP',1,'Peace Sign','Kenshi Yonezu','https://heroaca.com/music/music_2nd_1/',
    'Music114/v4/a2/60/65/a260650f-8967-2697-ff52-ef65589ab38f/jacket_SRCL09458B00Z_550.jpg'),
  credit('mha-2-ed1','My Hero Academia Season 2','ED',1,'Dakara, Hitori Janai','Little Glee Monster','https://heroaca.com/music/music_2nd_1/',
    'Music114/v4/8c/6e/f8/8c6ef81c-d451-8edc-f2e9-bb1b2db0b06b/jacket_SRXX02336B00Z_550.jpg'),
  credit('yakitate-japan-ed2','Yakitate!! Japan','ED',2,'To All Tha Dreamers',"SOUL'd OUT",'https://www.sunrise-world.net/titles/pickup_260.php',
    'Music124/v4/29/37/9e/29379e4f-720c-49c0-4514-37d1c7b61f72/jacket_SECL00142B00Z_550.jpg'),
  credit('frieren-op1','Frieren: Beyond Journey’s End','OP',1,'Yuusha','YOASOBI','https://frieren-anime.jp/music/1st_1/'),
  credit('frieren-op2','Frieren: Beyond Journey’s End','OP',2,'Haru','Yorushika','https://frieren-anime.jp/music/1st_2/'),
  credit('frieren-ed','Frieren: Beyond Journey’s End','ED',1,'Anytime Anywhere','milet','https://frieren-anime.jp/music/1st_1/'),
  credit('frieren-bliss','Frieren: Beyond Journey’s End','ED',1,'bliss','milet','https://frieren-anime.jp/news/465/'),
  credit('apothecary-diaries-op1','The Apothecary Diaries','OP',1,'Hana ni Natte','Ryokuoushoku Shakai','https://kusuriyanohitorigoto.jp/season1/'),
  credit('apothecary-diaries-ed1','The Apothecary Diaries','ED',1,'Aikotoba','AiNA THE END','https://kusuriyanohitorigoto.jp/season1/news/20231113_1.html'),
] as const;

export function decodeSavedStarterThemes(raw: string | null): Set<string> {
  const keys = new Set(animeStarterThemes.map(entry => entry.key));
  if (!raw || raw.length > 1500) return new Set();
  try {
    const data: unknown = JSON.parse(raw);
    return new Set(Array.isArray(data) ? data.filter((value): value is string => typeof value === 'string' && keys.has(value)) : []);
  } catch { return new Set(); }
}
