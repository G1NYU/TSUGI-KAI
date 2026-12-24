import type { AnimeThemeCredit, ThemeKind } from './anime-themes';

type OfficialAnimeVideo = {
  videoId: string; malId: number; series: string; title: string; artist: string;
  kind: ThemeKind; number: number;
};

// Publisher uploads from ONE PIECE Official - ENG. These are links, not
// downloaded media or guesses from a general-purpose YouTube search.
/* eslint-disable lingui/no-unlocalized-strings -- Exact external catalogue and performer names. */
export const officialAnimeVideos: readonly OfficialAnimeVideo[] = [
  { videoId: 'YoeP9w5UIlg', malId: 21, series: 'One Piece', title: 'We Are!', artist: 'Hiroshi Kitadani', kind: 'OP', number: 1 },
  { videoId: 'eiaca1Oy9m8', malId: 21, series: 'One Piece', title: 'Believe', artist: 'Folder 5', kind: 'OP', number: 2 },
  { videoId: 'N8XorsUsoL4', malId: 21, series: 'One Piece', title: 'memories', artist: 'Maki Otsuki', kind: 'ED', number: 1 },
];
/* eslint-enable lingui/no-unlocalized-strings */

export const officialAnimeVideoUrl = (video: OfficialAnimeVideo) => 'https://www.youtube.com/watch?v=' + video.videoId;

const foldCredit = (text: string) => text.replace(/\s*\([^()]*\)\s*$/u, '').normalize('NFKC').toLowerCase()
  .replace(/[^\p{L}\p{N}]/gu, '');

export function officialVideoForCredit(credit: AnimeThemeCredit) {
  if (credit.provider !== 'mal') return undefined;
  return officialAnimeVideos.find(row => row.malId === credit.animeId && row.kind === credit.theme.kind &&
    row.number === credit.theme.number && foldCredit(row.title) === foldCredit(credit.theme.title) &&
    foldCredit(row.artist) === foldCredit(credit.theme.artists.join(' ')));
}
