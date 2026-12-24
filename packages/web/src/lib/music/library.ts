import { matchRelativePlaylistPath, playlistFolderLookup } from './relative-playlist';
import type { FolderAudio } from './remembered-folder';
import { storage } from '../storage';
import { safeCatalogueLinks, type EclipseTrack, type MusicCatalogueLinks } from './eclipse';
import { YOUTUBE_MUSIC_ID } from './connections';
import { readPlaylistCsv, readPlaylistRows } from './playlist-transfer';

/** User-owned metadata. Never store resolved or bearer-token addon URLs. Folder IDs are scoped relative paths, never absolute. */
export type SavedMusicTrack = MusicCatalogueLinks & Pick<EclipseTrack, 'id' | 'title' | 'artist' | 'album' | 'artworkURL' | 'duration' | 'recordingType' | 'isrc'> & {
  sourceId?: string;
};
export type SavedCollectionIdentity = { sourceId: string; id: string; type: 'album' | 'playlist' | 'artist' };
export type PlaylistCoverTrack = Pick<SavedMusicTrack, 'id' | 'sourceId'>;
export type PlaylistPresentation = { description?: string; folder?: string; coverTrack?: PlaylistCoverTrack };
export type MusicPlaylist = PlaylistPresentation & { id: string; name: string; tracks: SavedMusicTrack[]; collection?: SavedCollectionIdentity; addedAt?: number };

const KEY = 'tsugi-independent-playlists-v1';
const MAX_LISTS = 100;
const MAX_TRACKS = 1000;
const addedTime = (value: unknown) => typeof value === 'number' && Number.isSafeInteger(value) &&
  value > 0 && value <= 8640000000000000 ? value : undefined;

export function recentlyAddedMusicCollections(lists: MusicPlaylist[], now = Date.now()): MusicPlaylist[] {
  return lists.flatMap((list, order) => {
    const at = addedTime(list.addedAt);
    return at !== undefined && at <= now && list.id !== 'tsugi-saved-tracks' ? [{ list, at, order }] : [];
  }).sort((a, b) => b.at - a.at || b.order - a.order).slice(0, 8).map(row => row.list);
}


const clean = (value: unknown, limit: number): string =>
  typeof value === 'string' ? value.trim().slice(0, limit) : '';

export function musicPlaylistCoverArt(tracks: SavedMusicTrack[], cover?: PlaylistCoverTrack): string | undefined {
  if (!cover || typeof cover.id !== 'string') return undefined;
  return tracks.find(track => track.id === cover.id && track.sourceId === cover.sourceId && track.artworkURL)?.artworkURL;
}

/** Present only artwork already in this playlist; no image upload or external URL field. */
export function musicPlaylistCoverChoices(tracks: SavedMusicTrack[]): SavedMusicTrack[] {
  const covers = new Set<string>();
  const output: SavedMusicTrack[] = [];
  for (const track of tracks) {
    if (!track.artworkURL || covers.has(track.artworkURL)) continue;
    covers.add(track.artworkURL);
    output.push(track);
  }
  return output;
}

function playlistPresentation(value: unknown, tracks: SavedMusicTrack[]): PlaylistPresentation {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const raw = value as PlaylistPresentation;
  const description = typeof raw.description === 'string' ? raw.description.replace(/\r\n?/g, '\n').trim().slice(0, 500) : '';
  const folder = clean(raw.folder, 80);
  const cover = raw.coverTrack;
  return {
    ...(cover && musicPlaylistCoverArt(tracks, cover) ? { coverTrack: { id: cover.id, sourceId: cover.sourceId } } : {}),
    ...(description && !/[\x00-\x09\x0b-\x1f\x7f]|:\/\/|(?:^|\s)(?:blob:|data:|bearer\s)/i.test(description) ? { description } : {}),
    ...(folder && !/[\x00-\x1f\x7f]|:\/\/|(?:^|\s)(?:blob:|data:|bearer\s)/i.test(folder) ? { folder } : {}),
  };
}

export function editMusicPlaylistDetails(list: MusicPlaylist, name: string, presentation: PlaylistPresentation): MusicPlaylist | null {
  const title = clean(name, 80);
  if (!title || list.collection || list.id === 'tsugi-saved-tracks' || /[\x00-\x1f\x7f]|:\/\//.test(title)) return null;
  const safe = playlistPresentation(presentation, list.tracks);
  if ((presentation.description?.trim() && !safe.description) || (presentation.folder?.trim() && !safe.folder)) return null;
  if (presentation.coverTrack && !safe.coverTrack) return null;
  return { ...list, name: title, description: safe.description, folder: safe.folder, coverTrack: safe.coverTrack };
}

export function savedTrack(track: EclipseTrack, sourceId?: string): SavedMusicTrack {
  const title = clean(track.title, 220);
  const artist = clean(track.artist, 220);
  const id = clean(track.id, 350) || title + ':' + artist;
  return {
    id, title, artist,
    ...(sourceId === YOUTUBE_MUSIC_ID && /^[\w-]{11}$/.test(id) ? safeCatalogueLinks(track)
      : sourceId ? safeCatalogueLinks(track, { provider: 'eclipse', sourceId }) : {}),
    album: clean(track.album, 220) || undefined,
    artworkURL: typeof track.artworkURL === 'string' && /^https:\/\//.test(track.artworkURL)
      ? track.artworkURL.slice(0, 2048) : undefined,
    duration: typeof track.duration === 'number' && Number.isFinite(track.duration)
      && track.duration >= 0 ? track.duration : undefined,
    isrc: clean(track.isrc, 40) || undefined,
    ...(track.recordingType === 'song' || track.recordingType === 'video' ? { recordingType: track.recordingType } : {}),
    sourceId: sourceId && /^[a-f\d-]{32,40}$/i.test(sourceId) ? sourceId : undefined,
  };
}

function validTrack(value: unknown, allowOwnedLinks = true): SavedMusicTrack | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const raw = value as Partial<SavedMusicTrack>;
  if (!clean(raw.title, 220)) return null;
  const safe = savedTrack(raw as EclipseTrack, raw.sourceId);
  if (!allowOwnedLinks) {
    if (safe.artistLinks?.some(link => link.provider === 'eclipse')) delete safe.artistLinks;
    if (safe.albumLink?.provider === 'eclipse') delete safe.albumLink;
  }
  // Provider identity is enough to replay a track whose artist metadata is absent.
  if (!safe.artist && (!safe.sourceId || !clean(raw.id, 350)) && !/^vault-audio:[a-f0-9]{64}$/.test(safe.id)) return null;
  return safe;
}

function collectionIdentity(value: unknown): SavedCollectionIdentity | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const raw = value as Partial<SavedCollectionIdentity>;
  const sourceId = clean(raw.sourceId, 40);
  const id = clean(raw.id, 350);
  if (!/^[a-f\d-]{32,40}$/i.test(sourceId) || !id || (raw.type !== 'album' && raw.type !== 'playlist' && raw.type !== 'artist')) return undefined;
  return { sourceId, id, type: raw.type };
}

export function sameMusicCollection(a: SavedCollectionIdentity | undefined, b: SavedCollectionIdentity): boolean {
  const identity = collectionIdentity(b);
  return !!a && !!identity && a.sourceId === identity.sourceId && a.id === identity.id && a.type === identity.type;
}

export function readMusicLibrary(): MusicPlaylist[] {
  const raw = storage.get<unknown>(KEY);
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, MAX_LISTS).flatMap((candidate): MusicPlaylist[] => {
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) return [];
    const entry = candidate as Record<string, unknown>;
    if (!clean(entry.name, 80) || !clean(entry.id, 120) || !Array.isArray(entry.tracks)) return [];
    const tracks = entry.tracks.slice(0, MAX_TRACKS)
      .map(value => validTrack(value)).filter((track): track is SavedMusicTrack => track !== null);
    const addedAt = addedTime(entry.addedAt);
    return [{ id: clean(entry.id, 120), name: clean(entry.name, 80), tracks, collection: collectionIdentity(entry.collection),
      ...(addedAt === undefined ? {} : { addedAt }), ...playlistPresentation(entry, tracks) }];
  });
}

export function saveMusicLibrary(playlists: MusicPlaylist[]): boolean {
  if (playlists.length > MAX_LISTS || playlists.some(list => list.tracks.length > MAX_TRACKS)) return false;
  try {
    localStorage.setItem(KEY, JSON.stringify(playlists.map(list => ({
      id: clean(list.id, 120), name: clean(list.name, 80), addedAt: addedTime(list.addedAt),
      ...playlistPresentation(list, list.tracks),
      tracks: list.tracks.map(t => savedTrack(t, t.sourceId)),
      collection: collectionIdentity(list.collection),
    }))));
    return true;
  } catch {
    return false;
  }
}

export function createMusicPlaylist(name: string): MusicPlaylist {
  const title = clean(name, 80);
  if (!title) throw new Error('Enter a playlist name.');
  return { id: crypto.randomUUID(), name: title, tracks: [], addedAt: Date.now() };
}

export function addToMusicPlaylist(list: MusicPlaylist, track: SavedMusicTrack): MusicPlaylist {
  const safe = savedTrack(track, track.sourceId);
  if (!safe.title || (!safe.artist && (!safe.sourceId || !clean(track.id, 350)))) return list;
  const exists = list.tracks.some(item =>
    item.id === safe.id && item.artist === safe.artist && item.sourceId === safe.sourceId);
  return exists ? list : { ...list, tracks: [...list.tracks, safe].slice(0, MAX_TRACKS) };
}

/** Save an ordered snapshot, not stream URLs. A provider/type/item identity
 * keeps equally named albums separate. A failed capacity check changes nothing. */
export function saveMusicCollection(lists: MusicPlaylist[], identity: SavedCollectionIdentity, name: string, tracks: EclipseTrack[]): MusicPlaylist[] | null {
  const collection = collectionIdentity(identity);
  const title = clean(name, 80);
  if (!collection || !title || !tracks.length || tracks.length > MAX_TRACKS) return null;
  const existing = lists.find(list => sameMusicCollection(list.collection, collection));
  if (existing) return lists;
  if (lists.length >= MAX_LISTS) return null;
  const entries = tracks.map(track => validTrack(savedTrack({
    ...track, album: track.album || (collection.type === 'album' ? name : undefined),
  }, collection.sourceId)));
  if (entries.some(entry => !entry)) return null;
  return [...lists, { ...createMusicPlaylist(title), collection, tracks: entries as SavedMusicTrack[] }];
}

/** Membership is an exact recording occurrence and original owner, not a
 * title/artist guess. Saved albums and the liked-tracks list are not playlists. */
export function findMusicPlaylistMemberships(lists: MusicPlaylist[], trackId: string, sourceId?: string) {
  return lists.filter(list => !list.collection && list.id !== 'tsugi-saved-tracks').flatMap(list => {
    const count = list.tracks.filter(track => track.id === trackId && track.sourceId === sourceId).length;
    return count ? [{ id: list.id, name: list.name, count }] : [];
  });
}

export function isSavedMusicTrack(list: MusicPlaylist | undefined, track: EclipseTrack, sourceId: string): boolean {
  return !!list?.tracks.some(entry => entry.id === track.id && entry.sourceId === sourceId);
}

/** Bulk save results atomically; no partial save at the storage limit. */
export function saveMusicTracks(lists: MusicPlaylist[], listId: string, name: string, tracks: EclipseTrack[], sourceId: string): MusicPlaylist[] | null {
  const existing = lists.find(list => list.id === listId);
  if (!existing && lists.length >= MAX_LISTS) return null;
  const base = existing ?? { id: listId, name, tracks: [] };
  const entries = [...base.tracks];
  const keys = new Set(entries.map(track => JSON.stringify([track.sourceId, track.id])));
  for (const track of tracks) {
    const entry = validTrack(savedTrack(track, sourceId));
    if (!entry || entry.sourceId !== sourceId) return null;
    const key = JSON.stringify([entry.sourceId, entry.id]);
    if (!keys.has(key)) { keys.add(key); entries.push(entry); }
  }
  if (entries.length > MAX_TRACKS) return null;
  const next = { ...base, tracks: entries };
  return existing ? lists.map(list => list.id === listId ? next : list) : [...lists, next];
}

function fromM3U(text: string, unknownArtist: string, folder?: readonly FolderAudio[]) {
  const lookup = folder && playlistFolderLookup(folder);
  let skipped = 0;
  const tracks: SavedMusicTrack[] = [];
  let ext = '';
  let count = 0;
  for (const rawLine of text.split(/\r\n?|\n/).slice(0, 5000)) {
    const line = rawLine.trim();
    if (line.startsWith('#EXTINF:')) {
      ext = line.slice(line.indexOf(',') + 1).trim();
      continue;
    }
    if (!line || line.startsWith('#')) continue;
    if (++count > MAX_TRACKS) break;
    if (lookup) {
      const entry = matchRelativePlaylistPath(lookup, line);
      const title = entry?.file.name.replace(/\.[^.]+$/, '');
      if (entry && title) tracks.push(savedTrack({ id: entry.id, title, artist: unknownArtist }));
      else skipped++;
      ext = '';
      continue;
    }
    // An M3U without EXTINF must never persist remote URL paths or tokens as track titles.
    if (!ext && (/^[a-z][a-z0-9+.-]*:\/\//i.test(line) ||
      /^(?:blob:|data:|magnet:|\/\/)/i.test(line))) continue;
    // Files and remote stream addresses are discarded. Only metadata is imported.
    let label = ext;
    if (!label) {
      const file = line.split(/[\\/]/).pop() || '';
      label = file.split('?')[0].replace(/\.[a-z0-9]{2,6}$/i, '');
    }
    ext = '';
    const separator = label.indexOf(' - ');
    const artist = separator > 0 ? label.slice(0, separator) : unknownArtist;
    const title = separator > 0 ? label.slice(separator + 3) : label;
    if (title) tracks.push(savedTrack({ id: 'm3u:' + tracks.length + ':' + title, title, artist }));
    if (tracks.length >= MAX_TRACKS) break;
  }
  return { tracks, skipped };
}

export function importMusicPlaylist(
  filename: string, text: string, unknownArtist = '—'
): MusicPlaylist {
  if (text.length > 1024 * 1024) throw new Error('Playlist files must be smaller than 1 MB.');
  const name = clean(filename.replace(/\.(json|m3u8?|csv)$/i, ''), 80);
  if (!name) throw new Error('Invalid playlist filename.');
  const base = createMusicPlaylist(name);
  if (/\.m3u8?$/i.test(filename)) return { ...base, tracks: fromM3U(text, unknownArtist).tracks };
  if (/\.json$/i.test(filename)) {
    let source: unknown;
    try { source = JSON.parse(text); } catch { throw new Error('Invalid playlist JSON.'); }
    if (!source || typeof source !== 'object' || Array.isArray(source)) {
      throw new Error('Invalid Tsugi playlist.');
    }
    const data = source as Record<string, unknown>;
    if (data.format !== 'tsugi-playlist' || data.version !== 1 || !Array.isArray(data.tracks)) {
      throw new Error('Unsupported playlist format.');
    }
    const tracks = data.tracks.slice(0, MAX_TRACKS)
      .map(value => validTrack(value, false)).filter((track): track is SavedMusicTrack => track !== null);
    return { ...base, name: clean(data.name, 80) || name, ...playlistPresentation(data, tracks), tracks };
  }
  throw new Error('Import a Tsugi JSON or M3U playlist.');
}

/** Personal Spotify playlist exports contain multiple ordered collections.
 * Only music metadata and a validated track identity are retained. */
export type PlaylistImport = { playlists: MusicPlaylist[]; skipped: number; spotify: boolean; transfer?: boolean; relative?: boolean };
const SPOTIFY_TRACK = /^spotify:track:([a-zA-Z0-9]{22})$/;
const objectRecord = (value:unknown): Record<string,unknown>|null =>
  value && typeof value==='object' && !Array.isArray(value) ? value as Record<string,unknown> : null;

export function spotifyTrackUrl(track: SavedMusicTrack): string | null {
  const match=SPOTIFY_TRACK.exec(track.id);
  return match && !track.sourceId ? 'https://open.spotify.com/track/'+match[1] : null;
}

/** Transferred recordings are metadata-only, never provider playback identifiers. */
export function isTransferredTrack(track: SavedMusicTrack): boolean {
  return !track.sourceId && (SPOTIFY_TRACK.test(track.id) || /^imported-track:[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/i.test(track.id));
}

export function importSpotifyPlaylists(value: unknown): PlaylistImport {
  const source=objectRecord(value);
  if(!source || !Array.isArray(source.playlists) || !source.playlists.length)
    throw new Error('Choose a Spotify Playlist JSON export.');
  if(source.playlists.length>MAX_LISTS) throw new Error('Import at most 100 playlists at a time.');
  const playlists: MusicPlaylist[]=[];
  let skipped=0;
  for(const entry of source.playlists){
    const row=objectRecord(entry), name=clean(row?.name,80);
    if(!name || !Array.isArray(row?.items)) throw new Error('Invalid Spotify playlist export.');
    if(row.items.length>MAX_TRACKS) throw new Error('A playlist exceeds the 1,000-track limit. Split it before importing.');
    const tracks:SavedMusicTrack[]=[];
    for(const item of row.items){
      const track=objectRecord(objectRecord(item)?.track);
      const id=typeof track?.trackUri==='string' && SPOTIFY_TRACK.test(track.trackUri) ? track.trackUri : '';
      const title=clean(track?.trackName,220),artist=clean(track?.artistName,220);
      if(!id||!title||!artist){skipped++;continue;}
      const duration=typeof track?.durationMs==='number' && Number.isFinite(track.durationMs) && track.durationMs>0 && track.durationMs<=864000000
        ? track.durationMs/1000 : undefined;
      tracks.push(savedTrack({id,title,artist,album:clean(track?.albumName,220),duration,isrc:clean(track?.isrc,40)}));
    }
    if(tracks.length || !row.items.length) playlists.push({...createMusicPlaylist(name),tracks});
  }
  if(!playlists.length) throw new Error('No supported Spotify music tracks were found.');
  return {playlists,skipped,spotify:true};
}

function importTransferredPlaylist(filename: string, value: unknown): PlaylistImport {
  const name=clean(objectRecord(value)?.name,80) || clean(filename.replace(/\.(json|csv)$/i,''),80);
  if(!name) throw new Error('Invalid playlist filename.');
  const result=readPlaylistRows(value,MAX_TRACKS);
  const tracks=result.tracks.map(track=>savedTrack({ ...track, id:track.id || 'imported-track:'+crypto.randomUUID() }));
  return {playlists:[{...createMusicPlaylist(name),tracks}],skipped:result.skipped,
    spotify:tracks.every(track=>!!spotifyTrackUrl(track)),transfer:true};
}

export function importMusicPlaylists(filename: string,text:string,unknownArtist='—', folder?: readonly FolderAudio[]):PlaylistImport {
  if(text.length>10*1024*1024) throw new Error('Playlist files must be smaller than 10 MB.');
  if (/\.m3u8?$/i.test(filename) && folder) {
    if (text.length > 1024 * 1024) throw new Error('Playlist files must be smaller than 1 MB.');
    const { tracks, skipped } = fromM3U(text, unknownArtist, folder);
    if (!tracks.length) throw new Error('No playlist files matched your music folder. Choose the folder the playlist paths are relative to.');
    return { playlists:[{...createMusicPlaylist(filename.replace(/\.m3u8?$/i, '')),tracks}], skipped, spotify:false, relative:true };
  }
  if(/\.csv$/i.test(filename))return importTransferredPlaylist(filename,readPlaylistCsv(text,MAX_TRACKS));
  if(/\.json$/i.test(filename)){
    text=text.replace(/^\uFEFF/,'');
    let source:unknown;
    try{source=JSON.parse(text);}catch{throw new Error('Invalid playlist JSON.');}
    const data=objectRecord(source);
    if(Array.isArray(data?.playlists))return importSpotifyPlaylists(source);
    if(Array.isArray(source)||(!data?.format&&(Array.isArray(data?.tracks)||Array.isArray(data?.data))))
      return importTransferredPlaylist(filename,source);
  }
  return {playlists:[importMusicPlaylist(filename,text,unknownArtist)],skipped:0,spotify:false};
}

const normalizeImported = (text: string) => text.normalize('NFKC').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu,'');
export function findImportedTrackMatch(entry: SavedMusicTrack,candidates:EclipseTrack[]):EclipseTrack|null{
  const title=normalizeImported(entry.title),artist=normalizeImported(entry.artist);
  if(entry.isrc){const exact=candidates.find(track=>track.isrc?.toUpperCase()===entry.isrc?.toUpperCase());if(exact)return exact;}
  if(!title||!artist)return null;
  const exact=candidates.filter(track=>normalizeImported(track.title)===title&&normalizeImported(track.artist)===artist);
  const album=entry.album&&normalizeImported(entry.album);
  return (album&&exact.find(track=>!!track.album&&normalizeImported(track.album)===album))||exact[0]||null;
}

export function exportMusicPlaylist(list: MusicPlaylist): string {
  const tracks = list.tracks.map((track, index) => {
    const owned = savedTrack(track, track.sourceId);
    // Only the explicit relative M3U8 export shares a folder path.
    if (!track.sourceId && owned.id.startsWith('folder:')) owned.id = 'm3u:' + index;
    if (owned.artistLinks?.some(link => link.provider === 'eclipse')) delete owned.artistLinks;
    if (owned.albumLink?.provider === 'eclipse') delete owned.albumLink;
    return owned;
  });
  return JSON.stringify({
    format: 'tsugi-playlist', version: 1, name: list.name,
    ...playlistPresentation(list, tracks),
    tracks,
  }, null, 2);
}

/** Resolve an imported metadata-only playlist entry against files opened this session.
 * Never guess when several local files could correspond to the same entry. */
export function findLocalPlaylistMatch(
  saved: SavedMusicTrack, candidates: EclipseTrack[]
): EclipseTrack | null {
  const normalize = (value: string) => value.normalize('NFKC').toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, '');
  const exact = normalize(saved.artist + ' - ' + saved.title);
  const title = normalize(saved.title);
  if (!title) return null;
  const combined = candidates.filter(candidate => normalize(candidate.title) === exact);
  if (combined.length === 1) return combined[0];
  const short = candidates.filter(candidate => normalize(candidate.title) === title);
  return short.length === 1 ? short[0] : null;
}
