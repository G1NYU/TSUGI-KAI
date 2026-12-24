import { askMediaQuestion, mediaPlannerPreference, supportsMediaPlanner } from '../media-planner';
import type { MusicConnection } from './connections';
import type { EclipseTrack } from './eclipse';
import { eclipseSource } from './playback-fallback';
import { providerFor } from './providers';
import { sameMixSong } from './suggestions';

export type MixTrack = { sourceId: string; sourceName: string; track: EclipseTrack };

export function mixSearchSources(sources: MusicConnection[]) {
  return sources.filter(source => eclipseSource(source) &&
    source.manifest.resources.includes('search') && source.manifest.resources.includes('stream')).slice(0, 3);
}

const safeTerm = /^[\p{L}\p{M}\p{N}\p{Zs}'’&(),.:+!?#\-–]+$/u;
const termKey = (term: string) => term.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');

export function musicSearchTerms(answer: string) {
  const terms = answer.split(/\r?\n/).map(line => line.replace(/^\s*(?:[-*•]\s+|\d+[.)]\s+)/, '').trim());
  const seen = new Set<string>();
  return terms.filter(term => {
    const key = termKey(term);
    if (!key || seen.has(key) || term.length < 3 || term.length > 95 || !safeTerm.test(term) || /[:.!?]$/.test(term)) return false;
    seen.add(key);
    return true;
  }).slice(0, 2);
}

export function moodMixTracks(groups: MixTrack[][], limit = 8): MixTrack[] {
  const chosen: MixTrack[] = [];
  for (let index = 0; index < Math.max(0, ...groups.map(group => group.length)) && chosen.length < limit; index++) {
    for (const group of groups) {
      const row = group[index];
      if (!row?.track.artist?.trim() || !row.track.title.trim() || row.track.recordingType === 'video' ||
          /\b(?:karaoke|nightcore|sped up|slowed reverb|fan cover|instrumental cover|tribute to)\b/i.test([row.track.title,row.track.artist,row.track.album].join(' ')) ||
          chosen.some(other => (other.sourceId === row.sourceId && other.track.id === row.track.id) || sameMixSong(other.track, row.track))) continue;
      chosen.push(row);
      if (chosen.length === limit) break;
    }
  }
  return chosen;
}

export async function buildMoodMix(title: string, sources: MusicConnection[], library: MixTrack[], signal: AbortSignal) {
  const connected = mixSearchSources(sources);
  const titleTerm = title.replace(/[^\p{L}\p{M}\p{N}\p{Zs}'’&(),.:+!?#\-–]+/gu, ' ').replace(/\s+/gu, ' ').trim().slice(0, 75);
  const direct = titleTerm && !/\bsoundtrack$/i.test(titleTerm) ? titleTerm + ' soundtrack' : titleTerm;
  const preference = mediaPlannerPreference();
  const search = (term: string) => Promise.allSettled(connected.map(async source => ({
    sourceId: source.id,
    sourceName: source.manifest.name,
    tracks: (await providerFor(source).search(term, AbortSignal.any([signal, AbortSignal.timeout(18_000)]))).tracks.slice(0, 40),
  })));
  const [directResults, ai] = await Promise.all([
    direct ? search(direct) : [],
    connected.length > 0 && supportsMediaPlanner() && preference.key
      ? askMediaQuestion({
          domain: 'music',
          // eslint-disable-next-line lingui/no-unlocalized-strings -- Fixed provider prompt, not UI copy.
          question: `Which one or two short music catalogue searches suit the mood of ${JSON.stringify(title)}? Use a real soundtrack composer or artist and a related real artist where possible. One search term per line, at most six words per term. No sentences, lists, links, or spoilers.`,
          preference, signal: AbortSignal.any([signal, AbortSignal.timeout(12_000)]),
        }).catch(() => undefined)
      : undefined,
  ]);
  signal.throwIfAborted();
  const additional = ai?.status === 'answered'
    ? musicSearchTerms(ai.answer).filter(term => termKey(term) !== termKey(direct)) : [];
  const related = (await Promise.all(additional.map(search))).flat();
  signal.throwIfAborted();
  const titleKey = termKey(titleTerm);
  const titleAlbum = (track: EclipseTrack) => titleKey.length >= 3 && termKey(track.album ?? '').includes(titleKey);
  const grouped = (results: Awaited<ReturnType<typeof search>>, original: boolean) => results.flatMap(result => {
    if (result.status !== 'fulfilled') return [];
    const { sourceId, sourceName, tracks } = result.value;
    const matches = original ? tracks.filter(titleAlbum) : [];
    const official = matches.filter(track => /\boriginal (?:motion picture |film |anime |game )?soundtrack\b|\boriginal (?:motion picture |film )?score\b|オリジナル.?サウンドトラック/iu.test(track.album ?? ''));
    return [(official.length ? official : matches.length ? matches : tracks).map(track => ({ sourceId, sourceName, track }))];
  });
  const groups = [...grouped(directResults, true), ...grouped(related, false)];
  const matchedLibrary = titleKey.length >= 3 ? library.filter(({ track }) =>
    titleAlbum(track) || termKey(track.title).includes(titleKey)) : [];
  return {
    tracks: moodMixTracks([...groups, matchedLibrary]),
    aiSuggested: related.some(result => result.status === 'fulfilled' && result.value.tracks.length > 0),
    sourcesFailed: connected.length > 0 && !groups.length,
    hasSources: connected.length > 0,
  };
}
