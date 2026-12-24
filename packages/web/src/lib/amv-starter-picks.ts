/* eslint-disable lingui/no-unlocalized-strings -- Published titles, uploader credits and catalogue metadata are not interface copy. */
import type { YouTubeAmv } from './amv-youtube-catalogue';

// Editorial picks, not a chart or cache of Data API results. Original uploads,
// titles and credits checked against YouTube's public oEmbed on 2026-12-08.
// Never download, store or rebroadcast the videos.
export const amvStarterPicks: readonly YouTubeAmv[] = [
  { id: 'xkbP9sImVro', title: 'Still Here', creator: "Hagen AMV's", anime: 'Frieren: Beyond Journey’s End' },
  { id: 'N94A1wrfu28', title: 'In the Name of Love', creator: 'Adiny', anime: 'Violet Evergarden' },
  { id: 'V6R-IBq5pPk', title: 'Play', creator: 'Paradox AMVs 夢', anime: 'Cowboy Bebop' },
];
