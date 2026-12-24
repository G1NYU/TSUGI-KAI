/* eslint-disable lingui/no-unlocalized-strings -- Canonical catalogue names and provider query terms, never UI copy. */
import type { EclipseTrack } from './eclipse';

const key = (value = '') => value.normalize('NFKC').toLowerCase().replace(/['’]/g, '').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

const disneyFilms = [
  'Mulan', 'Aladdin', 'The Lion King', 'The Little Mermaid', 'Beauty and the Beast',
  'Hercules', 'Tarzan', 'Pocahontas', 'Frozen', 'Moana', 'Encanto', 'Tangled',
] as const;
const disneyRecordings = [
  ['Ill Make a Man Out of You', 'Mulan', 'Donny Osmond'],
  ['Reflection', 'Mulan', 'Lea Salonga'],
  ['Reflection', 'Mulan', 'Christina Aguilera'],
  ['A Whole New World', 'Aladdin', 'Brad Kane'],
  ['Friend Like Me', 'Aladdin', 'Robin Williams'],
  ['Circle of Life', 'The Lion King', 'Carmen Twillie'],
  ['Part of Your World', 'The Little Mermaid', 'Jodi Benson'],
  ['Go the Distance', 'Hercules', 'Roger Bart'],
  ['Let It Go', 'Frozen', 'Idina Menzel'],
  ['How Far Ill Go', 'Moana', 'Aulii Cravalho'],
  ['We Dont Talk About Bruno', 'Encanto', 'Carolina Gaitan'],
] as const;
const soundtrackMark = /\b(?:soundtrack|original motion picture|original score|original cast recording)\b/;
const unofficial = /\b(?:karaoke|tribute|cover version|unofficial|remix|nightcore|sped up|slowed down)\b/;
const soundtrackAlbum = (track: EclipseTrack) => key(track.album).split(soundtrackMark)[0]!.trim();

function disneyFilm(track: EclipseTrack) {
  const title = key(track.title), album = soundtrackAlbum(track), artist = key(track.artist);
  const albumFilm = disneyFilms.find(film => album === key(film) || album === 'disneys '+key(film));
  const creditedFilm = title.split(' from ').at(-1)?.replace(/ (?:original )?soundtrack(?: version)?$/, '');
  const titleFilm = title.includes(' from ') ? disneyFilms.find(film => creditedFilm===key(film)) : undefined;
  if (albumFilm || titleFilm) return albumFilm ?? titleFilm;
  return disneyRecordings.find(([song,,credit]) => title === key(song) && (' '+artist+' ').includes(' '+key(credit)+' '))?.[1];
}

/** Soundtrack identity comes from the recording metadata, never raw search text. */
export function soundtrackContext(track: EclipseTrack) {
  if(unofficial.test(key(track.title)+' '+key(track.album)))return null;
  const film=disneyFilm(track);
  const album=track.album?.trim() ?? '';
  const theme=soundtrackAlbum(track);
  if(!film&&(!theme||!soundtrackMark.test(key(album))||album.length>140||/[\x00-\x1f\x7f]|:\/\//.test(album)))return null;
  return {
    query:film ? film+' soundtrack' : album,
    accepts:(candidate:EclipseTrack,related=false)=>{
      if(unofficial.test(key(candidate.title)+' '+key(candidate.album)))return false;
      const candidateFilm=disneyFilm(candidate);
      return film ? candidateFilm===film || (related&&!!candidateFilm)
        : soundtrackAlbum(candidate)===theme && !!candidate.album?.trim();
    },
    discovery:film?[
      'Disney soundtrack',
      ...(film==='Aladdin'?['Circle of Life The Lion King']:['A Whole New World Aladdin']),
      ...(film==='The Little Mermaid'?[]:['Part of Your World The Little Mermaid']),
    ]:[],
  };
}
