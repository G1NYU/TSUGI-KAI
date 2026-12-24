/* eslint-disable lingui/no-unlocalized-strings -- public station and programme names, provider queries */
import type { EclipseTrack } from './eclipse';

/** Public broadcasts for individual listening. The reserved source is never
 * saved as an addon, track download, library recording or resume target. */
export const INK_RADIO_SOURCE = 'tsugi-ink-radio';
export const INK_STATIONS = [
  { id: 'dinamo-deep', name: 'Dinamo FM Deep', network: 'Deep house · Istanbul', mark: 'DIN',
    url: 'https://channels.dinamo.fm/deep-mp3', website: 'https://dinamo.fm/channels' },
  { id: 'ibiza-global', name: 'Ibiza Global Radio', network: 'Electronic · Ibiza', mark: 'IBZ',
    url: 'https://cdn-peer012.streaming-pro.com:8025/ibizaglobalradio.mp3', website: 'https://www.ibizaglobalradio.com/' },
  { id: 'kexp', name: 'KEXP', network: 'Seattle · 90.3 FM', mark: 'KEXP',
    url: 'https://kexp.streamguys1.com/kexp160.aac', website: 'https://www.kexp.org/streaming-urls/' },
  { id: 'phonkio', name: 'Phonkio Radio', network: 'OG phonk · Memphis rap', mark: 'PHK',
    url: 'https://stream.phonkioradio.com/listen/phonkio_radio/radio.mp3', website: 'https://phonkioradio.com/' },
] as const;
export type InkStation = typeof INK_STATIONS[number];
export function inkStation(id?: string): InkStation | undefined {
  return INK_STATIONS.find(station => station.id === id);
}
export function inkStationTrack(station: InkStation): EclipseTrack {
  return { id: station.id, title: station.name, artist: station.network };
}
export const INK_PROGRAMMES = {
  sessions: [
    { name: 'Tiny Desk', query: 'Tiny Desk concert' },
    { name: 'KEXP', query: 'KEXP live performance' },
    { name: 'COLORS', query: 'COLORS live session' },
  ],
  sets: [
    { name: 'Boiler Room', query: 'Boiler Room DJ set' },
    { name: 'HÖR Berlin', query: 'HÖR Berlin DJ set' },
    { name: 'The Lot Radio', query: 'The Lot Radio DJ set' },
  ],
} as const;
export type InkProgrammeKind = keyof typeof INK_PROGRAMMES;

/** Search suggestions are recordings, not confirmed live events. Keep only
 * plausible session/set titles, and preserve the original provider identity. */
export function inkRecordedTracks(kind: InkProgrammeKind, tracks: readonly EclipseTrack[]): EclipseTrack[] {
  const relevant = kind === 'sessions' ? /\b(live|session|concert|performance|tiny desk|kexp|colors)\b/i
    : /\b(dj|mix|set|boiler room|lot radio)\b|hör/i;
  const minimum = kind === 'sessions' ? 120 : 600;
  const seen = new Set<string>();
  const result: EclipseTrack[] = [];
  for (const track of tracks) {
    if (!track.id.trim() || !track.title.trim() || !relevant.test(track.title) || seen.has(track.id)) continue;
    if (typeof track.duration === 'number' && Number.isFinite(track.duration) && track.duration > 0 && track.duration < minimum) continue;
    seen.add(track.id);
    result.push(track);
    if (result.length === 16) break;
  }
  return result;
}
