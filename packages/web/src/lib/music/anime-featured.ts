import { officialAnimeVideos } from './anime-official-videos';
import type { AnimeThemeCredit, AnimeThemedSeries } from './anime-themes';
import { asAnimeThemeCredit } from './anime-themes';
import { readMalTheme } from './mal-anime-themes';

/** The featured opening on each exact MAL series (not an arbitrary provider result).
 * Art is served by AniList, recorded from Media(idMal:, type: ANIME); never ships
 * the offline prototype's excerpts or embeds. Keep music and art independent. */
/* eslint-disable lingui/no-unlocalized-strings -- Exact names/credit identifiers and CDN paths. */
const base = 'https://s4.anilist.co/file/anilistcdn/media/anime/';
export const featuredSeries = [
  {malId:21, aniId:21, year:1999, title:'One Piece', aliases:['ONE PIECE'], song:'We Are!', artist:'Hiroshi Kitadani',
    banner:base+'banner/21-wf37VakJmZqs.jpg',cover:base+'cover/large/bx21-ELSYx3yMPcKM.jpg', position:'48% 42%', compact:'36% 43%'},
  {malId:16498, aniId:16498, year:2013, title:'Attack on Titan', aliases:['Shingeki no Kyojin','Shingeki no Kyojin (Attack on Titan)'], song:'Guren no Yumiya', artist:'Linked Horizon',
    banner:base+'banner/16498-8jpFCOcDmneX.jpg',cover:base+'cover/large/bx16498-buvcRTBx4NSm.jpg', position:'60% 48%', compact:'52% 46%'},
  {malId:1, aniId:1, year:1998, title:'Cowboy Bebop', aliases:['Cowboy Bebop'], song:'Tank!', artist:'SEATBELTS',
    banner:base+'banner/1-OquNCNB6srGe.jpg',cover:base+'cover/large/bx1-GCsPm7waJ4kS.png', position:'54% 46%', compact:'49% 48%'},
] as const;
/* eslint-enable lingui/no-unlocalized-strings */

export const themeFold = (value:string) => value.normalize('NFKC').toLowerCase().replace(/\s*\((?=[^()]*[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}])[^()]+\)/gu,'')
  .replace(/[^\p{L}\p{M}\p{N}]+/gu,' ').trim();
export const featuredForTitle = (title:string) => featuredSeries.find(entry =>
  [entry.title,...entry.aliases].some(alias=>themeFold(alias)===themeFold(title)));
export const featuredForCredit = (row:AnimeThemeCredit) => row.provider==='mal'
  ? featuredSeries.find(entry=>entry.malId===row.animeId)
  : featuredForTitle(row.anime);
export const officialCredits = officialAnimeVideos.map(row => asAnimeThemeCredit({
  animeId:row.malId,anime:row.series,provider:'mal', theme:{
    id:readMalTheme(JSON.stringify(row.title)+' by '+row.artist,row.kind)!.id,kind:row.kind,number:row.number,title:row.title,artists:[row.artist],
  },artwork:featuredForTitle(row.series)?.cover,
}));

export const featuredCredits:AnimeThemeCredit[] = featuredSeries.map(series => officialCredits.find(row =>
  row.animeId===series.malId && row.theme.kind==='OP' && row.theme.number===1) ?? asAnimeThemeCredit({
    animeId:series.malId,anime:series.title,provider:'mal',artwork:series.cover,
    theme:{id:readMalTheme(JSON.stringify(series.song)+' by '+series.artist,'OP')!.id,kind:'OP',number:1,title:series.song,artists:[series.artist]},
  }));
export const seriesCredits = (series:AnimeThemedSeries) => series.themes.map(theme =>
  asAnimeThemeCredit({animeId:series.id,anime:series.title,theme,artwork:series.artwork,provider:series.provider}));
